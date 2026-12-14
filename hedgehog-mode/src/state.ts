import { uniqueId } from "./misc/utils";
import type { HogWarsDifficulty } from "./hogwars/difficulty";
import { HedgehogActor } from "./actors/Hedgehog";
import type {
  HedgehogActorOptions,
  HedgeHogMode,
  HedgehogModeConfig,
  HedgehogModeGameState,
} from "./hedgehog-mode";

const STORAGE_KEY = "@hedgehog-mode/state";

function persistedState(
  config: HedgehogModeConfig
): HedgehogModeGameState | null {
  // When the host owns persistence it also supplies the initial state via
  // config.state; never fall back to the host page's localStorage.
  if (config.onStateChange) {
    return null;
  }
  try {
    const state = localStorage.getItem(STORAGE_KEY);
    return state ? JSON.parse(state) : null;
  } catch {
    return null;
  }
}

/** The saved player hog (outfit and all), read only: the arena plays as it. */
export function savedPlayer(
  config: HedgehogModeConfig
): HedgehogActorOptions | undefined {
  return (config.state ?? persistedState(config))?.options;
}

/**
 * Responsible for storing the state of changes to the game, persisting to local storage and responding out
 */
export class GameStateManager {
  private hedgehogsById: Record<string, HedgehogActor> = {};
  private state: HedgehogModeGameState;

  constructor(
    private game: HedgeHogMode,
    private config: HedgehogModeConfig
  ) {
    // No options yet: they're filled in just below.
    this.state =
      this.config.state ??
      this.getPersistedState() ??
      ({} as HedgehogModeGameState);

    if (!this.state.options) {
      this.state.options = {
        id: "player",
        controls_enabled: true,
        player: true,
      };
    }

    this.setHedgehog(this.state.options);
    this.config.state = this.state;
  }

  getHedgehogActor(id: string): HedgehogActor | undefined {
    return this.hedgehogsById[id];
  }

  getPlayerHedgehogActor(): HedgehogActor | undefined {
    return this.hedgehogsById["player"];
  }

  getState() {
    return this.state;
  }

  setHedgehog(config: HedgehogActorOptions) {
    this.state.options = {
      ...this.state.options,
      ...config,
    };

    this.upsertHedgehog(this.state.options);

    this.state.options.friends?.forEach((friend) => {
      this.upsertHedgehog(friend);
    });

    // Remove all missing friends
    Object.keys(this.hedgehogsById).forEach((id) => {
      if (id === this.state.options.id) {
        return;
      }
      if (!this.state.options.friends?.find((f) => f.id === id)) {
        this.hedgehogsById[id]?.destroy?.();
        delete this.hedgehogsById[id];
      }
    });

    this.persistState();
  }

  setHogWarsDifficulty(difficulty: HogWarsDifficulty) {
    this.state.hogWarsDifficulty = difficulty;
    this.persistState();
  }

  setHogWarsSound(on: boolean) {
    this.state.hogWarsSound = on;
    this.persistState();
  }

  private persistState() {
    this.config.state = this.state;
    if (this.config.onStateChange) {
      // Host owns persistence (e.g. a browser extension backing this with
      // chrome.storage). Don't also write to the page's localStorage.
      this.config.onStateChange(this.state);
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage unavailable (private mode, blocked, SSR) — degrade gracefully.
    }
  }

  private getPersistedState() {
    return persistedState(this.config);
  }

  private upsertHedgehog(config: HedgehogActorOptions) {
    config.id = config.id || uniqueId("hedgehog-");

    const hedgehog = this.hedgehogsById[config.id];
    if (hedgehog) {
      hedgehog.updateOptions(config);
    } else {
      this.hedgehogsById[config.id] = this.game.spawnHedgehog(config);
    }
  }
}
