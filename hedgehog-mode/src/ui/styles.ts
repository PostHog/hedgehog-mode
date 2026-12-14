import { STEP_CORNERS } from "./pixel";

export const styles = `
  :host {
    --color-text: #222;
    --color-background: white;
    --color-border: #222;
    --color-border-light: #DDD;
    --color-hover: rgba(0, 0, 0, 0.1);
    --color-shadow: rgba(0, 0, 0, 0.1);
    --color-danger: #FF0000;
    --transition-timing: cubic-bezier(0.34, 1.56, 0.64, 1);
    --transition-duration: 200ms;
    --border-radius-sm: 0.25rem;
    --border-radius-md: 0.5rem;
    --spacing-xs: 0.25rem;
    --spacing-sm: 0.5rem;
    --font-family: monospace;
    --font-size-sm: 0.875rem;

    display: block;
    background-color: transparent;
  }

  :host([data-theme="dark"]) {
    --color-text: #fff;
    --color-background: #222;
    --color-border: #fff;
    --color-border-light: #DDD;
    --color-hover: rgba(255, 255, 255, 0.1);
    --color-shadow: rgba(0, 0, 0, 0.3);
  }


  .GameContainer {
    position: fixed;
    inset: 0;
    z-index: 1;
  }

  /* Hog Wars owns the mouse: above sticky navs and the like, UI on top. */
  .GameContainer--hogwars {
    z-index: 2147483000;
  }

  .GameContainer--hogwars ~ .GameUI {
    z-index: 2147483001;
  }

  .GameContainer--hovering {
    cursor: pointer;
  }

  .GameUI {
    position: relative;
    z-index: 2;
    font-family: var(--font-family);
    color: var(--color-text);
  }

  .Button {
    background-color: transparent;
    color: var(--color-text);
    border: 1px solid transparent;
    padding: var(--spacing-xs);
    border-radius: var(--border-radius-sm);
    transition: background-color 300ms var(--transition-timing);
    font-family: var(--font-family);
    cursor: pointer;
  }

  .Button--disabled {
    opacity: 0.25;
  }

  .Button--active {
    border-color: var(--color-border);
    background-color: var(--color-hover);
  }

  .Button:not(.Button--disabled):hover {
    background-color: var(--color-hover);
    opacity: 1;
  }

  .Switch {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
  }

  .SwitchLabel {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
  }

  .SwitchLabelText {
    font-size: var(--font-size-sm);
  }

  .SwitchInput {
    display: none;
  }

  /* The countdown: huge letters over whatever page this is, never in the way. */
  .HogWarsCountdown {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    /* Over the speech bubbles (z 3): this is the big moment. */
    z-index: 4;
    font-family: var(--font-family);
    font-weight: 900;
    line-height: 1;
    color: var(--color-danger);
  }

  /* The speech bubbles' font, made heavy: monospace bold is thin at this
     size, so a stroke in the same colour thickens it, and the black outline
     goes behind as shadows rather than eating into the letters. On the
     letters, not the box, so the ems are the letters' size. */
  .HogWarsCountdown > span {
    -webkit-text-stroke: 0.05em var(--color-danger);
    text-shadow:
      0.06em 0 0 #000, -0.06em 0 0 #000, 0 0.06em 0 #000, 0 -0.06em 0 #000,
      0.045em 0.045em 0 #000, -0.045em 0.045em 0 #000,
      0.045em -0.045em 0 #000, -0.045em -0.045em 0 #000,
      0.11em 0.11em 0 #000;
  }

  .HogWarsCountdown__tick {
    font-size: 40vmin;
    opacity: 0;
    animation: countdown-tick 1s ease-out forwards;
  }

  .HogWarsCountdown__go {
    font-size: 16vmin;
    letter-spacing: 0.15em;
    /* Letter spacing trails the last letter too: even it up to stay centred. */
    padding-left: 0.15em;
    opacity: 0;
    animation: countdown-go 1.5s forwards;
  }

  @keyframes countdown-tick {
    0% { opacity: 0; transform: scale(1.6); }
    15% { opacity: 1; transform: scale(1); }
    60% { opacity: 1; }
    100% { opacity: 0; transform: scale(0.85); }
  }

  /* Three flashes in 1.5s: 2 a second, under the 3/s photosensitivity line. */
  @keyframes countdown-go {
    0%, 16% { opacity: 1; }
    17%, 33% { opacity: 0; }
    34%, 50% { opacity: 1; }
    51%, 67% { opacity: 0; }
    68%, 84% { opacity: 1; }
    85%, 100% { opacity: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .HogWarsCountdown__tick,
    .HogWarsCountdown__go {
      animation-name: countdown-fade;
    }
  }

  @keyframes countdown-fade {
    0%, 60% { opacity: 1; }
    100% { opacity: 0; }
  }

  /* the-game's beige pixel panel, like the arena's (whatever the theme). */
  .HogWarsHUD {
    --hud-beige: #c8a989;
    --hud-beige-dark: #b89065;
    --hud-brown: #593a17;
    --hud-red: #c22324;

    position: fixed;
    top: 10px;
    right: 10px;
    min-width: 200px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 16px 14px;
    background: var(--hud-beige);
    clip-path: ${STEP_CORNERS(4)};
    box-shadow: inset 0 -4px 0 var(--hud-beige-dark);
    font: 13px monospace;
    color: var(--hud-brown);
    pointer-events: auto;
  }

  .HogWarsHUD .Button {
    padding: 4px 8px 6px;
    font: bold 11px monospace;
    text-transform: uppercase;
    color: var(--hud-brown);
    background: var(--hud-beige-dark);
    border: none;
    border-radius: 0;
    clip-path: ${STEP_CORNERS(2)};
    box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.2);
  }

  .HogWarsHUD .Button:hover {
    filter: brightness(1.08);
  }

  .HogWarsHUD .Button--active {
    color: white;
    background: var(--hud-red);
  }

  .HogWarsHUD__tally {
    display: flex;
    justify-content: space-between;
    gap: var(--spacing-xs);
    font-weight: bold;
  }

  .HogWarsHUD__vs {
    color: var(--hud-red);
  }

  .HogWarsHUD__row {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
  }

  /* A mod's line in the HUD (the page's, or the arena's). */
  .ModHud {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .HogWarsHUD__health {
    flex: 1;
    height: 10px;
    padding: 2px;
    background: var(--hud-brown);
  }

  .HogWarsHUD__healthFill {
    height: 100%;
    transition: width 150ms;
  }

  .HogWarsHUD__difficulty,
  .HogWarsHUD__buttons {
    display: flex;
    gap: 2px;
  }

  .HogWarsHUD__buttons .Button {
    flex: 1;
  }

  .HogWarsHUD__difficulty .Button {
    flex: 1;
    padding: 3px 4px 5px;
    font-size: 10px;
  }

  .HogWarsHUD__leaders {
    margin: 0;
    padding-left: 20px;
    font-size: 12px;
  }

  .DialogBox {
    position: fixed;
    border: 2px solid var(--color-border);
    background-color: var(--color-background);
    border-radius: var(--border-radius-md);
    box-shadow: 0 10px 15px -3px var(--color-shadow);
    pointer-events: auto;
    opacity: 0;
    transition: all var(--transition-duration) var(--transition-timing);
    transform: scale(0.8);
    pointer-events: none;
    display: flex;
    flex-direction: column;
  }

  .DialogBox--visible {
    opacity: 1;
    transform: scale(1);
    pointer-events: auto;
  }

  .DialogBoxContent {
    flex: 1;
    overflow-y: auto;
  }

  .DialogBoxControls {
    display: flex;
    flex-direction: row;
    justify-content: flex-end;
    gap: var(--spacing-xs);
    opacity: 0;
    transition: all var(--transition-duration) var(--transition-timing);
    height: 0;
    border-bottom: 1px solid transparent;
    padding: 0 var(--spacing-xs);
  }
  .WarMenu {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
    padding: var(--spacing-sm);
    font-family: var(--font-family);
    color: var(--color-text);
  }

  .WarMenuTitle {
    font-size: var(--font-size-sm);
  }

  .WarMenuOption {
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: left;
    padding: var(--spacing-sm);
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    color: var(--color-text);
    background: transparent;
    border: 1px solid var(--color-border-light);
    border-radius: var(--border-radius-sm);
    cursor: pointer;
    transition: background-color 300ms var(--transition-timing);
  }

  .WarMenuOption:hover {
    background-color: var(--color-hover);
    border-color: var(--color-border);
  }

  .WarMenuOption span {
    opacity: 0.7;
  }

  .WarMenuSound {
    align-self: flex-start;
    padding: 0;
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    color: var(--color-text);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .WarMenuSound:hover {
    text-decoration: underline;
  }

  .DialogBoxControlsLeft {
    flex: 1;
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    gap: var(--spacing-xs);
  }

  .DialogBox:hover > .DialogBoxControls {
    padding: var(--spacing-xs);
    opacity: 1;
    height: 1.5rem;
    border-bottom-color: var(--color-border-light);
  }

  @media (hover: none) {
    .DialogBox > .DialogBoxControls {
      padding: var(--spacing-xs);
      opacity: 1;
      height: 1.5rem;
      border-bottom-color: var(--color-border-light);
    }
  }

  .Messages {
    padding: var(--spacing-sm);
  }

  .IconButton {
    vertical-align: middle;
    height: 1rem;
    width: 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .IconButton--90deg {
    transform: rotate(90deg);
  }
  .IconButton--180deg {
    transform: rotate(180deg);
  }
  .IconButton--270deg {
    transform: rotate(270deg);
  }

  .AnimatedText {
    font-weight: 500;
    font-size: var(--font-size-sm);
  }

  .AnimatedTextWord {
    margin-right: var(--spacing-sm);
    user-select: none;
    display: inline-block;
  }

  .AnimatedTextLetter {
    display: inline-block;
  }

  @keyframes letter-pop {
    0% {
      transform: scale(0) rotate(-10deg);
      opacity: 0;
    }
    25% {
      opacity: 0.7;
    }
    50% {
      transform: scale(1.2) rotate(10deg);
      opacity: 0.7;
    }
    75% {
      transform: scale(0.9) rotate(-5deg);
      opacity: 0.8;
    }
    100% {
      transform: scale(1) rotate(0deg);
      opacity: 1;
    }
  }

  .Animation_LetterPop {
    opacity: 0;
    animation: letter-pop 0.5s var(--transition-timing) forwards;
  }

  .Flash {
    position: fixed;
    left: 50%;
    bottom: 80px;
    /* Its own width, not what's left of the screen right of its left edge: near
       the right edge that squashed the bubble to a word per line. */
    width: max-content;
    transform: translateX(-50%);
    z-index: 3;
    pointer-events: none;
  }

  .Flash--actor {
    /* left/bottom are set per-frame to follow the hog */
    left: 0;
  }

  .FlashBubble {
    position: relative;
    overflow: hidden;
    max-width: 220px;
    padding: var(--spacing-sm);
    background-color: var(--color-background);
    color: var(--color-text);
    border: 2px solid var(--color-border);
    border-radius: var(--border-radius-md);
    box-shadow: 0 10px 15px -3px var(--color-shadow);
    animation: flash-pop 200ms var(--transition-timing);
  }

  @keyframes flash-pop {
    from { opacity: 0; transform: scale(0.8); }
    to { opacity: 1; transform: scale(1); }
  }

  .FlashBar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background-color: var(--color-border);
    transform-origin: left center;
    animation: flash-bar linear forwards;
  }

  @keyframes flash-bar {
    from { transform: scaleX(1); }
    to { transform: scaleX(0); }
  }

  .Customization {
    display: flex;
    flex-direction: column;
    padding: var(--spacing-sm);
    font-family: var(--font-family);
  }

  .CustomizationContainer {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
  }

  .CustomizationContent {
    flex: 1;
  }

  .CustomizationOptions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .CustomizationTitle {
    font-size: 1.25rem;
    margin-top: 0;
    margin-bottom: 0.5rem;
  }

  .CustomizationDescription {
    margin-bottom: 1rem;
  }

  .CustomizationSection {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .CustomizationSectionTitle {
    font-size: 1rem;
    margin: 0;
  }

  .CustomizationGrid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .CustomizationItem {
    cursor: pointer;
    transition: transform 0.2s var(--transition-timing);
  }

  .CustomizationFriend {
    position: relative;
  }
  
  .CustomizationFriendRemove {
    position: absolute;
    top: -0.5rem;
    right: -0.5rem;
    z-index: 1;
    opacity: 0;
    visibility: hidden;
    transition: all 0.2s var(--transition-timing);
    vertical-align: middle;
    height: 0.75rem;
    width: 0.75rem;
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: .5;
    background-color: var(--color-danger);
    color: #fff;
    border-radius: 50%;
    cursor: pointer;
    padding: 0.125rem;
  }

  .CustomizationFriendRemove:hover {
    opacity: 1;
    visibility: visible;
  }

  .CustomizationFriend:hover .CustomizationFriendRemove {
    opacity: 1;
    visibility: visible;
  }

  .AccessorySlot {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-xs);
  }

  .AccessorySlot + .AccessorySlot {
    margin-top: var(--spacing-xs);
  }

  .AccessorySlotTitle {
    font-size: var(--font-size-sm);
    opacity: 0.7;
  }

  .ScrollRow {
    /* The offsetParent for its tiles, so it can scroll to the selected one. */
    position: relative;
    /* Don't let the tiles count towards the panel's minimum width, or the row
       stretches whatever contains it instead of scrolling. */
    contain: inline-size;
    display: flex;
    gap: var(--spacing-sm);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scrollbar-width: thin;
    padding: 2px 0 var(--spacing-xs);
    /* Fade the far edge so a cut-off tile reads as "more this way". */
    mask-image: linear-gradient(to right, black calc(100% - 2rem), transparent);
  }

  .ScrollRow > * {
    flex-shrink: 0;
    scroll-snap-align: start;
  }

  /* Room to scroll the last tile out from under the fade. (Not padding-right:
     some browsers drop end padding in a scrolling flex row.) */
  .ScrollRow::after {
    content: "";
    flex: 0 0 1.5rem;
  }

  .AccessoryColorPicker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-xs);
  }

  .AccessoryColorSwatch {
    width: 1.25rem;
    height: 1.25rem;
    padding: 0;
    border: 1px solid var(--color-border-light);
    border-radius: 50%;
    cursor: pointer;
    /* The hedgehog's quill brown; each swatch runs it through its colour's
       filter (set inline), so it shows the colour the accessory comes out. */
    background: #965d40;
    transition: transform 0.2s var(--transition-timing);
  }

  .AccessoryColorSwatch:hover {
    transform: scale(1.15);
  }

  .AccessoryColorSwatch--active {
    outline: 2px solid var(--color-border);
    outline-offset: 1px;
  }

  .AccessoryColorSwatch--none {
    background: linear-gradient(
        to top right,
        transparent calc(50% - 1px),
        var(--color-danger) 50%,
        transparent calc(50% + 1px)
      ),
      var(--color-background);
  }

  .AccessoryColorSwatch--rainbow {
    background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
  }

  .FlagThumbnail {
    position: relative;
    flex-shrink: 0;
  }

  .FlagPickerCurrent {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
  }

  .FlagPickerSearch {
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    color: var(--color-text);
    background-color: var(--color-background);
    border: 1px solid var(--color-border);
    border-radius: var(--border-radius-sm);
    padding: var(--spacing-xs) var(--spacing-sm);
  }

  .FlagPickerResults {
    /* The offsetParent for its rows, so keyboard scrolling can measure them. */
    position: relative;
    list-style: none;
    margin: 0;
    padding: var(--spacing-xs);
    max-height: 15rem;
    overflow-y: auto;
    border: 1px solid var(--color-border-light);
    border-radius: var(--border-radius-sm);
  }

  .FlagPickerResult {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    padding: var(--spacing-xs);
    border-radius: var(--border-radius-sm);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }

  /* Hover is CSS, not state: re-rendering ~200 rows per row crossed is jank. */
  .FlagPickerResult:hover,
  .FlagPickerResult--highlighted {
    background-color: var(--color-hover);
  }

  .FlagPickerResult--selected {
    font-weight: bold;
  }

  .FlagPickerEmpty {
    padding: var(--spacing-xs);
    font-size: var(--font-size-sm);
  }
`;
