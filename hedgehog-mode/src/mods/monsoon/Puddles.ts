import { Container, Sprite, Texture } from "pixi.js";
import { Terrain } from "../../items/Terrain";
import { WATER_COLOR, WATER_HIGHLIGHT } from "./palette";

const RAIN_FILL = 1.1; // px of water per second, per column, in a full downpour
const FLOW = 0.25; // share of a level difference that moves per step (≤ 0.5 is stable)
const FLOW_STEPS = 4; // flow steps per frame
const SEEP_BASE = 0.1; // px / s lost into the soil
const SEEP_DEPTH = 0.015; // extra share of depth lost per second
const MAX_DEPTH = 26; // deeper water drains away fast, so hedgehogs never go under
const VISIBLE_DEPTH = 0.75; // thinner films are just "wet soil"
const DRY_TIME = 45; // seconds for soaked soil to dry out

type Ripple = { x: number; age: number };

/**
 * Rain water that runs downhill and pools in valleys and craters.
 *
 * It is a 1-D height field on the same columns as the terrain heightmap:
 * each step, water moves between neighbouring columns towards the lower
 * surface. Reading the terrain every frame means fresh craters fill up too.
 */
export class Puddles {
  container = new Container();
  private bodyLayer = new Container();
  private glintLayer = new Container();
  private bodies: Sprite[] = [];
  private glints: Sprite[] = [];
  private depth: number[] = [];
  private flow: number[] = [];
  private moisture: number[] = [];
  private ripples: Ripple[] = [];
  private time = 0;

  constructor(private terrain: Terrain) {
    this.container.addChild(this.bodyLayer, this.glintLayer);
    this.resize();
  }

  private get columns(): number {
    return Math.ceil(window.innerWidth / this.terrain.segmentWidth) + 1;
  }

  private resize(): void {
    const columns = this.columns;
    while (this.depth.length < columns) {
      this.depth.push(0);
      this.flow.push(0);
      this.moisture.push(0);
    }
    this.depth.length = columns;
    this.flow.length = columns;
    this.moisture.length = columns;
  }

  private columnAt(x: number): number {
    const column = Math.round(x / this.terrain.segmentWidth);
    return Math.max(0, Math.min(this.depth.length - 1, column));
  }

  depthAt(x: number): number {
    return this.depth[this.columnAt(x)];
  }

  /** 0 (dry soil) to 1 (soaked) */
  moistureAt(x: number): number {
    return this.moisture[this.columnAt(x)];
  }

  /** y of whatever a raindrop would hit at x: the water surface, or the soil */
  surfaceY(x: number): number {
    const column = this.columnAt(x);
    return (
      window.innerHeight - this.terrain.heightAt(column) - this.depth[column]
    );
  }

  /** Left and right edge of the puddle at x, or undefined if it is dry there */
  poolAt(x: number): { minX: number; maxX: number } | undefined {
    const column = this.columnAt(x);
    if (this.depth[column] < VISIBLE_DEPTH) {
      return undefined;
    }
    let left = column;
    let right = column;
    while (left > 0 && this.depth[left - 1] >= VISIBLE_DEPTH) left--;
    while (
      right < this.depth.length - 1 &&
      this.depth[right + 1] >= VISIBLE_DEPTH
    )
      right++;
    const segment = this.terrain.segmentWidth;
    return { minX: left * segment, maxX: right * segment };
  }

  ripple(x: number): void {
    if (this.ripples.length < 40 && this.depthAt(x) > 2) {
      this.ripples.push({ x, age: 0 });
    }
  }

  /**
   * @param rain      0 to 1, how hard it is raining
   * @param sheltered true if something (a platform) keeps the rain off x
   */
  update(dt: number, rain: number, sheltered: (x: number) => boolean): void {
    this.resize();
    this.time += dt;

    const depth = this.depth;
    const columns = depth.length;
    const segment = this.terrain.segmentWidth;
    const fill = RAIN_FILL * Math.pow(rain, 1.5) * dt;

    for (let i = 0; i < columns; i++) {
      const wet = rain > 0.05 && !sheltered(i * segment);
      if (wet) {
        depth[i] += fill;
      }

      // Soil soaks up rain and standing water, and dries slowly in the sun
      if (depth[i] > 1 || wet) {
        const soak = depth[i] > 1 ? 0.5 : 0.3 * rain;
        this.moisture[i] = Math.min(1, this.moisture[i] + soak * dt);
      } else {
        this.moisture[i] = Math.max(0, this.moisture[i] - dt / DRY_TIME);
      }
    }

    for (let step = 0; step < FLOW_STEPS; step++) {
      for (let i = 0; i < columns - 1; i++) {
        const here = this.terrain.heightAt(i) + depth[i];
        const there = this.terrain.heightAt(i + 1) + depth[i + 1];
        const wanted = (here - there) * FLOW;
        // A column can give away at most half its water to each side
        this.flow[i] =
          wanted > 0
            ? Math.min(wanted, depth[i] * 0.5)
            : Math.max(wanted, -depth[i + 1] * 0.5);
      }
      for (let i = 0; i < columns - 1; i++) {
        depth[i] -= this.flow[i];
        depth[i + 1] += this.flow[i];
      }
      // Water that reaches the edge of the screen runs off
      depth[0] *= 0.5;
      depth[columns - 1] *= 0.5;
    }

    for (let i = 0; i < columns; i++) {
      let level = depth[i];
      if (level <= 0) {
        continue;
      }
      level -= (SEEP_BASE + SEEP_DEPTH * level) * dt;
      if (level > MAX_DEPTH) {
        level -= (level - MAX_DEPTH) * Math.min(1, 3 * dt);
      }
      depth[i] = Math.max(0, level);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age > 0.45) {
        this.ripples.splice(i, 1);
      }
    }

    this.draw();
  }

  /**
   * One tinted sprite per wet column, plus a few highlight sprites.
   * Sprites are pooled, so a frame rebuilds no geometry.
   */
  private draw(): void {
    const depth = this.depth;
    const segment = this.terrain.segmentWidth;
    const height = window.innerHeight;
    const soilY = (i: number) => height - this.terrain.heightAt(i);
    const shimmer = Math.floor(this.time * 5);

    let bodies = 0;
    let glints = 0;

    for (let i = 0; i < depth.length; i++) {
      if (depth[i] < VISIBLE_DEPTH) {
        continue;
      }
      const soil = soilY(i);
      const surface = Math.round(soil - depth[i]);
      // The soil slopes between columns. Reach a little into it so no gap shows
      const slope = Math.abs(soilY(i + 1) - soilY(i - 1)) / 4;

      const body = this.sprite(this.bodies, bodies++, WATER_COLOR, 0.6);
      body.position.set(i * segment - segment / 2, surface);
      body.width = segment;
      body.height = Math.max(1, soil - surface + Math.min(4, slope));

      if ((i + shimmer) % 5 < 2) {
        const glint = this.sprite(this.glints, glints++, WATER_HIGHLIGHT, 0.55);
        glint.position.set(i * segment - segment / 2, surface);
        glint.width = segment;
        glint.height = 2;
      }
    }

    for (const ripple of this.ripples) {
      const spread = 3 + ripple.age * 40;
      const y = Math.round(this.surfaceY(ripple.x));
      for (const x of [ripple.x - spread - 3, ripple.x + spread]) {
        const glint = this.sprite(this.glints, glints++, WATER_HIGHLIGHT, 0.55);
        glint.position.set(x, y);
        glint.width = 3;
        glint.height = 1;
      }
    }

    for (let i = bodies; i < this.bodies.length; i++) {
      this.bodies[i].visible = false;
    }
    for (let i = glints; i < this.glints.length; i++) {
      this.glints[i].visible = false;
    }
  }

  private sprite(
    pool: Sprite[],
    index: number,
    color: number,
    alpha: number,
  ): Sprite {
    let sprite = pool[index];
    if (!sprite) {
      sprite = new Sprite(Texture.WHITE);
      sprite.tint = color;
      sprite.alpha = alpha;
      pool.push(sprite);
      (pool === this.bodies ? this.bodyLayer : this.glintLayer).addChild(
        sprite,
      );
    }
    sprite.visible = true;
    return sprite;
  }

  destroy(): void {
    this.bodies = [];
    this.glints = [];
    this.container.destroy({ children: true });
  }
}
