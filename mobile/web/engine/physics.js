// Port of labirent_tank/physics.py: wall collisions, bouncing, movement, path finding, laser, and the bots'
// shot and dodge simulation. mobile/test/engine.test.js compares it with the Python version.
// Moving things are objects with x, y (and vx, vy or a) that are updated in place.

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export function normAngle(a) {
  a %= 2 * Math.PI;
  return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;
}
export const hyp = (x, y) => Math.sqrt(x * x + y * y); // much faster than Math.hypot
const bucket = (v, n, cell) => { const a = Math.floor(v / cell); return a < 0 ? 0 : a > n - 1 ? n - 1 : a; };

/** World for the functions below: for every cell the walls touching it, as x0, y0, x1, y1 in one flat array. */
export function buildWorld(walls, cols, rows, cell) {
  const edge = walls.length ? walls[0][3] / 2 : 0; // half of the outer wall is inside the map
  const cells = Array.from({ length: cols * rows }, () => []);
  for (const [x, y, w, h] of walls) {
    const c1 = bucket(x + w, cols, cell), r1 = bucket(y + h, rows, cell);
    for (let r = bucket(y, rows, cell); r <= r1; r++) {
      for (let c = bucket(x, cols, cell); c <= c1; c++) cells[r * cols + c].push(x, y, x + w, y + h);
    }
  }
  const start = new Int32Array(cols * rows + 1);
  cells.forEach((b, i) => { start[i + 1] = start[i] + b.length; });
  const data = new Float64Array(start[cols * rows]);
  cells.forEach((b, i) => data.set(b, start[i]));
  return { start, data, cols, rows, cell, edge };
}

export function circleHitsWall(W, x, y, r) {
  const { start, data, cols, rows, cell } = W;
  const c0 = bucket(x - r, cols, cell), c1 = bucket(x + r, cols, cell);
  const r0 = bucket(y - r, rows, cell), r1 = bucket(y + r, rows, cell), rr = r * r;
  for (let row = r0; row <= r1; row++) {
    for (let k = row * cols + c0; k <= row * cols + c1; k++) {
      for (let j = start[k], e = start[k + 1]; j < e; j += 4) {
        const dx = x - clamp(x, data[j], data[j + 2]), dy = y - clamp(y, data[j + 1], data[j + 3]);
        if (dx * dx + dy * dy < rr) return true;
      }
    }
  }
  return false;
}

/** Pushes a circle out of the walls. */
export function resolveCircle(W, o, r) {
  const { start, data, cols, rows, cell } = W;
  let { x, y } = o;
  for (let n = 0; n < 4; n++) {
    let moved = false;
    const c0 = bucket(x - r - 1, cols, cell), c1 = bucket(x + r + 1, cols, cell);
    const r0 = bucket(y - r - 1, rows, cell), r1 = bucket(y + r + 1, rows, cell);
    for (let row = r0; row <= r1; row++) {
      for (let k = row * cols + c0; k <= row * cols + c1; k++) {
        for (let j = start[k], e = start[k + 1]; j < e; j += 4) {
          const x0 = data[j], y0 = data[j + 1], x1 = data[j + 2], y1 = data[j + 3];
          const dx = x - clamp(x, x0, x1), dy = y - clamp(y, y0, y1), d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          moved = true;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), push = r - d;
            x += dx / d * push; y += dy / d * push;
          } else { // center inside the wall: leave by the shortest way
            const left = x - x0, right = x1 - x, top = y - y0, bottom = y1 - y, m = Math.min(left, right, top, bottom);
            if (m === left) x = x0 - r;
            else if (m === right) x = x1 + r;
            else if (m === top) y = y0 - r;
            else y = y1 + r;
          }
        }
      }
    }
    if (!moved) break;
  }
  o.x = x; o.y = y;
}

/** Advances a bullet by one sub-step; bounces on the matching axis when it hits a wall. True: it bounced. */
export function stepBounce(W, b, r, sdt) {
  let bounced = false;
  b.x += b.vx * sdt;
  if (circleHitsWall(W, b.x, b.y, r)) { b.x -= b.vx * sdt; b.vx = -b.vx; bounced = true; }
  b.y += b.vy * sdt;
  if (circleHitsWall(W, b.x, b.y, r)) { b.y -= b.vy * sdt; b.vy = -b.vy; bounced = true; }
  return bounced;
}

/** Phone version, the same for the sniper's bullet b { x, y, vx, vy, pierce: walls it still goes through, inside: is in one now }.
 *  The outer walls always make it bounce; after a bounce it goes through nothing any more. */
export function stepPierce(W, b, r, sdt) {
  if (!b.inside && !b.pierce) return stepBounce(W, b, r, sdt);
  const lo = W.edge + r, x = b.x + b.vx * sdt, y = b.y + b.vy * sdt;
  let bounced = false;
  if (x < lo || x > W.cols * W.cell - lo) { b.vx = -b.vx; bounced = true; } else b.x = x;
  if (y < lo || y > W.rows * W.cell - lo) { b.vy = -b.vy; bounced = true; } else b.y = y;
  if (bounced) b.pierce = 0;
  if (!circleHitsWall(W, b.x, b.y, r)) b.inside = false;
  else if (!b.inside) { b.inside = true; if (b.pierce) b.pierce--; }
  return bounced;
}

/** True if the barrel tip is not inside/behind a wall. */
export function barrelClear(W, tx, ty, ta, barrel, r) {
  const dx = Math.cos(ta), dy = Math.sin(ta);
  for (let s = 1; s <= 6; s++) {
    const f = s / 6;
    if (circleHitsWall(W, tx + dx * barrel * f, ty + dy * barrel * f, s === 6 ? r : 1)) return false;
  }
  return true;
}

/** One movement step of a tank o {x,y,a}. move/turn: -1..1 (share of the full speed). P: speeds and radius. */
export function simMove(W, P, o, move, turn, mul, dt) {
  o.a = normAngle(o.a + turn * P.turn * (1 + (mul - 1) * 0.4) * dt);
  const sp = move > 0 ? move * P.speed : move * P.back;
  if (sp !== 0) {
    o.x += Math.cos(o.a) * sp * mul * dt;
    o.y += Math.sin(o.a) * sp * mul * dt;
    resolveCircle(W, o, P.r);
  }
}

export function lineClear(W, x1, y1, x2, y2, r) {
  const n = Math.trunc(hyp(x2 - x1, y2 - y1) / 3) + 1;
  for (let s = 0; s <= n; s++) {
    const f = s / n;
    if (circleHitsWall(W, x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, r)) return false;
  }
  return true;
}

// ---------------------------------------------------------------- maze paths
// M: the maze { cols, rows, east, south }; east/south: flat arrays (row * cols + column), 1 = wall on that side

export function openDir(M, c, r, dc, dr) {
  const nc = c + dc, nr = r + dr;
  if (nc < 0 || nc >= M.cols || nr < 0 || nr >= M.rows) return false;
  if (dc === 1) return !M.east[r * M.cols + c];
  if (dc === -1) return !M.east[r * M.cols + nc];
  if (dr === 1) return !M.south[r * M.cols + c];
  return !M.south[nr * M.cols + c];
}

/** Path distance (in cells) of every cell from (sc, sr); -1: unreachable. */
export function bfs(M, sc, sr) {
  const dist = new Int32Array(M.cols * M.rows).fill(-1), q = new Int32Array(M.cols * M.rows);
  let head = 0, tail = 1;
  q[0] = sr * M.cols + sc; dist[q[0]] = 0;
  while (head < tail) {
    const cur = q[head++], c = cur % M.cols, r = (cur - c) / M.cols;
    for (const [dc, dr] of DIRS) {
      const n = cur + dr * M.cols + dc;
      if (openDir(M, c, r, dc, dr) && dist[n] < 0) { dist[n] = dist[cur] + 1; q[tail++] = n; }
    }
  }
  return dist;
}

/** Shortest path as [[column, row], ...] with start and goal; avoids blocked cells (except start/goal). [] = none. */
export function findPath(M, from, to, blocked) {
  const inside = (p) => p[0] >= 0 && p[0] < M.cols && p[1] >= 0 && p[1] < M.rows;
  if (!inside(from) || !inside(to)) return [];
  const prev = new Int32Array(M.cols * M.rows).fill(-1), q = new Int32Array(M.cols * M.rows);
  const start = from[1] * M.cols + from[0], goal = to[1] * M.cols + to[0];
  let head = 0, tail = 1;
  prev[start] = start; q[0] = start;
  while (head < tail) {
    const cur = q[head++];
    if (cur === goal) {
      const out = [];
      for (let p = goal; ; p = prev[p]) {
        out.push([p % M.cols, Math.floor(p / M.cols)]);
        if (p === start) return out.reverse();
      }
    }
    const c = cur % M.cols, r = (cur - c) / M.cols;
    for (const [dc, dr] of DIRS) {
      if (!openDir(M, c, r, dc, dr)) continue;
      const n = cur + dr * M.cols + dc;
      if (prev[n] >= 0 || (blocked && blocked[n] && n !== goal)) continue;
      prev[n] = cur; q[tail++] = n;
    }
  }
  return [];
}

// ---------------------------------------------------------------- laser

/** Path of the laser and the tank it hits: { pts: [x, y, ...], hit } (-1 = none). It passes through walls and
 *  bends towards the enemy closest in angle. tanks: [{x, y, alive}]; enemy/dmg: per tank, L: laser settings. */
export function laserPath(W, L, shooter, s, tanks, enemy, dmg) {
  let ang = s.a, x = s.x + Math.cos(ang) * L.barrel, y = s.y + Math.sin(ang) * L.barrel;
  const pts = [x, y], w = W.cols * W.cell, h = W.rows * W.cell, step = 4, cap = Math.trunc(L.maxLen / 16) + 8;
  let tgt = -1, best = L.cone, bent = 0;
  tanks.forEach((t, k) => {
    if (!t.alive || !enemy[k]) return;
    const d = Math.abs(normAngle(Math.atan2(t.y - y, t.x - x) - ang));
    if (d < best) { tgt = k; best = d; }
  });
  for (let n = 0, dist = 0; dist < L.maxLen; n++, dist += step) {
    if (tgt >= 0 && bent < L.maxBend) {
      const d = normAngle(Math.atan2(tanks[tgt].y - y, tanks[tgt].x - x) - ang);
      if (Math.abs(d) < L.cone) {
        let turn = clamp(d, -L.turn * step, L.turn * step);
        if (Math.abs(turn) > L.maxBend - bent) turn = Math.sign(turn) * (L.maxBend - bent);
        ang += turn; bent += Math.abs(turn);
      }
    }
    x += Math.cos(ang) * step; y += Math.sin(ang) * step;
    if (x < -L.wall || y < -L.wall || x > w + L.wall || y > h + L.wall) break;
    for (let k = 0; k < tanks.length; k++) {
      const t = tanks[k];
      if (k !== shooter && t.alive && dmg[k] && hyp(x - t.x, y - t.y) < L.hitR) { pts.push(x, y); return { pts, hit: k }; }
    }
    if (n % 4 === 3 && pts.length / 2 < cap - 1) pts.push(x, y);
  }
  pts.push(x, y);
  return { pts, hit: -1 };
}

// ---------------------------------------------------------------- bot: bounce-shot planning

/** Would a bullet fired at this angle hit the target? Returns the flight time, or -1.
 *  S: { speed, r, life, barrel, hitR, selfR, maxB, lead, otherR, tick, tx, ty, tvx, tvy, others: [{x, y, bad}] }
 *  others: other tanks in the way; hitting one is fine too unless it is `bad` (a teammate).
 *  pierce: only for the sniper's bullet, see stepPierce; it starts inside the tank, so no wall is in its way there.
 *  maxT: flight times from here on are of no interest (only saves time). */
const shot = { x: 0, y: 0, vx: 0, vy: 0 };
export function simShot(W, S, mx, my, ang, maxT = Infinity) {
  const snipe = S.pierce !== undefined, stepShot = snipe ? stepPierce : stepBounce;
  if (!snipe && !barrelClear(W, mx, my, ang, S.barrel, S.r)) return -1;
  const dx = Math.cos(ang), dy = Math.sin(ang), b = shot;
  b.pierce = S.pierce; b.inside = false;
  b.x = mx + dx * S.barrel; b.y = my + dy * S.barrel; b.vx = dx * S.speed; b.vy = dy * S.speed;
  const sdt = 1 / S.tick / 3, steps = Math.trunc(Math.min(3, S.life) * S.tick);
  const others = S.others, slack = S.hitR + hyp(S.tvx, S.tvy) * S.lead + 1;
  let bounces = 0;
  for (let s = 1; s <= steps; s++) {
    const t = s / S.tick;
    if (t >= maxT) return -1;
    for (let k = 0; k < 3; k++) {
      if (stepShot(W, b, S.r, sdt) && (S.blast || ++bounces > S.maxB)) { // an explosive bullet may also explode beside the target
        const lt = Math.min(t, S.lead), tx = S.tx + S.tvx * lt, ty = S.ty + S.tvy * lt;
        return S.blast && hyp(b.x - mx, b.y - my) > S.safe && hyp(b.x - tx, b.y - ty) < S.blast && lineClear(W, b.x, b.y, tx, ty, 1) ? t : -1;
      }
    }
    const lt = Math.min(t, S.lead);
    const d = hyp(b.x - S.tx - S.tvx * lt, b.y - S.ty - S.tvy * lt);
    if (d < S.hitR) return t;
    if (bounces > 0 && hyp(b.x - mx, b.y - my) < S.selfR) return -1; // would bounce back and hit itself
    if (others.length) {
      for (const o of others) if (hyp(b.x - o.x, b.y - o.y) < S.otherR) return o.bad ? -1 : t;
    } else if (d - slack > (steps - s) / S.tick * S.speed) return -1; // cannot get there any more
  }
  return -1;
}

/** Scans the angles reachable by turning (kmax steps left/right): the fastest hitting one, or null. */
export function planShot(W, S, mx, my, a0, step, kmax) {
  let best = 1e18, aim = null;
  for (let k = 1; k <= kmax; k++) {
    const rot = k / S.tick;
    if (rot > best) break; // turning further cannot give a better solution
    for (const sgn of [1, -1]) {
      const ang = a0 + sgn * k * step, t = simShot(W, S, mx, my, ang, (best - rot) * 2);
      if (t >= 0 && rot + t * 0.5 < best) { best = rot + t * 0.5; aim = ang; }
    }
  }
  return aim;
}

// ---------------------------------------------------------------- bot: dodge simulation

/** How close the bot gets to threats if it drives (move, turn) for 0.6 s. Positive: safe distance.
 *  Negative: it gets hit (the earlier, the worse).
 *  T: { bullets: [{x,y,vx,vy,r,missile,blast: reach of its explosion at a wall or 0, snipe, pierce, inside}], mines: [{x,y,age}], mineArm, hitR, mineR, laserStep, laserHits(x, y), tick } */
export function clearance(W, P, me, move, turn, mul, T) {
  const o = { x: me.x, y: me.y, a: me.a }, bl = T.bullets.map(b => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, missile: b.missile, blast: b.blast, step: b.snipe ? stepPierce : stepBounce, pierce: b.pierce, inside: b.inside, gone: false }));
  const horizon = 0.6, steps = Math.trunc(horizon * T.tick), sdt = 1 / T.tick / 3;
  let min = 1e18;
  for (let s = 1; s <= steps; s++) {
    const t = s / T.tick, hit = -100 * (horizon - t + 0.01);
    simMove(W, P, o, move, turn, mul, 1 / T.tick);
    for (const b of bl) {
      if (b.gone) continue;
      if (b.missile) { b.x += b.vx / T.tick; b.y += b.vy / T.tick; }
      else for (let k = 0; k < 3 && !b.gone; k++) if (b.step(W, b, b.r, sdt) && b.blast) b.gone = true;
      if (b.gone && !lineClear(W, b.x, b.y, o.x, o.y, 1)) continue;
      const c = hyp(b.x - o.x, b.y - o.y) - (T.hitR + (b.gone ? b.blast : b.r));
      if (c < 0) return hit;
      if (c < min) min = c;
    }
    for (const m of T.mines) {
      if (m.age + t < T.mineArm) continue;
      const c = hyp(m.x - o.x, m.y - o.y) - (P.r + T.mineR);
      if (c < 0) return hit;
      if (c < min) min = c;
    }
    if (s === T.laserStep && T.laserHits(o.x, o.y)) return hit;
  }
  return min;
}
