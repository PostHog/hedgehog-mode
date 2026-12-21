import { Container, Sprite } from "pixi.js";
import { createElement } from "react";
import { HedgehogActor } from "../../actors/Hedgehog";
import { FloatingPlatform } from "../../arena/platforms";
import { COLUMN } from "../../arena/terrain";
import { FlameActor } from "../../items/Flame";
import { SyncedPlatform, solidPlatforms } from "../../items/SyncedPlatform";
import type { HedgehogModeInterface, UpdateTicker } from "../../types";
import type { ModContext, RunningMod } from "..";
import { Crops } from "./Crops";
import { Forecast } from "./Forecast";
import { Lightning } from "./Lightning";
import { Particles } from "./Particles";
import { Puddles } from "./Puddles";
import { Rain, RainBlocker } from "./Rain";
import { Sky } from "./Sky";
import { MonsoonSound } from "./sound";
import { mixColor, RAIN_COLOR, STEAM_COLOR, STORM_WORLD_TINT } from "./palette";

export type MonsoonPhase = "clear" | "drizzle" | "downpour" | "clearing";

export type MonsoonForecast = {
  phase: MonsoonPhase;
  secondsLeft: number;
};

/**
 * The ground, as Puddles and Crops read it: columns, and how high each one
 * stands off the bottom of the screen.
 */
export type Ground = {
  segmentWidth: number;
  heightAt: (column: number) => number;
};

const PHASES: Record<
  MonsoonPhase,
  { next: MonsoonPhase; seconds: [number, number]; rain: number; sky: number }
> = {
  clear: { next: "drizzle", seconds: [22, 30], rain: 0, sky: 0 },
  drizzle: { next: "downpour", seconds: [10, 10], rain: 0.35, sky: 0.6 },
  downpour: { next: "clearing", seconds: [20, 24], rain: 1, sky: 1 },
  clearing: { next: "clear", seconds: [9, 9], rain: 0, sky: 0.15 },
};

const FIRST_CLEAR = 10; // s before the first monsoon, so it shows up early
const GRASS_CAP = 10; // px of grass drawn above a floating platform's body

/** The arena's floating islands, or a page's elements. */
type Platform = FloatingPlatform | SyncedPlatform;
const topOf = (platform: Platform) =>
  platform.rigidBody.bounds.min.y -
  (platform instanceof FloatingPlatform ? GRASS_CAP : 0);

const WADE_DEPTH = 5; // px of water before a hedgehog is slowed
const WADE_SPEED = 0.6;
const STUCK_TIME = 0.3; // s of wading on the spot before a hedgehog hops free
const STUCK_DISTANCE = 4; // px. Less progress than this in STUCK_TIME counts as stuck
const HOP_SPEED = 6;
const DOUSE_TIME = 1.2; // s of heavy rain it takes to put out a burning hedgehog

const STRIKE_EVERY: [number, number] = [4.5, 8.5]; // s between lightning strikes
const STRIKE_RADIUS = 60; // px around a strike that gets shocked
const STRIKE_CRATER = 20;
const STRIKE_DAMAGE_PLAYER = 30;
const STRIKE_DAMAGE_ENEMY = 50;

const HARVEST_HEALTH = 10; // one slice of pizza
const SHOCK_KNOCKBACK = { x: 6, y: -4 };
const SHOCK_STAGGER_MS = 300;

const between = ([min, max]: [number, number]) =>
  min + Math.random() * (max - min);

/** Frame-rate independent easing of a value towards a target */
const approach = (value: number, target: number, dt: number, seconds: number) =>
  value + (target - value) * (1 - Math.exp(-dt / seconds));

/**
 * Monsoon mod: a weather cycle for Hogwars.
 *
 * Clear skies build to drizzle and then a downpour. Rain runs downhill into
 * puddles that slow hedgehogs down, puts out fires, and soaks the soil so
 * rice sprouts (fastest in craters). Lightning hunts for high ground.
 * Walking through ripe rice wins back a slice of pizza.
 */
export class Monsoon implements RunningMod {
  isInteractive = false;

  cheats = {
    monsoon: () => this.summon(),
    sunny: () => this.clearSkies(),
  };
  hud = () => createElement(Forecast, { monsoon: this });

  phase: MonsoonPhase = "clear";
  /** 0 (dry) to 1 (downpour) */
  intensity = 0;

  private phaseLeft = FIRST_CLEAR;
  private storm = 0;
  private wind = 0;
  private windBase = 0.4;
  private rainbow = 0;
  private storms = 0;
  private time = 0;
  private strikeTimer = 0;
  private shake = 0;

  private back = new Container();
  private front = new Container();
  private sky = new Sky();
  private particles = new Particles();
  private rain = new Rain(this.particles);
  private lightning = new Lightning();
  private sound: MonsoonSound;
  private puddles: Puddles;
  private crops: Crops;

  private platforms: Platform[] = [];
  private hedgehogs: HedgehogActor[] = [];
  private soaked = new WeakMap<HedgehogActor, number>();
  private stuck = new WeakMap<HedgehogActor, { from: number; time: number }>();
  private wading = new WeakSet<HedgehogActor>();
  private floaters: { sprite: Sprite; age: number }[] = [];

  private game: HedgehogModeInterface;

  constructor(private ctx: ModContext) {
    this.game = ctx.game;
    this.sound = new MonsoonSound(ctx.audio);
    const ground: Ground = {
      segmentWidth: COLUMN,
      heightAt: (column) =>
        window.innerHeight - ctx.level.groundY(column * COLUMN),
    };
    this.puddles = new Puddles(ground);
    this.crops = new Crops(ground, this.puddles, this.particles);

    // Sky and crops behind the world (the grass hides the crops' roots),
    // weather in front of it.
    this.back.addChild(this.sky.container, this.crops.container);
    this.front.addChild(
      this.puddles.container,
      this.particles.container,
      this.rain.container,
      this.lightning.container
    );
    ctx.back.addChild(this.back);
    ctx.front.addChild(this.front);
  }

  get forecast(): MonsoonForecast {
    return { phase: this.phase, secondsLeft: Math.ceil(this.phaseLeft) };
  }

  /** Skip straight to the downpour */
  summon(): void {
    this.enter("downpour");
    this.intensity = Math.max(this.intensity, 0.5);
    this.storm = Math.max(this.storm, 0.7);
  }

  /** Send the clouds away */
  clearSkies(): void {
    if (this.phase !== "clear") {
      this.enter("clearing");
    }
  }

  update(ticker: UpdateTicker): void {
    const dt = Math.min(ticker.deltaMS, 50) / 1000;
    if (dt <= 0) {
      // Paused
      this.sound.setRain(0);
      return;
    }
    this.time += dt;

    this.updateWeather(dt);
    this.findActors();

    const raining = this.intensity > 0.02 ? this.intensity : 0;
    const groundY = (x: number) => this.puddles.surfaceY(x);
    const sheltered = (x: number) => this.isSheltered(x);

    this.sky.update(dt, this.storm, this.wind, this.rainbow);
    this.puddles.update(dt, raining, sheltered);
    this.rain.update(dt, raining, this.wind, groundY, this.blockers(), (x) =>
      this.puddles.ripple(x)
    );
    this.updateHedgehogs(dt);
    this.updateFlames(dt);
    this.updateCrops(dt);
    this.updateLightning(dt);
    this.particles.update(dt);
    this.updateFloaters(dt);
    this.updateCamera(dt);
    this.sound.setRain(raining);
  }

  private enter(phase: MonsoonPhase): void {
    this.phase = phase;
    this.phaseLeft = between(PHASES[phase].seconds);

    if (phase === "drizzle") {
      // Each storm picks its own wind
      this.windBase = (Math.random() < 0.5 ? -1 : 1) * between([0.25, 0.55]);
    }
    if (phase === "downpour") {
      this.strikeTimer = 3;
    }
    if (phase === "clearing") {
      this.storms++;
    }
  }

  private updateWeather(dt: number): void {
    this.phaseLeft -= dt;
    if (this.phaseLeft <= 0) {
      this.enter(PHASES[this.phase].next);
    }

    const phase = PHASES[this.phase];
    // Clouds gather a few seconds before the first drops
    const gathering = this.phase === "clear" && this.phaseLeft < 5;

    this.intensity = approach(
      this.intensity,
      phase.rain,
      dt,
      phase.rain > this.intensity ? 3.5 : 2.5
    );
    this.storm = approach(this.storm, gathering ? 0.3 : phase.sky, dt, 3);

    const gust = Math.sin(this.time * 0.7) * 0.1;
    const windTarget = this.windBase * (0.25 + this.intensity * 0.75) + gust;
    this.wind = approach(this.wind, windTarget * this.storm, dt, 2);

    const afterStorm =
      this.storms > 0 &&
      (this.phase === "clearing" ||
        (this.phase === "clear" && !gathering && this.intensity < 0.05));
    this.rainbow = approach(this.rainbow, afterStorm ? 1 : 0, dt, 2.5);

    const tint = mixColor(0xffffff, STORM_WORLD_TINT, this.storm);
    this.ctx.tintWorld(tint);
    this.crops.container.tint = tint;
  }

  private findActors(): void {
    this.platforms = [
      ...this.ctx.find(FloatingPlatform),
      ...solidPlatforms(this.game.elements),
    ];
    this.hedgehogs = this.game
      .getAllHedgehogs()
      .filter((hedgehog) => hedgehog.rigidBody);
  }

  private isSheltered(x: number): boolean {
    return this.platforms.some(
      ({ rigidBody }) =>
        x >= rigidBody.bounds.min.x && x <= rigidBody.bounds.max.x
    );
  }

  private blockers(): RainBlocker[] {
    const blockers: RainBlocker[] = [];
    for (const platform of this.platforms) {
      const { bounds } = platform.rigidBody;
      blockers.push({
        minX: bounds.min.x,
        maxX: bounds.max.x,
        top: topOf(platform),
        bottom: bounds.max.y,
      });
    }
    for (const hedgehog of this.hedgehogs) {
      const { min, max } = hedgehog.rigidBody!.bounds;
      blockers.push({ minX: min.x, maxX: max.x, top: min.y, bottom: max.y });
    }
    return blockers;
  }

  /* ------------------------------------------------------------------ */
  /*  Hedgehogs: wading, and fire that will not stay lit                 */

  private updateHedgehogs(dt: number): void {
    for (const hedgehog of this.hedgehogs) {
      const body = hedgehog.rigidBody!;
      const x = body.position.x;
      const feet = body.bounds.max.y;
      const surface = this.puddles.surfaceY(x);
      const wading = this.puddles.depthAt(x) > WADE_DEPTH && feet > surface + 2;
      const inRain = this.intensity > 0.25 && !this.isSheltered(x);

      hedgehog.speedModifier = wading ? WADE_SPEED : 1;

      if (wading) {
        if (!this.wading.has(hedgehog) && body.velocity.y > 2) {
          this.splash(x, surface, 10, 220);
        } else if (Math.abs(body.velocity.x) > 0.5 && Math.random() < dt * 14) {
          this.splash(x, surface, 2, 110);
        }
        this.wading.add(hedgehog);
        this.hopIfStuck(hedgehog, dt);
      } else {
        this.wading.delete(hedgehog);
        this.stuck.delete(hedgehog);
      }

      if (!hedgehog.isOnFire) {
        this.soaked.delete(hedgehog);
        continue;
      }
      // Standing water puts a fire out at once. Rain needs a moment.
      const soaked =
        (this.soaked.get(hedgehog) ?? 0) +
        (wading ? DOUSE_TIME : inRain ? dt * this.intensity : 0);
      if (soaked >= DOUSE_TIME) {
        hedgehog.extinguish();
        this.steam(x, body.position.y, 8);
        this.soaked.delete(hedgehog);
      } else {
        this.soaked.set(hedgehog, soaked);
      }
    }
  }

  /**
   * A slowed hedgehog cannot push its way up the bank of a flooded crater.
   * If it is walking but getting nowhere, it hops out instead of being trapped.
   */
  private hopIfStuck(hedgehog: HedgehogActor, dt: number): void {
    const body = hedgehog.rigidBody!;
    const x = body.position.x;
    const progress = this.stuck.get(hedgehog);

    if (hedgehog.walkSpeed === 0 || !progress) {
      this.stuck.set(hedgehog, { from: x, time: 0 });
      return;
    }
    progress.time += dt;
    if (progress.time < STUCK_TIME) {
      return;
    }
    if (Math.abs(x - progress.from) < STUCK_DISTANCE) {
      hedgehog.setVelocity({ x: body.velocity.x, y: -HOP_SPEED });
      this.splash(x, this.puddles.surfaceY(x), 6, 160);
    }
    this.stuck.set(hedgehog, { from: x, time: 0 });
  }

  private updateFlames(dt: number): void {
    for (const flame of this.ctx.find(FlameActor)) {
      if (!flame.rigidBody) {
        continue;
      }
      const { x, y } = flame.rigidBody.position;
      const underwater =
        this.puddles.depthAt(x) > 2 && y > this.puddles.surfaceY(x) - 6;
      const rainedOn =
        this.intensity > 0.25 &&
        !this.isSheltered(x) &&
        Math.random() < dt * this.intensity * 2.5;

      if (underwater || rainedOn) {
        this.steam(x, y, 2);
        this.game.removeElement(flame);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Crops: harvest ripe rice for pizza                                 */

  private updateCrops(dt: number): void {
    const player = this.game.getPlayableHedgehog();
    const body = player?.rigidBody;
    const harvested = this.crops.update(
      dt,
      this.wind,
      body ? { x: body.position.x, y: body.bounds.max.y } : undefined
    );

    if (!harvested || !player || !body) {
      return;
    }
    this.game.hogwars?.heal(player, HARVEST_HEALTH * harvested);
    // A slice of pizza, as far as anyone's concerned (it makes the noise).
    this.game.events.emit("pickup", { hog: player, kind: "pizza" });

    // A pizza floats up, so it is clear what the rice was worth
    const sprite = new Sprite(
      this.game.spritesManager.getSpriteFrames("pizza/tile000.png")
    );
    sprite.anchor.set(0.5);
    sprite.scale.set(0.35);
    sprite.position.set(body.position.x, body.bounds.min.y - 10);
    this.front.addChild(sprite);
    this.floaters.push({ sprite, age: 0 });
  }

  private updateFloaters(dt: number): void {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const floater = this.floaters[i];
      floater.age += dt;
      floater.sprite.y -= 40 * dt;
      floater.sprite.alpha = Math.min(1, 2 * (1 - floater.age));
      if (floater.age >= 1) {
        floater.sprite.destroy();
        this.floaters.splice(i, 1);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Lightning                                                          */

  private updateLightning(dt: number): void {
    this.lightning.update(dt);

    if (this.phase !== "downpour" || this.intensity < 0.7) {
      return;
    }
    this.strikeTimer -= dt;
    if (this.strikeTimer > 0 || this.lightning.busy) {
      return;
    }
    this.strikeTimer = between(STRIKE_EVERY);

    // Lightning likes high ground: of a few random spots, take the highest
    const width = window.innerWidth;
    let x = 0;
    let highest = Infinity;
    for (let i = 0; i < 3; i++) {
      const candidate = 40 + Math.random() * (width - 80);
      const { y } = this.strikeTarget(candidate);
      if (y < highest) {
        highest = y;
        x = candidate;
      }
    }

    this.lightning.start(
      x,
      (at) => this.strikeTarget(at),
      (point) => this.onStrike(point)
    );
  }

  /** The first thing a bolt coming down at x would hit */
  private strikeTarget(x: number): {
    x: number;
    y: number;
    hit?: Platform | HedgehogActor;
  } {
    let y = this.puddles.surfaceY(x);
    let hit: Platform | HedgehogActor | undefined;

    for (const platform of this.platforms) {
      const { min, max } = platform.rigidBody.bounds;
      const top = topOf(platform);
      if (x >= min.x && x <= max.x && top < y) {
        y = top;
        hit = platform;
      }
    }
    for (const hedgehog of this.hedgehogs) {
      const body = hedgehog.rigidBody!;
      if (
        hedgehog.health > 0 &&
        Math.abs(body.position.x - x) < 24 &&
        body.bounds.min.y < y
      ) {
        y = body.bounds.min.y;
        hit = hedgehog;
      }
    }
    return { x, y, hit };
  }

  private onStrike(point: { x: number; y: number }): void {
    const { hit } = this.strikeTarget(point.x);
    // Water carries the shock to everyone standing in the same puddle
    const pool =
      !hit && this.puddles.depthAt(point.x) > 3
        ? this.puddles.poolAt(point.x)
        : undefined;

    this.sound.thunder();
    this.shake = 1;

    if (pool) {
      this.splash(point.x, point.y, 16, 260);
      this.steam(point.x, point.y, 6);
    } else if (!(hit instanceof HedgehogActor)) {
      // A small crater. On a floating platform, that's the platform gone (a
      // page's ground and elements don't dig).
      this.ctx.level.carve(point, STRIKE_CRATER);
      FlameActor.fireBurst(this.game, point);
    }

    for (const hedgehog of this.hedgehogs) {
      const { x, y } = hedgehog.rigidBody!.position;
      const near = Math.hypot(x - point.x, y - point.y) < STRIKE_RADIUS;
      const inPool =
        pool && this.wading.has(hedgehog) && x >= pool.minX && x <= pool.maxX;

      if (hedgehog.health > 0 && (hedgehog === hit || near || inPool)) {
        // Nobody to blame: it's the weather.
        hedgehog.receiveDamage(
          hedgehog.options.player ? STRIKE_DAMAGE_PLAYER : STRIKE_DAMAGE_ENEMY
        );
        if (hedgehog.health > 0) {
          const away = x < point.x ? -1 : 1;
          hedgehog.setVelocity({
            x: away * SHOCK_KNOCKBACK.x,
            y: SHOCK_KNOCKBACK.y,
          });
          hedgehog.stagger(SHOCK_STAGGER_MS);
          hedgehog.setOnFire(2);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Effects                                                            */

  private updateCamera(dt: number): void {
    // A short downward jolt on thunder. Down only, so no gap opens under the terrain
    this.shake = Math.max(0, this.shake - dt * 3);
    const offset =
      this.shake > 0 ? Math.round(Math.random() * 4 * this.shake) : 0;
    this.game.app.stage.y = offset;
    // The sky stays put.
    this.back.y = -offset;
  }

  private splash(x: number, y: number, count: number, power: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 16,
        y,
        vx: (Math.random() - 0.5) * power,
        vy: -power * (0.4 + Math.random() * 0.6),
        life: 0.35 + Math.random() * 0.2,
        color: RAIN_COLOR,
        size: 3,
        alpha: 0.85,
      });
    }
  }

  private steam(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 30 + this.wind * 40,
        vy: -30 - Math.random() * 40,
        life: 0.6 + Math.random() * 0.4,
        color: STEAM_COLOR,
        size: 3 + Math.round(Math.random() * 2),
        gravity: -40,
        alpha: 0.55,
      });
    }
  }

  beforeUnload(): void {
    this.ctx.tintWorld(0xffffff);
    this.game.app.stage.y = 0;

    for (const hedgehog of this.game.getAllHedgehogs()) {
      hedgehog.speedModifier = 1;
    }

    this.floaters.forEach(({ sprite }) => sprite.destroy());
    this.floaters = [];
    this.sound.destroy();
    this.sky.destroy();
    this.rain.destroy();
    this.particles.destroy();
    this.lightning.destroy();
    this.puddles.destroy();
    this.crops.destroy();
    this.back.destroy();
    this.front.destroy();
  }
}
