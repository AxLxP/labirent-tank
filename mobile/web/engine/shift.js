// Changing maze (phone version only), an option of the match in every kind of game: after a while everybody freezes, a new
// maze takes the place of the old one, and it goes on when every phone has drawn it. Bullets, mines and power-ups stay.
// Game calls it (game.shift, null when the option is off).
import { C } from './settings.js';
import { circleHitsWall, clamp } from './physics.js';

export const SHIFT_FIXED = 1, SHIFT_RANDOM = 2; // opt.shift; 0: off
const WARN = 3;        // seconds before it a countdown is shown
const MAX_WAIT = 1.5;  // seconds that it waits at most for a phone (which may be in the background)

export class Shift {
  /** kind: SHIFT_FIXED: every `every` seconds; SHIFT_RANDOM: by chance, `every` seconds on average. */
  constructor(g, kind, every) {
    this.g = g; this.kind = kind; this.every = every;
    this.frozen = false; this.drawn = new Set(); this.waited = this.rest = 0;
    this.again();
  }
  again() { this.left = Math.max(WARN + 1, this.kind === SHIFT_RANDOM ? this.every * (0.4 + 1.2 * this.g.rng.random()) : this.every); }

  /** True: everything stands still in this step. */
  step(dt) {
    const g = this.g;
    if (this.frozen) {
      this.waited += dt;
      if (this.waited < MAX_WAIT && g.slots.some((s, i) => s && s.bot < 0 && !this.drawn.has(i))) return true;
      if ((this.rest -= dt) > 0) return true;
      this.frozen = false; g.fireQ.fill(false); this.again(); // nobody fires because he touched the button meanwhile
      return false;
    }
    if (g.phase !== 'playing' || (this.left -= dt) > 0) return false;
    this.frozen = true; this.drawn.clear(); this.waited = 0; this.rest = C.shift_wait;
    g.rebuildMaze(); this.settle();
    g.broadcast({ ...g.mazeMsg(), shift: true });
    return true;
  }
  /** Seconds until the change while the countdown runs, otherwise 0. */
  countdown() { return !this.frozen && this.g.phase === 'playing' && this.left <= WARN ? Math.max(1, Math.ceil(this.left)) : 0; }

  /** Whatever stands in a new wall moves out of it, inside its own cell. */
  settle() {
    const g = this.g;
    for (const t of g.tanks) if (t.alive) this.pushOut(t, C.tank_r);
    g.separateTanks();
    for (const b of g.bullets) { this.pushOut(b, b.r); b.wp = b.prev = b.seen = null; b.inside = false; }
    for (const m of g.mines) this.pushOut(m, 5);
    for (const b of g.bots) if (b) b.newWalls();
    if (g.live) g.live.newWalls();
  }
  pushOut(o, r) {
    const { M, W } = this.g, cs = C.cell_size, [c, q] = this.g.cellOf(o.x, o.y), d = Math.min(C.wall_t / 2 + r + 0.1, cs / 2), k = q * M.cols + c;
    const wall = [c === 0 || M.east[k - 1], c === M.cols - 1 || M.east[k], q === 0 || M.south[k - M.cols], q === M.rows - 1 || M.south[k]]; // left, right, up, down
    const fit = ([l, r1, u, b]) => {
      o.x = clamp(o.x, c * cs + (l ? d : 0), (c + 1) * cs - (r1 ? d : 0)); o.y = clamp(o.y, q * cs + (u ? d : 0), (q + 1) * cs - (b ? d : 0));
    };
    fit(wall);
    if (circleHitsWall(W, o.x, o.y, r)) fit([1, 1, 1, 1]); // the end of a wall in a corner
  }
}
