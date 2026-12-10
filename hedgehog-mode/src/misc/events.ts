import type { HedgehogActor } from "../actors/Hedgehog";
import type { PickupKind } from "../hogwars/pickups";
import type { WeaponKind } from "../hogwars/weapons";

/** Everything the game announces. The UI and Hog Wars listen; mods will too. */
export type GameEvents = {
  /** Health was taken. `source` is whoever dealt it, when anyone did. */
  damage: { victim: HedgehogActor; amount: number; source?: HedgehogActor };
  /** Health hit zero. Fired before the hog is destroyed or knocked out. */
  death: { victim: HedgehogActor; killer?: HedgehogActor };
  /** A hog left the ground (on purpose). */
  jump: { hog: HedgehogActor };
  /** A shot fired or a grenade thrown, in Hog Wars. */
  fire: { owner: HedgehogActor; kind: WeaponKind };
  /** Something went bang (a rocket, a grenade). */
  explosion: {
    at: { x: number; y: number };
    kind: WeaponKind;
    owner: HedgehogActor;
  };
  /** A hog picked up a weapon or a pizza. */
  pickup: { hog: HedgehogActor; kind: PickupKind };
  /** Hog Wars started, moved on a phase, or stopped. */
  hogwars: HogWarsStatus;
  /** The full-screen game opened over the page (this game pauses), or closed. */
  arena: { open: boolean };
  /** Debug mode (the Matter renderer, the AI layer) went on or off. */
  debug: { on: boolean };
};

/**
 * Where a round of Hog Wars is up to. `ready` while the bots drop in, then
 * `countdown` (with the seconds left), then `fighting` until the ceasefire,
 * when it's `over`. Nobody can fire before `fighting`.
 */
export type HogWarsStatus = {
  active: boolean;
  phase: "ready" | "countdown" | "fighting" | "over";
  /** Seconds to go, during the countdown. */
  countdown?: number;
};

type Handler<T> = (payload: T) => void;

/** A minimal typed event bus. */
export class EventBus<Events extends Record<string, unknown>> {
  private handlers: { [K in keyof Events]?: Set<Handler<Events[K]>> } = {};

  /** Subscribe. Returns the unsubscribe function. */
  on<K extends keyof Events>(name: K, handler: Handler<Events[K]>): () => void {
    const handlers = (this.handlers[name] ??= new Set());
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  emit<K extends keyof Events>(name: K, payload: Events[K]): void {
    // Copy first: a handler may unsubscribe (or subscribe) while we iterate.
    Array.from(this.handlers[name] ?? []).forEach((handler) =>
      handler(payload)
    );
  }
}
