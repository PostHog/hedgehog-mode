# Hog Wars spec

The hedgehog gets a gun. This is the plan for rebuilding Hog Wars (the May 2025 hackathon
game on the `the-game` branch) on top of `main`. The aim is to keep plain hedgehog mode
working exactly as it does now, with everything Hog Wars adds on top.

## Why rebuild instead of merging `the-game`

`the-game` is a fork of hedgehog mode, not a mode built on top of it:

- It replaces the overlay UI, customization, state persistence and platform sync.
- It deletes the tests.
- `main` has moved 51 commits since. A test merge conflicts in 31 files, including the
  sprite atlas.
- It has real bugs: pause doesn't pause, projectiles overwrite Matter body ids, listeners
  leak, armless sprites never load, and restart never resets.

Meanwhile `main` already has most of the parts a combat game needs:

- health, damage, and death into a ghost
- the `f`-key ability interface (hogzilla's fireball is already a projectile)
- a held-prop system that follows the body frame by frame (flags)
- DOM-synced platforms
- `ShovedElement` for knocking page elements around
- the `chaos` horde
- CSP-safe rendering

We keep `the-game`'s art, sounds, copy and a few ideas. We drop its code.

## Decisions

| Topic                   | Decision                                                                                                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overlay input           | Click (or hold) to fire at the cursor; the hog always faces the mouse. During a fight the overlay takes pointer events, so clicks don't reach the page (the HUD and dialog still work) and hogs can't be dragged. Space and w/↑ jump; `f` also fires. |
| Who fights              | Everyone against everyone. The HUD shows a **you vs everyone else** tally: your knockouts against the times you've been knocked out. A short leaderboard sits under it.                                                                               |
| Respawns                | In Hog Wars a knocked-out hog drops back in after a few seconds as the same actor, keeping its outfit. That keeps saved friends and the player intact. Outside Hog Wars, death works as it always has.                                                |
| Arena (P3)              | Single screen for v1. No camera, so Matter and Pixi stay in screen space.                                                                                                                                                                             |
| Weapon art              | Floating weapon, no armless bodies. `the-game`'s `-held` sprites already include a paw gripping the weapon and are drawn in the hog's 80px frame. Laid over the normal body, they read well on every skin.                                            |
| Packaging               | One package. Hog Wars is a lazy `import()` chunk, so overlay users who never fight don't pay for it. esbuild (the extension) inlines it.                                                                                                              |
| Physics                 | Keep Matter.js.                                                                                                                                                                                                                                       |
| Existing PRs (#34, #69) | #34 (Punch, closed) isn't part of this work. #69 (Monsoon) is the source for P4: see P4.                                                                                                                                                              |

## Phases

Each phase can merge to `main` on its own. **The merge milestone is the end of P2.**

### P0: engine groundwork (no visible change)

- [x] `GameClock`: `after` / `every`, advanced by the scaled frame delta. `setSpeed(0)`
      freezes gameplay timers, and `slow` / `fast` scale them. Migrated: AI decisions, fire,
      rampage, flame and accessory fades, and the `f` auto-fire.
- [x] A typed event bus (`game.events`) with `damage`, `death` and `hogwars` (start/stop). No `pickup` event yet: nothing listens
      for one.
- [x] Collision dispatch looks elements up through a cached `WeakMap`, not a scan per pair.
- [x] Removal is idempotent: a second `removeElement` is a no-op. Removed elements are skipped
      for the rest of the frame.
- Deferred until something needs it:
  - an input-intent struct (P2, for the path follower)
  - fixed render layers (P3, for the arena background)
  - `game.bounds` (P3)

### P1: Hog Wars in the browser ("chaos with guns")

- [x] **Toggles:** the `hogwars` cheat, `game.startHogWars()` / `stopHogWars()`, a dialog
      button and a playground button. The module is a lazy chunk.
- [x] **Weapons registry (`hogwars/weapons.ts`):**
  - gun: a fast bullet, infinite ammo, everyone's default
  - bazooka: a rocket with splash damage
  - grenade: a bouncing pineapple on a fuse
- [x] **Held-weapon rendering.** It follows the body's per-frame offsets like the flag does, and
      tilts toward the aim within a clamp.
- [x] **Projectiles.**
  - Bullets and rockets are kinematic, with swept ray hits, so there's no tunnelling and no
    body id juggling.
  - Grenades are Matter bodies, so they bounce.
- [x] **Explosions.** Radial damage with falloff, knockback, a burst of fire, and nearby DOM
      platforms get shoved off the page.
- [x] **Health and damage.** Attributed damage, hit flash, knockback, a health bar over each
      combatant, and KO into respawn.
- [x] **Pickups.**
  - Weapons and pizza spawn on top of visible DOM platforms, or on the ground, and ride along
    with the page as it scrolls.
  - They expire after a while, and when their platform scrolls away.
- [x] **Aim.** The player aims with the mouse (keyboard aim assist was dropped with
      click-to-fire). Lobbed weapons use a ballistic solve; bots lead their targets.
- [x] **Bots (brain v0).**
  - Pick a target, keep a weapon-appropriate range, and seek pickups (with the "stand under
    it and jump" trick).
  - Jump when stuck or when a shot is incoming. Aim error scales with difficulty.
- [x] **HUD.** You vs everyone tally (your KOs vs times you got KO'd), top-3 leaderboard, a
      health bar, current weapon and ammo (as text: the 80px weapon frames are unreadable as
      icons), a ceasefire button, and a difficulty toggle: easy, medium, hard and impossible
      are 5, 10, 20 and 100 bots. It works mid-fight and is remembered in the game state.
- [x] **Exits.** Knocked-out hogs play the full death animation and ghost before they respawn.
      At the ceasefire (or when the difficulty drops) bots wave goodbye and fade out.
- [x] **Input.** Click to fire at the mouse, facing it. `f` also fires. The `fff` cheat is off
      during a fight.

### P2: AI v2 (the merge milestone)

- [x] **Navigation:** a platform graph. Nodes are walkable surfaces (trimmed where a neighbour
      is in the way). Edges are walk, drop, drop-through, jump and double jump, with reachability
      computed from the skin's real jump velocity, gravity and air friction. The graph rebuilds
      when the platform set changes. Dijkstra runs over it, and a path follower turns the plan
      into steering and jumps.
- [x] **Bots take paths:** to pickups, to targets up on other platforms, and when wandering. Level
      with a target, they hold their weapon's range band and strafe.
- [x] **Target spreading:** the nearest hog, with each bot already after one counting as extra
      distance, a bonus for sticking with the current target, and one for revenge.
- [x] **Bonus:** friendly overlay hogs use the nav graph to wander between page elements.
- [x] **Tooling:** the AI debug layer (`ctrl+d` ×5, or the playground's debug button) draws the
      graph and every hog's route. Headless sim tests cover the follower.
- No line of sight: shots always pass through platforms.

### Side quest: a countdown to war

- [x] **Start sequence:** starting hog wars spawns the bots first. A 3, 2, 1 countdown follows,
      and nobody can fire until it ends. Then the fight begins.
- [x] **Overlay:** part of hedgehog mode, so it shows wherever the game runs. Huge 3, 2, 1 over
      the page, each fading out, then HOGWARS flashing three times. It ignores the mouse. Under
      `prefers-reduced-motion`, the flashes are a plain fade.
- [x] **Engine:** the countdown is part of the session. The `hogwars` event on `game.events`
      (already public) reports each phase as a `HogWarsStatus`: `ready` while the bots drop in,
      `countdown` with the seconds left, `fighting`, and `over`. Pages react with
      `game.events.on("hogwars", …)`.

### Side quest: the `hundy` cheat

It rains money. The hogs chase it with P2's path follower.

- [x] **Trigger:** typing `hundy` (it's on the cheat sheet), or `game.startHundy()`.
- [x] **Money rain:** six bills per hog (30 to 120) flutter down from the top of the screen over
      4s, swaying and flipping as they fall. They settle on platforms and the ground, ride along
      when the page scrolls, and fall again if their platform goes.
- [x] **The chase:** every hog not driven by a person drops what it's doing and follows paths to a
      bill at twice the speed (the AI's `pace`, which the nav graph knows about: jump reach depends
      on speed). They spread out over the bills with the same scoring bots pick targets with, and a
      hog that touches a bill grabs it ("+$100").
- [x] **Hype:** speech bubbles, several at once now (one per hog). "the hundy!" comes up most,
      mixed with other excited lines. A new one about every 0.7s, at most four up at a time.
- [x] **The end:** when every bill is grabbed, or 20s in, when any left over fade out. Then the
      hogs go back to whatever they were doing, and one of them says so.
- [x] **During hog wars:** `hundy` ends the fight with its own announcement ("ceasefire. there's
      money on the floor."). The bots stay, unarmed, for the money, and wave goodbye after it.
      Starting hog wars mid-hundy ends the hundy.

### P3: the arena (full-screen game)

- [x] **Entry points:** `HogWarsArena`, a lazy chunk, is the whole game. Render it on a page of
      its own (the playground's `/game`), or open it over the page from the overlay (the dialog's
      Hog wars → Full game, or `game.openArena()`). Over a page it fades in and the page's game
      pauses underneath (no physics, timers or input), so only one game runs at a time. "Back to
      the page" fades it out and the page's game carries on.
- [x] **Terrain:** a seeded heightfield in 6px columns whose tops step in 6px, drawn as
      `the-game`'s grass and soil layers. Every bit of it is flat, so the nav graph works on it
      unchanged: hogs walk up steps of 12px or less (`Level.climb`) and jump the rest. One static
      body per flat run. Explosions dig craters (showing the layers they cut) and only the runs
      that changed are rebuilt. Bullets and rockets hit the ground; grenades bounce off it.
- [x] **Title and pause screens:** `the-game`'s logo, sky and clouds (shrunk to their real pixel
      size: 13KB, from 1.7MB), beige pixel panels. Start, a new map, esc to pause, quit to the
      title for a fresh map. The controls are the-game's key icons (arrows, WASD, shift to run,
      alt to moonwalk, esc), and resizing the window fits the map to it: on the title it's drawn
      afresh, mid-run it's kept as it is (craters included), with the ground on the bottom of the
      window and hills coming and going at the right.
- [x] **Waves:** wave n is n + 1 bots (up to 12), and they're all after you. Nobody respawns.
      Clear a wave ("competition squashed.") and the next drops in 4s later, with a WAVE n banner.
      The HUD (top left) shows the wave, your knockouts, health and weapon. Hog Wars runs the fight;
      the arena gives it rules (`HogWarsRules`: how many bots, who respawns, who bots go after).
- [x] **Game over:** `the-game`'s sequence. You go down and everything fades to black while your
      hog comes to the middle of the screen at twice the size and dies there, slowly
      (`arena/gameover.ts`). GAME OVER rises above it, and below it the wave you reached, your
      knockouts and an epitaph. Again (a new map, straight in) or back to the title. Every run
      starts clean, on a new map.
- [x] **Debug:** `ctrl+d` ×5 (the engine's debug mode) also shows a debug panel in the arena:
      **clear wave** knocks out the current wave, **game over** takes you down for real.
- [x] **Floating platforms:** grassy islands drifting on game time (so pause stops them), like
      `the-game`'s: up and down, across, diagonally or in a loop, none of their paths crossing.
      Up to six (fewer on a small screen), topped up each wave. One-way like the
      page's platforms, on the nav graph, and they carry whoever's on them (`carryRiders`, shared
      with the page's moving platforms). Shots stop on them; a blast takes one out entirely. Pickups land on
      them too (about two in three), and ride along.
- [x] **Audio:** `the-game`'s sounds as mono MP3s (100KB together) under `assets/sounds/`,
      decoded into Web Audio buffers, with a little pitch wobble. They
      play off game events (`jump`, `fire`, `explosion`, `pickup`, `damage`, `death`): yours at
      full volume, everyone else's quieter. `timeattack.mp3` (950KB, streamed by an `<audio>`)
      fades in as soon as the browser allows (straight away from the overlay, else on the first
      click or key) and plays throughout; pause holds the effects; game over drops it out for the
      sting. Mute with m or the corner button. Hog Wars on a page gets the same effects
      (`hogwars/sounds.ts`), off until you turn them on in the Hog wars menu or the HUD; the
      choice is saved (`hogWarsSound`), and nothing downloads until it's on. There, only hits you
      take or land make a sound: the bots fighting each other never stop. Knock one out and,
      now and then, there's a catch phrase (`catch_phrases`, `you_stay_classy_san_diego`,
      `shareholder_value`); go down and the bots laugh. The font is the system monospace, so
      nothing loads from Google.
- [x] **The on-page HUD** wears the arena's beige pixel panel (`ui/pixel.ts` has the stepped
      corners both use).
- [x] **e2e:** `/arena` renders `HogWarsArena` under the MV3 policy (no eval, no blob worker),
      starts a run, fires into the ground, and checks the frames move, the art and sounds load,
      and nothing reached for eval.

### P4: mods

A mod API, cut to what Monsoon needs, with Monsoon as the acceptance test: it runs with zero
special cases in the engine. (Punch, #34, was closed; it's on the roadmap as a mod for later.)

- [x] **Lifecycle:** `src/mods/` lists the mods. A `ModRunner` starts the ones that are on with
      each fight and removes them when it ends: the arena has one for its runs, and Hog Wars on a
      page has one for the session. A running mod is a `GameElement`, so pause and game speed
      apply. Only `mods/settings.ts` (the ids and the switches) is in the main bundle; the mods
      load with the fight.
- [x] **The context** (`ModContext`): the game, the level (`groundY`, `carve`; on a page, the
      bottom of the window, which doesn't dig), two render
      layers (`back`, behind the world and in front of the sky; `front`, in front of the world;
      the stage sorts on zIndex), `tintWorld` (everything between them, leaving anything someone
      else has tinted alone), `audio` (the arena's sound, or the page's if it's on: mute and
      pause apply), and
      `find(Kind)` for typed world queries.
- [x] **Status effects:** `HedgehogActor.speedModifier` and `extinguish()`; Hog Wars' `heal()`.
- [x] **Events:** mods emit the game's own (Monsoon's rice is a `pickup` of pizza, so it
      sounds like one).
- [x] **Cheats:** a running mod's `cheats` are typed during a fight (`monsoon`, `sunny`). The
      arena keeps the m in "monsoon" from muting you.
- [x] **HUD:** a running mod's `hud()` gets a line in the HUD, the arena's or the page's (the
      forecast).
- [x] **Settings:** one on/off per mod, saved under `mod:<id>` (`misc/storage`), shared by the
      arena's title screen, the page's Hog wars menu, and the page's HUD (which switches it
      mid-fight).
- [x] **Monsoon** itself: rain, puddles that slow you, rain and puddles that put fires out,
      lightning that hunts high ground (a crater, or a floating platform gone), rice that pays out
      pizza, a rainbow. Its sound is Web Audio noise now (no Tone.js). The e2e arena test calls a
      monsoon in under the MV3 policy. On a page: the page's elements are the platforms (rain
      lands on them, lightning sets them alight), the storm darkens the page, and with flat
      ground the rain runs off instead of pooling.
- Clock timers weren't needed: removing an element mid-frame is safe, so the strike that takes
  a platform out does it there and then.

**Monsoon comes from its contributor's PR, not a rewrite.** #69 (`monsoon-mod`, from
tanmaysahare's fork, opened against `the-game`) is the source. Don't merge it, and don't port it
from scratch:

1. [x] Branch a copy of their branch: `benjackwhite/monsoon-mod`. It merges their head into P3
       with `-s ours` (their commits become ancestors, none of `the-game` comes along), then
       brings their files over as they were, then reworks them, so that commit is the diff.
2. [x] Rework that copy to run on our system (the mod API above, on top of the P3 branch).
3. [ ] Open a PR from the rework into their branch, so the changes land in their PR first.
4. [ ] Their PR then retargets our P3 branch instead of `the-game`.

That keeps their PR, and their name on it, as where Monsoon arrives.

## Release

P2, P3 and P4 are what ships. Each is a branch on the one before:

1. `benjackwhite/hogwars-v2` (P0 to P2, and the side quests) into `main`.
2. `benjackwhite/hogwars-arena` (P3) into `main` after it.
3. The rework of #69 (P4, `benjackwhite/monsoon-mod`) into their branch; their PR then targets
   the P3 branch (or `main`, once P3 is in), with the conflicts already sorted. Merge it with a
   merge commit or a squash: a squash keeps `the-game`'s commits (ancestors of their branch) out
   of `main`'s history.

Then release. Everything below is follow-up.

## Roadmap (P5+, after the release)

Not being worked on. Roughly in order.

### P5: game feel

- **Waves that get harder, not just bigger.** Today a wave only adds bots (an idle player lasts
  about 20s of wave 1). Ramp their aim per wave, a giant every few waves, more pickups later on.
- **Aim that scales with difficulty:** lead and Gaussian error per level (`hogwars/aim.ts` has the
  solver). On a page, difficulty only sets the bot count.
- **Punch** (#34's right-click punching) as a mod, on P4's API.
- **Arena polish:** the "map #" line on the title is hard to read against the ground; the Hog
  wars menu in the hedgehog's dialog could take the arena's look; the KO speech bubble stays up
  over the game-over fade.
- **Fix:** some hogs spawn with an accessory that has no frame for their skin ("Frame not
  found!" in the console).

### P6: AI

- **Utility-scored decisions** with hysteresis: Wander, Emote, SeekPickup, Engage, Chase, Dodge,
  Retreat. Personality and difficulty are data.
- **Smarter dodging:** threats predicted along projectile paths. Dodge by dropping through a
  platform or stepping off an edge, not only by jumping.
- **Edge-aware backing off:** a bot that's too close walks backwards blindly, and off platforms.
- **Crowd shoving:** hogs headed for the same takeoff point push each other and flicker. Spread
  the takeoffs, or let them queue.
- **More AI tooling:** decision scores and threats on the debug layer; sim tests for hit-rate
  bands and dodge rates.

## Weapons (P1 tuning)

Velocities are in px per 60Hz step, which is what Matter uses. Gravity is `y: 2`, so about
0.56 px per step².

| Weapon  | Fires       | Speed | Gravity | Damage | Splash | Cooldown | Ammo |
| ------- | ----------- | ----- | ------- | ------ | ------ | -------- | ---- |
| gun     | bullet      | 24    | 0       | 8      | none   | 180ms    | ∞    |
| bazooka | rocket      | 13    | 0       | 45     | 90px   | 900ms    | 6    |
| grenade | thrown body | 15    | yes     | 55     | 110px  | 650ms    | 5    |

Each pickup gives its full ammo. When the ammo runs out, the hog drops back to the gun. Pizza
restores 40 health. Health is 100.

## Art and sound to take from `the-game`

**Imported now:**

- `weapons/{gun,bazooka,grenade}` and their `-held` versions
- `projectiles/missile` (5 frames)
- `pizza` (8 frames)

**Later (P3):**

- the `ui/*` kit
- the `shock` animation
- nothing left on the sound side: everything worth having is in (see P3 Audio)
