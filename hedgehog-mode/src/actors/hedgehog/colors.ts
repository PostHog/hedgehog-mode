import { ColorMatrixFilter } from "pixi.js";
import { HedgehogActorColorOption } from "../../config";
import { ACCESSORY_BASE_MATRIX } from "./accessory-colors";

/**
 * Per-colour tweaks applied to a hedgehog's ColorMatrixFilter. "rainbow" is a
 * no-op here because it is animated over time by the actor (hue is advanced
 * each frame) rather than being a static transform.
 */
export const COLOR_TO_FILTER_MAP: Record<
  HedgehogActorColorOption,
  (filter: ColorMatrixFilter) => void
> = {
  red: (filter) => {
    filter.hue(350, true);
    filter.saturate(1.2, true);
    filter.brightness(0.9, true);
  },
  green: (filter) => {
    filter.hue(60, true);
    filter.saturate(1, true);
  },
  blue: (filter) => {
    filter.hue(210, true);
    filter.saturate(3, true);
    filter.brightness(0.9, true);
  },
  purple: (filter) => {
    filter.hue(240, true);
  },
  dark: (filter) => {
    filter.brightness(0.7, true);
  },
  light: (filter) => {
    filter.brightness(1.3, true);
  },
  sepia: (filter) => {
    filter.sepia(true);
  },
  invert: (filter) => {
    filter.negative(true);
  },
  greyscale: (filter) => {
    filter.grayscale(0.3, true);
  },
  rainbow: () => {},
};

/** Reset and apply the static colour transform for a non-animated colour. */
export function applyStaticColor(
  filter: ColorMatrixFilter,
  color: HedgehogActorColorOption | null | undefined
): void {
  filter.reset();
  if (color) {
    COLOR_TO_FILTER_MAP[color]?.(filter);
  }
}

/**
 * Set an accessory's filter to a hedgehog colour: flattened to the hedgehog's
 * brown, then that colour's usual transform (see accessory-colors.ts).
 * Rainbow is drawn at `hue`, so call again each frame to animate it.
 */
export function applyAccessoryColor(
  filter: ColorMatrixFilter,
  color: HedgehogActorColorOption,
  hue = 0
): void {
  filter.reset();
  if (color === "rainbow") {
    filter.hue(hue, true);
  } else {
    COLOR_TO_FILTER_MAP[color]?.(filter);
  }
  // The base has to run first. pixi's `multiply` can't do that for us: it
  // runs each new step *before* what's already there.
  filter.matrix = afterBase(filter.matrix);
}

/** `color ∘ ACCESSORY_BASE_MATRIX`, for 4x5 colour matrices. */
function afterBase(color: number[]): ColorMatrixFilter["matrix"] {
  const base = ACCESSORY_BASE_MATRIX;
  return color.map((_, i) => {
    const row = Math.floor(i / 5);
    const col = i % 5;
    let sum = col === 4 ? color[row * 5 + 4] : 0;
    for (let k = 0; k < 4; k++) {
      sum += color[row * 5 + k] * base[k * 5 + col];
    }
    return sum;
  }) as ColorMatrixFilter["matrix"];
}
