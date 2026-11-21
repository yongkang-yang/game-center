import { createHash, randomUUID } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { clientIp } from './identity.js';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export const API_LIMITS = {
  gardenCode: { max: 10, windowMs: 15 * minute },
  playerRegistration: { max: 20, windowMs: hour },
  saveRegistration: { max: 20, windowMs: hour },
  gardenCreation: { max: 5, windowMs: hour },
  wishPlayer: { max: 5, windowMs: day },
  wishGlobal: { max: 50, windowMs: day },
} as const;

type Sql = NeonQueryFunction<false, false>;
type Limit = keyof typeof API_LIMITS;

export function rateBucket(limit: Limit, subject: string) {
  return { key: createHash('sha256').update(`${limit}:${subject}`).digest('hex'), ...API_LIMITS[limit] };
}

export const ipRateBucket = (limit: Limit, req: Request) => rateBucket(limit, clientIp(req));

/** Reserve all buckets or none. */
export async function reserveRateLimit(sql: Sql, ...buckets: ReturnType<typeof rateBucket>[]) {
  const id = randomUUID();
  // As with pairing attempts, take locks in separate statements so the count sees a fresh snapshot.
  const locks = buckets.map(({ key }) => key).sort().map((key) =>
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  const results = await sql.transaction([
    ...locks,
    sql`WITH buckets AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(buckets)}::jsonb) AS b(key text, max int, "windowMs" int)
      )
      INSERT INTO api_rate_limits (id, key, expires_at)
      SELECT ${id}, key, statement_timestamp() + "windowMs" * interval '1 millisecond' FROM buckets
      WHERE NOT EXISTS (
        SELECT 1 FROM buckets b WHERE b.max <= (
          SELECT count(*) FROM api_rate_limits r WHERE r.key = b.key AND r.expires_at > statement_timestamp()
        )
      )
      RETURNING id`,
  ], { isolationLevel: 'ReadCommitted' });
  const reserved = results.at(-1)!.length ? id : null;
  // Expired rows are ignored by the count; prune a bounded batch outside the reservation so buckets never wait on each other.
  if (reserved) await sql`DELETE FROM api_rate_limits WHERE ctid IN (
      SELECT ctid FROM api_rate_limits WHERE expires_at <= statement_timestamp() LIMIT 200)`.catch(() => {});
  return reserved;
}

/** Read-only: true when the bucket is already full. */
export async function rateLimited(sql: Sql, bucket: ReturnType<typeof rateBucket>) {
  const rows = await sql`SELECT count(*)::int AS n FROM api_rate_limits
    WHERE key = ${bucket.key} AND expires_at > statement_timestamp()`;
  return Number(rows[0]?.n ?? 0) >= bucket.max;
}
