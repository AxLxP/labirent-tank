// The rules of the game that can be changed in the app: the same tunables as in settings.txt of the PC version, plus a
// few of the phone version. The host's values count for everybody. They travel as { key: value } with only the changed
// ones (options of a room, message `maze`), and applyRules writes them into C, in the worker and on every phone.
import { C } from './settings.js';

const DEG = Math.PI / 180, WEIGHTS = Array.from({ length: 10 }, (_, i) => ['pw' + (i + 1), 0, 10, 1]);
/** Category -> [key, least, most, step, factor from the shown value to the one in C]. Texts: i18n_rules.js. */
export const RULES = {
  tank: [['tank_speed', 40, 250, 5], ['tank_back_ratio', 0.3, 1.5, 0.1], ['turn_speed', 60, 400, 5, DEG], ['tank_r', 6, 14, 0.25], ['fire_cooldown', 0.05, 2, 0.05],
    ['start_time', 0.2, 5, 0.2], ['round_over_time', 1, 10, 0.5]],
  bullet: [['bullet_speed', 50, 400, 10], ['bullet_life', 1, 30, 0.5], ['max_bounces', 0, 30, 1], ['max_bullets', 1, 20, 1], ['bullet_r', 1, 6, 0.2]],
  sniper: [['sniper_speed', 0.3, 1.5, 0.05], ['sniper_view', 1, 2, 0.1], ['sniper_aim_view', 1, 3, 0.1], ['sniper_ahead', 0, 0.35, 0.05], ['sniper_zoom', 0, 2, 0.1], ['sniper_zoom_back', 0, 2, 0.1], ['sniper_blast', 1, 20, 1], ['sniper_burst', 1, 40, 1], ['sniper_burst_rate', 0.05, 0.5, 0.05], ['sniper_aim', 0, 5, 0.25], ['sniper_turn', 0, 1, 0.05], ['sniper_reload', 0, 10, 0.25],
    ['sniper_bullet', 100, 900, 25], ['sniper_bullet_r', 1, 4, 0.2], ['sniper_pierce', 0, 10, 1], ['sniper_bounces', 0, 10, 1]],
  mortar: [['mortar_speed', 0.3, 1.5, 0.05], ['mortar_view', 0.5, 2, 0.05], ['mortar_rate', 0.1, 5, 0.1], ['mortar_spread', 0, 45, 1, DEG], ['mortar_bullet', 50, 400, 10],
    ['mortar_setup', 0, 10, 0.25], ['mortar_pack', 0, 10, 0.25], ['mortar_reload', 0, 15, 0.25], ['mortar_min', 0, 10, 0.5], ['mortar_max', 2, 30, 1], ['mortar_angle', 15, 180, 5, DEG], ['mortar_sight', 0.75, 3, 0.05],
    ['mortar_circle', 0, 160, 5], ['mortar_move', 50, 600, 10], ['mortar_fly_min', 0.2, 5, 0.1], ['mortar_fly_max', 0.2, 8, 0.1], ['mortar_blast', 5, 80, 1]],
  maze: [['braid_chance', 0, 1, 0.05], ['cell_size', 30, 80, 5], ['wall_t', 2, 12, 1], ['shift_wait', 0, 5, 0.25]],
  items: [['item_min_delay', 0.5, 60, 0.5], ['item_max_delay', 0.5, 60, 0.5], ['item_max', 0, 60, 1], ['item_life', 5, 120, 5], ['item_scale', 0, 1, 1]],
  weights: WEIGHTS,
  laser: [['laser_charge', 0.1, 3, 0.1], ['laser_max_len', 200, 5000, 100], ['laser_turn', 0, 2, 0.05, DEG], ['laser_max_bend', 0, 180, 5, DEG], ['laser_cone', 0, 180, 5, DEG], ['laser_show', 0.05, 2, 0.05]],
  gatling: [['gatling_ammo', 5, 200, 5], ['gatling_time', 0.5, 20, 0.5], ['gatling_rate', 0.03, 0.5, 0.01], ['gatling_speed', 50, 400, 10], ['gatling_life', 0.5, 10, 0.5], ['gatling_spread', 0, 45, 1, DEG]],
  bomb: [['bomb_speed', 40, 300, 10], ['bomb_fuse', 0.5, 10, 0.5], ['shard_count', 4, 60, 2], ['shard_speed', 50, 400, 10], ['shard_life', 0.1, 3, 0.1]],
  missile: [['missile_speed', 50, 300, 5], ['missile_life', 2, 40, 1], ['missile_turn', 50, 800, 10, DEG], ['missile_turn_nav', 100, 1200, 20, DEG], ['missile_lose_time', 0, 20, 0.5], ['missile_straight', 0, 2, 0.05], ['missile_safe', 0, 10, 0.5]],
  mine: [['mine_count', 1, 10, 1], ['mine_arm', 0, 10, 0.5], ['mine_hide', 0, 30, 0.5]],
  blast: [['blast_count', 1, 30, 1], ['blast_r', 5, 60, 1], ['blast_tank_r', 5, 80, 1], ['blast_chain', 0, 1, 1]],
  passive: [['shield_time', 1, 60, 1], ['speed_time', 1, 60, 1], ['speed_mul', 1.1, 3, 0.1], ['invis_time', 1, 60, 1], ['aim_time', 1, 60, 1]],
  bots: [['bot_hint', 0, 60, 5]],
  flag: [['flag_back', 1, 15, 1], ['flag_safe', 0, 10, 1], ['flag_lie', 5, 60, 5]],
};
const round = (v) => Math.round(v * 1000) / 1000;
const BY_KEY = {};
for (const list of Object.values(RULES)) for (const [key, min, max, step, scale = 1] of list) {
  const weight = key.startsWith('pw') ? +key.slice(2) : 0;
  BY_KEY[key] = { min, max, step, scale, weight, normal: round((weight ? C.power_weights[weight] : C[key]) / scale) };
}
/** { min, max, step, normal: the default } */
export const ruleOf = (key) => BY_KEY[key];

/** Only what differs from the defaults, inside the limits. Anything else is left out. */
export function cleanRules(values) {
  const out = {};
  for (const key in BY_KEY) {
    const { min, max, normal } = BY_KEY[key], v = values && values[key];
    if (typeof v === 'number' && Number.isFinite(v)) { const w = round(Math.min(max, Math.max(min, v))); if (w !== normal) out[key] = w; }
  }
  return out;
}

export function applyRules(values) {
  const v = cleanRules(values), get = (key) => (key in v ? v[key] : BY_KEY[key].normal);
  for (const key in BY_KEY) {
    const { scale, weight } = BY_KEY[key];
    if (weight) C.power_weights[weight] = get(key); else C[key] = get(key) * scale;
  }
  C.tank_r = Math.min(C.tank_r, (C.cell_size - C.wall_t - 4.5) / 2); // it has to fit into the corridors
  C.tank_back_speed = C.tank_speed * C.tank_back_ratio;
  C.tank_hit_r = C.tank_r * (9.1 / 9.75); C.barrel = C.tank_r * (14.5 / 9.75);
  C.item_max_delay = Math.max(C.item_min_delay, C.item_max_delay);
}
