// The platform graph. Pure: rectangles in, graph out, so it tests without a
// browser (see test/nav.test.ts).
//
// Platforms are one-way: a hog going up passes straight through them and only
// lands on the way down, and there are no walls or ceilings. So whether a hog
// can get from one surface to another is plain kinematics: can its fall, jump
// or double jump carry it to the other surface's height while it covers the
// horizontal gap? Nothing can be in the way.
//
// Landing somewhere in between (a platform under the arc) isn't modelled: the
// follower notices it landed somewhere unexpected and replans from there.

/** The top edge of something a hog can stand on. Screen space, y down. */
export type Surface = { id: number; left: number; right: number; y: number };

/** How a hog moves. Velocities are px per 60Hz step, like Matter's. */
export type Motion = {
  /** Hitbox width. */
  width: number;
  /** Horizontal speed while following a path, on the ground and in the air. */
  speed: number;
  /** Negative is up. */
  jumpVelocity: number;
  maxJumps: number;
  /** px per step². */
  gravity: number;
  frictionAir: number;
};

export type MoveKind = "walk" | "drop" | "jump" | "double";

/** One way off a surface: set off from `takeoff`, steer for `land`. */
export type Move = {
  from: number;
  to: number;
  kind: MoveKind;
  takeoff: number;
  land: number;
  /** Steps in the air (or crossing), plus a penalty so plain routes win. */
  cost: number;
};

export type NavGraph = {
  surfaces: Surface[];
  byId: Map<number, Surface>;
  motion: Motion;
  moves: Move[];
  movesFrom: Map<number, Move[]>;
};

/** Where a hog is (or wants to be): on a surface, at an x. */
export type Place = { surface: number; x: number };

// A jump has to clear the surface by this much at its apex, or the hog skims
// it and the collision can go either way.
const CLEARANCE = 10;
// Keep landings this far in from a surface's ends (or its middle, if narrow).
const EDGE_MARGIN = 8;
// Same height to within this, and a gap the hitbox spans: just walk across.
const STEP = 2;
// Leave some of the theoretical reach unused: the follower isn't perfect.
const REACH_SLACK = 0.85;
// In steps: prefer walking to dropping to jumping to double jumping.
const PENALTY: Record<MoveKind, number> = {
  walk: 0,
  drop: 10,
  jump: 25,
  double: 50,
};
const MAX_STEPS = 400;
const MAX_MOVES_PER_SURFACE = 12;

/** Feet height above takeoff (up is +) after each 60Hz step, and its peak. */
export type Arc = { heights: number[]; peak: number; peakAt: number };

/**
 * Walking off an edge (0 jumps), a jump, or a jump with a second one at the
 * apex. Steps the way Matter's Verlet integrator does.
 */
export function arc(motion: Motion, jumps: 0 | 1 | 2): Arc {
  const drag = 1 - motion.frictionAir;
  let vy = jumps > 0 ? motion.jumpVelocity : 0;
  let used = jumps > 0 ? 1 : 0;
  let y = 0;
  const heights: number[] = [];
  let peak = 0;
  let peakAt = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    if (used < jumps && vy >= 0) {
      vy = motion.jumpVelocity;
      used++;
    }
    vy = vy * drag + motion.gravity;
    y += vy;
    heights.push(-y);
    if (-y > peak) {
      peak = -y;
      peakAt = step;
    }
  }
  return { heights, peak, peakAt };
}

/**
 * Steps until feet following `arc` come down through `rise` (the target's
 * height above takeoff), or null if they never get high enough to land there.
 * Past the peak the heights only fall, so it's a binary search.
 */
export function landingStep({ heights, peak, peakAt }: Arc, rise: number) {
  if (rise > 0 && peak < rise + CLEARANCE) {
    return null;
  }
  let lo = peakAt;
  let hi = heights.length - 1;
  if (heights[hi] >= rise) {
    return null;
  }
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (heights[mid] < rise) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return lo + 1;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Where the hog's centre can be to stand safely on `s`. */
function standRange(s: Surface): [number, number] {
  const margin = Math.min(EDGE_MARGIN, (s.right - s.left) / 2);
  return [s.left + margin, s.right - margin];
}

type Arcs = { fall: Arc; jump: Arc; double: Arc | null };

/** The cheapest way from `a` onto `b`, if there is one. */
function bestMove(
  a: Surface,
  b: Surface,
  motion: Motion,
  arcs: Arcs,
  byHeight: Surface[]
): Move | null {
  const rise = a.y - b.y;
  const half = motion.width / 2;

  /**
   * The x nearest `preferred` in `target` where a hog coming down from
   * `top` reaches `b` without something else catching it first (a platform
   * over `b` would), or null if all of `target` is covered.
   */
  const clearLanding = (
    top: number,
    preferred: number,
    [min, max]: [number, number]
  ): number | null => {
    const covers: [number, number][] = [];
    for (const c of byHeight) {
      if (c.y >= b.y) {
        break;
      }
      if (c !== a && c.y > top && c.right + half > min && c.left - half < max) {
        covers.push([c.left - half, c.right + half]);
      }
    }
    const clear = (x: number) =>
      x >= min && x <= max && covers.every(([l, r]) => x <= l || x >= r);
    const options = [clamp(preferred, min, max), min, max];
    covers.forEach(([l, r]) => options.push(l - 1, r + 1));
    let best: number | null = null;
    for (const x of options) {
      if (
        clear(x) &&
        (best === null || Math.abs(x - preferred) < Math.abs(best - preferred))
      ) {
        best = x;
      }
    }
    return best;
  };
  let best: Move | null = null;
  const move = (
    kind: MoveKind,
    takeoff: number,
    land: number,
    steps: number
  ) => {
    const cost = steps + PENALTY[kind];
    if (!best || cost < best.cost) {
      best = { from: a.id, to: b.id, kind, takeoff, land, cost };
    }
  };

  // Walk: level, and the gap is narrower than half the hitbox.
  const gap = Math.max(b.left - a.right, a.left - b.right);
  if (Math.abs(rise) <= STEP && gap <= half) {
    const takeoff = b.left >= a.right ? a.right : a.left;
    const land = clamp(takeoff, ...standRange(b));
    move("walk", takeoff, land, Math.abs(land - takeoff) / motion.speed);
    return best;
  }

  if (rise > STEP) {
    // Up: jump through `b` from below (or beside) and come down on it. Set off
    // from the point of `a` nearest `b`.
    const target = standRange(b);
    const [aMin, aMax] = standRange(a);
    const lo = Math.max(aMin, target[0]);
    const hi = Math.min(aMax, target[1]);
    const takeoff = lo <= hi ? (lo + hi) / 2 : aMax < target[0] ? aMax : aMin;
    jumps(takeoff, target);
  } else {
    // Level or down: off one end of `a`, landing clear of it (or the hog
    // just comes back down on `a`). Walk off, or jump off for more reach.
    for (const side of [-1, 1] as const) {
      const edge = side < 0 ? a.left : a.right;
      // Only the part of `b` past this end of `a`.
      const target: [number, number] =
        side < 0
          ? [
              b.left + EDGE_MARGIN,
              Math.min(b.right - EDGE_MARGIN, a.left - half),
            ]
          : [
              Math.max(b.left + EDGE_MARGIN, a.right + half),
              b.right - EDGE_MARGIN,
            ];
      if (target[0] > target[1]) {
        continue;
      }
      const fall = landingStep(arcs.fall, rise);
      const land = clearLanding(a.y, edge + side * half, target);
      if (
        rise < -STEP &&
        fall !== null &&
        land !== null &&
        Math.abs(land - edge) <= motion.speed * fall * REACH_SLACK + half
      ) {
        move("drop", edge, land, fall);
      }
      jumps(edge, target);
    }
  }

  function jumps(takeoff: number, target: [number, number]) {
    for (const [kind, path] of [
      ["jump", arcs.jump],
      ["double", arcs.double],
    ] as const) {
      const steps = path && landingStep(path, rise);
      const land = steps && clearLanding(a.y - path.peak, takeoff, target);
      if (
        steps &&
        land !== null &&
        Math.abs(land - takeoff) <= motion.speed * steps * REACH_SLACK
      ) {
        move(kind, takeoff, land, steps);
      }
    }
  }

  return best;
}

export function buildNavGraph(surfaces: Surface[], motion: Motion): NavGraph {
  const arcs: Arcs = {
    fall: arc(motion, 0),
    jump: arc(motion, 1),
    double: motion.maxJumps >= 2 ? arc(motion, 2) : null,
  };
  // No move covers more ground sideways than a double jump's whole flight.
  const reach =
    motion.speed * (arcs.double ?? arcs.jump).heights.length + motion.width;
  const byHeight = [...surfaces].sort((p, q) => p.y - q.y);
  const all: Move[] = [];
  for (const a of surfaces) {
    for (const b of surfaces) {
      if (a !== b && Math.max(b.left - a.right, a.left - b.right) <= reach) {
        const move = bestMove(a, b, motion, arcs, byHeight);
        if (move) {
          all.push(move);
        }
      }
    }
  }
  // A busy page has a move from everything to nearly everything. The long
  // ones mostly get there by way of short ones (and would land on something in
  // between anyway), so keep each surface's cheapest few ways out and its
  // cheapest few ways in. Both, so nothing gets cut off.
  const keep = new Set<Move>();
  for (const key of ["from", "to"] as const) {
    const groups = new Map<number, Move[]>();
    all.forEach((m) => groups.set(m[key], [...(groups.get(m[key]) ?? []), m]));
    groups.forEach((group) =>
      group
        .sort((x, y) => x.cost - y.cost)
        .slice(0, MAX_MOVES_PER_SURFACE)
        .forEach((m) => keep.add(m))
    );
  }
  const moves = all.filter((m) => keep.has(m));
  const movesFrom = new Map<number, Move[]>();
  moves.forEach((m) =>
    movesFrom.set(m.from, [...(movesFrom.get(m.from) ?? []), m])
  );
  const byId = new Map(surfaces.map((s) => [s.id, s]));
  return { surfaces, byId, motion, moves, movesFrom };
}

/**
 * The surface a hog with its feet at `feet` is standing on, if any. Its centre
 * can hang over the end by up to half its width and still be standing.
 */
export function surfaceUnder(
  graph: NavGraph,
  x: number,
  feet: number,
  tolerance = 6
): Surface | undefined {
  const half = graph.motion.width / 2;
  return graph.surfaces.find(
    (s) =>
      Math.abs(s.y - feet) <= tolerance &&
      x >= s.left - half &&
      x <= s.right + half
  );
}

/** The first surface at or below `y` (screen space) under `x`. */
export function surfaceBelow(
  graph: NavGraph,
  x: number,
  y: number
): Surface | undefined {
  let best: Surface | undefined;
  for (const s of graph.surfaces) {
    if (s.y >= y && x >= s.left && x <= s.right && (!best || s.y < best.y)) {
      best = s;
    }
  }
  return best;
}

/**
 * The cheapest moves from `start` to `goal`: Dijkstra over surfaces, where
 * walking along one costs the distance from where the hog landed on it to the
 * next takeoff. Returns [] when already on the goal's surface, and null when
 * it can't be reached.
 */
export function findPath(
  graph: NavGraph,
  start: Place,
  goal: Place
): Move[] | null {
  const speed = graph.motion.speed;
  const cost = new Map([[start.surface, 0]]);
  const arriveAt = new Map([[start.surface, start.x]]);
  const via = new Map<number, Move>();
  const done = new Set<number>();
  const heap = new MinHeap();
  heap.push(0, start.surface);
  while (heap.size > 0) {
    const [here, surface] = heap.pop();
    if (done.has(surface)) {
      continue;
    }
    done.add(surface);
    if (surface === goal.surface) {
      const path: Move[] = [];
      for (let s = surface; s !== start.surface; s = via.get(s)!.from) {
        path.unshift(via.get(s)!);
      }
      return path;
    }
    const x = arriveAt.get(surface)!;
    for (const move of graph.movesFrom.get(surface) ?? []) {
      const next = here + Math.abs(move.takeoff - x) / speed + move.cost;
      if (!done.has(move.to) && next < (cost.get(move.to) ?? Infinity)) {
        cost.set(move.to, next);
        arriveAt.set(move.to, move.land);
        via.set(move.to, move);
        heap.push(next, move.to);
      }
    }
  }
  return null;
}

/** Just enough binary heap for findPath: [cost, state] pairs. */
class MinHeap {
  private items: [number, number][] = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, state: number): void {
    const items = this.items;
    items.push([cost, state]);
    for (let i = items.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= items[i][0]) {
        break;
      }
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop(): [number, number] {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      for (let i = 0; ;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left][0] < items[smallest][0]) {
          smallest = left;
        }
        if (right < items.length && items[right][0] < items[smallest][0]) {
          smallest = right;
        }
        if (smallest === i) {
          break;
        }
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}
