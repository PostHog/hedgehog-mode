import { Container, Graphics } from "pixi.js";
import { LIGHTNING_CORE, LIGHTNING_GLOW } from "./palette";

const LEADER_TIME = 0.4; // s of faint "leader" before the strike, a fair warning
const BOLT_TIME = 0.42; // s the bolt stays on screen
const STEP = 8; // px per vertical step of the bolt
const GRID = 4; // px the bolt snaps to sideways, for a pixel-art look

type Segment = { x: number; y: number; width: number; height: number };

type Strike = {
  x: number;
  age: number;
  struck: boolean;
  leader: Segment[];
  resolve: (x: number) => { x: number; y: number };
  onStrike: (point: { x: number; y: number }) => void;
};

/**
 * Draws lightning: a faint leader creeps down first, then the bolt lands
 * with a short screen flash. What the bolt does to the world is up to the caller.
 */
export class Lightning {
  container = new Container();
  private bolt = new Graphics();
  private flash = new Graphics();
  private strike?: Strike;
  private flashAlpha = 0;

  constructor() {
    this.container.addChild(this.flash, this.bolt);
  }

  get busy(): boolean {
    return !!this.strike;
  }

  /**
   * @param x        where the bolt comes down
   * @param resolve  finds what is hit at x, asked again at the moment of the strike
   * @param onStrike called once when the bolt lands
   */
  start(
    x: number,
    resolve: Strike["resolve"],
    onStrike: Strike["onStrike"],
  ): void {
    const target = resolve(x);
    this.strike = {
      x,
      age: 0,
      struck: false,
      leader: this.buildPath(target, 2),
      resolve,
      onStrike,
    };
  }

  update(dt: number): void {
    this.updateFlash(dt);

    const strike = this.strike;
    if (!strike) {
      return;
    }
    strike.age += dt;

    if (!strike.struck) {
      // The leader grows down the screen, flickering
      const progress = Math.min(1, strike.age / LEADER_TIME);
      const shown = Math.ceil(strike.leader.length * progress * 0.7);
      const flicker = Math.floor(strike.age * 30) % 2 === 0 ? 0.35 : 0.2;
      this.drawLeader(strike.leader.slice(0, shown), flicker);

      if (strike.age >= LEADER_TIME) {
        strike.struck = true;
        strike.age = 0;
        const point = strike.resolve(strike.x);
        this.drawBolt(point);
        this.flashAlpha = 0.3;
        strike.onStrike(point);
      }
      return;
    }

    // Bright, a brief dip, a second pulse, then fade out
    const t = strike.age / BOLT_TIME;
    if (t >= 1) {
      this.bolt.clear();
      this.strike = undefined;
      return;
    }
    this.bolt.alpha =
      t < 0.2 ? 1 : t < 0.3 ? 0.25 : t < 0.5 ? 0.9 : 2 * (1 - t);
  }

  private updateFlash(dt: number): void {
    if (this.flashAlpha <= 0) {
      return;
    }
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
    this.flash.clear();
    if (this.flashAlpha > 0) {
      this.flash
        .rect(0, 0, window.innerWidth, window.innerHeight)
        .fill({ color: LIGHTNING_GLOW, alpha: this.flashAlpha });
    }
  }

  /** A jagged, stepped path from above the screen down to the target */
  private buildPath(
    target: { x: number; y: number },
    width: number,
  ): Segment[] {
    const segments: Segment[] = [];
    const steps = Math.max(1, Math.ceil((target.y + 20) / STEP));
    let x = target.x + (Math.random() - 0.5) * 240;
    let y = -20;

    for (let i = 0; i < steps; i++) {
      const left = steps - i;
      const pull = (target.x - x) / left;
      const jitter = left > 2 ? (Math.random() - 0.5) * 36 : 0;
      const nextX = Math.round((x + pull + jitter) / GRID) * GRID;

      segments.push({ x: x - width / 2, y, width, height: STEP });
      if (nextX !== x) {
        segments.push({
          x: Math.min(x, nextX) - width / 2,
          y: y + STEP - width,
          width: Math.abs(nextX - x) + width,
          height: width,
        });
      }
      x = nextX;
      y += STEP;
    }
    return segments;
  }

  private drawBolt(point: { x: number; y: number }): void {
    const trunk = this.buildPath(point, 4);
    const branches: Segment[] = [];

    // A couple of short forks that peel off the trunk
    for (let b = 0; b < 2; b++) {
      const from =
        trunk[Math.floor(trunk.length * (0.25 + Math.random() * 0.4))];
      if (!from) {
        continue;
      }
      const direction = Math.random() < 0.5 ? -1 : 1;
      let x = from.x;
      let y = from.y;
      const length = 5 + Math.floor(Math.random() * 6);
      for (let i = 0; i < length; i++) {
        const nextX =
          x + direction * GRID * (1 + Math.floor(Math.random() * 3));
        branches.push({ x, y, width: 2, height: STEP });
        branches.push({
          x: Math.min(x, nextX),
          y: y + STEP - 2,
          width: Math.abs(nextX - x) + 2,
          height: 2,
        });
        x = nextX;
        y += STEP;
      }
    }

    this.bolt.clear();
    this.bolt.alpha = 1;
    for (const segment of trunk) {
      this.bolt.rect(
        segment.x - 4,
        segment.y - 2,
        segment.width + 8,
        segment.height + 4,
      );
    }
    this.bolt.fill({ color: LIGHTNING_GLOW, alpha: 0.3 });
    for (const segment of branches) {
      this.bolt.rect(segment.x, segment.y, segment.width, segment.height);
    }
    this.bolt.fill({ color: LIGHTNING_GLOW, alpha: 0.85 });
    for (const segment of trunk) {
      this.bolt.rect(segment.x, segment.y, segment.width, segment.height);
    }
    this.bolt.fill({ color: LIGHTNING_CORE });

    // Impact glow
    this.bolt
      .ellipse(point.x, point.y, 26, 9)
      .fill({ color: LIGHTNING_CORE, alpha: 0.7 });
  }

  private drawLeader(segments: Segment[], alpha: number): void {
    this.bolt.clear();
    this.bolt.alpha = 1;
    if (!segments.length) {
      return;
    }
    for (const segment of segments) {
      this.bolt.rect(segment.x, segment.y, segment.width, segment.height);
    }
    this.bolt.fill({ color: LIGHTNING_GLOW, alpha });
  }

  destroy(): void {
    this.strike = undefined;
    this.container.destroy({ children: true });
  }
}
