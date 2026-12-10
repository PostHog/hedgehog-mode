import Matter from "matter-js";
import { Graphics } from "pixi.js";
import { COLLISIONS } from "../misc/collisions";
import { carryRiders, PLATFORM_HEIGHT } from "../items/SyncedPlatform";
import type { GameElement, HedgehogModeInterface } from "../types";

/**
 * A grassy island bobbing up and down over the arena, like the-game's: stand
 * on it and it carries you, jump up through it, drop down through it, blow it
 * up. Bobs on game time, so it stops when the game's paused.
 */

const GRASS_COLOURS = [0x6f8d4f, 0x4e7227, 0x326a1f];
const SOIL = 0x6e563e;
const SOIL_DARK = 0x4f3a28;
const CELL = 6;

export type Bob = {
  x: number;
  width: number;
  /** The highest and lowest its top goes. */
  high: number;
  low: number;
  periodMs: number;
  phase: number;
};

export class FloatingPlatform implements GameElement {
  isInteractive = false;
  rigidBody: Matter.Body;
  private view = new Graphics();

  constructor(
    private game: HedgehogModeInterface,
    readonly bob: Bob,
    random: () => number
  ) {
    this.rigidBody = Matter.Bodies.rectangle(
      bob.x + bob.width / 2,
      this.topAt(game.clock.now) + PLATFORM_HEIGHT / 2,
      bob.width,
      PLATFORM_HEIGHT,
      {
        isStatic: true,
        // One-way, like the page's platforms (see Hedgehog, navigator).
        label: "FloatingPlatform",
        collisionFilter: {
          category: COLLISIONS.PLATFORM,
          mask: COLLISIONS.PLATFORM | COLLISIONS.ACTOR | COLLISIONS.PROJECTILE,
        },
      }
    );
    Matter.Composite.add(game.engine.world, this.rigidBody);
    this.draw(random);
    // Behind the hogs, in front of the ground.
    game.app.stage.addChildAt(this.view, 1);
    this.update();
  }

  /** Where its top is at `now` (game time). */
  topAt(now: number): number {
    const { high, low, periodMs, phase } = this.bob;
    const t = Math.sin((now / periodMs) * Math.PI * 2 + phase);
    return high + ((low - high) * (t + 1)) / 2;
  }

  update(): void {
    const from = this.rigidBody.position.y;
    const top = this.topAt(this.game.clock.now);
    Matter.Body.setPosition(this.rigidBody, {
      x: this.bob.x + this.bob.width / 2,
      y: top + PLATFORM_HEIGHT / 2,
    });
    carryRiders(this.game, this, 0, this.rigidBody.position.y - from);
    this.view.position.set(this.bob.x, Math.round(top));
  }

  beforeUnload(): void {
    this.view.destroy();
  }

  /** Pixel art: a grass cap, soil, and a jagged underside. */
  private draw(random: () => number): void {
    const g = this.view;
    const { width } = this.bob;
    const cells = width / CELL;
    for (let i = 0; i < cells; i++) {
      const x = i * CELL;
      // Stepped ends: the outer columns are shorter.
      const edge = Math.min(i, cells - 1 - i);
      const inset = edge === 0 ? 4 : edge === 1 ? 2 : 0;
      const depth = edge === 0 ? 12 : 18 + Math.floor(random() * 3) * CELL;
      g.rect(x, inset, CELL, depth - inset).fill(
        depth > 18 && random() < 0.5 ? SOIL_DARK : SOIL
      );
      g.rect(x, inset, CELL, 8 - inset / 2).fill(
        GRASS_COLOURS[Math.floor(random() * GRASS_COLOURS.length)]
      );
    }
  }
}
