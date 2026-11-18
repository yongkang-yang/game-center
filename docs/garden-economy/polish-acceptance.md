# Building fit, softer light and warehouse surplus

The visual changes retain the existing storybook low-poly style. Clear daylight keeps the BD-336 blue sky and near-original colour saturation; a slightly softer sun key, a little more sky fill, wider shadow edges and lighter ambient occlusion (blend 0.7 instead of 0.85) soften contrast without the grey haze of an earlier draft. Night grading is unchanged in character. No rendering passes or asset downloads were added.

The tropical seed and herb facilities now sit on supported pads. The loading station moves from the outer ledge to the open pad near the landing strip. All three levels share the measured foundations and use the same placements in detail and LOD. The snow station is sunk so the rocky icicle base supplied with each station model sits in the snow, ringed by low drifts instead of a flat slab. The island end of the cable moves past the station to a timber portal on stone footings with a landing deck and steps; the deck height follows each gondola level so a docked gondola rests on it, and sampled clearance along the cable stays positive for all three gondolas. The airport terminal foundation fits inside the existing apron. All of these changes reuse the approved GLBs.

## Warehouse

Starter stone can be sold for one petal per unit and frees two SP per unit. When usable space drops below ten SP and there is stone to sell, the warehouse shows a shortcut to its sale controls. Quantity choices preview the price and space recovered. The existing server sale operation records the stock change and petals together, including for old gardens.

Stone also goes directly into staged construction. The kiln turns two stone into one brick. The mixer consumes stone when making cement and asphalt, so runway projects create further demand for stone through processed materials. Building progress, prices and recipes are listed in [progression.md](progression.md).

## Reproduce locally

```sh
npm test && npm run typecheck && npm run build
npm run dev:garden:local
PLAYWRIGHT_MODULE=/path/to/playwright-core node docs/garden-economy/verify-polish.cjs
```

On the previous build, run the same script with `work/garden-polish/before --baseline` as arguments. It captures fixed views of the manor and tropical island on desktop and at 390px, day and night, plus snow and airport views. The current-build run also verifies that an unopened starter garden sells 20 stone for 20 petals, restores 40 SP and records the sale. Screenshots stay in ignored `work/garden-polish/`. Software Chromium screenshots do not measure phone FPS.

The final browser run and independent visual review passed. Terrain sampling covered 1,764 points under the new tropical and snow foundations. The narrowest measured separation between the tropical runway aircraft sweep and the loading-station plinth is 0.16 m. All nine tropical facility models fit their foundations. The reviewer confirmed softer daylight contrast and legible night lighting on desktop and at 390px.
