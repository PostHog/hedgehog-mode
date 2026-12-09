"use client";
import {
  HedgehogActorColorOptions,
  HedgehogActorSkinOptions,
  getRandomAccessoryCombo,
  HedgehogModeRenderer,
  HedgeHogMode,
} from "@posthog/hedgehog-mode";
import { Logo } from "../components/logo";
import { sample, uniqueId } from "lodash";
import { Button } from "../components/Button";
import { useState } from "react";
import Link from "next/link";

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
      game.spawnHedgehog({
        id: uniqueId("hedgehog-"),
        controls_enabled: false,
        accessories: getRandomAccessoryCombo(),
        color: sample(HedgehogActorColorOptions),
      });

      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  // One hog per skin, all on the keyboard, so `f` fires every skin's ability at
  // once (spiderhog slings on click instead).
  const spawnEachSkin = () => {
    if (!game || game.isDestroyed) return;
    HedgehogActorSkinOptions.forEach((skin) =>
      game.spawnHedgehog({
        id: uniqueId(`${skin}-`),
        skin,
        controls_enabled: true,
      })
    );
  };

  return (
    <div>
      <main className="fixed inset-0 flex flex-col overflow-hidden">
        <div className="relative flex-1 overflow-y-auto">
          <div className="relative flex flex-col w-full h-full">
            <Logo />
          </div>
          <div className="relative flex flex-col w-full h-full">
            <Logo />
          </div>
          <div className="relative flex flex-col w-full h-full">
            <Logo />
          </div>
        </div>

        <div className="absolute bottom-0 z-10 flex flex-row gap-2 p-12">
          <Button onClick={() => spawnHedgehog(1)}>Spawn hedgehog</Button>
          <Button onClick={() => spawnHedgehog(100)}>
            Spawn 100 hedgehogs
          </Button>
          <Button onClick={spawnEachSkin}>Spawn one of each skin</Button>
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
      </main>
      {running && (
        <HedgehogModeRenderer
          config={{
            assetsUrl: "/assets",
            platforms: {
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
