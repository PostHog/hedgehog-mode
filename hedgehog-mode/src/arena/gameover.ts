import { AnimatedSprite, Container, Graphics } from "pixi.js";
import type { HedgehogActor } from "../actors/Hedgehog";
import type { GameElement, HedgehogModeInterface } from "../types";

/**
 * the-game's game over: everything fades to black while your hog comes to the
 * middle of the screen, twice the size, and then dies there, slowly. The GAME
 * OVER screen (see ArenaView) comes up around it. Timed on the wall clock: the
 * game's in slow motion when you go down, and this shouldn't be.
 */

export const FADE_MS = 2000;
// Part of the way into the fade, the hog sets off for the middle.
const MOVE_FROM = 0.2;
const GROW = 2;

const ease = (t: number) => 1 - (1 - t) ** 3;

export class GameOverSequence implements GameElement {
  isInteractive = false;
  // Over the mods' layers too (see Arena).
  private layer = new Container({ zIndex: 2 });
  private overlay = new Graphics().rect(0, 0, 1, 1).fill(0x000000);
  private hog: AnimatedSprite;
  private from: { x: number; y: number };
  private scale: { x: number; y: number };
  private startedAt = performance.now();
  private dying = false;

  constructor(
    private game: HedgehogModeInterface,
    player: HedgehogActor
  ) {
    const sprite = player.sprite!;
    this.from = { x: sprite.x, y: sprite.y };
    this.scale = { x: sprite.scale.x, y: sprite.scale.y };
    // The same death the hog was about to have (see Hedgehog.knockOut), in
    // its colours.
    this.hog = new AnimatedSprite(
      game.spritesManager.getAnimatedSpriteFrames("skins/default/death/tile")
    );
    this.hog.anchor.copyFrom(sprite.anchor);
    this.hog.filters = sprite.filters ? [...sprite.filters] : null;
    this.hog.loop = false;
    this.hog.animationSpeed = 0.1;
    this.overlay.alpha = 0;
    this.layer.addChild(this.overlay, this.hog);
    game.app.stage.addChild(this.layer);
    // This one takes over from it.
    sprite.visible = false;
    this.update();
  }

  update(): void {
    // Stay on top of anything added since (a ghost, a flame, a crater's
    // dirt). The zIndex keeps it over the mods' layers when the stage sorts,
    // but moving a child to the end (as Hog Wars' health bars do every frame)
    // doesn't make pixi sort again.
    const { stage, screen } = this.game.app;
    if (stage.children[stage.children.length - 1] !== this.layer) {
      stage.addChild(this.layer);
    }
    this.overlay.scale.set(screen.width, screen.height);

    const t = Math.min(1, (performance.now() - this.startedAt) / FADE_MS);
    this.overlay.alpha = t;
    const move = ease(Math.max(0, (t - MOVE_FROM) / (1 - MOVE_FROM)));
    const grow = 1 + (GROW - 1) * move;
    this.hog.position.set(
      this.from.x + (screen.width / 2 - this.from.x) * move,
      this.from.y + (screen.height / 2 - this.from.y) * move
    );
    this.hog.scale.set(this.scale.x * grow, this.scale.y * grow);
    if (t >= 1 && !this.dying) {
      this.dying = true;
      this.hog.play();
    }
  }

  beforeUnload(): void {
    this.layer.destroy({ children: true });
  }
}
