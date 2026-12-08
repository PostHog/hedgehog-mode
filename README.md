# 🦔 Hedgehog Mode

> Tiny hedgehogs. Living on your website. Walking around, jumping off your buttons, occasionally wearing top hats.

A playful PixiJS-powered hedgehog game you can drop into any React app. Your DOM elements become the platforms — buttons, cards, headings, whatever you point a CSS selector at — and the hedgehogs do the rest. PostHog uses it as the in-product mascot. Now it can live on your site too.

[**▶ Try the playground**](./playground) · [**🐛 Report a bug**](https://github.com/PostHog/hedgehog-mode/issues)

---

## Get a hedgehog on your site in 60 seconds

### 1. Install

```sh
pnpm add @posthog/hedgehog-mode
# or: npm install @posthog/hedgehog-mode
# or: yarn add @posthog/hedgehog-mode
```

### 2. Make the sprites available

The package ships sprite sheets in `assets/`. They need to be served from a public path your app can reach:

```sh
cp -R node_modules/@posthog/hedgehog-mode/assets public/assets
```

Pop that into a `postinstall` or build script so it stays in sync. (See [`playground/package.json`](./playground/package.json) for an example — look for `copy-assets`.)

### 3. Drop the renderer in

```tsx
"use client";

import { HedgehogModeRenderer, HedgeHogMode } from "@posthog/hedgehog-mode";
import { useState } from "react";

export default function Page() {
  const [game, setGame] = useState<HedgeHogMode | null>(null);

  return (
    <>
      <main>{/* your actual website */}</main>

      <HedgehogModeRenderer
        config={{
          assetsUrl: "/assets",
          platforms: {
            selector: ".border", // anything visible — buttons, cards, h1s
            viewportPadding: { top: 50 },
          },
        }}
        onGameReady={setGame}
      />
    </>
  );
}
```

That's it. Refresh, and watch a hedgehog wander across your homepage.

> 💡 **Tip:** the `selector` is the secret. Point it at the elements you want hedgehogs to walk on. `button, .card, h1` is a fun starting point.

---

## Style your hedgehog

Five skins, ten colours, and a wardrobe of accessories ship out of the box.

| Skins | `default` · `spiderhog` · `robohog` · `hogzilla` · `ghost` |
| Colours | `green` · `red` · `blue` · `purple` · `dark` · `light` · `greyscale` · `sepia` · `invert` · `rainbow` |
| Accessories | top hats, glasses, capes, party gear — `HedgehogActorAccessoryOptions` has the full list |

A pre-built picker is included if you want users to dress their own hedgehog:

```tsx
import { HedgehogCustomization } from "@posthog/hedgehog-mode";

<HedgehogCustomization game={game} config={config} setConfig={setConfig} />;
```

### Just the options, no engine

Option lists, the flag registry and the `HedgehogActorOptions` type also live
at `@posthog/hedgehog-mode/config`, which imports nothing: no pixi, no React,
no physics. Use it for settings screens, stories, validation or schema
generation, and keep the engine behind a lazy `import()`.

```ts
import {
  HedgehogActorColorOptions,
  HedgehogActorSkinOptions,
  type HedgehogActorOptions,
} from "@posthog/hedgehog-mode/config";
```

The root entry re-exports all of it, so existing imports keep working.

---

## Controls

The hedgehog with `player: true` takes keyboard input. Everyone else wanders on
their own.

| Action                         | Keys                                           |
| ------------------------------ | ---------------------------------------------- |
| Walk                           | `W` `A` `S` `D` or the arrow keys              |
| Jump (twice for a double jump) | `W` / `↑` / `space`                            |
| Drop through a platform        | `S` / `↓`                                      |
| Run                            | hold `shift` while walking                     |
| Moonwalk                       | hold `alt` (`⌥ option` on a mac) while walking |
| Breathe fire (hogzilla only)   | `F`                                            |
| Climb a web (spiderhog only)   | `W` / `S` while slung                          |

> 💡 **Tip:** type `cheatcodes` at the page and the hedgehog will recite this
> list himself — along with all the easter eggs.

---

## Just want a static one?

For avatars, lists, or anywhere you don't need a full game loop, use `StaticHedgehog`:

```tsx
import { StaticHedgehog } from "@posthog/hedgehog-mode";

<StaticHedgehog
  options={{ id: "me", skin: "spiderhog", accessories: ["top-hat"] }}
  size={64}
  assetsUrl="/assets"
/>;
```

Same skins, colours, and accessories — no physics, no animation, no fuss.

---

## Compatibility

- **React** 18 or 19 (peer dependency)
- **Next.js** 14, 15, 16 — App Router or Pages
- The renderer is client-only, but importing from a server component is safe (it lazy-loads `react-shadow`)

### Next.js 16 + Turbopack gotcha

Next 16 ships its own vendored React canary. With Turbopack, that vendored `react` can get paired with your installed `react-dom`, and React 19 will throw `Incompatible React versions`. Two ways out:

1. Run with `--webpack` (`next dev --webpack`, `next build --webpack`).
2. Pin `react`/`react-dom` to the canary version Next ships, e.g. via `pnpm.overrides`:

   ```json
   "pnpm": {
     "overrides": {
       "react": "19.3.0-canary-3f0b9e61-20260317",
       "react-dom": "19.3.0-canary-3f0b9e61-20260317"
     }
   }
   ```

   Bump these whenever you upgrade Next. Check the version with `cat node_modules/next/dist/compiled/react/package.json | jq -r .version`.

---

## Contributing

Want to add a skin, fix a bug, or just poke around?

Use Node.js 24.22.3 and pnpm 10.29.3. The repository includes an `.nvmrc` for the Node.js version.

```sh
pnpm install
pnpm dev      # builds the lib in watch mode + runs the playground at http://localhost:8002
pnpm build    # builds lib then playground
```

Repo layout:

- [`hedgehog-mode/`](./hedgehog-mode) — the published library
- [`playground/`](./playground) — Next.js demo app (the easiest way to try changes)
- [`texturepacker/`](./texturepacker) — sprite-sheet generation tooling

Every flag the hedgehog can hold is generated from a few lines of code in
[`texturepacker/flag-generator/countries/`](./texturepacker/flag-generator/countries),
not drawn by hand. Edit the spec, then:

```sh
pnpm flags:preview /tmp/f.png --only nepal   # preview without writing anything
pnpm flags                                   # regenerate the flags and repack the sprite sheet
pnpm flags:check                             # what CI runs: is anything stale?
```

PRs welcome. Bonus points for new accessories.

## License

MIT — go forth and hedgehog.
