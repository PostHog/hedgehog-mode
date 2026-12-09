const STORAGE_KEY = "hogwars-monsoon";

/** The mod is on unless the player has switched it off. */
export function isMonsoonEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setMonsoonEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Storage can be blocked (private mode, embeds). The choice then lasts for this game only.
  }
}
