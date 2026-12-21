/**
 * the-game's look, shared by the arena and Hog Wars on a page: its beige
 * pixel panels, and the stepped corners that make them pixel art. `s` is the
 * size of a step, in px.
 */
export const STEP_CORNERS = (s: number) => `polygon(
  0 ${s * 2}px, ${s}px ${s * 2}px, ${s}px ${s}px, ${s * 2}px ${s}px, ${s * 2}px 0,
  calc(100% - ${s * 2}px) 0, calc(100% - ${s * 2}px) ${s}px, calc(100% - ${s}px) ${s}px, calc(100% - ${s}px) ${s * 2}px, 100% ${s * 2}px,
  100% calc(100% - ${s * 2}px), calc(100% - ${s}px) calc(100% - ${s * 2}px), calc(100% - ${s}px) calc(100% - ${s}px), calc(100% - ${s * 2}px) calc(100% - ${s}px), calc(100% - ${s * 2}px) 100%,
  ${s * 2}px 100%, ${s * 2}px calc(100% - ${s}px), ${s}px calc(100% - ${s}px), ${s}px calc(100% - ${s * 2}px), 0 calc(100% - ${s * 2}px)
)`;
