// Recovery is a trusted-server/CLI operation, with an explicit disposable target marker.
import type { Sql } from './garden-store.js';
import { archiveKey, decryptArchive, digest, inspectLines, type Keyring } from './garden-archive-codec.js';
import type { ArchiveStorage } from './garden-archive-storage.js';
interface ManifestPart {
  part_number: number; local_day: string; first_id: string; last_id: string; event_count: number;
  object_key: string; plaintext_sha256: string; ciphertext_sha256: string;
  plain_bytes: number; object_bytes: number; key_version: string; nonce: string; dataset_sha256: string;
}
export async function restoreArchive(target: Sql, storage: ArchiveStorage, keyring: Keyring,
  manifestKey: string, expectedManifestSha256: string, signal = AbortSignal.timeout(300_000)) {
  if (!/^[0-9a-f]{64}$/.test(expectedManifestSha256)) throw new Error('archive_manifest_checksum_required');
  const [guard] = await target`SELECT EXISTS(SELECT 1 FROM garden_economy_restore_target
    WHERE label='disposable-garden-archive-restore') AND NOT EXISTS(SELECT 1 FROM gardens)
    AND NOT EXISTS(SELECT 1 FROM garden_economy_events) AS safe`;
  if (!guard?.safe) throw new Error('archive_restore_target');
  const manifestBytes = decryptArchive(await storage.get(manifestKey, signal), manifestKey, keyring).plain;
  if (digest(manifestBytes) !== expectedManifestSha256) throw new Error('archive_verification');
  const m = JSON.parse(manifestBytes.toString());
  if (m.version !== 1 || m.algorithm !== 'AES-256-GCM' || m.compression !== 'gzip' || m.bucket !== storage.bucket
    || !Number.isSafeInteger(m.count) || m.count < 1 || m.count > 100_000
    || !Array.isArray(m.parts) || m.parts.length < 1 || m.parts.length > 10_000
    || manifestKey !== archiveKey(m.garden, m.recordedDay, m.id)) throw new Error('archive_manifest');
  let count = 0; const seen = new Set<string>();
  for (let index = 0; index < m.parts.length; index++) {
    const p = m.parts[index] as ManifestPart;
    if (p.part_number !== index + 1 || p.object_key !== archiveKey(m.garden, m.recordedDay, m.id, { day: p.local_day, number: p.part_number })) throw new Error('archive_manifest');
    const body = await storage.get(p.object_key, signal);
    if (body.length !== p.object_bytes || digest(body) !== p.ciphertext_sha256) throw new Error('archive_verification');
    const restored = decryptArchive(body, p.object_key, keyring);
    const info = inspectLines(restored.plain);
    if (restored.header.keyVersion !== p.key_version || restored.header.nonce !== p.nonce
      || restored.plain.length !== p.plain_bytes || info.sha256 !== p.plaintext_sha256
      || info.datasetSha256 !== p.dataset_sha256 || info.count !== p.event_count
      || info.entries[0].id !== p.first_id || info.entries.at(-1)?.id !== p.last_id) throw new Error('archive_verification');
    for (const e of info.entries) {
      if (seen.has(e.id) || e.row.garden_id !== m.garden || e.row.local_day !== p.local_day
        || !String(e.row.recorded_at).startsWith(m.recordedDay)) throw new Error('archive_verification');
      seen.add(e.id);
    }
    // Cast from original raw text inside PostgreSQL; do not serialize parsed JS numbers.
    const rows = JSON.stringify(info.lines);
    const [typed] = await target`SELECT * FROM garden_archive_validate_rows(${rows}::jsonb)`;
    if (Number(typed.n) !== info.count || typed.checksum !== p.dataset_sha256) throw new Error('archive_restore_checksum');
    await target`INSERT INTO garden_economy_restore_events SELECT r.* FROM jsonb_array_elements_text(${rows}::jsonb) l(line)
      CROSS JOIN LATERAL jsonb_populate_record(NULL::garden_economy_events,l.line::jsonb) r
      ON CONFLICT(garden_id,event_id) DO NOTHING`;
    count += info.count;
  }
  const [actual] = await target`SELECT * FROM garden_archive_restored_snapshot(${m.garden}::uuid,${m.recordedDay}::date)`;
  // This query must use the same UTC/ISO representation even on differently configured servers.
  if (count !== m.count || actual.n !== m.count || actual.checksum !== m.datasetSha256) throw new Error('archive_restore_checksum');
  return { rows: count, datasetSha256: actual.checksum, garden: m.garden, recordedDay: m.recordedDay };
}
