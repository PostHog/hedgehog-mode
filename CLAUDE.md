# CLAUDE.md

Guidance for agents working in this repo. (The hedgehog is watching. Be cool.)

## What this is

`hedgehog-mode` is the bouncy, physics-driven hedgehog that scurries around
PostHog. It's a [Pixi.js](https://pixijs.com) (rendering) + [Matter.js](https://brm.io/matter-js/)
(physics) overlay shipped as an npm package, with a Next.js playground for
poking at it.

pnpm monorepo:

- `hedgehog-mode/` — the published library (`@posthog/hedgehog-mode`).
- `playground/` — Next.js app for local development (port `8002`).
- `hedgehog-mode-anywhere/` — MV3 browser extension that drops the hedgehog
  onto any website. Private; consumes the library via `workspace:*` (esbuild, not vite).
- `texturepacker/` — source sprite frames, packed into `hedgehog-mode/assets/sprites.{png,json}`.
- `e2e/` — Playwright tests that run the engine in a real browser under a strict CSP.
  Private; see "The CSP tests" below.

## Dev workflow

From the repo root:

```bash
nvm use        # Node.js 24 LTS
pnpm dev      # runs the library watcher AND the playground together
```

This runs `pnpm -r --parallel --no-bail run dev`:

- the library builds via `vite build --watch` (emits `dist/` on change),
- the playground runs `next dev -p 8002` and hot-reloads it (the package is in
  `transpilePackages`, so Next picks up library rebuilds),
- `--no-bail` means if one process dies (e.g. the port's taken) it doesn't kill
  the other or exit the command — so it won't crash-loop. The watchers
  pause-on-error and resume on the next save. Don't reintroduce a blocking
  pre-build or `&&` chaining here; that's what made it loop before.

Other commands:

```bash
pnpm lint                          # oxlint, from the repo root
pnpm format                        # oxfmt, from the repo root
pnpm test                          # vitest, from the repo root
pnpm test:e2e                      # Playwright CSP tests (needs `pnpm --dir e2e run test:install` once)
pnpm --dir hedgehog-mode build     # vite build
```

Tip: in the running app, press `ctrl+d` five times to toggle the Matter.js
debug renderer (bodies, constraints, velocities).

### The browser extension

`hedgehog-mode-anywhere/` bundles the library's `dist/`, so the library must be
built first. It's kept out of `pnpm dev` on purpose — esbuild can't resolve the
engine before its first emit, and a blocking pre-build is what crash-looped the
dev loop before. Develop it alongside a running `pnpm dev` (which keeps `dist/`
fresh):

```bash
pnpm --dir hedgehog-mode-anywhere watch
```

Load `hedgehog-mode-anywhere/artifacts/chrome/` as an unpacked extension and reload after each rebuild. Run `pnpm --dir hedgehog-mode-anywhere run:firefox` for a temporary Firefox profile. Root `pnpm build` covers both extension artifacts, so CI catches breakage.

The extension's `.jsx` is untyped and esbuild doesn't type-check, so
`hedgehog-mode-anywhere/api-contract.ts` pins the slice of the library API the
extension consumes; `tsc --noEmit` (part of its `build`) fails if a `workspace:*`
engine change drifts that surface. Keep the contract in sync with actual usage.

### The CSP tests

`e2e/` guards the one failure mode the unit tests structurally cannot reach: pixi compiling
shaders, uniform setters, UBO sync or particle updates with `new Function`. That only happens
against a real WebGL context, so it needs a real browser.

```bash
pnpm --dir e2e run test:install   # once — downloads Playwright's chromium
pnpm test:e2e
```

Four routes, all served by `e2e/server.mjs` with the CSP set on the wire:

| Route               | Bundle                   | Policy                                       |
| ------------------- | ------------------------ | -------------------------------------------- |
| `/`                 | plain library            | `script-src 'self'; worker-src 'self' blob:` |
| `/extension`        | `pixi-eval-free` patches | `script-src 'self'; worker-src 'self' blob:` |
| `/extension-strict` | `pixi-eval-free` patches | `script-src 'self'`                          |
| `/arena`            | `pixi-eval-free` patches | `script-src 'self'`                          |

Two things about this are load-bearing, so don't "simplify" them away:

- **The eval probe (`e2e/fixtures/probe.js`) must stay a page-authored external file.** CDP's
  `Runtime.evaluate` is exempt from CSP, so a probe injected by the test reports "allowed"
  even when the header is live — and then every other assertion passes against a page with no
  CSP at all. The spec asserts the probe was blocked _before_ it asserts anything about pixi.
- **`worker-src` falls back to `script-src`, not `default-src`.** A bare `script-src 'self'`
  therefore also blocks pixi's blob-URL texture worker, and the engine then hangs in
  `render()` with no error at all. That's why the first two routes grant the worker: it keeps
  a worker problem from masquerading as an eval problem. `/extension-strict` takes it away on
  purpose, because that is what MV3 does — the extension survives it by setting
  `loadTextures.config.preferWorkers = false`. `/arena` renders the full game (`HogWarsArena`,
  with React, the lazy chunk and its sounds) under that same policy, since the extension can
  open it over any site.

The eval-stripping patch list lives in `hedgehog-mode-anywhere/pixi-eval-free.mjs`, shared by
the extension build and the e2e fixtures. Each patch matches a pixi file **by path**, so a
pixi upgrade that renames one makes it silently stop applying. The plugin therefore fails the
build when any patch matched nothing — pixi 8.20.1 renamed `createUboSyncFunction.mjs` to
`compileBufferSync.mjs` and that guard is what caught it. If it fires, check whether the
`new Function` is really gone in the new version before deleting a patch.

## Architecture

Everything on screen is a `GameElement` (see `src/types.ts`) held in
`game.elements` and ticked every frame via `update()`.

- `src/actors/Actor.ts` — base class: rigid body + animated sprite, drag, the
  per-frame sprite/hitbox sync.
- `src/actors/Hedgehog.ts` — the star. Movement, jumping, fire, death, colour.
- `src/actors/hedgehog/` — the hedgehog's collaborators, deliberately split out
  so `Hedgehog.ts` doesn't become a 700-line god class again:
  - `ai.ts` — idle wandering behaviours.
  - `controls.ts` — keyboard input.
  - `interface.ts` — the speech bubbles + easter-egg cheat sheet (and the
    canonical source of the hedgehog's **voice** — read it before writing PRs).
  - `colors.ts` — colour → `ColorMatrixFilter` map.
  - `skins.ts` — `HEDGEHOG_SKINS` registry: per-skin physics, jump, render,
    collision and accessory tuning. **Add skin behaviour here, not as
    `if (skin === ...)` branches in the actor.**
  - `abilities.ts` — active per-skin behaviours (spiderhog web-slinging,
    hogzilla fireball). A skin's `createAbility` returns one of these.
  - `shadow.ts` — the shadow on whatever ground or platform is under him,
    shrinking and fading with height. Skin frames carry **no baked-in
    shadow**; draw new ones without it.
- `src/items/` — standalone entities: `Flame`, `SpiderWebActor`, `Ground`,
  `SyncedPlatform`, `Accessory`, `Collectibles` (pizzas and weapons to pick up). Self-fading visual entities (flames, webs)
  follow the `FlameActor` pattern: own your Matter bodies + Pixi objects, fade
  with `gsap`, and clean up in `beforeUnload()` (the engine only auto-removes a
  single `rigidBody`/`sprite`).
- `src/hogwars/` — the lazy Hog Wars chunk. `Armory` is everything weapons
  and projectiles ask of the game; `HogWars` (a round, with rules, bots and a
  scoreboard) and `FreePlay` (weapons picked up as collectibles: limited ammo
  shown over the head, a click or `f` fires at the mouse, knockouts respawn)
  both extend it. Weapon code takes an `Armory`, never the session. Holding
  the trigger on a grenade draws its lob (`drawLob`, from `flightPath` in
  `aim.ts`) and throws on release, in both. Typing `gun`, `bazooka` or
  `grenade` arms the player, in both too.
- `src/mods/` — Hog Wars mods (Monsoon so far), on a page and in the arena. A
  mod gets a `ModContext` and runs as a `GameElement` for one fight; give it
  what it needs through the context, never an `if (mod === ...)` in the
  engine. `mods/settings.ts` is all the main bundle should import.
- `src/sprites/sprites.ts` — loads the packed spritesheet; animations are keyed
  like `skins/<skin>/<action>/tile`.
- `src/config/` — the hedgehog's options as plain data, published on its own
  as `@posthog/hedgehog-mode/config`: skins, colours, the accessory registry,
  `HedgehogActorOptions`, and `flags.ts` (the `HedgehogActorFlags` registry:
  name, ISO code and search aliases for every UN member and observer, Taiwan,
  Kosovo, the UK home nations, the EU and UN, territories with their own flag,
  and the globe).

### The config boundary (read before touching `src/config/`)

`src/config/` imports **nothing from outside `src/config/`**, not even a type.
Hosts import it without the engine (settings screens, stories), and PostHog
generates its JSON schema from `HedgehogActorOptions`. One field typed with
`HedgehogActor` drags pixi into that type graph, and pixi's mixin types crash
`ts-json-schema-generator`. That's what 0.1.0 shipped (the catherine wheel's
`createAbility`).

So behaviour keyed by config lives on the engine side: `HEDGEHOG_SKINS`
(`skins.ts`) for skins, `ACCESSORY_ABILITIES` (`accessory-abilities.ts`) for
accessories. Need a helper inside config? Write it there, don't import
`misc/utils`. It's enforced three ways:

- oxlint `no-restricted-imports` on `src/config/**` (editor feedback),
- `test/config-boundary.test.ts`: TypeScript resolves everything
  `src/config/index.ts` reaches, types included, and fails on anything outside
  the folder,
- `pnpm --dir hedgehog-mode check:package` (CI, after build): publint,
  arethetypeswrong across node10/node16/bundler resolution, and a check that
  the built `dist/config.js` and `dist/config.d.ts` import nothing.

### Package shape

`exports` has `.` (everything), `./config` (data only), `./assets/*` and
`./package.json`. Conditions are `types` + `default`, not `import`: posthog's
Jest resolves with `require` while transforming the ESM. Types are rolled up
into one `.d.ts` per entry (`rollupTypes`), so there are no relative imports to
break node16 resolvers. A new public subpath needs a vite `lib.entry`, an
`exports` key and a `typesVersions` key (for node10 resolvers like
posthog.com's).

### Adding sprites (and flags)

You don't need TexturePacker. Drop the PNG under `texturepacker/assets/` and run
`node texturepacker/append-to-atlas.mjs`: it appends anything missing to
`hedgehog-mode/assets/sprites.{png,json}` and redraws packed sprites whose
source changed, without moving existing frames. It writes the JSON in
TexturePacker's exact layout (and refuses to run if the current file doesn't
round-trip), so the diff is only ever the new frames. `--check` lists what's
stale without writing. A sprite that changes size is moved to a fresh spot
(its old slot stays empty until a full repack).

Flag cloths are 31x21 and every one is **generated**, not drawn: each country
is a few lines of a small DSL (`texturepacker/flag-generator/draw.mjs`) in
`texturepacker/flag-generator/countries/*.mjs`. Fields and big shapes (stripes,
bands) are vectors on a 30x20 design canvas; anything that has to be
symmetric or crisp uses the `pixel*` primitives, which work in whole interior
pixels (29x19, so column 14 and row 9 — `MID_X`, `MID_Y` — are true centres)
and are symmetric by construction:

- `pixelStar` (any size; hand-drawn up to 7px), `pixelDisc`, `pixelRing`,
  `pixelCrescent` (the standard moon), `pixelRect`;
- `pixelCross` / `nordicCross` (equal arms, even fimbriation);
- `pixelUnionJack` (what `ensign()` puts in its 15x11 canton);
- `pixelStarRing` (a ring of stars with even gaps, like the EU's);
- `pixelHoistTriangle` (the hoist triangles of Sudan, Comoros, ...);
- `cellsWhere` + `pixelCells` for shapes easier to describe than draw (a
  Y, a sail), and `mirrorHalves` for symmetric hand-drawn emblems.

The country files hold only specs. Anything a spec needs beyond the DSL — a
shared sun grid, a geometry helper, a one-off emblem like Korea's taegeuk —
lives in `texturepacker/flag-generator/helpers.mjs`, documented with the
flag(s) it's for. Put new helpers there, not in a country file.

The design canvas maps onto the interior unevenly, so a vector star, circle or
triangle comes out a pixel lopsided (or leaves a stray pixel where a stripe
boundary falls mid-row); reach for the pixel version first. `pixels()` is for
hand-placed detail. To add or fix one:

```bash
pnpm flags:preview /tmp/f.png --only nepal   # eyeball it (writes nothing)
pnpm flags                                   # regenerate every cloth + repack the atlas
pnpm flags:check                             # CI: fails if a cloth or the atlas is stale
```

Then add it to `src/config/flags.ts`; a test fails if a cloth and the registry disagree.
Never hand-edit a cloth PNG: `pnpm flags` overwrites it, and `flags:check`
(run in CI) fails on any cloth that doesn't match its spec.

Coordinates: Matter world space and Pixi stage space are both screen pixels, so
pointer/`clientX` positions map 1:1 — no transforms needed.

## Conventions

- TypeScript, Oxfmt, Oxlint. Match the surrounding style; keep new skin/item
  logic out of the actor when a registry/entity fits.
- Always run `pnpm build` (or at least `tsc --noEmit`) before declaring done —
  the build runs the dts plugin and will catch type errors.

## Writing PRs (important)

The hedgehog has _opinions_ about lazy PRs — one of its actual in-app barbs is
"the pr is just _fix_ with no description." So don't be that PR.

**PR descriptions should be fun and written in the spirit of the project** —
the same dry, lowercase, startup-satire voice the hedgehog uses in
`interface.ts` (self-deprecating, PostHog/VC in-jokes, the occasional jab at
ben). Lean into the theme of whatever you changed (webs, fire, physics...).

But fun ≠ useless. A good PR here still clearly covers **what changed, why, and
how it was tested** — just wrapped in personality. Think "patch notes written
by a sarcastic hedgehog," not "wall of corporate bullet points" and not
"single emoji." Markdown headings, short sections, a bit of flair.
