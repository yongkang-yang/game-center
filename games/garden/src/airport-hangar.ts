// The hangar's lot, in airport-local metres, and how the airliner and its tug move in and out of it. The airliner has a
// 4 m span and is 4.8 m long, so the hangar stands on its own lobe of the third runway segment, beside the taxiway.
// Pure layout: nothing here is saved, and a garden without the hangar keeps the open-air stand.

/** Centre of the hall, half its outer width and depth, and the clear opening at both ends (half width, eaves, crown). */
export const HANGAR = {
  x: 12, z: 8.05, floor: .17, halfWidth: 2.85, halfDepth: 2.75,
  wall: 1.1, rise: 2.15, door: { half: 2.3, side: 1.72, top: 2.52, flat: 1.05 },
} as const;
/** The airliner's middle when it is parked inside, nose to the garden. */
export const HANGAR_STAND = { x: HANGAR.x, z: HANGAR.z } as const;
/** Paved ground between the taxiway and the doors, wide enough for the tug to turn. */
export const HANGAR_APRON = { x: 13.35, z: 4.58, width: 8.6, depth: 1.46 } as const;
/** Underside of the vault, and of the door opening, over a point `x` from the centre line. */
export const vaultHeight = (x: number) => HANGAR.wall + HANGAR.rise * Math.sqrt(Math.max(0, 1 - (x / HANGAR.halfWidth) ** 2));
export function doorHeight(x: number) {
  const { half, side, top, flat } = HANGAR.door, q = Math.abs(x);
  return q >= half ? 0 : q <= flat ? top : top - (top - side) * (q - flat) / (half - flat);
}
/** The third segment reaches further south under the hangar; its north side is the usual runway ground. */
export function hangarGround(angle: number) {
  const s = Math.sin(angle);
  return ((Math.cos(angle) / 5.7) ** 4 + (s / (s > 0 ? 12.4 : 4.1)) ** 4) ** -.25;
}

/** A place on the ground and the way the vehicle faces there (unit vector). */
export interface GroundPose { x: number; z: number; hx: number; hz: number }
const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const LANE = 3, TURN = 1.6, MOUTH = LANE + TURN, STRAIGHT = HANGAR.z - MOUTH, ARC = TURN * Math.PI / 2;

/** Seconds the tug takes to draw the airliner out, and until it has let go and the engines take over. */
export const TOW_SECONDS = 8, TOW_RELEASE = 9;
/** Seconds from the end of the taxiway run to standing inside. */
export const PARK_SECONDS = 6;
/** Where the airliner starts its own taxi after the tow. */
export const TOWED_OUT = { x: HANGAR.x + TURN, z: LANE } as const;
/** Where it leaves the taxiway on its way in. */
export const TURN_IN = { x: HANGAR.x - TURN, z: LANE } as const;

/** Tail first out of the hall, then a quarter turn that leaves it facing west along the taxiway. */
export function towOut(seconds: number): GroundPose {
  const d = ease(seconds / TOW_SECONDS) * (STRAIGHT + ARC);
  if (d < STRAIGHT) return { x: HANGAR.x, z: HANGAR.z - d, hx: 0, hz: 1 };
  const a = (d - STRAIGHT) / TURN, c = Math.cos(a), s = Math.sin(a);
  return { x: HANGAR.x + TURN - TURN * c, z: MOUTH - TURN * s, hx: -s, hz: c };
}
/** Off the taxiway to the right and straight in under its own power, slowing to a stop. */
export function rollIn(seconds: number): GroundPose {
  const t = Math.min(1, Math.max(0, seconds / PARK_SECONDS)), d = (1 - (1 - t) ** 2) * (STRAIGHT + ARC);
  if (d > ARC) return { x: HANGAR.x, z: MOUTH + d - ARC, hx: 0, hz: 1 };
  const a = d / TURN, c = Math.cos(a), s = Math.sin(a);
  return { x: HANGAR.x - TURN + TURN * s, z: MOUTH - TURN * c, hx: c, hz: s };
}

/** From the middle of the airliner back to the middle of the tug, with the towbar between them. */
export const TOWBAR = 3.02;
const BAY = { x: 16.3, z: 4.7 }, LOOP = (BAY.z - LANE) / 2, SWING = .9;
/** `since` counts from departure while the airliner is out, and from arrival once it is home. */
export function tugPose(state: 'leaving' | 'away' | 'home', since: number): GroundPose {
  const waiting: GroundPose = { ...BAY, hx: -1, hz: 0 };
  if (state === 'away') return waiting;
  if (state === 'leaving') {
    if (since < TOW_RELEASE) { const p = towOut(since); return { x: p.x - p.hx * TOWBAR, z: p.z - p.hz * TOWBAR, hx: -p.hx, hz: -p.hz }; }
    // let go, round the end of the taxiway and back to its bay
    const from = TOWED_OUT.x + TOWBAR, loop = LOOP * Math.PI, d = ease((since - TOW_RELEASE) / 6) * (loop + from - BAY.x);
    if (d > loop) return { x: from - (d - loop), z: BAY.z, hx: -1, hz: 0 };
    const a = d / LOOP; return { x: from + LOOP * Math.sin(a), z: LANE + LOOP - LOOP * Math.cos(a), hx: Math.cos(a), hz: Math.sin(a) };
  }
  // along the apron, a turn to face away from the hall, then back up to the tail
  const run = BAY.x - HANGAR.x - SWING, quarter = SWING * Math.PI / 2, d = ease(since / 5) * (run + quarter);
  if (d < run) return { x: BAY.x - d, z: BAY.z, hx: -1, hz: 0 };
  if (since < 5) { const a = (d - run) / SWING; return { x: HANGAR.x + SWING - SWING * Math.sin(a), z: BAY.z - SWING + SWING * Math.cos(a), hx: -Math.cos(a), hz: -Math.sin(a) }; }
  const near = BAY.z - SWING; return { x: HANGAR.x, z: near + ease((since - 5) / 2.5) * (HANGAR.z - TOWBAR - near), hx: 0, hz: -1 };
}
