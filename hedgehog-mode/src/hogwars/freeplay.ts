import { Graphics } from "pixi.js";
import { Actor } from "../actors/Actor";
import { HEDGEHOG_MAX_HEALTH, HedgehogActor } from "../actors/Hedgehog";
import { popText } from "../misc/popText";
import type { GameElement, HedgehogModeInterface } from "../types";
import type { Vec } from "./aim";
import { Armory } from "./armory";
import { Weapon, WEAPONS, WeaponKind } from "./weapons";

// Somebody a free-play shot knocks out drops back in after this long.
const RESPAWN_MS = 1500;
// A picked-up gun's magazine (Hog Wars' never runs dry; this one does).
const GUN_AMMO = 30;
// Ammo up to this many shots shows as pips, more as a bar.
const MAX_PIPS = 10;
// Clicks on these are the page's, not shots.
const PAGE_CONTROLS =
  "a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=link]";

/**
 * Weapons outside Hog Wars: the ones hogs pick up as collectibles. Each comes
 * with limited ammo, shown over his head, and a click or `f` fires the
 * player's at the mouse until it's empty. Shots hit every hog on screen, and
 * anyone they knock out comes back: it's your hog and your saved friends out
 * there. Ends itself once nobody's armed, or Hog Wars starts.
 */
export class FreePlay extends Armory implements GameElement {
  isInteractive = false;
  private stopped = false;
  // The knock-out handlers we gave out, to take back when we stop.
  private revivers = new Map<HedgehogActor, () => void>();
  private listening = new AbortController();
  private overlay = new Graphics();

  constructor(
    game: HedgehogModeInterface,
    private onStop: () => void
  ) {
    super(game);
    game.elements.push(this);
    this.listenToClicks();
  }

  /**
   * Click (or hold) anywhere to fire, like `f`. Not on the page's own
   * controls, the hedgehog's UI (it's in a shadow root) or a hog: that's a grab.
   */
  private listenToClicks(): void {
    const signal = this.listening.signal;
    let stopFiring: (() => void) | undefined;
    // Our press, not the page's: dragging it about mustn't select text.
    let pressed = false;
    // Let go (throwing a held grenade), or called off (not throwing it).
    const release = (throwIt: boolean) => {
      pressed = false;
      stopFiring?.();
      stopFiring = undefined;
      this.endLob(this.game.getPlayableHedgehog(), throwIt);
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
        release(false);
        pressed = true;
        // A grenade waits for the release, showing where it'll go.
        if (this.startLob(player)) {
          return;
        }
        fire();
        stopFiring = this.game.clock.every(100, fire);
      },
      { signal }
    );
    window.addEventListener("pointerup", () => release(true), { signal });
    window.addEventListener(
      "selectstart",
      (e) => {
        if (pressed) {
          e.preventDefault();
        }
      },
      { signal }
    );
    for (const type of ["pointercancel", "blur"]) {
      window.addEventListener(type, () => release(false), { signal });
    }
  }

  get aliveCombatants(): HedgehogActor[] {
    return this.game
      .getAllHedgehogs()
      .filter((hog) => !hog.isDead && hog.rigidBody);
  }

  equip(hog: HedgehogActor, kind: WeaponKind): Weapon {
    const weapon = super.equip(hog, kind);
    weapon.ammo = fullAmmo(kind);
    return weapon;
  }

  /** Empty: he's unarmed again, until he finds another. */
  outOfAmmo(hog: HedgehogActor): void {
    this.disarm(hog);
    const { min, max } = hog.rigidBody!.bounds;
    popText(this.game, { x: (min.x + max.x) / 2, y: min.y }, "empty", 0xcccccc);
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

  update(): void {
    if (this.stopped) {
      return;
    }
    if (this.game.hogwars) {
      this.stop();
      return;
    }
    const hogs = new Set(this.game.getAllHedgehogs());
    for (const hog of this.weapons.keys()) {
      if (!hogs.has(hog)) {
        this.disarm(hog);
      }
    }
    if (this.weapons.size === 0) {
      this.stop();
      return;
    }
    // The player's points at the mouse (and firing turns him to it).
    const player = this.game.getPlayableHedgehog();
    const weapon = player && this.weapons.get(player);
    if (weapon) {
      const mouse = this.game.mousePosition;
      weapon.aim = mouse ? { x: mouse.x, y: mouse.y } : null;
      // Lining up a lob: face it, so the line starts from the right paw.
      if (this.lobbing && mouse) {
        const x = player.rigidBody!.position.x;
        player.setDirection(mouse.x < x ? "left" : "right");
      }
    }
    this.drawAmmo();
    this.drawLob(this.overlay, player);
  }

  /** What's left in each weapon, over its holder's head: pips, or a bar. */
  private drawAmmo(): void {
    const g = this.overlay;
    const stage = this.game.app.stage;
    if (stage.children[stage.children.length - 1] !== g) {
      stage.addChild(g);
    }
    g.clear();
    for (const [hog, weapon] of this.weapons) {
      if (hog.isDead || !hog.sprite?.visible || !hog.rigidBody) {
        continue;
      }
      const { min, max } = hog.rigidBody.bounds;
      const full = fullAmmo(weapon.kind);
      const width = full <= MAX_PIPS ? full * 4 - 1 : 24;
      const x = Math.round((min.x + max.x) / 2 - width / 2);
      // Above the art, not the hitbox: a big hog's art reaches higher.
      const y = Math.round(min.y - 12 * Math.abs(hog.sprite.scale.y));
      g.rect(x - 1, y - 1, width + 2, 5).fill({ color: 0x000000, alpha: 0.6 });
      if (full <= MAX_PIPS) {
        for (let i = 0; i < weapon.ammo; i++) {
          g.rect(x + i * 4, y, 3, 3).fill(0xf9bd2b);
        }
      } else {
        g.rect(x, y, Math.ceil((width * weapon.ammo) / full), 3).fill(0xf9bd2b);
      }
    }
  }

  stop(): void {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    this.listening.abort();
    this.overlay.destroy();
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

/** A picked-up weapon's ammo: Hog Wars' amount, but the gun runs out too. */
function fullAmmo(kind: WeaponKind): number {
  const { ammo } = WEAPONS[kind];
  return Number.isFinite(ammo) ? ammo : GUN_AMMO;
}
