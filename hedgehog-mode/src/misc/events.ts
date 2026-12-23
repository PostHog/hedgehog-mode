import type { HedgehogActor } from "../actors/Hedgehog";
import type { HedgehogActorOptions } from "../config";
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
  pickup: { hog: HedgehogActor; kind: PickupKind | WeaponKind };
  /** Hog Wars started, moved on a phase, or stopped. */
  hogwars: HogWarsStatus;
  /** The full-screen game opened over the page (this game pauses), or closed. */
  arena: { open: boolean };
  /** Debug mode (the Matter renderer, the AI layer) went on or off. */
  debug: { on: boolean };
  /** A hog joined: yours, a friend, a bot, one off a spawn button. */
  spawn: { hog: HedgehogActor };
  /**
   * A hog walked `distance` px along the ground since its last one. Batched
   * (see WALK_REPORT_PX), so it's cheap enough to listen to.
   */
  walk: { hog: HedgehogActor; distance: number };
  /** Someone typed a cheat code (`code`, as typed, or its name). */
  cheat: { code: string };
  /** The player changed their hog's look in the in-game customizer. */
  customize: { options: HedgehogActorOptions };
  /** A run in the full-screen game started, ended with you down, or was quit. */
  run: ArenaRun;
};

export type ArenaRun = {
  phase: "start" | "over" | "quit";
  wave: number;
  /** Knockouts you made. */
  knockouts: number;
};

/** One of GameEvents, as `HedgehogModeConfig.onEvent` gets it. */
export type GameEvent = {
  [K in keyof GameEvents]: { type: K; payload: GameEvents[K] };
}[keyof GameEvents];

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

  /** `tap` hears every event, before the handlers (the host's onEvent). */
  constructor(
    private tap?: <K extends keyof Events>(name: K, payload: Events[K]) => void
  ) {}

  /** Subscribe. Returns the unsubscribe function. */
  on<K extends keyof Events>(name: K, handler: Handler<Events[K]>): () => void {
    const handlers = (this.handlers[name] ??= new Set());
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  emit<K extends keyof Events>(name: K, payload: Events[K]): void {
    this.tap?.(name, payload);
    // Copy first: a handler may unsubscribe (or subscribe) while we iterate.
    Array.from(this.handlers[name] ?? []).forEach((handler) =>
      handler(payload)
    );
  }
}
