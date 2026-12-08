"""Game engine: tanks, bullets, power-ups, round flow and the messages sent to the browsers.

The server is authoritative: everything is computed here, the browsers only send input and draw the state.
All messages are JSON; the browser side lives in static/index.html.
"""

import json
import math
import random
import threading
import time

import numpy as np

from . import physics as F
from . import maze as LU
from . import i18n
from .settings import (C, TICK_RATE, ITEM_R, GATLING_R, BOMB_R, SHARD_R, MISSILE_R, MINE_R,
                      PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, PW_SHIELD,
                      PW_SPEED, PW_INVIS, PW_AIM, PW_COUNT)

PHASE_WAITING = "waiting"
PHASE_STARTING = "starting"
PHASE_PLAYING = "playing"
PHASE_ROUNDOVER = "roundover"

# Projectile kinds
K_NORMAL, K_GATLING, K_SHARD, K_BOMB, K_MISSILE = range(5)

DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def is_weapon(p):
    return PW_LASER <= p <= PW_MINE


def dumps(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def r1(v):
    return round(v, 1)


class Input:
    __slots__ = ("u", "d", "l", "r", "f")

    def __init__(self, u=False, d=False, l=False, r=False, f=False):
        self.u, self.d, self.l, self.r, self.f = u, d, l, r, f

    def __eq__(self, o):
        return (self.u, self.d, self.l, self.r, self.f) == (o.u, o.d, o.l, o.r, o.f)

    def empty(self):
        return not (self.u or self.d or self.l or self.r or self.f)

    def copy(self):
        return Input(self.u, self.d, self.l, self.r, self.f)


class Tank:
    __slots__ = ("x", "y", "a", "alive", "cooldown", "weapon", "ammo", "wtime", "wstarted",
                 "charge", "passive", "ptime")

    def __init__(self, x=0.0, y=0.0, a=0.0, alive=False):
        self.x, self.y, self.a, self.alive = x, y, a, alive
        self.cooldown = 0.0
        self.weapon = PW_NONE  # weapon power-up being held
        self.ammo = 0          # uses left
        self.wtime = 0.0       # gatling: time left after the first shot
        self.wstarted = False
        self.charge = 0.0      # laser aiming time (aiming while > 0)
        self.passive = PW_NONE
        self.ptime = 0.0


class Bullet:
    __slots__ = ("x", "y", "vx", "vy", "life", "r", "age", "owner", "bounces", "kind", "dead", "id",
                 "armed", "locked", "target", "lost", "has_wp", "wp", "prev", "seen")

    def __init__(self, x, y, vx, vy, life, r, owner, kind, bid=0):
        self.x, self.y, self.vx, self.vy = x, y, vx, vy
        self.life, self.r, self.age = life, r, 0.0
        self.owner, self.bounces, self.kind = owner, 0, kind
        self.dead, self.id, self.armed = False, bid, False
        # missile: lock and search state
        self.locked, self.target, self.lost = False, -1, 0.0
        self.has_wp, self.wp, self.prev, self.seen = False, (0, 0), (-1, -1), None


class Mine:
    __slots__ = ("x", "y", "age", "owner")

    def __init__(self, x, y, owner):
        self.x, self.y, self.age, self.owner = x, y, 0.0, owner


class Item:
    __slots__ = ("x", "y", "life", "kind")

    def __init__(self, x, y, kind, life):
        self.x, self.y, self.kind, self.life = x, y, kind, life


class Beam:
    __slots__ = ("owner", "pts", "t")

    def __init__(self, owner, pts, t):
        self.owner, self.pts, self.t = owner, pts, t


class FxEvent:
    __slots__ = ("id", "kind", "x", "y", "a", "b", "age")

    def __init__(self, eid, kind, x, y, a, b):
        self.id, self.kind, self.x, self.y, self.a, self.b, self.age = eid, kind, x, y, a, b, 0.0


class Game:
    def __init__(self, n=2):
        self.mu = threading.RLock()
        self.rng = random.Random()
        self.start = time.perf_counter()
        self.phase = PHASE_WAITING
        self.timer = 0.0
        self.winner = -1
        self.self_hit = False

        self.players = [None] * n  # connected player per slot (None: empty or bot)
        self.inputs = [Input() for _ in range(n)]
        self.fire_q = [False] * n
        self.tanks = [Tank() for _ in range(n)]
        self.part = [n == 2] * n   # takes part in this round
        self.score = [0] * n
        self.bots = [None] * n

        self.bullets, self.pending, self.mines, self.items, self.beams, self.events = [], [], [], [], [], []
        self.event_id = 0
        self.item_timer = 0.0
        self.bullet_id = 0
        self.nav_cache = {}

        self.single = False
        self.bot = None
        self.party = None
        self.ips, self.port = [], 0

        self.maze_id = 0
        self.maze_msg = ""
        self.new_maze()
        self.spawn_tanks()

    # ---------------------------------------------------------------- helpers
    def set_single_bot(self, level):
        from .bot import Bot
        self.single = True
        self.bot = Bot(1, level, self.rng)
        self.bots[1] = self.bot

    def reset_scores(self):
        for i in range(len(self.score)):
            self.score[i] = 0

    def clear_fire(self):
        for i in range(len(self.fire_q)):
            self.fire_q[i] = False

    def any_player(self):
        return any(p is not None for p in self.players)

    # team / enemy relations (outside party mode everybody is everybody's enemy)
    def same_team(self, a, b):
        p = self.party
        return p is not None and p.team_mode and p.team[a] == p.team[b]

    def is_enemy(self, a, b):
        return a != b and not self.same_team(a, b)

    def can_damage(self, owner, i):
        """Can owner's weapon hit i? (with friendly fire off it passes through teammates)"""
        return owner == i or not self.same_team(owner, i) or self.party.friendly_fire

    def nearest_enemy(self, i, x, y):
        best, bd = -1, math.inf
        for k, t in enumerate(self.tanks):
            if t.alive and self.is_enemy(i, k):
                d = math.hypot(t.x - x, t.y - y)
                if d < bd:
                    best, bd = k, d
        return best

    # ---------------------------------------------------------------- maze
    def new_maze(self):
        lo, hi = C.min_cols, C.max_cols
        ratio = C.rows_ratio
        if self.party is not None:  # multiplayer party: always a big map
            lo, hi = C.party_min_cols, C.party_max_cols
            ratio = max(C.rows_ratio, 0.66)
        cols = lo + self.rng.randrange(hi - lo + 1)
        rows = int(round(cols * ratio)) + self.rng.randrange(3) - 1
        rows = max(rows, 2)
        self.generate_maze(cols, rows)

    def generate_maze(self, cols, rows, algo=None):
        if algo is None:
            algo = self.rng.randrange(LU.ALGO_COUNT)
        east, south = LU.generate(cols, rows, algo, C.braid_chance, self.rng)
        self.set_maze(cols, rows, east, south, algo)

    def set_maze(self, cols, rows, east, south, algo=0, walls=None):
        """Sets up the maze (walls, collision grid, message for the browsers)."""
        self.cols, self.rows, self.algo = cols, rows, algo
        self.east = np.array(east, dtype=np.uint8).reshape(rows, cols)
        self.south = np.array(south, dtype=np.uint8).reshape(rows, cols)
        if walls is None:
            walls = LU.build_walls(east, south, cols, rows, C.cell_size, C.wall_t)
        self.set_walls(walls)
        self.maze_id += 1
        self.nav_cache = {}
        self.maze_msg = dumps({
            "t": "maze", "id": self.maze_id, "cols": cols, "rows": rows,
            "cell": r1(C.cell_size), "wt": r1(C.wall_t), "tr": round(C.tank_r, 2), "br": round(C.bullet_r, 2),
            "lc": round(C.laser_charge, 2), "algo": LU.ALGO_NAMES[algo],
            "walls": [[r1(w[0]), r1(w[1]), r1(w[2]), r1(w[3])] for w in walls],
        })

    def set_walls(self, walls):
        self.walls = [tuple(w) for w in walls]
        arr = np.array(self.walls, dtype=np.float64).reshape(-1, 4)
        gs, gi = F.build_wall_grid(arr, self.cols, self.rows, C.cell_size)
        self.W = (arr, gs, gi, self.cols, self.rows, float(C.cell_size))

    def phys(self):
        return (float(C.turn_speed), float(C.tank_speed), float(C.tank_back_speed), float(C.tank_r))

    def open(self, c, r, dc, dr):
        return F.open_dir(self.east, self.south, self.cols, self.rows, c, r, dc, dr)

    def bfs(self, s):
        return F.bfs(self.east, self.south, self.cols, self.rows, s[0], s[1])

    def inside(self, c):
        return 0 <= c[0] < self.cols and 0 <= c[1] < self.rows

    def cell_of(self, x, y):
        c = int(x / C.cell_size)
        r = int(y / C.cell_size)
        c = 0 if c < 0 else (self.cols - 1 if c >= self.cols else c)
        r = 0 if r < 0 else (self.rows - 1 if r >= self.rows else r)
        return (c, r)

    @staticmethod
    def cell_center(c):
        return (c[0] + 0.5) * C.cell_size, (c[1] + 0.5) * C.cell_size

    def circle_hits_wall(self, x, y, r):
        return F.circle_hits_wall(self.W, float(x), float(y), float(r))

    def resolve_circle(self, x, y, r):
        return F.resolve_circle(self.W, float(x), float(y), float(r))

    def line_clear(self, x1, y1, x2, y2, r):
        return F.line_clear(self.W, float(x1), float(y1), float(x2), float(y2), float(r))

    def barrel_clear(self, t, r):
        return F.barrel_clear(self.W, float(t.x), float(t.y), float(t.a), float(C.barrel), float(r))

    def sim_move(self, x, y, a, inp, mul, dt):
        return F.sim_move(self.W, self.phys(), float(x), float(y), float(a),
                          inp.u, inp.d, inp.l, inp.r, float(mul), float(dt))

    def spawn_tanks(self):
        """Places the taking-part tanks in different cell centers, as far from each other as possible."""
        idx = []
        for i in range(len(self.tanks)):
            self.tanks[i] = Tank()
            if self.part[i]:
                idx.append(i)
        if not idx:
            return
        min_d = np.full((self.rows, self.cols), 1 << 30, dtype=np.int64)
        spots = []
        pick = (self.rng.randrange(self.cols), self.rng.randrange(self.rows))
        while len(spots) < len(idx):
            spots.append(pick)
            d = self.bfs(pick)
            np.minimum(min_d, d, out=min_d)
            maxd = int(min_d.max())
            thr = max(int(math.ceil(maxd * 0.6)), 1)
            rs, cs = np.nonzero(min_d >= thr)
            if len(rs) == 0:
                break
            j = self.rng.randrange(len(rs))
            pick = (int(cs[j]), int(rs[j]))
        self.rng.shuffle(spots)
        for k, i in enumerate(idx):
            s = spots[k % len(spots)]
            x, y = self.cell_center(s)
            self.tanks[i] = Tank(x, y, self.open_angle(s), True)

    def open_angle(self, s):
        opts = [math.atan2(dr, dc) for dc, dr in DIRS if self.open(s[0], s[1], dc, dr)]
        if not opts:
            return 0.0
        return opts[self.rng.randrange(len(opts))]

    # ---------------------------------------------------------------- main loop step
    def step(self, dt):
        self.nav_cache = {}
        self.age_events(dt)
        if self.party is not None and self.party_step(dt):
            return
        if self.phase == PHASE_WAITING:
            self.clear_fire()
            return
        if self.phase == PHASE_STARTING:
            self.clear_fire()
            self.timer -= dt
            if self.timer <= 0:
                self.phase, self.timer = PHASE_PLAYING, 0.0
            return
        for b in self.bots:
            if b is not None:
                b.think(self, dt)
        for i in range(len(self.tanks)):
            self.update_tank(i, dt)
        self.separate_tanks()
        self.clear_fire()
        self.update_bullets(dt)
        self.update_mines(dt)
        self.update_beams(dt)
        self.update_items(dt)
        if self.phase == PHASE_ROUNDOVER:
            self.timer -= dt
            if self.timer <= 0:
                self.new_round()

    def clear_round_objects(self):
        self.bullets, self.pending, self.mines, self.items, self.beams = [], [], [], [], []
        self.item_timer = (C.item_min_delay + self.rng.random() * (C.item_max_delay - C.item_min_delay)) * 0.5
        self.winner = -1
        self.self_hit = False

    def new_round(self):
        if self.party is not None:
            self.party_new_round()
        self.new_maze()
        self.spawn_tanks()
        self.clear_round_objects()
        self.phase = PHASE_STARTING
        self.timer = C.start_time
        for b in self.bots:
            if b is not None:
                b.reset()
        self.broadcast(self.maze_msg, True)

    def tank_hit(self, i, owner):
        self.tanks[i].alive = False
        if self.party is not None:
            self.party_tank_hit(i, owner)
            return
        self.winner = 1 - i
        self.self_hit = owner == i
        self.score[self.winner] += 1
        self.phase = PHASE_ROUNDOVER
        self.timer = C.round_over_time

    def hit_tank(self, i, owner):
        """Applies a hit; a shield breaks instead. True: the bullet/effect was used up."""
        t = self.tanks[i]
        if self.phase != PHASE_PLAYING or not t.alive or not self.can_damage(owner, i):
            return False
        if t.passive == PW_SHIELD:
            t.passive, t.ptime = PW_NONE, 0.0
            self.add_event("shield", t.x, t.y, i, 0)
            return True
        self.tank_hit(i, owner)
        return True

    def add_event(self, kind, x, y, a, b):
        self.event_id += 1
        self.events.append(FxEvent(self.event_id, kind, x, y, a, b))

    def age_events(self, dt):
        keep = []
        for e in self.events:
            e.age += dt
            if e.age < 0.6:
                keep.append(e)
        self.events = keep

    # ---------------------------------------------------------------- tanks
    def update_tank(self, i, dt):
        t = self.tanks[i]
        if not t.alive:
            return
        inp = self.inputs[i]
        if t.cooldown > 0:
            t.cooldown -= dt
        if t.passive != PW_NONE:
            t.ptime -= dt
            if t.ptime <= 0:
                t.passive, t.ptime = PW_NONE, 0.0
        mul = C.speed_mul if t.passive == PW_SPEED else 1.0
        t.x, t.y, t.a = self.sim_move(t.x, t.y, t.a, inp, mul, dt)
        self.handle_fire(i, dt)
        self.pickup_items(i)

    def separate_tanks(self):
        n = len(self.tanks)
        for i in range(n):
            for j in range(i + 1, n):
                self.separate_pair(self.tanks[i], self.tanks[j])

    def separate_pair(self, a, b):
        if not a.alive or not b.alive:
            return
        dx, dy = b.x - a.x, b.y - a.y
        d = math.hypot(dx, dy)
        if d >= 2 * C.tank_r:
            return
        if d < 1e-6:
            dx, dy, d = 1.0, 0.0, 1.0
        push = (2 * C.tank_r - d) / 2
        a.x -= dx / d * push
        a.y -= dy / d * push
        b.x += dx / d * push
        b.y += dy / d * push
        a.x, a.y = self.resolve_circle(a.x, a.y, C.tank_r)
        b.x, b.y = self.resolve_circle(b.x, b.y, C.tank_r)

    def break_invis(self, i):
        """Firing ends invisibility."""
        t = self.tanks[i]
        if t.passive == PW_INVIS:
            t.passive, t.ptime = PW_NONE, 0.0
            self.add_event("reveal", t.x, t.y, i, 0)

    def spawn_proj(self, owner, kind, ang, speed, r, life):
        t = self.tanks[owner]
        self.break_invis(owner)  # any kind of shot ends invisibility
        dx, dy = math.cos(ang), math.sin(ang)
        bx, by = math.cos(t.a) * C.barrel, math.sin(t.a) * C.barrel
        self.bullet_id += 1
        b = Bullet(t.x + bx, t.y + by, dx * speed, dy * speed, life, r, owner, kind, self.bullet_id)
        self.pending.append(b)
        return b

    @staticmethod
    def clear_weapon(t):
        t.weapon, t.ammo, t.wtime, t.wstarted, t.charge = PW_NONE, 0, 0.0, False, 0.0

    def handle_fire(self, i, dt):
        t = self.tanks[i]
        pressed = self.fire_q[i]
        held = self.inputs[i].f
        w = t.weapon
        if w == PW_NONE:
            if pressed:
                self.try_fire(i)
        elif w == PW_LASER:
            if t.charge > 0:
                t.charge -= dt
                if t.charge <= 0:  # the laser passes through walls, so no barrel check is needed
                    self.fire_laser(i)
                    self.clear_weapon(t)
            elif pressed:
                t.charge = C.laser_charge
                self.break_invis(i)  # starting to aim the laser ends invisibility
        elif w == PW_GATLING:
            if t.wstarted:
                t.wtime -= dt
            if (held or pressed) and t.cooldown <= 0 and t.ammo > 0 and self.barrel_clear(t, GATLING_R):
                spread = (self.rng.random() * 2 - 1) * C.gatling_spread
                self.spawn_proj(i, K_GATLING, t.a + spread, C.gatling_speed, GATLING_R, C.gatling_life)
                t.ammo -= 1
                t.cooldown = C.gatling_rate
                if not t.wstarted:
                    t.wstarted, t.wtime = True, C.gatling_time
            if t.ammo <= 0 or (t.wstarted and t.wtime <= 0):
                self.clear_weapon(t)
        elif w == PW_FRAG:
            bomb = self.find_bomb(i)
            if pressed:
                if bomb is not None:
                    self.explode_bomb(bomb)
                elif t.ammo > 0 and self.barrel_clear(t, BOMB_R):
                    self.spawn_proj(i, K_BOMB, t.a, C.bomb_speed, BOMB_R, C.bomb_fuse)
                    t.ammo = 0
            if t.ammo == 0 and self.find_bomb(i) is None and not self.pending_bomb(i):
                self.clear_weapon(t)
        elif w == PW_HOMING:
            if pressed and self.barrel_clear(t, MISSILE_R):
                b = self.spawn_proj(i, K_MISSILE, t.a, C.missile_speed, MISSILE_R, C.missile_life)
                b.locked = True  # starts locked on an opponent
                b.target = self.nearest_enemy(i, t.x, t.y)
                if b.target < 0:
                    b.locked = False  # no enemy: start searching
                self.clear_weapon(t)
        elif w == PW_MINE:
            if pressed:
                self.mines.append(Mine(t.x, t.y, i))
                t.ammo -= 1
                if t.ammo <= 0:
                    self.clear_weapon(t)

    def count_normal(self, i):
        n = sum(1 for b in self.bullets if b.owner == i and b.kind == K_NORMAL and not b.dead)
        return n + sum(1 for b in self.pending if b.owner == i and b.kind == K_NORMAL)

    def try_fire(self, i):
        t = self.tanks[i]
        if t.cooldown > 0:
            return
        if self.count_normal(i) >= C.max_bullets or not self.barrel_clear(t, C.bullet_r):
            return
        self.spawn_proj(i, K_NORMAL, t.a, C.bullet_speed, C.bullet_r, C.bullet_life)
        t.cooldown = C.fire_cooldown

    def find_bomb(self, owner):
        for b in self.bullets:
            if b.kind == K_BOMB and b.owner == owner and not b.dead:
                return b
        return None

    def pending_bomb(self, owner):
        return any(b.kind == K_BOMB and b.owner == owner for b in self.pending)

    def explode_bomb(self, b):
        """Detonates the bomb, scattering shards in every direction."""
        if b.dead:
            return
        b.dead = True
        self.add_event("boom", b.x, b.y, b.owner, 0)
        off = self.rng.random() * 2 * math.pi
        n = C.shard_count
        for k in range(n):
            a = off + 2 * math.pi * k / n + (self.rng.random() - 0.5) * 0.15
            sp = C.shard_speed * (0.8 + 0.4 * self.rng.random())
            self.bullet_id += 1
            self.pending.append(Bullet(b.x, b.y, math.cos(a) * sp, math.sin(a) * sp, C.shard_life,
                                       SHARD_R, b.owner, K_SHARD, self.bullet_id))
        t = self.tanks[b.owner]
        if t.weapon == PW_FRAG:
            self.clear_weapon(t)

    # ---------------------------------------------------------------- bullets
    def update_bullets(self, dt):
        sub = 3
        sdt = dt / sub
        W = self.W
        alive = []
        tanks = self.tanks
        hit_r = C.tank_hit_r
        for b in self.bullets:
            if b.dead:
                continue
            b.life -= dt
            b.age += dt
            if b.kind == K_MISSILE:
                if self.update_missile(b, dt):
                    alive.append(b)
                continue
            if b.life <= 0:
                if b.kind == K_BOMB:
                    self.explode_bomb(b)
                continue
            gone = False
            for _ in range(sub):
                if gone:
                    break
                b.x, b.y, b.vx, b.vy, bounced = F.step_bounce(W, b.x, b.y, b.vx, b.vy, b.r, sdt)
                if bounced:  # hitting a corner and bouncing on both axes counts as one bounce
                    b.bounces += 1
                    if b.bounces > C.max_bounces:
                        if b.kind == K_BOMB:
                            self.explode_bomb(b)
                        gone = True
                        break
                if not b.armed:
                    o = tanks[b.owner]
                    if b.bounces > 0 or not o.alive or math.hypot(b.x - o.x, b.y - o.y) > hit_r + b.r + 2:
                        b.armed = True
                if self.phase != PHASE_PLAYING:
                    continue
                rr = (hit_r + b.r) ** 2
                for i, t in enumerate(tanks):
                    if not t.alive or (i == b.owner and not b.armed):
                        continue
                    dx, dy = b.x - t.x, b.y - t.y
                    if dx * dx + dy * dy < rr:
                        if not self.can_damage(b.owner, i):
                            continue  # friendly fire off: passes through the teammate
                        if b.kind == K_BOMB:  # a bomb hitting directly both hits and explodes
                            self.hit_tank(i, b.owner)
                            self.explode_bomb(b)
                            gone = True
                        elif self.hit_tank(i, b.owner):
                            gone = True
                        break
            if not gone and not b.dead:
                alive.append(b)
        self.bullets = alive + self.pending
        self.pending = []
        for i, t in enumerate(tanks):
            if t.weapon == PW_FRAG and t.ammo == 0 and self.find_bomb(i) is None:
                self.clear_weapon(t)

    # ---------------------------------------------------------------- missile
    def path_heading(self, x, y, tx, ty):
        """Direction to the center of the next cell on the shortest maze path to the target."""
        direct = math.atan2(ty - y, tx - x)
        tc = self.cell_of(tx, ty)
        dist = self.nav_cache.get(tc)
        if dist is None:
            dist = self.bfs(tc)
            self.nav_cache[tc] = dist
        c = self.cell_of(x, y)
        best, bd = c, int(dist[c[1], c[0]])
        for dc, dr in DIRS:
            if self.open(c[0], c[1], dc, dr):
                n = (c[0] + dc, c[1] + dr)
                dd = int(dist[n[1], n[0]])
                if dd >= 0 and (bd < 0 or dd < bd):
                    best, bd = n, dd
        if best == c:
            return direct
        cx, cy = self.cell_center(best)
        return math.atan2(cy - y, cx - x)

    def search_heading(self, b):
        """Without a lock the missile follows corridors and turns at corners; at junctions it prefers
        directions it has not visited recently (going straight has weight 2) and never turns back."""
        cur = self.cell_of(b.x, b.y)
        if not b.has_wp or (cur != b.wp and cur != b.prev):
            b.has_wp, b.wp, b.prev = True, cur, (-1, -1)
        wx, wy = self.cell_center(b.wp)
        dx, dy = wx - b.x, wy - b.y
        passed = cur == b.wp and dx * b.vx + dy * b.vy <= 0
        if math.hypot(dx, dy) < 10 or passed:
            frm = b.prev
            if frm[0] < 0:  # on the first choice, "coming from" is opposite to the movement
                ang = math.atan2(b.vy, b.vx)
                frm = (b.wp[0] - int(round(math.cos(ang))), b.wp[1] - int(round(math.sin(ang))))
            straight = (2 * b.wp[0] - frm[0], 2 * b.wp[1] - frm[1])
            if b.seen is None:
                b.seen = {}
            b.seen[b.wp] = b.age
            fresh, allc = [], []
            oldest, oldest_t = (-1, -1), math.inf
            for dc, dr in DIRS:
                if not self.open(b.wp[0], b.wp[1], dc, dr):
                    continue
                n = (b.wp[0] + dc, b.wp[1] + dr)
                if n == frm:
                    continue
                w = 2 if n == straight else 1
                t = b.seen.get(n)
                for _ in range(w):
                    allc.append(n)
                    if t is None or b.age - t > 6:
                        fresh.append(n)
                tt = -1 if t is None else t
                if tt < oldest_t:
                    oldest, oldest_t = n, tt
            nxt = frm  # dead end: turn back
            if fresh:
                nxt = fresh[self.rng.randrange(len(fresh))]
            elif allc:
                nxt = oldest
            if not self.inside(nxt):
                nxt = b.wp
            b.prev, b.wp = b.wp, nxt
            wx, wy = self.cell_center(b.wp)
        return math.atan2(wy - b.y, wx - b.x)

    def missile_sees(self, b, t):
        return t.alive and t.passive != PW_INVIS and self.line_clear(b.x, b.y, t.x, t.y, MISSILE_R)

    def update_missile(self, b, dt):
        if b.life <= 0:
            self.add_event("puff", b.x, b.y, b.owner, 0)
            return False
        ang = math.atan2(b.vy, b.vx)
        if b.age > C.missile_straight:
            turn_rate = C.missile_turn_nav
            t = self.tanks[b.target] if b.locked else None
            if b.locked and self.missile_sees(b, t):  # sees the target: turn straight to it
                b.lost, b.has_wp = 0.0, False
                desired = math.atan2(t.y - b.y, t.x - b.x)
                turn_rate = C.missile_turn
            elif b.locked and t.alive:  # out of sight but still locked: follow by path finding
                b.lost += dt
                if b.lost >= C.missile_lose_time:
                    b.locked, b.has_wp = False, False
                    desired = self.search_heading(b)
                else:
                    desired = self.path_heading(b.x, b.y, t.x, t.y)
            else:  # no lock: lock on the first (nearest) tank it sees, including its owner
                b.locked = False
                best, bd = -1, math.inf
                for i, tk in enumerate(self.tanks):
                    if self.can_damage(b.owner, i) and self.missile_sees(b, tk):
                        d = math.hypot(tk.x - b.x, tk.y - b.y)
                        if d < bd:
                            best, bd = i, d
                if best >= 0:
                    tk = self.tanks[best]
                    b.locked, b.target, b.lost, b.has_wp = True, best, 0.0, False
                    desired = math.atan2(tk.y - b.y, tk.x - b.x)
                    turn_rate = C.missile_turn
                else:
                    desired = self.search_heading(b)
            m = turn_rate * dt
            ang += F.clamp(F.norm_angle(desired - ang), -m, m)
        b.vx, b.vy = math.cos(ang) * C.missile_speed, math.sin(ang) * C.missile_speed
        b.x, b.y = self.resolve_circle(b.x + b.vx * dt, b.y + b.vy * dt, b.r)
        if self.phase != PHASE_PLAYING:
            return True
        rr = (C.tank_hit_r + b.r) ** 2
        for i, t in enumerate(self.tanks):
            if not t.alive or (i == b.owner and b.age < C.missile_safe):
                continue
            dx, dy = b.x - t.x, b.y - t.y
            if dx * dx + dy * dy < rr and self.hit_tank(i, b.owner):
                self.add_event("boom", b.x, b.y, b.owner, 0)
                return False
        return True

    # ---------------------------------------------------------------- laser
    def tank_arrays(self):
        tx = np.array([t.x for t in self.tanks], dtype=np.float64)
        ty = np.array([t.y for t in self.tanks], dtype=np.float64)
        alive = np.array([t.alive for t in self.tanks], dtype=np.bool_)
        return tx, ty, alive

    def laser_masks(self, i):
        n = len(self.tanks)
        enemy = np.array([self.is_enemy(i, k) for k in range(n)], dtype=np.bool_)
        dmg = np.array([self.can_damage(i, k) for k in range(n)], dtype=np.bool_)
        return enemy, dmg

    def laser_params(self):
        return (float(C.barrel), float(C.laser_max_len), float(C.laser_turn), float(C.laser_max_bend),
                float(C.laser_cone), float(C.tank_hit_r), float(C.wall_t))

    def laser_path(self, i, tank_xy=None):
        """Laser path and the tank it hits (-1 = none). Passes through walls, bends to the enemy ahead."""
        t = self.tanks[i]
        tx, ty, alive = self.tank_arrays()
        if tank_xy is not None:
            k, x, y = tank_xy
            tx[k], ty[k] = x, y
        enemy, dmg = self.laser_masks(i)
        pts, hit = F.laser_path(self.W, i, float(t.x), float(t.y), float(t.a), tx, ty, alive, enemy, dmg,
                                *self.laser_params())
        return pts, int(hit)

    def fire_laser(self, i):
        pts, hit = self.laser_path(i)
        self.beams.append(Beam(i, pts, C.laser_show))
        if hit >= 0:
            self.hit_tank(hit, i)

    def update_beams(self, dt):
        keep = []
        for b in self.beams:
            b.t -= dt
            if b.t > 0:
                keep.append(b)
        self.beams = keep

    # ---------------------------------------------------------------- mines
    def update_mines(self, dt):
        keep = []
        rr = (C.tank_r + MINE_R) ** 2
        for m in self.mines:
            m.age += dt
            exploded = False
            if m.age >= C.mine_arm and self.phase == PHASE_PLAYING:
                for i, t in enumerate(self.tanks):
                    if not t.alive or not self.can_damage(m.owner, i):
                        continue
                    dx, dy = t.x - m.x, t.y - m.y
                    if dx * dx + dy * dy < rr:
                        self.add_event("boom", m.x, m.y, m.owner, 0)
                        self.hit_tank(i, m.owner)
                        exploded = True
                        break
            if not exploded:
                keep.append(m)
        self.mines = keep

    # ---------------------------------------------------------------- power-ups on the map
    def update_items(self, dt):
        keep = []
        for it in self.items:
            it.life -= dt
            if it.life > 0:
                keep.append(it)
        self.items = keep
        if self.phase != PHASE_PLAYING:
            return
        self.item_timer -= dt
        if self.item_timer <= 0:
            self.item_timer = C.item_min_delay + self.rng.random() * (C.item_max_delay - C.item_min_delay)
            if len(self.items) < C.item_max:
                self.spawn_item()

    def random_power(self):
        total = sum(C.power_weights[k] for k in range(1, PW_COUNT) if C.power_on[k])
        if total == 0:
            return PW_NONE
        n = self.rng.randrange(total)
        for k in range(1, PW_COUNT):
            if not C.power_on[k]:
                continue
            if n < C.power_weights[k]:
                return k
            n -= C.power_weights[k]
        return PW_NONE

    def spawn_item(self):
        kind = self.random_power()
        if kind == PW_NONE:
            return
        cs = C.cell_size
        for _ in range(60):
            x = (self.rng.randrange(self.cols) + 0.5) * cs
            y = (self.rng.randrange(self.rows) + 0.5) * cs
            ok = all(not t.alive or math.hypot(x - t.x, y - t.y) >= 2 * cs for t in self.tanks)
            ok = ok and all(math.hypot(x - it.x, y - it.y) >= cs for it in self.items)
            ok = ok and all(math.hypot(x - m.x, y - m.y) >= cs for m in self.mines)
            if ok:
                self.items.append(Item(x, y, kind, C.item_life))
                return

    def pickup_items(self, i):
        t = self.tanks[i]
        keep = []
        rr = (C.tank_r + ITEM_R * 0.6) ** 2
        for it in self.items:
            dx, dy = t.x - it.x, t.y - it.y
            touching = dx * dx + dy * dy < rr
            can_take = (is_weapon(it.kind) and t.weapon == PW_NONE) or (not is_weapon(it.kind) and t.passive == PW_NONE)
            if touching and can_take:
                self.apply_power(t, it.kind)
                self.add_event("pick", t.x, t.y, i, it.kind)
                continue
            keep.append(it)
        self.items = keep

    @staticmethod
    def apply_power(t, kind):
        if kind in (PW_LASER, PW_FRAG, PW_HOMING):
            t.weapon, t.ammo = kind, 1
        elif kind == PW_GATLING:
            t.weapon, t.ammo = kind, C.gatling_ammo
        elif kind == PW_MINE:
            t.weapon, t.ammo = kind, C.mine_count
        elif kind == PW_SHIELD:
            t.passive, t.ptime = kind, C.shield_time
        elif kind == PW_SPEED:
            t.passive, t.ptime = kind, C.speed_time
        elif kind == PW_INVIS:
            t.passive, t.ptime = kind, C.invis_time
        elif kind == PW_AIM:  # purely visual: the owner's browser draws the bounce path of its next bullet
            t.passive, t.ptime = kind, C.aim_time
        t.wtime, t.wstarted, t.charge = 0.0, False, 0.0

    # ---------------------------------------------------------------- network / players
    def broadcast(self, msg, important):
        sent = []  # in local mode one connection holds two slots: send it each message once
        for p in self.players:
            if p is not None and not any(p is q for q in sent):
                sent.append(p)
                p.send(msg, important)

    def input_slot(self, slot, m):
        """Slot an input message is for. Local mode overrides it (field `p` picks player 1 or 2)."""
        return slot

    def full_json(self):
        """Sent instead of `welcome` when there is no free slot."""
        return '{"t":"full"}'

    def join(self, c):
        with self.mu:
            slot = -1
            for i, p in enumerate(self.players):
                if p is None and not (self.single and i == 1):  # in single player slot 2 is the bot's
                    slot = i
                    break
            if slot < 0:
                return -1
            self.players[slot] = c
            self.inputs[slot] = Input()
            c.send(self.welcome_json(slot), True)
            c.send(self.maze_msg, True)
            # in single player the game starts once the player picks a difficulty (set_level)
            if not self.single and self.players[0] is not None and self.players[1] is not None:
                self.reset_scores()
                self.new_round()
            return slot

    def leave(self, slot, c):
        with self.mu:
            if self.players[slot] is not c:
                return
            self.players[slot] = None
            self.inputs[slot] = Input()
            self.phase = PHASE_WAITING
            self.clear_round_objects()
            self.reset_scores()
            self.winner = -1
            self.self_hit = False
            self.spawn_tanks()
            if self.bot is not None:
                self.bot.reset()

    def set_level(self, slot, c, lvl):
        """Single player: sets the difficulty and starts a new match."""
        with self.mu:
            if self.players[slot] is not c or self.bot is None:
                return
            self.bot.set_level(lvl)
            self.reset_scores()
            self.new_round()

    def set_input(self, slot, c, inp, fire):
        with self.mu:
            if self.players[slot] is not c:
                return
            if fire:
                self.fire_q[slot] = True
            else:
                self.inputs[slot] = inp

    def welcome_json(self, slot):
        m = {"t": "welcome", "id": slot, "lang": i18n.LANG}
        if self.party is not None:
            from .party import PARTY_SLOTS
            m["party"] = True
            m["slots"] = PARTY_SLOTS
        m["cfg"] = {"gatAmmo": C.gatling_ammo, "gatTime": r1(C.gatling_time), "mines": C.mine_count,
                    "shield": r1(C.shield_time), "speed": r1(C.speed_time), "invis": r1(C.invis_time),
                    "aim": r1(C.aim_time),
                    # normal bullet physics, so the aim line can simulate the path exactly like the server
                    "bSpeed": round(C.bullet_speed, 3), "bLife": round(C.bullet_life, 3), "maxB": C.max_bounces,
                    "barrel": round(C.barrel, 4), "tick": TICK_RATE}
        if self.party is not None:  # how tanks look (telling your own tank apart)
            m["cfg"].update({"ring": round(C.party_own_ring_size, 2) if C.party_own_ring else 0,
                             "outline": round(C.party_own_outline, 2), "ownLabel": C.party_own_label,
                             "mateA": round(C.party_mate_alpha, 2), "enemyA": round(C.party_enemy_alpha, 2),
                             "ffaA": round(C.party_ffa_alpha, 2)})
        m["port"] = self.port
        if self.bot is not None:
            m["single"] = True
            m["level"] = self.bot.level
            m["levels"] = i18n.level_names()
        m["ips"] = list(self.ips)
        return dumps(m)

    # ---------------------------------------------------------------- state message
    def state_json(self):
        tanks = []
        for t in self.tanks:
            tanks.append([r1(t.x), r1(t.y), round(t.a, 3), 1 if t.alive else 0, t.weapon, t.ammo,
                          t.passive, r1(t.ptime), round(t.charge, 2)])
        bullets = []
        for b in self.bullets:
            bullets.append([r1(b.x), r1(b.y), b.owner, b.kind, round(math.atan2(b.vy, b.vx), 2),
                            b.target if b.locked else -1, b.id])
        mines = [[r1(m.x), r1(m.y), m.owner, 1 if m.age >= C.mine_arm else 0, 1 if m.age >= C.mine_hide else 0]
                 for m in self.mines]
        items = [[r1(it.x), r1(it.y), it.kind, 1 if it.life < 3 else 0] for it in self.items]
        beams = [[bm.owner, round(bm.t / C.laser_show, 2), [r1(v) for v in bm.pts]] for bm in self.beams]
        aims = []
        for i, t in enumerate(self.tanks):
            if t.alive and t.charge > 0:
                pts, _ = self.laser_path(i)
                aims.append([i, [r1(v) for v in pts]])
        m = {
            "t": "state", "phase": self.phase, "maze": self.maze_id,
            "st": round((time.perf_counter() - self.start) * 1000, 1),
            "timer": round(self.timer, 2), "winner": self.winner, "selfHit": self.self_hit,
            "score": list(self.score),
            "players": [self.players[i] is not None or self.bots[i] is not None for i in range(len(self.players))],
            "part": list(self.part),
            "tanks": tanks, "bullets": bullets, "mines": mines, "items": items, "beams": beams, "aims": aims,
        }
        if self.party is not None:
            m["party"] = self.party_state()
        m["fx"] = [[e.id, e.kind, r1(e.x), r1(e.y), e.a, e.b] for e in self.events]
        return dumps(m)

    # in party mode party.py provides these methods
    def party_step(self, dt):
        return False

    def party_new_round(self):
        pass

    def party_tank_hit(self, i, owner):
        pass

    def party_state(self):
        return {}
