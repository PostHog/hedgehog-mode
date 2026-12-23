import { PathFollower } from "../../ai/follower";
import { hedgehogMover } from "../../ai/navigator";
import { sample } from "../../misc/utils";
import type { HedgehogActor } from "../Hedgehog";

// Give up on a visit that's taking this long (ms of game time).
const VISIT_MS = 20000;
// Tries at picking somewhere reachable before settling for a plain walk.
const VISIT_TRIES = 8;
// How long the player has to leave him alone (no keys held, not dragging)
// before the AI takes him back.
export const PLAYER_IDLE_MS = 5000;

export class HedgehogActorAI {
  /** Walks him along planned routes. Hog Wars brains drive it too. */
  follower = new PathFollower();
  /** How fast he follows paths, times the usual. The hundy doubles it. */
  pace = 1;
  readonly mover: ReturnType<typeof hedgehogMover>;
  private visiting = false;
  private cancelNextAction?: () => void;
  private enabled = false;
  private possibleActions: (() => void)[] = [];

  constructor(private actor: HedgehogActor) {
    this.mover = hedgehogMover(actor);
    Object.values(this.actions).forEach((action) => {
      for (let i = 0; i < action.frequency; i++) {
        this.possibleActions.push(action.act);
      }
    });
  }

  actions: {
    [key: string]: {
      frequency: number;
      act: () => void;
    };
  } = {
    wait: {
      frequency: 3,
      act: () => {
        this.actor.walkSpeed = 0;
        this.pause(Math.random() * 1000 * 5);
      },
    },
    jump: {
      frequency: 1,
      act: () => {
        this.actor.jump();
      },
    },
    wave: {
      frequency: 1,
      act: () => {
        this.actor.walkSpeed = 0;
        this.actor.updateSprite("wave", {
          reset: true,
          onComplete: () => {
            this.actor.walkSpeed = 0;
            this.pause(1000);
          },
        });
      },
    },
    firework: {
      frequency: 1,
      act: () => {
        // Worn abilities only. Skin abilities stay on the `f` key, or every
        // wandering pig would oink and every hogzilla torch the page. No-op
        // unless the hog is wearing something that grants one.
        this.actor.accessoryAbilities.fire();
      },
    },
    walk: {
      frequency: 4,
      act: () => {
        const direction = sample(["left", "right"] as const);
        this.actor.setDirection(direction);
        this.actor.walkSpeed = direction === "left" ? -1 : 1;
        this.pause(Math.random() * 1000 * 5);
      },
    },
    visit: {
      // Go and sit on something on the page: a button, a card, a letter.
      frequency: 8,
      act: () => this.visit(),
    },
  };

  enable(isEnabled: boolean = true): void {
    if (isEnabled === this.enabled) {
      return;
    }
    this.enabled = isEnabled;
    if (isEnabled) {
      this.run();
    } else {
      this.cancelNextAction?.();
      this.stopVisiting();
      this.actor.walkSpeed = 0;
    }
  }

  /** Every frame, from the actor: drive the current visit, if there is one. */
  update(): void {
    if (!this.visiting || !this.actor.rigidBody) {
      return;
    }
    this.follower.update(this.actor.nav.forHog(this.actor), this.mover);
    if (this.follower.status !== "moving") {
      this.stopVisiting();
      this.pause(1000 + Math.random() * 3000);
    }
  }

  /**
   * The player has him (a key, a drag, a web): drop the route and whatever
   * else the AI had going, and stay out of it until he's been left alone a while.
   */
  yieldToPlayer(): void {
    this.stopVisiting();
    // The AI's stroll stops too. Keys held are the player's own walking.
    if (!this.actor.controls.active) {
      this.actor.walkSpeed = 0;
    }
    this.pause(PLAYER_IDLE_MS);
  }

  pause(time: number): void {
    this.cancelNextAction?.();
    this.cancelNextAction = this.actor.clock.after(time, () => {
      this.run();
    });
  }

  run(action?: string): void {
    if (!this.enabled) {
      return;
    }
    // Still driving (a key held down, mid-drag, mid-swing): wait for them to
    // let go.
    if (
      this.actor.controls.active ||
      this.actor.isDragging ||
      this.actor.isWebSlinging
    ) {
      this.pause(PLAYER_IDLE_MS);
      return;
    }

    this.actor.walkSpeed = 0;
    this.stopVisiting();

    this.cancelNextAction?.();
    this.cancelNextAction = undefined;

    if (action) {
      this.actions[action]?.act();
    } else {
      sample(this.possibleActions)?.();
    }
    if (!this.visiting) {
      this.pause(1000);
    }
  }

  private visit(): void {
    const nav = this.actor.nav;
    const graph = nav.forHog(this.actor);
    const places = graph.surfaces.filter((s) => s.right - s.left > 20);
    for (let i = 0; i < VISIT_TRIES && places.length > 0; i++) {
      const surface = sample(places)!;
      const x = surface.left + Math.random() * (surface.right - surface.left);
      if (nav.isTaken(this.actor, x, surface.y)) {
        continue;
      }
      this.follower.goTo(graph, this.mover, { x, y: surface.y });
      if (this.follower.status === "moving") {
        this.visiting = true;
        this.pause(VISIT_MS);
        return;
      }
    }
    this.follower.stop();
    this.actions.walk.act();
  }

  private stopVisiting(): void {
    if (this.visiting) {
      this.visiting = false;
      this.follower.stop(this.mover);
    }
  }
}
