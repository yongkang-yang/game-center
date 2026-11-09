// The Vercel Hobby plan deploys at most 12 serverless functions; one more fails the production deploy
// (exceeded_serverless_functions_per_deployment). Every .ts file under api/ (except _-prefixed helpers) is one.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = 12;
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name.startsWith('_') || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|js|mjs)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : []);
const functions = walk('api');
assert.ok(functions.length <= LIMIT, `${functions.length} API functions exceed the Hobby plan limit of ${LIMIT}: ${functions.join(', ')}`);
console.log(`vercel functions: ${functions.length}/${LIMIT}`);

// Public URLs keep working even though several paths share a single deployed function.
const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
for (const path of ['/identity/status', '/identity/pair/start', '/identity/pair/redeem', '/identity/takeover', '/shapeline/health', '/woodslide/health']) {
  const rewrite = config.rewrites.find((r: { source: string }) => r.source === '/api' + path);
  assert.ok(rewrite, `Missing API rewrite: ${path}`);
  assert.ok(existsSync(rewrite.destination.split('?')[0].slice(1) + '.ts'), `Missing rewrite handler: ${path}`);
}
