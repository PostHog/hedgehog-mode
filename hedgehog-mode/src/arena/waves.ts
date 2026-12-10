import type { HedgehogActor } from "../actors/Hedgehog";
import type { HogWarsRules } from "../hogwars";
import { sample } from "../misc/utils";
import type { HedgehogModeInterface } from "../types";

/**
 * The arena's run: waves of bots that come for you, bigger each time. You
 * don't respawn, and neither do they. Clear a wave and the next drops in;
 * go down and it's game over.
 */

// Between clearing a wave and the next one dropping in, ms of game time.
const BREATHER_MS = 4000;
// Long enough to watch yourself go down (the death animation's ~3.5s).
const GAME_OVER_AFTER_MS = 3000;
const MAX_BOTS = 12;

const CLEARED: [string, ...string[]] = [
  "competition squashed.",
  "another round of layoffs. theirs.",
  "they've pivoted to being on the floor.",
  "churned.",
];

/** Wave `n` is this many bots. */
export const waveSize = (wave: number) => Math.min(MAX_BOTS, wave + 1);

export type WaveStatus = {
  wave: number;
  /** Knockouts you made. */
  knockouts: number;
  /** The wave's cleared and the next is on its way. */
  between: boolean;
};

export class Waves {
  private wave = 1;
  private down = 0;
  private knockouts = 0;
  private between = false;
  private teardown: (() => void)[] = [];

  /** What the session runs by: see HogWarsRules. */
  readonly rules: HogWarsRules = {
    bots: () => (this.between ? 0 : waveSize(this.wave) - this.down),
    respawns: () => false,
    // They're all here for you.
    foes: (_bot, other) => !!other.options.player,
  };

  constructor(
    private game: HedgehogModeInterface,
    private onChange: () => void,
    private onGameOver: () => void
  ) {
    this.teardown.push(
      game.events.on("death", ({ victim, killer }) =>
        this.onDeath(victim, killer)
      )
    );
  }

  get status(): WaveStatus {
    return {
      wave: this.wave,
      knockouts: this.knockouts,
      between: this.between,
    };
  }

  stop(): void {
    this.teardown.forEach((fn) => fn());
    this.teardown = [];
  }

  private onDeath(victim: HedgehogActor, killer?: HedgehogActor): void {
    // Only the fight counts (not, say, a bot from the last run on its way out).
    if (!this.game.hogwars?.weaponOf(victim)) {
      return;
    }
    if (victim.options.player) {
      this.teardown.push(
        this.game.clock.after(GAME_OVER_AFTER_MS, this.onGameOver)
      );
      return;
    }
    if (this.between) {
      return;
    }
    this.down++;
    if (killer?.options.player) {
      this.knockouts++;
    }
    if (this.down >= waveSize(this.wave)) {
      this.between = true;
      const player = this.game.getPlayableHedgehog();
      if (player && !player.isDead) {
        this.game.gameUI?.flash({ actor: player, words: [sample(CLEARED)] });
      }
      this.teardown.push(
        this.game.clock.after(BREATHER_MS, () => {
          this.wave++;
          this.down = 0;
          this.between = false;
          this.onChange();
        })
      );
    }
    this.onChange();
  }
}
