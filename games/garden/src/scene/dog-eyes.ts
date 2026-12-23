import { type Object3D, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';

// The golden's eyes are painted on the mesh, so closing them takes lids of their own: a small fur-coloured cap
// in front of each eye that drops from the brow. Positions are in model space, relative to the head joint.
const HEAD = [0, .575, .205], EYE = [.0412, .645, .3405], RADIUS = .0192;
const geometry = new SphereGeometry(RADIUS, 8, 5);
const lash = new TorusGeometry(RADIUS * .93, .0021, 4, 8, Math.PI).rotateZ(Math.PI).scale(1, .55, 1);
const dark = new MeshStandardMaterial({ color: '#3a2417', flatShading: true, roughness: .9 });
const fur = new MeshStandardMaterial({ color: '#dba264', flatShading: true, roughness: .9 });

export class DogEyes {
  private lids: Mesh[] = [];
  private closed = 0;
  private next = 2.6;
  private time = 0;

  constructor(head?: Object3D) {
    if (!head) return;
    for (const side of [-1, 1]) {
      const lid = new Mesh(geometry, fur);
      lid.name = 'golden_lid'; lid.userData.dog = true; lid.visible = false;
      lid.position.set(side * EYE[0] - HEAD[0], EYE[1] - HEAD[1], EYE[2] - HEAD[2]);
      lid.rotation.set(-.12, side * .42, 0);
      const line = new Mesh(lash, dark);
      line.position.z = RADIUS * .62; line.userData.dog = true;
      lid.add(line); head.add(lid); this.lids.push(lid);
    }
  }

  /** `sleepy` 0..1 keeps the eyes shut; otherwise they blink now and then. */
  update(dt: number, sleepy: number, reduced = false) {
    this.time += dt;
    let blink = 0;
    if (!reduced) {
      const since = this.time - this.next;
      if (since > .17) { this.time = 0; this.next = 2.2 + 3.4 * ((this.next * 7.13) % 1); }
      else if (since > 0) blink = Math.sin(since / .17 * Math.PI);
    }
    this.set(Math.max(blink, sleepy));
  }

  set(closed: number) {
    this.closed = closed;
    for (const lid of this.lids) {
      lid.visible = closed > .05;
      lid.scale.set(1, Math.max(.05, closed), .78);
      lid.position.y = EYE[1] - HEAD[1] + RADIUS * (1 - closed) * .8;
    }
  }

  get shut() { return this.closed; }
}
