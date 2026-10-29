# game-center

A collection of browser games built with Vite and deployed on Vercel. Individual games are in games/<slug>/; server API handlers are in api/.

## Repository language and communication

- **Use English for all newly written or edited tracked repository files:** Markdown documentation, README files, agent instructions, code comments, scripts, configuration documentation, and new metadata.
- **Use Simplified Chinese for user conversations, Plane work items and discussions, GitHub PR descriptions, review comments, and PR discussion comments.**
- Do not translate established code identifiers or Chinese player-facing UI/localized content merely to satisfy the repository-documentation language rule. Keep translations where they belong.
- Do not store a substitute native Plane work item template in this repository; the user manages Plane templates in Plane.

## Pull requests and large files

- **Review screenshots are never committed** (all PRs). Keep them locally in work/ and show them in the PR's GitHub comments; the repository keeps only short acceptance notes and reproduction scripts.
- **Raw user-supplied source models over 5 MB are not committed.** Store the original in the Google Drive folder recorded in assets/garden/source-manifest.json (05-Tools-Generated/duet-garden-source-models; one flat folder, with each file's SHA-256 and repo path in its Drive description), record its path, SHA-256, size, Drive file id and the script that uses it in that manifest, and gitignore the path; cleaned .blend sources and runtime GLBs are still committed.

## Duet Garden

- Before any task touching games/garden/, **read games/garden/AGENTS.md and games/garden/DESIGN.md**. They contain the implementation process, art direction, asset reuse workflow, acceptance checks, and safety requirements.
- The Garden asset registry is assets/garden/catalog.json. Check reusable models before authoring new ones.
- Before submitting code, run:

      npm test && npm run typecheck && npm run build

- Do not merge pull requests without the user's explicit permission.

## Plane work-item completion

Use the exact project mapping in `plane-projects.json`. PR references and completion are agent-owned. After the related PR is merged and acceptance is verified, explicitly mark the dedicated Plane work item Done. Persistent Trackers remain open across implementations. Do not rely on automatic PR-linking or issue-closing integrations.
