// Holding an area (phone version only): the maze has several open yards from the start; one of them is the area, and it moves
// from one to another. A side (a team, or in free-for-all a tank) with more tanks inside than every other gets 1 point per second.
import { C, hasTeams } from './settings.js';
import { hyp, bfs, clamp } from './physics.js';
import { Endless } from './endless.js';

const WARN = 10;       // seconds before it moves the next place is shown
const FAR = 30;        // it moves at most so many cells of way, if there is a yard that near
export const EMPTY = 0, HELD = 1, CONTESTED = 2;

export class Area extends Endless {
  /** yards: center cells. goal: points to win; time: of the match; move: seconds until it moves, 0: never; arrow: only passed on to the phones. */
  constructor(g, yards, { goal = Infinity, time = Infinity, move = 60, arrow = true } = {}) {
    super(g, time);
    this.yards = yards; this.goal = goal; this.arrow = arrow;
    this.moveTime = move && yards.length > 1 ? move : Infinity; this.left = this.moveTime;
    this.at = g.rng.range(yards.length); this.next = this.before = -1;
    this.on = EMPTY; this.holder = this.last = -1; this.part = 0; // part: of the next point
    this.ways = yards.map(() => null); this.rosterIn = 3;
  }
  side(i) { return hasTeams(this.g.opt.mode) ? this.team(i) : i; }
  points() { return hasTeams(this.g.opt.mode) ? this.g.teamScore : this.g.score; }
  tie() { const p = this.points(), best = Math.max(...p); return p.filter((v, i) => v === best && (p.length === 2 || this.g.slots[i])).length > 1; }
  newWalls() { this.ways.fill(null); }
  /** Way to yard k from every cell. */
  way(k) { return this.ways[k] || (this.ways[k] = bfs(this.g.M, ...this.yards[k])); }
  /** The first area: the yard with the most equal ways for both teams. a, b: from the ways to a yard to the length for a team. */
  middle(a, b) { const off = this.yards.map((_, k) => Math.abs(a(this.way(k)) - b(this.way(k)))); this.at = off.indexOf(Math.min(...off)); }
  center(k) { return this.g.cellCenter(this.yards[k]); }
  inside(k, x, y) { const [cx, cy] = this.center(k), h = 1.5 * C.cell_size; return Math.abs(x - cx) < h && Math.abs(y - cy) < h; }

  /** A free cell about 9 steps away from the area (from the next one, if it is known), far from opponents and near teammates. */
  spawn(i) {
    const g = this.g, d = this.way(this.next >= 0 ? this.next : this.at), free = [], good = [], near = [];
    const team = hasTeams(g.opt.mode), side = this.side(i), others = [];
    g.tanks.forEach((t, k) => { if (k !== i && t.alive && g.slots[k]) others.push([t.x, t.y, team && this.side(k) === side]); });
    d.forEach((v, k) => {
      const [x, y] = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]);
      if (others.some(([a, b]) => hyp(a - x, b - y) < C.cell_size * 0.9)) return;
      free.push(k);
      if (v < 4 || this.inside(this.at, x, y)) return;
      good.push(k);
      if (v <= 18) near.push(k);
    });
    const from = near.length > 5 ? near : good.length ? good : free;
    let best = 0, bv = -Infinity;
    for (let n = 0; n < 60 && from.length; n++) {
      const k = from[g.rng.range(from.length)], [x, y] = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]);
      let foe = 12, mate = 12;
      for (const [a, b, own] of others) { const q = hyp(a - x, b - y) / C.cell_size; if (own) mate = Math.min(mate, q); else foe = Math.min(foe, q); }
      const v = foe - (team ? mate * 0.4 : 0) - Math.abs(d[k] - 9) * 0.6 + g.rng.random();
      if (v > bv) { bv = v; best = k; }
    }
    this.putAt(i, best);
  }

  step(dt) {
    const g = this.g;
    this.comeBack(dt);
    // who is inside
    const n = new Map(), who = [];
    g.tanks.forEach((t, i) => {
      if (!t.alive || !g.slots[i] || !this.inside(this.at, t.x, t.y)) return;
      this.safe[i] = 0; who.push(i);
      n.set(this.side(i), (n.get(this.side(i)) || 0) + 1);
    });
    const most = Math.max(0, ...n.values()), sides = [...n.keys()].filter(s => n.get(s) === most);
    this.on = !who.length ? EMPTY : sides.length > 1 ? CONTESTED : HELD;
    this.holder = this.on === HELD ? sides[0] : -1;
    if (this.on === HELD) {
      if (this.holder !== this.last) {
        g.addEvent('own', ...this.center(this.at), this.holder, this.last);
        this.last = this.holder; this.part = 0;
      }
      for (const i of who) if (this.side(i) === this.holder) g.slots[i].held = (g.slots[i].held || 0) + dt;
      this.part += dt;
      if (this.part >= 1) {
        this.part -= 1;
        const p = this.points();
        p[this.holder]++;
        if (p[this.holder] >= this.goal || (this.golden && !this.tie())) { g.endMatch(); return; }
      }
    }
    this.left -= dt;
    if (this.next < 0 && this.left <= WARN) { this.next = this.choose(); g.addEvent('soon', ...this.center(this.next), -1, -1); }
    if (this.left <= 0) {
      this.before = this.at; this.at = this.next; this.next = -1; this.left = this.moveTime;
      this.on = EMPTY; this.holder = this.last = -1; this.part = 0;
      g.addEvent('moved', ...this.center(this.at), -1, -1);
    }
    if ((this.rosterIn -= dt) <= 0) { this.rosterIn = 3; g.sendRoster(); } // the time everybody was inside, for the list
    this.tick(dt, this.tie());
  }
  choose() {
    const d = this.way(this.at), way = (k) => { const [c, r] = this.yards[k]; return d[r * this.g.M.cols + c]; };
    let list = this.yards.map((_, k) => k).filter(k => k !== this.at && (k !== this.before || this.yards.length < 3)).sort((a, b) => way(a) - way(b));
    const near = list.filter(k => way(k) <= FAR);
    list = near.length ? near : list.slice(0, 1);
    return list[this.g.rng.range(list.length)];
  }

  state() {
    return { ...this.common(), at: this.center(this.at), on: this.on, h: this.holder, left: this.next >= 0 ? Math.max(0, Math.ceil(this.left)) : -1, next: this.next >= 0 ? this.center(this.next) : null, arrow: this.arrow };
  }

  // ---------------------------------------------------------------- bots
  /** What bot `b` should do (see Flags.job); stay: inside the area, does not leave it to chase somebody. */
  job(b, me) {
    const g = this.g, i = b.id, [c, r] = g.cellOf(me.x, me.y), cell = r * g.M.cols + c, cs = C.cell_size;
    const leave = this.next >= 0 && this.way(this.next)[cell] * cs / C.tank_speed * 1.4 >= this.left, k = leave ? this.next : this.at;
    const inside = this.inside(k, me.x, me.y);
    if (hasTeams(g.opt.mode) && !leave && this.holder === this.team(i)) { // every fourth bot guards the ways in while its team holds the area
      const n = g.slots.filter((s, q) => s && g.bots[q] && s.team === this.team(i) && q < i).length;
      if (n % 4 === 3) return this.post(b, me, k, 'guard', () => { const d = this.way(k), l = []; d.forEach((v, q) => { if (v >= 3 && v <= 5 && !this.inside(k, ...g.cellCenter([q % g.M.cols, Math.floor(q / g.M.cols)]))) l.push(q); }); return l; }, false);
    }
    const [yc, yr] = this.yards[k];
    return { ...this.post(b, me, k, 'in', () => [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => (yr + y) * g.M.cols + yc + x)), !inside), stay: inside };
  }
  /** A place out of cells(), another one after a few seconds: nobody stands still for long. */
  post(b, me, k, what, cells, urgent) {
    const g = this.g, key = what + k;
    if (!b.post || b.post.key !== key || b.t > b.postT) {
      const l = cells(), q = l[g.rng.range(l.length)], [x, y] = g.cellCenter([q % g.M.cols, Math.floor(q / g.M.cols)]);
      b.post = { x, y, key }; b.postT = b.t + 2 + g.rng.random() * 3;
      if (urgent) b.postT += 6;
    }
    return { x: b.post.x, y: b.post.y, urgent, tank: false };
  }
}

/** Opens yards of 3 x 3 cells with several ways in, spread over the maze M. Returns their center cells.
 *  yards: the ones to open instead, when the maze changes during the match. */
export function carveYards(M, rng, yards = []) {
  const { cols, rows } = M, count = clamp(Math.round(cols * rows / 90), 3, 24), given = yards.length;
  for (let tries = 0; !given && yards.length < count && tries < 200; tries++) {
    let best = null, bd = 3; // at least one cell between two yards
    for (let n = 0; n < 24; n++) {
      const c = 1 + rng.range(cols - 2), r = 1 + rng.range(rows - 2), gap = Math.min(Infinity, ...yards.map(([a, b]) => Math.max(Math.abs(a - c), Math.abs(b - r))));
      if (gap > bd) { bd = gap; best = [c, r]; }
    }
    if (best) yards.push(best); else if (yards.length < 3) yards.length = 0;
  }
  for (const [c, r] of yards) {
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) {
      if (x <= c) M.east[y * cols + x] = 0;
      if (y <= r) M.south[y * cols + x] = 0;
    }
    const sides = [ // the walls around it: [grid, cell]
      c > 1 && [-1, 0, 1].map(d => [M.east, (r + d) * cols + c - 2]), c < cols - 2 && [-1, 0, 1].map(d => [M.east, (r + d) * cols + c + 1]),
      r > 1 && [-1, 0, 1].map(d => [M.south, (r - 2) * cols + c + d]), r < rows - 2 && [-1, 0, 1].map(d => [M.south, (r + 1) * cols + c + d]),
    ].filter(Boolean), all = sides.flat(), open = () => all.filter(([g, k]) => !g[k]).length;
    for (const s of sides) if (s.every(([g, k]) => g[k])) { const [g, k] = s[rng.range(3)]; g[k] = 0; }
    rng.shuffle(all);
    for (const [g, k] of all) if (open() < 4) g[k] = 0;
  }
  return yards;
}
