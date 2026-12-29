// Mortar tank: where it can shoot to and what its player sees in the mortar mode. Used by the game, the bots and the page.
// The tank carries: want (the player wants the mode), dug (0..1: how far it has set itself up; 1 and want: ready),
// tx, ty (middle of the target circle).
import { C } from './settings.js';
import { hyp, normAngle, clamp } from './physics.js';

export const fixed = (t) => t.want || t.dug > 0;      // cannot drive or turn
export const ready = (t) => !!t.want && t.dug >= 1;   // aims and fires
/** Nearest and furthest distance of the target. */
export const reach = () => { const near = C.mortar_min * C.cell_size; return [near, Math.max(near, C.mortar_max * C.cell_size)]; };

/** The place of the sector in front of tank t (x, y, a) that is nearest to (x, y), roughly. */
export function intoSector(t, x, y) {
  const [near, far] = reach(), d = clamp(hyp(x - t.x, y - t.y), near, far);
  const a = t.a + clamp(normAngle(Math.atan2(y - t.y, x - t.x) - t.a), -C.mortar_angle / 2, C.mortar_angle / 2);
  return [t.x + Math.cos(a) * d, t.y + Math.sin(a) * d];
}
const EDGE = 5;
export const onMap = ([x, y], W, H) => x >= EDGE && y >= EDGE && x <= W - EDGE && y <= H - EDGE;
/** Where the circle starts: straight ahead, not too far; null: the whole sector is outside of the W x H map. */
export function firstTarget(t, W, H) {
  const [near, far] = reach();
  for (const a of [0, 0.2, -0.2, 0.35, -0.35, 0.5, -0.5].map(k => t.a + k * C.mortar_angle)) {
    for (const k of [0.35, 0.25, 0.15, 0.07, 0]) {
      const d = near + (far - near) * k, p = [t.x + Math.cos(a) * d, t.y + Math.sin(a) * d];
      if (onMap(p, W, H)) return p;
    }
  }
  return null;
}
/** The circle moves by (dx, dy), but stays in the sector and on the map. */
export function moveTarget(t, dx, dy, W, H) {
  const ax = t.tx - t.x, ay = t.ty - t.y, d = hyp(ax, ay), inward = -(dx * ax + dy * ay) / (d || 1), side = Math.abs(dx * ay - dy * ax) / (d || 1);
  if (inward > side && d - inward <= reach()[0]) { // pulled towards the tank: stops there instead of sliding off to a side
    const k = Math.max(0, d - reach()[0]) / (d || 1);
    dx = -ax * k; dy = -ay * k;
  }
  for (const [mx, my] of [[dx, dy], [dx, 0], [0, dy], [0, 0]]) {
    const p = intoSector(t, t.tx + mx, t.ty + my);
    if (onMap(p, W, H)) { [t.tx, t.ty] = p; return; }
  }
}
/** Seconds a shell flies to a place at distance d. */
export function flight(d) {
  const [near, far] = reach();
  return C.mortar_fly_min + (Math.max(C.mortar_fly_max, C.mortar_fly_min) - C.mortar_fly_min) * (far > near ? clamp((d - near) / (far - near), 0, 1) : 0);
}
/** What the screen shows in the mortar mode: the tank and the whole sector, as far as it is on the map.
 *  vw, vh: view of a normal tank. Returns { cx, cy, k }: middle, and how much larger than that view. */
export function modeView(t, W, H, vw, vh) {
  const far = reach()[1], box = [t.x, t.y, t.x, t.y], m = 25;
  for (let n = 0; n <= 8; n++) {
    const a = t.a + (n / 8 - 0.5) * C.mortar_angle, x = clamp(t.x + Math.cos(a) * far, 0, W), y = clamp(t.y + Math.sin(a) * far, 0, H);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  for (let q = -2; q <= 2; q++) { // the middle of the arc bulges out between its ends
    const a = q * Math.PI / 2;
    if (Math.abs(normAngle(a - t.a)) > C.mortar_angle / 2) continue;
    const x = clamp(t.x + Math.cos(a) * far, 0, W), y = clamp(t.y + Math.sin(a) * far, 0, H);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  const k = Math.max(C.mortar_sight, (box[2] - box[0] + 2 * m) / vw, (box[3] - box[1] + 2 * m) / vh);
  // not more than necessary of what is outside of the map; at the sides more, so that no target lies under the joystick
  const at = (lo, hi, size, v, out) => (size + 2 * out <= v ? size / 2 : clamp((lo + hi) / 2, v / 2 - out, size + out - v / 2));
  return { cx: at(box[0], box[2], W, vw * k, vw * k * 0.24), cy: at(box[1], box[3], H, vh * k, m), k };
}
