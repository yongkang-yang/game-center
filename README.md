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

There is no login yet. Each browser gets an anonymous player id plus a secret (stored in `localStorage` as `gamecenter:player`, shared by every game on the site). The server stores only a SHA-256 hash of the secret. The **sync code** shown in a game's cloud panel carries id + secret, so entering it on another device continues the same progress. Newest save wins.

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
