export type FactoryPoint = readonly [number, number];
// Branches meet on open ground, reaching each entrance without crossing another workshop.
export const WALKS: readonly (readonly FactoryPoint[])[] = [
  [[-.8, 1.8], [-2.6, 2.6], [-4.5, 2.6]],
  [[-.8, 1.8], [-.8, .1], [-1.55, -1.15]],
  [[-.8, .1], [-.55, -.7], [2, -.8]],
  [[-.8, 1.8], [.4, 3.3], [2.6, 3.15]],
];
export const WORKSHOP_WALKS: readonly (readonly FactoryPoint[])[] = [
  [[-1.55, -1.15], [-.65, -2.8], [-.85, -3.55], [-2.7, -3.45], [-4.20, -3.04]],
  [[2.6, 3.15], [3.08, 4.78], [4.1, 5.05], [4.95, 4.85]],
];
