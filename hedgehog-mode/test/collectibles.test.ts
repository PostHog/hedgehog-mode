import { describe, expect, it } from "vitest";
import { collectiblesOn } from "../src/config";
import { scaleAfterPizza, shrunkScale } from "../src/items/Collectibles";

describe("pizza mode", () => {
  it("grows you by 20% a whole pizza, by its share for what's left", () => {
    expect(scaleAfterPizza(1, 8)).toBeCloseTo(1.2);
    expect(scaleAfterPizza(1, 4)).toBeCloseTo(1.1);
    expect(scaleAfterPizza(1, 1)).toBeCloseTo(1.025);
    expect(scaleAfterPizza(2, 8)).toBeCloseTo(2.4);
  });

  it("stops at 2.5x, and never shrinks a giant", () => {
    expect(scaleAfterPizza(2.4, 8)).toBe(2.5);
    expect(scaleAfterPizza(3, 8)).toBe(3);
  });
});

describe("pizza wearing off", () => {
  it("shrinks 1% of your normal size a second, and stops there", () => {
    expect(shrunkScale(1.2, 1, 1000)).toBeCloseTo(1.19);
    expect(shrunkScale(2.4, 2, 1000)).toBeCloseTo(2.38);
    expect(shrunkScale(1.2, 1, 20000)).toBe(1);
    expect(shrunkScale(1.005, 1, 1000)).toBe(1);
  });
});

describe("collectiblesOn", () => {
  it("is on for the player unless switched off, off for everyone else", () => {
    expect(collectiblesOn({ id: "player", player: true })).toBe(true);
    expect(
      collectiblesOn({
        id: "player",
        player: true,
        collectibles_enabled: false,
      })
    ).toBe(false);
    expect(collectiblesOn({ id: "friend" })).toBe(false);
    expect(collectiblesOn({ id: "friend", collectibles_enabled: true })).toBe(
      true
    );
  });
});
