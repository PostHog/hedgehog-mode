/**
 * Who (or what) to go after, for hogs choosing among several: bots picking a
 * fight, hogs picking a dollar bill in the hundy.
 */

// Each hog already after one counts as this much more distance to it, so
// they spread out instead of piling onto the nearest.
const CROWD = 250;
// The hog it's already fighting counts as this much closer, so it doesn't
// swap targets every rethink.
const LOYALTY = 150;
// Whoever just hit it counts as this much closer. A bonus, not an override,
// or a hog that shoots a lot (you) gets the whole page coming for it.
const REVENGE = 300;

/**
 * The nearest, counting each hog already after one as
 * CROWD px further away, the current one LOYALTY px closer, and whoever just
 * hit it REVENGE px closer.
 */
export function pickTarget<T>(
  candidates: T[],
  distance: (candidate: T) => number,
  hunters: Map<T, number>,
  current?: T,
  grudge?: T
): T | undefined {
  let best: T | undefined;
  let bestScore = Infinity;
  for (const candidate of candidates) {
    const mine = candidate === current;
    // Not counting ourselves among the current target's hunters.
    const crowd = (hunters.get(candidate) ?? 0) - (mine ? 1 : 0);
    const score =
      distance(candidate) +
      CROWD * crowd -
      (mine ? LOYALTY : 0) -
      (candidate === grudge ? REVENGE : 0);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}
