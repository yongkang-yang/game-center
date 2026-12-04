import assert from 'node:assert/strict';
import { Box3, Group, Mesh, MeshStandardMaterial } from 'three';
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
console.log('cottage openings: measured kits, glass in front of paint, budget passed');
