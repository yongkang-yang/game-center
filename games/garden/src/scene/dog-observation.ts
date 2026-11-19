import { MOUSE, TOUCH, PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DOG_SCALE_FACTOR } from './dog-motion';

const DOG_FOCUS_HEIGHT = .65 * DOG_SCALE_FACTOR;

/** A transient suggestion for BD-283, never a discovery record or a server action. */
export interface DogObservationSuggestion { source: 'dog-follow'; bridgeId: string }

/** Camera-only session. The dog continues its own life and navigation. */
export class DogObservation {
  private saved: (() => void) | null = null;
  private reduced = false;
  private elapsed = 0;
  get active() { return this.saved !== null; }

  constructor(private camera: PerspectiveCamera, private controls: OrbitControls) {}

  enter(at: Vector3, heading: number, reduced: boolean) {
    if (this.active) return;
    const c = this.controls, cam = this.camera;
    const position = cam.position.clone(), target = c.target.clone(), cursor = c.cursor.clone();
    // Drain pending orbit damping without moving the saved outdoor pose.
    const damping = c.enableDamping;
    const spinning = c.autoRotate;
    c.enableDamping = false; c.autoRotate = false; c.update(); c.enableDamping = damping; c.autoRotate = spinning;
    cam.position.copy(position); c.target.copy(target); c.cursor.copy(cursor);
    const near = cam.near, fov = cam.fov, zoom = cam.zoom;
    const settings = { enabled: c.enabled, enablePan: c.enablePan, enableDamping: c.enableDamping,
      autoRotate: c.autoRotate, zoomToCursor: c.zoomToCursor, minDistance: c.minDistance, maxDistance: c.maxDistance,
      minPolarAngle: c.minPolarAngle, maxPolarAngle: c.maxPolarAngle, maxTargetRadius: c.maxTargetRadius,
      mouseButtons: { ...c.mouseButtons }, touches: { ...c.touches } };
    this.saved = () => {
      Object.assign(c, settings); c.cursor.copy(cursor); c.target.copy(target);
      cam.position.copy(position); cam.near = near; cam.fov = fov; cam.zoom = zoom; cam.updateProjectionMatrix();
      // No residual follow rotation/damping may change the restored pose.
      c.enableDamping = false; c.autoRotate = false; c.update(); c.enableDamping = settings.enableDamping; c.autoRotate = settings.autoRotate;
    };
    this.reduced = reduced; this.elapsed = 0;
    c.enabled = true; c.enablePan = false; c.autoRotate = false; c.enableDamping = false; c.zoomToCursor = false;
    c.minDistance = 1.4; c.maxDistance = 4; c.minPolarAngle = .35; c.maxPolarAngle = 1.43; c.maxTargetRadius = Infinity;
    c.mouseButtons = { ...c.mouseButtons, LEFT: MOUSE.ROTATE };
    c.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE };
    cam.near = .06; cam.fov = 62; cam.zoom = 1; cam.updateProjectionMatrix();
    c.target.copy(at).add(new Vector3(0, DOG_FOCUS_HEIGHT, 0));
    cam.position.copy(c.target).add(new Vector3(-Math.sin(heading) * 2.6 * DOG_SCALE_FACTOR, DOG_FOCUS_HEIGHT, -Math.cos(heading) * 2.6 * DOG_SCALE_FACTOR));
    c.update();
  }

  exit() { const restore = this.saved; this.saved = null; restore?.(); }

  /** Preserve user orbit relative to the dog, then solve safety before rendering. */
  update(at: Vector3, safe: (target: Vector3, desired: Vector3) => Vector3 | null, dt = 0) {
    if (!this.active) return;
    this.elapsed += dt;
    if (this.elapsed >= 90) { this.exit(); return; }
    const c = this.controls, cam = this.camera;
    const target = at.clone().add(new Vector3(0, DOG_FOCUS_HEIGHT, 0));
    // Reduced motion holds a stationary observation; return when the dog walks away.
    // Manual orbit still goes through the same collision solver on every frame.
    if (this.reduced && target.distanceTo(c.target) > 1.5) { this.exit(); return; }
    if (this.reduced) target.copy(c.target);
    const desired = cam.position.clone().add(target.clone().sub(c.target));
    const position = safe(target, desired);
    if (!position) { this.exit(); return; }
    c.target.copy(target); cam.position.copy(position); cam.lookAt(target);
  }

  orbit(direction: number) {
    if (!this.active) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new Vector3(0, 1, 0), direction * .16);
    this.camera.position.copy(this.controls.target).add(offset); this.camera.lookAt(this.controls.target);
  }
}
