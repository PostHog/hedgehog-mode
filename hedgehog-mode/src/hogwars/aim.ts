// Aiming maths. Pure functions over plain vectors, so they can be tested
// without a game. Units are Matter's: pixels, and velocities in px per 60Hz step.

export type Vec = { x: number; y: number };
export type Box = { min: Vec; max: Vec };

export type AimCandidate<T> = { item: T; position: Vec };

/**
 * Aim assist: the candidate the shooter is most plausibly aiming at, or
 * undefined. Only candidates within `range` and inside a cone of `coneRad`
 * either side of the facing direction count. Nearer and more central wins: an
 * enemy dead ahead beats a slightly closer one at the edge of the cone.
 */
export function pickAimTarget<T>(
  from: Vec,
  facing: 1 | -1,
  candidates: AimCandidate<T>[],
  coneRad: number,
  range: number
): T | undefined {
  let best: T | undefined;
  let bestScore = Infinity;
  for (const { item, position } of candidates) {
    const dx = position.x - from.x;
    const dy = position.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance > range || dx * facing <= 0) {
      continue;
    }
    // Angle off the facing direction, 0 dead ahead.
    const offAxis = Math.abs(Math.atan2(dy, Math.abs(dx)));
    if (offAxis > coneRad) {
      continue;
    }
    const score = distance * (1 + offAxis / coneRad);
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/**
 * Launch velocity that lands a projectile fired at `speed` from `from` on `to`
 * under `gravity` (px/step², downwards). Takes the low arc, or the high one
 * when `high` is set. Out of range, it throws at 45° toward the target, which
 * is as far as it can go.
 */
export function ballisticVelocity(
  from: Vec,
  to: Vec,
  speed: number,
  gravity: number,
  high = false
): Vec {
  const dx = to.x - from.x;
  const direction = dx < 0 ? -1 : 1;
  const x = Math.max(Math.abs(dx), 1e-6);
  // Maths is the usual y-up form; screen y points down.
  const y = from.y - to.y;
  const v2 = speed * speed;
  const root = v2 * v2 - gravity * (gravity * x * x + 2 * y * v2);
  const angle =
    root < 0
      ? Math.PI / 4
      : Math.atan((v2 + (high ? 1 : -1) * Math.sqrt(root)) / (gravity * x));
  return {
    x: direction * speed * Math.cos(angle),
    y: -speed * Math.sin(angle),
  };
}

/**
 * Where to aim to hit a target moving at `velocity`, for a shot travelling at
 * `speed` in a straight line. Iterates the flight time a few times, which
 * converges plenty for anything slower than the shot.
 */
export function leadTarget(
  from: Vec,
  target: Vec,
  velocity: Vec,
  speed: number
): Vec {
  let aim = target;
  for (let i = 0; i < 3; i++) {
    const steps = Math.hypot(aim.x - from.x, aim.y - from.y) / speed;
    aim = {
      x: target.x + velocity.x * steps,
      y: target.y + velocity.y * steps,
    };
  }
  return aim;
}

/**
 * Where along the segment `a`→`b` it first enters `box` (grown by `pad`), as a
 * fraction 0..1, or null if it misses. A swept test, so a fast shot can't
 * tunnel through a hog between frames.
 */
export function segmentHitsBox(
  a: Vec,
  b: Vec,
  box: Box,
  pad = 0
): number | null {
  let enter = 0;
  let exit = 1;
  for (const axis of ["x", "y"] as const) {
    const delta = b[axis] - a[axis];
    const min = box.min[axis] - pad;
    const max = box.max[axis] + pad;
    if (Math.abs(delta) < 1e-9) {
      if (a[axis] < min || a[axis] > max) {
        return null;
      }
      continue;
    }
    let t1 = (min - a[axis]) / delta;
    let t2 = (max - a[axis]) / delta;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
    }
    enter = Math.max(enter, t1);
    exit = Math.min(exit, t2);
    if (enter > exit) {
      return null;
    }
  }
  return enter;
}

/** A normally distributed sample (Box-Muller), for aim error. */
export function gaussian(sigma: number): number {
  const u = 1 - Math.random();
  const v = Math.random();
  return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
