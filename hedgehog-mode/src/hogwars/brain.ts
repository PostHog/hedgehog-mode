import type { HedgehogActor } from "../actors/Hedgehog";
import { surfaceBelow } from "../ai/nav";
import { hitbox } from "../ai/navigator";
import type { UpdateTicker } from "../types";
import { gaussian, leadTarget, Vec } from "./aim";
import type { Pickup } from "./pickups";
import type { HogWars } from "./session";
import { STEP_MS } from "./projectiles";

/** How good a bot is. Data, so difficulty is a dial rather than code. */
export type Skill = {
  /** Aim error, one standard deviation, radians. */
  aimError: number;
  /** Chance per decision of reacting to an incoming shot. */
  dodge: number;
  /** Chance per frame of pulling the trigger when it has a shot. */
  trigger: number;
};

export const SKILLS = {
  easy: { aimError: 0.16, dodge: 0.15, trigger: 0.03 },
  normal: { aimError: 0.09, dodge: 0.35, trigger: 0.05 },
  hard: { aimError: 0.04, dodge: 0.6, trigger: 0.09 },
} satisfies Record<string, Skill>;

const DECIDE_MS = 150;
const WALK = 2;
const STRAFE = 1.4;
// Below this much of its health a bot goes looking for pizza.
const HUNGRY = 0.45;
// Revenge: whoever hit us in the last few seconds becomes the target.
const GRUDGE_MS = 3000;
// Standing within this much height of the target, it's a fight on foot: hold
// a distance band and strafe. Further up or down, take a path to them.
const LEVEL = 60;
// Back to chasing only once they're this far past the band, so a bot on the
// edge of it doesn't flip between the two.
const CHASE_SLACK = 1.15;
// A pickup there's no way to gets left alone for this long.
const SKIP_MS = 5000;
// Each bot already after a hog counts as this much more distance to it, so
// the fight spreads out instead of piling onto whoever's nearest.
const CROWD = 250;
// The hog it's already fighting counts as this much closer, so it doesn't
// swap targets every rethink.
const LOYALTY = 150;
// Whoever just hit it counts as this much closer. A bonus, not an override,
// or a hog that shoots a lot (you) gets the whole page coming for it.
const REVENGE = 300;

/**
 * Who to go after: the nearest hog, counting each bot already after one as
 * CROWD px further away, the current target LOYALTY px closer, and whoever
 * just hit it REVENGE px closer.
 */
export function pickTarget<T>(
  candidates: T[],
  distance: (candidate: T) => number,
  hunters: Map<T, number>,
  current?: T,
  grudge?: T
): T | undefined {
  let best: T | undefined;
  let bestScore = Infinity;
  for (const candidate of candidates) {
    const mine = candidate === current;
    // Not counting ourselves among the current target's hunters.
    const crowd = (hunters.get(candidate) ?? 0) - (mine ? 1 : 0);
    const score =
      distance(candidate) +
      CROWD * crowd -
      (mine ? LOYALTY : 0) -
      (candidate === grudge ? REVENGE : 0);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

type Goal =
  | { kind: "engage" }
  | { kind: "pickup"; pickup: Pickup }
  | { kind: "wander" };

/**
 * Bot brain. Every frame it moves; every ~150ms it rethinks:
 *
 *   - target: the nearest hog nobody else is after, leaning towards whoever
 *     hit it recently (see pickTarget);
 *   - goal: pizza when hurt, a better weapon when it only has the gun, else
 *     fight, else wander;
 *   - getting anywhere (a pickup, a target up on a platform) is the path
 *     follower's job, over the nav graph;
 *   - fight: level with the target, hold a distance band for its weapon,
 *     strafe, face them, and shoot with lead plus aim error. Jump some
 *     incoming shots.
 *
 * ponytail: no line of sight or utility scoring yet (the rest of P2).
 */
export class Brain {
  /** Who it's after. */
  target?: HedgehogActor;
  private goal: Goal = { kind: "wander" };
  private nextDecisionAt = 0;
  private strafe: -1 | 0 | 1 = 0;
  private strafeUntil = 0;
  private lastX = 0;
  private stuckFor = 0;
  // Whether the path follower is doing the walking.
  private following = false;
  private skipped = new WeakMap<Pickup, number>();

  constructor(
    private session: HogWars,
    private hog: HedgehogActor,
    private skill: Skill
  ) {}

  update(ticker: UpdateTicker): void {
    const hog = this.hog;
    if (hog.isDead || !hog.rigidBody) {
      hog.walkSpeed = 0;
      return;
    }
    const now = this.session.game.clock.now;
    if (now >= this.nextDecisionAt) {
      this.nextDecisionAt = now + DECIDE_MS + Math.random() * 100;
      this.decide();
    }

    switch (this.goal.kind) {
      case "pickup": {
        const { pickup } = this.goal;
        if (!this.session.pickups.has(pickup)) {
          this.nextDecisionAt = 0;
        } else if (!this.follow()) {
          this.skipped.set(pickup, now + SKIP_MS);
          this.nextDecisionAt = 0;
        }
        break;
      }
      case "engage":
        this.engage();
        break;
      case "wander":
        if (!this.follow() || this.hog.ai.follower.status === "arrived") {
          this.wander();
        }
        break;
    }
    if (!this.following) {
      this.unstick(ticker);
    }
  }

  /** Out of the fight: let go of the route, so nothing else inherits it. */
  release(): void {
    this.stopFollowing();
  }

  private get me(): Vec {
    return this.hog.rigidBody!.position;
  }

  private get graph() {
    return this.hog.nav.forHog(this.hog);
  }

  /** Plan a route to `point` (replanning only if it moved much). */
  private goTo(point: Vec): void {
    this.following = true;
    this.hog.ai.follower.goTo(this.graph, this.hog.ai.mover, point);
  }

  /** Another step along the route. False when there's no way there. */
  private follow(): boolean {
    const follower = this.hog.ai.follower;
    this.following = true;
    follower.update(this.graph, this.hog.ai.mover);
    return follower.status !== "unreachable";
  }

  private stopFollowing(): void {
    if (this.following) {
      this.following = false;
      this.hog.ai.follower.stop(this.hog.ai.mover);
    }
  }

  /** Feet of a hog, for routes to wherever it's standing. */
  private feet(hog: HedgehogActor): Vec {
    return { x: hog.rigidBody!.position.x, y: hitbox(hog.rigidBody!).max.y };
  }

  /** The height of what a hog's standing on, or over (it might be jumping). */
  private floorOf(hog: HedgehogActor): number {
    const { x, y } = this.feet(hog);
    return surfaceBelow(this.graph, x, y - 6)?.y ?? y;
  }

  private wander(): void {
    const places = this.graph.surfaces.filter((s) => s.right - s.left > 20);
    const s = places[Math.floor(Math.random() * places.length)];
    if (s) {
      this.goTo({ x: s.left + Math.random() * (s.right - s.left), y: s.y });
    }
  }

  private decide(): void {
    const session = this.session;
    const me = this.me;
    const now = session.game.clock.now;
    const others = session.aliveCombatants.filter((h) => h !== this.hog);
    const distance = (h: HedgehogActor) =>
      Math.hypot(
        h.rigidBody!.position.x - me.x,
        h.rigidBody!.position.y - me.y
      );

    const hit = session.lastAttacker.get(this.hog);
    this.target = pickTarget(
      others,
      distance,
      session.hunters(),
      this.target,
      hit && now - hit.at < GRUDGE_MS ? hit.hog : undefined
    );

    const weapon = session.weaponOf(this.hog);
    const reachable = (p: Pickup) => (this.skipped.get(p) ?? 0) < now;
    const pizza =
      this.hog.health < session.maxHealthOf(this.hog) * HUNGRY &&
      session.nearestPickup(
        this.hog,
        (p) => p.kind === "pizza" && reachable(p),
        900
      );
    const upgrade =
      weapon?.kind === session.defaultWeaponOf(this.hog) &&
      session.nearestPickup(
        this.hog,
        (p) => p.kind !== "pizza" && reachable(p),
        650
      );
    const wanted = pizza || upgrade;
    if (wanted) {
      this.goal = { kind: "pickup", pickup: wanted };
      this.goTo(wanted.position);
    } else if (this.target) {
      if (this.goal.kind !== "engage") {
        this.stopFollowing();
      }
      this.goal = { kind: "engage" };
      if (this.following) {
        // Chasing: they've moved since.
        this.goTo(this.feet(this.target));
      }
    } else if (this.goal.kind !== "wander") {
      this.goal = { kind: "wander" };
      this.wander();
    }

    this.maybeDodge();
  }

  private engage(): void {
    const target = this.target;
    const weapon = this.session.weaponOf(this.hog);
    if (!target || target.isDead || !weapon) {
      this.nextDecisionAt = 0;
      return;
    }
    const me = this.me;
    const them = target.rigidBody!.position;
    const dx = them.x - me.x;
    const dy = them.y - me.y;
    const [near, far] = weapon.definition.range;
    const now = this.session.game.clock.now;

    const level =
      Math.abs(this.floorOf(target) - this.floorOf(this.hog)) < LEVEL;
    const band = this.following ? far : far * CHASE_SLACK;
    if (!level || Math.abs(dx) > band) {
      // Go and get them, by the path. No way there: fight from here.
      if (!this.following) {
        this.goTo(this.feet(target));
      }
      if (!this.follow()) {
        this.hog.walkSpeed = 0;
      }
    } else {
      this.stopFollowing();
      if (Math.abs(dx) < near) {
        this.hog.walkSpeed = -Math.sign(dx) * WALK;
      } else {
        if (now > this.strafeUntil) {
          this.strafe = ([-1, 0, 1] as const)[Math.floor(Math.random() * 3)];
          this.strafeUntil = now + 400 + Math.random() * 800;
        }
        this.hog.walkSpeed = this.strafe * STRAFE;
      }
    }
    // Face them even while backing off, strafing or chasing: it walks
    // backwards.
    this.hog.setDirection(dx < 0 ? "left" : "right");

    const definition = weapon.definition;
    const aim =
      definition.projectile === "grenade"
        ? { x: them.x + gaussian(25), y: them.y }
        : this.withError(
            leadTarget(me, them, target.rigidBody!.velocity, definition.speed)
          );
    weapon.aim = aim;
    const inRange = Math.hypot(dx, dy) < far * 1.2;
    if (inRange && weapon.ready && Math.random() < this.skill.trigger) {
      weapon.fire();
    }
  }

  /** Rotate the aim point around us by a random error. */
  private withError(aim: Vec): Vec {
    const me = this.me;
    const angle = gaussian(this.skill.aimError);
    const dx = aim.x - me.x;
    const dy = aim.y - me.y;
    return {
      x: me.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: me.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  }

  /** Jump a shot that's about to hit us, if we're quick enough to notice. */
  private maybeDodge(): void {
    if (Math.random() > this.skill.dodge || !this.hog.getGround()) {
      return;
    }
    const me = this.me;
    for (const shot of this.session.projectiles) {
      if (shot.owner === this.hog) {
        continue;
      }
      const rx = me.x - shot.position.x;
      const ry = me.y - shot.position.y;
      const approaching = rx * shot.velocity.x + ry * shot.velocity.y > 0;
      if (approaching && Math.hypot(rx, ry) < 200 && Math.abs(ry) < 50) {
        this.hog.jump();
        return;
      }
    }
  }

  /** Walking into a wall (or another hog) for a while: hop. */
  private unstick(ticker: UpdateTicker): void {
    const x = this.me.x;
    const steps = ticker.deltaMS / STEP_MS;
    const blocked =
      this.hog.walkSpeed !== 0 &&
      Math.abs(x - this.lastX) < 0.3 * steps &&
      !!this.hog.getGround();
    this.stuckFor = blocked ? this.stuckFor + ticker.deltaMS : 0;
    this.lastX = x;
    if (this.stuckFor > 400) {
      this.stuckFor = 0;
      this.hog.jump();
    }
  }
}
