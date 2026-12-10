import { Container, Graphics } from "pixi.js";
import { Terrain } from "../../items/Terrain";
import { Particles } from "./Particles";
import { Puddles } from "./Puddles";
import { GRAIN_COLORS, LEAF_COLORS, SPROUT_COLOR } from "./palette";

const SLOT_SPACING = 30; // px between places a plant can grow
const MAX_CROPS = 28;
const RIPE = 3; // growth stage at which a plant can be harvested
const GROWTH_RATE = 0.17; // stages per second in soaked soil
const SPROUT_CHANCE = 0.012; // per slot, per check, in soaked soil
const PLOUGHED_BONUS = 8; // craters are ploughed soil: plants love them
const MAX_SLOPE = 12; // px across neighbouring columns
const UNIT = 3; // size of one plant "pixel"

type Crop = {
  slot: number;
  column: number;
  soil: number; // terrain height when planted. A crater here uproots the plant
  growth: number;
  stage: number;
  view: Graphics;
  phase: number;
  pop: number;
};

/**
 * Rice that sprouts on rain-soaked soil, quickest in craters.
 * Ripe plants can be harvested by walking through them.
 */
export class Crops {
  container = new Container();
  private crops: Crop[] = [];
  private original: number[] = [];
  private sproutTimer = 0;
  private time = 0;

  constructor(
    private terrain: Terrain,
    private puddles: Puddles,
    private particles: Particles,
  ) {
    // Remember the untouched ground so we can tell where craters are later
    const columns = Math.ceil((window.innerWidth * 3) / terrain.segmentWidth);
    for (let i = 0; i < columns; i++) {
      this.original.push(terrain.heightAt(i));
    }
  }

  /**
   * @param harvester where the player's feet are, if there is a player
   * @returns how many ripe plants were harvested this frame
   */
  update(
    dt: number,
    wind: number,
    harvester?: { x: number; y: number },
  ): number {
    this.time += dt;
    this.sproutTimer += dt;
    if (this.sproutTimer > 0.5) {
      this.sproutTimer = 0;
      this.sprout();
    }

    const segment = this.terrain.segmentWidth;
    let harvested = 0;

    for (let i = this.crops.length - 1; i >= 0; i--) {
      const crop = this.crops[i];
      const x = crop.column * segment;
      const y = window.innerHeight - crop.soil;

      if (Math.abs(this.terrain.heightAt(crop.column) - crop.soil) > 2) {
        // The ground under it was blown away
        this.burst(x, y, LEAF_COLORS[1], 5);
        this.remove(i);
        continue;
      }

      const moisture = this.puddles.moistureAt(x);
      if (crop.growth < RIPE && moisture > 0.2) {
        const bonus = this.isPloughed(crop.column) ? 1.5 : 1;
        crop.growth = Math.min(
          RIPE,
          crop.growth + GROWTH_RATE * moisture * bonus * dt,
        );
        const stage = Math.floor(crop.growth);
        if (stage !== crop.stage) {
          crop.stage = stage;
          crop.pop = 1;
          this.drawCrop(crop);
        }
      }

      if (
        crop.stage >= RIPE &&
        harvester &&
        Math.abs(harvester.x - x) < 16 &&
        Math.abs(harvester.y - y) < 34
      ) {
        this.burst(x, y - 24, GRAIN_COLORS[0], 8);
        this.remove(i);
        harvested++;
        continue;
      }

      // Sway from the base, lean with the wind, and "pop" on each new stage
      crop.pop = Math.max(0, crop.pop - dt * 4);
      crop.view.position.set(x, y);
      crop.view.skew.x =
        Math.sin(this.time * 2.2 + crop.phase) * 0.07 - wind * 0.25;
      crop.view.scale.set(1 + crop.pop * 0.25, 1 + crop.pop * 0.5);
    }

    return harvested;
  }

  private sprout(): void {
    if (this.crops.length >= MAX_CROPS) {
      return;
    }
    const segment = this.terrain.segmentWidth;
    const step = Math.max(1, Math.round(SLOT_SPACING / segment));
    const slots = Math.floor(window.innerWidth / (step * segment));

    for (let slot = 1; slot < slots; slot++) {
      if (this.crops.some((crop) => crop.slot === slot)) {
        continue;
      }
      const column = slot * step;
      const x = column * segment;
      const slope = Math.abs(
        this.terrain.heightAt(column + 1) - this.terrain.heightAt(column - 1),
      );
      if (slope > MAX_SLOPE || this.puddles.moistureAt(x) < 0.6) {
        continue;
      }
      const chance =
        SPROUT_CHANCE * (this.isPloughed(column) ? PLOUGHED_BONUS : 1);
      if (Math.random() > chance) {
        continue;
      }

      const crop: Crop = {
        slot,
        column,
        soil: this.terrain.heightAt(column),
        growth: 0,
        stage: 0,
        view: new Graphics(),
        phase: Math.random() * Math.PI * 2,
        pop: 1,
      };
      this.drawCrop(crop);
      this.container.addChild(crop.view);
      this.crops.push(crop);

      if (this.crops.length >= MAX_CROPS) {
        return;
      }
    }
  }

  private isPloughed(column: number): boolean {
    const original = this.original[column];
    return (
      original !== undefined && this.terrain.heightAt(column) < original - 3
    );
  }

  /** Pixel-art rice, drawn from the base upwards. One unit is one "pixel". */
  private drawCrop(crop: Crop): void {
    const g = crop.view;
    const cell = (x: number, y: number, height = 1) =>
      g.rect(x * UNIT - UNIT / 2, -(y + height) * UNIT, UNIT, height * UNIT);
    // The same shape on both sides of the stem
    const pair = (x: number, y: number, height = 1) => {
      cell(x, y, height);
      cell(-x, y, height);
    };

    g.clear();

    if (crop.stage === 0) {
      cell(0, 0, 2);
      pair(1, 2);
      g.fill(SPROUT_COLOR);
      return;
    }

    if (crop.stage === 1) {
      cell(0, 0, 5);
      pair(1, 0, 2);
      pair(2, 2, 2);
      g.fill(SPROUT_COLOR);
      return;
    }

    // Three stalks fanning out from one clump, with short leaves between them
    cell(0, 0, 9);
    pair(1, 0, 4);
    pair(2, 4, 3);
    pair(3, 7, 2);
    g.fill(LEAF_COLORS[2]);
    pair(1, 4, 2);
    g.fill(crop.stage >= RIPE ? LEAF_COLORS[0] : LEAF_COLORS[1]);

    if (crop.stage >= RIPE) {
      // Ears of grain: one upright, two heavy enough to droop
      cell(0, 9);
      cell(0, 11);
      pair(1, 10);
      pair(4, 9);
      pair(6, 8);
      g.fill(GRAIN_COLORS[0]);
      cell(0, 10);
      pair(5, 9);
      pair(6, 7);
      g.fill(GRAIN_COLORS[1]);
    }
  }

  private burst(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 10,
        y,
        vx: (Math.random() - 0.5) * 160,
        vy: -120 - Math.random() * 120,
        life: 0.5 + Math.random() * 0.2,
        color,
        size: 3,
        gravity: 700,
      });
    }
  }

  private remove(index: number): void {
    const [crop] = this.crops.splice(index, 1);
    this.container.removeChild(crop.view);
    crop.view.destroy();
  }

  destroy(): void {
    this.crops = [];
    this.container.destroy({ children: true });
  }
}
