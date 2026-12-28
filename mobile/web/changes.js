// What happened between two game states, for sounds and effects. Found on every phone by comparing the states,
// so nothing extra is sent over the network.
import { K_SHARD, K_MISSILE, K_SNIPE, SNIPER_TIP, C } from './engine/settings.js';

/** List of { what, x, y, ... }: shot (owner, bullet, angle), bounce (owner), laser (owner), mine (owner), phase (phase). */
export function changes(a, b) {
  const out = [], old = new Map(a.bullets.map(p => [p[6], p]));
  for (const [x, y, owner, kind, angle, , id] of b.bullets) {
    const p = old.get(id);
    if (!p) {
      const t = b.tanks[owner], tip = kind === K_SNIPE ? SNIPER_TIP * C.tank_r : C.barrel;
      if (kind !== K_SHARD) out.push({ what: 'shot', x: t[0] + Math.cos(t[2]) * tip, y: t[1] + Math.sin(t[2]) * tip, owner, bullet: kind, angle: t[2] });
    } else if (kind !== K_MISSILE && p[4] !== angle) out.push({ what: 'bounce', x, y, owner });
  }
  const beams = new Set(a.beams.map(l => l[0]));
  for (const [owner, , pts] of b.beams) if (!beams.has(owner)) out.push({ what: 'laser', x: pts[0], y: pts[1], owner });
  const mines = new Set(a.mines.map(m => m[0] + ',' + m[1]));
  for (const [x, y, owner] of b.mines) if (!mines.has(x + ',' + y)) out.push({ what: 'mine', x, y, owner });
  if (a.phase !== b.phase) out.push({ what: 'phase', phase: b.phase, x: 0, y: 0 });
  return out;
}
