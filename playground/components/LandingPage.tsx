// A small fake SaaS landing page, so hedgehog mode (and hog wars) run against
// something shaped like a real website: lots of ordinary little components, at
// lots of different heights, on a page that scrolls.
//
// Anything with the `border` class is a platform (see `platforms.selector` in
// app/page.tsx), like a real site where every chip, card and button is
// furniture. Platforms are one-way, and a hog jumps ~150px (more with a double
// jump), so the steps here are kept to 30-80px: everything is climbable.
//
// It's also the control panel: the orange buttons do the thing they say, and
// every other button does something stupider.

import Link from "next/link";
import { useState } from "react";
import { Button } from "./Button";

const ORANGE = "#f54e00";
const chip = "border border-gray-300 rounded-md bg-white";
const tile = "border border-gray-200 rounded-lg bg-white shadow-sm";
const primary =
  "border border-transparent rounded-md px-4 py-2 text-sm font-medium text-white";
const ORANGE_BG = { backgroundColor: ORANGE };
// One above `.GameContainer--hogwars`; the game's own UI still wins the tie.
const aboveTheWar = "relative z-[2147483001]";

export type LandingActions = {
  running: boolean;
  toggleRunning: () => void;
  hogWars: boolean;
  toggleHogWars: () => void;
  spawn: (count: number) => void;
  spawnEachSkin: () => void;
  talk: () => void;
  hundy: () => void;
  fullGame: () => void;
  toggleDebug: () => void;
};

/** A button that swaps its label for the hedgehog's honest take, and back. */
function Quip({
  label,
  quip,
  className,
  style,
}: {
  label: string;
  quip: string;
  className: string;
  style?: React.CSSProperties;
}) {
  const [said, setSaid] = useState(false);
  return (
    <Button className={className} style={style} onClick={() => setSaid(!said)}>
      {said ? quip : label}
    </Button>
  );
}

const TITLE = "HEDGEHOG MODE";

// Little UI snippets floating around the hero, like every SaaS hero has.
// Positions are % of the hero, so they spread at different heights.
const SNIPPETS: [string, React.CSSProperties][] = [
  ["▲ 12% weekly active hogs", { left: "2%", top: "18%" }],
  ["flag on_fire: true", { right: "4%", top: "10%" }],
  ["replay: hog fell off navbar", { left: "6%", top: "52%" }],
  ["🍕 3.2k pizzas", { right: "1%", top: "44%" }],
  ["p < 0.0001", { left: "14%", top: "80%" }],
  ["error: hedgehog", { right: "12%", top: "74%" }],
];

const CUSTOMERS = ["hogflix", "series b", "spiky ltd", "your mum", "the board"];

const STEPS = [
  ["1", "install the snippet", "one line. the hedgehog does the rest."],
  ["2", "watch the hog", "it walks on your buttons. this is a feature."],
  ["3", "type hogwars", "everyone gets a gun. click to fire."],
  ["4", "ship it", "your users will love it. probably."],
];

const FEATURES = [
  ["product analytics", "funnels, but the funnel is a hedgehog."],
  ["session replay", "watch users rage-click. watch hogs rage-jump."],
  ["feature flags", "ship it behind a flag. then set it on fire."],
  ["experiments", "hedgehogs prefer pizza. p < 0.0001."],
  ["surveys", "the hog already knows how you feel."],
  ["data warehouse", "where the hedgehog hides the data."],
  ["web analytics", "bounce rate: literal."],
  ["error tracking", "most errors are the hedgehog."],
];
// Columns start at different heights: a staggered grid, not a shelf.
const COLUMN_OFFSETS = [0, 48, 16, 64];

const BARS = [24, 36, 30, 52, 44, 64, 58, 80, 70, 96, 88, 112, 104, 132];

const INTEGRATIONS = [
  "slack",
  "stripe",
  "hubspot",
  "salesforce",
  "bigquery",
  "snowflake",
  "zapier",
  "segment",
  "intercom",
  "github",
  "linear",
  "notion",
  "s3",
  "postgres",
  "the fridge",
];

function Title() {
  // One element per letter, so each is its own little platform, and the gaps
  // are wider than a hog (its hitbox is ~42px), so they can drop between them.
  // Borders are transparent: it reads as a plain heading, not a row of tiles.
  return (
    <h1 className="flex flex-col items-center gap-4 text-6xl md:text-8xl font-bold">
      {TITLE.split(" ").map((word) => (
        <span key={word} className="flex gap-x-8 md:gap-x-14">
          {word.split("").map((letter, i) => (
            <span key={i} className="border border-transparent leading-none">
              {letter}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

export function LandingPage({ actions }: { actions: LandingActions }) {
  return (
    <div className="min-h-screen bg-[#f7f7f4] text-gray-900">
      <nav className="border-b border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center gap-6 text-sm">
          <span className="font-bold">hedgehog mode</span>
          <Link href="/config" className="text-gray-600 hover:text-gray-900">
            config
          </Link>
          <Link
            href="/static-rendering"
            className="text-gray-600 hover:text-gray-900"
          >
            static rendering
          </Link>
          <Link href="/game" className="text-gray-600 hover:text-gray-900">
            game
          </Link>
          <Quip
            label="pricing"
            quip="free. the hedgehog bills in pizza."
            className="text-gray-600 hover:text-gray-900"
          />
          {/* Hog wars lifts the game over the page (clicks fire), so these two
              sit above it: you can always log out or call a ceasefire. */}
          <Button
            className={`${chip} ${aboveTheWar} ml-auto px-3 py-1`}
            onClick={actions.toggleRunning}
          >
            {actions.running ? "log out" : "log in"}
          </Button>
          <Button
            className={`${aboveTheWar} border border-transparent rounded-md px-3 py-1 text-white`}
            style={ORANGE_BG}
            onClick={actions.toggleHogWars}
          >
            {actions.hogWars ? "ceasefire" : "start a war"}
          </Button>
        </div>
      </nav>

      <header className="relative max-w-6xl mx-auto px-6 pt-20 pb-16 flex flex-col items-center text-center">
        {SNIPPETS.map(([text, position], i) => (
          <span
            key={text}
            className={`${tile} drift absolute hidden lg:block px-3 py-1.5 text-xs text-gray-600`}
            // Each at its own pace and phase, so they don't bob in step.
            style={{
              ...position,
              animationDuration: `${5 + i * 0.9}s`,
              animationDelay: `${-i * 1.7}s`,
            }}
          >
            {text}
          </span>
        ))}
        <span className={`${chip} px-2.5 py-0.5 text-xs text-gray-600 mb-8`}>
          new: hog wars. type <code>hogwars</code>
        </span>
        <Title />
        <p className="max-w-lg text-gray-600 mt-8">
          the product analytics tool your hedgehog actually wants you to use.
          probably.
        </p>
        <div className="flex flex-wrap justify-center items-start gap-3 mt-8 max-w-3xl">
          <Quip
            label="start for free"
            quip="i don't know, you're already started. this is the whole product. what did you think this would do?"
            className={`${primary} max-w-xs`}
            style={ORANGE_BG}
          />
          <Button
            className={primary}
            style={ORANGE_BG}
            onClick={() => actions.spawn(1)}
          >
            spawn a hog
          </Button>
          <Button
            className={primary}
            style={ORANGE_BG}
            onClick={() => actions.spawn(100)}
          >
            spawn 100 hogs
          </Button>
          <Button
            className={primary}
            style={ORANGE_BG}
            onClick={actions.spawnEachSkin}
          >
            one of each skin
          </Button>
          <Button
            className={primary}
            style={{ backgroundColor: "#2f8f3a" }}
            onClick={actions.hundy}
          >
            hundy
          </Button>
          <Button
            className={primary}
            style={{ backgroundColor: "#c22324" }}
            onClick={actions.fullGame}
          >
            full game
          </Button>
          <Button
            className={`${chip} px-4 py-2 text-sm font-medium`}
            onClick={actions.talk}
          >
            talk to a hog
          </Button>
        </div>
        <div className="flex flex-wrap justify-center gap-2 mt-12 text-xs text-gray-500">
          {CUSTOMERS.map((name) => (
            <span key={name} className={`${chip} px-2 py-0.5`}>
              {name}
            </span>
          ))}
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-6 pb-24">
        <h2 className="text-sm font-semibold text-gray-600 mb-6">
          how it works
        </h2>
        {/* Each step sits lower than the last: a staircase down the page. */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {STEPS.map(([n, title, body], i) => (
            <div
              key={n}
              className={`${tile} p-4`}
              style={{ marginTop: i * 56 }}
            >
              <div className="text-xs font-semibold" style={{ color: ORANGE }}>
                step {n}
              </div>
              <h3 className="text-sm font-semibold mt-1">{title}</h3>
              <p className="text-xs text-gray-500 mt-1">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-6 pb-24 grid grid-cols-2 md:grid-cols-4 gap-4 items-start">
        {COLUMN_OFFSETS.map((offset, column) => (
          <div
            key={column}
            className="flex flex-col gap-4"
            style={{ marginTop: offset }}
          >
            {FEATURES.filter((_, i) => i % 4 === column).map(
              ([title, body]) => (
                <div key={title} className={`${tile} p-4`}>
                  <h3 className="text-sm font-semibold">{title}</h3>
                  <p className="text-xs text-gray-500 mt-1">{body}</p>
                </div>
              )
            )}
          </div>
        ))}
      </section>

      <section className="max-w-4xl mx-auto px-6 pb-24">
        <div className={`${tile} p-6`}>
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">weekly active hogs</h2>
            <span className="text-xs text-gray-500">last 14 weeks</span>
          </div>
          <div className="flex items-end gap-2 h-40 mt-6 border-b border-gray-200">
            {BARS.map((height, i) => (
              <div
                key={i}
                className="border border-transparent rounded-t flex-1"
                style={{
                  height,
                  backgroundColor: i === BARS.length - 1 ? ORANGE : "#c7d2fe",
                }}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-6 pb-24 text-center">
        <h2 className="text-sm font-semibold text-gray-600 mb-4">
          integrates with everything (the hedgehog has opinions)
        </h2>
        <div className="flex flex-wrap justify-center gap-x-2 gap-y-4 text-xs">
          {INTEGRATIONS.map((name) => (
            <span key={name} className={`${chip} px-2.5 py-1`}>
              {name}
            </span>
          ))}
        </div>
      </section>

      <footer className="border-t border-gray-200 py-8 pb-24 text-center text-xs text-gray-500">
        no hedgehogs were harmed. several footers were.
        <div className="mt-4">
          <Button
            className={`${chip} px-3 py-1 font-medium`}
            onClick={actions.toggleDebug}
          >
            debug
          </Button>
        </div>
      </footer>
    </div>
  );
}
