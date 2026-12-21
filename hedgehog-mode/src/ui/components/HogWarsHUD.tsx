import { useEffect, useState, useSyncExternalStore } from "react";
import type { HedgeHogMode } from "../../hedgehog-mode";
import type { HogWars } from "../../hogwars";
import {
  HOG_WARS_DIFFICULTIES,
  HogWarsDifficulty,
} from "../../hogwars/difficulty";
import { Button } from "./Button";
import { MOD_IDS, modOn } from "../../mods/settings";

/** The running Hog Wars session, if any. Type-only import: no chunk pulled in. */
export function useHogWars(game: HedgeHogMode): HogWars | undefined {
  const [session, setSession] = useState(game.hogwars);
  useEffect(
    () => game.events.on("hogwars", () => setSession(game.hogwars)),
    [game]
  );
  return session;
}

export function HogWarsHUD({ game }: { game: HedgeHogMode }) {
  const session = useHogWars(game);
  return session ? (
    <>
      <Countdown session={session} />
      {/* The arena has its own, for waves. */}
      {!game.options.arena && <Scoreboard game={game} session={session} />}
    </>
  ) : null;
}

/** Over the whole page: 3, 2, 1, each fading out, then HOGWARS flashing. */
function Countdown({ session }: { session: HogWars }) {
  const { phase, countdown } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot
  );
  const [done, setDone] = useState(false);
  if (phase === "countdown") {
    return (
      <div className="HogWarsCountdown">
        {/* Keyed, so each number gets its own animation. */}
        <span key={countdown} className="HogWarsCountdown__tick">
          {countdown}
        </span>
      </div>
    );
  }
  return phase === "fighting" && !done ? (
    <div className="HogWarsCountdown">
      <span
        className="HogWarsCountdown__go"
        onAnimationEnd={() => setDone(true)}
      >
        HOGWARS
      </span>
    </div>
  ) : null;
}

function Scoreboard({
  game,
  session,
}: {
  game: HedgeHogMode;
  session: HogWars;
}) {
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const health = s.health / s.maxHealth;

  return (
    <div className="HogWarsHUD">
      <div className="HogWarsHUD__tally">
        <span>you {s.you}</span>
        <span className="HogWarsHUD__vs">vs</span>
        <span>everyone else {s.them}</span>
      </div>
      <div className="HogWarsHUD__row">
        <div className="HogWarsHUD__health">
          <div
            className="HogWarsHUD__healthFill"
            style={{
              width: `${health * 100}%`,
              background:
                health > 0.6 ? "#7ed957" : health > 0.3 ? "#f9bd2b" : "#ff4040",
            }}
          />
        </div>
        {s.knockedOut ? (
          <span>KO</span>
        ) : (
          s.weapon && (
            <span>
              {s.weapon} {s.ammo ?? "∞"}
            </span>
          )
        )}
      </div>
      {session.mods.map(
        (mod, i) =>
          mod.hud && (
            <div key={i} className="HogWarsHUD__row">
              {mod.hud()}
            </div>
          )
      )}
      {s.leaderboard.length > 0 && (
        <ol className="HogWarsHUD__leaders">
          {s.leaderboard.map((line) => (
            <li key={line.id}>
              {line.name} <b>{line.kills}</b>
            </li>
          ))}
        </ol>
      )}
      <div className="HogWarsHUD__difficulty">
        {(Object.keys(HOG_WARS_DIFFICULTIES) as HogWarsDifficulty[]).map(
          (level) => (
            <Button
              key={level}
              active={s.difficulty === level}
              title={`${HOG_WARS_DIFFICULTIES[level]} bots`}
              onClick={() => session.setDifficulty(level)}
            >
              {level}
            </Button>
          )
        )}
      </div>
      <div className="HogWarsHUD__buttons">
        {MOD_IDS.map((id) => (
          <Button
            key={id}
            active={modOn(id)}
            title={`the ${id} mod`}
            onClick={() => session.setMod(id, !modOn(id))}
          >
            {id} {modOn(id) ? "on" : "off"}
          </Button>
        ))}
      </div>
      <div className="HogWarsHUD__buttons">
        <Button
          active={s.sound}
          title="sound effects"
          onClick={() => session.setSound(!s.sound)}
        >
          {s.sound ? "sound on" : "sound off"}
        </Button>
        <Button onClick={() => game.stopHogWars()}>Ceasefire</Button>
      </div>
    </div>
  );
}
