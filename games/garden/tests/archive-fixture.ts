import { MAX_OBJECT_BYTES, assertArchiveKey } from '../../../lib/garden-archive-codec.js';
import type { ArchiveStorage } from '../../../lib/garden-archive-storage.js';

export class MemoryArchiveStorage implements ArchiveStorage {
  bucket = 'existing-image-bucket';
  attempts = { put: 0, get: 0 };
  objects = new Map<string, Buffer>([['screenshots/keep.png', Buffer.from('original screenshot')]]);
  failPut = false; failGet = false; corruptGet = false;
  afterPut?: () => Promise<void>;
  async put(key: string, body: Buffer, signal: AbortSignal) {
    assertArchiveKey(key); signal.throwIfAborted(); this.attempts.put++;
    if (this.failPut) throw new Error('archive_storage');
    if (body.length > MAX_OBJECT_BYTES) throw new Error('archive_limit');
    if (!this.objects.has(key)) this.objects.set(key, Buffer.from(body));
    await this.afterPut?.();
  }
  async get(key: string, signal: AbortSignal) {
    assertArchiveKey(key); signal.throwIfAborted(); this.attempts.get++;
    if (this.failGet) throw new Error('archive_storage');
    const body = Buffer.from(this.objects.get(key)!);
    if (this.corruptGet) body[body.length - 1] ^= 1;
    return body;
  }
}
