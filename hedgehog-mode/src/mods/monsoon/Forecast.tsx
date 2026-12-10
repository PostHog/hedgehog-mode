import { useEffect, useState } from "react";
import type { Monsoon, MonsoonPhase } from "./Monsoon";

const ICON_COLORS: Record<string, string> = {
  y: "#f2d15c",
  w: "#f3ead8",
  b: "#8fc7ea",
  g: "#aab3cc",
  r: "#e5484d",
  o: "#f2994a",
};

// Tiny pixel-art icons, one character per pixel
const ICONS: Record<MonsoonPhase, string[]> = {
  clear: [
    "....y....",
    ".y.....y.",
    "...yyy...",
    "..yyyyy..",
    "y.yyyyy.y",
    "..yyyyy..",
    "...yyy...",
    ".y.....y.",
    "....y....",
  ],
  drizzle: [
    ".........",
    "...www...",
    "..wwwww..",
    ".wwwwwww.",
    "wwwwwwwww",
    ".........",
    ".b..b..b.",
    ".........",
    "..b..b...",
  ],
  downpour: [
    "...ggg...",
    "..ggggg..",
    ".ggggggg.",
    "ggggggggg",
    "....yy...",
    "...yy....",
    "..yyyy...",
    "....yy...",
    "...y.....",
  ],
  clearing: [
    ".........",
    "..rrrrr..",
    ".rooooor.",
    "royyyyyor",
    "roy...yor",
    "roy...yor",
    ".........",
    ".........",
    ".........",
  ],
};

const label = (phase: MonsoonPhase, secondsLeft: number): string => {
  switch (phase) {
    case "clear":
      return `monsoon in ${secondsLeft}s`;
    case "drizzle":
      return "drizzle";
    case "downpour":
      return "downpour";
    case "clearing":
      return "clearing up";
  }
};

function ForecastIcon({ phase }: { phase: MonsoonPhase }) {
  const rows = ICONS[phase];
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rows.map((row, y) =>
        row
          .split("")
          .map((cell, x) =>
            cell === "." ? null : (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width={1}
                height={1}
                fill={ICON_COLORS[cell]}
              />
            )
          )
      )}
    </svg>
  );
}

/** The weather forecast, in the arena's HUD. */
export function Forecast({ monsoon }: { monsoon: Monsoon }) {
  const [forecast, setForecast] = useState(monsoon.forecast);
  useEffect(() => {
    const tick = setInterval(() => setForecast(monsoon.forecast), 250);
    return () => clearInterval(tick);
  }, [monsoon]);

  return (
    <span className="ArenaHUD__mod">
      <ForecastIcon phase={forecast.phase} />
      {label(forecast.phase, forecast.secondsLeft)}
    </span>
  );
}
