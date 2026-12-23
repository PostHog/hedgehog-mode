// Hog Wars: the lazy chunk. Only `import()`ed (by HedgeHogMode.startHogWars),
// so overlay users who never fight never download it.
import type { HedgehogModeInterface } from "../types";
import { FreePlay } from "./freeplay";
import { HogWars, HogWarsRules } from "./session";

export type { HogWars, HogWarsRules, HogWarsSnapshot } from "./session";
export type { WeaponKind } from "./weapons";
export type { FreePlay } from "./freeplay";

/** Weapons outside Hog Wars; see FreePlay. `onStop` hears when it ends itself. */
export function startFreePlay(
  game: HedgehogModeInterface,
  onStop: () => void
): FreePlay {
  return new FreePlay(game, onStop);
}

export function startHogWars(
  game: HedgehogModeInterface,
  rules?: HogWarsRules
): HogWars {
  return new HogWars(game, rules);
}
