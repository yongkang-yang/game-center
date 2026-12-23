# Build order

`PROJECTS` in `src/expansion.ts` (plus `src/harbor-projects.ts`) is the single source of the build order. Every
workshop-made material a project consumes has its producing workshop, or the workshop level that unlocks the recipe,
among the project's prerequisites (`tests/industry.test.ts` enforces this). The plan board, the test garden's
"build next" and the real start check therefore agree, and a blocked start names the missing buildings when
they stand on islands the garden already shows.

Raw materials (wood, stone, sand, ore, ice, seed and the other emergency-catalog items) are never a prerequisite:
they can always be bought.

| Stage | Projects (parallel within a stage) | New material source |
| ---: | --- | --- |
| 1 | Farm island | egg |
| 2 | Pigsty · Home land ring | fertilizer |
| 3 | Barn · Cottage extension · Pond extension (Lv2 manor) | milk |
| 4 | Factory island | — |
| 5 | Sawmill · Brick kiln | plank, brick |
| 6 | Final land ring (needs Lv2 manor, sawmill, kiln) · Sailboat platform Lv1 | — |
| 7 | Manor landscaping (Lv3 manor) · Beach island | sand (beach) |
| 8 | Fountain · Woodshop · Observatory (optional, any order) · Glass workshop | glass |
| 9 | Industrial harbour zone 2 | — |
| 10 | Airship anchor · Mixer | cement |
| 11 | Volcano island | ore, crude |
| 12 | Blacksmith · Refinery | metal, fuel |
| 13 | Mixer / Blacksmith / Refinery Lv2 · Sailboat platform Lv2 · Cable platform Lv1 | asphalt, steel |
| 14 | Runway 1 · Snow island · Full harbour (zone 3) · Workshop Lv3 · Cable platform Lv2 | ice |
| 15–16 | Sailboat and cable platforms Lv3 (need the snow island's ice) · Runway 2 → Runway 3 | — |
| 17–19 | Terminal → Tower → Hangar · Airport platform Lv1–2 · Tropical island → Airport platform Lv3 | seed |

The manor line (stages 2–8) and the farm/industry line run side by side; the only joins are that the final land
ring needs the factory island's sawmill and brick kiln, and the Lv3 amenities need the finished landscaping.
Some projects add non-building gates on top of the table: the first runway waits for real cement, steel and asphalt
in the warehouse, harbour and snow projects wait for their first vehicle delivery, and the tropical island needs the
purchased freighter.

## What the garden is told to do next

`recommendedProject` (`src/construction-guide.ts`) prefers, in this order: something already paid for, a step towards
the main island's next level, the road to the next new place, and only then extras nothing else waits for (third-tier
workshops, bigger platforms, manor amenities). `tests/resource-flow.test.ts` follows it from an empty garden to the
finished plan and checks that no step asks for a material the garden cannot make by then.

On a resource island `src/facility-guide.ts` gives the order its goods travel — gather, load, ship, then the rest —
and the island panel, its cards and the needs bar all read the same list. The same test builds each island in that
order against the real build rules.
