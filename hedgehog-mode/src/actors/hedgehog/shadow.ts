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
// Where an edge cuts it, how long the rounded end is, in his pixels.
const TIP = 6;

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
 * on the platform and the rest, smaller and fainter, on what's below, and
 * each part ends in a rounded tip at the edge rather than a hard cut.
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
  // The surface under each column, if it's near enough to be shadowed.
  const grounds = Array.from({ length: 2 * RADIUS_X }, (_, k) => {
    const ground = groundBelow(near, x + (k - RADIUS_X + 0.5) * pixel, feet);
    return ground !== undefined && ground - feet < MAX_HEIGHT
      ? Math.round(ground)
      : undefined;
  });
  // Where each column's stretch of that surface starts and ends.
  const starts: number[] = [];
  const ends: number[] = [];
  grounds.forEach((ground, k) => {
    starts[k] = k > 0 && grounds[k - 1] === ground ? starts[k - 1] : k;
  });
  for (let k = grounds.length - 1; k >= 0; k--) {
    ends[k] = grounds[k + 1] === grounds[k] ? ends[k + 1] : k;
  }

  const columns: ShadowColumn[] = [];
  grounds.forEach((ground, k) => {
    if (ground === undefined) {
      return;
    }
    const closeness = 1 - Math.max(0, ground - feet) / MAX_HEIGHT;
    const size = SMALLEST + (1 - SMALLEST) * closeness;
    // A slice of the ellipse sized for its own surface...
    const across = (k - RADIUS_X + 0.5) / (RADIUS_X * size);
    const height = RADIUS_Y * size * Math.sqrt(Math.max(0, 1 - across ** 2));
    // ...rounded off near where an edge cuts it. Not at its own ends (the
    // ends of the row of columns): those are the ellipse's tips already.
    const fromCut = Math.min(
      starts[k] > 0 ? k - starts[k] + 0.5 : Infinity,
      ends[k] < grounds.length - 1 ? ends[k] - k + 0.5 : Infinity
    );
    const tip = TIP * size;
    const rounding =
      fromCut >= tip ? 1 : Math.sqrt(1 - ((tip - fromCut) / tip) ** 2);
    const rows = Math.round(height * rounding);
    if (rows === 0) {
      return;
    }
    columns.push({
      x: (k - RADIUS_X) * pixel,
      y: ground - rows * pixel,
      width: pixel,
      height: 2 * rows * pixel,
      alpha: Math.round(OPACITY * closeness * 100) / 100,
    });
  });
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
