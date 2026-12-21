import type { HedgehogModeInterface } from "../../types";
import type { HedgehogActor } from "../Hedgehog";
import { CatherineWheelAbility, type HedgehogAbility } from "./abilities";
import type { HedgehogActorAccessoryOption } from "../../config";
import { wornAccessories } from "../../config";

/**
 * The accessories that do something. Lives here rather than in config.ts's
 * registry on purpose: config.ts is the pure-data module the customisation UI
 * and the extension popup import, and its types are what hosts (PostHog's
 * schema generator) walk. An ability drags in the actor and with it pixi.
 */
export const ACCESSORY_ABILITIES: Partial<
  Record<
    HedgehogActorAccessoryOption,
    (
      actor: HedgehogActor,
      game: HedgehogModeInterface,
      accessory: HedgehogActorAccessoryOption
    ) => HedgehogAbility
  >
> = {
  "catherine-wheel": (actor, game, accessory) =>
    new CatherineWheelAbility(actor, game, accessory),
};

/**
 * Owns the abilities granted by whatever a hedgehog is wearing. Diffs rather
 * than rebuilds, so an unrelated option change can't kill a firework mid-burn.
 */
export class HedgehogAccessoryAbilities {
  private abilities = new Map<HedgehogActorAccessoryOption, HedgehogAbility>();

  constructor(
    private actor: HedgehogActor,
    private game: HedgehogModeInterface
  ) {}

  /** Reconcile the built abilities with what the hog is wearing right now. */
  sync(): void {
    // Ids only: a coloured accessory is stored as `{ id, color }`.
    const worn = new Set(
      wornAccessories(this.actor.options.accessories).map(({ id }) => id)
    );

    this.abilities.forEach((ability, accessory) => {
      if (!worn.has(accessory)) {
        ability.destroy();
        this.abilities.delete(accessory);
      }
    });

    worn.forEach((accessory) => {
      if (this.abilities.has(accessory)) {
        return;
      }
      const createAbility = ACCESSORY_ABILITIES[accessory];
      if (!createAbility) {
        return;
      }
      this.abilities.set(
        accessory,
        createAbility(this.actor, this.game, accessory)
      );
    });
  }

  /** Trigger every worn ability: the `f` key (via fireAbilities) and the idle AI. */
  fire(): void {
    this.abilities.forEach((ability) => ability.fire?.());
  }

  destroy(): void {
    this.abilities.forEach((ability) => ability.destroy());
    this.abilities.clear();
  }
}
