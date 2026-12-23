import { Sprite } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import { collectiblesOn } from "../config";
import type { WeaponKind } from "../hogwars";
import { popText } from "../misc/popText";
import { sample } from "../misc/utils";
import type { AvailableSpriteFrames } from "../sprites/sprites";
import type {
  GameElement,
  HedgehogModeInterface,
  UpdateTicker,
} from "../types";
import { solidPlatforms, SyncedPlatform } from "./SyncedPlatform";

type CollectibleKind = "pizza" | WeaponKind;

const MAX_ON_SCREEN = 3;
const SPAWN_EVERY_MS = 5000;
// Of what spawns, this share are weapons (never more than one about at once).
const WEAPON_CHANCE = 0.3;
const WEAPON_KINDS: WeaponKind[] = ["gun", "gun", "bazooka", "grenade"];
// A weapon waits this long to be picked up, blinking for the last bit.
const WEAPON_LIFETIME_MS = 20000;
const BLINK_MS = 3000;
// pizza/tile000 is the whole pie, tile007 the last slice.
const SLICES = 8;
// Whole to gone: somebody eats a slice every eighth of this.
const PIZZA_LIFETIME_MS = 24000;
// A whole pizza grows you this much; what's left of one, its share of it.
const GROWTH = 0.2;
const MAX_SCALE = 2.5;
// Then it wears off: this much of your normal size a second, until you're
// back to it. A whole pizza lasts 20s.
const SHRINK_PER_SECOND = 0.01;
// ...a step at a time: resizing rebuilds the body.
const SHRINK_STEP_MS = 1000;
// Half the size of the box a hog has to touch to take it.
const REACH = 14;
// How high it hovers over its platform.
const HOVER = 16;
// Each art's visual centre in its 80px frame, so it sits where it looks.
// (The weapons' are WEAPONS[kind].pickupCenter, in the lazy Hog Wars chunk.)
const CENTERS: Record<CollectibleKind, { x: number; y: number }> = {
  pizza: { x: 36.5, y: 41 },
  gun: { x: 43, y: 53 },
  bazooka: { x: 45, y: 58 },
  grenade: { x: 27, y: 37 },
};

/** A hog's scale after eating a pizza with `slicesLeft` of its 8 slices. */
export function scaleAfterPizza(scale: number, slicesLeft: number): number {
  const grown = scale * (1 + (GROWTH * slicesLeft) / SLICES);
  // Never shrinks anyone: a cheat-sized giant stays one.
  return Math.max(scale, Math.min(MAX_SCALE, grown));
}

/** A pizza-grown hog's scale `ms` later, shrinking back to `base`. */
export function shrunkScale(scale: number, base: number, ms: number): number {
  return Math.max(base, scale - (base * SHRINK_PER_SECOND * ms) / 1000);
}

/**
 * Collectibles: up to three things hover over the page's platforms for hogs
 * with `collectiblesOn`. Pizzas lose a slice every few seconds, and whoever
 * gets there eats what's left and grows by its share, then slowly shrinks
 * back. Weapons are the player's to grab: fire them till they're empty.
 * Sits out Hog Wars.
 */
export class Collectibles implements GameElement {
  isInteractive = false;
  readonly items = new Set<Collectible>();
  // Full, so the first one turns up as soon as you switch it on.
  private sinceSpawn = SPAWN_EVERY_MS;
  // Hogs still bigger from pizza, and the size they shrink back to.
  readonly grown = new Map<HedgehogActor, number>();
  private sinceShrink = 0;

  constructor(readonly game: HedgehogModeInterface) {}

  /** Who can take one: hogs with collectibles on, up and about. */
  takers(): HedgehogActor[] {
    return this.game
      .getAllHedgehogs()
      .filter(
        (hog) => collectiblesOn(hog.options) && !hog.isDead && hog.rigidBody
      );
  }

  update(ticker: UpdateTicker): void {
    this.shrink(ticker.deltaMS);
    const on =
      !this.game.hogwars &&
      this.game.getAllHedgehogs().some((hog) => collectiblesOn(hog.options));
    if (!on) {
      [...this.items].forEach((item) => this.game.removeElement(item));
      this.sinceSpawn = SPAWN_EVERY_MS;
      return;
    }
    if (this.items.size >= MAX_ON_SCREEN) {
      this.sinceSpawn = 0;
      return;
    }
    this.sinceSpawn += ticker.deltaMS;
    if (this.sinceSpawn >= SPAWN_EVERY_MS) {
      this.sinceSpawn = 0;
      this.spawn();
    }
  }

  /** Pizza wears off, collectibles on or not. */
  private shrink(deltaMS: number): void {
    this.sinceShrink += deltaMS;
    if (this.sinceShrink < SHRINK_STEP_MS) {
      return;
    }
    const hogs = new Set(this.game.getAllHedgehogs());
    for (const [hog, base] of this.grown) {
      const scale = Math.abs(hog.sprite?.scale.y ?? 0);
      // Gone, or resized by something else since: not ours to shrink.
      if (!hogs.has(hog) || scale <= base) {
        this.grown.delete(hog);
        continue;
      }
      // Rebuilding the body mid-drag would drop him.
      if (hog.isDragging || hog.isDead) {
        continue;
      }
      const next = shrunkScale(scale, base, this.sinceShrink);
      hog.setScale(next, hog.isGiant);
      if (next === base) {
        this.grown.delete(hog);
      }
    }
    this.sinceShrink = 0;
  }

  private spawn(): void {
    const items = [...this.items];
    const taken = new Set(items.map((item) => item.platform));
    const platform = sample(
      solidPlatforms(this.game.elements).filter((platform) => {
        const { min, max } = platform.rigidBody.bounds;
        return (
          !taken.has(platform) &&
          max.x - min.x >= 50 &&
          min.y > 60 &&
          min.y < window.innerHeight - 40
        );
      })
    );
    const weaponAbout = items.some((item) => item.kind !== "pizza");
    const kind: CollectibleKind =
      !weaponAbout && Math.random() < WEAPON_CHANCE
        ? sample(WEAPON_KINDS)!
        : "pizza";
    // No free platform: the floor will do.
    const width = platform
      ? platform.rigidBody.bounds.max.x - platform.rigidBody.bounds.min.x
      : window.innerWidth;
    const item = new Collectible(
      this,
      kind,
      platform,
      width * (0.1 + Math.random() * 0.8)
    );
    this.items.add(item);
    this.game.elements.push(item);
  }
}

class Collectible implements GameElement {
  isInteractive = false;
  private view: Sprite;
  private age = 0;
  private slicesGone = 0;

  constructor(
    private collectibles: Collectibles,
    readonly kind: CollectibleKind,
    // On a platform, `offset` px from its left edge; on the floor, at x = `offset`.
    readonly platform: SyncedPlatform | undefined,
    private offset: number
  ) {
    this.view = new Sprite(this.frame());
    const center = CENTERS[kind];
    this.view.anchor.set(center.x / 80, center.y / 80);
    this.view.scale.set(kind === "pizza" ? 0.45 : 0.9);
    this.sync();
    collectibles.game.app.stage.addChild(this.view);
  }

  update(ticker: UpdateTicker): void {
    const game = this.collectibles.game;
    this.age += ticker.deltaMS;
    const platformGone =
      this.platform &&
      (this.platform.rigidBody.isSensor ||
        !game.elements.includes(this.platform));
    const lifetime =
      this.kind === "pizza" ? PIZZA_LIFETIME_MS : WEAPON_LIFETIME_MS;
    if (this.age >= lifetime || platformGone) {
      game.removeElement(this);
      return;
    }
    if (this.kind === "pizza") {
      const slicesGone = Math.floor(this.age / (lifetime / SLICES));
      if (slicesGone !== this.slicesGone) {
        this.slicesGone = slicesGone;
        this.view.texture = this.frame();
      }
    } else {
      const blinking =
        lifetime - this.age < BLINK_MS && Math.floor(this.age / 150) % 2;
      this.view.alpha = blinking ? 0.3 : 1;
    }
    this.sync();

    const { x, y } = this.view.position;
    for (const hog of this.collectibles.takers()) {
      // Only the player can fire: a weapon's no use to anyone else.
      if (this.kind !== "pizza" && !hog.options.player) {
        continue;
      }
      const { min, max } = hog.rigidBody!.bounds;
      if (
        x + REACH > min.x &&
        x - REACH < max.x &&
        y + REACH > min.y &&
        y - REACH < max.y
      ) {
        this.take(hog);
        return;
      }
    }
  }

  private take(hog: HedgehogActor): void {
    const game = this.collectibles.game;
    if (this.kind === "pizza") {
      const slicesLeft = SLICES - this.slicesGone;
      const scale = Math.abs(hog.sprite!.scale.y);
      if (!this.collectibles.grown.has(hog)) {
        this.collectibles.grown.set(hog, scale);
      }
      // Growing on pizza isn't the same as turning giant: no stomping the page.
      hog.setScale(scaleAfterPizza(scale, slicesLeft), hog.isGiant);
      const percent = Math.round((GROWTH * 100 * slicesLeft) / SLICES);
      popText(game, this.view.position, `+${percent}%`, 0xf9bd2b);
    } else {
      void game.giveWeapon(hog, this.kind);
      popText(game, this.view.position, `+${this.kind}`, 0xf9bd2b);
    }
    game.events.emit("pickup", { hog, kind: this.kind });
    game.removeElement(this);
  }

  private frame() {
    const name =
      this.kind === "pizza"
        ? `pizza/tile00${this.slicesGone}.png`
        : `weapons/${this.kind}.png`;
    return this.collectibles.game.spritesManager.getSpriteFrames(
      name as AvailableSpriteFrames
    );
  }

  private sync(): void {
    let x = this.offset;
    let surface = window.innerHeight;
    if (this.platform) {
      const { min, max } = this.platform.rigidBody.bounds;
      x = Math.min(max.x - REACH, Math.max(min.x + REACH, min.x + this.offset));
      surface = min.y;
    }
    const bob = Math.sin(this.age / 250) * 3;
    this.view.position.set(x, surface - HOVER + bob);
  }

  beforeUnload(): void {
    this.collectibles.items.delete(this);
    this.view.destroy();
  }
}
