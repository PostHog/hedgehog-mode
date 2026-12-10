import { HedgeHogMode } from "../../hedgehog-mode";
import { MonsoonPhase } from "../../mods/monsoon/Monsoon";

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
      return `Monsoon in ${secondsLeft}s`;
    case "drizzle":
      return "Drizzle";
    case "downpour":
      return "Downpour";
    case "clearing":
      return "Clearing up";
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
            ),
          ),
      )}
    </svg>
  );
}

/** Weather forecast chip for the Monsoon mod. Renders nothing when the mod is off. */
export function MonsoonForecast({ game }: { game: HedgeHogMode }) {
  const forecast = game.world.monsoon?.forecast;
  if (!forecast) {
    return null;
  }

  return (
    <div className="Forecast text-beige flex flex-row gap-2 items-center">
      <ForecastIcon phase={forecast.phase} />
      <span>{label(forecast.phase, forecast.secondsLeft)}</span>
    </div>
  );
}
