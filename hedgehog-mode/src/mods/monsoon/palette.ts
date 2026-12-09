import { GRASS_COLORS } from "../../constants/colors";

export const RAIN_COLOR = 0xd4e8f5;
export const WATER_COLOR = 0x3f7fae;
export const WATER_HIGHLIGHT = 0xc4e4f5;
export const STEAM_COLOR = 0xe8ecef;

export const STORM_SKY_COLOR = 0x141b2d;
export const STORM_WORLD_TINT = 0x8d98b5;
export const CLOUD_COLORS = [0x232a3d, 0x30384e, 0x424c66];

export const LIGHTNING_CORE = 0xffffff;
export const LIGHTNING_GLOW = 0xb9d4ff;

export const RAINBOW_COLORS = [
  0xe5484d, 0xf2994a, 0xf2d15c, 0x6fbf73, 0x4c9be8, 0x8e6fd8,
];

export const SPROUT_COLOR = 0x9ccf5a;
export const LEAF_COLORS = GRASS_COLORS;
export const GRAIN_COLORS = [0xf2d15c, 0xd9a520];

/** Linear blend between two 0xRRGGBB colours */
export function mixColor(from: number, to: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r =
    ((from >> 16) & 0xff) + (((to >> 16) & 0xff) - ((from >> 16) & 0xff)) * k;
  const g =
    ((from >> 8) & 0xff) + (((to >> 8) & 0xff) - ((from >> 8) & 0xff)) * k;
  const b = (from & 0xff) + ((to & 0xff) - (from & 0xff)) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}
