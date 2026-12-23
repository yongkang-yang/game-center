// Turns a cleaned, static golden-retriever mesh (one skinless .glb, vertex colours, +Z forward, feet on y=0)
// into the in-game dog: adds the joints from golden-clips.mjs (a three-part spine, neck, head, ears, jaw, two-part
// tail and jointed legs), skins the mesh to them and bakes the clips authored there. One model for every age: the
// game scales the whole dog with its age (Dog.setState).
//
//   node games/garden/scripts/rig-golden.mjs <clean.glb> [lifts.json]
//
// Only the three mouth clips still come from assets/garden/blender/golden-clips/golden-adult.glb. Writes
// public/models/dog/golden.glb and the clip list in manifest.json. `lifts.json` (from check-golden-ground.ts) raises
// the tail and the body in keys where they would sink into the ground (build-golden.sh runs the whole sequence).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CLIPS, FEET, frames, JOINTS, PARENT, PIVOT, qinv, qmul, rotate, worstReach } from './golden-clips.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../..');
const out = join(repo, 'games/garden/public/models/dog');
const clipsDir = join(repo, 'assets/garden/blender/golden-clips');
const [src, liftsPath] = process.argv.slice(2);
const lifts = liftsPath && existsSync(liftsPath) ? JSON.parse(readFileSync(liftsPath, 'utf8')) : {};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Points down each leg, joint by joint: the leg's flesh follows this line.
const LINES = Object.fromEntries(FEET.map((f) => [f, (f[0] === 'F' ? ['leg', 'shin', 'paw'] : ['leg', 'shin', 'knee', 'paw']).map((k) => PIVOT[k + f])]));
/** Weights per vertex: legs along their own line, the spine in three soft sections, neck, head, ears, jaw and tail. */
function weigh(p) {
  const [x, y, z] = p, w = {}, tailField = smooth(-0.262, -0.315, z) * smooth(.15, .19, y) * (1 - smooth(.05, .066, Math.abs(x)));
  if (y < .37) {
    const f = (z > -.02 ? 'F' : 'H') + (x < 0 ? 'L' : 'R'), front = f[0] === 'F', line = LINES[f];
    let d = Infinity;
    for (let i = 0; i < line.length - 1; i++) {
      const [, y0, z0] = line[i], [, y1, z1] = line[i + 1], t = Math.min(1, Math.max(0, ((y - y0) * (y1 - y0) + (z - z0) * (z1 - z0)) / ((y1 - y0) ** 2 + (z1 - z0) ** 2)));
      d = Math.min(d, Math.hypot((x - line[0][0]) * .8, z - (z0 + (z1 - z0) * t), y > y0 && i === 0 ? y - y0 : 0));
    }
    // Feather the leg into the chest and belly, so neighbouring strands of fur bend together when it folds.
    const inner = smooth(front ? .012 : .008, front ? .05 : .045, Math.abs(x)), low = smooth(.20, .13, y);
    const wl = (front ? smooth(.355, .225, y) : smooth(.375, .25, y)) * smooth(front ? .125 : .145, front ? .068 : .09, d) * Math.max(inner, low) * (1 - tailField);
    const bend = (at, half) => smooth(at + half, at - half, y);
    const shin = front ? bend(.205, .045) : smooth(.045, -.045, (y - .200) + (z + .165) * .35), paw = front ? bend(.080, .022) : bend(.046, .016), knee = front ? 0 : bend(.118, .034);
    const put = (k, v) => { if (v > 1e-4) w[k + f] = v; };
    put('leg', wl * (1 - shin));
    if (front) put('shin', wl * shin * (1 - paw)); else { put('shin', wl * shin * (1 - knee)); put('knee', wl * shin * knee * (1 - paw)); }
    put('paw', wl * shin * (front ? 1 : knee) * paw);
  }
  const leg = Object.values(w).reduce((a, b) => a + b, 0);
  const tail = Math.max(tailField, smooth(-0.285, -0.33, z)) * (1 - leg), tip = smooth(-.335, -.445, z);
  if (tail) { w.tail = tail * (1 - tip); if (tip) w.tip = tail * tip; }
  // The neck bends in two places; the muzzle, its lower lip and the tongue always follow the skull.
  const along = y * .8 + z * .6, neck = smooth(.415, .565, along) * smooth(.40, .52, y) * smooth(-.01, .10, z);
  const muzzle = smooth(.235, .32, z) * smooth(.42, .50, y);
  const ear = smooth(.083, .126, Math.abs(x)) * smooth(.46, .59, y) * smooth(.085, .16, z) * (1 - smooth(.255, .325, z));
  const skull = Math.max(smooth(.545, .66, along) * smooth(.47, .57, y), muzzle, ear), jaw = smooth(.30, .366, z) * (1 - smooth(.532, .561, y));
  const top = Math.max(neck, skull) * (1 - leg - tail), mobileHead = top * skull;
  if (top) w.neck = top * (1 - skull);
  if (ear) w[x < 0 ? 'earL' : 'earR'] = mobileHead * ear;
  if (jaw) w.jaw = mobileHead * jaw;
  if (skull) w.head = mobileHead * (1 - ear - jaw);
  const rest = 1 - Object.values(w).reduce((a, b) => a + b, 0);
  if (rest > 0) {
    const chest = smooth(-.05, .11, z), rump = smooth(.0, -.15, z);
    w.chest = rest * chest; w.rump = rest * rump * (1 - chest); w.body = rest * (1 - chest) * (1 - rump);
  }
  const most = Object.entries(w).filter(([, v]) => v > 1e-5).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = most.reduce((a, [, v]) => a + v, 0);
  return most.map(([k, v]) => [JOINTS.indexOf(k), v / sum]);
}

{
  const stage = 'adult';                                   // node-name prefix inside the old clip file
  const old = await io.read(join(clipsDir, 'golden-adult.glb'));
  const base = await io.read(src);
  const doc = new Document(); const buf = doc.createBuffer();
  const prim0 = base.getRoot().listMeshes()[0].listPrimitives()[0];

  const pos = prim0.getAttribute('POSITION').getArray().slice();
  const nrm = prim0.getAttribute('NORMAL').getArray().slice();
  const col = prim0.getAttribute('COLOR_0');
  const n = pos.length / 3, joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) weigh([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]).forEach(([j, v], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = v; });
  /** The skinned mesh's lowest point in one solved frame. */
  const lowest = (f) => {
    const q = {}, at = {};
    for (const k of JOINTS) {
      const up = PARENT[k];
      q[k] = up ? qmul(q[up], f.q[k]) : f.q[k];
      at[k] = up ? rotate(q[up], PIVOT[k].map((v, i) => v - PIVOT[up][i])).map((v, i) => v + at[up][i]) : f.bodyAt;
    }
    let low = Infinity;
    for (let i = 0; i < n; i += 3) {
      let y = 0;
      for (let s = 0; s < 4; s++) { const v = weights[i * 4 + s]; if (!v) continue; const k = JOINTS[joints[i * 4 + s]]; y += v * (at[k][1] + rotate(q[k], [0, 1, 2].map((c) => pos[i * 3 + c] - PIVOT[k][c]))[1]); }
      low = Math.min(low, y);
    }
    return low;
  };
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const mat = doc.createMaterial('golden_fur').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', acc(pos, 'VEC3')).setAttribute('NORMAL', acc(nrm, 'VEC3'))
    .setAttribute('COLOR_0', acc(col.getArray().slice(), col.getType()).setNormalized(col.getNormalized()))
    .setAttribute('JOINTS_0', acc(joints, 'VEC4')).setAttribute('WEIGHTS_0', acc(weights, 'VEC4'));
  if (prim0.getIndices()) prim.setIndices(acc(prim0.getIndices().getArray().slice(), 'SCALAR'));
  const mesh = doc.createMesh('golden_mesh').addPrimitive(prim);

  // joints: translation-only rest poses, so old rotations re-target as plain deltas
  const nodes = {};
  for (const k of Object.keys(PARENT)) {
    const name = k === 'jaw' ? 'jaw' : k === 'socket' ? 'golden_carry_socket' : `golden_${k}`;
    const w = PIVOT[k], pw = PARENT[k] ? PIVOT[PARENT[k]] : [0, 0, 0];
    nodes[k] = doc.createNode(name).setTranslation(w.map((v, i) => v - pw[i]));
  }
  for (const [k, p] of Object.entries(PARENT)) if (p) nodes[p].addChild(nodes[k]);
  const skin = doc.createSkin('golden_skin').setSkeleton(nodes.body);
  const ibm = new Float32Array(JOINTS.length * 16);
  JOINTS.forEach((k, i) => {
    skin.addJoint(nodes[k]);
    const w = PIVOT[k]; ibm.set([1,0,0,0, 0,1,0,0, 0,0,1,0, -w[0],-w[1],-w[2],1], i * 16);
  });
  skin.setInverseBindMatrices(acc(ibm, 'MAT4'));
  const root = doc.createNode('golden').addChild(nodes.body)
    .addChild(doc.createNode('golden_body_mesh').setMesh(mesh).setSkin(skin));
  doc.createScene('golden').addChild(root);

  // Clips: the body's are authored in golden-clips.mjs; the three mouth clips still come from the old golden.
  const track = (k, path, input, v) => ({ k, path, input: input.slice(), v: Float32Array.from(v), interp: 'LINEAR' });
  const clips = Object.keys(CLIPS).map((name) => {
    const { times, frames: fs } = frames(name, lowest), rest = nodes.neck.getTranslation();
    return [name, [track('body', 'translation', times, fs.flatMap((f) => f.bodyAt)), track('neck', 'translation', times, fs.flatMap((f) => [rest[0], rest[1] + f.neckAt, rest[2]])),
      ...JOINTS.map((k) => track(k, 'rotation', times, fs.flatMap((f) => f.q[k])))]];
  });
  for (const anim of old.getRoot().listAnimations()) {
    if (!['mouth_closed', 'mouth_open', 'pant'].includes(anim.getName())) continue;
    const chans = [];
    for (const ch of anim.listChannels()) {
      if (ch.getTargetNode()?.getName() !== 'jaw' || ch.getTargetPath() !== 'rotation') continue;
      const s = ch.getSampler(), v = s.getOutput().getArray().slice(), inv = qinv(ch.getTargetNode().getRotation());
      for (let i = 0; i < v.length / 4; i++) {
        const q = qmul(Array.from(v.subarray(i * 4, i * 4 + 4)), inv), a = Math.min(.16, Math.max(-.05, 2 * Math.atan2(q[0], q[3])));
        v.set([Math.sin(a / 2), 0, 0, Math.cos(a / 2)], i * 4);
      }
      chans.push(track('jaw', 'rotation', s.getInput().getArray(), v));
    }
    clips.push([anim.getName(), chans]);
  }
  for (const [name, chans] of clips) {
    const a = doc.createAnimation(name);
    for (const { k, path, input, v, interp } of chans) {
      // Sampled body lifts and tail raises keep the dog out of the grass.
      if (path === 'translation' && k === 'body') { const lift = lifts.body?.[name]; if (lift) for (let i = 0; i < v.length / 3; i++) v[i * 3 + 1] += lift[i] ?? 0; }
      if (path === 'rotation' && k === 'tail') { const raise = lifts.tail?.[name]; for (let i = 0; i < v.length / 4; i++) if (raise?.[i]) v.set(qmul([Math.sin(raise[i] / 2), 0, 0, Math.cos(raise[i] / 2)], Array.from(v.subarray(i * 4, i * 4 + 4))), i * 4); }
      const sm = doc.createAnimationSampler().setInput(acc(input, 'SCALAR')).setOutput(acc(v, path === 'rotation' ? 'VEC4' : 'VEC3'))
        .setInterpolation(interp);
      a.addSampler(sm).addChannel(doc.createAnimationChannel().setTargetNode(nodes[k]).setTargetPath(path).setSampler(sm));
    }
  }
  await io.write(join(out, 'golden.glb'), doc);
  const file = join(out, 'manifest.json'), manifest = JSON.parse(readFileSync(file, 'utf8'));
  for (const [name, { duration, loop }] of Object.entries(CLIPS)) manifest.clips[name] = { duration, loop, in_place: true };
  manifest.model.animations = clips.map(([name]) => name);
  writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  console.log('golden.glb', `${n} verts`, `${clips.length} clips`, `worst reach ${worstReach.gap.toFixed(3)} (${worstReach.clip})`);
}
