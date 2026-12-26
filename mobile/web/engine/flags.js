// Capture the flag (phone version only): what the normal game gets in addition when opt.mode is FLAG. Two bases in a
// mirrored maze, no rounds: who is hit comes back at the own base. Game calls the methods below (game.flags).
import { C } from './settings.js';
import { hyp, bfs } from './physics.js';

export const BACK_TIME = 3, SAFE_TIME = 2; // seconds until a hit tank is back; how long it is protected then (firing ends it)
export const LIE_TIME = 15;                // a flag on the ground goes home by itself
export const GOLDEN_FLAG = 120;            // a tie when the time is up: the next flag wins; none in that time: a draw
export const HOME = 0, TAKEN = 1, DOWN = 2;
const TOUCH = C.tank_r + 9, BASE_R = 20;
export const MINE_LIFE = 60;               // there are no rounds that clear them away

export class Flags {
  /** bases: cells of the red and the blue base. goal: flags to win; time: seconds; needHome: scoring needs the own flag at home. */
  constructor(g, bases, { goal = Infinity, time = Infinity, needHome = true } = {}) {
    this.g = g; this.goal = goal; this.clock = time; this.needHome = needHome; this.golden = false;
    this.bases = bases.map(b => g.cellCenter(b)); this.cells = bases;
    this.list = this.bases.map(([x, y]) => ({ x, y, on: HOME, by: -1, t: 0 })); // by team
    this.back = g.slots.map(() => 0); this.safe = g.slots.map(() => 0);
    this.near = bases.map(([c, r]) => bfs(g.M, c, r));
  }
  team(i) { return this.g.slots[i].team; }
  carries(i) { return this.list.some(f => f.by === i); }

  /** Puts tank i on a free cell near its base, away from living tanks. */
  spawn(i) {
    const g = this.g, d = this.near[this.team(i)], cells = [];
    for (let r = 1; !cells.length && r < d.length; r++) {
      if (r < 3) continue;
      d.forEach((v, k) => {
        const [x, y] = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]);
        if (v > 0 && v <= r && !g.tanks.some(t => t.alive && hyp(t.x - x, t.y - y) < C.cell_size * 0.9)) cells.push(k);
      });
    }
    const k = cells[g.rng.range(cells.length)] || 0;
    g.placeTank(i, [k % g.M.cols, Math.floor(k / g.M.cols)]);
    this.back[i] = 0; this.safe[i] = SAFE_TIME;
    if (g.bots[i]) g.bots[i].reset();
  }
  /** Tank i was hit or its player left. */
  drop(i) {
    const f = this.list.find(q => q.by === i);
    if (!f) return;
    f.by = -1; f.on = DOWN; f.t = LIE_TIME;
    this.g.addEvent('drop', f.x, f.y, i, this.list.indexOf(f));
  }
  goHome(team, by) {
    const f = this.list[team]; [f.x, f.y] = this.bases[team];
    f.on = HOME; f.by = -1; f.t = 0;
    if (by !== null) this.g.addEvent('home', f.x, f.y, by, team);
  }

  step(dt) {
    const g = this.g;
    g.slots.forEach((s, i) => {
      if (!s) return;
      if (!g.part[i]) { g.part[i] = true; this.spawn(i); g.sendRoster(); return; } // joined during the match
      if (this.safe[i] > 0) this.safe[i] -= dt;
      if (!g.tanks[i].alive && (this.back[i] -= dt) <= 0) this.spawn(i);
    });
    this.list.forEach((f, team) => {
      if (f.by >= 0) { f.x = g.tanks[f.by].x; f.y = g.tanks[f.by].y; return; }
      if (f.on === DOWN && (f.t -= dt) <= 0) this.goHome(team, -1);
      g.tanks.forEach((t, i) => {
        if (f.by >= 0 || !t.alive || !g.slots[i] || hyp(t.x - f.x, t.y - f.y) > TOUCH) return;
        if (this.team(i) !== team) {
          f.by = i; f.on = TAKEN; this.safe[i] = 0;
          g.breakInvis(i); g.addEvent('take', f.x, f.y, i, team);
        } else if (f.on === DOWN) { g.slots[i].returns = (g.slots[i].returns || 0) + 1; this.goHome(team, i); g.sendRoster(); }
      });
    });
    this.list.forEach((f, team) => {
      if (f.by < 0) return;
      const own = 1 - team, [x, y] = this.bases[own];
      if (hyp(f.x - x, f.y - y) > BASE_R || (this.needHome && this.list[own].on !== HOME)) return;
      const s = g.slots[f.by];
      s.caps = (s.caps || 0) + 1; g.teamScore[own]++;
      g.addEvent('cap', x, y, f.by, team);
      this.goHome(team, null);
      if (this.golden || g.teamScore[own] >= this.goal) this.finish();
      g.sendRoster();
    });
    if (g.phase === 'playing' && (this.clock -= dt) <= 0) {
      if (this.golden || g.teamScore[0] !== g.teamScore[1]) this.finish();
      else { this.golden = true; this.clock = GOLDEN_FLAG; }
    }
  }
  finish() { this.g.endMatch(); }

  state() {
    const r = (v) => Math.round(v * 10) / 10, some = (a) => a.map((v, i) => [i, Math.ceil(v)]).filter(([i, v]) => v > 0 && this.g.slots[i]);
    return { f: this.list.map(f => [r(f.x), r(f.y), f.on, f.by, Math.ceil(f.t)]), g: this.golden, need: this.needHome, back: some(this.back), safe: some(this.safe).map(([i]) => i) };
  }

  // ---------------------------------------------------------------- bots
  /** What bot `b` should do: { x, y, tank: it is a tank (keep a distance), urgent: no detours and no chasing }. */
  job(b, me) {
    const g = this.g, i = b.id, team = this.team(i), own = this.list[team], foe = this.list[1 - team], [bx, by] = this.bases[team];
    const mates = [], bots = [];
    g.slots.forEach((s, k) => { if (s && s.team === team) { mates.push(k); if (g.bots[k]) bots.push(k); } });
    const n = bots.indexOf(i), alone = mates.length === 1, defend = !alone && n % 4 === 1;
    const to = (o, urgent, tank = false) => ({ x: o.x, y: o.y, urgent, tank });
    if (foe.by === i) {
      if (this.needHome && own.on === DOWN) return to(own, true);
      if (this.needHome && own.on === TAKEN && alone) return to(own, true, true);
      return { x: bx, y: by, urgent: true, tank: false };
    }
    if (own.on === DOWN) {
      const far = (k) => hyp(g.tanks[k].x - own.x, g.tanks[k].y - own.y);
      if (defend || !bots.some(k => k !== i && g.tanks[k].alive && far(k) < far(i))) return to(own, true);
    }
    if (own.on === TAKEN && (defend || (foe.by >= 0 && n % 2 === 0) || (alone && hyp(own.x - me.x, own.y - me.y) < 6 * C.cell_size))) return to(own, true, true);
    if (foe.by >= 0) return to(foe, false, true); // go with the teammate who has it
    if (!defend) { // every attacker crosses the middle somewhere else: otherwise all of them meet in the same corridor
      const { cols, rows } = g.M, d = this.near[1 - team], at = (o) => { const [c, r] = g.cellOf(o.x, o.y); return d[r * cols + c]; };
      if (!b.lane) {
        const ways = []; for (let r = 0; r < rows; r++) if (!g.M.east[r * cols + cols / 2 - 1]) ways.push(r);
        const [x, y] = g.cellCenter([cols / 2 - team, ways[g.rng.range(ways.length)]]); b.lane = { x, y, done: false };
      }
      if (!b.lane.done && (hyp(b.lane.x - me.x, b.lane.y - me.y) < C.cell_size || at(me) < at(b.lane) || foe.on === DOWN)) b.lane.done = true;
      return to(b.lane.done ? foe : b.lane, true);
    }
    // guard: moves around near the base
    if (!b.post || b.t > b.postT || hyp(me.x - b.post.x, me.y - b.post.y) < 12) {
      const near = []; this.near[team].forEach((v, k) => { if (v > 0 && v <= 4) near.push(k); });
      const k = near[g.rng.range(near.length)], [x, y] = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]);
      b.post = { x, y }; b.postT = b.t + 5;
    }
    return to(b.post, false);
  }
}
