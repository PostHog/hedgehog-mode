import { toAccessory, wornAccessories } from "../src/actors/hedgehog/config";

describe("accessories", () => {
  it("reads plain ids and objects alike, and drops junk from storage", () => {
    expect(
      wornAccessories([
        "beret",
        { id: "sunglasses", color: "red" },
        { id: "cap", color: "#ff0000" as never },
        "not-a-hat" as never,
        null as never,
      ])
    ).toEqual([
      { id: "beret", color: null },
      { id: "sunglasses", color: "red" },
      { id: "cap", color: null },
    ]);
    expect(wornAccessories(undefined)).toEqual([]);
  });

  it("writes plain ids unless there's a colour, so old builds can read them", () => {
    expect(toAccessory({ id: "beret", color: null })).toBe("beret");
    expect(toAccessory({ id: "beret", color: "red" })).toEqual({
      id: "beret",
      color: "red",
    });
  });
});
