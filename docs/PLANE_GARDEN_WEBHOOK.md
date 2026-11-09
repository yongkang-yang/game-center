# Plane to Garden wish progress

Players continue to create GitHub issues. Developers link those GitHub issue URLs in a Plane work item's description or links. An authenticated Plane webhook reconciles all linked work item states, then updates the existing GitHub labels/comments/closure and Garden boards. Player GET requests read GitHub status; they do not scan Plane links or push progress.

## Cutover after the PR is merged and deployed

Plane limits this credential to about 60 requests per minute in live testing. The handler uses a URL-only reference index and bulk live state reads; it does not scan every work item attachment on each event. The index mirrors associations only, never task status.

1. Test and apply `db/garden-plane-links.sql` on a disposable database branch first, then the Garden database during cutover. Ensure the application role can read/write the two reference-index tables. No production migration is run by this PR.
2. With the Plane webhook disabled and DUET description/link edits paused, inject `PLANE_API_KEY` and `GARDEN_DATABASE_URL` into a trusted backend and run `node --import tsx scripts/bootstrap-plane-garden-links.ts --apply --confirm-hook-disabled --confirm-project-quiescent`. The script respects the request limit and marks the index complete only after all pages succeed. An interruption leaves it incomplete; rerun before enabling delivery. Without `--apply`, it prints a plan and performs no I/O.
3. Configure the deployment's `PLANE_API_KEY` using the existing YK-Credentials `plane` credential. The service uses workspace `yongkang`, project `3df72bd7-fff6-4eae-b5e9-f5c4b4a49b38` (`DUET`), and Plane REST API v2. Do not paste secrets into this repository.
4. In Plane workspace settings, create a **v2** webhook at the deployed `/api/garden/plane-hook` URL. Subscribe to `workitem.created`, `workitem.updated`, `workitem.archived`, `workitem.deleted`, `workitem.link.created`, `workitem.link.updated`, and `workitem.link.deleted`. Without `workitem.deleted`, a deleted item keeps its index entry and later reconciliation of its wishes fails. Filter by `project_id = "3df72bd7-fff6-4eae-b5e9-f5c4b4a49b38"`.
5. Put the generated signing secret into the deployment's `PLANE_WEBHOOK_SECRET`. Keep the webhook disabled until the deployed endpoint has that secret. Do not log the secret or commit it in a configuration file.
6. Test a dedicated test wish through planned and completed states, with another linked unfinished work item to verify that partial completion does not close the GitHub issue. Confirm retries do not duplicate ordinary sequential transitions.
7. Disable the old Linear webhook and retire its API key/secret from this application after the Plane test succeeds. No Linear API fallback remains. Do not change credentials used by other applications.

The handler validates the raw-body `X-Plane-Signature`, workspace UUID, and project UUID. An uninitialized reference index or a partial/failed Plane snapshot is an error, not an empty set of unfinished work. Existing direct-to-Linear wishes are resolved through imported `external_id` UUIDs in the DUET project and persisted with their Plane UUID on refresh. They never cause new work items to be created.

Only the agent marks the developer's dedicated Plane item Done after its related PR has merged and delivery is verified. The webhook does not infer that a PR merged, and this change adds no PR-to-Plane closing integration.

This PR prepares the endpoint and tests. Production cutover follows merge/deployment; do not enable a webhook against an endpoint that has not been deployed.

The index migration and production query helpers were also exercised against a disposable PostgreSQL 16 instance: repeated migration, incomplete bootstrap rejection, multiple associations, project isolation, stale observations, unlinking, empty lookups, and the JSON-array constraint passed. This local check does not replace testing the migration and application role on a disposable branch of the target database before production cutover.
