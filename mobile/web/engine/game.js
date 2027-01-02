// The game itself: tanks, bullets, power-ups, rounds, lobby and scoring. Runs only on the host's phone (host.js).
// Port of labirent_tank/game.py + party.py; the parts that differ on purpose are marked "phone version".
import {
  C, SLOTS, MAPS, CUSTOM, BIG, mapCells, FLAG, AREA_TEAMS, isArea, hasTeams, input, VIEW_W, VIEW_H, viewCenter, aimView, START_MIXED, START_BORDER, THEME_COUNT, THEME_RANDOM, STORM_VIEW, isWeapon, ITEM_R, GATLING_R, BOMB_R, SHARD_R, MISSILE_R, MINE_R,
  PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, PW_SHIELD, PW_SPEED, PW_INVIS, PW_AIM, PW_BLAST, PW_COUNT,
  K_NORMAL, K_GATLING, K_SHARD, K_BOMB, K_MISSILE, K_BLAST, K_SNIPE, SNIPE_LIFE, TANK_SNIPER, TANK_MORTAR, TANK_COUNT, snipes, tankType, viewOf,
} from './settings.js';
import * as F from './physics.js';
import { generate, generateMirrored, buildWalls, Rng, ALGO_COUNT } from './maze.js';
import { Shift, SHIFT_RANDOM } from './shift.js';
import { Flags } from './flags.js';
import { Area, carveYards } from './area.js';
import { MINE_LIFE } from './endless.js';
import { applyRules, cleanRules } from './rules.js';
import { steer } from './steer.js';
import { fixed, ready, firstTarget, moveTarget, flight, modeView } from './mortar.js';
import { Bot, BOT_LEVELS } from './bot.js';

const { hyp, DIRS } = F;
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const TEAM_COLORS = ['#e0483e', '#3d84e0'];
const FFA_PALETTE = ['#e6194b', '#4363d8', '#2fa84f', '#f58231', '#911eb4', '#1ba3c6', '#f032e6', '#9a6324',
  // chosen by computation: as different from each other, the floor and the walls as the first eight are
  '#f0b4ff', '#c3e100', '#0f4b00', '#78002d', '#00f0e1', '#0000c3', '#b478a5', '#006978',
  '#00ff00', '#00004b', '#ffc30f', '#d21e87', '#ff1e00', '#2d1e00', '#96960f', '#c3ff96', '#00ff87', '#ff9696', '#4ba5ff', '#961e00', '#4bc300', '#69005a', '#b400ff', '#1e9678'];

export const newTank = (x = 0, y = 0, a = 0, alive = false) => ({
  x, y, a, alive, cooldown: 0, weapon: PW_NONE, ammo: 0, wtime: 0, wstarted: false, charge: 0, passive: PW_NONE, ptime: 0, aim: 0, shot: PW_NONE, left: 0, rev: false, want: false, dug: 0, tx: 0, ty: 0, // aim: sniper tank, seconds until its last shot (0: does not aim), shot: with which weapon, left: how many shots; rev: see steer.js; want, dug, tx, ty: see mortar.js
});
const cleanName = (s) => [...String(s || '')].filter(ch => ch >= ' ' && ch !== '\x7f' && !'<>&"\'`'.includes(ch)).join('').trim().slice(0, 14).trim();
const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(+v) || 0));
const LAST_ROUND = 1; // s until the last round's end gives way to the match result; part of match_over_time

export class Game {
  /** broadcast(message): sends to every player. random: tests pass their own. */
  constructor({ broadcast = () => {}, random } = {}) {
    this.broadcast = broadcast;
    this.rng = new Rng(random);
    this.vision = true;      // phone version: bots only see what a player's screen would show
    this.plansPerTick = 1;   // phone version: at most this many bots plan a shot in the same step
    this.phase = 'lobby'; this.timer = 0; this.time = 0;
    this.slots = Array(SLOTS).fill(null); // { name, color, team, type (TANK_...), bot (level, -1: human), order, kills, deaths }
    this.inputs = this.slots.map(() => input());
    this.fireQ = this.slots.map(() => false);
    this.tanks = this.slots.map(() => newTank());
    this.part = this.slots.map(() => false);
    this.score = this.slots.map(() => 0);
    this.bots = this.slots.map(() => null);
    this.host = -1; this.joinSeq = 0;
    this.opt = { mode: 0, pick: 0, ff: false, time: 90, target: 10, map: 1, theme: 0, weather: false, flagGoal: 3, flagTime: 300, flagHome: true, areaGoal: 100, areaTime: 300, areaMove: 60, areaArrow: true, start: START_BORDER, gift: 0, giftTime: 10, giftChance: 50, groundItems: true, shift: 0, shiftTime: 30, tanks: 0, cols: 36, rows: 22, rules: {} };
    this.flags = null;       // phone version: capture the flag (flags.js)
    this.area = null;        // phone version: holding an area (area.js)
    this.teamScore = [0, 0]; this.inMatch = false; this.matchOver = false; this.duel = false;
    this.roundTime = 0; this.roundWinner = -1; this.winnerTeam = -1; this.draw = false;
    this.eventId = 0; this.bulletId = 0; this.mazeId = 0; this.events = [];
    this.clearRoundObjects();
    this.newMaze();
  }

  /** What replaces the rounds in the modes without them (endless.js), otherwise null. */
  get live() { return this.flags || this.area; }

  // ---------------------------------------------------------------- relations
  sameTeam(a, b) { return hasTeams(this.opt.mode) && this.slots[a].team === this.slots[b].team; }
  isEnemy(a, b) { return a !== b && !this.sameTeam(a, b); }
  canDamage(owner, i) { return owner === i || !this.sameTeam(owner, i) || this.opt.ff; }
  nearestEnemy(i, x, y) {
    let best = -1, bd = Infinity;
    this.tanks.forEach((t, k) => {
      if (!t.alive || !this.isEnemy(i, k)) return;
      const d = hyp(t.x - x, t.y - y);
      if (d < bd) { best = k; bd = d; }
    });
    return best;
  }

  // ---------------------------------------------------------------- maze
  newMaze() {
    this.theme = this.opt.theme === THEME_RANDOM ? this.rng.range(THEME_COUNT) : this.opt.theme;
    const [c, r] = mapCells(this.opt);
    this.flags = this.area = null;
    if (this.opt.mode === FLAG) {
      const { M, bases } = generateMirrored(c, r, this.rng.range(ALGO_COUNT), C.braid_chance, this.rng);
      this.setMaze(M);
      this.flags = new Flags(this, bases, { goal: this.opt.flagGoal, time: this.opt.flagTime, needHome: this.opt.flagHome });
    } else if (isArea(this.opt.mode)) {
      const M = generate(c, r, this.rng.range(ALGO_COUNT), C.braid_chance, this.rng), yards = carveYards(M, this.rng);
      this.setMaze(M);
      this.area = new Area(this, yards, { goal: this.opt.areaGoal, time: this.opt.areaTime, move: this.opt.areaMove, arrow: this.opt.areaArrow });
    } else this.generateMaze(c, r, this.rng.range(ALGO_COUNT));
  }
  /** Another maze of the same size during a round; bases and yards stay where they are. */
  rebuildMaze() {
    const { cols, rows } = this.M, algo = this.rng.range(ALGO_COUNT);
    if (this.flags) this.setMaze(generateMirrored(cols, rows, algo, C.braid_chance, this.rng, this.flags.cells[0][1]).M);
    else {
      const M = generate(cols, rows, algo, C.braid_chance, this.rng);
      if (this.area) carveYards(M, this.rng, this.area.yards);
      this.setMaze(M);
    }
  }
  /** Player i's phone shows maze `id`. */
  drawn(i, id) { if (this.shift && id === this.mazeId) this.shift.drawn.add(i); }
  generateMaze(cols, rows, algo) { this.setMaze(generate(cols, rows, algo, C.braid_chance, this.rng)); }
  setMaze(M, walls = buildWalls(M, C.cell_size, C.wall_t)) {
    this.M = M; this.walls = walls;
    this.W = F.buildWorld(walls, M.cols, M.rows, C.cell_size);
    this.P = { turn: C.turn_speed, speed: C.tank_speed, back: C.tank_back_speed, r: C.tank_r };
    this.mortarP = { ...this.P, speed: C.tank_speed * C.mortar_speed, back: C.tank_back_speed * C.mortar_speed };
    this.sniperP = { ...this.P, speed: C.tank_speed * C.sniper_speed, back: C.tank_back_speed * C.sniper_speed };
    this.mazeId++; this.navCache = new Map();
  }
  mazeMsg() {
    return { t: 'maze', id: this.mazeId, cols: this.M.cols, rows: this.M.rows, walls: this.walls, rules: this.opt.rules, theme: this.theme, bases: this.flags ? this.flags.bases : undefined };
  }
  typeOf(i) { return this.slots[i] ? tankType(this.opt, this.slots[i].type) : 0; }
  isSniper(i) { return this.typeOf(i) === TANK_SNIPER; }
  isMortar(i) { return this.typeOf(i) === TANK_MORTAR; }
  /** Speeds and size of tank i, for simMove. */
  moveOf(i) { const type = this.typeOf(i); return type === TANK_SNIPER ? this.sniperP : type === TANK_MORTAR ? this.mortarP : this.P; }
  open(c, r, dc, dr) { return F.openDir(this.M, c, r, dc, dr); }
  cellOf(x, y) {
    return [F.clamp(Math.trunc(x / C.cell_size), 0, this.M.cols - 1), F.clamp(Math.trunc(y / C.cell_size), 0, this.M.rows - 1)];
  }
  cellCenter([c, r]) { return [(c + 0.5) * C.cell_size, (r + 0.5) * C.cell_size]; }
  lineClear(x1, y1, x2, y2, r) { return F.lineClear(this.W, x1, y1, x2, y2, r); }
  barrelClear(t, r) { return F.barrelClear(this.W, t.x, t.y, t.a, C.barrel, r); }
  /** Phone version: is (x, y) inside what tank t's screen shows? k: viewOf its type. */
  inView(t, x, y, k = 1) {
    if (!this.vision) return true;
    if (this.storm > 0.5 && hyp(x - t.x, y - t.y) > STORM_VIEW) return false;
    if (ready(t) || t.aim > 0) {
      const W = this.M.cols * C.cell_size, H = this.M.rows * C.cell_size, v = t.aim > 0 ? aimView(t.x, t.y, t.a, W, H, VIEW_W, VIEW_H) : modeView(t, W, H, VIEW_W, VIEW_H);
      return Math.abs(x - v.cx) <= VIEW_W * v.k / 2 && Math.abs(y - v.cy) <= VIEW_H * v.k / 2;
    }
    const [cx, cy] = viewCenter(t.x, t.y, this.M.cols * C.cell_size, this.M.rows * C.cell_size, VIEW_W * k, VIEW_H * k, k);
    return Math.abs(x - cx) <= VIEW_W * k / 2 && Math.abs(y - cy) <= VIEW_H * k / 2;
  }

  /** Places the taking-part tanks in different cells, as far from each other as possible. */
  spawnTanks() {
    const idx = [];
    for (let i = 0; i < SLOTS; i++) { this.tanks[i] = newTank(); if (this.part[i]) idx.push(i); }
    if (!idx.length) return;
    if (this.opt.start !== START_MIXED && hasTeams(this.opt.mode) && !this.flags) { this.spawnTeams(idx); return; }
    if (this.live) { for (const i of idx) this.live.spawn(i); return; }
    const { cols, rows } = this.M, min = new Int32Array(cols * rows).fill(1 << 30), spots = [];
    let c = this.rng.range(cols), pick = [c, this.rng.range(rows)];
    while (spots.length < idx.length) {
      spots.push(pick);
      const d = F.bfs(this.M, pick[0], pick[1]);
      let max = 0;
      for (let k = 0; k < d.length; k++) { min[k] = Math.min(min[k], d[k]); max = Math.max(max, min[k]); }
      const thr = Math.max(Math.ceil(max * 0.6), 1), opts = [];
      min.forEach((v, k) => { if (v >= thr) opts.push(k); });
      if (!opts.length) break;
      const k = opts[this.rng.range(opts.length)];
      c = k % cols; pick = [c, (k - c) / cols];
    }
    this.rng.shuffle(spots);
    idx.forEach((i, k) => {
      this.placeTank(i, spots[k % spots.length]);
    });
  }
  /** A new tank i in the middle of a cell, facing one of the open sides. */
  /** Every team together (opt.start); the teams change sides every round. */
  spawnTeams(idx) {
    const { cols, rows } = this.M, taken = new Set(), free = (k) => !taken.has(k) && !(this.area && this.area.inside(this.area.at, ...this.cellCenter([k % cols, Math.floor(k / cols)])));
    this.sideSwap = this.sideSwap === undefined ? this.rng.range(2) : 1 - this.sideSwap;
    const put = (list, cells) => { this.rng.shuffle(list); list.forEach((i, n) => { const k = cells[n % cells.length]; taken.add(k); if (this.live) this.live.putAt(i, k); else this.placeTank(i, [k % cols, Math.floor(k / cols)]); }); };
    const teams = [0, 1].map(t => idx.filter(i => this.slots[i].team === t));
    if (this.opt.start === START_BORDER) {
      const all = Array.from({ length: rows }, (_, r) => r * cols), mean = (d, c) => all.reduce((s, k) => s + d[k + c], 0) / rows;
      if (this.area) this.area.middle(d => mean(d, 0), d => mean(d, cols - 1));
      teams.forEach((list, t) => { // fills the column at the border, then the one behind it and so on; what does not fill a column is spread over it
        const cells = [], right = t !== this.sideSwap;
        for (let c = 0; c < cols && cells.length < list.length; c++) {
          const all = Array.from({ length: rows }, (_, r) => r * cols + (right ? cols - 1 - c : c)).filter(free), n = Math.min(all.length, list.length - cells.length);
          for (let q = 0; q < n; q++) cells.push(all[Math.floor((q + 0.5) * all.length / n)]);
        }
        put(list, cells);
      });
      return;
    }
    // one group each, around two cells far away from each other
    const all = Array.from({ length: cols * rows }, (_, k) => k), pickOf = (l) => l[this.rng.range(l.length)], dist = (k) => F.bfs(this.M, k % cols, Math.floor(k / cols));
    const edge = dist(pickOf(all)), far = (d, share) => { const most = d.reduce((a, b) => Math.max(a, b), 0); return pickOf(all.filter(k => d[k] >= most * share)); };
    const a = dist(far(edge, 1)), b = dist(far(a, 0.9)), ways = this.sideSwap ? [b, a] : [a, b], first = (d) => d.indexOf(0);
    if (this.area) this.area.middle(d => d[first(a)], d => d[first(b)]);
    // every cell belongs to the group that is nearer, so that big teams do not mix
    teams.forEach((list, t) => put(list, all.filter(free).map(k => [ways[t][k] + (ways[1 - t][k] < ways[t][k] ? 1e6 : 0), k]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, Math.max(1, list.length)).map(p => p[1])));
  }
  placeTank(i, s) {
    const [x, y] = this.cellCenter(s), dirs = DIRS.filter(([dc, dr]) => this.open(s[0], s[1], dc, dr)).map(([dc, dr]) => Math.atan2(dr, dc));
    this.tanks[i] = newTank(x, y, dirs.length ? dirs[this.rng.range(dirs.length)] : 0, true);
  }

  // ---------------------------------------------------------------- main loop step
  step(dt) {
    this.time += dt;
    this.navCache = new Map();
    for (const e of this.events) e.age += dt;
    this.events = this.events.filter(e => e.age < 0.6);
    if (this.shift && this.shift.step(dt)) return;
    if (this.matchStep(dt)) return;
    if (this.phase === 'starting') {
      this.fireQ.fill(false);
      this.timer -= dt;
      if (this.timer <= 0) { this.phase = 'playing'; this.timer = 0; }
      return;
    }
    this.updateStorm(dt);
    this.plansLeft = this.plansPerTick;
    for (const b of this.bots) if (b) b.think(this, dt);
    for (let i = 0; i < SLOTS; i++) this.updateTank(i, dt);
    this.separateTanks();
    this.fireQ.fill(false);
    this.updateBullets(dt);
    this.updateShells(dt);
    this.updateMines(dt);
    for (const b of this.beams) b.t -= dt;
    this.beams = this.beams.filter(b => b.t > 0);
    this.updateItems(dt);
    if (this.opt.gift && this.phase === 'playing') this.updateGifts(dt);
    if (this.live && this.phase === 'playing') this.live.step(dt);
    if (this.phase === 'roundover') {
      this.timer -= dt;
      if (this.timer <= 0) this.newRound();
    }
  }

  /** Phone version: a storm comes up without warning, shortens everybody's sight for a while and calms down again. */
  updateStorm(dt) {
    if (!this.opt.weather || this.phase !== 'playing') return;
    if (this.stormIn > 0) {
      this.stormIn -= dt;
      if (this.stormIn <= 0) { this.stormAge = 0; this.stormLength = 10 + this.rng.random() * 8; }
      return;
    }
    this.stormAge += dt;
    this.storm = F.clamp(Math.min(this.stormAge, this.stormLength - this.stormAge) / 2, 0, 1); // 2 s to come up and to calm down
    if (this.stormAge >= this.stormLength) { this.storm = 0; this.stormIn = 15 + this.rng.random() * 15; }
  }

  clearRoundObjects() {
    this.storm = 0; this.stormIn = this.opt.weather ? 8 + this.rng.random() * 14 : 0;
    this.shift = this.opt.shift ? new Shift(this, this.opt.shift, this.opt.shiftTime) : null;
    this.bullets = []; this.pending = []; this.mines = []; this.items = []; this.beams = []; this.shells = [];
    this.itemTimer = (C.item_min_delay + this.rng.random() * (C.item_max_delay - C.item_min_delay)) * 0.5;
  }

  newRound() {
    for (let i = 0; i < SLOTS; i++) this.part[i] = !!this.slots[i]; // late joiners too
    this.duel = this.opt.mode === 0 && this.count() === 2;
    this.roundTime = 0; this.roundWinner = this.winnerTeam = -1; this.draw = false;
    this.newMaze();
    this.spawnTanks();
    this.clearRoundObjects();
    this.phase = 'starting'; this.timer = C.start_time;
    for (const b of this.bots) if (b) b.reset();
    this.broadcast(this.mazeMsg());
  }

  /** Applies a hit; a shield breaks instead. True: the bullet/effect was used up. */
  hitTank(i, owner) {
    const t = this.tanks[i];
    if (this.phase !== 'playing' || !t.alive || !this.canDamage(owner, i)) return false;
    if (this.live && this.live.safe[i] > 0) return true;
    if (t.passive === PW_SHIELD) {
      t.passive = PW_NONE; t.ptime = 0;
      this.addEvent('shield', t.x, t.y, i, 0);
      return true;
    }
    t.alive = false;
    this.scoreHit(i, owner);
    return true;
  }

  addEvent(kind, x, y, a, b) { this.events.push({ id: ++this.eventId, kind, x, y, a, b, age: 0 }); }

  // ---------------------------------------------------------------- tanks
  updateTank(i, dt) {
    const t = this.tanks[i], inp = this.inputs[i];
    if (!t.alive) return;
    if (t.cooldown > 0) t.cooldown -= dt;
    if (t.passive) {
      t.ptime -= dt;
      if (t.ptime <= 0) { t.passive = PW_NONE; t.ptime = 0; }
    }
    if (fixed(t)) { this.updateMode(i, dt); this.pickupItems(i); return; }
    const mul = t.passive === PW_SPEED ? C.speed_mul : 1;
    let { m, t: turn } = inp;
    if (inp.d !== null) [m, turn] = steer(t, inp, mul, dt); // phone version
    else t.rev = false;
    if (t.aim > 0) { m = 0; turn *= C.sniper_turn; } // a sniper that aims
    F.simMove(this.W, this.moveOf(i), t, m, turn, mul, dt);
    this.handleFire(i, dt);
    this.pickupItems(i);
  }

  separateTanks() {
    for (let i = 0; i < SLOTS; i++) for (let j = i + 1; j < SLOTS; j++) {
      const a = this.tanks[i], b = this.tanks[j];
      if (!a.alive || !b.alive) continue;
      let dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy);
      if (d >= 2 * C.tank_r) continue;
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
      const push = (2 * C.tank_r - d) / 2, still = fixed(a) !== fixed(b), pa = push * (still ? (fixed(a) ? 0 : 2) : 1), pb = 2 * push - pa; // a mortar that is set up is not pushed
      a.x -= dx / d * pa; a.y -= dy / d * pa; b.x += dx / d * pb; b.y += dy / d * pb;
      F.resolveCircle(this.W, a, C.tank_r); F.resolveCircle(this.W, b, C.tank_r);
    }
  }

  /** Firing ends invisibility. */
  breakInvis(i) {
    const t = this.tanks[i];
    if (t.passive !== PW_INVIS) return;
    t.passive = PW_NONE; t.ptime = 0;
    this.addEvent('reveal', t.x, t.y, i, 0);
  }

  bullet(x, y, vx, vy, life, r, owner, kind) {
    const b = {
      x, y, vx, vy, life, r, age: 0, owner, kind, bounces: 0, dead: false, snipe: false, id: ++this.bulletId, armed: false,
      locked: false, target: -1, lost: 0, wp: null, prev: null, seen: null, // missile: lock and search state
    };
    this.pending.push(b);
    return b;
  }

  spawnProj(owner, kind, ang, speed, r, life) {
    const t = this.tanks[owner];
    this.breakInvis(owner);
    return this.bullet(t.x + Math.cos(t.a) * C.barrel, t.y + Math.sin(t.a) * C.barrel,
      Math.cos(ang) * speed, Math.sin(ang) * speed, life, r, owner, kind);
  }

  clearWeapon(t) { t.weapon = PW_NONE; t.ammo = 0; t.wtime = 0; t.wstarted = false; t.charge = 0; }

  handleFire(i, dt) {
    const t = this.tanks[i], pressed = this.fireQ[i];
    if (pressed && this.live) this.live.safe[i] = 0;
    if (t.aim > 0 || (this.isSniper(i) && snipes(t.weapon) && !(t.weapon === PW_FRAG && !t.ammo))) { this.handleAim(i, pressed, dt); return; }
    if (t.weapon === PW_NONE && this.isMortar(i)) { // outside of its mode: slow and inaccurate
      if (pressed && t.cooldown <= 0 && this.countNormal(i) < C.max_bullets && this.barrelClear(t, C.bullet_r)) {
        this.spawnProj(i, K_NORMAL, t.a + (this.rng.random() * 2 - 1) * C.mortar_spread, C.mortar_bullet, C.bullet_r, C.bullet_life);
        t.cooldown = C.mortar_rate;
      }
      return;
    }
    switch (t.weapon) {
      case PW_NONE:
        if (pressed && t.cooldown <= 0 && this.countNormal(i) < C.max_bullets && this.barrelClear(t, C.bullet_r)) {
          this.spawnProj(i, K_NORMAL, t.a, C.bullet_speed, C.bullet_r, C.bullet_life);
          t.cooldown = C.fire_cooldown;
        }
        break;
      case PW_LASER:
        if (t.charge > 0) {
          t.charge -= dt;
          if (t.charge <= 0) { this.fireLaser(i); this.clearWeapon(t); }
        } else if (pressed) { t.charge = C.laser_charge; this.breakInvis(i); }
        break;
      case PW_GATLING:
        if (t.wstarted) t.wtime -= dt;
        if ((this.inputs[i].f || pressed) && t.cooldown <= 0 && t.ammo > 0 && this.barrelClear(t, GATLING_R)) {
          const spread = (this.rng.random() * 2 - 1) * C.gatling_spread;
          this.spawnProj(i, K_GATLING, t.a + spread, C.gatling_speed, GATLING_R, C.gatling_life);
          t.ammo--; t.cooldown = C.gatling_rate;
          if (!t.wstarted) { t.wstarted = true; t.wtime = C.gatling_time; }
        }
        if (t.ammo <= 0 || (t.wstarted && t.wtime <= 0)) this.clearWeapon(t);
        break;
      case PW_FRAG:
        if (pressed) {
          const bomb = this.findBomb(i);
          if (bomb) this.explodeBomb(bomb);
          else if (t.ammo > 0 && this.barrelClear(t, BOMB_R)) {
            this.spawnProj(i, K_BOMB, t.a, C.bomb_speed, BOMB_R, C.bomb_fuse);
            t.ammo = 0;
          }
        }
        if (t.ammo === 0 && !this.findBomb(i) && !this.pending.some(b => b.kind === K_BOMB && b.owner === i)) this.clearWeapon(t);
        break;
      case PW_HOMING:
        if (pressed && this.barrelClear(t, MISSILE_R)) {
          const b = this.spawnProj(i, K_MISSILE, t.a, C.missile_speed, MISSILE_R, C.missile_life);
          b.target = this.nearestEnemy(i, t.x, t.y); // starts locked on an opponent, if there is one
          b.locked = b.target >= 0;
          this.clearWeapon(t);
        }
        break;
      case PW_MINE:
        if (pressed) {
          this.mines.push({ x: t.x, y: t.y, age: 0, owner: i });
          if (--t.ammo <= 0) this.clearWeapon(t);
        }
        break;
      case PW_BLAST:
        if (pressed && t.cooldown <= 0 && this.barrelClear(t, C.bullet_r)) {
          this.spawnProj(i, K_BLAST, t.a, C.bullet_speed, C.bullet_r, C.bullet_life);
          t.cooldown = C.fire_cooldown;
          if (--t.ammo <= 0) this.clearWeapon(t);
        }
    }
  }

  /** Sniper tank: after a press it stands and aims for a while, then it fires by itself. */
  handleAim(i, pressed, dt) {
    const t = this.tanks[i];
    if (t.aim > 0) t.aim = Math.max(0, t.aim - dt);
    else if (pressed && t.cooldown <= 0) {
      t.shot = t.weapon; t.left = t.shot === PW_GATLING ? t.ammo : 1; // the gatling fires all its bullets after aiming once
      t.aim = C.sniper_aim + (t.left - 1) * C.sniper_burst_rate; this.breakInvis(i);
    } else return;
    if (t.shot === PW_LASER) t.charge = t.aim <= C.laser_charge ? t.aim : 0; // the others get the usual warning
    while (t.left > 0 && t.aim <= (t.left - 1) * C.sniper_burst_rate + 1e-9) { t.left--; this.snipeShot(i, t.shot); }
    if (!t.left) t.cooldown = C.sniper_reload;
  }
  /** One shot of a sniper tank; weapon: the power-up that it uses for it. */
  snipeShot(i, weapon) {
    const t = this.tanks[i];
    if (t.weapon === weapon && weapon && --t.ammo <= 0 && weapon !== PW_FRAG) this.clearWeapon(t); // frag bomb: until it has burst
    if (weapon === PW_LASER) { this.fireLaser(i); return; }
    const kind = { [PW_GATLING]: K_GATLING, [PW_FRAG]: K_BOMB, [PW_BLAST]: K_BLAST }[weapon] || K_SNIPE;
    const c = Math.cos(t.a), s = Math.sin(t.a), d = C.tank_r - C.sniper_bullet_r; // inside the tank: also a wall at the barrel is only one to go through
    Object.assign(this.bullet(t.x + c * d, t.y + s * d, c * C.sniper_bullet, s * C.sniper_bullet, SNIPE_LIFE, C.sniper_bullet_r, i, kind), { snipe: true, pierce: C.sniper_pierce, inside: false });
  }

  // ---------------------------------------------------------------- mortar tank (mortar.js)
  /** The player pressed the button for the mortar mode: sets the tank up, or folds it up again. */
  toggleMode(i) {
    const t = this.tanks[i];
    if (!t.alive || !this.isMortar(i) || (this.phase !== 'playing' && this.phase !== 'roundover') || t.charge > 0) return;
    if (t.want) { t.want = false; return; }
    if (!t.dug) {
      const p = firstTarget(t, this.M.cols * C.cell_size, this.M.rows * C.cell_size);
      if (!p) { this.addEvent('nospot', t.x, t.y, i, 0); return; }
      [t.tx, t.ty] = p; t.rev = false;
    }
    t.want = true;
  }
  /** While it is set up, or on the way there: the joystick moves the target circle, fire sends a shell. */
  updateMode(i, dt) {
    const t = this.tanks[i], { m, t: turn, d } = this.inputs[i];
    if (this.fireQ[i] && this.live) this.live.safe[i] = 0;
    t.dug = F.clamp(t.dug + (t.want ? dt / Math.max(C.mortar_setup, 1e-6) : -dt / Math.max(C.mortar_pack, 1e-6)), 0, 1);
    const step = C.mortar_move * dt, [dx, dy] = d !== null ? [Math.cos(d) * m, Math.sin(d) * m] : [turn, -m];
    moveTarget(t, dx * step, dy * step, this.M.cols * C.cell_size, this.M.rows * C.cell_size);
    if (!ready(t) || !this.fireQ[i] || t.cooldown > 0) return;
    this.breakInvis(i);
    const a = this.rng.random() * 2 * Math.PI, r = Math.sqrt(this.rng.random()) * C.mortar_circle / 2; // anywhere in the circle
    const p = { x: F.clamp(t.tx + Math.cos(a) * r, C.wall_t, this.M.cols * C.cell_size - C.wall_t), y: F.clamp(t.ty + Math.sin(a) * r, C.wall_t, this.M.rows * C.cell_size - C.wall_t) };
    F.resolveCircle(this.W, p, 1.5); // beside a wall, not in it
    this.shells.push({ x0: t.x, y0: t.y, x: p.x, y: p.y, age: 0, time: Math.max(0.05, flight(hyp(p.x - t.x, p.y - t.y))), owner: i, id: ++this.bulletId });
    t.cooldown = C.mortar_reload;
  }
  /** Shells fly over everything and explode where they come down. */
  updateShells(dt) {
    if (!this.shells.length) return;
    for (const s of this.shells) s.age += dt;
    const down = this.shells.filter(s => s.age >= s.time);
    this.shells = this.shells.filter(s => s.age < s.time);
    for (const s of down) { F.resolveCircle(this.W, s, 1.5); this.blast(s.x, s.y, C.mortar_blast, s.owner); }
  }

  countNormal(i) {
    const mine = (b) => b.owner === i && b.kind === K_NORMAL && !b.dead;
    return this.bullets.filter(mine).length + this.pending.filter(mine).length;
  }
  findBomb(owner) { return this.bullets.find(b => b.kind === K_BOMB && b.owner === owner && !b.dead); }

  /** The sniper's bombs fly through walls: when one bursts inside of a wall, it does so on the side where it came in. */
  outOfWall(b) {
    const v = hyp(b.vx, b.vy);
    for (let n = 0; n < 60 && F.circleHitsWall(this.W, b.x, b.y, Math.max(b.r, SHARD_R)); n++) { b.x -= b.vx / v; b.y -= b.vy / v; }
  }
  /** Detonates the bomb, scattering shards in every direction. */
  explodeBomb(b) {
    if (b.dead) return;
    b.dead = true;
    if (b.snipe) this.outOfWall(b);
    this.addEvent('boom', b.x, b.y, b.owner, 0);
    const off = this.rng.random() * 2 * Math.PI, n = C.shard_count;
    for (let k = 0; k < n; k++) {
      const a = off + 2 * Math.PI * k / n + (this.rng.random() - 0.5) * 0.15;
      const sp = C.shard_speed * (0.8 + 0.4 * this.rng.random());
      this.bullet(b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp, C.shard_life, SHARD_R, b.owner, K_SHARD);
    }
    const t = this.tanks[b.owner];
    if (t.weapon === PW_FRAG) this.clearWeapon(t);
  }

  /** Explosive bullets: hits every tank that the circle around (x, y) touches and no wall protects, the shooter too. */
  blast(x, y, r, owner, not = -1) {
    this.addEvent('blast', x, y, owner, r);
    const near = this.tanks.map((t, i) => i).filter(i => {
      const t = this.tanks[i];
      return i !== not && t.alive && hyp(t.x - x, t.y - y) < r + C.tank_hit_r && this.lineClear(x, y, t.x, t.y, 1);
    });
    for (const i of near) {
      const t = this.tanks[i], was = t.alive;
      this.hitTank(i, owner);
      if (C.blast_chain && was && !t.alive) this.blast(t.x, t.y, C.blast_tank_r, owner, i);
    }
  }
  /** An explosive bullet hit tank i: that one explodes, with a bigger circle; a shield only stops the bullet. */
  blastTank(b, i) {
    const t = this.tanks[i];
    this.hitTank(i, b.owner);
    if (t.alive) this.blast(b.x, b.y, C.blast_r, b.owner, i); else this.blast(t.x, t.y, C.blast_tank_r, b.owner, i);
  }

  // ---------------------------------------------------------------- bullets
  updateBullets(dt) {
    const alive = [];
    for (const b of this.bullets) {
      if (b.dead) continue;
      b.life -= dt; b.age += dt;
      if (b.kind === K_MISSILE) { if (this.updateMissile(b, dt)) alive.push(b); continue; }
      if (b.life <= 0) { if (b.kind === K_BOMB) this.explodeBomb(b); else if (b.kind === K_BLAST) { if (b.snipe) this.outOfWall(b); this.blast(b.x, b.y, C.blast_r, b.owner); } continue; }
      if (this.moveBullet(b, dt / 3) && !b.dead) alive.push(b);
    }
    this.bullets = alive.concat(this.pending);
    this.pending = [];
    this.tanks.forEach((t, i) => { if (t.weapon === PW_FRAG && t.ammo === 0 && !this.findBomb(i)) this.clearWeapon(t); });
  }

  /** Three sub-steps of a bouncing bullet. False: it is gone. */
  moveBullet(b, sdt) {
    const { snipe } = b, most = snipe ? C.sniper_bounces : C.max_bounces;
    for (let n = 0; n < 3; n++) {
      const walls = b.pierce, bounced = snipe ? F.stepPierce(this.W, b, b.r, sdt) : F.stepBounce(this.W, b, b.r, sdt);
      if (snipe && !bounced && b.pierce < walls) this.addEvent('pierce', b.x, b.y, b.owner, 0);
      if (bounced && (++b.bounces > most || (b.kind === K_BLAST && !snipe))) {
        if (b.kind === K_BOMB) this.explodeBomb(b); else if (b.kind === K_BLAST) this.blast(b.x, b.y, C.blast_r, b.owner);
        return false;
      }
      if (!b.armed) { // cannot hit its owner before it has left the barrel or bounced
        const o = this.tanks[b.owner];
        if (b.bounces > 0 || !o.alive || hyp(b.x - o.x, b.y - o.y) > C.tank_hit_r + b.r + 2) b.armed = true;
      }
      if (this.phase !== 'playing') continue;
      const rr = (C.tank_hit_r + b.r) ** 2;
      for (let i = 0; i < SLOTS; i++) {
        const t = this.tanks[i];
        if (!t.alive || (i === b.owner && !b.armed)) continue;
        const dx = b.x - t.x, dy = b.y - t.y;
        if (dx * dx + dy * dy >= rr || !this.canDamage(b.owner, i)) continue;
        if (b.kind === K_BLAST) this.blastTank(b, i); else this.hitTank(i, b.owner);
        if (!snipe || t.alive || b.pierce < 2) { // a shield stops it
          if (b.kind === K_BOMB) this.explodeBomb(b);
          return false;
        }
        b.pierce--; // what a sniper tank fires flies on: tanks count like walls
        break;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- missile
  /** Direction to the center of the next cell on the shortest maze path to the target. */
  pathHeading(x, y, tx, ty) {
    const tc = this.cellOf(tx, ty), cols = this.M.cols, key = tc[1] * cols + tc[0];
    let dist = this.navCache.get(key);
    if (!dist) this.navCache.set(key, dist = F.bfs(this.M, tc[0], tc[1]));
    const [c, r] = this.cellOf(x, y);
    let best = null, bd = dist[r * cols + c];
    for (const [dc, dr] of DIRS) {
      if (!this.open(c, r, dc, dr)) continue;
      const dd = dist[(r + dr) * cols + c + dc];
      if (dd >= 0 && (bd < 0 || dd < bd)) { best = [c + dc, r + dr]; bd = dd; }
    }
    if (!best) return Math.atan2(ty - y, tx - x);
    const [cx, cy] = this.cellCenter(best);
    return Math.atan2(cy - y, cx - x);
  }

  /** Without a lock the missile follows corridors: prefers cells it has not visited, never turns back. */
  searchHeading(b) {
    const cur = this.cellOf(b.x, b.y), same = (p, q) => p[0] === q[0] && p[1] === q[1];
    if (!b.wp || (!same(cur, b.wp) && !same(cur, b.prev))) { b.wp = cur; b.prev = [-1, -1]; }
    let [wx, wy] = this.cellCenter(b.wp);
    const dx = wx - b.x, dy = wy - b.y;
    if (hyp(dx, dy) < 10 || (same(cur, b.wp) && dx * b.vx + dy * b.vy <= 0)) {
      let from = b.prev;
      if (from[0] < 0) { // on the first choice, "coming from" is opposite to the movement
        const ang = Math.atan2(b.vy, b.vx);
        from = [b.wp[0] - Math.round(Math.cos(ang)), b.wp[1] - Math.round(Math.sin(ang))];
      }
      const straight = [2 * b.wp[0] - from[0], 2 * b.wp[1] - from[1]];
      if (!b.seen) b.seen = new Map();
      b.seen.set(b.wp.join(), b.age);
      const fresh = [];
      let oldest = null, oldestT = Infinity;
      for (const [dc, dr] of DIRS) {
        const n = [b.wp[0] + dc, b.wp[1] + dr];
        if (!this.open(b.wp[0], b.wp[1], dc, dr) || same(n, from)) continue;
        const t = b.seen.get(n.join());
        if (t === undefined || b.age - t > 6) { fresh.push(n); if (same(n, straight)) fresh.push(n); }
        const tt = t === undefined ? -1 : t;
        if (tt < oldestT) { oldest = n; oldestT = tt; }
      }
      let next = fresh.length ? fresh[this.rng.range(fresh.length)] : oldest || from; // dead end: turn back
      if (next[0] < 0 || next[0] >= this.M.cols || next[1] < 0 || next[1] >= this.M.rows) next = b.wp;
      b.prev = b.wp; b.wp = next;
      [wx, wy] = this.cellCenter(next);
    }
    return Math.atan2(wy - b.y, wx - b.x);
  }

  missileSees(b, t) { return t.alive && t.passive !== PW_INVIS && this.lineClear(b.x, b.y, t.x, t.y, MISSILE_R); }

  updateMissile(b, dt) {
    if (b.life <= 0) { this.addEvent('puff', b.x, b.y, b.owner, 0); return false; }
    let ang = Math.atan2(b.vy, b.vx);
    if (b.age > C.missile_straight) {
      let rate = C.missile_turn_nav, desired;
      const t = b.locked ? this.tanks[b.target] : null;
      if (t && this.missileSees(b, t)) { // sees the target: turn straight to it
        b.lost = 0; b.wp = null; rate = C.missile_turn;
        desired = Math.atan2(t.y - b.y, t.x - b.x);
      } else if (t && t.alive) { // out of sight but still locked: follow by path finding
        b.lost += dt;
        if (b.lost >= C.missile_lose_time) { b.locked = false; b.wp = null; desired = this.searchHeading(b); }
        else desired = this.pathHeading(b.x, b.y, t.x, t.y);
      } else { // no lock: lock on the nearest tank it sees, its owner included
        b.locked = false;
        let best = -1, bd = Infinity;
        this.tanks.forEach((tk, i) => {
          if (!tk.alive || !this.canDamage(b.owner, i) || !this.missileSees(b, tk)) return;
          const d = hyp(tk.x - b.x, tk.y - b.y);
          if (d < bd) { best = i; bd = d; }
        });
        if (best >= 0) {
          const tk = this.tanks[best];
          b.locked = true; b.target = best; b.lost = 0; b.wp = null; rate = C.missile_turn;
          desired = Math.atan2(tk.y - b.y, tk.x - b.x);
        } else desired = this.searchHeading(b);
      }
      ang += F.clamp(F.normAngle(desired - ang), -rate * dt, rate * dt);
    }
    b.vx = Math.cos(ang) * C.missile_speed; b.vy = Math.sin(ang) * C.missile_speed;
    b.x += b.vx * dt; b.y += b.vy * dt;
    F.resolveCircle(this.W, b, b.r);
    if (this.phase !== 'playing') return true;
    const rr = (C.tank_hit_r + b.r) ** 2;
    for (let i = 0; i < SLOTS; i++) {
      const t = this.tanks[i];
      if (!t.alive || (i === b.owner && b.age < C.missile_safe)) continue;
      const dx = b.x - t.x, dy = b.y - t.y;
      if (dx * dx + dy * dy < rr && this.hitTank(i, b.owner)) { this.addEvent('boom', b.x, b.y, b.owner, 0); return false; }
    }
    return true;
  }

  // ---------------------------------------------------------------- laser
  /** Laser path of tank i and the tank it hits. `at`: { k, x, y } pretends tank k is somewhere else. */
  laserPath(i, at) {
    let tanks = this.tanks;
    if (at) { tanks = tanks.slice(); tanks[at.k] = { ...tanks[at.k], x: at.x, y: at.y }; }
    const L = { barrel: C.barrel, maxLen: C.laser_max_len, turn: C.laser_turn, maxBend: C.laser_max_bend, cone: C.laser_cone, hitR: C.tank_hit_r, wall: C.wall_t };
    const alive = (k) => tanks[k].alive;
    return F.laserPath(this.W, L, i, this.tanks[i], tanks, tanks.map((_, k) => alive(k) && this.isEnemy(i, k)), tanks.map((_, k) => alive(k) && this.canDamage(i, k)));
  }
  fireLaser(i) {
    const { pts, hit } = this.laserPath(i);
    this.beams.push({ owner: i, pts, t: C.laser_show });
    if (hit >= 0) this.hitTank(hit, i);
  }

  // ---------------------------------------------------------------- mines and power-ups on the map
  updateMines(dt) {
    const rr = (C.tank_r + MINE_R) ** 2;
    this.mines = this.mines.filter(m => {
      m.age += dt;
      if (this.live && m.age > MINE_LIFE) return false;
      if (m.age < C.mine_arm || this.phase !== 'playing') return true;
      const i = this.tanks.findIndex((t, k) => t.alive && this.canDamage(m.owner, k) && (t.x - m.x) ** 2 + (t.y - m.y) ** 2 < rr);
      if (i < 0) return true;
      this.addEvent('boom', m.x, m.y, m.owner, 0);
      this.hitTank(i, m.owner);
      return false;
    });
  }

  updateItems(dt) {
    for (const it of this.items) it.life -= dt;
    this.items = this.items.filter(it => it.life > 0);
    if (this.phase !== 'playing' || !this.opt.groundItems) return;
    this.itemTimer -= dt;
    if (this.itemTimer > 0) return;
    this.itemTimer = (C.item_min_delay + this.rng.random() * (C.item_max_delay - C.item_min_delay)) / this.itemFactor();
    if (this.items.length < Math.min(60, C.item_max * this.itemFactor())) this.spawnItem();
  }
  /** Phone version: more power-ups on maps bigger than the large one. */
  itemFactor() { return this.vision && C.item_scale ? Math.max(1, this.M.cols * this.M.rows / BIG) : 1; }

  /** A random power-up by the weights of the rules; 0 if there is none. `not`: one that must not come. */
  randomPower(not = 0) {
    const w = C.power_weights.map((v, k) => k && k === not ? 0 : v), sum = w.reduce((a, b) => a + b);
    if (!sum) return PW_NONE;
    let n = this.rng.range(sum), kind = 1;
    while (n >= w[kind]) n -= w[kind++];
    return kind;
  }
  /** Phone version, an option of the match (opt.gift: 0 off, 1 every time, 2 by chance): who carries no power-up for
   *  opt.giftTime seconds gets a random one; with 2 only with a chance of opt.giftChance %, otherwise the time starts again. */
  updateGifts(dt) {
    const { gift, giftTime, giftChance } = this.opt;
    this.tanks.forEach((t, i) => {
      if (!t.alive || !this.part[i]) return;
      if (t.weapon || t.passive || t.gift === undefined) { t.gift = giftTime; return; }
      if ((t.gift -= dt) > 0) return;
      t.gift = giftTime;
      if (gift === 2 && this.rng.random() * 100 >= giftChance) return;
      const kind = this.randomPower(this.flags && this.flags.carries(i) ? PW_INVIS : 0);
      if (!kind) return;
      this.applyPower(t, kind);
      this.addEvent('pick', t.x, t.y, i, kind);
    });
  }

  spawnItem() {
    const kind = this.randomPower();
    if (!kind) return;
    const cs = C.cell_size;
    for (let k = 0; k < 60; k++) {
      const x = (this.rng.range(this.M.cols) + 0.5) * cs, y = (this.rng.range(this.M.rows) + 0.5) * cs;
      const far = (o, d) => hyp(x - o.x, y - o.y) >= d;
      if (this.tanks.every(t => !t.alive || far(t, 2 * cs)) && this.items.every(it => far(it, cs)) && (!this.flags || this.flags.bases.every(([bx, by]) => far({ x: bx, y: by }, cs))) && this.mines.every(m => far(m, cs))) {
        this.items.push({ x, y, kind, life: C.item_life });
        return;
      }
    }
  }

  pickupItems(i) {
    const t = this.tanks[i], rr = (C.tank_r + ITEM_R * 0.6) ** 2;
    this.items = this.items.filter(it => {
      const dx = t.x - it.x, dy = t.y - it.y;
      if (dx * dx + dy * dy >= rr || (isWeapon(it.kind) ? t.weapon : t.passive) !== PW_NONE) return true;
      if (it.kind === PW_INVIS && this.flags && this.flags.carries(i)) return true;
      this.applyPower(t, it.kind);
      this.addEvent('pick', t.x, t.y, i, it.kind);
      return false;
    });
  }

  /** Phone version: the nearest power-up within `reach` that tank i could take instead of its own one, or undefined.
   *  Only of another kind in a slot (weapon / passive) that is taken: everything else is picked up by itself. */
  swapFor(i, reach = C.cell_size / 2, kind = 0) {
    const t = this.tanks[i], d = (it) => hyp(it.x - t.x, it.y - t.y);
    if (!t.alive || t.aim > 0 || this.phase !== 'playing' || !(t.weapon || t.passive)) return undefined;
    const can = (it) => {
      const own = isWeapon(it.kind) ? t.weapon : t.passive;
      return own && own !== it.kind && (!kind || it.kind === kind) && d(it) < reach && !(it.kind === PW_INVIS && this.flags && this.flags.carries(i)) && this.lineClear(t.x, t.y, it.x, it.y, 1);
    };
    return this.items.filter(can).sort((a, b) => d(a) - d(b))[0];
  }
  /** The player pressed the swap button (it showed `kind`): the own power-up is lost, the one on the ground is taken. */
  swap(i, kind) {
    const it = this.swapFor(i, C.cell_size * 0.8, int(kind, 0, PW_COUNT - 1)), t = this.tanks[i]; // further: he saw it a moment ago
    if (!it) return;
    this.items.splice(this.items.indexOf(it), 1);
    if (isWeapon(it.kind)) { this.clearWeapon(t); this.applyPower(t, it.kind); } else { t.passive = it.kind; t.ptime = this.passiveTime(it.kind); }
    this.addEvent('pick', t.x, t.y, i, it.kind);
  }
  passiveTime(kind) { return { [PW_SHIELD]: C.shield_time, [PW_SPEED]: C.speed_time, [PW_INVIS]: C.invis_time, [PW_AIM]: C.aim_time }[kind]; }

  applyPower(t, kind) {
    if (isWeapon(kind)) {
      t.weapon = kind;
      const sniper = this.isSniper(this.tanks.indexOf(t));
      t.ammo = sniper && kind === PW_GATLING ? C.sniper_burst : sniper && kind === PW_BLAST ? C.sniper_blast : kind === PW_GATLING ? C.gatling_ammo : kind === PW_MINE ? C.mine_count : kind === PW_BLAST ? C.blast_count : 1;
    } else {
      t.passive = kind;
      t.ptime = this.passiveTime(kind);
    }
    t.wtime = 0; t.wstarted = false; t.charge = 0;
  }

  // ---------------------------------------------------------------- match: scoring, round end
  // Free-for-all: every hit +1, last one standing +1, hitting yourself (or a teammate) -1. Team mode: rounds won.
  // Phone version: with only two tanks the round winner simply gets 1 point (like the PC duel mode).
  scoreHit(i, owner) {
    this.slots[i].deaths++;
    const own = owner === i || this.sameTeam(owner, i);
    if (!own) this.slots[owner].kills++;
    if (!this.duel && !this.area) this.score[owner] += own ? -1 : 1;
    const t = this.tanks[i];
    this.addEvent('kill', t.x, t.y, owner, i);
    if (this.live) { this.live.back[i] = C.flag_back; this.live.drop(i); }
    this.checkRoundEnd();
    this.sendRoster();
  }

  checkRoundEnd() {
    if (this.phase !== 'playing' || this.live) return;
    const alive = [];
    for (let i = 0; i < SLOTS; i++) if (this.part[i] && this.tanks[i].alive) alive.push(i);
    if (this.opt.mode === 1) {
      const teams = new Set(alive.map(i => this.slots[i].team));
      if (teams.size <= 1) this.endRound(-1, teams.size ? [...teams][0] : -1, false);
    } else if (alive.length <= 1) this.endRound(alive.length ? alive[0] : -1, -1, false);
  }

  endRound(winner, team, draw) {
    this.roundWinner = winner; this.winnerTeam = team; this.draw = draw;
    if (winner >= 0) { this.score[winner]++; this.slots[winner].won = (this.slots[winner].won || 0) + 1; }
    if (team >= 0) this.teamScore[team]++;
    this.phase = 'roundover'; this.timer = C.round_over_time;
    const { target, mode } = this.opt;
    if (target > 0 && (mode === 1 ? Math.max(...this.teamScore) >= target : this.slots.some((s, i) => s && this.score[i] >= target))) this.matchOver = true;
    this.sendRoster();
  }

  endMatch() {
    this.phase = 'matchover'; this.timer = C.match_over_time - (this.live ? 0 : LAST_ROUND);
    this.clearRoundObjects();
    this.sendRoster();
  }

  /** What everybody did in the finished match; shown when the phones are back in the lobby. w: rounds won, sc: points. */
  result() {
    const { players, opt } = this.roster();
    return { t: 'result', mode: opt.mode, duel: this.duel, ts: this.teamScore.slice(), players: players.map(p => ({ ...p, w: this.slots[p.s].won || 0, sc: this.score[p.s] })) };
  }

  /** Match timers. True: the normal step is skipped. */
  matchStep(dt) {
    if (this.phase === 'lobby') { this.fireQ.fill(false); return true; }
    if (this.phase === 'matchover') {
      this.timer -= dt;
      if (this.timer <= 0) { this.broadcast(this.result()); this.toLobby(); this.sendRoster(); }
      return true;
    }
    if (this.phase === 'playing') {
      this.roundTime += dt;
      if (!this.live && this.opt.time > 0 && this.roundTime >= this.opt.time) this.endRound(-1, -1, true);
    } else if (this.phase === 'roundover' && this.matchOver && this.timer - dt <= Math.max(0, C.round_over_time - LAST_ROUND)) {
      this.endMatch();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- lobby
  count() { return this.slots.filter(Boolean).length; }
  smallerTeam(except) {
    const n = [0, 0];
    this.slots.forEach((s, i) => { if (s && i !== except) n[s.team]++; });
    return n[1] < n[0] ? 1 : 0;
  }
  assignColors() {
    let k = 0;
    for (const s of this.slots) if (s) s.color = hasTeams(this.opt.mode) ? TEAM_COLORS[s.team] : FFA_PALETTE[k++];
  }
  addSlot(name, bot = -1, type = 0) {
    const i = this.slots.indexOf(null);
    if (i < 0) return -1;
    this.slots[i] = { name: cleanName(name) || 'Bot ' + (i + 1), color: '', team: this.smallerTeam(i), type: int(type, 0, TANK_COUNT - 1), bot, order: ++this.joinSeq, kills: 0, deaths: 0 };
    this.score[i] = 0; this.part[i] = false; this.inputs[i] = input(); this.tanks[i] = newTank();
    this.bots[i] = bot >= 0 ? new Bot(i, bot, this.rng) : null;
    if (this.host < 0 && bot < 0) this.host = i;
    this.assignColors();
    return i;
  }
  /** A player joins (takes part from the next round). Returns the slot, or -1 if the game is full. */
  join(name, type = 0) {
    const i = this.addSlot(name, -1, type);
    if (i >= 0) this.sendRoster();
    return i;
  }
  leave(i) {
    if (!this.slots[i]) return;
    if (this.live) this.live.drop(i);
    this.part[i] = false; this.tanks[i].alive = false;
    this.bullets = this.bullets.filter(b => b.owner !== i); // nothing may point to the empty slot
    this.pending = this.pending.filter(b => b.owner !== i);
    this.mines = this.mines.filter(m => m.owner !== i);
    this.beams = this.beams.filter(b => b.owner !== i);
    this.shells = this.shells.filter(s => s.owner !== i);
    this.slots[i] = null; this.bots[i] = null; this.inputs[i] = input(); this.score[i] = 0;
    if (this.inMatch && (this.count() < 2 || (this.live && hasTeams(this.opt.mode) && this.emptyTeam()))) this.toLobby();
    else this.checkRoundEnd();
    this.assignColors();
    this.sendRoster();
  }

  setInput(i, m) {
    const f = (v) => F.clamp(+v || 0, -1, 1);
    this.inputs[i] = Number.isFinite(m.d) ? input(Math.max(0, f(m.m)), 0, !!m.f, m.d, !!m.b) : input(f(m.m), f(m.r), !!m.f);
  }
  fire(i) { this.fireQ[i] = true; }

  /** Lobby messages; everything except `team` and `name` is for the host only. */
  message(i, m) {
    const me = this.slots[i], lobby = this.phase === 'lobby', s = this.slots[m.s];
    if (m.t === 'name') me.name = cleanName(m.name) || me.name;
    else if (m.t === 'team') { if (lobby && this.opt.pick === 0 && (m.v === 0 || m.v === 1)) me.team = m.v; }
    else if (m.t === 'tank') { // his own one; the host also those of the bots
      const who = m.s === undefined ? me : i === this.host && s && s.bot >= 0 ? s : null;
      if (lobby && who) who.type = int(m.v, 0, TANK_COUNT - 1);
    } else if (i !== this.host) return;
    else if (m.t === 'lobby') { if (this.phase !== 'lobby') this.toLobby(); }
    else if (!lobby) return;
    else if (m.t === 'settings') {
      const o = { ...this.opt, ...m.v }, before = JSON.stringify([mapCells(this.opt), this.opt.rules]);
      this.opt = { ...this.opt, mode: int(o.mode, 0, AREA_TEAMS), pick: int(o.pick, 0, 1), ff: !!o.ff, time: int(o.time, 0, 600), target: int(o.target, 0, 100), map: int(o.map, 0, CUSTOM),
        cols: int(o.cols / 2, MAPS[0][0] / 2, MAPS[CUSTOM - 1][0] / 2) * 2, rows: int(o.rows, MAPS[0][1], MAPS[CUSTOM - 1][1]), rules: cleanRules(o.rules), // even: half of it is mirrored
        theme: int(o.theme, 0, THEME_RANDOM), weather: !!o.weather, flagGoal: int(o.flagGoal, 1, 20), flagTime: int(o.flagTime, 60, 1800), flagHome: !!o.flagHome,
        areaGoal: int(o.areaGoal, 1, 1000), areaTime: int(o.areaTime, 60, 1800), areaMove: int(o.areaMove, 0, 600), areaArrow: !!o.areaArrow,
        gift: int(o.gift, 0, 2), giftTime: int(o.giftTime, 1, 300), giftChance: int(o.giftChance, 1, 100), groundItems: !!o.groundItems, shift: int(o.shift, 0, SHIFT_RANDOM), shiftTime: int(o.shiftTime, 5, 600), start: int(o.start, 0, START_BORDER), tanks: int(o.tanks, 0, TANK_COUNT) };
      if (JSON.stringify([mapCells(this.opt), this.opt.rules]) !== before) { applyRules(this.opt.rules); this.newMaze(); this.broadcast(this.mazeMsg()); }
    } else if (m.t === 'addbot') this.addSlot('', int(m.v, 0, BOT_LEVELS.length - 1), m.k);
    else if (m.t === 'rmbot') { if (s && s.bot >= 0) this.leave(m.s); return; }
    else if (m.t === 'botlevel') { if (s && s.bot >= 0) { s.bot = int(m.v, 0, BOT_LEVELS.length - 1); this.bots[m.s].setLevel(s.bot); } }
    else if (m.t === 'setteam') { if (s && (m.v === 0 || m.v === 1)) s.team = m.v; }
    else if (m.t === 'start') this.startMatch();
    else return;
    this.assignColors();
    this.sendRoster();
  }

  /** Why the match cannot start ('' = it can). */
  emptyTeam() { return new Set(this.slots.filter(Boolean).map(s => s.team)).size < 2; }
  cannotStart() {
    if (this.count() < 2) return 'need2';
    return hasTeams(this.opt.mode) && this.opt.pick === 0 && this.emptyTeam() ? 'needTeams' : '';
  }
  startMatch() {
    if (this.cannotStart()) return;
    if (hasTeams(this.opt.mode) && this.opt.pick === 1) { // auto: shuffle and split evenly
      const all = this.slots.filter(Boolean);
      this.rng.shuffle(all);
      all.forEach((s, k) => { s.team = k % 2; });
    }
    for (const s of this.slots) if (s) s.kills = s.deaths = s.caps = s.returns = s.held = s.won = 0;
    this.score.fill(0); this.teamScore = [0, 0];
    this.inMatch = true; this.matchOver = false;
    this.assignColors();
    this.newRound();
  }
  toLobby() {
    this.inMatch = this.matchOver = false; this.flags = this.area = null;
    this.part.fill(false);
    for (const t of this.tanks) t.alive = false;
    this.clearRoundObjects();
    this.phase = 'lobby';
  }

  // ---------------------------------------------------------------- messages
  sendRoster() { this.broadcast(this.roster()); }
  roster() {
    const players = [];
    this.slots.forEach((s, i) => { if (s) players.push({ s: i, n: s.name, c: s.color, tm: s.team, ty: s.type, bot: s.bot, k: s.kills, d: s.deaths, fc: s.caps || 0, fr: s.returns || 0, ah: Math.round(s.held || 0), o: s.order }); });
    players.sort((a, b) => a.o - b.o);
    return { t: 'roster', host: this.host, opt: this.opt, inMatch: this.inMatch, cannotStart: this.cannotStart(), teamScore: this.teamScore.slice(), players };
  }
  state() {
    const live = this.live, limit = live ? live.clock < Infinity : this.opt.time > 0 && (this.phase === 'playing' || this.phase === 'starting');
    return {
      t: 'state', phase: this.phase, maze: this.mazeId, score: this.score.slice(), part: this.part.map(p => p ? 1 : 0),
      tanks: this.tanks.map((t, i) => [r1(t.x), r1(t.y), Math.round(t.a * 1000) / 1000, t.alive ? 1 : 0, t.weapon, t.ammo, t.passive, r1(t.ptime), r2(t.charge), r2(t.aim), this.typeOf(i) ? r2(Math.max(0, t.cooldown)) : 0,
        ...(this.isMortar(i) ? [Math.floor(t.dug * 100) / 100, t.want ? 1 : 0, r1(t.tx), r1(t.ty)] : [])]),
      shells: this.shells.map(s => [r1(s.x), r1(s.y), r2(s.age / s.time), s.owner, s.id, r1(s.x0), r1(s.y0)]),
      bullets: this.bullets.map(b => [r1(b.x), r1(b.y), b.owner, b.kind, r2(Math.atan2(b.vy, b.vx)), b.locked ? b.target : -1, b.id]),
      mines: this.mines.map(m => [r1(m.x), r1(m.y), m.owner, m.age >= C.mine_arm ? 1 : 0, m.age >= C.mine_hide ? 1 : 0]),
      items: this.items.map(it => [r1(it.x), r1(it.y), it.kind, it.life < 3 ? 1 : 0]),
      swap: this.slots.map((s, i) => { const it = s && s.bot < 0 && this.swapFor(i); return it ? [i, it.kind] : null; }).filter(Boolean),
      beams: this.beams.map(b => [b.owner, r2(b.t / C.laser_show), b.pts.map(r1)]),
      aims: this.tanks.map((t, i) => t.alive && (t.charge > 0 || (t.aim > 0 && t.shot === PW_LASER)) ? [i, this.laserPath(i).pts.map(r1), ...(t.charge > 0 ? [] : [1])] : null).filter(Boolean),
      rt: limit ? Math.max(0, r1(live ? live.clock : this.opt.time - this.roundTime)) : -1, flag: this.flags ? this.flags.state() : undefined, area: this.area ? this.area.state() : undefined,
      rw: this.roundWinner, wt: this.winnerTeam, draw: this.draw, mo: this.matchOver, ts: this.teamScore.slice(), storm: r2(this.storm), shift: this.shift ? this.shift.countdown() : 0,
      fx: this.events.map(e => [e.id, e.kind, r1(e.x), r1(e.y), e.a, e.b]),
    };
  }
}
