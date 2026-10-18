import assert from 'node:assert/strict';
import { apply, newGarden, join, normalize, Garden, HOUR, regrown, REGROW_MAX, REGROW_MAX_GRASS, landscapeCleanup, treeVariants } from '../src/sim';
import { LANDSCAPE, landscapeItem } from '../src/landscape';
import { have } from '../src/materials';

const DAY = 24 * HOUR, t0 = Date.UTC(2026, 9, 20, 9);
const make = () => { const g = newGarden('再生', { id: 'a', nick: '甲' }, t0); join(g, { id: 'b', nick: '乙' }, t0); return g; };

// ---- a cleared piece comes back in the same spot, smaller, and grows back to at most its original size ----
const g = make(), rock = landscapeItem('native-rock:small')!;
apply(g, { op: 'clearLandscape', id: rock.id }, 'a', t0);
assert.ok(!regrown(g, t0 + DAY).has(rock.id), 'not back the next day');
assert.throws(() => apply(g, { op: 'clearLandscape', id: rock.id }, 'b', t0 + DAY), /过些日子/);
const back = regrown(g, t0 + 7 * DAY).get(rock.id)!;
assert.ok(back >= 0.3 && back < 1, `back after a week, smaller than before (${back})`);
const later = regrown(g, t0 + 60 * DAY).get(rock.id)!;
assert.ok(later >= back && later <= 1, 'left alone it grows, never beyond the original');
assert.deepEqual(regrown(normalize(JSON.parse(JSON.stringify(g)) as Garden, t0), t0 + 7 * DAY), regrown(g, t0 + 7 * DAY), 'same on server and client');
// tidying it again gives petals and stone, and it starts over
const info = landscapeCleanup(g, rock, t0 + 60 * DAY);
assert.ok(info.regrown && !info.reason && info.petals >= 1 && info.materials.stone! >= 1);
const stone = have(g.warehouse, 'stone'), petals = g.petals;
apply(g, { op: 'clearLandscape', id: rock.id }, 'b', t0 + 60 * DAY);
assert.equal(have(g.warehouse, 'stone') - stone, info.materials.stone);
assert.equal(g.petals - petals, info.petals);
assert.ok(!regrown(g, t0 + 60 * DAY + HOUR).has(rock.id));
assert.equal(g.landscapeEvents.length, 1, 'only the first clearing is a durable landscape event');

// ---- only things that were there before come back, and only a handful at a time ----
const h = make();
for (const item of LANDSCAPE) h.cleared.push(item.id);
const all = regrown(h, t0 + 90 * DAY), ids = [...all.keys()];
assert.ok(ids.every((id) => h.cleared.includes(id)), 'nothing new is invented');
assert.equal(ids.filter((id) => landscapeItem(id)!.kind === 'grass').length, REGROW_MAX_GRASS);
assert.equal(ids.filter((id) => landscapeItem(id)!.kind !== 'grass').length, REGROW_MAX);
assert.ok([...all.values()].every((s) => s <= 1));

// ---- a decoration or their own tree keeps the spot ----
const k = make(), bush = landscapeItem('native-bush')!;
apply(k, { op: 'clearLandscape', id: bush.id }, 'a', t0);
assert.ok(regrown(k, t0 + 30 * DAY).has(bush.id));
k.decor.push({ id: 'd1', kind: 'bench', island: bush.island, x: bush.lx, z: bush.lz, rot: 0, by: 'a', at: t0 });
assert.ok(!regrown(k, t0 + 30 * DAY).has(bush.id), 'nothing grows under a bench');

// ---- old gardens: things cleared long ago start growing back from the release, not all at once ----
const old = make();
old.cleared.push(rock.id);
old.landscapeEvents.push({ id: `clearLandscape:${rock.id}`, itemId: rock.id, catalogVersion: 1, by: 'a', at: Date.UTC(2026, 0, 1) });
assert.ok(!regrown(old, Date.UTC(2026, 9, 16, 12)).has(rock.id));

console.log('regrow: same pieces come back smaller, grow to at most their size, capped, blocked by decor, rewards');

// ---- a removed tree grows back as a kind picked afresh each time: sometimes the original, often another ----
{
  const tree = LANDSCAPE.find((o) => o.kind === 'tree' && o.island === 'home')!;
  const kinds = new Set<number>();
  for (let k = 0; k < 40; k++) {
    const t = make(), cut = t0 + k * 7919 * 60_000;
    apply(t, { op: 'clearLandscape', id: tree.id }, 'a', cut);
    const at = cut + 120 * DAY;
    if (!regrown(t, at).has(tree.id)) continue;
    const kind = treeVariants(t, at).get(tree.id)!;
    assert.ok(Number.isInteger(kind) && kind >= 0 && kind <= 3, `tree kind ${kind}`);
    assert.equal(treeVariants(normalize(JSON.parse(JSON.stringify(t)) as Garden, at), at).get(tree.id), kind, 'same on server and client');
    kinds.add(kind);
  }
  assert.ok(kinds.has(0) && kinds.size >= 3, `the original and other kinds come back: ${[...kinds].join(',')}`);
}
