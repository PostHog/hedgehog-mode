import { readStorage, writeStorage } from "../misc/storage";

/**
 * Every mod, by id (what they are is in mods/index.ts, which loads with the
 * game: this is all the menus need). One switch each, for the page and the
 * arena alike.
 */
export const MOD_IDS = ["monsoon"] as const;
export type ModId = (typeof MOD_IDS)[number];

const key = (id: ModId) => `mod:${id}`;

/** On unless you've turned it off. */
export const modOn = (id: ModId): boolean => readStorage(key(id)) !== "off";

export const setModOn = (id: ModId, on: boolean): void =>
  writeStorage(key(id), on ? "on" : "off");
