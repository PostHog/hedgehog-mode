import { describe, expect, it, vi } from "vitest";
import { GameClock } from "../src/misc/clock";
import {
  ballisticVelocity,
  leadTarget,
  pickAimTarget,
  segmentHitsBox,
} from "../src/hogwars/aim";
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

  it("picks the most central enemy ahead, and ignores anyone behind", () => {
    const candidates = [
      { item: "behind", position: { x: -50, y: 0 } },
      { item: "edge", position: { x: 100, y: -60 } },
      { item: "ahead", position: { x: 120, y: 0 } },
      { item: "far", position: { x: 2000, y: 0 } },
    ];
    expect(pickAimTarget(from, 1, candidates, 0.61, 900)).toBe("ahead");
    expect(pickAimTarget(from, -1, candidates, 0.61, 900)).toBe("behind");
    expect(pickAimTarget(from, 1, [], 0.61, 900)).toBeUndefined();
  });

  it("lobs a grenade that lands on its target", () => {
    const gravity = 0.5556;
    const to = { x: 300, y: 40 };
    const v = ballisticVelocity(from, to, 15, gravity);
    const t = to.x / v.x;
    expect(from.y + v.y * t + 0.5 * gravity * t * t).toBeCloseTo(to.y, 3);
    expect(v.y).toBeLessThan(0); // thrown up, screen y is down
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
