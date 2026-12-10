import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HedgeHogMode } from "../hedgehog-mode";
import { HedgehogModeRendererContent } from "../HedgehogModeRenderer";
import type { HedgehogModeConfig } from "../types";
import { HedgehogModeUI } from "../ui/GameUI";
import { Arena, ArenaSnapshot } from "./arena";
import { arenaStyles } from "./styles";

export type HogWarsArenaProps = {
  config: HedgehogModeConfig;
  /**
   * Opened over a page: "back to the page" fades out, then calls this.
   * Without it the arena is the whole page, and there's nowhere to go back to.
   */
  onExit?: () => void;
  theme?: "light" | "dark";
};

// The fade out (see .Arena--leaving).
const LEAVE_MS = 500;
const TITLE: ArenaSnapshot = { phase: "title", seed: 0 };
const noSubscribe = () => () => {};

/** The lazy chunk's half of HogWarsArena. */
export default function ArenaView({
  config,
  onExit,
  theme,
}: HogWarsArenaProps) {
  const [game, setGame] = useState<HedgeHogMode | null>(null);
  const [arena, setArena] = useState<Arena | null>(null);
  const [leaving, setLeaving] = useState(false);
  // One game per mount, Strict Mode's double ref callback included (see
  // HedgehogModeRenderer).
  const gameRef = useRef<HedgeHogMode | null>(null);
  const assets = `${config.assetsUrl}/arena`;

  const setup = async (container: HTMLDivElement) => {
    const instance = new HedgeHogMode({
      ...config,
      arena: true,
      platforms: undefined,
      onQuit: undefined,
    });
    gameRef.current = instance;
    setGame(instance);
    await instance.render(container);
    if (!instance.isDestroyed) {
      setArena(new Arena(instance));
    }
  };

  useEffect(() => () => game?.destroy(), [game]);
  useEffect(() => () => arena?.destroy(), [arena]);

  const snapshot = useSyncExternalStore(
    arena?.subscribe ?? noSubscribe,
    arena?.getSnapshot ?? (() => TITLE),
    // Server rendered (Next): nothing's running yet.
    () => TITLE
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        arena?.togglePause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arena]);

  const leave = onExit
    ? () => {
        setLeaving(true);
        setTimeout(onExit, LEAVE_MS);
      }
    : undefined;

  return (
    <HedgehogModeRendererContent id="hogwars-arena" theme={theme}>
      <style>{arenaStyles}</style>
      <div className={`Arena ${leaving ? "Arena--leaving" : ""}`}>
        <div
          className="Arena__sky"
          style={{ backgroundImage: `url(${assets}/sky.png)` }}
        />
        <div
          className="Arena__clouds"
          style={{ backgroundImage: `url(${assets}/clouds.png)` }}
        />
        <div
          className="GameContainer"
          ref={(el) => {
            if (el && !gameRef.current) {
              void setup(el);
            }
          }}
        />
        {game && <HedgehogModeUI game={game} />}
        {arena && snapshot.phase === "title" && (
          <TitleScreen
            assets={assets}
            seed={snapshot.seed}
            onStart={() => arena.start()}
            onReroll={() => arena.reroll()}
            onLeave={leave}
          />
        )}
        {arena && snapshot.phase === "paused" && (
          <div className="ArenaScreen ArenaScreen--dim">
            <div className="ArenaPanel">
              <h2>paused</h2>
              <p>the hogs are waiting. they're not happy about it.</p>
            </div>
            <div className="ArenaButtons">
              <ArenaButton onClick={() => arena.togglePause()}>
                resume
              </ArenaButton>
              <ArenaButton quiet onClick={() => arena.quit()}>
                quit to title
              </ArenaButton>
            </div>
          </div>
        )}
        {arena && snapshot.phase === "playing" && (
          <ArenaButton
            quiet
            className="ArenaPause"
            onClick={() => arena.togglePause()}
          >
            pause
          </ArenaButton>
        )}
      </div>
    </HedgehogModeRendererContent>
  );
}

function TitleScreen({
  assets,
  seed,
  onStart,
  onReroll,
  onLeave,
}: {
  assets: string;
  seed: number;
  onStart: () => void;
  onReroll: () => void;
  onLeave?: () => void;
}) {
  return (
    <div className="ArenaScreen">
      <img className="ArenaLogo" src={`${assets}/logo.png`} alt="Hog Wars" />
      <div className="ArenaPanel">
        <p>
          the game where knocking out hedgehogs is legal and, frankly,
          encouraged. grab weapons, blow holes in the scenery, and be the last
          hog standing. (you won't be. they respawn.)
        </p>
        <dl className="ArenaControls">
          <dt>a d / ← →</dt>
          <dd>walk</dd>
          <dt>w / space</dt>
          <dd>jump. twice for a double</dd>
          <dt>s / ↓</dt>
          <dd>drop down</dd>
          <dt>click</dt>
          <dd>fire at the mouse</dd>
          <dt>esc</dt>
          <dd>pause</dd>
        </dl>
      </div>
      <div className="ArenaButtons">
        <ArenaButton onClick={onStart}>start</ArenaButton>
        <ArenaButton quiet onClick={onReroll}>
          new map
        </ArenaButton>
        {onLeave && (
          <ArenaButton quiet onClick={onLeave}>
            back to the page
          </ArenaButton>
        )}
      </div>
      <div className="ArenaSmall">map #{seed}</div>
    </div>
  );
}

function ArenaButton({
  quiet,
  className = "",
  onClick,
  children,
}: {
  quiet?: boolean;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={`ArenaButton ${quiet ? "ArenaButton--quiet" : ""} ${className}`}
      onClick={onClick}
      // Focus would make space (jump) press it again.
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
