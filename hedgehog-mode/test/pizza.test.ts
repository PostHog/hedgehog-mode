import { describe, expect, it } from "vitest";
import { heldWeapon } from "../src/config";
import { scaleAfterPizza } from "../src/items/Pizza";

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
