// Where the joystick and the buttons are and how big: the same numbers for the game screen, for the touches (input.js)
// and for the screen on which the player moves them (settings). Only geometry, no page.
//
// lay.place holds what the player changed, always as for the right-handed layout (lay.swap mirrors everything):
//   stick, fire: { x, y } center as a share of the usable screen; turnL, turnR: { a } angle around the joystick, touching it,
//   or { dx, dy } away from its center; swap, mode: { dx, dy } from the center of the fire button; every one also s (size, 1 = normal).
// So the turn buttons go with the joystick, the swap and the mode button with the fire button. dx, dy are in units of lay.k.
// lay.mortar (not saved): the player has a mortar tank; only then there is a mode button, and the swap button has a place of
// its own beside it (kept as swapM).
export const PARTS = ['stick', 'turnL', 'turnR', 'fire', 'swap', 'mode'];
/** The name under which lay.place keeps a part. */
const keyOf = (lay, id) => (lay.swap && { turnL: 'turnR', turnR: 'turnL' }[id]) || (lay.mortar && id === 'swap' ? 'swapM' : id);
export const SIZE_MIN = 0.5, SIZE_MAX = 2;
const GAP = 6, THICK = 32, LONG = 74, SNAP = 16, EDGE = 6; // turn button: distance to the joystick, thickness, length; margin to the edge of the screen
const TURN_AT = { turnL: -Math.PI * 3 / 4, turnR: -Math.PI / 4 };
const clamp = (v, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, v));
const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

/** The outline of a turn button: a piece of a ring with round corners; a: its middle direction seen from the center of the ring.
 *  Coordinates from its own middle point. more: this much bigger (the area for the finger). */
export function bandPath({ r0, r1, half, a }, more = 0) {
  const [mx, my] = at((r0 + r1) / 2, a), i = r0 - more * 0.3, o = r1 + more, c = Math.min(9, (o - i) / 3), h = half + more * 0.6 / o;
  const p = (r, d) => at(r, a + d).map((v, n) => (v - (n ? my : mx)).toFixed(1)).join(' ');
  return `M${p(o, -h + c / o)} A${o} ${o} 0 0 1 ${p(o, h - c / o)} Q${p(o, h)} ${p(o - c, h)} L${p(i + c, h)} Q${p(i, h)} ${p(i, h - c / i)} A${i} ${i} 0 0 0 ${p(i, -h + c / i)} Q${p(i, -h)} ${p(i + c, -h)} L${p(o - c, -h)} Q${p(o, -h)} ${p(o, -h + c / o)} Z`;
}
/** Its bounding box from its middle point: [left, top, right, bottom]. */
function bandBox({ r0, r1, half, a }) {
  const [mx, my] = at((r0 + r1) / 2, a), pts = [-1, -0.5, 0, 0.5, 1].flatMap(d => [at(r0, a + d * half), at(r1, a + d * half)]);
  return [Math.min(...pts.map(p => p[0])) - mx, Math.min(...pts.map(p => p[1])) - my, Math.max(...pts.map(p => p[0])) - mx, Math.max(...pts.map(p => p[1])) - my];
}

/** The place of everything. area: { l, r (usable from .. to), w, h (whole screen) }; finger: { x, y } where the joystick
 *  shall be now instead of its own place. Every part: x, y (middle), box (left, top, right, bottom from there), and
 *  r (radius) or r0, r1, half, a (turn buttons), k (size of the swap button). mode: only with lay.mortar. */
export function place(lay, area, finger = null) {
  const { w, h } = area, [l, r] = lay.swap ? [w - area.r, w - area.l] : [area.l, area.r], P = lay.place || {}, size = (id) => lay.k * ((P[id] && P[id].s) || 1), own = (id, key) => P[id] && P[id][key] !== undefined;
  const lo = l - EDGE, hi = r + EDGE, circle = (x, y, q) => ({ x, y, r: q, box: [-q, -q, q, q] });
  const inside = (p) => { p.x = clamp(p.x, lo - p.box[0], hi - p.box[2]); p.y = clamp(p.y, EDGE - p.box[1], h - EDGE - p.box[3]); return p; };
  const stick = circle(0, 0, 56 * size('stick')), turns = ['turnL', 'turnR'].map(id => {
    const r0 = stick.r + GAP, r1 = r0 + THICK * size(id), mid = (r0 + r1) / 2, free = own(id, 'dx'), q = P[id] || {};
    const [dx, dy] = free ? [q.dx * lay.k, q.dy * lay.k] : at(mid, own(id, 'a') ? q.a : TURN_AT[id]), t = { r0, r1, half: LONG * size(id) / 2 / mid, a: Math.atan2(dy, dx), dx, dy, free };
    t.box = bandBox(t);
    return t;
  });
  // the joystick and the turn buttons that touch it stay on the screen together
  const all = [stick.box, ...turns.filter(t => !t.free).map(t => [t.dx + t.box[0], t.dy + t.box[1], t.dx + t.box[2], t.dy + t.box[3]])];
  const group = { box: [0, 1, 2, 3].map(n => Math[n < 2 ? 'min' : 'max'](...all.map(b => b[n]))) };
  if (finger) [group.x, group.y] = [lay.swap ? w - finger.x : finger.x, finger.y];
  else if (own('stick', 'x')) [group.x, group.y] = [l + P.stick.x * (r - l), P.stick.y * h];
  else [group.x, group.y] = [l - group.box[0], h - 22 * lay.k - stick.r];
  inside(group); stick.x = group.x; stick.y = group.y;
  for (const t of turns) { t.x = stick.x + t.dx; t.y = stick.y + t.dy; inside(t); }
  const f = 48 * size('fire'), fire = inside(own('fire', 'x') ? circle(l + P.fire.x * (r - l), P.fire.y * h, f) : circle(r - 14 - f, h - 22 - f, f));
  // the place of a button that goes with the fire button; dx, dy: from it, unless the player moved it
  const by = (id, dx, dy) => (own(id, 'dx') ? { x: fire.x + P[id].dx * lay.k, y: fire.y + P[id].dy * lay.k } : { x: fire.x + dx, y: fire.y + dy });
  const sw = keyOf(lay, 'swap'), k = size(sw), m = 31 * size('mode'), out = { stick, turnL: turns[0], turnR: turns[1], fire };
  out.swap = inside({ ...(lay.mortar ? by(sw, -m - 12 - 48 * k, -f - 12 - m) : by(sw, 0, -f - 12 - 27 * k)), k, box: [-48 * k, -27 * k, 48 * k, 27 * k] });
  if (lay.mortar) { const q = by('mode', 0, -f - 12 - m); out.mode = inside(circle(q.x, q.y, m)); }
  if (!lay.swap) return out;
  for (const p of Object.values(out)) { p.x = w - p.x; p.box = [-p.box[2], p.box[1], -p.box[0], p.box[3]]; if (p.a !== undefined) p.a = Math.PI - p.a; }
  return { ...out, turnL: out.turnR, turnR: out.turnL };
}

/** The player moved a part to (x, y): the new lay.place. A turn button that comes close to the joystick touches it again. */
export function moved(lay, area, id, x, y) {
  const now = place(lay, area), { stick, fire } = now, m = lay.swap ? -1 : 1, key = keyOf(lay, id), P = { ...lay.place }, s = P[key] && P[key].s ? { s: P[key].s } : {};
  const r3 = (v) => Math.round(v * 1000) / 1000;
  if (id === 'stick' || id === 'fire') P[id] = { ...s, x: r3((lay.swap ? area.r - x : x - area.l) / (area.r - area.l)), y: r3(y / area.h) };
  else if (id === 'swap' || id === 'mode') P[key] = { ...s, dx: r3((x - fire.x) * m / lay.k), dy: r3((y - fire.y) / lay.k) };
  else {
    const dx = (x - stick.x) * m, dy = y - stick.y, t = now[id], mid = (t.r0 + t.r1) / 2;
    P[key] = Math.abs(Math.hypot(dx, dy) - mid) < SNAP ? { ...s, a: r3(Math.atan2(dy, dx)) } : { ...s, dx: r3(dx / lay.k), dy: r3(dy / lay.k) };
  }
  return P;
}
export function resized(lay, id, s) {
  const key = keyOf(lay, id);
  return { ...lay.place, [key]: { ...(lay.place || {})[key], s: Math.round(clamp(s, SIZE_MIN, SIZE_MAX) * 10) / 10 } };
}
export const sizeOf = (lay, id) => ((lay.place || {})[keyOf(lay, id)] || {}).s || 1;

/** Names of the parts that lie on top of each other. */
export function overlapping(p) {
  const round = (id) => {
    const q = p[id];
    if (q.r) return [[q.x, q.y, q.r]];
    if (q.k) return [-1, 0, 1].map(n => [q.x + n * 21 * q.k, q.y, 27 * q.k]);
    const mid = (q.r0 + q.r1) / 2, [mx, my] = at(mid, q.a), t = (q.r1 - q.r0) / 2;
    return [-0.7, 0, 0.7].map(d => { const [x, y] = at(mid, q.a + d * q.half); return [q.x + x - mx, q.y + y - my, t]; });
  };
  const bad = new Set(), ids = PARTS.filter(id => p[id]);
  ids.forEach((a, i) => ids.slice(i + 1).forEach(b => {
    if (round(a).some(([x, y, r]) => round(b).some(([X, Y, R]) => Math.hypot(x - X, y - Y) < r + R - 3))) { bad.add(a); bad.add(b); }
  }));
  return bad;
}
