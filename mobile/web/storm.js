// Bad weather that suddenly comes up and shortens the sight: the game (host) decides when, the theme decides what.
// Two prepared pictures (haze with a clear middle, streaks that move with the wind) are copied to the screen.
import { STORM_VIEW } from './engine/settings.js';

// by theme; haze color, streaks: color, number, length, direction (dx, dy per second in world units)
const RAIN = { name: 'rain', haze: [74, 86, 102], line: 'rgba(205,225,250,0.55)', n: 46, len: 26, wind: [-90, 520] };
const KINDS = [RAIN,
  { name: 'sand', haze: [201, 163, 98], line: 'rgba(255,236,190,0.5)', n: 60, len: 30, wind: [-560, 70] },
  { name: 'snow', haze: [226, 235, 243], line: 'rgba(255,255,255,0.95)', n: 80, len: 5, wind: [-330, 170] },
  RAIN,
  { name: 'fog', haze: [122, 134, 160], line: '', n: 0, len: 0, wind: [-24, 6] }];
export const stormName = (theme) => (KINDS[theme] || RAIN).name;

const TILE = 256, HAZE = 0.95, cache = {};
function picture(key, size, paint) {
  if (!cache[key]) { const cv = document.createElement('canvas'); cv.width = cv.height = size; paint(cv.getContext('2d')); cache[key] = cv; }
  return cache[key];
}
const hazePicture = (k) => picture('h' + k.name, 256, (c) => {
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 127), rgb = k.haze.join();
  for (const [at, a] of [[0, 0.05], [0.42, 0.12], [0.62, 0.45], [0.82, 0.82], [1, HAZE]]) g.addColorStop(at, `rgba(${rgb},${a})`);
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
});
const tilePicture = (k) => picture('t' + k.name, TILE, (c) => {
  const len = Math.hypot(...k.wind), dx = k.wind[0] / len, dy = k.wind[1] / len;
  const wrap = (f) => { for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) f(ox, oy); };
  if (!k.n) { // fog: big soft clouds
    for (let i = 0; i < 9; i++) {
      const x = Math.random() * TILE, y = Math.random() * TILE, r = 40 + Math.random() * 50;
      wrap((ox, oy) => { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, 'rgba(200,210,230,0.16)'); g.addColorStop(1, 'rgba(200,210,230,0)'); c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); });
    }
    return;
  }
  c.strokeStyle = k.line; c.lineCap = 'round';
  for (let i = 0; i < k.n; i++) {
    const x = Math.random() * TILE, y = Math.random() * TILE, l = k.len * (0.5 + Math.random()); c.lineWidth = 0.7 + Math.random() * (k.name === 'snow' ? 2.2 : 0.8);
    c.beginPath(); wrap((ox, oy) => { c.moveTo(x + ox, y + oy); c.lineTo(x + ox - dx * l, y + oy - dy * l); }); c.stroke();
  }
});

/** World coordinates; x0..y1: the visible part. at: [x, y] of the tank whose sight it is, or null for the whole map. W, H: map size. */
export function drawStorm(c, theme, level, at, x0, y0, x1, y1, time, W, H) {
  const k = KINDS[theme] || RAIN, w = x1 - x0, h = y1 - y0;
  c.save(); c.globalAlpha = level;
  c.fillStyle = `rgb(${k.haze.join()})`; c.beginPath(); // past the edge of the map there is nothing to see: only haze, no dark hole
  c.rect(x0, y0, w, h); c.rect(0, 0, W, H); c.save(); c.clip('evenodd'); c.fillRect(x0, y0, w, h); c.restore();
  c.fillStyle = `rgba(${k.haze.join()},${at ? HAZE : 0.3})`;
  if (at) {
    const R = STORM_VIEW, l = at[0] - R, r = at[0] + R, t = at[1] - R, b = at[1] + R;
    c.beginPath(); c.rect(x0, y0, w, h); c.rect(l, t, 2 * R, 2 * R); c.fill('evenodd');
    c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    c.drawImage(hazePicture(k), l, t, r - l, b - t);
  } else c.fillRect(x0, y0, w, h);
  const tile = tilePicture(k);
  for (const [size, speed, alpha] of [[190, 1, 1], [120, 0.6, 0.6]]) { // a near and a far layer
    const mod = (v) => ((v % size) + size) % size, ox = mod(k.wind[0] * speed * time), oy = mod(k.wind[1] * speed * time);
    c.globalAlpha = level * alpha;
    for (let x = Math.floor((x0 - ox) / size) * size + ox; x < x1; x += size) for (let y = Math.floor((y0 - oy) / size) * size + oy; y < y1; y += size) c.drawImage(tile, x, y, size, size);
  }
  c.restore();
}
