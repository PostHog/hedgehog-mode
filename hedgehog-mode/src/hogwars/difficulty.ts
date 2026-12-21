// Outside the lazy session chunk on purpose: the HUD lists these, and
// importing them doesn't pull the rest of Hog Wars into the main bundle.

/** How many bots drop in at each difficulty. */
export const HOG_WARS_DIFFICULTIES = {
  easy: 5,
  medium: 10,
  hard: 20,
  impossible: 100,
} as const;

export type HogWarsDifficulty = keyof typeof HOG_WARS_DIFFICULTIES;
