import { Container, Graphics } from "pixi.js";
import { CLOUD_COLORS, RAINBOW_COLORS, STORM_SKY_COLOR } from "./palette";

const CLOUD_COUNT = 9;
const CLOUD_DROP = 150; // px the cloud bank slides down as the storm builds

type Cloud = { view: Graphics; speed: number };

/**
 * Everything behind the world: a dark wash over the sunset backdrop,
 * a bank of storm clouds that rolls in from the top, and a rainbow afterwards.
 */
export class Sky {
  container = new Container();
  private wash = new Graphics();
  private rainbow = new Graphics();
  private cloudLayer = new Container();
  private clouds: Cloud[] = [];
  private width = 0;
  private height = 0;

  constructor() {
    this.container.addChild(this.wash, this.rainbow, this.cloudLayer);
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const view = this.buildCloud();
      this.cloudLayer.addChild(view);
      this.clouds.push({ view, speed: 12 + Math.random() * 22 });
    }
    this.layout();
  }

  /**
   * @param storm   0 (clear) to 1 (full storm)
   * @param wind    -1 to 1
   * @param rainbow 0 to 1, how visible the rainbow is
   */
  update(dt: number, storm: number, wind: number, rainbow: number): void {
    if (
      this.width !== window.innerWidth ||
      this.height !== window.innerHeight
    ) {
      this.layout();
    }

    this.wash.alpha = storm * 0.62;
    this.rainbow.alpha = rainbow * 0.45;

    // Ease the cloud bank in from above the top edge
    const eased = storm * storm * (3 - 2 * storm);
    this.cloudLayer.y = -CLOUD_DROP * (1 - eased);
    this.cloudLayer.alpha = Math.min(1, storm * 2);
    this.cloudLayer.visible = storm > 0.01;

    const span = this.width + 500;
    for (const cloud of this.clouds) {
      cloud.view.x += (cloud.speed + wind * 60) * dt;
      if (cloud.view.x > this.width + 250) cloud.view.x -= span;
      if (cloud.view.x < -250) cloud.view.x += span;
    }
  }

  private layout(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.wash.clear().rect(0, 0, this.width, this.height).fill(STORM_SKY_COLOR);

    this.clouds.forEach((cloud, i) => {
      cloud.view.x =
        ((i + Math.random() * 0.6) / CLOUD_COUNT) * (this.width + 500) - 250;
      cloud.view.y = 20 + (i % 3) * 22 + Math.random() * 14;
    });

    // A chunky rainbow, low on the horizon
    this.rainbow.clear();
    const band = 7;
    const radius = this.height * 0.62;
    RAINBOW_COLORS.forEach((color, i) => {
      this.rainbow
        .arc(
          this.width * 0.7,
          this.height * 0.92,
          radius - i * band,
          Math.PI,
          Math.PI * 2,
        )
        .stroke({ width: band, color });
    });
  }

  /** A storm cloud: a pale crown, with heavier and darker bellies hanging below */
  private buildCloud(): Graphics {
    const cloud = new Graphics();
    const width = 220 + Math.random() * 180;
    const blobs = 5 + Math.floor(Math.random() * 3);
    const shades = [...CLOUD_COLORS].reverse();

    // Flat slab so neighbouring clouds join into one overcast bank
    cloud.rect(-width / 2, -70, width, 70).fill(shades[0]);

    shades.forEach((color, layer) => {
      for (let b = 0; b < blobs; b++) {
        const x =
          -width / 2 + (width / (blobs - 1)) * b + (Math.random() - 0.5) * 24;
        const radius = 30 + Math.random() * 24 + layer * 4;
        cloud.ellipse(x, -18 + layer * 20, radius * 1.3, radius * 0.6);
      }
      cloud.fill(color);
    });
    return cloud;
  }

  destroy(): void {
    this.clouds = [];
    this.container.destroy({ children: true });
  }
}
