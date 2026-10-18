import { randomUUID } from 'node:crypto';
import type { Sql } from './garden-store.js';
import { archiveKey, decryptArchive, digest, encryptArchive, inspectLines, type Keyring } from './garden-archive-codec.js';
import type { ArchiveStorage } from './garden-archive-storage.js';

interface ArchiveJob { id: string; garden_id: string; recorded_day: string; bucket_name: string; key_version: string; event_count: number; completed_count: number }
interface ArchivePage { day: string; number: number; lines: string[]; count: number; first: string; last: string; datasetSha256: string }
export interface ObjectMetadata {
  object_key: string; plaintext_sha256: string; ciphertext_sha256: string;
  plain_bytes: number; object_bytes: number; key_version: string; nonce: string;
}
export async function putAndVerify(storage: ArchiveStorage, keyring: Keyring, key: string, plain: Buffer, version: string, signal: AbortSignal) {
  const encrypted = encryptArchive(plain, key, keyring, version);
  await storage.put(key, encrypted.body, signal);
  const stored = await storage.get(key, signal);
  let decoded;
  try { decoded = decryptArchive(stored, key, keyring); }
  catch { throw new Error('archive_verification'); }
  if (decoded.header.keyVersion !== version || decoded.plain.length !== plain.length || digest(decoded.plain) !== digest(plain)) throw new Error('archive_verification');
  const metadata: ObjectMetadata = { object_key: key, plaintext_sha256: digest(decoded.plain), ciphertext_sha256: digest(stored),
    plain_bytes: plain.length, object_bytes: stored.length, key_version: decoded.header.keyVersion, nonce: decoded.header.nonce };
  return { plain: decoded.plain, metadata };
}
export function archiveError(e: unknown) {
  const message = e instanceof Error ? e.message : '';
  if ((e as { code?: string } | null)?.code === '54000') return 'limit';
  if (message.includes('configuration') || message === 'archive_limit_or_key') return 'configuration';
  if (message === 'archive_storage') return 'storage';
  if (message === 'archive_limit') return 'limit';
  if (/^archive_/.test(message)) return 'verification';
  return 'database';
}

// One garden/ingestion day per invocation, at most four 250-row objects plus its manifest.
// Each acknowledged part is durable; a later invocation resumes using the database cursor.
export async function runArchive(sql: Sql, storage: ArchiveStorage, keyring: Keyring,
  options: { maxParts?: number; budgetMs?: number; now?: () => number } = {}) {
  const owner = randomUUID();
  const initialAttempts = { ...storage.attempts };
  const [{ acquired }] = await sql`SELECT garden_archive_acquire(${owner}::uuid) AS acquired`;
  if (!acquired) return { status: 'throttled', parts: 0, pruned: 0 };
  const now = options.now ?? Date.now;
  const budget = Math.min(40_000, options.budgetMs ?? 40_000), start = now();
  const maxParts = Math.min(4, Math.max(1, options.maxParts ?? 4));
  const signal = AbortSignal.timeout(Math.max(1, budget));
  let job: ArchiveJob | null = null, parts = 0, error: string | null = null;
  try {
    const [{ job: selected }] = await sql`SELECT garden_archive_next(${owner}::uuid,${storage.bucket},${keyring.current}) AS job`;
    job = selected as ArchiveJob | null;
    if (!job) return { status: 'empty', parts, pruned: 0 };
    if (job.bucket_name !== storage.bucket || !keyring.keys[job.key_version]) throw new Error('archive_configuration');
    while (parts < maxParts && now() - start < budget - 10_000) {
      const [{ page }] = await sql`SELECT garden_archive_page(${owner}::uuid,${job.id}::uuid) AS page`;
      if (!page) break;
      const p = page as ArchivePage;
      const plain = Buffer.from(p.lines.join('\n') + '\n');
      const key = archiveKey(job.garden_id, job.recorded_day, job.id, { day: p.day, number: p.number });
      const verified = await putAndVerify(storage, keyring, key, plain, job.key_version, signal);
      const inspected = inspectLines(verified.plain);
      if (inspected.count !== p.count || inspected.datasetSha256 !== p.datasetSha256
        || inspected.entries.some(e => e.row.garden_id !== job!.garden_id || e.row.local_day !== p.day
          || !String(e.row.recorded_at).startsWith(job!.recorded_day))) throw new Error('archive_verification');
      await sql`SELECT garden_archive_ack(${owner}::uuid,${job.id}::uuid,${JSON.stringify({ ...verified.metadata,
        event_count: inspected.count, dataset_sha256: inspected.datasetSha256, restored_lines: inspected.lines })}::jsonb)`;
      parts++;
    }
    if (now() - start >= budget - 10_000) return { status: 'checkpoint', parts, pruned: 0 };
    const [{ page }] = await sql`SELECT garden_archive_page(${owner}::uuid,${job.id}::uuid) AS page`;
    if (page) return { status: 'checkpoint', parts, pruned: 0 };
    // Use PostgreSQL's exact manifest text for the same canonical hash at the receipt boundary.
    const [{ text }] = await sql`SELECT garden_archive_manifest(${owner}::uuid,${job.id}::uuid)::text AS text`;
    const plain = Buffer.from(text + '\n');
    const verified = await putAndVerify(storage, keyring, archiveKey(job.garden_id, job.recorded_day, job.id), plain, job.key_version, signal);
    const manifest = JSON.parse(verified.plain.toString());
    if (manifest.count !== Number(job.event_count) || !Array.isArray(manifest.parts)
      || manifest.parts.reduce((n: number, p: { event_count: number }) => n + p.event_count, 0) !== Number(job.event_count)) throw new Error('archive_verification');
    const [{ pruned }] = await sql`SELECT garden_archive_complete(${owner}::uuid,${job.id}::uuid,${JSON.stringify(verified.metadata)}::jsonb) AS pruned`;
    return { status: 'complete', parts, pruned: Number(pruned) };
  } catch (e) {
    error = signal.aborted ? 'deadline' : archiveError(e);
    // Deliberately omit provider/SQL errors: they can contain URLs, statements or credentials.
    throw new Error(`Archive failed (${error})`);
  } finally {
    await sql`SELECT garden_archive_finish(${owner}::uuid,${job?.id ?? null}::uuid,${error}::text,${storage.attempts.put - initialAttempts.put}::integer,${storage.attempts.get - initialAttempts.get}::integer)`;
  }
}

export async function archiveHealth(sql: Sql) {
  const [health] = await sql`SELECT
    (SELECT max(verified_at) FROM garden_economy_archives WHERE format_version=1) AS last_success_at,
    (SELECT count(*) FROM garden_economy_events WHERE recorded_at<date_trunc('day',clock_timestamp()-interval '30 days','UTC')) AS pending_rows,
    (SELECT count(DISTINCT (garden_id,(recorded_at AT TIME ZONE 'UTC')::date)) FROM garden_economy_events
      WHERE recorded_at<date_trunc('day',clock_timestamp()-interval '30 days','UTC')) AS pending_garden_days,
    (SELECT min(recorded_at) FROM garden_economy_events WHERE recorded_at<date_trunc('day',clock_timestamp()-interval '30 days','UTC')) AS oldest_pending_at,
    (SELECT count(*) FROM garden_economy_archive_jobs WHERE failures>=3 AND finished_at IS NULL) AS paused_jobs,
    (SELECT count(*) FROM garden_economy_archive_parts)+(SELECT count(*) FROM garden_economy_archives WHERE format_version=1) AS object_count,
    (SELECT coalesce(sum(object_bytes),0) FROM garden_economy_archive_parts)+(SELECT coalesce(sum(object_bytes),0) FROM garden_economy_archives WHERE format_version=1) AS object_bytes,
    pg_total_relation_size('garden_economy_events') AS detail_bytes,
    c.last_started_at,c.last_finished_at,c.last_error,c.last_error_at,c.put_attempts,c.get_attempts,c.lease_until,c.next_run_at
    FROM garden_economy_archive_control c WHERE singleton`;
  return health;
}
