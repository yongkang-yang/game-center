# DUET-7 industrial harbor

Baseline: latest remote main, `817dd5e`. No dependency PR was merged or cherry-picked.

## Ownership and dependencies

- PR #111 owns `factory_2`, `volcano_anchor`, refinery, volcanic production and anchor upgrades. This PR references that same `factory_2` record and does not create a competing expansion. The upper harbor projects intentionally remain unavailable on standalone main until #111 supplies its prerequisites.
- PR #110 owns full automatic demand/safety-stock dispatch and the independent `railway.depot` yard. This PR uses that same physical account, `shared:depot:rail-factory`. The small main compatibility adapter only returns surplus cargo after actual platform handling, preserving 8 wood/8 stone/9 sand. On integration, retain #110's richer manifest and remove the adapter rather than running both.
- PR #109 owns Nantianmen and persistent route receipts. New harbor-buffer deliveries write the same `freight.deliveredRoutes` field so legitimate first deliveries survive the voyage cache. Merge both receipt recognizers; empty trips do not count.
- Ice/tropical island production, their vehicles and equipment crafting belong to DUET-31/229/233. No fictional resource producer or vehicle is installed by building a platform. Cable construction requires a real airship delivery and metal; Lv3 requires a real cable delivery. These gates are testable through fixture receipts, not bypassed in player rules.
- Airport bridge first construction requires Lv3 and all three completed runway projects. Airport cargo reaches the industrial buffer before the train; no new airport/warehouse model is placed on the manor.

## Rules and migration

Each missing platform has three DUET-43 projects (foundation stones, donated materials, work, completion). Prices and throughput are test tuning. The existing sailboat pier is reused; Lv2/Lv3 add storage crates, lifting gear and lanterns. Ship capacity is unchanged. Platform capacities are 30/80/160 SP, handling is 15/30/60 SP per hour. Upper-level materials use metal, ice and tropical seeds to interleave growth.

Legacy saves without platform projects retain their previous sailboat behavior. Once a pier is built, only future legs switch to its buffer; active voyages keep their destination, account and reservation. Port transfers use existing ledger and SP rules. A full destination pauses unloading; storage and in-flight cargo are retained. The train competes for the same port capacity, including outgoing allocation and cargo already heading to the factory.

The factory has levels 1–3, radius 6.7 then 8 metres. The existing #111 level-aware terrain adapter is reused here verbatim so the standalone draft renders the same ground; its project and gameplay remain owned by #111. This PR adds Lv3 paving and small equipment without scaling or relocating existing workshops. Added geometry is created only after visiting the industrial region, disposed on rebuild, and never loads a new GLB or texture.

## Reproduction

Run `npm test`, `npm run typecheck`, `npm run build`, then `npm run dev:garden:local`.
Run `PW_TEST_SCREENSHOT_NO_FONTS_READY=1 python3 games/garden/scripts/capture-harbor.py`. Add `--lv3 --port-only` for the final default/west-side/bridge matrix. The script waits for all four existing industry models before close-up captures.
Screenshots are written to `work/harbor-matrix/`, uploaded to DUET-7, and indexed in a PR comment; never commit PNGs.

Use an operator-created test garden's **Industrial harbor Lv1/Lv2/Lv3** tools to inspect stages without waiting. Tools are behind the existing operator endpoint and strict `test === true` guard; repeated use does not downgrade levels or modify stock/in-flight cargo. `buildNext` still follows known project prerequisites. The isolated acceptance test supplies the external `factory_2` record as a dependency fixture.

The screenshot matrix covers default/industry cameras, day/night and 1280px desktop/390px mobile for Lv1 and Lv3. Software rendering, reduced pixel ratio and disabled shadows do not establish physical-device performance or final shadow quality. The local scene fixture does not imply that the external prerequisite islands have shipped.

## Automated evidence

`harbor.test.ts` covers construction and replay, unchanged vehicle capacity, independent buffers, full-yard pause/resume, transfer-only ledger events, repeated operator presets, old-save normalization, train return to the manor, offline/frequent settlement equivalence, route intersections and lighthouse/manor clearance. Real sailboat berth coordinates are shared with the renderer. Future cable/plane modules must consume the canonical lanes when they ship.

Local HTTP acceptance also exercised foundation, three material donations, working state, completion and the resulting 30 SP independent buffer through `/api/garden` on the isolated memory server (all requests 200).
