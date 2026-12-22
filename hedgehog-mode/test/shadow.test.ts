import Matter from "matter-js";
import { describe, expect, it } from "vitest";
import { groundBelow } from "../src/actors/hedgehog/shadow";
import { COLLISIONS } from "../src/misc/collisions";

// A body by its top-left corner, like a DOM rect.
const box = (
  left: number,
  top: number,
  width: number,
  height: number,
  options: Matter.IBodyDefinition = {}
) =>
  Matter.Bodies.rectangle(left + width / 2, top + height / 2, width, height, {
    isStatic: true,
    collisionFilter: { category: COLLISIONS.PLATFORM },
    ...options,
  });

describe("groundBelow", () => {
  const floor = box(0, 900, 1000, 100, {
    collisionFilter: { category: COLLISIONS.GROUND },
  });
  const shelf = box(100, 500, 200, 20);

  it("finds the nearest thing under the feet", () => {
    expect(groundBelow([floor, shelf], 200, 300)).toBe(500);
    expect(groundBelow([floor, shelf], 600, 300)).toBe(900);
  });

  it("counts what he's standing on, sunk in a little", () => {
    expect(groundBelow([floor, shelf], 200, 502)).toBe(500);
  });

  it("ignores what's above the feet, sensors and other hogs", () => {
    const sensor = box(0, 400, 1000, 20, { isSensor: true });
    const hog = box(150, 450, 40, 40, {
      isStatic: false,
      collisionFilter: { category: COLLISIONS.ACTOR },
    });
    expect(groundBelow([floor, shelf, sensor, hog], 200, 600)).toBe(900);
    expect(groundBelow([floor, shelf, sensor, hog], 200, 300)).toBe(500);
  });

  it("finds nothing over a gap", () => {
    expect(groundBelow([shelf], 600, 300)).toBeUndefined();
  });
});
