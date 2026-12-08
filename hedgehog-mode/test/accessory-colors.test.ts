import { accessoryColor } from "../src/actors/hedgehog/accessory-colors";

describe("accessoryColor", () => {
  it("only accepts the hedgehog's own colours (stored configs can hold junk)", () => {
    expect(
      accessoryColor({ accessory_colors: { beret: "red" } }, "beret")
    ).toBe("red");
    expect(
      accessoryColor({ accessory_colors: { beret: "red" } }, "cap")
    ).toBeNull();
    expect(
      accessoryColor(
        { accessory_colors: { beret: "#ff0000" as never } },
        "beret"
      )
    ).toBeNull();
    expect(accessoryColor({}, "beret")).toBeNull();
  });
});
