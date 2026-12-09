import * as Tone from "tone";

/**
 * Rain and thunder, synthesised with Tone.js so the mod ships no audio files.
 * Nothing is created until the browser has allowed audio (the game unlocks
 * it on the first key press).
 */
export class MonsoonSound {
  private rain?: Tone.Noise;
  private rainFilter?: Tone.Filter;
  private rainGain?: Tone.Gain;
  private thunderSynth?: Tone.NoiseSynth;
  private thunderFilter?: Tone.Filter;
  private level = 0;

  private get ready(): boolean {
    return Tone.getContext().state === "running";
  }

  /** @param level 0 (silent) to 1 (downpour) */
  setRain(level: number): void {
    if (!this.ready || Math.abs(level - this.level) < 0.02) {
      return;
    }
    if (!this.rain) {
      this.rainGain = new Tone.Gain(0).toDestination();
      this.rainFilter = new Tone.Filter(2400, "lowpass").connect(this.rainGain);
      this.rain = new Tone.Noise("pink").connect(this.rainFilter).start();
    }
    this.level = level;
    this.rainGain!.gain.rampTo(level * 0.09, 0.4);
  }

  thunder(): void {
    if (!this.ready) {
      return;
    }
    if (!this.thunderSynth) {
      this.thunderFilter = new Tone.Filter(260, "lowpass").toDestination();
      this.thunderSynth = new Tone.NoiseSynth({
        noise: { type: "brown" },
        envelope: { attack: 0.02, decay: 1.4, sustain: 0, release: 0.3 },
        volume: 4,
      }).connect(this.thunderFilter);
    }
    // Light travels faster than sound
    this.thunderSynth.triggerAttackRelease(1.4, Tone.now() + 0.15);
  }

  destroy(): void {
    this.rain?.stop().dispose();
    this.rainFilter?.dispose();
    this.rainGain?.dispose();
    this.thunderSynth?.dispose();
    this.thunderFilter?.dispose();
    this.rain = undefined;
    this.thunderSynth = undefined;
  }
}
