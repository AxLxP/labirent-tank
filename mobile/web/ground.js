// The look of the map: themes, floor, walls with depth, craters. The floor and the walls are painted once per round
// into a picture (big maps: also into tiles, see Ground); every frame only copies the visible part of it. That costs less than drawing them again.
import { C } from './engine/settings.js';

// floor, spots: two shades of soft stains; top/side/edge: a wall's upper face, its shaded side, its bright rim;
// track: color and strength of track marks, how long they stay (s), band: with ruts; dust, crater: colors of an explosion's
// remains; rim: thin light outline of tanks and bullets where the floor is too dark for dark ones.
export const THEMES = [
  { floor: '#ece6d6', spots: ['#e2dac6', '#f3eee1'], top: '#4b5261', side: '#262b36', edge: '#8a93a5', track: ['#6b5f48', 0.28, 5, false], dust: '#8d8676', crater: ['#5b5346', '#3a352d'] },
  { floor: '#e6d2a4', spots: ['#dbc48f', '#efdfb8'], top: '#a56d47', side: '#6b3f26', edge: '#e0b088', track: ['#9c7840', 0.42, 12, true], dust: '#c9ab72', crater: ['#a5834e', '#6f5330'] },
  { floor: '#e8eff5', spots: ['#d9e4ee', '#f6fafd'], top: '#6787aa', side: '#3a5676', edge: '#bcd8ee', track: ['#86a0bb', 0.5, 14, true], dust: '#ffffff', crater: ['#a39788', '#5d5146'] },
  { floor: '#b3c48f', spots: ['#a5b87f', '#bfcf9d'], top: '#7c8081', side: '#474c4d', edge: '#c3c8c8', track: ['#5f7440', 0.42, 12, true], dust: '#a08f6b', crater: ['#8a6d48', '#584227'] },
  { floor: '#4b5574', spots: ['#434c69', '#54607f'], top: '#232a42', side: '#11152a', edge: '#86a6ff', track: ['#262d45', 0.55, 8, false], dust: '#8c97b5', crater: ['#2c3249', '#171b2b'], rim: 'rgba(235,240,255,0.75)' },
];
const TAU = Math.PI * 2, PAD = 6, MAX_SIDE = 4096, MAX_AREA = 8e6;
const FAR_AREA = 3e6, TILE = 640, TILES = 20; // big maps: pixels of the whole picture; side of a sharp tile, how many are kept
const BLOCK = 4 * 40, REACH = 64;             // the floor's details are strewn block by block; they reach this far out of it

function random(seed) { let s = (seed * 7919 + 17) % 4294967296; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** Paints the floor of the part x0..x1, y0..y1. Every block of the floor has its own random numbers, so the parts fit together. */
function paintFloor(c, W, H, kind, n, x0 = 0, y0 = 0, x1 = W, y1 = H) {
  const th = THEMES[kind];
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  if (x1 <= x0 || y1 <= y0) return;
  c.fillStyle = th.floor; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  c.save(); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
  /** f(x, y, rnd, i) for perCell places per 40 x 40 units; salt: a different number for every kind of detail. */
  const strew = (salt, perCell, f) => {
    for (let by = Math.floor((y0 - REACH) / BLOCK); by * BLOCK < y1 + REACH; by++) for (let bx = Math.floor((x0 - REACH) / BLOCK); bx * BLOCK < x1 + REACH; bx++) {
      const rnd = random(Math.imul(Math.imul(n + 1, 73856093) ^ Math.imul(bx + 9, 19349663) ^ Math.imul(by + 9, 83492791) ^ Math.imul(salt, 50331653), 0x9E3779B1) >>> 0);
      for (let i = 0; i < perCell * 16; i++) f((bx + rnd()) * BLOCK, (by + rnd()) * BLOCK, rnd, i);
    }
  };
  const lines = (salt, per, color, width, alpha, f) => { c.strokeStyle = color; c.lineWidth = width; c.globalAlpha = alpha; c.beginPath(); strew(salt, per, f); c.stroke(); };
  const dots = (salt, per, color, alpha, r0, r1) => { c.fillStyle = color; c.globalAlpha = alpha; c.beginPath(); strew(salt, per, (x, y, rnd) => { const r = r0 + rnd() * (r1 - r0); c.moveTo(x + r, y); c.ellipse(x, y, r, r * 0.75, 0, 0, TAU); }); c.fill(); };
  c.globalAlpha = 0.75;
  strew(1, 0.7, (x, y, rnd, i) => { const r = 18 + rnd() * 45; c.drawImage(softSprite(th.spots[i % 2]), x - r, y - r, 2 * r, 2 * r); }); // soft stains
  const crack = (x, y, rnd) => { let a = rnd() * TAU; c.moveTo(x, y); for (let k = 0; k < 4; k++) { a += (rnd() - 0.5) * 1.6; x += Math.cos(a) * 5; y += Math.sin(a) * 5; c.lineTo(x, y); } };
  if (kind === 0) { lines(2, 0.25, '#8f8468', 0.5, 0.3, crack); dots(3, 1.2, '#a89c80', 0.28, 0.4, 1); }
  else if (kind === 1) { // wind ripples and pebbles
    lines(2, 1.3, '#b3935a', 0.7, 0.3, (x, y, rnd) => { const l = 7 + rnd() * 10; c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 3, x + l, y); });
    dots(3, 0.7, '#8d6c42', 0.4, 0.5, 1.3);
  } else if (kind === 2) { // drifts and glitter
    lines(2, 0.8, '#a9c0d6', 0.8, 0.35, (x, y, rnd) => { const l = 9 + rnd() * 14; c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y + 4, x + l, y - 1); });
    dots(3, 1.6, '#ffffff', 0.9, 0.3, 0.8);
  } else if (kind === 3) { // tufts of grass
    const tuft = (x, y, rnd) => { for (const d of [-1.6, 0, 1.6]) { c.moveTo(x + d * 0.5, y); c.lineTo(x + d, y - 2.4 - rnd() * 1.6); } };
    lines(2, 2.2, '#6f8a48', 0.7, 0.55, tuft); lines(3, 1.6, '#d3e0ae', 0.6, 0.6, tuft);
  } else { lines(2, 0.3, '#2b3350', 0.6, 0.6, crack); dots(3, 1, '#8d9cc4', 0.35, 0.3, 0.8); }
  c.globalAlpha = 1; c.strokeStyle = kind === 4 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)'; c.lineWidth = 1; c.beginPath();
  for (let x = C.cell_size; x < W; x += C.cell_size) if (x > x0 - 1 && x < x1 + 1) { c.moveTo(x, y0); c.lineTo(x, y1); }
  for (let y = C.cell_size; y < H; y += C.cell_size) if (y > y0 - 1 && y < y1 + 1) { c.moveTo(x0, y); c.lineTo(x1, y); }
  c.stroke(); c.restore();
}

/** depth 0: flat, 1: light, 2: strong. The wall's rectangle is exactly where bullets bounce: rim, side and top all lie
 *  inside it, only the soft shadow on the floor is outside. */
function paintWalls(c, walls, kind, depth, scale) {
  const th = THEMES[kind], all = new Path2D();
  for (const w of walls) all.rect(...w);
  const cut = (color, l, t, r, b) => { c.fillStyle = color; for (const [x, y, w, h] of walls) c.fillRect(x + l, y + t, w - l - r, h - t - b); };
  c.save();
  c.shadowColor = `rgba(0,0,0,${[0.25, 0.26, 0.28][depth]})`; // shadow sizes are in pixels
  c.shadowOffsetX = c.shadowOffsetY = [1.5, 2.4, 3.8][depth] * scale; c.shadowBlur = [0, 2.5, 5][depth] * scale;
  c.fillStyle = depth ? th.side : th.top; c.fill(all);
  c.restore();
  const d = [0, 1.1, 1.9][depth], e = kind === 4 ? 0.7 : depth ? 0.6 : 0;
  if (kind === 4) { cut(th.edge, 0, 0, 0, 0); if (depth) cut(th.side, e, e, e, e); } // night: bright all around
  else if (e) cut(th.edge, 0, 0, d, d);
  cut(th.top, e, e, Math.max(d, kind === 4 ? e : 0), Math.max(d, kind === 4 ? e : 0));
}

/** The picture of one round. On a big map the whole picture would need too much memory: it gets a coarse one, and the part
 *  around the camera is painted sharply in tiles, one per frame. Until a tile is ready the coarse picture shows. */
export class Ground {
  constructor() { this.canvas = null; this.key = ''; this.tiles = new Map(); this.spare = []; this.sharpNow = false; }
  /** n: a different number for every maze of this page, also in the next game. scale: pixels per world unit wanted. */
  update(maze, n, W, H, kind, depth, scale) {
    const w0 = W + 2 * PAD, h0 = H + 2 * PAD, fit = (area) => Math.min(scale, MAX_SIDE / w0, MAX_SIDE / h0, Math.sqrt(area / (w0 * h0)));
    const big = fit(MAX_AREA) < scale * 0.99, s = fit(big ? FAR_AREA : MAX_AREA), key = [n, W, H, kind, depth, s, scale].join();
    this.sharpNow = false; this.ready = true;
    if (key === this.key) return;
    this.key = key; this.s = s; this.big = big; this.job = { maze, n, W, H, kind, depth, scale };
    this.spare.push(...[...this.tiles.values()].map(t => t.canvas)); this.tiles.clear();
    if (!big) this.spare = [];
    const w = Math.ceil(w0 * s), h = Math.ceil(h0 * s);
    if (!this.canvas) this.canvas = canvasOf(w, h);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.paint(this.canvas, s, 0, 0);
  }
  /** Paints the part of the map that begins at pixel (left, top) of a picture with scale s. */
  paint(canvas, s, left, top) {
    const { maze, n, W, H, kind, depth } = this.job, c = canvas.getContext('2d'), x0 = left / s - PAD, y0 = top / s - PAD, x1 = x0 + canvas.width / s, y1 = y0 + canvas.height / s;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#1d2128'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(s, 0, 0, s, PAD * s - left, PAD * s - top);
    paintFloor(c, W, H, kind, n, x0, y0, x1, y1);
    paintWalls(c, maze.walls.filter(([x, y, w, h]) => x < x1 + 8 && x + w > x0 - 8 && y < y1 + 8 && y + h > y0 - 8), kind, depth, s);
  }
  /** Call before copy() in the close view: x0..x1, y0..y1 is what the screen shows. */
  sharpen(x0, y0, x1, y1) {
    if (!this.big) return;
    this.sharpNow = true;
    const { W, H, scale: s } = this.job, at = (v, n) => Math.max(0, Math.min(Math.ceil((n + 2 * PAD) * s / TILE) - 1, Math.floor((v + PAD) * s / TILE)));
    const wanted = (m) => { const out = []; for (let j = at(y0 - m, H); j <= at(y1 + m, H); j++) for (let i = at(x0 - m, W); i <= at(x1 + m, W); i++) out.push([i, j]); return out; };
    const seen = wanted(0), missing = (list) => list.find(([i, j]) => !this.tiles.has(i + ',' + j));
    for (const [i, j] of seen) { const k = i + ',' + j, t = this.tiles.get(k); if (t) { this.tiles.delete(k); this.tiles.set(k, t); } } // the oldest ones stay in front
    const next = missing(seen) || missing(wanted(45));
    this.ready = !seen.some(([i, j]) => !this.tiles.has(i + ',' + j) && (i !== next[0] || j !== next[1])); // everything on the screen is sharp after this
    if (!next) return;
    const [i, j] = next;
    if (this.tiles.size >= Math.max(TILES, seen.length + 8)) { const [k, t] = this.tiles.entries().next().value; this.tiles.delete(k); this.spare.push(t.canvas); }
    const canvas = this.spare.pop() || canvasOf(TILE + 2, TILE + 2); // 2 pixels more, so that no seam shows between two tiles
    this.paint(canvas, s, i * TILE, j * TILE);
    this.tiles.set(i + ',' + j, { canvas });
  }
  /** Copies the part x0..x1, y0..y1 of the map to the same place. */
  copy(c, x0, y0, x1, y1) {
    const from = (canvas, s, left, top, a, b, d, e) => { // whole pixels of a picture that begins at (left, top)
      const l = Math.max(0, Math.floor(a - left)), t = Math.max(0, Math.floor(b - top)), r = Math.min(canvas.width, Math.ceil(d - left)), u = Math.min(canvas.height, Math.ceil(e - top));
      if (r > l && u > t) c.drawImage(canvas, l, t, r - l, u - t, (l + left) / s - PAD, (t + top) / s - PAD, (r - l) / s, (u - t) / s);
    };
    const all = () => from(this.canvas, this.s, 0, 0, (x0 + PAD) * this.s, (y0 + PAD) * this.s, (x1 + PAD) * this.s, (y1 + PAD) * this.s);
    if (!this.sharpNow) { all(); return; }
    const s = this.job.scale, a = (x0 + PAD) * s, b = (y0 + PAD) * s, d = (x1 + PAD) * s, e = (y1 + PAD) * s, list = [];
    let whole = true;
    for (let j = Math.floor(b / TILE); j * TILE < e; j++) for (let i = Math.floor(a / TILE); i * TILE < d; i++) {
      const t = this.tiles.get(i + ',' + j);
      if (t) list.push([t.canvas, i * TILE, j * TILE]); else whole = false;
    }
    if (!whole) all();
    for (const [canvas, left, top] of list) from(canvas, s, left, top, a, b, d, e);
  }
}

// ---------------- What an explosion leaves behind ----------------
export const VARIANTS = 3, CRATER_R = 24;
const sprites = {};
/** Torn-up ground: scattered clods, a ring of thrown-up earth and a dark middle. */
export function craterSprite(kind, n) {
  const key = 'c' + kind + n;
  if (sprites[key]) return sprites[key];
  const size = 160, cv = canvasOf(size, size), c = cv.getContext('2d'), rnd = random(kind * 10 + n + 3), [ring, middle] = THEMES[kind].crater;
  c.translate(size / 2, size / 2); c.scale(size / 2 / CRATER_R, size / 2 / CRATER_R);
  const blob = (r, rough) => { c.beginPath(); for (let k = 0; k < 18; k++) { const a = k / 18 * TAU, q = r * (1 - rough / 2 + rnd() * rough); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); };
  c.fillStyle = ring; c.globalAlpha = 0.45;
  for (let k = 0; k < 34; k++) { const a = rnd() * TAU, d = 9 + rnd() * 13, r = 0.4 + rnd() * 1.1; c.beginPath(); c.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 1.8, r, a, 0, TAU); c.fill(); }
  c.globalAlpha = 0.3; blob(14, 0.5); c.globalAlpha = 0.4; blob(10.5, 0.4);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 9);
  g.addColorStop(0, middle); g.addColorStop(1, middle + '00');
  c.globalAlpha = 0.6; c.fillStyle = g; c.fillRect(-9, -9, 18, 18);
  return (sprites[key] = cv);
}
/** A soft round cloud of the given color. */
export function softSprite(color) {
  if (sprites[color]) return sprites[color];
  const cv = canvasOf(64, 64), c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, color); g.addColorStop(0.5, color + '88'); g.addColorStop(1, color + '00');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return (sprites[color] = cv);
}
