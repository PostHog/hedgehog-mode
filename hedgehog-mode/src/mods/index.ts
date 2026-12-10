import type { Container } from "pixi.js";
import type { ReactNode } from "react";
import type { GameElement, HedgehogModeInterface, Level } from "../types";
import { monsoon } from "./monsoon/Monsoon";

/**
 * Mods change how the arena plays without the engine knowing they're there.
 * Each one is listed here and can be switched off on the title screen (the
 * choice is saved). A mod starts with every run and goes with it. While it
 * runs it's a GameElement like any other, so pause and game speed just work.
 */
export type Mod = {
  /** Its key for saved settings. */
  id: string;
  name: string;
  start: (context: ModContext) => RunningMod;
};

export type RunningMod = GameElement & {
  /** Words to type during a run. */
  cheats?: Record<string, () => void>;
  /** Its line in the HUD, under the wave. */
  hud?: () => ReactNode;
};

/** What the arena hands a mod. */
export type ModContext = {
  game: HedgehogModeInterface;
  level: Level;
  /** Behind everything (in front of the sky only), and in front of everything. */
  back: Container;
  front: Container;
  /** Tint everything between the two: the ground, the hogs, the lot. */
  tintWorld: (color: number) => void;
  /** Where its sounds go, once the browser allows sound. Mute and pause apply. */
  audio: () => AudioNode | undefined;
  /** Every element of a kind, e.g. `find(FlameActor)`. */
  find: <E>(kind: abstract new (...args: never[]) => E) => E[];
};

export const MODS: Mod[] = [monsoon];
