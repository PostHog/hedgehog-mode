// The arena's screens: the-game's beige pixel panels, with stepped corners.
const STEP_CORNERS = (s: number) => `polygon(
  0 ${s * 2}px, ${s}px ${s * 2}px, ${s}px ${s}px, ${s * 2}px ${s}px, ${s * 2}px 0,
  calc(100% - ${s * 2}px) 0, calc(100% - ${s * 2}px) ${s}px, calc(100% - ${s}px) ${s}px, calc(100% - ${s}px) ${s * 2}px, 100% ${s * 2}px,
  100% calc(100% - ${s * 2}px), calc(100% - ${s}px) calc(100% - ${s * 2}px), calc(100% - ${s}px) calc(100% - ${s}px), calc(100% - ${s * 2}px) calc(100% - ${s}px), calc(100% - ${s * 2}px) 100%,
  ${s * 2}px 100%, ${s * 2}px calc(100% - ${s}px), ${s}px calc(100% - ${s}px), ${s}px calc(100% - ${s * 2}px), 0 calc(100% - ${s * 2}px)
)`;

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

  .ArenaControls {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 16px;
    margin: 0;
  }

  .ArenaControls dt {
    font-weight: bold;
    text-align: right;
  }

  .ArenaControls dd {
    margin: 0;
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

  .ArenaPause {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 2147483002;
  }

  @media (prefers-reduced-motion: reduce) {
    .Arena,
    .Arena__clouds {
      animation: none;
    }
  }
`;
