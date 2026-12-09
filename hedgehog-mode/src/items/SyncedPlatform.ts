import { COLLISIONS } from "../misc/collisions";
import { HedgehogModeInterface, GameElement } from "../types";
import Matter from "matter-js";

export const PLATFORM_HEIGHT = 5;
// A platform that moves at most this far in a frame (an animated element,
// say) carries whoever's standing on it. Further (scrolling) leaves them be.
const CARRY_MAX = 4;

export class SyncedPlatform implements GameElement {
  rigidBody: Matter.Body;
  isInteractive = false;
  lastRect: DOMRect | null = null;

  constructor(
    private game: HedgehogModeInterface,
    public ref: HTMLElement
  ) {
    // update just once to set the sprite initial position

    const rect = this.ref.getBoundingClientRect();

    this.rigidBody = Matter.Bodies.rectangle(
      rect.x + rect.width / 2,
      rect.y + PLATFORM_HEIGHT / 2,
      rect.width,
      PLATFORM_HEIGHT,
      {
        isStatic: true,
        isSensor: true,
        label: "SyncedPlatform",
        collisionFilter: {
          category: COLLISIONS.PLATFORM,
          mask: COLLISIONS.PLATFORM | COLLISIONS.ACTOR | COLLISIONS.PROJECTILE,
        },
      }
    );

    Matter.Composite.add(this.game.engine.world, this.rigidBody);
  }

  update(): void {
    const rect = this.ref.getBoundingClientRect();

    if (
      this.lastRect &&
      this.lastRect.x === rect.x &&
      this.lastRect.y === rect.y &&
      this.lastRect.width === rect.width &&
      this.lastRect.height === rect.height
    ) {
      return;
    }

    this.lastRect = rect;

    const isOffScreen =
      rect.y > this.game.app.screen.height ||
      rect.x > this.game.app.screen.width ||
      rect.y + rect.height < 0 ||
      rect.x + rect.width < 0;

    const from = { ...this.rigidBody.position };
    Matter.Body.setPosition(this.rigidBody, {
      x: rect.x + rect.width / 2,
      y: rect.y + PLATFORM_HEIGHT / 2,
    });
    const dx = this.rigidBody.position.x - from.x;
    const dy = this.rigidBody.position.y - from.y;
    if (
      !isOffScreen &&
      Math.abs(dx) <= CARRY_MAX &&
      Math.abs(dy) <= CARRY_MAX
    ) {
      // Matter doesn't carry what's resting on a static body it teleports:
      // riders would slide off, or drop a pixel and "fall" every frame.
      for (const hog of this.game.getAllHedgehogs()) {
        if (hog.rigidBody && !hog.isDragging && hog.isOn(this)) {
          Matter.Body.translate(hog.rigidBody, { x: dx, y: dy });
        }
      }
    }

    // TODO: Fix resizing of body

    this.rigidBody.isSensor = isOffScreen;
  }
}

/** Platforms the page currently offers (on screen, solid). */
export function solidPlatforms(elements: GameElement[]): SyncedPlatform[] {
  return elements.filter(
    (el): el is SyncedPlatform =>
      el instanceof SyncedPlatform && !el.rigidBody.isSensor
  );
}
