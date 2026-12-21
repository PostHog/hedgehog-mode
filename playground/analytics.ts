import type {
  GameEvent,
  HedgehogActor,
  HedgehogActorOptions,
  HedgehogModeInterface,
} from "@posthog/hedgehog-mode";
import { debounce } from "lodash";
import posthog from "posthog-js";

/**
 * Everything the game announces lands here (the overlay's `onEvent`, and the
 * arena's). Things people do are events; the firehose (walking, shooting,
 * dying) is metrics; the kill feed is logs.
 */

// A hedgehog is about 25cm nose to tail, and about 42px on screen.
const PX_PER_METRE = 42 / 0.25;

// Hog Wars rounds in play, per game: its status fires every countdown tick.
const fighting = new WeakSet<HedgehogModeInterface>();

const name = (hog: HedgehogActor) =>
  hog.options.player ? "you" : hog.options.id;

export function trackGameEvent(
  event: GameEvent,
  game: HedgehogModeInterface
): void {
  const mode = game.options.arena ? "arena" : "overlay";
  const count = (metric: string, attributes = {}, value = 1, unit?: string) =>
    posthog.metrics.count(metric, value, {
      unit,
      attributes: { mode, ...attributes },
    });
  const alive = () =>
    posthog.metrics.gauge("hedgehogs.alive", game.getAllHedgehogs().length, {
      attributes: { mode },
    });

  switch (event.type) {
    case "spawn": {
      const {
        skin = "default",
        color,
        accessories = [],
        player,
      } = event.payload.hog.options;
      count("hedgehogs.spawned", {
        skin,
        color: color ?? "none",
        player: !!player,
      });
      accessories.forEach((accessory) =>
        count("hedgehogs.accessories", { accessory, player: !!player })
      );
      alive();
      break;
    }
    case "walk": {
      const { hog, distance } = event.payload;
      count(
        "hedgehogs.distance",
        { skin: hog.options.skin ?? "default", player: !!hog.options.player },
        distance / PX_PER_METRE,
        "m"
      );
      break;
    }
    case "jump":
      count("hedgehogs.jumps", { player: !!event.payload.hog.options.player });
      break;
    case "damage":
      count("hedgehogs.damage", {}, event.payload.amount, "hp");
      break;
    case "death": {
      const { victim, killer } = event.payload;
      const weapon = killer && game.hogwars?.weaponOf(killer)?.kind;
      count("hedgehogs.knockouts", {
        victim: victim.options.player ? "you" : "a hog",
        by: !killer ? "nobody" : killer.options.player ? "you" : "a hog",
        weapon: weapon ?? "none",
      });
      posthog.logger.info(
        killer
          ? `${name(victim)} got bonked by ${name(killer)}${weapon ? ` (${weapon})` : ""}`
          : `${name(victim)} fell over. nobody touched them.`,
        {
          victim: victim.options.id,
          victim_skin: victim.options.skin ?? "default",
          killer: killer?.options.id,
          weapon,
          mode,
        }
      );
      alive();
      break;
    }
    case "fire":
      count("hogwars.shots", {
        weapon: event.payload.kind,
        player: !!event.payload.owner.options.player,
      });
      break;
    case "explosion":
      count("hogwars.explosions", { weapon: event.payload.kind });
      break;
    case "pickup":
      count("hogwars.pickups", {
        kind: event.payload.kind,
        player: !!event.payload.hog.options.player,
      });
      break;
    case "hogwars": {
      const { active, phase } = event.payload;
      if (active && phase === "fighting" && !fighting.has(game)) {
        fighting.add(game);
        posthog.capture("hog wars started", { mode });
      } else if (!active && fighting.delete(game)) {
        posthog.capture("hog wars ended", { mode });
      }
      break;
    }
    case "run": {
      const { phase, wave, knockouts } = event.payload;
      posthog.capture(
        phase === "start" ? "arena run started" : "arena run ended",
        { outcome: phase, wave, knockouts }
      );
      if (phase === "over") {
        posthog.metrics.histogram("arena.wave_reached", wave, {
          bounds: [1, 2, 3, 5, 8, 13, 21],
        });
      }
      break;
    }
    case "arena":
      posthog.capture(event.payload.open ? "arena opened" : "arena closed");
      break;
    case "cheat":
      posthog.capture("cheat code entered", { code: event.payload.code });
      break;
    case "customize":
      trackCustomized(event.payload.options, "in game");
      break;
    case "debug":
      posthog.capture("debug toggled", { on: event.payload.on });
      break;
  }
}

/**
 * The look someone settled on: a flurry of clicks in the customizer is one
 * event, with where they ended up.
 */
export const trackCustomized = debounce(
  (options: HedgehogActorOptions, source: "in game" | "config page") =>
    posthog.capture("hedgehog customized", {
      source,
      skin: options.skin ?? "default",
      color: options.color ?? "none",
      accessories: options.accessories ?? [],
    }),
  2000
);
