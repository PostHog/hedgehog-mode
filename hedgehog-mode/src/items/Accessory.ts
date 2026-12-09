import { Actor } from "../actors/Actor";
import { HedgehogModeInterface } from "../types";
import { COLLISIONS } from "../misc/collisions";
import Matter from "matter-js";
import { AvailableSpriteFrames } from "../sprites/sprites";
import {
  HedgehogActorAccessories,
  HedgehogActorAccessoryOption,
  HedgehogActorColorOption,
} from "../hedgehog-mode";
import gsap from "gsap";
import { applyAccessoryColor } from "../actors/hedgehog/colors";
import { ColorMatrixFilter } from "pixi.js";

export class Accessory extends Actor {
  public isInteractive = true;
  public isFlammable = false;

  hitBoxModifier = {
    left: 0.4,
    right: 0.4,
    top: 0.2,
    bottom: 0.5,
  };

  protected collisionFilter = {
    category: COLLISIONS.ACTOR,
    mask: COLLISIONS.PLATFORM | COLLISIONS.GROUND,
  };

  accessory: HedgehogActorAccessoryOption;
  alpha = 1;

  constructor(
    game: HedgehogModeInterface,
    options: {
      accessory: HedgehogActorAccessoryOption;
      position: Matter.Vector;
      color?: HedgehogActorColorOption | null;
    }
  ) {
    super(game, {
      density: 0.001,
      friction: 0.2,
      frictionStatic: 0,
      frictionAir: 0.01,
      restitution: 0.5,
      inertia: Infinity,
      inverseInertia: Infinity,
      label: "Inventory",
    });

    const group = HedgehogActorAccessories[options.accessory].group;

    if (group === "headwear") {
      this.hitBoxModifier.bottom = 0.6;
    } else {
      this.hitBoxModifier.bottom = 0.5;
    }

    this.accessory = options.accessory;

    const frame = this.game.spritesManager.getSpriteFrames(
      `accessories/${this.accessory}.png` as AvailableSpriteFrames
    );

    if (!frame) {
      this.game.log("Frame not found!", `accessories/${this.accessory}.png`);
      return;
    }

    this.loadSpriteFrames([frame]);
    if (options.color) {
      const filter = new ColorMatrixFilter();
      applyAccessoryColor(filter, options.color);
      this.sprite!.filters = [filter];
    }
    this.setScale(0.8);

    this.setPosition({
      x: options.position.x,
      y: options.position.y,
    });

    this.setVelocity({
      x: (0.5 - Math.random()) * 5,
      y: -5,
    });

    game.clock.after(1000, () => {
      gsap.to(this.sprite!, {
        alpha: 0,
        duration: 5,
        ease: "none",
        onComplete: () => {
          this.game.removeElement(this);
        },
      });
    });
  }
}
