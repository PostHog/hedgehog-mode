import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  getRandomAccessoryCombo,
  HedgehogActorAccessories,
  HedgehogActorAccessoryOptions,
  HedgehogActorFlagInfo,
  HedgehogActorFlagOptions,
  HedgehogActorFlags,
  HedgehogActorSkinOptions,
  searchFlags,
} from "../src/actors/hedgehog/config";
import { ACCESSORY_ABILITIES } from "../src/actors/hedgehog/accessory-abilities";
import sprites from "../assets/sprites.json";
import { accessoryFrameName } from "../src/sprites/accessory-frame";
import { AvailableSkins } from "../src/sprites/sprites";
// @ts-expect-error untyped .mjs helper shared with the flag generator
import { decodePng } from "../../texturepacker/flag-generator/png.mjs";

const ofKind = (kind: HedgehogActorFlagInfo["kind"]) =>
  HedgehogActorFlagOptions.filter(
    (flag) => HedgehogActorFlags[flag].kind === kind
  );

describe("public hedgehog configuration", () => {
  it("exports the supported skins", () => {
    expect(HedgehogActorSkinOptions).toEqual([
      "default",
      "spiderhog",
      "robohog",
      "hogzilla",
      "ghost",
      "pig",
    ]);
  });

  // A skin missing from AvailableSkins is drawn as the default hedgehog. Some
  // skins idle on a single frame (no `idle/tile` animation), so this is the
  // check that matters, not whether an idle animation exists.
  it.each(HedgehogActorSkinOptions)("ships sprites for the %s skin", (skin) => {
    expect(AvailableSkins.has(skin)).toBe(true);
    expect(sprites.frames).toHaveProperty([`skins/${skin}/idle/tile000.png`]);
  });

  it("ships sprites for every flag", () => {
    expect(HedgehogActorFlagOptions).toEqual(Object.keys(HedgehogActorFlags));
    expect(sprites.frames).toHaveProperty(["props/pole.png"]);
    for (const globe of ofKind("globe")) {
      expect(sprites.animations).toHaveProperty([`props/${globe}/tile`]);
      expect(sprites.frames).toHaveProperty([`icons/${globe}.png`]);
    }
    for (const flag of ofKind("flag")) {
      expect(sprites.frames).toHaveProperty([`flags/${flag}.png`]);
    }
  });

  it("has a flag entry for every flag sprite", () => {
    // The other direction: a cloth drawn and packed but never registered
    // would ship in everyone's spritesheet with no way to pick it.
    const cloths = Object.keys(sprites.frames)
      .filter((name) => name.startsWith("flags/"))
      .map((name) => name.slice("flags/".length, -".png".length));
    expect(cloths.sort()).toEqual(ofKind("flag").sort());
  });

  it("marks exactly the shaped cloths as shaped", () => {
    // A cloth with see-through pixels has its outline in the picture, so it
    // can't be read the right way round facing left without leaving the pole.
    // Miss the flag and the next pennant hangs off by its tips.
    const withHoles = ofKind("flag").filter((flag) => {
      const { data } = decodePng(
        readFileSync(`../texturepacker/assets/flags/${flag}.png`)
      );
      return data.some(
        (value: number, i: number) => i % 4 === 3 && value < 255
      );
    });
    const shaped = ofKind("flag").filter((flag) => {
      const info: HedgehogActorFlagInfo = HedgehogActorFlags[flag];
      return info.shaped;
    });
    expect(shaped).toEqual(withHoles);
    expect(shaped).toEqual(["nepal"]);
  });

  it("has every flag once", () => {
    // 193 UN members + 2 observers + Taiwan, Kosovo, Western Sahara + 4 home
    // nations + the EU and UN + 37 territories with flags of their own.
    const flags = ofKind("flag");
    expect(flags).toHaveLength(241);
    const codes = flags.flatMap((flag) => {
      const info: HedgehogActorFlagInfo = HedgehogActorFlags[flag];
      return info.code ?? [];
    });
    // Everything but the UN has a code, and no two share one.
    expect(new Set(codes).size).toBe(240);
  });

  describe("searchFlags", () => {
    it.each([
      ["us", "united-states"],
      ["gb", "united-kingdom"],
      // An exact alias beats a country that merely starts with it (Ukraine).
      ["uk", "united-kingdom"],
      ["uae", "united-arab-emirates"],
      ["holland", "netherlands"],
      ["turkey", "turkiye"],
      ["ivory coast", "cote-divoire"],
      ["sao tome", "sao-tome-and-principe"],
      ["  Côte  ", "cote-divoire"],
      ["planet", "earth"],
      ["tw", "taiwan"],
      ["scotland", "scotland"],
      ["eu", "european-union"],
      ["macao", "macau"],
    ])("puts %j's flag first", (query, flag) => {
      expect(searchFlags(query)[0]).toBe(flag);
    });

    it("ranks names starting with the query above names containing it", () => {
      // "Oman" starts with "oman"; "Romania" only contains it.
      expect(searchFlags("oman")).toEqual(["oman", "romania"]);
    });

    it("finds both Koreas by a later word", () => {
      expect(searchFlags("korea")).toEqual(["south-korea", "north-korea"]);
    });

    it("lists everything for an empty query and nothing for nonsense", () => {
      expect(searchFlags("")).toEqual(HedgehogActorFlagOptions);
      expect(searchFlags("hogwarts")).toEqual([]);
    });
  });

  it("exports every configured accessory", () => {
    expect(HedgehogActorAccessoryOptions).toEqual(
      Object.keys(HedgehogActorAccessories)
    );
  });

  it("grants an ability factory only to accessories that declare one", () => {
    expect(ACCESSORY_ABILITIES["catherine-wheel"]).toBeTypeOf("function");
    expect(ACCESSORY_ABILITIES.tophat).toBeUndefined();
  });

  it("keeps config.ts free of runtime and actor imports", () => {
    // config.ts is pure data: the customisation UI and the extension popup
    // import it, and hosts generate schemas from its types. An ability (or
    // anything typed with the actor) pulls pixi in, and pixi's mixin types
    // crash PostHog's schema generator.
    const source = readFileSync(
      new URL("../src/actors/hedgehog/config.ts", import.meta.url),
      "utf8"
    );
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(
      imports.filter((m) => /abilities|Hedgehog|types|pixi/.test(m))
    ).toEqual([]);
  });

  it.each([
    ["pig", "xmas-antlers", "skins/pig/accessories/xmas-antlers.png"],
    ["pig", "tophat", "accessories/tophat.png"],
    ["default", "xmas-antlers", "accessories/xmas-antlers.png"],
    [null, "xmas-antlers", "accessories/xmas-antlers.png"],
  ])("dresses a %s skin in %s from %s", (skin, accessory, frame) => {
    expect(accessoryFrameName(skin, accessory)).toBe(frame);
    expect(sprites.frames).toHaveProperty([frame]);
  });

  it("generates valid accessory combinations", () => {
    const combinations = Array.from({ length: 100 }, () =>
      getRandomAccessoryCombo()
    );

    expect(
      combinations.every((combination) => {
        const groups = combination.map(
          (accessory) => HedgehogActorAccessories[accessory].group
        );

        return (
          combination.every((accessory) =>
            HedgehogActorAccessoryOptions.includes(accessory)
          ) && new Set(groups).size === groups.length
        );
      })
    ).toBe(true);
  });
});
