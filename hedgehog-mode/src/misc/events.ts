import type { HedgehogActor } from "../actors/Hedgehog";

/** Everything the game announces. The UI and Hog Wars listen; mods will too. */
export type GameEvents = {
  /** Health was taken. `source` is whoever dealt it, when anyone did. */
  damage: { victim: HedgehogActor; amount: number; source?: HedgehogActor };
  /** Health hit zero. Fired before the hog is destroyed or knocked out. */
  death: { victim: HedgehogActor; killer?: HedgehogActor };
  /** Hog Wars started or stopped. */
  hogwars: { active: boolean };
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
