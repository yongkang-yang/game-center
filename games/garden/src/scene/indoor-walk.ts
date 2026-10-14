import { Euler, Mesh, Object3D, PerspectiveCamera, Raycaster, Vector3 } from 'three';

export interface WalkRoom { label: string; polygon: [number, number][] }

function inPolygon(x: number, z: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    // Door thresholds occupy the small gaps between the labelled floor polygons.
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < .12) return true;
  }
  return inside;
}

/** Collision uses the actual meshes, including animated doors and drawers. */
export class HomeNavigation {
  readonly scale: number;
  private readonly meshes: Mesh[] = [];
  private readonly ray = new Raycaster();
  private readonly radius: number;
  constructor(readonly interior: Object3D, readonly rooms: Record<string, WalkRoom>) {
    interior.updateWorldMatrix(true, true);
    this.scale = interior.getWorldScale(new Vector3()).x;
    this.radius = .16 * this.scale;
    interior.traverse(object => { if (object instanceof Mesh) this.meshes.push(object); });
  }

  worldPoint(x: number, z: number, height = 1.62): Vector3 {
    return this.interior.localToWorld(new Vector3(x - 3.98, height, z - 3.10));
  }
  planPoint(position: Vector3): Vector3 {
    return this.interior.worldToLocal(position.clone()).add(new Vector3(3.98, 0, 3.10));
  }
  roomAt(position: Vector3): string {
    const p = this.planPoint(position);
    return Object.entries(this.rooms).find(([, room]) => inPolygon(p.x, p.z, room.polygon))?.[0] ?? 'entry';
  }
  atExit(position: Vector3): boolean {
    const p = this.planPoint(position);
    return p.x > 4.12 && p.x < 4.80 && p.z > 6.55;
  }

  private floorAllows(position: Vector3): boolean {
    const p = this.planPoint(position);
    if (p.x > 4.05 && p.x < 4.87 && p.z >= 6.18 && p.z <= 6.85) return true;
    return Object.values(this.rooms).some(room => inPolygon(p.x, p.z, room.polygon));
  }
  private blocked(from: Vector3, to: Vector3): boolean {
    const direction = to.clone().sub(from).setY(0), distance = direction.length();
    if (distance < 1e-8) return false;
    direction.normalize();
    const side = new Vector3(-direction.z, 0, direction.x);
    const floor = this.worldPoint(0, 0, 0).y;
    // Low furniture, torso and eye heights: no walking through beds, worktops,
    // door leaves, glass or railings. The ceiling remains above the capsule.
    for (const height of [.35, .95, 1.62]) for (const offset of [-this.radius, 0, this.radius]) {
      const start = from.clone().addScaledVector(side, offset).setY(floor + height * this.scale);
      this.ray.set(start, direction);
      this.ray.far = distance + this.radius;
      if (this.ray.intersectObjects(this.meshes, false).some(hit => hit.distance <= this.ray.far)) return true;
    }
    return false;
  }

  move(position: Vector3, displacement: Vector3): void {
    this.interior.updateWorldMatrix(true, true);
    const steps = Math.max(1, Math.ceil(displacement.length() / (this.radius * .5)));
    const step = displacement.clone().multiplyScalar(1 / steps);
    for (let i = 0; i < steps; i++) {
      const next = position.clone().add(step);
      if (this.floorAllows(next) && !this.blocked(position, next)) { position.copy(next); continue; }
      // Slide along a wall rather than stopping both axes at a corner.
      for (const axis of ['x', 'z'] as const) {
        const slide = position.clone(); slide[axis] += step[axis];
        if (this.floorAllows(slide) && !this.blocked(position, slide)) position.copy(slide);
      }
    }
  }
}

/** Eye-height walking; looking never pans, zooms or moves the player's feet. */
export class IndoorWalk {
  private inputs = new Map<string, [number, number]>();
  private yaw: number;
  private pitch = 0;
  constructor(readonly camera: PerspectiveCamera, readonly navigation: HomeNavigation, yaw: number) {
    this.yaw = yaw;
    camera.position.copy(navigation.worldPoint(4.46, 5.90));
    this.orient();
  }
  input(token: string, direction: [number, number] | null): void {
    if (direction) this.inputs.set(token, direction); else this.inputs.delete(token);
  }
  clear(): void { this.inputs.clear(); }
  look(dx: number, dy: number): void {
    this.yaw -= dx * .004;
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * .003));
    this.orient();
  }
  private orient(): void { this.camera.quaternion.setFromEuler(new Euler(this.pitch, this.yaw, 0, 'YXZ')); }
  update(dt: number): void {
    const move = new Vector3();
    for (const [x, z] of this.inputs.values()) { move.x += x; move.z += z; }
    if (!move.lengthSq()) return;
    move.normalize().applyAxisAngle(new Vector3(0, 1, 0), this.yaw);
    move.multiplyScalar(1.35 * this.navigation.scale * Math.min(.1, Math.max(0, dt)));
    this.navigation.move(this.camera.position, move);
  }
}
