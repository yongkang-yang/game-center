# Airport operations acceptance

Work item: [DUET-14](https://app.plane.so/yongkang/browse/DUET-14), following snow-island delivery. The user explicitly deferred the missing hangar source model: leave that location empty and integrate it later. Its construction project stays closed. Terminal/tower operations use the existing passenger aircraft and open stand; they do not claim a completed hangar or purchased resource freighter. This development branch has not been merged or deployed. No production database was queried or changed.

## Progression and candidate prices

The three original runway projects retain their existing prerequisites and dates. After the third segment, the terminal requires the glass workshop and costs 160 petals, 12 glass, 8 steel and 12 bricks, taking 12 hours. The tower follows for 120 petals, 8 glass, 6 steel and 12 bricks, taking another 12 hours. Both use the shared construction site, asynchronous foundation stones and staged donations. These buildings require a total of 110 SP in materials, which need not be held at once.

Terminal and tower completion open one shared passenger aircraft. Travel and imports occupy that same aircraft exclusively; arrival and reception must finish before the next mission. A stable expected mission counter prevents stale or simultaneous requests from starting a second mission, including after the first mission returns. Passenger missions do not grant cargo-aircraft ownership or the tropical-island unlock. Bulk resource aviation and the airport-to-port freight handoff remain DUET-40.

Travel costs 30 petals per mission and takes 24 or 48 hours. Default destinations are Rotterdam and Amsterdam; either member can add a named destination with a chosen one-day or two-day duration, up to 12 destinations. A trip snapshots its destination and duration. Arrival adds or updates one shared postcard per destination, preserving its first date and visit count. Each member can write their own 120-character note. The first trips also unlock an unowned ordinary garden cultivar (rainbow tulip, then blue rose). These are existing gardening varieties, distinct from tropical material `seed`. Repeated visits do not create stackable seeds or additional petal income.

Imports reuse the three approved companion species, existing fish and the two ordinary garden cultivars. Companions retain free adoption; fish and cultivars retain their existing shop prices. No existing adoption/shop unlock is removed. Imports take 24 hours for living companions/fish or 48 hours for cultivars, with no extra mandatory daily task. Either member can receive an arrived mission. If an older shop client has already unlocked the same companion/cultivar, reception refunds its prepaid price exactly once. Fish reserve one pond slot while in transit or awaiting reception, and ordinary shop purchases respect that reservation.

Passenger keepsakes, living companions and unique cultivar unlocks are outside the replaceable bulk-freight loss system. The eventual resource freighter still needs its own purchase, cargo capacity, lighthouse/weather rules and route ownership. Aircraft fuel quantities and passenger restrictions remain separate balancing work under the Plane spec. Full material warehouses and missed visits do not delete postcards or imports. Payment and refunds use deterministic mission-based ledger events; no ledger history is stored in the garden state.

## Assets and region loading

Stable asset IDs are `airport/terminal`, `airport/terminal.lod`, `airport/tower` and `airport/tower.lod` in `assets/garden/runtime/catalog.json`. They reuse the user-approved BD220 models and reference imagery already held in Drive. No replacement building, new concept prompt, destination illustration or hangar was authored. Postcards are typographic UI cards.

Raw sources are ignored under `work/airport-source/` and archived in the existing flat Drive source-model folder. `assets/garden/source-manifest.json` records each SHA-256, byte size, Drive file ID and cleanup script. Drive file descriptions repeat each repository path and checksum. Cleaned Blender sources are in `assets/garden/blender/airport/`; four texture-free detail/LOD files are in `games/garden/public/models/airport/`. The original passenger files are preserved.

Reproduce cleanup and source-model inspection:

```sh
.blender-venv/bin/python games/garden/scripts/blender/airport_buildings_from_ai.py
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py work/airport-preview-input/terminal.glb work/airport-previews/terminal
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py work/airport-preview-input/tower.glb work/airport-previews/tower
python3 scripts/assets/check_garden_catalog.py
```

The pipeline reads archived originals from the central manifest, validates hashes before mutation, bakes source texture colors to vertex colors, uniformly fits the existing apron and exports 22,000-triangle detail models plus at most 7,500-triangle LODs. The existing build checker validates the compressed runtime files. Model requests begin only on approach. Leaving the region disposes building geometry, materials and textures; revision checks dispose stale asynchronous loads. Taxiing/parked passenger aircraft use the west taxiway stand, separated from the new terminal apron. Passenger-flight visuals follow saved departure/arrival times and cannot grant rewards. The existing inaugural flight remains a cosmetic replay.

## Reproduction and scope of evidence

Run `npm test && npm run typecheck && npm run build`, start `npm run dev:garden:local`, then:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright-core node docs/garden-economy/verify-airport.cjs
```

The browser script modifies only operator-created local in-memory test gardens. It covers first-screen/region lazy loading, custom destinations, paid travel, draft/caret preservation on refresh, offline arrival, a saved postcard note, paid fish reception, free companion reception, detail-model requests and region disposal. Fixed-camera evidence covers desktop/390px, day/night, default/airport views, service panels, postcards, departure, landing and companion reception. Captures stay in ignored `work/airport-review/`; source-model views stay in `work/airport-previews/`. Software Chromium capture settings reduce DPR and frame frequency and are not a physical mobile-device FPS measurement.

Rule tests cover legacy saves, normal-player shortcut rejection, two-member paid construction, minute/offline equality, long-absence retention, one mission, stale retries, invalid inputs, escaped postcard content, independent member notes, pond reservations, reception and refunds, plus real garden-store CAS races for departures and reception. The operator airport fixture only adds missing construction; it preserves missions, keepsakes, currency, inventory and freight.

Final `npm test`, `npm run typecheck`, `npm run build`, the asset registry validator, the full browser flow and independent visual review passed. Browser `errors=[]`; all detail/LOD requests returned 200. Two review findings were fixed and rechecked: clearly disabled busy-service buttons, and region-owned foundation materials that cannot dispose a shared world material. The focused browser recheck verified disabled hover styles, no material sharing outside the building region, exactly-once foundation-material disposal and empty model groups after leaving. No P1/P2 findings remain. Selected screenshots and model views are archived privately through rclone; original-source checksum comparison reports two matches and zero differences. No screenshots were committed and sharing permissions were preserved.

Selected hosted evidence: [detail buildings](https://drive.google.com/file/d/14cdbL8FNJ5eYrkukE1G8x_7BO94NuEJ8/view?usp=drivesdk), [airport layout](https://drive.google.com/file/d/1ta1cYdTbQz3EKTqPTspERbvXZ3kHWH-h/view?usp=drivesdk), [390px night](https://drive.google.com/file/d/1Qu7Kyi7rNk2rohszrotFw_riw7rWzBcX/view?usp=drivesdk), [shared postcard](https://drive.google.com/file/d/19aOwHBeEGeQGnAa9xzJQq8ALDE_qwU2X/view?usp=drivesdk), [companion reception](https://drive.google.com/file/d/1HSGgEF7KS9Wl0WZ4L5AopYbb-zrCiKrp/view?usp=drivesdk), [busy-service buttons](https://drive.google.com/file/d/1SzsrhuezrimXsITE8PJZ03KRwKyguxin/view?usp=drivesdk).

Keep the dedicated item In Progress until its related PR is merged and acceptance is verified; keep the resource-roadmap tracker open. Hangar integration, resource-freighter ownership, tropical production and cultivation-continent expeditions remain outside this accepted passenger-operations increment. Physical-device performance and long-term travel-price balance are not established by software-rendered browser checks.
