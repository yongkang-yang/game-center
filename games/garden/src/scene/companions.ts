// Companion movement is presentation only. Adoption, feeding and bird protection live in sim.ts.
import { Group, Mesh, Vector3 } from 'three';
import { shownIslands } from '../expansion';
import { COMPANIONS, petWalkable, petPathClear, petGround, type Garden, type CompanionKind } from '../sim';
import { PetNavigation } from './pet-navigation';
import { petModel } from './pet-model';
import { rng } from './lowpoly';
type Mode = 'idle' | 'walk' | 'nibble' | 'sleep' | 'bask' | 'roll' | 'chase';
interface Roamer { group: Group; pose: Group; mode: Mode; timer: number; path: Vector3[]; fed: boolean; night: boolean; stamp: number }
export class Companions {
  readonly group = new Group();
  private pets = new Map<CompanionKind, Roamer>();
  private garden: Garden | null = null;
  private navigation = new PetNavigation();
  private obstacleKey = '';
  private context = '';
  private random = rng(188);
  sync(g: Garden, now: number, night: boolean, context: string) {
    if (context !== this.context) { this.context = context; this.clear(); }
    this.garden = g;
    const key = JSON.stringify([g.decor, g.trees.map((t) => [t.island, t.x, t.z]), g.cleared, g.islands, g.expansion.built]);
    if (key !== this.obstacleKey) {
      this.navigation.reset(); this.obstacleKey = key;
      for (const p of this.pets.values()) { p.path = []; p.timer = 0; p.mode = 'idle'; }
    }
    for (const def of COMPANIONS) {
      const saved = g.companions?.[def.kind];
      if (!saved) { const old = this.pets.get(def.kind); if (old) { this.release(old.group); this.pets.delete(def.kind); } continue; }
      let p = this.pets.get(def.kind);
      if (!p) {
        const group = new Group(), pose = petModel(def.kind, { companion: def.kind });
        group.add(pose); this.group.add(group);
        p = { group, pose, mode: 'idle', timer: 2, path: [], fed: true, night, stamp: 0 };
        this.pets.set(def.kind, p);
        group.position.copy(this.safeSpot(new Vector3(2 + this.pets.size, 0, 5)));
      }
      if (!petWalkable(g, p.group.position.x, p.group.position.z)) { p.group.position.copy(this.safeSpot(p.group.position)); p.path = []; }
      p.fed = saved.fedUntil >= now; p.night = night;
      const stamp = Math.max(0, ...Object.values(saved.petted));
      if (p.stamp && stamp > p.stamp && now - stamp < 8000) this.react(def.kind, 'roll');
      p.stamp = stamp || saved.adoptedAt;
    }
  }
  private safeSpot(from: Vector3) {
    const g = this.garden!;
    if (petWalkable(g, from.x, from.z)) return from.clone().setY(petGround(from.x, from.z, shownIslands(g)));
    let best = new Vector3(3, 0, 5), distance = Infinity;
    for (let x = -7; x <= 7; x += .4) for (let z = -6; z <= 6; z += .4) {
      const d = Math.hypot(x - from.x, z - from.z);
      if (d < distance && petWalkable(g, x, z)) { best.set(x, petGround(x, z, shownIslands(g)), z); distance = d; }
    }
    return best;
  }
  react(kind: CompanionKind, action: 'roll' | 'nibble') {
    const p = this.pets.get(kind); if (!p) return;
    p.mode = action; p.timer = 3; p.path = [];
  }
  chase(kind: CompanionKind, at: Vector3) {
    const p = this.pets.get(kind); if (!p?.fed || !this.garden) return;
    const target = this.safeSpot(at);
    p.path = this.navigation.plan(this.garden, p.group.position, target);
    if (p.path.length) { p.mode = 'chase'; p.timer = 15; }
  }
  update(dt: number, time: number) {
    if (!this.garden) return;
    for (const [kind, p] of this.pets) {
      p.timer -= dt;
      if (p.timer <= 0) {
        p.path = [];
        if (p.night) p.mode = 'sleep';
        else if (!p.fed || this.random() < .35) p.mode = kind === 'orange-cat' ? 'bask' : 'nibble';
        else {
          for (let i = 0; i < 16; i++) {
            const a = this.random() * Math.PI * 2, r = 1.5 + this.random() * 2;
            const target = this.safeSpot(p.group.position.clone().add(new Vector3(Math.sin(a) * r, 0, Math.cos(a) * r)));
            if (petPathClear(this.garden, p.group.position, target)) { p.path = [target]; break; }
          }
          p.mode = p.path.length ? 'walk' : 'idle';
        }
        p.timer = 4 + this.random() * 5;
      }
      const moving = (p.mode === 'walk' || p.mode === 'chase') && p.path.length > 0;
      if (moving) {
        const target = p.path[0], pos = p.group.position;
        const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
        if (d < .08) { p.path.shift(); if (!p.path.length) p.timer = 0; }
        else {
          const step = Math.min(d, dt * (p.mode === 'chase' ? 2.2 : .7));
          const next = pos.clone().add(new Vector3(dx / d * step, 0, dz / d * step));
          if (petPathClear(this.garden, pos, next)) {
            pos.copy(next); pos.y = petGround(pos.x, pos.z, shownIslands(this.garden));
            p.group.rotation.y = Math.atan2(dx, dz);
          } else { p.path = []; p.timer = 0; }
        }
      }
      p.pose.position.set(0, 0, 0); p.pose.rotation.set(0, 0, 0); p.pose.scale.set(1, 1, 1);
      if (moving) {
        const hop = Math.abs(Math.sin(time * (p.mode === 'chase' ? 13 : 8)));
        p.pose.position.y = hop * (kind === 'orange-cat' ? .025 : .13);
        p.pose.rotation.x = Math.sin(time * 8) * .07;
      } else if (p.mode === 'roll' && kind === 'orange-cat') {
        const angle = Math.sin((3 - p.timer) * 2.5) * 1.45;
        // The unrigged mesh pivots at its feet: lift by its half-width to keep the rolling side above grass.
        p.pose.rotation.z = angle; p.pose.position.y = .31 * Math.abs(Math.sin(angle));
      } else if (p.mode === 'bask' || p.mode === 'sleep') {
        p.pose.scale.y = .72; p.pose.rotation.z = .12;
      } else if (p.mode === 'nibble' || p.mode === 'roll') {
        p.pose.rotation.x = .1 + Math.sin(time * 9) * .06;
      }
    }
  }
  private release(group: Group) {
    group.removeFromParent();
    group.traverse((o) => { const m = o as Mesh; if (m.isMesh && !o.userData.shared) { m.geometry.dispose(); const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach((mat) => mat.dispose()); } });
  }
  private clear() { for (const p of this.pets.values()) this.release(p.group); this.pets.clear(); this.obstacleKey = ''; this.navigation.reset(); }
}
