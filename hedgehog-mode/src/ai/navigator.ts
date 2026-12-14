import Matter from "matter-js";
import { Graphics } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgehogModeInterface } from "../types";
import type { Mover } from "./follower";
import { buildNavGraph, Motion, MoveKind, NavGraph, Surface } from "./nav";

// How often to check whether the platforms moved, in ms of game time. A
// scrolling page moves them every frame, so this is also the rebuild rate.
const CHECK_MS = 250;

/**
 * Where the body really is. Not `body.bounds`: Matter pads that by the
 * velocity, so a hog grows as he jumps or falls, which made every frame a new
 * graph (and a fresh plan, which forgot he'd already jumped once).
 */
export function hitbox(body: Matter.Body): Matter.Bounds {
  return Matter.Bounds.create(body.vertices);
}
const STEP_MS = 1000 / 60;
// The speed hogs follow paths at, px per step. Jump reach depends on it.
export const PATH_SPEED = 2.5;
// Slower than this, a hog steering along a path doesn't turn round.
const TURN_SPEED = 1.25;

const MOVE_COLORS: Record<MoveKind, number> = {
  walk: 0x9ca3af,
  drop: 0x3b82f6,
  through: 0xa855f7,
  jump: 0xf59e0b,
  double: 0xef4444,
};

/**
 * The game's platform graphs: what's standing room on the page right now, and
 * how a hog of a given shape gets around it. Rebuilt lazily when the platforms
 * move, and drawn on the ctrl+d ×5 debug view.
 */
export class Navigator {
  private surfaces: Surface[] = [];
  // One id per element for good, so a route planned before a rebuild still
  // means the same platforms after it.
  private ids = new WeakMap<object, number>();
  private nextId = 0;
  private signature = "";
  private checkedAt = -Infinity;
  private graphs = new Map<string, NavGraph>();
  private graphLayer?: Graphics;
  private pathLayer?: Graphics;
  private drawn?: NavGraph;

  constructor(private game: HedgehogModeInterface & { isDebugging: boolean }) {}

  /** The graph for a hog that moves like `motion`. */
  graphFor(motion: Motion): NavGraph {
    this.refresh();
    const key = `${Math.round(motion.width)}x${Math.round(motion.height)}/${motion.speed}/${motion.jumpVelocity}/${motion.maxJumps}`;
    let graph = this.graphs.get(key);
    if (!graph) {
      graph = buildNavGraph(this.surfaces, motion);
      this.graphs.set(key, graph);
    }
    return graph;
  }

  /** The graph for this hog. */
  forHog(hog: HedgehogActor): NavGraph {
    return this.graphFor(motionOf(hog, this.game));
  }

  /**
   * Whether another hog is standing at, or on its way to, (x, y): somewhere to
   * leave alone when picking where to go, or they pile up on each other.
   */
  isTaken(hog: HedgehogActor, x: number, y: number): boolean {
    const room = motionOf(hog, this.game).width;
    return this.game.getAllHedgehogs().some((other) => {
      const body = other.rigidBody;
      if (other === hog || !body || other.isDead) {
        return false;
      }
      const near = (ox: number, oy: number) =>
        Math.abs(oy - y) < 10 && Math.abs(ox - x) < room;
      const { goal, graph } = other.ai.follower;
      const goalY = goal && graph?.byId.get(goal.surface)?.y;
      return (
        near(body.position.x, hitbox(body).max.y) ||
        (goal !== undefined && goalY !== undefined && near(goal.x, goalY))
      );
    });
  }

  private refresh(): void {
    const now = this.game.clock.now;
    if (now - this.checkedAt < CHECK_MS) {
      return;
    }
    this.checkedAt = now;
    const surfaces: Surface[] = [];
    const idOf = (element: object) => {
      let id = this.ids.get(element);
      if (id === undefined) {
        id = this.nextId++;
        this.ids.set(element, id);
      }
      return id;
    };
    for (const element of this.game.elements) {
      const body = element.rigidBody;
      if (
        (body?.label === "SyncedPlatform" ||
          body?.label === "FloatingPlatform") &&
        !body.isSensor
      ) {
        surfaces.push({
          id: idOf(element),
          left: body.bounds.min.x,
          right: body.bounds.max.x,
          y: body.bounds.min.y,
        });
      } else if (body?.label === "Ground") {
        // The page's ground is wider than the screen, but hogs wrap at its
        // edges. The arena's hills are lots of these, side by side.
        surfaces.push({
          id: idOf(element),
          left: Math.max(0, body.bounds.min.x),
          right: Math.min(window.innerWidth, body.bounds.max.x),
          y: body.bounds.min.y,
          solid: true,
        });
      }
    }
    const signature = surfaces
      .map(
        (s) =>
          `${s.id}:${Math.round(s.left)},${Math.round(s.right)},${Math.round(s.y)}`
      )
      .join(";");
    if (signature !== this.signature) {
      this.signature = signature;
      this.surfaces = surfaces;
      this.graphs.clear();
    }
  }

  /** Every frame: the debug view, while it's on. */
  update(): void {
    if (!this.game.isDebugging) {
      if (this.graphLayer) {
        this.graphLayer.destroy();
        this.pathLayer?.destroy();
        this.graphLayer = this.pathLayer = this.drawn = undefined;
      }
      return;
    }
    const stage = this.game.app.stage;
    if (!this.graphLayer) {
      this.graphLayer = stage.addChild(new Graphics());
      this.pathLayer = stage.addChild(new Graphics());
    }
    const hog = this.game.getAllHedgehogs().find((h) => h.rigidBody);
    const graph = hog ? this.forHog(hog) : undefined;
    if (graph && graph !== this.drawn) {
      this.drawn = graph;
      drawGraph(this.graphLayer, graph);
    }
    const paths = this.pathLayer!.clear();
    for (const h of this.game.getAllHedgehogs()) {
      const follower = h.ai.follower;
      const graph = follower.graph;
      if (!graph || !follower.goal || !h.rigidBody) {
        continue;
      }
      const y = (id: number) => graph.byId.get(id)?.y ?? 0;
      paths.moveTo(h.rigidBody.position.x, hitbox(h.rigidBody).max.y);
      for (const move of follower.path) {
        paths.lineTo(move.takeoff, y(move.from)).lineTo(move.land, y(move.to));
      }
      paths
        .lineTo(follower.goal.x, y(follower.goal.surface))
        .stroke({ color: 0x22c55e, width: 3, alpha: 0.9 })
        .circle(follower.goal.x, y(follower.goal.surface), 5)
        .fill(0x22c55e);
    }
  }
}

function drawGraph(g: Graphics, graph: NavGraph): void {
  g.clear();
  for (const move of graph.moves) {
    const from = graph.byId.get(move.from)!;
    const to = graph.byId.get(move.to)!;
    g.moveTo(move.takeoff, from.y)
      .lineTo(move.land, to.y)
      .stroke({ color: MOVE_COLORS[move.kind], width: 1, alpha: 0.35 });
  }
  for (const s of graph.surfaces) {
    g.moveTo(s.left, s.y)
      .lineTo(s.right, s.y)
      .stroke({ color: 0x14b8a6, width: 3, alpha: 0.8 });
  }
}

/** How this hog moves, for the graph. */
export function motionOf(
  hog: HedgehogActor,
  game: HedgehogModeInterface
): Motion {
  const body = hog.rigidBody!;
  const { min, max } = hitbox(body);
  const { gravity } = game.engine;
  return {
    width: max.x - min.x,
    height: max.y - min.y,
    speed: PATH_SPEED * hog.ai.pace,
    jumpVelocity: hog.skinDefinition.jumpVelocity,
    maxJumps: Math.min(2, hog.skinDefinition.maxJumps),
    gravity: gravity.y * gravity.scale * STEP_MS * STEP_MS,
    frictionAir: body.frictionAir,
  };
}

/** Drive a hedgehog with a PathFollower. */
export function hedgehogMover(hog: HedgehogActor): Mover {
  return {
    get x() {
      return hog.rigidBody!.position.x;
    },
    get feet() {
      return hitbox(hog.rigidBody!).max.y;
    },
    get vy() {
      return hog.rigidBody!.velocity.y;
    },
    get grounded() {
      return hog.rigidBody!.velocity.y >= -0.5 && !!hog.getGround();
    },
    steer(vx: number) {
      hog.walkSpeed = vx;
      if (Math.abs(vx) >= TURN_SPEED) {
        hog.setDirection(vx < 0 ? "left" : "right");
      } else if (vx !== 0) {
        // Nudging onto a spot: keep facing the way he was going, or he
        // flips back and forth on every pixel of correction.
      } else if (!hog.getGround() && !hog.isStaggered) {
        // Walking only ever sets a velocity, so letting go keeps drifting.
        // Steering onto a narrow landing needs a real stop.
        hog.setVelocity({ x: 0, y: hog.rigidBody!.velocity.y });
      }
    },
    jump() {
      hog.jump();
    },
    dropThrough() {
      hog.dropThrough();
    },
  };
}
