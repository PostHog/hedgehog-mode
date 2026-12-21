import { Container } from "pixi.js";
import type { ReactNode } from "react";
import type { GameElement, HedgehogModeInterface, Level } from "../types";
import { Monsoon } from "./monsoon/Monsoon";
import { MOD_IDS, ModId, modOn } from "./settings";

/**
 * Mods change how Hog Wars plays without the engine knowing they're there.
 * The ones that are on (see settings) start with each fight, on a page or in
 * the arena, and go with it. While one runs it's a GameElement like any
 * other, so pause and game speed just work.
 */
const MODS: Record<ModId, (context: ModContext) => RunningMod> = {
  monsoon: (context) => new Monsoon(context),
};

export type RunningMod = GameElement & {
  /** Words to type during the fight. */
  cheats?: Record<string, () => void>;
  /** Its line in the HUD. */
  hud?: () => ReactNode;
};

/** What a mod gets. */
export type ModContext = {
  game: HedgehogModeInterface;
  /** The arena's hills, or (on a page) the bottom of the window. */
  level: Pick<Level, "groundY" | "carve">;
  /** Behind everything (in front of the sky only), and in front of everything. */
  back: Container;
  front: Container;
  /** Tint everything between the two: the ground, the hogs, the lot. */
  tintWorld: (color: number) => void;
  /** Where its sounds go, once there's sound. Mute and pause apply. */
  audio: () => AudioNode | undefined;
  /** Every element of a kind, e.g. `find(FlameActor)`. */
  find: <E>(kind: abstract new (...args: never[]) => E) => E[];
};

// Nobody digs holes in someone's website.
const PAGE_GROUND: ModContext["level"] = {
  groundY: () => window.innerHeight,
  carve: () => {},
};
// The longest cheat anyone's going to type.
const TYPED_KEEP = 20;

/** Runs the mods that are on, for a fight: Hog Wars on a page, or a run of the arena. */
export class ModRunner {
  private running: RunningMod[] = [];
  private back = new Container({ zIndex: -1 });
  private front = new Container({ zIndex: 1 });
  private typed = "";
  private listening = new AbortController();

  constructor(
    private game: HedgehogModeInterface,
    private audio: () => AudioNode | undefined,
    /** A cheat got typed. */
    private onCheat?: (word: string) => void
  ) {
    const { stage } = game.app;
    stage.sortableChildren = true;
    stage.addChild(this.back, this.front);
    window.addEventListener("keydown", (e) => this.type(e.key), {
      signal: this.listening.signal,
    });
  }

  /** The mods that are on, until stop(). */
  start(level = this.game.level ?? PAGE_GROUND): void {
    this.stop();
    const context = this.context(level);
    this.running = MOD_IDS.filter(modOn).map((id) => MODS[id](context));
    this.game.elements.push(...this.running);
  }

  stop(): void {
    this.running.forEach((mod) => this.game.removeElement(mod));
    this.running = [];
  }

  get mods(): readonly RunningMod[] {
    return this.running;
  }

  destroy(): void {
    this.stop();
    this.listening.abort();
    this.back.destroy();
    this.front.destroy();
  }

  private type(key: string): void {
    // Paused (under the arena, say): what's typed isn't for this game.
    if (this.game.isPaused || key.length !== 1) {
      return;
    }
    this.typed = (this.typed + key.toLowerCase()).slice(-TYPED_KEEP);
    for (const mod of this.running) {
      for (const [word, cheat] of Object.entries(mod.cheats ?? {})) {
        if (this.typed.endsWith(word)) {
          this.typed = "";
          cheat();
          this.onCheat?.(word);
        }
      }
    }
  }

  private context(level: ModContext["level"]): ModContext {
    const { game, back, front } = this;
    const { stage } = game.app;
    let tint = 0xffffff;
    return {
      game,
      level,
      back,
      front,
      tintWorld: (color) => {
        for (const child of stage.children) {
          // Not anything tinted by someone else (a hog flashing red, say).
          if (
            child !== back &&
            child !== front &&
            (child.tint === 0xffffff || child.tint === tint)
          ) {
            child.tint = color;
          }
        }
        tint = color;
      },
      audio: this.audio,
      find: <E>(kind: abstract new (...args: never[]) => E) =>
        game.elements.filter((el): el is E & typeof el => el instanceof kind),
    };
  }
}
