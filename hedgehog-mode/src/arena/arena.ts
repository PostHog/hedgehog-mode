import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgeHogMode } from "../hedgehog-mode";
import { savedPlayer } from "../state";
import { Terrain } from "./terrain";

/**
 * The full-screen game: a title screen over a fresh map, then Hog Wars on it
 * until you quit back to the title. The map is new every time you're back.
 */

export type ArenaPhase = "title" | "playing" | "paused";

export type ArenaSnapshot = {
  phase: ArenaPhase;
  /** The map: same number, same hills. */
  seed: number;
};

const newSeed = () => Math.floor(Math.random() * 100000);

export class Arena {
  private terrain: Terrain;
  private player: HedgehogActor;
  private snapshot: ArenaSnapshot;
  private listeners = new Set<() => void>();
  private off: () => void;

  constructor(private game: HedgeHogMode) {
    this.terrain = this.buildTerrain(newSeed());
    this.player = game.spawnHedgehog({
      ...savedPlayer(game.options),
      // Your hog, without the entourage.
      friends: undefined,
      id: "player",
      player: true,
      controls_enabled: true,
      ai_enabled: false,
    });
    this.dropPlayerIn();
    this.snapshot = { phase: "title", seed: this.terrain.seed };
    // The HUD's ceasefire (and anything else that stops it) means back to the
    // title screen.
    this.off = game.events.on("hogwars", ({ active }) => {
      if (!active && this.snapshot.phase !== "title") {
        this.toTitle();
      }
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ArenaSnapshot => this.snapshot;

  start(): void {
    if (this.snapshot.phase !== "title") {
      return;
    }
    this.set({ phase: "playing" });
    void this.game.startHogWars();
  }

  togglePause(): void {
    if (this.snapshot.phase === "playing") {
      this.game.pause();
      this.set({ phase: "paused" });
    } else if (this.snapshot.phase === "paused") {
      this.game.resume();
      this.set({ phase: "playing" });
    }
  }

  /** Back to the title screen (the hogwars event does the rest). */
  quit(): void {
    this.game.resume();
    this.game.stopHogWars({ words: ["gg. the hills will remember this."] });
  }

  /** Another map, from the title screen. */
  reroll(): void {
    if (this.snapshot.phase === "title") {
      this.terrain.destroy();
      this.terrain = this.buildTerrain(newSeed());
      this.dropPlayerIn();
      this.set({ seed: this.terrain.seed });
    }
  }

  destroy(): void {
    this.off();
    this.listeners.clear();
  }

  private toTitle(): void {
    this.set({ phase: "title" });
    this.reroll();
  }

  private buildTerrain(seed: number): Terrain {
    const terrain = new Terrain(this.game, seed);
    this.game.level = terrain;
    return terrain;
  }

  private dropPlayerIn(): void {
    this.player.setPosition({ x: window.innerWidth / 2, y: 60 });
    this.player.setVelocity({ x: 0, y: 0 });
  }

  private set(change: Partial<ArenaSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach((listener) => listener());
  }
}
