"use client";
import { HogWarsArena } from "@posthog/hedgehog-mode";

/** The full game, and nothing else: the arena is the whole page. */
export default function GamePage() {
  return <HogWarsArena config={{ assetsUrl: "/assets" }} />;
}
