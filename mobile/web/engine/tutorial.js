// The tutorial: short tasks in the real game, one after another. Runs in host.js like a single player match; the texts
// are in i18n.js (tut), the page shows them (hud in app.js). A new feature that players must know belongs in LESSONS.
import { C, SLOTS, THEME_RANDOM, PW_AIM, PW_LASER, PW_MINE, PW_BLAST, PW_NONE, PW_COUNT, TANK_SNIPER, TANK_MORTAR, isWeapon } from './settings.js';
import { hyp, normAngle } from './physics.js';
import { Flags } from './flags.js';
import { Area } from './area.js';
import { SHIFT_FIXED } from './shift.js';
import { Game, newTank } from './game.js';

const row = (c, r0, r1) => Array.from({ length: r1 - r0 + 1 }, (_, i) => [c, r0 + i, 'e']); // a wall east of column c
const cage = (c, r) => [[c, r, 'e'], [c - 1, r, 'e'], [c, r, 's'], [c, r - 1, 's']];

/** The box with the task covers the top of the screen: nothing important in row 0.
 *  size, walls ([column, row, 'e'ast or 's'outh side]), at: start cell, face: start angle (degrees).
 *  marks: places to drive to; targets: tanks that stand still (oneByOne: the next appears when the last is hit).
 *  still: the tank cannot drive, only turn; turn: the task is to point at the targets; aim: aim line always on;
 *  flags: cells of the two bases, the task is to bring the other flag home; area: center cell of an area, the task is to get points;
 *  have: a weapon the tank always carries, so that the one on the ground can only be taken by swapping;
 *  tank: type of the player's tank, whatever he has chosen himself;
 *  then: the walls after the maze has changed, 5 s after the start;
 *  items: [kind, column, row], they come back; free: no task, ends with the button; duel: an easy bot in a real maze. */
export const LESSONS = [
  { id: 'move', theme: 0, size: [10, 5], walls: [...row(4, 0, 2)], at: [1, 2], face: 0, marks: [[3, 3], [7, 3], [7, 1]] },
  { id: 'back', theme: 3, size: [10, 5], walls: [[4, 1, 's'], [5, 1, 's'], [6, 1, 's'], [7, 1, 's'], [4, 2, 's'], [5, 2, 's'], [6, 2, 's'], [7, 2, 's'], [7, 2, 'e']], at: [7, 2], face: 0, marks: [[2, 2]] },
  { id: 'turn', theme: 1, size: [10, 5], walls: [], at: [4, 2], face: -90, targets: [[8, 3], [1, 1]], still: true, turn: true },
  { id: 'fire', theme: 2, size: [10, 5], walls: [[4, 0, 'e'], [4, 4, 'e']], at: [2, 2], face: 0, targets: [[7, 2], [6, 1]], oneByOne: true },
  { id: 'bounce', theme: 0, size: [10, 5], walls: row(4, 1, 4), at: [2, 2], face: -20, targets: [[7, 2]], still: true, aim: true },
  { id: 'laser', theme: 4, size: [10, 5], walls: cage(7, 2), at: [1, 2], face: 0, targets: [[7, 2]], items: [[PW_LASER, 3, 3]] },
  { id: 'swap', theme: 3, size: [10, 5], walls: cage(7, 3), at: [1, 2], face: 0, targets: [[7, 3]], items: [[PW_LASER, 3, 2]], have: PW_MINE },
  { id: 'blast', theme: 0, size: [10, 5], walls: [], at: [1, 2], face: 40, targets: [[7, 1.65], [7, 2.35]], have: PW_BLAST },
  { id: 'sniper', theme: 2, size: [12, 5], walls: [...row(4, 0, 4), ...row(7, 0, 4)], at: [1, 3], face: 0, targets: [[10, 1]], tank: TANK_SNIPER },
  { id: 'mortar', theme: 3, size: [15, 7], walls: [...row(4, 1, 5), ...row(8, 1, 5)], at: [1, 3], face: 0, targets: [[6, 5], [10, 4]], tank: TANK_MORTAR },
  { id: 'powers', theme: 1, size: [13, 7], walls: [...row(3, 2, 4), ...row(8, 2, 4)], at: [6, 5], face: -90, targets: [[1, 3], [6, 1], [11, 3]], free: true,
    items: Array.from({ length: PW_COUNT - 1 }, (_, i) => [i + 1, 2 + i, [6, 1, 5, 1, 3, 1, 5, 1, 6, 1][i]]) },
  { id: 'storm', theme: 2, size: [14, 9], walls: [...row(4, 0, 5), ...row(8, 3, 8)], at: [1, 1], face: 90, targets: [[12, 6]], storm: true },
  { id: 'flag', theme: 3, size: [13, 6], walls: [...row(3, 0, 1), ...row(3, 4, 5), ...row(8, 0, 1), ...row(8, 4, 5), [5, 2, 's'], [6, 2, 's'], [7, 2, 's']], at: [2, 3], face: 0, targets: [[10, 2]], flags: [[1, 3], [11, 3]] },
  { id: 'area', theme: 1, size: [13, 7], walls: [...row(4, 1, 1), ...row(4, 5, 5), ...row(7, 1, 1), ...row(7, 5, 6), [5, 5, 's'], [7, 5, 's']], at: [1, 3], face: 0, targets: [[7, 3]], area: [6, 3] },
  { id: 'shift', theme: 2, size: [10, 5], walls: row(5, 0, 4), then: [...row(2, 1, 4), ...row(6, 0, 3)], at: [1, 2], face: 0, marks: [[8, 2]] },
  { id: 'duel', theme: THEME_RANDOM, duel: true },
];
const DONE_TIME = 1.6, RETRY_TIME = 1.4;

export class Tutorial extends Game {
  /** names: { target, bot } */
  constructor({ names = {}, ...rest } = {}) { super(rest); this.names = names; this.n = -1; this.finished = false; this.retry = false; }
  get lesson() { return LESSONS[this.n]; }

  startMatch() { this.inMatch = true; this.duel = true; this.opt = { ...this.opt, time: 0, target: 0, map: 0 }; this.load(0); }
  message(i, m) {
    if (m.t === 'start' && this.n < 0) this.startMatch();
    else if (m.t === 'skip' && this.n >= 0 && !this.finished) this.next();
  }
  next() { if (this.n + 1 < LESSONS.length) this.load(this.n + 1); else this.finished = true; }

  /** Starts lesson n, or starts it again (after the player was hit). */
  load(n, retry = false) {
    this.n = n; this.retry = retry;
    this.hits = this.reached = 0; this.teamScore = [0, 0]; this.score.fill(0); this.flags = this.area = null; this.doneIn = this.retryIn = this.held = 0;
    const L = this.lesson;
    for (let i = 1; i < SLOTS; i++) { this.slots[i] = null; this.bots[i] = null; this.part[i] = false; this.tanks[i] = newTank(); }
    this.opt.theme = L.theme; this.opt.tanks = 0; this.slots[0].type = L.tank || 0;
    if (L.duel) {
      this.addSlot(this.names.bot, 0); this.part[0] = this.part[1] = true;
      this.newMaze(); this.spawnTanks();
    } else {
      this.theme = L.theme; this.build(L.walls);
      this.part[0] = true; this.tanks[0] = this.place(L.at, L.face * Math.PI / 180);
      (L.targets || []).forEach((cell, k) => {
        const i = this.addSlot(this.names.target, 0);
        this.bots[i] = null; this.part[i] = true; // stands still
        this.tanks[i] = this.place(cell, Math.PI / 2); this.tanks[i].alive = !L.oneByOne || k === 0;
      });
    }
    if (L.flags) this.flags = new Flags(this, L.flags);
    if (L.area) this.area = new Area(this, [L.area]);
    this.opt.shift = L.then ? SHIFT_FIXED : 0; this.opt.shiftTime = 5;
    this.clearRoundObjects(); this.itemsBack = (L.items || []).map(() => 0);
    this.phase = 'playing';
    this.broadcast(this.mazeMsg()); this.sendRoster();
  }
  build(walls) {
    const [cols, rows] = this.lesson.size, M = { cols, rows, east: new Uint8Array(cols * rows), south: new Uint8Array(cols * rows) };
    for (const [c, r, side] of walls) (side === 'e' ? M.east : M.south)[r * cols + c] = 1;
    this.setMaze(M);
  }
  rebuildMaze() { this.build(this.lesson.then); this.shift.every = 1e9; } // only once
  place(cell, angle) { const [x, y] = this.cellCenter(cell); return newTank(x, y, angle, true); }

  setInput(i, m) { super.setInput(i, m); if (this.n >= 0 && this.lesson.still) { this.inputs[i].m = 0; this.inputs[i].d = null; } }
  spawnItem() { if (this.n >= 0 && this.lesson.duel) super.spawnItem(); }
  checkRoundEnd() {} // no rounds here
  scoreHit(i, owner) {
    super.scoreHit(i, owner);
    if (i === 0) { if (!this.doneIn) this.retryIn = RETRY_TIME; return; }
    this.hits++;
    if (this.lesson.oneByOne && this.tanks[i + 1] && this.part[i + 1]) this.tanks[i + 1].alive = true;
  }

  step(dt) {
    super.step(dt);
    if (this.n < 0 || this.finished) return;
    const L = this.lesson, me = this.tanks[0];
    if (this.doneIn > 0) { this.doneIn -= dt; if (this.doneIn <= 0) this.next(); return; }
    if (this.retryIn > 0) { this.retryIn -= dt; if (this.retryIn <= 0) this.load(this.n, true); return; }
    if (L.aim) { me.passive = PW_AIM; me.ptime = C.aim_time; }
    if (L.have && !me.weapon && me.alive) this.applyPower(me, L.have);
    if (L.storm) this.storm = 1;
    (L.items || []).forEach(([kind, c, r], k) => {
      const [x, y] = this.cellCenter([c, r]);
      if (this.items.some(it => it.x === x && it.y === y)) { this.itemsBack[k] = 2.5; return; }
      if (!L.free && (isWeapon(kind) ? me.weapon : me.passive) !== (L.have || PW_NONE)) return; // still has it
      this.itemsBack[k] -= dt;
      if (this.itemsBack[k] <= 0 && hyp(me.x - x, me.y - y) > C.cell_size) this.items.push({ x, y, kind, life: 1e9 });
    });
    if (this.live) { this.live.safe.fill(0); this.live.back.fill(1e9); } // the target does not come back
    if (L.free) { // targets come back
      this.tanks.forEach((t, i) => { if (i && this.part[i] && !t.alive && (t.back = (t.back || 0) + dt) > 2.5) this.tanks[i] = this.place(L.targets[i - 1], Math.PI / 2); });
    } else if (this.done(dt)) this.doneIn = DONE_TIME;
  }
  done(dt) {
    const L = this.lesson, me = this.tanks[0];
    if (L.flags) return this.teamScore[0] > 0;
    if (L.area) return this.score[0] >= 3;
    if (L.marks || L.turn) {
      const [x, y] = this.mark(), there = L.turn ? Math.abs(normAngle(Math.atan2(y - me.y, x - me.x) - me.a)) < 0.07 : hyp(x - me.x, y - me.y) < 15;
      this.held = there ? this.held + dt : 0;
      if (this.held > (L.turn ? 0.35 : 0)) { this.reached++; this.held = 0; }
      return this.reached >= (L.marks || L.targets).length;
    }
    return this.hits >= (L.duel ? 1 : L.targets.length);
  }
  /** Where the arrow points: the next place, or the tank to aim at. */
  mark() {
    const L = this.lesson;
    if (L.flags) { const f = this.flags.list[1]; return f.by === 0 ? this.flags.bases[0] : [f.x, f.y]; }
    const list = L.marks || (L.turn && L.targets); return list && list[this.reached] ? this.cellCenter(list[this.reached]) : null;
  }

  state() {
    const s = super.state();
    if (this.n >= 0) s.tut = { n: this.n, of: LESSONS.length, id: this.lesson.id, mark: this.mark(), got: this.reached + this.hits, ok: this.doneIn > 0, retry: this.retry, hit: this.retryIn > 0, end: this.finished };
    return s;
  }
}
