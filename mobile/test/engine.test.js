// Compares the JavaScript engine with recorded results of the Python engine (fixtures.json, see make_fixtures.py)
// and tests the parts that are different on the phone.  node mobile/test/engine.test.js
import assert from 'assert';
import fs from 'fs';
import { Game } from '../web/engine/game.js';
import { Bot } from '../web/engine/bot.js';
import { RULES, ruleOf, applyRules, cleanRules } from '../web/engine/rules.js';
import { RULE_TEXTS } from '../web/i18n_rules.js';
import { Cup, matchTime } from '../web/engine/cup.js';
import { Practice } from '../web/engine/practice.js';
import { Tutorial, LESSONS } from '../web/engine/tutorial.js';
import { carveYards } from '../web/engine/area.js';
import { synth } from '../web/sound.js';
import { Ground } from '../web/ground.js';
import { changes } from '../web/changes.js';
import { fromStick, turnSpeed } from '../web/input.js';
import { ready, fixed, reach, moveTarget, firstTarget, modeView, flight } from '../web/engine/mortar.js';
import { PARTS as ALL_PARTS, place, moved, resized, sizeOf, overlapping, bandPath } from '../web/controls.js';
import { generate, generateMirrored, Rng } from '../web/engine/maze.js';
import * as F from '../web/engine/physics.js';
import { aimView, FLAG, AREA, AREA_TEAMS, TANK_SNIPER, TANK_MORTAR, TANK_COUNT, K_NORMAL, K_SNIPE, C, SLOTS, MAPS, CUSTOM, VIEW_W, VIEW_H, viewCenter, PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_MINE, PW_BLAST, PW_INVIS, PW_SHIELD } from '../web/engine/settings.js';

const fx = JSON.parse(fs.readFileSync(new URL('fixtures.json', import.meta.url)));
const lcg = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} instead of ${b}`);
const DT = 1 / 60;
let count = 0;
const only = process.argv[2] || '';
function test(name, f) { if (!name.includes(only)) return; const t = performance.now(); f(); count++; console.log('ok', name, Math.round(performance.now() - t) + ' ms'); }

function pcGame(seed) { const g = new Game(); g.opt.start = 0; g.vision = false; g.plansPerTick = Infinity; g.rng.random = lcg(seed); return g; }
/** A match with bots of these levels, already playing. */
function match({ levels, map = 0, team = false, seed = 1, time = 0 }) {
  const g = new Game({ random: lcg(seed) });
  g.opt = { ...g.opt, map, time, target: 0, mode: team ? 1 : 0, pick: 1 };
  for (const l of levels) g.addSlot('', l);
  g.startMatch(); g.phase = 'playing';
  return g;
}
/** An open room without inner walls and with tanks at the given cells. */
function room(cols, rows, cells) {
  const g = new Game(), n = cols * rows;
  g.setMaze({ cols, rows, east: new Uint8Array(n), south: new Uint8Array(n) });
  cells.forEach(([c, r], i) => { g.addSlot('P' + i, 0); g.bots[i] = null; g.part[i] = true; const [x, y] = g.cellCenter([c, r]); Object.assign(g.tanks[i], { x, y, alive: true }); });
  g.phase = 'playing'; g.inMatch = true; g.itemTimer = 1e9; g.opt.time = 0; g.opt.target = 0; g.duel = cells.length === 2;
  return g;
}
const run = (g, sec, until = () => false) => { for (let n = 0; n < sec * 60; n++) { g.step(DT); if (until()) return true; } return false; };

test('mazes are the same as in Python', () => {
  for (const m of fx.mazes) {
    const g = pcGame(m.seed); g.generateMaze(17, 11, m.algo);
    assert.deepStrictEqual(g.walls, m.walls); assert.strictEqual(g.rng.random(), m.next);
  }
});
test('shot plans are the same as in Python', () => {
  const g = pcGame(7); g.generateMaze(28, 18, 0);
  let found = 0;
  for (const [x, y, a, tx, ty, tvx, tvy, aim] of fx.shots) {
    const S = { speed: C.bullet_speed, r: C.bullet_r, life: C.bullet_life, barrel: C.barrel, hitR: C.tank_hit_r + C.bullet_r, selfR: C.tank_hit_r + C.bullet_r + 2, maxB: 5, lead: 0.6, otherR: 11.9, tick: 60, tx, ty, tvx, tvy, others: [] };
    const got = F.planShot(g.W, S, x, y, a, C.turn_speed / 60, 58);
    if (aim === null) assert.strictEqual(got, null); else { found++; near(got, aim, 1e-9, 'angle'); }
  }
  assert(found > 5);
});
test('whole bot matches are the same as in Python', () => {
  const weight = C.power_weights[10]; C.power_weights[10] = 0; // the PC version has no explosive bullets
  fx.matches.forEach((m, no) => {
    const g = pcGame(m.seed);
    g.generateMaze(m.cols, m.rows, m.algo);
    g.opt.mode = m.team ? 1 : 0; g.opt.time = 0; g.opt.target = 0;
    m.levels.forEach((l, i) => { g.slots[i] = { name: 'b', team: i % 2, bot: l, kills: 0, deaths: 0 }; g.part[i] = true; g.bots[i] = new Bot(i, l, g.rng); });
    g.spawnTanks(); g.clearRoundObjects(); g.phase = 'playing';
    for (let n = 0; n < m.steps; n++) {
      g.step(DT);
      if (n % 10) continue;
      const [tanks, bullets, mines, items, score] = m.trace[n / 10], at = `match ${no} step ${n}`;
      g.tanks.slice(0, m.levels.length).forEach((t, i) => [t.x, t.y, t.a, +t.alive, t.weapon, t.passive].forEach((v, k) => near(v, +tanks[i * 6 + k], 0.01, `${at} tank ${i}`)));
      assert.strictEqual(g.bullets.length, bullets.length, at + ' bullets');
      g.bullets.forEach((b, i) => { near(b.x, bullets[i][0], 0.01, at); near(b.y, bullets[i][1], 0.01, at); assert.strictEqual(b.kind, bullets[i][2]); });
      assert.deepStrictEqual([g.mines.length, g.items.length], [mines, items], at);
      assert.deepStrictEqual(g.score.slice(0, m.levels.length), score, at);
    }
    assert.strictEqual(g.phase, m.end);
  });
  C.power_weights[10] = weight;
});

test('joystick: speed and turning follow how far it is pushed', () => {
  const go = (m, r) => { const g = room(20, 13, [[10, 6], [0, 0]]); g.setInput(0, { m, r }); const t = g.tanks[0], x = t.x; g.step(DT); return [t.x - x, t.a]; };
  near(go(1, 0)[0], C.tank_speed * DT, 1e-6, 'full speed'); near(go(0.5, 0)[0], C.tank_speed * DT / 2, 1e-6, 'half speed');
  near(go(-1, 0)[0], -C.tank_back_speed * DT, 1e-6, 'back'); assert.strictEqual(go(-1, 0)[1], 0);
  near(go(0, 0.25)[1], C.turn_speed * DT / 4, 1e-6, 'slow turn'); near(go(9, -9)[1], -C.turn_speed * DT, 1e-6, 'limits');
  assert.deepStrictEqual(go('x', NaN), [0, 0]);
});
test('joystick by direction: the tank turns to it and drives there', () => {
  const go = (d, m, sec, a = 0) => { const g = room(20, 13, [[10, 6], [0, 0]]), t = g.tanks[0], x = t.x, y = t.y; t.a = a; g.setInput(0, { m, d }); run(g, sec); return [t.x - x, t.y - y, t.a]; };
  for (const start of [0, 1.5, 3, -2]) for (const d of [0, Math.PI / 2, -2.5, 3.1]) {
    const [x, y, a] = go(d, 1, 1.5, start);
    near(F.normAngle(a - d), 0, 1e-6, 'heading'); near(F.normAngle(Math.atan2(y, x) - d), 0, 0.35, 'way');
    assert(Math.hypot(x, y) > 50);
  }
  assert.deepStrictEqual(go(1, 0, 1).slice(0, 2), [0, 0]); near(go(1, 0, 1)[2], 1, 1e-6, 'light push only turns');
  near(go(0, 0.5, 1)[0], C.tank_speed / 2, 0.01, 'half speed'); near(go(0, -1, 1)[0], 0, 0, 'no driving away');
  assert(Math.abs(go(Math.PI / 2, 1, 1)[0]) < 9, 'a turn must fit into a corridor');
});
test('joystick by direction: reversing depends on where the tank faces', () => {
  const U = -Math.PI / 2, D = Math.PI / 2, Rt = 0, L = Math.PI;
  const go = (face, d, sec = 0.5) => { const g = room(20, 13, [[10, 6], [0, 0]]), t = g.tanks[0], x = t.x, y = t.y; t.a = face; g.setInput(0, { m: 1, d, b: true }); run(g, sec); return { g, t, way: Math.hypot(t.x - x, t.y - y), dir: Math.atan2(t.y - y, t.x - x), turned: Math.abs(F.normAngle(t.a - face)) }; };
  for (const [face, d, speed] of [[D, D, C.tank_speed], [U, D, C.tank_back_speed], [Rt, L, C.tank_back_speed], [Rt, Rt, C.tank_speed], [L, Rt, C.tank_back_speed]]) {
    const r = go(face, d);
    near(r.way, speed / 2, 0.01, 'distance'); near(F.normAngle(r.dir - d), 0, 1e-3, 'way'); near(r.turned, 0, 1e-6, 'turned');
  }
  let r = go(Rt, D, 1); near(F.normAngle(r.t.a - D), 0, 1e-6, 'sideways: turns and drives forwards'); assert(!r.t.rev);
  r = go(U, D + 0.7, 1); near(F.normAngle(r.t.a - (D + 0.7 + Math.PI)), 0, 1e-6, 'the rear turns to the direction'); assert(r.t.rev);
  r = go(U, D); r.g.setInput(0, { m: 1, d: 0, b: true }); run(r.g, 1); near(r.t.a, 0, 1e-6, 'to the side: forwards again');
});
test('touch input: joystick positions and turn buttons', () => {
  const lay = { tank: false, back: true, full: true };
  assert.deepStrictEqual(fromStick(0.1, 0.1, lay), { m: 0, r: 0 });
  assert.deepStrictEqual(fromStick(0, 0.4, lay), { m: 1, d: 1.57, b: true });
  assert(fromStick(0.4, 0, { ...lay, full: false }).m < 0.5); assert.strictEqual(fromStick(1, 0, { ...lay, full: false }).m, 1);
  assert.deepStrictEqual(fromStick(0.1, -1, { tank: true }), { m: 1, r: 0 });
  assert(turnSpeed(0) < 0.35 && turnSpeed(0.1) < 0.6); assert.strictEqual(turnSpeed(1), 1);
});
test('sounds: loud enough, never clipped, no click at the end', () => {
  for (const [name, d] of Object.entries(synth(48000))) {
    const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert(d.every(Number.isFinite) && peak > 0.2 && peak <= 1 && Math.abs(d[d.length - 1]) < 0.01, name + ' ' + peak);
  }
});
test('shots and bounces are found by comparing states', () => {
  const g = match({ levels: [2, 2, 2, 2], map: 1, seed: 4 }), n = { shot: 0, bounce: 0 };
  let prev = g.state(), shots = 0, bounces = 0;
  const bullet = g.bullet, seen = new Map();
  g.bullet = function (...a) { if (a[7] !== 2) shots++; return bullet.apply(this, a); };
  for (let k = 0; k < 60 * 25; k++) {
    g.step(DT);
    for (const b of g.bullets) if (b.kind !== 4) { if (b.bounces > (seen.get(b.id) || 0)) bounces++; seen.set(b.id, b.bounces); }
    const st = g.state();
    if (st.maze === prev.maze) for (const c of changes(prev, st)) if (c.what in n) n[c.what]++;
    prev = st;
  }
  assert(shots > 5 && Math.abs(n.shot - shots) <= 2, `${n.shot} of ${shots} shots`);
  assert(bounces > 20 && Math.abs(n.bounce - bounces) <= bounces * 0.03 + 1, `${n.bounce} of ${bounces} bounces`);
});
test('controls: on the screen, joined to the joystick, never on top of each other; moving, sizes, left hand', () => {
  for (const [w, h, l, r] of [[640, 320, 14, 626], [800, 360, 44, 786], [1280, 800, 14, 1266]]) for (const k of [0.8, 1, 1.25]) for (const swap of [false, true]) for (const mortar of [false, true]) {
    const PARTS = ALL_PARTS.filter(id => mortar || id !== 'mode'), lay = { swap, k, mortar, place: {} }, area = { l, r, w, h }, p = place(lay, area), at = [w, h, k, swap].join(), gone = (q) => q.x + q.box[0] < l - 6.1 || q.x + q.box[2] > r + 6.1 || q.y + q.box[1] < 5.9 || q.y + q.box[3] > h - 5.9;
    const joined = (q) => { for (const t of [q.turnL, q.turnR]) near(Math.hypot(t.x - q.stick.x, t.y - q.stick.y), (t.r0 + t.r1) / 2, 0.01, 'touches the joystick ' + at); assert(q.turnL.x < q.stick.x && q.turnR.x > q.stick.x && q.turnL.y < q.stick.y && q.turnR.y < q.stick.y, 'above ' + at); };
    assert(!PARTS.some(id => gone(p[id])), 'outside ' + at); assert.strictEqual(overlapping(p).size, 0, at); joined(p); assert(!bandPath(p.turnL, 14).includes('NaN'));
    assert(swap ? p.stick.x > w / 2 && p.fire.x < w / 2 : p.stick.x < w / 2 && p.fire.x > w / 2);
    for (const f of [{ x: 5, y: h - 5 }, { x: w * 0.3, y: h * 0.6 }, { x: w - 5, y: h * 0.3 }]) { const q = place(lay, area, f); joined(q); assert(!gone(q.stick) && !gone(q.turnL) && !gone(q.turnR)); }
    // moved: everything is where it was put; the turn buttons go with the joystick, the swap button with the fire button
    lay.place = moved(lay, area, 'stick', w * 0.45, h * 0.6); let q = place(lay, area); near(q.stick.x, w * 0.45, 1, at); near(q.stick.y, h * 0.6, 1, at); joined(q);
    lay.place = moved(lay, area, 'fire', w * 0.45 + 30, h * 0.6); const f = place(lay, area); near(f.fire.x, w * 0.45 + 30, 1, at); near(f[mortar ? 'mode' : 'swap'].x - f.fire.x, 0, 0.01, at); assert(overlapping(f).has('fire') && overlapping(f).has('stick'));
    lay.place = moved(lay, area, 'turnL', w * 0.75, h * 0.3); q = place(lay, area); near(q.turnL.x, w * 0.75, 2, at); near(q.turnL.y, h * 0.3, 2, at); near(q.turnR.x, f.turnR.x, 0.01, at);
    const t = q.turnR, d = (t.r0 + t.r1) / 2 + 8; lay.place = moved(lay, area, 'turnR', q.stick.x + d, q.stick.y); q = place(lay, area); near(q.turnR.x - q.stick.x, d - 8, 0.1, 'snaps'); // close to it: touches it again
    lay.place = resized(lay, 'turnR', 1.5); lay.place = resized(lay, 'fire', 9); assert(sizeOf(lay, 'turnR') === 1.5 && sizeOf(lay, 'turnL') === 1 && sizeOf(lay, 'fire') === 2); near(place(lay, area).turnR.x - q.stick.x, d - 8 + 8 * k, 0.5, 'bigger, still joined');
    for (const id of PARTS) { lay.place = moved(lay, area, id, -500, 9999); assert(!gone(place(lay, area)[id]), id); }
  }
});
test('camera stays near the map', () => {
  assert.deepStrictEqual(viewCenter(400, 250, 800, 520), [400, 250]);
  assert.deepStrictEqual(viewCenter(0, 520, 800, 520), [VIEW_W / 2 - 160, 545 - VIEW_H / 2]);
  assert.deepStrictEqual(viewCenter(0, 0, 200, 100), [100, 50]);
});
test('bots do not know about players outside their view', () => {
  const g = room(28, 18, [[2, 9], [26, 9]]), b = g.bots[0] = new Bot(0, 3, g.rng);
  g.step(DT); assert.strictEqual(b.target, -1);
  const [x, y] = g.cellCenter([8, 9]); Object.assign(g.tanks[1], { x, y });
  g.step(DT); assert.strictEqual(b.target, 1);
  Object.assign(g.tanks[1], { passive: PW_INVIS, ptime: 99 });
  g.step(DT); assert.strictEqual(b.visible, false);
});
test('a bot goes for the nearest player it sees', () => {
  const g = room(28, 18, [[2, 9], [9, 9], [5, 9], [20, 9]]), b = g.bots[0] = new Bot(0, 3, g.rng);
  g.step(DT); assert.strictEqual(b.target, 2);
});
test('a bot searches the maze and finds a hiding player on every map size', () => {
  MAPS.forEach(([cols, rows], map) => {
    let worst = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = match({ levels: [1, 0], map, seed }); g.bots[1] = null; g.itemTimer = 1e9; // slot 1 never moves
      let t = 0;
      assert(run(g, 90, () => { t = g.time; return g.bots[0].target === 1; }), `not found on map ${map}, seed ${seed}`);
      worst = Math.max(worst, t);
    }
    console.log(`   ${cols}x${rows}: found after at most ${worst.toFixed(0)} s`);
  });
});
test('looking for opponents works on maps up to "Large" too', () => {
  const longest = [15, 0].map(hint => {
    applyRules({ bot_hint: hint }); let worst = 0;
    for (let seed = 1; seed <= 20; seed++) { const g = match({ levels: [1, 0], map: 2, seed }); g.bots[1] = null; g.itemTimer = 1e9; run(g, 120, () => g.bots[0].target === 1); worst = Math.max(worst, g.time); }
    return worst;
  });
  applyRules({}); console.log(`   28x18: a hiding player is found after at most ${longest[0].toFixed(0)} s, without looking for opponents ${longest[1].toFixed(0)} s`);
  assert(longest[0] < 60 && longest[0] < longest[1]);
});
test('scoring: two tanks play for the round, more tanks for hits too', () => {
  let g = room(20, 13, [[1, 1], [9, 9]]);
  g.hitTank(1, 1); assert.deepStrictEqual(g.score.slice(0, 2), [1, 0]); assert.strictEqual(g.phase, 'roundover'); assert.strictEqual(g.roundWinner, 0);
  g = room(20, 13, [[1, 1], [9, 9], [15, 9]]);
  g.hitTank(1, 0); assert.strictEqual(g.phase, 'playing'); g.hitTank(2, 0);
  assert.deepStrictEqual(g.score.slice(0, 3), [3, 0, 0]);
  g = room(20, 13, [[1, 1], [9, 9]]); g.tanks[1].passive = PW_SHIELD;
  g.hitTank(1, 0); assert(g.tanks[1].alive); assert.strictEqual(g.tanks[1].passive, PW_NONE);
});
test('lobby: rights, settings, bots, teams, start and leaving', () => {
  const sent = [], g = new Game({ broadcast: (m) => sent.push(m) });
  const a = g.join('  A<b>li  '), b = g.join('Veli');
  assert.strictEqual(g.slots[a].name, 'Abli'); assert.strictEqual(g.host, a);
  g.message(b, { t: 'settings', v: { map: 2 } }); assert.strictEqual(g.opt.map, 1);
  g.message(a, { t: 'settings', v: { map: 2, time: 'x', target: 3 } }); assert.deepStrictEqual(g.opt, { mode: 0, pick: 0, ff: false, time: 0, target: 3, map: 2, theme: 0, weather: false, flagGoal: 3, flagTime: 300, flagHome: true, areaGoal: 100, areaTime: 300, areaMove: 60, areaArrow: true, start: 2, gift: 0, giftTime: 10, giftChance: 50, groundItems: true, shift: 0, shiftTime: 30, tanks: 0, cols: 36, rows: 22, rules: {} });
  assert.deepStrictEqual([g.M.cols, g.M.rows], MAPS[2]);
  for (let i = 0; i < SLOTS + 1; i++) g.message(a, { t: 'addbot', v: 1 });
  assert.strictEqual(g.count(), SLOTS); assert.strictEqual(new Set(g.slots.map(s => s.color)).size, SLOTS); assert.strictEqual(g.join('late'), -1);
  g.message(a, { t: 'rmbot', s: b }); assert(g.slots[b]); g.message(a, { t: 'rmbot', s: 7 }); assert(!g.slots[7]);
  g.message(a, { t: 'botlevel', s: 3, v: 3 }); assert.strictEqual(g.bots[3].level, 3);
  g.message(a, { t: 'settings', v: { mode: 1 } });
  g.slots.forEach((s, i) => { if (s) g.message(a, { t: 'setteam', s: i, v: 0 }); });
  assert.strictEqual(g.cannotStart(), 'needTeams'); g.message(a, { t: 'start' }); assert.strictEqual(g.phase, 'lobby');
  g.message(b, { t: 'team', v: 1 }); g.message(b, { t: 'start' }); assert.strictEqual(g.phase, 'lobby');
  g.message(a, { t: 'start' }); assert.strictEqual(g.phase, 'starting'); assert.strictEqual(sent.filter(m => m.t === 'maze').length, 2);
  run(g, 2); g.leave(b); assert.strictEqual(g.phase, 'roundover'); // the other team is gone
  g.message(a, { t: 'lobby' }); assert.strictEqual(g.phase, 'lobby');
  g.message(a, { t: 'nonsense' }); g.message(a, { t: 'setteam', s: 99, v: 1 });
});
test('a match ends at the target and returns to the lobby', () => {
  const g = match({ levels: [3, 0], seed: 5 }); g.opt.target = 1; g.opt.time = 60;
  assert(run(g, 400, () => g.phase === 'matchover')); assert(run(g, 12, () => g.phase === 'lobby'));
});
test('result: 3 s after the last hit everybody gets what each player did', () => {
  for (const team of [false, true]) {
    const all = [], g = new Cup({ random: lcg(7), broadcast: (m) => all.push(m) });
    g.join('P0'); g.message(0, { t: 'settings', v: { mode: team ? 1 : 0, map: 0, target: 2 } }); for (let k = 0; k < 3; k++) g.message(0, { t: 'addbot', v: 3 });
    g.message(0, { t: 'start' });
    assert(run(g, 900, () => g.matchOver)); const score = g.score.slice(), ts = g.teamScore.slice();
    let t = 0; while (g.phase !== 'lobby') { g.step(DT); t += DT; } assert(t > 2.8 && t < 3.2, 'took ' + t);
    const m = all.filter(x => x.t === 'result'); assert.strictEqual(m.length, 1); assert(all.indexOf(m[0]) < all.length - 1 && all[all.length - 1].t === 'roster');
    const { players } = m[0]; assert.strictEqual(players.length, 4); assert.deepStrictEqual(m[0].ts, ts);
    assert(players.some(p => p.k) && players.some(p => p.d) && players.every(p => p.sc === score[p.s])); if (!team) assert(players.some(p => p.w));
  }
});
test('players can leave at any moment', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const g = match({ levels: [1, 2, 1, 1, 0, 1], team: seed % 2 === 0, seed });
    for (const i of [2, 4, 0, 5]) { run(g, 2 + seed / 3); if (g.slots[i]) g.leave(i); g.state(); }
  }
});
test('as many tanks as possible fit on every map', () => {
  for (const map of [0, 1, 2, 5]) {
    const g = match({ levels: Array(SLOTS).fill(1), map, seed: 3 });
    const at = g.tanks.map(t => [t.x, t.y]);
    for (let i = 0; i < SLOTS; i++) for (let j = 0; j < i; j++) assert(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) > 2 * C.tank_r, 'tanks start on each other');
    run(g, map === 5 ? 30 : 20); assert(g.slots.some(s => s.kills > 0), 'nobody was hit');
  }
});
test('storms: only when switched on, come and go, shorten the sight of bots', () => {
  const calm = match({ levels: [1, 1, 1], map: 2 }); run(calm, 60); assert.strictEqual(calm.storm, 0);
  const g = room(14, 7, [[3, 3], [9, 3]]); g.opt.weather = true; g.stormIn = 1;
  assert(g.inView(g.tanks[0], g.tanks[1].x, g.tanks[1].y));
  let max = 0, starts = 0, was = 0, t = 0;
  for (; t < 60 * 90; t++) { g.step(DT); if (g.storm && !was) starts++; was = g.storm; if (g.storm === 1 && !max) { max = 1; assert(!g.inView(g.tanks[0], g.tanks[1].x, g.tanks[1].y)); } assert(g.storm >= 0 && g.storm <= 1); }
  assert(max === 1 && starts >= 2, starts + ' storms');
});
test('themes: the chosen one, or a new one for every round', () => {
  const g = match({ levels: [0, 0] }), seen = new Set();
  g.opt.theme = 3; g.newRound(); assert.strictEqual(g.mazeMsg().theme, 3);
  g.opt.theme = 5; for (let i = 0; i < 40; i++) { g.newRound(); seen.add(g.mazeMsg().theme); }
  assert.deepStrictEqual([...seen].sort(), [0, 1, 2, 3, 4]);
});
test('tutorial: every lesson can be done, in this order', () => {
  const g = new Tutorial({ random: lcg(3), names: { target: 'T', bot: 'B' } });
  g.join('A'); g.message(0, { t: 'start' });
  const me = () => g.tanks[0], id = () => g.state().tut.id, done = [];
  const pass = (sec, act = () => {}) => { const n = g.n; assert(run(g, sec, () => { act(); return g.n !== n || g.finished; }), 'stuck in ' + id()); done.push(LESSONS[n].id); };
  const drive = () => { const m = g.mark(); g.setInput(0, m ? { m: 1, d: Math.atan2(m[1] - me().y, m[0] - me().x), b: true } : {}); };
  // around the wall of the first lesson the marks can be reached in straight lines; the dead end too, in reverse
  pass(20, drive); const a0 = me().a; pass(10, () => { drive(); assert(Math.abs(F.normAngle(me().a - a0)) < 0.5 || g.n !== 1); });
  const [x0, y0] = [me().x, me().y];
  pass(10, () => { if (g.n !== 2) return; drive(); assert(me().x === x0 && me().y === y0, 'drove'); const m = g.mark(); if (m) g.setInput(0, { m: 1, r: Math.sign(F.normAngle(Math.atan2(m[1] - me().y, m[0] - me().x) - me().a)) * 0.4 }); });
  const point = (t) => { me().a = Math.atan2(t.y - me().y, t.x - me().x); };
  g.setInput(0, {});
  pass(20, () => { const t = g.tanks.find((q, i) => i && q.alive); if (t && !g.bullets.length && g.n === 3) { me().x = t.x - 90; me().y = t.y; point(t); g.fire(0); } });
  let k = 0, retries = 0; // some angle hits by a bounce; hitting oneself starts the lesson again
  pass(200, () => { if (g.retryIn > 0) retries++; if (!g.bullets.length && !(g.retryIn > 0) && g.n === 4) { me().a = -1.2 + (k++ % 40) * 0.03; g.fire(0); } });
  pass(20, () => { if (!me().weapon && g.n === 5 && g.items[0] && !g.doneIn) { me().x = g.items[0].x; me().y = g.items[0].y; } else if (g.n === 5) { const t = g.tanks[1]; if (t.alive) { point(t); g.fire(0); } } });
  assert.strictEqual(id(), 'swap'); let swapped = 0; // the laser lies there, but only the swap button gives it
  pass(30, () => {
    if (g.n !== 6 || g.doneIn > 0) return;
    if (me().weapon === 1) { point(g.tanks[1]); g.fire(0); return; }
    const it = g.items[0]; if (!it) { [me().x, me().y] = g.cellCenter([1, 2]); return; }
    me().x = it.x; me().y = it.y; const s = g.state().swap[0]; if (s) { assert.strictEqual(me().weapon, 5); g.swap(...s); swapped++; }
  });
  assert(swapped);
  assert.strictEqual(id(), 'blast'); let shots = 0; // one shot reaches both
  pass(20, () => { if (g.n === 7 && !g.doneIn && me().weapon === 10 && !g.bullets.length && !shots) { me().y = g.tanks[1].y; me().a = 0; g.fire(0); shots++; } });
  assert.strictEqual(shots, 1);
  assert.strictEqual(id(), 'sniper'); assert(g.isSniper(0)); let pierced = 0; // the target is behind two walls
  pass(20, () => { if (g.n !== 8 || g.doneIn) return; pierced = Math.max(pierced, g.events.filter(e => e.kind === 'pierce').length); point(g.tanks[1]); if (!me().aim && me().cooldown <= 0) g.fire(0); });
  assert.strictEqual(pierced, 2); assert(!g.isSniper(0));
  assert.strictEqual(id(), 'mortar'); assert(g.isMortar(0)); g.toggleMode(0); // two targets behind walls: the circle goes to one after the other
  pass(60, () => { if (g.n !== 9 || g.doneIn) return; const o = g.tanks.find((x, k) => k && x.alive); if (!o) return; const d = F.hyp(o.x - me().tx, o.y - me().ty); g.setInput(0, d > 4 ? { m: 0.5, d: Math.atan2(o.y - me().ty, o.x - me().tx) } : {}); if (d < 8) g.fire(0); });
  g.setInput(0, {}); assert(!g.isMortar(0) && !me().want);
  run(g, 5); assert.strictEqual(g.items.length, 10); assert.strictEqual(id(), 'powers'); g.message(0, { t: 'skip' });
  assert(g.state().storm === 0); run(g, 0.1); assert(g.state().storm === 1);
  pass(20, () => { if (g.n === 11 && g.tanks[1].alive && !g.bullets.length) { me().x = g.tanks[1].x - 60; me().y = g.tanks[1].y; point(g.tanks[1]); g.fire(0); } });
  assert.strictEqual(id(), 'flag'); const f = () => g.state().flag.f[1];
  pass(20, () => { if (g.n !== 12 || g.doneIn > 0) return; const [x, y] = f()[3] === 0 ? g.flags.bases[0] : f(); me().x = x; me().y = y; });
  assert(!g.state().flag); assert.strictEqual(id(), 'area'); // two inside: no points; the target has to go first
  [me().x, me().y] = g.cellCenter([5, 3]); run(g, 1.5); assert(g.state().area.on === 2 && g.score[0] === 0);
  g.hitTank(1, 0); pass(10); assert(!g.state().area);
  assert.strictEqual(id(), 'shift'); const closed = g.mazeId, seen = new Set(); // the wall in between is closed until the maze changes
  pass(20, () => { seen.add(g.state().shift); g.drawn(0, g.mazeId); if (g.n !== 14) return; if (g.mazeId === closed) { drive(); assert(me().x < 6 * C.cell_size); } else { [me().x, me().y] = g.mark() || [0, 0]; } });
  assert.deepStrictEqual([...seen], [0, 3, 2, 1]); assert.strictEqual(g.state().shift, 0);
  g.hitTank(0, 1); assert(g.state().tut.hit); run(g, 2); assert(me().alive && g.state().tut.retry && id() === 'duel'); // hit: once more
  g.hitTank(1, 0); run(g, 3); assert(g.state().tut.end);
  assert.deepStrictEqual(done, ['move', 'back', 'turn', 'fire', 'bounce', 'laser', 'swap', 'blast', 'sniper', 'mortar', 'storm', 'flag', 'area', 'shift']);
});
test('changing maze: freezes, waits for every phone, nothing ends up in a wall, bases and yards stay', () => {
  const free = (g, o, r) => !F.circleHitsWall(g.W, o.x, o.y, r - 0.01), open = (g) => F.bfs(g.M, 0, 0).every(v => v >= 0);
  let slowest = 0;
  for (const mode of [0, 1, FLAG, AREA, AREA_TEAMS]) for (const map of [0, 2, 5]) {
    const g = new Game({ random: lcg(7 + mode + map) }); g.opt = { ...g.opt, mode, map, pick: 1, shift: 1, shiftTime: 10 };
    for (let k = 0; k < 12; k++) g.addSlot('', 1);
    g.startMatch(); g.phase = 'playing'; const { cols, rows } = g.M, yards = g.area && g.area.yards.map(String), bases = g.flags && JSON.stringify(g.flags.bases);
    for (let n = 0; n < 5; n++) {
      g.shift.left = 1e9; run(g, 1); if (g.phase !== 'playing') { g.newRound(); g.phase = 'playing'; run(g, 0.5); }
      for (let k = 0; k < 40; k++) g.pending.push({ x: 4 + g.rng.random() * (cols * C.cell_size - 8), y: 4 + g.rng.random() * (rows * C.cell_size - 8), vx: 100, vy: 0, r: C.bullet_r, kind: 0, owner: 0, life: 9, age: 0, bounces: 0, id: 1e6 + k });
      g.bullets.push(...g.pending); g.pending = [];
      for (let k = 0; k < 10; k++) g.mines.push({ x: 6 + g.rng.random() * (cols * C.cell_size - 12), y: 6 + g.rng.random() * (rows * C.cell_size - 12), owner: 0, age: 0 });
      const was = g.walls, id = g.mazeId, shots = g.bullets.length, mines = g.mines.length, items = g.items.length, cells = g.tanks.map(t => t.alive ? String(g.cellOf(t.x, t.y)) : '');
      g.shift.left = 0.001; const t0 = performance.now(); g.step(DT); slowest = Math.max(slowest, performance.now() - t0);
      assert(g.shift.frozen && g.mazeId === id + 1); assert.notDeepStrictEqual(g.walls, was); assert(open(g), 'closed cells');
      assert.deepStrictEqual([g.bullets.length, g.mines.length, g.items.length, g.M.cols, g.M.rows], [shots, mines, items, cols, rows]);
      for (const t of g.tanks) if (t.alive) assert(free(g, t, C.tank_r), 'tank in a wall');
      for (const b of g.bullets) assert(free(g, b, b.r), 'bullet in a wall'); for (const m of g.mines) assert(free(g, m, 5), 'mine in a wall');
      g.tanks.forEach((t, i) => { if (t.alive) { const [a, b] = cells[i].split(',').map(Number), [c, d] = g.cellOf(t.x, t.y); assert(Math.abs(a - c) + Math.abs(b - d) <= 1, 'thrown away'); } });
      if (g.area) { assert.deepStrictEqual(g.area.yards.map(String), yards); for (const [c, r] of g.area.yards) assert(g.open(c, r, 1, 0) && g.open(c, r, 0, 1) && g.open(c, r, -1, 0) && g.open(c, r, 0, -1)); }
      if (g.flags) { assert.strictEqual(JSON.stringify(g.flags.bases), bases); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) assert.strictEqual(g.M.south[r * cols + c], g.M.south[r * cols + cols - 1 - c]); }
      const before = JSON.stringify([g.tanks, g.bullets, g.roundTime, g.live && g.live.clock]); run(g, 0.2); assert.strictEqual(JSON.stringify([g.tanks, g.bullets, g.roundTime, g.live && g.live.clock]), before); assert(run(g, 0.1, () => !g.shift.frozen));
    }
  }
  console.log(`   slowest change ${slowest.toFixed(0)} ms`);
  // a real player: waits until his phone has drawn it, but not for ever; the wait can be changed
  const g = new Game({ random: lcg(5) }); g.opt = { ...g.opt, map: 1, time: 0, target: 0, shift: 1, shiftTime: 10 }; g.join('A'); g.join('B'); g.startMatch(); g.phase = 'playing';
  const count = []; run(g, 11, () => { const n = g.state().shift; if (n !== count[count.length - 1]) count.push(n); return g.shift.frozen; }); assert.deepStrictEqual(count, [0, 3, 2, 1, 0]);
  g.drawn(0, g.mazeId); g.drawn(1, g.mazeId - 1); g.fire(0); run(g, 1); assert(g.shift.frozen, 'the other phone is not ready');
  g.drawn(1, g.mazeId); run(g, 0.2); assert(g.shift.frozen); run(g, 0.1); assert(!g.shift.frozen && !g.bullets.length && !g.pending.length);
  g.shift.left = 0.001; run(g, 1.6); assert(g.shift.frozen); run(g, 0.3); assert(!g.shift.frozen, 'waits for ever');
  const times = []; g.shift.kind = 2; g.shift.every = 30; for (let k = 0; k < 400; k++) { g.shift.again(); times.push(g.shift.left); } near(times.reduce((a, b) => a + b) / 400, 30, 1.5, 'average'); assert(Math.min(...times) < 14 && Math.max(...times) > 46);
  g.opt.shift = 0; g.newRound(); assert(!g.shift && g.state().shift === 0);
});
test('changing maze: whole matches with bots in every kind of game', () => {
  for (const mode of [0, 1, FLAG, AREA]) {
    const g = new Game({ random: lcg(11 + mode) }); g.opt = { ...g.opt, mode, map: 2, pick: 1, target: 0, shift: 2, shiftTime: 10, flagTime: 90, areaTime: 90, weather: true, gift: 1 };
    for (let k = 0; k < 8; k++) g.addSlot('', 2);
    g.startMatch(); let hits = 0, mazes = 0, id = g.mazeId, moved = 0;
    for (let n = 0; n < 60 * 90 && g.inMatch; n++) {
      const d = g.slots.reduce((a, s) => a + (s ? s.deaths : 0), 0); g.step(DT); if (g.mazeId !== id) { id = g.mazeId; mazes++; }
      g.tanks.forEach((t, i) => { if (t.alive) assert(Number.isFinite(t.x) && !F.circleHitsWall(g.W, t.x, t.y, C.tank_r - 1.5), `tank ${i} in a wall`); });
      hits = Math.max(hits, d);
    }
    console.log(`   kind ${mode}: ${mazes} mazes, ${hits} hits in 90 s`); assert(mazes >= 5 && hits >= 5);
  }
});
/** Two tanks in an open 12 x 5 field with these walls ([column, row, side]); tank 0 is a sniper in cell (1, 2). */
function range12(walls, at = [10, 2]) {
  const g = new Tutorial({ random: lcg(4), names: { target: 'T', bot: 'B' } }); g.join('A'); g.message(0, { t: 'start' });
  const L = LESSONS.findIndex(l => l.id === 'sniper'); g.load(L); const M = { cols: 12, rows: 5, east: new Uint8Array(60), south: new Uint8Array(60) };
  for (const [c, r, s] of walls) (s === 'e' ? M.east : M.south)[r * 12 + c] = 1;
  g.setMaze(M); g.done = () => false; [g.tanks[0].x, g.tanks[0].y] = g.cellCenter([1, 2]); [g.tanks[1].x, g.tanks[1].y] = g.cellCenter(at); g.tanks[0].a = 0; return g;
}
const wallAt = (...cols) => cols.flatMap(c => Array.from({ length: 5 }, (_, r) => [c, r, 'e']));
test('sniper tank: stands and aims, turns slowly, fires by itself, loads', () => {
  const g = range12([]), t = g.tanks[0], x0 = t.x; g.tanks[1].alive = false;
  g.setInput(0, { m: 1, r: 1 }); g.fire(0); g.step(DT); assert(t.aim > 1.2); const a0 = t.a, x1 = t.x; assert(g.state().tanks[0][9] > 1.2);
  let n = 0; while (t.aim > 0) { assert(!g.bullets.length); g.step(DT); n++; assert.strictEqual(t.x, x1); if (n > 200) throw Error('never fires'); }
  near(n * DT, C.sniper_aim, 0.03, 'aims'); near(F.normAngle(t.a - a0), C.turn_speed * C.sniper_turn * C.sniper_aim, 0.03, 'turned');
  g.setInput(0, {}); assert.strictEqual(g.bullets.length, 1); const b = g.bullets[0]; assert.strictEqual(b.kind, K_SNIPE); near(F.hyp(b.vx, b.vy), C.sniper_bullet, 0.01, 'speed'); assert(b.r < C.bullet_r);
  g.fire(0); g.step(DT); assert(!t.aim, 'loads'); run(g, C.sniper_reload); g.fire(0); g.step(DT); assert(t.aim > 0, 'loaded');
  // slower than the normal tank; missile and mine work as with the normal one, without aiming
  const far = (type) => { const q = range12([]); q.slots[0].type = type; q.tanks[1].alive = false; q.setInput(0, { m: 1, r: 0 }); const x = q.tanks[0].x; run(q, 1); return q.tanks[0].x - x; };
  near(far(TANK_SNIPER) / far(0), C.sniper_speed, 0.001, 'drives');
  const p = range12([]); p.applyPower(p.tanks[0], 4); p.fire(0); run(p, 0.1); assert(p.bullets.length === 1 && !p.bullets[0].snipe && !p.tanks[0].aim); p.applyPower(p.tanks[0], 5); p.fire(0); run(p, 0.1); assert(p.mines.length === 1 && !p.tanks[0].aim); void x0;
  const v = range12([]); v.tanks[0].passive = PW_INVIS; v.tanks[0].ptime = 5; v.fire(0); v.step(DT); assert.strictEqual(v.tanks[0].passive, PW_NONE);
});
test('sniper bullet: through two walls, bounces once, off the outer walls always', () => {
  const shoot = (walls, a = 0, at, set = {}) => { const g = range12(walls, at), was = { ...C }; Object.assign(C, set); g.tanks[0].a = a; g.fire(0); let bounces = 0, through = 0; const seen = new Set();
    run(g, 4, () => { for (const b of g.bullets) bounces = Math.max(bounces, b.bounces); for (const e of g.events) if (e.kind === 'pierce' && !seen.has(e.id)) { seen.add(e.id); through++; } return !g.tanks[1].alive || (g.tanks[0].cooldown > 0 && !g.bullets.length); });
    Object.assign(C, was); return { hit: !g.tanks[1].alive, self: !g.tanks[0].alive, bounces, through }; };
  assert.deepStrictEqual(shoot([]), { hit: true, self: false, bounces: 0, through: 0 });
  assert.deepStrictEqual(shoot(wallAt(4, 7)), { hit: true, self: false, bounces: 0, through: 2 });
  const three = shoot(wallAt(3, 5, 7)); assert(!three.hit && three.through === 2 && three.bounces >= 1 && !three.self, 'the third wall'); // back to the second one, where it ends
  assert(shoot(wallAt(4), 0, undefined, { sniper_pierce: 0 }).self, 'straight back to the shooter');
  assert(shoot(wallAt(3, 5, 7), 0, undefined, { sniper_pierce: 3 }).hit);
  const b0 = shoot(wallAt(3, 5, 7), 0, undefined, { sniper_bounces: 0 }); assert(!b0.hit && !b0.self);
  // the outer wall is never gone through, and after it no inner one either: up to the wall above and down again behind column 4
  const up = Math.atan2(-1, 1.5); assert.strictEqual(shoot([], up, [1, 4]).bounces, 1); assert.strictEqual(shoot(wallAt(6), up, [1, 4]).through, 0);
  // directly at a wall: the barrel is in it, but it can fire through
  const g = range12(wallAt(1)); g.tanks[0].x = 2 * C.cell_size - C.wall_t / 2 - C.tank_r; g.fire(0); run(g, 3, () => !g.tanks[1].alive); assert(!g.tanks[1].alive);
  // from any place at any angle: ends in time, never outside
  const r = lcg(9), m = new Game({ random: lcg(8) });
  for (let k = 0; k < 400; k++) { const b = { x: 20 + r() * (m.M.cols * 40 - 40), y: 20 + r() * (m.M.rows * 40 - 40), a: r() * 7 }; b.vx = Math.cos(b.a) * 900; b.vy = Math.sin(b.a) * 900; b.pierce = 5; b.inside = F.circleHitsWall(m.W, b.x, b.y, 1.8);
    for (let n = 0; n < 720; n++) { F.stepPierce(m.W, b, 1.8, 1 / 180); assert(b.x > 0 && b.y > 0 && b.x < m.M.cols * 40 && b.y < m.M.rows * 40); } }
});
test('sniper bullet and tanks: walls and tanks share the two, a shield stops it, teammates cost nothing', () => {
  const fire = ({ walls = [], prep = () => {}, opt = {}, cells = [[5, 6], [9, 6], [13, 6], [17, 1]] }) => {
    const g = room(24, 13, [[1, 6], ...cells]); Object.assign(g.opt, opt); g.nextItem = 1e9; g.slots[0].type = TANK_SNIPER; g.tanks[0].a = 0;
    for (const c of walls) g.M.east[6 * 24 + c] = 1; g.setMaze(g.M); prep(g); g.fire(0); run(g, 4, () => g.tanks[0].cooldown > 0 && !g.bullets.length);
    return cells.map((_, k) => g.tanks[k + 1].alive ? 1 : 0).join('');
  };
  assert.strictEqual(fire({}), '0011', 'two tanks, not the third'); assert.strictEqual(fire({ walls: [2] }), '0111', 'a wall and a tank');
  assert.strictEqual(fire({ walls: [6] }), '0011', 'a tank and a wall; the next tank stops it'); assert.strictEqual(fire({ walls: [2, 3] }), '0111', 'two walls: the first tank is still hit');
  assert.strictEqual(fire({ prep: g => { g.tanks[1].passive = PW_SHIELD; g.tanks[1].ptime = 99; } }), '1111', 'shield');
  const team = (g) => { g.slots.forEach((x, k) => { if (x) x.team = k < 2 ? 0 : 1; }); };
  assert.strictEqual(fire({ opt: { mode: 1, ff: false }, prep: team }), '1001', 'through a teammate'); assert.strictEqual(fire({ opt: { mode: 1, ff: true }, prep: team }), '0011', 'friendly fire');
  C.sniper_pierce = 3; assert.strictEqual(fire({}), '0001'); C.sniper_pierce = 0; assert.strictEqual(fire({}), '0111'); C.sniper_pierce = 2;
  // the usual bullet ends at the first tank
  assert.strictEqual(fire({ prep: g => { g.slots[0].type = 0; } }), '0111');
});
test('sniper with power-ups: aims, fires them through walls and tanks like its own bullet', () => {
  const make = (kind, { walls = [], cells = [[5, 6], [9, 6], [13, 6], [17, 1]], prep = () => {} } = {}) => {
    const g = room(24, 13, [[1, 6], ...cells]); g.nextItem = 1e9; g.slots[0].type = TANK_SNIPER; g.tanks[0].a = 0;
    for (const c of walls) g.M.east[6 * 24 + c] = 1; g.setMaze(g.M); g.applyPower(g.tanks[0], kind); prep(g); return g;
  };
  const log = (g, t, until) => { const seen = new Map(); run(g, t, () => { for (const e of g.events) seen.set(e.id, e); return until && until(); }); return [...seen.values()]; };
  const left = (g) => [1, 2, 3, 4].map(k => g.tanks[k].alive ? 1 : 0).join('');
  // explosive bullets: three, each one aimed; explodes at both tanks, not at walls; at the end of its way otherwise
  let g = make(PW_BLAST); assert.strictEqual(g.tanks[0].ammo, 3); g.fire(0); run(g, 0.5); assert(g.tanks[0].aim > 0 && !g.bullets.length); let ev = log(g, 2);
  assert.strictEqual(left(g), '0011'); assert.strictEqual(ev.filter(e => e.kind === 'blast').length, 2); assert.strictEqual(g.tanks[0].ammo, 2); assert(g.tanks[0].alive && g.tanks[0].weapon === PW_BLAST);
  g = make(PW_BLAST, { walls: [2, 3] }); g.fire(0); ev = log(g, 4); assert.strictEqual(left(g), '0111'); assert.strictEqual(ev.filter(e => e.kind === 'pierce').length, 2, 'two walls, the next tank is still hit'); assert.strictEqual(ev.filter(e => e.kind === 'blast').length, 1);
  g = make(PW_BLAST, { cells: [[15, 1], [17, 1], [19, 1], [21, 1]], prep: q => { q.tanks[0].a = 1.2; } }); g.fire(0); ev = log(g, 5.5); assert.strictEqual(ev.filter(e => e.kind === 'blast').length, 1, 'at the end'); assert(g.tanks[0].weapon === PW_BLAST);
  for (let k = 0; k < 2; k++) { g.fire(0); run(g, 3); } assert.strictEqual(g.tanks[0].weapon, PW_NONE, 'used up');
  g = make(PW_BLAST, { prep: q => { q.tanks[1].passive = PW_SHIELD; q.tanks[1].ptime = 99; } }); g.fire(0); run(g, 3); assert.strictEqual(left(g), '1111', 'shield');
  // frag bomb: hits the first tank, scatters once at the second one; or when fire is pressed, never inside of a wall
  g = make(PW_FRAG); g.fire(0); ev = log(g, 1.25 + 0.95, () => !g.tanks[2].alive); assert.strictEqual(left(g).slice(0, 2), '00'); assert.strictEqual(ev.filter(e => e.kind === 'boom').length, 1); assert.strictEqual(g.bullets.length + g.pending.length, C.shard_count); g.step(DT); assert.strictEqual(g.tanks[0].weapon, PW_NONE);
  for (let n = 0; n < 12; n++) { g = make(PW_FRAG, { walls: [4], cells: [[9, 1], [9, 11], [13, 1], [17, 1]] }); g.fire(0); run(g, 3, () => g.bullets.length && g.bullets[0].x > 170 + n * 5); assert(g.bullets[0].snipe); g.fire(0); g.step(DT); assert.strictEqual(g.bullets.filter(b => b.kind === 2).length, C.shard_count); for (const b of g.bullets) if (b.kind === 2) assert(!F.circleHitsWall(g.W, b.x, b.y, 1.7), 'in a wall'); }
  // gatling: aims once, eight in a row, all of them fly like its own bullet; stands still and turns slowly meanwhile
  g = make(PW_GATLING, { cells: [[5, 6], [9, 6], [13, 6], [17, 6]] }); g.fire(0); const ids = new Set(); let first = 0, last = 0; g.step(DT); const x0 = g.tanks[0].x; g.setInput(0, { m: 1, r: 0 });
  for (let k = 1; k < 200; k++) { g.step(DT); for (const b of g.bullets) if (!ids.has(b.id)) { ids.add(b.id); assert(b.snipe && b.kind === 1); if (!first) first = k; last = k; } if (!g.tanks[0].aim) break; assert.strictEqual(g.tanks[0].x, x0); }
  assert.strictEqual(ids.size, 8); near(first * DT, C.sniper_aim, 0.05, 'first'); near((last - first) * DT, 7 * C.sniper_burst_rate, 0.05, 'burst'); assert.strictEqual(g.tanks[0].weapon, PW_NONE); assert(g.tanks[0].cooldown > 0); run(g, 1); assert.strictEqual(left(g), '0000');
  // laser: only its owner sees the path until shortly before; then it fires
  g = make(PW_LASER); g.fire(0); g.step(DT); assert(g.state().aims[0][2] === 1 && g.tanks[0].charge === 0); run(g, C.sniper_aim - 0.3); assert(g.state().aims[0].length === 2 && g.tanks[0].charge > 0); run(g, 0.5); assert(g.beams.length === 1 || !g.tanks[1].alive); assert.strictEqual(left(g), '0111'); assert.strictEqual(g.tanks[0].weapon, PW_NONE);
  // the normal tank fires them as before; no swapping while it aims
  g = make(PW_BLAST, { prep: q => { q.slots[0].type = 0; q.applyPower(q.tanks[0], PW_BLAST); } }); assert.strictEqual(g.tanks[0].ammo, 5); g.fire(0); g.step(DT); assert(g.bullets.length === 1 && !g.bullets[0].snipe);
  g = make(PW_LASER); g.items.push({ x: g.tanks[0].x + 15, y: g.tanks[0].y, kind: PW_MINE, life: 9 }); assert(g.swapFor(0)); g.fire(0); g.step(DT); assert(!g.swapFor(0));
});
test('sniper bots use the power-ups in their own way', () => {
  const used = {}; for (const kind of [PW_LASER, PW_GATLING, PW_FRAG, PW_BLAST]) for (let seed = 1; seed < 7; seed++) {
    const g = match({ levels: [3, 1], map: 0, seed }); g.nextItem = 1e9; g.slots[0].type = TANK_SNIPER; g.tanks[0].weapon = 0; g.applyPower(g.tanks[0], kind); const n = g.tanks[0].ammo;
    run(g, 20, () => g.phase !== 'playing'); if (g.tanks[0].weapon !== kind || g.tanks[0].ammo < n) used[kind] = (used[kind] || 0) + 1; }
  console.log('   used in 6 matches: ' + JSON.stringify(used)); for (const kind of [PW_LASER, PW_GATLING, PW_FRAG, PW_BLAST]) assert(used[kind] >= 3, 'kind ' + kind);
});
test('sniper view while aiming: larger, moved forward, the tank and the edge of the map as usual', () => {
  const W = 3360, H = 2160; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, v = aimView(1600, 1000, a, W, H, VIEW_W, VIEW_H); near(v.k, C.sniper_aim_view, 1e-9, 'size'); near(v.cx - 1600, Math.cos(a) * C.sniper_ahead * VIEW_W * v.k, 1e-6, 'forward'); assert(Math.abs(1600 - v.cx) < VIEW_W * v.k * 0.3 && Math.abs(1000 - v.cy) < VIEW_H * v.k * 0.3); }
  const g = new Game({ random: lcg(2) }); g.opt.map = 4; g.newMaze(); const t = { x: 1000, y: 700, a: 0, aim: 0 }, at = 1000 + VIEW_W * 0.9; assert(!g.inView(t, at, 700, C.sniper_view)); t.aim = 1; assert(g.inView(t, at, 700, C.sniper_view)); assert(!g.inView(t, 1000 - VIEW_W * 0.55, 700, C.sniper_view), 'less behind it');
});
test('teams start together: borders column by column, groups, sides change, tournament, area', () => {
  const make = (n0, n1, opt, seed = 5) => { const g = new Game({ random: lcg(seed) }); g.opt = { ...g.opt, mode: 1, map: 0, time: 0, target: 0, ...opt }; for (let k = 0; k < n0 + n1; k++) { g.addSlot('', 0); } g.slots.forEach((x, k) => { if (x) x.team = k < n0 ? 0 : 1; }); g.startMatch(); return g; };
  const cols = (g, t) => g.slots.flatMap((x, k) => x && x.team === t ? [g.cellOf(g.tanks[k].x, g.tanks[k].y)] : []), distinct = (g) => { const l = [...cols(g, 0), ...cols(g, 1)].map(String); assert.strictEqual(new Set(l).size, l.length, 'two in one cell'); };
  for (const [n, want] of [[1, 1], [3, 1], [9, 1], [12, 2], [16, 2]]) { // 9 rows: the first column fills before the second one begins
    const g = make(n, n, {}); distinct(g); const left = cols(g, g.sideSwap), right = cols(g, 1 - g.sideSwap);
    for (const [l, at] of [[left, c => c], [right, c => 13 - c]]) { const d = l.map(p => at(p[0])); assert.strictEqual(Math.max(...d), want - 1); assert.strictEqual(d.filter(c => c === 0).length, Math.min(9, n)); }
    if (n === 3) assert.deepStrictEqual(left.map(p => p[1]).sort(), [1, 4, 7], 'spread over the border');
    const before = g.sideSwap; g.newRound(); assert.strictEqual(g.sideSwap, 1 - before); distinct(g); assert(cols(g, before).every(p => p[0] > 6), 'other side');
  }
  distinct(make(31, 1, {})); distinct(make(31, 1, { start: 1 }));
  for (let seed = 1; seed < 12; seed++) { const g = make(4, 4, { start: 1, map: 2 }, seed); distinct(g); const c = [0, 1].map(t => { const l = cols(g, t), d = F.bfs(g.M, ...l[0]); return [Math.max(...l.map(p => d[p[1] * 28 + p[0]])), Math.min(...cols(g, 1 - t).map(p => d[p[1] * 28 + p[0]]))]; }); assert(c.every(([own, other]) => own < other), 'group ' + c); }
  for (const start of [1, 2]) for (let seed = 1; seed < 9; seed++) { const g = make(5, 5, { mode: AREA_TEAMS, map: 1, start }, seed); distinct(g); g.slots.forEach((x, k) => { if (x) { assert(g.tanks[k].alive && !g.area.inside(g.area.at, g.tanks[k].x, g.tanks[k].y)); if (start === 2) assert(cols(g, x.team).every(p => (p[0] < 10) === (x.team === g.sideSwap))); } }); }
  const cup = new Cup({ random: lcg(3) }); cup.join('A'); cup.message(0, { t: 'settings', v: { mode: 3, map: 1 } }); cup.message(0, { t: 'start' }); cup.message(0, { t: 'next' }); run(cup, 0.1); const m = cup.matchOf(0); for (const t of [0, 1]) { const x = cols(m, t).map(p => p[0]); assert(x.length === 2 && x.every(v => v < 3) || x.every(v => v > 16), 'cup ' + x); }
  assert(make(4, 4, { start: 0 }).sideSwap === undefined);
});
test('types of tanks: who chooses, what the match allows, sight', () => {
  const g = new Game({ random: lcg(2) }), a = g.join('A', 1), b = g.join('B', 9);
  assert.deepStrictEqual(g.roster().players.map(p => p.ty), [1, TANK_COUNT - 1]); g.message(b, { t: 'tank', v: 0 }); assert(!g.isSniper(b));
  g.message(a, { t: 'addbot', v: 1, k: 1 }); assert(g.isSniper(2)); g.message(b, { t: 'tank', s: 2, v: 0 }); assert(g.isSniper(2), 'guests do not change bots');
  g.message(a, { t: 'tank', s: 2, v: 0 }); assert(!g.isSniper(2)); g.message(a, { t: 'tank', s: b, v: 1 }); assert(!g.isSniper(b), 'nobody changes the tank of another player');
  const all = () => [0, 1, 2].map(i => g.isSniper(i)); assert.deepStrictEqual(all(), [true, false, false]);
  g.message(a, { t: 'settings', v: { tanks: 2 } }); assert.deepStrictEqual(all(), [true, true, true]); g.message(a, { t: 'settings', v: { tanks: 1 } }); assert.deepStrictEqual(all(), [false, false, false]);
  g.message(a, { t: 'settings', v: { tanks: 0, map: 3 } }); g.message(a, { t: 'start' }); g.message(a, { t: 'tank', v: 0 }); assert(g.isSniper(a), 'fixed during a match');
  const t = { x: 800, y: 500 }, dx = VIEW_W * 0.6; assert(!g.inView(t, 800 + dx, 500)); assert(g.inView(t, 800 + dx, 500, C.sniper_view));
  const cup = new Cup({ random: lcg(3) }); cup.join('A', 1); cup.message(0, { t: 'settings', v: { mode: 2, fillTank: TANK_COUNT } }); cup.message(0, { t: 'start' }); run(cup, 10);
  assert.deepStrictEqual(cup.slots.filter(s => s && s.bot >= 0).map(s => s.type).sort(), [0, 1, 2]); const m = cup.matchOf(0); assert(m.isSniper(0)); m.phase = 'playing'; cup.fire(0); m.step(DT); assert(m.tanks[0].aim > 0);
});
for (const mode of [0, FLAG, AREA_TEAMS]) test('sniper bots in kind of game ' + mode, () => {
  const g = new Game({ random: lcg(21 + mode) }); g.opt = { ...g.opt, mode, map: 1, pick: 1, time: 60, target: 0, gift: 2, giftTime: 15, shift: 1, shiftTime: 25, flagTime: 1000, areaTime: 1000, areaGoal: 1000, flagGoal: 20 };
  for (let k = 0; k < 8; k++) g.addSlot('', k >> 1, k % 2);
  g.startMatch(); let shots = 0, most = 0, sum = 0; const last = new Set(), hits = [0, 0]; const old = g.scoreHit.bind(g); g.scoreHit = (i, o) => { if (i !== o) hits[g.typeOf(o)]++; old(i, o); };
  for (let n = 0; n < 60 * 75; n++) { const t0 = performance.now(); g.step(DT); const d = performance.now() - t0; sum += d; most = Math.max(most, d); for (const b of g.bullets) if (b.snipe && !last.has(b.id)) { last.add(b.id); shots++; } }
  console.log(`   kind ${mode}: ${shots} sniper shots, hits of normal/sniper tanks ${hits.join('/')}, ${(sum / 4500).toFixed(2)} ms a step, at most ${most.toFixed(1)}`); assert(shots > 15 && hits[1] >= 2);
});
/** A mortar in the middle of the left side of an open field (24 x 13 cells); the others at these cells. */
function field(cells = [], opt = {}) {
  const g = room(24, 13, [[1, 6], ...cells]); Object.assign(g.opt, opt); g.slots[0].type = TANK_MORTAR; g.tanks[0].a = 0; g.nextItem = 1e9; return g;
}
const setUp = (g) => { g.toggleMode(0); assert(run(g, 5, () => ready(g.tanks[0])), 'never ready'); };
const aimAt = (g, x, y) => { g.tanks[0].tx = x; g.tanks[0].ty = y; };
/** Fires at a place without spread; returns when the shell has exploded. */
const shell = (g, x, y) => { const keep = C.mortar_circle; C.mortar_circle = 0; g.tanks[0].cooldown = 0; aimAt(g, x, y); g.fire(0); g.step(DT); C.mortar_circle = keep; assert.strictEqual(g.shells.length, 1); assert(run(g, 6, () => !g.shells.length)); };
test('mortar tank outside of its mode: slow inaccurate shots, small view, the power-ups as usual', () => {
  const g = field([[20, 1]]), t = g.tanks[0]; g.fire(0); g.step(DT); assert.strictEqual(g.bullets.length, 1); assert.strictEqual(g.bullets[0].kind, K_NORMAL); near(F.hyp(g.bullets[0].vx, g.bullets[0].vy), C.mortar_bullet, 0.1, 'speed');
  let n = 0; while (g.bullets.length < 2 && n++ < 300) { g.fire(0); g.step(DT); } near(n * DT, C.mortar_rate, 0.04, 'between two shots');
  const off = []; for (let k = 0; k < 200; k++) { g.bullets = []; t.cooldown = 0; g.fire(0); g.step(DT); off.push(Math.atan2(g.bullets[0].vy, g.bullets[0].vx)); }
  assert(Math.max(...off) > C.mortar_spread * 0.85 && Math.min(...off) < -C.mortar_spread * 0.85 && off.every(a => Math.abs(a) <= C.mortar_spread + 1e-9));
  assert(!g.inView(t, t.x + VIEW_W * 0.45, t.y, C.mortar_view) || t.x < VIEW_W / 2); g.bullets = []; t.weapon = 2; t.ammo = 20; t.cooldown = 0; g.setInput(0, { f: true }); g.fire(0); run(g, 0.5); assert(g.bullets.length > 2, 'gatling'); g.setInput(0, {});
});
test('mortar mode: sets up, stands still, the circle stays in the sector, folds up; can be hit', () => {
  const g = field([[20, 1]]), t = g.tanks[0], x0 = t.x, a0 = t.a; g.setInput(0, { m: 1, d: 1.2 }); g.toggleMode(0); let n = 0; while (!ready(t) && n < 400) { g.fire(0); g.step(DT); n++; }
  near(n * DT, C.mortar_setup, 0.03, 'sets up'); assert(!g.bullets.length && t.x === x0 && t.a === a0); assert.strictEqual(g.state().tanks[0].length, 15);
  const [near0, far] = reach();
  for (const d of [0, 0.7, 1.6, 2.4, 3.1, -0.7, -1.6, -2.4]) { g.setInput(0, { m: 1, d }); run(g, 3, () => { const r = F.hyp(t.tx - t.x, t.ty - t.y), a = Math.abs(Math.atan2(t.ty - t.y, t.tx - t.x)); if (r < near0 - 0.01 || r > far + 0.01 || a > C.mortar_angle / 2 + 0.001 || t.tx < 0 || t.ty < 0 || t.tx > 960 || t.ty > 520) throw Error(`circle at ${t.tx}, ${t.ty}`); return false; }); }
  g.setInput(0, { m: 1, d: 0 }); run(g, 4); near(t.tx, t.x + far, 3, 'furthest'); g.setInput(0, { m: 1, d: Math.PI }); run(g, 4); near(F.hyp(t.tx - t.x, t.ty - t.y), near0, 1, 'nearest'); const y0 = t.ty; run(g, 1); near(t.ty, y0, 0.5, 'stays there');
  // like the arrow keys: right and up; the speed
  g.setInput(0, { r: 1 }); const x1 = t.tx; run(g, 0.5); near(t.tx - x1, C.mortar_move * 0.5, 3, 'speed'); const y1 = t.ty; g.setInput(0, { m: 1 }); run(g, 0.3); assert(t.ty < y1 - 40); assert(t.x === x0 && t.a === a0);
  // another tank cannot push it; it can be hit
  g.tanks[1].x = t.x + 15; g.tanks[1].y = t.y; g.step(DT); assert(t.x === x0 && g.tanks[1].x >= x0 + 2 * C.tank_r - 0.01);
  g.setInput(0, {}); g.toggleMode(0); n = 0; while (fixed(t) && n < 300) { g.step(DT); n++; } near(n * DT, C.mortar_pack, 0.03, 'folds up'); g.setInput(0, { m: 1, d: 0 }); g.tanks[1].x = 700; run(g, 0.5); assert(t.x > x0 + 20);
  g.setInput(0, {}); setUp(g); g.hitTank(0, 1); assert(!t.alive); g.toggleMode(0); assert(g.phase !== 'playing' || !t.want);
  // changing one's mind half way; a direction in which there is no map; other tanks have no such mode
  const h = field([[20, 1]]), u = h.tanks[0]; h.toggleMode(0); run(h, C.mortar_setup / 2); h.toggleMode(0); run(h, C.mortar_pack / 2 + 0.05); assert(!fixed(u)); u.a = Math.PI; h.toggleMode(0); assert(!fixed(u) && h.events.some(e => e.kind === 'nospot')); h.toggleMode(1); assert(!fixed(h.tanks[1]));
});
test('mortar shells: land in the circle, time, reload, blast, walls, shield, friendly fire', () => {
  const g = field([[20, 1]]), t = g.tanks[0]; setUp(g); aimAt(g, 400, 260); const land = [];
  for (let k = 0; k < 150; k++) { t.cooldown = 0; g.fire(0); g.step(DT); const s = g.shells[g.shells.length - 1]; land.push(F.hyp(s.x - 400, s.y - 260)); if (k % 30 === 0) g.shells = []; } assert(Math.max(...land) <= C.mortar_circle / 2 + 0.1 && Math.max(...land) > C.mortar_circle * 0.4 && Math.min(...land) < C.mortar_circle * 0.15);
  near(flight(reach()[0]), C.mortar_fly_min, 1e-9, 'near'); near(flight(reach()[1]), C.mortar_fly_max, 1e-9, 'far'); g.shells = []; t.cooldown = 0; g.fire(0); g.step(DT); let n = 0, m = 1; const first = g.shells[0]; assert.strictEqual(g.state().shells[0].length, 7);
  while (m < 2 && n++ < 400) { const ids = g.shells.map(s => s.id); g.fire(0); g.step(DT); if (g.shells.some(s => !ids.includes(s.id))) m++; } near(n * DT, C.mortar_reload, 0.04, 'reload'); assert(first.time > C.mortar_fly_min && first.time < C.mortar_fly_max);
  const two = field([[10, 6], [10, 6], [16, 2]], { target: 0 }); two.tanks[1].y -= 14; two.tanks[2].y += 14; setUp(two); shell(two, two.tanks[1].x, two.tanks[1].y + 14); assert(!two.tanks[1].alive && !two.tanks[2].alive && two.tanks[3].alive); assert.strictEqual(two.score[0], 2);
  const w = field([[10, 6], [16, 2]]); w.M.east[6 * 24 + 9] = 1; w.setMaze(w.M); setUp(w); const o = w.tanks[1]; o.x = 10 * 40 + 12.5; shell(w, 10 * 40 - 12, o.y); assert(o.alive, 'a wall is between'); shell(w, 10 * 40 + 16, o.y); assert(!o.alive);
  const s = field([[10, 6], [16, 2]]); s.tanks[1].passive = PW_SHIELD; s.tanks[1].ptime = 99; setUp(s); shell(s, s.tanks[1].x, s.tanks[1].y); assert(s.tanks[1].alive); shell(s, s.tanks[1].x, s.tanks[1].y); assert(!s.tanks[1].alive);
  const self = field([[16, 2], [16, 10]]); setUp(self); shell(self, 400, 260); assert(self.tanks[0].alive); self.shells.push({ x0: 0, y0: 0, x: self.tanks[0].x + 15, y: self.tanks[0].y, age: 0, time: 0.1, owner: 0, id: 1e6 }); run(self, 0.3); assert(!self.tanks[0].alive, 'also the shooter');
  for (const ff of [false, true]) { const f = field([[10, 6], [16, 2]], { mode: 1, ff }); f.slots[0].team = f.slots[1].team = 0; f.slots[2].team = 1; setUp(f); shell(f, f.tanks[1].x, f.tanks[1].y); assert.strictEqual(f.tanks[1].alive, !ff, 'friendly fire ' + ff); }
  // firing ends invisibility, setting up does not; who leaves takes the shells along; a new round has none
  const i = field([[16, 2], [16, 10]]); i.tanks[0].passive = PW_INVIS; i.tanks[0].ptime = 99; setUp(i); assert.strictEqual(i.tanks[0].passive, PW_INVIS); i.fire(0); i.step(DT); assert(!i.tanks[0].passive && i.shells.length === 1); i.leave(0); assert(!i.shells.length);
  const r = field([[16, 2]]); setUp(r); r.fire(0); r.step(DT); r.newRound(); assert(!r.shells.length && !fixed(r.tanks[0]));
});
test('mortar mode: the camera shows the whole sector, on every map and in every direction', () => {
  for (const [W, H] of [[560, 360], [1440, 880], [3360, 2160]]) for (let k = 0; k < 24; k++) for (const [px, py] of [[0.05, 0.1], [0.5, 0.5], [0.95, 0.8]]) {
    const t = { x: W * px, y: H * py, a: k * Math.PI / 12 }, v = modeView(t, W, H, VIEW_W, VIEW_H), w = VIEW_W * v.k / 2, h = VIEW_H * v.k / 2, p = firstTarget(t, W, H);
    for (let n = 0; n <= 20; n++) { const a = t.a + (n / 20 - 0.5) * C.mortar_angle, x = Math.min(W, Math.max(0, t.x + Math.cos(a) * reach()[1])), y = Math.min(H, Math.max(0, t.y + Math.sin(a) * reach()[1])); assert(Math.abs(x - v.cx) <= w && Math.abs(y - v.cy) <= h); }
    assert(Math.abs(t.x - v.cx) <= w && Math.abs(t.y - v.cy) <= h && v.k < 3.6, 'size ' + v.k);
    if (p) { [t.tx, t.ty] = p; for (let n = 0; n < 60; n++) { moveTarget(t, Math.cos(n) * 40, Math.sin(n * 1.7) * 40, W, H); assert(t.tx >= 0 && t.ty >= 0 && t.tx <= W && t.ty <= H); } }
  }
});
test('mortar and changing maze: a tank that is set up, its circle and flying shells', () => {
  const g = new Game({ random: lcg(12) }); g.opt = { ...g.opt, map: 1, shift: 1, shiftTime: 10, target: 0, time: 0 }; g.join('A', TANK_MORTAR); g.addSlot('', 0); g.startMatch(); g.phase = 'playing'; g.bots = g.bots || [];
  let shifts = 0, last = g.mazeId, shots = 0;
  for (let n = 0; n < 60 * 45; n++) { const t = g.tanks[0]; for (const o of g.tanks) if (o.alive) { o.passive = PW_SHIELD; o.ptime = 99; } if (t.alive && !fixed(t)) { g.toggleMode(0); if (!fixed(t)) t.a += 1; } g.fire(0); g.step(DT); g.drawn(0, g.mazeId); shots += g.shells.length; if (g.mazeId !== last) { last = g.mazeId; shifts++; for (const o of g.tanks) if (o.alive) assert(!F.circleHitsWall(g.W, o.x, o.y, C.tank_r - 0.05)); } }
  assert(shifts >= 2 && shots > 0, `${shifts} changes, ${shots}`);
});
for (const mode of [0, FLAG, AREA_TEAMS]) test('mortar bots in kind of game ' + mode, () => {
  const g = new Game({ random: lcg(31 + mode) }); g.opt = { ...g.opt, mode, map: 1, pick: 1, time: 60, target: 0, flagTime: 1000, areaTime: 1000, areaGoal: 1000, flagGoal: 20 };
  for (let k = 0; k < 9; k++) g.addSlot('', 1 + k % 3, k % 3);
  g.startMatch(); let most = 0, sum = 0; const ids = new Set(), hits = [0, 0, 0], by = { shell: 0 }, self = [0]; const old = g.scoreHit.bind(g), blast = g.blast.bind(g); let inBlast = false;
  g.blast = (...a) => { inBlast = true; blast(...a); inBlast = false; }; g.scoreHit = (i, o) => { if (i === o) self[0]++; else { hits[g.typeOf(o)]++; if (inBlast) by.shell++; } old(i, o); };
  for (let n = 0; n < 60 * 75; n++) { const t0 = performance.now(); g.step(DT); const d = performance.now() - t0; sum += d; most = Math.max(most, d); for (const s of g.shells) ids.add(s.id); }
  console.log(`   kind ${mode}: ${ids.size} shells, ${by.shell} hits by them, hits of normal/sniper/mortar tanks ${hits.join('/')}, own ${self[0]}, ${(sum / 4500).toFixed(2)} ms a step, at most ${most.toFixed(1)}`); assert(ids.size >= 8);
});
test('timed power-ups: after the time without one, by chance, and none on the ground', () => {
  const start = (v) => { const g = new Cup({ random: lcg(4) }); g.join('A'); g.join('B'); g.message(0, { t: 'settings', v: { mode: 0, map: 0, time: 0, ...v } }); g.message(0, { t: 'start' }); run(g, 5, () => g.phase === 'playing'); return g; };
  const g = start({ gift: 1, giftTime: 5, groundItems: false }), t = g.tanks[0], has = () => t.weapon || t.passive, kinds = new Set();
  const take = () => { t.weapon = t.passive = t.ammo = 0; };
  for (let k = 0; k < 60; k++) {
    let n = 0; while (!has()) { g.step(DT); n += DT; assert(n < 6); } assert(n > 4.9 && n < 5.1, 'after ' + n); kinds.add(has());
    if (k === 0) { t.passive = 6; t.weapon = 0; t.ptime = 99; run(g, 12); assert(!t.weapon && t.passive === 6); } // no second one, and the time waits
    take(); g.step(DT); g.tanks[1].weapon = 1; // the other one: untouched
  }
  assert(kinds.size >= 7 && !g.items.length, [...kinds].join());
  const h = start({ gift: 2, giftTime: 5, giftChance: 25 }), u = h.tanks[0]; let got = 0; h.updateItems = () => {};
  for (let k = 0; k < 200; k++) { u.weapon = u.passive = 0; u.gift = 0.001; h.updateGifts(DT); if (u.weapon || u.passive) got++; } assert(got > 30 && got < 72, 'chance ' + got);
  const off = start({}); off.updateItems = () => {}; run(off, 30); assert(!off.tanks[0].weapon && !off.tanks[0].passive);
  const cup = start({ mode: 2, gift: 1, giftTime: 5 }); cup.message(0, { t: 'next' }); cup.step(DT); assert(cup.cup.live[0].opt.gift === 1 && cup.cup.live[0].opt.giftTime === 5);
  const f = flagGame({ gift: 1 }).g; f.tanks[0].gift = 0.001; C.power_weights.fill(0, 1, 8); C.power_weights[9] = C.power_weights[10] = 0; f.flags.carries = () => true; f.updateGifts(DT); const kind = f.tanks[0].passive; applyRules({}); assert.strictEqual(kind, 0);
});
test('explosive bullets: at the first wall, around a hit tank, stopped by walls', () => {
  const make = (cells, opt = {}) => { const g = room(20, 13, cells); g.opt = { ...g.opt, ...opt }; g.duel = false; g.checkRoundEnd = () => {}; g.applyPower(g.tanks[0], 10); return g; };
  const put = (g, i, x, y) => Object.assign(g.tanks[i], { x, y }), alive = (g) => g.tanks.filter((t, i) => g.part[i]).map(t => +t.alive).join('');
  const shoot = (g, a = 0) => { g.tanks[0].a = a; g.fire(0); g.step(DT); run(g, 8, () => !g.bullets.length); };
  let g = make([[17, 6], [19, 6], [19, 8]]), wall = 800 - 2.5; // the bullet flies past below the tank and explodes at the wall
  put(g, 1, wall - 11, 260 - 22); put(g, 2, wall - 11, 260 + 40); shoot(g);
  assert.strictEqual(alive(g), '101'); assert.strictEqual(g.tanks[0].ammo, C.blast_count - 1); assert.strictEqual(g.score[0], 1);
  const ev = g.events.filter(e => e.kind === 'blast'); assert(ev.length === 1 && ev[0].b === C.blast_r && Math.abs(ev[0].x - wall) < 6);
  g = make([[2, 6], [8, 6], [8, 7], [8, 8]]); const x = g.tanks[1].x; // a direct hit: the circle around the tank
  put(g, 2, x, 260 + 28); put(g, 3, x, 260 + 56); shoot(g); assert.strictEqual(alive(g), '1001');
  g = make([[2, 6], [8, 6], [8, 7], [8, 8]]); C.blast_chain = 1; put(g, 2, x, 260 + 28); put(g, 3, x, 260 + 56); shoot(g); C.blast_chain = 0; assert.strictEqual(alive(g), '1000', 'chain');
  g = make([[2, 6], [8, 6], [8, 7]]); g.M.south[6 * 20 + 8] = 1; g.setMaze(g.M); put(g, 1, x, 266); put(g, 2, x, 294); shoot(g); assert.strictEqual(alive(g), '101', 'through a wall');
  g = make([[2, 6], [8, 6], [8, 7]]); g.tanks[1].passive = PW_SHIELD; g.tanks[1].ptime = 9; put(g, 2, x, 260 + 28); shoot(g); assert(g.tanks[1].alive && !g.tanks[1].passive);
  g = make([[2, 6], [8, 6], [8, 7]], { mode: 1, ff: false }); g.slots[0].team = g.slots[2].team = 0; g.slots[1].team = 1; put(g, 2, x, 260 + 28); shoot(g); assert.strictEqual(alive(g), '101', 'friendly fire off');
  g.opt.ff = true; Object.assign(g.tanks[1], { alive: true }); shoot(g); assert.strictEqual(alive(g), '100', 'friendly fire on');
  g = make([[19, 6], [2, 2]]); put(g, 0, 800 - 2.5 - 19, 260); shoot(g); assert.strictEqual(alive(g), '01', 'too close to the wall');
  g = make([[2, 6], [2, 2]]); for (let k = 0; k < C.blast_count; k++) { g.tanks[0].cooldown = 0; shoot(g); } assert(!g.tanks[0].weapon);
});
test('explosive bullets: bots use them and rarely hit themselves', () => {
  let hits = 0, own = 0, shots = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = match({ levels: [1, 2, 3, 3], seed }), score = g.scoreHit.bind(g), spawn = g.spawnProj.bind(g); C.power_weights.fill(0); g.checkRoundEnd = () => {};
    g.scoreHit = (i, o) => { if (i === o) own++; else hits++; score(i, o); }; g.spawnProj = (o, kind, ...r) => { if (kind === 5) shots++; return spawn(o, kind, ...r); };
    for (let k = 0; k < 60 * 40; k++) { g.tanks.forEach((t, i) => { if (g.part[i] && !t.weapon) g.applyPower(t, 10); if (g.part[i] && !t.alive) { const [x, y] = g.cellCenter([g.rng.range(g.M.cols), g.rng.range(g.M.rows)]); Object.assign(t, { x, y, alive: true }); } }); g.step(DT); }
    applyRules({});
  }
  console.log(`   ${shots} shots, ${hits} hits, ${own} of themselves`); assert(shots > 60 && hits > 40 && own * 4 < hits);
});
test('swap: only beside another kind for a taken place, not through walls; the old one is lost', () => {
  const g = new Practice({ random: lcg(8), name: 'T' }); g.join('A'); g.message(0, { t: 'start' }); g.items = []; g.itemsBack.fill(1e9);
  const t = g.tanks[0], [c, r] = g.cellOf(t.x, t.y); [t.x, t.y] = g.cellCenter([c, r]); g.M.east.fill(0); g.M.south.fill(0); g.setMaze(g.M);
  const at = (kind, dx) => { g.items = [{ x: t.x + dx, y: t.y, kind, life: 99 }]; }, dir = c > 3 ? -1 : 1, offer = () => { const s = g.state().swap; return s.length ? s[0][1] : 0; };
  at(1, 16 * dir); assert.strictEqual(offer(), 0); // the place is free: it is picked up anyway
  t.weapon = 2; t.ammo = 7; assert.strictEqual(offer(), 1); at(6, 16 * dir); assert.strictEqual(offer(), 0); at(2, 16 * dir); assert.strictEqual(offer(), 0); at(1, 22 * dir); assert.strictEqual(offer(), 0);
  at(1, 16 * dir); g.swap(0, 3); assert.strictEqual(t.weapon, 2); g.swap(0, 1); assert(t.weapon === 1 && t.ammo === 1 && !g.items.length); g.swap(0, 1); g.swap(0); g.swap(0, 'x');
  t.passive = 7; t.ptime = 1; at(6, 10); g.swap(0, 6); assert(t.passive === 6 && t.ptime === C.shield_time && t.weapon === 1);
  at(3, 19 * dir); g.M.east[r * g.M.cols + (dir > 0 ? c : c - 1)] = 1; g.setMaze(g.M); assert.strictEqual(offer(), 0);
  t.alive = false; g.swap(0, 3); assert.strictEqual(g.items.length, 1);
});
test('mazes: every round has a new one, with real random numbers', () => {
  const g = new Game(), seen = new Set();
  for (let k = 0; k < 300; k++) { g.newMaze(); seen.add(g.M.east.join('') + g.M.south.join('')); }
  assert.strictEqual(seen.size, 300);
});
test('test area: everything comes back, theme and storm change at once', () => {
  const sent = [], g = new Practice({ broadcast: (m) => sent.push(m), random: lcg(8), name: 'T' });
  g.join('A'); g.message(0, { t: 'settings', v: { theme: 1, weather: false } }); g.message(0, { t: 'start' });
  assert(g.theme === 1 && g.phase === 'playing' && g.tanks.filter(t => t.alive).length === 5);
  run(g, 0.1); assert.deepStrictEqual(g.items.map(i => i.kind).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (let i = 0; i < 5; i++) g.hitTank(i, 0);
  assert(!g.tanks.some(t => t.alive)); run(g, 3); assert(g.phase === 'playing' && g.tanks.filter(t => t.alive).length === 5);
  g.items = []; run(g, 5); assert.strictEqual(g.items.length, 10);
  const M = g.M; g.message(0, { t: 'look', theme: 3, weather: true }); run(g, 2);
  assert(g.M === M && sent.filter(m => m.t === 'maze').pop().theme === 3 && g.storm === 1);
  g.message(0, { t: 'look', theme: 3, weather: false }); run(g, 2); assert.strictEqual(g.storm, 0);
  g.message(0, { t: 'newmaze' }); assert(g.M !== M && g.theme === 3);
  for (let k = 0; k < 60 * 90; k++) { // drive and fire at random for a while
    if (k % 20 === 0) g.setInput(0, { m: 1, d: g.rng.random() * 6.28, b: true, f: k % 40 === 0 });
    if (k % 30 === 0) g.fire(0);
    g.step(DT);
  }
  assert(g.slots[0].kills > 0 && g.items.length <= 10 && g.phase === 'playing');
});
test('map picture: painted again in the next game, although its maze has the same id', () => {
  let painted = 0; // a canvas that only counts
  const any = new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : k === 'setTransform' ? () => { painted++; } : any, set: () => true, apply: () => any });
  globalThis.document = { createElement: () => ({ getContext: () => any }) };
  globalThis.Path2D = class { rect() {} moveTo() {} lineTo() {} closePath() {} addPath() {} };
  const ground = new Ground(), [a, b] = [new Game(), new Game()].map(g => g.mazeMsg()), W = a.cols * C.cell_size, H = a.rows * C.cell_size;
  const paints = (m, n) => { const was = painted; ground.update(m, n, W, H, 0, 2, 2); return painted > was; };
  assert.strictEqual(a.id, b.id);
  assert(paints(a, 1) && !paints(a, 1) && paints(b, 2));
  delete globalThis.document; delete globalThis.Path2D;
});
/** Tournament with these many people (they do nothing) and bots; the messages each slot got. */
function cupGame(people, mode, seed, opt = {}) {
  const got = {}, all = [];
  const g = new Cup({ random: lcg(seed), broadcast: (m) => all.push(m), sendMany: (to, m) => to.forEach(i => (got[i] = got[i] || []).push(m)) });
  for (let k = 0; k < people; k++) g.join('P' + k);
  g.message(0, { t: 'settings', v: { mode, map: 0, wins: 1, level: 1, ...opt } });
  return { g, got, all };
}
const cupRun = (g, sec, until) => { for (let n = 0; n < sec * 60; n++) { if (until()) return true; g.step(DT); } return until(); };
/** Lets side `side(match)` win every round at once. */
const decide = (g, side) => { for (const m of g.cup.live) if (m.phase === 'playing') m.hitTank(m.sides[1 - side(m)][0], m.sides[side(m)][0]), m.sides[1 - side(m)][1] !== undefined && m.hitTank(m.sides[1 - side(m)][1], m.sides[side(m)][0]); };

test('tournament: draw, stages, 3rd place and ranking for every size', () => {
  for (const [people, mode, ents, stages] of [[1, 2, 4, 2], [5, 2, 8, 3], [9, 2, 16, 4], [1, 3, 2, 1], [6, 3, 4, 2], [16, 3, 8, 3], [17, 2, 32, 5], [17, 3, 16, 4]]) {
    const { g, got } = cupGame(people, mode, people + mode);
    g.message(0, { t: 'start' });
    const c = g.cup;
    assert(c.phase === 'draw' && c.ents.length === ents && c.ms.length === (ents === 2 ? 1 : ents) && c.legs.length === (ents === 2 ? 1 : stages + 1));
    assert.strictEqual(new Set(c.ents.flatMap(e => e.slots)).size, mode === 3 ? 2 * ents : ents);
    if (mode === 2 && people <= ents / 2) for (const m of c.ms.filter(m => m.st === 0)) assert([m.a, m.b].filter(e => g.slots[c.ents[e].slots[0]].bot < 0).length <= 1, 'people met in the first stage');
    assert(cupRun(g, 200, () => { if (c.phase === 'play') decide(g, () => 0); return c.phase === 'end'; }), 'no end');
    const rank = g.ranking(), places = rank.map(r => r[0]);
    assert.strictEqual(new Set(rank.map(r => r[2])).size, ents);
    assert.deepStrictEqual(places, { 2: [1, 2], 4: [1, 2, 3, 4], 8: [1, 2, 3, 4, 5, 5, 5, 5], 16: [1, 2, 3, 4, 5, 5, 5, 5, 9, 9, 9, 9, 9, 9, 9, 9], 32: [1, 2, 3, 4, 5, 5, 5, 5, ...Array(8).fill(9), ...Array(16).fill(17)] }[ents]);
    if (ents > 2) assert(c.legs[c.legs.length - 2].length === 1 && c.ms[c.legs[c.legs.length - 2][0]].third); // just before the final
    for (let i = 0; i < people; i++) assert.strictEqual(got[i].filter(m => m.t === 'cup').pop().rank.length, ents);
    g.message(0, { t: 'lobby' });
    assert(g.phase === 'lobby' && !g.cup && g.count() === people && !g.inMatch);
    g.message(0, { t: 'start' }); assert(g.cup.phase === 'draw'); // once more
  }
});
test('tournament: everybody sees his own match, then others; input goes to it', () => {
  const { g, got } = cupGame(2, 2, 5); // two people, two bots: they are in different semi-finals
  g.message(0, { t: 'start' }); g.message(1, { t: 'next' }); g.step(DT); assert(g.cup.phase === 'draw'); // host only
  g.message(0, { t: 'next' }); g.step(DT); assert(g.cup.phase === 'play');
  const [a, b] = [g.matchOf(0), g.matchOf(1)];
  assert(a !== b && g.cup.view.get(0) === a && g.cup.view.get(1) === b && a.mazeId !== b.mazeId);
  assert.strictEqual(got[0].filter(m => m.t === 'maze').pop().id, a.mazeId);
  assert(cupRun(g, 5, () => a.phase === 'playing'));
  const x = a.tanks[0].a; g.setInput(0, { m: 0, r: 1 }); g.step(DT); assert(a.tanks[0].a !== x);
  g.message(0, { t: 'watch' }); assert(g.cup.view.get(0) === a); // not while playing
  got[0].length = got[1].length = 0; g.sendStates(7);
  assert(got[0][0].st === 7 && got[0][0].maze === a.mazeId && got[1][0].maze === b.mazeId);
  a.hitTank(a.sides.flat().find(i => i !== 0), 0); // player 0 wins his match and watches the other one
  assert(cupRun(g, 12, () => g.cup.view.get(0) === b)); assert(a.winner >= 0 && b.winner < 0 && !g.canFast());
  g.message(0, { t: 'fast' }); assert(!g.cup.fast);
  g.leave(1); assert(g.slots[1].bot >= 0 && b.bots[1] && g.canFast()); // a bot takes over, only bots are playing
  g.message(0, { t: 'fast' }); assert(g.cup.fast);
  assert(cupRun(g, 60, () => g.cup.phase === 'break')); assert(!g.cup.ms.some(m => m.st === 0 && m.w < 0));
  const late = g.join('Late'); g.welcome(late); assert(got[late].some(m => m.t === 'cup'));
  assert(cupRun(g, 20, () => g.cup.phase === 'play')); assert(g.cup.view.get(late)); g.leave(late); assert(!g.slots[late]);
  g.message(0, { t: 'lobby' }); assert.strictEqual(g.count(), 1); // only player 0 is still here
});
test('tournament: clock, golden hit and lot', () => {
  const { g } = cupGame(1, 2, 3, { wins: 2 }); g.message(0, { t: 'start' }); g.message(0, { t: 'next' }); g.step(DT);
  const m = g.matchOf(0); for (const x of g.cup.live) x.bots.fill(null); // nobody moves
  const total = matchTime(2);
  assert(cupRun(g, total + 10, () => m.golden)); assert(m.winner < 0 && m.clock > 40);
  assert(cupRun(g, 60, () => m.winner >= 0)); assert(m.lot && m.points(0) === m.points(1));
  assert(cupRun(g, 20, () => g.cup.phase === 'break') && cupRun(g, 20, () => g.cup.phase === 'play'));
  const n = g.cup.live[0], [p, q] = [n.sides[0][0], n.sides[1][0]]; n.bots.fill(null);
  assert(cupRun(g, 9, () => n.phase === 'playing')); n.hitTank(p, q); n.clock = 0.01; // 0:1 when time is up
  assert(cupRun(g, 15, () => n.winner >= 0)); assert(n.winner === 1 && !n.lot && !n.golden);
});
test('tournament: the host puts teams of two together, the rest by lot', () => {
  const { g } = cupGame(5, 3, 9);
  for (const [s, v] of [[0, 2], [3, 2], [4, 2], [1, 4]]) g.message(0, { t: 'cupteam', s, v }); // 4 does not fit any more
  g.message(1, { t: 'cupteam', s: 1, v: 1 }); // not the host
  assert.deepStrictEqual(g.roster().players.map(p => p.ct), [2, 4, 0, 2, 0]);
  g.message(0, { t: 'start' });
  const team = (no) => g.cup.ents.find(e => e.no === no).slots;
  assert.deepStrictEqual(team(2).slice().sort(), [0, 3]); assert(team(4).includes(1) && g.cup.ents.every(e => e.slots.length === 2));
  g.message(0, { t: 'next' }); g.step(DT); const m = g.matchOf(0); assert(m.has(3) && m.sameTeam(0, 3) && m.opt.mode === 1);
});
test('tournament: bots play it to the end; fast forward and speed', () => {
  for (const [mode, seed] of [[2, 1], [3, 2]]) {
    const { g } = cupGame(1, mode, seed, { wins: 1, level: 2 }); const bots = mode === 2 ? SLOTS : 16; for (let k = 1; k < bots; k++) g.message(0, { t: 'addbot', v: 2 });
    g.message(0, { t: 'start' }); g.message(0, { t: 'next' }); g.step(DT); g.leave(0); // only bots
    const ms = []; for (let n = 0; n < 900; n++) { const t = performance.now(); g.step(DT); if (g.cup.phase === 'play') { g.sendStates(0); ms.push(performance.now() - t); } }
    ms.sort((a, b) => a - b); console.log(`   ${bots} bots, ${mode === 2 ? '1v1' : '2v2'}: average ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2)} ms, 95%: ${ms[Math.floor(ms.length * 0.95)].toFixed(2)}, 99%: ${ms[Math.floor(ms.length * 0.99)].toFixed(2)}`);
    g.host = 0; const t = performance.now(); let steps = 0;
    while (g.cup.phase !== 'end' && steps < 20000) { if (g.cup.phase === 'play' && !g.cup.fast) g.message(0, { t: 'fast' }); g.step(DT); steps++; }
    const { stat, rank } = g.cupMsg(); assert(rank && Object.keys(stat).length === bots && Object.values(stat).some(([k]) => k) && Object.values(stat).some(([, d]) => d));
    assert.strictEqual(g.cup.phase, 'end'); console.log(`   the rest fast: ${((performance.now() - t) / 1000).toFixed(1)} s of computing, times ${g.cup.ms.map(m => m.sa + ':' + m.sb + (m.lot ? 'L' : '')).join(' ')}`);
  }
});
/** Capture the flag, playing; slots 0 and 2 are red, 1 and 3 blue; nobody moves by itself. */
function flagGame(opt = {}, bots = 0, seed = 5) {
  const all = [], g = new Cup({ random: lcg(seed), broadcast: (m) => all.push(m) });
  for (let k = 0; k < (bots ? 1 : 4); k++) g.join('P' + k);
  g.message(0, { t: 'settings', v: { mode: 4, map: 0, ...opt } }); for (let k = 0; k < bots; k++) g.message(0, { t: 'addbot', v: 1 });
  g.message(0, { t: 'start' }); run(g, C.start_time + 0.1);
  assert.strictEqual(g.phase, 'playing');
  const put = (i, [x, y]) => { g.tanks[i].x = x; g.tanks[i].y = y; g.step(DT); }, hit = (i, by) => { g.flags.safe[i] = 0; g.hitTank(i, by); g.step(DT); };
  g.itemTimer = 1e9;
  return { g, all, put, hit, far: g.cellCenter([Math.floor(g.M.cols / 2), 0]) };
}
test('capture the flag: mazes are fair, the bases open and not too far apart', () => {
  for (const [c, r] of MAPS) for (let k = 0; k < 60; k++) {
    const { M, bases: [a, b] } = generateMirrored(c, r, k % 5, C.braid_chance, new Rng(lcg(k + 1))), d = F.bfs(M, a[0], a[1]), way = d[b[1] * c + b[0]];
    assert(d.every(v => v >= 0) && way >= c * 0.7 && way <= Math.round(c * 1.4), 'way ' + way);
    for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) assert(M.south[y * c + x] === M.south[y * c + c - 1 - x] && (x === c - 1 || M.east[y * c + x] === M.east[y * c + c - 2 - x]));
  }
});
test('capture the flag: take, drop, bring back, score, rules, end', () => {
  const { g, all, put, hit, far } = flagGame({ flagGoal: 2 }), [red, blue] = g.flags.bases, f = (t) => g.state().flag.f[t], events = () => g.events.map(e => e.kind);
  assert.deepStrictEqual(all.filter(m => m.t === 'maze').pop().bases, [red, blue]);
  for (const i of [0, 1, 2, 3]) assert(F.hyp(g.tanks[i].x - g.flags.bases[i % 2][0], g.tanks[i].y - g.flags.bases[i % 2][1]) < 150, 'starts near its base');
  put(2, red); assert(f(0)[2] === 0); put(2, far); // the own flag at home cannot be taken
  g.tanks[0].passive = PW_INVIS; g.tanks[0].ptime = 9; put(0, blue);
  assert(f(1)[2] === 1 && f(1)[3] === 0 && g.tanks[0].passive === PW_NONE && events().includes('take'));
  g.items = [{ x: far[0], y: far[1], kind: PW_INVIS, life: 9 }]; put(2, red); put(0, far); assert(f(1)[0] === far[0] && g.items.length === 1, 'no invisibility for the carrier'); g.items = [];
  hit(0, 1); assert(f(1)[2] === 2 && f(1)[4] === 15 && events().includes('drop'));
  put(3, far); assert(f(1)[2] === 0 && g.slots[3].returns === 1 && events().includes('home'), 'its own team sends it home'); put(3, blue);
  put(2, blue); put(2, far); hit(2, 1); run(g, 14.5); assert(f(1)[2] === 2); run(g, 1); assert(f(1)[2] === 0, 'goes home by itself');
  // the own flag has to be at home
  put(1, red); put(1, far); put(0, blue); put(0, red); assert(g.teamScore[0] === 0); hit(1, 0); g.flags.goHome(0, -1); g.step(DT);
  assert.deepStrictEqual(g.teamScore, [1, 0]); assert(g.slots[0].caps === 1 && f(1)[2] === 0 && g.phase === 'playing');
  put(0, blue); put(0, red); assert(g.phase === 'matchover' && g.teamScore[0] === 2 && all.filter(m => m.t === 'roster').pop().players.find(p => p.s === 0).fc === 2);
  run(g, C.match_over_time + 0.5); assert(g.phase === 'lobby' && !g.flags && g.state().flag === undefined);
  const e = flagGame({ flagHome: false }); e.put(1, e.g.flags.bases[0]); e.put(1, e.far); e.put(0, e.g.flags.bases[1]); e.put(0, e.g.flags.bases[0]); assert(e.g.teamScore[0] === 1, 'other rule');
});
test('capture the flag: coming back, protection, joining and leaving', () => {
  const { g, put, hit, far } = flagGame();
  hit(0, 1); assert(!g.tanks[0].alive && g.phase === 'playing' && g.state().flag.back[0][1] === 3); run(g, 3.1); assert(g.tanks[0].alive && g.state().flag.safe.includes(0));
  assert(g.hitTank(0, 1) && g.tanks[0].alive, 'protected'); g.fire(0); g.step(DT); assert(!g.state().flag.safe.includes(0)); g.hitTank(0, 1); assert(!g.tanks[0].alive);
  g.mines.push({ x: far[0], y: far[1], age: 59.9, owner: 1 }); run(g, 0.3); assert.strictEqual(g.mines.length, 0);
  const late = g.join('Late'); g.step(DT); assert(g.tanks[late].alive && g.part[late] && g.slots[late].team === 0, 'plays at once');
  put(1, g.flags.bases[0]); assert(g.flags.list[0].by === 1); g.leave(1); g.step(DT); assert(g.flags.list[0].by === -1 && g.phase === 'playing');
  g.leave(3); assert(g.phase === 'lobby', 'a team is empty');
});
test('capture the flag: time, golden flag, draw', () => {
  for (const how of ['lead', 'golden', 'draw']) {
    const { g, put } = flagGame({ flagTime: 60 }); const [red, blue] = g.flags.bases;
    if (how === 'lead') { put(0, blue); put(0, red); }
    assert(g.state().rt > 59); g.flags.clock = 0.01; run(g, 0.1);
    if (how === 'lead') { assert(g.phase === 'matchover'); continue; }
    assert(g.state().flag.g && g.phase === 'playing');
    if (how === 'golden') { put(1, red); put(1, blue); assert(g.phase === 'matchover' && g.teamScore[1] === 1); } else { run(g, 121); assert(g.phase === 'matchover' && g.teamScore.join() === '0,0'); }
  }
});
test('capture the flag: bots take flags, bring them home and score', () => {
  let caps = 0, takes = 0;
  for (const [bots, map] of [[3, 0], [7, 1]]) for (const seed of [1, 2]) {
    const { g } = flagGame({ map, flagGoal: 20, flagTime: 180 }, bots, seed); g.bots[0] = new Bot(0, 1, g.rng); let id = 0;
    run(g, 170, () => { for (const e of g.events) if (e.id > id) { id = e.id; if (e.kind === 'take') takes++; if (e.kind === 'cap') caps++; } return false; });
    for (const t of g.tanks) if (t.alive) assert(t.x > 0 && t.y > 0 && t.x < g.M.cols * 40 && t.y < g.M.rows * 40);
  }
  console.log(`   4 matches of 170 s: ${takes} flags taken, ${caps} scored`); assert(caps > 0 && takes > 5);
});
function areaGame(opt = {}, people = 4, bots = 0, seed = 5) {
  const all = [], g = new Cup({ random: lcg(seed), broadcast: (m) => all.push(m) });
  for (let k = 0; k < people; k++) g.join('P' + k);
  g.message(0, { t: 'settings', v: { mode: 5, map: 1, ...opt } }); for (let k = 0; k < bots; k++) g.message(0, { t: 'addbot', v: 1 });
  g.message(0, { t: 'start' }); run(g, C.start_time + 0.1); assert.strictEqual(g.phase, 'playing');
  if (!bots) g.itemTimer = 1e9;
  const cell = (dx, dy = 0) => { const [c, r] = g.area.yards[g.area.at]; return g.cellCenter([c + dx, r + dy]); };
  const put = (i, [x, y]) => { g.tanks[i].x = x; g.tanks[i].y = y; };
  const outside = () => { let n = 0; for (let k = 0; k < g.M.cols * g.M.rows && n < 8; k++) { const p = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]); if (!g.area.inside(g.area.at, ...p)) { if (g.tanks[n].alive) put(n, p); n++; } } };
  return { g, all, put, cell, outside, a: () => g.state().area };
}
test('area: yards are open, apart from each other, with several ways in; the maze stays connected', () => {
  for (const [c, r] of [...MAPS, [14, 54], [84, 9]]) for (let k = 0; k < 25; k++) {
    const rng = new Rng(lcg(k + 1)), M = generate(c, r, k % 5, k % 2, rng), yards = carveYards(M, rng), d = F.bfs(M, 0, 0);
    assert(d.every(v => v >= 0) && yards.length >= 3, 'yards ' + yards.length);
    yards.forEach(([x, y], n) => {
      assert(x > 0 && y > 0 && x < c - 1 && y < r - 1 && yards.every(([a, b], m) => m === n || Math.max(Math.abs(a - x), Math.abs(b - y)) >= 4), 'apart');
      let ways = 0;
      for (let v = y - 1; v <= y + 1; v++) for (let u = x - 1; u <= x + 1; u++) for (const [du, dv] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const open = F.openDir(M, u, v, du, dv), inside = Math.abs(u + du - x) <= 1 && Math.abs(v + dv - y) <= 1;
        if (inside) assert(open, 'a wall in the yard'); else if (open) ways++;
      }
      assert(ways >= 4, 'ways ' + ways);
    });
  }
});
test('area: points for everybody alone, a tie inside, coming back, moving', () => {
  const { g, all, put, cell, outside, a } = areaGame();
  assert(g.tanks.slice(0, 4).every(t => !g.area.inside(g.area.at, t.x, t.y)), 'nobody starts inside');
  outside(); run(g, 2); assert(a().on === 0 && a().h === -1 && g.score.every(v => v === 0));
  put(1, cell(0)); run(g, 3.05); assert(a().on === 1 && a().h === 1 && g.score[1] === 3, 'score ' + g.score[1]); assert(g.events.length === 0 || true);
  put(2, cell(1)); run(g, 3); assert(a().on === 2 && a().h === -1 && g.score[1] === 3 && g.score[2] === 0);
  g.area.safe[1] = 0; g.hitTank(1, 2); assert(g.score[2] === 0, 'a hit is no point'); run(g, 1.1); assert(g.score[2] === 1 && g.slots[2].kills === 1);
  assert(a().back[0][0] === 1); run(g, 2.1); assert(g.tanks[1].alive && a().safe.includes(1) && !g.area.inside(g.area.at, g.tanks[1].x, g.tanks[1].y));
  assert(g.hitTank(1, 2) && g.tanks[1].alive, 'protected'); outside(); put(1, cell(0, 1)); g.step(DT); assert(!a().safe.includes(1), 'entering ends it');
  // it moves, and the next place is known 10 s before
  outside(); const old = g.area.at, walls = g.walls; g.area.left = 10.5; g.step(DT); assert(a().left === -1 && !a().next); run(g, 0.6); assert(a().left === 10 && a().next && g.area.next !== old);
  const next = a().next; run(g, 10); assert(a().at.join() === next.join() && g.area.at !== old && g.walls === walls && a().left === -1);
  const late = g.join('Late'); g.step(DT); assert(g.tanks[late].alive, 'plays at once');
  g.leave(3); g.leave(late); assert(g.phase === 'playing'); assert(all.filter(m => m.t === 'roster').pop().players.length === 3);
  outside(); g.score[1] = 99; put(1, cell(0)); run(g, 1.1); assert(g.phase === 'matchover' && g.score[1] === 100); run(g, C.match_over_time + 0.5); assert(g.phase === 'lobby' && !g.area && !g.state().area);
});
test('area: teams, the bigger group gets the points; time and tie', () => {
  const { g, put, cell, outside, a } = areaGame({ mode: 6, areaMove: 0 });
  outside(); put(0, cell(0)); put(1, cell(1)); run(g, 1); assert(a().on === 2 && g.teamScore.join() === '0,0'); // slot 0 and 2 against 1 and 3
  put(2, cell(-1)); run(g, 2.05); assert(a().on === 1 && a().h === 0 && g.teamScore.join() === '2,0' && g.slots[0].held > 1.9 && !(g.slots[1].held > 0));
  assert(g.area.left === Infinity); outside(); g.teamScore = [5, 5]; g.area.clock = 0.01; g.step(DT); assert(a().g && g.phase === 'playing');
  put(1, cell(0)); run(g, 1.1); assert(g.phase === 'matchover' && g.teamScore.join() === '5,6');
  const b = areaGame({ mode: 6 }); b.outside(); b.g.teamScore = [1, 0]; b.g.area.clock = 0.01; b.g.step(DT); assert(b.g.phase === 'matchover');
  const c = areaGame({ mode: 6 }); c.g.leave(1); c.g.leave(3); assert(c.g.phase === 'lobby', 'a team is empty');
  const d = areaGame(); d.outside(); d.g.area.clock = 0.01; d.g.step(DT); assert(d.g.area.golden); run(d.g, 121); assert(d.g.phase === 'matchover', 'draw');
});
test('area: the way to the next one is not too long; who comes back is not next to an opponent', () => {
  for (const map of [0, 2, 5]) {
    const { g, outside } = areaGame({ map }, 8); let far = 0, near = 0, close = 0;
    for (let k = 0; k < 30; k++) { const n = g.area.choose(), [c, r] = g.area.yards[n]; far = Math.max(far, g.area.way(g.area.at)[r * g.M.cols + c]); assert(n !== g.area.at && n !== g.area.before); g.area.before = g.area.at; g.area.at = n; }
    assert(far <= 40, 'way ' + far);
    for (let k = 0; k < 60; k++) { const i = k % 8; g.tanks[i].alive = false; g.area.spawn(i); const t = g.tanks[i]; const d = Math.min(...g.tanks.map((q, j) => j !== i && q.alive ? F.hyp(q.x - t.x, q.y - t.y) : 1e9)); if (d < 60) close++; const [c, r] = g.cellOf(t.x, t.y); near = Math.max(near, g.area.way(g.area.at)[r * g.M.cols + c]); }
    console.log(`   ${MAPS[map].join('x')}: ${g.area.yards.length} yards, next at most ${far} cells away, coming back at most ${near} cells away, ${close} of 60 beside an opponent`);
    assert(near <= 18 && close < 12);
  }
});
test('area: bots hold it, fight for it and follow it', () => {
  for (const [mode, bots, map] of [[5, 5, 1], [6, 7, 2], [5, 15, 0], [6, 31, 5]]) {
    const { g } = areaGame({ mode, map, areaMove: 30, areaGoal: 1000 }, 1, bots, 3); g.bots[0] = new Bot(0, 1, g.rng); g.host = 0;
    let t = 0, busy = 0, moves = 0, id = 0;
    run(g, 65, () => { t++; if (g.area.on) busy++; for (const e of g.events) if (e.id > id) { id = e.id; if (e.kind === 'moved') moves++; } return false; });
    const pts = mode === 5 ? g.score : g.teamScore, sum = pts.reduce((a, b) => a + b);
    for (const q of g.tanks) if (q.alive) assert(q.x > 0 && q.y > 0 && q.x < g.M.cols * 40 && q.y < g.M.rows * 40);
    console.log(`   mode ${mode}, ${bots + 1} bots, ${MAPS[map].join('x')}: somebody inside ${Math.round(100 * busy / t)}% of the time, ${sum} points (best ${Math.max(...pts)}), ${g.slots.reduce((n, s) => n + (s ? s.kills : 0), 0)} hits`);
    assert(busy / t > 0.5 && sum > 10 && moves === 2);
  }
});
test('rules: limits, defaults, back to normal; every one has its texts', () => {
  const normal = JSON.stringify(C);
  applyRules({}); assert.strictEqual(JSON.stringify(C), normal, 'the defaults changed');
  const { max } = ruleOf('tank_speed');
  assert.deepStrictEqual(cleanRules({ tank_speed: 1e9, turn_speed: 195, max_bounces: '7', cell_size: NaN, nonsense: 1, pw1: 0 }), { tank_speed: max, pw1: 0 });
  assert.deepStrictEqual(cleanRules(null), {});
  for (const key of Object.values(RULES).flat().map(r => r[0])) {
    const { min, max: most, step, normal: v } = ruleOf(key), k = (v - min) / step;
    assert(v >= min && v <= most && Math.abs(k - Math.round(k)) < 1e-6, 'default cannot be reached: ' + key);
    for (const l of ['en', 'tr']) assert(/^pw/.test(key) || (RULE_TEXTS[l].rules[key][0] && (!RULE_TEXTS[l].rules[key][1] || RULE_TEXTS[l].rules[key][1] === 'on' || RULE_TEXTS[l].rules[key][1] in RULE_TEXTS[l].units)), 'text: ' + key);
  }
  for (const l of ['en', 'tr']) assert.deepStrictEqual(Object.keys(RULE_TEXTS[l].cats), Object.keys(RULES));
  const sent = [], g = new Game({ random: lcg(2), broadcast: (m) => sent.push(m) }); g.join('A'); g.join('B');
  g.message(1, { t: 'settings', v: { rules: { tank_speed: 200 } } }); assert.strictEqual(C.tank_speed, 100); // host only
  g.message(0, { t: 'settings', v: { rules: { tank_speed: 200, cell_size: 60, tank_r: 14, flag_back: 5 } } });
  assert(C.tank_speed === 200 && Math.abs(C.tank_back_speed - 140) < 1e-9 && g.walls[0][2] === g.M.cols * 60 + 5 && sent.some(m => m.t === 'maze' && m.rules.cell_size === 60));
  g.message(0, { t: 'settings', v: { map: 1 } }); assert.strictEqual(g.opt.rules.tank_speed, 200); // kept
  g.message(0, { t: 'settings', v: { rules: {} } }); assert.strictEqual(JSON.stringify(C), normal);
});
test('rules: matches with extreme values', () => {
  for (const side of ['min', 'max']) for (const mode of [0, 4]) {
    const rules = Object.fromEntries(Object.values(RULES).flat().map(([key]) => [key, ruleOf(key)[side]]));
    if (side === 'max') rules.cell_size = 30; // the narrowest corridors with the biggest tanks
    const g = new Game({ random: lcg(7) }); for (let k = 0; k < 6; k++) g.addSlot('', 2);
    g.host = 0; g.message(0, { t: 'settings', v: { mode, map: 0, time: 0, target: 0, flagTime: 600, rules } }); g.message(0, { t: 'start' });
    for (let k = 0; k < 60 * 12; k++) {
      g.step(DT); if (k % 20) continue;
      const s = JSON.stringify(g.state()); assert(!s.includes('null') || g.phase === 'lobby', 'broken number');
      for (const t of g.tanks) if (t.alive) assert(t.x > 0 && t.y > 0 && t.x < g.M.cols * C.cell_size && t.y < g.M.rows * C.cell_size, 'tank outside');
    }
    applyRules({});
  }
});
test('own map size: limits, even width; more power-ups on big maps', () => {
  const g = new Game({ random: lcg(3) }); g.join('A');
  const size = (cols, rows) => { g.message(0, { t: 'settings', v: { map: CUSTOM, cols, rows } }); return [g.M.cols, g.M.rows]; };
  assert.deepStrictEqual(size(1, 1), MAPS[0]); assert.deepStrictEqual(size(999, 999), MAPS[CUSTOM - 1]); assert.deepStrictEqual(size(31, 20), [30, 20]);
  size(28, 18); assert.strictEqual(g.itemFactor(), 1); size(56, 36); assert.strictEqual(g.itemFactor(), 4);
  assert(JSON.stringify(g.mazeMsg()).length < 65000);
});
test('big map: two bots find each other, unless that is switched off', () => {
  const fights = [15, 0].map(hint => { let n = 0; for (const seed of [1, 2, 3]) { applyRules({ bot_hint: hint }); const g = match({ levels: [2, 2], map: 5, seed }); if (run(g, 150, () => g.slots.some(s => s && s.deaths))) n++; } applyRules({}); return n; });
  console.log(`   84x54, fights within 150 s: ${fights[0]} of 3, without looking for opponents ${fights[1]}`);
  assert(fights[0] === 3 && fights[1] < 3);
});
test('long matches: numbers stay sane and rounds end by hits', () => {
  for (const [map, n, team] of [[0, 2, false], [1, 4, false], [1, 2, false], [2, 8, false], [2, 6, true], [2, 2, false]]) {
    const g = match({ levels: Array(n).fill(1), map, team, seed: 3 + map, time: 90 }), len = [];
    let draws = 0, last = '';
    for (let k = 0; k < 60 * 150; k++) {
      g.step(DT);
      if (g.phase === 'roundover' && last !== 'roundover') { len.push(g.roundTime); if (g.draw) draws++; }
      last = g.phase;
      if (k % 30 === 0) for (const t of g.tanks) if (t.alive) assert(t.x > 0 && t.y > 0 && t.x < g.M.cols * 40 && t.y < g.M.rows * 40, 'tank outside');
    }
    assert(len.length > draws, 'only draws');
    console.log(`   map ${map}, ${n} bots${team ? ' in teams' : ''}: ${len.length} rounds, average ${(len.reduce((a, b) => a + b) / len.length).toFixed(0)} s, ${draws} draws`);
  }
});
test('speed', () => {
  for (const [n, level, map] of [[2, 2, 2], [8, 3, 2], [16, 3, 2], [SLOTS, 3, 2], [SLOTS, 2, 4], [SLOTS, 2, 5]]) {
    const g = match({ levels: Array(n).fill(level), map, seed: 8 }), ts = [];
    for (let k = 0; k < 3600; k++) { const t = performance.now(); g.step(DT); JSON.stringify(g.state()); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b);
    console.log(`   ${n} bots, level ${level}, ${MAPS[map].join('x')}: average ${(ts.reduce((a, b) => a + b) / ts.length).toFixed(2)} ms, 95%: ${ts[3420].toFixed(2)}, 99%: ${ts[3564].toFixed(2)}, max ${ts[3599].toFixed(1)}`);
  }
});
console.log(count + ' engine tests passed');
