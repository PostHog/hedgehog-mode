import {
  Fragment,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { HedgeHogMode } from "../hedgehog-mode";
import { HedgehogModeRendererContent } from "../HedgehogModeRenderer";
import type { HedgehogModeConfig } from "../types";
import { HedgehogModeUI } from "../ui/GameUI";
import { useHogWars } from "../ui/components/HogWarsHUD";
import { sample } from "../misc/utils";
import type { RunningMod } from "../mods";
import { MOD_IDS, ModId } from "../mods/settings";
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
const TITLE: ArenaSnapshot = {
  phase: "title",
  seed: 0,
  muted: false,
  mods: { monsoon: false },
  wave: 1,
  knockouts: 0,
  between: false,
};
const EPITAPHS: [string, ...string[]] = [
  "the board has requested a meeting.",
  "pivoting to a career in spectating.",
  "it's not a loss, it's a learning.",
  "default dead.",
  "the hogs have formed a union. against you.",
];
const noSubscribe = () => () => {};

// the-game's key icons (assets/arena/keys). Any other key is drawn as a cap.
const KEY_ICONS = new Set([
  "left",
  "right",
  "up",
  "down",
  "a",
  "d",
  "w",
  "s",
  "shift",
  "alt",
  "escape",
  "pointer",
]);
const CONTROLS: { title: string; rows: [keys: string[], label: string][] }[] = [
  {
    title: "move",
    rows: [
      [["left", "a"], "walk left"],
      [["right", "d"], "walk right"],
      [["up", "w", "space"], "jump (twice!)"],
      [["down", "s"], "drop down"],
    ],
  },
  {
    title: "hold",
    rows: [
      [["shift"], "run"],
      [["alt"], "moonwalk"],
    ],
  },
  {
    title: "do",
    rows: [
      [["pointer"], "click to fire at it"],
      [["escape"], "pause"],
      [["m"], "mute"],
    ],
  },
];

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
  // ctrl+d five times: the engine's debug mode, and a few buttons here.
  const [debug, setDebug] = useState(false);
  useEffect(() => {
    setDebug(!!game?.isDebugging);
    return game?.events.on("debug", ({ on }) => setDebug(on));
  }, [game]);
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
      } else if (e.key === "m") {
        arena?.toggleMute();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arena]);

  const leave = onExit
    ? () => {
        setLeaving(true);
        arena?.fadeOut();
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
            mods={snapshot.mods}
            onStart={() => arena.start()}
            onReroll={() => arena.reroll()}
            onToggleMod={(id) => arena.toggleMod(id)}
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
              <ArenaButton quiet onClick={() => arena.toTitle()}>
                quit to title
              </ArenaButton>
            </div>
          </div>
        )}
        {game && arena && snapshot.phase !== "title" && (
          <WaveHUD game={game} snapshot={snapshot} mods={arena.mods} />
        )}
        {arena &&
          snapshot.phase === "over" && (
            // Around your hog, dying in the middle of the screen (see
            // GameOverSequence): GAME OVER above it, how it went below.
            <div className="ArenaScreen ArenaScreen--over">
              <img
                className="ArenaGameOver"
                src={`${assets}/game-over.png`}
                alt="Game over"
              />
              <div className="ArenaOverBelow">
                <div className="ArenaPanel">
                  <p>
                    you made it to wave {snapshot.wave}, with{" "}
                    {snapshot.knockouts} knockout
                    {snapshot.knockouts === 1 ? "" : "s"}.
                  </p>
                  <p className="ArenaSmall">
                    <Epitaph />
                  </p>
                </div>
                <div className="ArenaButtons">
                  <ArenaButton onClick={() => arena.again()}>again</ArenaButton>
                  <ArenaButton quiet onClick={() => arena.toTitle()}>
                    title
                  </ArenaButton>
                </div>
              </div>
            </div>
          )}
        {arena && debug && snapshot.phase === "playing" && (
          <div className="ArenaDebug">
            <span>debug</span>
            <ArenaButton quiet onClick={() => arena.debugClearWave()}>
              clear wave
            </ArenaButton>
            <ArenaButton quiet onClick={() => arena.debugGameOver()}>
              game over
            </ArenaButton>
          </div>
        )}
        {arena && (
          <div className="ArenaCorner">
            <IconButton
              src={`${assets}/keys/${snapshot.muted ? "mute" : "sound"}.png`}
              label={snapshot.muted ? "unmute" : "mute"}
              onClick={() => arena.toggleMute()}
            />
            {snapshot.phase === "playing" && (
              <IconButton
                src={`${assets}/keys/pause.png`}
                label="pause"
                onClick={() => arena.togglePause()}
              />
            )}
          </div>
        )}
      </div>
    </HedgehogModeRendererContent>
  );
}

function TitleScreen({
  assets,
  seed,
  mods,
  onStart,
  onReroll,
  onToggleMod,
  onLeave,
}: {
  assets: string;
  seed: number;
  mods: ArenaSnapshot["mods"];
  onStart: () => void;
  onReroll: () => void;
  onToggleMod: (id: ModId) => void;
  onLeave?: () => void;
}) {
  return (
    <div className="ArenaScreen">
      <img className="ArenaLogo" src={`${assets}/logo.png`} alt="Hog Wars" />
      <div className="ArenaPanel ArenaPanel--wide">
        <p>
          the game where knocking out hedgehogs is legal and, frankly,
          encouraged. they come in waves, and they're all here for you. grab
          weapons, blow holes in the scenery, last as long as you can.
        </p>
        <div className="ArenaControls">
          {CONTROLS.map(({ title, rows }) => (
            <div key={title}>
              <h3>{title}</h3>
              {rows.map(([keys, label]) => (
                <div key={label} className="ArenaControl">
                  <span className="ArenaKeys">
                    {keys.map((key, i) => (
                      <Fragment key={key}>
                        {i > 0 && "/"}
                        {KEY_ICONS.has(key) ? (
                          <img src={`${assets}/keys/${key}.png`} alt={key} />
                        ) : (
                          <kbd>{key}</kbd>
                        )}
                      </Fragment>
                    ))}
                  </span>
                  {label}
                </div>
              ))}
            </div>
          ))}
        </div>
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
      <div className="ArenaButtons">
        {MOD_IDS.map((id) => (
          <ArenaButton key={id} quiet onClick={() => onToggleMod(id)}>
            {id} mod: {mods[id] ? "on" : "off"}
          </ArenaButton>
        ))}
      </div>
      <div className="ArenaSmall">map #{seed}</div>
    </div>
  );
}

function ArenaButton({
  quiet,
  onClick,
  children,
}: {
  quiet?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={`ArenaButton ${quiet ? "ArenaButton--quiet" : ""}`}
      onClick={onClick}
      // Focus would make space (jump) press it again.
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

function IconButton({
  src,
  label,
  onClick,
}: {
  src: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="ArenaIconButton"
      aria-label={label}
      title={label}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
    >
      <img src={src} alt="" />
    </button>
  );
}

/** One line on how it went, picked once per game over. */
function Epitaph() {
  const [line] = useState(() => sample(EPITAPHS));
  return <>{line}</>;
}

/** Top left: the wave, your knockouts, your health and what you're holding. */
function WaveHUD({
  game,
  snapshot,
  mods,
}: {
  game: HedgeHogMode;
  snapshot: ArenaSnapshot;
  mods: readonly RunningMod[];
}) {
  const session = useHogWars(game);
  return (
    <>
      <div className="ArenaHUD ArenaPanel">
        <div className="ArenaHUD__row">
          <strong>wave {snapshot.wave}</strong>
          <span>
            {snapshot.knockouts} KO{snapshot.knockouts === 1 ? "" : "s"}
          </span>
        </div>
        {session && <Vitals session={session} />}
        {mods.map(
          (mod, i) =>
            mod.hud && (
              <div key={i} className="ArenaHUD__row">
                {mod.hud()}
              </div>
            )
        )}
      </div>
      {/* Keyed on the wave, so each new one plays the animation. Wave 1
          has the countdown instead. */}
      {snapshot.phase === "playing" &&
        !snapshot.between &&
        snapshot.wave > 1 && (
          <div key={snapshot.wave} className="ArenaWave">
            wave {snapshot.wave}
          </div>
        )}
    </>
  );
}

function Vitals({
  session,
}: {
  session: NonNullable<ReturnType<typeof useHogWars>>;
}) {
  const s = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot
  );
  const health = s.health / s.maxHealth;
  return (
    <div className="ArenaHUD__row">
      <div className="ArenaHUD__health">
        <div
          className="ArenaHUD__healthFill"
          style={{
            width: `${health * 100}%`,
            background:
              health > 0.6 ? "#7ed957" : health > 0.3 ? "#f9bd2b" : "#ff4040",
          }}
        />
      </div>
      <span>
        {s.knockedOut ? "KO" : s.weapon ? `${s.weapon} ${s.ammo ?? "∞"}` : ""}
      </span>
    </div>
  );
}
