import type { CSSProperties } from "react";
import type Matter from "matter-js";
import { AnimatedSprite, Application } from "pixi.js";
import type { SpritesManager } from "./sprites/sprites";
import type { HedgehogActor } from "./actors/Hedgehog";
import {
  HedgehogActorAccessoryOption,
  HedgehogActorColorOption,
  HedgehogActorOptions,
} from "./config";
import type { GameStateManager } from "./state";
import { HedgehogGhostActor } from "./actors/Ghost";
import { Accessory } from "./items/Accessory";
import type { GameClock } from "./misc/clock";
import type { Navigator } from "./ai/navigator";
import type { EventBus, GameEvent, GameEvents } from "./misc/events";
import type { HogWars, WeaponKind } from "./hogwars";
import type { HogWarsRules, HogWarsStopOptions } from "./hogwars/session";
import type { Hundy } from "./hundy";
import type { HogWarsDifficulty } from "./hogwars/difficulty";

export type { HedgehogActor };

export type UpdateTicker = {
  deltaMS: number;
  deltaTime: number;
};

export type GameElement = {
  readonly sprite?: AnimatedSprite;
  readonly rigidBody?: Matter.Body | null;
  onCollisionStart?: (element: GameElement, pair: Matter.Pair) => void;
  onCollisionEnd?: (element: GameElement, pair: Matter.Pair) => void;
  beforeUnload?: () => void;
  update: (ticker: UpdateTicker) => void;
  isInteractive: boolean;
  isFlammable?: boolean;
};

export type HedgehogModeGameState = {
  options: HedgehogActorOptions;
  /** The last Hog Wars difficulty picked. */
  hogWarsDifficulty?: HogWarsDifficulty;
  /** Sound effects for Hog Wars on the page. Off unless you turn them on. */
  hogWarsSound?: boolean;
};

export type HedgehogModeConfig = {
  assetsUrl: string;
  platforms?: {
    // Argument passed to document.querySelectorAll to find items to be used as platforms
    selector?: string;
    // Padding around the viewport to sync platforms
    viewportPadding?: {
      top?: number;
      bottom?: number;
      left?: number;
      right?: number;
    };
    // Minimum width of the platform to be synced - default to 10px
    minWidth?: number;
    // Maximum number of platforms to be synced - default to 500
    maxNumberOfPlatforms?: number;
    // Sync frequency in milliseconds - default to 1000ms
    syncFrequency?: number;
  };
  state?: HedgehogModeGameState;
  // Called whenever the engine persists its state (initial spawn, in-app
  // customization, friends changing). When provided, the engine hands persistence
  // entirely to the host and does NOT touch localStorage — pair it with `state` for
  // the initial value. Browser extensions use this to store state in chrome.storage,
  // which (unlike the host page's per-origin localStorage) survives navigation across
  // origins and syncs across windows, sessions and even devices.
  onStateChange?: (state: HedgehogModeGameState) => void;
  onQuit?: (game: HedgehogModeInterface) => void;
  /**
   * Hears everything the game announces (see GameEvents): for analytics, say.
   * The full-screen game opened from this config reports here too, so check
   * `game.options.arena` to tell them apart.
   */
  onEvent?: (event: GameEvent, game: HedgehogModeInterface) => void;
  /**
   * The full-screen game (see `HogWarsArena`, which sets it): no page
   * platforms, ground, friends or cheats, and the canvas always takes the
   * mouse. The arena brings its own ground.
   */
  arena?: boolean;
};

/** The ground in the full-screen game: hills you can blow holes in. */
export type Level = {
  /** Top of the ground at `x`. */
  groundY: (x: number) => number;
  /** How far along from→to (0 to 1) the line first goes into the ground, or null. */
  hit: (from: Matter.Vector, to: Matter.Vector) => number | null;
  /** A crater: the ground inside the circle goes. */
  carve: (at: Matter.Vector, radius: number) => void;
  /** A hog walking into a low step goes up it, like stairs. */
  climb: (body: Matter.Body, direction: number) => void;
};

export type HedgehogModeInterface = {
  options: HedgehogModeConfig;
  app: Application;
  engine: Matter.Engine;
  pointerEventsEnabled: boolean;
  spritesManager: SpritesManager;
  elapsed?: number;
  elements: GameElement[];
  spawnHedgehog: (options?: HedgehogActorOptions) => HedgehogActor;
  spawnHedgehogGhost: (position: Matter.Vector) => HedgehogGhostActor;
  spawnAccessory: (
    accessory: HedgehogActorAccessoryOption,
    position: Matter.Vector,
    color?: HedgehogActorColorOption | null
  ) => Accessory;
  getAllHedgehogs: () => HedgehogActor[];
  getPlayableHedgehog: () => HedgehogActor | undefined;
  removeElement: (element: GameElement) => void;
  log: (...args: unknown[]) => void;
  setSpeed: (speed: number) => void;
  /** Game time: pauses with `setSpeed(0)`. Use it for gameplay timers. */
  clock: GameClock;
  /** The platform graphs hogs find their way around with. */
  nav: Navigator;
  /** The ctrl+d ×5 debug view is on. */
  isDebugging: boolean;
  events: EventBus<GameEvents>;
  /** The running Hog Wars session, if there is one. */
  hogwars?: HogWars;
  /** Arm a hog outside Hog Wars: he picked a weapon up. */
  giveWeapon(hog: HedgehogActor, kind: WeaponKind): Promise<void>;
  /** Where the mouse last was, in page (= world) coordinates. */
  mousePosition?: Matter.Vector;
  /** Loads Hog Wars on first use (it's a lazy chunk) and starts a session. */
  startHogWars: (rules?: HogWarsRules) => Promise<HogWars | undefined>;
  /** Ends it. Returns the bots it was asked to keep, if any. */
  stopHogWars: (options?: HogWarsStopOptions) => HedgehogActor[];
  toggleHogWars: () => Promise<void>;
  /** The hundy that's raining, if one is. */
  hundy?: Hundy;
  /** Make it rain. Ends Hog Wars: everyone's suddenly busy. */
  startHundy: () => void;
  gameUI?: GameUI;
  stateManager?: GameStateManager;
  /** Stopped (under the full-screen game): no physics, timers or input. */
  isPaused: boolean;
  /** The arena's ground, in the full-screen game. */
  level?: Level;
  /** Open the full-screen game over the page. This one pauses until it closes. */
  openArena: () => void;
  closeArena: () => void;
  destroy: () => void;
};

export type GameUIFlashProps = {
  words: GameUIAnimatedTextProps["words"];
  // How long the toast stays up before auto-hiding (ms). Default ~4000.
  duration?: number;
  // Actor to hover the toast above; falls back to bottom-centre if omitted.
  actor?: HedgehogActor;
};

export type GameUI = {
  show: (dialogBox: GameUIProps) => void;
  hide: () => void;
  // Transient, auto-hiding toast with a countdown indicator (distinct from the
  // click-triggered speech bubble shown via `show`).
  flash: (flash: GameUIFlashProps) => void;
  visible: boolean;
};

export type GameUIAnimatedTextProps = {
  words: (string | { text: string; style?: CSSProperties })[];
  duration?: number;
  disableAnimation?: boolean;
  onComplete?: () => void;
  onClick?: () => void;
};

export type GameUIProps = {
  screen: "configuration" | "dialog";
  messages: {
    words: GameUIAnimatedTextProps["words"];
    onComplete?: () => void;
  }[];
  width?: number;
  position?: { x: number; y: number };
  onClose?: () => void;
  actor?: HedgehogActor;
};
