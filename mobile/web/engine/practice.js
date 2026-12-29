// The test area, opened from the settings: a real maze without opponents and rounds, to try the controls, the power-ups,
// the themes and a storm. Targets stand still; targets, power-ups and the player come back.
import { C, SLOTS, PW_COUNT, TANK_COUNT } from './settings.js';
import { hyp } from './physics.js';
import { Game, newTank } from './game.js';

const TARGETS = 4, TARGET_BACK = 2.5, PLAYER_BACK = 1.4, ITEM_BACK = 4;

export class Practice extends Game {
  /** name: of the targets */
  constructor({ name = '', ...rest } = {}) { super(rest); this.targetName = name; this.away = Array(SLOTS).fill(0); this.itemsBack = []; }

  startMatch() {
    this.inMatch = true; this.duel = true;
    for (let k = 0; k < TARGETS; k++) this.bots[this.addSlot(this.targetName, 0)] = null; // stands still
    for (let i = 0; i < SLOTS; i++) this.part[i] = !!this.slots[i];
    this.phase = 'playing';
    this.build();
  }
  build() {
    this.newMaze(); this.spawnTanks(); this.clearRoundObjects();
    this.itemsBack = Array(PW_COUNT).fill(0);
    this.broadcast(this.mazeMsg()); this.sendRoster();
  }
  message(i, m) {
    if (m.t === 'newmaze' && this.inMatch) this.build();
    else if (m.t === 'look' && this.inMatch) { // other theme, same maze
      this.opt.weather = !!m.weather;
      const type = Math.min(TANK_COUNT - 1, Math.max(0, m.tank | 0));
      if (type !== this.slots[i].type) { this.slots[i].type = type; Object.assign(this.tanks[i], { aim: 0, want: false, dug: 0 }); this.sendRoster(); }
      if (m.theme !== this.theme) { this.opt.theme = this.theme = m.theme; this.mazeId++; this.broadcast(this.mazeMsg()); }
    } else if (!this.inMatch) super.message(i, m);
  }

  /** A storm stays as long as it is switched on. */
  updateStorm(dt) { this.storm = Math.max(0, Math.min(1, this.storm + (this.opt.weather ? dt : -dt) / 1.5)); }
  checkRoundEnd() {} // no rounds here
  spawnItem() {}

  /** Center of a random cell away from everything else. */
  freeSpot() {
    const all = [...this.tanks.filter(t => t.alive), ...this.items, ...this.mines];
    let best = null, far = -1;
    for (let k = 0; k < 12; k++) {
      const p = this.cellCenter([this.rng.range(this.M.cols), this.rng.range(this.M.rows)]);
      const d = Math.min(...all.map(o => hyp(o.x - p[0], o.y - p[1])), 3 * C.cell_size);
      if (d > far) { far = d; best = p; }
    }
    return best;
  }
  step(dt) {
    super.step(dt);
    if (this.phase !== 'playing') return;
    for (let i = 0; i < SLOTS; i++) {
      if (!this.part[i] || this.tanks[i].alive) { this.away[i] = 0; continue; }
      this.away[i] += dt;
      if (this.away[i] > (i === 0 ? PLAYER_BACK : TARGET_BACK)) this.tanks[i] = newTank(...this.freeSpot(), this.rng.random() * 2 * Math.PI, true);
    }
    for (let kind = 1; kind < PW_COUNT; kind++) { // always one of every kind
      if (this.items.some(it => it.kind === kind)) { this.itemsBack[kind] = ITEM_BACK; continue; }
      this.itemsBack[kind] -= dt;
      if (this.itemsBack[kind] <= 0) { const [x, y] = this.freeSpot(); this.items.push({ x, y, kind, life: 1e9 }); }
    }
  }
  state() { return { ...super.state(), practice: true }; }
}
