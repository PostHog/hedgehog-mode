import type { HedgehogActor } from "../actors/Hedgehog";
import { FlameActor } from "../items/Flame";
import { ShovedElement } from "../items/ShovedElement";
import { solidPlatforms } from "../items/SyncedPlatform";
import type { HedgehogModeInterface } from "../types";
import type { Vec } from "./aim";
import {
  blast,
  distanceToBounds,
  Grenade,
  muzzleFlash,
  Projectile,
  Shot,
  STEP_MS,
} from "./projectiles";
import { Weapon, WEAPONS, WeaponKind } from "./weapons";

// Explosions blow a hole in the arena's ground this big, for their splash.
const CRATER = 0.45;

/**
 * Who's holding what, and what their shots do: everything weapons and
 * projectiles ask of the game. Hog Wars is one (a round, with rules, bots and
 * a scoreboard); FreePlay is the other, for hogs that carry one about anyway.
 */
export class Armory {
  readonly projectiles = new Set<Projectile>();
  /** Downwards acceleration, px per step², from the engine's gravity. */
  readonly gravity: number;
  protected weapons = new Map<HedgehogActor, Weapon>();

  constructor(readonly game: HedgehogModeInterface) {
    const { gravity } = game.engine;
    this.gravity = gravity.y * gravity.scale * STEP_MS * STEP_MS;
  }

  /** Weapons fire. */
  get fighting(): boolean {
    return true;
  }

  /** Who shots and blasts can hit. */
  get aliveCombatants(): HedgehogActor[] {
    return [...this.weapons.keys()].filter((hog) => !hog.isDead);
  }

  /** What a hog holds when it has nothing better: what it spawns with. */
  defaultWeaponOf(_hog: HedgehogActor): WeaponKind {
    return "gun";
  }

  /** Multiplies every weapon's cooldown. */
  cooldownScaleOf(_hog: HedgehogActor): number {
    return 1;
  }

  weaponOf(hog: HedgehogActor): Weapon | undefined {
    return this.weapons.get(hog);
  }

  platforms() {
    return solidPlatforms(this.game.elements);
  }

  /** Something a HUD would show changed. */
  changed(): void {}

  /** Their weapon just ran dry: back to what they spawned with. */
  outOfAmmo(hog: HedgehogActor): void {
    this.equip(hog, this.defaultWeaponOf(hog));
  }

  equip(hog: HedgehogActor, kind: WeaponKind): Weapon {
    this.weapons.get(hog)?.destroy();
    const weapon = new Weapon(this, hog, kind);
    this.weapons.set(hog, weapon);
    hog.heldItem = weapon;
    this.changed();
    return weapon;
  }

  spawnProjectile(
    owner: HedgehogActor,
    kind: WeaponKind,
    at: Vec,
    velocity: Vec
  ): void {
    const projectile =
      WEAPONS[kind].projectile === "grenade"
        ? new Grenade(this, owner, at, velocity)
        : new Shot(this, owner, kind, at, velocity);
    this.projectiles.add(projectile);
    this.game.elements.push(projectile);
    this.game.events.emit("fire", { owner, kind });
    if (WEAPONS[kind].projectile !== "grenade") {
      muzzleFlash(this, at);
    }
  }

  /** A direct hit: knock them back, then hurt them. */
  hit(victim: HedgehogActor, damage: number, source: HedgehogActor, push: Vec) {
    if (victim.isDead) {
      return;
    }
    const velocity = victim.rigidBody!.velocity;
    victim.stagger(120 + Math.hypot(push.x, push.y) * 25);
    victim.setVelocity({
      x: velocity.x + push.x,
      y: Math.min(velocity.y, velocity.y + push.y),
    });
    victim.receiveDamage(damage, source);
  }

  /** Splash: hurt and fling every hog in range, and knock the page about. */
  explode(at: Vec, kind: WeaponKind, owner: HedgehogActor): void {
    const { splashRadius: radius, damage, knockback } = WEAPONS[kind];
    for (const hog of this.aliveCombatants) {
      const distance = distanceToBounds(at, hog.rigidBody!);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - distance / radius;
      const center = hog.rigidBody!.position;
      const away = Math.hypot(center.x - at.x, center.y - at.y) || 1;
      const push = {
        x: ((center.x - at.x) / away) * knockback * falloff,
        // Always some lift: explosions throw you, they don't slide you.
        y: (Math.min(0, center.y - at.y) / away - 0.8) * knockback * falloff,
      };
      // Rocket jumping is allowed, at a discount.
      const scale = hog === owner ? 0.5 : 1;
      this.hit(hog, damage * (0.35 + 0.65 * falloff) * scale, owner, push);
    }

    for (const platform of this.platforms()) {
      const distance = distanceToBounds(at, platform.rigidBody);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - distance / radius;
      const side = Math.sign(platform.rigidBody.position.x - at.x) || 1;
      ShovedElement.shove(
        this.game,
        platform.ref,
        { x: side * (2 + 6 * falloff), y: -(4 + 8 * falloff) },
        side * 0.15 * falloff
      );
    }

    this.game.level?.carve(at, radius * CRATER);
    this.game.events.emit("explosion", { at, kind, owner });
    FlameActor.fireBurst(this.game, at);
    blast(this, at, radius);
  }
}
