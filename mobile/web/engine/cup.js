// Tournament (phone version only): knockout for 4, 8, 16 or 32 tanks, one against one or teams of two. Cup is the normal game
// with its lobby; when a tournament starts it makes a CupMatch (a small Game of its own, with its own maze) for every
// match of the stage and steps them all. Everybody keeps the slot number from the lobby, also inside a match.
import { SLOTS, C, TANK_COUNT } from './settings.js';
import { Game } from './game.js';
import { Bot, BOT_LEVELS } from './bot.js';

export const CUP1 = 2, CUP2 = 3; // opt.mode: one against one, teams of two
export const isCup = (mode) => mode === CUP1 || mode === CUP2;
export const cupSize = (n) => n <= 4 ? 4 : n <= 8 ? 8 : n <= 16 ? 16 : 32;
export const matchTime = (wins) => 60 + 60 * wins; // seconds of play; then whoever leads goes through
const GOLDEN = 45;       // a tie after that: the next hit wins; still nothing after GOLDEN seconds: a lot decides
const DRAW_TIME = 9, BREAK_TIME = 7, SHOW_RESULT = 2; // the last round's end takes 1 s before that
const FAST_MS = 9;       // fast forward: computing time per step
const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(+v) || 0));

export class CupMatch extends Game {
  /** sides: two lists of slots. */
  constructor(cup, id, sides, random) {
    super({ broadcast: (m) => cup.toViewers(this, m), random });
    this.id = id; this.sides = sides; this.host = cup.host;
    this.opt = { ...cup.opt, mode: sides[0].length > 1 ? 1 : 0, pick: 0, time: 0, target: cup.opt.wins };
    this.mazeId = (id + 1) * 1000; // different in every match: the phones compare it
    this.clock = matchTime(cup.opt.wins); this.golden = this.lot = false; this.winner = -1; this.shown = 0; this.gone = false;
    sides.forEach((slots, side) => slots.forEach(i => {
      const s = cup.slots[i];
      this.slots[i] = { ...s, team: side, kills: 0, deaths: 0 };
      this.bots[i] = s.bot >= 0 ? new Bot(i, s.bot, this.rng) : null;
    }));
    this.assignColors();
    this.inMatch = true;
    this.newRound();
  }
  assignColors() { if (this.opt.mode === 1) super.assignColors(); } // one against one: the colors from the lobby
  points(side) { return this.opt.mode === 1 ? this.teamScore[side] : this.score[this.sides[side][0]]; }
  has(slot) { return !!this.slots[slot]; }

  endRound(...how) {
    super.endRound(...how);
    if (this.golden && this.points(0) !== this.points(1)) this.matchOver = true;
  }
  matchStep(dt) {
    if (this.phase === 'matchover') return true;
    if (this.phase === 'playing' && (this.clock -= dt) <= 0) {
      if (this.golden || this.points(0) !== this.points(1)) {
        this.lot = this.points(0) === this.points(1);
        this.matchOver = true; this.endRound(-1, -1, true);
      } else { this.golden = true; this.clock = GOLDEN; }
    }
    const skip = super.matchStep(dt);
    if (this.phase === 'matchover') this.winner = this.lot ? this.rng.range(2) : this.points(0) > this.points(1) ? 0 : 1;
    return skip;
  }
  state() { return { ...super.state(), rt: Math.max(0, Math.ceil(this.clock)), cup: { m: this.id, g: this.golden, w: this.winner, lot: this.lot } }; }
}

export class Cup extends Game {
  /** sendMany(slots, message, droppable): sends to these players only. */
  constructor({ sendMany = () => {}, random, ...rest } = {}) {
    super({ random, ...rest });
    this.sendMany = sendMany; this.random = random; this.cup = null; this.steps = 0;
    this.opt = { ...this.opt, wins: 3, level: 1, fillTank: 0 };
  }
  humans() { return this.slots.map((s, i) => s && s.bot < 0 ? i : -1).filter(i => i >= 0); }

  // ---------------------------------------------------------------- lobby
  cannotStart() { return isCup(this.opt.mode) ? '' : super.cannotStart(); } // bots fill up
  roster() { const r = super.roster(); for (const p of r.players) p.ct = this.slots[p.s].ct || 0; return r; }
  message(i, m) {
    const c = this.cup, host = i === this.host;
    if (m.t === 'watch') { if (c && c.phase === 'play') this.watchNext(i); }
    else if (m.t === 'fast') { if (host && c && this.canFast()) { c.fast = true; this.sendCup(); } }
    else if (m.t === 'next') { if (host && c && (c.phase === 'draw' || c.phase === 'break')) c.left = 0; }
    else if (m.t === 'cupteam') { // the host puts teams of two together; 0: by lot
      const s = this.slots[m.s], v = int(m.v, 0, SLOTS / 2);
      if (!host || c || !s || (v && this.slots.filter(q => q && q !== s && q.ct === v).length > 1)) return;
      s.ct = v; this.sendRoster();
    } else if (m.t === 'cuplots') { if (host && !c) { for (const s of this.slots) if (s) s.ct = 0; this.sendRoster(); } }
    else {
      super.message(i, m);
      if (m.t === 'settings' && host && this.phase === 'lobby') {
        const o = m.v || {};
        if ('wins' in o) this.opt.wins = int(o.wins, 1, 5);
        if ('level' in o) this.opt.level = int(o.level, 0, BOT_LEVELS.length - 1);
        if ('fillTank' in o) this.opt.fillTank = int(o.fillTank, 0, TANK_COUNT); // type of the bots that fill up; TANK_COUNT: mixed
        this.sendRoster();
      }
    }
  }
  startMatch() { if (isCup(this.opt.mode)) this.startCup(); else super.startMatch(); }
  toLobby() {
    if (this.cup) {
      this.cup = null; this.inMatch = false; this.phase = 'lobby';
      this.slots.forEach((s, i) => { if (s && s.temp) super.leave(i); }); // bots that filled up or took over
    }
    super.toLobby();
  }
  /** Who leaves during a tournament is replaced by a bot. */
  leave(i) {
    const c = this.cup, s = this.slots[i];
    if (!c || !s) { super.leave(i); return; }
    c.view.delete(i);
    if (!c.ents.some(e => e.slots.includes(i))) { super.leave(i); return; }
    s.bot = this.opt.level; s.temp = true;
    for (const m of c.live) if (m.has(i)) { m.slots[i].bot = s.bot; m.bots[i] = new Bot(i, s.bot, m.rng); m.inputs[i].f = false; m.sendRoster(); }
    this.sendCup();
  }
  setInput(i, m) { const g = this.cup ? this.matchOf(i) : null; if (g) g.setInput(i, m); else if (!this.cup) super.setInput(i, m); }
  fire(i) { const g = this.cup ? this.matchOf(i) : null; if (g) g.fire(i); else if (!this.cup) super.fire(i); }
  toggleMode(i) { const g = this.cup ? this.matchOf(i) : null; if (g) g.toggleMode(i); else if (!this.cup) super.toggleMode(i); }
  swap(i, kind) { const g = this.cup ? this.matchOf(i) : null; if (g) g.swap(i, kind); else if (!this.cup) super.swap(i, kind); }
  drawn(i, id) { const g = this.cup ? this.matchOf(i) : null; if (g) g.drawn(i, id); else if (!this.cup) super.drawn(i, id); }
  matchOf(i) { return this.cup.live.find(m => m.has(i) && !m.gone); }

  // ---------------------------------------------------------------- the draw
  startCup() {
    const two = this.opt.mode === CUP2, size = cupSize(this.count());
    for (let k = 0; this.count() < size; k++) this.slots[this.addSlot('', this.opt.level, this.opt.fillTank === TANK_COUNT ? k % TANK_COUNT : this.opt.fillTank)].temp = true;
    this.assignColors();
    const all = this.slots.map((s, i) => s ? i : -1).filter(i => i >= 0);
    this.rng.shuffle(all);
    let ents = all.map(i => ({ slots: [i], no: 0 }));
    if (two) {
      ents = Array.from({ length: size / 2 }, (_, k) => ({ slots: all.filter(i => this.slots[i].ct === k + 1), no: k + 1 }));
      for (const i of all) if (!ents.some(e => e.slots.includes(i))) ents.find(e => e.slots.length < 2).slots.push(i);
      this.rng.shuffle(ents);
    }
    // people are put into different parts of the tree, so that they meet as late as possible
    const human = (e) => e.slots.some(i => this.slots[i].bot < 0), n = ents.length, bits = Math.log2(n);
    ents = [...ents.filter(human), ...ents.filter(e => !human(e))];
    let tree = Array(n);
    ents.forEach((e, k) => { let p = 0; for (let b = 0; b < bits; b++) if (k >> b & 1) p |= n >> (b + 1); tree[p] = e; });
    for (let w = 1; w < n; w *= 2) for (let p = 0; p < n; p += 2 * w) if (this.rng.range(2)) tree = [...tree.slice(0, p), ...tree.slice(p + w, p + 2 * w), ...tree.slice(p, p + w), ...tree.slice(p + 2 * w)];
    // all matches; st: stage (0 first), k: place in the stage, third: match for the 3rd place; a, b, w: entrants (-1: not known yet)
    const ms = [], legs = [];
    for (let st = 0; st < bits; st++) {
      const leg = [];
      for (let k = 0; k < n >> (st + 1); k++) { leg.push(ms.length); ms.push({ id: ms.length, st, k, third: false, a: st ? -1 : 2 * k, b: st ? -1 : 2 * k + 1, sa: 0, sb: 0, w: -1, on: false, lot: false }); }
      if (st === bits - 1 && bits > 1) { legs.push([ms.length]); ms.push({ ...ms[ms.length - 1], id: ms.length, third: true }); }
      legs.push(leg);
    }
    this.cup = { ents: tree, ms, legs, leg: -1, live: [], phase: 'draw', left: DRAW_TIME, fast: false, view: new Map(), key: '', stat: {} };
    this.phase = 'cup'; this.inMatch = true;
    this.sendRoster(); this.sendCup();
  }
  nextLeg() {
    const c = this.cup;
    c.leg++; c.phase = 'play';
    c.live = c.legs[c.leg].map(id => {
      const m = c.ms[id]; m.on = true;
      return new CupMatch(this, id, [c.ents[m.a].slots, c.ents[m.b].slots], this.random);
    });
    if (!this.canFast()) c.fast = false;
    this.sendCup(); this.assignViews();
  }

  // ---------------------------------------------------------------- running
  playing(m) { return m.winner < 0 && m.sides.flat().some(i => this.slots[i].bot < 0); }
  /** Nobody is waiting for his own match to end: the rest may run faster. */
  canFast() { const c = this.cup; return c.phase === 'play' && !c.live.some(m => this.playing(m)); }

  step(dt) {
    const c = this.cup;
    if (!c) { super.step(dt); return; }
    if (c.phase === 'draw' || c.phase === 'break') { c.left -= dt; if (c.left <= 0) this.nextLeg(); return; }
    if (c.phase !== 'play') return;
    const start = performance.now();
    do this.stepMatches(c.fast ? 1 / 60 : dt); while (c.fast && c.phase === 'play' && performance.now() - start < FAST_MS);
  }
  stepMatches(dt) {
    const c = this.cup, run = c.live.filter(m => m.winner < 0), turns = Math.ceil(run.length / 2);
    this.steps++;
    run.forEach((m, k) => { m.plansPerTick = (this.steps + k) % turns === 0 ? 1 : 0; }); // at most two bots plan a shot in one step
    for (const m of c.live) {
      if (m.winner < 0) {
        m.step(dt);
        const e = c.ms[m.id]; e.sa = m.points(0); e.sb = m.points(1);
        if (m.winner >= 0) this.finish(m, e);
      } else if (!m.gone && ((m.shown += dt) > SHOW_RESULT || c.fast)) m.gone = true;
    }
    if (c.live.every(m => m.gone)) this.legOver(); else this.assignViews();
    const key = c.phase + c.ms.map(e => e.sa + ':' + e.sb + ':' + e.w).join();
    if (key !== c.key) { c.key = key; this.sendCup(); }
  }
  finish(m, e) {
    const c = this.cup, [w, l] = m.winner === 0 ? [e.a, e.b] : [e.b, e.a];
    e.w = w; e.on = false; e.lot = m.lot;
    m.slots.forEach((s, i) => { if (s) { const [k, d] = c.stat[i] || [0, 0]; c.stat[i] = [k + s.kills, d + s.deaths]; } });
    const put = (x, ent) => { x[e.k % 2 ? 'b' : 'a'] = ent; };
    const up = c.ms.find(x => !x.third && x.st === e.st + 1 && x.k === e.k >> 1);
    if (up && !e.third) {
      put(up, w);
      const third = c.ms.find(x => x.third && x.st === e.st + 1);
      if (third) put(third, l);
    }
  }
  legOver() {
    const c = this.cup;
    c.live = []; c.view.clear();
    if (c.leg + 1 < c.legs.length) {
      const human = c.legs[c.leg + 1].some(id => [c.ms[id].a, c.ms[id].b].some(e => c.ents[e].slots.some(i => this.slots[i].bot < 0)));
      c.phase = 'break'; c.left = c.fast && !human ? 0 : BREAK_TIME;
    } else c.phase = 'end';
  }
  /** Final ranking: [first place, last place, entrant]; who went out in the same stage shares the places. */
  ranking() {
    const { ms } = this.cup, last = Math.max(...ms.map(m => m.st)), out = [], lose = (m) => m.w === m.a ? m.b : m.a;
    const final = ms.find(m => m.st === last && !m.third), third = ms.find(m => m.third);
    out.push([1, 1, final.w], [2, 2, lose(final)]);
    if (third) out.push([3, 3, third.w], [4, 4, lose(third)]);
    for (let st = last - 2; st >= 0; st--) {
      const gone = ms.filter(m => m.st === st), from = gone.length + 1;
      for (const m of gone) out.push([from, 2 * gone.length, lose(m)]);
    }
    return out;
  }

  // ---------------------------------------------------------------- messages: everybody gets only the match he sees
  toViewers(match, m, droppable = false) { const c = this.cup, to = c ? [...c.view].filter(([, v]) => v === match).map(([i]) => i) : []; if (to.length) this.sendMany(to, m, droppable); }
  setView(i, m) { this.cup.view.set(i, m); this.sendMany([i], m.roster()); this.sendMany([i], m.mazeMsg()); }
  assignViews() {
    const c = this.cup;
    for (const i of this.humans()) {
      const now = c.view.get(i), own = this.matchOf(i);
      const m = own || (now && !now.gone ? now : c.live.find(x => this.playing(x)) || c.live.find(x => !x.gone));
      if (m && m !== now) this.setView(i, m);
    }
  }
  watchNext(i) {
    const c = this.cup, list = c.live.filter(m => !m.gone);
    if (!this.matchOf(i) && list.length > 1) this.setView(i, list[(list.indexOf(c.view.get(i)) + 1) % list.length]);
  }
  /** Sends every player the state of the match he sees; st: server time. */
  sendStates(st) {
    const c = this.cup;
    if (c.phase !== 'play') return;
    const run = c.live.filter(m => !m.gone).length, f = !c.fast && this.canFast();
    for (const m of new Set(c.view.values())) { const s = m.state(); s.st = st; s.cup.run = run; s.cup.f = f; this.toViewers(m, s, true); }
  }
  cupMsg() {
    const c = this.cup;
    return { t: 'cup', phase: c.phase, left: Math.max(0, Math.round(c.left)), leg: c.legs[Math.max(0, c.phase === 'break' ? c.leg + 1 : c.leg)], fast: c.fast, wins: this.opt.wins, two: this.opt.mode === CUP2, ms: c.ms,
      ents: c.ents.map(e => ({ s: e.slots, no: e.no, n: e.slots.map(i => this.slots[i].name), c: e.slots.map(i => this.slots[i].color), bot: e.slots.map(i => this.slots[i].bot) })),
      rank: c.phase === 'end' ? this.ranking() : null, stat: c.stat }; // stat: slot -> [hits, times hit]
  }
  sendCup() { if (this.cup) this.sendMany(this.humans(), this.cupMsg()); }
  /** For somebody who joins while a tournament runs: watches. */
  welcome(i) { if (!this.cup) return; this.sendMany([i], this.cupMsg()); if (this.cup.phase === 'play') this.assignViews(); }
}
