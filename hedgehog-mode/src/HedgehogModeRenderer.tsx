import { ComponentType, useEffect, useRef, useState } from "react";
import { HedgeHogMode, HedgehogModeConfig } from "./hedgehog-mode";
import { HogWarsArena } from "./arena/HogWarsArena";
import { HedgehogModeUI } from "./ui/GameUI";
import { styles } from "./ui/styles";
import { useTheme } from "./ui/hooks/useTheme";

type ShadowDivProps = {
  id?: string;
  "data-theme"?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
};

let cachedShadowDiv: ComponentType<ShadowDivProps> | null = null;

function useShadowDiv(): ComponentType<ShadowDivProps> | null {
  const [Div, setDiv] = useState<ComponentType<ShadowDivProps> | null>(
    cachedShadowDiv
  );
  useEffect(() => {
    if (cachedShadowDiv) return;
    void import("react-shadow").then((m) => {
      cachedShadowDiv = m.default.div as ComponentType<ShadowDivProps>;
      setDiv(() => cachedShadowDiv);
    });
  }, []);
  return Div;
}

export function HedgehogModeRendererContent({
  id,
  theme,
  style,
  children,
}: {
  id: string;
  theme?: "light" | "dark";
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const osTheme = useTheme();
  const ShadowDiv = useShadowDiv();
  if (!ShadowDiv) return null;

  return (
    <ShadowDiv id={id} data-theme={theme ?? osTheme} style={style}>
      <style>{styles}</style>
      {children}
    </ShadowDiv>
  );
}

export function HedgehogModeRenderer({
  onGameReady,
  config,
  theme,
  style,
}: {
  onGameReady: (game: HedgeHogMode) => void;
  config: HedgehogModeConfig;
  theme?: "light" | "dark";
  style?: React.CSSProperties;
}) {
  const [game, setGame] = useState<HedgeHogMode | null>(null);
  // `game` state lags a render behind, and React 19 Strict Mode calls ref
  // callbacks twice on mount, so a state check alone let two games boot into
  // the same container (the host got the second one, drawn off-screen below
  // the first). A ref updates synchronously, so this allows exactly one.
  const gameRef = useRef<HedgeHogMode | null>(null);
  const ShadowDiv = useShadowDiv();

  const setupHedgehogMode = async (container: HTMLDivElement) => {
    const hedgeHogMode = new HedgeHogMode(config);
    gameRef.current = hedgeHogMode;
    setGame(hedgeHogMode);
    await hedgeHogMode.render(container);
    if (hedgeHogMode.isDestroyed) {
      // Unmounted while loading, so don't hand the host a dead instance
      return;
    }
    onGameReady?.(hedgeHogMode);
  };

  const osTheme = useTheme();

  useEffect(() => {
    return () => game?.destroy();
  }, [game]);

  // The full-screen game, opened over the page (game.openArena()).
  const [arenaOpen, setArenaOpen] = useState(false);
  useEffect(
    () => game?.events.on("arena", ({ open }) => setArenaOpen(open)),
    [game]
  );

  if (!ShadowDiv) return null;

  return (
    <ShadowDiv
      id="hedgehog-mode-root"
      data-theme={theme ?? osTheme}
      style={style}
    >
      <style>{styles}</style>
      <div
        className="GameContainer"
        ref={(el) => {
          if (el && !gameRef.current) {
            setupHedgehogMode(el);
          }
        }}
      />
      {game && <HedgehogModeUI game={game} />}
      {game && arenaOpen && (
        <HogWarsArena
          // Playing as your hog, as it is right now.
          config={{ ...config, state: game.stateManager?.getState() }}
          theme={theme}
          onExit={() => game.closeArena()}
        />
      )}
    </ShadowDiv>
  );
}
