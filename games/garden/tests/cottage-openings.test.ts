import assert from 'node:assert/strict';
import { Box3, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { repaintShell } from '../src/scene/shell-paint';
import { addCottageOpenings, frontDoor, LV2_OPENINGS, LV3_OPENINGS, type Opening } from '../src/scene/cottage-openings';


for (const [label, openings] of [['lv2', LV2_OPENINGS], ['lv3', LV3_OPENINGS]] as const) {
  const names = new Set(openings.map(o => o.name));
  assert.equal(names.size, openings.length, `${label}: opening names are unique`);
  assert.equal(openings.filter(o => o.kind === 'door' && o.facade === 'front').length, 1, `${label}: one front door`);
  for (const o of openings as readonly Opening[]) {
    assert.ok(o.w > 0 && o.h > 0 && o.y0 >= 0, `${label}/${o.name}: positive size`);
    // The painted opening may sit a few centimetres in front of or behind the wall, never far off it.
    assert.ok(Math.abs(o.paint - o.wall) < .06, `${label}/${o.name}: paint stays near its facade`);
  }

  const shell = new Group(), glow: MeshStandardMaterial[] = [];
  addCottageOpenings(shell, glow, openings, label);
  assert.equal(glow.length, 1, `${label}: one glass material joins the night glow`);
  assert.ok(glow[0].userData.dayGlow < .42, `${label}: glass stays quiet by day`);
  const glass = shell.getObjectByName(`${label}-glass`) as Mesh;
  assert.ok(glass?.geometry.getAttribute('position').count > 0, `${label}: glass geometry exists`);
  const frames = shell.getObjectByName(`${label}-openings`)!;
  let triangles = 0;
  frames.traverse(o => { if (o instanceof Mesh) triangles += o.geometry.getAttribute('position').count / 3; });
  assert.ok(triangles > 0 && triangles < 20_000, `${label}: opening kits stay a small part of the shell budget (${triangles})`);

  // Every pane sits in front of its painted recess, so the blurred paint never shows through.
  const box = new Box3().setFromObject(glass);
  for (const o of openings) {
    if (o.facade === 'front') assert.ok(box.max.z >= o.paint, `${label}/${o.name}: glass in front of paint`);
    if (o.facade === 'back') assert.ok(box.min.z <= o.paint, `${label}/${o.name}: glass in front of paint`);
  }
}

// The Lv3 front door kit is centred on the painted doorway, not the porch hit box.
const lv3Door = frontDoor(LV3_OPENINGS);
assert.equal(frontDoor(LV2_OPENINGS).name, 'front-door');
assert.ok(Math.abs(lv3Door.u + .081) < .01);

// Repainting: green bled onto a broad wall is cleaned to one plaster tone, while small modelled ivy stays ivy.
const wallTri = [0, 1, 0, 1, 1, 0, 0, 2, 0], ivyTri = [0, 1, .1, .03, 1, .12, 0, 1.03, .11];
const painted = new BufferGeometry()
  .setAttribute('position', new Float32BufferAttribute([...wallTri, ...ivyTri], 3))
  .setAttribute('color', new Float32BufferAttribute([.2, .5, .1, .2, .5, .1, .8, .7, .5, .2, .5, .1, .2, .5, .1, .2, .5, .1], 3));
const wall = new Mesh(painted, new MeshStandardMaterial({ vertexColors: true }));
wall.updateMatrixWorld(true);
const ivyFaces = repaintShell(wall), tone = wall.geometry.getAttribute('color'), face = (k: number) => new Color().fromBufferAttribute(tone, k);
assert.equal(ivyFaces.length, 1, 'only the modelled ivy is returned for leaves');
assert.ok(face(0).equals(face(1)) && face(1).equals(face(2)), 'one clean tone per wall face');
assert.ok(face(0).r > face(0).g && face(0).g > face(0).b, 'the wall is warm plaster, not green');
assert.ok(face(3).g > face(3).r, 'the ivy keeps its green');
console.log('cottage openings: measured kits, glass in front of paint, budget passed');
