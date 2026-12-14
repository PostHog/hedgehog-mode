import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgeHogMode } from "../hedgehog-mode";
import type { ArenaRun } from "../misc/events";
import { ModRunner, RunningMod } from "../mods";
import { MOD_IDS, ModId, modOn, setModOn } from "../mods/settings";
import { savedPlayer } from "../state";
import { ArenaAudio } from "./audio";
import { FADE_MS, GameOverSequence } from "./gameover";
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
  /** Which mods are on (see mods/), by id. */
  mods: Record<ModId, boolean>;
};

const newSeed = () => Math.floor(Math.random() * 100000);
// Floating platforms, where they fit (fewer on a small screen).
const PLATFORMS = 6;
// You go down: the fade to black, then the GAME OVER screen comes up around
// your hog while it's still dying.
const GAME_OVER_SCREEN_MS = FADE_MS + 2500;
// A window being dragged bigger fires resize all the way: rebuild once it stops.
const RESIZE_SETTLE_MS = 150;

export class Arena {
  private terrain: Terrain;
  private player: HedgehogActor;
  private waves?: Waves;
  private snapshot: ArenaSnapshot;
  private listeners = new Set<() => void>();
  private audio: ArenaAudio;
  private resizing?: ReturnType<typeof setTimeout>;
  private gameOver?: GameOverSequence;
  private gameOverAt?: ReturnType<typeof setTimeout>;
  private runner: ModRunner;

  constructor(private game: HedgeHogMode) {
    this.audio = new ArenaAudio(game, game.options.assetsUrl);
    this.runner = new ModRunner(
      game,
      () => this.audio.output,
      // Typing "monsoon" pressed m (mute) on the way: put the sound back.
      (word) => {
        if ([...word].filter((c) => c === "m").length % 2) {
          this.toggleMute();
        }
      }
    );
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
    window.addEventListener("resize", this.onResize);
    this.snapshot = {
      phase: "title",
      seed: this.terrain.seed,
      muted: false,
      mods: Object.fromEntries(MOD_IDS.map((id) => [id, modOn(id)])) as Record<
        ModId,
        boolean
      >,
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
    const waves = new Waves(
      this.game,
      () => {
        if (waves.status.wave !== this.snapshot.wave) {
          // A new wave: and fresh platforms, for any that got blown up.
          this.terrain.addPlatforms(PLATFORMS);
        }
        if (waves.status.between && !this.snapshot.between) {
          this.audio.play("yippie");
        }
        this.set(waves.status);
      },
      () => this.playerDown()
    );
    this.waves = waves;
    this.runner.start(this.terrain);
    this.set({ phase: "playing", ...waves.status });
    this.report("start");
    void this.game.startHogWars(waves.rules);
  }

  /** The mods running this run, for the HUD. */
  get mods(): readonly RunningMod[] {
    return this.runner.mods;
  }

  /** On the title screen: a mod on or off, from the next run (and saved). */
  toggleMod(id: ModId): void {
    const on = !this.snapshot.mods[id];
    setModOn(id, on);
    this.set({ mods: { ...this.snapshot.mods, [id]: on } });
  }

  togglePause(): void {
    if (this.snapshot.phase === "playing" && !this.gameOver) {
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
    if (this.midRun) {
      this.report("quit");
    }
    clearTimeout(this.gameOverAt);
    if (this.gameOver) {
      this.game.removeElement(this.gameOver);
      this.gameOver = undefined;
    }
    this.game.resume();
    this.audio.hold(false);
    this.runner.stop();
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

  /** Debug: go down, for real (the whole game over, from the top). */
  debugGameOver(): void {
    if (this.snapshot.phase === "playing" && !this.player.isDead) {
      this.player.receiveDamage(100000);
    }
  }

  /** Debug: knock out everyone in this wave. */
  debugClearWave(): void {
    for (const hog of this.game.getAllHedgehogs()) {
      if (
        hog !== this.player &&
        !hog.isDead &&
        this.game.hogwars?.weaponOf(hog)
      ) {
        hog.receiveDamage(100000, this.player);
      }
    }
  }

  /** Fading out, back to the page: the music goes with it. */
  fadeOut(): void {
    this.audio.fadeMusic(0, 400);
  }

  destroy(): void {
    if (this.midRun) {
      this.report("quit");
    }
    clearTimeout(this.gameOverAt);
    window.removeEventListener("resize", this.onResize);
    clearTimeout(this.resizing);
    this.waves?.stop();
    this.runner.destroy();
    this.audio.destroy();
    this.listeners.clear();
  }

  /** Playing (or paused), and not already down. */
  private get midRun(): boolean {
    const { phase } = this.snapshot;
    return (phase === "playing" || phase === "paused") && !this.gameOver;
  }

  private report(phase: ArenaRun["phase"]): void {
    const { wave, knockouts } = this.snapshot;
    this.game.events.emit("run", { phase, wave, knockouts });
  }

  private buildTerrain(seed: number): Terrain {
    const terrain = new Terrain(this.game, seed);
    terrain.addPlatforms(PLATFORMS);
    this.game.level = terrain;
    return terrain;
  }

  /**
   * Fit the new size. On the title it's the same map drawn afresh for it;
   * mid-run the map stays as it is, craters and all (see Terrain.resize).
   */
  private onResize = (): void => {
    clearTimeout(this.resizing);
    this.resizing = setTimeout(() => {
      let dy = 0;
      if (this.snapshot.phase === "title") {
        this.terrain.destroy();
        this.terrain = this.buildTerrain(this.terrain.seed);
      } else {
        dy = this.terrain.resize(window.innerWidth, window.innerHeight);
        this.terrain.addPlatforms(PLATFORMS);
      }
      // Everyone down with the ground, inside the walls, and on top of it.
      const width = window.innerWidth;
      for (const hog of this.game.getAllHedgehogs()) {
        const { position, bounds } = hog.rigidBody!;
        const x = Math.min(width - 20, Math.max(20, position.x));
        const feet = bounds.max.y - position.y;
        hog.setPosition({
          x,
          y: Math.min(position.y + dy, this.terrain.groundY(x) - feet - 1),
        });
      }
    }, RESIZE_SETTLE_MS);
  };

  private playerDown(): void {
    this.report("over");
    this.gameOver = new GameOverSequence(this.game, this.player);
    this.game.elements.push(this.gameOver);
    this.gameOverAt = setTimeout(() => {
      this.audio.sting();
      this.set({ phase: "over" });
    }, GAME_OVER_SCREEN_MS);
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
