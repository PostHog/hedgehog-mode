"use client";
import { HogWarsArena } from "@posthog/hedgehog-mode";
import { trackGameEvent } from "../../analytics";

/** The full game, and nothing else: the arena is the whole page. */
export default function GamePage() {
  return (
    <HogWarsArena config={{ assetsUrl: "/assets", onEvent: trackGameEvent }} />
  );
}
