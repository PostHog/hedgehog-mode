import { Sprite } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import { pizzaModeOn } from "../config";
import { popText } from "../misc/popText";
import { sample } from "../misc/utils";
import type { AvailableSpriteFrames } from "../sprites/sprites";
import type {
  GameElement,
  HedgehogModeInterface,
  UpdateTicker,
} from "../types";
import { solidPlatforms, SyncedPlatform } from "./SyncedPlatform";

// pizza/tile000 is the whole pie, tile007 the last slice.
const SLICES = 8;
// Whole to gone: somebody eats a slice every eighth of this.
const LIFETIME_MS = 24000;
const MAX_PIZZAS = 3;
const SPAWN_EVERY_MS = 5000;
// A whole pizza grows you this much; what's left of one, its share of it.
const GROWTH = 0.2;
const MAX_SCALE = 2.5;
// Then it wears off: this much of your normal size a second, until you're
// back to it. A whole pizza lasts 20s.
const SHRINK_PER_SECOND = 0.01;
// ...a step at a time: resizing rebuilds the body.
const SHRINK_STEP_MS = 1000;
// Half the size of the box a hog has to touch to eat it.
const REACH = 14;
// How high it hovers over its platform.
const HOVER = 16;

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
 * Pizza mode: up to three pizzas hover over the page's platforms, a slice
 * vanishing every few seconds, and any hog in pizza mode (`pizzaModeOn`) that
 * gets to one eats what's left and grows by its share, then slowly shrinks
 * back. Sits out Hog Wars.
 */
export class PizzaMode implements GameElement {
  isInteractive = false;
  readonly pizzas = new Set<Pizza>();
  // Full, so the first one turns up as soon as you switch it on.
  private sinceSpawn = SPAWN_EVERY_MS;
  // Hogs still bigger from pizza, and the size they shrink back to.
  readonly grown = new Map<HedgehogActor, number>();
  private sinceShrink = 0;

  constructor(readonly game: HedgehogModeInterface) {}

  /** Who eats: hogs in pizza mode, up and about. */
  eaters(): HedgehogActor[] {
    return this.game
      .getAllHedgehogs()
      .filter(
        (hog) => pizzaModeOn(hog.options) && !hog.isDead && hog.rigidBody
      );
  }

  update(ticker: UpdateTicker): void {
    this.shrink(ticker.deltaMS);
    const on =
      !this.game.hogwars &&
      this.game.getAllHedgehogs().some((hog) => pizzaModeOn(hog.options));
    if (!on) {
      [...this.pizzas].forEach((pizza) => this.game.removeElement(pizza));
      this.sinceSpawn = SPAWN_EVERY_MS;
      return;
    }
    if (this.pizzas.size >= MAX_PIZZAS) {
      this.sinceSpawn = 0;
      return;
    }
    this.sinceSpawn += ticker.deltaMS;
    if (this.sinceSpawn >= SPAWN_EVERY_MS) {
      this.sinceSpawn = 0;
      this.spawn();
    }
  }

  /** Pizza wears off, pizza mode or not. */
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
    const taken = new Set([...this.pizzas].map((pizza) => pizza.platform));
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
    // No free platform: the floor will do.
    const width = platform
      ? platform.rigidBody.bounds.max.x - platform.rigidBody.bounds.min.x
      : window.innerWidth;
    const pizza = new Pizza(
      this,
      platform,
      width * (0.1 + Math.random() * 0.8)
    );
    this.pizzas.add(pizza);
    this.game.elements.push(pizza);
  }
}

class Pizza implements GameElement {
  isInteractive = false;
  private view: Sprite;
  private age = 0;
  private slicesGone = 0;

  constructor(
    private mode: PizzaMode,
    // On a platform, `offset` px from its left edge; on the floor, at x = `offset`.
    readonly platform: SyncedPlatform | undefined,
    private offset: number
  ) {
    this.view = new Sprite(this.frame());
    // The art's visual centre in its 80px frame.
    this.view.anchor.set(36.5 / 80, 41 / 80);
    this.view.scale.set(0.45);
    this.sync();
    mode.game.app.stage.addChild(this.view);
  }

  update(ticker: UpdateTicker): void {
    const game = this.mode.game;
    this.age += ticker.deltaMS;
    const slicesGone = Math.floor(this.age / (LIFETIME_MS / SLICES));
    const platformGone =
      this.platform &&
      (this.platform.rigidBody.isSensor ||
        !game.elements.includes(this.platform));
    if (slicesGone >= SLICES || platformGone) {
      game.removeElement(this);
      return;
    }
    if (slicesGone !== this.slicesGone) {
      this.slicesGone = slicesGone;
      this.view.texture = this.frame();
    }
    this.sync();

    const { x, y } = this.view.position;
    for (const hog of this.mode.eaters()) {
      const { min, max } = hog.rigidBody!.bounds;
      if (
        x + REACH > min.x &&
        x - REACH < max.x &&
        y + REACH > min.y &&
        y - REACH < max.y
      ) {
        this.eat(hog);
        return;
      }
    }
  }

  private eat(hog: HedgehogActor): void {
    const slicesLeft = SLICES - this.slicesGone;
    const scale = Math.abs(hog.sprite!.scale.y);
    if (!this.mode.grown.has(hog)) {
      this.mode.grown.set(hog, scale);
    }
    // Growing on pizza isn't the same as turning giant: no stomping the page.
    hog.setScale(scaleAfterPizza(scale, slicesLeft), hog.isGiant);
    const percent = Math.round((GROWTH * 100 * slicesLeft) / SLICES);
    popText(this.mode.game, this.view.position, `+${percent}%`, 0xf9bd2b);
    this.mode.game.events.emit("pickup", { hog, kind: "pizza" });
    this.mode.game.removeElement(this);
  }

  private frame() {
    return this.mode.game.spritesManager.getSpriteFrames(
      `pizza/tile00${this.slicesGone}.png` as AvailableSpriteFrames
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
    this.mode.pizzas.delete(this);
    this.view.destroy();
  }
}
