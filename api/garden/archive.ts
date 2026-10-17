import { timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { HttpError, json } from '../../lib/game-db.js';
import { readKeyring } from '../../lib/garden-archive-codec.js';
import { createArchiveStorage } from '../../lib/garden-archive-storage.js';
import { runArchive } from '../../lib/garden-archive.js';

export function authorizeArchive(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) throw new HttpError(503, 'Archive access is not configured');
  const actual = Buffer.from(req.headers.get('authorization') ?? ''), expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError(403, 'Archive access required');
  if (process.env.GARDEN_ARCHIVE_ENABLED !== 'true' || process.env.VERCEL_ENV !== 'production') throw new HttpError(503, 'Archiving is disabled');
  if (new URL(req.url).search) throw new HttpError(400, 'Archive parameters are not accepted');
}
export async function GET(req: Request) {
  try {
    authorizeArchive(req);
    let keyring, storage;
    try { keyring = readKeyring(); storage = createArchiveStorage(); }
    catch { return json({ error: 'Archive configuration is incomplete' }, 503); }
    const databaseUrl = process.env.GARDEN_DATABASE_URL;
    if (!databaseUrl) return json({ error: 'Archive database is not configured' }, 503);
    const sql = neon(databaseUrl, { fetchOptions: { signal: AbortSignal.timeout(45_000) } });
    return json(await runArchive(sql, storage, keyring));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error({ event: 'garden_archive_failure' });
    return json({ error: 'Archive failed; source detail is retained unless verification completed' }, 500);
  }
}
