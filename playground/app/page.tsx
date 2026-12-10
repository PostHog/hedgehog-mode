"use client";
import {
  HedgehogModeRenderer,
  HedgeHogMode,
  type HedgehogActor,
} from "@posthog/hedgehog-mode";
import {
  HedgehogActorColorOptions,
  HedgehogActorSkinOptions,
  getRandomAccessoryCombo,
} from "@posthog/hedgehog-mode/config";
import { LandingPage } from "../components/LandingPage";
import { trackGameEvent } from "../analytics";
import { sample, uniqueId } from "lodash";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Some of every spawn come in giant (and rampage, like `giant`), some tiny.
const GIANT_CHANCE = 0.1;
const TINY_CHANCE = 0.1;
const randomSize = (hog: HedgehogActor) => {
  const roll = Math.random();
  if (roll < GIANT_CHANCE) {
    hog.setScale(2);
  } else if (roll < GIANT_CHANCE + TINY_CHANCE) {
    hog.setScale(0.5);
  }
};

export default function Home() {
  const [game, setGame] = useState<HedgeHogMode | null>(null);
  const router = useRouter();
  // Unmounting the renderer destroys its game; remounting boots a fresh one.
  const [running, setRunning] = useState(true);
  const [hogWars, setHogWars] = useState(false);
  const stop = () => {
    setRunning(false);
    setGame(null);
    setHogWars(false);
  };

  useEffect(
    () => game?.events.on("hogwars", ({ active }) => setHogWars(active)),
    [game]
  );

  const spawn = async (count: number) => {
    for (let i = 0; i < count; i++) {
      // A stopped game is single-use: its pixi stage is gone, so spawning into
      // it throws. Also covers "log out" clicked mid-way through a batch.
      if (!game || game.isDestroyed) return;
      const hog = game.spawnHedgehog({
        id: uniqueId("hedgehog-"),
        controls_enabled: false,
        accessories: getRandomAccessoryCombo(),
        color: sample(HedgehogActorColorOptions),
      });
      randomSize(hog);

      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  // One hog per skin, wandering on their own like any spawned hog.
  const spawnEachSkin = () => {
    if (!game || game.isDestroyed) return;
    HedgehogActorSkinOptions.forEach((skin) =>
      randomSize(
        game.spawnHedgehog({
          id: uniqueId(`${skin}-`),
          skin,
          controls_enabled: false,
          accessories: getRandomAccessoryCombo(),
          color: sample(HedgehogActorColorOptions),
        })
      )
    );
  };

  return (
    <div>
      {/* The page is the control panel: every button on it does the thing. */}
      <LandingPage
        actions={{
          running,
          toggleRunning: () => (running ? stop() : setRunning(true)),
          hogWars,
          toggleHogWars: () => void game?.toggleHogWars(),
          spawn: (count) => void spawn(count),
          spawnEachSkin,
          talk: () => sample(game?.getAllHedgehogs())?.interface.onClick(),
          hundy: () => game?.startHundy(),
          // Over this page if the hog's running, else on its own page.
          fullGame: () => (game ? game.openArena() : router.push("/game")),
          toggleDebug: () => game?.setDebugging(!game.isDebugging),
        }}
      />
      {running && (
        <HedgehogModeRenderer
          config={{
            assetsUrl: "/assets",
            onEvent: trackGameEvent,
            platforms: {
              // Every bordered letter, card and button on the landing page.
              selector: ".border",
              viewportPadding: {
                top: 50,
              },
            },
            onQuit: (game) => {
              console.log("onQuit");
              game.getAllHedgehogs().forEach((hedgehog) => {
                hedgehog.updateSprite("wave", {
                  reset: true,
                  loop: false,
                });
              });

              setTimeout(stop, 1000);
            },
          }}
          onGameReady={setGame}
        />
      )}
    </div>
  );
}
