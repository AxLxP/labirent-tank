// Tunables of the phone version. Same names and default values as labirent_tank/settings.py.
const DEG = Math.PI / 180;
export const TICK_RATE = 60;
export const SLOTS = 32; // most players in a match, bots included
export const FLAG = 4; // opt.mode: 0 free-for-all, 1 teams, 2 and 3 tournament (cup.js), 4 capture the flag (flags.js)
export const AREA = 5, AREA_TEAMS = 6; // holding an area (area.js): everybody for himself, two teams
export const hasTeams = (mode) => mode === 1 || mode === FLAG || mode === AREA_TEAMS;
export const isArea = (mode) => mode === AREA || mode === AREA_TEAMS;
export const MANY = 8; // with more than this the page warns, but it never forbids

export const PW_NONE = 0, PW_LASER = 1, PW_GATLING = 2, PW_FRAG = 3, PW_HOMING = 4, PW_MINE = 5,
  PW_SHIELD = 6, PW_SPEED = 7, PW_INVIS = 8, PW_AIM = 9, PW_BLAST = 10, PW_COUNT = 11; // PW_BLAST (explosive bullets) and K_BLAST: phone version only
/** The weapons that a sniper tank fires in its own way: it aims, and the shot goes through walls and tanks. Missile and mine: as with every tank. */
export const snipes = (p) => p !== PW_HOMING && p !== PW_MINE;
export const isWeapon = (p) => (p >= PW_LASER && p <= PW_MINE) || p === PW_BLAST;
export const K_NORMAL = 0, K_GATLING = 1, K_SHARD = 2, K_BOMB = 3, K_MISSILE = 4, K_BLAST = 5;
export const ITEM_R = 9, GATLING_R = 2, BOMB_R = 5, SHARD_R = 1.8, MISSILE_R = 3.5, MINE_R = 5;

/** The values change with the rules of the match (rules.js): never keep one of them outside of a function. */
export const C = {
  cell_size: 40, wall_t: 5, tank_r: 9.75, tank_hit_r: 9.75 * (9.1 / 9.75), barrel: 9.75 * (14.5 / 9.75), bullet_r: 2.8,
  turn_speed: 195 * DEG, fire_cooldown: 0.2, round_over_time: 3, start_time: 1.2, match_over_time: 3,
  tank_speed: 100, tank_back_ratio: 0.7, tank_back_speed: 100 * 0.7, bullet_speed: 150, bullet_life: 9, max_bullets: 8, max_bounces: 10,
  braid_chance: 0.85,
  item_min_delay: 4, item_max_delay: 8, item_max: 10, item_life: 15,
  power_weights: [0, 2, 3, 3, 1, 2, 3, 3, 2, 2, 2],
  laser_charge: 0.5, laser_max_len: 1400, laser_show: 0.35, laser_turn: 0.15 * DEG, laser_max_bend: 20 * DEG, laser_cone: 40 * DEG,
  gatling_ammo: 20, gatling_time: 3, gatling_rate: 0.07, gatling_speed: 210, gatling_life: 2, gatling_spread: 5 * DEG,
  bomb_speed: 100, bomb_fuse: 3, shard_count: 18, shard_speed: 200, shard_life: 0.9,
  missile_speed: 115, missile_turn: 230 * DEG, missile_turn_nav: 460 * DEG, missile_life: 8, missile_lose_time: 3,
  missile_straight: 0.35, missile_safe: 1.5,
  mine_count: 2, mine_arm: 1.5, mine_hide: 2,
  shield_time: 8, speed_time: 6, speed_mul: 1.6, invis_time: 5, aim_time: 8,
  // phone version only
  blast_count: 5, blast_r: 20, blast_tank_r: 22, blast_chain: 0, // explosive bullets: how many, reach of an explosion at a wall and around a hit tank
  item_scale: 1,                             // bigger maps than BIG get more power-ups
  bot_hint: 15,                              // bots that saw nobody for so long go near an opponent (s); 0: never
  // sniper tank: shares of the normal tank's speed, view and turning speed (while it aims); seconds it aims and loads; its bullet
  sniper_speed: 0.85, sniper_view: 1.3, sniper_turn: 0.15, sniper_aim: 1.25, sniper_reload: 1,
  sniper_bullet: 450, sniper_bullet_r: 1.8, sniper_pierce: 2, sniper_bounces: 1,
  // while it aims: how large the view is, how far it moves in the direction of the barrel (share of the view), seconds to get there and back
  sniper_aim_view: 1.6, sniper_ahead: 0.2, sniper_zoom: 0.4, sniper_zoom_back: 0.5,
  sniper_blast: 3, sniper_burst: 8, sniper_burst_rate: 0.1, // with power-ups: explosive bullets; gatling: bullets after aiming once, seconds between them
  // mortar tank outside of its mode: view and speed as shares of the normal tank's; its shots: seconds between two, how far off at most, speed
  mortar_view: 0.75, mortar_speed: 1, mortar_rate: 1.5, mortar_spread: 12 * DEG, mortar_bullet: 110,
  // in its mode: seconds to set up and to fold up; angle, nearest and furthest cell of the sector; diameter and speed of the target circle;
  // seconds between two shells and that they fly (nearest, furthest target); reach of the explosion; how much larger the view is at least
  mortar_setup: 2, mortar_pack: 1, mortar_angle: 75 * DEG, mortar_min: 3, mortar_max: 12, mortar_circle: 30, mortar_move: 220,
  mortar_reload: 2.5, mortar_fly_min: 1.2, mortar_fly_max: 2, mortar_blast: 20, mortar_sight: 1.5,
  shift_wait: 0.25,                          // changing maze: everybody stands still for so long after every phone has drawn it (s)
  flag_back: 3, flag_safe: 2, flag_lie: 15,  // capture the flag: back after a hit, protected then, a flag on the ground goes home (s)
};

/** What a player (or bot) wants to do: move and turn are -1..1 (share of the full speed), f = fire held.
 *  With a direction d (map angle) instead, the tank finds its own way there (steer.js) and m (0..1) is how fast it
 *  drives; back: it may reverse to a direction behind it. */
export const input = (m = 0, t = 0, f = false, d = null, back = false) => ({ m, t, f, d, back });

// ---- phone version only ----
// Types of tanks. Every player chooses his own (slot.type), unless the match has one for all (opt.tanks: 0 free, otherwise type + 1).
export const TANK_NORMAL = 0, TANK_SNIPER = 1, TANK_MORTAR = 2, TANK_COUNT = 3;
export const tankType = (opt, own) => opt.tanks ? opt.tanks - 1 : own || 0;
export const viewOf = (type) => type === TANK_SNIPER ? C.sniper_view : type === TANK_MORTAR ? C.mortar_view : 1; // how much more than a normal tank it sees; mortar mode: modeView in mortar.js
export const K_SNIPE = 6, SNIPE_LIFE = 4;     // projectile of the sniper tank, seconds it flies at most
export const SNIPER_TIP = 28 / 15;            // end of its barrel (tank radiuses); only for drawing: the bullet starts inside the tank
export const MAPS = [[14, 9], [20, 13], [28, 18], [42, 27], [60, 38], [84, 54]]; // small ... mega (columns, rows)
export const CUSTOM = MAPS.length;        // opt.map: own size (opt.cols, opt.rows), between the smallest and the biggest one
export const mapCells = (opt) => opt.map === CUSTOM ? [opt.cols, opt.rows] : MAPS[opt.map];
export const BIG = 28 * 18;               // more cells than this: see item_scale
// What a player sees at most (world units), and also how far a bot sees.
export const VIEW_W = 14 * C.cell_size, VIEW_H = 7 * C.cell_size;

export const THEME_COUNT = 5, THEME_RANDOM = 5; // looks of the map: plain, desert, snow, grass, night; or another one every round
export const STORM_VIEW = 125; // in a storm players and bots see only this far (world units)

/** Center of the camera that follows (x, y) on a W x H map. It looks past the edge of the map just far enough that
 *  the followed tank is never under the joystick, the buttons or the overview map. k: viewOf its type. */
export function viewCenter(x, y, W, H, vw = VIEW_W, vh = VIEW_H, k = 1) {
  const axis = (v, len, view, m) => len + 2 * m <= view ? len / 2 : Math.min(len + m - view / 2, Math.max(view / 2 - m, v));
  return [axis(x, W, vw, 160 * k), axis(y, H, vh, 25 * k)];
}
/** What a sniper tank at (x, y) that aims in direction a sees: { cx, cy, k }, k times the view vw x vh of a normal tank. */
export function aimView(x, y, a, W, H, vw, vh) {
  const k = Math.max(C.sniper_view, C.sniper_aim_view), w = vw * k, h = vh * k;
  const [cx, cy] = viewCenter(x + Math.cos(a) * C.sniper_ahead * w, y + Math.sin(a) * C.sniper_ahead * h, W, H, w, h, k);
  return { cx, cy, k };
}
// Where the teams start (opt.start): mixed, every team in one group, every team along the left or right border of the map.
export const START_MIXED = 0, START_GROUP = 1, START_BORDER = 2;
