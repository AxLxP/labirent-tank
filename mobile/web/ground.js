// The look of the map: themes, floor, walls with depth, craters. The floor and the walls are painted once per round
// into one picture; every frame only copies the visible part of it. That costs less than drawing them again.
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

function random(seed) { let s = seed * 7919 + 17; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function paintFloor(c, W, H, kind, rnd) {
  const th = THEMES[kind], cells = W * H / (C.cell_size * C.cell_size);
  c.fillStyle = th.floor; c.fillRect(0, 0, W, H);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  const at = () => [rnd() * W, rnd() * H];
  const lines = (n, color, width, alpha, f) => { c.strokeStyle = color; c.lineWidth = width; c.globalAlpha = alpha; c.beginPath(); for (let i = 0; i < n; i++) f(...at()); c.stroke(); };
  const dots = (n, color, alpha, r0, r1) => { c.fillStyle = color; c.globalAlpha = alpha; c.beginPath(); for (let i = 0; i < n; i++) { const [x, y] = at(), r = r0 + rnd() * (r1 - r0); c.moveTo(x + r, y); c.ellipse(x, y, r, r * 0.75, 0, 0, TAU); } c.fill(); };
  for (let i = 0; i < cells * 0.7; i++) { // soft stains
    const [x, y] = at(), r = 18 + rnd() * 45, g = c.createRadialGradient(x, y, 0, x, y, r), color = th.spots[i % 2];
    g.addColorStop(0, color); g.addColorStop(1, color + '00');
    c.globalAlpha = 0.75; c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const crack = (x, y) => { let a = rnd() * TAU; c.moveTo(x, y); for (let k = 0; k < 4; k++) { a += (rnd() - 0.5) * 1.6; x += Math.cos(a) * 5; y += Math.sin(a) * 5; c.lineTo(x, y); } };
  if (kind === 0) { lines(cells * 0.25, '#8f8468', 0.5, 0.3, crack); dots(cells * 1.2, '#a89c80', 0.28, 0.4, 1); }
  else if (kind === 1) { // wind ripples and pebbles
    lines(cells * 1.3, '#b3935a', 0.7, 0.3, (x, y) => { const l = 7 + rnd() * 10; c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 3, x + l, y); });
    dots(cells * 0.7, '#8d6c42', 0.4, 0.5, 1.3);
  } else if (kind === 2) { // drifts and glitter
    lines(cells * 0.8, '#a9c0d6', 0.8, 0.35, (x, y) => { const l = 9 + rnd() * 14; c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y + 4, x + l, y - 1); });
    dots(cells * 1.6, '#ffffff', 0.9, 0.3, 0.8);
  } else if (kind === 3) { // tufts of grass
    const tuft = (x, y) => { for (const d of [-1.6, 0, 1.6]) { c.moveTo(x + d * 0.5, y); c.lineTo(x + d, y - 2.4 - rnd() * 1.6); } };
    lines(cells * 2.2, '#6f8a48', 0.7, 0.55, tuft); lines(cells * 1.6, '#d3e0ae', 0.6, 0.6, tuft);
  } else { lines(cells * 0.3, '#2b3350', 0.6, 0.6, crack); dots(cells * 1, '#8d9cc4', 0.35, 0.3, 0.8); }
  c.globalAlpha = 1; c.strokeStyle = kind === 4 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)'; c.lineWidth = 1; c.beginPath();
  for (let x = C.cell_size; x < W; x += C.cell_size) { c.moveTo(x, 0); c.lineTo(x, H); }
  for (let y = C.cell_size; y < H; y += C.cell_size) { c.moveTo(0, y); c.lineTo(W, y); }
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

/** The picture of one round. scale: pixels per world unit wanted; less on big maps, to save memory. */
export class Ground {
  constructor() { this.canvas = null; this.key = ''; }
  /** n: a different number for every maze of this page, also in the next game. */
  update(maze, n, W, H, kind, depth, scale) {
    const s = Math.min(scale, MAX_SIDE / (W + 2 * PAD), MAX_SIDE / (H + 2 * PAD), Math.sqrt(MAX_AREA / ((W + 2 * PAD) * (H + 2 * PAD))));
    const key = [n, W, kind, depth, s].join();
    if (key === this.key) return;
    this.key = key; this.s = s;
    const w = Math.ceil((W + 2 * PAD) * s), h = Math.ceil((H + 2 * PAD) * s);
    if (!this.canvas) this.canvas = canvasOf(w, h);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const c = this.canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#1d2128'; c.fillRect(0, 0, w, h);
    c.setTransform(s, 0, 0, s, PAD * s, PAD * s);
    paintFloor(c, W, H, kind, random(n + 1));
    paintWalls(c, maze.walls, kind, depth, s);
  }
  /** Copies the part x0..x1, y0..y1 of the map to the same place. */
  copy(c, x0, y0, x1, y1) {
    const s = this.s, l = Math.max(0, Math.floor((x0 + PAD) * s)), t = Math.max(0, Math.floor((y0 + PAD) * s));
    const r = Math.min(this.canvas.width, Math.ceil((x1 + PAD) * s)), b = Math.min(this.canvas.height, Math.ceil((y1 + PAD) * s));
    if (r > l && b > t) c.drawImage(this.canvas, l, t, r - l, b - t, l / s - PAD, t / s - PAD, (r - l) / s, (b - t) / s);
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
