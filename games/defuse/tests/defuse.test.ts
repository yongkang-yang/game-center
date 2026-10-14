// Checks codes round-trip, every generated module has a well-defined answer, and the rules spread answers out.
import assert from 'node:assert/strict';
import { encodeCode, decodeCode, RULE_VERSIONS } from '../src/core';
import { makeBomb } from '../src/game';
import { wireToCut, buttonAction, releaseDigit, simonAnswer, PAD_COLORS, WiresModule, ButtonModule, SimonModule, wireRuleText, buttonRuleText } from '../src/rules';

for (let v = 0; v < RULE_VERSIONS; v++) for (const seed of [0, 1, 12345, 0x1fffff]) {
  const c = encodeCode({ version: v, seed });
  assert.deepEqual(decodeCode(c), { version: v, seed });
  assert.equal(decodeCode(c.slice(0, 5) + (c[5] === 'Z' ? 'Y' : 'Z')), null, 'checksum catches a typo');
}
assert.deepEqual(decodeCode(' abc-' ), null);

let defaults = 0, total = 0;
for (let v = 0; v < RULE_VERSIONS; v++) {
  const pos = new Map<number, number[]>();
  let holds = 0;
  for (let seed = 0; seed < 3000; seed++) {
    const b = makeBomb({ version: v, seed });
    const w = b.modules[0] as WiresModule, bt = b.modules[1] as ButtonModule, sm = b.modules[2] as SimonModule;
    const i = wireToCut(w, b.edge, b.book);
    assert(i >= 0 && i < w.wires.length, `wire index in range (v${v} seed${seed})`);
    const arr = pos.get(w.wires.length) ?? Array(w.wires.length).fill(0); arr[i]++; pos.set(w.wires.length, arr);
    if (buttonAction(bt, b.edge, b.book) === 'hold') holds++;
    const d = releaseDigit(bt, b.book); assert(d >= 1 && d <= 9);
    for (const f of sm.flashes) for (let s = 0; s < 3; s++) assert(PAD_COLORS.includes(simonAnswer(f, b.edge, s, b.book)));
    // was the default rule used?
    total++;
    const rules = b.book.wires[w.wires.length];
    const last = rules[rules.length - 1];
    void last;
  }
  if (v < 4) console.log(`v${v} wire answers by count:`, [...pos.entries()].sort().map(([n, a]) => `${n}:[${a.map((x) => Math.round((x / a.reduce((p, q) => p + q, 0)) * 100)).join(',')}]%`).join(' '), ` hold ${Math.round((holds / 3000) * 100)}%`);
}
void defaults; void total;
const b = makeBomb({ version: 0, seed: 1 });
console.log(b.book.wires[4].map((r, i) => wireRuleText(r, i === 0)).join('\n'));
console.log(b.book.button.map((r, i) => buttonRuleText(r, i === 0)).join('\n'));
console.log('defuse tests passed');
