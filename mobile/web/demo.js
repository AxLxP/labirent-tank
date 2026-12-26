// The joystick picture, and the animated example in the settings: a scripted thumb moves the joystick and a tank
// reacts to it with the real input and steering code, so it always shows what the chosen options do.
import { C } from './engine/settings.js';
import { steer } from './engine/steer.js';
import { simMove, buildWorld } from './engine/physics.js';
import { drawTankBody } from './render.js';
import { fromStick, RING } from './input.js';
import { T } from './i18n.js';

export function drawStickAt(c, x, y, R, dx, dy, lay, active) {
  c.globalAlpha = active ? 0.55 : 0.3;
  c.fillStyle = '#14171c'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill(); c.stroke();
  if (lay.zones && !lay.tank) { // aiming zone inside, driving zone outside
    const out = active && Math.hypot(dx, dy) >= RING;
    c.globalAlpha = active ? 0.8 : 0.4; c.lineWidth = 1.5; c.strokeStyle = out ? '#7ddc8a' : '#ffd166';
    c.beginPath(); c.arc(x, y, R * RING, 0, Math.PI * 2); c.stroke();
  }
  c.globalAlpha = active ? 0.9 : 0.5; c.fillStyle = '#fff';
  c.beginPath(); c.arc(x + dx * R, y + dy * R, R * 0.42, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
}

// steps: [seconds, stick x, stick y, text]; the tank starts facing right
function script(lay) {
  if (lay.tank) return [[1.6, 0, -1, 'tUp'], [1.6, 0, 1, 'tDown'], [1.2, 1, 0, 'tTurn'], [1.6, 0.7, -0.7, 'tCurve']];
  return [[1.6, 1, 0, 'fwd'], [2, -1, 0, lay.back ? 'rev' : 'around'], [2, 0, 1, 'side'], [1.6, 0, 1, 'same'],
    [2, 0.36, -0.1, 'aim'], [1.8, lay.zones ? 1 : 0.65, 0, lay.zones ? 'full' : 'half']];
}
const P = { turn: C.turn_speed, speed: C.tank_speed, back: C.tank_back_speed, r: C.tank_r };
const EMPTY = buildWorld([], 1, 1, 1); // no walls
let run = null;
export function restartDemo() { run = null; }

export function drawDemo(cv, lay, dt) {
  if (!cv) return;
  const steps = script(lay);
  if (!run) run = { step: 0, t: 0, stick: [0, 0], tank: { x: 0, y: 0, a: 0, rev: false, wait: 0 }, trail: [] };
  const { tank, trail } = run, [len, sx, sy, text] = steps[run.step];
  run.t += dt;
  // the thumb rests a moment, moves to its place, and lets go at the end
  const on = run.t > 0.35 && run.t < len, k = Math.min(1, dt * 18);
  run.stick = [run.stick[0] + ((on ? sx : 0) - run.stick[0]) * k, run.stick[1] + ((on ? sy : 0) - run.stick[1]) * k];
  const inp = on ? fromStick(sx, sy, lay) : { m: 0, r: 0 };
  let m = inp.m, turn = inp.r || 0;
  if (inp.d !== undefined) [m, turn] = steer(tank, { m, d: inp.d, back: inp.b, soft: inp.s }, 1, dt);
  simMove(EMPTY, P, tank, m, turn, 1, dt);
  trail.push([tank.x, tank.y]);
  if (trail.length > 70) trail.shift();
  if (run.t > len + 0.35) {
    run.t = 0;
    if (++run.step === steps.length) { run.step = 0; tank.a = 0; }
  }

  const d = Math.min(3, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight, c = cv.getContext('2d');
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  c.setTransform(d, 0, 0, d, 0, 0);
  c.fillStyle = '#ece6d6'; c.fillRect(0, 0, w, h);
  const left = 130, mx = (left + w) / 2, my = (h - 28) / 2, s = 1.5, cell = C.cell_size * s;
  c.strokeStyle = 'rgba(0,0,0,.13)'; c.lineWidth = 1; c.beginPath(); // the floor moves, the tank stays in the middle
  for (let x = ((mx - tank.x * s) % cell + cell) % cell; x < w; x += cell) { c.moveTo(x, 0); c.lineTo(x, h); }
  for (let y = ((my - tank.y * s) % cell + cell) % cell; y < h; y += cell) { c.moveTo(0, y); c.lineTo(w, y); }
  c.stroke();
  c.fillStyle = 'rgba(47,127,214,.45)';
  trail.forEach(([x, y], i) => { if (i % 6 === 0) { c.beginPath(); c.arc(mx + (x - tank.x) * s, my + (y - tank.y) * s, 2.2, 0, Math.PI * 2); c.fill(); } });
  c.save(); c.translate(mx, my); c.rotate(tank.a); c.scale(C.tank_r / 15 * s, C.tank_r / 15 * s);
  drawTankBody(c, '#e6194b', '#8f1030', 0);
  c.restore();
  c.fillStyle = '#c9c2b0'; c.fillRect(0, 0, left, h);
  drawStickAt(c, left / 2, my, 42, run.stick[0], run.stick[1], lay, on);
  c.fillStyle = '#1d2128'; c.fillRect(0, h - 28, w, 28);
  c.fillStyle = '#fff'; c.font = '600 14px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(T('demo')[text], w / 2, h - 13);
}
