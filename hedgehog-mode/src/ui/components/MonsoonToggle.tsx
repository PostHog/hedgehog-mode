import { useState } from "react";
import { HedgeHogMode } from "../../hedgehog-mode";
import {
  isMonsoonEnabled,
  setMonsoonEnabled,
} from "../../mods/monsoon/settings";

/** On/off switch for the Monsoon mod. The choice is remembered between games. */
export function MonsoonToggle({ game }: { game: HedgeHogMode }) {
  const [enabled, setEnabled] = useState(isMonsoonEnabled);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setMonsoonEnabled(next);
    // Applies straight away if a game is already running
    game.world.setMonsoon(next);
  };

  return (
    <button
      className={`MonsoonToggle ${enabled ? "MonsoonToggle--on" : ""}`}
      onClick={toggle}
      aria-pressed={enabled}
    >
      Monsoon mod: {enabled ? "on" : "off"}
    </button>
  );
}
