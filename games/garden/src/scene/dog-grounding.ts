import { Matrix4, Object3D, SkinnedMesh, Vector3 } from 'three';

const SOLE_GAP = .003;

/** Grounded clips settle onto their support. Airborne clips retain their keyed lift. */
export function dogGroundOffset(supportY: number, groundWeight: number, cushion: number) {
  const correction = SOLE_GAP - supportY;
  return cushion + (correction > 0 ? correction : correction * groundWeight);
}

const DIRECTIONS = [-1, 0, 1].flatMap(x =>
  [-1, 0, 1].flatMap(y => [-1, 0, 1].filter(z => x || y || z).map(z => new Vector3(x, y, z))));

/** Sample the outer vertices around each joint, including soles, chin, belly and tail. */
export class DogGrounding {
  private samples: { mesh: SkinnedMesh; vertices: readonly number[] }[] = [];
  private inverse = new Matrix4();
  private point = new Vector3();

  constructor(private group: Object3D) {
    group.traverse(object => {
      if (!(object instanceof SkinnedMesh)) return;
      const { position, skinIndex, skinWeight } = object.geometry.attributes;
      const extremes = object.skeleton.bones.map(() => DIRECTIONS.map(() => ({ index: -1, distance: -Infinity })));
      for (let index = 0; index < position.count; index++) {
        let dominant = 0;
        for (let slot = 1; slot < 4; slot++) {
          if (skinWeight.getComponent(index, slot) > skinWeight.getComponent(index, dominant)) dominant = slot;
        }
        const joint = extremes[skinIndex.getComponent(index, dominant)];
        this.point.fromBufferAttribute(position, index);
        DIRECTIONS.forEach((direction, axis) => {
          const distance = this.point.dot(direction);
          if (distance > joint[axis].distance) joint[axis] = { index, distance };
        });
      }
      const vertices = [...new Set(extremes.flatMap(joint => joint.map(sample => sample.index)))].filter(index => index >= 0);
      this.samples.push({ mesh: object, vertices });
    });
  }

  supportY() {
    this.group.updateWorldMatrix(true, false);
    this.group.updateMatrixWorld(true);
    this.inverse.copy(this.group.matrixWorld).invert();
    let lowest = Infinity;
    for (const { mesh, vertices } of this.samples) {
      for (const index of vertices) {
        mesh.getVertexPosition(index, this.point).applyMatrix4(mesh.matrixWorld).applyMatrix4(this.inverse);
        lowest = Math.min(lowest, this.point.y);
      }
    }
    return Number.isFinite(lowest) ? lowest : SOLE_GAP;
  }
}
