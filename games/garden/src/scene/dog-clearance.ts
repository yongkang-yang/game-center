import { inPond, type PondShape } from '../home-expansion';
import { alongLink, GARDEN_ISLET_PROPS, linksFor, toWorld, type Island } from '../islands';
import { LANDSCAPE, landscapePosition, sceneryThinned } from '../landscape';
import { hiddenManorScenery, wxz, type Garden } from '../sim';
import { lv3Finished } from '../layout';
import { manorGroundProps } from '../manor-grounds';
import { DOG_MODEL_SCALE } from './dog-motion';

type Point = { x: number; z: number };
type Obstacle = Point & { radius: number };
// Low lawn tufts are ground cover. The large freestanding bush is solid.
const SCENERY = LANDSCAPE.filter(item => item.kind === 'stone' || item.id === 'native-bush');
const CELL = 2;
// Standing and walking clearances cover the paws and the body at prop height.
// A lying dog has its forepaws outstretched and its muzzle and tail at ground level.
const HALF_SPINE = .19 * DOG_MODEL_SCALE;
const LYING_SPINE = .40 * DOG_MODEL_SCALE;
const HALF_WIDTH = .125 * DOG_MODEL_SCALE;

/** Ground-level props the dog can touch, with the same placements as the renderer. */
export function dogScenery(garden: Pick<Garden, 'decor' | 'cleared'> & Partial<Pick<Garden, 'expansion' | 'trees' | 'islands' | 'pet'>>, grown: ReadonlyMap<string, number>,
  islands: Island[], homeLevel: number, pondLevel: PondShape, pondArt: boolean): Obstacle[] {
  const cleared = new Set(garden.cleared), finished = lv3Finished(garden);
  const covered = new Set(garden.expansion ? hiddenManorScenery({ expansion: garden.expansion }) : []);
  const visibleIslands = new Set(islands.map(island => island.id));
  const bridges = linksFor(islands, 'bridge');
  const scenery = SCENERY.flatMap(item => {
    if (!visibleIslands.has(item.island) || (item.minHomeLevel ?? 1) > homeLevel
      || covered.has(item.id) || sceneryThinned(item, homeLevel, finished)) return [];
    // Decorative cliff fragments extend below the walk surface at bridgeheads.
    if (item.id.startsWith('rim-stone:') && bridges.some(link => {
      const { t, d } = alongLink(link, item.x, item.z);
      return t >= -.37 && t <= 1.12 && d < .7;
    })) return [];
    const rim = item.id.startsWith('pond-stone:');
    if (rim ? pondArt && !item.spot : item.island === 'home' && !item.spot && pondLevel !== 1 && inPond(item.x, item.z, pondLevel, .08)) return [];
    const scale = cleared.has(item.id) ? grown.get(item.id) ?? 0 : 1;
    if (!scale) return [];
    const { x, z } = landscapePosition(item, pondLevel, homeLevel);
    const size = item.size * scale;
    if (item.kind !== 'stone') return [{ x, z, radius: size * .49 }];
    // The stone batch uses a central lobe with a smaller offset lobe.
    const angle = (item.seed % 628) / 100;
    return [
      { x, z, radius: size * .95 },
      { x: x + size * (.5 * Math.cos(angle) + .32 * Math.sin(angle)),
        z: z + size * (.32 * Math.cos(angle) - .5 * Math.sin(angle)), radius: size * .48 },
    ];
  });
  for (const decor of garden.decor) {
    const { x, z } = wxz(decor, homeLevel);
    if (decor.kind === 'wheelbarrow') {
      for (const [along, radius] of [[-.64, .30], [0, .49], [.54, .27]]) {
        scenery.push({ x: x + Math.sin(decor.rot) * along, z: z + Math.cos(decor.rot) * along, radius });
      }
    } else if (decor.kind === 'can') {
      scenery.push({ x, z, radius: .33 },
        { x: x + Math.cos(decor.rot) * .43, z: z - Math.sin(decor.rot) * .43, radius: .15 });
    } else {
      const radius = decor.kind === 'bench' || decor.kind === 'swing' || decor.kind === 'arch' ? .68
        : decor.kind === 'windmill' || decor.kind === 'ancient_chest' ? .46 : .34;
      scenery.push({ x, z, radius });
    }
  }
  for (const p of manorGroundProps({ ...garden, trees: garden.trees ?? [] })) {
    if (p.kind === 'fence') {
      const n = Math.ceil(Math.hypot(p.x2 - p.x, p.z2 - p.z) / .1);
      for (let i = 0; i <= n; i++) scenery.push({ x: p.x + (p.x2 - p.x) * i / n, z: p.z + (p.z2 - p.z) * i / n, radius: .06 });
    } else if (p.kind === 'bench') {
      for (const along of [-.34, 0, .34]) scenery.push({ x: p.x + Math.cos(p.rot) * along, z: p.z - Math.sin(p.rot) * along, radius: .2 });
    } else scenery.push({ x: p.x, z: p.z, radius: p.kind === 'tree' ? .3 : .72 });
  }
  for (const island of islands) if (island.theme === 'garden-islet') {
    for (const p of Object.values(GARDEN_ISLET_PROPS)) scenery.push({ ...toWorld(island, p.x, p.z), radius: p.r });
  }
  return scenery;
}

export class DogClearance {
  private cells = new Map<number, Obstacle[]>();
  constructor(obstacles: readonly Obstacle[], private pondLevel: PondShape, private pondArt: boolean) {
    for (const obstacle of obstacles) {
      const { x, z, radius } = obstacle;
      for (let i = Math.floor((x - radius) / CELL); i <= Math.floor((x + radius) / CELL); i++) {
        for (let j = Math.floor((z - radius) / CELL); j <= Math.floor((z + radius) / CELL); j++) {
          const key = this.key(i, j), bin = this.cells.get(key);
          if (bin) bin.push(obstacle);
          else this.cells.set(key, [obstacle]);
        }
      }
    }
  }

  private key(x: number, z: number) { return x * 4096 + z; }

  private clear(ax: number, az: number, bx: number, bz: number, radius: number) {
    const dx = bx - ax, dz = bz - az, lengthSquared = dx * dx + dz * dz;
    for (let i = Math.floor((Math.min(ax, bx) - radius) / CELL); i <= Math.floor((Math.max(ax, bx) + radius) / CELL); i++) {
      for (let j = Math.floor((Math.min(az, bz) - radius) / CELL); j <= Math.floor((Math.max(az, bz) + radius) / CELL); j++) {
        for (const obstacle of this.cells.get(this.key(i, j)) ?? []) {
          const x = obstacle.x - ax, z = obstacle.z - az;
          const t = lengthSquared ? Math.max(0, Math.min(1, (x * dx + z * dz) / lengthSquared)) : 0;
          if ((x - dx * t) ** 2 + (z - dz * t) ** 2 < (radius + obstacle.radius) ** 2) return false;
        }
      }
    }
    // The cattails are inside the basin. Expanded pond art also covers part of the bank.
    // This box holds every contour, including the full Lv3 basin and its bank.
    if (Math.max(ax, bx) + radius < -10.6 || Math.min(ax, bx) - radius > .5 ||
        Math.max(az, bz) + radius < .9 || Math.min(az, bz) - radius > 10.4) return true;
    const steps = Math.max(1, Math.ceil(Math.sqrt(lengthSquared) / .06));
    for (let k = 0; k <= steps; k++) {
      if (inPond(ax + dx * k / steps, az + dz * k / steps, this.pondLevel, radius + (this.pondArt ? .26 : .02))) return false;
    }
    return true;
  }

  center(point: Point, size: number) {
    return this.clear(point.x, point.z, point.x, point.z, HALF_WIDTH * size);
  }

  path(a: Point, b: Point, size: number) {
    if (a.x === b.x && a.z === b.z) return this.center(a, size);
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const x = Math.sin(heading) * HALF_SPINE * size, z = Math.cos(heading) * HALF_SPINE * size;
    return this.clear(a.x - x, a.z - z, b.x + x, b.z + z, HALF_WIDTH * size);
  }

  pose(point: Point, heading: number, size: number, next = point, lying = false) {
    const spine = (lying ? LYING_SPINE : HALF_SPINE) * size;
    const x = Math.sin(heading) * spine, z = Math.cos(heading) * spine;
    const mx = (point.x + next.x) / 2, mz = (point.z + next.z) / 2;
    const travel = Math.hypot(next.x - point.x, next.z - point.z);
    return this.clear(mx - x, mz - z, mx + x, mz + z, HALF_WIDTH * size + travel / 2);
  }

  turn(point: Point, heading: number, delta: number, size: number, lying = false) {
    const samples = Math.max(1, Math.ceil(Math.abs(delta) / .12));
    for (let step = 1; step <= samples; step++) {
      if (!this.pose(point, heading + delta * step / samples, size, point, lying)) return false;
    }
    return true;
  }
}
