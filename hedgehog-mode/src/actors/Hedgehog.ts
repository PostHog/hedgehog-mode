import {
  Actor,
  DEFAULT_COLLISION_FILTER,
  NO_ACTOR_COLLISION_FILTER,
  NO_PLATFORM_COLLISION_FILTER,
} from "./Actor";
import { HedgehogModeInterface, GameElement, UpdateTicker } from "../types";
import Matter, { Pair } from "matter-js";
import { PLATFORM_HEIGHT, SyncedPlatform } from "../items/SyncedPlatform";
import { ShovedElement } from "../items/ShovedElement";
import { AnimatedSprite, ColorMatrixFilter, Container, Sprite } from "pixi.js";
import { FlameActor } from "../items/Flame";
import gsap from "gsap";
import { COLLISIONS } from "../misc/collisions";
import { HedgehogActorAI } from "./hedgehog/ai";
import { HedgehogActorControls } from "./hedgehog/controls";
import { HedgehogAccessoryAbilities } from "./hedgehog/accessory-abilities";
import {
  getAccessoryInfo,
  HedgehogActorFlagInfo,
  HedgehogActorFlags,
  HedgehogActorOptions,
  wornAccessories,
} from "../config";
import { HedgehogActorInterface } from "./hedgehog/interface";
import { applyAccessoryColor, applyStaticColor } from "./hedgehog/colors";
import type { HedgehogAbility } from "./hedgehog/abilities";
import { getSkinDefinition, HedgehogSkinDefinition } from "./hedgehog/skins";
import type { SpiderWebActor } from "../items/SpiderWebActor";
import { BODY_Y_OFFSETS } from "../sprites/body-offsets";
import { FLAG_CLOTH_ORIGIN, FLAG_GLOBE_CENTER } from "../sprites/flag-layout";
import { AvailableSkins, type AvailableSpriteFrames } from "../sprites/sprites";
import { accessoryFrameName } from "../sprites/accessory-frame";
import { FlagCloth } from "./hedgehog/flag-cloth";
import { HedgehogShadow } from "./hedgehog/shadow";
import type { GameClock } from "../misc/clock";
import type { Navigator } from "../ai/navigator";

// While holding a flag only these play: waving etc. would need a free paw.
const FLAG_ANIMATIONS = ["idle", "walk", "jump", "fall"];
// Radians per second: one full flutter of the cloth every two thirds of a second.
const FLAG_WAVE_SPEED = Math.PI * 3;

// Horizontal speed a swing must exceed before the hog commits to facing that
// way. Below it he holds his current facing (hysteresis), so the jittery near-
// zero velocities at the bottom and apexes of a swing don't make him flicker.
const SWING_FACING_VELOCITY = 2;
// A hog nobody's driving turns round at most this often (ms of game time).
// Whatever confuses the AI, he can't flip back and forth fast enough to look
// like he's spinning. The player's own keys and mouse turn him straight away.
const MIN_TURN_MS = 250;

// How long a rampage lasts before he calms down and pretends it never happened.
const RAMPAGE_DURATION_MS = 20000;
// Beat of standing still at the start, so the headband flourish is visible.
const RAMPAGE_INTRO_MS = 1200;
// Minimum landing speed that counts as a stomp rather than a gentle arrival.
const STOMP_VELOCITY = 4;

export const HEDGEHOG_MAX_HEALTH = 100;
// The walk event goes out once a hog has covered this much ground.
// ponytail: what is left when a hog goes is lost. An odometer, not a ledger.
const WALK_REPORT_PX = 200;
// More than this in a frame isn't walking: a throw, a blast, a teleport.
const MAX_WALK_STEP_PX = 30;

/** Something held in the paws: a Hog Wars weapon. */
export interface HeldItem {
  /** The `f` key. Replaces the skin and accessory abilities while held. */
  fire(): void;
  /** Every frame after the body moves, dead or alive, to pin itself to it. */
  update(ticker: UpdateTicker): void;
  destroy(): void;
}

export class HedgehogActor extends Actor {
  jumps = 0;
  walkSpeed = 0;
  /** Multiplies walking speed: wading through water, say (see mods/). */
  speedModifier = 1;
  // The web currently attached to (and pulling) this hog, if any. Only one at a
  // time — released webs detach and drift off on their own.
  private attachedWeb?: SpiderWebActor;
  // Climb intent while web-slinging: 1 = up the web, -1 = down, 0 = hold. Set by
  // the controls and read by the attached SpiderWebActor.
  webClimbDirection: -1 | 0 | 1 = 0;
  private cancelRampage?: () => void;
  // Size effects can temporarily overshoot their target. Only an explicit size command
  // should make the hedgehog destructive.
  isGiant = false;
  // Holds the rampage flourish on screen; see the animation block in update().
  private posing = false;
  private ability?: HedgehogAbility;
  // The skin `ability` was built for, so we only rebuild on real skin changes.
  private abilitySkin?: HedgehogActorOptions["skin"];
  accessorySprites: { [key: string]: Sprite } = {};
  // Holds the worn accessories. A sibling of `sprite` (pinned to it each frame)
  // rather than its child, because a child can't escape the body's colour
  // filter and a coloured accessory has to: a red beret on a blue hedgehog.
  // Only used when needed (see syncAccessories); otherwise they're on the body.
  private accessoryLayer?: Container;
  // Filters of rainbow accessories, re-hued each frame like the body.
  private rainbowAccessoryFilters: ColorMatrixFilter[] = [];
  // Resting y of each accessory sprite, before the falling nudge in update().
  private accessoryOffsetY: { [key: string]: number } = {};
  overlayAnimation?: AnimatedSprite;
  // The held flag/globe (see HedgehogActorFlags). A sibling of `sprite` on the
  // stage rather than a child, so colour filters don't recolour the flag.
  flagContainer?: Container;
  private flagName?: HedgehogActorOptions["flag"];
  private flagCloth?: FlagCloth;
  private flagGlobe?: AnimatedSprite;
  private flagFacingLeft?: boolean;
  private flagPhase = 0;
  isFlammable = true;
  isDead = false;
  hue = 0;
  health = HEDGEHOG_MAX_HEALTH;
  // Whoever owns this hog's death (Hog Wars). Called instead of destroy() when
  // health hits zero, so the hog can be knocked out and come back.
  onLethalDamage?: (source?: HedgehogActor) => void;
  heldItem?: HeldItem;
  private cancelRevive?: () => void;
  // What it was wearing when knocked out, put back on by revive().
  private knockedOutOutfit?: HedgehogActorOptions["accessories"];
  // Game time until which walking is ignored, so a knockback actually moves
  // him: walking sets his x velocity every frame and would cancel it at once.
  private staggerUntil = 0;
  // The odometer behind the walk event.
  private lastX?: number;
  private walked = 0;
  ai: HedgehogActorAI;
  controls: HedgehogActorControls;
  private filter = new ColorMatrixFilter();
  interface: HedgehogActorInterface;
  accessoryAbilities: HedgehogAccessoryAbilities;
  private shadow: HedgehogShadow;

  hitBoxModifier = {
    left: 0.24,
    right: 0.24,
    top: 0.35,
    bottom: 0.075,
  };

  protected collisionFilter = DEFAULT_COLLISION_FILTER;

  constructor(
    game: HedgehogModeInterface,
    public options: HedgehogActorOptions
  ) {
    super(game);
    this.updateSprite("jump");
    this.shadow = new HedgehogShadow(this);
    this.isInteractive = options.interactions_enabled ?? true;
    this.ai = new HedgehogActorAI(this);
    this.controls = new HedgehogActorControls(this);
    this.interface = new HedgehogActorInterface(game, this);
    this.accessoryAbilities = new HedgehogAccessoryAbilities(this, game);
    this.setPosition({
      x: window.innerWidth * Math.random(),
      y: Math.random() * 200,
    });
    this.setVelocity({
      x: (Math.random() - 0.5) * 5,
      y: -5,
    });

    this.sprite!.scale = {
      x: 0,
      y: 0,
    };

    gsap.to(this.sprite!.scale, {
      x: 1,
      y: 1,
      duration: 0.5,
      // Keep the entrance bouncy without briefly making the hedgehog giant.
      ease: "bounce.out",
    });

    // Wires up the skin ability via syncSkinAbility().
    this.updateOptions(options);
  }

  // Per-skin tuning (physics, jump, render, ...). Reads `options.skin` each
  // time so runtime skin changes are picked up automatically.
  get skinDefinition(): HedgehogSkinDefinition {
    return getSkinDefinition(this.options.skin);
  }

  // While a web strand is attached the hog swings purely under physics — its
  // own AI/keyboard movement (walkSpeed, jump) is suppressed so it can't push
  // itself off the web.
  get isWebSlinging(): boolean {
    return !!this.attachedWeb;
  }

  // Don't wrap/clamp to the screen edges while tethered — otherwise wrapping
  // teleports the body across the screen and the web tension explodes, flinging
  // him in a loop. Let him swing freely out of frame and back instead.
  protected get keepOnScreen(): boolean {
    return !this.isWebSlinging;
  }

  /** Called by a {@link SpiderWebActor} when it latches onto this hog. */
  attachWeb(web: SpiderWebActor): void {
    // Swinging is the player's (and physics'): the AI drops its route, which
    // would otherwise keep steering, and braking, him mid-swing.
    this.ai.yieldToPlayer();
    this.attachedWeb = web;
    // Pass through platforms while swinging.
    this.collisionFilterOverride = NO_PLATFORM_COLLISION_FILTER;
  }

  /** Called when a web releases the hog (or is torn down). */
  detachWeb(web: SpiderWebActor): void {
    if (this.attachedWeb !== web) {
      return;
    }
    this.attachedWeb = undefined;
    this.webClimbDirection = 0;
    this.collisionFilterOverride = undefined;
    // Idle time counts from letting go, like a key.
    this.ai.yieldToPlayer();
  }

  updateSprite(
    sprite: string,
    options: {
      reset?: boolean;
      animationSpeed?: number;
      onComplete?: () => void;
      forceSkin?: string;
      loop?: boolean;
    } = {}
  ): void {
    if (
      this.options.flag &&
      !options.forceSkin &&
      this.sprite &&
      !FLAG_ANIMATIONS.includes(sprite)
    ) {
      return;
    }
    const skin = this.resolveSpriteSkin(options.forceSkin ?? this.options.skin);
    const idleAnimation = `skins/${skin}/idle/tile`;
    const possibleAnimation = `skins/${skin}/${sprite}/tile`;

    // Set the sprite but selecting the skin as well
    let spriteName =
      this.game.spritesManager.toAvailableAnimation(possibleAnimation);

    if (!spriteName) {
      if (!this.sprite) {
        spriteName =
          this.game.spritesManager.toAvailableAnimation(idleAnimation);

        if (!spriteName) {
          this.game.log(`Tried to load ${idleAnimation} but it doesn't exist`);
          // Something went wrong!
          return;
        }
      } else {
        // We just ignore it
        return;
      }
    }
    super.updateSprite(spriteName, {
      animationSpeed: this.skinDefinition.animationSpeed,
      loop: options.loop ?? true,
      ...options,
    });
    this.sprite!.filters = [this.filter];
    this.sprite!.alpha = this.skinDefinition.spriteAlpha * this.fade;
  }

  // The skin whose sprites he's drawn with. Skins we don't know (e.g. a stale
  // skin saved by an older version) get the default body rather than no
  // sprite. Ask about the skin, not its idle: spiderhog, robohog and hogzilla
  // idle on a single frame, so the atlas has no `idle/tile` animation for them.
  private resolveSpriteSkin(skin: string | null | undefined): string {
    return skin && AvailableSkins.has(skin) ? skin : "default";
  }

  // A skin change otherwise only shows on his next walk/jump/fall, so a hog
  // standing still would keep wearing the old one. Replay what he's doing in
  // the new skin; if it can't do that, idle, or walk for the skins that idle on
  // a single frame (which is what they already do when they stop walking).
  private syncSkinSprite(): void {
    // A pose or the death animation finishes on its own and repaints in the
    // right skin then; replaying it here would drop its onComplete.
    if (!this.currentAnimation || this.posing || this.isDead) {
      return;
    }
    const prefix = `skins/${this.resolveSpriteSkin(this.options.skin)}/`;
    for (const sprite of [this.currentSprite, "idle", "walk"]) {
      this.updateSprite(sprite);
      if (this.currentAnimation.startsWith(prefix)) {
        return;
      }
    }
  }

  get currentSprite(): string {
    return this.currentAnimation!.split("/")[2];
  }

  private cancelFire?: () => void;

  public get isOnFire(): boolean {
    return !!this.cancelFire;
  }

  /** Game time (see GameClock), for the AI and controls. */
  get clock(): GameClock {
    return this.game.clock;
  }

  /** How he gets around the page (see ai/navigator.ts). */
  get nav(): Navigator {
    return this.game.nav;
  }

  /** Knocked back, so walking is ignored for now. */
  get isStaggered(): boolean {
    return this.game.clock.now < this.staggerUntil;
  }

  // While dropping through a platform: platforms pass through until the top of
  // the hitbox is below `below` (the bottom of the one he was standing on), or
  // `until` (game time) if something else happens to him on the way down.
  private dropping?: { below: number; until: number };
  // The way he's been asked to face, and when he last turned (see turn()).
  private facing?: "left" | "right";
  private turnedAt = -Infinity;

  /**
   * Fall through the platform underfoot, like the player holding down, but
   * letting go by itself once he's clear of it. Paths use this.
   */
  dropThrough(): void {
    this.dropping ??= {
      below: this.rigidBody!.bounds.max.y + PLATFORM_HEIGHT,
      until: this.game.clock.now + 1000,
    };
  }

  protected onClick(): void {
    if (this.options.onClick) {
      this.options.onClick();
    } else {
      this.interface.onClick();
    }
  }

  protected setupSpriteEvents(): void {
    super.setupSpriteEvents();

    this.sprite!.on("pointerover", () => {
      this.ai.run("wave");
    });
  }

  public startDrag(downEvent: PointerEvent): void {
    // Touch users never get pointerover, so wave when they grab us instead
    if (downEvent.pointerType !== "mouse") {
      this.ai.run("wave");
    }
    // Grabbing him is driving him too: the AI drops its route and waits.
    this.ai.yieldToPlayer();
    super.startDrag(downEvent);
  }

  // The wait for the AI starts over from when he's put down.
  protected onDragEnd(): void {
    this.ai.yieldToPlayer();
  }

  updateOptions(options: Partial<HedgehogActorOptions>): void {
    const previousSkin = this.options.skin;
    this.options = { ...this.options, ...options };
    this.ai.enable(this.options.ai_enabled ?? true);
    this.syncAccessories();
    this.syncFlag();
    this.syncRigidBody();
    this.syncSkinAbility();
    this.accessoryAbilities.sync();
    if (this.options.skin !== previousSkin) {
      this.syncSkinSprite();
    }
  }

  // `giant` (stomping the page on landing) comes with growing, unless the
  // caller says otherwise: eating pizza makes you big, not a kaiju.
  public override setScale(scale: number, giant = scale > 1): void {
    // An explicit size command owns the scale from this point on. Otherwise the
    // entrance tween can finish later and restore a giant hedgehog to size 1.
    gsap.killTweensOf(this.sprite!.scale);
    super.setScale(scale);
    this.isGiant = giant;
  }

  // Skin can change at runtime (e.g. "become spiderhog"), so keep the skin
  // ability in sync. Only rebuilds when the skin actually changes, so unrelated
  // option updates (colour, accessories, ...) don't tear down an active sling.
  private syncSkinAbility(): void {
    if (this.options.skin === this.abilitySkin) {
      return;
    }
    this.ability?.destroy();
    this.ability = this.skinDefinition.createAbility?.(this, this.game);
    this.abilitySkin = this.options.skin;
  }

  clearOverlayAnimation(): void {
    if (this.overlayAnimation) {
      this.sprite!.removeChild(this.overlayAnimation!);
    }
    this.overlayAnimation = undefined;
  }

  /** Put the fire out, if there is one. */
  extinguish(): void {
    if (this.isOnFire) {
      this.cancelFire?.();
      this.cancelFire = undefined;
      this.clearOverlayAnimation();
    }
  }

  setOnFire(times: number = 3): void {
    if (this.isDead) {
      return;
    }

    this.cancelFire?.();
    this.cancelFire = this.game.clock.after(1000, () => {
      if (times <= 1) {
        this.clearOverlayAnimation();
        this.cancelFire = undefined;
        return;
      }
      this.setOnFire(times - 1);
    });

    this.connectedElements.forEach((element) => {
      this.maybeSetElementOnFire(element);
    });

    if (!this.overlayAnimation) {
      this.overlayAnimation = new AnimatedSprite(
        this.game.spritesManager.getAnimatedSpriteFrames("overlays/fire/tile")
      );
      this.overlayAnimation.play();
      this.overlayAnimation.anchor.set(0.5);
      this.overlayAnimation.alpha = 0.75;
      this.sprite!.addChild(this.overlayAnimation);
    }

    this.setVelocity({
      x: (Math.random() - 0.5) * 20,
      y: this.getGround() ? -10 : this.rigidBody!.velocity.y,
    });
  }

  /** Whether he's currently treating your layout as a bouncy castle. */
  get isRampaging(): boolean {
    return (
      this.isGiant ||
      !!this.cancelRampage ||
      !!this.skinDefinition.alwaysRampaging
    );
  }

  /**
   * Send him on a rampage: for the next little while, anything he lands on gets
   * knocked off the page. Calling it again while one is running just extends it.
   */
  startRampage(duration: number = RAMPAGE_DURATION_MS): void {
    if (this.isDead) {
      return;
    }

    const alreadyRampaging = this.isRampaging;
    this.cancelRampage?.();
    this.cancelRampage = this.game.clock.after(duration, () => {
      this.cancelRampage = undefined;
    });

    if (!alreadyRampaging) {
      // Stand still for the flourish, the way the AI does for a wave, and hold
      // the pose: update() reasserts walk/fall every frame, so without both of
      // these the headband is gone before anyone sees it.
      this.walkSpeed = 0;
      this.ai.pause(RAMPAGE_INTRO_MS);
      this.posing = true;
      // The headband animation has been sitting in the spritesheet this whole
      // time waiting for exactly one occasion, and this is it.
      this.updateSprite("action", {
        reset: true,
        loop: false,
        onComplete: () => {
          this.posing = false;
          this.updateSprite("idle");
        },
      });
      // Skins without a headband (and hogs holding a flag) skip the flourish,
      // and then nothing would ever call onComplete to let him move again.
      this.posing = this.currentSprite === "action";
      this.interface.announceRampage();
    }
  }

  /** Knock a platform's element off the page, in the direction he's heading. */
  private stomp(platform: SyncedPlatform): void {
    const impact = Math.max(STOMP_VELOCITY, this.rigidBody!.velocity.y);
    const sideways = this.getDirection() === "left" ? -1 : 1;

    ShovedElement.shove(
      this.game,
      platform.ref,
      {
        x: sideways * (2 + Math.random() * 4),
        y: impact * 0.8,
      },
      sideways * (0.1 + Math.random() * 0.2)
    );
  }

  jump(): void {
    if (this.isWebSlinging || this.isDead) {
      return;
    }
    if (this.jumps + 1 > this.skinDefinition.maxJumps) {
      return;
    }

    this.setVelocity({
      x: 0,
      y: this.skinDefinition.jumpVelocity,
    });

    this.jumps++;
    this.game.events.emit("jump", { hog: this });
  }

  cancelJump(): void {
    if (this.isWebSlinging || this.rigidBody!.velocity.y > 0) {
      return;
    }
    this.setVelocity({
      x: this.rigidBody!.velocity.x,
      y: 0,
    });
  }

  /** Knocked back: ignore walking for `ms` of game time. */
  stagger(ms: number): void {
    this.staggerUntil = Math.max(this.staggerUntil, this.game.clock.now + ms);
  }

  /** Take a hit. `source` is the hog responsible, for the scoreboard. */
  receiveDamage(amount: number, source?: HedgehogActor): void {
    if (this.isDead || !(amount > 0)) {
      return;
    }
    this.health -= amount;
    this.game.events.emit("damage", { victim: this, amount, source });

    if (this.health <= 0) {
      this.game.events.emit("death", { victim: this, killer: source });
      if (this.onLethalDamage) {
        this.onLethalDamage(source);
      } else {
        this.destroy();
      }
    }
  }

  /**
   * Go down like destroy() does, death animation and ghost and all, but come
   * back: the same actor, outfit and all, dropped in from the top `downtimeMs`
   * of game time after the ghost. Saved friends (and
   * you) are the same objects the state manager and customization hold, so they
   * have to survive a round of Hog Wars rather than be replaced.
   */
  knockOut(downtimeMs: number, onRevive?: () => void): void {
    if (this.isDead) {
      return;
    }
    this.isDead = true;
    this.walkSpeed = 0;
    this.cancelFire?.();
    this.cancelFire = undefined;
    this.clearOverlayAnimation();
    // Same spill as a real death; revive() puts the outfit back on.
    const outfit = this.options.accessories;
    this.dropAccessories();
    this.syncFlag();
    // Nobody trips over (or shoots) the body while it's down.
    this.collisionFilterOverride = NO_ACTOR_COLLISION_FILTER;
    this.setVelocity({ x: 0, y: 0 });
    this.updateSprite("death", {
      reset: true,
      animationSpeed: 0.1,
      forceSkin: "default",
      onComplete: () => {
        if (!this.isDead) {
          return;
        }
        this.game.spawnHedgehogGhost(this.rigidBody!.position);
        this.sprite!.visible = false;
        // Timed from here, not the hit: a revive mid-animation cut the death
        // short and skipped the ghost.
        this.cancelRevive = this.game.clock.after(downtimeMs, () => {
          this.revive();
          onRevive?.();
        });
      },
    });
    this.knockedOutOutfit = outfit;
  }

  /** On the way out via waveGoodbye(): nobody should pick him for anything. */
  get isLeaving(): boolean {
    return this.leaving;
  }
  private leaving = false;
  // How faded out he is, on top of the skin's own alpha. A field rather than
  // tweening sprite.alpha: updateSprite (every frame, falling) resets that.
  private fade = 1;

  /**
   * A polite exit: stop, wave a few times while fading out, then go. Hog Wars
   * sends its bots off like this at the ceasefire.
   */
  waveGoodbye(): void {
    if (this.leaving || this.isDead || !this.sprite) {
      return;
    }
    this.leaving = true;
    this.ai.enable(false);
    this.walkSpeed = 0;
    this.updateSprite("wave", { reset: true, loop: true });
    // A wave is ~0.9s (26 frames at half speed): one, then two more fading.
    // gsap runs on game time, so a pause holds the goodbye too.
    gsap.to(this, {
      fade: 0,
      delay: 0.9,
      duration: 1.8,
      ease: "power1.in",
      onUpdate: () => {
        this.sprite!.alpha = this.skinDefinition.spriteAlpha * this.fade;
      },
      onComplete: () => this.game.removeElement(this),
    });
  }

  /**
   * Take everything off and drop it on the floor as loose items, which bounce
   * and fade. The abilities they granted go with them.
   */
  private dropAccessories(): void {
    const accessories = wornAccessories(this.options.accessories);
    this.options.accessories = [];
    this.syncAccessories();
    this.accessoryAbilities.sync();
    accessories.forEach(({ id, color }) => {
      this.game.spawnAccessory(id, this.rigidBody!.position, color);
    });
  }

  /** Undo a knockOut(): full health, dropped back in from the top. */
  revive(): void {
    this.cancelRevive?.();
    this.cancelRevive = undefined;
    if (!this.isDead) {
      return;
    }
    this.isDead = false;
    this.health = HEDGEHOG_MAX_HEALTH;
    this.collisionFilterOverride = undefined;
    if (this.knockedOutOutfit) {
      this.options.accessories = this.knockedOutOutfit;
      this.knockedOutOutfit = undefined;
      this.syncAccessories();
      this.accessoryAbilities.sync();
    }
    this.sprite!.visible = true;
    this.setPosition({
      x: window.innerWidth * (0.1 + Math.random() * 0.8),
      y: -50,
    });
    this.setVelocity({ x: 0, y: 0 });
    this.syncFlag();
    this.updateSprite("fall", { reset: true });
  }

  setDirection(direction: "left" | "right"): void {
    this.facing = direction;
    this.turn();
  }

  /** Face the way last asked, if he's allowed to turn yet (MIN_TURN_MS). */
  private turn(): void {
    if (!this.facing || this.facing === this.getDirection()) {
      return;
    }
    const now = this.game.clock.now;
    if (!this.options.controls_enabled && now - this.turnedAt < MIN_TURN_MS) {
      return;
    }
    this.turnedAt = now;
    this.sprite!.scale.x *= -1;
    this.syncFlag();
  }

  getDirection(): "left" | "right" {
    return this.sprite!.scale.x < 0 ? "left" : "right";
  }

  private trackWalking(): void {
    const x = this.rigidBody!.position.x;
    const step = Math.abs(x - (this.lastX ?? x));
    this.lastX = x;
    if (this.isDragging || step > MAX_WALK_STEP_PX || !this.getGround()) {
      return;
    }
    this.walked += step;
    if (this.walked >= WALK_REPORT_PX) {
      this.game.events.emit("walk", { hog: this, distance: this.walked });
      this.walked = 0;
    }
  }

  update(ticker: UpdateTicker): void {
    // A turn held back by MIN_TURN_MS happens once it's allowed.
    if (this.sprite) {
      this.turn();
    }
    let mask = this.skinDefinition.collisionMask;

    if (
      this.dropping &&
      (this.rigidBody!.bounds.min.y > this.dropping.below ||
        this.game.clock.now > this.dropping.until)
    ) {
      this.dropping = undefined;
    }
    if (this.rigidBody!.velocity.y < -0.1 || this.dropping) {
      // Moving upwards (or dropping through one), so platforms let us pass
    } else {
      mask = mask | COLLISIONS.PLATFORM;
    }

    this.collisionFilter.mask = mask;

    super.update(ticker);
    // Before the isDead return: a knocked-out hog's accessories and weapon
    // have to follow it (and hide with it) too.
    this.pinAccessoryLayer();
    this.shadow.update();
    this.heldItem?.update(ticker);

    if (this.isDead) {
      return;
    }

    this.updateFlag(ticker);
    if (!this.isDragging) {
      this.ai.update();
    }
    this.trackWalking();

    const xForce = this.walkSpeed * this.speedModifier;

    if (
      !this.isWebSlinging &&
      xForce !== 0 &&
      this.game.clock.now >= this.staggerUntil
    ) {
      this.setVelocity({
        x: xForce,
        y: this.rigidBody!.velocity.y,
      });
      if (this.game.level && this.getGround()) {
        this.game.level.climb(this.rigidBody!, Math.sign(xForce));
      }
    }

    // While swinging he's physics-driven, so face the way he's moving — but
    // only once his horizontal speed clearly commits to a direction. Below the
    // threshold he holds his facing, so the near-zero velocities at the bottom
    // and apexes of a swing don't make him flicker.
    if (this.isWebSlinging) {
      const vx = this.rigidBody!.velocity.x;
      if (vx < -SWING_FACING_VELOCITY) {
        this.setDirection("left");
      } else if (vx > SWING_FACING_VELOCITY) {
        this.setDirection("right");
      }
    }

    // Set the appropriate animation
    if (!this.getGround()) {
      // Falling outranks everything, including a dramatic pose.
      this.posing = false;
      this.updateSprite("fall");
    } else if (this.posing) {
      // Hold the current frame until the flourish finishes.
    } else if (this.leaving) {
      // Keep waving, including after landing from a fall.
      this.updateSprite("wave");
    } else if (Math.abs(this.rigidBody!.velocity.x) > 0.1) {
      // If horizontal movement is noticeable then walk
      this.updateSprite("walk");
    } else if (["fall", "walk"].includes(this.currentSprite)) {
      this.updateSprite("idle", {
        loop: false,
        onComplete: () => {
          this.updateSprite("idle", {
            loop: true,
          });
        },
      });
    }

    // We want to make it look like the hedgehog's accessories are disconnected. If we are falling then we position them slightly above
    const yOffsetDiff =
      this.rigidBody!.velocity.y > 0.1
        ? Math.max(-10, Math.min(0, -this.rigidBody!.velocity.y))
        : 0;
    Object.entries(this.accessorySprites).forEach(([accessory, sprite]) => {
      sprite.y = (this.accessoryOffsetY[accessory] ?? 0) + yOffsetDiff;
    });

    // Check if below screen and if so then move up (but not while tethered to a
    // web — teleporting across the screen would explode the constraint tension).
    if (
      this.keepOnScreen &&
      this.rigidBody!.position.y > this.game.app.screen.height
    ) {
      this.setPosition({
        x: this.rigidBody!.position.x,
        y: 0,
      });
    }

    this.updateColor(ticker);
  }

  private updateColor(ticker: UpdateTicker) {
    this.hue += 360 * (ticker.deltaMS / 1000);
    this.hue = this.hue > 360 ? 0 : this.hue;
    if (this.options.color === "rainbow") {
      this.filter.hue(this.hue, false);
    } else {
      applyStaticColor(this.filter, this.options.color);
    }
    this.rainbowAccessoryFilters.forEach((filter) =>
      applyAccessoryColor(filter, "rainbow", this.hue)
    );
  }

  private maybeSetElementOnFire(element: GameElement, pair?: Pair): void {
    if (!this.isOnFire || !element.isFlammable) {
      return;
    }

    if (element instanceof HedgehogActor && !element.isOnFire) {
      // Set all other actors on fire
      element.setOnFire(1);
      // If it isn't the player then damage it
      if (!element.options.player) {
        element.receiveDamage(50, this);
      }
    }

    // Create little flames
    const contact = pair?.contacts?.[0].vertex ?? this.rigidBody!.position;
    FlameActor.fireBurst(this.game, contact);
  }

  // The `f` key: fires the held weapon if there is one, otherwise the skin's
  // ability and every worn accessory's.
  fireAbilities(): void {
    if (this.heldItem) {
      this.heldItem.fire();
      return;
    }
    this.ability?.fire?.();
    this.accessoryAbilities.fire();
  }

  onCollisionStart(element: GameElement, pair: Matter.Pair): void {
    super.onCollisionStart(element, pair);
    this.maybeSetElementOnFire(element, pair);

    if (element.rigidBody!.bounds.min.y > this.rigidBody!.bounds.min.y) {
      this.game.log("Hit something below");
      this.jumps = 0;

      if (this.isRampaging && element instanceof SyncedPlatform) {
        this.stomp(element);
      }

      if (element instanceof HedgehogActor) {
        const velocity = this.rigidBody!.velocity.y;

        // Min of 5 to start damage
        const velocityMultiplier = Math.max(0, velocity - 5);
        const weightMultiplier = this.sprite!.scale.y;
        const damage = weightMultiplier * weightMultiplier * velocityMultiplier;

        element.receiveDamage(damage, this);
      }
    } else {
      this.game.log("Hit something above");
      // We check if it is a platform and if so we ignore it

      if (
        element instanceof SyncedPlatform ||
        element.rigidBody?.label === "FloatingPlatform"
      ) {
        pair.isActive = false;
      }
    }
  }

  private syncRigidBody(): void {
    const body = this.skinDefinition.body;
    this.rigidBody!.density = body.density!;
    this.rigidBody!.friction = body.friction!;
    this.rigidBody!.frictionStatic = body.frictionStatic!;
    this.rigidBody!.frictionAir = body.frictionAir!;
  }

  /** Build (or tear down) the held flag to match the options. */
  private syncFlag(): void {
    const flag = this.isDead ? null : (this.options.flag ?? null);
    if (flag === (this.flagName ?? null)) {
      this.syncFlagFacing();
      return;
    }

    this.flagContainer?.destroy({ children: true });
    this.flagContainer = undefined;
    this.flagCloth = undefined;
    this.flagGlobe = undefined;
    this.flagFacingLeft = undefined;
    this.flagName = flag;

    const kind = flag && HedgehogActorFlags[flag]?.kind;
    if (!flag || !kind) {
      return;
    }

    const sprites = this.game.spritesManager;
    const container = new Container();
    if (kind === "globe") {
      const animation = sprites.toAvailableAnimation(`props/${flag}/tile`);
      if (!animation) {
        return;
      }
      const globe = new AnimatedSprite(
        sprites.getAnimatedSpriteFrames(animation)
      );
      globe.anchor.set(0.5);
      globe.position.copyFrom(FLAG_GLOBE_CENTER);
      globe.animationSpeed = 0.2;
      globe.play();
      container.addChild(globe);
      this.flagGlobe = globe;
    } else {
      const pole = new Sprite(sprites.getSpriteFrames("props/pole.png"));
      pole.anchor.set(0.5);
      container.addChild(pole);
      const cloth = new FlagCloth(
        sprites.getSpriteFrames(`flags/${flag}.png` as AvailableSpriteFrames)
      );
      cloth.position.copyFrom(FLAG_CLOTH_ORIGIN);
      container.addChild(cloth);
      this.flagCloth = cloth;
    }

    const stage = this.game.app.stage;
    stage.addChildAt(container, stage.getChildIndex(this.sprite!) + 1);
    this.flagContainer = container;
    this.syncFlagFacing();
    this.updateFlag({ deltaTime: 0, deltaMS: 0 });
  }

  /**
   * The flag mirrors along with the hedgehog when it faces left, which would
   * read a flag (or the continents) backwards. Undo that for the picture only:
   * the cloth shows its picture in reverse, so it stays hoisted at the pole,
   * and the globe flips back about its own centre. Except a shaped cloth
   * (Nepal): its outline is part of the picture, so reversing it would put
   * the straight hoist edge at the free end and hang it off the pole by its
   * tips. That one just mirrors, like a real flag seen from behind.
   */
  private syncFlagFacing(): void {
    const left = this.getDirection() === "left";
    if (!this.flagContainer || left === (this.flagFacingLeft ?? false)) {
      this.flagFacingLeft = left;
      return;
    }
    this.flagFacingLeft = left;
    const info: HedgehogActorFlagInfo | undefined = this.flagName
      ? HedgehogActorFlags[this.flagName]
      : undefined;
    if (!info?.shaped) {
      this.flagCloth?.setMirrored(left);
    }
    if (this.flagGlobe) {
      this.flagGlobe.scale.x = left ? -1 : 1;
    }
  }

  /** Pin the flag to the body (following it as it bobs) and wave the cloth. */
  private updateFlag(ticker: UpdateTicker): void {
    const container = this.flagContainer;
    const sprite = this.sprite;
    if (!container || !sprite || !this.currentAnimation) {
      return;
    }

    const [, skin, animation] = this.currentAnimation.split("/");
    const offset =
      (BODY_Y_OFFSETS[skin]?.[animation]?.[sprite.currentFrame] ?? 0) *
      sprite.scale.y;
    container.x = sprite.x - Math.sin(sprite.rotation) * offset;
    container.y = sprite.y + Math.cos(sprite.rotation) * offset;
    container.rotation = sprite.rotation;
    container.scale.copyFrom(sprite.scale);
    container.alpha = sprite.alpha;
    container.visible = sprite.visible;

    this.flagPhase += ticker.deltaTime * FLAG_WAVE_SPEED;
    this.flagCloth?.wave(this.flagPhase);
  }

  private syncAccessories(): void {
    Object.values(this.accessorySprites).forEach((sprite) => sprite.destroy());
    this.accessorySprites = {};
    this.rainbowAccessoryFilters = [];
    this.accessoryOffsetY = {};

    const worn = wornAccessories(this.options.accessories);
    // Every filter is its own render pass, and a hundred hogs at one pass per
    // accessory is a slideshow. So when nothing needs the layer (no accessory
    // with its own colour, no flag to sit between body and accessories) they
    // ride on the body instead and share its one colour pass.
    const onBody = !this.options.flag && worn.every(({ color }) => !color);
    if (!onBody && !this.accessoryLayer) {
      // Straight above the body. The flag is also inserted there later, so it
      // ends up between the two: under the accessories, as in StaticHedgehog.
      this.accessoryLayer = new Container();
      const stage = this.game.app.stage;
      stage.addChildAt(
        this.accessoryLayer,
        stage.getChildIndex(this.sprite!) + 1
      );
    }

    worn.forEach(({ id: accessory, color }) => {
      const frameName = accessoryFrameName(this.options.skin, accessory);
      const frame = this.game.spritesManager.getSpriteFrames(
        frameName as AvailableSpriteFrames
      );

      if (!frame) {
        this.game.log("Frame not found!", frameName);
        return;
      }

      const sprite = new Sprite(frame);
      this.accessorySprites[accessory] = sprite;
      // Uncoloured accessories take the hedgehog's colour, as they always have
      // (and skip the filter pass entirely when there's no colour to take).
      if (onBody) {
        // The body's filter already colours its children.
        this.sprite!.addChild(sprite);
      } else if (color) {
        const filter = new ColorMatrixFilter();
        applyAccessoryColor(filter, color, this.hue);
        if (color === "rainbow") {
          this.rainbowAccessoryFilters.push(filter);
        }
        sprite.filters = [filter];
        this.accessoryLayer!.addChild(sprite);
      } else {
        sprite.filters = this.options.color ? [this.filter] : [];
        this.accessoryLayer!.addChild(sprite);
      }

      const anchor = this.skinDefinition.accessoryAnchor ?? {
        x: 0.5,
        y: 0.5,
      };

      // A spinning accessory pivots on its own centre, then shifts back by
      // the difference so it still lands where the skin anchor would have
      // put it.
      const spinAnchor = getAccessoryInfo(accessory).spinAnchor;
      if (!spinAnchor) {
        sprite.anchor.set(anchor.x, anchor.y);
        return;
      }

      sprite.anchor.set(spinAnchor.x, spinAnchor.y);
      this.accessoryOffsetY[accessory] =
        (spinAnchor.y - anchor.y) * frame.height;
      sprite.position.set(
        (spinAnchor.x - anchor.x) * frame.width,
        this.accessoryOffsetY[accessory]
      );
    });
    this.pinAccessoryLayer();
  }

  /** Move the accessories with the body, as if they were its children. */
  private pinAccessoryLayer(): void {
    const layer = this.accessoryLayer;
    const sprite = this.sprite;
    if (!layer || !sprite) {
      return;
    }
    layer.position.copyFrom(sprite.position);
    layer.rotation = sprite.rotation;
    layer.scale.copyFrom(sprite.scale);
    layer.alpha = sprite.alpha;
    layer.visible = sprite.visible;
  }

  destroy(): void {
    if (this.isDead) {
      return;
    }
    this.isDead = true;

    this.updateOptions({
      ai_enabled: false,
      controls_enabled: false,
    });
    this.clearOverlayAnimation();

    this.dropAccessories();
    this.syncFlag();

    this.setVelocity({
      x: 0,
      y: 0,
    });

    this.updateSprite("death", {
      reset: true,
      animationSpeed: 0.1,
      forceSkin: "default",
      onComplete: () => {
        this.game.spawnHedgehogGhost(this.rigidBody!.position);
        gsap.to(this.sprite!, {
          alpha: 0,
          duration: 2,
          ease: "power2.inOut",
          onComplete: () => {
            this.game.removeElement(this);
          },
        });
      },
    });
  }

  beforeUnload(): void {
    // Off the stage isn't stopped: a death animation would still finish, and
    // its onComplete would spawn a ghost and revive a hog that's gone.
    this.sprite?.stop();
    this.cancelRampage?.();
    this.cancelFire?.();
    this.cancelRevive?.();
    this.heldItem?.destroy();
    this.heldItem = undefined;
    this.ability?.destroy();
    this.controls.destroy();
    this.accessoryAbilities.destroy();
    this.ai.enable(false);
    this.accessoryLayer?.destroy({ children: true });
    this.accessoryLayer = undefined;
    this.flagContainer?.destroy({ children: true });
    this.flagContainer = undefined;
    this.shadow.destroy();
  }
}
