# Encrypted economy archive (DUET-46)

## Delivery boundary

This implementation builds on DUET-23 / PR #75. It introduces no Cron schedule and is disabled
unless both `GARDEN_ARCHIVE_ENABLED=true` and `VERCEL_ENV=production` are present. No production
database, R2 bucket, image object, public domain, WAF rule, lifecycle rule or budget setting is
changed by the migration or tests. `vercel.json` only gives this function a 60-second ceiling.
Scheduling and production activation are separate operator work after the checks below.

The game save remains authoritative. Only `garden_economy_events` detail is eligible for deletion.
No character, equipment, active order, inventory, reservation or story state is pruned. Ledger
events describe already committed economic facts; archiving a historical transfer does not remove
the current cargo/order represented by the game save. Daily aggregates, balances, observations,
and permanent event-id receipts remain in Neon. The client imports no archive code or files.

## Object layout and confidentiality

Reuse the **existing image bucket**. Configure an independent R2 S3 token with **Object Read & Write
for that one existing bucket**, without account administration. Do not reuse the image uploader's
client credentials. Ordinary long-lived R2 tokens are bucket scoped, **not prefix scoped**; code
checks are damage prevention, not an IAM isolation boundary.

Every key must match the code's fixed `garden-economy-archive/` allowlist:

```text
garden-economy-archive/v1/<internal-garden-uuid>/YYYY/MM/DD/<archive-uuid>/<local-business-day>/part-000001.jsonl.gz.enc
garden-economy-archive/v1/<internal-garden-uuid>/YYYY/MM/DD/<archive-uuid>/manifest.jsonl.gz.enc
```

The outer date is the UTC **ingestion day**, matching DUET-23's immutable retention boundary.
Parts are additionally split by the persisted local business date and event-id cursor. Late
offline facts enter a new ingestion bucket, preserving their original business day; they never
rewrite an already archived day. The fixed garden offset is not an IANA/DST timezone. Empty days
produce no objects. Keys contain opaque UUIDs, never pairing codes or nicknames; no real R2
folders need to be created.

Both data and manifest are gzip compressed **before application-side AES-256-GCM encryption** on
the trusted server. The binary envelope is `GEA1 | uint32be header length | JSON header | ciphertext
| 16-byte authentication tag`. The bounded header contains format/algorithm/compression versions,
key version and a random 96-bit nonce. Header bytes and the exact object key are authenticated as
AAD. The key, event IDs, amounts and manifest content are never uploaded as plaintext metadata.
R2 SSE is not a substitute for this encryption. Downloads use S3 credentials from the backend,
not the public image domain. No anonymous decryption/download route exists.

The adapter implements only conditional PUT (`If-None-Match: *`) and GET. It exposes no bucket
creation, listing, ACL, lifecycle, public-access or object-deletion operation. A retry reads and
validates an existing object instead of overwriting it with a new nonce. A conflicting/corrupt
object stops progress and retains source detail. Unacknowledged ciphertext may remain after a
crash; there is intentionally no automatic R2 cleanup.

## Server configuration

Set secrets only in the Production server environment; never use `VITE_`/`NEXT_PUBLIC_`, CLI
arguments, tracked `.env` files, logs, client responses or GitHub for secret material.

| Variable | Purpose |
| --- | --- |
| `GARDEN_DATABASE_URL` | Existing garden database, unchanged |
| `R2_ACCOUNT_ID` **or** `R2_S3_ENDPOINT` | Cloudflare's actual S3 endpoint; regional/jurisdiction `.eu` / `.fedramp` endpoints are accepted. Full endpoint takes precedence |
| `R2_BUCKET_NAME` | Existing image bucket, never a newly provisioned bucket |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Independent backend-only archive token |
| `GARDEN_ARCHIVE_PREFIX` | Exactly `garden-economy-archive/`; anything else fails closed |
| `GARDEN_ARCHIVE_ENCRYPTION_KEY` | Base64 encoding of exactly 32 random bytes |
| `GARDEN_ARCHIVE_KEY_VERSION` | Stable version label, default `v1` |
| `GARDEN_ARCHIVE_DECRYPTION_KEYS` | Optional backend-only JSON map of previous version labels to base64 keys |
| `CRON_SECRET` | Independent random bearer secret, at least 32 characters |
| `GARDEN_LEDGER_ADMIN_TOKEN` | Existing independent administrator secret for read-only health |
| `GARDEN_ARCHIVE_ENABLED` | Omit for this issue. Explicit `true` is a later production activation |

`GET /api/garden/archive` checks the exact `Authorization: Bearer <CRON_SECRET>` before database
or R2 access. Missing configuration/disabled/preview returns 503; wrong credentials return 403.
Query parameters cannot override bucket, prefix, retention, garden or limits. Responses are
`no-store` and contain only status/counts or generic errors. Provider and SQL exception text is
not logged by the archive handlers. The administrator token cannot execute the Cron route, and
the Cron token cannot read the administrator health route.

## Migration, execution and failure boundaries

Apply `garden.sql`, `garden-economy.sql`, then `garden-economy-archive.sql` on a disposable database
first. The archive migration is rerunnable. It installs progress/control/part metadata and adds
optional manifest fields to the existing receipt table; it does not rewrite saves. New functions
are `SECURITY INVOKER`, with execution revoked from PUBLIC. Use the database owner or explicitly
grant only the required functions/tables to a trusted archiver role; never grant them to a player
role. Keep the existing DUET-23 prune function revoked from PUBLIC.

The execution sequence is:

1. Acquire a database-persisted, owner-fenced global lease. Minimum invocation spacing is 60
   seconds; lease recovery after process death takes at most 120 seconds. No session/advisory
   lock is assumed over Neon HTTP.
2. Select one oldest eligible garden/UTC ingestion day, or resume a job. The **whole** day must
   have ended at least 30 days ago. Snapshot exact row count and the DUET-23 dataset SHA-256, under
   the garden row lock. An ingestion day over 100,000 events is paused for operator partitioning
   rather than running an unbounded snapshot/export. Other jobs can continue.
3. Export at most 250 rows and 1 MiB of raw UTF-8 JSONL per part, within one local business day.
   PostgreSQL produces canonical text under UTC/ISO settings. JS never reserializes parsed bigint
   amounts or microsecond timestamps. A single oversized row fails safely and eventually pauses.
4. Gzip, encrypt, conditional PUT, then **GET the stored bytes**. Enforce content length/object
   size, authenticate/decrypt, decompress with a 1 MiB output cap, and check plaintext length,
   SHA-256, row count, unique IDs, garden/date and dataset checksum.
5. PostgreSQL reconstructs typed rows from the decrypted original strings and recomputes the
   logical checksum. Re-export the expected page and compare before acknowledging its immutable
   metadata/cursor. A failure leaves the cursor and source rows intact.
6. After all parts are acknowledged, create and PUT/GET-verify the encrypted completion manifest.
   It contains dates, row counts, event-ID ranges, resource/kind amount totals (decimal strings),
   part keys/byte lengths, file and dataset hashes, versions, algorithms and nonces.
7. In one database transaction, lock the garden, recheck the full count/checksum against the fixed
   snapshot, register the verified receipt, and call DUET-23's independently guarded prune function.
   The latter checks the 30-day boundary, exact full dataset checksum/count and prior pruning.
   Any error rolls back both receipt and deletion. Success does not remove permanent dedup keys.

An invocation handles one garden/day and at most four parts (1,000 rows), plus one manifest, with
a 40-second work budget and a 10-second reserve before starting another object. Database HTTP
requests abort at 45 seconds and the Vercel function ceiling is 60 seconds, including Hobby.
Each R2 operation has a 2-second connection timeout, 5-second request timeout and at most two SDK
attempts. Normal maximum is five PUTs + five GETs, each potentially retried once. Processing
larger days resumes across invocations without deleting partial source buckets. A slow SQL
snapshot/aggregate can still exceed the HTTP budget on a large/loaded database; a lost response
is retried through durable state, and database lease fencing prevents a stale worker committing
progress. Measure Neon latency and tune PostgreSQL role `statement_timeout` before activation.

Failures persist only a fixed error category, with 5/10/20-minute backoff. Three consecutive
failures pause that job; successful part progress resets the failure count. A later invocation
can process other days/gardens. For a paused job, first inspect storage/key availability or the
size/source-change error. After repair, a database owner can reset that **specific** job's
`failures=0,next_attempt_at=now()`. Never forge a receipt, bypass the prune function, alter an
archived source bucket to make a hash match, or replace/delete existing image objects. Object
conflicts/source changes require a reviewed recovery/new archive plan, not automatic overwrite.

## Restore and key custody

Back up every versioned encryption key independently of Vercel, in an access-controlled password
manager or offline recovery store. Record version label and custody/access process there; do
not put the key in a Linear/GitHub issue. Keep at least one independently recoverable backup and
test access. A lost key makes its historical objects permanently unreadable.

Rotation: add the old version/key to `GARDEN_ARCHIVE_DECRYPTION_KEYS`, then change the active
version/key. Never change the bytes assigned to an existing version. Existing jobs stay pinned
to their original version and new jobs use the new one. Keep all old keys while any object/job
references them. This issue changes no live keys or provider configuration.

For recovery, use a trusted backend with the independent R2 credentials and versioned keys.
Create an **empty disposable database**, apply the three migrations above, then explicitly
apply `db/garden-economy-restore.sql`. The last migration refuses a database containing gardens
or live detail and creates a disposable-target marker and a separate typed staging table.

Set `GARDEN_ARCHIVE_RESTORE_DATABASE_URL` to that disposable target. It must differ from the
production URL; marker/empty-live-table checks additionally reject a differently spelled URL
that points to a live garden database. Retrieve the manifest object key and `manifest_sha256`
from the trusted verified Neon receipt, and run:

```sh
npm run restore:garden:archive -- '<manifest-object-key>' '<trusted-manifest-sha256>'
```

The script checks the trusted manifest hash, authenticates/decrypts each object, verifies every
length/hash/nonce/count/range, and restores raw text through typed PostgreSQL records. It checks
the full restored ingestion-day dataset checksum, independent of session timezone/datestyle.
It supports repeat restoration without replacing rows; conflicting target data fails the final
checksum. Failures can leave partial **staging** data and do not restore gameplay state or change
production. Restoration across multiple ingestion buckets can rebuild historical business-day
postings/flows; compare complete-day coverage with the retained daily tables, including later
offline facts, rather than treating one ingestion bucket as the complete business day.

Before enabling cleanup in production, run a recovery drill with the backed-up key material and
compare reconstructed account/day counters and flow dimensions with the corresponding complete
Neon summaries. Repeat after key rotation and periodically. The integration test performs this
drill on two disposable PostgreSQL databases, including bigint and microsecond preservation.

## Public access and cost checks before activation

These checks are **operator prerequisites, not changes performed by this PR**:

- Inventory every current public entry point: custom image domains, `r2.dev`, Workers/proxies and
  any alternate domain. Record actual URLs privately. Do not call the prefix private.
- On each applicable custom domain, add a WAF Custom Rule that blocks paths starting with
  `/garden-economy-archive/`, without changing image paths. Check plan/zone coverage and test a
  representative existing image before and after. A WAF rule on one hostname does not cover
  `r2.dev` or another proxy automatically.
- Check whether `r2.dev` is enabled. If the image workflow depends on it, preserve it and record
  that guessed archive URLs can still be requested there; strong application encryption remains
  the confidentiality control. Do not disable image public access as part of activation.
- For **every** actual public entry point, request a known encrypted test object and confirm a
  denial or exact ciphertext. Never upload a plaintext canary or secrets to the public bucket.
- Inspect existing R2 lifecycle rules. Ensure none expire the archive prefix. Do not install
  archive auto-expiration or change a broad image lifecycle rule without compatibility review.
- Configure Cloudflare Budget Alerts and request/storage anomaly alerts. Budget Alerts are
  notifications, **not a hard spending cap**. Monitor actual Cloudflare billing/metrics as the
  authority for storage, Class A/B operations, other image traffic and orphan objects.
- Verify production-only secrets, isolated recovery, token bucket scope and Neon performance;
  only then separately approve activation and a once-daily Vercel schedule (suggested UTC 03:00).
  A once-daily schedule may take several days to drain a large backlog; an operator can request
  additional authenticated invocations respecting the 60-second gate. This PR adds no schedule.

`GET /api/garden/economy?view=archive-health` accepts only `GARDEN_LEDGER_ADMIN_TOKEN`, checks authorization
before DB access, and uses `no-store`. It returns last success, pending eligible garden/days and
rows, oldest pending timestamp, verified object count/bytes, detail relation/index bytes, recent
sanitized error/time, paused jobs, lease and cooldown, and persisted R2 attempt counters. It
performs no R2 writes and exposes no object keys, event values or decryption material. Counts
describe verified objects and finished invocation accounting; process death can leave orphan
objects/unpersisted attempts. They do not replace Cloudflare metrics or imply a hard budget cap.
Alert on increasing oldest-pending age, nonzero paused jobs, stale last success, repeated errors,
rapid relation growth, request spikes and spending thresholds. Empty history is a normal idle
state, not an archive failure.

## Reproduction and evidence

```sh
npm test
npm run typecheck
npm run build
docker run --name archive-review -e POSTGRES_HOST_AUTH_METHOD=trust -d postgres:17-alpine
GARDEN_LEDGER_TEST_CONTAINER=archive-review npm run test:garden:ledger:db
GARDEN_LEDGER_TEST_CONTAINER=archive-review npm run test:garden:archive:db
```

Tests never consume a configured production DB/R2 URL. Unit tests exercise actual S3 SDK
serialization/retry middleware with an in-process HTTP handler. Integration tests use real
PostgreSQL 17 with in-memory R2, preserving a pre-existing image sentinel; they cover migration
reruns, lease races/expiry, multi-invocation progress, failures/retries, mutation/corruption gates,
UTC ingestion/local business dates, empty/recent/late/backfill days, key rotation, immutable
objects, source retention, isolated restoration, exact numbers/timestamps and daily reconciliation.
Live R2 transport, all public domains, WAF coverage, lifecycle compatibility, budget alert delivery,
Vercel production timing and Neon production latency remain deployment checks; no claim of live
verification or activation is made here.

Local acceptance on 2026-10-17: `npm test`, `npm run typecheck`, `npm run build`, the existing
ledger DB integration suite and the new archive DB suite passed. The archive suite exported
1,251 facts across two business days into six data objects plus an encrypted manifest, resumed
across invocations, restored into a second disposable PostgreSQL 17 database, and exactly matched
retained daily flow dimensions and account posting counters. It also exercised negative UTC
offsets, the 30-day boundary, byte-based partitioning and an oversized row that remained unpruned.
No archive identifiers or environment secrets appeared in the built player bundle.
