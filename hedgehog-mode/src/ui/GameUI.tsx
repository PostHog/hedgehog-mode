import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { MOD_IDS, modOn, setModOn } from "../mods/settings";
import {
  GameUI,
  GameUIFlashProps,
  GameUIProps,
  HedgehogActorOptions,
  HedgeHogMode,
} from "../hedgehog-mode";
import { Button } from "./components/Button";
import { HedgehogCustomization } from "./components/Customization";
import { Messages } from "./components/Messages";
import { Flash } from "./components/Flash";
import { HogWarsHUD, useHogWars } from "./components/HogWarsHUD";
import { useOutsideClick } from "./hooks/useOutsideClick";
import { useKeyboardListener } from "./hooks/useKeyboardListener";

const WINDOW_MARGIN = 10;

export function HedgehogModeUI({ game }: { game: HedgeHogMode }) {
  const [ui, setUI] = useState<GameUIProps | null>(null);
  const [visible, setVisible] = useState<boolean>(false);
  // One per actor: a new one from the same hog replaces its last.
  const [flashes, setFlashes] = useState<GameUIFlashProps[]>([]);
  const hogwars = useHogWars(game);
  // The "Hog wars" button opens a choice: fight here, or the full game.
  const [warMenu, setWarMenu] = useState(false);

  const uiRef = useRef<GameUI>({
    show: (ui) => {
      setVisible(true);
      setUI(ui);
    },
    hide: () => {
      setVisible(false);
    },
    flash: (flash) => {
      setFlashes((all) => [
        ...all.filter((f) => f.actor !== flash.actor),
        flash,
      ]);
    },
    visible,
  });

  // To game should control the UI largely so we add an event listener for game modal popups
  useEffect(() => {
    // This is the object that can be used programatically to show the UI and reference other state
    game.setUI(uiRef.current);
  }, [game]);

  useEffect(() => {
    uiRef.current.visible = visible;
  }, [uiRef.current, visible]);

  const clearTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (clearTimeoutRef.current) {
      clearTimeout(clearTimeoutRef.current);
    }
  }, [ui]);

  const onClose = useCallback(() => {
    if (!visible) {
      return;
    }
    setVisible(false);
    ui?.onClose?.();
    // Small delay to not mess with the fade out animation
    clearTimeoutRef.current = setTimeout(() => {
      setUI(null);
      setWarMenu(false);
    }, 100);
  }, [ui, visible]);

  useKeyboardListener(["escape"], onClose);

  const { actor, messages, screen } = ui || {};

  const width = 300;

  const ref = useRef<HTMLDivElement>(null);
  const [hovering, setHovering] = useState<boolean>(false);
  const playerActor = game.stateManager?.getPlayerHedgehogActor();

  const [actorOptions, _setActorOptions] =
    useState<HedgehogActorOptions | null>(playerActor?.options || null);

  useEffect(() => {
    _setActorOptions(playerActor?.options || null);
  }, [playerActor]);

  const setActorOptions = useCallback(
    (options: HedgehogActorOptions) => {
      _setActorOptions(options);
      game.stateManager?.setHedgehog(options);
      game.events.emit("customize", { options });
    },
    [game]
  );

  const showConfiguration = screen === "configuration";

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: none)");
    setIsTouchDevice(mq.matches);
    const listener = (e: MediaQueryListEvent) => setIsTouchDevice(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const isFullscreen = isTouchDevice && showConfiguration;
  const derivedWidth = showConfiguration ? 600 : width;
  // The hog wars chooser needs room for both choices, even for a hog right
  // at the top of the screen (the box moves down to fit).
  const MIN_WINDOW_HEIGHT = showConfiguration ? 300 : warMenu ? 250 : 50;

  const setPosition = useCallback(
    (actor?: GameUIProps["actor"], force?: boolean) => {
      if (ref.current && isFullscreen) {
        const fullHeight = window.innerHeight - WINDOW_MARGIN * 2;
        ref.current.style.left = `${WINDOW_MARGIN}px`;
        ref.current.style.bottom = `${WINDOW_MARGIN}px`;
        ref.current.style.maxHeight = `${fullHeight}px`;
        ref.current.style.minHeight = `${fullHeight}px`;
        return;
      }

      const pos = actor?.rigidBody?.position || { y: 999999999, x: 999999999 };

      if (ref.current && pos) {
        // Use the rendered width so clamping respects the viewport-clamped max-width
        const renderedWidth = ref.current.offsetWidth || derivedWidth;
        let x = pos.x - renderedWidth / 2;
        let y = window.innerHeight - pos.y + 40; // offset for height of the hedgehog

        // While hovered the box stays put rather than chasing the hedgehog, but
        // it is still clamped below: it can grow under the mouse (opening the
        // customization widens it, animating), and must not grow off screen.
        const left = parseFloat(ref.current.style.left);
        const bottom = parseFloat(ref.current.style.bottom);
        if (
          hovering &&
          !force &&
          !isTouchDevice &&
          !isNaN(left) &&
          !isNaN(bottom)
        ) {
          x = left;
          y = bottom;
        }

        x = Math.max(WINDOW_MARGIN, x);
        x = Math.min(window.innerWidth - renderedWidth - WINDOW_MARGIN, x);

        y = Math.max(WINDOW_MARGIN, y);
        y = Math.min(window.innerHeight - WINDOW_MARGIN, y);

        // Height should not be more than the screen
        const maxHeight = Math.max(
          MIN_WINDOW_HEIGHT,
          window.innerHeight - y - WINDOW_MARGIN
        );

        // If the window would push it off screen we adjust the bottom to fit
        y = Math.max(
          WINDOW_MARGIN,
          window.innerHeight - maxHeight - WINDOW_MARGIN
        );

        ref.current.style.left = `${x}px`;
        ref.current.style.bottom = `${y}px`;
        ref.current.style.maxHeight = `${maxHeight}px`;
        ref.current.style.minHeight = `${MIN_WINDOW_HEIGHT}px`;
      }
    },
    [hovering, MIN_WINDOW_HEIGHT, derivedWidth, isTouchDevice, isFullscreen]
  );

  useEffect(() => {
    setPosition(actor, true);
  }, [showConfiguration, warMenu]);

  useEffect(() => {
    if (actor) {
      let cancel: number | null = null;
      const updatePosition = () => {
        setPosition(actor);
        cancel = requestAnimationFrame(updatePosition);
      };

      updatePosition();

      return () => {
        if (cancel) {
          cancelAnimationFrame(cancel);
        }
      };
    }
  }, [actor, setPosition]);

  useOutsideClick(ref, () => {
    if (visible && ui?.screen !== "dialog") {
      onClose?.();
    }
  });

  const defaultFriend = useMemo(() => {
    return ui?.actor && ui.actor.options.id !== playerActor?.options.id
      ? ui.actor.options
      : undefined;
  }, [ui?.actor?.options.id, playerActor?.options.id]);

  return (
    <div className="GameUI">
      <HogWarsHUD game={game} />
      {flashes.map((flash) => (
        <Flash
          key={flash.actor?.options.id ?? "page"}
          flash={flash}
          onDone={() => setFlashes((all) => all.filter((f) => f !== flash))}
        />
      ))}
      <div
        ref={ref}
        className={`DialogBox ${visible ? "DialogBox--visible" : ""}`}
        style={{
          width: isFullscreen
            ? `calc(100vw - ${WINDOW_MARGIN * 2}px)`
            : derivedWidth,
          maxWidth: `calc(100vw - ${WINDOW_MARGIN * 2}px)`,
        }}
        onMouseOver={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
      >
        <div className="DialogBoxControls">
          <div className="DialogBoxControlsLeft">
            {game.options.onQuit && (
              <Button
                onClick={() => {
                  game.options.onQuit?.(game);
                  onClose?.();
                }}
              >
                Quit
              </Button>
            )}
            {game.options.arena ? null : hogwars ? (
              <Button
                onClick={() => {
                  game.stopHogWars();
                  onClose?.();
                }}
              >
                Ceasefire
              </Button>
            ) : (
              <Button
                active={warMenu}
                onClick={() => {
                  setWarMenu(!warMenu);
                  if (ui && showConfiguration) {
                    setUI({ ...ui, screen: "dialog" });
                  }
                }}
              >
                Hog wars
              </Button>
            )}
          </div>
          <Button
            onClick={() => {
              if (ui) {
                setWarMenu(false);
                setUI({
                  ...ui,
                  screen: showConfiguration ? "dialog" : "configuration",
                });
              }
            }}
          >
            {showConfiguration ? "Hide customization" : "Customize me!"}
          </Button>
          <Button onClick={() => onClose?.()}>X</Button>
        </div>
        <div className="DialogBoxContent">
          {showConfiguration && actorOptions && (
            <HedgehogCustomization
              assetsUrl={game.options.assetsUrl}
              config={actorOptions}
              setConfig={(config) => {
                setActorOptions(config);
              }}
              defaultFriend={defaultFriend}
            />
          )}

          {!showConfiguration && warMenu && (
            <div className="WarMenu">
              <div className="WarMenuTitle">
                hog wars. where are we doing this?
              </div>
              <button
                className="WarMenuOption"
                onClick={() => {
                  setWarMenu(false);
                  void game.startHogWars();
                  onClose?.();
                }}
              >
                <strong>on this page</strong>
                <span>right here. the page is the battlefield.</span>
              </button>
              <button
                className="WarMenuOption"
                onClick={() => {
                  setWarMenu(false);
                  game.openArena();
                }}
              >
                <strong>full screen</strong>
                <span>the whole game. hills, craters, nowhere to hide.</span>
              </button>
              <PageSoundToggle game={game} />
              <ModToggles />
            </div>
          )}

          {!showConfiguration && !warMenu && messages && (
            <Messages messages={messages} onEnd={onClose} containerRef={ref} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Mods (see mods/), on or off from the next fight, here and in the arena. */
function ModToggles() {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  return MOD_IDS.map((id) => (
    <button
      key={id}
      className="WarMenuSound"
      onClick={() => {
        setModOn(id, !modOn(id));
        refresh();
      }}
    >
      {id} mod: <strong>{modOn(id) ? "on" : "off"}</strong>
    </button>
  ));
}

/** Sound effects for Hog Wars on the page: off unless you ask. Remembered. */
function PageSoundToggle({ game }: { game: HedgeHogMode }) {
  const [on, setOn] = useState(
    () => game.stateManager?.getState().hogWarsSound ?? false
  );
  return (
    <button
      className="WarMenuSound"
      onClick={() => {
        setOn(!on);
        game.stateManager?.setHogWarsSound(!on);
      }}
    >
      sound effects on the page: <strong>{on ? "on" : "off"}</strong>
    </button>
  );
}
