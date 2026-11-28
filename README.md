# Game Center

Browser games I build and play, deployed as one Vercel project. The hub at `/` lists every game; each game lives at `/<slug>/`.

| Game | Path | Database |
|---|---|---|
| Shapeline — automation factory puzzle | `/shapeline/` | `shapeline` |
| Woodslide — sliding-block puzzle, 200 levels | `/woodslide/` | `woodslide` |

## Layout

```
hub/                  hub page template (cards are generated from games.json)
games/<slug>/         one Vite app per game (index.html, src/, tests/, cover.svg)
api/<slug>/           that game's serverless API routes
lib/game-db.ts        per-game database access + anonymous player check
db/<slug>.sql         that game's schema
games.json            game registry
scripts/build.mjs     builds every game to dist/<slug>/ and renders dist/index.html
```

## Databases: one Neon project, one database per game

All games share the Neon project **game-center** (created from Vercel Storage), but each game gets:

- its own database (e.g. `shapeline`),
- its own login role (e.g. `shapeline_app`) that can only connect to that database,
- its own connection string in Vercel: `<SLUG>_DATABASE_URL`.

A game's API calls `gameDb('<slug>')`, which only reads `<SLUG>_DATABASE_URL`, so games cannot see each other's data.

## Players and cloud saves

Each browser gets an anonymous player id plus a secret (stored in `localStorage` as `gamecenter:player`, shared by every game on the site). The server stores only a SHA-256 hash of the secret. The **sync code** shown in a game's cloud panel carries id + secret, so entering it on another device continues the same progress. Newest save wins.

## Optional device login

Create a separate identity database and apply `db/identity.sql`, then configure
`IDENTITY_DATABASE_URL` alongside the existing per-game database URLs. When this variable
is unset, authentication behaves exactly as before and pairing entry points stay hidden.
After enabling it, existing players migrate lazily on their next authenticated game request;
keep all per-game `players` tables for game foreign keys and gradual rollout.

Garden settings can generate a single-use, 10-minute login code. Enter it on the new
device's Garden welcome screen to recover the same player and garden. Codes and secrets
travel only in request bodies or headers; only SHA-256 hashes are stored. The newest
paired device becomes active across games. Inactive devices can explicitly take over.
The 80-character sync code still imports a shared device credential; use pairing for
separate devices. Only ten non-revoked devices are retained per player.

`api/identity.ts` handles status, pairing and takeover through `vercel.json` rewrites.
The puzzle games' health routes are also rewritten to their save handlers, preserving
the public URLs while staying below Vercel Hobby's 12-function limit. Public health checks
return `{"ok":true}` for function liveness. For database statistics and the Garden GitHub
probe, send `Authorization: Bearer <GARDEN_LEDGER_ADMIN_TOKEN>` to the same endpoint.
Disabling the identity
variable restores legacy credential checks; newly paired device secrets may not match
older per-game legacy hashes, so keep the original sync credential for a rollback.

Locally, `GARDEN_DEV_IDENTITY=1 npm run dev:garden:local` serves the real identity handler with an
in-memory store; open `localhost:4321` and `127.0.0.1:4321` as two devices to try pairing and takeover.

## API rate limits

Apply the rerunnable [rate-limit schema](db/api-rate-limits.sql) to each game's database
and to the identity database if configured, before deploying the API handlers. New-player
registration shares an IP quota across games when identity is enabled and otherwise uses
each game's database. New save slots use a separate IP quota in each puzzle game's database.

## Adding a game

1. Create `games/<slug>/` (a Vite app; assets must work under base `/<slug>/`) and a `cover.svg`.
2. Add an entry to `games.json`.
3. If it needs a backend: add `api/<slug>/…`, a `db/<slug>.sql` schema, create database `<slug>` + role `<slug>_app` in the game-center Neon project, and set `<SLUG>_DATABASE_URL` in Vercel.

## Commands

```bash
npm install
npm run dev:shapeline   # play one game locally (API calls fall back to local-only saves)
npm run dev:woodslide
npm run levels:woodslide -- 3   # regenerate Woodslide chapter 3 into scripts/out/, then `-- merge`
npm test                # game logic tests
npm run typecheck
npm run build           # → dist/
```

Pushing to `main` deploys to production on Vercel.
