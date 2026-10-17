# game-center

A collection of browser games built with Vite and deployed on Vercel. Individual games are in games/<slug>/; server API handlers are in api/.

## Repository language and communication

- **Use English for all newly written or edited tracked repository files:** Markdown documentation, README files, agent instructions, code comments, scripts, configuration documentation, and new metadata.
- **Use Simplified Chinese for user conversations, Linear issues and discussions, GitHub PR descriptions, review comments, and PR discussion comments.**
- Do not translate established code identifiers or Chinese player-facing UI/localized content merely to satisfy the repository-documentation language rule. Keep translations where they belong.
- Do not store a substitute native Linear issue template in this repository; the user manages Linear templates in Linear.

## Duet Garden

- Before any task touching games/garden/, **read games/garden/AGENTS.md and games/garden/DESIGN.md**. They contain the implementation process, art direction, asset reuse workflow, acceptance checks, and safety requirements.
- The Garden asset registry is assets/garden/catalog.json. Check reusable models before authoring new ones.
- Before submitting code, run:

      npm test && npm run typecheck && npm run build

- Do not merge pull requests without the user's explicit permission.
