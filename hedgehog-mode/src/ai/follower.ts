import {
  findPath,
  Move,
  NavGraph,
  Place,
  SECOND_JUMP_VY,
  surfaceBelow,
  surfaceUnder,
} from "./nav";

/**
 * What the follower drives. A hedgehog in the game (see `hedgehogMover`), or
 * a bare Matter body in the headless sim tests: the same code either way.
 */
export interface Mover {
  /** Hitbox centre. */
  readonly x: number;
  /** Bottom of the hitbox. */
  readonly feet: number;
  /** px per 60Hz step, negative is up. */
  readonly vy: number;
  /** On something and not on the way up. */
  readonly grounded: boolean;
  /** Horizontal velocity for this step. 0 stops dead, in the air too. */
  steer(vx: number): void;
  /** Fall through the platform underfoot, like the player holding down. */
  dropThrough(): void;
  jump(): void;
}

export type FollowStatus = "idle" | "moving" | "arrived" | "unreachable";

// Close enough to a point to count as there, px.
const ARRIVED = 6;
// Close enough to a takeoff point to jump from it, px.
const TAKEOFF = 4;
// Moved less than STUCK_PX in STUCK_STEPS steps on the ground (usually another
// hog in the way): hop and replan, and after a few of those, give up.
const STUCK_STEPS = 40;
const STUCK_PX = 10;

/**
 * Walks a hog along a planned route: walk to the takeoff, jump (and jump again
 * at the apex for a double), steer for the landing. Replans when the graph
 * changes or it lands somewhere it didn't expect, which also covers getting
 * knocked about.
 */
export class PathFollower {
  status: FollowStatus = "idle";
  path: Move[] = [];
  goal?: Place;
  /** The graph the current path was planned on. */
  graph?: NavGraph;
  private jumpsThisMove = 0;
  private windowX = 0;
  private windowSteps = 0;
  private replans = 0;
  // Steps left of backing off after getting stuck (see checkStuck).
  private backingOff = 0;

  /** Where in each move's slide this hog takes it: 0 the left end, 1 the right. */
  constructor(private lane = Math.random()) {}

  /** Head for the surface under `point` (a pickup, another hog's feet...). */
  goTo(graph: NavGraph, mover: Mover, point: { x: number; y: number }): void {
    const surface = surfaceBelow(graph, point.x, point.y - ARRIVED);
    if (!surface) {
      this.status = "unreachable";
      return;
    }
    const goal = { surface: surface.id, x: point.x };
    if (
      this.goal?.surface === goal.surface &&
      Math.abs(this.goal.x - goal.x) < ARRIVED * 4 &&
      this.graph === graph &&
      this.status !== "unreachable"
    ) {
      this.goal = goal;
      return;
    }
    this.goal = goal;
    this.replans = 0;
    this.plan(graph, mover);
  }

  stop(mover?: Mover): void {
    this.goal = undefined;
    this.path = [];
    this.status = "idle";
    mover?.steer(0);
  }

  update(graph: NavGraph, mover: Mover): void {
    if (!this.goal || this.status === "unreachable") {
      return;
    }
    if (graph !== this.graph) {
      this.plan(graph, mover);
    }
    const move = this.path[0];

    if (!mover.grounded) {
      if (move) {
        this.steerFor(mover, move.land);
        if (
          move.kind === "double" &&
          this.jumpsThisMove === 1 &&
          mover.vy >= SECOND_JUMP_VY
        ) {
          mover.jump();
          this.jumpsThisMove++;
        }
      }
      return;
    }

    if (this.backingOff > 0) {
      this.backingOff--;
      return;
    }

    // Crossing a gap the hitbox spans, he's on both sides. Count the one the
    // route says: the far side, then the side he's leaving. Otherwise he stops
    // a pixel short of the far side, or flips between the two every frame.
    const on = surfaceUnder(graph, mover.x, mover.feet, move?.to, move?.from);
    if (!on) {
      // Standing on another hog. Right over the goal is close enough (it's
      // taken); otherwise head on, and hop off if that goes nowhere.
      const below = surfaceBelow(graph, mover.x, mover.feet);
      if (
        below?.id === this.goal.surface &&
        Math.abs(this.goal.x - mover.x) < graph.motion.width * 1.5
      ) {
        this.status = "arrived";
        mover.steer(0);
        return;
      }
      // Past the takeoff (perched on a hog at the edge, say), that part's
      // done: head for the landing, not back to the edge.
      const past =
        move &&
        Math.sign(move.land - move.takeoff) * (mover.x - move.takeoff) >= 0;
      this.steerFor(mover, past ? move.land : (move?.takeoff ?? this.goal.x));
      this.checkStuck(graph, mover);
      return;
    }
    if (move && on.id === move.to) {
      this.path.shift();
      this.jumpsThisMove = 0;
      this.update(graph, mover);
      return;
    }
    if (!move) {
      if (on.id !== this.goal.surface) {
        this.plan(graph, mover);
        return;
      }
      if (Math.abs(this.goal.x - mover.x) <= ARRIVED) {
        this.status = "arrived";
        mover.steer(0);
      } else {
        this.status = "moving";
        this.steerFor(mover, this.goal.x);
      }
      return;
    }
    if (on.id !== move.from) {
      this.plan(graph, mover);
      return;
    }

    if (move.kind === "walk") {
      this.steerFor(mover, move.land);
    } else if (move.kind === "drop") {
      // Walk right off at full speed. Easing into the landing stops him with
      // a toe still on the edge, and then he's going nowhere.
      mover.steer(Math.sign(move.land - move.takeoff) * graph.motion.speed);
    } else if (Math.abs(move.takeoff - mover.x) > TAKEOFF) {
      this.steerFor(mover, move.takeoff);
    } else if (move.kind === "through") {
      mover.steer(0);
      mover.dropThrough();
    } else {
      mover.jump();
      this.jumpsThisMove = 1;
    }
    this.checkStuck(graph, mover);
  }

  private plan(graph: NavGraph, mover: Mover): void {
    this.graph = graph;
    this.windowSteps = 0;
    this.windowX = mover.x;
    const goal = this.goal;
    const on = surfaceUnder(graph, mover.x, mover.feet);
    if (!goal || !on) {
      // Mid-air or on another hog: keep the old route (and count of jumps, or
      // a double never gets its second), plan once we land.
      return;
    }
    this.jumpsThisMove = 0;
    const path = findPath(graph, { surface: on.id, x: mover.x }, goal);
    this.path = path?.map((move) => this.inLane(move)) ?? [];
    this.status = path ? "moving" : "unreachable";
    if (!path) {
      mover.steer(0);
    }
  }

  private inLane(move: Move): Move {
    if (!move.slide) {
      return move;
    }
    const [lo, hi] = move.slide;
    const by = lo + (hi - lo) * this.lane;
    return { ...move, takeoff: move.takeoff + by, land: move.land + by };
  }

  private steerFor(mover: Mover, x: number): void {
    const dx = x - mover.x;
    const speed = this.graph?.motion.speed ?? 0;
    mover.steer(
      Math.abs(dx) < 2 ? 0 : Math.sign(dx) * Math.min(speed, Math.abs(dx))
    );
  }

  private checkStuck(graph: NavGraph, mover: Mover): void {
    // Over a window rather than step to step: a hog shoving against another
    // one jitters back and forth a pixel or two and never reads as still.
    if (++this.windowSteps < STUCK_STEPS) {
      return;
    }
    const moved = Math.abs(mover.x - this.windowX);
    this.windowSteps = 0;
    this.windowX = mover.x;
    if (moved >= STUCK_PX) {
      return;
    }
    this.replans++;
    if (this.replans > 3) {
      this.status = "unreachable";
      mover.steer(0);
      return;
    }
    // Usually another hog in the way, often one stuck on us the same way. If
    // both hopped every time they'd hop in sync forever, so it's a coin toss:
    // hop over, or back off a moment and let them go first.
    if (Math.random() < 0.5) {
      mover.jump();
    } else {
      const away = this.path[0]?.takeoff ?? this.goal?.x ?? mover.x;
      mover.steer(Math.sign(mover.x - away) * graph.motion.speed);
      this.backingOff = 15 + Math.floor(Math.random() * 30);
    }
    this.plan(graph, mover);
  }
}
