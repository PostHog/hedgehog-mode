import { describe, expect, it } from "vitest";
import {
  arc,
  buildNavGraph,
  findPath,
  Motion,
  Surface,
  surfaceBelow,
  surfaceUnder,
} from "../src/ai/nav";

const HOG: Motion = {
  width: 42,
  height: 46,
  speed: 2.5,
  jumpVelocity: -15,
  maxJumps: 2,
  gravity: 0.5556,
  frictionAir: 0.01,
};

const GROUND: Surface = { id: 0, left: 0, right: 1000, y: 800 };

describe("arc", () => {
  it("peaks where a real hog's jump does, and twice that with a double jump", () => {
    const apex = arc(HOG, 1).peak;
    expect(apex).toBeGreaterThan(150);
    expect(apex).toBeLessThan(200);
    expect(arc(HOG, 2).peak).toBeGreaterThan(apex * 1.8);
  });
});

describe("nav graph", () => {
  const low = { id: 1, left: 400, right: 600, y: 650 }; // 150 up: a jump
  const high = { id: 2, left: 420, right: 580, y: 380 }; // 270 above low
  const sky = { id: 3, left: 400, right: 600, y: 20 }; // out of reach
  const graph = buildNavGraph([GROUND, low, high, sky], HOG);
  const move = (from: number, to: number) =>
    graph.moves.find((m) => m.from === from && m.to === to);

  it("jumps up to what a jump reaches, double jumps to what it doesn't", () => {
    expect(move(0, 1)?.kind).toBe("jump");
    expect(move(1, 2)?.kind).toBe("double");
    expect(move(0, 3)).toBeUndefined();
  });

  it("lets a jump up slide anywhere under the platform, so hogs don't queue", () => {
    const up = move(0, 1)!;
    const [lo, hi] = up.slide!;
    expect(up.takeoff + lo).toBeCloseTo(low.left + 8);
    expect(up.takeoff + hi).toBeCloseTo(low.right - 8);
    // Off an end, it's that end or nothing.
    expect(move(1, 0)!.slide).toBeUndefined();
  });

  it("drops off an end, landing clear of where it came from", () => {
    const down = move(1, 0)!;
    expect(down.kind).toBe("drop");
    // Clear of it by more than half a hog, or he stops with a toe on the end.
    expect(
      down.land < low.left - HOG.width / 2 ||
        down.land > low.right + HOG.width / 2
    ).toBe(true);
  });

  it("won't take off from an end the next button along is in the way of", () => {
    // `step` is 8px higher and runs into `a`'s left end: his body hits it.
    const a = { id: 1, left: 300, right: 400, y: 500 };
    const step = { id: 2, left: 200, right: 301, y: 492 };
    const high = { id: 3, left: 150, right: 250, y: 300 };
    const g = buildNavGraph([GROUND, a, step, high], HOG);
    expect(g.byId.get(1)!.left).toBe(301 + HOG.width / 2);
    for (const m of g.movesFrom.get(1) ?? []) {
      expect(m.takeoff).toBeGreaterThanOrEqual(301 + HOG.width / 2);
    }
  });

  it("won't land somewhere a platform overhead would catch it first", () => {
    // `under` is tucked beneath `roof`, low enough that even a jump from the
    // ground goes up past the roof: every way down onto it hits the roof.
    const roof = { id: 1, left: 400, right: 600, y: 690 };
    const under = { id: 2, left: 450, right: 550, y: 740 };
    const beside = { id: 3, left: 200, right: 300, y: 740 };
    const tucked = buildNavGraph([GROUND, roof, under, beside], HOG);
    expect(tucked.moves.some((m) => m.to === 2)).toBe(false);

    // Half covered: it aims for the uncovered half.
    const wide = { id: 2, left: 450, right: 800, y: 740 };
    const graph = buildNavGraph([GROUND, roof, wide], HOG);
    const onto = graph.moves.find((m) => m.from === 0 && m.to === 2)!;
    expect(onto.land).toBeGreaterThan(600 + HOG.width / 2);
  });

  it("walks across level surfaces with a hog-sized gap", () => {
    const a = { id: 0, left: 0, right: 100, y: 500 };
    const b = { id: 1, left: 110, right: 200, y: 500 };
    expect(buildNavGraph([a, b], HOG).moves[0].kind).toBe("walk");
  });

  it("won't drop for a gap narrower than a hog, but drops through instead", () => {
    // A row of buttons 12px apart, a chip below the gap between two of them.
    const left = { id: 1, left: 300, right: 440, y: 500 };
    const right = { id: 2, left: 452, right: 592, y: 500 };
    const chip = { id: 3, left: 400, right: 540, y: 650 };
    const row = buildNavGraph(
      [{ ...GROUND, solid: true }, left, right, chip],
      HOG
    );
    const off = (from: number) =>
      row.moves.filter((m) => m.from === from && m.to === 3);
    expect(off(1).map((m) => m.kind)).toEqual(["through"]);
    expect(off(2).map((m) => m.kind)).toEqual(["through"]);
    // Through the middle of `left`'s overlap with the chip.
    expect(off(1)[0].takeoff).toBeGreaterThan(400);
    expect(off(1)[0].takeoff).toBeLessThan(440);
    // Nothing drops through the ground.
    expect(row.moves.some((m) => m.from === 0 && m.kind === "through")).toBe(
      false
    );
  });

  it("plans a route up, and nothing when there isn't one", () => {
    const route = findPath(
      graph,
      { surface: 0, x: 100 },
      { surface: 2, x: 500 }
    );
    expect(route?.map((m) => m.to)).toEqual([1, 2]);
    expect(
      findPath(graph, { surface: 0, x: 100 }, { surface: 3, x: 500 })
    ).toBeNull();
    expect(
      findPath(graph, { surface: 1, x: 450 }, { surface: 1, x: 550 })
    ).toEqual([]);
  });

  it("finds what a hog is standing on, and what's under a point", () => {
    expect(surfaceUnder(graph, 610, 652)?.id).toBe(1); // hanging off the end
    expect(surfaceUnder(graph, 300, 652)).toBeUndefined();
    expect(surfaceBelow(graph, 500, 700)?.id).toBe(0);
    expect(surfaceBelow(graph, 500, 400)?.id).toBe(1);
  });
});
