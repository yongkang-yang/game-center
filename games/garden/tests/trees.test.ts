// Planted tree GLB preparation: seasonal maple recolouring and winter canopy snow cover
// work on both raw and meshopt-quantised (node-transformed, normalised-attribute) meshes.
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { prepareTreeModel, seasonMaple, winterTreeSnow } from '../src/scene/trees';

/** Build a synthetic tree mesh with trunk, canopy underside, side, and crown top vertices. */
function makeTree(leafHex: string, quantized = false) {
  const leaf = new Color(leafHex);
  const bark = new Color('#5c3a21');
  // Model-space vertices in metres (matching the 2.6 m tall planted tree GLBs):
  // 0: lower trunk (upward root flare)
  // 1: inner upper trunk under canopy
  // 2: canopy underside (ny = -0.8)
  // 3: canopy vertical side (ny = 0.05)
  // 4: lower canopy shoulder (ny = 0.6)
  // 5: crown top crest (ny = 0.96)
  const worldPos: [number, number, number][] = [
    [0.18, 0.25, 0.12],
    [0.12, 0.95, 0.08],
    [0.95, 1.35, 0.4],
    [1.15, 1.55, 0.2],
    [0.85, 1.35, -0.5],
    [0.15, 2.48, -0.1],
  ];
  const normals: [number, number, number][] = [
    [0.2, 0.98, 0],
    [0.1, 0.99, 0],
    [0.3, -0.95, 0],
    [0.99, 0.05, 0],
    [0.75, 0.66, 0],
    [0.1, 0.99, 0.05],
  ];
  const cols = [bark, bark, leaf, leaf, leaf, leaf];

  const geo = new BufferGeometry();
  const root = new Group();
  const mesh = new Mesh(geo, new MeshStandardMaterial({ vertexColors: true }));

  if (quantized) {
    // Match scripts/build.mjs meshopt quantisation: Int16 normalised positions + node scale/translation, Uint8 normalised colours.
    const tx = 0.05, ty = 1.3, tz = -0.04, scale = 1.38;
    mesh.position.set(tx, ty, tz);
    mesh.scale.setScalar(scale);
    const pArr = new Int16Array(worldPos.length * 3);
    const nArr = new Int16Array(normals.length * 3);
    const cArr = new Uint8Array(cols.length * 3);
    worldPos.forEach(([x, y, z], i) => {
      pArr[i * 3] = Math.round(((x - tx) / scale) * 32767);
      pArr[i * 3 + 1] = Math.round(((y - ty) / scale) * 32767);
      pArr[i * 3 + 2] = Math.round(((z - tz) / scale) * 32767);
    });
    normals.forEach(([x, y, z], i) => {
      nArr[i * 3] = Math.round(x * 32767);
      nArr[i * 3 + 1] = Math.round(y * 32767);
      nArr[i * 3 + 2] = Math.round(z * 32767);
    });
    cols.forEach((c, i) => {
      cArr[i * 3] = Math.round(c.r * 255);
      cArr[i * 3 + 1] = Math.round(c.g * 255);
      cArr[i * 3 + 2] = Math.round(c.b * 255);
    });
    geo.setAttribute('position', new BufferAttribute(pArr, 3, true));
    geo.setAttribute('normal', new BufferAttribute(nArr, 3, true));
    geo.setAttribute('color', new BufferAttribute(cArr, 3, true));
  } else {
    geo.setAttribute('position', new BufferAttribute(new Float32Array(worldPos.flat()), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals.flat()), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(cols.flatMap((c) => [c.r, c.g, c.b])), 3));
  }
  root.add(mesh);
  const read = (i: number) => {
    const c = geo.getAttribute('color');
    return [c.getX(i), c.getY(i), c.getZ(i)] as const;
  };
  return { root, geo, read };
}

for (const quantized of [false, true]) {
  // Winter snow cover applies to sakura, maple, and orange crowns while keeping trunks and undersides intact.
  for (const [kind, hex] of [['sakura', '#f39bb8'], ['maple', '#c83b24'], ['orange', '#4c7c32']] as const) {
    const { root, geo, read } = makeTree(hex, quantized);
    const trunk0 = read(0), trunk1 = read(1), underBefore = read(2), sideBefore = read(3), topBefore = read(5);
    prepareTreeModel(root, kind, 'winter');

    assert.deepEqual(read(0), trunk0, `${kind} (quantized=${quantized}): lower trunk stays snow-free`);
    assert.deepEqual(read(1), trunk1, `${kind} (quantized=${quantized}): inner stem stays snow-free`);

    const underAfter = read(2), sideAfter = read(3), topAfter = read(5);
    if (kind !== 'maple') {
      assert.deepEqual(underAfter, underBefore, `${kind} (quantized=${quantized}): canopy underside keeps species colour`);
      assert.deepEqual(sideAfter, sideBefore, `${kind} (quantized=${quantized}): vertical canopy side keeps species colour`);
    }
    // Crown top is brightened and whitened close to the winter snow tone (#eef2f6).
    const lumaBefore = (topBefore[0] + topBefore[1] + topBefore[2]) / 3;
    const lumaAfter = (topAfter[0] + topAfter[1] + topAfter[2]) / 3;
    const spreadAfter = Math.max(...topAfter) - Math.min(...topAfter);
    assert.ok(lumaAfter > 0.78 && lumaAfter > lumaBefore, `${kind} (quantized=${quantized}): crown top is snow-capped`);
    assert.ok(spreadAfter < 0.1, `${kind} (quantized=${quantized}): snow cap is near-white, got ${topAfter.join(',')}`);

    const col = geo.getAttribute('color');
    for (let i = 0; i < col.count; i++) {
      for (const v of [col.getX(i), col.getY(i), col.getZ(i)]) {
        assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `colour component stays in [0,1], got ${v}`);
      }
    }
    geo.dispose();
  }

  // Spring does not add snow; maple still shifts from autumn red to spring green even when quantised.
  const sakuraSpring = makeTree('#f39bb8', quantized);
  const sakuraBefore = sakuraSpring.read(5);
  prepareTreeModel(sakuraSpring.root, 'sakura', 'spring');
  assert.deepEqual(sakuraSpring.read(5), sakuraBefore, `spring sakura (quantized=${quantized}) is not snowed`);
  sakuraSpring.geo.dispose();

  const mapleSpring = makeTree('#c83b24', quantized);
  seasonMaple(mapleSpring.root, 'spring');
  const side = mapleSpring.read(3);
  assert.ok(side[1] > side[0], `spring maple (quantized=${quantized}) shifts red leaves to green, got ${side.join(',')}`);
  mapleSpring.geo.dispose();

  // Calling winterTreeSnow on a mesh without normals is a safe no-op.
  const bare = makeTree('#4c7c32', quantized);
  bare.geo.deleteAttribute('normal');
  const before = bare.read(5);
  winterTreeSnow(bare.root);
  assert.deepEqual(bare.read(5), before);
  bare.geo.dispose();
}

console.log('trees ok');
