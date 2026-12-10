// The platform graph. Pure: rectangles in, graph out, so it tests without a
// browser (see test/nav.test.ts).
//
// Platforms are one-way: a hog going up passes straight through them and only
// lands on the way down, and there are no walls or ceilings. It can also drop
// down through the one it's standing on, like the player holding down. So
// whether a hog can get from one surface to another is plain kinematics: can
// its fall, jump or double jump carry it to the other surface's height while
// it covers the horizontal gap? Nothing can be in the way.
//
// Landing somewhere in between (a platform under the arc) isn't modelled: the
// follower notices it landed somewhere unexpected and replans from there.

/** The top edge of something a hog can stand on. Screen space, y down. */
export type Surface = {
  id: number;
  left: number;
  right: number;
  y: number;
  /** Can't be dropped through (the ground). */
  solid?: boolean;
};

/** How a hog moves. Velocities are px per 60Hz step, like Matter's. */
export type Motion = {
  /** Hitbox size. */
  width: number;
  height: number;
  /** Horizontal speed while following a path, on the ground and in the air. */
  speed: number;
  /** Negative is up. */
  jumpVelocity: number;
  maxJumps: number;
  /** px per step². */
  gravity: number;
  frictionAir: number;
};

export type MoveKind = "walk" | "drop" | "through" | "jump" | "double";

/** One way off a surface: set off from `takeoff`, steer for `land`. */
export type Move = {
  from: number;
  to: number;
  kind: MoveKind;
  takeoff: number;
  land: number;
  /** Steps in the air (or crossing), plus a penalty so plain routes win. */
  cost: number;
  /**
   * How far the whole move can shift (takeoff and landing together) and still
   * work, as [most left, most right]. Each hog picks its own spot in it (see
   * PathFollower), or a crowd going the same way stacks up in one column.
   */
  slide?: [number, number];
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
// Ground to ground (the arena's hills), a step up to this high is walked up:
// the level lifts hogs up stairs (Level.climb). Platforms are one-way, so a
// hog walks through the side of one, not up it.
export const CLIMB = 12;

/** How much higher `b` can be than `a` and still be walked onto. */
function stepBetween(a: Surface, b: Surface): number {
  return a.solid && b.solid ? CLIMB : STEP;
}
// Leave some of the theoretical reach unused: the follower isn't perfect.
const REACH_SLACK = 0.85;
// Dropping through a platform, a hog falls its own height plus this (the
// platform's 5px, and some slack) before platforms catch it again.
const PASS_MARGIN = 10;
// In steps: prefer walking to dropping to jumping to double jumping. Dropping
// through costs a little more than walking off the end, unless the end's far.
const PENALTY: Record<MoveKind, number> = {
  walk: 0,
  drop: 10,
  through: 20,
  jump: 25,
  double: 50,
};
const MAX_STEPS = 400;
const MAX_MOVES_PER_SURFACE = 12;

/** Feet height above takeoff (up is +) after each 60Hz step, and its peak. */
/**
 * The second jump of a double goes just before the apex, px per step. At the
 * apex platforms turn solid again (see Hedgehog's collision mask), and one
 * the hog is jumping up through stops him dead with his head in it.
 */
export const SECOND_JUMP_VY = -1;

export type Arc = { heights: number[]; peak: number; peakAt: number };

/**
 * Walking off an edge (0 jumps), a jump, or a jump with a second one at the
 * apex (just before it). Steps the way Matter's Verlet integrator does.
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
    if (used < jumps && vy >= SECOND_JUMP_VY) {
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

/** The point of `a` nearest `target`: over it if they overlap. */
function nearestTakeoff(a: Surface, [min, max]: [number, number]): number {
  const [aMin, aMax] = standRange(a);
  const lo = Math.max(aMin, min);
  const hi = Math.min(aMax, max);
  return lo <= hi ? (lo + hi) / 2 : aMax < min ? aMax : aMin;
}

type Arcs = { fall: Arc; jump: Arc; double: Arc | null };

/**
 * The cheapest way from `a` onto `b` off an end or by jumping, and the way
 * down through `a`: whichever exist. Both, as walking to the end versus
 * dropping where you stand depends on where on `a` the hog is.
 */
function bestMoves(
  a: Surface,
  b: Surface,
  motion: Motion,
  arcs: Arcs,
  byHeight: Surface[]
): Move[] {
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
    const covers = coversOver(top, [min, max]);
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
  /** Where in `target` something over `b` catches a hog coming down from `top`. */
  function coversOver(top: number, [min, max]: [number, number]) {
    const covers: [number, number][] = [];
    for (const c of byHeight) {
      if (c.y >= b.y) {
        break;
      }
      if (c !== a && c.y > top && c.right + half > min && c.left - half < max) {
        covers.push([c.left - half, c.right + half]);
      }
    }
    return covers;
  }

  /**
   * Move.slide: the takeoff stays on `a`, the landing stays in `target` and
   * clear of whatever's over it (anywhere clearLanding would have taken).
   */
  const slideOf = (
    top: number,
    takeoff: number,
    land: number,
    target: [number, number]
  ): [number, number] | undefined => {
    let [lo, hi] = target;
    for (const [l, r] of coversOver(top, target)) {
      if (land >= r) {
        lo = Math.max(lo, r + 1);
      } else {
        hi = Math.min(hi, l - 1);
      }
    }
    const [aMin, aMax] = standRange(a);
    const slide: [number, number] = [
      Math.max(aMin - takeoff, lo - land),
      Math.min(aMax - takeoff, hi - land),
    ];
    return slide[1] - slide[0] > 1 ? slide : undefined;
  };

  // `as`, so TS doesn't narrow them to null: `move()` assigns them.
  let best = null as Move | null;
  let through = null as Move | null;
  const move = (
    kind: MoveKind,
    takeoff: number,
    land: number,
    steps: number,
    slide?: [number, number]
  ) => {
    const cost = steps + PENALTY[kind];
    const found = { from: a.id, to: b.id, kind, takeoff, land, cost, slide };
    if (kind === "through") {
      through = found;
    } else if (!best || cost < best.cost) {
      best = found;
    }
  };

  // Walk: level, and the gap is narrower than half the hitbox.
  const gap = Math.max(b.left - a.right, a.left - b.right);
  const step = stepBetween(a, b);
  if (Math.abs(rise) <= step && gap <= half) {
    const takeoff = b.left >= a.right ? a.right : a.left;
    const land = clamp(takeoff, ...standRange(b));
    move("walk", takeoff, land, Math.abs(land - takeoff) / motion.speed);
    return best ? [best] : [];
  }

  if (rise > step) {
    // Up: jump through `b` from below (or beside) and come down on it. Set off
    // from the point of `a` nearest `b`.
    // Anywhere under it does, so these slide.
    const target = standRange(b);
    jumps(nearestTakeoff(a, target), target, true);
  } else {
    // Level or down: off one end of `a`, landing clear of it (or the hog
    // just comes back down on `a`). Walk off, or jump off for more reach.
    // Land a little way past the end, not with a toe on it: the hog has to
    // be clear of `a` to fall, and his steering stops a pixel or two short.
    const clear = half + EDGE_MARGIN;
    for (const side of [-1, 1] as const) {
      const edge = side < 0 ? a.left : a.right;
      // Only the part of `b` past this end of `a`.
      const target: [number, number] =
        side < 0
          ? [
              b.left + EDGE_MARGIN,
              Math.min(b.right - EDGE_MARGIN, a.left - clear),
            ]
          : [
              Math.max(b.left + EDGE_MARGIN, a.right + clear),
              b.right - EDGE_MARGIN,
            ];
      if (target[0] > target[1]) {
        continue;
      }
      // Something about level within a hog's width past this end: walking off
      // just walks into it, or onto it (that's a walk move, and it can drop
      // from its own far end). Left in, a hog drops for the gap between two
      // buttons, lands on the next one, drops back for the gap, forever.
      const blocked = byHeight.some(
        (c) =>
          c !== a &&
          c.y <= a.y + stepBetween(a, c) &&
          c.y >= a.y - motion.height &&
          (side < 0
            ? c.right > edge - motion.width && c.left < edge
            : c.left < edge + motion.width && c.right > edge)
      );
      const fall = landingStep(arcs.fall, rise);
      const land = clearLanding(a.y, edge + side * clear, target);
      if (
        !blocked &&
        rise < -step &&
        fall !== null &&
        land !== null &&
        Math.abs(land - edge) <= motion.speed * fall * REACH_SLACK + half
      ) {
        move("drop", edge, land, fall);
      }
      jumps(edge, target);
    }

    // Down through `a` itself. Platforms let go until the hog's head clears
    // `a`, so anything in that first stretch is fallen through as well.
    const passed = motion.height + PASS_MARGIN;
    if (!a.solid && rise < -passed) {
      const target = standRange(b);
      const takeoff = nearestTakeoff(a, target);
      const fall = landingStep(arcs.fall, rise);
      const land = fall && clearLanding(a.y + passed, takeoff, target);
      if (
        fall &&
        land !== null &&
        Math.abs(land - takeoff) <= motion.speed * fall * REACH_SLACK
      ) {
        move(
          "through",
          takeoff,
          land,
          fall,
          slideOf(a.y + passed, takeoff, land, target)
        );
      }
    }
  }

  function jumps(takeoff: number, target: [number, number], slides = false) {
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
        const top = a.y - path.peak;
        move(
          kind,
          takeoff,
          land,
          steps,
          slides ? slideOf(top, takeoff, land, target) : undefined
        );
      }
    }
  }

  return [best, through].filter((m): m is Move => m !== null);
}

/**
 * Cut the ends of each surface the hog can't stand on: the next button along,
 * a few px higher, catches his body before he gets there. Left in, he walks
 * to that end to take off and never arrives.
 */
function trimEnds(surfaces: Surface[], motion: Motion): Surface[] {
  const half = motion.width / 2;
  return surfaces.flatMap((a) => {
    let { left, right } = a;
    for (const c of surfaces) {
      if (
        c === a ||
        c.y <= a.y - motion.height ||
        c.y >= a.y - stepBetween(a, c)
      ) {
        continue;
      }
      // ponytail: ends only. One low over the middle would split `a` in two.
      if (c.left - half < left + EDGE_MARGIN && c.right + half > left) {
        left = Math.max(left, c.right + half);
      }
      if (c.right + half > right - EDGE_MARGIN && c.left - half < right) {
        right = Math.min(right, c.left - half);
      }
    }
    if (left >= right) {
      return [];
    }
    return left === a.left && right === a.right ? [a] : [{ ...a, left, right }];
  });
}

export function buildNavGraph(all: Surface[], motion: Motion): NavGraph {
  const surfaces = trimEnds(all, motion);
  const arcs: Arcs = {
    fall: arc(motion, 0),
    jump: arc(motion, 1),
    double: motion.maxJumps >= 2 ? arc(motion, 2) : null,
  };
  // No move covers more ground sideways than a double jump's whole flight.
  const reach =
    motion.speed * (arcs.double ?? arcs.jump).heights.length + motion.width;
  const byHeight = [...surfaces].sort((p, q) => p.y - q.y);
  const found: Move[] = [];
  for (const a of surfaces) {
    for (const b of surfaces) {
      if (a !== b && Math.max(b.left - a.right, a.left - b.right) <= reach) {
        found.push(...bestMoves(a, b, motion, arcs, byHeight));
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
    found.forEach((m) =>
      groups.set(m[key], [...(groups.get(m[key]) ?? []), m])
    );
    groups.forEach((group) =>
      group
        .sort((x, y) => x.cost - y.cost)
        .slice(0, MAX_MOVES_PER_SURFACE)
        .forEach((m) => keep.add(m))
    );
  }
  const moves = found.filter((m) => keep.has(m));
  const movesFrom = new Map<number, Move[]>();
  moves.forEach((m) =>
    movesFrom.set(m.from, [...(movesFrom.get(m.from) ?? []), m])
  );
  const byId = new Map(surfaces.map((s) => [s.id, s]));
  return { surfaces, byId, motion, moves, movesFrom };
}

/**
 * The surface a hog with its feet at `feet` is standing on, if any. Its centre
 * can hang over the end by up to half its width and still be standing. On two
 * at once (crossing a gap), the first of `prefer` that's under him wins.
 */
export function surfaceUnder(
  graph: NavGraph,
  x: number,
  feet: number,
  ...prefer: (number | undefined)[]
): Surface | undefined {
  const half = graph.motion.width / 2;
  const under = graph.surfaces.filter(
    (s) =>
      Math.abs(s.y - feet) <= 6 && x >= s.left - half && x <= s.right + half
  );
  for (const id of prefer) {
    const s = under.find((s) => s.id === id);
    if (s) {
      return s;
    }
  }
  return under[0];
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
