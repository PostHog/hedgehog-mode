# Changelog

## 2026-12-08

- Accessories come in colours: every accessory can be worn in any of the hedgehog's colours (a red beret is `beret` in `red`, not another PNG). A coloured accessory is saved as `{ id, color }` in the existing `accessories` list (uncoloured ones stay plain ids), so existing saved configs load unchanged and sync like everything else (via `@posthog/hedgehog-mode@0.1.0`)
- The customization UI (popup and in-page) now treats accessories as slots: one scrolling row each for headwear, eyewear and other, with a colour picker under whatever's worn. Sections run colours, accessories, skins, flags
- The in-page customization panel is wider and no longer slides off the right edge of the screen when opened next to a hedgehog standing there

## 2026-07-21

- Keep the hedgehog off the top strip of the window: platform discovery now ignores the top 100px, so he no longer perches on sticky headers/nav bars where he's clipped against the top edge (`platforms.viewportPadding.top`)
- Persist engine state (including in-page customization) via `chrome.storage.sync` instead of the host page's `localStorage`, so it survives navigation across origins and syncs across windows and sessions (via `@posthog/hedgehog-mode@0.0.54`'s new `onStateChange` config hook)
- Replaced the hand-built popup customization grid with the engine's own `HedgehogCustomization` component (the same UI as the in-page "Customize me!" panel), so the popup and in-page editing stay identical for free — and gained the friends section. The extension shell keeps the global-enable, per-site-disable, and interactions toggles
- Added a friend hedgehog? They now persist and sync like the main one
- Engine change (`@posthog/hedgehog-mode@0.0.54`): `HedgehogCustomization` takes `assetsUrl` directly instead of a whole `HedgeHogMode` instance, so the UI can render without a running game (`game` still accepted, deprecated)

## 2026-06-24

- Use `@posthog/hedgehog-mode@0.0.53`, which externalizes pixi.js for MV3 / strict-CSP compatibility ([PostHog/hedgehog-mode#30](https://github.com/PostHog/hedgehog-mode/pull/30))
- Added a pnpm/esbuild build step that bundles the content script and popup (`pnpm install && pnpm build`)
- Patched pixi.js for MV3 / strict-CSP pages: eval-free shaders (`pixi.js/unsafe-eval`) and main-thread texture loading (no blob Web Worker)
- Added Hogzilla and Ghost skins, `rainbow` color, Spiderhog web-slinging, in-page message bubbles, cheat sheet, and extra secret codes (`spawn`, `chaos`, `hello`, `giant`, `tiny`, `slow`, `fast`, `cheatcodes`, `death`)
- Popup previews now render from the engine's spritesheet via `StaticHedgehog`
- Updated the extension icon

## 2026-01-30

- Per-site toggle to disable hedgehog on specific websites
- Sound effects for jump, land, and fire (Web Audio API)
- Spiderhog web line visual during web-slinging
- Cross-tab config sync via `chrome.storage.onChanged`
- ARIA labels, focus outlines, keyboard navigation
- Extracted shared constants into `shared.js`
- Replaced magic numbers with named constants
- Deduplicated accessory selection logic
- Larger preview grid items
- Fixed global enable and per-site toggle interfering with each other
- Fixed hedgehog teleporting after browser lag spikes

## 2026-01-24

- Added demo GIF to README

## 2026-01-23

- Animated hedgehog buddy on any website
- Drag, throw, walk, jump, and double jump
- Spiderhog, Robohog skins and 10 color filters
- 16 accessories (headwear, eyewear, other)
- Secret keyboard codes
- Settings persist via `chrome.storage.sync`
- Dark theme popup with preview card
- Skin, color, and accessory grids
- Toggle pills for options
- Optimized animation loop with FPS throttling
- Cached ground element queries, sprite URLs, and filter values
