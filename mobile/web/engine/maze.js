// Port of labirent_tank/maze.py: 5 maze algorithms + braiding (opening dead ends into loops).
// The maze is { cols, rows, east, south }: flat arrays, 1 = wall between a cell and its right / lower neighbor.
import { DIRS, clamp, bfs } from './physics.js';

export const ALGO_COUNT = 5;

/** Random source with the few functions the game needs; tests pass their own `random`. */
export class Rng {
  constructor(random = Math.random) { this.random = random; }
  range(n) { return Math.floor(this.random() * n); }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = this.range(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  }
}

class Grid {
  constructor(cols, rows, filled, rng) {
    this.cols = cols; this.rows = rows; this.rng = rng;
    this.east = new Uint8Array(cols * rows); this.south = new Uint8Array(cols * rows);
    if (filled) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        this.east[r * cols + c] = c < cols - 1 ? 1 : 0; this.south[r * cols + c] = r < rows - 1 ? 1 : 0;
      }
    }
  }
  // cells are numbers: row * cols + column
  side(a, b) { // the array and index of the wall between two neighbors
    const lo = Math.min(a, b);
    return [Math.abs(a - b) === 1 && this.cols > 1 ? this.east : this.south, lo];
  }
  wall(a, b) { const [s, i] = this.side(a, b); return s[i] === 1; }
  carve(a, b) { const [s, i] = this.side(a, b); s[i] = 0; }
  neighbors(a) {
    const c = a % this.cols, r = (a - c) / this.cols, out = [];
    for (const [dc, dr] of DIRS) {
      if (c + dc >= 0 && c + dc < this.cols && r + dr >= 0 && r + dr < this.rows) out.push(a + dr * this.cols + dc);
    }
    return out;
  }
  openCount(a) { return this.neighbors(a).filter(b => !this.wall(a, b)).length; }
  randomCell() { const c = this.rng.range(this.cols); return this.rng.range(this.rows) * this.cols + c; }

  // picks the newest cell with probability pickNewest, otherwise a random one (1: recursive backtracker)
  growingTree(pickNewest) {
    const vis = new Uint8Array(this.cols * this.rows), active = [this.randomCell()];
    vis[active[0]] = 1;
    while (active.length) {
      let i = active.length - 1;
      if (this.rng.random() >= pickNewest) i = this.rng.range(active.length);
      const cur = active[i], opts = this.neighbors(cur).filter(n => !vis[n]);
      if (!opts.length) { active.splice(i, 1); continue; }
      const n = opts[this.rng.range(opts.length)];
      this.carve(cur, n); vis[n] = 1; active.push(n);
    }
  }

  // randomized Prim: connects a random frontier cell to the maze
  prim() {
    const inside = new Uint8Array(this.cols * this.rows), front = new Uint8Array(this.cols * this.rows), frontier = [];
    const add = (c) => {
      inside[c] = 1;
      for (const n of this.neighbors(c)) if (!inside[n] && !front[n]) { front[n] = 1; frontier.push(n); }
    };
    add(this.randomCell());
    while (frontier.length) {
      const i = this.rng.range(frontier.length), f = frontier[i];
      frontier[i] = frontier[frontier.length - 1]; frontier.pop();
      const ins = this.neighbors(f).filter(n => inside[n]);
      this.carve(f, ins[this.rng.range(ins.length)]);
      add(f);
    }
  }

  // Kruskal: shuffle all walls, remove the ones separating different sets
  kruskal() {
    const parent = Array.from({ length: this.cols * this.rows }, (_, i) => i), edges = [];
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const a = r * this.cols + c;
      if (c < this.cols - 1) edges.push([a, a + 1]);
      if (r < this.rows - 1) edges.push([a, a + this.cols]);
    }
    this.rng.shuffle(edges);
    for (const [a, b] of edges) {
      const ra = find(a), rb = find(b);
      if (ra !== rb) { parent[ra] = rb; this.carve(a, b); }
    }
  }

  // recursive division: walls with one door split open space; small areas sometimes stay rooms
  division() {
    const stack = [[0, 0, this.cols, this.rows]];
    while (stack.length) {
      const [x, y, w, h] = stack.pop();
      if (w < 2 || h < 2) continue;
      if (w * h <= 6 && this.rng.random() < 0.35) continue;
      if (h > w || (h === w && this.rng.range(2) === 0)) {
        const k = y + this.rng.range(h - 1), gap = x + this.rng.range(w);
        for (let c = x; c < x + w; c++) this.south[k * this.cols + c] = c !== gap ? 1 : 0;
        stack.push([x, k + 1, w, y + h - k - 1], [x, y, w, k - y + 1]);
      } else {
        const k = x + this.rng.range(w - 1), gap = y + this.rng.range(h);
        for (let r = y; r < y + h; r++) this.east[r * this.cols + k] = r !== gap ? 1 : 0;
        stack.push([k + 1, y, x + w - k - 1, h], [x, y, k - x + 1, h]);
      }
    }
  }

  // opens a new passage at some of the dead ends to create loops
  braid(p) {
    const order = Array.from({ length: this.cols * this.rows }, (_, i) => i);
    this.rng.shuffle(order);
    for (const a of order) {
      if (this.openCount(a) !== 1 || this.rng.random() >= p) continue;
      let walled = this.neighbors(a).filter(b => this.wall(a, b));
      const dead = walled.filter(b => this.openCount(b) === 1);
      if (dead.length) walled = dead; // connecting two dead ends is the most effective
      if (walled.length) this.carve(a, walled[this.rng.range(walled.length)]);
    }
  }
}

export function generate(cols, rows, algo, braidChance, rng) {
  const g = new Grid(cols, rows, algo !== 4, rng);
  if (algo === 0) g.growingTree(1);
  else if (algo === 1) g.prim();
  else if (algo === 2) g.kruskal();
  else if (algo === 3) g.growingTree(0.5);
  else g.division();
  g.braid(braidChance);
  return { cols, rows, east: g.east, south: g.south };
}

/** Wall rectangles [x, y, w, h]; consecutive pieces on the same line are merged into one. */
export function buildWalls(M, cell, t) {
  const { cols, rows, east, south } = M, W = cols * cell, H = rows * cell, h = t / 2;
  const walls = [[-h, -h, W + t, t], [-h, H - h, W + t, t], [-h, -h, t, H + t], [W - h, -h, t, H + t]];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      if (!south[r * cols + c]) continue;
      const c0 = c;
      while (c < cols && south[r * cols + c]) c++;
      walls.push([c0 * cell - h, (r + 1) * cell - h, (c - c0) * cell + t, t]);
    }
  }
  for (let c = 0; c < cols - 1; c++) {
    for (let r = 0; r < rows; r++) {
      if (!east[r * cols + c]) continue;
      const r0 = r;
      while (r < rows && east[r * cols + c]) r++;
      walls.push([(c + 1) * cell - h, r0 * cell - h, t, (r - r0) * cell + t]);
    }
  }
  return walls;
}

/** Capture the flag: the right half mirrors the left one, so both teams have the same way. Around each base is an open
 *  yard of 3 x 3 cells with several exits. row: where the bases have to be. Returns the maze and the two base cells. */
export function generateMirrored(cols, rows, algo, braidChance, rng, row = -1) {
  const half = cols / 2, g = new Grid(half, rows, true, rng), L = generate(half, rows, algo, braidChance, rng);
  g.east = L.east; g.south = L.south;
  const br = row >= 0 ? row : clamp(Math.floor(rows / 2) + rng.range(5) - 2, 1, rows - 2), at = (c, r) => r * half + c, border = [];
  for (let r = br - 1; r <= br + 1; r++) {
    g.carve(at(0, r), at(1, r)); g.carve(at(1, r), at(2, r));
    border.push([at(2, r), at(3, r)]);
  }
  for (let c = 0; c < 3; c++) {
    g.carve(at(c, br - 1), at(c, br)); g.carve(at(c, br), at(c, br + 1));
    if (br > 1) border.push([at(c, br - 1), at(c, br - 2)]);
    if (br < rows - 2) border.push([at(c, br + 1), at(c, br + 2)]);
  }
  rng.shuffle(border);
  for (const [a, b] of border) if (border.filter(([p, q]) => !g.wall(p, q)).length < 4) g.carve(a, b);
  const M = { cols, rows, east: new Uint8Array(cols * rows), south: new Uint8Array(cols * rows) };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < half; c++) {
      const s = g.south[at(c, r)], e = c < half - 1 ? g.east[at(c, r)] : 1;
      M.south[r * cols + c] = M.south[r * cols + cols - 1 - c] = s;
      M.east[r * cols + c] = M.east[r * cols + cols - 2 - c] = e;
    }
  }
  const middle = Array.from({ length: rows }, (_, r) => r);
  rng.shuffle(middle);
  for (const r of middle.slice(0, Math.max(3, Math.round(rows / 3)))) M.east[r * cols + half - 1] = 0;
  // the way from base to base must not be too long: opens the walls where a shortcut makes it just short enough
  const longest = Math.round(cols * 1.4);
  for (let n = 0; ; n++) {
    const a = bfs(M, 1, br), b = bfs(M, cols - 2, br), found = [];
    if (a[br * cols + cols - 2] <= longest) break;
    if (n === 8) return generateMirrored(cols, rows, algo, braidChance, rng, row); // rare: hardly gets any shorter
    for (let k = 0; k < cols * rows; k++) {
      for (const [side, o] of [[M.east, k + 1], [M.south, k + cols]]) if (side[k]) found.push([Math.min(a[k] + b[o], a[o] + b[k]) + 1, side, k]);
    }
    found.sort((p, q) => p[0] - q[0]);
    const good = found.filter(([v]) => v > longest - 5 && v <= longest), [, side, k] = good.length ? good[rng.range(good.length)] : found[0], c = k % cols;
    side[k] = side[k - c + (side === M.east ? cols - 2 - c : cols - 1 - c)] = 0;
  }
  return { M, bases: [[1, br], [cols - 2, br]] };
}
