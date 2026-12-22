import { Actor } from "../actors/Actor";
import { HEDGEHOG_MAX_HEALTH, HedgehogActor } from "../actors/Hedgehog";
import { heldWeapon } from "../config";
import type { GameElement, HedgehogModeInterface } from "../types";
import type { Vec } from "./aim";
import { Armory } from "./armory";
import type { Weapon, WeaponKind } from "./weapons";

// Somebody a free-play shot knocks out drops back in after this long.
const RESPAWN_MS = 1500;
// Clicks on these are the page's, not shots.
const PAGE_CONTROLS =
  "a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=link]";

/**
 * Weapons outside Hog Wars. Hogs whose options carry a `weapon` hold it all
 * the time, it never runs dry, and a click or `f` fires the player's at the
 * mouse. Shots
 * hit every hog on screen, and anyone they knock out comes back: it's your
 * hog and your saved friends out there. Stops itself once nobody's armed, or
 * Hog Wars starts (that arms everyone its own way).
 */
export class FreePlay extends Armory implements GameElement {
  isInteractive = false;
  private stopped = false;
  // The knock-out handlers we gave out, to take back when we stop.
  private revivers = new Map<HedgehogActor, () => void>();
  private listening = new AbortController();

  constructor(
    game: HedgehogModeInterface,
    private onStop: () => void
  ) {
    super(game);
    game.elements.push(this);
    this.listenToClicks();
    this.update();
  }

  /**
   * Click (or hold) anywhere to fire, like `f`. Not on the page's own
   * controls, the hedgehog's UI (it's in a shadow root) or a hog: that's a grab.
   */
  private listenToClicks(): void {
    const signal = this.listening.signal;
    let stopFiring: (() => void) | undefined;
    const release = () => {
      stopFiring?.();
      stopFiring = undefined;
    };
    const fire = () => {
      const player = this.game.getPlayableHedgehog();
      if (player && this.weapons.has(player)) {
        player.fireAbilities();
      }
    };
    window.addEventListener(
      "pointerdown",
      (e) => {
        const target = e.composedPath()[0];
        const player = this.game.getPlayableHedgehog();
        const point = { x: e.clientX, y: e.clientY };
        if (
          e.button !== 0 ||
          !player ||
          !this.weapons.has(player) ||
          (target instanceof Element &&
            (target.closest(PAGE_CONTROLS) ||
              target.getRootNode() instanceof ShadowRoot)) ||
          this.game.elements.some(
            (el) => el instanceof Actor && el.hitTest(point)
          )
        ) {
          return;
        }
        // Shooting is driving: the AI lets go, like for a key.
        player.ai.yieldToPlayer();
        // At the click: update() only catches up with the mouse next frame.
        this.weapons.get(player)!.aim = point;
        release();
        fire();
        stopFiring = this.game.clock.every(100, fire);
      },
      { signal }
    );
    for (const type of ["pointerup", "pointercancel", "blur"]) {
      window.addEventListener(type, release, { signal });
    }
  }

  get aliveCombatants(): HedgehogActor[] {
    return this.game
      .getAllHedgehogs()
      .filter((hog) => !hog.isDead && hog.rigidBody);
  }

  defaultWeaponOf(hog: HedgehogActor): WeaponKind {
    return heldWeapon(hog.options.weapon) ?? "gun";
  }

  equip(hog: HedgehogActor, kind: WeaponKind): Weapon {
    const weapon = super.equip(hog, kind);
    weapon.ammo = Infinity;
    return weapon;
  }

  hit(victim: HedgehogActor, damage: number, source: HedgehogActor, push: Vec) {
    // Knocked out, not deleted.
    if (!victim.onLethalDamage) {
      const revive = () =>
        victim.knockOut(RESPAWN_MS, () => {
          victim.health = HEDGEHOG_MAX_HEALTH;
        });
      victim.onLethalDamage = revive;
      this.revivers.set(victim, revive);
    }
    super.hit(victim, damage, source, push);
  }

  /** Arm whoever's asking, disarm whoever stopped asking (or left). */
  update(): void {
    if (this.stopped) {
      return;
    }
    if (this.game.hogwars) {
      this.stop();
      return;
    }
    const hogs = new Set(this.game.getAllHedgehogs());
    for (const [hog, weapon] of this.weapons) {
      const kind = hogs.has(hog) ? heldWeapon(hog.options.weapon) : null;
      if (kind !== weapon.kind) {
        this.disarm(hog);
      }
    }
    for (const hog of hogs) {
      const kind = heldWeapon(hog.options.weapon);
      if (kind && !this.weapons.has(hog) && hog.rigidBody) {
        this.equip(hog, kind);
      }
    }
    if (this.weapons.size === 0) {
      this.stop();
      return;
    }
    // The player's points at the mouse (and `f` turns him to it).
    const player = this.game.getPlayableHedgehog();
    const weapon = player && this.weapons.get(player);
    if (weapon) {
      const mouse = this.game.mousePosition;
      weapon.aim = mouse ? { x: mouse.x, y: mouse.y } : null;
    }
  }

  stop(): void {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    this.listening.abort();
    [...this.weapons.keys()].forEach((hog) => this.disarm(hog));
    [...this.projectiles].forEach((p) => this.game.removeElement(p));
    for (const [hog, revive] of this.revivers) {
      if (hog.onLethalDamage === revive) {
        hog.onLethalDamage = undefined;
      }
    }
    this.game.removeElement(this);
    this.onStop();
  }

  private disarm(hog: HedgehogActor): void {
    const weapon = this.weapons.get(hog);
    weapon?.destroy();
    this.weapons.delete(hog);
    // Unless something else (Hog Wars) has handed him its own since.
    if (hog.heldItem === weapon) {
      hog.heldItem = undefined;
    }
  }
}
