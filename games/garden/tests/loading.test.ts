import assert from 'node:assert/strict';
import { loadProgress } from '../src/loading';

// The loader can complete via finish() without ever reporting a separate scene progress update.
// Exercise a real pending distant-asset request, plus a partial dependency and a late subscriber.
const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null } });
try {
  let scene = false, pair = false;
  const distant = loadProgress.when('scene').then(() => { scene = true; });
  const models = loadProgress.when('cottage', 'dog').then(() => { pair = true; });
  loadProgress.set('cottage', 1);
  await Promise.resolve();
  assert.equal(scene, false); assert.equal(pair, false);
  loadProgress.finish();
  await Promise.race([Promise.all([distant, models]), new Promise((_, reject) => setTimeout(() => reject(new Error('startup completed without releasing deferred assets')), 1000))]);
  assert(scene && pair);
  await loadProgress.when('scene');
  loadProgress.finish(); // idempotent completion
  // Let the existing UI fade timeout complete while the DOM stub is installed.
  await new Promise((resolve) => setTimeout(resolve, 280));
} finally {
  if (previous) Object.defineProperty(globalThis, 'document', previous);
  else Reflect.deleteProperty(globalThis, 'document');
}
console.log('loading: completion releases deferred scene/model requests and late subscribers');
