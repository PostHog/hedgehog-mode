import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgehogModeInterface } from "../types";

/**
 * The arena's sound: effects off the game's events, and the music. Effects
 * are decoded into Web Audio buffers (tiny, overlap freely); the music is an
 * <audio> element, so three minutes of it streams instead of sitting decoded
 * in memory. The music fades in as soon as the browser lets it: straight away
 * if the page has had a click (opened from the overlay), else on the first
 * click or key.
 */

const SOUNDS = [
  "pew",
  "blast_shot",
  "explosion",
  "hit",
  "oof",
  "die",
  "jump",
  "eat",
  "weapon_switch",
  "yippie",
  "shareholder_value",
  "gameover",
] as const;

export type Sound = (typeof SOUNDS)[number];

const MUSIC_VOLUME = 0.3;
const FADE_IN_MS = 2000;
// Game over: how long the music sits out for the sting.
const STING_MS = 2500;
// Somebody else's racket, next to yours.
const OTHERS_VOLUME = 0.4;
// The same sound again inside this is the same sound (a wave of bots all
// firing on one frame).
const SAME_SOUND_MS = 40;

export class ArenaAudio {
  muted = false;
  private context?: AudioContext;
  private output?: GainNode;
  private buffers = new Map<Sound, AudioBuffer>();
  private lastPlayed = new Map<Sound, number>();
  private music: HTMLAudioElement;
  private teardown: (() => void)[];
  private waiting = new AbortController();
  private fade = 0;
  private comeback?: ReturnType<typeof setTimeout>;

  constructor(
    game: HedgehogModeInterface,
    private assetsUrl: string
  ) {
    this.music = new Audio(`${assetsUrl}/music.mp3`);
    this.music.loop = true;
    this.music.volume = 0;

    const { events } = game;
    const loudness = (...hogs: (HedgehogActor | undefined)[]) =>
      hogs.some((hog) => hog?.options.player) ? 1 : OTHERS_VOLUME;
    this.teardown = [
      events.on("jump", ({ hog }) => {
        if (hog.options.player) {
          this.play("jump", 0.6);
        }
      }),
      events.on("fire", ({ owner, kind }) => {
        // A grenade's just a lob; its bang is the noise.
        if (kind !== "grenade") {
          this.play(kind === "gun" ? "pew" : "blast_shot", loudness(owner));
        }
      }),
      events.on("explosion", ({ owner }) =>
        this.play("explosion", Math.max(0.7, loudness(owner)))
      ),
      events.on("damage", ({ victim, source }) =>
        this.play("hit", loudness(victim, source))
      ),
      events.on("death", ({ victim, killer }) =>
        victim.options.player
          ? this.play("die")
          : this.play("oof", loudness(killer))
      ),
      events.on("pickup", ({ hog, kind }) => {
        if (hog.options.player) {
          this.play(kind === "pizza" ? "eat" : "weapon_switch");
        }
      }),
    ];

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

  /** Make the context, load everything, start the music. Safe to repeat. */
  private unlock = (): void => {
    if (!this.context) {
      const context = new AudioContext();
      this.context = context;
      this.output = context.createGain();
      this.output.connect(context.destination);
      this.setMuted(this.muted);
      for (const sound of SOUNDS) {
        // ponytail: a sound that won't load just doesn't play.
        fetch(`${this.assetsUrl}/sounds/${sound}.mp3`)
          .then((response) => response.arrayBuffer())
          .then((data) => context.decodeAudioData(data))
          .then((buffer) => this.buffers.set(sound, buffer))
          .catch(() => {});
      }
    }
    void this.context.resume();
    this.music.play().then(
      () => {
        this.waiting.abort();
        this.fadeMusic(MUSIC_VOLUME, FADE_IN_MS);
      },
      () => {}
    );
  };

  play(sound: Sound, volume = 1): void {
    const buffer = this.buffers.get(sound);
    const { context, output } = this;
    if (!buffer || !context || !output || context.state !== "running") {
      return;
    }
    const now = performance.now();
    if (now - (this.lastPlayed.get(sound) ?? -Infinity) < SAME_SOUND_MS) {
      return;
    }
    this.lastPlayed.set(sound, now);
    const source = context.createBufferSource();
    source.buffer = buffer;
    // A little wobble, so the hundredth pew isn't the same pew.
    source.playbackRate.value = 0.92 + Math.random() * 0.16;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(output);
    source.start();
  }

  /** Game over: the music sits out for the sting, then comes back. */
  sting(): void {
    this.fadeMusic(0, 300);
    this.play("gameover");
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
    void (held ? this.context?.suspend() : this.context?.resume());
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.music.muted = muted;
    if (this.output) {
      this.output.gain.value = muted ? 0 : 1;
    }
  }

  destroy(): void {
    this.waiting.abort();
    clearTimeout(this.comeback);
    cancelAnimationFrame(this.fade);
    this.teardown.forEach((fn) => fn());
    this.music.pause();
    this.music.removeAttribute("src");
    void this.context?.close();
  }
}
