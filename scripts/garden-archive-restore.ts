// Run only on a trusted backend. Never pass credentials or keys as CLI arguments.
import { neon } from '@neondatabase/serverless';
import { readKeyring } from '../lib/garden-archive-codec.js';
import { createArchiveStorage } from '../lib/garden-archive-storage.js';
import { restoreArchive } from '../lib/garden-archive-restore.js';

try {
  const url = process.env.GARDEN_ARCHIVE_RESTORE_DATABASE_URL;
  if (!url || url === process.env.GARDEN_DATABASE_URL) throw new Error('Use an independent disposable restore database');
  const [key, checksum] = process.argv.slice(2);
  if (!key || !checksum) throw new Error('Supply manifest object key and its trusted receipt SHA-256');
  const target = neon(url);
  // Canonical date output is configured per query, including HTTP/pooled connections.
  const result = await restoreArchive(target, createArchiveStorage(), readKeyring(), key, checksum);
  console.info({ event: 'garden_archive_restored', rows: result.rows, datasetSha256: result.datasetSha256 });
} catch {
  console.error('Archive recovery failed. Inspect the disposable target; no game state was restored.');
  process.exitCode = 1;
}
