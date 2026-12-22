import Matter from "matter-js";
import { describe, expect, it } from "vitest";
import { groundBelow, shadowColumns } from "../src/actors/hedgehog/shadow";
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

describe("shadowColumns", () => {
  const floor = box(0, 600, 1000, 100, {
    collisionFilter: { category: COLLISIONS.GROUND },
  });
  const shelf = box(100, 500, 200, 20);
  // Where each column sits: the line through its middle.
  const surface = (c: { y: number; height: number }) => c.y + c.height / 2;

  it("is a full, symmetric blob under a hog standing on one surface", () => {
    const columns = shadowColumns([floor, shelf], 200, 500, 1);
    expect(columns.map(surface)).toEqual(columns.map(() => 500));
    expect(columns.map((c) => c.height)).toEqual(
      columns.map((c) => c.height).reverse()
    );
    expect(Math.max(...columns.map((c) => c.height))).toBe(6);
  });

  it("splits over an edge, smaller and fainter on the one below", () => {
    // Standing right on the shelf's end: left half on it, right half over the floor.
    const columns = shadowColumns([floor, shelf], 300, 500, 1);
    const onShelf = columns.filter((c) => surface(c) === 500);
    const onFloor = columns.filter((c) => surface(c) === 600);
    expect(onShelf.length + onFloor.length).toBe(columns.length);
    expect(onShelf.every((c) => c.x < 0)).toBe(true);
    expect(onFloor.every((c) => c.x >= 0)).toBe(true);
    expect(onFloor.length).toBeGreaterThan(0);
    expect(onFloor.length).toBeLessThan(onShelf.length);
    expect(onFloor[0].alpha).toBeLessThan(onShelf[0].alpha);
  });

  it("rounds off where it's cut by an edge, both sides of it", () => {
    const columns = shadowColumns([floor, shelf], 300, 500, 1);
    const onShelf = columns.filter((c) => surface(c) === 500);
    const onFloor = columns.filter((c) => surface(c) === 600);
    const tallest = (cs: typeof columns) =>
      Math.max(...cs.map((c) => c.height));
    // The columns either side of the edge are a tip, not the full height.
    expect(onShelf.at(-1)!.height).toBe(2);
    expect(onFloor[0].height).toBe(2);
    expect(tallest(onShelf)).toBeGreaterThan(2);
    expect(tallest(onFloor)).toBeGreaterThan(2);
    // And they grow back to full height away from it, never stepping down.
    const towardEdge = onShelf.slice(-6).map((c) => c.height);
    expect(towardEdge).toEqual([...towardEdge].sort((a, b) => b - a));
  });

  it("scales with the hog: his pixels are its pixels", () => {
    const columns = shadowColumns([floor, shelf], 200, 500, 2);
    expect(columns.every((c) => c.width === 2 && c.x % 2 === 0)).toBe(true);
  });

  it("is nothing when there's nothing near enough below", () => {
    expect(shadowColumns([shelf], 600, 100, 1)).toEqual([]);
    expect(shadowColumns([floor], 600, 100, 1)).toEqual([]);
  });
});
