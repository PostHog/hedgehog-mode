export type ScoreLine = { id: string; name: string; kills: number };

/**
 * Knockouts per hog for one Hog Wars session. Everyone fights everyone, but the
 * headline is you vs everyone else: your knockouts against the times you got
 * knocked out (by anyone, including yourself).
 */
export class Scoreboard {
  private kills = new Map<string, number>();
  private deaths = new Map<string, number>();
  private names = new Map<string, string>();

  name(id: string, name: string): void {
    this.names.set(id, name);
  }

  /** A knockout. Blowing yourself up costs you a point. */
  record(victimId: string, killerId?: string): void {
    this.deaths.set(victimId, (this.deaths.get(victimId) ?? 0) + 1);
    if (!killerId) {
      return;
    }
    const delta = killerId === victimId ? -1 : 1;
    this.kills.set(killerId, (this.kills.get(killerId) ?? 0) + delta);
  }

  tally(playerId: string): { you: number; them: number } {
    return {
      you: this.kills.get(playerId) ?? 0,
      them: this.deaths.get(playerId) ?? 0,
    };
  }

  /** Top hogs by knockouts, best first. Ties go to whoever got there first. */
  leaderboard(limit: number): ScoreLine[] {
    return [...this.kills.entries()]
      .filter(([, kills]) => kills !== 0)
      .map(([id, kills]) => ({ id, kills, name: this.names.get(id) ?? id }))
      .sort((a, b) => b.kills - a.kills)
      .slice(0, limit);
  }
}
