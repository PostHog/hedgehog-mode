// The whole package: engine, renderers and customisation UI (pixi, React).
// Only need the option lists or types? Import `@posthog/hedgehog-mode/config`,
// which is everything below `./config` and none of the engine.
export * from "./config";

export {
  HedgehogModeRenderer,
  HedgehogModeRendererContent,
} from "./HedgehogModeRenderer";
export { HedgeHogMode } from "./hedgehog-mode";
export { HogWarsArena } from "./arena/HogWarsArena";
export type { HogWarsArenaProps } from "./arena/HogWarsArena";
export * from "./types";
export type {
  ArenaRun,
  GameEvent,
  GameEvents,
  HogWarsStatus,
} from "./misc/events";
export type { HogWarsDifficulty } from "./hogwars/difficulty";
export { StaticHedgehog } from "./static-renderer/StaticHedgehog";
export { HedgehogCustomization } from "./ui/components/Customization";
