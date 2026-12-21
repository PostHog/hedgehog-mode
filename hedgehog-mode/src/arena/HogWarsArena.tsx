import { lazy, Suspense } from "react";
import type { HogWarsArenaProps } from "./ArenaView";

export type { HogWarsArenaProps };

// The arena is its own chunk: overlay users who never open it don't load it.
const ArenaView = lazy(() => import("./ArenaView"));

/**
 * Hog Wars as a full-screen game. Render it on a page of its own, or let the
 * overlay open it over the page (`game.openArena()`, which the renderer
 * handles).
 */
export function HogWarsArena(props: HogWarsArenaProps) {
  return (
    <Suspense fallback={null}>
      <ArenaView {...props} />
    </Suspense>
  );
}
