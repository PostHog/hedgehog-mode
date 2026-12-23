import { Container, Point, Sprite } from "pixi.js";
import type { HedgehogActor, HeldItem } from "../actors/Hedgehog";
import type { UpdateTicker } from "../types";
import type { AvailableSpriteFrames } from "../sprites/sprites";
import { BODY_Y_OFFSETS } from "../sprites/body-offsets";
import { flightPath, gaussian, lobVelocity, Vec } from "./aim";
import type { Armory } from "./armory";

export type WeaponKind = "gun" | "bazooka" | "grenade";

export type WeaponDefinition = {
  /** Bullets and rockets fly straight; a grenade is a bouncing body on a fuse. */
  projectile: "bullet" | "rocket" | "grenade";
  /** Launch speed, px per 60Hz step. */
  speed: number;
  damage: number;
  /** Splash damage radius in px; 0 for direct hits only. */
  splashRadius: number;
  /** Velocity added to whoever it hits (at the centre, for splash). */
  knockback: number;
  cooldownMs: number;
  ammo: number;
  /** Random spread either side, in radians (one standard deviation). */
  spread: number;
  /** Kick back on the shooter, px per step. */
  recoil: number;
  /** Distance band bots try to fight from, px. */
  range: [number, number];
  /**
   * Held-sprite geometry, in the 80px hog frame the `-held` art is drawn in:
   * the paw (the tilt pivot) and the muzzle (where shots leave).
   */
  grip: Vec;
  muzzle: Vec;
  /** How far the held weapon tilts toward its target, either way, radians. */
  maxTilt: number;
  /** The pickup art's visual centre, in its 80px frame. */
  pickupCenter: Vec;
};

/** Every weapon. Add one here, plus `weapons/<kind>.png` and `-held.png` art. */
export const WEAPONS: Record<WeaponKind, WeaponDefinition> = {
  gun: {
    projectile: "bullet",
    speed: 24,
    damage: 8,
    splashRadius: 0,
    knockback: 2.5,
    cooldownMs: 180,
    ammo: Infinity,
    spread: 0.03,
    recoil: 0,
    range: [140, 480],
    grip: { x: 32, y: 53 },
    muzzle: { x: 61, y: 50 },
    maxTilt: 0.6,
    pickupCenter: { x: 43, y: 53 },
  },
  bazooka: {
    projectile: "rocket",
    speed: 13,
    damage: 45,
    splashRadius: 90,
    knockback: 12,
    cooldownMs: 900,
    ammo: 6,
    spread: 0.01,
    recoil: 3,
    range: [200, 650],
    grip: { x: 32, y: 53 },
    muzzle: { x: 67, y: 52 },
    maxTilt: 0.5,
    pickupCenter: { x: 45, y: 58 },
  },
  grenade: {
    projectile: "grenade",
    // At least: see MAX_LOB_SPEED.
    speed: 15,
    damage: 55,
    splashRadius: 110,
    knockback: 14,
    cooldownMs: 650,
    ammo: 5,
    spread: 0.04,
    recoil: 0,
    range: [150, 420],
    // Held up by the paw, ready to lob: no tilt.
    grip: { x: 28, y: 44 },
    muzzle: { x: 28, y: 32 },
    maxTilt: 0,
    pickupCenter: { x: 27, y: 37 },
  },
};

const FRAME = 80;
// Lobs with nothing to aim at go out at this angle above the horizontal.
const DEFAULT_LOB_ANGLE = 0.6;
// Aimed further than its usual speed goes, a grenade's thrown harder, up to
// this: ~1150px straight up, so the top of most screens from the floor.
const MAX_LOB_SPEED = 36;

/**
 * A weapon in a hog's paws. The `-held` art already includes the paw gripping
 * it and is drawn in the hog's own 80px frame, so laid over the normal body it
 * reads as held, on every skin, with no armless body sprites. Pinned to the
 * body each frame like the flag (following its bob), and tilted toward `aim`.
 */
export class Weapon implements HeldItem {
  readonly definition: WeaponDefinition;
  ammo: number;
  /** World point to aim at. Null fires straight ahead (or lobs, for grenades). */
  aim: Vec | null = null;
  private lastFiredAt = -Infinity;
  private container = new Container();
  private sprite: Sprite;
  private tilt = 0;
  private kick = 0;
  private destroyed = false;

  constructor(
    private session: Armory,
    private hog: HedgehogActor,
    readonly kind: WeaponKind
  ) {
    this.definition = WEAPONS[kind];
    this.ammo = this.definition.ammo;
    const { grip } = this.definition;
    this.sprite = new Sprite(
      session.game.spritesManager.getSpriteFrames(
        `weapons/${kind}-held.png` as AvailableSpriteFrames
      )
    );
    this.sprite.anchor.set(grip.x / FRAME, grip.y / FRAME);
    this.sprite.position.set(grip.x - FRAME / 2, grip.y - FRAME / 2);
    this.container.addChild(this.sprite);
    // Just above the body, like the flag: a sibling, so the hog's colour
    // filter doesn't recolour the weapon.
    const stage = session.game.app.stage;
    stage.addChildAt(this.container, stage.getChildIndex(hog.sprite!) + 1);
    this.update({ deltaMS: 0, deltaTime: 0 });
  }

  get ready(): boolean {
    return (
      this.session.game.clock.now - this.lastFiredAt >=
      this.definition.cooldownMs * this.session.cooldownScaleOf(this.hog)
    );
  }

  private get facing(): 1 | -1 {
    return this.hog.getDirection() === "left" ? -1 : 1;
  }

  fire(): void {
    if (
      this.destroyed ||
      this.hog.isDead ||
      !this.ready ||
      this.ammo <= 0 ||
      !this.session.fighting
    ) {
      return;
    }
    this.lastFiredAt = this.session.game.clock.now;
    if (this.aim) {
      // Turn to it first, and re-pin the weapon, so the shot leaves the front.
      const x = this.hog.rigidBody!.position.x;
      this.hog.setDirection(this.aim.x < x ? "left" : "right");
      this.update({ deltaMS: 0, deltaTime: 0 });
    }
    const { spread, recoil } = this.definition;
    const muzzle = this.muzzle();
    let velocity = this.launch(muzzle);
    const jitter = gaussian(spread);
    velocity = {
      x: velocity.x * Math.cos(jitter) - velocity.y * Math.sin(jitter),
      y: velocity.x * Math.sin(jitter) + velocity.y * Math.cos(jitter),
    };

    this.session.spawnProjectile(this.hog, this.kind, muzzle, velocity);
    this.kick = 4;
    if (recoil) {
      const body = this.hog.rigidBody!;
      this.hog.setVelocity({
        x: body.velocity.x - Math.sign(velocity.x) * recoil,
        y: body.velocity.y,
      });
    }
    this.ammo--;
    if (this.ammo <= 0) {
      this.session.outOfAmmo(this.hog);
    }
    this.session.changed();
  }

  /** How a shot leaves `muzzle`, before spread: at the aim, or straight ahead. */
  private launch(muzzle: Vec): Vec {
    const { projectile, speed } = this.definition;
    if (projectile === "grenade") {
      return this.aim
        ? lobVelocity(
            muzzle,
            this.aim,
            speed,
            MAX_LOB_SPEED,
            this.session.gravity
          )
        : {
            x: this.facing * speed * Math.cos(DEFAULT_LOB_ANGLE),
            y: -speed * Math.sin(DEFAULT_LOB_ANGLE),
          };
    }
    const angle = this.aim
      ? Math.atan2(this.aim.y - muzzle.y, this.aim.x - muzzle.x)
      : this.facing > 0
        ? 0
        : Math.PI;
    return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
  }

  /** Where a throw would go now, for `steps` or till its `landing`: the lob. */
  flightPath(
    landing: (from: Vec, to: Vec) => number | null,
    steps: number
  ): Vec[] {
    const muzzle = this.muzzle();
    const velocity = this.launch(muzzle);
    return flightPath(muzzle, velocity, this.session.gravity, landing, steps);
  }

  /** Where shots leave, in world space. */
  muzzle(): Vec {
    const { grip, muzzle } = this.definition;
    const point = this.sprite.toGlobal(
      new Point(muzzle.x - grip.x, muzzle.y - grip.y)
    );
    return { x: point.x, y: point.y };
  }

  update(ticker: UpdateTicker): void {
    const body = this.hog.sprite;
    if (this.destroyed || !body) {
      return;
    }
    const container = this.container;
    container.visible = body.visible && !this.hog.isDead;
    if (!container.visible) {
      return;
    }

    const skin = this.hog.options.skin ?? "default";
    const offset =
      (BODY_Y_OFFSETS[skin]?.[this.hog.currentSprite]?.[body.currentFrame] ??
        0) * body.scale.y;
    container.position.set(body.x, body.y + offset);
    container.scale.copyFrom(body.scale);
    container.alpha = body.alpha;

    // Tilt in the hog's own facing space: the container mirrors with him, so a
    // positive tilt points the muzzle down whichever way he faces.
    let target = 0;
    if (this.aim && this.definition.maxTilt) {
      const dx = (this.aim.x - container.x) * this.facing;
      const dy = this.aim.y - container.y;
      const max = this.definition.maxTilt;
      target = Math.max(-max, Math.min(max, Math.atan2(dy, Math.max(dx, 1))));
    }
    const blend = Math.min(1, ticker.deltaMS / 60);
    this.tilt += (target - this.tilt) * blend;
    this.kick *= Math.max(0, 1 - ticker.deltaMS / 80);
    this.sprite.rotation = this.tilt;
    this.sprite.x = this.definition.grip.x - FRAME / 2 - this.kick;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.container.destroy({ children: true });
  }
}
