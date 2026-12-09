import type { HedgehogActor } from "../actors/Hedgehog";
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
const HURRY = 2.6;
const STRAFE = 1.4;
// Below this much of its health a bot goes looking for pizza.
const HUNGRY = 0.45;
// Revenge: whoever hit us in the last few seconds becomes the target.
const GRUDGE_MS = 3000;

type Goal =
  | { kind: "engage" }
  | { kind: "pickup"; pickup: Pickup }
  | { kind: "wander"; x: number };

/**
 * Bot brain v0 (P1). Every frame it steers; every ~150ms it rethinks:
 *
 *   - target: whoever hit it recently, else whoever it's already fighting (if
 *     still close), else the nearest hog;
 *   - goal: pizza when hurt, a better weapon when it only has the gun, else
 *     fight, else wander;
 *   - fight: hold a distance band for its weapon, strafe, face the target, and
 *     shoot with lead plus aim error;
 *   - get unstuck by jumping, climb to things above by standing under them and
 *     jumping (one-way platforms let it through), and jump some incoming shots.
 *
 * ponytail: no pathfinding or line of sight yet. That's P2: a nav graph over
 * the platforms, with utility-scored behaviours.
 */
export class Brain {
  private target?: HedgehogActor;
  private goal: Goal = { kind: "wander", x: 0 };
  private nextDecisionAt = 0;
  private strafe: -1 | 0 | 1 = 0;
  private strafeUntil = 0;
  private lastX = 0;
  private stuckFor = 0;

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
      case "pickup":
        if (!this.session.pickups.has(this.goal.pickup)) {
          this.nextDecisionAt = 0;
          break;
        }
        this.moveToward(this.goal.pickup.position, HURRY);
        break;
      case "engage":
        this.engage();
        break;
      case "wander":
        if (Math.abs(this.goal.x - this.me.x) < 20) {
          this.goal.x = Math.random() * window.innerWidth;
        }
        this.moveToward({ x: this.goal.x, y: this.me.y }, WALK);
        break;
    }
    this.unstick(ticker);
  }

  private get me(): Vec {
    return this.hog.rigidBody!.position;
  }

  private decide(): void {
    const session = this.session;
    const me = this.me;
    const others = session.aliveCombatants.filter((h) => h !== this.hog);
    const distance = (h: HedgehogActor) =>
      Math.hypot(
        h.rigidBody!.position.x - me.x,
        h.rigidBody!.position.y - me.y
      );

    const grudge = session.lastAttacker.get(this.hog);
    const holdGrudge =
      grudge &&
      !grudge.hog.isDead &&
      session.game.clock.now - grudge.at < GRUDGE_MS &&
      others.includes(grudge.hog);
    if (holdGrudge) {
      this.target = grudge.hog;
    } else if (
      !this.target ||
      !others.includes(this.target) ||
      distance(this.target) > 700
    ) {
      this.target = others.sort((a, b) => distance(a) - distance(b))[0];
    }

    const weapon = session.weaponOf(this.hog);
    const pizza =
      this.hog.health < session.maxHealthOf(this.hog) * HUNGRY &&
      session.nearestPickup(this.hog, (kind) => kind === "pizza", 900);
    const upgrade =
      weapon?.kind === session.defaultWeaponOf(this.hog) &&
      session.nearestPickup(this.hog, (kind) => kind !== "pizza", 650);
    const wanted = pizza || upgrade;
    if (wanted) {
      this.goal = { kind: "pickup", pickup: wanted };
    } else if (this.target) {
      this.goal = { kind: "engage" };
    } else if (this.goal.kind !== "wander") {
      this.goal = { kind: "wander", x: Math.random() * window.innerWidth };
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

    if (Math.abs(dx) > far) {
      this.hog.walkSpeed = Math.sign(dx) * WALK;
    } else if (Math.abs(dx) < near) {
      this.hog.walkSpeed = -Math.sign(dx) * WALK;
    } else {
      if (now > this.strafeUntil) {
        this.strafe = ([-1, 0, 1] as const)[Math.floor(Math.random() * 3)];
        this.strafeUntil = now + 400 + Math.random() * 800;
      }
      this.hog.walkSpeed = this.strafe * STRAFE;
    }
    // Face them even while backing off or strafing: it walks backwards.
    this.hog.setDirection(dx < 0 ? "left" : "right");

    // They're up on something: get under them and jump.
    if (dy < -120 && Math.abs(dx) < 250) {
      this.climb(dy);
    }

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

  private moveToward(point: Vec, speed: number): void {
    const dx = point.x - this.me.x;
    const dy = point.y - this.me.y;
    if (Math.abs(dx) > 12) {
      this.hog.walkSpeed = Math.sign(dx) * speed;
      this.hog.setDirection(dx < 0 ? "left" : "right");
    } else {
      this.hog.walkSpeed = 0;
    }
    if (dy < -50 && Math.abs(dx) < 90) {
      this.climb(dy);
    }
  }

  /**
   * Jump toward something above. Platforms are one-way, so standing under one
   * and jumping goes straight through it; the second jump goes at the apex of
   * the first, when it's needed for the height.
   */
  private climb(dy: number): void {
    const body = this.hog.rigidBody!;
    if (this.hog.getGround() && body.velocity.y > -0.5) {
      this.hog.jump();
    } else if (
      dy < -40 &&
      this.hog.jumps < 2 &&
      Math.abs(body.velocity.y) < 1.5
    ) {
      this.hog.jump();
    }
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
