import { describe, expect, it, vi } from "vitest";
import { Waves, waveSize } from "../src/arena/waves";
import { GameClock } from "../src/misc/clock";
import { EventBus, GameEvents } from "../src/misc/events";
import type { HedgehogActor, HedgehogModeInterface } from "../src/types";

const hog = (player = false) =>
  ({ options: { player }, isDead: false }) as unknown as HedgehogActor;

function setup() {
  const events = new EventBus<GameEvents>();
  const clock = new GameClock();
  const you = hog(true);
  const game = {
    events,
    clock,
    getPlayableHedgehog: () => you,
    gameUI: { flash: vi.fn() },
    // Everyone's in the fight.
    hogwars: { weaponOf: () => ({}) },
  } as unknown as HedgehogModeInterface;
  const gameOver = vi.fn();
  const waves = new Waves(game, () => {}, gameOver);
  const knockOut = (victim: HedgehogActor, killer?: HedgehogActor) =>
    events.emit("death", { victim, killer });
  return { waves, clock, you, gameOver, knockOut };
}

describe("arena waves", () => {
  it("drops in a bigger wave once the last one's all down", () => {
    const { waves, clock, you, knockOut } = setup();
    expect(waves.rules.bots!()).toBe(waveSize(1));
    knockOut(hog(), you);
    expect(waves.rules.bots!()).toBe(waveSize(1) - 1);
    knockOut(hog()); // someone else's grenade: down, but not your knockout
    expect(waves.status).toEqual({ wave: 1, knockouts: 1, between: true });
    expect(waves.rules.bots!()).toBe(0);
    clock.tick(4000);
    expect(waves.status).toEqual({ wave: 2, knockouts: 1, between: false });
    expect(waves.rules.bots!()).toBe(waveSize(2));
  });

  it("goes after you, nobody respawns, and you going down is game over", () => {
    const { waves, clock, you, gameOver, knockOut } = setup();
    expect(waves.rules.foes!(hog(), you)).toBe(true);
    expect(waves.rules.foes!(hog(), hog())).toBe(false);
    expect(waves.rules.respawns!(you)).toBe(false);
    knockOut(you);
    expect(gameOver).not.toHaveBeenCalled();
    clock.tick(3000);
    expect(gameOver).toHaveBeenCalled();
  });
});
