import Matter from "matter-js";
import gsap from "gsap";
import { AnimatedSprite, Container, Graphics } from "pixi.js";
import { Actor } from "../actors/Actor";
import type { HedgehogActor } from "../actors/Hedgehog";
import { SyncedPlatform } from "../items/SyncedPlatform";
import { COLLISIONS } from "../misc/collisions";
import type { GameElement, UpdateTicker } from "../types";
import { segmentHitsBox, Vec } from "./aim";
import type { HogWars } from "./session";
import { WEAPONS, WeaponKind } from "./weapons";

/** Matter steps at 60Hz, and our velocities are px per step. */
export const STEP_MS = 1000 / 60;
const GRENADE_FUSE_MS = 1600;
const SHOT_LIFETIME_MS = 4000;
const PLAYER_TRACER = 0xf9bd2b;
const BOT_TRACER = 0xff6a3d;
// Outline that keeps a bright tracer readable on a light page.
const TRACER_RIM = 0x1d1f27;

/** What bots watch to dodge. */
export interface Projectile extends GameElement {
  readonly owner: HedgehogActor;
  readonly kind: WeaponKind;
  readonly position: Vec;
  readonly velocity: Vec;
}

/**
 * A bullet or rocket. Kinematic rather than a Matter body: it moves itself and
 * sweeps the segment it covered each frame against hog bounds, so it can't
 * tunnel through anyone, never collides with its own shooter, and leaves the
 * physics world (and its body ids) alone.
 */
export class Shot implements Projectile {
  isInteractive = false;
  readonly position: Vec;
  readonly velocity: Vec;
  private view: Container;
  private age = 0;
  private trailCooldown = 0;

  constructor(
    private session: HogWars,
    readonly owner: HedgehogActor,
    readonly kind: WeaponKind,
    position: Vec,
    velocity: Vec
  ) {
    this.position = { ...position };
    this.velocity = { ...velocity };
    const game = session.game;
    if (WEAPONS[kind].projectile === "rocket") {
      const rocket = new AnimatedSprite(
        game.spritesManager.getAnimatedSpriteFrames("projectiles/missile/tile")
      );
      rocket.anchor.set(0.43, 0.45);
      rocket.scale.set(0.5);
      rocket.animationSpeed = 0.4;
      rocket.play();
      this.view = rocket;
    } else {
      // A dark-rimmed slug with a long fading streak behind it (+x is the
      // direction of travel): visible on light pages and dark ones.
      const color = owner.options.player ? PLAYER_TRACER : BOT_TRACER;
      const tracer = new Graphics();
      const segments = 8;
      for (let i = 0; i < segments; i++) {
        tracer
          .rect(-4 - (i + 1) * 3, -1, 3, 2)
          .fill({ color, alpha: 0.9 * (1 - i / segments) });
      }
      tracer.rect(-4, -2.5, 8, 5).fill(TRACER_RIM);
      tracer.rect(-3, -1.5, 6, 3).fill(color);
      this.view = tracer;
    }
    this.sync();
    game.app.stage.addChild(this.view);
  }

  update(ticker: UpdateTicker): void {
    const steps = ticker.deltaMS / STEP_MS;
    if (steps <= 0) {
      return;
    }
    this.age += ticker.deltaMS;
    const definition = WEAPONS[this.kind];
    const from = { ...this.position };
    this.position.x += this.velocity.x * steps;
    this.position.y += this.velocity.y * steps;
    const to = this.position;

    // Nearest thing the swept segment entered this frame.
    let hitAt = Infinity;
    let hitHog: HedgehogActor | undefined;
    for (const hog of this.session.aliveCombatants) {
      if (hog === this.owner) {
        continue;
      }
      const t = segmentHitsBox(from, to, hog.rigidBody!.bounds, 2);
      if (t !== null && t < hitAt) {
        hitAt = t;
        hitHog = hog;
      }
    }
    const floor = window.innerHeight;
    if (to.y >= floor && from.y < floor) {
      const t = (floor - from.y) / (to.y - from.y);
      if (t < hitAt) {
        hitAt = t;
        hitHog = undefined;
      }
    }
    // Rockets also burst on the page's platforms. Bullets fly past them: they
    // are page furniture, not cover.
    if (definition.projectile === "rocket") {
      for (const platform of this.session.platforms()) {
        const t = segmentHitsBox(from, to, platform.rigidBody.bounds);
        if (t !== null && t < hitAt) {
          hitAt = t;
          hitHog = undefined;
        }
      }
    }

    if (hitAt <= 1) {
      const impact = {
        x: from.x + (to.x - from.x) * hitAt,
        y: from.y + (to.y - from.y) * hitAt,
      };
      if (definition.splashRadius) {
        this.session.explode(impact, this.kind, this.owner);
      } else {
        if (hitHog) {
          const speed = Math.hypot(this.velocity.x, this.velocity.y) || 1;
          this.session.hit(hitHog, definition.damage, this.owner, {
            x: (this.velocity.x / speed) * definition.knockback,
            y: -1.5,
          });
        }
        spark(this.session, impact);
      }
      this.session.game.removeElement(this);
      return;
    }

    const offscreen =
      to.x < -100 || to.x > window.innerWidth + 100 || to.y < -600;
    if (offscreen || this.age > SHOT_LIFETIME_MS) {
      this.session.game.removeElement(this);
      return;
    }

    if (definition.projectile === "rocket") {
      this.trailCooldown -= ticker.deltaMS;
      if (this.trailCooldown <= 0) {
        this.trailCooldown = 30;
        puff(this.session, from, 0xbbbbbb, 4, 0.4);
      }
    }
    this.sync();
  }

  private sync(): void {
    this.view.position.set(this.position.x, this.position.y);
    this.view.rotation = Math.atan2(this.velocity.y, this.velocity.x);
  }

  beforeUnload(): void {
    this.session.projectiles.delete(this);
    this.view.destroy();
  }
}

/** A pineapple on a fuse. A real Matter body, because it should bounce. */
export class Grenade extends Actor implements Projectile {
  readonly kind = "grenade" as const;
  isFlammable = false;
  // Trims the 80px frame down to the pineapple.
  hitBoxModifier = {
    left: 20 / 80,
    right: 45 / 80,
    top: 27 / 80,
    bottom: 33 / 80,
  };
  protected collisionFilter = {
    category: COLLISIONS.PROJECTILE,
    mask: COLLISIONS.GROUND | COLLISIONS.PLATFORM,
  };
  private cancelFuse: () => void;

  constructor(
    private session: HogWars,
    readonly owner: HedgehogActor,
    position: Vec,
    velocity: Vec
  ) {
    super(session.game, {
      density: 0.002,
      friction: 0.6,
      frictionAir: 0,
      restitution: 0.45,
      label: "Grenade",
    });
    this.loadSpriteFrames([
      session.game.spritesManager.getSpriteFrames("weapons/grenade.png"),
    ]);
    this.setPosition(position);
    this.setVelocity(velocity);
    this.cancelFuse = session.game.clock.after(GRENADE_FUSE_MS, () => {
      this.session.explode(this.position, "grenade", this.owner);
      this.session.game.removeElement(this);
    });
    // Blink red as the fuse runs down.
    session.game.clock.after(GRENADE_FUSE_MS - 500, () => {
      gsap.to(this.sprite!, {
        tint: 0xff4040,
        duration: 0.1,
        repeat: 4,
        yoyo: true,
      });
    });
  }

  get position(): Vec {
    return this.rigidBody!.position;
  }

  get velocity(): Vec {
    return this.rigidBody!.velocity;
  }

  beforeUnload(): void {
    this.cancelFuse();
    gsap.killTweensOf(this.sprite!);
    this.session.projectiles.delete(this);
  }
}

// --- Effects. All on gsap, which runs on game time, so they pause too. ---

/** A soft dot that swells and fades: smoke, dust, the flash of a hit. */
export function puff(
  session: HogWars,
  at: Vec,
  color: number,
  radius: number,
  alpha = 0.8
): void {
  const g = new Graphics().circle(0, 0, radius).fill({ color, alpha });
  g.position.set(at.x, at.y);
  session.game.app.stage.addChild(g);
  gsap.to(g, { alpha: 0, duration: 0.35, ease: "power1.out" });
  gsap.to(g.scale, {
    x: 2.5,
    y: 2.5,
    duration: 0.35,
    ease: "power1.out",
    onComplete: () => g.destroy(),
  });
}

/** A bullet hitting something: dust, and a hot fleck in the middle. */
export function spark(session: HogWars, at: Vec): void {
  puff(session, at, 0x55504a, 4, 0.7);
  puff(session, at, 0xff8a3d, 2.5, 1);
}

/** The pop at the barrel, so every shot reads even if the round doesn't. */
export function muzzleFlash(session: HogWars, at: Vec): void {
  puff(session, at, 0xff8a3d, 5, 0.9);
  puff(session, at, 0xffffff, 2.5, 1);
}

/** The visible blast of an explosion: a flash and a ring out to its radius. */
export function blast(session: HogWars, at: Vec, radius: number): void {
  const stage = session.game.app.stage;
  const flash = new Graphics().circle(0, 0, radius * 0.6).fill(0xfff4c2);
  const ring = new Graphics()
    .circle(0, 0, radius)
    .stroke({ width: 4, color: 0xff8a3d });
  for (const g of [flash, ring]) {
    g.position.set(at.x, at.y);
    g.scale.set(0.2);
    stage.addChild(g);
    gsap.to(g, { alpha: 0, duration: 0.4, ease: "power2.out" });
    gsap.to(g.scale, {
      x: 1,
      y: 1,
      duration: 0.4,
      ease: "power2.out",
      onComplete: () => g.destroy(),
    });
  }
}

/**
 * A word that floats up and fades: "+bazooka", "KO". DOM, not pixi `Text`: the
 * engine's renderer doesn't register pixi's text pipes, and the speech bubbles
 * are DOM already.
 */
export function popText(
  session: HogWars,
  at: Vec,
  text: string,
  color: number
): void {
  const label = document.createElement("div");
  label.textContent = text;
  Object.assign(label.style, {
    position: "fixed",
    left: `${at.x}px`,
    top: `${at.y}px`,
    font: "bold 14px monospace",
    color: `#${color.toString(16).padStart(6, "0")}`,
    textShadow: "0 0 2px #000, 0 0 2px #000, 0 0 2px #000",
    whiteSpace: "nowrap",
    pointerEvents: "none",
  });
  session.game.app.canvas.parentElement?.appendChild(label);
  gsap.set(label, { xPercent: -50, yPercent: -50 });
  gsap.to(label, {
    y: -40,
    opacity: 0,
    duration: 1.1,
    ease: "power1.out",
    onComplete: () => label.remove(),
  });
}

/** Platforms the page currently offers (on screen, solid). */
export function solidPlatforms(elements: GameElement[]): SyncedPlatform[] {
  return elements.filter(
    (el): el is SyncedPlatform =>
      el instanceof SyncedPlatform && !el.rigidBody.isSensor
  );
}

/** Closest distance from a point to a body's bounding box. */
export function distanceToBounds(at: Vec, body: Matter.Body): number {
  const { min, max } = body.bounds;
  const dx = Math.max(min.x - at.x, 0, at.x - max.x);
  const dy = Math.max(min.y - at.y, 0, at.y - max.y);
  return Math.hypot(dx, dy);
}
