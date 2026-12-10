// Headless sim: real Matter physics, a bare body set up like a hedgehog's, and
// the real follower driving it. Checks the graph's idea of what's reachable
// against what the physics actually lets a hog do.
import Matter from "matter-js";
import { describe, expect, it } from "vitest";
import { Mover, PathFollower } from "../src/ai/follower";
import { buildNavGraph, Motion, Surface, surfaceUnder } from "../src/ai/nav";
import { COLLISIONS } from "../src/misc/collisions";

const STEP_MS = 1000 / 60;
const HOG = { width: 41.6, height: 46 };
const MOTION: Motion = {
  width: HOG.width,
  height: HOG.height,
  speed: 2.5,
  jumpVelocity: -15,
  maxJumps: 2,
  gravity: 2 * 0.001 * STEP_MS * STEP_MS,
  frictionAir: 0.01,
};

/** A body with the hedgehog's tuning, moved by the rules Hedgehog.update uses. */
class SimHog implements Mover {
  body: Matter.Body;
  private contacts = new Set<Matter.Body>();
  private jumps = 0;
  private vx = 0;
  private dropUntil?: number;

  constructor(engine: Matter.Engine, x: number, feet: number) {
    this.body = Matter.Bodies.rectangle(
      x,
      feet - HOG.height / 2 - 1,
      HOG.width,
      HOG.height,
      {
        density: 0.001,
        friction: 0.2,
        frictionStatic: 0,
        frictionAir: 0.01,
        restitution: 0.5,
        inertia: Infinity,
        collisionFilter: {
          category: COLLISIONS.ACTOR,
          mask: COLLISIONS.ACTOR | COLLISIONS.GROUND,
        },
      }
    );
    Matter.Composite.add(engine.world, this.body);
    const touching = (pair: Matter.Pair) =>
      pair.bodyA === this.body
        ? pair.bodyB
        : pair.bodyB === this.body
          ? pair.bodyA
          : null;
    Matter.Events.on(engine, "collisionStart", ({ pairs }) => {
      for (const other of pairs.map(touching)) {
        if (other) {
          this.contacts.add(other);
          if (other.bounds.min.y > this.body.bounds.min.y) {
            this.jumps = 0;
          }
        }
      }
    });
    Matter.Events.on(engine, "collisionEnd", ({ pairs }) => {
      pairs
        .map(touching)
        .forEach((other) => other && this.contacts.delete(other));
    });
  }

  get x() {
    return this.body.position.x;
  }
  get feet() {
    return this.body.bounds.max.y;
  }
  get vy() {
    return this.body.velocity.y;
  }
  get grounded() {
    return (
      this.vy >= -0.5 &&
      [...this.contacts].some((b) => b.position.y >= this.body.position.y)
    );
  }
  steer(vx: number) {
    this.vx = vx;
  }
  dropThrough() {
    this.dropUntil ??= this.feet + 5;
  }
  jump() {
    if (this.jumps < MOTION.maxJumps) {
      Matter.Body.setVelocity(this.body, { x: 0, y: MOTION.jumpVelocity });
      this.jumps++;
    }
  }

  /**
   * Hedgehog.update's per-frame rules: the platform mask first, before the AI
   * runs (so a jump this frame doesn't make platforms passable until the
   * next), then walking and the hedgehogMover's air stop.
   */
  beforeStep(drive?: () => void) {
    const base = COLLISIONS.ACTOR | COLLISIONS.GROUND;
    if (
      this.dropUntil !== undefined &&
      this.body.bounds.min.y > this.dropUntil
    ) {
      this.dropUntil = undefined;
    }
    this.body.collisionFilter.mask =
      this.vy < -0.1 || this.dropUntil ? base : base | COLLISIONS.PLATFORM;
    drive?.();
    if (this.vx !== 0 || !this.grounded) {
      Matter.Body.setVelocity(this.body, { x: this.vx, y: this.vy });
    }
  }
}

function world(surfaces: Surface[], floor: number) {
  const engine = Matter.Engine.create({ gravity: { x: 0, y: 2 } });
  for (const s of surfaces) {
    Matter.Composite.add(
      engine.world,
      Matter.Bodies.rectangle(
        (s.left + s.right) / 2,
        s.y + 2.5,
        s.right - s.left,
        5,
        {
          isStatic: true,
          collisionFilter: {
            category: COLLISIONS.PLATFORM,
            mask: COLLISIONS.PLATFORM | COLLISIONS.ACTOR,
          },
        }
      )
    );
  }
  // Something to catch misses, well clear of the surfaces under test.
  Matter.Composite.add(
    engine.world,
    Matter.Bodies.rectangle(0, floor + 50, 100000, 100, {
      isStatic: true,
      collisionFilter: { category: COLLISIONS.GROUND, mask: COLLISIONS.ACTOR },
    })
  );
  return engine;
}

/** Run the follower toward `goal` for up to `steps`; where did the hog end up? */
function run(
  surfaces: Surface[],
  start: { x: number; surface: Surface },
  goal: { x: number; y: number },
  steps = 900,
  // Rebuild the graph every step, like a page that's scrolling.
  rebuild = false,
  lane = 0.5
) {
  const engine = world(surfaces, 2000);
  let graph = buildNavGraph(surfaces, MOTION);
  const hog = new SimHog(engine, start.x, start.surface.y);
  for (let i = 0; i < 20; i++) {
    hog.beforeStep();
    Matter.Engine.update(engine, STEP_MS);
  }
  const follower = new PathFollower(lane);
  follower.goTo(graph, hog, goal);
  const planned = follower.path.map((m) => m.kind);
  for (let i = 0; i < steps && follower.status === "moving"; i++) {
    if (rebuild) {
      graph = buildNavGraph(surfaces, MOTION);
    }
    hog.beforeStep(() => follower.update(graph, hog));
    Matter.Engine.update(engine, STEP_MS);
  }
  return {
    status: follower.status,
    planned,
    on: surfaceUnder(graph, hog.x, hog.feet)?.id,
  };
}

/** Deterministic, so a failure reproduces. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("following a path, in real physics", () => {
  const ground = { id: 0, left: 0, right: 1200, y: 800 };
  const low = { id: 1, left: 400, right: 600, y: 650 };
  const high = { id: 2, left: 420, right: 580, y: 380 };

  it("double jumps before the apex, through a platform its head would hit", () => {
    // A single jump tops out with his head in `ledge`, where platforms turn
    // solid again. The graph rebuilding mid-flight mustn't lose the jump.
    const ledge = { id: 3, left: 420, right: 580, y: 438 };
    const up = run(
      [ground, low, ledge],
      { x: 450, surface: low },
      { x: 500, y: 438 },
      600,
      true
    );
    expect(up.planned).toEqual(["double"]);
    expect(up).toMatchObject({ status: "arrived", on: 3 });
  });

  it("climbs two levels with a jump and a double jump, and comes back down", () => {
    // From either end of its lane.
    for (const lane of [0, 0.5, 1]) {
      const up = run(
        [ground, low, high],
        { x: 100, surface: ground },
        { x: 500, y: 380 },
        900,
        false,
        lane
      );
      expect(up.planned).toEqual(["jump", "double"]);
      expect(up, `lane ${lane}`).toMatchObject({ status: "arrived", on: 2 });
    }

    const down = run(
      [ground, low, high],
      { x: 500, surface: high },
      { x: 1000, y: 800 }
    );
    expect(down).toMatchObject({ status: "arrived", on: 0 });
  });

  it("drops through the platform it's on, and gets out of a row of buttons", () => {
    const wide = { id: 1, left: 200, right: 1000, y: 500 };
    const below = { id: 2, left: 560, right: 640, y: 700 };
    const through = run(
      [wide, below],
      { x: 600, surface: wide },
      { x: 600, y: 700 }
    );
    expect(through.planned).toEqual(["through"]);
    expect(through).toMatchObject({ status: "arrived", on: 2 });

    // The bug: the gap between two buttons is too narrow to drop through.
    const left = { id: 1, left: 300, right: 440, y: 500 };
    const right = { id: 2, left: 452, right: 592, y: 500 };
    const chip = { id: 3, left: 400, right: 540, y: 650 };
    const far = { id: 4, left: 560, right: 640, y: 650 };
    for (const [start, x, on] of [
      [430, 470, 3],
      [300, 470, 3],
      [470, 470, 3],
      [580, 470, 3],
      // Standing still on both buttons at once, over the gap.
      [440, 600, 4],
    ]) {
      const from = start < 446 ? left : right;
      const out = run(
        [left, right, chip, far],
        { x: start, surface: from },
        { x, y: 650 }
      );
      expect(out, `from ${start} to ${x}`).toMatchObject({
        status: "arrived",
        on,
      });
    }
  });

  it("can make every move the graph says it can (random pairs)", () => {
    const random = rng(7);
    // Its own, so the surfaces drawn don't depend on it.
    const lanes = rng(11);
    const failures: string[] = [];
    let tried = 0;
    while (tried < 120) {
      const surface = (id: number): Surface => {
        const width = 30 + random() * 250;
        const left = random() * (1200 - width);
        return { id, left, right: left + width, y: 200 + random() * 600 };
      };
      const a = surface(0);
      const b = surface(1);
      const graph = buildNavGraph([a, b], MOTION);
      const move = graph.moves.find((m) => m.from === 0);
      if (!move) {
        continue;
      }
      tried++;
      const start = a.left + random() * (a.right - a.left);
      const result = run(
        [a, b],
        { x: start, surface: a },
        { x: move.land, y: b.y },
        900,
        false,
        lanes()
      );
      if (result.status !== "arrived" || result.on !== 1) {
        failures.push(
          `${move.kind} rise=${Math.round(a.y - b.y)} gap=${Math.round(
            Math.abs(move.land - move.takeoff)
          )} -> ${result.status} on ${result.on}`
        );
      }
    }
    // A miss lands the hog somewhere else, and it replans; this is about the
    // graph being honest, so allow very little.
    expect(failures.length, failures.join("\n")).toBeLessThanOrEqual(3);
  });
});
