// What happened between two game states, for sounds and effects. Found on every phone by comparing the states,
// so nothing extra is sent over the network.
import { K_SHARD, K_MISSILE, SNIPER_TIP, C } from './engine/settings.js';

/** List of { what, x, y, ... }: shot (owner, bullet, angle), bounce (owner), laser (owner), mine (owner), shell (owner: a mortar
 *  fired it), fall (it comes down in a moment), mode (owner; on: a mortar begins to set up or to fold up), phase (phase). */
export function changes(a, b, sniper = () => false) { // sniper(i): is tank i one
  const out = [], old = new Map(a.bullets.map(p => [p[6], p]));
  for (const [x, y, owner, kind, angle, , id] of b.bullets) {
    const p = old.get(id);
    if (!p) {
      const t = b.tanks[owner], tip = kind !== K_MISSILE && sniper(owner) ? SNIPER_TIP * C.tank_r : C.barrel;
      if (kind !== K_SHARD) out.push({ what: 'shot', x: t[0] + Math.cos(t[2]) * tip, y: t[1] + Math.sin(t[2]) * tip, owner, bullet: kind, angle: t[2] });
    } else if (kind !== K_MISSILE && p[4] !== angle) out.push({ what: 'bounce', x, y, owner });
  }
  const beams = new Set(a.beams.map(l => l[0]));
  for (const [owner, , pts] of b.beams) if (!beams.has(owner)) out.push({ what: 'laser', x: pts[0], y: pts[1], owner });
  const shells = new Map(a.shells.map(s => [s[4], s]));
  for (const [x, y, k, owner, id, x0, y0] of b.shells) {
    const p = shells.get(id);
    if (!p) out.push({ what: 'shell', x: x0, y: y0, owner });
    else if (k >= 0.7 && p[2] < 0.7) out.push({ what: 'fall', x, y, owner });
  }
  b.tanks.forEach((t, i) => { const p = a.tanks[i]; if (t.length > 12 && p && p.length > 12 && t[3] && p[3] && t[12] !== p[12]) out.push({ what: 'mode', x: t[0], y: t[1], owner: i, on: t[12] }); });
  const mines = new Set(a.mines.map(m => m[0] + ',' + m[1]));
  for (const [x, y, owner] of b.mines) if (!mines.has(x + ',' + y)) out.push({ what: 'mine', x, y, owner });
  if (a.phase !== b.phase) out.push({ what: 'phase', phase: b.phase, x: 0, y: 0 });
  return out;
}
