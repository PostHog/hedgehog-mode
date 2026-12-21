import gsap from "gsap";
import type { HedgehogModeInterface } from "../types";

/**
 * A word that floats up and fades: "+bazooka", "KO". DOM, not pixi `Text`: the
 * engine's renderer doesn't register pixi's text pipes, and the speech bubbles
 * are DOM already.
 */
export function popText(
  game: HedgehogModeInterface,
  at: { x: number; y: number },
  text: string,
  color: number
): void {
  const label = document.createElement("div");
  label.textContent = text;
  Object.assign(label.style, {
    position: "fixed",
    left: `${at.x}px`,
    top: `${at.y}px`,
    font: "bold 14px monospace",
    color: `#${color.toString(16).padStart(6, "0")}`,
    textShadow: "0 0 2px #000, 0 0 2px #000, 0 0 2px #000",
    whiteSpace: "nowrap",
    pointerEvents: "none",
  });
  game.app.canvas.parentElement?.appendChild(label);
  gsap.set(label, { xPercent: -50, yPercent: -50 });
  gsap.to(label, {
    y: -40,
    opacity: 0,
    duration: 1.1,
    ease: "power1.out",
    onComplete: () => label.remove(),
  });
}
