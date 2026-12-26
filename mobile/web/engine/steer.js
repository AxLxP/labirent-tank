// Phone version: turns "go in this direction of the map" into drive and turn of the tank (both -1..1).
import { C } from './settings.js';
import { normAngle, clamp } from './physics.js';

const REAR = 120 * Math.PI / 180;  // directions further than this from the barrel are behind the tank: reverse
const FRONT = 100 * Math.PI / 180; // once reversing, it goes on until the direction is closer to the barrel than this
const WAIT = 0.12;                 // s; ignores the aiming zone while the thumb only passes through it on the way back
const SOFT = 6;                    // 1/s; aiming: turn speed per angle left, so it slows down near the direction

/** t: tank { a, rev, wait }; inp: { m, d, back, soft } (see input() in settings.js); mul: speed power-up. */
export function steer(t, inp, mul, dt) {
  const most = C.turn_speed * (1 + (mul - 1) * 0.4) * dt, off = normAngle(inp.d - t.a);
  if (!(most > 0)) return [0, 0];
  t.rev = !!inp.back && inp.m > 0 && Math.abs(off) > (t.rev ? FRONT : REAR);
  if (inp.m > 0) t.wait = WAIT;
  else if (inp.back && Math.abs(off) > FRONT && t.wait > 0) { t.wait -= dt; return [0, 0]; }
  const diff = t.rev ? normAngle(off + Math.PI) : off; // reversing: the rear is turned to the direction
  const turn = clamp((inp.soft && inp.m === 0 ? diff * SOFT * dt : diff) / most, -1, 1);
  // drives once it is within 60 degrees, faster the closer
  return [inp.m * Math.max(0, Math.cos(diff) * 2 - 1) * (t.rev ? -1 : 1), turn];
}
