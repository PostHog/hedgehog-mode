import type Matter from "matter-js";
import { Sprite } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import type { AvailableSpriteFrames } from "../sprites/sprites";
import type { GameElement, UpdateTicker } from "../types";
import type { Vec } from "./aim";
import type { HogWars } from "./session";
import { WEAPONS, WeaponKind } from "./weapons";

export type PickupKind = Exclude<WeaponKind, "gun"> | "pizza";

/** Something a pickup can sit on: a page element, or the arena's islands. */
export type PickupSpot = GameElement & { rigidBody: Matter.Body };

const LIFETIME_MS = 20000;
const BLINK_MS = 3000;
// Half the size of the box a hog has to touch to collect it.
const REACH = 14;
// How high it hovers over its surface.
const HOVER = 16;

/** The art's visual centre in its 80px frame, so it sits where it looks. */
const CENTERS: Record<PickupKind, Vec> = {
  bazooka: WEAPONS.bazooka.pickupCenter,
  grenade: WEAPONS.grenade.pickupCenter,
  pizza: { x: 36.5, y: 41 },
};

/**
 * Something to grab, hovering on top of a platform (or the floor). It's
 * pinned to its platform, so it scrolls with the page or drifts with the
 * island, and it leaves when the platform does.
 */
export class Pickup implements GameElement {
  isInteractive = false;
  private view: Sprite;
  private age = 0;
  private x: number;

  constructor(
    private session: HogWars,
    readonly kind: PickupKind,
    // Where it sits: on a platform (at `offset` px from its left edge), or on
    // the floor at x = `offset`.
    private platform: PickupSpot | undefined,
    private offset: number
  ) {
    const frame =
      kind === "pizza" ? "pizza/tile000.png" : `weapons/${kind}.png`;
    this.view = new Sprite(
      session.game.spritesManager.getSpriteFrames(
        frame as AvailableSpriteFrames
      )
    );
    const center = CENTERS[kind];
    this.view.anchor.set(center.x / 80, center.y / 80);
    this.view.scale.set(kind === "pizza" ? 0.45 : 0.9);
    this.x = offset;
    this.sync();
    session.game.app.stage.addChild(this.view);
  }

  get onPlatform(): PickupSpot | undefined {
    return this.platform;
  }

  /** Centre of the grab box. */
  get position(): Vec {
    return { x: this.view.x, y: this.view.y };
  }

  update(ticker: UpdateTicker): void {
    this.age += ticker.deltaMS;
    const platformGone =
      this.platform &&
      (this.platform.rigidBody.isSensor ||
        !this.session.game.elements.includes(this.platform));
    if (platformGone || this.age > LIFETIME_MS) {
      this.session.game.removeElement(this);
      return;
    }

    this.sync();
    const left = LIFETIME_MS - this.age;
    this.view.alpha =
      left < BLINK_MS && Math.floor(this.age / 150) % 2 ? 0.3 : 1;

    const { x, y } = this.position;
    for (const hog of this.session.aliveCombatants) {
      const { min, max } = hog.rigidBody!.bounds;
      const touching =
        x + REACH > min.x &&
        x - REACH < max.x &&
        y + REACH > min.y &&
        y - REACH < max.y;
      if (touching && this.session.collect(hog, this)) {
        this.session.game.removeElement(this);
        return;
      }
    }
  }

  private sync(): void {
    let surface =
      this.session.game.level?.groundY(this.x) ?? window.innerHeight;
    if (this.platform) {
      const { min, max } = this.platform.rigidBody.bounds;
      this.x = Math.min(
        max.x - REACH,
        Math.max(min.x + REACH, min.x + this.offset)
      );
      surface = min.y;
    }
    const bob = Math.sin(this.age / 250) * 3;
    this.view.position.set(this.x, surface - HOVER + bob);
  }

  /** For whoever wants to fetch it (bots): it's on this hog's side of the room. */
  distanceTo(hog: HedgehogActor): number {
    const p = hog.rigidBody!.position;
    return Math.hypot(this.position.x - p.x, this.position.y - p.y);
  }

  beforeUnload(): void {
    this.session.pickups.delete(this);
    this.view.destroy();
  }
}
