import { Object3D, Quaternion, Vector3 } from 'three';

/** Local node axes in the Y-up GLB, not world axes. */
export type InteriorAxis = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';
export interface InteriorInteraction {
  id: string;
  node: string;
  room: string;
  label: string;
  kind: string;
  axis: InteriorAxis;
  open_degrees: number;
  default_open: boolean;
  structure: boolean;
  motion?: 'translate';
  distance?: number;
}

interface MovingPart {
  definition: InteriorInteraction;
  node: Object3D;
  closedPosition: Vector3;
  openPosition: Vector3;
  closedRotation: Quaternion;
  openRotation: Quaternion;
  progress: number;
  open: boolean;
}

function localAxis(axis: InteriorAxis): Vector3 {
  const result = new Vector3();
  const component = { X: 0, Y: 1, Z: 2 }[axis[1] as 'X' | 'Y' | 'Z'];
  result.setComponent(component, axis[0] === '+' ? 1 : -1);
  return result;
}

/** Drives exported hinges and drawer slides without modifying fixed furniture. */
export class InteriorInteractions {
  private readonly parts = new Map<string, MovingPart>();

  constructor(root: Object3D, definitions: InteriorInteraction[]) {
    for (const definition of definitions) {
      const node = root.getObjectByName(definition.node);
      // The structure-only model intentionally omits furniture interactions.
      if (!node) continue;
      const axis = localAxis(definition.axis);
      const rotation = new Quaternion().setFromAxisAngle(axis, definition.open_degrees * Math.PI / 180);
      const shift = axis.multiplyScalar(definition.motion === 'translate' ? definition.distance ?? 0 : 0);
      const closedRotation = node.quaternion.clone();
      const closedPosition = node.position.clone();
      if (definition.default_open) {
        closedRotation.multiply(rotation.clone().invert());
        closedPosition.sub(shift);
      }
      const part: MovingPart = {
        definition, node, closedPosition, openPosition: closedPosition.clone().add(shift),
        closedRotation, openRotation: closedRotation.clone().multiply(rotation),
        progress: definition.default_open ? 1 : 0, open: definition.default_open,
      };
      this.parts.set(definition.id, part);
    }
  }

  get available(): InteriorInteraction[] {
    return [...this.parts.values()].map(part => part.definition);
  }

  getNode(id: string): Object3D | undefined { return this.parts.get(id)?.node; }
  isOpen(id: string): boolean { return this.parts.get(id)?.open ?? false; }

  setOpen(id: string, open: boolean, immediate = false): boolean {
    const part = this.parts.get(id);
    if (!part) return false;
    part.open = open;
    if (immediate) {
      part.progress = open ? 1 : 0;
      this.apply(part);
    }
    return true;
  }

  toggle(id: string): boolean { return this.setOpen(id, !this.isOpen(id)); }

  /** Finds a moving part from a raycast leaf mesh. */
  fromObject(object: Object3D): string | undefined {
    for (let node: Object3D | null = object; node; node = node.parent) {
      const id = node.userData.interaction_id;
      if (typeof id === 'string' && this.parts.has(id)) return id;
    }
    return undefined;
  }

  update(seconds: number): void {
    const step = Math.max(0, Math.min(seconds, .1)) / .35;
    for (const part of this.parts.values()) {
      const goal = part.open ? 1 : 0;
      if (part.progress === goal) continue;
      part.progress = goal > part.progress ? Math.min(goal, part.progress + step) : Math.max(goal, part.progress - step);
      this.apply(part);
    }
  }

  private apply(part: MovingPart): void {
    const t = part.progress * part.progress * (3 - 2 * part.progress);
    part.node.quaternion.slerpQuaternions(part.closedRotation, part.openRotation, t);
    part.node.position.lerpVectors(part.closedPosition, part.openPosition, t);
  }
}
