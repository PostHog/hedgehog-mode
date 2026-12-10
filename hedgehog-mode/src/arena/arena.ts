import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgeHogMode } from "../hedgehog-mode";
import { sample } from "../misc/utils";
import { savedPlayer } from "../state";
import { ArenaAudio } from "./audio";
import { Terrain } from "./terrain";
import { Waves, WaveStatus } from "./waves";

/**
 * The full-screen game: a title screen over a fresh map, then a run of waves
 * on it until you go down. Every run (and every trip back to the title) gets
 * a new map.
 */

export type ArenaPhase = "title" | "playing" | "paused" | "over";

export type ArenaSnapshot = WaveStatus & {
  phase: ArenaPhase;
  /** The map: same number, same hills. */
  seed: number;
  muted: boolean;
};

const newSeed = () => Math.floor(Math.random() * 100000);

export class Arena {
  private terrain: Terrain;
  private player: HedgehogActor;
  private waves?: Waves;
  private snapshot: ArenaSnapshot;
  private listeners = new Set<() => void>();
  private audio: ArenaAudio;

  constructor(private game: HedgeHogMode) {
    this.audio = new ArenaAudio(game, `${game.options.assetsUrl}/arena`);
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
    this.snapshot = {
      phase: "title",
      seed: this.terrain.seed,
      muted: false,
      wave: 1,
      knockouts: 0,
      between: false,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ArenaSnapshot => this.snapshot;

  /** From the title screen: wave 1. */
  start(): void {
    if (this.snapshot.phase !== "title") {
      return;
    }
    // Always from a click (start, again): the browser lets us make noise now.
    this.audio.unlock();
    this.audio.playMusic(true);
    const waves = new Waves(
      this.game,
      () => {
        if (waves.status.wave !== this.snapshot.wave) {
          // A new wave: and a fresh platform or two, if any got blown up.
          this.terrain.addPlatforms(3);
        }
        if (waves.status.between && !this.snapshot.between) {
          this.audio.play(sample(["yippie", "shareholder_value"]));
        }
        this.set(waves.status);
      },
      () => {
        this.audio.playMusic(false);
        this.audio.play("gameover");
        this.set({ phase: "over" });
      }
    );
    this.waves = waves;
    this.set({ phase: "playing", ...waves.status });
    void this.game.startHogWars(waves.rules);
  }

  togglePause(): void {
    if (this.snapshot.phase === "playing") {
      this.game.pause();
      this.audio.hold(true);
      this.set({ phase: "paused" });
    } else if (this.snapshot.phase === "paused") {
      this.game.resume();
      this.audio.hold(false);
      this.set({ phase: "playing" });
    }
  }

  toggleMute(): void {
    this.audio.setMuted(!this.snapshot.muted);
    this.set({ muted: !this.snapshot.muted });
  }

  /** Straight into another run, on a new map. */
  again(): void {
    this.toTitle();
    this.start();
  }

  /** End the run (if there is one) and back to the title, on a new map. */
  toTitle(): void {
    this.game.resume();
    this.audio.playMusic(false);
    this.waves?.stop();
    this.waves = undefined;
    this.game.stopHogWars({ words: [] });
    this.set({ phase: "title" });
    this.reroll();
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
    this.waves?.stop();
    this.audio.destroy();
    this.listeners.clear();
  }

  private buildTerrain(seed: number): Terrain {
    const terrain = new Terrain(this.game, seed);
    terrain.addPlatforms(2);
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
