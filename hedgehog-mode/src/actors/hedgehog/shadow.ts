import Matter from "matter-js";
import { Graphics } from "pixi.js";
import { hitbox } from "../../ai/navigator";
import { COLLISIONS } from "../../misc/collisions";
import type { HedgehogActor } from "../Hedgehog";

// In the hog's own pixels, at full size: about the shadow the sprites used to
// have baked in. Black at this opacity is that grey on a white page, and still
// reads as a shadow on a dark one.
const RADIUS_X = 20;
const RADIUS_Y = 3;
const OPACITY = 0.2;
// Higher than this off the ground and there's no shadow; on the way down it
// grows from SMALLEST to full size and darkens.
const MAX_HEIGHT = 400;
const SMALLEST = 0.3;
// A standing hog sinks a px or two into what he's standing on.
const SINK = 4;

export type ShadowColumn = {
  /** From the hog's centre. */
  x: number;
  y: number;
  width: number;
  height: number;
  alpha: number;
};

/**
 * The top of the nearest ground or platform at or below `feet` under `x`. Not
 * the nav graph's surfaces: those lag a scrolling page by a rebuild and are
 * trimmed at the ends, so the shadow would trail behind and drop off edges.
 */
export function groundBelow(
  bodies: Matter.Body[],
  x: number,
  feet: number
): number | undefined {
  let top: number | undefined;
  for (const body of bodies) {
    const { min, max } = body.bounds;
    if (
      body.collisionFilter.category! &
        (COLLISIONS.GROUND | COLLISIONS.PLATFORM) &&
      !body.isSensor &&
      x >= min.x &&
      x <= max.x &&
      min.y >= feet - SINK &&
      (top === undefined || min.y < top)
    ) {
      top = min.y;
    }
  }
  return top;
}

/**
 * The shadow as columns one of the hog's pixels wide (so it's as blocky as he
 * is), each on whatever is under it. Half over an edge, he throws part of it
 * on the platform and the rest, smaller and fainter, on what's below.
 */
export function shadowColumns(
  bodies: Matter.Body[],
  x: number,
  feet: number,
  pixel: number
): ShadowColumn[] {
  const reach = RADIUS_X * pixel;
  const near = bodies.filter(
    (b) => b.bounds.max.x >= x - reach && b.bounds.min.x <= x + reach
  );
  const columns: ShadowColumn[] = [];
  for (let i = -RADIUS_X; i < RADIUS_X; i++) {
    const ground = groundBelow(near, x + (i + 0.5) * pixel, feet);
    const closeness =
      ground === undefined ? 0 : 1 - Math.max(0, ground - feet) / MAX_HEIGHT;
    if (closeness <= 0) {
      continue;
    }
    // Each column is a slice of the ellipse sized for its own surface.
    const size = SMALLEST + (1 - SMALLEST) * closeness;
    const across = (i + 0.5) / (RADIUS_X * size);
    const rows = Math.round(
      RADIUS_Y * size * Math.sqrt(Math.max(0, 1 - across * across))
    );
    if (rows === 0) {
      continue;
    }
    columns.push({
      x: i * pixel,
      y: Math.round(ground!) - rows * pixel,
      width: pixel,
      height: 2 * rows * pixel,
      alpha: Math.round(OPACITY * closeness * 100) / 100,
    });
  }
  return columns;
}

/** A blocky blob on whatever's under the hog: faint and small up high, full on landing. */
export class HedgehogShadow {
  private readonly view = new Graphics();
  // What's drawn, so a hog walking along one surface doesn't redraw it.
  private drawn = "";

  constructor(private readonly hog: HedgehogActor) {
    // Straight under the body, so everything he wears or holds is above it.
    const stage = hog.game.app.stage;
    stage.addChildAt(this.view, stage.getChildIndex(hog.sprite!));
  }

  update(): void {
    const { sprite, rigidBody, game } = this.hog;
    if (!sprite || !rigidBody) {
      return;
    }
    const x = rigidBody.position.x;
    // ponytail: every body for every hog, every frame (then a handful per
    // column). Fine for a page's worth of platforms; bucket them by x if a
    // crowd of hogs ever makes it show.
    const columns = sprite.visible
      ? shadowColumns(
          game.engine.world.bodies,
          x,
          hitbox(rigidBody).max.y,
          Math.abs(sprite.scale.y)
        )
      : [];
    this.view.visible = columns.length > 0;
    if (!this.view.visible) {
      return;
    }
    this.view.position.set(x, 0);
    this.view.alpha = sprite.alpha;

    const key = columns
      .map((c) => `${c.x},${c.y},${c.height},${c.alpha}`)
      .join(";");
    if (key === this.drawn) {
      return;
    }
    this.drawn = key;
    this.view.clear();
    for (const c of columns) {
      this.view.rect(c.x, c.y, c.width, c.height).fill({
        color: 0x000000,
        alpha: c.alpha,
      });
    }
  }

  destroy(): void {
    this.view.destroy();
  }
}
