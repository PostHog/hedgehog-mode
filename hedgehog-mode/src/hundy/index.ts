import gsap from "gsap";
import { Graphics, GraphicsContext } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import { hitbox } from "../ai/navigator";
import { pickTarget } from "../ai/pick";
import { solidPlatforms, SyncedPlatform } from "../items/SyncedPlatform";
import { popText } from "../misc/popText";
import { sample } from "../misc/utils";
import type {
  GameElement,
  HedgehogModeInterface,
  UpdateTicker,
} from "../types";

/**
 * The hundy: it rains money. Every hog drops what
 * it's doing and goes after the bills at twice the speed, spread out over
 * them, hyping it up as they go. It's over when the last bill's grabbed, or
 * after a while, when the rest fade.
 */

// Bills keep coming for this long, ms.
const RAIN_MS = 4000;
// Then it's over this long after it started, and whatever's left fades.
const LIFETIME_MS = 20000;
// How many times the usual speed hogs follow paths at while chasing.
const PACE = 2;
// How often a hog reconsiders which bill it's after, ms.
const RETHINK_MS = 250;
// A new speech bubble about this often (ms), at most this many up at once.
const HYPE_MS = 700;
const MAX_HYPE = 4;
const HYPE_DURATION = 2500;
const STEP_MS = 1000 / 60;

// Falling: px per step, and the sway.
const TERMINAL = 2.2;
const SWAY = 22;
// Half the size of the box a hog has to touch to grab one.
const REACH = 12;
// Where a landed bill sits, above its surface.
const REST = 4;

const HYPE: [string, ...string[]] = [
  "the hundy!",
  "the hundy!",
  "the hundy!",
  "THE HUNDY",
  "we're a real company now",
  "make it rain",
  "number go up",
  "mine. MINE.",
  "annual. recurring. revenue.",
  "someone tell the board",
  "is this what product-market fit feels like",
  "quick, before finance sees",
  "ben said it was a rounding error",
  "default alive!",
  "cha-ching",
];

const GOODBYE: [string, ...string[]] = [
  "ok. back to work",
  "who's doing the accounting on this",
  "see you at the next hundy",
  "that's going straight into ads spend",
];

let art: GraphicsContext | undefined;

/** A dollar bill: drawn on first use, then shared. Pixel art, so whole pixels. */
function billArt(): GraphicsContext {
  art ??= new GraphicsContext()
    .rect(-12, -6, 24, 12)
    .fill(0x2f6b34)
    .rect(-11, -5, 22, 10)
    .fill(0x9bd77f)
    .rect(-9, -3, 18, 1)
    .rect(-9, 2, 18, 1)
    .rect(-9, -3, 1, 6)
    .rect(8, -3, 1, 6)
    .fill(0x5f9f52)
    .circle(0, 0, 2.5)
    .fill(0x2f6b34);
  return art;
}

class Bill {
  view = new Graphics(billArt());
  private age = 0;
  private vy = 0.5;
  private sway = Math.random() * Math.PI * 2;
  // On a platform (at `offset` px from its left edge), or the floor.
  private landed?: { platform?: SyncedPlatform; offset: number };

  constructor(
    private x: number,
    private y: number
  ) {
    this.view.position.set(x, y);
  }

  get position() {
    return { x: this.view.x, y: this.view.y };
  }

  update(steps: number, platforms: SyncedPlatform[]): void {
    this.age += steps;
    if (this.landed) {
      const platform = this.landed.platform;
      if (platform && !platforms.includes(platform)) {
        // Knocked off, or scrolled away: off it goes again.
        this.landed = undefined;
      } else {
        const { min } = platform?.rigidBody.bounds ?? {
          min: { x: 0, y: window.innerHeight },
        };
        this.view.position.set(min.x + this.landed.offset, min.y - REST);
        return;
      }
    }

    // Fluttering down: drift side to side, tilting and flipping over.
    this.vy = Math.min(TERMINAL, this.vy + 0.04 * steps);
    const top = this.y;
    this.y += this.vy * steps;
    const swing = Math.sin(this.sway + this.age * 0.05);
    const x = this.x + swing * SWAY;
    this.view.rotation = swing * 0.5;
    this.view.scale.y = Math.cos(this.sway + this.age * 0.11);

    // Land on whatever it came down through this step, the floor at worst.
    let landing: { y: number; platform?: SyncedPlatform } = {
      y: window.innerHeight,
    };
    for (const platform of platforms) {
      const { min, max } = platform.rigidBody.bounds;
      if (
        x >= min.x &&
        x <= max.x &&
        min.y >= top &&
        min.y <= this.y &&
        min.y < landing.y
      ) {
        landing = { y: min.y, platform };
      }
    }
    if (this.y + REST >= landing.y) {
      const left = landing.platform?.rigidBody.bounds.min.x ?? 0;
      this.landed = { platform: landing.platform, offset: x - left };
      this.view.rotation = (Math.random() - 0.5) * 0.3;
      this.view.scale.y = 1;
      this.y = landing.y - REST;
    }
    this.view.position.set(x, this.y);
  }

  touches(hog: HedgehogActor): boolean {
    const { min, max } = hitbox(hog.rigidBody!);
    const { x, y } = this.position;
    return (
      x + REACH > min.x &&
      x - REACH < max.x &&
      y + REACH > min.y &&
      y - REACH < max.y
    );
  }
}

type Chaser = { bill?: Bill; rethinkAt: number };

export class Hundy implements GameElement {
  isInteractive = false;
  private bills = new Set<Bill>();
  private chasers = new Map<HedgehogActor, Chaser>();
  private startedAt: number;
  private toDrop: number;
  private dropped = 0;
  private nextHypeAt = 0;
  private talking = new Map<HedgehogActor, number>();
  private ended = false;

  constructor(
    private game: HedgehogModeInterface,
    // Hog Wars bots that stayed for this: they leave when it's over.
    private leavers: HedgehogActor[],
    private onEnd: () => void
  ) {
    this.startedAt = game.clock.now;
    const hogs = game.getAllHedgehogs().length;
    this.toDrop = Math.min(120, Math.max(30, hogs * 6));
    game.elements.push(this);
  }

  update(ticker: UpdateTicker): void {
    const now = this.game.clock.now;
    const elapsed = now - this.startedAt;
    const steps = ticker.deltaMS / STEP_MS;

    // Make it rain.
    const due = Math.min(
      this.toDrop,
      Math.ceil((elapsed / RAIN_MS) * this.toDrop)
    );
    for (; this.dropped < due; this.dropped++) {
      const bill = new Bill(
        20 + Math.random() * (window.innerWidth - 40),
        -20 - Math.random() * 60
      );
      this.bills.add(bill);
      this.game.app.stage.addChild(bill.view);
    }

    const platforms = solidPlatforms(this.game.elements);
    const hogs = this.game
      .getAllHedgehogs()
      .filter((hog) => hog.rigidBody && !hog.isDead && !hog.isLeaving);
    for (const bill of this.bills) {
      bill.update(steps, platforms);
      const grabber = hogs.find((hog) => bill.touches(hog));
      if (grabber) {
        this.grab(bill);
      }
    }

    this.chase(hogs, now);
    this.hype(now);

    if (
      elapsed > LIFETIME_MS ||
      (this.dropped >= this.toDrop && this.bills.size === 0)
    ) {
      this.end();
    }
  }

  /** Over: leftover bills fade, and everyone goes back to what they were doing. */
  end(): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    for (const bill of this.bills) {
      gsap.to(bill.view, {
        alpha: 0,
        duration: 1,
        onComplete: () => bill.view.destroy(),
      });
    }
    this.bills.clear();
    for (const hog of this.chasers.keys()) {
      if (!this.game.elements.includes(hog)) {
        continue;
      }
      hog.ai.pace = 1;
      hog.ai.follower.stop(hog.ai.mover);
      hog.ai.enable(hog.options.ai_enabled ?? true);
    }
    const last = sample([...this.chasers.keys()]);
    this.chasers.clear();
    if (last && !last.isDead) {
      this.game.gameUI?.flash({ actor: last, words: [sample(GOODBYE)] });
    }
    this.leavers
      .filter((hog) => this.game.elements.includes(hog) && !hog.isDead)
      .forEach((hog) => hog.waveGoodbye());
    this.game.removeElement(this);
    this.onEnd();
  }

  beforeUnload(): void {
    this.end();
  }

  private grab(bill: Bill): void {
    this.bills.delete(bill);
    const { x, y } = bill.position;
    popText(this.game, { x, y: y - 12 }, "+$100", 0x3fa34d);
    gsap.to(bill.view, {
      y: y - 24,
      alpha: 0,
      duration: 0.3,
      onComplete: () => bill.view.destroy(),
    });
  }

  /** Every hog not driven by a person goes after a bill: its own, ideally. */
  private chase(hogs: HedgehogActor[], now: number): void {
    const bills = [...this.bills];
    const hunters = new Map<Bill, number>();
    this.chasers.forEach(({ bill }) => {
      if (bill) {
        hunters.set(bill, (hunters.get(bill) ?? 0) + 1);
      }
    });
    for (const hog of hogs) {
      if (hog.options.controls_enabled) {
        continue;
      }
      let chaser = this.chasers.get(hog);
      if (!chaser) {
        // Drop everything.
        hog.ai.enable(false);
        hog.ai.pace = PACE;
        chaser = { rethinkAt: now + Math.random() * RETHINK_MS };
        this.chasers.set(hog, chaser);
      }
      if (hog.isDragging) {
        continue;
      }
      const graph = this.game.nav.forHog(hog);
      if (
        now >= chaser.rethinkAt ||
        (chaser.bill && !this.bills.has(chaser.bill))
      ) {
        chaser.rethinkAt = now + RETHINK_MS;
        const me = hog.rigidBody!.position;
        const bill = pickTarget(
          bills,
          (b) => Math.hypot(b.position.x - me.x, b.position.y - me.y),
          hunters,
          chaser.bill && this.bills.has(chaser.bill) ? chaser.bill : undefined
        );
        chaser.bill = bill;
        if (bill) {
          hog.ai.follower.goTo(graph, hog.ai.mover, bill.position);
        } else {
          hog.ai.follower.stop(hog.ai.mover);
        }
      }
      if (chaser.bill) {
        hog.ai.follower.update(graph, hog.ai.mover);
      }
    }
  }

  /** Staggered, so the screen doesn't fill with bubbles all at once. */
  private hype(now: number): void {
    if (now < this.nextHypeAt || this.bills.size === 0) {
      return;
    }
    this.nextHypeAt = now + HYPE_MS * (0.5 + Math.random());
    this.talking.forEach(
      (until, hog) => until < now && this.talking.delete(hog)
    );
    const quiet = [...this.chasers.keys()].filter(
      (hog) => !this.talking.has(hog) && !hog.isDead
    );
    const hog = sample(quiet);
    if (!hog || this.talking.size >= MAX_HYPE) {
      return;
    }
    this.talking.set(hog, now + HYPE_DURATION);
    this.game.gameUI?.flash({
      actor: hog,
      words: [sample(HYPE)],
      duration: HYPE_DURATION,
    });
  }
}
