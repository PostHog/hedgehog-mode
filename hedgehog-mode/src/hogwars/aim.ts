// Aiming maths. Pure functions over plain vectors, so they can be tested
// without a game. Units are Matter's: pixels, and velocities in px per 60Hz step.

export type Vec = { x: number; y: number };
export type Box = { min: Vec; max: Vec };

/**
 * Launch velocity that lands a projectile fired at `speed` from `from` on `to`
 * under `gravity` (px/step², downwards). Takes the low arc, or the high one
 * when `high` is set. Out of range, it gets as close as it can: 45° for
 * distance, or straight at the target when that's steeper, for height.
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
      ? Math.max(Math.PI / 4, Math.atan2(y, x))
      : Math.atan((v2 + (high ? 1 : -1) * Math.sqrt(root)) / (gravity * x));
  return {
    x: direction * speed * Math.cos(angle),
    y: -speed * Math.sin(angle),
  };
}

/**
 * A throw from `from` that lands on `to`: at `speed` if that reaches, or just
 * hard enough (up to `maxSpeed`) and dropping onto it from above if not.
 */
export function lobVelocity(
  from: Vec,
  to: Vec,
  speed: number,
  maxSpeed: number,
  gravity: number
): Vec {
  const rise = from.y - to.y;
  // The slowest throw that gets there, and a hair over for rounding.
  const needed =
    1.01 * Math.sqrt(gravity * (rise + Math.hypot(to.x - from.x, rise)));
  return needed <= speed
    ? ballisticVelocity(from, to, speed, gravity)
    : ballisticVelocity(from, to, Math.min(needed, maxSpeed), gravity, true);
}

/**
 * Where something launched at `velocity` from `from` flies under `gravity`, a
 * point per step (the way Matter moves it), for `steps` or until it lands:
 * `landing` says how far along a step that is (0..1), or null if it doesn't.
 */
export function flightPath(
  from: Vec,
  velocity: Vec,
  gravity: number,
  landing: (from: Vec, to: Vec) => number | null,
  steps: number
): Vec[] {
  const path: Vec[] = [];
  let at = from;
  let vy = velocity.y;
  for (let i = 0; i < steps; i++) {
    vy += gravity;
    const next = { x: at.x + velocity.x, y: at.y + vy };
    const landed = landing(at, next);
    if (landed !== null) {
      path.push({
        x: at.x + velocity.x * landed,
        y: at.y + vy * landed,
      });
      break;
    }
    path.push(next);
    at = next;
  }
  return path;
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
