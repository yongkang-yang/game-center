# DUET-159 · Client dog habits

This change belongs only to DUET-159. It reuses the golden model and existing walk,
sniff, idle and sitting clips; it adds no model or asset (the art creation workflow
is therefore not needed). No camera mode or bridge appearance change is included.

## State and priorities

`scene/dog-life.ts` stores optional, versioned browser habits under a garden and
player scoped key, supplied by `main.ts`. The record holds the last known bed,
one previous bed position, a global presentation cooldown and recent visits.
It is not shared garden state, a discovery record, a reward, or story evidence.
Storage failure falls back to session habits. Each browser may show a different
ordinary walk, even when two people are online.

The previous bed loses attraction over three real days, including time offline.
A move first observed after reopening can be recognized from the last local bed;
a browser with no previous record does not invent an old bed. Blocked or distant
old positions are skipped. Returning the bed to the old location clears that memory.

Interest checks begin after 45–120 seconds and then at intervals of 90–180 seconds;
a location has a ten minute repeat cooldown, retained through reload. Candidates
come from currently present or regrown mushrooms, the door, existing bridge paths
and reachable island grass. Only nearby destinations with a clear walkable segment
are chosen. Scenery changes cancel an in-progress local presentation. Each stop
and walk is bounded. Hunger, sleep, feeding, fetch and active pet interactions
preempt these actions. Waiting at the door keeps its existing schedule, with a
periodic glance and a short delayed greeting when the player actively clicks.

## DUET-125 integration placeholder

`Dog.playStoryCue({ token, point })` is currently **not called** by the application.
DUET-125 must authorize a personal cue and its repeat policy before a future adapter
calls it. It returns false when unavailable, busy, already played this session or
unreachable; accepted cues use sniff → short backward steps → glance. A blocked
retreat is skipped. Camera position is only a glance direction, never a route.

The token cache only prevents duplicate presentation in the current session. It
cannot replace server idempotency, witness validation, permanent discovery state,
or offline recovery. Playback, including a successful return value, must never be
interpreted as proof that a player saw a story. Neutral click observations do not
write anything to the server. No future story names, identities or plot text are
bundled here.

## Parallel work overlap

- `src/scene/dog.ts`: DUET-125 cue adapter, DUET-162 follow/bridge work and other dog
  tasks may edit state transitions, walk completion, command interruption and
  `setGarden`/`setState`. Preserve both navigation safety and care priority.
  Care priority applies to the new interests and cues only: seeing someone off / welcoming them
  home (`waiting`) keeps its existing priority over hunger, night and moping, because commutes
  can fall early in the morning or late in the evening.
- `src/main.ts`: garden/player context setup, dog click handling and camera
  reference for glance direction may overlap other dog integrations.
- `src/changelog.ts`, root `package.json`: append-only entry/test additions may
  overlap every parallel task.
- `scene/dog-life.ts` and its test are new isolated files. No `sim.ts`, API,
  database schema, economic pool or permanent story state is changed.

## Verification

`dog-life.test.ts` covers reload suppression, repeat cooldown, fading old-bed
interest, player separation, corrupt optional storage, bounded cue playback,
backward facing, care/interaction interruption, scenery cleanup and absence of
shared-state mutations. Existing pet navigation tests cover bridge fetch and bed
moves followed by sleep. Repository test, typecheck and build commands are the
submission gates. Fixed overview/close, day/night, desktop/390px screenshots are
reviewed separately under `AGENTS.md` section 3.
