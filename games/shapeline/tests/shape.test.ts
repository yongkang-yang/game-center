import assert from 'node:assert/strict';
import { parseShape, shapeKey, cutHalf, rotateCW, stack, paint } from '../src/sim/shape';

const k = (s: ReturnType<typeof parseShape> | null) => (s ? shapeKey(s) : null);
const P = parseShape;

assert.equal(shapeKey(P('CuCuCuCu')), 'CuCuCuCu');
assert.equal(shapeKey(P('CuCu----:RrRrRrRr')), 'CuCu----:RrRrRrRr');

// cut
const [w, e] = cutHalf(P('CuCuCuCu'));
assert.equal(k(w), '----CuCu');
assert.equal(k(e), 'CuCu----');
const [w2, e2] = cutHalf(P('CuCu----'));
assert.equal(w2, null);
assert.equal(k(e2), 'CuCu----');

// rotate: west half -> top half
assert.equal(k(rotateCW(P('----CuCu'))), 'Cu----Cu');
assert.equal(k(rotateCW(rotateCW(rotateCW(rotateCW(P('CrRgSbWu')))))), 'CrRgSbWu');

// stack: non-overlapping halves merge into one layer
assert.equal(k(stack(P('CuCu----'), P('----RuRu'))), 'CuCuRuRu');
// overlapping shapes form a second layer
assert.equal(k(stack(P('RbRbRbRb'), P('CrCrCrCr'))), 'RbRbRbRb:CrCrCrCr');
// max 4 layers
assert.equal(stack(P('Cu--------:Cu------:Cu------'.replace('Cu--------', 'Cu------')), P('Cu------:Cu------')).length, 4);

// paint
assert.equal(k(paint(P('CuCu----:RuRuRuRu'), 'r')), 'CrCr----:RrRrRrRr');

console.log('shape tests passed');

// --- P1 operations ---
import { rotateCCW, rotate180, cutQuad, mixColors } from '../src/sim/shape';
assert.equal(k(rotateCCW(P('Cu----Cu'))), '----CuCu');
assert.equal(k(rotate180(P('CuCu----'))), '----CuCu');
assert.equal(k(rotateCCW(rotateCW(P('CrRgSbWu')))), 'CrRgSbWu');
assert.deepEqual(cutQuad(P('CrRgSbWu')).map(k), ['Cr------', '--Rg----', '----Sb--', '------Wu']);
assert.deepEqual(cutQuad(P('CuCu----')).map(k), ['Cu------', '--Cu----', null, null]);
assert.equal(mixColors('r', 'g'), 'y');
assert.equal(mixColors('r', 'b'), 'p');
assert.equal(mixColors('g', 'b'), 'c');
assert.equal(mixColors('y', 'b'), 'w');
assert.equal(mixColors('r', 'r'), 'r');
console.log('P1 shape tests passed');
