import { STEP_CORNERS } from "../ui/pixel";

// The arena's screens: the-game's beige pixel panels, with stepped corners.
export const arenaStyles = `
  .Arena {
    --arena-beige: #c8a989;
    --arena-beige-dark: #b89065;
    --arena-brown: #593a17;
    --arena-red: #c22324;

    position: fixed;
    inset: 0;
    z-index: 2147483600;
    overflow: hidden;
    background: #5c8bc2;
    font-family: monospace;
    color: var(--arena-brown);
    animation: ArenaIn 700ms ease-out both;
    transition: opacity 500ms ease-in;
  }

  .Arena--leaving {
    opacity: 0;
  }

  @keyframes ArenaIn {
    from { opacity: 0; }
  }

  .Arena__sky,
  .Arena__clouds {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center bottom;
    image-rendering: pixelated;
    pointer-events: none;
  }

  .Arena__clouds {
    background-repeat: repeat-x;
    background-size: auto 100%;
    animation: ArenaClouds 120s linear infinite;
  }

  @keyframes ArenaClouds {
    from { background-position-x: 0; }
    /* One image width (it is 1.6 times as wide as it is tall): seamless. */
    to { background-position-x: -160vh; }
  }

  .Arena .GameContainer {
    position: absolute;
  }

  .ArenaScreen {
    position: absolute;
    inset: 0;
    z-index: 2147483002;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 24px;
    pointer-events: none;
  }

  .ArenaScreen--dim {
    background: rgba(20, 12, 4, 0.45);
  }

  .ArenaScreen > * {
    pointer-events: auto;
  }

  .ArenaLogo {
    width: min(720px, 80vw);
    image-rendering: pixelated;
    pointer-events: none !important;
    filter: drop-shadow(0 6px 0 rgba(0, 0, 0, 0.25));
  }

  .ArenaPanel {
    background: var(--arena-beige);
    padding: 20px 28px;
    max-width: min(520px, 90vw);
    clip-path: ${STEP_CORNERS(6)};
    box-shadow: inset 0 -6px 0 var(--arena-beige-dark);
    font-size: 14px;
    line-height: 1.5;
  }

  .ArenaPanel h2 {
    margin: 0 0 8px;
    font-size: 18px;
    text-transform: uppercase;
  }

  .ArenaPanel p {
    margin: 0 0 12px;
  }

  .ArenaPanel--wide {
    max-width: min(780px, 94vw);
  }

  /* Each group as wide as its widest row; they wrap on a narrow screen. */
  .ArenaControls {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 12px 24px;
    margin-top: 14px;
  }

  .ArenaControls h3 {
    margin: 0 0 6px;
    font-size: 14px;
    text-transform: uppercase;
  }

  .ArenaControl {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 4px;
    white-space: nowrap;
  }

  .ArenaKeys {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
    font-weight: bold;
  }

  /* 20px icons, at 2x: pixel art only scales by whole numbers. */
  .ArenaKeys img {
    height: 40px;
    image-rendering: pixelated;
  }

  /* A key without an icon, drawn like the icons (the orange ones). */
  .ArenaKeys kbd {
    box-sizing: border-box;
    height: 40px;
    min-width: 40px;
    padding: 0 8px 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font: bold 14px monospace;
    text-transform: uppercase;
    color: #fff;
    background: #f4803f;
    border: 2px solid #000;
    border-radius: 4px;
    box-shadow: inset 0 -10px 0 #b9531a;
  }

  .ArenaButtons {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .ArenaButton {
    font: bold 16px monospace;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: white;
    background: var(--arena-red);
    border: none;
    padding: 12px 24px 16px;
    cursor: pointer;
    clip-path: ${STEP_CORNERS(4)};
    box-shadow: inset 0 -4px 0 rgba(0, 0, 0, 0.3);
  }

  .ArenaButton:hover {
    filter: brightness(1.1);
  }

  .ArenaButton:active {
    box-shadow: inset 0 4px 0 rgba(0, 0, 0, 0.3);
    padding: 16px 24px 12px;
  }

  .ArenaButton--quiet {
    color: var(--arena-brown);
    background: var(--arena-beige);
  }

  .ArenaSmall {
    font-size: 12px;
    opacity: 0.8;
  }

  /* Already black (GameOverSequence), with your hog dying in the middle:
     GAME OVER sits above it, the rest below. */
  .ArenaGameOver {
    position: absolute;
    bottom: calc(50% + 100px);
    width: min(560px, 80vw);
    image-rendering: pixelated;
    pointer-events: none !important;
    animation: ArenaRise 1200ms ease-out both;
  }

  .ArenaOverBelow {
    position: absolute;
    top: calc(50% + 90px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    animation: ArenaIn 1200ms 600ms ease-out both;
  }

  .ArenaDebug {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 2147483002;
    display: flex;
    align-items: center;
    gap: 8px;
    font: bold 12px monospace;
    color: white;
    text-transform: uppercase;
    text-shadow: 0 1px 0 #000;
  }

  .ArenaDebug .ArenaButton {
    padding: 6px 12px 8px;
    font-size: 12px;
  }

  @keyframes ArenaRise {
    from { opacity: 0; transform: translateY(40px); }
  }

  .ArenaHUD {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 2147483002;
    padding: 10px 16px 14px;
    min-width: 200px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
    pointer-events: none;
  }

  .ArenaHUD__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .ArenaHUD__mod {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ArenaHUD__health {
    flex: 1;
    height: 10px;
    background: var(--arena-brown);
    padding: 2px;
  }

  .ArenaHUD__healthFill {
    height: 100%;
    transition: width 200ms;
  }

  .ArenaWave {
    position: absolute;
    top: 30%;
    left: 0;
    right: 0;
    z-index: 2147483002;
    text-align: center;
    font: bold 64px monospace;
    text-transform: uppercase;
    color: white;
    text-shadow: 4px 4px 0 var(--arena-red), 8px 8px 0 rgba(0, 0, 0, 0.3);
    pointer-events: none;
    animation: ArenaWaveIn 2200ms ease-out both;
  }

  @keyframes ArenaWaveIn {
    0% { opacity: 0; transform: scale(1.6); }
    15% { opacity: 1; transform: scale(1); }
    75% { opacity: 1; }
    100% { opacity: 0; }
  }

  .ArenaCorner {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 2147483002;
    display: flex;
    gap: 8px;
  }

  .ArenaIconButton {
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  .ArenaIconButton img {
    display: block;
    height: 40px;
    image-rendering: pixelated;
  }

  .ArenaIconButton:active {
    transform: translateY(2px);
  }

  @media (prefers-reduced-motion: reduce) {
    .Arena,
    .Arena__clouds {
      animation: none;
    }
  }
`;
