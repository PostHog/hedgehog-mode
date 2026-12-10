// What 0.1.0's config looked like to a type walker: a data registry with one
// field typed by the actor. config-boundary.test.ts checks its guard sees this.
import type { HedgehogActor } from "../../src/actors/Hedgehog";

export type LeakyAccessoryInfo = {
  createAbility?: (actor: HedgehogActor) => void;
};
