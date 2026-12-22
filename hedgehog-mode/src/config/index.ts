/**
 * `@posthog/hedgehog-mode/config`: the hedgehog's options as plain data.
 *
 * Hosts import this without the engine: the customisation UI and stories read
 * the option lists, and PostHog generates its JSON schema from
 * `HedgehogActorOptions`. So nothing in src/config/ may import from outside
 * src/config/ (not even a type), or pixi comes along for the ride and breaks
 * every one of them. test/config-boundary.test.ts holds the line.
 */
import type { HedgehogActorFlagOption } from "./flags";

// ponytail: misc/utils has `sample`, but this folder imports nothing outside itself.
const sample = <T>(values: readonly T[]): T =>
  values[Math.floor(Math.random() * values.length)];

export const HedgehogActorSkinOptions = [
  "default",
  "spiderhog",
  "robohog",
  "hogzilla",
  "ghost",
  "pig",
] as const;

export type HedgehogActorSkinOption = (typeof HedgehogActorSkinOptions)[number];

export {
  HedgehogActorFlagOptions,
  HedgehogActorFlags,
  searchFlags,
} from "./flags";
export type { HedgehogActorFlagInfo, HedgehogActorFlagOption } from "./flags";

export const HedgehogActorColorOptions = [
  "green",
  "red",
  "blue",
  "purple",
  "dark",
  "light",
  "greyscale",
  "sepia",
  "invert",
  "rainbow",
] as const;

export type HedgehogActorColorOption =
  (typeof HedgehogActorColorOptions)[number];

/** What a hog can carry about (and fire with `f`) outside Hog Wars too. */
export const HedgehogActorWeaponOptions = [
  "gun",
  "bazooka",
  "grenade",
] as const;

export type HedgehogActorWeaponOption =
  (typeof HedgehogActorWeaponOptions)[number];

/** `weapon` as stored, or null: it's restored from unvalidated storage. */
export const pizzaModeOn = (options: HedgehogActorOptions): boolean =>
  options.collectibles_enabled ?? !!options.player;

export const heldWeapon = (weapon: unknown): HedgehogActorWeaponOption | null =>
  HedgehogActorWeaponOptions.includes(weapon as HedgehogActorWeaponOption)
    ? (weapon as HedgehogActorWeaponOption)
    : null;

export type HedgehogActorAccessoryInfo = {
  group: "headwear" | "eyewear" | "other";
  /**
   * Rotation pivot, as a fraction of the frame. Accessory art is drawn in the
   * hedgehog's own frame so the two overlay, which leaves the frame mostly
   * empty — so anything that spins has to name where its art actually is.
   */
  spinAnchor?: { x: number; y: number };
};

export const HedgehogActorAccessories = {
  beret: {
    group: "headwear",
  },
  cap: {
    group: "headwear",
  },
  "catherine-wheel": {
    group: "other",
    // The wheel is a 24px disc centred on (30, 44) of the 80px frame.
    spinAnchor: { x: 30 / 80, y: 44 / 80 },
  },
  chef: {
    group: "headwear",
  },
  cowboy: {
    group: "headwear",
  },
  eyepatch: {
    group: "eyewear",
  },
  flag: {
    group: "headwear",
  },
  glasses: {
    group: "eyewear",
  },
  graduation: {
    group: "headwear",
  },

  parrot: {
    group: "other",
  },
  party: {
    group: "headwear",
  },
  pineapple: {
    group: "headwear",
  },
  sunglasses: {
    group: "eyewear",
  },
  tophat: {
    group: "headwear",
  },
  "xmas-hat": {
    group: "headwear",
  },
  "xmas-antlers": {
    group: "headwear",
  },
  "xmas-scarf": {
    group: "other",
  },
} satisfies Record<string, HedgehogActorAccessoryInfo>;

type AccessoryKey = keyof typeof HedgehogActorAccessories;

/**
 * Accessories are restored from unvalidated storage, so an unknown key has to
 * read as empty rather than throw out of the actor constructor.
 */
export const getAccessoryInfo = (
  accessory: HedgehogActorAccessoryOption
): Partial<HedgehogActorAccessoryInfo> =>
  (HedgehogActorAccessories as Record<string, HedgehogActorAccessoryInfo>)[
    accessory
  ] ?? {};

export type HedgehogActorAccessoryOption = AccessoryKey;
export const HedgehogActorAccessoryOptions = Object.keys(
  HedgehogActorAccessories
) as HedgehogActorAccessoryOption[];

export const getRandomAccessoryCombo = (): HedgehogActorAccessoryOption[] => {
  return [
    sample(
      Object.keys(HedgehogActorAccessories).filter(
        (accessory) =>
          HedgehogActorAccessories[accessory as AccessoryKey].group ===
          "headwear"
      ) as HedgehogActorAccessoryOption[]
    ),
    sample(
      Object.keys(HedgehogActorAccessories).filter(
        (accessory) =>
          HedgehogActorAccessories[accessory as AccessoryKey].group ===
          "eyewear"
      ) as HedgehogActorAccessoryOption[]
    ),
    sample([
      ...(Object.keys(HedgehogActorAccessories).filter(
        (accessory) =>
          HedgehogActorAccessories[accessory as AccessoryKey].group === "other"
      ) as HedgehogActorAccessoryOption[]),
      // A few undefined to make it less likely to have the other accessories
      undefined,
      undefined,
      undefined,
      undefined,
    ]),
  ].filter((accessory) => accessory !== undefined);
};

/**
 * An entry in `accessories`: a plain id, or an object once there's more to say
 * about it (so far, a colour). New per-accessory fields go on the object.
 */
export type HedgehogActorAccessory =
  | HedgehogActorAccessoryOption
  | {
      id: HedgehogActorAccessoryOption;
      /** One of the hedgehog's colours; see accessory-colors.ts. */
      color?: HedgehogActorColorOption | null;
    };

/** An accessory entry as the library reads it, whichever form it was stored in. */
export type HedgehogActorWornAccessory = {
  id: HedgehogActorAccessoryOption;
  color: HedgehogActorColorOption | null;
};

/**
 * `accessories` read as `{ id, color }`, whichever form each entry was stored
 * in. Entries with an unknown id are dropped and unknown colours ignored:
 * stored configs can hold junk, or accessories from a newer version.
 */
export function wornAccessories(
  accessories: readonly HedgehogActorAccessory[] | null | undefined
): HedgehogActorWornAccessory[] {
  return (accessories ?? []).flatMap((entry) => {
    const { id, color } =
      typeof entry === "string" ? { id: entry, color: null } : (entry ?? {});
    if (!id || !HedgehogActorAccessoryOptions.includes(id)) {
      return [];
    }
    return [
      {
        id,
        color:
          color && HedgehogActorColorOptions.includes(color) ? color : null,
      },
    ];
  });
}

/**
 * The stored form of an accessory: a plain id unless it has something extra
 * (a colour). Older builds only understand plain ids, so configs that don't
 * use colours stay exactly as readable to them as they always were.
 */
export function toAccessory({
  id,
  color,
}: HedgehogActorWornAccessory): HedgehogActorAccessory {
  return color ? { id, color } : id;
}

export type HedgehogActorOptions = {
  id: string;
  player?: boolean;
  skin?: HedgehogActorSkinOption | null;
  flag?: HedgehogActorFlagOption | null;
  color?: HedgehogActorColorOption | null;
  /** Read with `wornAccessories`, write with `toAccessory`. */
  accessories?: HedgehogActorAccessory[];
  /** Held all the time, Hog Wars or not. Read with `heldWeapon`. */
  weapon?: HedgehogActorWeaponOption | null;
  ai_enabled?: boolean;
  interactions_enabled?: boolean;
  controls_enabled?: boolean;
  /**
   * Pizza mode: pizzas hover over the page, and eating them grows you (for a
   * while). On for the player unless switched off. Read with `pizzaModeOn`.
   */
  collectibles_enabled?: boolean;
  onClick?: () => void;
  friends?: Pick<
    HedgehogActorOptions,
    "id" | "accessories" | "color" | "skin" | "flag" | "weapon"
  >[];
};
