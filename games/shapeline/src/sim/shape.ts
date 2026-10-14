// Shapes: up to 4 layers, each layer has 4 quadrants in clockwise order:
// 0 = top-right, 1 = bottom-right, 2 = bottom-left, 3 = top-left.
// Key format: each quadrant is two chars (type + colour) or "--"; layers joined by ":".
// Example: "CuCu----" is an uncoloured right half circle.

export type QuadType = 'C' | 'R' | 'S' | 'W'; // circle, rect, star, windmill
export type Color = 'u' | 'r' | 'g' | 'b' | 'y' | 'p' | 'c' | 'w';
export type Quad = { t: QuadType; c: Color } | null;
export type Layer = [Quad, Quad, Quad, Quad];
export type Shape = Layer[];

export const MAX_LAYERS = 4;

export const COLOR_NAMES: Record<Color, string> = {
  u: '无色', r: '红', g: '绿', b: '蓝', y: '黄', p: '紫', c: '青', w: '白',
};
export const TYPE_NAMES: Record<QuadType, string> = { C: '圆', R: '方', S: '星', W: '风车' };

export function parseShape(key: string): Shape {
  return key.split(':').map((l) => {
    const q: Quad[] = [];
    for (let i = 0; i < 4; i++) {
      const t = l[i * 2], c = l[i * 2 + 1];
      q.push(t === '-' ? null : { t: t as QuadType, c: c as Color });
    }
    return q as Layer;
  });
}

export function shapeKey(s: Shape): string {
  return s.map((l) => l.map((q) => (q ? q.t + q.c : '--')).join('')).join(':');
}

const layerEmpty = (l: Layer) => l.every((q) => q === null);

function normalize(s: Shape): Shape | null {
  const out = s.filter((l) => !layerEmpty(l));
  return out.length ? out : null;
}

const clone = (s: Shape): Shape => s.map((l) => l.map((q) => (q ? { ...q } : null)) as Layer);

/** Cut vertically. Returns [west half (quadrants 2,3), east half (quadrants 0,1)]; either may be null. */
export function cutHalf(s: Shape): [Shape | null, Shape | null] {
  const west = clone(s).map((l) => [null, null, l[2], l[3]] as Layer);
  const east = clone(s).map((l) => [l[0], l[1], null, null] as Layer);
  return [normalize(west), normalize(east)];
}

/** Rotate 90° clockwise: the quadrant at i moves to i+1. */
export function rotateCW(s: Shape): Shape {
  return clone(s).map((l) => [l[3], l[0], l[1], l[2]] as Layer);
}

/** Rotate 90° counter-clockwise. */
export function rotateCCW(s: Shape): Shape {
  return clone(s).map((l) => [l[1], l[2], l[3], l[0]] as Layer);
}

/** Rotate 180°. */
export function rotate180(s: Shape): Shape {
  return clone(s).map((l) => [l[2], l[3], l[0], l[1]] as Layer);
}

/** Cut into four quarters. Returns the quarter at quadrant 0..3 (TR, BR, BL, TL); any may be null. */
export function cutQuad(s: Shape): (Shape | null)[] {
  return [0, 1, 2, 3].map((k) => normalize(clone(s).map((l) => l.map((q, i) => (i === k ? q : null)) as Layer)));
}

// Colour mixing works on sets of primaries: r, g, b; y = r+g, p = r+b, c = g+b, w = all three.
const PRIMARIES: Record<string, number> = { r: 1, g: 2, b: 4, y: 3, p: 5, c: 6, w: 7 };
const FROM_BITS: Record<number, Color> = { 1: 'r', 2: 'g', 4: 'b', 3: 'y', 5: 'p', 6: 'c', 7: 'w' };
export function mixColors(a: Color, b: Color): Color {
  return FROM_BITS[(PRIMARIES[a] ?? 0) | (PRIMARIES[b] ?? 0)] ?? 'u';
}

const overlaps = (a: Layer, b: Layer) => a.some((q, i) => q !== null && b[i] !== null);

/** Put `top` on `bottom`. The lowest layer of `top` merges into bottom's highest layer when they don't overlap. */
export function stack(bottom: Shape, top: Shape): Shape {
  const out = clone(bottom);
  const t = clone(top);
  const highest = out[out.length - 1];
  if (!overlaps(highest, t[0])) {
    out[out.length - 1] = highest.map((q, i) => q ?? t[0][i]) as Layer;
    t.shift();
  }
  for (const l of t) out.push(l);
  return out.slice(0, MAX_LAYERS);
}

/** Paint every quadrant of every layer. */
export function paint(s: Shape, c: Color): Shape {
  return clone(s).map((l) => l.map((q) => (q ? { t: q.t, c } : null)) as Layer);
}

export function describeShape(key: string): string {
  const s = parseShape(key);
  const parts = s.map((l, li) => {
    const qs = l.filter(Boolean) as { t: QuadType; c: Color }[];
    const types = [...new Set(qs.map((q) => TYPE_NAMES[q.t]))].join('/');
    const colors = [...new Set(qs.map((q) => COLOR_NAMES[q.c]))].join('/');
    return (s.length > 1 ? `第${li + 1}层 ` : '') + `${colors}${types}（${qs.length}/4）`;
  });
  return parts.join('，');
}
