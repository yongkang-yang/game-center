// Builds every game listed in games.json into dist/<slug>/ and renders the hub page into dist/.
import { build } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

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
