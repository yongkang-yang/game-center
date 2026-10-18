// Server-only archive format. Never import this module into the game client.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

export const ARCHIVE_PREFIX = 'garden-economy-archive/';
export const MAX_PLAIN_BYTES = 1024 * 1024;
export const MAX_OBJECT_BYTES = MAX_PLAIN_BYTES + 4096;
const MAGIC = Buffer.from('GEA1');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY = new RegExp(`^${ARCHIVE_PREFIX}v1/${UUID}/\\d{4}/\\d{2}/\\d{2}/${UUID}/(?:manifest|\\d{4}-\\d{2}-\\d{2}/part-\\d{6})\\.jsonl\\.gz\\.enc$`);
export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
export function assertArchiveKey(key: string) {
  if (!KEY.test(key)) throw new Error('archive_prefix');
  return key;
}
export function archiveKey(garden: string, day: string, id: string, part?: { day: string; number: number }) {
  const tail = part ? `${part.day}/part-${String(part.number).padStart(6, '0')}` : 'manifest';
  return assertArchiveKey(`${ARCHIVE_PREFIX}v1/${garden}/${day.replaceAll('-', '/')}/${id}/${tail}.jsonl.gz.enc`);
}
export function parseKey(value: string) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new Error('archive_key_configuration');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('archive_key_configuration');
  return key;
}
export interface Keyring { current: string; keys: Record<string, Buffer> }
export function readKeyring(env = process.env): Keyring {
  const current = env.GARDEN_ARCHIVE_KEY_VERSION ?? 'v1';
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(current)) throw new Error('archive_key_configuration');
  const keys: Record<string, Buffer> = Object.create(null);
  try {
    const old = JSON.parse(env.GARDEN_ARCHIVE_DECRYPTION_KEYS ?? '{}');
    if (!old || Array.isArray(old) || typeof old !== 'object') throw new Error();
    for (const [version, key] of Object.entries(old)) {
      if (!/^[a-zA-Z0-9_-]{1,32}$/.test(version) || typeof key !== 'string') throw new Error();
      keys[version] = parseKey(key);
    }
    keys[current] = parseKey(env.GARDEN_ARCHIVE_ENCRYPTION_KEY ?? '');
  } catch { throw new Error('archive_key_configuration'); }
  return { current, keys };
}

export interface EnvelopeHeader { version: 1; algorithm: 'AES-256-GCM'; compression: 'gzip'; keyVersion: string; nonce: string }
export function encryptArchive(plain: Buffer, objectKey: string, keyring: Keyring, version = keyring.current) {
  assertArchiveKey(objectKey);
  if (plain.length > MAX_PLAIN_BYTES || !keyring.keys[version]) throw new Error('archive_limit_or_key');
  const nonce = randomBytes(12);
  const header: EnvelopeHeader = { version: 1, algorithm: 'AES-256-GCM', compression: 'gzip', keyVersion: version, nonce: nonce.toString('base64') };
  const encoded = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(4); length.writeUInt32BE(encoded.length);
  const prefix = Buffer.concat([MAGIC, length, encoded]);
  const cipher = createCipheriv('aes-256-gcm', keyring.keys[version], nonce);
  // Bind both the envelope header and exact object key to the authentication tag.
  cipher.setAAD(Buffer.concat([prefix, Buffer.from(objectKey)]));
  const body = Buffer.concat([prefix, cipher.update(gzipSync(plain)), cipher.final(), cipher.getAuthTag()]);
  if (body.length > MAX_OBJECT_BYTES) throw new Error('archive_limit');
  return { body, header };
}
export function decryptArchive(body: Buffer, objectKey: string, keyring: Keyring) {
  assertArchiveKey(objectKey);
  if (body.length < 25 || body.length > MAX_OBJECT_BYTES || !body.subarray(0, 4).equals(MAGIC)) throw new Error('archive_envelope');
  const length = body.readUInt32BE(4);
  if (length > 2048 || length + 24 >= body.length) throw new Error('archive_envelope');
  const header = JSON.parse(body.subarray(8, 8 + length).toString()) as EnvelopeHeader;
  if (header.version !== 1 || header.algorithm !== 'AES-256-GCM' || header.compression !== 'gzip'
    || !/^[a-zA-Z0-9_-]{1,32}$/.test(header.keyVersion) || !Object.hasOwn(keyring.keys, header.keyVersion)
    || typeof header.nonce !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(header.nonce)) throw new Error('archive_envelope');
  const decipher = createDecipheriv('aes-256-gcm', keyring.keys[header.keyVersion], Buffer.from(header.nonce, 'base64'));
  decipher.setAAD(Buffer.concat([body.subarray(0, 8 + length), Buffer.from(objectKey)]));
  decipher.setAuthTag(body.subarray(-16));
  const compressed = Buffer.concat([decipher.update(body.subarray(8 + length, -16)), decipher.final()]);
  const plain = gunzipSync(compressed, { maxOutputLength: MAX_PLAIN_BYTES });
  return { plain, header };
}

// Keep database JSON text intact: JS numbers cannot round-trip bigint or microsecond timestamps.
export function inspectLines(plain: Buffer) {
  const text = plain.toString('utf8');
  if (!text.endsWith('\n') || !Buffer.from(text).equals(plain)) throw new Error('archive_jsonl');
  const lines = text.slice(0, -1).split('\n');
  const entries = lines.map(line => {
    const row = JSON.parse(line);
    if (!row || typeof row.event_id !== 'string' || !row.event_id || typeof row.garden_id !== 'string') throw new Error('archive_jsonl');
    return { id: row.event_id as string, hash: digest(line), row };
  });
  const ordered = [...entries].sort((a, b) => Buffer.compare(Buffer.from(a.id), Buffer.from(b.id)));
  if (new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('archive_duplicates');
  return { lines, entries, count: lines.length, sha256: digest(plain), datasetSha256: digest(ordered.map(e => `${e.id}:${e.hash}`).join('\n')) };
}
