// Touch controls: a joystick that works like the arrow keys, but proportionally (up/down drives, left/right
// turns, both together drive a curve), and the fire button. A keyboard works too (WASD/arrows + Space).
export const touch = { stick: null, fire: false }; // stick: { x, y (center), dx, dy (-1..1) }
let onChange = () => {}, onFire = () => {}, layout = { swap: false, k: 1 };
let stickId = null, fireId = null;
const keys = new Set();
const KEY = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'f', Enter: 'f' };

export const stickRadius = () => 56 * layout.k;
export const setLayout = (l) => { layout = l; };

// Below DEAD an axis counts as zero, so driving straight does not turn by accident; from FULL on it is 100%.
const DEAD = 0.2, FULL = 0.8;
export function axis(v) { const a = Math.abs(v); return a <= DEAD ? 0 : Math.sign(v) * Math.min(1, (a - DEAD) / (FULL - DEAD)); }

/** Current input as the engine wants it: m = drive, r = turn (-1..1), f = fire held. */
export function current() {
  const s = touch.stick, has = (k) => keys.has(k) ? 1 : 0, r2 = (v) => Math.round(v * 100) / 100 + 0;
  return { t: 'in', m: r2(s ? axis(-s.dy) : has('u') - has('d')), r: r2(s ? axis(s.dx) : has('r') - has('l')), f: touch.fire || keys.has('f') };
}

function moveStick(e) {
  const s = touch.stick, R = stickRadius();
  let dx = (e.clientX - s.x) / R, dy = (e.clientY - s.y) / R;
  const d = Math.hypot(dx, dy);
  if (d > 1) { dx /= d; dy /= d; }
  s.dx = dx; s.dy = dy;
  onChange();
}

export function release() { touch.stick = null; touch.fire = false; stickId = fireId = null; keys.clear(); onChange(); }

/** area: receives all touches that do not hit a button; fireBtn: the fire button. */
export function initInput(area, fireBtn, change, fire) {
  onChange = change; onFire = fire;
  area.addEventListener('pointerdown', (e) => {
    const side = (e.clientX < innerWidth / 2) !== layout.swap;
    if (!side || stickId !== null || e.clientY < innerHeight * 0.25) return;
    e.preventDefault();
    stickId = e.pointerId;
    area.setPointerCapture(e.pointerId);
    // the joystick appears under the thumb, but stays completely on the screen
    const R = stickRadius(), fit = (v, max) => Math.min(max - R - 8, Math.max(R + 8, v));
    touch.stick = { x: fit(e.clientX, innerWidth), y: fit(e.clientY, innerHeight), dx: 0, dy: 0 };
    moveStick(e);
  });
  area.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
  fireBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (fireId !== null) return;
    fireId = e.pointerId; touch.fire = true;
    fireBtn.setPointerCapture(e.pointerId);
    onFire(); onChange();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    area.addEventListener(type, (e) => { if (e.pointerId === stickId) { stickId = null; touch.stick = null; onChange(); } });
    fireBtn.addEventListener(type, (e) => { if (e.pointerId === fireId) { fireId = null; touch.fire = false; onChange(); } });
  }
  addEventListener('keydown', (e) => {
    const k = KEY[e.code];
    if (!k || /INPUT|SELECT/.test(e.target.tagName)) return;
    if (k === 'f' && !e.repeat) onFire();
    keys.add(k); onChange();
  });
  addEventListener('keyup', (e) => { if (KEY[e.code]) { keys.delete(KEY[e.code]); onChange(); } });
  addEventListener('blur', release);
}
