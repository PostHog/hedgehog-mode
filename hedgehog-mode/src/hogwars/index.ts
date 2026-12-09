// Hog Wars: the lazy chunk. Only `import()`ed (by HedgeHogMode.startHogWars),
// so overlay users who never fight never download it.
import type { HedgehogModeInterface } from "../types";
import { HogWars } from "./session";

export type { HogWars, HogWarsSnapshot } from "./session";
export type { WeaponKind } from "./weapons";

export function startHogWars(game: HedgehogModeInterface): HogWars {
  return new HogWars(game);
}
