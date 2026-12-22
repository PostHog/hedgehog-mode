// Pixi generates its shader and uniform sync code with `new Function`, and its renderer
// constructor throws outright when a Content-Security-Policy forbids that. This side-effect
// import swaps those paths for hand-written equivalents, so the hedgehog renders on a host that
// bans `unsafe-eval` — PostHog's own app once it enforces its policy, and any MV3 extension,
// where the ban is unconditional.
//
// It belongs here rather than in `index.ts` so that `StaticHedgehog`, which draws with CSS and
// touches no Pixi, keeps its consumers free of Pixi entirely.
import "pixi.js/unsafe-eval";

import gsap from "gsap";

import Matter, { Render, Runner } from "matter-js";
import { Application, GlUniformGroupSystem } from "pixi.js";
import {
  HedgehogModeInterface,
  GameElement,
  GameUI,
  HedgehogModeConfig,
  Level,
} from "./types";
import { SpritesManager } from "./sprites/sprites";
import { HedgehogActor } from "./actors/Hedgehog";
import { Ground } from "./items/Ground";
import { PizzaMode } from "./items/Pizza";
import { SyncedPlatform } from "./items/SyncedPlatform";
import { Actor } from "./actors/Actor";
import { GlobalKeyboardListeners } from "./misc/GlobalKeyboardListeners";
import {
  heldWeapon,
  HedgehogActorAccessoryOption,
  HedgehogActorColorOption,
  HedgehogActorOptions,
} from "./config";
import { GameStateManager } from "./state";
import { uniqueId } from "./misc/utils";
import { HedgehogGhostActor } from "./actors/Ghost";
import { Accessory } from "./items/Accessory";
import { guardMissingUniforms } from "./misc/uniformSync";
import { GameClock } from "./misc/clock";
import { Navigator } from "./ai/navigator";
import { EventBus, GameEvent, GameEvents } from "./misc/events";
import type { FreePlay, HogWars } from "./hogwars";
import type { HogWarsRules, HogWarsStopOptions } from "./hogwars/session";
import { Hundy } from "./hundy";

// A frame longer than this (a backgrounded tab, a breakpoint) advances game
// timers by this much, not by the whole gap, so cooldowns and fuses don't all
// go off at once when you come back.
const MAX_CLOCK_STEP_MS = 100;

const uniformGroupSystem = GlUniformGroupSystem.prototype as unknown as {
  _generateUniformsSync: Parameters<typeof guardMissingUniforms>[0];
};
uniformGroupSystem._generateUniformsSync = guardMissingUniforms(
  uniformGroupSystem._generateUniformsSync
);

export type {
  HedgehogActorOptions,
  HedgehogActorColorOption,
  HedgehogActorAccessoryOption,
  HedgehogActorSkinOption,
  HedgehogActorFlagOption,
  HedgehogActorFlagInfo,
  HedgehogActorAccessoryInfo,
  HedgehogActorAccessory,
  HedgehogActorWornAccessory,
} from "./config";
export {
  HedgehogActorColorOptions,
  getRandomAccessoryCombo,
  wornAccessories,
  toAccessory,
  HedgehogActorAccessoryOptions,
  HedgehogActorSkinOptions,
  HedgehogActorFlagOptions,
  HedgehogActorFlags,
  searchFlags,
  HedgehogActorAccessories,
} from "./config";

export type * from "./types";

export class HedgeHogMode implements HedgehogModeInterface {
  ref?: HTMLDivElement;
  app!: Application;
  engine!: Matter.Engine;
  runner!: Matter.Runner;
  debugRender?: Matter.Render;
  elements: GameElement[] = []; // TODO: Type better
  totalElapsedTime = 0;
  pointerEventsEnabled = false;
  isDebugging = false;
  spritesManager: SpritesManager;
  mousePosition?: Matter.Vector;
  lastTime?: number;
  gameUI!: GameUI;
  stateManager?: GameStateManager;
  syncPlatformsInterval?: NodeJS.Timeout;
  clock = new GameClock();
  events = new EventBus<GameEvents>((type, payload) =>
    this.options.onEvent?.({ type, payload } as GameEvent, this)
  );
  nav: Navigator = new Navigator(this);
  hogwars?: HogWars;
  // Weapons outside Hog Wars, while any hog carries one. Same lazy chunk.
  private freePlay?: FreePlay | "loading";
  hundy?: Hundy;
  level?: Level;
  /** The full-screen game is open over this one (see openArena). */
  arenaOpen = false;
  private paused = false;
  // Every window and document listener, so destroy() can take them all away.
  private listeners = new AbortController();
  private destroyed = false; // destroy() has been requested
  // Elements already removed. Makes removeElement idempotent, and lets the
  // update loop skip anything removed earlier in the same frame.
  private removedElements = new WeakSet<GameElement>();
  // Collision dispatch cache. Bodies get replaced (setScale rebuilds them), so a
  // hit is only trusted while the element still owns that body; a miss scans.
  private elementByBody = new WeakMap<Matter.Body, GameElement>();

  constructor(public options: HedgehogModeConfig) {
    this.spritesManager = new SpritesManager(options);
    this.setupDebugListeners();
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Stop everything where it is: physics, timers, animation, input. */
  pause(): void {
    if (this.paused) {
      return;
    }
    this.paused = true;
    if (this.runner) {
      Runner.stop(this.runner);
    }
  }

  resume(): void {
    if (!this.paused || this.destroyed) {
      return;
    }
    this.paused = false;
    // Or the first frame back advances everything by the whole pause.
    this.lastTime = undefined;
    if (this.runner) {
      Runner.run(this.runner, this.engine);
    }
  }

  /**
   * The full-screen game, over the page. The host renders it (the renderer
   * does) when the `arena` event says so; this one pauses until it's closed,
   * so only one game runs at a time.
   */
  openArena(): void {
    if (this.arenaOpen || this.destroyed) {
      return;
    }
    this.hundy?.end();
    this.stopHogWars({ words: ["see you in the arena."] });
    this.gameUI?.hide();
    this.arenaOpen = true;
    this.pause();
    this.events.emit("arena", { open: true });
  }

  closeArena(): void {
    if (!this.arenaOpen) {
      return;
    }
    this.arenaOpen = false;
    this.resume();
    this.events.emit("arena", { open: false });
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.listeners.abort();
    this.stopHogWars();
    this.clock.clear();
    if (this.syncPlatformsInterval) {
      clearInterval(this.syncPlatformsInterval);
    }
    Runner.stop(this.runner);
    // Elements may own host-page state (for example, a rampaging element's
    // temporary CSS properties), so release them before tearing Pixi down.
    [...this.elements].forEach((element) => this.removeElement(element));
    // Before app.init() resolves this is a no-op and render() finishes the
    // teardown once init() settles. After init (e.g. during the sprite load)
    // it destroys the app right here.
    this.destroyApp();
    if (this.debugRender) {
      Render.stop(this.debugRender);
      Matter.World.clear(this.engine.world, false);
      Matter.Engine.clear(this.engine);
      this.debugRender.canvas.remove();
      this.debugRender.canvas = document.createElement("canvas");
      this.debugRender.context = this.debugRender.canvas.getContext("2d")!;
      this.debugRender.textures = {};
    }
  }

  // Tears down the Pixi app at most once, and never before init() finishes.
  // app.renderer is assigned by init() and nulled by destroy(), so a truthy
  // renderer means "initialized and not yet torn down". Destroying earlier
  // throws (ResizePlugin._cancelResize isn't assigned until init()), and
  // destroying twice throws too. This guard rules out both.
  private destroyApp(): void {
    if (this.app?.renderer) {
      this.app.destroy({
        removeView: true,
      });
    }
  }

  setupDebugListeners(): void {
    let dCount = 0;
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "d" && e.ctrlKey && !this.paused) {
          dCount++;
          if (dCount === 5) {
            dCount = 0;
            this.setDebugging(!this.isDebugging);
          }
        } else {
          dCount = 0;
        }
      },
      { signal: this.listeners.signal }
    );
  }

  /** The Matter debug renderer and the AI layer (also ctrl+d five times). */
  setDebugging(enabled: boolean): void {
    // render() re-applies it: only a change is news.
    const changed = enabled !== this.isDebugging;
    this.isDebugging = enabled;
    if (changed) {
      this.events.emit("debug", { on: enabled });
    }
    if (!this.debugRender || this.destroyed) {
      return;
    }
    this.debugRender.canvas.style.opacity = enabled ? "0.5" : "0";
    if (enabled) {
      Render.run(this.debugRender);
    } else {
      Render.stop(this.debugRender);
    }
  }

  setUI(ui: GameUI): void {
    this.gameUI = ui;
  }

  setPointerEvents(enabled: boolean): void {
    this.log("Setting pointer events", enabled);
    this.ref?.style.setProperty("pointer-events", enabled ? "auto" : "none");
    // Add a classname to indicate hovering
    this.ref?.classList.toggle("GameContainer--hovering", enabled);
    this.pointerEventsEnabled = enabled;
  }

  spawnHedgehogGhost(position: Matter.Vector): HedgehogGhostActor {
    const ghost = new HedgehogGhostActor(this, position);
    this.elements.push(ghost);
    return ghost;
  }

  spawnHedgehog(options: HedgehogActorOptions | undefined): HedgehogActor {
    const actor = new HedgehogActor(
      this,
      options || {
        id: uniqueId("hedgehog-"),
      }
    );
    this.spawnActor(actor);
    this.events.emit("spawn", { hog: actor });
    return actor;
  }

  spawnAccessory(
    accessory: HedgehogActorAccessoryOption,
    position: Matter.Vector,
    color?: HedgehogActorColorOption | null
  ): Accessory {
    const el = new Accessory(this, { accessory, position, color });
    this.elements.push(el);
    return el;
  }

  async startHogWars(rules?: HogWarsRules): Promise<HogWars | undefined> {
    this.hundy?.end();
    if (!this.hogwars) {
      const { startHogWars } = await import("./hogwars");
      // The game may have been stopped, or another start won, while it loaded.
      if (this.destroyed || this.hogwars) {
        return this.hogwars;
      }
      // Hog Wars hands out its own weapons.
      if (this.freePlay !== "loading") {
        this.freePlay?.stop();
      }
      this.hogwars = startHogWars(this, rules);
      // It owns the mouse, so it has to sit above the page's own layers.
      this.ref?.classList.add("GameContainer--hogwars");
      this.events.emit("hogwars", this.hogwars.status);
    }
    return this.hogwars;
  }

  stopHogWars(options?: HogWarsStopOptions): HedgehogActor[] {
    if (!this.hogwars) {
      return [];
    }
    const kept = this.hogwars.stop(options);
    this.hogwars = undefined;
    this.ref?.classList.remove("GameContainer--hogwars");
    this.events.emit("hogwars", { active: false, phase: "over" });
    return kept;
  }

  startHundy(): void {
    if (this.hundy) {
      return;
    }
    const kept = this.stopHogWars({
      words: ["ceasefire. there's money on the floor."],
      keepBots: true,
    });
    this.hundy = new Hundy(this, kept, () => (this.hundy = undefined));
  }

  async toggleHogWars(): Promise<void> {
    if (this.hogwars) {
      this.stopHogWars();
    } else {
      await this.startHogWars();
    }
  }

  /** Starts FreePlay once a hog's options carry a weapon (it ends itself). */
  private syncFreePlay(): void {
    if (
      this.freePlay ||
      this.hogwars ||
      this.options.arena ||
      !this.getAllHedgehogs().some((hog) => heldWeapon(hog.options.weapon))
    ) {
      return;
    }
    this.freePlay = "loading";
    import("./hogwars")
      .then(({ startFreePlay }) => {
        this.freePlay = undefined;
        if (!this.destroyed && !this.hogwars) {
          this.freePlay = startFreePlay(
            this,
            () => (this.freePlay = undefined)
          );
        }
      })
      // Stays "loading": no retrying a failed chunk every frame.
      .catch((error) => this.log("Couldn't load weapons", error));
  }

  getPlayableHedgehog(): HedgehogActor | undefined {
    return this.elements.find(
      (element) => element instanceof HedgehogActor && element.options.player
    ) as HedgehogActor | undefined;
  }

  getAllHedgehogs(): HedgehogActor[] {
    return this.elements.filter(
      (element) => element instanceof HedgehogActor
    ) as HedgehogActor[];
  }

  public spawnActor(actor: Actor): void {
    this.elements.push(actor);
  }

  async render(ref: HTMLDivElement): Promise<void> {
    if (this.destroyed) {
      // A destroyed instance is single-use. Rendering again would init a
      // fresh Pixi app that destroy() has already run for, so nothing would
      // ever tear it down.
      return;
    }
    this.ref = ref;

    this.setPointerEvents(false);
    // Create the application helper and add its render target to the page
    this.app = new Application();
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 2 },
    });
    this.runner = Runner.create();

    Matter.Events.on(this.engine, "collisionStart", (event) =>
      this.onCollisionStart(event)
    );

    Matter.Events.on(this.engine, "collisionEnd", (event) =>
      this.onCollisionEnd(event)
    );

    Matter.Events.on(this.engine, "afterUpdate", () => {
      const currentTime = performance.now();
      if (!this.lastTime) {
        this.lastTime = currentTime;
        return;
      }

      const deltaMS =
        (currentTime - this.lastTime) * this.engine.timing.timeScale;
      this.totalElapsedTime += deltaMS / 1000;
      gsap.updateRoot(this.totalElapsedTime);
      this.clock.tick(Math.min(deltaMS, MAX_CLOCK_STEP_MS));

      // Update all game elements
      // Hog Wars owns the mouse (click to fire), so the overlay takes clicks
      // instead of the page underneath. The arena is all game, no page.
      let shouldHavePointerEvents = !!this.hogwars || !!this.options.arena;
      for (const el of this.elements) {
        // Removed earlier this frame (`elements` was swapped, not this array).
        if (this.removedElements.has(el)) {
          continue;
        }
        el.update({ deltaMS, deltaTime: deltaMS / 1000 });

        if (
          !shouldHavePointerEvents &&
          el instanceof HedgehogActor &&
          this.mousePosition &&
          (Matter.Query.point([el.rigidBody!], this.mousePosition).length ||
            el.isDragging)
        ) {
          shouldHavePointerEvents = true;
        }
      }

      if (shouldHavePointerEvents !== this.pointerEventsEnabled) {
        this.setPointerEvents(shouldHavePointerEvents);
      }
      this.nav.update();
      this.syncFreePlay();

      // Render PIXI stage
      this.app.render();
      this.lastTime = currentTime;
    });

    await this.app.init({
      backgroundAlpha: 0,
      resizeTo: window,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      antialias: false,
      roundPixels: false,
    });
    if (this.destroyed) {
      // The host unmounted while Pixi was still initializing, so destroy()
      // deferred the app teardown to us. Finish it here and stop building.
      this.destroyApp();
      return;
    }

    await this.spritesManager.load();
    if (this.destroyed) {
      this.destroyApp();
      return;
    }
    ref.appendChild(this.app.canvas);

    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;

    const signal = this.listeners.signal;
    window.addEventListener("resize", () => this.resize(), { signal });

    if (this.options.platforms && !this.options.arena) {
      this.syncPlatformsInterval = setInterval(
        () => this.syncPlatforms(),
        this.options.platforms.syncFrequency ?? 200
      );
      this.syncPlatforms();
    }

    // Add debug renderer
    this.debugRender = Render.create({
      element: this.ref,
      engine: this.engine,
      options: {
        width: window.innerWidth,
        height: window.innerHeight,
        wireframes: true,
        showVelocity: true,
        showCollisions: true,
        showBounds: true,
        background: "transparent",
        pixelRatio: window.devicePixelRatio || 1,
      },
    });

    // Position the debug canvas absolutely over the PIXI canvas
    const debugCanvas = this.debugRender.canvas;
    debugCanvas.style.position = "absolute";
    debugCanvas.style.top = "0";
    debugCanvas.style.left = "0";
    debugCanvas.style.pointerEvents = "none";

    // Start the Matter.js runner
    Runner.run(this.runner, this.engine);
    this.setDebugging(this.isDebugging);

    document.addEventListener(
      "mousemove",
      (event) => {
        this.mousePosition = { x: event.clientX, y: event.clientY };
      },
      { signal }
    );

    // Window-level pointerdown hit-test so taps on hedgehogs land on touch
    // devices (no hover-driven canvas pointer-events toggle to rely on)
    window.addEventListener(
      "pointerdown",
      (event) => {
        // In an iframe (posthog.com's HogWars page) a click is what brings
        // the keyboard in here, and the buttons and the canvas both
        // preventDefault that away. So the hog never hears a key: take it.
        if (!document.hasFocus()) {
          window.focus();
        }
        // Mid-fight a click is a shot, not a grab.
        if (this.hogwars || this.paused) {
          return;
        }
        const point = { x: event.clientX, y: event.clientY };
        for (const el of this.elements) {
          if (el instanceof Actor && el.hitTest(point)) {
            el.startDrag(event);
            event.preventDefault();
            event.stopPropagation();
            break;
          }
        }
      },
      { capture: true, signal }
    );

    gsap.ticker.remove(gsap.updateRoot);
    if (this.options.arena) {
      // The arena brings its own ground, and its own player (see arena/).
      return;
    }
    new GlobalKeyboardListeners(this, signal);
    this.elements.push(new Ground(this), new PizzaMode(this));
    this.stateManager = new GameStateManager(this, this.options);
  }

  private onCollisionStart(event: Matter.IEventCollision<Matter.Engine>) {
    event.pairs.forEach((pair) => {
      const [bodyA, bodyB] = [pair.bodyA, pair.bodyB];
      this.log(`${bodyA.label} ${bodyA.id} hits ${bodyB.label} ${bodyA.id}`);

      const elementA = this.findElementWithRigidBody(bodyA);
      const elementB = this.findElementWithRigidBody(bodyB);

      if (elementA && elementB) {
        elementA.onCollisionStart?.(elementB, pair);
        elementB.onCollisionStart?.(elementA, pair);
      }
    });
  }

  private onCollisionEnd(event: Matter.IEventCollision<Matter.Engine>) {
    event.pairs.forEach((pair) => {
      const [bodyA, bodyB] = [pair.bodyA, pair.bodyB];
      this.log(
        `${bodyA.label} ${bodyA.id} stops hitting ${bodyB.label} ${bodyA.id}`
      );

      // Including ones removed since (a platform scrolled away, a crater): a
      // hog resting on one has to let go of it, or he stands on thin air.
      const elementA = this.findElementWithRigidBody(bodyA, true);
      const elementB = this.findElementWithRigidBody(bodyB, true);

      if (elementA && elementB) {
        elementA.onCollisionEnd?.(elementB, pair);
        elementB.onCollisionEnd?.(elementA, pair);
      }
    });
  }

  private findElementWithRigidBody(rb: Matter.Body, evenRemoved = false) {
    const cached = this.elementByBody.get(rb);
    if (
      cached?.rigidBody === rb &&
      (evenRemoved || !this.removedElements.has(cached))
    ) {
      return cached;
    }
    const element = this.elements.find((element) => element.rigidBody === rb);
    if (element) {
      this.elementByBody.set(rb, element);
    }
    return element;
  }

  setSpeed(speed: number) {
    // gsap is driven off the already-scaled elapsed time in afterUpdate, so
    // giving its timeline the scale too would slow tweens twice.
    this.engine.timing.timeScale = speed;
  }

  removeElement(element: GameElement): void {
    if (this.removedElements.has(element)) {
      return;
    }
    this.removedElements.add(element);
    element.beforeUnload?.();
    if (element.rigidBody) {
      Matter.Composite.remove(this.engine.world, element.rigidBody);
    }
    if (element.sprite) {
      this.app.stage.removeChild(element.sprite);
    }
    this.elements = this.elements.filter((el) => el != element);
    this.log(`Removed element. Elements left: ${this.elements.length}`);
  }

  private resize() {
    if (!this.debugRender || !this.ref) {
      return;
    }

    this.debugRender.bounds.max.x = this.ref.clientWidth;
    this.debugRender.bounds.max.y = this.ref.clientHeight;
    this.debugRender.options.width = this.ref.clientWidth;
    this.debugRender.options.height = this.ref.clientHeight;
    this.debugRender.canvas.width = this.ref.clientWidth;
    this.debugRender.canvas.height = this.ref.clientHeight;
    Matter.Render.setPixelRatio(this.debugRender, window.devicePixelRatio);
  }

  private syncPlatforms() {
    const platforms = this.options.platforms;
    const {
      selector,
      viewportPadding,
      minWidth = 10,
      maxNumberOfPlatforms = 500,
    } = platforms ?? {};
    if (!selector) {
      return;
    }
    let boxes = Array.from(document.querySelectorAll(selector));

    // Filter each to only show those that are visible in the viewport
    boxes = boxes
      .filter((box) => {
        const rect = box.getBoundingClientRect();

        if (minWidth && rect.width < minWidth) {
          return false;
        }
        // Faded out or hidden (a tab you're not on, say): nothing to stand on.
        if (
          box.checkVisibility?.({
            opacityProperty: true,
            visibilityProperty: true,
          }) === false
        ) {
          return false;
        }

        return (
          rect.top >= (viewportPadding?.top ?? 0) &&
          rect.left >= (viewportPadding?.left ?? 0) &&
          rect.bottom <= window.innerHeight - (viewportPadding?.bottom ?? 0) &&
          rect.right <= window.innerWidth - (viewportPadding?.right ?? 0)
        );
      })
      .slice(0, maxNumberOfPlatforms);

    const existingBoxes: SyncedPlatform[] = [];
    const existingBoxesRefs: HTMLElement[] = [];

    this.elements.forEach((el) => {
      if (el instanceof SyncedPlatform) {
        existingBoxes.push(el);
        existingBoxesRefs.push(el.ref);
      }
    });

    // Remove all platforms that are no longer visible
    existingBoxes.forEach((box) => {
      if (boxes.includes(box.ref)) {
        return;
      }
      this.removeElement(box);
    });

    boxes.forEach((box) => {
      if (existingBoxesRefs.includes(box as HTMLElement)) {
        return;
      }

      const platform = new SyncedPlatform(this, box as HTMLElement);
      existingBoxes.push(platform);
      this.elements.push(platform);
    });
  }

  log(...args: unknown[]): void {
    // LATER: Add debugging option
    if (this.isDebugging) {
      // eslint-disable-next-line no-console
      console.log("[HedgeHogMode]", ...args);
    }
  }
}
