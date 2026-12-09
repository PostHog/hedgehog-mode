type Timer = { at: number; fn: () => void; every?: number; done?: boolean };

/**
 * Game time. It only moves when the engine ticks it with the frame's scaled
 * delta, so `setSpeed(0)` freezes every timer on it, and `slow` / `fast` stretch
 * them. Use it for anything that is gameplay rather than UI: AI decisions,
 * burning, fuses, cooldowns. A wall-clock `setTimeout` keeps running while the
 * game is paused.
 */
export class GameClock {
  /** Milliseconds of game time since the clock started. */
  now = 0;
  private timers: Timer[] = [];

  /** Run `fn` once, `ms` of game time from now. Returns a cancel function. */
  after(ms: number, fn: () => void): () => void {
    return this.add({ at: this.now + ms, fn });
  }

  /** Run `fn` every `ms` of game time. Returns a cancel function. */
  every(ms: number, fn: () => void): () => void {
    const every = Math.max(1, ms);
    return this.add({ at: this.now + every, fn, every });
  }

  tick(deltaMS: number): void {
    this.now += deltaMS;
    // Due timers fire in order. A timer scheduled from inside one waits for the
    // next tick, so a zero-delay loop can't hang the frame.
    const due = this.timers
      .filter((timer) => !timer.done && timer.at <= this.now)
      .sort((a, b) => a.at - b.at);
    for (const timer of due) {
      if (timer.done) {
        continue;
      }
      if (timer.every) {
        // ponytail: catches up one interval per tick after a long stall, never in a burst.
        timer.at = Math.max(timer.at + timer.every, this.now);
      } else {
        timer.done = true;
      }
      timer.fn();
    }
    this.timers = this.timers.filter((timer) => !timer.done);
  }

  /** Cancel everything (the game is being torn down). */
  clear(): void {
    this.timers.forEach((timer) => (timer.done = true));
    this.timers = [];
  }

  private add(timer: Timer): () => void {
    this.timers.push(timer);
    return () => {
      timer.done = true;
    };
  }
}
