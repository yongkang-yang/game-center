// The golden retriever's skeleton and every body clip, authored as poses.
//
// A pose says where the trunk is and where each paw stands; two-bone IK then finds the shoulder, elbow, hip,
// stifle and hock angles, so a planted paw stays exactly where it is while the body moves over it.
//   root [x, y, z] (metres from standing), pitch (+ nose down), yaw, roll
//   sh / hip [y, z]   instead of root and pitch: put the shoulder / hip joints at these heights and depths
//   chest, rump, neck, head [pitch, yaw, roll]; tail, tip [pitch (+ up), yaw]; jaw (+ open)
//   feet {FL, FR, HL, HR}: { x, y, z } offset of the ball of the paw, pitch (+ heel up), meta (− lays the hock down),
//   or { free: [leg, shin, knee, paw] } joint angles for a paw that is off the ground.
// Used by rig-golden.mjs. Model space: y up, +z forward, −x is the dog's "L" side.

export const PIVOT = {
  body: [0, .36, 0], chest: [0, .40, .04], rump: [0, .40, -.06], neck: [0, .47, .15], head: [0, .575, .205],
  jaw: [0, .56, .36], earL: [-.1, .66, .2], earR: [.1, .66, .2], socket: [0, .55, .42],
  tail: [0, .385, -.275], tip: [0, .30, -.40],
};
const FRONT = { leg: [.33, .17], shin: [.205, .152], paw: [.075, .187] };            // shoulder, elbow, wrist
const HIND = { leg: [.34, -.17], shin: [.215, -.135], knee: [.115, -.242], paw: [.042, -.222] };   // hip, stifle, hock, toes
const BALL = { F: [0, .225], H: [0, -.188] };
export const SIDE = { FL: -.066, FR: .066, HL: -.07, HR: .07 };
export const FEET = ['FL', 'FR', 'HL', 'HR'];
for (const f of FEET) for (const [part, [y, z]] of Object.entries(f[0] === 'F' ? FRONT : HIND)) PIVOT[part + f] = [SIDE[f], y, z];
export const PARENT = { body: null, chest: 'body', rump: 'body', neck: 'chest', head: 'neck', jaw: 'head', earL: 'head', earR: 'head', socket: 'head', tail: 'rump', tip: 'tail' };
for (const f of FEET) Object.assign(PARENT, f[0] === 'F' ? { [`leg${f}`]: 'chest', [`shin${f}`]: `leg${f}`, [`paw${f}`]: `shin${f}` }
  : { [`leg${f}`]: 'rump', [`shin${f}`]: `leg${f}`, [`knee${f}`]: `shin${f}`, [`paw${f}`]: `knee${f}` });
export const JOINTS = Object.keys(PARENT).filter(k => k !== 'socket');

// ---------- maths ----------
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
const qx = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], qy = a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], qz = a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const turn = ([p = 0, y = 0, r = 0] = []) => qmul(qy(y), qmul(qx(p), qz(r)));
export const rotate = (q, v) => qmul(qmul(q, [...v, 0]), qinv(q)).slice(0, 3);
const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rotYZ = ([y, z], a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
/** Angle about x that turns "straight down" onto (y, z). */
const ang = (y, z) => Math.atan2(-z, -y);

/** The trunk's joints in the world, from a pose with root and pitch. */
function trunk(p) {
  const q = { body: turn([p.pitch, p.yaw, p.roll]) }, at = { body: add(PIVOT.body, p.root ?? [0, 0, 0]) };
  for (const k of ['chest', 'rump']) { q[k] = qmul(q.body, turn(p[k])); at[k] = add(at.body, rotate(q.body, sub(PIVOT[k], PIVOT.body))); }
  const end = (k, leg) => add(at[k], rotate(q[k], sub([0, ...leg], PIVOT[k])));
  return { q, at, sh: end('chest', FRONT.leg), hip: end('rump', HIND.leg) };
}
/** Turns sh / hip into root and pitch, so poses can be mixed. */
export function settle(pose) {
  const { sh, hip, ...p } = { root: [0, 0, 0], pitch: 0, ...pose };
  if (!sh && !hip) return p;
  p.root = [...p.root];
  for (let i = 0; i < 24; i++) {
    const t = trunk(p);
    if (sh && hip) p.pitch += Math.atan2(t.sh[1] - t.hip[1], t.sh[2] - t.hip[2]) - Math.atan2(sh[0] - hip[0], sh[1] - hip[1]);
    const now = trunk(p), want = sh ?? hip, got = sh ? now.sh : now.hip;
    p.root[1] += want[0] - got[1]; p.root[2] += want[1] - got[2];
  }
  return p;
}

export let worstReach = { gap: 0, clip: '' };
let solving = '';
/** Local joint rotations (and the body's position) for one pose. */
export function solve(p) {
  const { q, at } = trunk(p);
  const out = { bodyAt: at.body, neckAt: p.neckAt ?? 0, q: { body: q.body, chest: turn(p.chest), rump: turn(p.rump), neck: turn(p.neck), head: turn(p.head),
    jaw: qx(p.jaw ?? 0), earL: qx(p.ears ?? 0), earR: qx(p.ears ?? 0), tail: turn([p.tail?.[0], p.tail?.[1]]), tip: turn([p.tip?.[0], p.tip?.[1]]) } };
  for (const f of FEET) {
    const front = f[0] === 'F', rest = front ? FRONT : HIND, foot = p.feet?.[f] ?? {}, set = (k, r) => { out.q[k + f] = r; };
    if (foot.free) { const [a = 0, b = 0, c = 0, d = 0, side = 0] = foot.free; set('leg', qmul(qz(side), qx(a))); set('shin', qx(b)); if (!front) set('knee', qx(c)); set('paw', qx(d)); continue; }
    const pq = q[front ? 'chest' : 'rump'], pa = at[front ? 'chest' : 'rump'], yaw = qy(foot.yaw ?? 0);
    // A tilted paw stands on its toes or its heel, never inside the ground.
    const tilt = Math.sin(foot.pitch ?? 0), up = Math.max(tilt * (front ? .038 : .024), -tilt * .042);
    const ball = [SIDE[f] + (foot.x ?? 0), (foot.y ?? 0) + up, (front ? BALL.F : BALL.H)[1] + (foot.z ?? 0)];
    const swing = (a, b, r) => { const [y, z] = rotYZ([a[0] - b[0], a[1] - b[1]], r); return rotate(yaw, [0, y, z]); };
    let end = add(ball, swing(rest.paw, front ? BALL.F : BALL.H, foot.pitch ?? 0));
    const lean = (foot.pitch ?? 0) + (foot.meta ?? 0);
    if (!front) end = add(end, swing(rest.knee, rest.paw, lean));
    const v = rotate(qinv(pq), sub(sub(end, pa), rotate(pq, sub([SIDE[f], ...rest.leg], PIVOT[front ? 'chest' : 'rump']))));
    const side = Math.atan2(v[0], Math.max(.05, -v[1])), y = -Math.hypot(v[0], v[1]), z = v[2];
    const last = front ? rest.paw : rest.knee, u1 = [rest.shin[0] - rest.leg[0], rest.shin[1] - rest.leg[1]], u2 = [last[0] - rest.shin[0], last[1] - rest.shin[1]];
    const L1 = Math.hypot(...u1), L2 = Math.hypot(...u2), want = Math.hypot(y, z), d = clamp(want, Math.abs(L1 - L2) + .035, (L1 + L2) * .9995);
    if (Math.abs(want - d) > worstReach.gap) worstReach = { gap: Math.abs(want - d), clip: `${solving} ${f}` };
    const open = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), base = ang(y, z), a1 = front ? base + open : base - open;
    const joint = [-Math.cos(a1) * L1, -Math.sin(a1) * L1], a2 = ang(y * d / want - joint[0], z * d / want - joint[1]);
    const legR = a1 - ang(...u1), shinR = a2 - ang(...u2);
    const legQ = qmul(qz(side), qx(legR)), shinQ = qx(shinR - legR);
    set('leg', legQ); set('shin', shinQ);
    let world = qmul(qmul(pq, legQ), shinQ);
    if (!front) { const k = qmul(qinv(world), qmul(yaw, qx(lean))); set('knee', k); world = qmul(world, k); }
    set('paw', qmul(qinv(world), qmul(yaw, qx(foot.pitch ?? 0))));
  }
  return out;
}

// ---------- mixing ----------
const mix = (a, b, f) => {
  if (typeof a === 'number' || typeof b === 'number') return (a ?? 0) + ((b ?? 0) - (a ?? 0)) * f;
  if (Array.isArray(a) || Array.isArray(b)) return Array.from({ length: Math.max(a?.length ?? 0, b?.length ?? 0) }, (_, i) => mix(a?.[i] ?? 0, b?.[i] ?? 0, f));
  if (a || b) return Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].map(k => [k, mix(a?.[k], b?.[k], f)]));
};
/** Head, ears and tail follow the trunk a moment later; a paw that changes place is lifted there. */
const LAG = { neck: .04, head: .07, jaw: .05, ears: .1, tail: .09, tip: .16 };
const seq = (keys, { lag = 1, step = .03, end = keys.at(-1)[0] } = {}) => {
  const ks = keys.map(([t, p]) => [t, settle(p)]);
  const at = t => { let i = 0; while (i < ks.length - 2 && ks[i + 1][0] <= t) i++; const [a, p] = ks[i], [b, q] = ks[i + 1]; return [p, q, clamp((t - a) / (b - a), 0, 1)]; };
  return t => {
    const [p, q, f] = at(t), out = mix(p, q, smooth(f));
    for (const [k, by] of Object.entries(LAG)) { const late = Math.max(0, t - by * lag * smooth((end - t) / .25)), [a, b, g] = at(late); out[k] = mix(a[k], b[k], smooth(g)); }
    for (const foot of FEET) {
      const a = p.feet?.[foot] ?? {}, b = q.feet?.[foot] ?? {}, far = Math.hypot((b.x ?? 0) - (a.x ?? 0), (b.z ?? 0) - (a.z ?? 0));
      if (far > .012 && !(a.y > .02) && !(b.y > .02)) { const lift = Math.sin(Math.PI * smooth(f)) * Math.min(step, far * .5); out.feet[foot] = { ...out.feet[foot], y: (out.feet[foot].y ?? 0) + lift }; }
    }
    return out;
  };
};
const over = (pose, extra) => { const p = settle(pose), out = { ...p }; for (const [k, v] of Object.entries(extra)) out[k] = k === 'ground' ? v : k === 'feet' ? Object.fromEntries(FEET.map(f => [f, mixAdd(p.feet?.[f], v[f])])) : mixAdd(p[k], v); return out; };
const mixAdd = (a, b) => b === undefined ? a : a === undefined ? b : typeof a === 'number' ? a + b : Array.isArray(a) ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0)) : { ...a, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, mixAdd(a[k], v)])) };
const both = (f, h) => ({ FL: { ...f }, FR: { ...f }, HL: { ...h, x: -(h.x ?? 0), yaw: -(h.yaw ?? 0) }, HR: { ...h, x: h.x ?? 0, yaw: h.yaw ?? 0 } });
const wave = (t, period, shift = 0) => Math.sin((t / period + shift) * TAU);
const bump = (t, a, b) => { const f = clamp((t - a) / (b - a), 0, 1); return Math.sin(Math.PI * f) ** 2; };

// ---------- the postures ----------
const STAND = { root: [0, -.004, 0], feet: both({}, {}) };
const SIT = { sh: [.318, .142], hip: [.142, -.112], chest: [.16], rump: [-.32], neck: [.30], head: [.24], tail: [1.12, .16], tip: [.12, .22],
  feet: both({ z: -.012 }, { x: .026, z: .185, meta: -1.2, yaw: .3 }) };
const LIE = { sh: [.152, .135], hip: [.114, -.19], chest: [-.06], rump: [-.04], neck: [.10], head: [.02], tail: [.42, .22], tip: [.0, .2],
  feet: both({ z: .085, pitch: -.42 }, { x: .03, z: .13, meta: -1.22, yaw: .22 }) };
/** Asleep: tipped onto one hip with both hind legs to that side, the chin down on the forepaws. */
const SLEEP = { sh: [.147, .105], hip: [.112, -.20], chest: [.30, .06], rump: [-.06, -.24, .26], neck: [1.62, .05], neckAt: -.10, head: [-1.80, .10, .12], tail: [.36, .62], tip: [0, .60], ears: .05, jaw: -.05,
  feet: { FL: { z: .075, x: -.012, pitch: -.10 }, FR: { z: .055, x: .010, pitch: -.10 }, HL: { x: -.015, z: .14, meta: -1.22, yaw: .1 }, HR: { x: .055, z: .12, meta: -1.22, yaw: .42 } } };
const SAD = { ...LIE, sh: [.157, .13], chest: [.18], neck: [1.26, .05], neckAt: -.05, head: [-1.16, .06, .05], ears: .10, tail: [.40, -.12], tip: [.04, -.14] };
const BOW = { sh: [.205, .115], hip: [.352, -.185], chest: [-.12], rump: [.10], neck: [-.22], head: [-.10], jaw: .14, ears: -.05, tail: [.75], tip: [.35], feet: both({ z: .10, pitch: -.35 }, { z: -.012 }) };
const SNIFF = { sh: [.222, .165], hip: [.328, -.165], chest: [.36], rump: [.03], neck: [1.30], neckAt: -.035, head: [-.62], jaw: -.04, ears: -.05, tail: [.24], tip: [.18],
  feet: { FL: { y: .006, z: .055 }, FR: { y: .006, z: -.03 }, HL: { z: .0 }, HR: { z: -.04 } } };
const EAT = { sh: [.236, .160], hip: [.332, -.170], chest: [.34], rump: [.03], neck: [1.22], neckAt: -.03, head: [-.50], ears: -.04, tail: [.20], tip: [.14],
  feet: { FL: { y: .006, z: .035, x: -.014 }, FR: { y: .006, z: .02, x: .014 }, HL: {}, HR: { z: -.03 } } };

// ---------- gaits ----------
/** One paw through a stride: on the ground it slides back at exactly the speed the dog travels; in the air it folds and reaches. */
function paw(phase, duty, sweep, { lift, fold, centre = 0, push = .5, meta = 0 }) {
  phase -= Math.floor(phase);
  if (phase < duty) {
    const f = phase / duty, off = smooth((f - .72) / .28);
    return { z: centre + sweep * (.5 - f), pitch: push * off, meta: meta * off * -.2 };
  }
  const f = (phase - duty) / (1 - duty), m = -sweep * (1 - duty) / duty * .62, f2 = f * f, f3 = f2 * f;   // leaves and lands at ground speed
  const z = -.5 * sweep * (2 * f3 - 3 * f2 + 1) + m * (f3 - 2 * f2 + f) + .5 * sweep * (3 * f2 - 2 * f3) + m * (f3 - f2);
  const up = Math.sin(Math.PI * f ** .86) ** 1.2;
  return { z: centre + z, y: lift * up, pitch: push * (1 - smooth(f / .3)) + fold * bump(f, 0, .8) - .10 * bump(f, .7, 1.0), meta: meta * bump(f, .05, .85) };
}
export const GAIT = { walk: { duration: 1, speed: .42, duty: .63 }, run: { duration: .5, speed: 1.5, duty: .29 } };
const walk = carry => t => {
  const { duration, speed, duty } = GAIT.walk, p = t / duration, sweep = speed * duration * duty, c = (k, s = 0) => Math.sin((p * k + s) * TAU);
  const front = { lift: .05, fold: .95, centre: -.028, push: .42 }, hind = { lift: .034, fold: .35, centre: -.012, push: .34, meta: .38 };
  return { root: [c(1, .02) * .007, -.016 + c(2, .1) * .005, 0], pitch: c(2, .3) * .010, roll: c(1, .05) * .022, yaw: 0,
    chest: [0, c(1, .30) * .050, c(1, .5) * .022], rump: [0, c(1, .80) * .075, c(1, .05) * .040],
    neck: [(carry ? -.02 : .10) + c(2, .34) * .040, -c(1, .30) * .035], head: [(carry ? -.10 : -.05) - c(2, .28) * .030, -c(1, .30) * .015, c(1, .5) * .012],
    jaw: carry ? .06 : .02 + c(2) * .015, ears: c(2, .1) * .05, tail: [.16 + c(2, .2) * .03, c(1, .55) * .16], tip: [.14 + c(2, .05) * .05, c(1, .40) * .22],
    feet: { HL: { ...paw(p, duty, sweep, hind), x: .012 }, FL: { ...paw(p - .25, duty, sweep, front), x: .012 }, HR: { ...paw(p - .5, duty, sweep, hind), x: -.012 }, FR: { ...paw(p - .75, duty, sweep, front), x: -.012 } } };
};
/** A gallop: the hind pair drives, the fore pair catches, and the gathered dog is airborne around a quarter of the stride. */
const run = carry => t => {
  const { duration, speed, duty } = GAIT.run, p = t / duration, sweep = speed * duration * duty, c = s => Math.cos((p - s) * TAU);
  const gather = c(.20), k = carry ? .7 : 1;
  const front = { lift: .115, fold: 1.45, centre: .026, push: .62 }, hind = { lift: .085, fold: .55, centre: .012, push: .5, meta: .5 };
  return { root: [0, .012 + .034 * c(.23) + .010 * Math.cos((p - .73) * 2 * TAU), 0], pitch: (-.095 * c(.52) - .01) * k, roll: .014 * c(.6),
    chest: [.17 * gather * k], rump: [-.27 * gather - .02], neck: [.20 - .15 * gather * k + .05 * c(.6), 0], head: [(carry ? -.24 : -.16) - .03 * c(.7)],
    jaw: carry ? .06 : .10 + .03 * c(.1), ears: .16 * c(.45), tail: [.40 + .16 * c(.70), .05 * c(.4)], tip: [.20 + .24 * c(.52)],
    feet: { HL: paw(p - .33, duty, sweep, hind), HR: paw(p - .43, duty, sweep, hind), FL: paw(p - .69, duty, sweep, front), FR: paw(p - .80, duty, sweep, front) } };
};

// ---------- the clips ----------
const cycle = (pose, extra) => t => over(pose, extra(t));
/** A shake that starts at the nose and runs down to the tail. */
const shiver = (t, delay, hz) => { const u = t - .16 - delay; return Math.sin(u * hz * TAU) * smooth(u / .22) * (1 - smooth((u - .72) / .34)); };
const upright = t => smooth(t / .22) * (1 - smooth((t - 1.22) / .26));
const FREE = { // legs in the air while on the back or the side, in joint angles
  side: { FL: { free: [-.55, .75, 0, .5, -.06] }, FR: { free: [-.35, .85, 0, .6, -.10] }, HL: { free: [-.45, .55, -.4, .2, -.06] }, HR: { free: [-.25, .6, -.4, .2, -.10] } },
  back: w => ({ FL: { free: [-.80 + w * .30, 1.15 + w * .2, 0, .9, -.18] }, FR: { free: [-.80 - w * .30, 1.15 - w * .2, 0, .9, .18] },
    HL: { free: [-.75 - w * .28, .75 - w * .15, -.35, .3, -.34] }, HR: { free: [-.75 + w * .28, .75 + w * .15, -.35, .3, .34] } }),
};
const ONSIDE = { root: [.02, -.25, 0], roll: 1.72, pitch: -.05, neck: [.42, .24], head: [.0, .14, 0], tail: [.1, .1], tip: [.1, .1], jaw: .05, feet: FREE.side, ground: true };
const BACK = (w = 0) => ({ root: [.02 + w * .012, -.2, 0], roll: 2.98 + w * .16, pitch: -.27, chest: [.05, w * .12, w * .10], rump: [-.10, -w * .16, -w * .12], neck: [.72, w * .16, w * .1], head: [.30, w * .16, w * .16],
  tail: [.1, w * .55], tip: [.05, w * .4], jaw: .16, ears: -.08, feet: FREE.back(w), ground: true });

export const CLIPS = {
  idle: { duration: 8, loop: true, pose: cycle(STAND, t => {
    const shift = Math.sin(t / 8 * TAU), look = bump(t, 1.2, 3.6) - .8 * bump(t, 4.4, 7.0), breath = wave(t, 2);
    return { root: [shift * .010, -.004 + breath * .0022, shift * .003], roll: shift * -.014, chest: [breath * .010, look * .05], rump: [0, shift * .035, shift * .022], neck: [breath * -.008, look * .14],
      head: [.02 + look * look * .03 + breath * .006, look * .16, bump(t, 4.9, 6.6) * .14], jaw: .03 + .03 * wave(t, .5) * bump(t, 0, 8), ears: bump(t, 1.3, 1.9) * -.10, tail: [.05 + breath * .015, wave(t, 2) * .12], tip: [.05, wave(t, 2, -.14) * .16] };
  }) },
  walk: { duration: GAIT.walk.duration, loop: true, fps: 48, pose: walk(false) },
  carry: { duration: GAIT.walk.duration, loop: true, fps: 48, pose: walk(true) },
  run: { duration: GAIT.run.duration, loop: true, fps: 72, pose: run(false) },
  carry_run: { duration: GAIT.run.duration, loop: true, fps: 72, pose: run(true) },
  sit: { duration: 1, loop: false, pose: seq([[0, STAND],
    [.30, { sh: [.322, .150], hip: [.285, -.172], chest: [.05], rump: [-.14], neck: [.16], head: [.10], tail: [.42], tip: [.15], feet: { ...both({}, { z: .0 }), HL: { z: .11, meta: -.25, x: -.012 } } }],
    [.62, { sh: [.316, .138], hip: [.170, -.128], chest: [.14], rump: [-.30], neck: [.32], head: [.24], tail: [1.0], tip: [.14], feet: { ...both({ z: -.012 }, { x: .026, z: .17, meta: -.95, yaw: .25 }) } }],
    [.78, over(SIT, { root: [0, -.006, -.004], neck: [.06], head: [.03] })], [1, SIT]]) },
  sit_idle: { duration: 4, loop: true, pose: cycle(SIT, t => { const b = wave(t, 2), look = wave(t, 4);
    return { root: [0, b * .0022, 0], chest: [b * -.012, look * .05], neck: [0, look * .12], head: [b * .008, look * .10, wave(t, 4, .2) * .05], jaw: .04 + .04 * wave(t, .5), tail: [0, wave(t, 1) * .20], tip: [0, wave(t, 1, -.16) * .26] }; }) },
  stand_up: { duration: .6, loop: false, pose: seq([[0, SIT], [.24, { sh: [.300, .178], hip: [.215, -.115], chest: [.12], rump: [-.20], neck: [.34], head: [.12], tail: [.8], tip: [.2], feet: both({}, { x: .02, z: .13, meta: -.35, yaw: .15, pitch: .15 }) }],
    [.44, { sh: [.322, .176], hip: [.325, -.160], chest: [.02], rump: [-.04], neck: [.10], head: [.0], tail: [.16], tip: [.14], feet: { ...both({}, { z: .012 }), HL: { z: .06 } } }], [.6, STAND]], { lag: .6 }) },
  lie_down: { duration: 1, loop: false, pose: seq([[0, STAND], [.34, { sh: [.285, .135], hip: [.225, -.165], chest: [.08], rump: [-.12], neck: [.30], head: [.14], tail: [.2], tip: [.1], feet: { ...both({ z: .03 }, { x: .018, z: .08, meta: -.5 }), FR: { z: .085 } } }],
    [.68, { sh: [.200, .125], hip: [.160, -.185], chest: [.02], rump: [-.05], neck: [.30], head: [.06], tail: [.15, .1], tip: [.1, .1], feet: both({ z: .085, pitch: -.30 }, { x: .03, z: .125, meta: -1.1, yaw: .2 }) }], [1, LIE]]) },
  get_up: { duration: .8, loop: false, pose: seq([[0, LIE], [.30, { sh: [.262, .120], hip: [.160, -.170], chest: [.0], rump: [-.12], neck: [.20], head: [.10], tail: [.2, .1], tip: [.1, .1], feet: both({ z: .045 }, { x: .026, z: .13, meta: -1.0, yaw: .2 }) }],
    [.58, { sh: [.318, .172], hip: [.290, -.160], chest: [.03], rump: [-.08], neck: [.16], head: [.04], tail: [.2], tip: [.15], feet: { ...both({}, { x: .008, z: .02, meta: -.05 }), HR: { z: .07, meta: -.2 } } }], [.8, STAND]], { lag: .6 }) },
  sleep: { duration: 6, loop: true, pose: cycle(SLEEP, t => { const b = wave(t, 3); return { chest: [b * .016], neck: [b * -.014], head: [b * -.004], tip: [bump(t, 3.6, 5) * .10] }; }) },
  sad: { duration: 4, loop: true, pose: cycle(SAD, t => { const b = wave(t, 4), sigh = bump(t, 1.4, 3); return { root: [0, b * .002 + sigh * .004, 0], chest: [sigh * -.03], neck: [sigh * .02, wave(t, 4) * .07], head: [sigh * .02, wave(t, 4, -.05) * .06, b * .03], tail: [0, bump(t, 2.6, 3.8) * .10], tip: [0, bump(t, 2.7, 3.9) * .16] }; }) },
  sniff: { duration: 3, loop: true, pose: cycle(SNIFF, t => { const scan = wave(t, 3), puff = Math.abs(wave(t, .75)) ** .7 * (.4 + .6 * bump(t, 0, 3)); return { root: [scan * .008, 0, .006 * wave(t, 1.5)], chest: [0, scan * .07], neck: [puff * -.05, scan * .17], head: [puff * .05, scan * .14, scan * -.06], ears: puff * .06, tail: [0, wave(t, .75) * .16], tip: [0, wave(t, .75, -.15) * .2] }; }) },
  eat: { duration: 2, loop: true, pose: cycle(EAT, t => { const chew = wave(t, .4), dip = bump(t, 0, 1) + bump(t, 1, 2); return { root: [0, 0, dip * .004], neck: [dip * .05 - .02 + chew * .012, wave(t, 2) * .05], head: [chew * -.03 + dip * .03, wave(t, 2) * .04, wave(t, 2, .2) * .04], jaw: .09 + chew * .09, ears: chew * .03, tail: [0, wave(t, .5) * .20], tip: [0, wave(t, .5, -.15) * .24] }; }) },
  happy: { duration: 1.5, loop: false, fps: 36, pose: (() => {
    const air = (y, z, f, h) => ({ root: [0, y, 0], feet: { FL: { y: f, z, pitch: .7 }, FR: { y: f, z: z + .02, pitch: .7 }, HL: { y: h, z: -.05, pitch: .5, meta: .2 }, HR: { y: h, z: -.04, pitch: .5, meta: .2 } } });
    const s = seq([[0, STAND], [.26, BOW], [.50, over(BOW, { root: [0, -.004, 0], neck: [-.05] })],
      [.66, { sh: [.325, .155], hip: [.268, -.175], chest: [.0], rump: [-.12], neck: [-.05], head: [-.05], jaw: .14, tail: [.6], tip: [.3], feet: both({}, {}) }],
      [.78, { ...air(.085, .05, .10, .03), pitch: -.20, chest: [-.04], rump: [.06], neck: [.02], head: [-.02], jaw: .16, ears: .12, tail: [.5], tip: [.2] }],
      [.90, { ...air(.115, .03, .125, .09), pitch: -.04, chest: [.08], rump: [-.14], neck: [.08], head: [-.04], jaw: .16, ears: -.10, tail: [.7], tip: [.4] }],
      [1.04, { root: [0, .012, 0], pitch: .06, chest: [.04], neck: [.02], head: [-.04], jaw: .14, ears: -.12, tail: [.75], tip: [.45], feet: both({ z: .012 }, { y: .03, z: .0 }) }],
      [1.15, { sh: [.282, .162], hip: [.300, -.172], chest: [.06], rump: [-.08], neck: [.02], head: [.0], jaw: .12, ears: .10, tail: [.5], tip: [.3], feet: both({ z: .012 }, {}) }], [1.5, STAND]], { lag: .6 });
    return t => over(s(t), { rump: [0, wave(t, .30) * .10 * smooth(t / .2) * (1 - smooth((t - 1.2) / .3))], tail: [0, wave(t, .30) * .55 * smooth(t / .15) * (1 - smooth((t - 1.2) / .3))], tip: [0, wave(t, .30, -.16) * .5 * smooth(t / .15) * (1 - smooth((t - 1.2) / .3))] });
  })() },
  bark: { duration: .75, loop: false, fps: 36, pose: t => { const w = Math.max(bump(t, .06, .34), bump(t, .36, .64)), pre = bump(t, 0, .14) + bump(t, .32, .42);
    return over(STAND, { root: [0, w * .010 - pre * .010, w * .016 - pre * .008], pitch: w * -.045 + pre * .02, chest: [w * -.09 + pre * .05], rump: [w * .03], neck: [w * -.16 + pre * .12], head: [w * -.20 + pre * .08], jaw: w * .34, ears: w * -.16, tail: [.22 * smooth(t / .1) * (1 - smooth((t - .6) / .15)), wave(t, .375) * .2 * bump(t, 0, .75)], feet: both({ pitch: w * .10 }, {}) }); } },
  pet: { duration: 2, loop: false, fps: 36, pose: t => { const on = smooth(t / .3) * (1 - smooth((t - 1.65) / .35)), w = wave(t, .333) * on, lean = Math.sin(smooth(t / 2) * TAU) * on;
    return over(STAND, { root: [on * .014 + w * .006, -.008 * on, on * .006], roll: on * -.035, chest: [on * -.03, w * -.05, 0], rump: [on * -.05, w * .15, w * .05], neck: [on * -.14, on * .05 + w * -.03, on * .08], head: [on * -.14 + lean * .04, on * .05, on * .24 + lean * .10], jaw: on * .10, ears: on * .16, tail: [on * .28, w * .60], tip: [on * .2, wave(t, .333, -.16) * on * .55] }); } },
  shake: { duration: 1.5, loop: false, fps: 72, pose: t => { const on = upright(t), hz = 5.6, h = shiver(t, 0, hz), n = shiver(t, .05, hz), c = shiver(t, .11, hz), r = shiver(t, .19, hz), a = shiver(t, .27, hz);
    return over(STAND, { root: [0, -.022 * on, 0], pitch: .05 * on, chest: [.05 * on, c * .05, c * .20], rump: [-.05 * on, r * -.05, r * .22], neck: [.22 * on, n * .12, n * .26], head: [.12 * on, h * .14, h * .42], jaw: .06 * on, ears: h * .22, tail: [.22 * on, a * .50], tip: [.15 * on, a * .55], feet: both({ x: 0 }, { x: .014 * on }) }); } },
  roll_over: { duration: 3.5, loop: false, joints: [[0, STAND], [.32, { sh: [.262, .135], hip: [.225, -.165], chest: [.08], rump: [-.12], neck: [.24], head: [.10], tail: [.2], tip: [.1], feet: both({ z: .03 }, { x: .018, z: .08, meta: -.5 }) }], [.62, LIE],
    [1.02, ONSIDE], [1.38, BACK(0)], [1.58, BACK(1)], [1.80, BACK(-1)], [2.02, BACK(1)], [2.24, BACK(-.8)], [2.44, BACK(0)], [2.74, ONSIDE], [3.02, LIE], [3.28, { sh: [.300, .160], hip: [.275, -.160], chest: [.03], rump: [-.08], neck: [.14], head: [.04], tail: [.2], tip: [.15], feet: both({}, { x: .008, z: .03, meta: -.1 }) }], [3.5, STAND]] },
};

const slerp = (a, b, f) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d *= s;
  const th = Math.acos(clamp(d, -1, 1)), n = Math.sin(th), u = n < 1e-5 ? 1 - f : Math.sin((1 - f) * th) / n, v = (n < 1e-5 ? f : Math.sin(f * th) / n) * s;
  const q = a.map((x, i) => x * u + b[i] * v), l = Math.hypot(...q); return q.map(x => x / l);
};
/** Samples a clip into frames of solved joints. `lowest(frame)` gives the skinned mesh's lowest point, for poses that lie on the ground. */
export function frames(name, lowest) {
  const clip = CLIPS[name], fps = clip.fps ?? 24, n = Math.round(clip.duration * fps) + 1; solving = name;
  const times = Float32Array.from({ length: n }, (_, i) => i === n - 1 ? clip.duration : i / fps);
  const first = clip.pose && clip.pose(0), drop = first?.ground ? lowest(solve(settle(first))) - .004 : 0;
  let at = t => { const f = solve(settle(clip.pose(t))); f.bodyAt = [f.bodyAt[0], f.bodyAt[1] - drop, f.bodyAt[2]]; return f; };
  if (clip.joints) {
    const keys = clip.joints.map(([t, p]) => { const f = solve(settle(p)); if (p.ground) f.bodyAt = [f.bodyAt[0], f.bodyAt[1] - lowest(f) + .004, f.bodyAt[2]]; return [t, f]; });
    at = t => { let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= t) i++; const [a, p] = keys[i], [b, q] = keys[i + 1], f = smooth((t - a) / (b - a));
      return { bodyAt: mix(p.bodyAt, q.bodyAt, f), neckAt: mix(p.neckAt, q.neckAt, f), q: Object.fromEntries(Object.keys(p.q).map(k => [k, slerp(p.q[k], q.q[k], f)])) }; };
  }
  const out = [...times].map(t => at(clip.loop && t === times[n - 1] ? 0 : t));
  // One sign per track, so linear interpolation never takes the long way round.
  for (let i = 1; i < n; i++) for (const k of Object.keys(out[i].q)) { const a = out[i - 1].q[k], b = out[i].q[k]; if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) out[i].q[k] = b.map(v => -v); }
  return { times, frames: out };
}
