"""Computer player (bot) — the opponent in single player and the bots in party mode.

The bot always knows where its target is, but cannot see an invisible target: it then goes to the last
place it saw it and searches around. All of the bot's computations use the game's own physics functions
(step_bounce, sim_move, laser_path), so its bounce-shot and dodge predictions match the game exactly.

Every step, in order:
 1. Perception: target position/velocity, mines it has seen.
 2. Decision: use the special weapon if it has one; otherwise look for a normal shot (direct or bounced);
    with no shot, path-find through the maze to a goal (power-up, player or search point).
 3. Safety: if the planned move would run into a bullet/laser/mine, pick the safest maneuver instead.
 4. Unstick: if it is stuck against a wall, back out.
"""

import math
from dataclasses import dataclass

import numpy as np

from . import physics as F
from .settings import (C, TICK_RATE, GATLING_R, BOMB_R, MISSILE_R, MINE_R,
                      PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, PW_SPEED, PW_INVIS)
from .game import Input, Tank, is_weapon, K_NORMAL, K_MISSILE, PHASE_PLAYING, PHASE_ROUNDOVER

INF = math.inf


@dataclass
class BotLevel:
    name: str
    react: float      # delay before noticing a shot opportunity and firing (s)
    tol: float        # aiming tolerance (pixels): bigger = more misses
    max_bounce: int   # most bounces it plans with
    lead: float       # how far ahead (s) it predicts the target's movement
    dodge: float      # time to notice an incoming bullet (s); <0 = does not dodge
    plan: float       # interval between shot-angle plans (s)
    smart: bool       # uses power-ups tactically
    item_range: int   # longest path (cells) it takes to pick up a power-up
    fire_gap: float   # extra wait between shots (s)


BOT_LEVELS = [
    BotLevel("Easy", 0.7, 14, 0, 0, 0.55, 0.45, False, 3, 0.6),
    BotLevel("Medium", 0.4, 7, 1, 0.3, 0.35, 0.3, False, 5, 0.3),
    BotLevel("Hard", 0.2, 2.5, 3, 0.5, 0.18, 0.15, True, 7, 0.1),
    BotLevel("Very Hard", 0.08, 0, 5, 0.6, 0.06, 0.1, True, 10, 0),
]

# Without numba (plain Python) shot planning is coarser so the game stays smooth.
PLAN_K = 58 if F.HAVE_NUMBA else 40
PLAN_STRIDE = 1

DODGE_MOVES = [
    Input(u=True), Input(d=True), Input(l=True, u=True), Input(r=True, u=True),
    Input(l=True, d=True), Input(r=True, d=True), Input(), Input(l=True), Input(r=True),
]


@dataclass
class ShotKind:
    speed: float
    r: float
    life: float
    tol: float  # added to the level's tolerance (e.g. a bomb explosion covers a wide area)


def dist(ax, ay, bx, by):
    return math.hypot(ax - bx, ay - by)


def mine_key(m):
    return (int(m.x * 10), int(m.y * 10))


class Bot:
    def __init__(self, bid, level, rng):
        self.id = bid
        self.rng = rng
        self.t = 0.0
        self.set_level(level)
        self.reset()

    def set_level(self, l):
        l = max(0, min(len(BOT_LEVELS) - 1, int(l)))
        self.level, self.lvl = l, BOT_LEVELS[l]

    def reset(self):
        # perception
        self.visible = False
        self.has_last = False
        self.last_x = self.last_y = 0.0
        self.prev_x = self.prev_y = 0.0
        self.prev_ok = False
        self.pvx = self.pvy = 0.0
        self.seen_mines = set()
        self.wander_goal = (0, 0)
        self.wander_ok = False
        self.goal_is_player = False
        self.target = -1
        self.target_t = 0.0
        self.laser_from = -1
        # path
        self.path = []
        self.path_for = (-1, -1)
        self.path_age = 0.0
        # shooting
        self.plan_t = 0.0
        self.aiming = False
        self.aim_ang = 0.0
        self.aim_until = 0.0
        self.sol_since = -1.0
        self.next_fire = 0.0
        self.bomb_min = INF
        self.last_shot = (0.0, 0.0, 0.0, 0.0, 0.0)  # bot x, y, angle, target x, y
        self.has_shot = False
        # dodging
        self.dodge_t = 0.0
        self.dodge_in = Input()
        # getting unstuck
        self.stuck_t = 0.0
        self.sx = self.sy = 0.0
        self.unstick_t = 0.0
        self.unstick_in = Input()

    # ---------------------------------------------------------------- main loop
    def think(self, g, dt):
        self.t += dt
        g.inputs[self.id] = Input()
        if g.phase != PHASE_PLAYING and g.phase != PHASE_ROUNDOVER:
            return
        me = g.tanks[self.id]
        if not me.alive:
            return
        self.pick_target(g, me)
        pl = g.tanks[self.target] if self.target >= 0 else Tank()  # no target: an invisible dummy
        self.perceive(g, pl, dt)
        inp, fire = self.decide(g, me, pl, dt)
        if self.lvl.dodge >= 0 or self.own_mine_danger(g, me):
            inp, fire = self.safety(g, me, pl, inp, fire, dt)
        inp = self.unstick(me, inp, dt)
        g.inputs[self.id] = inp
        if fire:
            g.fire_q[self.id] = True

    def pick_target(self, g, me):
        """Picks the nearest (by maze path) visible living enemy as the target.
        With no visible enemy it keeps the previous target (to search where it was last seen)."""
        cur = self.target
        cur_ok = 0 <= cur < len(g.tanks) and g.tanks[cur].alive and g.is_enemy(self.id, cur)
        if cur_ok and g.tanks[cur].passive != PW_INVIS and self.t - self.target_t < 0.4:
            return
        self.target_t = self.t
        d = g.bfs(g.cell_of(me.x, me.y))
        best, bd = -1, 1 << 30
        for k, t in enumerate(g.tanks):
            if not t.alive or not g.is_enemy(self.id, k) or t.passive == PW_INVIS:
                continue
            c = g.cell_of(t.x, t.y)
            dd = int(d[c[1], c[0]])
            if dd < 0:
                dd = 1 << 20
            if dd < bd:
                best, bd = k, dd
        if best < 0:
            if not cur_ok:
                self.target = -1
            return
        if best != cur:
            self.target = best
            self.prev_ok, self.pvx, self.pvy = False, 0.0, 0.0
            self.aiming, self.sol_since = False, -1.0

    def perceive(self, g, pl, dt):
        self.visible = pl.alive and pl.passive != PW_INVIS
        if self.visible:
            if self.prev_ok and dt > 0:
                vx, vy = (pl.x - self.prev_x) / dt, (pl.y - self.prev_y) / dt
                self.pvx = self.pvx * 0.6 + vx * 0.4
                self.pvy = self.pvy * 0.6 + vy * 0.4
            self.prev_x, self.prev_y, self.prev_ok = pl.x, pl.y, True
            self.last_x, self.last_y, self.has_last = pl.x, pl.y, True
            self.wander_ok = False
        else:
            self.prev_ok = False
            self.pvx = self.pvy = 0.0
        # sees and remembers its own and its teammates' mines, and opponents' mines that are not hidden yet
        for m in g.mines:
            if m.owner == self.id or g.same_team(m.owner, self.id) or m.age < C.mine_hide:
                self.seen_mines.add(mine_key(m))

    def known_mines(self, g):
        return [m for m in g.mines if mine_key(m) in self.seen_mines and g.can_damage(m.owner, self.id)]

    def decide(self, g, me, pl, dt):
        if me.weapon != PW_NONE:
            inp, fire, handled = self.use_weapon(g, me, pl, dt)
            if handled:
                return inp, fire
            # The power-up waits for ideal conditions, but the target is in sight and close: use it anyway.
            if self.visible and dist(me.x, me.y, pl.x, pl.y) < 5 * C.cell_size and g.line_clear(me.x, me.y, pl.x, pl.y, 2):
                ang = math.atan2(pl.y - me.y, pl.x - me.x)
                inp = self.turn_toward(me, ang)
                if not inp.empty():
                    return inp, False
                if me.weapon == PW_MINE or g.barrel_clear(me, 4):
                    return Input(), True
        if self.visible and me.weapon == PW_NONE:
            sk = ShotKind(C.bullet_speed, C.bullet_r, C.bullet_life, 0)
            inp, fire, ok = self.shoot(g, me, pl, sk, False)
            if ok:
                return inp, fire
        else:
            self.aiming, self.sol_since = False, -1.0
        return self.move(g, me, pl, dt), False

    # ---------------------------------------------------------------- shooting
    def shot_args(self, g, me, sk):
        """Other tanks in the way, for sim_shot/plan_shot (oflag: 1 good, 2 bad)."""
        ox, oy, of = [], [], []
        for k, o in enumerate(g.tanks):
            if k == self.id or k == self.target or not o.alive or not g.can_damage(self.id, k):
                continue
            ox.append(o.x)
            oy.append(o.y)
            of.append(1 if g.is_enemy(self.id, k) and o.passive != PW_INVIS else 2)
        maxb = min(self.lvl.max_bounce, C.max_bounces)
        life = sk.life if F.HAVE_NUMBA else min(sk.life, 1.5)  # plain Python: shorter simulation
        return (float(sk.speed), float(sk.r), float(life), float(C.barrel),
                float(C.tank_hit_r + sk.r + self.lvl.tol + sk.tol), float(C.tank_hit_r + sk.r + 2),
                int(maxb), float(self.lvl.lead)), \
            (np.array(ox, dtype=np.float64), np.array(oy, dtype=np.float64), np.array(of, dtype=np.int8),
             float(C.tank_hit_r + sk.r), float(TICK_RATE))

    def sim_shot(self, g, me, ang, sk, tx, ty, tvx, tvy):
        a, o = self.shot_args(g, me, sk)
        return F.sim_shot(g.W, float(me.x), float(me.y), float(ang), *a,
                          float(tx), float(ty), float(tvx), float(tvy), *o)

    def shoot(self, g, me, pl, sk, hold):
        """Fires (after the reaction time) if the current angle hits; otherwise scans the angles reachable
        by turning and aims at the fastest hitting one. ok=False: no shot, the bot should move."""
        tx, ty, tvx, tvy = pl.x, pl.y, self.pvx, self.pvy
        if not hold and not self.can_fire_normal(g):
            self.aiming, self.sol_since = False, -1.0
            return Input(), False, False  # bullet limit reached: move closer instead of waiting
        _, ok = self.sim_shot(g, me, me.a, sk, tx, ty, tvx, tvy)
        if ok and not self.same_miss(me, pl):
            self.aiming = False
            if self.sol_since < 0:
                self.sol_since = self.t
            if self.t - self.sol_since >= self.lvl.react and self.t >= self.next_fire and me.cooldown <= 0:
                if not hold:
                    self.next_fire = self.t + C.fire_cooldown + self.lvl.fire_gap
                    self.last_shot, self.has_shot = (me.x, me.y, me.a, pl.x, pl.y), True
                return Input(f=hold), True, True
            return Input(f=hold and self.t - self.sol_since >= self.lvl.react), False, True
        elif ok:
            self.sol_since = -1.0
            return Input(), False, False  # this exact shot already missed: change position
        self.sol_since = -1.0

        step = C.turn_speed / TICK_RATE
        if self.t >= self.plan_t:
            self.plan_t = self.t + self.lvl.plan
            self.aiming = False
            a, o = self.shot_args(g, me, sk)
            found, ang = F.plan_shot(g.W, float(me.x), float(me.y), float(me.a), float(step * PLAN_STRIDE),
                                     PLAN_K // PLAN_STRIDE, *a, float(tx), float(ty), float(tvx), float(tvy), *o)
            if found:
                self.aim_ang, self.aiming = float(ang), True
            self.aim_until = self.t + 1.2
        if self.aiming and self.t < self.aim_until:
            d = F.norm_angle(self.aim_ang - me.a)
            if abs(d) < step * 0.5:
                self.aiming = False
                self.plan_t = 0.0  # arrived but not quite on target: plan again right away
                return Input(), False, True
            return (Input(r=True) if d > 0 else Input(l=True)), False, True
        self.aiming = False
        return Input(), False, False

    def same_miss(self, me, pl):
        """Did it already fire from the same spot at the same angle at a target that has not moved?"""
        if not self.has_shot:
            return False
        s = self.last_shot
        return (dist(me.x, me.y, s[0], s[1]) < 4 and abs(F.norm_angle(me.a - s[2])) < 0.02
                and dist(pl.x, pl.y, s[3], s[4]) < 4)

    def can_fire_normal(self, g):
        n = sum(1 for b in g.bullets if b.owner == self.id and b.kind == K_NORMAL and not b.dead)
        return n < C.max_bullets

    @staticmethod
    def turn_toward(me, ang):
        d = F.norm_angle(ang - me.a)
        step = C.turn_speed / TICK_RATE
        if d > step * 0.5:
            return Input(r=True)
        if d < -step * 0.5:
            return Input(l=True)
        return Input()

    # ---------------------------------------------------------------- special weapons
    def use_weapon(self, g, me, pl, dt):
        w = me.weapon
        if w == PW_LASER:
            if not self.visible:
                return Input(), False, False
            ang = math.atan2(pl.y - me.y, pl.x - me.x)
            if me.charge > 0:  # keep facing the target while aiming
                return self.turn_toward(me, ang), False, True
            if dist(me.x, me.y, pl.x, pl.y) > C.laser_max_len * 0.95:
                return Input(), False, False
            inp = self.turn_toward(me, ang)
            if not inp.empty():
                return inp, False, True
            _, hit = g.laser_path(self.id)
            if hit >= 0 and g.is_enemy(self.id, hit):
                if self.sol_since < 0:
                    self.sol_since = self.t
                if self.t - self.sol_since >= self.lvl.react:
                    self.sol_since = -1.0
                    return Input(), True, True
                return Input(), False, True
            return Input(), False, False

        if w == PW_GATLING:
            if not self.visible:
                return Input(), False, False
            return self.shoot(g, me, pl, ShotKind(C.gatling_speed, GATLING_R, C.gatling_life, 3), True)

        if w == PW_FRAG:
            bm = g.find_bomb(self.id)
            if bm is not None:
                tx, ty = (pl.x, pl.y) if self.visible else (self.last_x, self.last_y)
                dP, dMe = dist(bm.x, bm.y, tx, ty), dist(bm.x, bm.y, me.x, me.y)
                trigger = dP < 40
                if self.lvl.smart:  # detonate once the bomb passes its closest point and moves away
                    trigger = trigger or (self.bomb_min < 90 and dP > self.bomb_min + 10)
                if dP < self.bomb_min:
                    self.bomb_min = dP
                if trigger and dMe > 70:
                    return Input(), True, True
                return self.move(g, me, pl, dt), False, True
            self.bomb_min = INF
            if not self.visible:
                return Input(), False, False
            tol = 35.0 if self.lvl.smart else 15.0  # shards scatter on explosion, passing close is enough
            return self.shoot(g, me, pl, ShotKind(C.bomb_speed, BOMB_R, C.bomb_fuse, tol), False)

        if w == PW_HOMING:
            # The missile finds its way through the maze: turn to the first corridor of the path and fire.
            if not self.has_last:
                return Input(), False, False
            tx, ty = (pl.x, pl.y) if self.visible else (self.last_x, self.last_y)
            path = self.find_path(g, g.cell_of(me.x, me.y), g.cell_of(tx, ty), None)
            reach = int(C.missile_speed * C.missile_life * 0.6 / C.cell_size)
            if not path or len(path) > reach:
                return Input(), False, False
            ang = math.atan2(ty - me.y, tx - me.x)
            if not g.line_clear(me.x, me.y, tx, ty, MISSILE_R) and len(path) > 1:
                cx, cy = g.cell_center(path[1])
                ang = math.atan2(cy - me.y, cx - me.x)
            inp = self.turn_toward(me, ang)
            if not inp.empty():
                return inp, False, True
            if g.barrel_clear(me, MISSILE_R):
                return Input(), True, True
            return Input(), False, False

        if w == PW_MINE:
            # Drop it when the target is near (and the bot is on its path), then move away.
            if not self.has_last:
                return Input(), False, False
            tx, ty = self.last_x, self.last_y
            path = self.find_path(g, g.cell_of(me.x, me.y), g.cell_of(tx, ty), None)
            near = bool(path) and len(path) <= 5
            if self.lvl.smart:
                near = near and not g.line_clear(me.x, me.y, tx, ty, 2)  # out of sight, around a corner
            if near and any(dist(m.x, m.y, me.x, me.y) < C.cell_size for m in g.mines):
                near = False  # no second mine in the same spot
            if near:
                return self.move(g, me, pl, dt), True, True
            return Input(), False, False
        return Input(), False, False

    # ---------------------------------------------------------------- movement
    @staticmethod
    def can_take(me, kind):
        return me.weapon == PW_NONE if is_weapon(kind) else me.passive == PW_NONE

    def blocked_cells(self, g):
        """Cells with known mines (avoided when path-finding)."""
        bl = np.zeros((g.rows, g.cols), dtype=np.uint8)
        for m in self.known_mines(g):
            c, r = g.cell_of(m.x, m.y)
            bl[r, c] = 1
        return bl

    def find_path(self, g, frm, to, blocked):
        """Shortest path by BFS (start and goal included). Empty list if there is none."""
        if blocked is None:
            blocked = np.zeros((g.rows, g.cols), dtype=np.uint8)
        p = F.find_path(g.east, g.south, g.cols, g.rows, frm[0], frm[1], to[0], to[1], blocked)
        return [(int(c), int(r)) for c, r in p]

    def move(self, g, me, pl, dt):
        gx, gy = self.choose_goal(g, me, pl)
        return self.navigate(g, me, gx, gy, dt)

    def choose_goal(self, g, me, pl):
        """Go to a nearby power-up if there is one, otherwise to the target (or where it was last seen / search)."""
        my_cell = g.cell_of(me.x, me.y)
        blocked = self.blocked_cells(g)
        best_d, gx, gy = self.lvl.item_range + 1, 0.0, 0.0
        pl_d = 1 << 30
        if self.visible:
            p = self.find_path(g, g.cell_of(pl.x, pl.y), my_cell, None)
            if p:
                pl_d = len(p)
        for it in g.items:
            if not self.can_take(me, it.kind):
                continue
            p = self.find_path(g, my_cell, g.cell_of(it.x, it.y), blocked)
            if not p:
                continue
            d = len(p)
            if d < best_d and (d <= 2 or pl_d > 3):  # do not wander off for a power-up when the target is close
                best_d, gx, gy = d, it.x, it.y
        self.goal_is_player = False
        if best_d <= self.lvl.item_range:
            return gx, gy
        if self.visible:
            self.goal_is_player = True
            return pl.x, pl.y
        if self.has_last and not self.wander_ok and dist(me.x, me.y, self.last_x, self.last_y) > C.cell_size * 0.5:
            return self.last_x, self.last_y
        # Search: visit random cells around the place the target was last seen.
        if not self.wander_ok or g.cell_of(me.x, me.y) == self.wander_goal:
            center = g.cell_of(self.last_x, self.last_y) if self.has_last else my_cell
            d = g.bfs(center)
            rs, cs = np.nonzero((d >= 2) & (d <= 6))
            if len(rs):
                j = self.rng.randrange(len(rs))
                self.wander_goal, self.wander_ok = (int(cs[j]), int(rs[j])), True
        return g.cell_center(self.wander_goal)

    def navigate(self, g, me, gx, gy, dt):
        """Path-find to the goal; drive towards the furthest visible point of the path."""
        my_cell, goal = g.cell_of(me.x, me.y), g.cell_of(gx, gy)
        self.path_age += dt
        if goal != self.path_for or self.path_age > 0.3 or not self.path or self.path[0] != my_cell:
            self.path = self.find_path(g, my_cell, goal, self.blocked_cells(g))
            if not self.path:  # no path because of mines: try again ignoring them
                self.path = self.find_path(g, my_cell, goal, None)
            self.path_for, self.path_age = goal, 0.0
        tx, ty = gx, gy
        if len(self.path) > 1:
            tx, ty = g.cell_center(self.path[1])
            last = len(self.path) - 1
            for i in range(min(5, last), 0, -1):
                px, py = (gx, gy) if i == last else g.cell_center(self.path[i])
                if g.line_clear(me.x, me.y, px, py, C.tank_r + 1.5):
                    tx, ty = px, py
                    break
        stop = 3.0
        if self.goal_is_player and tx == gx and ty == gy:
            stop = 2 * C.tank_r + 8  # do not ram and push the target, stop outside contact distance
        return self.steer(me, tx, ty, stop)

    def steer(self, me, tx, ty, stop):
        ang = math.atan2(ty - me.y, tx - me.x)
        inp = self.turn_toward(me, ang)
        if dist(me.x, me.y, tx, ty) < stop:
            return inp
        if abs(F.norm_angle(ang - me.a)) < 0.6:
            inp.u = True
        return inp

    def unstick(self, me, inp, dt):
        if self.unstick_t > 0:
            self.unstick_t -= dt
            return self.unstick_in.copy()
        if not inp.u and not inp.d:
            self.stuck_t, self.sx, self.sy = 0.0, me.x, me.y
            return inp
        self.stuck_t += dt
        if dist(me.x, me.y, self.sx, self.sy) > 6:
            self.stuck_t, self.sx, self.sy = 0.0, me.x, me.y
        elif self.stuck_t > 0.7:
            self.unstick_t, self.stuck_t = 0.35, 0.0
            left = self.rng.randrange(2) == 0
            self.unstick_in = Input(d=True, l=left, r=not left)
        return inp

    # ---------------------------------------------------------------- dodging
    def own_mine_danger(self, g, me):
        return any(dist(m.x, m.y, me.x, me.y) < C.tank_r + MINE_R + 20 for m in g.mines)

    def threats(self, g, me):
        """Bullets the bot has noticed that could reach it soon."""
        out = []
        react = max(self.lvl.dodge, 0)
        for bl in g.bullets:
            if bl.dead or not g.can_damage(bl.owner, self.id):
                continue
            if bl.owner != self.id and bl.age < react:
                continue  # not noticed yet
            if bl.owner == self.id and not bl.armed and bl.kind != K_MISSILE:
                continue  # its own bullet has not left the barrel yet
            sp = math.hypot(bl.vx, bl.vy)
            if dist(bl.x, bl.y, me.x, me.y) - sp * 0.7 > 40:
                continue
            out.append(bl)
        return out

    def safety(self, g, me, pl, inp, fire, dt):
        if self.dodge_t > 0:
            self.dodge_t -= dt
            return self.dodge_in.copy(), False
        threats = self.threats(g, me) if self.lvl.dodge >= 0 else []
        mines = self.known_mines(g)
        # the enemy laser that will fire soonest (if it noticed the aiming)
        laser_t = 0.0
        for k, o in enumerate(g.tanks):
            if not o.alive or not g.is_enemy(self.id, k) or o.charge <= 0 or not g.can_damage(k, self.id):
                continue
            if o.passive == PW_INVIS and not self.lvl.smart:
                continue
            if self.lvl.dodge >= 0 and o.charge < C.laser_charge - self.lvl.dodge and (laser_t == 0 or o.charge < laser_t):
                laser_t, self.laser_from = o.charge, k
        if not threats and laser_t == 0 and not self.own_mine_danger(g, me):
            return inp, fire

        # pass the threats to the numba kernel as arrays
        bx = np.array([b.x for b in threats], dtype=np.float64)
        by = np.array([b.y for b in threats], dtype=np.float64)
        bvx = np.array([b.vx for b in threats], dtype=np.float64)
        bvy = np.array([b.vy for b in threats], dtype=np.float64)
        br = np.array([b.r for b in threats], dtype=np.float64)
        bmis = np.array([b.kind == K_MISSILE for b in threats], dtype=np.bool_)
        mx = np.array([m.x for m in mines], dtype=np.float64)
        my = np.array([m.y for m in mines], dtype=np.float64)
        mage = np.array([m.age for m in mines], dtype=np.float64)
        tx, ty, alive = g.tank_arrays()
        laser_step, ls, lsx, lsy, lsa = -1, 0, 0.0, 0.0, 0.0
        if laser_t > 0:
            laser_step = int(laser_t * TICK_RATE)
            ls = self.laser_from
            o = g.tanks[ls]
            lsx, lsy, lsa = float(o.x), float(o.y), float(o.a)
            lenemy, ldmg = g.laser_masks(ls)
        else:
            lenemy, ldmg = alive, alive
        lparams = np.array(g.laser_params(), dtype=np.float64)
        mul = float(C.speed_mul if me.passive == PW_SPEED else 1.0)
        P = g.phys()

        def clearance(c):
            return F.clearance(g.W, P, float(me.x), float(me.y), float(me.a), c.u, c.d, c.l, c.r, mul,
                               bx, by, bvx, bvy, br, bmis, mx, my, mage, float(C.mine_arm),
                               float(C.tank_hit_r), float(C.tank_r), float(MINE_R),
                               laser_step, self.id, ls, lsx, lsy, lsa, tx, ty, alive, lenemy, ldmg,
                               lparams, float(TICK_RATE))

        base = clearance(inp)
        if base > 3:
            return inp, fire
        best, best_c = inp, base
        for c in DODGE_MOVES:
            v = clearance(c)
            if v > best_c + 0.5:
                best, best_c = c, v
        if best is not inp:
            self.dodge_t, self.dodge_in = 0.12, best.copy()
            self.aiming = False
            return best.copy(), False
        return inp, fire
