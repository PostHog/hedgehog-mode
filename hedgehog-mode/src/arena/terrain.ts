import Matter from "matter-js";
import { Graphics } from "pixi.js";
import { CLIMB } from "../ai/nav";
import { hitbox } from "../ai/navigator";
import { COLLISIONS } from "../misc/collisions";
import type { GameElement, HedgehogModeInterface, Level } from "../types";
import { FloatingPlatform, Path } from "./platforms";

/**
 * The arena's ground: rolling hills from a seed, in 6px columns whose tops
 * step in 6px, so it reads as pixel art and every bit of it is flat. Flat
 * matters: hogs find their way around on flat surfaces (see ai/nav), and walk
 * up the steps between them (`climb`). Explosions dig craters out of it.
 */

/** px: the width of a column, and the step its height moves in. */
export const COLUMN = 6;
// The ground never goes lower than this above the bottom: craters stop here.
const BEDROCK = 36;
// How far below the screen the ground's bodies reach (so nothing gets under).
const DEPTH = 80;
// Walls just off each side, this thick, so nobody leaves the arena.
const WALL = 200;
const GRASS = 10;
// Floating platforms: never higher than this, and at least this far above
// the ground (room to walk under). Where two could meet, at least this far
// apart side to side, and this far up and down (room to stand between).
const PLATFORM_CEILING = 90;
const PLATFORM_CLEARANCE = 90;
const PLATFORM_GAP = 40;
const PLATFORM_HEADROOM = 70;

// From the-game's palette.
export const GRASS_COLOURS = [0x6f8d4f, 0x4e7227, 0x326a1f];
const SOIL_COLOURS = [0x6e563e, 0x4f3a28, 0x3b2b1b];

/** Deterministic randomness: same seed, same hills. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1D noise, 0 to 1, a few octaves of it. */
function fractalNoise(random: () => number, octaves: number) {
  const lattice = Array.from({ length: 256 }, random);
  const noise = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const t = f * f * (3 - 2 * f);
    const a = lattice[i & 255];
    return a + (lattice[(i + 1) & 255] - a) * t;
  };
  return (x: number) => {
    let sum = 0;
    let norm = 0;
    for (let o = 0, amp = 1; o < octaves; o++, amp *= 0.5) {
      sum += noise(x * 2 ** o) * amp;
      norm += amp;
    }
    return sum / norm;
  };
}

const snap = (y: number) => Math.round(y / COLUMN) * COLUMN;

/**
 * The top of column `i` (screen y), for hills laid out across a screen this
 * size. Past its right edge they carry on, for a window made wider.
 */
function hillsFor(seed: number, width: number, height: number) {
  const hills = fractalNoise(seededRandom(seed), 3);
  const columns = Math.ceil(width / COLUMN);
  const base = height * 0.12;
  const amplitude = height * 0.36;
  return (i: number) => {
    const n = hills((i / columns) * 3.2);
    // Stretched, so there are real hills and valleys, not a gentle wobble.
    const h = base + amplitude * Math.min(1, Math.max(0, (n - 0.2) / 0.6));
    return snap(height - h);
  };
}

/** The top of each column (screen y), for a screen this size. */
export function generateTops(
  seed: number,
  width: number,
  height: number
): number[] {
  const topAt = hillsFor(seed, width, height);
  return Array.from({ length: Math.ceil(width / COLUMN) }, (_, i) => topAt(i));
}

/**
 * Dig out a circle: every column under it drops to the circle's bottom edge
 * (no lower than `floor`). Returns the first and last column that changed.
 */
export function carveTops(
  tops: number[],
  at: Matter.Vector,
  radius: number,
  floor: number
): [number, number] | null {
  let changed: [number, number] | null = null;
  const first = Math.max(0, Math.floor((at.x - radius) / COLUMN));
  const last = Math.min(tops.length - 1, Math.floor((at.x + radius) / COLUMN));
  for (let i = first; i <= last; i++) {
    const dx = (i + 0.5) * COLUMN - at.x;
    if (Math.abs(dx) > radius) {
      continue;
    }
    const bottom = snap(
      Math.min(floor, at.y + Math.sqrt(radius ** 2 - dx ** 2))
    );
    if (bottom > tops[i]) {
      tops[i] = bottom;
      changed = changed ? [changed[0], i] : [i, i];
    }
  }
  return changed;
}

export type Run = { from: number; to: number; top: number };

/** Columns side by side at the same height, as one: [from, to) and its top. */
export function runsOf(tops: number[]): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < tops.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.top === tops[i]) {
      last.to = i + 1;
    } else {
      runs.push({ from: i, to: i + 1, top: tops[i] });
    }
  }
  return runs;
}

/** One flat stretch of ground: what hogs stand on and the nav sees. */
class GroundRun implements GameElement {
  isInteractive = false;
  isFlammable = true;
  rigidBody: Matter.Body;

  constructor(run: Run, height: number) {
    const left = run.from * COLUMN;
    const width = (run.to - run.from) * COLUMN;
    const bottom = height + DEPTH;
    this.rigidBody = Matter.Bodies.rectangle(
      left + width / 2,
      (run.top + bottom) / 2,
      width,
      bottom - run.top,
      {
        isStatic: true,
        // The label the navigator (and everything else) knows ground by.
        label: "Ground",
        collisionFilter: {
          category: COLLISIONS.GROUND,
          mask: COLLISIONS.PLATFORM | COLLISIONS.ACTOR | COLLISIONS.PROJECTILE,
        },
      }
    );
  }

  update(): void {}
}

const keyOf = (run: Run) => `${run.from}:${run.to}:${run.top}`;

export class Terrain implements Level {
  readonly tops: number[] = [];
  private width = window.innerWidth;
  private height = window.innerHeight;
  // The hills, as generated for the window the map was made in, and how far
  // they've moved down since (the ground follows the bottom of the window).
  private readonly hills: (i: number) => number;
  private readonly bornHeight = this.height;
  private shift = 0;
  // Where the ground started out: the soil's layers follow it, so a crater
  // shows the layers it cut through.
  private readonly surface: number[] = [];
  private readonly grassy: boolean[] = [];
  private readonly grassColour: number[] = [];
  private readonly layers: number[][] = [];
  private readonly random: () => number;
  private readonly wobble: (x: number) => number;
  private readonly view = new Graphics();
  private readonly runs = new Map<string, GroundRun>();
  private readonly walls: Matter.Body[];
  private readonly platforms = new Set<FloatingPlatform>();

  constructor(
    private game: HedgehogModeInterface,
    readonly seed: number
  ) {
    this.hills = hillsFor(seed, this.width, this.height);
    this.random = seededRandom(seed + 1);
    this.wobble = fractalNoise(seededRandom(seed + 2), 2);
    const columns = Math.ceil(this.width / COLUMN);
    for (let i = 0; i < columns; i++) {
      this.addColumn(i);
    }

    this.walls = [-WALL / 2, this.width + WALL / 2].map((x) =>
      Matter.Bodies.rectangle(x, this.height / 2, WALL, this.height * 4, {
        isStatic: true,
        label: "Wall",
        collisionFilter: {
          category: COLLISIONS.GROUND,
          mask: COLLISIONS.ACTOR | COLLISIONS.PROJECTILE,
        },
      })
    );
    Matter.Composite.add(game.engine.world, this.walls);
    // Behind everyone.
    game.app.stage.addChildAt(this.view, 0);
    this.syncRuns();
    this.draw();
  }

  /**
   * Fit a resized window, keeping the map as it is (craters and all): the
   * ground stays on the bottom, columns come and go at the right, and
   * platforms that no longer fit go. Returns how far everything moved down.
   */
  resize(width: number, height: number): number {
    const shift = snap(height - this.bornHeight);
    const dy = shift - this.shift;
    this.shift = shift;
    this.width = width;
    this.height = height;
    for (let i = 0; i < this.tops.length; i++) {
      this.tops[i] += dy;
      this.surface[i] += dy;
    }
    const columns = Math.ceil(width / COLUMN);
    for (const list of [
      this.tops,
      this.surface,
      this.grassy,
      this.grassColour,
      this.layers,
    ]) {
      list.length = Math.min(list.length, columns);
    }
    for (let i = this.tops.length; i < columns; i++) {
      this.addColumn(i);
    }
    // ponytail: the walls are 4x the window tall from the start, so they
    // cover anything short of a window four times taller.
    Matter.Body.setPosition(this.walls[0], { x: -WALL / 2, y: height / 2 });
    Matter.Body.setPosition(this.walls[1], {
      x: width + WALL / 2,
      y: height / 2,
    });
    for (const platform of this.platforms) {
      const { path } = platform;
      path.y += dy;
      if (
        path.x + path.swing + path.width > width ||
        path.y - path.lift < PLATFORM_CEILING / 2
      ) {
        this.platforms.delete(platform);
        this.game.removeElement(platform);
      }
    }
    this.syncRuns();
    this.draw();
    return dy;
  }

  groundY(x: number): number {
    const i = Math.min(
      this.tops.length - 1,
      Math.max(0, Math.floor(x / COLUMN))
    );
    return this.tops[i];
  }

  /** Bring the floating platforms up to `count`, where there's room. */
  addPlatforms(count: number): void {
    for (let tries = 0; this.platforms.size < count && tries < 80; tries++) {
      const path = this.randomPath();
      if (path) {
        const platform = new FloatingPlatform(this.game, path, Math.random);
        this.game.elements.push(platform);
        this.platforms.add(platform);
      }
    }
  }

  /**
   * Up and down, across, a diagonal or a loop, or null if this one doesn't
   * fit: everywhere it goes is under the ceiling, clear of the ground, and
   * clear of everywhere the others go.
   */
  private randomPath(): Path | null {
    const width = (18 + Math.floor(Math.random() * 12)) * COLUMN;
    const kind = Math.floor(Math.random() * 4);
    const swing = kind === 0 ? 0 : 40 + Math.random() * (kind === 1 ? 120 : 60);
    const lift = kind === 1 ? 0 : 30 + Math.random() * (kind === 0 ? 80 : 40);
    const twist = kind === 3 ? Math.PI / 2 : Math.random() < 0.5 ? 0 : Math.PI;
    const room = this.width - width - 2 * swing;
    if (room < 0) {
      return null;
    }
    const x = swing + Math.random() * room;
    const left = x - swing;
    const right = x + swing + width;
    let ground = this.height;
    for (let at = left; at <= right; at += COLUMN) {
      ground = Math.min(ground, this.groundY(at));
    }
    const highest = PLATFORM_CEILING + lift;
    const lowest = ground - PLATFORM_CLEARANCE - lift;
    if (lowest < highest) {
      return null;
    }
    const y = highest + Math.random() * (lowest - highest);
    const crowded = [...this.platforms].some(
      ({ path: other }) =>
        other.x - other.swing < right + PLATFORM_GAP &&
        left < other.x + other.swing + other.width + PLATFORM_GAP &&
        other.y - other.lift < y + lift + PLATFORM_HEADROOM &&
        y - lift < other.y + other.lift + PLATFORM_HEADROOM
    );
    return crowded
      ? null
      : {
          x,
          y,
          width,
          swing,
          lift,
          twist,
          periodMs: 10000 + Math.random() * 6000,
          phase: Math.random() * Math.PI * 2,
        };
  }

  hit(from: Matter.Vector, to: Matter.Vector): number | null {
    // A floating platform's top, crossed either way.
    let best: number | null = null;
    for (const platform of this.platforms) {
      const { min, max } = platform.rigidBody.bounds;
      if (from.y < min.y === to.y < min.y) {
        continue;
      }
      const t = (min.y - from.y) / (to.y - from.y);
      const x = from.x + (to.x - from.x) * t;
      if (x >= min.x && x <= max.x && (best === null || t < best)) {
        best = t;
      }
    }
    const ground = this.groundHit(from, to);
    return ground === null || (best !== null && best < ground) ? best : ground;
  }

  private groundHit(from: Matter.Vector, to: Matter.Vector): number | null {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    // ponytail: sampled every 3px, not exact. Plenty for a 6px grid.
    const samples = Math.max(1, Math.ceil(length / 3));
    for (let s = 1; s <= samples; s++) {
      const t = s / samples;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      if (x >= 0 && x < this.width && y >= this.groundY(x)) {
        return t;
      }
    }
    return null;
  }

  carve(at: Matter.Vector, radius: number): void {
    // Floating platforms in the blast go entirely.
    for (const platform of this.platforms) {
      const { min, max } = platform.rigidBody.bounds;
      const dx = Math.max(min.x - at.x, 0, at.x - max.x);
      // Its art hangs about 20px below its top.
      const dy = Math.max(min.y - at.y, 0, at.y - (min.y + 20));
      if (Math.hypot(dx, dy) <= radius) {
        this.platforms.delete(platform);
        this.game.removeElement(platform);
      }
    }
    const changed = carveTops(this.tops, at, radius, this.height - BEDROCK);
    if (!changed) {
      return;
    }
    for (let i = changed[0]; i <= changed[1]; i++) {
      this.grassy[i] = false;
    }
    this.syncRuns();
    this.draw();
  }

  climb(body: Matter.Body, direction: number): void {
    const box = hitbox(body);
    const ahead = direction > 0 ? box.max.x + 1 : box.min.x - 1;
    const rise = box.max.y - this.groundY(ahead);
    if (rise > 0.5 && rise <= CLIMB) {
      Matter.Body.translate(body, { x: 0, y: -rise - 0.5 });
    }
  }

  destroy(): void {
    this.runs.forEach((run) => this.game.removeElement(run));
    this.runs.clear();
    this.platforms.forEach((platform) => this.game.removeElement(platform));
    this.platforms.clear();
    Matter.Composite.remove(this.game.engine.world, this.walls);
    this.view.destroy();
  }

  /** Column `i`, fresh: grass on top, its soil's layers under. */
  private addColumn(i: number): void {
    const top = this.hills(i) + this.shift;
    this.tops[i] = top;
    this.surface[i] = top;
    this.grassy[i] = true;
    this.grassColour[i] =
      GRASS_COLOURS[Math.floor(this.random() * GRASS_COLOURS.length)];
    // The layer boundaries, as depths below its starting surface.
    const depths: number[] = [];
    let depth = GRASS;
    for (let k = 0; depth < this.height; k++) {
      depth += 12 + Math.round(this.wobble(i / 20 + k * 7.3) * 16);
      depths.push(depth);
    }
    this.layers[i] = depths;
  }

  /** Only the runs a crater changed are rebuilt. */
  private syncRuns(): void {
    const wanted = new Map(runsOf(this.tops).map((run) => [keyOf(run), run]));
    for (const [key, element] of this.runs) {
      if (!wanted.has(key)) {
        this.game.removeElement(element);
        this.runs.delete(key);
      }
    }
    for (const [key, run] of wanted) {
      if (!this.runs.has(key)) {
        const element = new GroundRun(run, this.height);
        Matter.Composite.add(this.game.engine.world, element.rigidBody);
        this.game.elements.push(element);
        this.runs.set(key, element);
      }
    }
  }

  private draw(): void {
    const g = this.view.clear();
    for (let i = 0; i < this.tops.length; i++) {
      const x = i * COLUMN;
      const top = this.tops[i];
      let from = this.surface[i];
      this.layers[i].forEach((depth, k) => {
        const to = this.surface[i] + depth;
        if (to > top) {
          const y = Math.max(from, top);
          g.rect(x, y, COLUMN, Math.min(to, this.height) - y).fill(
            SOIL_COLOURS[k % SOIL_COLOURS.length]
          );
        }
        from = to;
      });
      if (this.grassy[i]) {
        g.rect(x, top, COLUMN, GRASS).fill(this.grassColour[i]);
      }
    }
  }
}
