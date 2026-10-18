import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ARCHIVE_PREFIX, MAX_OBJECT_BYTES, assertArchiveKey } from './garden-archive-codec.js';

export interface ArchiveStorage {
  bucket: string;
  attempts: { put: number; get: number };
  put(key: string, body: Buffer, signal: AbortSignal): Promise<void>;
  get(key: string, signal: AbortSignal): Promise<Buffer>;
}
export function readStorageConfig(env = process.env) {
  if (env.GARDEN_ARCHIVE_PREFIX !== ARCHIVE_PREFIX) throw new Error('archive_configuration');
  const endpoint = env.R2_S3_ENDPOINT ?? (env.R2_ACCOUNT_ID ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('archive_configuration'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
    || url.pathname !== '/' || !/^[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(url.hostname)
    || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.R2_BUCKET_NAME ?? '')
    || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) throw new Error('archive_configuration');
  return { endpoint: url.origin, bucket: env.R2_BUCKET_NAME!, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } };
}

export class R2ArchiveStorage implements ArchiveStorage {
  readonly attempts = { put: 0, get: 0 };
  constructor(readonly bucket: string, private readonly client: S3Client) {
    // finalizeRequest is inside the retry loop: count actual signed request attempts.
    client.middlewareStack.add((next, context) => async args => {
      if (context.commandName === 'PutObjectCommand') this.attempts.put++;
      if (context.commandName === 'GetObjectCommand') this.attempts.get++;
      return next(args);
    }, { step: 'finalizeRequest', name: 'gardenArchiveAttempts', priority: 'low' });
  }
  async put(key: string, body: Buffer, signal: AbortSignal) {
    assertArchiveKey(key);
    if (body.length > MAX_OBJECT_BYTES) throw new Error('archive_limit');
    try {
      await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body,
        ContentType: 'application/octet-stream', CacheControl: 'no-store', IfNoneMatch: '*' }), { abortSignal: signal });
    } catch (e) {
      // Crash after PUT is recovered by verifying the existing immutable object, never overwriting it.
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412) throw new Error('archive_storage');
    }
  }
  async get(key: string, signal: AbortSignal) {
    assertArchiveKey(key);
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }), { abortSignal: signal });
      if (!result.Body || result.ContentLength == null || result.ContentLength > MAX_OBJECT_BYTES) throw new Error();
      const chunks: Buffer[] = []; let length = 0;
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        const data = Buffer.from(chunk); length += data.length;
        if (length > MAX_OBJECT_BYTES) {
          (result.Body as { destroy?: () => void }).destroy?.();
          throw new Error();
        }
        chunks.push(data);
      }
      if (length !== result.ContentLength) throw new Error();
      return Buffer.concat(chunks);
    } catch { throw new Error('archive_storage'); }
  }
}
export function createArchiveStorage(env = process.env) {
  const config = readStorageConfig(env);
  return new R2ArchiveStorage(config.bucket, new S3Client({ endpoint: config.endpoint, region: 'auto',
    credentials: config.credentials, maxAttempts: 2, forcePathStyle: true,
    requestHandler: { connectionTimeout: 2000, requestTimeout: 5000 } }));
}
