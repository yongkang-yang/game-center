// Keeps the re-targeted golden retriever above the grass. Two passes, both written into the same JSON file
// that rig-golden.mjs reads:
//   tail — per tail-rotation key, how far (radians, about the body's side axis) to raise the tail so it
//          doesn't dig into the ground (the new tail hangs much lower than the old one);
//   body — per body-translation key, how much to lift the whole dog so paws and belly stay above y=0.
//   npx tsx games/garden/scripts/check-golden-ground.ts lifts.json tail|body
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { AnimationMixer, Bone, Box3, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const [out = 'lifts.json', pass = 'body'] = process.argv.slice(2);
const dir = new URL('../public/models/dog/', import.meta.url);
const data = existsSync(out) ? JSON.parse(await readFile(out, 'utf8')) : {};
const CLEAR = 0.004;

for (const stage of ['puppy', 'young', 'adult']) {
  const bytes = await readFile(new URL(`golden-${stage}.glb`, dir));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  let mesh!: SkinnedMesh; gltf.scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh; });
  const tailBone = mesh.skeleton.bones.find((b) => b.name === `${stage}_tail`) as Bone;
  const tailIdx = mesh.skeleton.bones.indexOf(tailBone);
  const idx = mesh.geometry.getAttribute('skinIndex'), wt = mesh.geometry.getAttribute('skinWeight');
  const tailVerts: number[] = [];
  for (let i = 0; i < idx.count; i++) for (let k = 0; k < 4; k++) if (idx.getComponent(i, k) === tailIdx && wt.getComponent(i, k) > 0.3) { tailVerts.push(i); break; }
  const v = new Vector3();
  const lowest = (verts: number[] | null) => {
    gltf.scene.updateMatrixWorld(true);
    if (!verts) return new Box3().setFromObject(gltf.scene, true).min.y;
    let m = Infinity; for (const i of verts) { mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); m = Math.min(m, v.y); }
    return m;
  };
  data[pass] ??= {}; data[pass][stage] = {};
  for (const clip of gltf.animations) {
    const track = clip.tracks.find((t) => t.name === (pass === 'tail' ? `${stage}_tail.quaternion` : `${stage}_body.position`));
    if (!track) continue;
    const mixer = new AnimationMixer(gltf.scene), action = mixer.clipAction(clip).play();
    const need = [...track.times].map((t) => {
      action.time = t; mixer.update(0);
      if (pass === 'body') return Math.max(0, CLEAR - lowest(null));
      if (lowest(tailVerts) >= CLEAR) return 0;
      const base = tailBone.quaternion.clone(); let lo = 0, hi = 1.6;
      for (let s = 0; s < 14; s++) {            // smallest raise that clears the grass
        const mid = (lo + hi) / 2;
        tailBone.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), mid).multiply(base));
        if (lowest(tailVerts) >= CLEAR) hi = mid; else lo = mid;
      }
      tailBone.quaternion.copy(base);
      return hi;
    });
    mixer.stopAllAction(); mixer.uncacheRoot(gltf.scene);
    if (need.some((x) => x > 0)) {
      data[pass][stage][clip.name] = need;
      console.log(pass, stage, clip.name, 'max', Math.max(...need).toFixed(3));
    }
  }
}
await writeFile(out, JSON.stringify(data));
