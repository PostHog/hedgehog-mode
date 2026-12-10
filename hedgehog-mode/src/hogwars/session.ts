import { Graphics } from "pixi.js";
import { HEDGEHOG_MAX_HEALTH, HedgehogActor } from "../actors/Hedgehog";
import {
  getRandomAccessoryCombo,
  HedgehogActorColorOptions,
  HedgehogActorSkinOption,
} from "../actors/hedgehog/config";
import { FlameActor } from "../items/Flame";
import { ShovedElement } from "../items/ShovedElement";
import { sample, uniqueId } from "../misc/utils";
import type {
  GameElement,
  HedgehogModeInterface,
  UpdateTicker,
} from "../types";
import type { HogWarsStatus } from "../misc/events";
import type { GameUIFlashProps } from "../types";

export type HogWarsStopOptions = {
  /** The announcement. Empty for none. */
  words?: GameUIFlashProps["words"];
  keepBots?: boolean;
};

/**
 * How a round runs, for a game built on one (the arena's waves). Left out,
 * it's the page's free-for-all: bots by difficulty, everyone respawns, and
 * everyone's fair game.
 */
export type HogWarsRules = {
  /** How many bots there should be right now. */
  bots?: () => number;
  /** Whether a knocked-out hog comes back. One that doesn't, stays down. */
  respawns?: (hog: HedgehogActor) => boolean;
  /** Whether `bot` goes after `other`. */
  foes?: (bot: HedgehogActor, other: HedgehogActor) => boolean;
};
import type { Vec } from "./aim";
import { HOG_WARS_DIFFICULTIES, HogWarsDifficulty } from "./difficulty";
import { SoundEffects } from "./sounds";
import { ModRunner, RunningMod } from "../mods";
import { ModId, setModOn } from "../mods/settings";
import { Brain, SKILLS } from "./brain";
import { popText } from "../misc/popText";
import { solidPlatforms } from "../items/SyncedPlatform";
import { Pickup, PickupKind, PickupSpot } from "./pickups";
import {
  blast,
  distanceToBounds,
  muzzleFlash,
  Grenade,
  Projectile,
  Shot,
  STEP_MS,
} from "./projectiles";
import { Scoreboard, ScoreLine } from "./scoreboard";
import { Weapon, WEAPONS, WeaponKind } from "./weapons";

// Share of bots that drop in at double size. Giants rampage like the `giant`
// cheat's, so whatever they land on gets knocked off the page.
const GIANT_CHANCE = 0.2;
// Giants are mini-bosses: a bazooka for life (it's what they fall back to when
// the ammo runs out), double the health, and half the rate of fire.
const GIANT = {
  health: 200,
  weapon: "bazooka" as WeaponKind,
  cooldownScale: 2,
};
// After the death animation (~3.5s) and its ghost.
const RESPAWN_MS = 1500;
// A bot that isn't coming back is cleared away once it's done dying.
const BODY_CLEARED_MS = 4000;
// Before the fight: the bots drop in for this long (the first after a beat),
// then a countdown from this many seconds, then it's on.
const DROP_IN_MS = 1600;
const FIRST_BOT_MS = 300;
const COUNTDOWN_FROM = 3;
const PICKUP_EVERY_MS = 3500;
const MAX_PICKUPS = 5;
const PIZZA_HEALS = 40;
// Explosions blow a hole in the arena's ground this big, for their splash.
const CRATER = 0.45;
// Your knockouts (and yours getting knocked out) play in slow motion: this fraction of normal speed, for this
// long in real time, easing back to full speed over the second half.
const SLOWMO_SPEED = 0.25;
const SLOWMO_MS = 1200;
const PICKUP_WEIGHTS: [PickupKind, number][] = [
  ["bazooka", 3],
  ["grenade", 3],
  ["pizza", 2],
];
// Spiderhog's web listens to every click on the page, and hogzilla stomps
// every platform he lands on, so bots don't get those.
const BOT_SKINS: HedgehogActorSkinOption[] = [
  "default",
  "default",
  "pig",
  "robohog",
];
const BOT_NAMES = [
  "max",
  "the intern",
  "series b",
  "churn",
  "growth hog",
  "data hog",
  "spiky",
  "pmf",
  "hoglet",
  "the board",
  "a/b test",
  "scope creep",
];

export type HogWarsSnapshot = {
  you: number;
  them: number;
  leaderboard: ScoreLine[];
  health: number;
  maxHealth: number;
  weapon: WeaponKind | null;
  /** Null for infinite. */
  ammo: number | null;
  knockedOut: boolean;
  difficulty: HogWarsDifficulty;
  /** Sound effects on. On a page only: the arena has its own. */
  sound: boolean;
  phase: HogWarsStatus["phase"];
  countdown?: number;
};

/**
 * One round of Hog Wars in the browser: chaos, with guns. Everyone on screen
 * fights everyone. You included, your saved friends included, plus a few bots
 * who drop in. Knocked-out hogs come back after a moment, so it never ends
 * until you call a ceasefire.
 *
 * It's a GameElement so the engine ticks it with everything else (and the
 * clock pauses it with everything else).
 */
export class HogWars implements GameElement {
  isInteractive = false;
  readonly scoreboard = new Scoreboard();
  readonly projectiles = new Set<Projectile>();
  readonly pickups = new Set<Pickup>();
  /** Who last hit each hog, and when (game time). Bots hold grudges. */
  readonly lastAttacker = new Map<
    HedgehogActor,
    { hog: HedgehogActor; at: number }
  >();
  /** Downwards acceleration, px per step², from the engine's gravity. */
  readonly gravity: number;
  private weapons = new Map<HedgehogActor, Weapon>();
  private brains = new Map<HedgehogActor, Brain>();
  private bots = new Set<HedgehogActor>();
  private names = new Map<HedgehogActor, string>();
  private overlay = new Graphics();
  private teardown: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private snapshot: HogWarsSnapshot;
  private dirty = true;
  /** Where the mouse is: the player aims at it and faces it. */
  private mouse?: Vec;
  private stopped = false;
  private slowMo?: { from: number; startedAt: number };
  private phase: HogWarsStatus["phase"] = "ready";
  private countdown?: number;
  private level: HogWarsDifficulty;
  private nextBotAt: number;
  // On a page only: the arena brings its own (see arena/audio, arena/arena).
  private sounds?: SoundEffects;
  private modRunner?: ModRunner;

  constructor(
    readonly game: HedgehogModeInterface,
    private rules: HogWarsRules = {}
  ) {
    const { gravity } = game.engine;
    this.gravity = gravity.y * gravity.scale * STEP_MS * STEP_MS;
    this.level = game.stateManager?.getState().hogWarsDifficulty ?? "medium";
    if (!game.options.arena) {
      this.sounds = new SoundEffects(game, `${game.options.assetsUrl}/sounds`);
      const on = game.stateManager?.getState().hogWarsSound ?? false;
      this.sounds.setMuted(!on);
      if (on) {
        // Started by a click or a typed "hogwars": the browser allows it.
        this.sounds.start();
      }
      this.modRunner = new ModRunner(game, () => this.sounds?.output);
      this.modRunner.start();
    }
    this.nextBotAt = game.clock.now + FIRST_BOT_MS;
    this.snapshot = this.buildSnapshot();
    game.elements.push(this);
    game.app.stage.addChild(this.overlay);
    this.enlistNewcomers();
    this.teardown.push(this.listenToMouse());

    // The bots drop in (see `updateBots`), a countdown, then it's on.
    for (let n = COUNTDOWN_FROM; n > 0; n--) {
      this.teardown.push(
        game.clock.after(DROP_IN_MS + (COUNTDOWN_FROM - n) * 1000, () =>
          this.setPhase("countdown", n)
        )
      );
    }
    this.teardown.push(
      game.clock.after(DROP_IN_MS + COUNTDOWN_FROM * 1000, () => {
        this.setPhase("fighting");
        this.teardown.push(
          game.clock.every(PICKUP_EVERY_MS, () => this.spawnPickup()),
          game.clock.after(800, () => this.spawnPickup())
        );
      }),
      game.events.on("damage", ({ victim, source }) => {
        if (!this.weapons.has(victim)) {
          return;
        }
        if (source && source !== victim) {
          this.lastAttacker.set(victim, { hog: source, at: game.clock.now });
        }
        this.flashHit(victim);
        this.changed();
      }),
      game.events.on("death", ({ victim, killer }) => {
        if (!this.weapons.has(victim)) {
          return;
        }
        this.scoreboard.record(victim.options.id, killer?.options.id);
        // Including your own grenade: that deserves a replay too.
        if (
          victim.options.player ||
          (killer?.options.player && killer !== victim)
        ) {
          this.startSlowMo();
        }
        this.changed();
      })
    );

    const player = game.getPlayableHedgehog();
    game.gameUI?.flash({
      actor: player,
      words: [
        { text: "hog wars.", style: { fontWeight: "bold", color: "red" } },
        "everyone vs everyone.",
        { text: "click", style: { fontWeight: "bold" } },
        ...(game.options.arena
          ? ["to fire. esc to pause"]
          : [
              "to fire, grab stuff off the page. type",
              { text: "hogwars", style: { color: "red" } },
              "again to call a ceasefire",
            ]),
      ],
      duration: 6000,
    });
  }

  // --- Queries (for weapons, projectiles, pickups, brains) ---

  /** Where the round is up to, as the `hogwars` event reports it. */
  get status(): HogWarsStatus {
    return { active: true, phase: this.phase, countdown: this.countdown };
  }

  /** How many bots there are: see HOG_WARS_DIFFICULTIES. Remembered. */
  get difficulty(): HogWarsDifficulty {
    return this.level;
  }

  /** Mid-fight too: extra bots poof, missing ones drop in. */
  setDifficulty(difficulty: HogWarsDifficulty): void {
    this.level = difficulty;
    this.game.stateManager?.setHogWarsDifficulty(difficulty);
    this.changed();
  }

  /** The mods running in this fight (on a page), for the HUD. */
  get mods(): readonly RunningMod[] {
    return this.modRunner?.mods ?? [];
  }

  /** A mod on or off, here and now (on a page), and from now on. */
  setMod(id: ModId, on: boolean): void {
    setModOn(id, on);
    this.modRunner?.start();
    this.changed();
  }

  get sound(): boolean {
    return !!this.sounds && !this.sounds.muted;
  }

  /** Sound effects on or off (on a page). Remembered. */
  setSound(on: boolean): void {
    if (!this.sounds) {
      return;
    }
    this.sounds.setMuted(!on);
    if (on) {
      // Nothing's downloaded until it's wanted.
      this.sounds.start();
    }
    this.game.stateManager?.setHogWarsSound(on);
    this.changed();
  }

  /** Whether `bot` goes after `other` (see HogWarsRules.foes). */
  isFoe(bot: HedgehogActor, other: HedgehogActor): boolean {
    return other !== bot && (this.rules.foes?.(bot, other) ?? true);
  }

  /** Past the countdown: weapons fire and the bots think. */
  get fighting(): boolean {
    return this.phase === "fighting";
  }

  get aliveCombatants(): HedgehogActor[] {
    return [...this.weapons.keys()].filter((hog) => !hog.isDead);
  }

  maxHealthOf(hog: HedgehogActor): number {
    return hog.isGiant ? GIANT.health : HEDGEHOG_MAX_HEALTH;
  }

  /** Up to full health, and no further. */
  heal(hog: HedgehogActor, amount: number): void {
    hog.health = Math.min(this.maxHealthOf(hog), hog.health + amount);
    this.changed();
  }

  /** What a hog holds when it has nothing better: what it spawns with. */
  defaultWeaponOf(hog: HedgehogActor): WeaponKind {
    return hog.isGiant ? GIANT.weapon : "gun";
  }

  /** Multiplies every weapon's cooldown. */
  cooldownScaleOf(hog: HedgehogActor): number {
    return hog.isGiant ? GIANT.cooldownScale : 1;
  }

  weaponOf(hog: HedgehogActor): Weapon | undefined {
    return this.weapons.get(hog);
  }

  platforms() {
    return solidPlatforms(this.game.elements);
  }

  /** How many bots are after each hog. */
  hunters(): Map<HedgehogActor, number> {
    const count = new Map<HedgehogActor, number>();
    this.brains.forEach(({ target }) => {
      if (target) {
        count.set(target, (count.get(target) ?? 0) + 1);
      }
    });
    return count;
  }

  nearestPickup(
    hog: HedgehogActor,
    accept: (pickup: Pickup) => boolean,
    within: number
  ): Pickup | undefined {
    let best: Pickup | undefined;
    let bestDistance = within;
    for (const pickup of this.pickups) {
      const distance = pickup.distanceTo(hog);
      if (accept(pickup) && distance < bestDistance) {
        best = pickup;
        bestDistance = distance;
      }
    }
    return best;
  }

  // --- Actions ---

  equip(hog: HedgehogActor, kind: WeaponKind): void {
    this.weapons.get(hog)?.destroy();
    const weapon = new Weapon(this, hog, kind);
    this.weapons.set(hog, weapon);
    hog.heldItem = weapon;
    this.changed();
  }

  spawnProjectile(
    owner: HedgehogActor,
    kind: WeaponKind,
    at: Vec,
    velocity: Vec
  ): void {
    const projectile =
      WEAPONS[kind].projectile === "grenade"
        ? new Grenade(this, owner, at, velocity)
        : new Shot(this, owner, kind, at, velocity);
    this.projectiles.add(projectile);
    this.game.elements.push(projectile);
    this.game.events.emit("fire", { owner, kind });
    if (WEAPONS[kind].projectile !== "grenade") {
      muzzleFlash(this, at);
    }
  }

  /** A direct hit: knock them back, then hurt them. */
  hit(victim: HedgehogActor, damage: number, source: HedgehogActor, push: Vec) {
    if (victim.isDead) {
      return;
    }
    const velocity = victim.rigidBody!.velocity;
    victim.stagger(120 + Math.hypot(push.x, push.y) * 25);
    victim.setVelocity({
      x: velocity.x + push.x,
      y: Math.min(velocity.y, velocity.y + push.y),
    });
    victim.receiveDamage(damage, source);
  }

  /** Splash: hurt and fling every hog in range, and knock the page about. */
  explode(at: Vec, kind: WeaponKind, owner: HedgehogActor): void {
    const { splashRadius: radius, damage, knockback } = WEAPONS[kind];
    for (const hog of this.aliveCombatants) {
      const distance = distanceToBounds(at, hog.rigidBody!);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - distance / radius;
      const center = hog.rigidBody!.position;
      const away = Math.hypot(center.x - at.x, center.y - at.y) || 1;
      const push = {
        x: ((center.x - at.x) / away) * knockback * falloff,
        // Always some lift: explosions throw you, they don't slide you.
        y: (Math.min(0, center.y - at.y) / away - 0.8) * knockback * falloff,
      };
      // Rocket jumping is allowed, at a discount.
      const scale = hog === owner ? 0.5 : 1;
      this.hit(hog, damage * (0.35 + 0.65 * falloff) * scale, owner, push);
    }

    for (const platform of this.platforms()) {
      const distance = distanceToBounds(at, platform.rigidBody);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - distance / radius;
      const side = Math.sign(platform.rigidBody.position.x - at.x) || 1;
      ShovedElement.shove(
        this.game,
        platform.ref,
        { x: side * (2 + 6 * falloff), y: -(4 + 8 * falloff) },
        side * 0.15 * falloff
      );
    }

    this.game.level?.carve(at, radius * CRATER);
    this.game.events.emit("explosion", { at, kind, owner });
    FlameActor.fireBurst(this.game, at);
    blast(this, at, radius);
  }

  /** Try to pick something up. False leaves it there (pizza when you're full). */
  collect(hog: HedgehogActor, pickup: Pickup): boolean {
    const at = pickup.position;
    if (pickup.kind === "pizza") {
      if (hog.health >= this.maxHealthOf(hog)) {
        return false;
      }
      this.heal(hog, PIZZA_HEALS);
      popText(this.game, at, "+pizza", 0x7ed957);
    } else {
      this.equip(hog, pickup.kind);
      popText(this.game, at, `+${pickup.kind}`, 0xf9bd2b);
    }
    this.game.events.emit("pickup", { hog, kind: pickup.kind });
    this.changed();
    return true;
  }

  // --- The HUD reads this (useSyncExternalStore) ---

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): HogWarsSnapshot => this.snapshot;

  changed(): void {
    this.dirty = true;
  }

  // --- Lifecycle ---

  update(ticker: UpdateTicker): void {
    this.updateSlowMo();
    this.updateBots();
    this.enlistNewcomers();
    if (this.fighting) {
      this.brains.forEach((brain) => brain.update(ticker));
    }
    this.aimPlayer();
    this.drawOverlay();
    if (this.dirty) {
      this.dirty = false;
      this.snapshot = this.buildSnapshot();
      this.listeners.forEach((listener) => listener());
    }
  }

  /**
   * End it. `words` is the announcement; with `keepBots` the bots stay on as
   * ordinary hogs (the hundy wants them) and come back from this, else they
   * wave goodbye.
   */
  stop({ words, keepBots }: HogWarsStopOptions = {}): HedgehogActor[] {
    if (this.stopped) {
      return [];
    }
    this.stopped = true;
    this.teardown.forEach((fn) => fn());
    this.sounds?.destroy();
    this.modRunner?.destroy();
    if (this.slowMo) {
      this.game.setSpeed(this.slowMo.from);
      this.slowMo = undefined;
    }

    for (const [hog, weapon] of this.weapons) {
      weapon.destroy();
      hog.heldItem = undefined;
      hog.onLethalDamage = undefined;
      if (this.bots.has(hog)) {
        continue;
      }
      hog.revive();
      hog.health = HEDGEHOG_MAX_HEALTH;
      hog.ai.enable(hog.options.ai_enabled ?? true);
    }
    const kept: HedgehogActor[] = [];
    for (const bot of this.bots) {
      if (keepBots && !bot.isDead) {
        bot.health = HEDGEHOG_MAX_HEALTH;
        kept.push(bot);
      } else {
        this.dismiss(bot);
      }
    }
    [...this.projectiles, ...this.pickups].forEach((el) =>
      this.game.removeElement(el)
    );
    this.weapons.clear();
    this.brains.forEach((brain) => brain.release());
    this.brains.clear();
    this.overlay.destroy();
    this.game.removeElement(this);
    const announcement = words ?? ["ceasefire. nobody tell HR."];
    if (announcement.length) {
      this.game.gameUI?.flash({
        actor: this.game.getPlayableHedgehog(),
        words: announcement,
      });
    }
    return kept;
  }

  // --- Internals ---

  private setPhase(phase: HogWarsStatus["phase"], countdown?: number): void {
    this.phase = phase;
    this.countdown = countdown;
    this.changed();
    this.game.events.emit("hogwars", this.status);
  }

  /** Anyone new on screen (bots, `chaos`, friends) joins in; the gone leave. */
  private enlistNewcomers(): void {
    const hogs = this.game.getAllHedgehogs();
    const present = new Set(hogs);
    for (const hog of this.weapons.keys()) {
      if (!present.has(hog)) {
        this.weapons.get(hog)!.destroy();
        this.weapons.delete(hog);
        this.brains.delete(hog);
        this.bots.delete(hog);
      }
    }
    for (const hog of hogs) {
      if (
        this.weapons.has(hog) ||
        hog.isDead ||
        hog.isLeaving ||
        !hog.rigidBody
      ) {
        continue;
      }
      hog.health = this.maxHealthOf(hog);
      hog.ai.enable(false);
      hog.onLethalDamage = (source) => this.knockOut(hog, source);
      this.equip(hog, this.defaultWeaponOf(hog));
      const name = hog.options.player ? "you" : this.nextName();
      this.names.set(hog, name);
      this.scoreboard.name(hog.options.id, name);
      if (!hog.options.controls_enabled) {
        this.brains.set(hog, new Brain(this, hog, SKILLS.normal));
      }
    }
  }

  private nextName(): string {
    const taken = new Set(this.names.values());
    return (
      BOT_NAMES.find((name) => !taken.has(name)) ??
      `hog #${this.names.size + 1}`
    );
  }

  /**
   * As many bots as the difficulty says: drop missing ones in, the whole lot
   * over the drop-in however many that is, and poof any extras.
   */
  private updateBots(): void {
    const target = this.rules.bots?.() ?? HOG_WARS_DIFFICULTIES[this.level];
    const now = this.game.clock.now;
    if (this.bots.size >= target) {
      // Don't bank spawns while full, or raising it drops them all at once.
      this.nextBotAt = Math.max(this.nextBotAt, now);
      [...this.bots].slice(target).forEach((bot) => this.dismiss(bot));
      return;
    }
    const every = (DROP_IN_MS - FIRST_BOT_MS) / target;
    while (this.bots.size < target && now >= this.nextBotAt) {
      this.spawnBot();
      this.nextBotAt += every;
    }
  }

  /** Send a bot off: out of the fight now, waving goodbye on its way out. */
  private dismiss(bot: HedgehogActor): void {
    this.bots.delete(bot);
    this.weapons.get(bot)?.destroy();
    this.weapons.delete(bot);
    this.brains.get(bot)?.release();
    this.brains.delete(bot);
    bot.heldItem = undefined;
    bot.onLethalDamage = undefined;
    if (bot.isDead) {
      // Mid-death or already a ghost: it's gone as far as anyone can tell.
      this.game.removeElement(bot);
    } else {
      bot.waveGoodbye();
    }
  }

  private spawnBot(): void {
    const bot = this.game.spawnHedgehog({
      id: uniqueId("hogwars-bot-"),
      controls_enabled: false,
      ai_enabled: false,
      skin: sample(BOT_SKINS),
      accessories: getRandomAccessoryCombo(),
      color: sample(HedgehogActorColorOptions),
    });
    if (Math.random() < GIANT_CHANCE) {
      bot.setScale(2);
    }
    this.bots.add(bot);
  }

  private knockOut(hog: HedgehogActor, killer?: HedgehogActor): void {
    const at = { ...hog.rigidBody!.position };
    popText(this.game, { x: at.x, y: at.y - 30 }, "KO", 0xff4040);
    const respawns = this.rules.respawns?.(hog) ?? true;
    if (hog.options.player) {
      const by = killer && killer !== hog ? this.names.get(killer) : "yourself";
      this.game.gameUI?.flash({
        actor: hog,
        words: [
          respawns
            ? `knocked out by ${by}. back in a sec...`
            : `knocked out by ${by}.`,
        ],
        duration: 3500 + RESPAWN_MS,
      });
    }
    this.lastAttacker.delete(hog);
    if (!respawns) {
      // Down for good. A bot leaves the fight now (so the next can drop in)
      // and its body is cleared once it's done dying.
      hog.knockOut(Infinity);
      if (this.bots.has(hog)) {
        this.bots.delete(hog);
        this.weapons.get(hog)?.destroy();
        this.weapons.delete(hog);
        this.brains.get(hog)?.release();
        this.brains.delete(hog);
        hog.heldItem = undefined;
        this.game.clock.after(BODY_CLEARED_MS, () =>
          this.game.removeElement(hog)
        );
      }
      this.changed();
      return;
    }
    hog.knockOut(RESPAWN_MS, () => {
      if (this.stopped) {
        return;
      }
      hog.health = this.maxHealthOf(hog);
      this.equip(hog, this.defaultWeaponOf(hog));
      this.changed();
    });
    this.changed();
  }

  /** A chain of knockouts keeps it going, from the speed before the first. */
  private startSlowMo(): void {
    const from = this.slowMo?.from ?? this.game.engine.timing.timeScale;
    if (from === 0) {
      return;
    }
    this.slowMo = { from, startedAt: performance.now() };
    this.game.setSpeed(from * SLOWMO_SPEED);
  }

  // Real time, not game time: game time is the thing being slowed.
  private updateSlowMo(): void {
    if (!this.slowMo) {
      return;
    }
    const { from, startedAt } = this.slowMo;
    // Somebody paused the game: don't fight them over the speed.
    if (this.game.engine.timing.timeScale === 0) {
      this.slowMo = undefined;
      return;
    }
    const t = (performance.now() - startedAt) / SLOWMO_MS;
    if (t >= 1) {
      this.slowMo = undefined;
      this.game.setSpeed(from);
      return;
    }
    const ease = Math.max(0, t * 2 - 1) ** 2;
    this.game.setSpeed(from * (SLOWMO_SPEED + (1 - SLOWMO_SPEED) * ease));
  }

  private spawnPickup(): void {
    if (this.pickups.size >= MAX_PICKUPS) {
      return;
    }
    const taken = new Set(
      [...this.pickups].map((pickup) => pickup.onPlatform).filter(Boolean)
    );
    // The page's platforms, or the arena's floating islands.
    const islands = this.game.elements.filter(
      (el): el is PickupSpot => el.rigidBody?.label === "FloatingPlatform"
    );
    const spots = [...this.platforms(), ...islands].filter((platform) => {
      const { min, max } = platform.rigidBody.bounds;
      return (
        !taken.has(platform) &&
        max.x - min.x >= 50 &&
        min.y > 60 &&
        min.y < window.innerHeight - 40
      );
    });

    const kind = weightedPick(PICKUP_WEIGHTS);
    let pickup: Pickup;
    if (spots.length && Math.random() < 0.75) {
      const platform = sample(spots)!;
      const width =
        platform.rigidBody.bounds.max.x - platform.rigidBody.bounds.min.x;
      pickup = new Pickup(
        this,
        kind,
        platform,
        width * (0.2 + Math.random() * 0.6)
      );
    } else {
      pickup = new Pickup(
        this,
        kind,
        undefined,
        window.innerWidth * (0.1 + Math.random() * 0.8)
      );
    }
    this.pickups.add(pickup);
    this.game.elements.push(pickup);
  }

  /**
   * Click (or hold) to fire at the cursor. The overlay takes pointer events
   * during a fight, so only clicks that land on the battlefield (the canvas)
   * count: the HUD and the dialog keep their buttons.
   */
  private listenToMouse(): () => void {
    const canvas = this.game.app.canvas;
    // Pixi owns the canvas cursor (it rewrites it on every move).
    const cursors = this.game.app.renderer.events.cursorStyles;
    const cursorBefore = cursors.default;
    let stopFiring: (() => void) | undefined;
    const fire = () => {
      const player = this.game.getPlayableHedgehog();
      if (player && !player.isDead) {
        player.fireAbilities();
      }
    };
    const onMove = (e: PointerEvent) => {
      this.mouse = { x: e.clientX, y: e.clientY };
    };
    const onDown = (e: PointerEvent) => {
      onMove(e);
      if (e.button !== 0 || e.composedPath()[0] !== canvas) {
        return;
      }
      e.preventDefault();
      stopFiring?.();
      fire();
      // Game time, like the `f` key: holding through a pause queues nothing.
      stopFiring = this.game.clock.every(100, fire);
    };
    const onUp = () => {
      stopFiring?.();
      stopFiring = undefined;
    };

    cursors.default = "crosshair";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("blur", onUp);
    return () => {
      onUp();
      cursors.default = cursorBefore;
      canvas.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
    };
  }

  /** The player aims at the mouse and always faces it. */
  private aimPlayer(): void {
    const player = this.game.getPlayableHedgehog();
    const weapon = player && this.weapons.get(player);
    if (!player || !weapon || player.isDead || !this.mouse) {
      return;
    }
    const x = player.rigidBody!.position.x;
    player.setDirection(this.mouse.x < x ? "left" : "right");
    weapon.aim = { ...this.mouse };
  }

  /** Health bars over every fighter. */
  private drawOverlay(): void {
    const g = this.overlay;
    const stage = this.game.app.stage;
    if (stage.children[stage.children.length - 1] !== g) {
      stage.addChild(g);
    }
    g.clear();
    for (const hog of this.aliveCombatants) {
      if (!hog.sprite?.visible) {
        continue;
      }
      const { min, max } = hog.rigidBody!.bounds;
      const width = 30;
      const x = (min.x + max.x) / 2 - width / 2;
      // Above the art, not the hitbox: a giant's art reaches higher than its body.
      const y = min.y - 14 * Math.abs(hog.sprite.scale.y);
      const health = Math.max(0, hog.health / this.maxHealthOf(hog));
      const color =
        health > 0.6 ? 0x7ed957 : health > 0.3 ? 0xf9bd2b : 0xff4040;
      g.rect(x - 1, y - 1, width + 2, 6).fill({ color: 0x000000, alpha: 0.6 });
      g.rect(x, y, width * health, 4).fill(color);
      if (hog.options.player) {
        g.rect(x - 1, y - 1, width + 2, 6).stroke({
          width: 1,
          color: 0xffffff,
        });
      }
    }
  }

  private flashHit(hog: HedgehogActor): void {
    const sprite = hog.sprite;
    if (!sprite) {
      return;
    }
    sprite.tint = 0xff7070;
    this.game.clock.after(90, () => {
      if (!sprite.destroyed) {
        sprite.tint = 0xffffff;
      }
    });
  }

  private buildSnapshot(): HogWarsSnapshot {
    const player = this.game.getPlayableHedgehog();
    const weapon = player ? this.weapons.get(player) : undefined;
    const { you, them } = this.scoreboard.tally(player?.options.id ?? "");
    return {
      you,
      them,
      leaderboard: this.scoreboard.leaderboard(3),
      health: Math.max(0, Math.round(player?.health ?? 0)),
      maxHealth: player ? this.maxHealthOf(player) : HEDGEHOG_MAX_HEALTH,
      weapon: weapon?.kind ?? null,
      ammo: weapon && Number.isFinite(weapon.ammo) ? weapon.ammo : null,
      knockedOut: !!player?.isDead,
      difficulty: this.level,
      sound: this.sound,
      phase: this.phase,
      countdown: this.countdown,
    };
  }
}

function weightedPick<T>(options: [T, number][]): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll <= 0) {
      return value;
    }
  }
  return options[options.length - 1][0];
}
