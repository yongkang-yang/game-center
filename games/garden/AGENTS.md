# Duet Garden — Agent Working Instructions

Duet Garden is a shared, two-player 3D garden built with Three.js and Vite, deployed on Vercel, with state stored in Neon. Read these instructions before changing the game.

## 0. Required reading and language policy

**Before every Duet Garden task, including implementation, planning, and code review, read this entire file and the adjacent DESIGN.md.** For any visual change, also inspect ../../assets/garden/catalog.json and its child catalogs, public/models/, and src/scene/ before designing or importing new assets. If DESIGN.md is unavailable, stop visual changes and report the missing reference rather than improvising an art direction. Logic-only work may continue if its own rules are available.

**Communication and repository language are intentionally different:**

- **Use Simplified Chinese** when speaking with the user, writing or updating Plane work items (titles, descriptions, discussions, and checklists), and posting GitHub pull-request descriptions, review comments, and discussion comments. Use Chinese when explaining progress, decisions, and review findings.
- **Use English** for all newly written or edited GitHub repository files: Markdown documents, instructions, READMEs, code comments, scripts, configuration prose, and asset metadata. Do not introduce Chinese prose into tracked files.
- Existing identifiers, filenames, game data, and intentional Chinese player-facing UI/localized text must not be changed simply to satisfy documentation language rules. Keep UI translations localized correctly; translate repository documentation, not user-facing content.
- The actual native **Plane work item templates belong in Plane**, not as duplicate GitHub Markdown templates. The user manages those templates.
- These rules apply to subsequent tasks and to generated agents, even when the conversation is in Chinese.

## 1. Files and commands

| Path | Purpose |
| --- | --- |
| src/sim.ts | Shared game rules for the client and api/garden/*; all state changes go through validated operations here |
| src/main.ts | UI, panels, and the needs-provider host |
| src/scene/* | 3D scene: artisan.ts (palette P and handcrafted materials), world.ts (assembly/picking), props.ts, decor-fancy.ts, dog.ts, plants.ts, home.ts |
| src/loading.ts | Progress indicator and loadModel(url, step), with meshopt decoding |
| DESIGN.md | Mandatory global storybook low-poly art direction and visual acceptance criteria |
| src/needs.ts | The in-game garden-needs bar; register providers using addNeeds() |
| src/changelog.ts | Public-facing release notes; update for visible gameplay changes |
| public/models/ | Runtime GLB files loaded by the game |
| assets/garden/blender/ | Blender source files |
| assets/garden/reference/ | Authorized concept and modeling reference images |
| assets/garden/catalog.json | Library registry pointing to Quaternius, existing runtime models, and future catalogs |
| scripts/assets/check_garden_catalog.py | Read-only registry validation |
| scripts/assets/find_garden_asset.py | Search reusable assets by ID, name, source, or status |
| scripts/blender/ | Reusable headless Blender scripts |
| tests/ | Rule and interaction tests |

Run from the repository root:

    npm test
    npm run typecheck
    npm run build
    npm run dev:garden:local

The local development server at http://localhost:4321 uses an in-memory API. For repeatable testing it provides POST /api/dev/skip?h=6 (skip time), /api/dev/weather?desc=..&rain=.. (weather), /api/dev/petals?n=999 (currency), /api/dev/growth?plot=0&t=0.5 (growth), and /api/dev/js (JavaScript request body with g and now to modify local garden state).

**Before submitting code, require:** npm test && npm run typecheck && npm run build.

## 2. Visual production workflow

### 2.1 Concept images and orthographic references

If an asset is **original or needs a substantial visual redesign**, establish the concept before making the model. A concept image and a modeling reference have distinct purposes. **Directly reusing an approved existing asset does not require new concept images or four-view images.** All choices must comply with DESIGN.md.

#### A. Concept approval

1. Offer **2–4 concept-image prompts per subject** to explore shape, approximate dimensions, placement, color blocks, silhouette, and important details.
2. Include the game style in the prompts: *low-poly, flat shading, soft pastel vertex colors, cozy, rounded silhouettes, no realistic textures, isometric three-quarter view*.
3. The user selects an image-generation tool and approves a final concept. A three-quarter concept view **does not substitute** for orthographic modeling views.

Example concept prompt (replace placeholders for each asset):

    Concept art of [subject] for Duet Garden, a cozy low-poly 3D floating-island
    garden game. [Approximate size and placement in the scene].
    [Shape, proportions, colors, material feel, and distinctive details].
    Low-poly, flat shading, soft pastel vertex colors, cozy,
    rounded silhouettes, no realistic textures, isometric 3/4 view.
    Original design, no logos or real-world brand marks.

#### B. Modeling references: one prompt, four separate images

For each original individual 3D asset, prepare **one complete modeling prompt** describing shape, proportions, colors, parts, defining features, and a neutral pose. Ask for **four distinct image files** showing FRONT, BACK, LEFT, and RIGHT. Do not maintain four separate duplicated prompts or combine views into a single grid, collage, or contact sheet.

Requirements for all four images:

- All views depict the **same approved design**, with identical proportions, features, material colors, and pose. Left and right must be genuine different views, not mirrored copies.
- Use **orthographic projection**, perpendicular to each face. Do not use perspective, wide angle, isometric, or three-quarter views. Match camera height and subject scale.
- Each image includes **one complete subject**, with no cropped appendages, other objects, captions, arrows, measurements, or distracting background. Use uniform lighting and a plain background.
- Use a **consistent neutral pose**: quadrupeds stand naturally, birds stand naturally, humanoids use a T-pose or A-pose as appropriate. Supply separate reference images for actions such as walking, sleeping, eating, rolling, and flying.
- Follow section 2.5 coordinates: Y up, forward +Z, origin at the bottom center (for ground-based assets).
- Resolve contradictions such as mismatched ears, limbs, tail, petal count, or doors before modeling; agents must not guess missing details.

Reusable one-prompt example:

    [Describe exactly ONE approved asset in detail: shape, proportions,
    color blocks, parts, distinctive features and neutral pose.]

    Cozy low-poly 3D game art style, flat shading, soft pastel solid colors,
    rounded cute shapes, no realistic textures, no realistic fur or surface detail.

    Create FOUR SEPARATE IMAGES of this exact same [asset]:
    1. Front view
    2. Back view
    3. Left side view
    4. Right side view

    Each image must contain ONLY ONE [asset] in the SAME neutral pose.
    Use orthographic projection, identical proportions, colors, details
    and pose across all views. Show the entire subject.
    Plain background and even lighting.
    Do not mirror one side to fake the other side.
    Output four individual images, NOT a collage, grid, or contact sheet.

If the generator can produce four independent files in one invocation, use the same complete prompt once. If it only generates one image or assembles a grid, **reuse the same prompt** in four calls while specifying each target direction. Do not create four different tracked prompts in Plane.

| Asset type | Extra reference requirements |
| --- | --- |
| Animal / character | Body proportions, ears, tail, limbs, face markings, consistent standing pose; actions shown separately |
| Plant | Stems, leaves, flowers, root position, growth stages in separate references when needed |
| Building / location component | Openings, roof, entrance, all facades, ground contact, optional top view |
| Prop / decoration | Handles, openings, connectors, visible ornamentation, separate detail views when needed |

#### C. Hand-off and records

1. For original modeling, have the user approve the concept and all four independent orthographic references. Additional top, bottom, and close-up views may supplement the basic four.
2. Save the **user-provided, approved** images under assets/garden/reference/<topic>/ as <asset>-concept.png, <asset>-front.png, <asset>-back.png, <asset>-left.png, and <asset>-right.png. Never invent paths for unsaved files.
3. In the **related Plane work item**, store the **first prompt actually used**, the **final image approved by the user** (attachment or real path), the required orthographic reference paths, and unresolved production details. **Do not record intermediate prompt revisions**, even when the user iterates dozens of times. Reference images inform modeling; they are not runtime game textures.

Create original designs rather than copying a real company's brand name, logo, or livery.

### 2.2 Choose a production route after checking the library

| Route | Intended use | Owner |
| --- | --- | --- |
| A. Procedural/code model | Simple shapes, props, decorative geometry, visual effects | Agent, in src/scene/ |
| B. Licensed ready-made model | Suitable assets with license terms compatible with game distribution, e.g. Quaternius | Agent checks catalog and license, then adapts as necessary |
| C. AI-generated 3D | Complex geometry that does not need intricate skeletal animation | User creates the initial 3D using a chosen tool; agent performs headless Blender cleanup |
| D. Manual Blender authoring | Main character animals, cottage interiors, complex skeletal animation | User authors; agent inspects, optimizes, exports |

**Search approved assets and existing procedural models first.** Prefer reuse when it meets the visual and gameplay requirements. Higher-quality licensed models can improve trees, flowers, paths, and rocks; do not insist on code modeling merely because code could make a rough substitute. Verify all external model origins, license terms, scale, materials, and performance.

For route C, the user creates the initial 3D on their own computer. The agent must not recreate the initial complex model from the reference images with Blender. Headless Blender is for inspection, cleanup, decimation, consistency, and export. Main characters requiring intricate animation follow route D.

In every relevant **Plane work item**, track:

- Stable Asset ID, asset name, world/region, internal-library search result, and selected production route.
- Only the **first actual prompt** (or not applicable) and the **last user-approved concept image**; no prompt revision history.
- Checkboxes: actual 3D model generated, source file available, GLB exported, asset cataloged, game integration complete, style/performance checks passed. **A completed concept image does not mean a 3D model exists.**
- Real paths for images, source files, exported GLB, catalog entry, and integration code, plus third-party source and licensing details.

The user will create native Plane templates separately; **do not commit a substitute issue-template Markdown file to GitHub**.

### 2.3 Art-style rules

**DESIGN.md is the source of truth for Garden visuals.** Use a warm, polished, natural, lived-in **storybook low-poly** style. Match the reference image's rendering quality and atmosphere, **not its geography, structure, placement, or player layout**.

- Keep low-poly facets, rounded and full silhouettes, and gentle surface color variation; avoid photorealistic detail, sharp rock silhouettes, and muddy black shadows.
- Default to flat shading and vertex/solid colors. Foliage is the exception: leaves, petals, grass and leafy crowns share the soft light of the mass they belong to (`Geo.soft`), because flat facets make them look sharp. A small, controlled hand-painted texture is permissible **only after the user approves the exception** and the asset meets DUET-26 texture and performance constraints. Do not import photographic materials.
- The P palette in src/scene/artisan.ts reflects the **current implementation**, not approved final target colors. Validate changes with actual in-game screenshots.
- The manor, industrial and resource islands, cultivation continent, and upper realm can have different local palettes and cultural references while sharing form language, material treatment, and scale.
- Use separate materials for emissive elements managed by world.ts. Do not hide silhouettes behind bloom or change player freedom to arrange scenery.

### 2.4 Asset and loading budgets (DUET-26)

| Asset class | Maximum triangles | Maximum compressed GLB size |
| --- | ---: | ---: |
| Small parts (icons, lights, windsocks, food) | 5,000 | 60 KB |
| Small props and decorations | 20,000 | 250 KB |
| Small buildings (factory, stations, pens) | 50,000 | 600 KB |
| Animated animals | 50,000 | 800 KB |
| Fish and distant LOD assets | 10,000 | 150 KB |
| Cottage-scale building shell | 150,000 | 1.5 MB |

There is currently **no cap on the total first-screen download**; first-screen size will be optimized later as a separate task. The per-asset limits above still apply.

Reuse one model for multiple animals or fish in the same view; distant islands require LOD (level of detail). Split or optimize oversized models, e.g. load the cottage shell first and cottage-home.furniture.glb later. Load everything outside the first screen lazily; do not extend loading.ts startup waits unnecessarily.

### 2.5 glTF conventions

- Meters, Y up, model forward +Z, origin at ground-contact center for grounded models.
- Node names: lowercase English with hyphens, e.g. cow-body and bell, with no spaces; scene code may look up nodes by name.
- Animation clips use action names such as idle, walk, eat, sleep, consistent across variants.
- Keep .blend sources in assets/garden/blender/, export .glb runtime models to games/garden/public/models/<category>/.
- Do not commit personal photos, including images of the user's actual home.

### 2.6 Headless Blender workflow

Blender is available through the bpy Python module (version 5.0.1) in the cloud workspace:

    bash games/garden/scripts/blender/setup.sh
    .blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py model.glb out/

inspect_and_preview.py reports file size, object counts, triangle counts, textures, and animation clips. It renders independent front, side, three-quarter, and top previews using Workbench without a GPU; EGL warnings can be ignored.

Implement repeatable mesh cleanup, decimation, recoloring, node naming, and scaling in scripts/blender/ rather than one-off snippets.

Existing golden retriever pipeline: scripts/blender/golden_from_ai.py cleans an AI-generated draft into a static mesh (assets/garden/blender/golden-retriever-ai.glb). The scripts/build-golden.sh pipeline binds the skeleton (scripts/rig-golden.mjs), bakes the body clips authored as poses with planted paws in scripts/golden-clips.mjs, keeps the mouth clips from assets/garden/blender/golden-clips/, raises the tail/body to avoid intersections, and exports public/models/dog/golden.glb plus its manifest. See docs/golden-retriever-animations.md. Puppy, juvenile, and adult stages share a model and are scaled by age at runtime.

### 2.7 Integrating a model

- npm run build performs meshopt compression on assets in public/models/. The client must load them through loadModel().
- Implement split/transform steps in scripts/build.mjs instead of manually checking in compressed outputs.
- Model failures need a graceful fallback (procedural placeholder or omitted decoration), not a failure to open the entire garden.

## 3. Visual acceptance: fixed-camera screenshots and independent review

Every visual or scene change must pass these steps:

1. Run npm run build && npm run dev:garden:local. Open http://localhost:4321 with Playwright/Chromium. Use /api/dev/* to set time, weather, and growth consistently.
2. Capture the default camera and a close-up, daytime and nighttime, on a desktop viewport (Duet Garden is desktop-only; mobile adaptation is intentionally removed); include weather and seasons when they affect appearance. For before/after comparisons, use the **same camera and conditions**. For actual 3D models, also include inspect_and_preview.py previews.
3. Ask an agent **who did not produce the work** to assess screenshots, available reference imagery, DESIGN.md, and section 2.4. Review style, proportions, occlusion, readability, nighttime rendering, and performance. Do not self-approve the results.
4. Fix findings before submission and show screenshots to the user. When modifying the asset registry, run python3 scripts/assets/check_garden_catalog.py. Validate Quaternius assets with their existing validator when applicable. Respect DUET-26 lazy-loading and desktop performance budgets.

## 4. Game design principles

- **Gentle, not punitive:** Flowers never die, pets never leave, and absence means missing a possible reward, not a penalty. Avoid stressful countdowns or punitive scoring.
- **Two players with personal progress:** Each can complete compatible tasks on their own schedule; do not require simultaneous logins for routine progression. Leave independently achievable goals for both.
- **Clear next actions:** New systems (farm animals, materials, factories) register a needs provider through needs.ts and expose direct actions in the needs bar. Prefer visible scene interactions over deeply hidden panels.
- **Announce visible changes:** Add a user-readable entry at the top of changelog.ts for visible updates. A new ID causes the menu notification dot; never use technical release notes as public copy.
- **No spoilers in public changelogs:** Only discuss already-visible operational improvements, visuals, and fixes. Never reveal unrevealed locations/characters, unlock conditions, exact hidden triggers, quest rewards, monster motives, story truths, branching decisions, or endings. Implementation does not mean player discovery.
- **Human-review public notices:** Assign explicit unique notice IDs. Never generate game notices automatically from commits, PRs, issue titles, task definitions, or private story notes. Run games/garden/tests/news.test.ts and review from a new player's perspective; keyword tests do not replace human reading.
- **Keep updates separate from the player's journal:** Release notes describe version changes; the garden chronicle records expansions that the player has actually completed. Locked characters/buildings/islands must not appear just because the version was updated. Track read states separately.
- **Progress-gated exploration hints:** The needs bar is for everyday care. Do not show undiscovered story or exploration options before the player has found a clue. After discovery, explain known next objectives without giving away the puzzle solution.
- **Separate story source material from player announcements:** Internal drafts, biographies, secret plots, and future plans do not belong in public in-game updates. Files in a public repository can themselves reveal spoilers; keep genuinely secret material in an access-controlled private location.
- **Anniversaries and celebrations:** Present significant dates through the blackboard by the cottage.
- **Player wishes:** In-game wishes create GitHub issues. Progress is recorded on the GitHub issue itself: the `planned` label (or an assignee) means planned, and closing the issue means done (closing as `not_planned` means canceled). Developer planning and discussion belong to the DUET project in self-hosted Plane, using the exact mapping in the maintainer’s local, ignored `plane-projects.json` (tailnet-only, with no deployed Plane integration). After a dedicated work item's related PR is merged and acceptance is verified, the agent explicitly marks it Done; Persistent Trackers remain open.
- **Economy and ledger (DUET-23):** Any feature that creates, moves, converts, consumes or loses petals, materials, fuel or special items follows games/garden/docs/economy-ledger.md: use the single SP table and the delivery-based reservations in the central warehouse, emit ledger events with deterministic IDs, and never store ledger history in the garden JSONB. A full warehouse never blocks renewable rewards (petals and decor still arrive).
- **Backwards-compatible rules:** When changing sim.ts, keep old saves readable through normalize(). Use system version migration when resetting mechanics rather than editing live data in place.
- **Older deployed clients:** Server APIs must handle older clients; the UI prompts for refresh after deployment.

## 5. Test access for new game systems

- For every new game system or major feature, assess whether developers need a test entry point before implementation is complete. Record the decision in the related Plane work item.
- If a test entry point is needed, deliver it with the feature. Prefer the existing operator-created test garden and its test-tools panel; make test actions discoverable and safe to repeat.
- Cover states that would otherwise require long waits, rare weather or seasons, resource collection, special triggers, or progression. Provide clear ways to set up and verify the relevant states without altering normal player progression.
- Keep test-only actions restricted to authorized operators and flagged test gardens. Never expose shortcuts in ordinary player gardens or apply them to production player data.
- Add automated checks for the test action and its access restrictions. If no test entry point is needed, state why in the Plane work item.

## 6. Safety and review rules

- Do not read, print, or commit secrets (database URLs, PLANE_API_KEY, GITHUB_TOKEN, PLANE_WEBHOOK_SECRET, and similar values).
- Never edit the production garden database unless the user explicitly requests it and the intended changes are explained first.
- Leave permanent deletions of Plane work items, database data, and files to the user.
- **The user merges PRs.** Agents may open drafts and write Chinese PR descriptions or review comments, but must not merge without explicit authorization.
- Use original designs rather than copying real brands, logos, or liveries.
- Do not commit private photographs.
