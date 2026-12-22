import { describe, expect, it } from "vitest";
import { heldWeapon, pizzaModeOn } from "../src/config";
import { scaleAfterPizza, shrunkScale } from "../src/items/Pizza";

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

describe("heldWeapon", () => {
  it("keeps real weapons and drops anything else a saved config carries", () => {
    expect(heldWeapon("bazooka")).toBe("bazooka");
    expect(heldWeapon("lightsaber")).toBeNull();
    expect(heldWeapon(null)).toBeNull();
    expect(heldWeapon(undefined)).toBeNull();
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

describe("pizzaModeOn", () => {
  it("is on for the player unless switched off, off for everyone else", () => {
    expect(pizzaModeOn({ id: "player", player: true })).toBe(true);
    expect(
      pizzaModeOn({ id: "player", player: true, collectibles_enabled: false })
    ).toBe(false);
    expect(pizzaModeOn({ id: "friend" })).toBe(false);
    expect(pizzaModeOn({ id: "friend", collectibles_enabled: true })).toBe(
      true
    );
  });
});
