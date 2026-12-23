import type { Graphics } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import { FlameActor } from "../items/Flame";
import { ShovedElement } from "../items/ShovedElement";
import { solidPlatforms } from "../items/SyncedPlatform";
import type { HedgehogModeInterface } from "../types";
import { segmentHitsBox, Vec } from "./aim";
import {
  blast,
  distanceToBounds,
  Grenade,
  GRENADE_FUSE_MS,
  muzzleFlash,
  Projectile,
  Shot,
  STEP_MS,
} from "./projectiles";
import { Weapon, WEAPONS, WeaponKind } from "./weapons";

// About half a grenade, so its lob's drawn landing where its edge does.
const GRENADE_RADIUS = 8;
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
  /** The trigger's held on a grenade: show the lob, throw on release. */
  protected lobbing = false;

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

  /**
   * A grenade's pressed trigger: the lob shows (see `drawLob`) till it's let
   * go. Anything else fires as usual. True if it's a lob.
   */
  protected startLob(hog: HedgehogActor): boolean {
    this.lobbing = this.weapons.get(hog)?.definition.projectile === "grenade";
    return this.lobbing;
  }

  /** Let go: throw it, unless the press was called off (blur, cancel). */
  protected endLob(hog: HedgehogActor | undefined, throwIt: boolean): void {
    if (this.lobbing && throwIt && hog && !hog.isDead) {
      hog.fireAbilities();
    }
    this.lobbing = false;
  }

  /**
   * The lob, dotted: from his paw to wherever the grenade first lands, or goes
   * off. Like the grenade, it goes up through platforms and lands on top.
   */
  protected drawLob(g: Graphics, hog: HedgehogActor | undefined): void {
    const weapon = hog && this.weapons.get(hog);
    if (!this.lobbing || !weapon?.aim || hog!.isDead) {
      return;
    }
    // Page platforms, the arena's floating islands, and the floor.
    const solid = [
      ...this.platforms().map((p) => p.rigidBody.bounds),
      ...this.game.elements
        .filter((el) => el.rigidBody?.label === "FloatingPlatform")
        .map((el) => el.rigidBody!.bounds),
    ];
    const path = weapon.flightPath(
      (from, to) => {
        // Swept: page platforms are thinner than a step.
        const hits =
          to.y > from.y
            ? solid
                .map((b) => segmentHitsBox(from, to, b, GRENADE_RADIUS))
                .filter((hit) => hit !== null)
            : [];
        if (hits.length) {
          return Math.min(...hits);
        }
        const { x, y } = to;
        const ground = this.game.level?.groundY(x) ?? window.innerHeight;
        const over = y + GRENADE_RADIUS - ground;
        if (over >= 0) {
          return Math.max(0, 1 - over / Math.max(over, y - from.y));
        }
        return x < 0 || x > window.innerWidth ? 1 : null;
      },
      Math.round(GRENADE_FUSE_MS / STEP_MS)
    );
    path.forEach(({ x, y }, i) => {
      if (i % 3 === 2 || i === path.length - 1) {
        const size = i === path.length - 1 ? 4 : 2;
        g.rect(
          Math.round(x) - size / 2 - 1,
          Math.round(y) - size / 2 - 1,
          size + 2,
          size + 2
        ).fill({ color: 0x000000, alpha: 0.5 });
        g.rect(
          Math.round(x) - size / 2,
          Math.round(y) - size / 2,
          size,
          size
        ).fill(0xffffff);
      }
    });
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
