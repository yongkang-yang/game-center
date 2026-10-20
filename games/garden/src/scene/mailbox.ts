import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, type PerspectiveCamera, type Raycaster, Vector3 } from 'three';
import { Geo, P, type V3 } from './artisan';

// Raised wooden numerals keep the count in the scene without a texture or DOM overlay.
const DIGITS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const SEGMENTS: Record<string, [number, number, number, number]> = {
  a: [0, .14, .075, .014], b: [.04, .105, .014, .06], c: [.04, .035, .014, .06],
  d: [0, 0, .075, .014], e: [-.04, .035, .014, .06], f: [-.04, .105, .014, .06], g: [0, .07, .075, .014],
};

/** Garden-scale: the modelled box is ~1.5 tall; scaled so it tops out near hip height against the ~1.5 door. */
export const MAILBOX_SCALE = .5;

/** A small cedar mailbox. All parts, including pegs, hinges and the painted flag, are wood. */
export class Mailbox {
  readonly group = new Group();
  readonly flag = new Group();
  readonly countSign = new Group();
  private count = -1;
  // This plane is only ray-tested as a fallback, never added to the scene or drawn.
  private hitTarget = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial());
  private hitCenter = new Vector3();

  constructor() {
    this.group.name = 'garden-mailbox';
    this.group.userData.mailbox = true;
    this.group.scale.setScalar(MAILBOX_SCALE);
    const g = new Geo();
    g.box(0, 0, 0, .15, .94, .15, P.wood);
    g.box(-.055, .06, .077, .025, .73, .008, P.woodmid);
    g.box(.035, .19, .078, .016, .62, .008, P.woodlight);
    g.box(0, .83, 0, .71, .075, .79, P.wooddark);
    g.box(0, .89, 0, .65, .05, .74, P.woodlight);
    // Diagonal joinery supports the box instead of a floating slab.
    for (const s of [-1, 1]) g.cyl([0, .55, 0], [s * .25, .85, 0], .04, P.woodmid, 4);
    g.box(0, .94, 0, .6, .26, .68, P.woodmid);
    // Staves follow a faceted half-cylinder; alternating warm tones suggest wood grain.
    const arc = (i: number, z: number, r = .3): V3 => [Math.cos(i * Math.PI / 10) * r, 1.2 + Math.sin(i * Math.PI / 10) * r, z];
    for (let i = 0; i < 10; i++) {
      g.quad(arc(i, -.34), arc(i + 1, -.34), arc(i + 1, .34), arc(i, .34), [P.woodmid, P.woodlight, '#c39161'][i % 3]);
      for (const z of [-.35, .35]) {
        g.tri([0, 1.2, z], arc(i, z), arc(i + 1, z), z > 0 ? P.woodlight : P.wood);
        g.cyl(arc(i, z, .307), arc(i + 1, z, .307), .022, P.wooddark, 5);
      }
    }
    // Door frame, inset plank seams, carved mail slot, wooden handle and hinge blocks.
    g.box(0, .955, .352, .55, .245, .025, P.woodlight);
    for (const x of [-.17, 0, .17]) g.box(x, .97, .369, .009, .21, .006, P.woodmid);
    g.box(0, 1.205, .357, .32, .035, .012, P.wooddark);
    g.box(0, 1.192, .37, .35, .014, .035, P.woodmid);
    g.cyl([-.07, 1.07, .397], [.07, 1.07, .397], .021, P.wooddark, 6);
    for (const x of [-.2, .2]) {
      g.box(x, .947, .378, .075, .045, .03, P.wood);
      g.cyl([x, .97, .395], [x, .97, .414], .012, P.woodlight, 6);
    }
    // Flag axle and cap are carved pegs, not metal hardware.
    g.cyl([.29, 1.14, -.12], [.365, 1.14, -.12], .047, P.wooddark, 8);
    g.cyl([.367, 1.14, -.12], [.382, 1.14, -.12], .025, P.woodlight, 7);
    // Sparse folded grass grows around the foot without hiding the post.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, x = Math.cos(a) * .16, z = Math.sin(a) * .13;
      g.leaf([x, .015, z], [x * 1.7, .14 + (i % 3) * .025, z * 1.8], .035, i % 2 ? P.grass2 : P.grass3);
    }
    this.group.add(g.toGroup());
    const f = new Geo();
    f.box(0, -.025, 0, .035, .43, .045, '#ad5546');
    f.box(0, .27, .085, .045, .145, .2, '#c86b56');
    f.box(.024, .28, .085, .007, .12, .17, '#d58369');
    this.flag.add(f.toGroup());
    this.flag.position.set(.345, 1.14, -.12);
    this.group.add(this.flag);
    this.countSign.position.set(0, .59, .4);
    this.group.add(this.countSign);
    this.setUnread(0);
  }

  /** A comfortable 44px fallback target at any zoom; world picking protects other interactables. */
  hitTest(ray: Raycaster, camera: PerspectiveCamera, viewportHeight: number) {
    this.hitCenter.set(0, 1.12, .35);
    this.group.localToWorld(this.hitCenter);
    const depth = this.hitCenter.clone().applyMatrix4(camera.matrixWorldInverse).z;
    if (depth >= -camera.near) return false;
    const size = 44 * 2 * -depth * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, viewportHeight);
    this.hitTarget.position.copy(this.hitCenter);
    this.hitTarget.quaternion.copy(camera.quaternion);
    this.hitTarget.scale.setScalar(size);
    this.hitTarget.updateMatrixWorld(true);
    return ray.intersectObject(this.hitTarget).length > 0;
  }

  setUnread(count: number) {
    count = Math.max(0, Math.floor(count));
    if (count === this.count) return;
    this.count = count;
    this.flag.rotation.x = count ? 0 : Math.PI / 2;
    this.countSign.visible = count > 0;
    // Only the count geometry changes; shared artisan materials are never disposed here.
    for (const child of [...this.countSign.children]) {
      child.traverse(o => { if ('geometry' in o) (o.geometry as import('three').BufferGeometry).dispose(); });
      this.countSign.remove(child);
    }
    if (!count) return;
    const text = count > 99 ? '99+' : String(count), g = new Geo();
    g.box(0, -.035, 0, .43, .24, .05, P.wooddark);
    g.box(0, -.02, .028, .39, .21, .015, P.woodmid);
    for (const x of [-.16, .16]) g.cyl([x, .19, -.02], [x, .31, -.02], .013, P.woodlight, 5);
    [...text].forEach((char, i) => {
      const x = (i - (text.length - 1) / 2) * .115;
      if (char === '+') {
        g.box(x, .065, .045, .065, .014, .008, P.white);
        g.box(x, .04, .045, .014, .065, .008, P.white);
      } else for (const segment of DIGITS[Number(char)]) {
        const [dx, y, w, h] = SEGMENTS[segment];
        g.box(x + dx, y, .045, w, h, .008, P.white);
      }
    });
    this.countSign.add(g.toGroup());
  }
}
