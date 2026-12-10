import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgehogModeInterface } from "../types";

/**
 * The arena's sound: effects off the game's events, and the music. Effects
 * are decoded into Web Audio buffers (tiny, overlap freely); the music is an
 * <audio> element, so three minutes of it streams instead of sitting decoded
 * in memory. Nothing plays until unlock(), which has to be called from a
 * click: browsers won't make a sound before one.
 */

const SOUNDS = [
  "pew",
  "blast_shot",
  "explosion",
  "hit",
  "pain",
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
// Somebody else's racket, next to yours.
const OTHERS_VOLUME = 0.4;
// The same sound again inside this is the same sound (a wave of bots all
// firing on one frame).
const SAME_SOUND_MS = 40;
// Except your yelps: a burst of gunfire is one "ow", not fifteen.
const GAPS: Partial<Record<Sound, number>> = { pain: 400 };

export class ArenaAudio {
  muted = false;
  private context?: AudioContext;
  private output?: GainNode;
  private buffers = new Map<Sound, AudioBuffer>();
  private lastPlayed = new Map<Sound, number>();
  private music: HTMLAudioElement;
  private teardown: (() => void)[];

  constructor(
    game: HedgehogModeInterface,
    private assetsUrl: string
  ) {
    this.music = new Audio(`${assetsUrl}/music.mp3`);
    this.music.loop = true;
    this.music.volume = MUSIC_VOLUME;
    this.music.preload = "none";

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
        victim.options.player
          ? this.play("pain")
          : this.play("hit", loudness(source))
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
  }

  /** From a click: make the context and load everything. Safe to repeat. */
  unlock(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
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

  play(sound: Sound, volume = 1): void {
    const buffer = this.buffers.get(sound);
    const { context, output } = this;
    if (!buffer || !context || !output || context.state !== "running") {
      return;
    }
    const now = performance.now();
    const gap = GAPS[sound] ?? SAME_SOUND_MS;
    if (now - (this.lastPlayed.get(sound) ?? -Infinity) < gap) {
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

  /** The music, from the top, or stopped. */
  playMusic(on: boolean): void {
    if (on) {
      this.music.currentTime = 0;
      this.music.play().catch(() => {});
    } else {
      this.music.pause();
    }
  }

  /** Everything on hold (the game's paused), or back. */
  hold(held: boolean): void {
    if (held) {
      void this.context?.suspend();
      this.music.pause();
    } else {
      void this.context?.resume();
      this.music.play().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.music.muted = muted;
    if (this.output) {
      this.output.gain.value = muted ? 0 : 1;
    }
  }

  destroy(): void {
    this.teardown.forEach((fn) => fn());
    this.music.pause();
    this.music.removeAttribute("src");
    void this.context?.close();
  }
}
