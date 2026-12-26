"""Labirent Tank tests.

Run:  python tests.py          (all)
      python tests.py bot      (only tests with "bot" in their name)
"""
import math
import sys
import time

from labirent_tank.settings import C, TICK_RATE, MISSILE_R, PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, \
    PW_SHIELD, PW_SPEED, PW_INVIS, PW_AIM, PW_COUNT
from labirent_tank import maze as LU
from labirent_tank.game import (Game, Tank, Bullet, Item, Input, K_GATLING, K_SHARD, K_MISSILE, PHASE_PLAYING,
                           PHASE_ROUNDOVER)
from labirent_tank.bot import Bot, BOT_LEVELS, dist
from labirent_tank.party import PartyGame, PARTY_SLOTS, PHASE_LOBBY, PHASE_MATCHOVER, MATCH_OVER_TIME

DT = 1.0 / TICK_RATE
CS = C.cell_size


# ---------------------------------------------------------------- helpers
def open_room(g, cols, rows, extra=()):
    """An open cols x rows room without inner walls (+ optional extra walls)."""
    z = [[False] * cols for _ in range(rows)]
    walls = LU.build_walls(z, z, cols, rows, CS, C.wall_t) + list(extra)
    g.set_maze(cols, rows, z, z, 0, walls)


def power_setup(cols):
    g = Game()
    open_room(g, cols, 1)
    g.tanks[0] = Tank(CS / 2, CS / 2, 0, True)
    g.tanks[1] = Tank((cols - 0.5) * CS, CS / 2, math.pi, True)
    g.phase = PHASE_PLAYING
    g.item_timer = 1e9
    return g


def run(g, sec):
    for _ in range(int(sec * 60)):
        if g.phase != PHASE_PLAYING:
            break
        g.step(DT)


def step_n(g, sec, stop=None):
    for _ in range(int(sec * TICK_RATE)):
        g.step(DT)
        if stop and stop():
            return


def single_game(level):
    g = Game()
    g.set_single_bot(level)
    return g


def bullet(x, y, vx, vy, life, r, owner=0, kind=0):
    return Bullet(x, y, vx, vy, life, r, owner, kind)


def new_missile(g, x, y, ang):
    b = Bullet(x, y, math.cos(ang) * C.missile_speed, math.sin(ang) * C.missile_speed, C.missile_life, MISSILE_R, 0,
               K_MISSILE)
    b.locked, b.target, b.age = True, 1, 1.0
    g.bullets.append(b)
    return b


def find_missile(g):
    return next((b for b in g.bullets if b.kind == K_MISSILE), None)


class FakeClient:
    def __init__(self):
        self.n = 0

    def send(self, msg, important=True):
        self.n += 1


def party_with_bots(team_mode, n_bots, level):
    g = PartyGame()
    host = FakeClient()
    hs = g.party_join(host, True)
    g.party_message(hs, host, {"t": "settings", "mode": 1 if team_mode else 0, "pick": 1, "time": 0, "target": 5})
    for _ in range(n_bots):
        g.party_message(hs, host, {"t": "addbot", "v": level})
    return g, host, hs


# ---------------------------------------------------------------- game
def test_maze_and_spawn():
    g = Game()
    for algo in range(LU.ALGO_COUNT):
        for _ in range(100):
            cols = C.min_cols + g.rng.randrange(C.max_cols - C.min_cols + 1)
            rows = int(round(cols * 0.6)) + g.rng.randrange(3) - 1
            g.generate_maze(cols, rows, algo)
            g.spawn_tanks()
            d = g.bfs((0, 0))
            assert (d >= 0).all(), "%s: unreachable cell" % LU.ALGO_NAMES[algo]
            a, b = g.tanks[0], g.tanks[1]
            assert (a.x, a.y) != (b.x, b.y), "tanks spawned on the same spot"
            for t in g.tanks:
                assert not g.circle_hits_wall(t.x, t.y, C.tank_r), "tank spawned inside a wall"


def test_shoot_opponent():
    g = power_setup(6)
    g.fire_q[0] = True
    run(g, 5)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 0 and g.score[0] == 1 and not g.tanks[1].alive


def test_bounce_self_hit():
    g = power_setup(6)
    g.tanks[0] = Tank(4.5 * CS, CS / 2, 0, True)
    g.tanks[1] = Tank(CS / 2, CS / 2, 0, True)
    g.fire_q[0] = True
    run(g, 5)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 1 and g.self_hit


def test_tank_blocked_by_wall():
    g = power_setup(3)
    g.tanks[1].alive = False
    g.inputs[0] = Input(u=True)
    for _ in range(600):
        g.step(DT)
    max_x = 3 * CS - C.wall_t / 2 - C.tank_r
    assert g.tanks[0].x <= max_x + 0.01, "tank duvara girdi: %.2f" % g.tanks[0].x


def test_new_round_after_hit():
    g = Game()
    mid = g.maze_id
    g.phase = PHASE_PLAYING
    g.tank_hit(1, 0)
    for _ in range(60 * 4):
        g.step(DT)
    assert g.maze_id != mid and g.tanks[0].alive and g.tanks[1].alive, "no new round started"


def test_bounce_limit():
    g = power_setup(6)
    g.tanks[0].alive = g.tanks[1].alive = False
    g.bullets = [bullet(3 * CS, CS / 2, 0, C.bullet_speed, 100, C.bullet_r)]
    max_seen = 0
    for _ in range(60 * 30):
        if not g.bullets:
            break
        g.step(DT)
        if g.bullets and g.bullets[0].bounces > max_seen:
            max_seen = g.bullets[0].bounces
    assert not g.bullets and max_seen == C.max_bounces, (max_seen, len(g.bullets))


def test_corner_bounce_counts_once():
    g = power_setup(3)
    g.phase, g.timer = PHASE_ROUNDOVER, 100
    v = C.bullet_speed / math.sqrt(2)
    g.bullets = [bullet(12, 12, -v, -v, 100, C.bullet_r)]
    for _ in range(10):
        g.step(DT)
    b = g.bullets[0]
    assert len(g.bullets) == 1 and b.bounces == 1 and b.vx > 0 and b.vy > 0


# ---------------------------------------------------------------- power-ups
def test_pickup_rules():
    g = power_setup(8)
    g.items = [Item(CS * 1.5, CS / 2, PW_LASER, 10)]
    g.inputs[0] = Input(u=True)
    run(g, 0.6)
    assert g.tanks[0].weapon == PW_LASER and not g.items
    tk = g.tanks[0]
    g.items = [Item(tk.x, tk.y, PW_GATLING, 10), Item(tk.x, tk.y, PW_SHIELD, 10)]
    g.inputs[0] = Input()
    run(g, 0.1)
    assert tk.weapon == PW_LASER and tk.passive == PW_SHIELD and len(g.items) == 1 and g.items[0].kind == PW_GATLING


def test_laser_hits():
    g = power_setup(8)
    g.tanks[0].weapon, g.tanks[0].ammo = PW_LASER, 1
    g.fire_q[0] = True
    run(g, 0.3)
    assert g.phase == PHASE_PLAYING and g.tanks[0].charge > 0, "laser fired without aiming"
    run(g, 0.5)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 0 and g.tanks[0].weapon == PW_NONE


def test_laser_through_wall_and_curves():
    g = Game()
    g.generate_maze(12, 6, LU.ALGO_DIVISION)
    g.phase = PHASE_PLAYING
    g.tanks[0] = Tank(1.5 * CS, 2.5 * CS, 0, True)
    off = C.laser_max_bend * 0.35
    g.tanks[1] = Tank(9.5 * CS, 2.5 * CS - 8 * CS * math.tan(off), 0, True)
    assert g.laser_path(0)[1] == 1, "laser did not bend to hit the opponent"
    out = C.laser_cone + 10 * math.pi / 180
    g.tanks[1] = Tank(4.5 * CS, 2.5 * CS - 3 * CS * math.tan(out), 0, True)
    assert g.laser_path(0)[1] == -1, "laser bent towards an opponent outside its target angle"
    g.tanks[1].x, g.tanks[1].y = 0.5 * CS, 2.5 * CS
    g.tanks[0].x = 4.5 * CS
    assert g.laser_path(0)[1] == -1, "laser turned to an opponent behind"
    g.tanks[1].x, g.tanks[1].y = 4.5 * CS, 5.5 * CS
    assert g.laser_path(0)[1] == -1, "laser turned to an opponent at the side"


def test_shield_absorbs():
    g = power_setup(8)
    g.tanks[1].passive, g.tanks[1].ptime = PW_SHIELD, C.shield_time
    g.fire_q[0] = True
    run(g, 3)
    assert g.phase == PHASE_PLAYING and g.tanks[1].alive and g.tanks[1].passive == PW_NONE
    g.tanks[0].cooldown = 0
    g.fire_q[0] = True
    run(g, 3)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 0


def test_gatling():
    g = power_setup(8)
    g.tanks[1].alive = False
    g.tanks[0].weapon, g.tanks[0].ammo = PW_GATLING, C.gatling_ammo
    g.inputs[0] = Input(f=True)
    run(g, 0.5)
    assert sum(1 for b in g.bullets if b.kind == K_GATLING) >= 5
    run(g, 3)
    assert g.tanks[0].weapon == PW_NONE


def test_frag_manual_detonate():
    g = power_setup(10)
    g.tanks[0].weapon, g.tanks[0].ammo = PW_FRAG, 1
    g.fire_q[0] = True
    run(g, 0.5)
    assert g.find_bomb(0) is not None and g.tanks[0].weapon == PW_FRAG
    g.fire_q[0] = True
    run(g, DT)
    shards = sum(1 for b in g.bullets if b.kind == K_SHARD)
    assert shards == C.shard_count and g.find_bomb(0) is None and g.tanks[0].weapon == PW_NONE


def test_frag_auto_detonate():
    g = power_setup(20)
    g.tanks[0].weapon, g.tanks[0].ammo = PW_FRAG, 1
    g.fire_q[0] = True
    run(g, C.bomb_fuse + 0.1)
    assert g.find_bomb(0) is None and g.tanks[0].weapon == PW_NONE


def test_missile_hits_visible_target():
    g = power_setup(10)
    g.tanks[0].x, g.tanks[0].alive = -100, False
    new_missile(g, 2 * CS, CS / 2, 0)
    run(g, 5)
    assert g.phase == PHASE_ROUNDOVER


def test_missile_lose_lock_search_relock():
    for trial in range(15):
        g = Game()
        g.generate_maze(14, 9, trial % LU.ALGO_COUNT)
        g.spawn_tanks()
        g.phase = PHASE_PLAYING
        g.item_timer = 1e9
        g.tanks[0].alive = False
        tgt = g.tanks[1]
        tgt.passive, tgt.ptime = PW_INVIS, 1000
        c0 = g.cell_of(g.tanks[0].x, g.tanks[0].y)
        x, y = g.cell_center(c0)
        new_missile(g, x, y, g.open_angle(c0))
        run(g, C.missile_lose_time - 0.2)
        m = find_missile(g)
        if m is None:
            continue
        assert m.locked, "kilit erken koptu"
        run(g, 0.4)
        m = find_missile(g)
        if m is None:
            continue
        assert not m.locked, "lock did not break"
        visited = set()
        for _ in range(60 * 3):
            if g.phase != PHASE_PLAYING:
                break
            g.step(DT)
            m = find_missile(g)
            if m is None:
                break
            visited.add(g.cell_of(m.x, m.y))
            assert not m.locked, "locked on an invisible target"
        assert m is None or len(visited) >= 4, "got stuck while searching"
        if m is not None:
            tgt.passive = PW_NONE
            ang = math.atan2(m.vy, m.vx)
            tgt.x, tgt.y = m.x + math.cos(ang) * 12, m.y + math.sin(ang) * 12
            if g.circle_hits_wall(tgt.x, tgt.y, 1):
                continue
            g.step(DT)
            m = find_missile(g)
            assert m is None or m.locked, "did not lock on after seeing the target"


def test_missile_pathfinds_while_locked():
    hits = tries = 0
    for trial in range(30):
        g = Game()
        g.generate_maze(10, 6, trial % LU.ALGO_COUNT)
        g.spawn_tanks()
        g.phase = PHASE_PLAYING
        g.item_timer = 1e9
        c0 = g.cell_of(g.tanks[0].x, g.tanks[0].y)
        d = g.bfs(c0)
        fx, fy = g.cell_center(c0)
        cands = []
        for r in range(g.rows):
            for c in range(g.cols):
                x, y = g.cell_center((c, r))
                if 3 <= d[r, c] <= 6 and not g.line_clear(fx, fy, x, y, MISSILE_R):
                    cands.append((c, r))
        if not cands:
            continue
        g.tanks[1].x, g.tanks[1].y = g.cell_center(cands[g.rng.randrange(len(cands))])
        tries += 1
        g.tanks[0].alive = False
        new_missile(g, fx, fy, g.open_angle(c0))
        run(g, C.missile_life)
        if g.phase == PHASE_ROUNDOVER:
            hits += 1
    assert tries and hits >= 0.8 * tries, "%d/%d" % (hits, tries)
    return "close-target hits %d/%d" % (hits, tries)


def test_mine():
    g = power_setup(8)
    g.tanks[0].weapon, g.tanks[0].ammo = PW_MINE, C.mine_count
    g.fire_q[0] = True
    run(g, DT)
    assert len(g.mines) == 1 and g.tanks[0].ammo == 1
    run(g, C.mine_arm + 0.2)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 1 and g.self_hit


def test_speed_power():
    g = power_setup(12)
    g.tanks[1].alive = False
    g.tanks[0].passive, g.tanks[0].ptime = PW_SPEED, C.speed_time
    g.inputs[0] = Input(u=True)
    x0 = g.tanks[0].x
    run(g, 1)
    assert g.tanks[0].x - x0 >= C.tank_speed * C.speed_mul * 0.95


def test_item_spawn():
    g = Game()
    g.phase = PHASE_PLAYING
    g.tanks[0].alive = g.tanks[1].alive = True
    g.item_timer = 0
    for _ in range(60 * 60):
        g.update_items(DT)
        assert len(g.items) <= C.item_max
    assert g.items


def test_missile_relocks_on_owner():
    g = power_setup(10)
    g.tanks[1].passive, g.tanks[1].ptime = PW_INVIS, 1000
    g.tanks[0].x = 1.5 * CS
    m = new_missile(g, 5 * CS, CS / 2, math.pi)
    m.locked, m.age = False, 10
    g.step(DT)
    m = find_missile(g)
    assert m is not None and m.locked and m.target == 0
    run(g, 5)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 1 and g.self_hit


def test_invis_breaks_on_fire():
    for name, w, hold, breaks in [("normal", PW_NONE, False, True), ("makineli", PW_GATLING, True, True),
                                  ("bomb", PW_FRAG, False, True), ("missile", PW_HOMING, False, True),
                                  ("laser", PW_LASER, False, True), ("mine", PW_MINE, False, False)]:
        g = power_setup(8)
        g.tanks[1].alive = False
        tk = g.tanks[0]
        tk.passive, tk.ptime = PW_INVIS, C.invis_time
        tk.weapon, tk.ammo = w, 2
        g.fire_q[0] = True
        g.inputs[0] = Input(f=hold)
        g.step(DT)
        assert (tk.passive != PW_INVIS) == breaks, name


def test_aim_line_power():
    g = power_setup(8)
    g.tanks[1].alive = False
    tk = g.tanks[0]
    g.items.append(Item(tk.x, tk.y, PW_AIM, C.item_life))
    g.step(DT)
    assert tk.passive == PW_AIM and abs(tk.ptime - C.aim_time) < 0.05, "aim line not picked up as a passive"
    assert tk.weapon == PW_NONE
    # firing does not end it: only the time limit does
    g.fire_q[0] = True
    g.step(DT)
    assert tk.passive == PW_AIM and any(b.owner == 0 for b in g.bullets)
    g.bullets = []  # do not let the bullet bounce back and end the round
    step_n(g, C.aim_time - 0.3)
    assert tk.passive == PW_AIM
    step_n(g, 0.4)
    assert tk.passive == PW_NONE, "aim line did not expire"


def test_aim_line_welcome_and_settings():
    import json
    from labirent_tank.settings import settings_list
    g = Game()
    cfg = json.loads(g.welcome_json(0))["cfg"]
    assert cfg["aim"] == round(C.aim_time, 1)
    assert cfg["bSpeed"] == C.bullet_speed and cfg["bLife"] == C.bullet_life and cfg["maxB"] == C.max_bounces
    assert abs(cfg["barrel"] - C.barrel) < 1e-3 and cfg["tick"] == TICK_RATE
    assert len(C.power_on) == len(C.power_weights) == PW_COUNT
    keys = {s.key for s in settings_list()}
    assert {"aim_line_time", "power_aim_line", "power_aim_line_weight"} <= keys
    # the duel state never contains a path: the line is computed and drawn only in the owner's browser
    g.tanks[0] = Tank(CS / 2, CS / 2, 0, True)
    g.tanks[0].passive, g.tanks[0].ptime = PW_AIM, C.aim_time
    st = json.loads(g.state_json())
    assert st["tanks"][0][6] == PW_AIM and not st["aims"]


# ---------------------------------------------------------------- bot
def test_bot_bounce_shot():
    wins = 0
    for _ in range(5):
        g = single_game(3)
        open_room(g, 8, 4, [(160 - C.wall_t / 2, -C.wall_t / 2, C.wall_t, 100)])
        g.tanks[0] = Tank(260, 40, 0, True)
        g.tanks[1] = Tank(60, 40, math.pi, True)
        g.phase = PHASE_PLAYING
        g.item_timer = 1e9
        assert not g.line_clear(60, 40, 260, 40, 2)
        blind = [False]

        def stop():
            for b in g.bullets:
                if b.owner == 1 and b.age < 0.02 and not g.line_clear(g.tanks[1].x, g.tanks[1].y, 260, 40, 2):
                    blind[0] = True
            return g.phase != PHASE_PLAYING
        step_n(g, 6, stop)
        if g.phase == PHASE_ROUNDOVER and g.winner == 1 and not g.self_hit and blind[0]:
            wins += 1
    assert wins >= 4, "%d/5" % wins


def test_bot_dodges():
    for lvl in (2, 3):
        survived = 0
        for _ in range(10):
            g = single_game(lvl)
            open_room(g, 10, 5)
            g.tanks[0] = Tank(40, 100, 0, True)
            g.tanks[0].passive, g.tanks[0].ptime = PW_INVIS, 100
            g.tanks[1] = Tank(300, 100, math.pi / 2, True)
            g.phase = PHASE_PLAYING
            g.item_timer = 1e9
            g.fire_q[0] = True
            step_n(g, 3, lambda: g.phase != PHASE_PLAYING)
            if g.tanks[1].alive:
                survived += 1
        assert survived >= 9, "%s: %d/10" % (BOT_LEVELS[lvl].name, survived)


def test_bot_hunts_player():
    min_wins = [8, 22, 23, 27]
    n = 30
    out = []
    for lvl in range(4):
        wins = selfh = 0
        for _ in range(n):
            g = single_game(lvl)
            g.new_maze()
            g.spawn_tanks()
            g.phase = PHASE_PLAYING
            g.item_timer = 1e9
            step_n(g, 25, lambda: g.phase != PHASE_PLAYING)
            if g.phase == PHASE_ROUNDOVER:
                if g.winner == 1:
                    wins += 1
                elif g.self_hit:
                    selfh += 1
        out.append("%s %d/%d (self-hits %d)" % (BOT_LEVELS[lvl].name, wins, n, selfh))
        max_self = n // 6 if lvl == 0 else n // 10
        assert wins >= min_wins[lvl] and selfh <= max_self, out[-1]
    return ", ".join(out)


def test_bot_uses_laser():
    g = single_game(3)
    open_room(g, 10, 4, [(200 - C.wall_t / 2, -C.wall_t / 2, C.wall_t, 160 + C.wall_t)])
    g.tanks[0] = Tank(340, 80, 0, True)
    g.tanks[1] = Tank(60, 80, 1.2, True)
    g.tanks[1].weapon, g.tanks[1].ammo = PW_LASER, 1
    g.phase = PHASE_PLAYING
    g.item_timer = 1e9
    step_n(g, 3, lambda: g.phase != PHASE_PLAYING)
    assert g.phase == PHASE_ROUNDOVER and g.winner == 1


def test_bot_searches_when_invisible():
    g = single_game(2)
    g.generate_maze(16, 10, LU.ALGO_KRUSKAL)
    g.spawn_tanks()
    g.phase = PHASE_PLAYING
    g.item_timer = 1e9
    step_n(g, 0.2)
    g.tanks[0].passive, g.tanks[0].ptime = PW_INVIS, 100
    g.tanks[0].x = g.tanks[0].y = -1000
    g.tanks[0].alive = True
    visited = set()
    for _ in range(12 * TICK_RATE):
        g.step(DT)
        visited.add(g.cell_of(g.tanks[1].x, g.tanks[1].y))
    assert len(visited) >= 12, len(visited)


def test_bot_does_not_stall_with_weapon():
    for w in (PW_MINE, PW_HOMING, PW_FRAG, PW_LASER, PW_GATLING):
        wins = 0
        for _ in range(6):
            g = single_game(3)
            open_room(g, 10, 4)
            g.tanks[0] = Tank(300, 80, 0, True)
            g.tanks[1] = Tank(100, 80, math.pi, True)
            g.tanks[1].weapon, g.tanks[1].ammo = w, 2
            g.phase = PHASE_PLAYING
            g.item_timer = 1e9
            step_n(g, 12, lambda: g.phase != PHASE_PLAYING)
            if g.phase == PHASE_ROUNDOVER and g.winner == 1:
                wins += 1
        assert wins >= 5, "power-up %d: %d/6" % (w, wins)


def test_bot_does_not_push_player():
    g = single_game(3)
    open_room(g, 10, 4)
    old = C.max_bullets
    C.max_bullets = 0
    try:
        g.tanks[0] = Tank(300, 80, 0, True)
        g.tanks[1] = Tank(100, 80, 0, True)
        g.phase = PHASE_PLAYING
        g.item_timer = 1e9
        step_n(g, 6, lambda: g.phase != PHASE_PLAYING)
        assert dist(g.tanks[1].x, g.tanks[1].y, 300, 80) <= 4 * C.tank_r, "did not approach"
        assert dist(g.tanks[0].x, g.tanks[0].y, 300, 80) <= 3, "pushed the player"
    finally:
        C.max_bullets = old


def test_bot_vs_bot():
    # Two bots that dodge well need 40 s for a round on average, but sometimes minutes. So the match goes on until two
    # rounds are over, for 10 minutes of game time at most. The seed alone is not enough: tiny differences in the
    # floating-point results of Windows and Linux lead to different matches.
    g = single_game(3)
    g.rng.seed(1)
    p = Bot(0, 3, g.rng)
    old = (C.item_min_delay, C.item_max_delay, C.item_max)
    C.item_min_delay, C.item_max_delay, C.item_max = 1, 2, 6
    try:
        g.new_round()
        rounds = selfh = 0
        used = set()
        t0 = time.perf_counter()
        ticks = 0
        while ticks < 60 * TICK_RATE or (rounds < 2 and ticks < 600 * TICK_RATE):
            ticks += 1
            p.think(g, DT)
            ph = g.phase
            g.step(DT)
            for tk in g.tanks:
                if tk.weapon:
                    used.add(tk.weapon)
                if tk.passive:
                    used.add(tk.passive)
            if ph == PHASE_PLAYING and g.phase == PHASE_ROUNDOVER:
                rounds += 1
                selfh += g.self_hit
        avg = (time.perf_counter() - t0) / ticks * 1000
        assert rounds >= 2, rounds
        assert avg < 12, "step %.2f ms" % avg
        return "%d s: %d rounds, %d self-hits, step %.2f ms, power-ups used %s" % (ticks / TICK_RATE, rounds, selfh, avg, sorted(used))
    finally:
        C.item_min_delay, C.item_max_delay, C.item_max = old


# ---------------------------------------------------------------- party
def color_dist(a, b):
    pa = [int(a[1 + 2 * i:3 + 2 * i], 16) for i in range(3)]
    pb = [int(b[1 + 2 * i:3 + 2 * i], 16) for i in range(3)]
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(pa, pb)))


def test_party_colors_distinct():
    for n in range(2, PARTY_SLOTS + 1):
        g, host, hs = party_with_bots(False, n - 1, 1)
        cols = [g.party.colors[i] for i in range(PARTY_SLOTS) if g.party.present[i]]
        assert len(cols) == n
        md = min(color_dist(a, b) for i, a in enumerate(cols) for b in cols[i + 1:])
        assert md >= 60, (n, md)


def test_party_spawn8():
    for _ in range(30):
        g, host, hs = party_with_bots(False, 7, 1)
        g.party_message(hs, host, {"t": "start"})
        seen = set()
        for i, tk in enumerate(g.tanks):
            assert g.part[i] and tk.alive
            c = g.cell_of(tk.x, tk.y)
            assert c not in seen, "same cell"
            seen.add(c)
            assert not g.circle_hits_wall(tk.x, tk.y, C.tank_r)
        for i in range(len(g.tanks)):
            d = g.bfs(g.cell_of(g.tanks[i].x, g.tanks[i].y))
            for j in range(i + 1, len(g.tanks)):
                c = g.cell_of(g.tanks[j].x, g.tanks[j].y)
                assert d[c[1], c[0]] >= 4, "too close"
        assert g.cols >= C.party_min_cols


def test_party_friendly_fire():
    for ff in (False, True):
        g, host, hs = party_with_bots(True, 2, 1)
        g.party_message(hs, host, {"t": "settings", "mode": 1, "pick": 0, "ff": ff, "target": 5})
        for s, v in ((0, 0), (1, 0), (2, 1)):
            g.party_message(hs, host, {"t": "setteam", "s": s, "v": v})
        g.party_message(hs, host, {"t": "start"})
        g.bots = [None] * PARTY_SLOTS
        open_room(g, 12, 3)
        g.tanks[0] = Tank(60, 60, 0, True)
        g.tanks[1] = Tank(200, 60, math.pi, True)
        g.tanks[2] = Tank(420, 100, math.pi, True)
        g.phase = PHASE_PLAYING
        g.item_timer = 1e9
        g.fire_q[0] = True
        step_n(g, 2)
        if ff:
            assert not g.tanks[1].alive and g.score[0] == -1
        else:
            assert g.tanks[1].alive


def test_party_ffa_scoring():
    g, host, hs = party_with_bots(False, 2, 1)
    g.party_message(hs, host, {"t": "start"})
    g.bots = [None] * PARTY_SLOTS
    g.phase = PHASE_PLAYING
    g.tank_hit(1, 0)
    assert g.phase == PHASE_PLAYING and g.score[0] == 1
    g.tank_hit(2, 2)
    assert g.phase == PHASE_ROUNDOVER and g.party.round_winner == 0 and g.score[0] == 2 and g.score[2] == -1


def test_party_team_round():
    g, host, hs = party_with_bots(True, 3, 1)
    g.party_message(hs, host, {"t": "start"})
    g.bots = [None] * PARTY_SLOTS
    g.phase = PHASE_PLAYING
    a = [i for i in range(PARTY_SLOTS) if g.part[i] and g.party.team[i] == 0]
    b = [i for i in range(PARTY_SLOTS) if g.part[i] and g.party.team[i] == 1]
    assert len(a) == 2 and len(b) == 2
    g.tank_hit(b[0], a[0])
    assert g.phase == PHASE_PLAYING
    g.tank_hit(b[1], a[1])
    assert g.phase == PHASE_ROUNDOVER and g.party.winner_team == 0 and g.party.team_score[0] == 1


def test_party_time_limit():
    g, host, hs = party_with_bots(False, 1, 0)
    g.party_message(hs, host, {"t": "settings", "mode": 0, "time": 2, "target": 5})
    g.party_message(hs, host, {"t": "start"})
    g.bots = [None] * PARTY_SLOTS
    step_n(g, C.start_time + 2.2, lambda: g.phase == PHASE_ROUNDOVER)
    assert g.phase == PHASE_ROUNDOVER and g.party.draw


def test_party_join_leave_host():
    g, host, hs = party_with_bots(False, 1, 1)
    g.party_message(hs, host, {"t": "start"})
    late = FakeClient()
    ls = g.party_join(late, False)
    assert not g.part[ls]
    g.new_round()
    assert g.part[ls] and g.tanks[ls].alive
    assert g.party.host == hs
    g.party_leave(hs, host)
    assert g.party.host == ls


def test_party_match_flow():
    g, host, hs = party_with_bots(False, 2, 1)
    g.party_message(hs, host, {"t": "settings", "mode": 0, "target": 2})
    g.party_message(hs, host, {"t": "start"})
    g.bots = [None] * PARTY_SLOTS
    g.phase = PHASE_PLAYING
    for o in [i for i in range(PARTY_SLOTS) if g.part[i] and i != hs]:
        g.tank_hit(o, hs)
    assert g.party.match_over
    step_n(g, C.round_over_time + 0.1)
    assert g.phase == PHASE_MATCHOVER, g.phase
    step_n(g, MATCH_OVER_TIME + 0.1)
    assert g.phase == PHASE_LOBBY


def test_party_bots_match():
    out = []
    for team in (False, True):
        g, host, hs = party_with_bots(team, 7, 2)
        g.party_message(hs, host, {"t": "settings", "mode": 1 if team else 0, "pick": 1, "time": 60, "target": 0})
        g.party_message(hs, host, {"t": "start"})
        g.bots[hs] = Bot(hs, 2, g.rng)  # let a bot play the host's tank too
        rounds = 0
        t0 = time.perf_counter()
        ticks = 90 * TICK_RATE
        for _ in range(ticks):
            ph = g.phase
            g.step(DT)
            g.state_json()  # the server also builds the state message every step
            if ph == PHASE_PLAYING and g.phase == PHASE_ROUNDOVER:
                rounds += 1
        avg = (time.perf_counter() - t0) / ticks * 1000
        kills = sum(g.party.kills)
        out.append("teams=%s: 90 s %d rounds, %d kills, step %.2f ms" % (team, rounds, kills, avg))
        assert rounds >= 1 and kills >= 4, out[-1]
        assert avg < 16.6, out[-1]
    return "; ".join(out)


# ---------------------------------------------------------------- local (2 players on one keyboard)
def local_game(n_bots=0, level=1):
    from labirent_tank.local import LocalGame
    g = LocalGame()
    c = FakeClient()
    s = g.party_join(c, True)
    for _ in range(n_bots):
        g.party_message(s, c, {"t": "addbot", "v": level})
    return g, c, s


def test_local_join_two_players():
    import json
    g, c, s = local_game()
    a, b = g.local_slots
    assert s == a and g.party.host == a
    assert g.players[a] is c and g.players[b] is c
    assert g.party.present[a] and g.party.present[b] and g.party.team[a] != g.party.team[b]
    assert g.party.names[a] != g.party.names[b]
    assert g.party_join(FakeClient(), True) == -1, "a second tab must not join"
    assert json.loads(g.full_json()) == {"t": "full", "local": True}
    n = c.n
    g.broadcast("x", False)
    assert c.n == n + 1, "one message per connection, not one per slot"
    assert g.input_slot(s, {"p": 1}) == b and g.input_slot(s, {"p": 0}) == a and g.input_slot(s, {}) == a
    g.party_message(s, c, {"t": "name", "name": "Ayse", "p": 1})
    assert g.party.names[b] == "Ayse" and g.party.names[a] != "Ayse"
    g.party_message(s, c, {"t": "addbot", "v": 1, "p": 1})  # host messages work from either player
    assert g.count_present() == 3 and g.can_start() == ""
    w = json.loads(g.welcome_json(a))
    from labirent_tank.settings import KEY_CODES
    assert w["local"] and w["party"] and w["ids"] == [a, b]
    assert w["cfg"]["fireKeys"] == [KEY_CODES[C.local_p1_fire], KEY_CODES[C.local_p2_fire]]


def test_local_six_bots_leave_rejoin():
    g, c, s = local_game(6)
    assert g.count_present() == PARTY_SLOTS
    g.party_message(s, c, {"t": "addbot", "v": 1})
    assert g.count_present() == PARTY_SLOTS, "at most 6 bots next to the two players"
    g.party_message(s, c, {"t": "start"})
    assert g.phase != PHASE_LOBBY and sum(g.part) == PARTY_SLOTS
    g.party_leave(s, c)
    assert g.phase == PHASE_LOBBY and g.local_client is None and g.count_present() == 6
    c2 = FakeClient()
    s2 = g.party_join(c2, True)
    assert s2 >= 0 and g.count_present() == PARTY_SLOTS and g.party.host == s2 and g.players[g.local_slots[1]] is c2


def test_local_inputs_drive_each_tank():
    g, c, s = local_game()
    a, b = g.local_slots
    g.party_message(s, c, {"t": "start"})
    step_n(g, C.start_time + 0.1)
    assert g.phase == PHASE_PLAYING
    g.item_timer = 1e9
    g.set_input(g.input_slot(s, {"p": 1}), c, Input(), True)  # player 2 fires
    g.step(DT)
    owners = {bl.owner for bl in g.bullets}
    assert b in owners and a not in owners, owners
    g.bullets = []
    pa, pb = (g.tanks[a].x, g.tanks[a].y), (g.tanks[b].x, g.tanks[b].y)
    g.set_input(g.input_slot(s, {"p": 1}), c, Input(u=True), False)  # player 2 drives forward
    step_n(g, 0.3)
    assert (g.tanks[a].x, g.tanks[a].y) == pa, "player 1 must not move"
    assert math.hypot(g.tanks[b].x - pb[0], g.tanks[b].y - pb[1]) > 10, "player 2 did not move"


def test_local_fire_key_settings():
    import os
    import tempfile
    from labirent_tank import i18n
    from labirent_tank.settings import load_settings, settings_list
    saved = (C.local_p1_fire, C.local_p2_fire, C.language)
    keys = {s.key for s in settings_list()}
    assert {"local_p1_fire_key", "local_p2_fire_key"} <= keys
    try:
        with tempfile.TemporaryDirectory() as d:
            def load(text):
                C.local_p1_fire, C.local_p2_fire = "f", "space"
                path = os.path.join(d, "settings.txt")
                with open(path, "w", encoding="utf-8") as f:
                    f.write("language = en\n" + text)
                return load_settings(path)[1]
            w = load("local_p1_fire_key = G\nlocal_p2_fire_key = RCtrl\n")
            assert (C.local_p1_fire, C.local_p2_fire) == ("g", "rctrl") and not w, w
            w = load("local_p1_fire_key = w\n")  # W moves the tank
            assert C.local_p1_fire == "f" and len(w) == 1 and "local_p1_fire_key" in w[0], w
            w = load("local_p1_fire_key = space\n")  # same as player 2
            assert (C.local_p1_fire, C.local_p2_fire) == ("f", "space") and len(w) == 1, w
            with open(os.path.join(d, "settings.txt"), encoding="utf-8") as f:
                assert "local_p2_fire_key = space" in f.read(), "settings file not completed"
    finally:
        C.local_p1_fire, C.local_p2_fire, C.language = saved
        i18n.set_lang(C.language)
        C.derive()


if __name__ == "__main__":
    from labirent_tank import physics
    physics.warmup()
    flt = sys.argv[1] if len(sys.argv) > 1 else ""
    tests = [(k, v) for k, v in list(globals().items()) if k.startswith("test_") and flt in k]
    fails = 0
    for name, fn in tests:
        t0 = time.perf_counter()
        try:
            info = fn()
            print("OK    %-38s %6.1fs %s" % (name, time.perf_counter() - t0, info or ""), flush=True)
        except AssertionError as e:
            fails += 1
            print("FAIL  %-38s %6.1fs %s" % (name, time.perf_counter() - t0, e), flush=True)
        except Exception:
            fails += 1
            import traceback
            print("FAIL  %s" % name)
            traceback.print_exc()
    print("\n%d tests, %d failed" % (len(tests), fails))
    sys.exit(1 if fails else 0)
