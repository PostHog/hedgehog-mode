import Matter from "matter-js";
import { Graphics } from "pixi.js";
import { COLLISIONS } from "../misc/collisions";
import { carryRiders, PLATFORM_HEIGHT } from "../items/SyncedPlatform";
import type { GameElement, HedgehogModeInterface } from "../types";

/**
 * A grassy island drifting over the arena, like the-game's: stand on it and
 * it carries you, jump up through it, drop down through it, blow it up. Moves
 * on game time, so it stops when the game's paused.
 */

const GRASS_COLOURS = [0x6f8d4f, 0x4e7227, 0x326a1f];
const SOIL = 0x6e563e;
const SOIL_DARK = 0x4f3a28;
const CELL = 6;

/**
 * Where it goes: from the middle of its path (its left edge and top there),
 * `swing` either way across and `lift` either way up and down, a sine each.
 * `twist` is how far apart the two run: 0 or a half turn is a straight line
 * (up and down, across, or a diagonal), a quarter turn is a loop.
 */
export type Path = {
  x: number;
  y: number;
  width: number;
  swing: number;
  lift: number;
  twist: number;
  periodMs: number;
  phase: number;
};

export class FloatingPlatform implements GameElement {
  isInteractive = false;
  rigidBody: Matter.Body;
  private view = new Graphics();

  constructor(
    private game: HedgehogModeInterface,
    readonly path: Path,
    random: () => number
  ) {
    const start = this.at(game.clock.now);
    this.rigidBody = Matter.Bodies.rectangle(
      start.x + path.width / 2,
      start.y + PLATFORM_HEIGHT / 2,
      path.width,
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

  /** Its left edge and top at `now` (game time). */
  at(now: number): Matter.Vector {
    const { x, y, swing, lift, twist, periodMs, phase } = this.path;
    const angle = (now / periodMs) * Math.PI * 2 + phase;
    return {
      x: x + swing * Math.sin(angle),
      y: y + lift * Math.sin(angle + twist),
    };
  }

  update(): void {
    const { x, y } = this.at(this.game.clock.now);
    const position = {
      x: x + this.path.width / 2,
      y: y + PLATFORM_HEIGHT / 2,
    };
    const dx = position.x - this.rigidBody.position.x;
    const dy = position.y - this.rigidBody.position.y;
    Matter.Body.setPosition(this.rigidBody, position);
    carryRiders(this.game, this, dx, dy);
    this.view.position.set(Math.round(x), Math.round(y));
  }

  beforeUnload(): void {
    this.view.destroy();
  }

  /** Pixel art: a grass cap, soil, and a jagged underside. */
  private draw(random: () => number): void {
    const g = this.view;
    const { width } = this.path;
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
