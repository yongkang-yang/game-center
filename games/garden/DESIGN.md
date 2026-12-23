# Duet Garden — Art Direction and Visual Standards

> **Single long-term art direction:** Storybook Low Poly. This standard applies to the existing garden, manor, industrial and resource islands, cultivation continent, characters, animals, and all future environments.
>
> This document defines **visual presentation, not player placement**. It does not prescribe the geography, settlement layout, roads, sects, world history, or game mechanics that the author and players decide.
>
> Planning: DUET-48 (global art direction), DUET-26 (performance), and DUET-161 (cultivation world).

## 1. Visual goal and decision priority

- **Emotional qualities:** warm, polished, natural, and lived-in; a welcoming illustrated storybook world rather than a sparse arrangement of functional game models.
- **Shared visual language:** intentionally visible low-polygon faces, softly rounded and full silhouettes, tasteful detail layering, gentle color separation, and clear readability.
- **Avoid:** photorealistic materials, photographic textures, consistently jagged or dark fantasy modeling, excessive bloom, neon saturation, and indiscriminate detail clutter.
- **Preserve:** the existing island silhouettes, building and farming gameplay constraints, roads and interaction systems, and the players' freedom to choose where and how objects are placed. The reference is a **quality and atmosphere** target, not a landscape blueprint.
- **Two layers, two rules.** "Preserve the island silhouettes" and "do not prescribe density" apply to the **player layer**, not to fixed scenery:
  - **Scenery layer — art upgrades may reshape it.** Island body and grass edge lip, underside rocks and rock tiers, rim vegetation clusters, hanging vines, floating debris rocks, and other non-interactive set dressing that players cannot place or move. Constraints: keep the walkable/placeable area, collision, island footprint used by gameplay, bridge anchor points, and save data unchanged.
  - **Player layer — restyle only, never rearrange.** Buildings, farm plots, roads, and anything the player places. Art work may replace models or materials, but must not move, add, remove, or re-space these objects.
- **Approval priority:** user-approved final visual reference > this approved standard > third-party asset previews. Discuss and obtain approval before changing the direction, then update the standards and implementation as appropriate.

### Visual references and their provenance

- The **first image supplied by the user in the art-direction discussion** is the target for visual polish and storybook atmosphere. The **second image** is the current in-game baseline. Neither image is a target for island shape, structure count, paths, or placement.
- The original reference images have **not yet been saved to this repository**. Do not invent filenames or claim that the images exist locally. Once the user approves their storage and licensing is understood, place permitted reference files under assets/garden/reference/style/ and replace this descriptive pointer with actual checked-in paths.
- Compare upgrades using the **same camera, time of day, season, quality settings, and weather**. Do not mistake different player-built layouts or vegetation counts for lighting/material improvements.

## 2. Core art language

### Lighting and palette

- **Daylight:** gently warm key light, soft sky fill, readable contact shadows, and recognizable material color even on surfaces facing away from the sun.
- **Night:** retain an unmistakably nighttime environment. Windows, lanterns, and lights serve as localized warm highlights rather than indiscriminately brightening the entire scene.
- **Weather and seasons:** preserve current rain, snow, fog, and seasonal systems. Winter models are snow-free (resting lawn, bent branches that keep tufts of withered leaves, berries, winter flowers, a lower pond with a muddy margin and lotus remains); snow comes only from the weather shader in `surface.ts` while the real weather brings it, so never bake white into a model. Visual changes must not introduce blown highlights, abrupt brightness jumps, crushed black shadows, or unreadable interactable objects.
- **Withered has to look at home:** winter wood and dry leaves stay a few steps from the lawn's own olive and straw (`REST_BARK`, `WITHERED`; no red-browns or near-blacks). Whatever is bare explains itself and keeps a rounded outline: shed leaves lie under it, moss and mistletoe carry green up into a tree, a resting bush is a mound of bronzed leaves with twigs showing on top, and evergreens stand among them. Never plant a bare fan of sticks.
- **Plants keep to the year:** every generated plant reads `plantingSeason()`. Spring has bulbs and catkins, summer the full beds, autumn asters, plumes and turning leaves, winter seed heads, straw and berries; no lawn or wild bush blooms in winter, and only tended pots and window boxes keep a few hardy flowers. Cherries blossom in spring only and are known in winter by banded bark, a straw coat and swelling buds. `orangeYear()` sets the orange crop: blossom, green fruit, ripe fruit, then windfalls. Season-only extras draw from their own `Rand`, so the layout never moves.
- **Solar terms and festivals:** the garden's own local calendar decides the day. Real weather always wins; only a garden without a weather location shows a term's own sky, and that is visual only (it never waters). The day's name goes on the blackboard beneath the couple's own days, and its name with a classical couplet is written vertically down the sky once per person and day: no card, no backdrop, never blocking the garden, dark ink on a bright sky and light on a dark one. Its two OFL fonts are subsets; run `scripts/verse-fonts.sh` after changing a name or a poem. Couplets live in `src/poems.ts`: check every line, author and title against a published text before adding one, and keep at least three per day because they rotate by year. Festival dates in `src/festivals.ts` are a table through 2050; do not replace it with `Intl`'s Chinese calendar, which has wrong days (new year 2027 and 2030). Preview any day with `?date=YYYY-MM-DD`.
- **Current implementation baseline:** the P palette in src/scene/artisan.ts and lighting/color processing in src/scene/world.ts. These are current values, **not approved final target colors**. Evaluate actual screenshots before modifying them.
- **Manor color families:** foliage greens, cream walls, terracotta roofs, warm gray stone, and fresh blue-green water. Use tonal, saturation, and temperature differences to create structure without making every zone the same green. Confirm concrete color values with in-game comparisons before updating the palette.

### Models, materials, and detail

- **Trees:** rounded and generously filled crowns with distinct large and secondary masses; coherent trunk/crown ratios; recognizable species, ages, and seasons.
- **Flowers and grass:** readable stems, leaves, and layered blossoms from the practical camera distance; avoid a few overscaled flat planes or noisy thin lines. Leaves, petals and blades have rounded or blunt tips and are lit softly as one mass (`Geo.soft`); buildings, rocks and wood keep their flat facets.
- **Rocks and floating islands:** warm gray or region-appropriate mineral palettes; large and small faceted masses that support one silhouette; avoid permanently black undersides. The grass edge lip, underside rock tiers, and rock variety are scenery-layer work and may be remodeled; preserve the gameplay footprint, topology, and collision behavior.
- **Shores:** island edges run out in soft bays and rounded headlands (`shoreline()` in `src/scene/island-mesh.ts`) with crags, grassy ledges and hanging plants, never a smooth ring and never sharp points. The shore only adds land outside the outline, and stays calm at bridges, gates and falls.
- **Paths and roads:** coherent stone, wood, and soil materials and edge treatment, without photographic or highly repetitive textures. **The player or the gameplay system determines every route.**
- **Buildings and machinery:** roofs, walls, openings, fences, tools, and machines share related shape thickness, scale, and material treatment; functional industrial silhouettes may remain distinct.
- **Small buildings** (coop, pigsty, barn, woodshop, guest cottage) are drawn in code from `src/scene/carpentry.ts`: boarded walls, lapped shingles, framed doors and windows with crisp edges. Rope bridges carry a lantern on every end post, and lamps follow the walks (`manor-grounds.ts`).
- **Materials:** use solid or vertex colors and gentle light/shadow variation by default. An asset may use a **small controlled hand-painted texture** only when it materially improves visual quality and the user explicitly approves the exception. Do not import realistic photo-based materials. Review texture compression and budgets under DUET-26.
- **Effects:** fog, clouds, water, weather, particles, emissive surfaces, and bloom must complement rather than conceal gameplay and scene geometry.

### Scale and player readability

- Keep believable and consistent proportions between characters, pets, trees, roads, buildings, and small scenery.
  Measure against the main cottage door, about 0.85 units high: bench seats about 0.33, tables 0.5–0.75, garden lamps about 1.6, a cow 0.9, a pig 0.5, a hen 0.3, grown trees 2.5. Decoration sizes live in `DECOR_SCALE` (`src/scene/props.ts`); changing them must not change spacing rules or saves.
- Lay out working islands as composed gardens: keep open lawn in the middle, join doors with one paved path, plant single-color groups along the rim, and give each building its own yard. Generated planting yields to anything the players have placed.
- Visual changes cannot break interaction hit areas, plant growth stages, placement freedom, save compatibility, or current gameplay.
- Review object occlusion and readability at real gameplay camera distances on desktop viewports. Polished detail must not obscure planting plots, intersections, characters, or interface cues.
- **Do not prescribe player-placed landscaping density, building arrangement, or path layout.** The player controls the garden. Fixed scenery-layer dressing (rim vegetation, vines, underside rocks) is art direction and may be densified.

## 3. One art direction, different worlds

| World or region | Allowed individual visual personality | Common requirements |
| --- | --- | --- |
| Manor and pastoral islands | Warm green foliage, flowers, terracotta, gentle household lighting | Soft low-poly silhouettes, material consistency, coherent scale |
| Resource and industrial islands | Seaside, snowy, volcanic, and machine-related accents | The same form language, readable function, reusable assets |
| Origin cultivation continent | Original Chinese xianxia architecture, blue-green mountains, cloud seas, wooded valleys and temples | Storybook-level low-poly polish, a handcrafted feel, not photorealism |
| Upper realm and future continents | Distinct local climates, architecture, cultural motifs, and intelligent creature design | Recognizably related shapes, materials, character scale, and visual quality |

- Region names, coordinates, terrain relationships, sects, and historical facts must come from **user-approved content in DUET-153**. Do not invent a canonical map based on a concept painting.
- Follow DUET-174 for geographic partitions and load/unload boundaries; a large-looking continent does not justify loading it all at once.
- All 12 named intelligent upper-realm creatures require distinctive original character designs under DUET-155: their silhouettes, clothing, and lived histories must remain identifiable. Ordinary monster GLBs do not substitute for their primary character models.
- Keep internal spoilers and author-facing concept art separate from player-visible previews, maps, model browsers, and announcements. Do not reveal undiscovered regions, sects, true identities, seals, or story outcomes.

## 4. Asset reuse and production priority

1. **Search existing work first.** Check assets/garden/catalog.json and its child catalogs, games/garden/public/models/, and existing procedural assets in src/scene/. Use scripts/assets/find_garden_asset.py to search the indexed models.
2. **Select by quality and fit, not how an asset was made.** Reuse properly licensed, sufficiently polished assets when they meet design and gameplay needs. Recolor, resize, decimate, or refine as appropriate. Do not prefer an inferior procedural placeholder merely because code can produce it.
3. **Evaluate externally licensed libraries when necessary.** Verify the exact license, redistributability, version, and source before importing. [Quaternius Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) is a **candidate for evaluation**, not an asset pack that has already been acquired, imported, or approved.
4. **Create original models as needed.** Code is appropriate for simple shapes, while more intricate geometry may use user-generated AI drafts or manual Blender production, subject to AGENTS.md.
5. **Catalog approved results.** Record a stable Asset ID, source/license, original and runtime paths, preview, intended world, status, and relevant size/geometry/animation data in the corresponding library catalog. Preserve the historical Quaternius catalog structure; do not falsely relabel unreviewed assets as approved.

Use explicit asset states:

- inventory — a discovered file whose origin, license, or art quality still requires review.
- candidate — being considered but not approved.
- reserved — known and held for possible future use.
- approved — passed visual and licensing review for reuse.
- in-game — actually integrated and validated in the game.
- deprecated — no longer recommended for new use.

### Minimum tracking for original model generation

- Store **only the first complete prompt actually used** and **the last concept/result image explicitly approved by the user** in the **related Plane asset work item**. Include the four separate orthographic images and their real paths when modeling requires them.
- **Do not record the revision history of iterative AI prompting**, even if the image was refined dozens of times. Never invent a prompt for a ready-made asset; indicate not applicable.
- Track separate checkboxes for whether a 3D model was actually generated, the source file exists, GLB was exported, the asset was cataloged, it was integrated, and visual/performance acceptance passed. **An approved concept image is not a finished 3D model.**
- The user will maintain native Plane work item templates. This file defines required production information but **does not create a parallel GitHub issue template**.

## 5. Visual acceptance and performance

- Keep comparable screenshots at the same camera framing: default view and close-ups; day/night; relevant weather and seasons; on desktop viewports (Duet Garden targets desktop only; mobile adaptation has been removed).
- Review four areas: **(1)** target style and atmosphere, **(2)** coherence with neighboring assets, **(3)** player interaction, occlusion and saved state, **(4)** frame rate, download size, and memory release when leaving a region.
- Require an **independent reviewer not involved in production**. The user makes the final calls on visual direction, prominent buildings, and important characters.
- Follow DUET-26 and AGENTS.md for compression, triangle budgets, and lazy loading. Cultivation-continent models only begin loading after a relevant flight destination is selected; they must not enter the manor's first-screen asset bundle.
- Every visual PR should include comparative screenshots and actual asset IDs/paths. Importing a licensed model by itself is **not evidence of successful art review**.

## 6. First visual-upgrade pass (planned, not implemented)

1. Capture baseline screenshots and verify the current manor's materials in daylight and at night.
2. Adjust **lighting, fill, shadow behavior, grass/rock/water colors first**, rather than merely increasing exposure.
3. Assess existing procedural models and licensed candidates for trees, flowers, roads, and rocks; selectively reuse or adapt better assets.
4. Validate a limited area without modifying player layout, gameplay logic, or save state. Check desktop appearance and performance.
5. Expand the proven treatment to existing manor features, then create a **small origin-continent arrival-area style sample** without prebuilding the entire map.

> This file establishes standards, **not completed visual implementation**. Plane work items own the production work; modifying this document alone does not constitute a successful art upgrade.
