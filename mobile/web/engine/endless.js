// What the modes without rounds have in common (flags.js, area.js): who is hit comes back after a moment and is protected
// then. Game calls the methods (game.live). Each mode has its own spawn(i), step(dt), state() and job(bot, tank).
import { C } from './settings.js';

export const MINE_LIFE = 60;  // seconds: no new round clears them away
export const GOLDEN = 120;    // a tie when the time is up: the next point wins; none in that time: a draw

export class Endless {
  constructor(g, time) {
    this.g = g; this.clock = time; this.golden = false;
    this.back = g.slots.map(() => 0); this.safe = g.slots.map(() => 0); // seconds until a hit tank is back / of protection
  }
  team(i) { return this.g.slots[i].team; }
  drop() {} // tank i was hit or its player left
  /** Puts tank i on cell k (number of the cell), protected. */
  putAt(i, k) {
    const g = this.g;
    g.placeTank(i, [k % g.M.cols, Math.floor(k / g.M.cols)]);
    this.back[i] = 0; this.safe[i] = C.flag_safe;
    if (g.bots[i]) g.bots[i].reset();
  }
  /** Hit tanks come back; who joined during the match plays at once. */
  comeBack(dt) {
    const g = this.g;
    g.slots.forEach((s, i) => {
      if (!s) return;
      if (!g.part[i]) { g.part[i] = true; this.spawn(i); g.sendRoster(); return; }
      if (this.safe[i] > 0) this.safe[i] -= dt;
      if (!g.tanks[i].alive && (this.back[i] -= dt) <= 0) this.spawn(i);
    });
  }
  /** The match time. tie: nobody is ahead. */
  tick(dt, tie) {
    if (this.g.phase !== 'playing' || (this.clock -= dt) > 0) return;
    if (this.golden || !tie) this.g.endMatch();
    else { this.golden = true; this.clock = GOLDEN; }
  }
  common() {
    const some = (a) => a.map((v, i) => [i, Math.ceil(v)]).filter(([i, v]) => v > 0 && this.g.slots[i]);
    return { g: this.golden, back: some(this.back), safe: some(this.safe).map(([i]) => i) };
  }
}
