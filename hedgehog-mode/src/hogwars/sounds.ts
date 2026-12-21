import type { HedgehogActor } from "../actors/Hedgehog";
import { sample } from "../misc/utils";
import type { HedgehogModeInterface } from "../types";

/**
 * Hog Wars' sound effects, off the game's events: the-game's sounds, decoded
 * into Web Audio buffers (tiny, and they overlap freely). The arena has one
 * (see arena/audio, which adds the music); Hog Wars on a page has its own
 * while it runs, if you've turned sound on. Nothing loads until start(), and
 * browsers only let that make a noise once the page has had a click or key.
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
  "catch_phrases",
  "you_stay_classy_san_diego",
  "laugh",
  "gameover",
] as const;

export type Sound = (typeof SOUNDS)[number];

// Somebody else's racket, next to yours.
const OTHERS_VOLUME = 0.4;
// The same sound again inside this is the same sound (a wave of bots all
// firing on one frame).
const SAME_SOUND_MS = 40;
// Something smug after you knock one out: sometimes, and not every time.
const QUIPS: [Sound, ...Sound[]] = [
  "catch_phrases",
  "you_stay_classy_san_diego",
  "shareholder_value",
];
const QUIP_CHANCE = 0.35;
const QUIP_GAP_MS = 8000;

export class SoundEffects {
  muted = false;
  private context?: AudioContext;
  /** Where it all plays. Other sounds can join in: mute and hold apply. */
  output?: GainNode;
  private buffers = new Map<Sound, AudioBuffer>();
  private lastPlayed = new Map<Sound, number>();
  private lastQuip = -Infinity;
  private teardown: (() => void)[];

  constructor(
    game: HedgehogModeInterface,
    private assetsUrl: string
  ) {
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
      events.on("damage", ({ victim, source }) => {
        // Only hits you take or land: on a busy page the bots never stop.
        if (victim.options.player || source?.options.player) {
          this.play("hit");
        }
      }),
      events.on("death", ({ victim, killer }) => {
        if (victim.options.player) {
          this.play("die");
          // And they think it's hilarious.
          this.play("laugh", OTHERS_VOLUME * 2, 0.7);
          return;
        }
        this.play("oof", loudness(killer));
        const now = performance.now();
        if (
          killer?.options.player &&
          now - this.lastQuip > QUIP_GAP_MS &&
          Math.random() < QUIP_CHANCE
        ) {
          this.lastQuip = now;
          this.play(sample(QUIPS), 1, 0.4);
        }
      }),
      events.on("pickup", ({ hog, kind }) => {
        if (hog.options.player) {
          this.play(kind === "pizza" ? "eat" : "weapon_switch");
        }
      }),
    ];
  }

  /** Make the context and load everything (the first time). Safe to repeat. */
  start(): void {
    if (!this.context) {
      const context = new AudioContext();
      this.context = context;
      this.output = context.createGain();
      this.output.connect(context.destination);
      this.setMuted(this.muted);
      for (const sound of SOUNDS) {
        // ponytail: a sound that won't load just doesn't play.
        fetch(`${this.assetsUrl}/${sound}.mp3`)
          .then((response) => response.arrayBuffer())
          .then((data) => context.decodeAudioData(data))
          .then((buffer) => this.buffers.set(sound, buffer))
          .catch(() => {});
      }
    }
    void this.context.resume();
  }

  /** `delay` is in seconds, to let one sound land before the next. */
  play(sound: Sound, volume = 1, delay = 0): void {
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
    source.start(context.currentTime + delay);
  }

  /** On hold (the game's paused), or back. */
  hold(held: boolean): void {
    void (held ? this.context?.suspend() : this.context?.resume());
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.output) {
      this.output.gain.value = muted ? 0 : 1;
    }
  }

  destroy(): void {
    this.teardown.forEach((fn) => fn());
    void this.context?.close();
  }
}
