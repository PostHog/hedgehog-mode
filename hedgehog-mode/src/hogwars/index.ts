// Hog Wars: the lazy chunk. Only `import()`ed (by HedgeHogMode.startHogWars),
// so overlay users who never fight never download it.
import type { HedgehogModeInterface } from "../types";
import { HogWars, HogWarsRules } from "./session";

export type { HogWars, HogWarsRules, HogWarsSnapshot } from "./session";
export type { WeaponKind } from "./weapons";

export function startHogWars(
  game: HedgehogModeInterface,
  rules?: HogWarsRules
): HogWars {
  return new HogWars(game, rules);
}
