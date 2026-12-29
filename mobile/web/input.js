// Touch controls: joystick, two turn buttons at it (to aim without driving) and fire button; where they are: controls.js.
// The joystick has a fixed place or (setting, float) comes under the thumb, and the turn buttons with it. Two styles (a setting):
// - direction (default): the tank goes where the joystick points on the screen, in reverse if that is behind it
// - tank: like the arrow keys, but proportionally: up/down drives, left/right turns, both together drive a curve
// A keyboard works too (WASD/arrows + Space).
import { place } from './controls.js';

// stick: { x, y (from where the push is measured), dx, dy (-1..1) }; at: where the thumb brought it, null: its own place; turn: -1, 0, 1;
// fine: the joystick moves the target circle of a mortar, always slower the less it is pushed
export const touch = { stick: null, at: null, fire: false, turn: 0, fine: false };
let onChange = () => {}, onFire = () => {}, layout = { swap: false, k: 1, tank: false, back: true, full: true };
let stickId = null, turnSince = 0;
const keys = new Set();
const KEY = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'f', Enter: 'f' };

let usable = { l: 0, r: 1, w: 1, h: 1 };
export const setLayout = (l, a) => { layout = l; usable = a; touch.at = null; };

// Below DEAD an axis counts as zero, so driving straight does not turn by accident; from FULL on it is 100%.
const DEAD = 0.2, FULL = 0.8;
export function axis(v) { const a = Math.abs(v); return a <= DEAD ? 0 : Math.sign(v) * Math.min(1, (a - DEAD) / (FULL - DEAD)); }

// Direction style: beyond PUSH the tank drives, at full speed or (setting) faster the further, up to FULL_PUSH.
const PUSH = 0.25, FULL_PUSH = 0.85;
// A turn button starts slowly, so that a short tap is a small correction, and reaches full speed after RAMP seconds.
const SLOW = 0.3, RAMP = 0.35;
export const turnSpeed = (sec) => Math.min(1, SLOW + (1 - SLOW) * sec / RAMP);
const r2 = (v) => Math.round(v * 100) / 100 + 0;

/** What a joystick position (-1..1, y down) means with the settings lay, as the engine wants it: m = drive,
 *  r = turn (-1..1) or d = direction (map angle) with b = may reverse. */
export function fromStick(dx, dy, lay) {
  if (lay.tank) return { m: r2(axis(-dy)), r: r2(axis(dx)) };
  const push = Math.hypot(dx, dy);
  if (push < PUSH) return { m: 0, r: 0 };
  const m = lay.full ? 1 : r2(Math.min(1, 0.15 + 0.85 * (push - PUSH) / (FULL_PUSH - PUSH)));
  return { m, d: r2(Math.atan2(dy, dx)), b: lay.back };
}

/** Current input message; f = fire held. A turn button wins over the joystick. */
export function current() {
  const s = touch.stick, has = (k) => keys.has(k) ? 1 : 0;
  const go = touch.turn ? { m: 0, r: r2(touch.turn * turnSpeed((performance.now() - turnSince) / 1000)) }
    : s ? fromStick(s.dx, s.dy, touch.fine ? { ...layout, full: false } : layout) : { m: has('u') - has('d'), r: has('r') - has('l') };
  return { t: 'in', ...go, f: touch.fire || keys.has('f') };
}

function moveStick(e) {
  const s = touch.stick, R = s.r;
  let dx = (e.clientX - s.x) / R, dy = (e.clientY - s.y) / R;
  const d = Math.hypot(dx, dy);
  if (d > 1) { dx /= d; dy /= d; }
  s.dx = dx; s.dy = dy;
  onChange();
}

export function release() { touch.stick = null; touch.fire = false; touch.turn = 0; stickId = null; keys.clear(); onChange(); }

/** Calls down/up when a finger is put on the button and lifted again (wherever it is by then). */
function hold(btn, down, up) {
  let id = null;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (id !== null) return;
    id = e.pointerId;
    btn.setPointerCapture(id);
    btn.classList.add('down');
    down(); onChange();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    btn.addEventListener(type, (e) => { if (e.pointerId === id) { id = null; btn.classList.remove('down'); up(); onChange(); } });
  }
}

/** area: receives all touches that do not hit a button; fireBtn, turnBtns ([left, right]): the buttons. */
export function initInput(area, fireBtn, turnBtns, change, fire) {
  onChange = change; onFire = fire;
  area.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    const home = place(layout, usable).stick, R = home.r;
    if (layout.float ? (e.clientX < innerWidth / 2) !== (home.x < innerWidth / 2) || e.clientY < innerHeight * 0.25 : Math.hypot(e.clientX - home.x, e.clientY - home.y) > R * 1.9) return;
    e.preventDefault();
    stickId = e.pointerId;
    area.setPointerCapture(e.pointerId);
    // under the thumb, but completely on the screen; it stays there until the next touch
    const fit = (v, max) => Math.min(max - R - 8, Math.max(R + 8, v));
    if (layout.float) touch.at = { x: fit(e.clientX, innerWidth), y: fit(e.clientY, innerHeight) };
    touch.stick = { ...(touch.at || { x: home.x, y: home.y }), r: R, dx: 0, dy: 0 };
    moveStick(e);
  });
  area.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    area.addEventListener(type, (e) => { if (e.pointerId === stickId) { stickId = null; touch.stick = null; onChange(); } });
  }
  hold(fireBtn, () => { touch.fire = true; onFire(); }, () => { touch.fire = false; });
  turnBtns.forEach((b, i) => {
    const dir = i ? 1 : -1;
    hold(b, () => { touch.turn = dir; turnSince = performance.now(); }, () => { if (touch.turn === dir) touch.turn = 0; });
  });
  addEventListener('keydown', (e) => {
    const k = KEY[e.code];
    if (!k || /INPUT|SELECT/.test(e.target.tagName)) return;
    if (k === 'f' && !e.repeat) onFire();
    keys.add(k); onChange();
  });
  addEventListener('keyup', (e) => { if (KEY[e.code]) { keys.delete(KEY[e.code]); onChange(); } });
  addEventListener('blur', release);
}
