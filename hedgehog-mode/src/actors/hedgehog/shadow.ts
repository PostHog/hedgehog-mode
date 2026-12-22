import Matter from "matter-js";
import { Graphics } from "pixi.js";
import { hitbox } from "../../ai/navigator";
import { COLLISIONS } from "../../misc/collisions";
import type { HedgehogActor } from "../Hedgehog";

// Full size: about the shadow the sprites used to have baked in under an
// unscaled hog. Black at this opacity is that grey on a white page, and still
// reads as a shadow on a dark one.
const RADIUS_X = 20;
const RADIUS_Y = 3.5;
const OPACITY = 0.2;
// Higher than this off the ground and there's no shadow; on the way down it
// grows from SMALLEST to full size and darkens.
const MAX_HEIGHT = 400;
const SMALLEST = 0.3;
// A standing hog sinks a px or two into what he's standing on.
const SINK = 4;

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

/** A blob on whatever's under the hog: faint and small up high, full on landing. */
export class HedgehogShadow {
  private readonly view = new Graphics()
    .ellipse(0, 0, RADIUS_X, RADIUS_Y)
    .fill(0x000000);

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
    const feet = hitbox(rigidBody).max.y;
    // ponytail: every body for every hog, every frame. Fine for a page's worth
    // of platforms; bucket them by x if a crowd of hogs ever makes it show.
    const ground = groundBelow(game.engine.world.bodies, x, feet);
    const closeness =
      ground === undefined ? 0 : 1 - Math.max(0, ground - feet) / MAX_HEIGHT;
    this.view.visible = sprite.visible && closeness > 0;
    if (!this.view.visible) {
      return;
    }
    const size =
      Math.abs(sprite.scale.y) * (SMALLEST + (1 - SMALLEST) * closeness);
    this.view.position.set(x, ground!);
    this.view.scale.set(size);
    this.view.alpha = OPACITY * closeness * sprite.alpha;
  }

  destroy(): void {
    this.view.destroy();
  }
}
