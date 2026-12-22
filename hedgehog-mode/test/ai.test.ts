import { afterEach, describe, expect, it, vi } from "vitest";

import { HedgehogActorAI, PLAYER_IDLE_MS } from "../src/actors/hedgehog/ai";
import { GameClock } from "../src/misc/clock";
import type { HedgehogActor } from "../src/actors/Hedgehog";

describe("HedgehogActorAI firework", () => {
  it("fires worn abilities only, never the skin's", () => {
    // A wandering pig mustn't oink on its own, nor hogzilla torch the page.
    const actor = {
      fireAbilities: vi.fn<() => void>(),
      accessoryAbilities: { fire: vi.fn<() => void>() },
    };
    const ai = new HedgehogActorAI(actor as unknown as HedgehogActor);

    ai.actions.firework.act();

    expect(actor.accessoryAbilities.fire).toHaveBeenCalledOnce();
    expect(actor.fireAbilities).not.toHaveBeenCalled();
  });
});

describe("HedgehogActorAI and the player", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stays out of it while a key is held, and takes over once let go", () => {
    // Every pick is the `jump` action, so we can see when the AI acts.
    vi.spyOn(Math, "random").mockReturnValue(0.2);
    const clock = new GameClock();
    const actor = {
      clock,
      walkSpeed: 0,
      isDragging: false,
      controls: { active: false },
      jump: vi.fn<() => void>(),
    };
    const ai = new HedgehogActorAI(actor as unknown as HedgehogActor);
    ai.enable();
    actor.jump.mockClear();

    // The player holds right for ages.
    actor.controls.active = true;
    actor.walkSpeed = 2;
    ai.yieldToPlayer();
    clock.tick(PLAYER_IDLE_MS * 4);
    expect(actor.jump).not.toHaveBeenCalled();
    expect(actor.walkSpeed).toBe(2);

    // Lets go: the AI waits out the idle time from then, not from the press.
    actor.controls.active = false;
    actor.walkSpeed = 0;
    ai.yieldToPlayer();
    clock.tick(PLAYER_IDLE_MS - 1);
    expect(actor.jump).not.toHaveBeenCalled();
    clock.tick(2);
    expect(actor.jump).toHaveBeenCalledOnce();
  });
});
