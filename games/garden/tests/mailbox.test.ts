import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Raycaster, Vector3, PerspectiveCamera, Vector2 } from 'three';
import { Mailbox } from '../src/scene/mailbox';

const mailbox = new Mailbox();
assert.equal(mailbox.flag.rotation.x, Math.PI / 2);
assert.equal(mailbox.countSign.visible, false);
for (const count of [1, 12, 99, 120]) {
  mailbox.setUnread(count);
  assert.equal(mailbox.flag.rotation.x, 0);
  assert.equal(mailbox.countSign.visible, true);
  let triangles = 0, draws = 0;
  mailbox.group.traverse(o => {
    if (!(o instanceof Mesh)) return;
    triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
    draws++;
    const m = o.material as MeshStandardMaterial;
    assert.ok(m.vertexColors && m.flatShading);
    assert.equal(m.map, null);
    assert.equal(m.metalness, 0, 'even the hinge and flag axle are wooden');
  });
  assert.ok(triangles < 5000, `mailbox uses ${triangles} triangles`);
  assert.equal(draws, 3, 'body, moving flag and count are batched');
}
const sign = mailbox.countSign.children[0];
mailbox.setUnread(120);
assert.equal(mailbox.countSign.children[0], sign, 'unchanged counts do not allocate geometry');
let released = false;
sign.traverse(o => { if (o instanceof Mesh) o.geometry.addEventListener('dispose', () => { released = true; }); });
mailbox.setUnread(0);
assert.ok(released, 'replaced count geometry is released');
assert.equal(mailbox.countSign.visible, false);
assert.equal(mailbox.flag.rotation.x, Math.PI / 2);
mailbox.group.updateMatrixWorld(true);
const hit = new Raycaster(new Vector3(0, 1.1, 3), new Vector3(0, 0, -1)).intersectObject(mailbox.group, true)[0];
assert.ok(hit, 'the box is pickable from the path');
let picked = hit.object;
while (picked.parent && !picked.userData.mailbox) picked = picked.parent;
assert.equal(picked.userData.mailbox, true, 'raycast ancestry identifies the mailbox');
console.log('mailbox geometry, unread states, resource release and picking passed');

const camera = new PerspectiveCamera(42, 390 / 844, .1, 100);
camera.position.set(0, 3, 28);
camera.lookAt(0, 1.12, .35);
camera.updateMatrixWorld(true);
const center = new Vector3(0, 1.12, .35).project(camera);
const ray = new Raycaster();
ray.setFromCamera(new Vector2(center.x + 40 / 390, center.y), camera);
assert.ok(mailbox.hitTest(ray, camera, 844), '20px away still hits the mobile target');
ray.setFromCamera(new Vector2(center.x + 48 / 390, center.y), camera);
assert.equal(mailbox.hitTest(ray, camera, 844), false, '24px away leaves the target');
