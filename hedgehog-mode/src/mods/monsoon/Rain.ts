import { Container, Sprite, Texture } from "pixi.js";
import { Particles } from "./Particles";
import { RAIN_COLOR } from "./palette";

const MAX_DROPS = 380;
const WIND_SPEED = 520; // px / s of sideways drift at wind = 1

/** Something a raindrop can land on (a platform, a hedgehog) */
export type RainBlocker = {
  minX: number;
  maxX: number;
  top: number;
  bottom: number;
};

type Drop = {
  sprite: Sprite;
  active: boolean;
  far: boolean;
  speed: number;
  length: number;
};

export class Rain {
  container = new Container();
  private drops: Drop[] = [];

  constructor(private particles: Particles) {
    for (let i = 0; i < MAX_DROPS; i++) {
      const sprite = new Sprite(Texture.WHITE);
      sprite.anchor.set(0.5, 1);
      sprite.tint = RAIN_COLOR;
      sprite.visible = false;
      this.container.addChild(sprite);
      this.drops.push({
        sprite,
        active: false,
        // Roughly a third are drawn small and faint, for depth
        far: i % 10 < 3,
        speed: 0,
        length: 0,
      });
    }
  }

  /**
   * @param intensity 0 (dry) to 1 (downpour)
   * @param wind      -1 to 1, sideways push
   * @param groundY   y of the first solid thing (soil or water) below a given x
   * @param blockers  things above the ground that stop a drop
   * @param onLand    called when a near drop lands, so puddles can ripple
   */
  update(
    dt: number,
    intensity: number,
    wind: number,
    groundY: (x: number) => number,
    blockers: RainBlocker[],
    onLand: (x: number, y: number) => void,
  ): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const wanted = Math.round(MAX_DROPS * Math.pow(intensity, 1.3));
    const vx = wind * WIND_SPEED;

    for (let i = 0; i < this.drops.length; i++) {
      const drop = this.drops[i];

      if (!drop.active) {
        if (i >= wanted) {
          continue;
        }
        // Start above the screen so a new shower arrives from the top
        this.spawn(drop, intensity, vx, width, -Math.random() * height);
      }

      const sprite = drop.sprite;
      const depth = drop.far ? 0.6 : 1;
      sprite.x += vx * depth * dt;
      sprite.y += drop.speed * depth * dt;
      sprite.rotation = -Math.atan2(vx, drop.speed);

      if (sprite.y < 0) {
        continue;
      }

      let landedOn: number | undefined;
      if (!drop.far) {
        for (const blocker of blockers) {
          if (
            sprite.x >= blocker.minX &&
            sprite.x <= blocker.maxX &&
            sprite.y >= blocker.top &&
            sprite.y <= blocker.bottom
          ) {
            landedOn = blocker.top;
            break;
          }
        }
      }

      const ground = groundY(sprite.x);
      if (landedOn === undefined && sprite.y >= ground) {
        landedOn = ground;
      }

      if (landedOn === undefined && sprite.y < height + 20) {
        continue;
      }

      if (landedOn !== undefined && !drop.far) {
        this.splash(sprite.x, landedOn, vx);
        onLand(sprite.x, landedOn);
      }

      if (i < wanted) {
        this.spawn(drop, intensity, vx, width, -Math.random() * 80);
      } else {
        drop.active = false;
        sprite.visible = false;
      }
    }
  }

  private spawn(
    drop: Drop,
    intensity: number,
    vx: number,
    width: number,
    y: number,
  ): void {
    drop.active = true;
    drop.speed = (650 + 550 * intensity) * (0.85 + Math.random() * 0.3);
    drop.length = (8 + 12 * intensity) * (0.7 + Math.random() * 0.6);

    // Widen the spawn band upwind so slanted rain still covers both edges
    const drift = Math.abs(vx) * (window.innerHeight / drop.speed);
    const minX = vx > 0 ? -drift : 0;
    const maxX = vx > 0 ? width : width + drift;

    const sprite = drop.sprite;
    sprite.visible = true;
    sprite.position.set(minX + Math.random() * (maxX - minX), y);
    sprite.width = drop.far ? 1 : 2;
    sprite.height = drop.far ? drop.length * 0.6 : drop.length;
    sprite.alpha = drop.far ? 0.22 : 0.4 + Math.random() * 0.25;
  }

  private splash(x: number, y: number, vx: number): void {
    this.particles.emit({
      x,
      y: y - 1,
      vx: (Math.random() - 0.5) * 90 + vx * 0.15,
      vy: -60 - Math.random() * 70,
      life: 0.22 + Math.random() * 0.12,
      color: RAIN_COLOR,
      alpha: 0.7,
    });
  }

  destroy(): void {
    this.drops = [];
    this.container.destroy({ children: true });
  }
}
