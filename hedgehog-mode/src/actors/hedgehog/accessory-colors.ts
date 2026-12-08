/**
 * Accessory colours. Pure (no pixi) so the static renderer and the
 * customization UI can share it without pulling in the engine.
 *
 * Accessories take the same fixed set of colours as the hedgehog (they're
 * unlockable, so no free-for-all colour picker). Applying a hedgehog colour
 * filter straight to an accessory doesn't work, though: they're hue shifts
 * tuned for a brown hedgehog, so "red" on a blue beret is still a blue beret.
 * So an accessory is first flattened to the hedgehog's own brown and then
 * given the hedgehog's filter: a red beret is exactly as red as a red hedgehog.
 */
import {
  HedgehogActorAccessoryOption,
  HedgehogActorColorOption,
  HedgehogActorColorOptions,
  HedgehogActorOptions,
} from "./config";

// The hedgehog's quill brown (skins/default/idle).
const BASE = [0x96, 0x5d, 0x40].map((c) => c / 255);
// Greyscale is weighted luminance, which leaves most accessories fairly dark;
// this lifts their mid-tones back up to the quills' brown.
// ponytail: one gain for every sprite; per-accessory gain if one looks off.
const GAIN = 2;
const LUMA = [0.299, 0.587, 0.114];

/**
 * Greyscale, then multiplied by the base brown, as a 4x5 colour matrix
 * (row-major, offsets in 0..1): the shape both pixi's ColorMatrixFilter and
 * SVG's feColorMatrix take, so the game and the static renderer agree.
 */
export const ACCESSORY_BASE_MATRIX: number[] = [
  ...BASE.flatMap((channel) => [
    ...LUMA.map((weight) => weight * channel * GAIN),
    0,
    0,
  ]),
  ...[0, 0, 0, 1, 0],
];

/** The colour an accessory is worn in, or null (its own colours). Ignores junk from storage. */
export function accessoryColor(
  options: Pick<HedgehogActorOptions, "accessory_colors">,
  accessory: HedgehogActorAccessoryOption
): HedgehogActorColorOption | null {
  const color = options.accessory_colors?.[accessory];
  return color && HedgehogActorColorOptions.includes(color) ? color : null;
}
