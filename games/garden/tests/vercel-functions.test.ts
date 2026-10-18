// The Vercel Hobby plan deploys at most 12 serverless functions; one more fails the production deploy
// (exceeded_serverless_functions_per_deployment). Every .ts file under api/ (except _-prefixed helpers) is one.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = 12;
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name.startsWith('_') || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|js|mjs)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : []);
const functions = walk('api');
assert.ok(functions.length <= LIMIT, `${functions.length} API functions exceed the Hobby plan limit of ${LIMIT}: ${functions.join(', ')}`);
console.log(`vercel functions: ${functions.length}/${LIMIT}`);
