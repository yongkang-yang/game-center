// Draws shape and colour items into a Pixi Graphics (centre at 0,0).
import { Graphics } from 'pixi.js';
import { parseShape, Color } from '../sim/shape';

export const COLOR_HEX: Record<Color, number> = {
  u: 0xb3bac4, r: 0xff6b6b, g: 0x74d67a, b: 0x5da8ff, y: 0xffd84a, p: 0xc98bff, c: 0x5fe0dc, w: 0xf6f7f9,
};
const OUTLINE = 0x1c222b;

// Quadrant q covers angles [a0, a1] (screen coords, y down). Signs give the corner direction.
const QUAD = [
  { a0: -Math.PI / 2, a1: 0, sx: 1, sy: -1 },
  { a0: 0, a1: Math.PI / 2, sx: 1, sy: 1 },
  { a0: Math.PI / 2, a1: Math.PI, sx: -1, sy: 1 },
  { a0: Math.PI, a1: Math.PI * 1.5, sx: -1, sy: -1 },
];
const polar = (a: number, r: number) => [Math.cos(a) * r, Math.sin(a) * r];

function quadPath(g: Graphics, t: string, q: number, r: number) {
  const { a0, a1, sx, sy } = QUAD[q];
  switch (t) {
    case 'C':
      g.moveTo(0, 0).arc(0, 0, r, a0, a1).closePath();
      break;
    case 'R': {
      const s = r * 0.86;
      g.poly([0, 0, sx * s, 0, sx * s, sy * s, 0, sy * s]);
      break;
    }
    case 'S': {
      const mid = (a0 + a1) / 2;
      g.poly([0, 0, ...polar(a0, r * 0.42), ...polar(mid, r * 1.08), ...polar(a1, r * 0.42)]);
      break;
    }
    case 'W': {
      g.poly([0, 0, ...polar(a0, r * 0.98), ...polar(a0 + (a1 - a0) * 0.62, r * 0.98), ...polar(a1, r * 0.3)]);
      break;
    }
  }
}

/** Draws an item with outer radius ~R. */
export function drawItem(g: Graphics, item: string, R = 11) {
  if (item[0] === '#') {
    const c = COLOR_HEX[item[1] as Color];
    g.circle(0, 0, R * 0.62).fill(c).stroke({ width: 1.6, color: OUTLINE });
    g.circle(-R * 0.18, -R * 0.2, R * 0.18).fill({ color: 0xffffff, alpha: 0.45 });
    return;
  }
  const layers = parseShape(item);
  layers.forEach((layer, li) => {
    const r = R * (1 - li * 0.24);
    layer.forEach((q, qi) => {
      if (!q) return;
      quadPath(g, q.t, qi, r);
      g.fill(COLOR_HEX[q.c]).stroke({ width: 1.4, color: OUTLINE, join: 'round' });
    });
  });
}
