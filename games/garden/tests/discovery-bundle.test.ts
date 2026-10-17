// Run after npm run build. Includes HTML, JSON, source maps and every transitive JS chunk.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTS, MYSTERY_ITEMS } from '../../../lib/garden-mysteries';
const root = new URL('../../../dist/garden/', import.meta.url);
const files = readdirSync(root, { recursive: true }).filter(x => /\.(js|json|html|map)$/.test(x));
assert(files.some(x => x.endsWith('.js')), 'build the client first');
const privateText = [...QUESTS.flatMap(q => [q.title, q.story, q.hint, ...q.steps.map(s => s.title)]),
  ...MYSTERY_ITEMS.flatMap(it => [it.name, it.description])];
for (const file of files) {
  const source = readFileSync(join(root.pathname, file), 'utf8');
  for (const text of privateText) assert(!source.includes(text), `${file} preloads undiscovered text: ${text}`);
}
console.log('Discovery bundle: no quest titles, solutions, drop sources, item names or descriptions in public JS/HTML/JSON/maps.');
