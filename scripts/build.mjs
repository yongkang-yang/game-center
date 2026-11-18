import { prepareSnowModel } from './prepare-snow-models.mjs';
import { checkSnowModels } from './check-snow-models.mjs';
import { checkTropicalModels } from './check-tropical-models.mjs';
import { checkGateModels } from './check-gate-models.mjs';
import { prepareGateModel } from './prepare-gate-model.mjs';
import { checkAirportModels } from './check-airport-models.mjs';
import { checkPetModels } from './check-pet-models.mjs';
import { checkIndustryModels } from './check-industry-models.mjs';
import { checkLighthouseModels } from './check-lighthouse-models.mjs';
// Builds every game listed in games.json into dist/<slug>/ and renders the hub page into dist/.
import { build } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prepareVolcanoModels } from './prepare-volcano-models.mjs';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const root = resolve(import.meta.dirname, '..');
const games = JSON.parse(readFileSync(resolve(root, 'games.json'), 'utf8'));
const dist = resolve(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const g of games) {
  console.log(`\n▶ building ${g.slug}`);
  // every .html file in the game folder is a page (most games have just index.html)
  const gameRoot = resolve(root, 'games', g.slug);
  const input = Object.fromEntries(readdirSync(gameRoot).filter((f) => f.endsWith('.html')).map((f) => [f.replace(/\.html$/, ''), resolve(gameRoot, f)]));
  await build({
    root: gameRoot,
    base: `/${g.slug}/`,
    logLevel: 'warn',
    // which commit this page was built from; the API answers with its own, so open pages can tell they're stale
    define: { __BUILD__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'dev') },
    build: { outDir: resolve(dist, g.slug), emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input } },
  });
}

// The cottage: split its furniture into a second file, so the first screen only downloads the shell
// (walls, roof, porch, doors, windows) and the furniture follows in the background / on going inside.
async function splitFurniture(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!manifest.model || !manifest.furniture_groups?.length || manifest.furniture_model) return;
  const dir = resolve(manifestPath, '..'), src = join(dir, manifest.model);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const furn = new Set(manifest.furniture_groups);
  const subtree = (n, out = new Set()) => { out.add(n); for (const c of n.listChildren()) subtree(c, out); return out; };
  // shell: everything but the furniture
  const shell = await io.read(src);
  for (const n of shell.getRoot().listNodes()) if (furn.has(n.getName())) for (const d of subtree(n)) d.dispose();
  await shell.transform(prune({ keepLeaves: true })); // keep emptied rooms: the furniture hangs back on them
  // furniture: the furniture subtrees plus their (mesh-less) ancestors, so each piece knows where it hangs
  const fdoc = await io.read(src);
  const keep = new Set(), ancestors = new Set();
  for (const n of fdoc.getRoot().listNodes()) if (furn.has(n.getName())) {
    subtree(n, keep);
    for (let p = n.getParentNode(); p; p = p.getParentNode()) ancestors.add(p);
  }
  for (const n of fdoc.getRoot().listNodes()) {
    if (keep.has(n)) continue;
    if (ancestors.has(n)) { n.setMesh(null); continue; }
    n.dispose();
  }
  await fdoc.transform(prune({ keepLeaves: true }));
  const furnName = manifest.model.replace(/\.glb$/, '.furniture.glb');
  await io.write(src, shell);
  await io.write(join(dir, furnName), fdoc);
  manifest.furniture_model = furnName;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`  split ${manifest.model}: shell + ${furnName}`);
}
const manifests = [];
const findManifests = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) findManifests(p); else if (f === 'home-manifest.json') manifests.push(p); } };
findManifests(dist);
for (const m of manifests) await splitFurniture(m);

// Reuse BD-188's existing fish files without authoring a new GLB.
const fishDir = resolve(dist, 'garden/models/fish'); mkdirSync(fishDir, { recursive: true });
for (const id of ['kohaku', 'sanke', 'ogon', 'ryukin', 'guppy', 'betta', 'angel'])
  copyFileSync(resolve(root, `assets/garden/quaternius/library/fish-variants/${id}.glb`), resolve(fishDir, `${id}.glb`));

// Models: meshopt-compress uncompressed GLBs in the output. Supplied industry assets
// are compressed before repository import per BD-216; leave those bytes untouched.
// Geometry-only low-poly models shrink ~3-4x; the game's GLTFLoader has the matching decoder.
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await prepareVolcanoModels(resolve(dist, 'garden/models/island'));
const glbs = [];
const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.glb')) glbs.push(p); } };
walk(dist);
for (const file of glbs) {
  const before = statSync(file).size;
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) continue;
  const gate = file.startsWith(resolve(dist, 'garden/models/gate') + '/');
  if (gate) await prepareGateModel(doc);
  const snow = file.startsWith(resolve(dist, 'garden/models/snow') + '/');
  if (snow) await prepareSnowModel(doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: gate || snow ? 'high' : 'medium', ...(gate || snow ? { quantizePosition: 12 } : {}) }));
  await io.write(file, doc);
  console.log(`  glb ${file.slice(dist.length + 1)}: ${(before / 1024).toFixed(0)} KB → ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

for (const name of readdirSync(fishDir)) {
  const file = resolve(fishDir, name), doc = await io.read(file);
  const triangles = doc.getRoot().listMeshes().reduce((n, mesh) => n + mesh.listPrimitives().reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
  if (triangles > 10_000 || statSync(file).size > 150_000) throw new Error(`Fish budget exceeded: ${name}`);
  console.log(`  fish ${name}: ${triangles} triangles, ${statSync(file).size} bytes`);
}

await checkAirportModels(resolve(dist, 'garden/models/airport'));
await checkPetModels(resolve(dist, 'garden/models/pets'));
await checkIndustryModels(resolve(dist, 'garden/models/industry'));
await checkLighthouseModels(resolve(dist, 'garden/models/lighthouse'));
await checkGateModels(resolve(dist, 'garden/models/gate'));
await checkSnowModels(resolve(dist, 'garden/models/snow'));
await checkTropicalModels(resolve(dist, 'garden/models/tropical'));

// Hub: inject one card per game into the template.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cards = games.map((g) => {
  const cover = resolve(root, 'games', g.slug, 'cover.svg');
  const art = existsSync(cover) ? readFileSync(cover, 'utf8') : '';
  return `
      <a class="card" href="/${g.slug}/" style="--accent:${esc(g.accent)}">
        <div class="cover" aria-hidden="true">${art}</div>
        <div class="meta">
          <span class="genre">${esc(g.genre)}</span>
          <h2>${esc(g.name)}</h2>
          <p>${esc(g.tagline)}</p>
          <span class="play">开始游戏 →</span>
        </div>
      </a>`;
}).join('\n');
const tpl = readFileSync(resolve(root, 'hub', 'index.html'), 'utf8');
writeFileSync(resolve(dist, 'index.html'), tpl.replace('<!--GAMES-->', cards).replace('<!--COUNT-->', String(games.length)));
copyFileSync(resolve(root, 'hub', 'favicon.svg'), resolve(dist, 'favicon.svg'));
console.log(`\n✓ hub + ${games.length} game(s) → dist/`);
