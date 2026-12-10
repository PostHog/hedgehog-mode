import { describe, expect, it } from "vitest";
import { buildNavGraph, CLIMB, findPath, Motion } from "../src/ai/nav";
import { carveTops, COLUMN, generateTops, runsOf } from "../src/arena/terrain";

const HOG: Motion = {
  width: 42,
  height: 46,
  speed: 2.5,
  jumpVelocity: -15,
  maxJumps: 2,
  gravity: 0.5556,
  frictionAir: 0.01,
};

describe("arena terrain", () => {
  it("is the same hills for the same seed, on the 6px grid, on screen", () => {
    const tops = generateTops(42, 1200, 800);
    expect(tops).toEqual(generateTops(42, 1200, 800));
    expect(tops).not.toEqual(generateTops(43, 1200, 800));
    expect(tops).toHaveLength(200);
    for (const top of tops) {
      expect(top % COLUMN).toBe(0);
      expect(top).toBeGreaterThan(800 * 0.5);
      expect(top).toBeLessThan(800);
    }
  });

  it("craters dig a bowl to the bottom of the circle, no deeper than the floor", () => {
    const tops = new Array(20).fill(600);
    // Centred on column 10, radius 18: columns 8 to 12 are inside it.
    expect(carveTops(tops, { x: 63, y: 600 }, 18, 700)).toEqual([8, 12]);
    expect(tops.slice(7, 14)).toEqual([600, 612, 618, 618, 618, 612, 600]);
    // The floor stops it.
    carveTops(tops, { x: 63, y: 610 }, 18, 624);
    expect(Math.max(...tops)).toBe(624);
    // Well above the ground, it misses.
    expect(carveTops(tops, { x: 63, y: 400 }, 18, 700)).toBeNull();
  });

  it("merges columns at the same height into one run", () => {
    expect(runsOf([600, 600, 594, 594, 594, 600])).toEqual([
      { from: 0, to: 2, top: 600 },
      { from: 2, to: 5, top: 594 },
      { from: 5, to: 6, top: 600 },
    ]);
  });

  it("walks up and down small steps of ground, and jumps the big ones", () => {
    const run = (id: number, from: number, to: number, y: number) => ({
      id,
      left: from,
      right: to,
      y,
      solid: true,
    });
    const graph = buildNavGraph(
      [
        run(0, 0, 200, 600),
        run(1, 200, 400, 600 - CLIMB), // a step: walk up it
        run(2, 400, 600, 600 - CLIMB - 60), // a cliff: jump it
      ],
      HOG
    );
    const kind = (from: number, to: number) =>
      graph.moves.find((m) => m.from === from && m.to === to)?.kind;
    expect(kind(0, 1)).toBe("walk");
    expect(kind(1, 0)).toBe("walk");
    expect(kind(1, 2)).toBe("jump");
    expect(
      findPath(graph, { surface: 0, x: 50 }, { surface: 2, x: 500 })?.map(
        (m) => m.kind
      )
    ).toEqual(["walk", "jump"]);
  });
});
