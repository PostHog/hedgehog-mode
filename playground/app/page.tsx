"use client";
import {
  HedgehogActorColorOptions,
  HedgehogActorSkinOptions,
  getRandomAccessoryCombo,
  HedgehogModeRenderer,
  HedgeHogMode,
  type HedgehogActor,
} from "@posthog/hedgehog-mode";
import { LandingPage } from "../components/LandingPage";
import { sample, uniqueId } from "lodash";
import { Button } from "../components/Button";
import { useState } from "react";
import Link from "next/link";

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
  // Unmounting the renderer destroys its game; remounting boots a fresh one.
  const [running, setRunning] = useState(true);
  const stop = () => {
    setRunning(false);
    setGame(null);
  };
  const spawnHedgehog = async (count: number) => {
    for (let i = 0; i < count; i++) {
      // A stopped game is single-use: its pixi stage is gone, so spawning into
      // it throws. Also covers "stop game" clicked mid-way through a batch.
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
      <LandingPage />

      {/* Dev controls. Deliberately not `.border`, so they're not platforms. */}
      <div className="fixed bottom-4 right-4 z-20 flex flex-wrap justify-end gap-2 max-w-md">
        <Button onClick={() => spawnHedgehog(1)}>Spawn hedgehog</Button>
        <Button onClick={() => spawnHedgehog(100)}>Spawn 100</Button>
        <Button onClick={spawnEachSkin}>One of each skin</Button>
        <Button onClick={() => void game?.toggleHogWars()}>Hog wars</Button>
        <Button onClick={() => (running ? stop() : setRunning(true))}>
          {running ? "Stop game" : "Start game"}
        </Button>
        <Link href="/config">
          <Button>Config</Button>
        </Link>
        <Link href="/static-rendering">
          <Button>Static rendering</Button>
        </Link>
      </div>
      {running && (
        <HedgehogModeRenderer
          config={{
            assetsUrl: "/assets",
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
