/**
 * Rain and thunder, made from noise so the mod ships no audio files. They go
 * where the arena's sounds go, so mute and pause apply. Nothing is made until
 * the browser has allowed sound (the arena asks on the first click or key).
 */

const RAIN_VOLUME = 0.09;
const THUNDER_VOLUME = 1;
// Light travels faster than sound.
const THUNDER_DELAY = 0.15;
const NOISE_SECONDS = 2;

export class MonsoonSound {
  private rain?: AudioBufferSourceNode;
  private rainGain?: GainNode;
  private level = 0;

  constructor(private output: () => AudioNode | undefined) {}

  private get ready(): AudioNode | undefined {
    const output = this.output();
    return output?.context.state === "running" ? output : undefined;
  }

  /** @param level 0 (silent) to 1 (downpour) */
  setRain(level: number): void {
    const output = this.ready;
    if (!output || Math.abs(level - this.level) < 0.02) {
      return;
    }
    const { context } = output;
    if (!this.rainGain) {
      this.rainGain = context.createGain();
      this.rainGain.gain.value = 0;
      this.rain = noise(context, "pink");
      this.rain.loop = true;
      this.rain
        .connect(lowpass(context, 2400))
        .connect(this.rainGain)
        .connect(output);
      this.rain.start();
    }
    this.level = level;
    this.rainGain.gain.setTargetAtTime(
      level * RAIN_VOLUME,
      context.currentTime,
      0.15
    );
  }

  thunder(): void {
    const output = this.ready;
    if (!output) {
      return;
    }
    const { context } = output;
    const at = context.currentTime + THUNDER_DELAY;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(THUNDER_VOLUME, at + 0.02);
    gain.gain.setTargetAtTime(0, at + 0.02, 0.3);
    const rumble = noise(context, "brown");
    rumble.connect(lowpass(context, 260)).connect(gain).connect(output);
    rumble.start(at);
    rumble.stop(at + 1.8);
  }

  destroy(): void {
    this.rain?.stop();
    this.rainGain?.disconnect();
    this.rain = undefined;
    this.rainGain = undefined;
  }
}

function lowpass(context: BaseAudioContext, frequency: number) {
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = frequency;
  return filter;
}

/** A couple of seconds of pink or brown noise (as Tone.js makes them). */
function noise(
  context: BaseAudioContext,
  colour: "pink" | "brown"
): AudioBufferSourceNode {
  const length = context.sampleRate * NOISE_SECONDS;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let [b0, b1, b2, b3, b4, b5, b6] = [0, 0, 0, 0, 0, 0, 0];
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (colour === "pink") {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    } else {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  return source;
}
