// Computer player. Port of labirent_tank/bot.py; it uses the game's own physics, so its predictions are exact.
//
// Phone version (game.vision): a bot only knows what a player's screen would show. It goes for the nearest
// player inside that area; when there is none it drives on through the maze, preferring places it has not
// seen for a while. When a player leaves the area it first goes to where it last saw them.
import {
  C, TICK_RATE, input, VIEW_W, VIEW_H, isWeapon, GATLING_R, BOMB_R, MISSILE_R, MINE_R,
  PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, PW_SPEED, PW_INVIS, PW_BLAST, K_MISSILE, K_BLAST, SNIPE_LIFE, snipes, viewOf,
} from './settings.js';
import { steer } from './steer.js';
import { fixed, ready, reach, intoSector, flight } from './mortar.js';
import * as F from './physics.js';

const { hyp } = F;
const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);

// react: delay before firing (s); tol: aiming tolerance (bigger = more misses); maxBounce: bounces it plans with;
// lead: how far ahead it predicts movement (s); dodge: time to notice a bullet (s); plan: interval between shot
// plans (s); smart: tactical power-up use; itemRange: longest path to a power-up (cells); gap: extra wait between shots (s);
// miss: how far off a sniper tank aims at most (degrees)
export const BOT_LEVELS = [
  { react: 0.7, tol: 14, maxBounce: 0, lead: 0, dodge: 0.55, plan: 0.45, smart: false, itemRange: 3, gap: 0.6, miss: 7 },
  { react: 0.4, tol: 7, maxBounce: 1, lead: 0.3, dodge: 0.35, plan: 0.3, smart: false, itemRange: 5, gap: 0.3, miss: 3.5 },
  { react: 0.2, tol: 2.5, maxBounce: 3, lead: 0.5, dodge: 0.18, plan: 0.15, smart: true, itemRange: 7, gap: 0.1, miss: 1.2 },
  { react: 0.08, tol: 0, maxBounce: 5, lead: 0.6, dodge: 0.06, plan: 0.1, smart: true, itemRange: 10, gap: 0, miss: 0 },
];
const PLAN_K = 58, turnStep = () => C.turn_speed / TICK_RATE; // angle it turns in one step
const DODGE_MOVES = [[1, 0], [-1, 0], [1, -1], [1, 1], [-1, -1], [-1, 1], [0, 0], [0, -1], [0, 1]].map(([m, t]) => input(m, t));
const NO_TARGET = { x: 0, y: 0, a: 0, alive: false, passive: PW_NONE };
const idle = (i) => !i.m && !i.t && !i.f;

export class Bot {
  constructor(id, level, rng) { this.id = id; this.rng = rng; this.t = 0; this.view = 1; this.setLevel(level); this.reset(); }
  setLevel(l) { this.level = l; this.lvl = BOT_LEVELS[l]; }
  reset() {
    // perception
    this.visible = false; this.last = null; this.prev = null; this.pvx = this.pvy = 0;
    this.seenMines = new Set(); this.wander = null; this.goalIsPlayer = false;
    this.target = -1; this.targetT = 0; this.laserFrom = -1;
    this.job = null; this.lane = null; this.post = null; this.postT = 0; // capture the flag: where a guard goes next
    this.looked = null; this.lookT = 0; this.seenT = this.t; // phone version: when each cell and when an opponent was last seen
    // path
    this.path = []; this.pathFor = null; this.pathAge = 0;
    // shooting
    this.planT = 0; this.aiming = false; this.aimAng = 0; this.aimUntil = 0; this.solSince = -1; this.nextFire = 0;
    this.digT = this.t + 1 + 2 * this.level; this.digAng = null; this.idleT = 0; this.track = new Map(); // mortar tank: when to set up again and in which direction; since when nobody is in reach
    this.bombMin = Infinity; this.lastShot = null; this.off = null; this.away = null; // sniper tank: error of the next shot; where it drives while it loads
    // dodging and getting unstuck
    this.dodgeT = 0; this.dodgeIn = null;
    this.stuckT = 0; this.sx = this.sy = 0; this.unstickT = 0; this.unstickIn = null;
  }

  /** The maze has changed: forgets every way, place and shot that was chosen for the old one. */
  newWalls() {
    this.path = []; this.pathFor = null; this.wander = this.lane = this.post = this.lastShot = this.dodgeIn = this.away = this.digAng = null;
    this.aiming = false; this.solSince = -1; this.planT = this.dodgeT = this.stuckT = this.unstickT = 0;
  }

  think(g, dt) {
    this.t += dt;
    g.inputs[this.id] = input();
    if (g.phase !== 'playing' && g.phase !== 'roundover') return;
    const me = g.tanks[this.id];
    if (!me.alive) return;
    this.sniper = g.isSniper(this.id); this.mortar = g.isMortar(this.id); this.view = ready(me) ? 2.5 : viewOf(g.typeOf(this.id));
    if (g.vision) this.look(g, me);
    this.pickTarget(g, me);
    const pl = this.target >= 0 ? g.tanks[this.target] : NO_TARGET;
    this.perceive(g, me, pl, dt);
    if (me.aim > 0) { g.inputs[this.id] = this.keepAim(g, me, pl); return; } // it stands: nothing else to do
    if (fixed(me)) { g.inputs[this.id] = this.inMode(g, me, dt); return; }
    let [inp, fire] = this.decide(g, me, pl, dt);
    [inp, fire] = this.safety(g, me, inp, fire, dt);
    g.inputs[this.id] = this.unstick(me, inp, dt);
    if (fire) g.fireQ[this.id] = true;
  }

  sees(g, me, t) { return t.alive && t.passive !== PW_INVIS && g.inView(me, t.x, t.y, this.view); }

  /** Remembers which cells it has seen (4 times a second). */
  look(g, me) {
    if (this.looked && this.t < this.lookT) return;
    this.lookT = this.t + 0.25;
    const { cols, rows } = g.M;
    if (!this.looked) this.looked = new Float64Array(cols * rows).fill(-1e6);
    const [c0, r0] = g.cellOf(me.x - VIEW_W * this.view, me.y - VIEW_H * this.view), [c1, r1] = g.cellOf(me.x + VIEW_W * this.view, me.y + VIEW_H * this.view);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [x, y] = g.cellCenter([c, r]);
      if (g.inView(me, x, y, this.view)) this.looked[r * cols + c] = this.t;
    }
  }

  /** The nearest (by maze path) enemy it can see. With none it keeps the previous target, to look for it. */
  pickTarget(g, me) {
    const cur = this.target, curOk = cur >= 0 && g.tanks[cur].alive && g.isEnemy(this.id, cur);
    if (curOk && this.sees(g, me, g.tanks[cur]) && this.t - this.targetT < 0.4) return;
    this.targetT = this.t;
    const seen = g.tanks.map((t, k) => t.alive && g.isEnemy(this.id, k) && this.sees(g, me, t));
    const c = g.cellOf(me.x, me.y), d = seen.includes(true) ? F.bfs(g.M, c[0], c[1]) : null;
    let best = -1, bd = 1 << 30;
    if (d) g.tanks.forEach((t, k) => {
      if (!seen[k]) return;
      const e = g.cellOf(t.x, t.y);
      let dd = d[e[1] * g.M.cols + e[0]];
      if (dd > 0 && g.flags && g.flags.carries(k)) dd /= 4; // rather the one with the flag
      if (dd >= 0 && dd < bd) { best = k; bd = dd; }
    });
    if (best < 0) {
      if (!curOk) { this.target = -1; if (g.vision) this.last = null; } // it is gone: nothing to look for there
    } else if (best !== cur) {
      this.target = best; this.prev = null; this.pvx = this.pvy = 0; this.aiming = false; this.solSince = -1;
    }
  }

  perceive(g, me, pl, dt) {
    this.visible = this.sees(g, me, pl);
    if (this.visible) {
      if (this.prev && dt > 0) {
        this.pvx = this.pvx * 0.6 + (pl.x - this.prev.x) / dt * 0.4;
        this.pvy = this.pvy * 0.6 + (pl.y - this.prev.y) / dt * 0.4;
      }
      this.prev = { x: pl.x, y: pl.y }; this.last = { x: pl.x, y: pl.y }; this.wander = null; this.seenT = this.t;
    } else { this.prev = null; this.pvx = this.pvy = 0; }
    // sees and remembers its own and its teammates' mines, and opponents' mines that are not hidden yet
    for (const m of g.mines) {
      if (m.owner === this.id || g.sameTeam(m.owner, this.id) || (m.age < C.mine_hide && g.inView(me, m.x, m.y, this.view))) this.seenMines.add(m);
    }
  }
  knownMines(g) { return g.mines.filter(m => this.seenMines.has(m) && g.canDamage(m.owner, this.id)); }

  /** Returns [input, fire]. */
  decide(g, me, pl, dt) {
    this.job = g.live ? g.live.job(this, me) : null;
    const own = me.weapon === PW_NONE || (this.sniper && snipes(me.weapon) && !(me.weapon === PW_FRAG && !me.ammo)); // also a power-up that a sniper tank fires in its own way
    if (!own) {
      const r = this.useWeapon(g, me, pl, dt);
      if (r) return r;
      // waiting for ideal conditions, but the target is in sight and close: use it anyway
      if (this.visible && dist(me, pl) < 5 * C.cell_size && g.lineClear(me.x, me.y, pl.x, pl.y, 2)) {
        const inp = this.turnToward(me, Math.atan2(pl.y - me.y, pl.x - me.x));
        if (!idle(inp)) return [inp, false];
        if (me.weapon === PW_MINE || g.barrelClear(me, 4)) return [input(), true];
      }
    }
    if (this.mortar && me.weapon === PW_NONE && !this.onTheWay(g, me)) { const r = this.digIn(g, me, pl); if (r) return r; }
    if (this.job && this.job.urgent && this.visible && own && dist(me, pl) > 1.2 * C.cell_size) { // on the way with the flag: fires while driving
      this.aiming = false; this.solSince = -1;
      const ok = !this.sniper && me.cooldown <= 0 && this.t >= this.nextFire && g.countNormal(this.id) < C.max_bullets - 1
        && F.simShot(g.W, this.shotArgs(g, me, pl, { speed: this.mortar ? C.mortar_bullet : C.bullet_speed, r: C.bullet_r, life: C.bullet_life, tol: 0 }), me.x, me.y, me.a) >= 0;
      if (ok) this.nextFire = this.t + C.fire_cooldown + this.lvl.gap + this.lvl.react;
      return [this.move(g, me, pl, dt), ok];
    }
    if (this.visible && own) {
      const r = this.sniper ? this.snipe(g, me, pl, dt) : this.shoot(g, me, pl, { speed: this.mortar ? C.mortar_bullet : C.bullet_speed, r: C.bullet_r, life: C.bullet_life, tol: 0 }, false);
      if (r) return r;
    } else { this.aiming = false; this.solSince = -1; }
    return [this.move(g, me, pl, dt), false];
  }

  // ---------------------------------------------------------------- shooting
  shotArgs(g, me, pl, sk) {
    const others = [];
    g.tanks.forEach((o, k) => {
      if (k === this.id || k === this.target || !o.alive || !g.canDamage(this.id, k)) return;
      if (g.vision && !g.inView(me, o.x, o.y, this.view)) return; // it does not know about that tank
      others.push({ x: o.x, y: o.y, bad: !(g.isEnemy(this.id, k) && o.passive !== PW_INVIS) });
    });
    return {
      blast: sk.blast || 0, safe: C.tank_hit_r + C.blast_r + 6, // explosive bullets, see simShot
      speed: sk.speed, r: sk.r, life: sk.life, barrel: C.barrel, hitR: C.tank_hit_r + sk.r + this.lvl.tol + sk.tol,
      selfR: C.tank_hit_r + sk.r + 2, maxB: Math.min(this.lvl.maxBounce, C.max_bounces), lead: this.lvl.lead,
      otherR: C.tank_hit_r + sk.r, tick: TICK_RATE, tx: pl.x, ty: pl.y, tvx: this.pvx, tvy: this.pvy, others,
    };
  }

  /** Fires (after the reaction time) if the current angle hits, otherwise turns to the fastest hitting angle.
   *  Returns [input, fire], or null: no shot, the bot should move. */
  shoot(g, me, pl, sk, hold) {
    if (!hold && g.countNormal(this.id) >= C.max_bullets) { this.aiming = false; this.solSince = -1; return null; }
    const S = this.shotArgs(g, me, pl, sk);
    if (F.simShot(g.W, S, me.x, me.y, me.a) >= 0) {
      if (this.sameMiss(me, pl)) { this.solSince = -1; return null; } // this exact shot already missed: move
      this.aiming = false;
      if (this.solSince < 0) this.solSince = this.t;
      const ready = this.t - this.solSince >= this.lvl.react;
      if (ready && this.t >= this.nextFire && me.cooldown <= 0) {
        if (!hold) {
          this.nextFire = this.t + C.fire_cooldown + this.lvl.gap;
          this.lastShot = { x: me.x, y: me.y, a: me.a, tx: pl.x, ty: pl.y };
        }
        return [input(0, 0, hold), true];
      }
      return [input(0, 0, hold && ready), false];
    }
    this.solSince = -1;
    if (this.t >= this.planT && g.plansLeft > 0) {
      g.plansLeft--;
      this.planT = this.t + this.lvl.plan;
      const ang = F.planShot(g.W, S, me.x, me.y, me.a, turnStep(), PLAN_K);
      this.aiming = ang !== null;
      if (this.aiming) this.aimAng = ang;
      this.aimUntil = this.t + 1.2;
    }
    if (this.aiming && this.t < this.aimUntil) {
      const d = F.normAngle(this.aimAng - me.a);
      if (Math.abs(d) < turnStep() * 0.5) { this.aiming = false; this.planT = 0; return [input(), false]; } // not quite on target: plan again
      return [input(0, d > 0 ? 1 : -1), false];
    }
    this.aiming = false;
    return null;
  }

  // ---- sniper tank: turns to an angle that hits, also through walls, presses, and follows the target slowly until the shot
  /** The best angle if the shot comes in `wait` seconds and the tank turns by `step` until then in every step, or null. */
  snipeAngle(g, me, pl, wait, step, kmax) {
    const lead = Math.min(wait, this.lvl.lead), S = this.shotArgs(g, me, pl, { speed: C.sniper_bullet, r: C.sniper_bullet_r, life: SNIPE_LIFE, tol: 0 });
    S.barrel = C.tank_r - C.sniper_bullet_r; S.pierce = C.sniper_pierce; S.maxB = Math.min(this.lvl.maxBounce, C.sniper_bounces);
    S.tx += this.pvx * lead; S.ty += this.pvy * lead; S.lead -= lead;
    if (me.weapon === PW_LASER) return dist(me, pl) < C.laser_max_len * 0.95 ? Math.atan2(S.ty - me.y, S.tx - me.x) : null; // no wall is in its way
    const fly = Math.min(S.lead, hyp(S.tx - me.x, S.ty - me.y) / S.speed), a = Math.atan2(S.ty + S.tvy * fly - me.y, S.tx + S.tvx * fly - me.x);
    return F.simShot(g.W, S, me.x, me.y, a) >= 0 ? a : F.planShot(g.W, S, me.x, me.y, me.a, step, kmax);
  }
  /** Turns exactly to an angle; rate: share of the turning speed that it has now. */
  turnExact(me, ang, rate = 1) { return input(0, F.clamp(F.normAngle(ang - me.a) / (turnStep() * (rate || 1)), -1, 1)); }
  snipe(g, me, pl, dt) {
    if (me.weapon === PW_BLAST && dist(me, pl) < C.blast_tank_r + C.tank_hit_r + 10) return [{ ...this.turnToward(me, Math.atan2(pl.y - me.y, pl.x - me.x)), m: -1 }, false]; // the explosion would reach it
    if (me.cooldown > 0 || this.t < this.nextFire) {
      this.aiming = false; this.solSince = -1;
      const p = this.lvl.smart && !this.job && this.retreat(g, me, pl);
      return p ? [this.navigate(g, me, p[0], p[1], dt), false] : null;
    }
    if (this.off === null) this.off = (this.rng.random() * 2 - 1) * this.lvl.miss * Math.PI / 180;
    if (this.t >= this.planT && g.plansLeft > 0) {
      g.plansLeft--; this.planT = this.t + this.lvl.plan;
      const ang = this.snipeAngle(g, me, pl, C.sniper_aim, turnStep(), PLAN_K);
      this.aiming = ang !== null;
      if (this.aiming) this.aimAng = ang + this.off;
    }
    if (!this.aiming) { this.solSince = -1; return null; }
    if (this.solSince < 0) this.solSince = this.t;
    if (Math.abs(F.normAngle(this.aimAng - me.a)) > 0.02 || this.t - this.solSince < this.lvl.react) return [this.turnExact(me, this.aimAng), false];
    this.bombMin = Infinity;
    this.nextFire = this.t + C.sniper_aim + C.sniper_reload + this.lvl.gap;
    return [input(), true];
  }
  keepAim(g, me, pl) {
    if (this.visible && this.t >= this.planT && g.plansLeft > 0) {
      g.plansLeft--; this.planT = this.t + this.lvl.plan;
      const ang = this.snipeAngle(g, me, pl, me.aim, turnStep() * C.sniper_turn, Math.min(PLAN_K, Math.ceil(me.aim * TICK_RATE)));
      if (ang !== null) this.aimAng = ang + (this.off || 0);
    }
    const inp = this.turnExact(me, this.aimAng, C.sniper_turn);
    this.solSince = -1; if (me.aim < 0.03) { this.off = null; this.aiming = false; this.planT = 0; }
    return inp;
  }
  /** A near cell that is far from the target. */
  retreat(g, me, pl) {
    if (this.away && this.t < this.awayT) return this.away;
    const mine = F.bfs(g.M, ...g.cellOf(me.x, me.y)), his = F.bfs(g.M, ...g.cellOf(pl.x, pl.y));
    let best = -Infinity;
    mine.forEach((d, k) => {
      const v = Math.min(his[k], 10) - d * 0.4;
      if (d > 0 && d < 6 && v > best) { best = v; this.away = g.cellCenter([k % g.M.cols, Math.floor(k / g.M.cols)]); }
    });
    this.awayT = this.t + 0.8;
    return this.away;
  }

  // ---- mortar tank: sets itself up where it looks at somebody far enough away, or on the chance that somebody comes
  /** It has to get somewhere and the mortar does not help with that: with a flag, or the place is too close or too far away. */
  onTheWay(g, me) {
    if (g.flags && g.flags.list.some(f => f.by === this.id)) return true;
    const [near, far] = reach(), d = this.job && this.job.urgent ? dist(me, this.job) : near * 2;
    return d < near * 1.2 || d > far * 0.9;
  }
  /** Returns [input, fire] while it turns to the direction in which it sets itself up, or null: it does not want to now. */
  digIn(g, me, pl) {
    const [near, far] = reach(), d = this.visible ? dist(me, pl) : 0;
    if (this.visible) { // too close, or a normal shot is easier
      if (d < near * 1.15 || d > far * 1.1) { this.digAng = null; return null; }
      this.digAng = Math.atan2(pl.y - me.y, pl.x - me.x);
    } else if (this.digAng === null) {
      if (this.t < this.digT) return null;
      const { job } = this, to = [job, this.last, { x: g.M.cols * C.cell_size / 2, y: g.M.rows * C.cell_size / 2 }].find(p => p && dist(me, p) > near) || { x: me.x + this.rng.random() - 0.5, y: me.y + this.rng.random() - 0.5 };
      this.digAng = Math.atan2(to.y - me.y, to.x - me.x);
    }
    if (Math.abs(F.normAngle(this.digAng - me.a)) > 0.05) return [this.turnExact(me, this.digAng), false];
    this.digAng = null; this.idleT = 0; this.track.clear();
    this.digT = this.t + 5; // also when there was no place for it
    g.toggleMode(this.id);
    return fixed(me) ? [input(), false] : null;
  }
  /** Set up: moves the circle to where somebody will be when the shell comes down, and fires. */
  inMode(g, me, dt) {
    if (!ready(me)) { if (me.want && this.nextFire < this.t + this.lvl.react) this.nextFire = this.t + this.lvl.react; return input(); }
    const [near] = reach(), old = this.track; this.track = new Map();
    let best = null, bd = Infinity, close = false;
    g.tanks.forEach((o, k) => {
      if (!o.alive || !g.isEnemy(this.id, k) || !this.sees(g, me, o)) return;
      const p = old.get(k) || { x: o.x, y: o.y, vx: 0, vy: 0 }, q = { x: o.x, y: o.y, vx: p.vx * 0.9 + (o.x - p.x) / dt * 0.1, vy: p.vy * 0.9 + (o.y - p.y) / dt * 0.1 };
      this.track.set(k, q);
      const d = dist(me, o);
      if (d < near && g.lineClear(me.x, me.y, o.x, o.y, 2)) close = true;
      const lead = Math.min(flight(d), this.lvl.lead), x = o.x + q.vx * lead, y = o.y + q.vy * lead, [sx, sy] = intoSector(me, x, y);
      if (hyp(sx - x, sy - y) > 8) return; // out of reach
      const v = hyp(x - me.tx, y - me.ty) + hyp(q.vx, q.vy) * 2; // rather somebody near the circle who stands still
      if (v < bd) { bd = v; best = [x, y]; }
    });
    this.idleT = best ? 0 : this.idleT + dt;
    if (close || this.idleT > 3) { // nothing to do here, or somebody is at it
      g.toggleMode(this.id);
      this.digT = this.t + 5 + this.rng.random() * 5;
      return input();
    }
    if (!best) return input();
    const dx = best[0] - me.tx, dy = best[1] - me.ty, d = hyp(dx, dy);
    if (d < 6 + this.lvl.tol && me.cooldown <= 0 && this.t >= this.nextFire && !this.friendsAt(g, best)) { g.fireQ[this.id] = true; this.nextFire = this.t + C.mortar_reload + this.lvl.gap + this.lvl.react; }
    return input(Math.min(1, d / (C.mortar_move * dt)), 0, false, Math.atan2(dy, dx));
  }
  /** Would the shell also hit itself or a teammate? */
  friendsAt(g, [x, y]) {
    const r = C.mortar_blast + C.tank_hit_r + C.mortar_circle / 2;
    return g.tanks.some((o, k) => o.alive && (k === this.id || !g.isEnemy(this.id, k)) && g.canDamage(this.id, k) && g.slots[k] && hyp(o.x - x, o.y - y) < r);
  }
  /** Runs from the place where a shell comes down. Returns the input for that, or null: no danger. */
  flee(g, me, inp) {
    const r = C.mortar_blast + C.tank_hit_r + 5, most = (g.moveOf(this.id).speed) * (me.passive === PW_SPEED ? C.speed_mul : 1);
    const near = g.shells.filter(s => s.age >= this.lvl.dodge && g.canDamage(s.owner, this.id) && hyp(s.x - me.x, s.y - me.y) < r + most * (s.time - s.age));
    if (!near.length) return null;
    const mul = me.passive === PW_SPEED ? C.speed_mul : 1, P = g.moveOf(this.id), h = 1 / 30;
    const end = (c) => { // how far away from the explosions it is then
      const o = { x: me.x, y: me.y, a: me.a, rev: me.rev };
      let t = 0, min = Infinity;
      for (const s of [...near].sort((a, b) => (a.time - a.age) - (b.time - b.age))) {
        for (; t < s.time - s.age; t += h) { const [m, turn] = c.d === null ? [c.m, c.t] : steer(o, c, mul, h); F.simMove(g.W, P, o, m, turn, mul, h); }
        min = Math.min(min, hyp(s.x - o.x, s.y - o.y));
      }
      return min;
    };
    let bd = end(inp), best = null;
    if (bd >= r) return null;
    for (const c of [input(), ...Array.from({ length: 8 }, (_, k) => input(1, 0, false, k * Math.PI / 4, true))]) { const v = Math.min(end(c), r + 4); if (v > bd + 0.5) { bd = v; best = c; } }
    return best;
  }

  /** Did it already fire from the same spot at the same angle at a target that has not moved? */
  sameMiss(me, pl) {
    const s = this.lastShot;
    return !!s && hyp(me.x - s.x, me.y - s.y) < 4 && Math.abs(F.normAngle(me.a - s.a)) < 0.02 && hyp(pl.x - s.tx, pl.y - s.ty) < 4;
  }

  turnToward(me, ang) {
    const d = F.normAngle(ang - me.a), half = turnStep() * 0.5;
    return input(0, d > half ? 1 : d < -half ? -1 : 0);
  }

  // ---------------------------------------------------------------- special weapons
  /** Returns [input, fire], or null: the weapon has to wait. */
  useWeapon(g, me, pl, dt) {
    const w = me.weapon;
    if (w === PW_LASER) {
      if (!this.visible) return null;
      const inp = this.turnToward(me, Math.atan2(pl.y - me.y, pl.x - me.x));
      if (me.charge > 0) return [inp, false]; // keep facing the target while aiming
      if (dist(me, pl) > C.laser_max_len * 0.95) return null;
      if (!idle(inp)) return [inp, false];
      const { hit } = g.laserPath(this.id);
      if (hit < 0 || !g.isEnemy(this.id, hit)) return null;
      if (this.solSince < 0) this.solSince = this.t;
      if (this.t - this.solSince < this.lvl.react) return [input(), false];
      this.solSince = -1;
      return [input(), true];
    }
    if (w === PW_GATLING) {
      return this.visible ? this.shoot(g, me, pl, { speed: C.gatling_speed, r: GATLING_R, life: C.gatling_life, tol: 3 }, true) : null;
    }
    if (w === PW_FRAG) {
      const b = g.findBomb(this.id), at = this.visible ? pl : this.last;
      if (b) {
        const dP = at ? dist(b, at) : Infinity;
        // smart bots detonate once the bomb passes its closest point and moves away
        const trigger = (dP < 40 && !b.snipe) || (this.lvl.smart && this.bombMin < 90 && dP > this.bombMin + 10);
        if (dP < this.bombMin) this.bombMin = dP;
        if (trigger && dist(b, me) > 70) return [input(), true];
        return [this.move(g, me, pl, dt), false];
      }
      this.bombMin = Infinity;
      if (!this.visible) return null;
      const tol = this.lvl.smart ? 35 : 15; // shards scatter, passing close is enough
      return this.shoot(g, me, pl, { speed: C.bomb_speed, r: BOMB_R, life: C.bomb_fuse, tol }, false);
    }
    if (w === PW_BLAST) {
      if (!this.visible) return null;
      if (dist(me, pl) < C.blast_tank_r + C.tank_hit_r + 10) return [{ ...this.turnToward(me, Math.atan2(pl.y - me.y, pl.x - me.x)), m: -1 }, false]; // it would be hit too: back off
      return this.shoot(g, me, pl, { speed: C.bullet_speed, r: C.bullet_r, life: C.bullet_life, tol: 0, blast: C.blast_r + C.tank_hit_r - 3 }, false);
    }
    if (!this.last) return null;
    const at = this.visible ? pl : this.last;
    const path = F.findPath(g.M, g.cellOf(me.x, me.y), g.cellOf(at.x, at.y));
    if (w === PW_HOMING) { // the missile finds its way: turn to the first corridor of the path and fire
      const reach = Math.trunc(C.missile_speed * C.missile_life * 0.6 / C.cell_size);
      if (!path.length || path.length > reach) return null;
      let ang = Math.atan2(at.y - me.y, at.x - me.x);
      if (path.length > 1 && !g.lineClear(me.x, me.y, at.x, at.y, MISSILE_R)) {
        const [cx, cy] = g.cellCenter(path[1]);
        ang = Math.atan2(cy - me.y, cx - me.x);
      }
      const inp = this.turnToward(me, ang);
      if (!idle(inp)) return [inp, false];
      return g.barrelClear(me, MISSILE_R) ? [input(), true] : null;
    }
    if (w === PW_MINE) { // drop it when the target is near (for smart bots: around a corner), then move away
      const near = path.length > 0 && path.length <= 5 && !(this.lvl.smart && g.lineClear(me.x, me.y, at.x, at.y, 2))
        && !g.mines.some(m => dist(m, me) < C.cell_size);
      return near ? [this.move(g, me, pl, dt), true] : null;
    }
    return null;
  }

  // ---------------------------------------------------------------- movement
  blockedCells(g) { // cells with known mines; null: none
    const mines = this.knownMines(g);
    if (!mines.length) return null;
    const bl = new Uint8Array(g.M.cols * g.M.rows);
    for (const m of mines) { const [c, r] = g.cellOf(m.x, m.y); bl[r * g.M.cols + c] = 1; }
    return bl;
  }
  move(g, me, pl, dt) { const [x, y] = this.chooseGoal(g, me, pl); return this.navigate(g, me, x, y, dt); }

  /** A nearby power-up if there is one, otherwise the target (or where it was last seen, or searching). */
  chooseGoal(g, me, pl) {
    const cell = g.cellOf(me.x, me.y), blocked = this.blockedCells(g);
    const { job } = this;
    let best = (job && (job.urgent || job.stay) ? 2 : this.lvl.itemRange) + 1, goal = null, plD = 1 << 30;
    if (this.visible) plD = F.findPath(g.M, g.cellOf(pl.x, pl.y), cell).length || plD;
    for (const it of g.items) {
      if ((isWeapon(it.kind) ? me.weapon : me.passive) !== PW_NONE || !g.inView(me, it.x, it.y, this.view)) continue;
      if (it.kind === PW_INVIS && g.flags && g.flags.carries(this.id)) continue;
      const d = F.findPath(g.M, cell, g.cellOf(it.x, it.y), blocked).length;
      if (d && d < best && (d <= 2 || plD > 3)) { best = d; goal = [it.x, it.y]; } // no detours when the target is close
    }
    this.goalIsPlayer = false;
    if (goal) return goal;
    if (job && (job.urgent || job.stay || !this.visible || plD > 3)) { this.goalIsPlayer = job.tank; return [job.x, job.y]; }
    if (this.visible) { this.goalIsPlayer = true; return [pl.x, pl.y]; }
    if (this.last && !this.wander && dist(me, this.last) > C.cell_size * 0.5) return [this.last.x, this.last.y];
    if (g.vision) this.last = null; // looked there: from now on search the maze
    if (!this.wander || (cell[0] === this.wander[0] && cell[1] === this.wander[1]) || (g.vision && this.t > this.wanderUntil)) this.pickWander(g, cell, me);
    return g.cellCenter(this.wander);
  }

  pickWander(g, cell, me) {
    if (g.vision && C.bot_hint && this.t - this.seenT > C.bot_hint) { // goes near the nearest opponent
      const k = g.nearestEnemy(this.id, me.x, me.y), off = () => (this.rng.range(9) - 4) * C.cell_size;
      if (k >= 0) { this.wander = g.cellOf(g.tanks[k].x + off(), g.tanks[k].y + off()); this.wanderUntil = this.t + 12; return; }
    }
    const center = this.last ? g.cellOf(this.last.x, this.last.y) : cell, cols = g.M.cols;
    const d = F.bfs(g.M, center[0], center[1]);
    if (g.vision) { // the place not seen for longest, but rather a near one
      let best = -Infinity;
      for (let k = 0; k < d.length; k++) {
        if (d[k] < 2) continue;
        const v = Math.min(30, this.t - this.looked[k]) - d[k] * 0.6 + this.rng.random() * 4;
        if (v > best) { best = v; this.wander = [k % cols, Math.floor(k / cols)]; }
      }
      this.wanderUntil = this.t + 6; // then choose again: the way there has shown new places
    } else {
      const opts = [];
      d.forEach((v, k) => { if (v >= 2 && v <= 6) opts.push(k); });
      if (opts.length) { const k = opts[this.rng.range(opts.length)]; this.wander = [k % cols, Math.floor(k / cols)]; }
    }
    if (!this.wander) this.wander = cell;
  }

  /** Path-finds to the goal; drives towards the furthest visible point of the path. */
  navigate(g, me, gx, gy, dt) {
    const cell = g.cellOf(me.x, me.y), goal = g.cellOf(gx, gy), same = (p, q) => p && p[0] === q[0] && p[1] === q[1];
    this.pathAge += dt;
    if (!same(this.pathFor, goal) || this.pathAge > 0.3 || !same(this.path[0], cell)) {
      this.path = F.findPath(g.M, cell, goal, this.blockedCells(g));
      if (!this.path.length) this.path = F.findPath(g.M, cell, goal); // only past mines: ignore them
      this.pathFor = goal; this.pathAge = 0;
    }
    let tx = gx, ty = gy;
    const last = this.path.length - 1;
    if (last > 0) {
      [tx, ty] = g.cellCenter(this.path[1]);
      for (let i = Math.min(5, last); i > 0; i--) {
        const [px, py] = i === last ? [gx, gy] : g.cellCenter(this.path[i]);
        if (g.lineClear(me.x, me.y, px, py, C.tank_r + 1.5)) { tx = px; ty = py; break; }
      }
    }
    // do not ram and push the target, stop outside contact distance
    const stop = this.goalIsPlayer && tx === gx && ty === gy ? 2 * C.tank_r + 8 : 3;
    const ang = Math.atan2(ty - me.y, tx - me.x), inp = this.turnToward(me, ang);
    if (hyp(me.x - tx, me.y - ty) >= stop && Math.abs(F.normAngle(ang - me.a)) < 0.6) inp.m = 1;
    return inp;
  }

  unstick(me, inp, dt) {
    if (this.unstickT > 0) { this.unstickT -= dt; return this.unstickIn; }
    if (!inp.m) { this.stuckT = 0; this.sx = me.x; this.sy = me.y; return inp; }
    this.stuckT += dt;
    if (hyp(me.x - this.sx, me.y - this.sy) > 6) { this.stuckT = 0; this.sx = me.x; this.sy = me.y; }
    else if (this.stuckT > 0.7) {
      this.unstickT = 0.35; this.stuckT = 0;
      this.unstickIn = input(-1, this.rng.range(2) === 0 ? -1 : 1);
    }
    return inp;
  }

  // ---------------------------------------------------------------- dodging
  /** Bullets the bot has noticed that could reach it soon. */
  threats(g, me) {
    return g.bullets.filter(b => {
      if (b.dead || !g.canDamage(b.owner, this.id)) return false;
      if (b.owner !== this.id && b.age < this.lvl.dodge) return false; // not noticed yet
      if (b.owner === this.id && !b.armed && b.kind !== K_MISSILE) return false; // has not left its own barrel yet
      return dist(b, me) - hyp(b.vx, b.vy) * 0.7 <= 40;
    });
  }

  /** If the planned move would run into a bullet/laser/mine, picks the safest maneuver instead. */
  safety(g, me, inp, fire, dt) {
    if (this.dodgeT > 0) { this.dodgeT -= dt; return [this.dodgeIn, false]; }
    if (g.shells.length) { const run = this.flee(g, me, inp); if (run) { this.dodgeT = 0.1; this.dodgeIn = run; this.aiming = false; return [run, false]; } }
    const bullets = this.threats(g, me);
    let laserT = 0; // the enemy laser that will fire soonest (if it noticed the aiming)
    g.tanks.forEach((o, k) => {
      if (!o.alive || o.charge <= 0 || !g.isEnemy(this.id, k) || !g.canDamage(k, this.id)) return;
      if (o.passive === PW_INVIS && !this.lvl.smart) return;
      if (o.charge < C.laser_charge - this.lvl.dodge && (laserT === 0 || o.charge < laserT)) { laserT = o.charge; this.laserFrom = k; }
    });
    if (!bullets.length && !laserT && !g.mines.some(m => dist(m, me) < C.tank_r + MINE_R + 20)) return [inp, fire];
    const T = {
      bullets: bullets.map(b => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, missile: b.kind === K_MISSILE, blast: b.kind === K_BLAST && !b.snipe ? C.blast_r : 0, snipe: b.snipe, pierce: b.pierce, inside: b.inside })),
      mines: this.knownMines(g), mineArm: C.mine_arm, hitR: C.tank_hit_r, mineR: MINE_R, tick: TICK_RATE,
      laserStep: laserT > 0 ? Math.trunc(laserT * TICK_RATE) : -1,
      laserHits: (x, y) => g.laserPath(this.laserFrom, { k: this.id, x, y }).hit === this.id,
    };
    const mul = me.passive === PW_SPEED ? C.speed_mul : 1;
    const safe = (c) => F.clearance(g.W, g.moveOf(this.id), me, c.m, c.t, mul, T);
    const base = safe(inp);
    if (base > 3) return [inp, fire];
    let best = null, bestC = base;
    for (const c of DODGE_MOVES) { const v = safe(c); if (v > bestC + 0.5) { best = c; bestC = v; } }
    if (!best) return [inp, fire];
    this.dodgeT = 0.12; this.dodgeIn = best; this.aiming = false;
    return [best, false];
  }
}
