import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { crispFaces, finishColor, finishFor, finishModel } from '../src/scene/model-finish';
import { paneGeometry, PANES } from '../src/scene/night-windows';
import { farSnow, farTropical, farVolcano } from '../src/scene/far-isles';
import { critterModel } from '../src/scene/critters';
import { bees, butterfly, flock } from '../src/scene/props';
import { treeModel } from '../src/scene/trees';

// Which files are repainted
for (const keep of ['./models/manor/cottage-lv3.glb', '/garden/models/pets/rabbit.glb', './models/farm/cow.glb', './models/dog/dog.glb', 'nothing.glb']) assert.equal(finishFor(keep), null, `${keep} keeps its own paint`);
assert.equal(finishFor('./models/manor/observatory.lod.glb')?.crisp, true, 'both detail levels get the same finish');
assert.equal(finishFor('./models/trees/maple.glb')?.timber, false, 'autumn leaves are not timber');
assert.equal(finishFor('./models/island/volcano.glb')?.palette, false, 'embers stay');

// Colours
const all = { palette: true, crisp: false, timber: true, lift: .3 }, hue = (css: string, f = all) => { const h = { h: 0, s: 0, l: 0 }; finishColor(new Color(css), f).getHSL(h, 'srgb'); return { h: h.h * 360, s: h.s, l: h.l }; };
const stone = hue('#a79aab'); assert.ok(stone.h > 25 && stone.h < 45 && stone.s < .2, 'lilac stone turns warm');
const moss = hue('#6f7020'); assert.ok(moss.h > 75 && moss.h < 100, 'olive moss turns green');
const leaf = hue('#c98a1c', { ...all, timber: false }); assert.ok(leaf.s > .6, 'golden leaves keep their strength');
assert.ok(hue('#3a2a20').l > .17, 'baked shade opens up');

// A big two-tone face gets one colour of its own; its neighbour stays shared and the shape does not move
const quad = new BufferGeometry();
quad.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
quad.setAttribute('color', new BufferAttribute(new Float32Array([1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1]), 3));
quad.setIndex([0, 1, 3, 1, 2, 3]);
assert.equal(crispFaces(quad, .1), 1);
assert.equal(quad.index!.count, 6); assert.equal(quad.getAttribute('position').count, 7);
for (let i = 3; i < 6; i++) assert.equal(quad.getAttribute('color').getX(quad.index!.getX(i)), 1, 'the lone dark corner gives way');
assert.equal(quad.getAttribute('position').getX(quad.index!.getX(4)), 1);

// Shared geometry is painted once
const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); geo.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(.1), 3));
const root = new Group(); root.add(new Mesh(geo, new MeshStandardMaterial()), new Mesh(geo, new MeshStandardMaterial()));
finishModel('./models/farm/barn.glb', root);
const once = geo.getAttribute('color').getX(0), expected = finishColor(new Color(.1, .1, .1), finishFor('./models/farm/barn.glb')!).r;
assert.ok(Math.abs(once - expected) < .01);

// Coded models: finite, and light enough to have around by the dozen
const measure = (o: Object3D) => { let tris = 0; o.traverse(n => { if (!(n instanceof Mesh)) return; const p = n.geometry.getAttribute('position'); tris += (n.geometry.index?.count ?? p.count) / 3; assert.ok(Array.from(p.array as Float32Array).every(Number.isFinite), 'finite positions'); }); return tris; };
for (const [name, panes] of Object.entries(PANES)) assert.ok(measure(paneGeometry(panes).toGroup()) < 800, `${name} panes`);
for (const isle of [farVolcano(), farSnow(), farTropical(.4)]) assert.ok(measure(isle.toGroup()) < 2500, 'distant islands stay light');
for (const kind of ['aphids', 'weeds', 'snail', 'mildew', 'rabbit', 'squirrel'] as const) assert.ok(measure(critterModel(kind, 7, .6)!) < 5000, `${kind} budget`);
for (const kind of ['sakura', 'maple', 'orange'] as const) for (const stage of [0, 1, 2] as const) assert.ok(measure(treeModel(kind, stage, 3, 'autumn')) < 6000, `${kind} budget`);

// What World animates by name
const b = butterfly('#ffffff');
assert.deepEqual(b.children.map(c => c.userData.wing).filter(Boolean).sort(), [-1, 1]);
assert.ok(flock(7).children.length === 7 && flock(7).children.every(c => typeof c.userData.flap === 'number'));
assert.ok(bees().children.every(c => typeof c.userData.phase === 'number' && c.userData.rad > 0));
console.log('model finish: palette, single-tone faces, panes, distant islands and small animals passed');
