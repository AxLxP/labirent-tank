// Drawing: the map with everything on it, and the overview map. Tank, bullet and icon shapes are
// the same as in the PC client (labirent_tank/static/index.html).
import { reach } from './engine/mortar.js';
import { C, K_GATLING, K_SHARD, K_BOMB, K_MISSILE, K_BLAST, K_SNIPE, SNIPE_LIFE, SNIPER_TIP, TANK_SNIPER, TANK_MORTAR, PW_BLAST, PW_GATLING, PW_LASER, snipes, PW_SHIELD, PW_SPEED, PW_INVIS, PW_AIM } from './engine/settings.js';
import { buildWorld, stepBounce, stepPierce, barrelClear } from './engine/physics.js';
import { THEMES, Ground, craterSprite, softSprite, VARIANTS, CRATER_R } from './ground.js';
import { drawStorm } from './storm.js';
import { T } from './i18n.js';

export const FLAG_COLOR = ['#e0483e', '#3d84e0']; // by team, like the tanks

export const PW_COLOR = ['', '#8e44ad', '#e67e22', '#c0392b', '#d35400', '#5d6d7e', '#2e86de', '#27ae60', '#7f8fa6', '#16a085', '#c2185b'];
let ctx = null; // canvas being drawn on
let maze = null, world = null, W = 0, H = 0;
let particles = [], floaters = [], blasts = [], flashes = [], tracks = [], trails = new Map(), lastTrack = [], shaking = 0, kick = [0, 0];
let fx = { flash: true, trail: true, sparks: true, shake: true, tracks: true, marks: true, glow: true, themes: true, depth: 2 }; // switched in the settings
let craters = [], dust = [], closeScale = 1, dpr = 1; // closeScale: pixels per world unit in the normal view
const ground = new Ground();
/** The look on this phone: the theme comes from the host, but themes can be switched off here. */
const kind = () => (fx.themes && THEMES[maze.theme] ? maze.theme : 0);
let roster = {}, myId = -1, teamMode = false, typeOf = () => 0;

let mazeCount = 0; // maze.id starts again with every game, so it must not be the key of a stored picture
export function setMaze(m) {
  maze = m; mazeCount++; world = buildWorld(m.walls, m.cols, m.rows, C.cell_size);
  W = m.cols * C.cell_size; H = m.rows * C.cell_size;
  particles = []; floaters = []; aimCache = {};
  flashes = []; blasts = []; tracks = []; lastTrack = []; trails = new Map(); shaking = 0; kick = [0, 0]; craters = []; dust = [];
}
export function setCloseScale(s, ratio) { closeScale = s; dpr = ratio; }
/** Is the picture of the maze ready, also sharp where the screen is? */
export const mazeReady = () => ground.ready;
export const theme = () => (maze ? maze.theme : 0);
export const bases = () => (maze && maze.bases) || [];
export const mapSize = () => [W, H];
/** players: slot -> { n, c, tm }; types(slot): TANK_... */
export function setPlayers(players, me, teams, types) { roster = players; myId = me; teamMode = teams; typeOf = types; }

export const colorOf = (i) => (roster[i] ? roster[i].c : '#888888');
const darkCache = {};
function darkOf(i) {
  const c = colorOf(i);
  if (darkCache[c]) return darkCache[c];
  const n = parseInt(c.slice(1), 16), f = (v) => Math.round(v * 0.62).toString(16).padStart(2, '0');
  return (darkCache[c] = '#' + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255));
}
/** The color for writing on a dark background: dark colors are mixed with white until they can be read. */
export function textColor(c) {
  const n = parseInt(c.slice(1), 16) || 0, rgb = [n >> 16 & 255, n >> 8 & 255, n & 255];
  const light = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2], mix = Math.max(0, (95 - light) / (255 - light));
  return '#' + rgb.map(v => Math.round(v + (255 - v) * mix).toString(16).padStart(2, '0')).join('');
}
/** Yourself or a teammate: you see their invisible tanks and hidden mines. */
export const friend = (i) => i === myId || (teamMode && !!roster[i] && !!roster[myId] && roster[i].tm === roster[myId].tm);

export function drawIcon(c, kind, x, y, r) {
  const s = r / 9;
  c.save();
  c.translate(x, y);
  c.fillStyle = PW_COLOR[kind];
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.2 * s; c.stroke();
  c.fillStyle = '#fff'; c.strokeStyle = '#fff';
  c.lineWidth = 1.6 * s; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  switch (kind) {
    case 1: // laser: lightning bolt
      c.moveTo(-5 * s, 4 * s); c.lineTo(-1.5 * s, -3 * s); c.lineTo(1.5 * s, 3 * s); c.lineTo(5 * s, -4 * s); c.stroke(); break;
    case 2: // gatling: three bullets
      for (const dx of [-4, 0, 4]) { c.moveTo(dx * s + 1.6 * s, 0); c.arc(dx * s, 0, 1.6 * s, 0, Math.PI * 2); }
      c.fill(); break;
    case 3: // bomb: spiked ball
      c.arc(0, 0, 3 * s, 0, Math.PI * 2); c.fill(); c.beginPath();
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; c.moveTo(Math.cos(a) * 4 * s, Math.sin(a) * 4 * s); c.lineTo(Math.cos(a) * 6 * s, Math.sin(a) * 6 * s); }
      c.stroke(); break;
    case 4: // missile: arrow head
      c.moveTo(6 * s, 0); c.lineTo(-4 * s, -4 * s); c.lineTo(-1.5 * s, 0); c.lineTo(-4 * s, 4 * s); c.closePath(); c.fill(); break;
    case 5: // mine: ring and cross
      c.arc(0, 0, 4.8 * s, 0, Math.PI * 2); c.stroke(); c.beginPath();
      c.moveTo(-2.4 * s, -2.4 * s); c.lineTo(2.4 * s, 2.4 * s); c.moveTo(2.4 * s, -2.4 * s); c.lineTo(-2.4 * s, 2.4 * s); c.stroke(); break;
    case 6: // shield
      c.moveTo(0, -5.5 * s); c.lineTo(4.6 * s, -3.6 * s); c.quadraticCurveTo(4.6 * s, 3 * s, 0, 6 * s);
      c.quadraticCurveTo(-4.6 * s, 3 * s, -4.6 * s, -3.6 * s); c.closePath(); c.fill(); break;
    case 7: // speed: double arrow
      c.moveTo(-5 * s, -4 * s); c.lineTo(-1 * s, 0); c.lineTo(-5 * s, 4 * s);
      c.moveTo(0.5 * s, -4 * s); c.lineTo(4.5 * s, 0); c.lineTo(0.5 * s, 4 * s); c.stroke(); break;
    case 8: // invisibility: eye
      c.moveTo(-6 * s, 0); c.quadraticCurveTo(0, -6 * s, 6 * s, 0); c.quadraticCurveTo(0, 6 * s, -6 * s, 0); c.stroke();
      c.beginPath(); c.arc(0, 0, 1.9 * s, 0, Math.PI * 2); c.fill(); break;
    case 9: // aim line: bouncing path with dots at the bounces
      c.lineWidth = 1.3 * s;
      c.moveTo(-6 * s, 4.5 * s); c.lineTo(-2 * s, -4.5 * s); c.lineTo(2 * s, 4.5 * s); c.lineTo(6 * s, -4.5 * s); c.stroke();
      c.beginPath();
      for (const [px, py] of [[-6, 4.5], [-2, -4.5], [2, 4.5]]) { c.moveTo(px * s + 1.5 * s, py * s); c.arc(px * s, py * s, 1.5 * s, 0, Math.PI * 2); }
      c.fill(); break;
    case 10: // explosive bullets: a bullet that bursts at a wall
      c.fillRect(4.2 * s, -5.5 * s, 1.8 * s, 11 * s);
      c.arc(-3.6 * s, 0, 2.1 * s, 0, Math.PI * 2); c.fill(); c.beginPath(); c.lineWidth = 1.4 * s;
      for (const a of [2.1, 2.65, 3.63, 4.18]) { c.moveTo((3.4 + 2 * Math.cos(a)) * s, 2 * Math.sin(a) * s); c.lineTo((3.4 + 5.4 * Math.cos(a)) * s, 5.4 * Math.sin(a) * s); }
      c.stroke(); break;
  }
  c.restore();
}
const iconUrls = [];
export function iconUrl(k) {
  if (!iconUrls[k]) {
    const oc = document.createElement('canvas'); oc.width = oc.height = 96;
    drawIcon(oc.getContext('2d'), k, 48, 48, 44);
    iconUrls[k] = oc.toDataURL();
  }
  return iconUrls[k];
}

// ---------------- Tanks ----------------
function roundRectPath(x, y, w, h, r, c) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** Sniper tank: a long thin barrel whose end becomes a little wider. grow: for the rim around it. */
function longBarrel(c, grow = 0) {
  const w = 1.7 + grow, e = 3.1 + grow, end = SNIPER_TIP * 15;
  c.beginPath(); c.moveTo(2, -w); c.lineTo(end - 5, -w); c.lineTo(end + grow, -e); c.lineTo(end + grow, e); c.lineTo(end - 5, w); c.lineTo(2, w); c.closePath();
}
/** Mortar tank: a short thick barrel; up (0..1): how far it is raised, seen from above it becomes shorter and its mouth rounder. */
function mortarBarrel(c, up, dark, grow = 0) {
  const w = 4.4 + grow, end = 18.5 - 9 * up;
  if (grow || !dark) { c.fillRect(1, -w, end - 4, 2 * w); c.fillRect(end - 4 - grow, -5.6 - grow, 4 + 2 * grow, 11.2 + 2 * grow); return; }
  c.fillStyle = '#1d2026'; c.fillRect(2, -w - 1, end - 4, 2 * w + 2); c.fillStyle = dark; c.fillRect(2, -w, end - 4, 2 * w);
  c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(6, -w + 1.2, end - 9, 1.8); // light on the tube
  c.fillStyle = '#3a3f49'; c.fillRect(end - 4, -5.6, 4, 11.2); // the thick edge of the mouth
  c.fillStyle = '#15171b'; c.beginPath(); c.ellipse(end - 0.4, 0, 1.2 + 3.2 * up, 4.2, 0, 0, Math.PI * 2); c.fill();
  if (up > 0) { c.strokeStyle = dark; c.lineWidth = 1.7; c.globalAlpha *= up; c.stroke(); c.globalAlpha /= up; }
}
/** Its feet: out (0..1) from the four corners, like those of a crane. */
function feet(c, out, dark) {
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = sx * (9 + 10 * out), y = sy * (9 + 10 * out);
    c.lineCap = 'butt'; c.strokeStyle = '#23262c'; c.lineWidth = 4.6; c.beginPath(); c.moveTo(sx * 7, sy * 7); c.lineTo(x, y); c.stroke();
    c.strokeStyle = '#8d939d'; c.lineWidth = 2.2; c.stroke();
    if (out > 0.6) { c.fillStyle = dark; c.strokeStyle = '#23262c'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 1.5 + 3.5 * (out - 0.6) / 0.4, 0, Math.PI * 2); c.fill(); c.stroke(); }
  }
}
const part = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
/** Tank body: origin at the tank center, drawn for a 15-unit radius. type: TANK_...; dug (0..1): mortar that has set itself up. */
export function drawTankBody(c, color, dark, charge, shadow = true, rim = '', type = 0, dug = 0) {
  const mortar = type === TANK_MORTAR; if (dug > 0) feet(c, part(dug, 0, 0.6), dark);
  const sniper = type === TANK_SNIPER, tip = sniper ? SNIPER_TIP * 15 : 22;
  if (shadow) { c.fillStyle = 'rgba(0,0,0,0.18)'; roundRectPath(-12, -11, 28, 26, 4, c); c.fill(); }
  if (rim && mortar) { c.fillStyle = rim; mortarBarrel(c, part(dug, 0.4, 1), '', 1.2); }
  if (rim) { c.strokeStyle = rim; c.lineWidth = 2.4; c.strokeRect(-13, -12, 26, 24); if (sniper) { longBarrel(c); c.stroke(); } else if (!mortar) c.strokeRect(2, -2.5, 19, 5); }
  c.fillStyle = '#2b2b2b';
  c.fillRect(-13, -12, 26, 6);
  c.fillRect(-13, 6, 26, 6);
  c.fillStyle = '#555';
  for (let k = -11; k < 13; k += 5) { c.fillRect(k, -12, 1.5, 6); c.fillRect(k, 6, 1.5, 6); }
  c.fillStyle = color;
  roundRectPath(-11, -8, 22, 16, 3, c); c.fill();
  c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = dark;
  if (sniper) { longBarrel(c); c.fill(); } else if (!mortar) c.fillRect(2, -2.5, 19, 5);
  c.beginPath(); c.arc(0, 0, mortar ? 7 : 6, 0, Math.PI * 2); c.fill();
  if (mortar) { c.fillStyle = dark; mortarBarrel(c, part(dug, 0.4, 1), dark); }
  if (charge > 0) { // laser: growing light at the barrel tip
    const k = Math.max(0, 1 - charge / C.laser_charge), a0 = c.globalAlpha;
    c.fillStyle = PW_COLOR[PW_LASER]; c.globalAlpha = a0 * (0.5 + 0.5 * k);
    c.beginPath(); c.arc(tip, 0, 2 + 5 * k, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(tip, 0, 1 + 2.5 * k, 0, Math.PI * 2); c.fill();
    c.globalAlpha = a0;
  }
}

/** How far a sniper tank is with aiming (0..1, 1: it fires); t: a tank of the state. */
export const aimShare = (t) => Math.max(0, Math.min(1, 1 - (t[9] - (t[4] === PW_GATLING ? (C.sniper_burst - 1) * C.sniper_burst_rate : 0)) / Math.max(C.sniper_aim, 0.01)));
/** Everybody sees that a sniper tank aims, but not where to: a small light at the end of the barrel, brighter towards the shot. */
function glint(k, time) {
  const r = (5 + 6 * k) * (1 + 0.2 * Math.sin(time * 22)), a0 = ctx.globalAlpha;
  ctx.save(); ctx.translate(SNIPER_TIP * 15, 0); ctx.rotate(time * 1.5);
  ctx.globalAlpha = a0 * (0.6 + 0.3 * k); ctx.fillStyle = '#ff9d1e'; ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = a0; ctx.fillStyle = '#fffbe6'; ctx.beginPath();
  for (let n = 0; n < 8; n++) { const q = n % 2 ? r * 0.28 : r * 1.25; ctx.lineTo(Math.cos(n * Math.PI / 4) * q, Math.sin(n * Math.PI / 4) * q); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawTank(t, i, time, starting) {
  const [x, y, a] = t, passive = t[6], ptime = t[7], tr = C.tank_r, ts = tr / 15;
  let alpha = 1;
  if (passive === PW_INVIS) {
    if (!friend(i)) return; // an invisible opponent is not drawn at all
    alpha = 0.35;
  }
  if (i === myId) { // your own tank: a colored circle under it; it pulses at the start of a round
    ctx.fillStyle = ctx.strokeStyle = colorOf(i); ctx.lineWidth = 1.6;
    const r = tr * 1.7 + (starting ? 5 + 5 * Math.sin(time * 10) : 0);
    ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  if (passive === PW_SPEED) {
    ctx.strokeStyle = colorOf(i); ctx.lineWidth = 1.5; ctx.globalAlpha = 0.5; ctx.beginPath();
    for (const off of [-5, 0, 5]) {
      const bx = x - Math.cos(a) * tr * 1.25 - Math.sin(a) * off, by = y - Math.sin(a) * tr * 1.25 + Math.cos(a) * off, len = 6 + 4 * Math.sin(time * 30 + off);
      ctx.moveTo(bx, by); ctx.lineTo(bx - Math.cos(a) * len, by - Math.sin(a) * len);
    }
    ctx.stroke(); ctx.globalAlpha = alpha;
  }
  ctx.save(); // the shadow falls the same way as those of the walls
  ctx.translate(x + 2, y + 2.4); ctx.rotate(a); ctx.scale(ts, ts);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-13, -12, 26, 24); if (typeOf(i) === TANK_SNIPER) { longBarrel(ctx); ctx.fill(); } else if (typeOf(i) !== TANK_MORTAR) ctx.fillRect(13, -2.5, 8, 5); else mortarBarrel(ctx, part(t[11] || 0, 0.4, 1), '');
  ctx.restore();
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a); ctx.scale(ts, ts);
  drawTankBody(ctx, colorOf(i), darkOf(i), t[8], false, THEMES[kind()].rim, typeOf(i), t[11] || 0);
  if (t[9] > 0) glint(aimShare(t), time);
  ctx.restore();
  if (passive === PW_SHIELD && !(ptime < 2 && Math.sin(time * 18) < 0)) {
    ctx.fillStyle = 'rgba(93,173,226,0.18)'; ctx.strokeStyle = 'rgba(93,173,226,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, tr * 1.44 + Math.sin(time * 6) * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Name and held weapon above every tank except your own. s: pixels per world unit. */
function drawLabels(st, s, x0, y0, x1, y1) {
  const fs = Math.max(5, 11 / s);
  ctx.font = '600 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  st.tanks.forEach((t, i) => {
    if (!t[3] || i === myId || !roster[i] || t[0] < x0 - 60 || t[0] > x1 + 60 || t[1] < y0 - 20 || t[1] > y1 + 60 || (t[6] === PW_INVIS && !friend(i))) return;
    const label = roster[i].n, x = t[0], y = t[1] - C.tank_r * 1.5, tw = ctx.measureText(label).width;
    ctx.globalAlpha = t[6] === PW_INVIS ? 0.4 : 0.9;
    ctx.fillStyle = 'rgba(20,22,28,0.7)'; ctx.fillRect(x - tw / 2 - 3, y - fs - 1, tw + 6, fs + 3);
    ctx.fillStyle = colorOf(i); ctx.fillRect(x - tw / 2 - 3, y + 1.6, tw + 6, 2 / s);
    ctx.fillStyle = '#fff'; ctx.fillText(label, x, y + 1);
    if (t[4]) drawIcon(ctx, t[4], x + tw / 2 + 8, y - fs / 2, 4.5);
  });
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
}

// ---------------- Effects ----------------
const MAX_PARTICLES = 300, MAX_TRACKS = 2000, MAX_CRATERS = 40, DUST_TIME = 6, FLASH_TIME = 0.08, BLAST_TIME = 0.4, TRAIL_POINTS = 8;
export function setEffects(f) { fx = f; }
export function flash(x, y, a, size) { if (fx.flash) flashes.push({ x, y, a, size, life: FLASH_TIME }); }
export function sparks(x, y, owner) { if (fx.sparks) burst(x, y, ['#ffd166', '#fff3c4', colorOf(owner)], 5, 70); }
/** Shakes the picture a little; size in world units. */
export function shake(size) { if (fx.shake) shaking = Math.min(5, Math.max(shaking, size)); }
/** Recoil: the picture jumps back from a shot in direction a, and trembles. */
export function recoil(a, size) { if (fx.shake) { kick = [Math.cos(a) * size, Math.sin(a) * size]; shaking = Math.max(shaking, size * 0.6); } }
export function shakeOffset(time) { return [Math.sin(time * 71) * shaking + kick[0], Math.cos(time * 59) * shaking + kick[1]]; }

/** Remembers where bullets and tanks were, for the trails and the track marks. */
function follow(st) {
  const old = trails;
  trails = new Map();
  if (fx.trail) for (const b of st.bullets) {
    const t = old.get(b[6]) || [], n = t.length;
    if (!n || Math.abs(b[0] - t[n - 2]) + Math.abs(b[1] - t[n - 1]) > 3) { t.push(b[0], b[1]); if (t.length > TRAIL_POINTS * 2) t.splice(0, 2); }
    trails.set(b[6], t);
  }
  if (!fx.tracks) { tracks = []; return; }
  st.tanks.forEach(([x, y, a, alive, , , passive], i) => {
    if (!alive || (passive === PW_INVIS && !friend(i))) { lastTrack[i] = null; return; } // marks would give it away
    const l = lastTrack[i];
    if (l && Math.abs(x - l[0]) + Math.abs(y - l[1]) < 5) return;
    lastTrack[i] = [x, y];
    if (l) tracks.push({ x, y, c: Math.cos(a), s: Math.sin(a), life: THEMES[kind()].track[2] });
  });
  if (tracks.length > MAX_TRACKS) tracks.splice(0, tracks.length - MAX_TRACKS);
}
function drawTracks(x0, y0, x1, y1) {
  const side = C.tank_r * 0.6, half = C.tank_r * 0.2, [color, strength, time, band] = THEMES[kind()].track;
  const steps = [[], [], []]; // three strengths, so that everything is drawn in a few strokes
  for (const m of tracks) if (m.x > x0 && m.x < x1 && m.y > y0 && m.y < y1) steps[Math.min(2, Math.floor(m.life / time * 3))].push(m);
  ctx.strokeStyle = color;
  steps.forEach((list, step) => {
    const alpha = strength * (step + 1) / 3;
    if (band) { // soft ground: two ruts
      ctx.globalAlpha = alpha * 0.55; ctx.lineWidth = half * 2; ctx.beginPath();
      for (const m of list) for (const o of [-side, side]) {
        const x = m.x - m.s * o, y = m.y + m.c * o;
        ctx.moveTo(x - m.c * 3.6, y - m.s * 3.6); ctx.lineTo(x + m.c * 3.6, y + m.s * 3.6);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = alpha; ctx.lineWidth = 1.6; ctx.beginPath();
    for (const m of list) for (const o of [-side, side]) {
      ctx.moveTo(m.x - m.s * (o - half), m.y + m.c * (o - half)); ctx.lineTo(m.x - m.s * (o + half), m.y + m.c * (o + half));
    }
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
}
/** An explosion tears up the ground (stays until the end of the round) and leaves dust in the air for a while. */
export function crater(x, y, size) {
  if (!fx.marks) return;
  craters.push({ x, y, size, n: Math.floor(Math.random() * VARIANTS), a: Math.random() * 7 });
  if (craters.length > MAX_CRATERS) craters.shift();
  for (let k = 0; k < 4; k++) dust.push({ x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.5) * 7, r: size * (12 + Math.random() * 8), life: DUST_TIME * (0.6 + Math.random() * 0.4) });
}
/** Under tanks, mines and items: neither the craters nor the dust hide anything. */
function drawCraters(x0, y0, x1, y1) {
  const seen = (e, r) => e.x + r > x0 && e.x - r < x1 && e.y + r > y0 && e.y - r < y1;
  for (const e of craters) {
    const r = CRATER_R * e.size;
    if (!seen(e, r)) continue;
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.a); ctx.drawImage(craterSprite(kind(), e.n), -r, -r, 2 * r, 2 * r); ctx.restore();
  }
  const soft = softSprite(THEMES[kind()].dust);
  for (const e of dust) {
    const k = e.life / DUST_TIME, r = e.r * (1.7 - 0.7 * k);
    if (seen(e, r)) { ctx.globalAlpha = Math.min(1, k * 1.6) * 0.4; ctx.drawImage(soft, e.x - r, e.y - r, 2 * r, 2 * r); }
  }
  ctx.globalAlpha = 1;
}
function drawTrails(st) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const b of st.bullets) {
    const t = trails.get(b[6]);
    if (!t || t.length < 4) continue;
    ctx.strokeStyle = b[3] === K_MISSILE ? '#999' : colorOf(b[2]); ctx.lineWidth = b[3] === K_GATLING || b[3] === K_SHARD ? 1.6 : 3;
    ctx.globalAlpha = 0.18; polyline([...t, b[0], b[1]]); ctx.stroke();
    ctx.globalAlpha = 0.3; polyline([...t.slice(-6), b[0], b[1]]); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
}
/** An explosion of an explosive bullet: the ring shows how far it reached (r). */
export function blast(x, y, r) { if (blasts.length < 24) blasts.push({ x, y, r, life: BLAST_TIME }); }
function drawBlasts() {
  for (const b of blasts) {
    const k = b.life / BLAST_TIME, r = b.r * (1 - 0.75 * k * k * k);
    ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#ff8a1e'; ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = k; ctx.fillStyle = '#fff1b8'; ctx.beginPath(); ctx.arc(b.x, b.y, r * 0.75 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff2f6e'; ctx.lineWidth = 0.6 + 2 * k; ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
// ---------------- Mortar ----------------
/** Everybody sees where a shell comes down: its shadow, smaller and darker the closer it is. */
function drawShellShadows(shells) {
  const soft = softSprite('#000000');
  for (const [x, y, k] of shells) {
    const r = C.mortar_blast * (2.1 - 1.1 * k);
    ctx.globalAlpha = 0.45 + 0.5 * k; ctx.drawImage(soft, x - r, y - r, 2 * r, 2 * r);
    ctx.globalAlpha = 0.35 + 0.45 * k; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x, y, 3 + 4 * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** The shells themselves: larger the higher they are. */
function drawShells(shells) {
  for (const [x1, y1, k, owner, , x0, y0] of shells) {
    const h = 4 * k * (1 - k), r = 3.4 * (1 + 1.9 * h), x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
    ctx.globalAlpha = 0.28 * (1 - 0.5 * h); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x + 2 + 13 * h, y + 2.4 + 15 * h, r * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y1 - y0, x1 - x0)); ctx.scale(r, r);
    ctx.fillStyle = darkOf(owner); ctx.strokeStyle = THEMES[kind()].rim || '#14171c'; ctx.lineWidth = 0.22;
    ctx.beginPath(); ctx.moveTo(1.5, 0); ctx.quadraticCurveTo(0.9, -0.95, -0.4, -0.9); ctx.lineTo(-1.2, -0.45); ctx.lineTo(-1.2, 0.45); ctx.lineTo(-0.4, 0.9); ctx.quadraticCurveTo(0.9, 0.95, 1.5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colorOf(owner); ctx.fillRect(-0.45, -0.8, 0.6, 1.6);
    ctx.restore();
  }
}
/** Only for the player himself: the sector that his mortar reaches and the circle in which the next shell comes down. */
function drawTarget(st, time) {
  const t = st.tanks[myId];
  if (!t || !t[3] || !(t[11] > 0)) return;
  const [near, far] = reach(), half = C.mortar_angle / 2, k = part(t[11], 0.3, 1), on = t[12] && t[11] >= 1, c = colorOf(myId);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); ctx.beginPath(); ctx.arc(t[0], t[1], near + (far - near) * k, t[2] - half, t[2] + half); ctx.arc(t[0], t[1], near, t[2] + half, t[2] - half, true); ctx.closePath();
  ctx.globalAlpha = 0.13 * k; ctx.fillStyle = '#fff'; ctx.fill();
  ctx.setLineDash([9, 7]); ctx.globalAlpha = 0.45 * k; ctx.strokeStyle = '#000'; ctx.lineWidth = 4.4; ctx.stroke(); // seen on snow too
  ctx.globalAlpha = 0.9 * k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  if (on) {
    const r = Math.max(4, C.mortar_circle / 2), load = Math.min(1, 1 - t[10] / Math.max(C.mortar_reload, 0.01)), [x, y] = [t[13], t[14]];
    ctx.globalAlpha = 0.28; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke(); // while it loads, the colored ring closes
    ctx.strokeStyle = c; ctx.lineWidth = 2.8; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * load); ctx.stroke();
    if (load >= 1) { ctx.lineWidth = 2; ctx.beginPath(); for (let n = 0; n < 4; n++) { const a = n * Math.PI / 2, e = r + 5 + 1.5 * Math.sin(time * 6); ctx.moveTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4)); ctx.lineTo(x + Math.cos(a) * e, y + Math.sin(a) * e); } ctx.stroke(); }
  }
  ctx.restore();
}
function drawFlashes() {
  for (const f of flashes) {
    const k = f.life / FLASH_TIME;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.scale(f.size, f.size); ctx.globalAlpha = k;
    for (const [c, r] of [['#ff9f1c', 1], ['#fff3c4', 0.55]]) {
      ctx.fillStyle = c; ctx.beginPath();
      ctx.moveTo(-1 * r, 0); ctx.lineTo(2 * r, -3.2 * r); ctx.lineTo(3.5 * r, -1.4 * r); ctx.lineTo(9 * r, 0); ctx.lineTo(3.5 * r, 1.4 * r); ctx.lineTo(2 * r, 3.2 * r);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}
export function burst(x, y, cols, n, speed) {
  n = Math.min(n, MAX_PARTICLES - particles.length);
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, sp = 15 + Math.random() * speed, life = 0.4 + Math.random() * 0.6;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, r: 1 + Math.random() * 2.5, c: cols[k % cols.length] });
  }
}
export function floater(x, y, kind) { floaters.push({ x, y: y - 14, text: T('pw')[kind] + '!', color: PW_COLOR[kind], life: 1.3 }); }
export function updateEffects(dt, st) {
  follow(st);
  for (const l of [flashes, blasts, tracks, dust]) for (const e of l) e.life -= dt;
  for (const e of dust) { e.x += e.vx * dt; e.y += e.vy * dt; }
  dust = dust.filter(e => e.life > 0);
  flashes = flashes.filter(e => e.life > 0); blasts = blasts.filter(e => e.life > 0); tracks = tracks.filter(e => e.life > 0);
  shaking = shaking < 0.1 ? 0 : shaking * Math.exp(-9 * dt);
  kick = Math.hypot(...kick) < 0.1 ? [0, 0] : kick.map(v => v * Math.exp(-7 * dt));
  const f = Math.pow(0.04, dt);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= f; p.vy *= f; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  for (const fl of floaters) { fl.y -= 12 * dt; fl.life -= dt; }
  floaters = floaters.filter(fl => fl.life > 0);
}

function polyline(pts) {
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
}

// ---------------- Aim line ----------------
// The bounce path of your next bullet, computed here with the game's own physics. Tanks are ignored, so it never
// gives away an invisible one.
let aimCache = {};
function aimPath(x, y, a, most) {
  const key = x + ',' + y + ',' + a + ',' + most;
  if (aimCache.key === key) return aimCache.pts;
  let pts = null;
  if (barrelClear(world, x, y, a, C.barrel, C.bullet_r)) {
    const dx = Math.cos(a), dy = Math.sin(a), b = { x: x + dx * C.barrel, y: y + dy * C.barrel, vx: dx * C.bullet_speed, vy: dy * C.bullet_speed };
    let bounces = 0;
    pts = [b.x, b.y];
    for (let k = 0; k < C.bullet_life * 180 && bounces <= most; k++) {
      if (stepBounce(world, b, C.bullet_r, 1 / 180)) { pts.push(b.x, b.y); bounces++; }
    }
    if (bounces <= most) pts.push(b.x, b.y);
  }
  aimCache = { key, pts };
  return pts;
}
/** The same for the sniper's bullet: through walls, until it is gone. */
function snipePath(x, y, a) {
  const key = 's' + x + ',' + y + ',' + a;
  if (aimCache.key === key) return aimCache.pts;
  const dx = Math.cos(a), dy = Math.sin(a), d = C.tank_r - C.sniper_bullet_r, v = C.sniper_bullet;
  const b = { x: x + dx * d, y: y + dy * d, vx: dx * v, vy: dy * v, pierce: C.sniper_pierce, inside: false }, pts = [b.x, b.y];
  for (let k = 0, bounces = 0; k < SNIPE_LIFE * 180 && bounces <= C.sniper_bounces; k++) if (stepPierce(world, b, C.sniper_bullet_r, 1 / 180)) { pts.push(b.x, b.y); bounces++; }
  pts.push(b.x, b.y);
  const tip = SNIPER_TIP * C.tank_r; // drawn from the end of the barrel, not from inside the tank
  if (Math.hypot(pts[2] - x, pts[3] - y) > tip + 2) { pts[0] = x + dx * tip; pts[1] = y + dy * tip; }
  aimCache = { key, pts };
  return pts;
}
function drawAimLine(st) {
  const t = st.tanks[myId];
  if (!t || !t[3] || (t[6] !== PW_AIM && !t[9]) || st.aims.some(l => l[0] === myId)) return; // the laser shows its own path
  const snipe = t[9] > 0 || (typeOf(myId) === TANK_SNIPER && snipes(t[4]));
  const fade = t[9] > 0 ? 1 : Math.max(0, Math.min(1, t[7] / C.aim_time)), pts = snipe ? snipePath(t[0], t[1], t[2]) : aimPath(t[0], t[1], t[2], t[4] === PW_BLAST ? 0 : C.max_bounces);
  if (!pts) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.globalAlpha = 0.55 * fade; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6; polyline(pts); ctx.stroke();
  ctx.globalAlpha = 0.9 * fade; ctx.strokeStyle = colorOf(myId); ctx.lineWidth = 1.3; ctx.setLineDash([5, 4]); ctx.stroke();
  ctx.restore();
}

// Bullets in their owner's color: tank-colored fill, thin dark edge.
function dotBullet(x, y, r, owner) {
  ctx.fillStyle = colorOf(owner);
  ctx.strokeStyle = THEMES[kind()].rim || darkOf(owner);
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawBullet(b, time) {
  const [x, y, owner, kind, ang, target] = b;
  if (kind === K_SNIPE || (typeOf(owner) === TANK_SNIPER && kind !== K_SHARD && kind !== K_MISSILE)) { // fast: a bright streak behind it
    ctx.strokeStyle = '#fff'; ctx.lineWidth = C.sniper_bullet_r * 1.1; ctx.lineCap = 'round'; ctx.globalAlpha = 0.75;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(ang) * 14, y - Math.sin(ang) * 14); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
  switch (kind) {
    case K_GATLING:
      dotBullet(x, y, 2, owner); break;
    case K_SNIPE:
      dotBullet(x, y, C.sniper_bullet_r, owner); break;
    case K_SHARD:
      dotBullet(x, y, 1.8, owner); break;
    case K_BLAST:
      dotBullet(x, y, C.bullet_r + 0.6, owner);
      ctx.fillStyle = Math.sin(time * 25) > 0 ? '#ffd23e' : '#ff5a1f'; ctx.beginPath(); ctx.arc(x, y, C.bullet_r * 0.55, 0, Math.PI * 2); ctx.fill();
      break;
    case K_BOMB:
      ctx.fillStyle = darkOf(owner);
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = colorOf(owner); ctx.lineWidth = 1.4; ctx.stroke();
      if (Math.sin(time * 20) > 0) {
        ctx.fillStyle = '#ff4d3a';
        ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      break;
    case K_MISSILE:
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = Math.random() < 0.5 ? '#ffb02e' : '#ff6a00'; // flame
      ctx.beginPath(); ctx.moveTo(-5, -1.8); ctx.lineTo(-9 - Math.random() * 3, 0); ctx.lineTo(-5, 1.8); ctx.fill();
      ctx.fillStyle = darkOf(owner);
      ctx.fillRect(-5, -2, 8, 4);
      ctx.beginPath(); ctx.moveTo(3, -2); ctx.lineTo(6.5, 0); ctx.lineTo(3, 2); ctx.fill();
      ctx.fillStyle = colorOf(owner);
      ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(-7, -4); ctx.lineTo(-3, -2); ctx.moveTo(-5, 2); ctx.lineTo(-7, 4); ctx.lineTo(-3, 2); ctx.fill();
      // light on the nose: blinks fast in the color of the locked tank; yellow and slow while searching
      const locked = target >= 0;
      if (Math.sin(time * (locked ? 22 : 8)) > 0) {
        ctx.fillStyle = locked ? colorOf(target) : '#ffd23f';
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.arc(4, 0, 1.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      break;
    default:
      dotBullet(x, y, C.bullet_r, owner);
  }
}

/** Tutorial: the place to go to or the tank to aim at. */
function drawMark([x, y], time) {
  const r = 15 + 2.5 * Math.sin(time * 5);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = ctx.fillStyle = '#2f7fd6'; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
}

// ---------------- Capture the flag ----------------
function drawBase([x, y], team) {
  ctx.fillStyle = ctx.strokeStyle = FLAG_COLOR[team];
  ctx.globalAlpha = 0.16; ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.75; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
}
/** A flag on its pole; (x, y) is the foot of the pole. k: size; lying: tilted, on the ground. */
export function drawFlag(c, x, y, team, k, time, lying = false) {
  const w = (u) => (time ? Math.sin(time * 6 - u * 0.35) * 1.3 * u / 13 : 0);
  c.save(); c.translate(x, y); c.scale(k, k);
  if (lying) c.rotate(0.6);
  c.lineCap = 'round'; c.strokeStyle = '#1d2128'; c.lineWidth = 3.2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -22); c.stroke();
  c.strokeStyle = '#f2ead8'; c.lineWidth = 1.7; c.stroke();
  c.beginPath(); c.moveTo(0.5, -22);
  for (let u = 3; u <= 15; u += 3) c.lineTo(u, -21.5 + w(u));
  for (let u = 15; u >= 0; u -= 3) c.lineTo(Math.max(u, 0.5), -12 + w(u));
  c.closePath(); c.fillStyle = FLAG_COLOR[team]; c.fill(); c.strokeStyle = 'rgba(20,22,28,.75)'; c.lineWidth = 1; c.stroke();
  c.restore();
}
/** carried: only the flags on tanks (drawn above the walls), otherwise only the others. */
function drawFlags(st, time, carried) {
  st.flag.f.forEach(([x, y, on, by], team) => {
    if ((on === 1) !== carried) return;
    const t = on === 1 ? st.tanks[by] : null; // the tank's place between two states
    if (on === 2) { ctx.strokeStyle = FLAG_COLOR[team]; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * 5); ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    drawFlag(ctx, t ? t[0] + (by === myId ? 0 : 17) : x, t ? t[1] - (by === myId ? 0 : 6) : y + 7, team, 1.1, time, on === 2);
  });
}
/** Just back at the base: protected for a moment. */
function drawSafe(list, st, time) {
  for (const i of list) {
    const t = st.tanks[i]; if (!t[3]) continue;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 12); ctx.setLineDash([5, 4]); ctx.lineDashOffset = time * 20;
    ctx.beginPath(); ctx.arc(t[0], t[1], C.tank_r * 1.6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1;
  }
}
/** Small arrow on the screen; r: size in pixels. */
export function drawArrow(c, x, y, angle, r, color, alpha) {
  c.save(); c.translate(x, y); c.rotate(angle); c.globalAlpha = alpha;
  c.beginPath(); c.moveTo(r, 0); c.lineTo(-r * 0.75, -r * 0.72); c.lineTo(-r * 0.35, 0); c.lineTo(-r * 0.75, r * 0.72); c.closePath();
  c.lineJoin = 'round'; c.fillStyle = color; c.strokeStyle = color === '#fff' ? '#1d2128' : '#fff'; c.lineWidth = Math.max(1.2, r * 0.13); c.fill(); c.stroke();
  c.restore();
}

// ---------------- Holding an area ----------------
/** Color of the side that holds the area; white: nobody. */
export const areaColor = (a) => a.on !== 1 ? '#fff' : teamMode ? FLAG_COLOR[a.h] : colorOf(a.h);
/** The open yard on the floor; the next place is only outlined. time: null in the overview map (does not blink). */
function drawArea(c, a, time, line = 2) {
  const h = 1.5 * C.cell_size - C.wall_t, box = ([x, y]) => [x - h, y - h, 2 * h, 2 * h], blink = a.on === 2 && time !== null ? 0.5 + 0.5 * Math.sin(time * 9) : 1;
  c.save();
  c.fillStyle = c.strokeStyle = areaColor(a);
  c.globalAlpha *= (a.on === 1 ? 0.3 : 0.24) * blink; c.fillRect(...box(a.at));
  c.globalAlpha /= (a.on === 1 ? 0.3 : 0.24);
  const frame = (at, color) => { // with a dark edge: white must be visible on snow too
    c.strokeStyle = '#1d2128'; c.lineWidth = line * 2.2; c.strokeRect(...box(at)); c.strokeStyle = color; c.lineWidth = line; c.strokeRect(...box(at));
  };
  frame(a.at, areaColor(a));
  if (a.next) { c.globalAlpha = time === null ? 0.9 : 0.6 + 0.3 * Math.sin(time * 5); c.setLineDash([line * 5, line * 4]); frame(a.next, '#fff'); }
  c.restore();
}

// ---------------- The scene ----------------
/** Draws the map into the rectangle r { x, y, w, h } (CSS pixels) with (cx, cy) in the middle at scale s.
 *  st: interpolated state (or null). sight: [x, y] of the tank whose sight a storm shortens, or null. */
export function drawScene(c, r, cx, cy, s, st, time, sight = null) {
  if (!maze) return;
  ctx = c;
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.fillStyle = '#1d2128'; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.scale(s, s); ctx.translate(-cx, -cy);
  const x0 = cx - r.w / 2 / s, x1 = cx + r.w / 2 / s, y0 = cy - r.h / 2 / s, y1 = cy + r.h / 2 / s;
  ground.update(maze, mazeCount, W, H, kind(), fx.depth, closeScale);
  if (s * dpr > ground.s * 1.05) ground.sharpen(x0, y0, x1, y1); // not for the whole map
  ground.copy(ctx, x0, y0, x1, y1);
  const seen = (x, y) => x > x0 - 60 && x < x1 + 60 && y > y0 - 60 && y < y1 + 60;
  if (tracks.length) drawTracks(x0, y0, x1, y1);
  if (craters.length) drawCraters(x0, y0, x1, y1);

  if (st) {
    if (maze.bases) maze.bases.forEach(drawBase);
    if (st.area) drawArea(ctx, st.area, time);
    if (st.tut && st.tut.mark && !st.tut.ok) drawMark(st.tut.mark, time);
    for (const [x, y, owner, armed, hidden] of st.mines) {
      if ((hidden && !friend(owner)) || !seen(x, y)) continue;
      ctx.globalAlpha = hidden ? 0.45 : 1;
      ctx.fillStyle = '#3d3d3d'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = colorOf(owner); ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = armed ? (Math.sin(time * 8) > 0 ? '#ff3b2f' : '#6b1a14') : '#888';
      ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (const [x, y, kind, blink] of st.items) {
      if ((blink && Math.sin(time * 14) < -0.2) || !seen(x, y)) continue;
      const pulse = 1 + 0.07 * Math.sin(time * 4 + x);
      if (fx.glow) {
        const g = 21 + 3 * Math.sin(time * 3 + y);
        ctx.globalAlpha = 0.6; ctx.drawImage(softSprite('#ffd75e'), x - g, y - g, 2 * g, 2 * g); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 1.5, 9 * pulse, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, kind, x, y, 9 * pulse);
    }
    if (st.flag) drawFlags(st, time, false);
    if (st.shells.length) drawShellShadows(st.shells);
    st.tanks.forEach((t, i) => { if (t[3] && seen(t[0], t[1])) drawTank(t, i, time, st.phase === 'starting'); });
    if (st.flag || st.area) drawSafe((st.flag || st.area).safe, st, time);
  }

  // the walls again, above barrels and marks: copied from the same picture
  for (const [x, y, w, h] of maze.walls) if (x < x1 && x + w > x0 && y < y1 && y + h > y0) ground.copy(ctx, Math.max(x, x0), Math.max(y, y0), Math.min(x + w, x1), Math.min(y + h, y1));

  if (st) {
    drawAimLine(st); drawTarget(st, time);
    drawTrails(st);
    for (const b of st.bullets) if (seen(b[0], b[1])) drawBullet(b, time);
    drawBlasts(); drawFlashes(); drawShells(st.shells);
    ctx.save();
    ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.globalAlpha = 0.65;
    for (const [own, pts, early] of st.aims) {
      if (early && own !== myId) continue; // a sniper with the laser: the others are warned as late as with every tank
      if (st.tanks[own][6] === PW_INVIS && !friend(own)) continue;
      ctx.strokeStyle = colorOf(own); polyline(pts); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.lineCap = ctx.lineJoin = 'round';
    for (const [own, k, pts] of st.beams) {
      polyline(pts);
      for (const [alpha, color, width] of [[0.45, colorOf(own), 7], [0.9, PW_COLOR[PW_LASER], 3.5], [1, '#fff', 1.5]]) {
        ctx.globalAlpha = k * alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      }
    }
    ctx.restore();
    drawLabels(st, s, x0, y0, x1, y1);
    if (st.flag) drawFlags(st, time, true); // on top, beside the name
  }
  for (const p of particles) {
    ctx.globalAlpha = p.life / p.max; ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = 'bold 9px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.5); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  if (st && st.storm > 0) drawStorm(ctx, maze.theme, st.storm, sight, x0, y0, x1, y1, time, W, H);
  ctx.restore();
}

const MINI_W = 28 * 40, MINI_H = 18 * 40; // a bigger map shows only this much around you in the corner
/** Part of the map that the overview shows, [x, y, w, h]. all: the whole map. */
export function miniPart(cx, cy, all) {
  const w = all ? W : Math.min(W, MINI_W), h = all ? H : Math.min(H, MINI_H), at = (v, len, full) => Math.max(0, Math.min(full - len, v - len / 2));
  return [at(cx, w, W), at(cy, h, H), w, h];
}
/** Simple overview for the corner (alpha: how opaque): walls, your team and the frame of what you see; never opponents, except
 *  who carries a flag. part: see miniPart; r.fine: pixels per world unit of the stored picture. */
let miniWalls = null, miniKey = '';
export function drawMiniMap(c, r, part, st, view, alpha) {
  if (!maze) return;
  const [px, py, pw, ph] = part, s = r.w / pw, fine = Math.min(r.fine, 1600 / Math.max(W, H)), th = THEMES[kind()], key = [mazeCount, fine, kind()].join();
  if (key !== miniKey) { // the walls do not change during a round
    miniKey = key;
    miniWalls = document.createElement('canvas');
    miniWalls.width = Math.ceil(W * fine); miniWalls.height = Math.ceil(H * fine);
    const m = miniWalls.getContext('2d');
    m.scale(fine, fine);
    m.fillStyle = th.floor; m.fillRect(0, 0, W, H);
    m.fillStyle = kind() === 4 ? th.edge : th.top; for (const [x, y, w, h] of maze.walls) m.fillRect(x, y, w, h);
  }
  c.save();
  c.translate(r.x, r.y);
  c.beginPath(); c.rect(0, 0, r.w, r.h); c.clip();
  c.globalAlpha = alpha; c.drawImage(miniWalls, -px * s, -py * s, W * s, H * s);
  c.fillStyle = 'rgba(47,127,214,.16)'; c.strokeStyle = '#2f7fd6'; c.lineWidth = 1.2;
  const x = (view.cx - view.w / 2 - px) * s, y = (view.cy - view.h / 2 - py) * s;
  c.fillRect(x, y, view.w * s, view.h * s); c.strokeRect(x, y, view.w * s, view.h * s);
  if (st && st.area) {
    c.save(); c.globalAlpha = Math.max(alpha, 0.85); c.scale(s, s); c.translate(-px, -py);
    const at = ([x, y]) => [Math.max(px, Math.min(px + pw, x)), Math.max(py, Math.min(py + ph, y))]; // outside of the shown part: at its edge
    drawArea(c, { ...st.area, at: at(st.area.at), next: st.area.next && at(st.area.next) }, null, 1.5 / s);
    c.restore();
  }
  c.globalAlpha = Math.max(alpha, 0.7);
  const dot = (tx, ty, i, size, line) => { c.fillStyle = colorOf(i); c.strokeStyle = '#fff'; c.lineWidth = line; c.beginPath(); c.arc((tx - px) * s, (ty - py) * s, size, 0, Math.PI * 2); c.fill(); c.stroke(); };
  if (st) st.tanks.forEach((t, i) => { if (t[3] && friend(i)) dot(t[0], t[1], i, i === myId ? 3.6 : 2.8, i === myId ? 1.4 : 0.6); });
  if (st && st.flag) st.flag.f.forEach(([fx, fy, on, by], team) => {
    // outside of the shown part: at its edge
    fx = Math.max(px + 4 / s, Math.min(px + pw - 9 / s, fx)); fy = Math.max(py + 13 / s, Math.min(py + ph - 3 / s, fy));
    if (on === 1 && !friend(by)) dot(fx, fy, by, 2.8, 0.6);
    c.globalAlpha = Math.max(alpha, 0.85); drawFlag(c, (fx - px) * s, (fy - py) * s + 2, team, 0.6, 0);
  });
  c.restore();
}
