// Local garden server for development and visual review (never deployed): serves dist/ and the garden API
// in memory with the same rules as production, plus dev routes to fast-forward time and set up scenes.
//   npm run build && npm run dev:garden:local   → http://localhost:4321/garden/?h=12&w=clear&low=1
// Dev routes: /api/dev/skip?h=3 (clock), /api/dev/weather?desc=onbewolkt&rain=0, /api/dev/petals?n=999,
//   /api/dev/growth?plot=0&t=1 (bloom fraction), POST /api/dev/js (body: JS run with (g, now) on every garden).
// GARDEN_DEV_IDENTITY=1 turns on device sign-in (pairing codes, one active device) with an in-memory identity
// store and the real api/identity.ts handler; try it with two browser profiles. Otherwise identity is off.
import { applyStoryRequest } from '../lib/garden-stories.ts';
import { gardenClientView, requireSupportedGardenSite } from '../lib/garden-site-compatibility.ts';
import { requireTestGarden, runTestCheat } from '../lib/garden-test-tools.ts';
import { accountBalances } from '../lib/garden-ledger.ts';
import http from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join as pjoin, extname } from 'node:path';
import { newGarden, join, applyAll, normalize, Garden, applyWeather, speciesOf, recordOperatorView } from '../games/garden/src/sim.ts';
import { weatherFrom, listStations } from '../games/garden/src/weather.ts';
import { GET as identityGET, POST as identityPOST } from '../api/identity.ts';
import { checkPlayer, fail, HttpError, setIdentityStoreForTests } from '../lib/game-db.ts';
import { MemoryStore } from '../lib/identity-memory-store.ts';
const devIdentity = process.env.GARDEN_DEV_IDENTITY === '1';
setIdentityStoreForTests(devIdentity ? new MemoryStore() : null);
// The garden database's players table, answering the two queries checkPlayer sends.
const devPlayers = new Map<string, string>();
const playersSql = (async (parts: TemplateStringsArray, ...v: unknown[]) => {
  const text = parts.join('?');
  if (text.startsWith('SELECT secret_hash FROM players')) { const h = devPlayers.get(String(v[0])); return h === undefined ? [] : [{ secret_hash: h }]; }
  if (text.startsWith('INSERT INTO players')) { if (!devPlayers.has(String(v[0]))) devPlayers.set(String(v[0]), String(v[1])); return []; }
  throw new Error(`Unexpected SQL: ${text}`);
}) as unknown as Parameters<typeof checkPlayer>[0];
// fake Buienradar: POST /api/dev/weather?desc=...&rain=..&temp=..&gust=..
let wx = { desc: 'Zwaar bewolkt met regen', rain: 1.4, temp: 11, gust: 9, wind: 6 };
const feed = () => ({ actual: { stationmeasurements: [
  { stationid: 6344, stationname: 'Meetstation Rotterdam', regio: 'Rotterdam', lat: 51.95, lon: 4.45, timestamp: new Date(Date.now() + skew).toISOString(), weatherdescription: wx.desc, iconurl: '', temperature: wx.temp, windspeed: wx.wind, windgusts: wx.gust, precipitation: wx.rain },
  { stationid: 6240, stationname: 'Meetstation Schiphol', regio: 'Amsterdam', lat: 52.3, lon: 4.77, weatherdescription: 'Zonnig', temperature: 14, windspeed: 3 },
  { stationid: 6260, stationname: 'Meetstation De Bilt', regio: 'Utrecht', lat: 52.1, lon: 5.18, weatherdescription: 'Lichte sneeuwval', temperature: -1, windspeed: 2 },
] } });
let issueN = 300; const issues = new Map<string, { state: string; type: string }>();
const dist = pjoin(import.meta.dirname, '..', 'dist');
const saves = new Map<string, unknown>(); const gardens = new Map<string, Garden>();
let skew = 0; // ms added to the server clock (POST /api/dev/skip?h=)
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const send = (res: http.ServerResponse, code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
http.createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  let body = ''; for await (const c of req) body += c;
  const id = String(req.headers['x-player-id'] ?? '');
  const supportedSites = req.headers['x-garden-sites']?.toString();
  const now = Date.now() + skew;
  const reply = async (out: Response) => { res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(await out.text()); };
  if (url.pathname.startsWith('/api/identity/')) {
    if (!devIdentity) return url.pathname === '/api/identity/status' ? send(res, 200, { enabled: false, active: true }) : send(res, 503, { error: '配对登录还没有开启' });
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = new Request('http://localhost' + req.url, { method: req.method, headers, body: req.method === 'GET' ? undefined : body });
    return reply(await (req.method === 'GET' ? identityGET(r) : identityPOST(r)));
  }
  if (devIdentity && (url.pathname === '/api/garden' || url.pathname === '/api/garden/wishes')) {
    try { await checkPlayer(playersSql, id, String(req.headers['x-player-secret'] ?? ''), true); }
    catch (e) { return reply(fail(e)); }
  }
  if (url.pathname === '/api/dev/weather') { for (const k of ['desc', 'rain', 'temp', 'gust', 'wind']) if (url.searchParams.has(k)) (wx as any)[k] = k === 'desc' ? url.searchParams.get(k) : Number(url.searchParams.get(k)); for (const g of gardens.values()) g.weather = null; return send(res, 200, wx); }
  if (url.pathname === '/api/dev/linear') { const i = issues.get(String(url.searchParams.get('id'))); if (i) { i.type = String(url.searchParams.get('type')); i.state = i.type === 'completed' ? 'Done' : 'In Progress'; } return send(res, 200, { ok: !!i }); }
  if (url.pathname === '/api/garden/weather') {
    if (url.searchParams.has('lat')) return send(res, 200, { weather: weatherFrom(feed(), Number(url.searchParams.get('lat')), Number(url.searchParams.get('lon')), now) });
    return send(res, 200, { stations: listStations(feed()) });
  }
  if (url.pathname === '/api/garden/wishes') {
    const code = req.method === 'GET' ? String(url.searchParams.get('code')) : JSON.parse(body).code;
    const g = gardens.get(code); if (!g) return send(res, 404, { error: '找不到这个花园' });
    normalize(g, now);
    if (req.method === 'POST') {
      const b = JSON.parse(body); const n = ++issueN; const iid = 'iss' + n; issues.set(iid, { state: 'Backlog', type: 'backlog' });
      g.wishes.push({ id: iid, title: b.title, body: b.body ?? '', by: id, at: now, issueId: iid, identifier: 'BD-' + n, url: '', state: 'Backlog', stateType: 'backlog', checkedAt: now, ...(b.kind === 'bug' ? { kind: 'bug' as const } : {}) });
    }
    for (const w of g.wishes) { const i = issues.get(w.issueId); if (i) { w.state = i.state; w.stateType = i.type; } }
    return send(res, 200, { wishes: g.wishes, linked: true });
  }
  if (url.pathname === '/api/dev/petals') { for (const g of gardens.values()) g.petals = Number(url.searchParams.get('n') ?? 999); return send(res, 200, { ok: true }); }
  if (url.pathname === '/api/dev/growth') { const plot = Number(url.searchParams.get('plot')), f = Number(url.searchParams.get('t')), cut = url.searchParams.get('cut'); for (const g of gardens.values()) { const pl = g.plots[plot]; if (pl) { pl.growth = f * speciesOf(pl.species).hours; pl.updatedAt = Date.now() + skew; pl.wateredUntil = pl.updatedAt; if (cut) pl.cut = 1; } } return send(res, 200, { ok: true }); }
  if (url.pathname === '/api/dev/js') { for (const g of gardens.values()) { new Function('g', 'now', body)(g, Date.now() + skew); } return send(res, 200, { ok: true }); }
  if (url.pathname === '/api/dev/skip') { skew += Number(url.searchParams.get('h')) * 3600_000; return send(res, 200, { skew }); }
  const mm = url.pathname.match(/^\/api\/(\w+)\/save$/);
  if (mm) {
    if (req.method === 'GET') return send(res, 200, { save: saves.get(mm[1] + id) ?? null });
    const b = JSON.parse(body); saves.set(mm[1] + id, { data: b.data, savedAt: b.savedAt, level: b.data.level }); return send(res, 200, { ok: true });
  }
  // Local operator view: same contract as api/garden/operator.ts (token: GARDEN_OPERATOR_TOKEN or the dev default).
  if (url.pathname === '/api/garden/operator') {
    if (String(req.headers['x-operator-token'] ?? '') !== (process.env.GARDEN_OPERATOR_TOKEN || 'local-operator-token-dev-only')) return send(res, 401, { error: '运营口令不对' });
    if (req.method === 'POST') {
      const b = JSON.parse(body);
      if (b.op === 'createTest') { const c = Math.random().toString(36).slice(2, 8).toUpperCase(); const g = newGarden(b.name || '测试花园', { id, nick: b.nick || '测试' }, now); g.test = true; gardens.set(c, g); return send(res, 200, { code: c }); }
      if (b.op === 'deleteTest') {
        if (typeof b.code !== 'string' || !/^[0-9A-Z]{6}$/.test(b.code)) return send(res, 400, { error: '测试花园配对码无效' });
        if (devIdentity) {
          try {
            if (!await checkPlayer(playersSql, id, String(req.headers['x-player-secret'] ?? ''), false)) {
              throw new HttpError(401, '缺少有效的玩家凭证');
            }
          } catch (e) { return reply(fail(e)); }
        }
        const g = gardens.get(b.code);
        if (g?.test !== true || g.members[0]?.id !== id) return send(res, 404, { error: '找不到可用的花园，请检查一下配对码' });
        gardens.delete(b.code);
        return send(res, 200, { ok: true });
      }
      if (b.op === 'cheat') {
        const g = gardens.get(String(b.code)); if (!g) return send(res, 404, { error: '找不到这个花园，检查一下配对码' });
        try { return send(res, 200, { message: runTestCheat(g, b.cheat, now + (g.testSkew ?? 0)) }); }
        catch (e) { return send(res, 403, { error: (e as Error).message }); }
      }
      if (b.op === 'inspectTest') {
        const g = gardens.get(String(b.code)); if (!g) return send(res, 404, { error: '找不到这个花园' });
        try {
          requireTestGarden(g);
          return send(res, 200, { balances: accountBalances(g), events: [], note: '本地环境仅显示内存余额；持久流水和差额请在已部署的测试花园查看' });
        } catch (e) { return send(res, 403, { error: (e as Error).message }); }
      }
      return send(res, 400, { error: '未知操作' });
    }
    if (url.searchParams.has('list')) return send(res, 200, { gardens: [...gardens].map(([c, g]) => ({
      code: c, name: g.name, members: g.members.length, test: g.test === true,
      canDelete: g.test === true && g.members[0]?.id === id, updatedAt: now,
    })) });
    const c = String(url.searchParams.get('code')), reason = String(url.searchParams.get('reason') ?? '').trim();
    const g = gardens.get(c); if (!g) return send(res, 404, { error: '找不到这个花园，检查一下配对码' });
    if ([...reason].length < 2) return send(res, 400, { error: '请写明查看原因（2-80 字），玩家会看到这条原因' });
    try { requireSupportedGardenSite(g, supportedSites, now); } catch (e) { return reply(fail(e)); }
    normalize(g, now); recordOperatorView(g, crypto.randomUUID(), now, reason);
    const view = structuredClone(g), viewAs = view.members[0].id; applyAll(view, [], viewAs, now);
    return send(res, 200, { garden: gardenClientView(view, viewAs, supportedSites, now), now, viewAs });
  }
  if (url.pathname === '/api/garden') {
    const tg = gardens.get(String(req.method === 'GET' ? url.searchParams.get('code') : (() => { try { return JSON.parse(body).code; } catch { return ''; } })()));
    const now = Date.now() + skew + (tg?.testSkew ?? 0); // only test gardens carry their own skew
    try {
      if (req.method === 'GET') {
        if (url.searchParams.has('mine')) {
          const mine = [...gardens]
            .filter(([, g]) => g.members.some((m) => m.id === id))
            .filter(([, g]) => !url.searchParams.has('regular') || g.test !== true)
            .reverse()
            .sort(([, a], [, b]) => Number(a.test === true) - Number(b.test === true))
            .slice(0, 5);
          return send(res, 200, { gardens: mine.map(([code, g]) => ({ code, name: g.name })) });
        }
        if (!tg) return send(res, 404, { error: '找不到这个花园，检查一下配对码' });
        if (!tg.members.some((m) => m.id === id)) return send(res, 403, { error: '你还不是这个花园的成员' });
        const g = structuredClone(tg);
        normalize(g, now);
        applyAll(g, [], id, now);
        requireSupportedGardenSite(g, supportedSites);
        if (g.loc && (!g.weather || now - g.weather.at > 600_000)) { const w = weatherFrom(feed(), g.loc.lat, g.loc.lon, now); if (w) applyWeather(g, w, now); }
        gardens.set(String(url.searchParams.get('code')), g);
        return send(res, 200, { garden: gardenClientView(g, id, supportedSites, now), now });
      }
      const b = JSON.parse(body);
      if (b.op === 'create') { const code = Math.random().toString(36).slice(2, 8).toUpperCase(); const g = newGarden(b.name, { id, nick: b.nick }, now, b.tz ?? 0); gardens.set(code, g); return send(res, 200, { code, garden: gardenClientView(g, id, supportedSites, now), now }); }
      const g = gardens.get(b.code); if (!g) return send(res, 404, { error: '找不到这个花园，检查一下配对码' });
      const copy = structuredClone(g);
      if (b.op === 'join') { normalize(copy, now); join(copy, { id, nick: b.nick }, now); }
      else if (copy.members.some(m => m.id === id)) requireSupportedGardenSite(copy, supportedSites, now);
      const observations = b.op === 'join' ? [] : applyStoryRequest(copy, b.actions ?? [], id, String(b.requestId ?? ''), now);
      requireSupportedGardenSite(copy, supportedSites);
      gardens.set(b.code, copy);
      return send(res, 200, { code: b.code, garden: gardenClientView(copy, id, supportedSites, now), now, observations });
    } catch (e) { return e instanceof HttpError ? reply(fail(e)) : send(res, 400, { error: (e as Error).message }); }
  }
  let p = pjoin(dist, decodeURIComponent(url.pathname)); if (existsSync(p) && statSync(p).isDirectory()) p = pjoin(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(4321, () => console.log('garden dev server on http://localhost:4321/garden/'));
