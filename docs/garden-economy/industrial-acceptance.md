# Industrial progression acceptance

Scope: blacksmith/mixer rules, three workshop levels, surplus sales, emergency fuel, and the existing warehouse/industry panels. Independent building models, new islands, terminal travel and physical-device performance are outside this increment.

## Automated checks

- `npm test`: passed, including the new industrial-progression suite, sale/fuel CAS races, existing logistics, ledger and public-news checks.
- `npm run typecheck`: passed.
- `npm run build`: passed. Existing industry model-size warnings remain; this increment adds no models or download dependencies.
- `npm run audit:garden:economy`: reproduces code-derived prices, storage and processing estimates without database credentials. See [the economy baseline](progression.md) for assumptions and limits.
- Independent review also compared 72 hours of minute-by-minute and offline tier-three production: stock, trains, orders and complete ledger event arrays matched.

## Browser reproduction

After building, start `npm run dev:garden:local`, then run:

```sh
node docs/garden-economy/verify-industrial.cjs
```

The script requires Playwright/Playwright Core and `/usr/bin/chromium`. Set `PLAYWRIGHT_MODULE` to an installed module path if it is not resolvable as `playwright`.

It creates a local operator test garden, verifies a real sale, two-unit emergency fuel purchase, queued steel recipe and server-side snapshots. It checks waiting-input status, absence of manual shipping controls with railway enabled, warehouse `aria-expanded` and focus when opening workshops. It then captures default/industrial-port close-up/workshop views at 1280px and 390px, in clear daytime and nighttime conditions. Camera placement is instantaneous for repeatability. The operator-only tools overlay is hidden by the test browser's stylesheet so it does not obscure normal player controls.

Screenshots and JSON results stay under ignored `work/industrial-progression/`. Review captures are not committed. Desktop/390px day/night/default/close-up screenshots and the implementation received independent review under `games/garden/AGENTS.md` section 3. This is UI readability and rules acceptance, not a physical-phone frame-rate measurement.

## Delivery state

Changes remain on `feat/garden-industrial-progression`; no production balances were inspected or modified. DUET-42/176 remain In Progress because the broader asset/four-island work and merge acceptance are outstanding. DUET-62 remains an open roadmap. No PR was merged or dedicated work item marked Done.
