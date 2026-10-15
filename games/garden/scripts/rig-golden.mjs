// Turns a cleaned, static golden-retriever mesh (one skinless .glb, vertex colours, +Z forward, feet on y=0)
// into the three in-game dogs: adds a joint hierarchy that matches the old part-based rig
// (body / head / ears / jaw / four legs / tail / carry socket), skins the mesh to it and
// re-targets every clip from the previous golden-<stage>.glb onto the new joints.
//
//   node games/garden/scripts/rig-golden.mjs <clean.glb> [lifts.json]
//
// Reads the current public/models/dog/golden-<stage>.glb for the animation clips (keep a copy of the
// originals in assets/garden/blender/golden-clips/ — they are the clip source of truth) and writes new
// golden-<stage>.glb files next to them. `lifts.json` (from check-golden-ground.ts) raises the tail and
// the body in keys where they would sink into the ground. Full sequence:
//   rig → check tail → rig → check body → rig   (build-golden.sh runs the whole sequence)
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../..');
const out = join(repo, 'games/garden/public/models/dog');
const clipsDir = join(repo, 'assets/garden/blender/golden-clips');
const [src, liftsPath] = process.argv.slice(2);
const lifts = liftsPath && existsSync(liftsPath) ? JSON.parse(readFileSync(liftsPath, 'utf8')) : {};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// ---------- geometry of the new dog (measured from the cleaned mesh; see AGENTS.md §2.6) ----------
const SHIFT = [0.048, 0, 0.05];           // paws centred on the origin
const LEG_PIVOT_Y = 0.27;                 // shoulder / hip height
const KNEE_Y = 0.12;                      // wrist (front) / hock (back): the old clips have one bone per leg,
                                          // so the lower leg folds automatically from the upper leg's swing
const PAWS = { FL: [-0.123, 0.16], FR: [0.122, 0.17], HL: [-0.123, -0.15], HR: [0.122, -0.18] };
const WORLD = {                            // joint pivots in model space (y up, +z forward)
  body: [0, 0.33, 0],
  head: [0, 0.49, 0.13],
  jaw: [0, 0.55, 0.30],
  earL: [-0.08, 0.62, 0.14], earR: [0.08, 0.62, 0.14],
  tail: [-0.03, 0.31, -0.17],
  socket: [0, 0.57, 0.37],
  ...Object.fromEntries(Object.entries(PAWS).map(([k, [x, z]]) => [`leg${k}`, [x * 0.9, LEG_PIVOT_Y, z]])),
  ...Object.fromEntries(Object.entries(PAWS).map(([k, [x, z]]) => [`knee${k}`, [x * (1 - 0.1 * KNEE_Y / LEG_PIVOT_Y), KNEE_Y, z]])),
};
const PARENT = { body: null, head: 'body', jaw: 'head', earL: 'head', earR: 'head', socket: 'head', tail: 'body',
  legFL: 'body', legFR: 'body', legHL: 'body', legHR: 'body',
  kneeFL: 'legFL', kneeFR: 'legFR', kneeHL: 'legHL', kneeHR: 'legHR' };
const JOINTS = ['body', 'head', 'jaw', 'earL', 'earR', 'legFL', 'legFR', 'legHL', 'legHR', 'tail',
  'kneeFL', 'kneeFR', 'kneeHL', 'kneeHR'];
const HEAD_SCALE = { puppy: 1.3, young: 1.12, adult: 1 };
const HEAD_NOD = { sleep: 0.6, sad: 0.25 };   // extra nose-down (radians) on top of the old clip

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Weights per vertex: legs below the shoulder/hip, head beyond the neck, tail behind the rump, body otherwise. */
function weigh(p) {
  const [x, y, z] = p, w = {};
  if (y < LEG_PIVOT_Y + 0.03) {
    let best = null, bd = Infinity;
    for (const [k, [px, pz]] of Object.entries(PAWS)) {
      const t = Math.min(1, y / LEG_PIVOT_Y);           // leg axis runs from the paw up to the pivot
      const ax = px + (px * 0.9 - px) * t, d = Math.hypot(x - ax, z - pz);
      if (d < bd) { bd = d; best = k; }
    }
    if (bd < 0.1) {
      const wl = smooth(LEG_PIVOT_Y + 0.03, LEG_PIVOT_Y - 0.07, y), lower = smooth(KNEE_Y + 0.03, KNEE_Y - 0.03, y);
      if (wl * (1 - lower) > 0) w[`leg${best}`] = wl * (1 - lower);
      if (wl * lower > 0) w[`knee${best}`] = wl * lower;
    }
  }
  const leg = Object.values(w).reduce((a, b) => a + b, 0);
  const tail = smooth(-0.13, -0.21, z) * (1 - leg);
  if (tail) w.tail = tail;
  const head = smooth(0.44, 0.54, y) * smooth(0.02, 0.12, z);
  if (head) w.head = head;
  const rest = 1 - Object.values(w).reduce((a, b) => a + b, 0);
  if (rest > 0) w.body = rest;
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((a, [, v]) => a + v, 0);
  return top.map(([k, v]) => [JOINTS.indexOf(k), v / sum]);
}

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];

for (const stage of ['puppy', 'young', 'adult']) {
  const clipSrc = join(clipsDir, `golden-${stage}.glb`);
  const old = await io.read(existsSync(clipSrc) ? clipSrc : join(out, `golden-${stage}.glb`));
  const base = await io.read(src);
  const doc = new Document(); const buf = doc.createBuffer();
  const prim0 = base.getRoot().listMeshes()[0].listPrimitives()[0];

  // geometry: recentre, bake the stage's head size, skin
  const pos = prim0.getAttribute('POSITION').getArray().slice();
  const nrm = prim0.getAttribute('NORMAL').getArray().slice();
  const col = prim0.getAttribute('COLOR_0');
  const n = pos.length / 3, joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  const hs = HEAD_SCALE[stage], hp = WORLD.head;
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3] - SHIFT[0], pos[i * 3 + 1] - SHIFT[1], pos[i * 3 + 2] - SHIFT[2]];
    const w = weigh(p);
    const hw = w.find(([j]) => j === JOINTS.indexOf('head'))?.[1] ?? 0;
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[k] + (hs - 1) * hw * (p[k] - hp[k]);
    w.forEach(([j, v], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = v; });
  }
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const mat = doc.createMaterial('golden_fur').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', acc(pos, 'VEC3')).setAttribute('NORMAL', acc(nrm, 'VEC3'))
    .setAttribute('COLOR_0', acc(col.getArray().slice(), col.getType()).setNormalized(col.getNormalized()))
    .setAttribute('JOINTS_0', acc(joints, 'VEC4')).setAttribute('WEIGHTS_0', acc(weights, 'VEC4'));
  if (prim0.getIndices()) prim.setIndices(acc(prim0.getIndices().getArray().slice(), 'SCALAR'));
  const mesh = doc.createMesh(`${stage}_mesh`).addPrimitive(prim);

  // joints: translation-only rest poses, so old rotations re-target as plain deltas
  const nodes = {};
  const worldOf = (k) => (k === 'head' || !PARENT[k] || PARENT[k] !== 'head') ? WORLD[k]
    : WORLD[k].map((v, i) => hp[i] + hs * (v - hp[i]));      // things on the head move with its size
  for (const k of Object.keys(PARENT)) {
    const name = k === 'jaw' ? 'jaw' : k === 'socket' ? `${stage}_carry_socket` : `${stage}_${k}`;
    const w = worldOf(k), pw = PARENT[k] ? worldOf(PARENT[k]) : [0, 0, 0];
    nodes[k] = doc.createNode(name).setTranslation(w.map((v, i) => v - pw[i]));
  }
  for (const [k, p] of Object.entries(PARENT)) if (p) nodes[p].addChild(nodes[k]);
  const skin = doc.createSkin(`${stage}_skin`).setSkeleton(nodes.body);
  const ibm = new Float32Array(JOINTS.length * 16);
  JOINTS.forEach((k, i) => {
    skin.addJoint(nodes[k]);
    const w = worldOf(k); ibm.set([1,0,0,0, 0,1,0,0, 0,0,1,0, -w[0],-w[1],-w[2],1], i * 16);
  });
  skin.setInverseBindMatrices(acc(ibm, 'MAT4'));
  const root = doc.createNode(`golden_${stage}`).addChild(nodes.body)
    .addChild(doc.createNode(`${stage}_body_mesh`).setMesh(mesh).setSkin(skin));
  doc.createScene(`golden_${stage}`).addChild(root);

  // clips: same timing, each key = new rest + (old key − old rest)
  const oldNodes = new Map(old.getRoot().listNodes().map((nd) => [nd.getName(), nd]));
  const key = (name) => name === 'jaw' ? 'jaw' : name.startsWith(`${stage}_`) ? name.slice(stage.length + 1) : null;
  for (const anim of old.getRoot().listAnimations()) {
    const a = doc.createAnimation(anim.getName());
    for (const ch of anim.listChannels()) {
      const k = key(ch.getTargetNode()?.getName() ?? ''), path = ch.getTargetPath();
      if (!k || !nodes[k] || !JOINTS.includes(k) || path === 'weights') continue;
      const s = ch.getSampler(), oldNode = ch.getTargetNode();
      const input = s.getInput().getArray().slice(), v = s.getOutput().getArray().slice();
      if (path === 'translation') {
        const r0 = oldNode.getTranslation(), r1 = nodes[k].getTranslation();
        const lift = k === 'body' ? lifts.body?.[stage]?.[anim.getName()] : null;
        for (let i = 0; i < v.length / 3; i++) for (let c = 0; c < 3; c++)
          v[i * 3 + c] = r1[c] + (v[i * 3 + c] - r0[c]) + (c === 1 && lift ? lift[i] ?? 0 : 0);
      } else if (path === 'rotation') {
        const inv = qinv(oldNode.getRotation());
        const raise = k === 'tail' ? lifts.tail?.[stage]?.[anim.getName()] : null;   // keep the long tail off the grass
        for (let i = 0; i < v.length / 4; i++) {
          let q = qmul(Array.from(v.subarray(i * 4, i * 4 + 4)), inv);
          if (raise?.[i]) q = qmul([Math.sin(raise[i] / 2), 0, 0, Math.cos(raise[i] / 2)], q);
          const nod = k === 'head' ? HEAD_NOD[anim.getName()] : 0;           // rest the chin when lying down
          if (nod) q = qmul([Math.sin(nod / 2), 0, 0, Math.cos(nod / 2)], q);
          v.set(q, i * 4);
        }
      } else if (path === 'scale') {
        const s0 = oldNode.getScale();
        for (let i = 0; i < v.length / 3; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] /= s0[c];
      }
      if (path === 'rotation' && k.startsWith('leg')) {            // fold the lower leg with the upper one
        const hind = k[3] === 'H', kv = new Float32Array(v.length);
        for (let i = 0; i < v.length / 4; i++) {
          const pitch = 2 * Math.atan2(v[i * 4], v[i * 4 + 3]);   // < 0: paw swings forward
          const a = hind ? Math.max(0, -pitch - 0.3) * 1.2 : -Math.max(0, pitch - 0.5) * 1.2;
          kv.set([Math.sin(a / 2), 0, 0, Math.cos(a / 2)], i * 4);
        }
        const ks = doc.createAnimationSampler().setInput(acc(input.slice(), 'SCALAR')).setOutput(acc(kv, 'VEC4')).setInterpolation(s.getInterpolation());
        a.addSampler(ks).addChannel(doc.createAnimationChannel().setTargetNode(nodes[`knee${k.slice(3)}`]).setTargetPath('rotation').setSampler(ks));
      }
      const sm = doc.createAnimationSampler().setInput(acc(input, 'SCALAR')).setOutput(acc(v, path === 'rotation' ? 'VEC4' : 'VEC3'))
        .setInterpolation(s.getInterpolation());
      a.addSampler(sm).addChannel(doc.createAnimationChannel().setTargetNode(nodes[k]).setTargetPath(path).setSampler(sm));
    }
  }
  await io.write(join(out, `golden-${stage}.glb`), doc);
  console.log(stage, `${n} verts`, `${old.getRoot().listAnimations().length} clips`);
}
