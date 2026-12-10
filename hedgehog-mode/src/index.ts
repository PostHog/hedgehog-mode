export {
  HedgehogModeRenderer,
  HedgehogModeRendererContent,
} from "./HedgehogModeRenderer";
export { HedgeHogMode } from "./hedgehog-mode";
export { HogWarsArena } from "./arena/HogWarsArena";
export type { HogWarsArenaProps } from "./arena/HogWarsArena";
export * from "./types";
export type { GameEvents, HogWarsStatus } from "./misc/events";
export type { HogWarsDifficulty } from "./hogwars/difficulty";

export type {
  HedgehogActorOptions,
  HedgehogActorColorOption,
  HedgehogActorAccessoryOption,
  HedgehogActorSkinOption,
  HedgehogActorFlagOption,
  HedgehogActorFlagInfo,
  HedgehogActorAccessoryInfo,
  HedgehogActorAccessory,
  HedgehogActorWornAccessory,
} from "./actors/hedgehog/config";
export {
  HedgehogActorColorOptions,
  getRandomAccessoryCombo,
  wornAccessories,
  toAccessory,
  HedgehogActorAccessoryOptions,
  HedgehogActorSkinOptions,
  HedgehogActorFlagOptions,
  HedgehogActorFlags,
  searchFlags,
  HedgehogActorAccessories,
} from "./actors/hedgehog/config";
export { StaticHedgehog } from "./static-renderer/StaticHedgehog";
export { HedgehogCustomization } from "./ui/components/Customization";
