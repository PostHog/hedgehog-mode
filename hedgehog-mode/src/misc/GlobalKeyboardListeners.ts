import { range, sample, uniqueId } from "./utils";
import { normalizeEventKey } from "./keyboard";
import { HedgehogModeInterface } from "../types";
import type { WeaponKind } from "../hogwars";
import {
  getAccessoryInfo,
  getRandomAccessoryCombo,
  HedgehogActorColorOptions,
  toAccessory,
  wornAccessories,
} from "../config";
import { ShovedElement } from "../items/ShovedElement";

export class GlobalKeyboardListeners {
  constructor(
    private game: HedgehogModeInterface,
    private signal?: AbortSignal
  ) {
    this.setupKeyboardListeners();
  }

  setupKeyboardListeners(): () => void {
    const lastKeys: string[] = [];

    const spawnHedgehog = () =>
      this.game.spawnHedgehog({
        id: uniqueId("hedgehog-"),
        controls_enabled: false,
        accessories: getRandomAccessoryCombo(),
        color: sample(HedgehogActorColorOptions),
      });

    // Works mid-fight too, where Hog Wars does the arming.
    const arm = (kind: WeaponKind) => {
      const player = this.game.getPlayableHedgehog();
      if (!player || player.isDead) {
        return;
      }
      if (this.game.hogwars) {
        this.game.hogwars.equip(player, kind);
      } else {
        void this.game.giveWeapon(player, kind);
      }
    };

    const secretMap: {
      keys: string[];
      /** For the cheat event, when the keys don't spell it. */
      name?: string;
      action: () => void;
    }[] = [
      {
        keys: ["c", "h", "a", "o", "s"],
        action: async () => {
          for (const _ of range(10)) {
            spawnHedgehog();
            await new Promise((r) => setTimeout(r, 100));
          }
        },
      },
      {
        keys: ["h", "o", "g", "w", "a", "r", "s"],
        action: () => void this.game.toggleHogWars(),
      },
      {
        keys: ["g", "u", "n"],
        action: () => arm("gun"),
      },
      {
        keys: ["b", "a", "z", "o", "o", "k", "a"],
        action: () => arm("bazooka"),
      },
      {
        keys: ["g", "r", "e", "n", "a", "d", "e"],
        action: () => arm("grenade"),
      },
      {
        keys: ["h", "u", "n", "d", "y"],
        action: () => this.game.startHundy(),
      },
      {
        keys: ["s", "p", "a", "w", "n"],
        action: () => spawnHedgehog(),
      },
      {
        keys: ["h", "e", "d", "g", "e", "h", "o", "g"],
        action: () => spawnHedgehog(),
      },
      {
        keys: ["f", "i", "r", "e"],
        action: () => this.game.getPlayableHedgehog()?.setOnFire(),
      },

      {
        keys: ["h", "e", "l", "l", "o"],
        action: () =>
          this.game.getAllHedgehogs().forEach((hedgehog) => {
            hedgehog.updateSprite("wave");
          }),
      },

      {
        keys: ["h", "e", "a", "t", "m", "a", "p", "s"],
        action: () =>
          this.game.getAllHedgehogs().forEach((hedgehog) => {
            hedgehog.setOnFire();
          }),
      },

      {
        keys: ["s", "p", "i", "d", "e", "r", "h", "o", "g"],
        action: () => {
          this.game.getPlayableHedgehog()?.updateOptions({
            skin: "spiderhog",
          });
        },
      },
      {
        keys: ["r", "o", "b", "o", "h", "o", "g"],
        action: () => {
          this.game.getPlayableHedgehog()?.updateOptions({
            skin: "robohog",
          });
        },
      },
      {
        keys: ["o", "i", "n", "k"],
        action: () => {
          const hedgehog = this.game.getPlayableHedgehog();
          hedgehog?.updateOptions({ skin: "pig" });
          hedgehog?.interface.oink();
        },
      },
      {
        keys: ["l", "i", "f", "t", "o", "f", "f"],
        action: () => {
          const hedgehog = this.game.getPlayableHedgehog();
          if (!hedgehog) {
            return;
          }
          // Swap whatever hat it had for the helmet; keep eyewear and the rest.
          hedgehog.updateOptions({
            accessories: [
              ...wornAccessories(hedgehog.options.accessories)
                .filter(({ id }) => getAccessoryInfo(id).group !== "headwear")
                .map(toAccessory),
              "space-helmet",
            ],
          });
          hedgehog.interface.triggerMessages([
            { words: ["houston, we have a hog"] },
          ]);
        },
      },
      {
        keys: ["r", "a", "m", "p", "a", "g", "e"],
        action: () => {
          this.game.getPlayableHedgehog()?.startRampage();
        },
      },
      {
        keys: ["e", "a", "r", "t", "h", "q", "u", "a", "k", "e"],
        action: () => ShovedElement.earthquake(this.game),
      },
      {
        keys: ["c", "h", "e", "a", "t", "c", "o", "d", "e", "s"],
        action: () => {
          this.game.getPlayableHedgehog()?.interface.triggerCheatSheet();
        },
      },
      {
        keys: ["r", "a", "i", "n", "b", "o", "w"],
        action: () => {
          this.game.getAllHedgehogs().forEach((hedgehog) => {
            hedgehog.updateOptions({
              color: "rainbow",
            });
          });
        },
      },
      {
        // giant
        keys: ["g", "i", "a", "n", "t"],
        action: () => {
          const player = this.game.getPlayableHedgehog();
          if (!player) {
            return;
          }

          if (player.sprite!.scale.y > 1) {
            // Make it even bigger if bigger
            player.setScale(player.sprite!.scale.y + 1);
          } else {
            player.setScale(2);
          }
        },
      },
      {
        // tiny
        keys: ["t", "i", "n", "y"],
        action: () => {
          const player = this.game.getPlayableHedgehog();
          if (!player) {
            return;
          }

          if (player.sprite!.scale.y < 1) {
            // Make it smaller if small
            player.setScale(player.sprite!.scale.y - 0.1);
            return;
          } else {
            player.setScale(0.5);
          }
        },
      },
      {
        keys: ["s", "l", "o", "w"],
        action: () => {
          this.game.setSpeed(
            this.game.engine.timing.timeScale === 0.5 ? 1 : 0.5
          );
        },
      },
      {
        keys: ["f", "a", "s", "t"],
        action: () => {
          this.game.setSpeed(this.game.engine.timing.timeScale === 2 ? 1 : 2);
        },
      },
      {
        keys: ["d", "e", "a", "t", "h"],
        action: async () => {
          for (const hedgehog of this.game.getAllHedgehogs()) {
            hedgehog.destroy();
            await new Promise((r) => setTimeout(r, 50));
          }
        },
      },
      {
        keys: ["g", "h", "o", "s", "t"],
        action: () => {
          const player = this.game.getPlayableHedgehog();
          if (!player) {
            return;
          }
          player.updateOptions({ skin: "ghost" });
          player.updateSprite("idle");
        },
      },
      {
        name: "konami",
        keys: [
          "arrowup",
          "arrowup",
          "arrowdown",
          "arrowdown",
          "arrowleft",
          "arrowright",
          "arrowleft",
          "arrowright",
          "b",
          "a",
        ],
        action: async () => {
          this.game.getPlayableHedgehog()?.interface.triggerMessages([
            {
              words: [
                {
                  text: "nerd",
                  style: { fontWeight: "bold", fontSize: "1.2em" },
                },
              ],
            },
            {
              words: ["now you've asked for it"],
            },
            {
              words: ["let's see how many hedgehogs your laptop can manage..."],
            },
          ]);

          for (const _ of range(10000)) {
            spawnHedgehog();
            await new Promise((r) => setTimeout(r, 100));
          }
        },
      },
    ];

    const keyDownListener = (e: KeyboardEvent): void => {
      // Paused under the full-screen game: what's typed there is for it.
      if (this.game.isPaused) {
        return;
      }
      const key = normalizeEventKey(e);
      if (!key) {
        return;
      }

      lastKeys.push(key);
      if (lastKeys.length > 20) {
        lastKeys.shift();
      }

      secretMap.forEach((secret) => {
        if (
          lastKeys.slice(-secret.keys.length).join("") === secret.keys.join("")
        ) {
          secret.action();
          this.game.events.emit("cheat", {
            code: secret.name ?? secret.keys.join(""),
          });
          lastKeys.splice(-secret.keys.length);
        }
      });
    };

    window.addEventListener("keydown", keyDownListener, {
      signal: this.signal,
    });

    return () => {
      window.removeEventListener("keydown", keyDownListener);
    };
  }
}
