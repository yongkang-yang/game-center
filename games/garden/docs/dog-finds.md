# DUET-177: dog finds presentation

This branch starts at `main` (initially `d9f1d063`, rebased onto `7a622292` before review handoff). It adds no state to `Garden`, no action,
no endpoint, no discovery log, and no story catalogue.

Ordinary finds use the existing sniff and carry animations, with a small optional
text card instead of a new 3D object. A completed sniff can start a reachable walk
back to the existing return spot. There is no reward or interaction prerequisite.
Foreground play allows a first roll after 90 seconds, then at most one roll every
eight minutes (35% chance), capped at three ordinary presentations per session.
These are local scenery, never permanent facts. Care, fetch, chase, waiting,
sleep, and scope changes can interrupt the return. A blocked return is abandoned.

The card is the shared narration (`src/observations-ui.ts`, from DUET-125) with a
`teaser`: 「小狗在身旁放下了什么。」 plus 「看看」, then the line. It shares that queue with
server observations, ordinary scene lines and the dog's reactions, and a find is not
offered while another line is on screen ("card busy" below means exactly that).
Removing trees or tidying the garden does not consume an object or a story chance.

## DUET-125 handoff (not implemented here)

`setupDogFinds(dog).deliver(DogFindDelivery)` is an in-process presentation seam,
not a network contract or a discovery operation. There is deliberately no caller
in `main.ts` until DUET-125 defines its authenticated personal response adapter.
That adapter must:

- Deliver only already-authorized text after a real server-validated interaction.
  Do not put hidden prose or story conditions in client bundles or shared Garden.
- Supply the current `gardenCode`, stable `memberId`, and a `receiptId` identifying
  this presentation. The UI rejects another member/garden and suppresses duplicate
  receipts within this session. Server persistence, cross-tab deduplication,
  versioning, special-item limits, and long reunion intervals belong to DUET-125.
  A server-authorized later reunion uses a fresh presentation receipt.
- Treat `false` as not presented (card busy, hidden document, wrong scope, duplicate,
  empty/oversized text). Coordinate server acknowledgement/retry with DUET-125;
  `true` means only that this client rendered a card, not that the player read it.
  Closing or ignoring the card must never block progress.
- Provide non-dog/region-based fallback interactions for necessary facts and
  cleanup/offline recovery. This branch cannot lock or advance a story.

The UI shows only one card, never opens an inventory or adds a collection page.
It does not use `Note`, mysteries, needs, announcements, rarity, or reward pools.
Cards expire after 20 seconds unopened / 30 seconds after opening; user text is
assigned with `textContent`. There is no new asset or startup download.

## Parallel work overlap

- `src/scene/dog.ts`: new `find_return` mode, sniff completion hook and foreground
  time hook, carry clip selection, cancellation on care state changes. Reconcile
  with DUET-159/other dog behavior or camera work; keep fetch/bring logic intact.
- `src/main.ts`: setup, identity/garden reset, render scope sync only. DUET-125 can
  wire its personal delivery adapter here after validating the response contract.
- `src/style.css`, `src/changelog.ts`, root `package.json`: additive CSS, public
  ordinary-life changelog entry, new test command. Preserve parallel additions.
- New `dog-finds.ts`, `dog-finds-ui.ts`, test and this document are DUET-177-owned.
  `sim.ts`, server APIs, Note and mystery collections are untouched.

## Validation and independent review

- Required full `npm test`, `npm run typecheck`, `npm run build`, and
  `git diff --check` passed. The focused dog-finds test also passed after review.
- Playwright exercised the actual ordinary sniff callback, navigation completion,
  reveal and close; no page errors, petals stayed at 30. The fixture accelerated
  foreground time and forced the ordinary random roll; it did not create a
  permanent discovery or call a story endpoint.
- Fixed camera screenshots: 1440px desktop / 390px mobile CSS viewports, each
  default / close, day (12) / night (22). No new model or asset budget change.
- Independent code reviewer `code_review`: no blocking findings. Its suggestion
  to avoid an ordinary return overwriting an already open personal card was fixed.
- Independent visual reviewer `visual_review` viewed all eight screenshots with
  only images and AGENTS sections 2.3/2.4, without implementation context. Scores:
  style 4/5, proportions 4/5, occlusion 4/5, readability 4/5, night 4/5; no blockers.
  Non-blocking observations: mobile card could be more compact; desktop text is
  slightly small; night card is bright but consistent with existing UI. Screenshots
  cannot verify mesh/download budgets or interaction; those were checked separately.

During final handoff, main merged the wish-state fix (#45). Rebased onto it,
preserving its changelog entry and wish-state test alongside the DUET-177 additions.
