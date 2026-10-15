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

// ---------- geometry of the current golden (measured from the cleaned mesh — re-measure when it changes) ----------
const SHIFT = [0, 0, 0];                  // extra recentring (the cleaner already puts the paws on the origin)
const LEG_PIVOT_Y = 0.30;                 // shoulder / hip height
const KNEE_Y = 0.12;                      // wrist (front) / hock (back): the old clips have one bone per leg,
                                          // so the lower leg folds automatically from the upper leg's swing
const PAWS = { FL: [-0.075, 0.21], FR: [0.075, 0.21], HL: [-0.075, -0.21], HR: [0.075, -0.21] };
const WORLD = {                            // joint pivots in model space (y up, +z forward)
  body: [0, 0.36, 0],
  head: [0, 0.52, 0.16],
  jaw: [0, 0.56, 0.36],
  earL: [-0.1, 0.66, 0.2], earR: [0.1, 0.66, 0.2],
  tail: [0, 0.40, -0.31],
  socket: [0, 0.55, 0.42],
  ...Object.fromEntries(Object.entries(PAWS).map(([k, [x, z]]) => [`leg${k}`, [x * 0.9, LEG_PIVOT_Y, z]])),
  ...Object.fromEntries(Object.entries(PAWS).map(([k, [x, z]]) => [`knee${k}`, [x * (1 - 0.1 * KNEE_Y / LEG_PIVOT_Y), KNEE_Y, z]])),
};
const PARENT = { body: null, head: 'body', jaw: 'head', earL: 'head', earR: 'head', socket: 'head', tail: 'body',
  legFL: 'body', legFR: 'body', legHL: 'body', legHR: 'body',
  kneeFL: 'legFL', kneeFR: 'legFR', kneeHL: 'legHL', kneeHR: 'legHR' };
const JOINTS = ['body', 'head', 'jaw', 'earL', 'earR', 'legFL', 'legFR', 'legHL', 'legHR', 'tail',
  'kneeFL', 'kneeFR', 'kneeHL', 'kneeHR'];
const HEAD_SCALE = { puppy: 1.3, young: 1.12, adult: 1 };
const HEAD_NOD = { sad: 0.25 };   // extra nose-down (radians) on top of the old clip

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
    if (bd < 0.09) {
      const wl = smooth(LEG_PIVOT_Y + 0.03, LEG_PIVOT_Y - 0.07, y), lower = smooth(KNEE_Y + 0.03, KNEE_Y - 0.03, y);
      if (wl * (1 - lower) > 0) w[`leg${best}`] = wl * (1 - lower);
      if (wl * lower > 0) w[`knee${best}`] = wl * lower;
    }
  }
  const leg = Object.values(w).reduce((a, b) => a + b, 0);
  const tail = smooth(-0.27, -0.35, z) * (1 - leg);
  if (tail) w.tail = tail;
  const head = smooth(0.50, 0.58, y) * smooth(0.05, 0.15, z);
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


const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];

// ---------- clips authored for this dog (the old ones were made for a short-legged box dog) ----------
// A pose lists only what differs from standing: y (body height), roll (about the spine, − = belly to −x: the tail is swept to −x, so it stays up when lying down),
// pitch, head [pitch(+ = nose down), yaw], tail [pitch(+ = up), yaw], legs {FL,FR,HL,HR: pitch (− = paw forward)},
// knees {…: + bends the hock / − folds the wrist}, neck (pulls the head in towards the chest, metres). Keys are eased; check-golden-ground then puts the body on the grass.
const FPS = 24;
const ease = (t) => t * t * (3 - 2 * t);
const LEGS = ['FL', 'FR', 'HL', 'HR'];
function author(duration, keys) {
  const n = Math.round(duration * FPS) + 1, times = Float32Array.from({ length: n }, (_, i) => Math.min(duration, i / FPS));
  const at = (t) => {
    let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
    const [t0, p0] = keys[i], [t1, p1] = keys[i + 1], f = ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1))));
    const mix = (a = 0, b = 0) => a + (b - a) * f;
    const pair = (a = [0, 0], b = [0, 0]) => [mix(a[0], b[0]), mix(a[1], b[1])];
    return {
      y: mix(p0.y, p1.y), neck: mix(p0.neck, p1.neck), roll: mix(p0.roll, p1.roll), pitch: mix(p0.pitch, p1.pitch),
      head: pair(p0.head, p1.head), tail: pair(p0.tail, p1.tail),
      legs: Object.fromEntries(LEGS.map((l) => [l, mix(p0.legs?.[l], p1.legs?.[l])])),
      knees: Object.fromEntries(LEGS.map((l) => [l, mix(p0.knees?.[l], p1.knees?.[l])])),
    };
  };
  return (nodes) => {
    const rest = nodes.body.getTranslation(), head = nodes.head.getTranslation();
    const poses = [...times].map(at), track = (k, path, f) => ({ k, path, input: times.slice(), interp: 'LINEAR',
      v: Float32Array.from(poses.flatMap(f)) });
    return [
      track('body', 'translation', (p) => [rest[0], p.y ?? rest[1], rest[2]]),
      track('body', 'rotation', (p) => qmul(qz(p.roll), qx(p.pitch))),
      track('head', 'translation', (p) => [head[0], head[1] - p.neck, head[2]]),
      track('head', 'rotation', (p) => qmul(qy(p.head[1]), qx(p.head[0]))),
      track('tail', 'rotation', (p) => qmul(qy(p.tail[1]), qx(p.tail[0]))),
      ...LEGS.map((l) => track(`leg${l}`, 'rotation', (p) => qx(p.legs[l]))),
      ...LEGS.map((l) => track(`knee${l}`, 'rotation', (p) => qx(p.knees[l]))),
    ];
  };
}
const STAND = { y: 0.36 };
const DOWN = { y: 0.06, head: [0.15, 0], legs: { FL: -1.2, FR: -1.2, HL: -1.2, HR: -1.2 }, knees: { HL: 1.5, HR: 1.5 } };
const SIDE = { y: 0.02, roll: -1.45, head: [0.1, 0], tail: [0, 0], legs: { FL: -0.5, FR: -0.5, HL: -0.6, HR: -0.6 },
  knees: { FL: -0.6, FR: -0.6, HL: 0.8, HR: 0.8 } };
const BELLY = (w = 0) => ({ y: 0, neck: 0.1, roll: -3.0 + w * 0.22, head: [1.15, -0.4 + w * 0.2], tail: [-0.5, w * 0.6],
  legs: { FL: -0.9 + w * 0.2, FR: -0.9 - w * 0.2, HL: -0.7 - w * 0.15, HR: -0.7 + w * 0.15 },
  knees: { FL: -1.1, FR: -1.1, HL: 1.2, HR: 1.2 } });
const CURL = (b = 0) => ({ y: 0, neck: 0.04, roll: -1.4, head: [0.95 + b * 0.03, 0.15], tail: [-0.5, -1.0 + b * 0.05],
  legs: { FL: -0.35, FR: -0.25, HL: -1.0, HR: -0.9 }, knees: { FL: -1.0, FR: -0.9, HL: 1.4, HR: 1.3 } });
const AUTHORED = {
  // lie down → onto the side → belly up and wiggle → back onto the side → up again
  roll_over: author(3.5, [[0, STAND], [0.45, DOWN], [0.9, SIDE], [1.35, BELLY(0)], [1.6, BELLY(1)], [1.85, BELLY(-1)],
    [2.1, BELLY(1)], [2.35, BELLY(-1)], [2.55, BELLY(0)], [2.95, SIDE], [3.25, DOWN], [3.5, STAND]]),
  // curled up on its side, nose towards the tail, slow breathing (loops)
  sleep: author(6, [[0, CURL(0)], [1.5, CURL(1)], [3, CURL(0)], [4.5, CURL(1)], [6, CURL(0)]]),
};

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
    const name = anim.getName(), synth = AUTHORED[name];
    // 1) channels in the new rig's terms: translation = local position, rotation = delta from rest, scale = ratio
    const chans = synth ? synth(nodes) : [];
    if (!synth) for (const ch of anim.listChannels()) {
      const k = key(ch.getTargetNode()?.getName() ?? ''), path = ch.getTargetPath();
      if (!k || !nodes[k] || !JOINTS.includes(k) || path === 'weights') continue;
      const s = ch.getSampler(), oldNode = ch.getTargetNode();
      const input = s.getInput().getArray().slice(), v = s.getOutput().getArray().slice();
      if (path === 'translation') {
        const r0 = oldNode.getTranslation(), r1 = nodes[k].getTranslation();
        for (let i = 0; i < v.length / 3; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] = r1[c] + (v[i * 3 + c] - r0[c]);
      } else if (path === 'rotation') {
        const inv = qinv(oldNode.getRotation());
        for (let i = 0; i < v.length / 4; i++) v.set(qmul(Array.from(v.subarray(i * 4, i * 4 + 4)), inv), i * 4);
      } else if (path === 'scale') {
        const s0 = oldNode.getScale();
        for (let i = 0; i < v.length / 3; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] /= s0[c];
      }
      chans.push({ k, path, input, v, interp: s.getInterpolation() });
      if (path === 'rotation' && k.startsWith('leg')) {            // fold the lower leg with the upper one
        const hind = k[3] === 'H', kv = new Float32Array(v.length);
        for (let i = 0; i < v.length / 4; i++) {
          const pitch = 2 * Math.atan2(v[i * 4], v[i * 4 + 3]);   // < 0: paw swings forward
          const ang = hind ? Math.max(0, -pitch - 0.3) * 1.2 : -Math.max(0, pitch - 0.5) * 1.2;
          kv.set(qx(ang), i * 4);
        }
        chans.push({ k: `knee${k.slice(3)}`, path: 'rotation', input: input.slice(), v: kv, interp: s.getInterpolation() });
      }
    }
    // 2) fixes from check-golden-ground (body lift, tail raise) and the lying-down head nod, then write
    const a = doc.createAnimation(name);
    for (const { k, path, input, v, interp } of chans) {
      if (path === 'translation' && k === 'body') {
        const lift = lifts.body?.[stage]?.[name];
        if (lift) for (let i = 0; i < v.length / 3; i++) v[i * 3 + 1] += lift[i] ?? 0;
      }
      if (path === 'rotation' && (k === 'tail' || k === 'head')) {
        const raise = k === 'tail' && !synth ? lifts.tail?.[stage]?.[name] : null, nod = k === 'head' && !synth ? HEAD_NOD[name] : 0;
        for (let i = 0; i < v.length / 4; i++) {
          let q = Array.from(v.subarray(i * 4, i * 4 + 4));
          if (raise?.[i]) q = qmul(qx(raise[i]), q);          // keep the long tail off the grass
          if (nod) q = qmul(qx(nod), q);                        // rest the chin when lying down
          v.set(q, i * 4);
        }
      }
      const sm = doc.createAnimationSampler().setInput(acc(input, 'SCALAR')).setOutput(acc(v, path === 'rotation' ? 'VEC4' : 'VEC3'))
        .setInterpolation(interp);
      a.addSampler(sm).addChannel(doc.createAnimationChannel().setTargetNode(nodes[k]).setTargetPath(path).setSampler(sm));
    }
  }
  await io.write(join(out, `golden-${stage}.glb`), doc);
  console.log(stage, `${n} verts`, `${old.getRoot().listAnimations().length} clips`);
}
