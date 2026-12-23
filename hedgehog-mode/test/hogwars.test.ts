import { describe, expect, it, vi } from "vitest";
import { GameClock } from "../src/misc/clock";
import {
  ballisticVelocity,
  flightPath,
  leadTarget,
  lobVelocity,
  segmentHitsBox,
} from "../src/hogwars/aim";
import { pickTarget } from "../src/ai/pick";
import { Scoreboard } from "../src/hogwars/scoreboard";

describe("GameClock", () => {
  it("fires timers on game time, and not at all while paused", () => {
    const clock = new GameClock();
    const once = vi.fn<() => void>();
    const repeat = vi.fn<() => void>();
    clock.after(100, once);
    clock.every(50, repeat);

    clock.tick(0); // paused: setSpeed(0) ticks with no delta
    expect(once).not.toHaveBeenCalled();

    clock.tick(60);
    expect(repeat).toHaveBeenCalledTimes(1);
    clock.tick(60);
    expect(once).toHaveBeenCalledOnce();
    expect(repeat).toHaveBeenCalledTimes(2);
  });

  it("cancels", () => {
    const clock = new GameClock();
    const fn = vi.fn<() => void>();
    const cancel = clock.every(10, fn);
    clock.tick(10);
    cancel();
    clock.tick(100);
    expect(fn).toHaveBeenCalledOnce();
  });
});

describe("aim", () => {
  const from = { x: 0, y: 0 };

  it("lobs a grenade that lands on its target", () => {
    const gravity = 0.5556;
    const to = { x: 300, y: 40 };
    const v = ballisticVelocity(from, to, 15, gravity);
    const t = to.x / v.x;
    expect(from.y + v.y * t + 0.5 * gravity * t * t).toBeCloseTo(to.y, 3);
    expect(v.y).toBeLessThan(0); // thrown up, screen y is down
  });

  it("out of reach, throws at it as steeply as it's aimed, never flatter than 45°", () => {
    const gravity = 0.5556;
    const up = ballisticVelocity(from, { x: 50, y: -2000 }, 15, gravity);
    expect(-up.y).toBeGreaterThan(up.x * 5); // nearly straight up
    const far = ballisticVelocity(from, { x: 5000, y: 0 }, 15, gravity);
    expect(-far.y).toBeCloseTo(far.x); // 45°, for distance
  });

  it("throws harder at what's too far or high, and drops onto it", () => {
    const gravity = 0.5556;
    for (const to of [
      { x: 100, y: -700 },
      { x: -900, y: -300 },
      { x: 1100, y: 0 },
    ]) {
      const v = lobVelocity(from, to, 15, 36, gravity);
      const t = to.x / v.x;
      expect(v.y * t + 0.5 * gravity * t * t).toBeCloseTo(to.y, 3);
      expect(v.y + gravity * t).toBeGreaterThan(0); // on its way down
      expect(Math.hypot(v.x, v.y)).toBeLessThan(36);
    }
    // In reach: the usual throw.
    const near = lobVelocity(from, { x: 200, y: 0 }, 15, 36, gravity);
    expect(Math.hypot(near.x, near.y)).toBeCloseTo(15);
  });

  it("draws the lob step by step, to where it lands, and no further", () => {
    const gravity = 0.5556;
    const to = { x: 300, y: 40 };
    const v = ballisticVelocity(from, to, 15, gravity);
    const path = flightPath(
      from,
      v,
      gravity,
      (_, p) => (p.x > 0 && p.y >= to.y ? 1 : null),
      240
    );
    const landed = path[path.length - 1];
    // Matter moves it in whole steps, so it lands within a step of the target.
    expect(Math.abs(landed.x - to.x)).toBeLessThan(Math.abs(v.x) * 2);
    expect(Math.min(...path.map((p) => p.y))).toBeLessThan(0); // it arcs up
    // Something in the way: it stops there.
    const wall = flightPath(
      from,
      v,
      gravity,
      (_, p) => (p.x >= 100 ? 1 : null),
      240
    );
    expect(wall[wall.length - 1].x).toBeGreaterThanOrEqual(100);
    expect(wall[wall.length - 2].x).toBeLessThan(100);
  });

  it("leads a moving target", () => {
    const aim = leadTarget(from, { x: 240, y: 0 }, { x: 2, y: 0 }, 24);
    expect(aim.x).toBeGreaterThan(240);
  });

  it("finds where a swept shot enters a box, so it can't tunnel", () => {
    const box = { min: { x: 10, y: -5 }, max: { x: 20, y: 5 } };
    expect(segmentHitsBox({ x: 0, y: 0 }, { x: 40, y: 0 }, box)).toBeCloseTo(
      0.25
    );
    expect(segmentHitsBox({ x: 0, y: 10 }, { x: 40, y: 10 }, box)).toBeNull();
    expect(segmentHitsBox({ x: 0, y: 0 }, { x: 5, y: 0 }, box)).toBeNull();
  });
});

describe("Scoreboard", () => {
  it("scores you against everyone else, and docks you for own goals", () => {
    const board = new Scoreboard();
    board.name("me", "you");
    board.name("bot", "the intern");
    board.record("bot", "me");
    board.record("bot", "me");
    board.record("me", "bot");
    board.record("me", "me");
    board.record("me"); // fell off the world

    expect(board.tally("me")).toEqual({ you: 1, them: 3 });
    expect(board.leaderboard(3)).toEqual([
      { id: "me", name: "you", kills: 1 },
      { id: "bot", name: "the intern", kills: 1 },
    ]);
  });
});

describe("pickTarget", () => {
  const away = { a: 100, b: 200, c: 300 };
  const distance = (hog: keyof typeof away) => away[hog];
  const hogs = Object.keys(away) as (keyof typeof away)[];

  it("spreads out rather than everyone piling onto the nearest", () => {
    expect(pickTarget(hogs, distance, new Map())).toBe("a");
    expect(pickTarget(hogs, distance, new Map([["a", 2]]))).toBe("b");
  });

  it("sticks with its target unless another is clearly better", () => {
    // Already on `b` (alone): `a` is closer, but not by enough.
    expect(pickTarget(hogs, distance, new Map([["b", 1]]), "b")).toBe("b");
  });

  it("goes after whoever hit it, unless they've already got company", () => {
    expect(pickTarget(hogs, distance, new Map(), undefined, "c")).toBe("c");
    const crowded = new Map([["c", 2]] as const);
    expect(pickTarget(hogs, distance, crowded, undefined, "c")).toBe("a");
  });
});
