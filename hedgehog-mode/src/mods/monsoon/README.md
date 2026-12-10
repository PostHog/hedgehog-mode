# 🌧️ Monsoon mod

Weather for Hogwars. Clear skies build to a drizzle and then a downpour, and the rain changes how a round plays.

## What it does

- **Forecast.** A chip in the top left counts down to the next monsoon, then shows the weather: drizzle, downpour, clearing up.
- **Rain and puddles.** Rain runs downhill and pools in valleys, and in every crater you blast. Wading slows a hedgehog to 60% speed, and a hedgehog stuck in a flooded crater hops out. Floating platforms keep the rain off whatever is under them.
- **Fire.** Rain puts flames out with a puff of steam. A burning hedgehog is doused after about a second of heavy rain, or at once in a puddle.
- **Lightning.** In a downpour, lightning looks for high ground: hilltops, floating platforms, and hedgehogs standing on them. A faint leader shows where the bolt will land a moment before it does. A strike shocks nearby hedgehogs and sets them alight, breaks a floating platform, or leaves a small crater. Water carries the shock, so a strike on a puddle gets everyone wading in it.
- **Rice.** Soaked soil sprouts rice. Craters are ploughed soil, so rice sprouts there far more often and grows faster. Walk through ripe rice to harvest it and win back a slice of pizza.
- **After the storm**, a rainbow.

## Turning it on and off

- The mod is on by default. The start screen has a **Monsoon mod: on / off** button, and the choice is remembered (`localStorage` key `hogwars-monsoon`).
- In game, type `monsoon` to call a storm in right now, or `sunny` to send it away.
- With the mod off, nothing here runs and the base game plays as before.

Lightning flashes the screen for a fraction of a second (at most 30% opacity). If flashing is a problem for you, switch the mod off.

## How it is built

`Monsoon` is a normal `GameElement`. The world adds it after the level loads and updates it every tick like any other element, so pausing and game speed just work.

| File           | Job                                                                        |
| -------------- | -------------------------------------------------------------------------- |
| `Monsoon.ts`   | The weather cycle, and everything the weather does to hedgehogs and flames |
| `Rain.ts`      | Pooled raindrop sprites that land on soil, water, platforms and hedgehogs  |
| `Puddles.ts`   | Water as a 1-D height field on the terrain's own columns                   |
| `Lightning.ts` | The leader, the bolt and the flash                                         |
| `Crops.ts`     | Rice: sprouting, growing, harvesting                                       |
| `Sky.ts`       | Storm wash, cloud bank and rainbow                                         |
| `Particles.ts` | Pooled square particles for splashes, steam and grain                      |
| `sound.ts`     | Rain and thunder, synthesised with Tone.js                                 |
| `settings.ts`  | The on / off switch                                                        |

There is no new art and no new audio file. Everything is drawn in code with the game's own soil and grass colours, and the sound is synthesised.

The base engine gained a few small hooks: `Terrain.surfaceY()` and `heightAt()`, `FlameActor.extinguish()`, `HedgehogActor.extinguish()` and `speedModifier`, and `GameWorld.setMonsoon()`.

Raindrops, splashes and water are pooled sprites, so even a full downpour is cheap. Tuning lives in the constants at the top of each file.

## Credits

Made by [VarshaKrishi](https://varshakrishi.com). We build satellite crop advice for small farmers in India. _Varsha_ means rain and _krishi_ means farming, so a monsoon felt like the right mod.
