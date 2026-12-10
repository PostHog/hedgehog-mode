import { Sound, SoundEffects } from "../hogwars/sounds";
import type { HedgehogModeInterface } from "../types";

/**
 * The arena's sound: Hog Wars' effects, plus the music. The music is an
 * <audio> element, so three minutes of it streams instead of sitting decoded
 * in memory. Both start as soon as the browser lets them: straight away if
 * the page has had a click (opened from the overlay), else on the first
 * click or key.
 */

const MUSIC_VOLUME = 0.3;
const FADE_IN_MS = 2000;
// Game over: how long the music sits out for the sting.
const STING_MS = 2500;

export class ArenaAudio {
  private effects: SoundEffects;
  private music: HTMLAudioElement;
  private waiting = new AbortController();
  private fade = 0;
  private comeback?: ReturnType<typeof setTimeout>;

  constructor(game: HedgehogModeInterface, assetsUrl: string) {
    this.effects = new SoundEffects(game, `${assetsUrl}/sounds`);
    this.music = new Audio(`${assetsUrl}/arena/music.mp3`);
    this.music.loop = true;
    this.music.volume = 0;

    if (navigator.userActivation?.hasBeenActive) {
      this.unlock();
    }
    // Until the music's playing, every click or key has another go (not all
    // of them count: esc doesn't, for one).
    for (const type of ["pointerdown", "keydown"]) {
      window.addEventListener(type, this.unlock, {
        capture: true,
        signal: this.waiting.signal,
      });
    }
  }

  private unlock = (): void => {
    this.effects.start();
    this.music.play().then(
      () => {
        this.waiting.abort();
        this.fadeMusic(MUSIC_VOLUME, FADE_IN_MS);
      },
      () => {}
    );
  };

  /** Where a mod's sounds go (see mods/), once there's sound. */
  get output(): AudioNode | undefined {
    return this.effects.output;
  }

  play(sound: Sound): void {
    this.effects.play(sound);
  }

  /** Game over: the music sits out for the sting, then comes back. */
  sting(): void {
    this.fadeMusic(0, 300);
    this.effects.play("gameover");
    clearTimeout(this.comeback);
    this.comeback = setTimeout(
      () => this.fadeMusic(MUSIC_VOLUME, FADE_IN_MS),
      STING_MS
    );
  }

  /** Ramp the music to `to` over `ms`. */
  fadeMusic(to: number, ms: number): void {
    cancelAnimationFrame(this.fade);
    const from = this.music.volume;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      this.music.volume = from + (to - from) * t;
      if (t < 1) {
        this.fade = requestAnimationFrame(step);
      }
    };
    this.fade = requestAnimationFrame(step);
  }

  /** The effects on hold (the game's paused), or back. The music plays on. */
  hold(held: boolean): void {
    this.effects.hold(held);
  }

  setMuted(muted: boolean): void {
    this.effects.setMuted(muted);
    this.music.muted = muted;
  }

  destroy(): void {
    this.waiting.abort();
    clearTimeout(this.comeback);
    cancelAnimationFrame(this.fade);
    this.effects.destroy();
    this.music.pause();
    this.music.removeAttribute("src");
  }
}
