// Live demos for the info panel: a tiny factory running the real simulation, drawn by a second Renderer.
// Each building gets one or more small scenes (sources -> the building -> belts -> trash) so the panel
// shows exactly how the machine behaves, including which port sends out what.
import { Renderer, T } from './render/renderer';
import { Factory, newFactory, place, step, Building, DEFS, cellIdx } from './sim/factory';

type Part = [Building, number, number, number, string?]; // type, x, y, rot, ore under an extractor
export interface Scene { label: string; w: number; h: number; parts: Part[] }

const N = 0, E = 1, S = 2;
const ext = (x: number, y: number, ore: string, rot = E): Part => ['extractor', x, y, rot, ore];
const run = (x0: number, x1: number, y: number, rot = E): Part[] => {
  const out: Part[] = [];
  for (let x = x0; x <= x1; x++) out.push(['belt', x, y, rot]);
  return out;
};
const col = (x: number, y0: number, y1: number, rot = S): Part[] => {
  const out: Part[] = [];
  for (let y = y0; y <= y1; y++) out.push(['belt', x, y, rot]);
  return out;
};
const tail = (x0: number, x1: number, y: number): Part[] => [...run(x0, x1 - 1, y), ['trash', x1, y, E]];
/** Source -> one belt -> machine at (2,0) facing east -> each output row runs to a trash can. */
const machine = (type: Building, inputs: string[], rows: number[]): Scene['parts'] => [
  ...inputs.flatMap((ore, k) => [ext(0, k, ore), ['belt', 1, k, E] as Part]),
  [type, 2, 0, E],
  ...rows.flatMap((y) => tail(3, 7, y)),
];
const rotScene = (type: Building): Scene[] => [{ label: '', w: 8, h: 1, parts: [ext(0, 0, 'CuRu----'), ...run(1, 1, 0), [type, 2, 0, E], ...tail(3, 7, 0)] }];

const tunnelOk: Scene = {
  label: '从别的线下面穿过', w: 9, h: 4,
  parts: [
    ext(0, 1, 'CuCuCuCu'), ['belt', 1, 1, E], ['tunnelIn', 2, 1, E], ['tunnelOut', 6, 1, E], ...tail(7, 8, 1),
    ext(4, 0, '#r', S), ...col(4, 1, 2), ['trash', 4, 3, S],
  ],
};
const tunnelSideways: Scene = {
  label: '错误：方向不对', w: 8, h: 3,
  parts: [ext(2, 0, 'CuCuCuCu', S), ['belt', 2, 1, S], ['tunnelIn', 2, 2, E], ['tunnelOut', 5, 2, E], ...tail(6, 7, 2)],
};
const tunnelNoExit: Scene = {
  label: '错误：只有入口', w: 7, h: 1,
  parts: [ext(0, 0, 'CuCuCuCu'), ...run(1, 1, 0), ['tunnelIn', 2, 0, E]],
};

export const DEMOS: Partial<Record<Building, Scene[]>> = {
  belt: [{
    label: '', w: 9, h: 3,
    parts: [
      ext(0, 0, 'CuCuCuCu'), ...run(1, 3, 0), ...col(4, 0, 1), ...run(4, 7, 2), ['trash', 8, 2, E],
      ext(2, 2, 'RuRuRuRu'), ['belt', 3, 2, E],
    ],
  }],
  extractor: [{
    label: '', w: 7, h: 2,
    parts: [ext(0, 0, 'CuCuCuCu'), ...tail(1, 6, 0), ext(0, 1, '#b'), ...tail(1, 6, 1)],
  }],
  cutter: [{ label: '', w: 8, h: 2, parts: machine('cutter', ['CuRuCuRu'], [0, 1]) }],
  cutterQuad: [{ label: '', w: 8, h: 4, parts: machine('cutterQuad', ['CuRuSuWu'], [0, 1, 2, 3]) }],
  rotator: rotScene('rotator'),
  rotatorCCW: rotScene('rotatorCCW'),
  rotator180: rotScene('rotator180'),
  stacker: [{ label: '', w: 8, h: 2, parts: machine('stacker', ['RuRuRuRu', 'CrCrCrCr'], [0]) }],
  painter: [{ label: '', w: 8, h: 2, parts: machine('painter', ['CuCuCuCu', '#r'], [0]) }],
  painterDouble: [{ label: '', w: 8, h: 3, parts: machine('painterDouble', ['CuCuCuCu', 'RuRuRuRu', '#g'], [0, 1]) }],
  mixer: [{ label: '', w: 8, h: 2, parts: machine('mixer', ['#r', '#b'], [0]) }],
  balancer: [
    { label: '分流', w: 8, h: 2, parts: [ext(0, 0, 'CuCuCuCu'), ['belt', 1, 0, E], ['balancer', 2, 0, E], ...tail(3, 7, 0), ...tail(3, 7, 1)] },
    { label: '合流', w: 8, h: 2, parts: [ext(0, 0, 'CuCuCuCu'), ['belt', 1, 0, E], ext(0, 1, 'RuRuRuRu'), ['belt', 1, 1, E], ['balancer', 2, 0, E], ...tail(3, 7, 0)] },
  ],
  tunnelIn: [tunnelOk, tunnelSideways, tunnelNoExit],
  tunnelOut: [tunnelOk, tunnelSideways, tunnelNoExit],
  trash: [{ label: '', w: 6, h: 1, parts: [ext(0, 0, 'SuSuSuSu'), ...tail(1, 5, 0)] }],
};
void N;

const OX = 4, OY = 4; // where scenes sit inside the demo map
const STEP = 1 / 60;

function build(scene: Scene): Factory {
  const f = newFactory(1);
  f.resources.fill(null);
  f.entities.clear();
  f.grid.fill(-1);
  f.unlocked = new Set(Object.keys(DEFS) as Building[]);
  for (const [type, x, y, rot, ore] of scene.parts) {
    if (ore) f.resources[cellIdx(OX + x, OY + y)] = ore;
    place(f, type, OX + x, OY + y, rot);
  }
  for (let k = 0; k < 240; k++) step(f, STEP); // warm up so belts are already moving when shown
  return f;
}

export class Demo {
  private r = new Renderer();
  private f: Factory | null = null;
  private acc = 0;
  private ready: Promise<void>;
  constructor(private el: HTMLElement) {
    this.ready = this.r.init(el).then(() => {
      this.r.app.ticker.add((t) => {
        if (!this.f) return;
        this.acc += Math.min(t.deltaMS / 1000, 0.25);
        let n = 0;
        while (this.acc >= STEP && n < 8) { step(this.f, STEP); this.acc -= STEP; n++; }
        if (n === 8) this.acc = 0;
        this.r.drawItems();
      });
    });
  }

  async show(scene: Scene | null) {
    await this.ready;
    if (!scene) { this.f = null; this.r.app.ticker.stop(); return; }
    this.f = build(scene);
    this.r.setFactory(this.f);
    const W = this.r.app.screen.width, H = this.r.app.screen.height;
    const s = Math.min((W - 12) / (scene.w * T), (H - 12) / (scene.h * T), 1.1);
    this.r.camera.scale.set(s);
    this.r.camera.position.set((W - scene.w * T * s) / 2 - OX * T * s, (H - scene.h * T * s) / 2 - OY * T * s);
    this.r.redrawStatic();
    this.r.drawItems();
    this.r.app.ticker.start();
  }
}
