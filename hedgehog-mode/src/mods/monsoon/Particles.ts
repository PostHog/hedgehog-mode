import { Container, Sprite, Texture } from "pixi.js";

type Particle = {
  sprite: Sprite;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  alpha: number;
};

export type ParticleOptions = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // seconds
  color: number;
  size?: number; // px, square
  gravity?: number; // px / s²
  alpha?: number;
};

/**
 * A tiny pooled particle system for square "pixel" particles
 * (splashes, steam, grain). Sprites share one texture so they batch.
 */
export class Particles {
  container = new Container();
  private live: Particle[] = [];
  private pool: Particle[] = [];

  constructor(private max: number = 500) {}

  emit(options: ParticleOptions): void {
    if (this.live.length >= this.max) {
      return;
    }
    let particle = this.pool.pop();
    if (!particle) {
      const sprite = new Sprite(Texture.WHITE);
      sprite.anchor.set(0.5);
      this.container.addChild(sprite);
      particle = {
        sprite,
        vx: 0,
        vy: 0,
        gravity: 0,
        life: 0,
        maxLife: 1,
        alpha: 1,
      };
    }

    const size = options.size ?? 2;
    particle.sprite.visible = true;
    particle.sprite.width = size;
    particle.sprite.height = size;
    particle.sprite.tint = options.color;
    particle.sprite.position.set(options.x, options.y);
    particle.vx = options.vx;
    particle.vy = options.vy;
    particle.gravity = options.gravity ?? 900;
    particle.life = options.life;
    particle.maxLife = options.life;
    particle.alpha = options.alpha ?? 1;
    this.live.push(particle);
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const particle = this.live[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.sprite.visible = false;
        this.live.splice(i, 1);
        this.pool.push(particle);
        continue;
      }
      particle.vy += particle.gravity * dt;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.alpha =
        particle.alpha * Math.min(1, (particle.life / particle.maxLife) * 2);
    }
  }

  destroy(): void {
    this.live = [];
    this.pool = [];
    this.container.destroy({ children: true });
  }
}
