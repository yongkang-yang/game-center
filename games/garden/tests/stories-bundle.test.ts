// Run after the production build: catches accidental server imports through ANY transitive dependency.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STORY_EVENTS } from '../../../lib/garden-stories';
import { EXPLORATION_PRIVATE_MARKER, GATES } from '../../../lib/garden-exploration';
import { MESSAGE_STYLE_PRIVATE_MARKER, SPECIAL_STYLE_IDS } from '../../../lib/garden-message-styles';

const root = new URL('../../../dist/garden/', import.meta.url);
const files = readdirSync(root, { recursive: true }).filter((x) => /\.(js|json|html|map)$/.test(x));
assert(files.some((x) => x.endsWith('.js')), 'build the production client first');
for (const file of files) {
  const source = readFileSync(join(root.pathname, file), 'utf8');
  for (const event of STORY_EVENTS) for (const branch of event.branches) {
    assert(!source.includes(branch.text), `unwitnessed prose leaked to ${file}`);
  }
  assert(!source.includes('SERVER ONLY. Never import this module'), `server catalogue leaked to ${file}`);
  assert(!source.includes(EXPLORATION_PRIVATE_MARKER), `exploration thresholds leaked to ${file}`);
  for (const gate of GATES) assert(!source.includes(gate.id), `exploration gate ${gate.id} leaked to ${file}`);
  assert(!source.includes(MESSAGE_STYLE_PRIVATE_MARKER), `message style grants leaked to ${file}`);
  for (const id of SPECIAL_STYLE_IDS) assert(!source.includes(id), `unowned message style ${id} leaked to ${file}`);
}
console.log('silent stories: no event prose in production browser assets');
