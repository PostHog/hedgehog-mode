import { describe, expect, it, vi } from "vitest";

import { HedgehogActorAI } from "../src/actors/hedgehog/ai";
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
