"""Physics core: wall collisions, bouncing, tank movement, line of sight, laser path, path finding
and the bot's heavy computations (bounce-shot planning, dodge simulation).

With numba installed these functions are compiled to machine code. Without numba the same code runs
as plain Python (the game still works; bots compute less, see bot.py).

World data is passed to every function as the tuple W = (walls, gstart, gidx, cols, rows, cell):
  walls : (M,4) float64  one [x, y, w, h] per wall
  gstart, gidx : per cell, the walls touching that cell (CSR layout)
"""

import math
import os

import numpy as np

from .i18n import t

try:
    if os.environ.get("LABIRENT_NUMBA", "1") == "0":  # for tests: disable numba
        raise ImportError
    from numba import njit
    HAVE_NUMBA = True
except Exception:  # no numba: plain Python
    HAVE_NUMBA = False

    def njit(*args, **kwargs):
        if len(args) == 1 and callable(args[0]) and not kwargs:
            return args[0]

        def deco(f):
            return f
        return deco


DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


# ---------------------------------------------------------------- basic helpers

@njit(cache=True)
def clamp(v, lo, hi):
    if v < lo:
        return lo
    if v > hi:
        return hi
    return v


@njit(cache=True)
def norm_angle(a):
    tp = 2 * math.pi
    a = a - tp * math.trunc(a / tp)  # same as C/Go fmod (keeps the sign)
    if a > math.pi:
        a -= 2 * math.pi
    elif a < -math.pi:
        a += 2 * math.pi
    return a


@njit(cache=True)
def bucket_range(lo, hi, n, cell):
    a = int(math.floor(lo / cell))
    b = int(math.floor(hi / cell))
    if a < 0:
        a = 0
    if b > n - 1:
        b = n - 1
    if a > n - 1:
        a = n - 1
    if b < 0:
        b = 0
    return a, b


def build_wall_grid(walls, cols, rows, cell):
    """For every cell, the walls touching that cell (CSR)."""
    buckets = [[] for _ in range(cols * rows)]
    for i in range(len(walls)):
        x, y, w, h = walls[i]
        c0, c1 = bucket_range(x, x + w, cols, cell)
        r0, r1 = bucket_range(y, y + h, rows, cell)
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                buckets[r * cols + c].append(i)
    gstart = np.zeros(cols * rows + 1, dtype=np.int32)
    flat = []
    for k, b in enumerate(buckets):
        gstart[k + 1] = gstart[k] + len(b)
        flat.extend(b)
    gidx = np.array(flat, dtype=np.int32) if flat else np.zeros(0, dtype=np.int32)
    return gstart, gidx


# ---------------------------------------------------------------- wall collisions

@njit(cache=True)
def circle_hits_wall(W, x, y, r):
    walls, gs, gi, cols, rows, cell = W
    c0, c1 = bucket_range(x - r, x + r, cols, cell)
    r0, r1 = bucket_range(y - r, y + r, rows, cell)
    rr = r * r
    for row in range(r0, r1 + 1):
        for col in range(c0, c1 + 1):
            k = row * cols + col
            for j in range(gs[k], gs[k + 1]):
                w = gi[j]
                wx = walls[w, 0]
                wy = walls[w, 1]
                dx = x - clamp(x, wx, wx + walls[w, 2])
                dy = y - clamp(y, wy, wy + walls[w, 3])
                if dx * dx + dy * dy < rr:
                    return True
    return False


if not HAVE_NUMBA:
    # In plain Python, indexing numpy elements one by one is slow: this version converts the walls to
    # per-cell Python lists (cached) and does the same computation much faster.
    _cell_cache = {}

    def _cells(W):
        walls, gs, gi, cols, rows, cell = W
        key = id(walls)
        ent = _cell_cache.get(key)
        if ent is None or ent[0] is not walls:
            wl = walls.tolist()
            gsl, gil = gs.tolist(), gi.tolist()
            cells = [[(wl[gil[j]][0], wl[gil[j]][1], wl[gil[j]][0] + wl[gil[j]][2], wl[gil[j]][1] + wl[gil[j]][3])
                      for j in range(gsl[k], gsl[k + 1])] for k in range(cols * rows)]
            if len(_cell_cache) > 8:
                _cell_cache.clear()
            ent = (walls, cells)
            _cell_cache[key] = ent
        return ent[1]

    def circle_hits_wall(W, x, y, r):  # noqa: F811
        cells = _cells(W)
        cols, rows, cell = W[3], W[4], W[5]
        c0 = int((x - r) // cell)
        c1 = int((x + r) // cell)
        r0 = int((y - r) // cell)
        r1 = int((y + r) // cell)
        if c0 < 0:
            c0 = 0
        if r0 < 0:
            r0 = 0
        if c1 > cols - 1:
            c1 = cols - 1
        if r1 > rows - 1:
            r1 = rows - 1
        if c0 > c1:
            c0 = c1 = (0 if c1 < 0 else c0 if c0 <= cols - 1 else cols - 1)
        if r0 > r1:
            r0 = r1 = (0 if r1 < 0 else r0 if r0 <= rows - 1 else rows - 1)
        rr = r * r
        for row in range(r0, r1 + 1):
            base = row * cols
            for col in range(c0, c1 + 1):
                for x0, y0, x1, y1 in cells[base + col]:
                    dx = x - (x0 if x < x0 else x1 if x > x1 else x)
                    dy = y - (y0 if y < y0 else y1 if y > y1 else y)
                    if dx * dx + dy * dy < rr:
                        return True
        return False


@njit(cache=True)
def resolve_circle(W, x, y, r):
    """Pushes a circle out of the walls."""
    walls, gs, gi, cols, rows, cell = W
    for _ in range(4):
        moved = False
        c0, c1 = bucket_range(x - r - 1, x + r + 1, cols, cell)
        r0, r1 = bucket_range(y - r - 1, y + r + 1, rows, cell)
        for row in range(r0, r1 + 1):
            for col in range(c0, c1 + 1):
                k = row * cols + col
                for j in range(gs[k], gs[k + 1]):
                    w = gi[j]
                    wx, wy, ww, wh = walls[w, 0], walls[w, 1], walls[w, 2], walls[w, 3]
                    cx = clamp(x, wx, wx + ww)
                    cy = clamp(y, wy, wy + wh)
                    dx = x - cx
                    dy = y - cy
                    d2 = dx * dx + dy * dy
                    if d2 >= r * r:
                        continue
                    moved = True
                    if d2 > 1e-9:
                        d = math.sqrt(d2)
                        push = r - d
                        x += dx / d * push
                        y += dy / d * push
                    else:  # center inside the wall: leave by the shortest way
                        left = x - wx
                        right = wx + ww - x
                        top = y - wy
                        bottom = wy + wh - y
                        m = min(min(left, right), min(top, bottom))
                        if m == left:
                            x = wx - r
                        elif m == right:
                            x = wx + ww + r
                        elif m == top:
                            y = wy - r
                        else:
                            y = wy + wh + r
        if not moved:
            break
    return x, y


@njit(cache=True)
def step_bounce(W, x, y, vx, vy, r, sdt):
    """Advances a bullet by one sub-step; bounces on the matching axis when it hits a wall.
    The bot simulates its shots with this same function (identical to the game)."""
    bounced = False
    x += vx * sdt
    if circle_hits_wall(W, x, y, r):
        x -= vx * sdt
        vx = -vx
        bounced = True
    y += vy * sdt
    if circle_hits_wall(W, x, y, r):
        y -= vy * sdt
        vy = -vy
        bounced = True
    return x, y, vx, vy, bounced


@njit(cache=True)
def barrel_clear(W, tx, ty, ta, barrel, r):
    """True if the barrel tip is not inside/behind a wall."""
    dx = math.cos(ta)
    dy = math.sin(ta)
    samples = 6
    for s in range(1, samples + 1):
        f = s / samples
        rr = 1.0
        if s == samples:
            rr = r
        if circle_hits_wall(W, tx + dx * barrel * f, ty + dy * barrel * f, rr):
            return False
    return True


@njit(cache=True)
def sim_move(W, P, x, y, a, u, d, l, rgt, mul, dt):
    """One movement step of a tank. P = (turn_speed, tank_speed, back_speed, tank_r)."""
    turn_speed, tank_speed, back_speed, tank_r = P
    turn = 0.0
    if l:
        turn -= 1
    if rgt:
        turn += 1
    a = norm_angle(a + turn * turn_speed * (1 + (mul - 1) * 0.4) * dt)
    sp = 0.0
    if u:
        sp += tank_speed
    if d:
        sp -= back_speed
    if sp != 0:
        x += math.cos(a) * sp * mul * dt
        y += math.sin(a) * sp * mul * dt
        x, y = resolve_circle(W, x, y, tank_r)
    return x, y, a


@njit(cache=True)
def line_clear(W, x1, y1, x2, y2, r):
    d = math.hypot(x2 - x1, y2 - y1)
    n = int(d / 3) + 1
    for s in range(n + 1):
        f = s / n
        if circle_hits_wall(W, x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, r):
            return False
    return True


# ---------------------------------------------------------------- maze paths

@njit(cache=True)
def open_dir(east, south, cols, rows, c, r, dc, dr):
    """Is there a passage from cell (c,r) in direction (dc,dr)?"""
    nc = c + dc
    nr = r + dr
    if nc < 0 or nc >= cols or nr < 0 or nr >= rows:
        return False
    if dc == 1:
        return east[r, c] == 0
    if dc == -1:
        return east[r, nc] == 0
    if dr == 1:
        return south[r, c] == 0
    return south[nr, c] == 0


@njit(cache=True)
def bfs(east, south, cols, rows, sc, sr):
    dist = np.full((rows, cols), -1, dtype=np.int32)
    qc = np.empty(rows * cols, dtype=np.int32)
    qr = np.empty(rows * cols, dtype=np.int32)
    dist[sr, sc] = 0
    qc[0] = sc
    qr[0] = sr
    head = 0
    tail = 1
    while head < tail:
        c = qc[head]
        r = qr[head]
        head += 1
        for k in range(4):
            dc = (1, -1, 0, 0)[k]
            dr = (0, 0, 1, -1)[k]
            if open_dir(east, south, cols, rows, c, r, dc, dr):
                nc = c + dc
                nr = r + dr
                if dist[nr, nc] < 0:
                    dist[nr, nc] = dist[r, c] + 1
                    qc[tail] = nc
                    qr[tail] = nr
                    tail += 1
    return dist


@njit(cache=True)
def find_path(east, south, cols, rows, fc, fr, tc, tr, blocked):
    """Shortest path by BFS (start and goal included) as an (n,2) [column, row] array.
    Blocked cells (except start/goal) are avoided. Empty array if there is no path."""
    empty = np.zeros((0, 2), dtype=np.int32)
    if fc < 0 or fc >= cols or fr < 0 or fr >= rows or tc < 0 or tc >= cols or tr < 0 or tr >= rows:
        return empty
    prev = np.full(rows * cols, -1, dtype=np.int32)
    start = fr * cols + fc
    goal = tr * cols + tc
    prev[start] = start
    q = np.empty(rows * cols, dtype=np.int32)
    q[0] = start
    head = 0
    tail = 1
    found = False
    while head < tail:
        cur = q[head]
        head += 1
        if cur == goal:
            found = True
            break
        c = cur % cols
        r = cur // cols
        for k in range(4):
            dc = (1, -1, 0, 0)[k]
            dr = (0, 0, 1, -1)[k]
            if not open_dir(east, south, cols, rows, c, r, dc, dr):
                continue
            n = (r + dr) * cols + (c + dc)
            if prev[n] >= 0:
                continue
            if blocked[r + dr, c + dc] != 0 and n != goal:
                continue
            prev[n] = cur
            q[tail] = n
            tail += 1
    if not found:
        return empty
    n = 1
    p = goal
    while p != start:
        p = prev[p]
        n += 1
    out = np.empty((n, 2), dtype=np.int32)
    p = goal
    i = n - 1
    while True:
        out[i, 0] = p % cols
        out[i, 1] = p // cols
        if p == start:
            break
        p = prev[p]
        i -= 1
    return out


# ---------------------------------------------------------------- laser

@njit(cache=True)
def laser_path(W, shooter, sx, sy, sa, tx, ty, alive, enemy, dmg,
               barrel, max_len, turn_rate, max_bend, cone, tank_hit_r, wall_t):
    """Path of the laser (x,y pairs) and the tank it hits (-1 = none).
    The laser passes through walls and bends slightly towards the enemy closest in angle in front of it.
    enemy[k]: is k an enemy of the shooter; dmg[k]: can the shooter hit k (friendly fire)."""
    walls, gs, gi, cols, rows, cell = W
    ang = sa
    x = sx + math.cos(ang) * barrel
    y = sy + math.sin(ang) * barrel
    cap = int(max_len / 16) + 8
    pts = np.empty(cap * 2, dtype=np.float64)
    npts = 0
    pts[0] = x
    pts[1] = y
    npts = 1
    Wd = cols * cell
    Hd = rows * cell
    tgt = -1
    best_a = cone
    for k in range(len(tx)):
        if alive[k] and enemy[k]:
            d = abs(norm_angle(math.atan2(ty[k] - y, tx[k] - x) - ang))
            if d < best_a:
                tgt = k
                best_a = d
    bent = 0.0
    step = 4.0
    dist = 0.0
    n = 0
    while dist < max_len:
        if tgt >= 0 and bent < max_bend:
            d = norm_angle(math.atan2(ty[tgt] - y, tx[tgt] - x) - ang)
            if abs(d) < cone:
                turn = clamp(d, -turn_rate * step, turn_rate * step)
                if abs(turn) > max_bend - bent:
                    turn = math.copysign(max_bend - bent, turn)
                ang += turn
                bent += abs(turn)
        x += math.cos(ang) * step
        y += math.sin(ang) * step
        if x < -wall_t or y < -wall_t or x > Wd + wall_t or y > Hd + wall_t:
            break
        for k in range(len(tx)):
            if k == shooter or not alive[k] or not dmg[k]:
                continue
            if math.hypot(x - tx[k], y - ty[k]) < tank_hit_r:
                if npts < cap:
                    pts[npts * 2] = x
                    pts[npts * 2 + 1] = y
                    npts += 1
                return pts[:npts * 2].copy(), k
        if n % 4 == 3 and npts < cap - 1:
            pts[npts * 2] = x
            pts[npts * 2 + 1] = y
            npts += 1
        dist += step
        n += 1
    pts[npts * 2] = x
    pts[npts * 2 + 1] = y
    npts += 1
    return pts[:npts * 2].copy(), -1


# ---------------------------------------------------------------- bot: bounce-shot planning

@njit(cache=True)
def sim_shot(W, mx, my, ang, speed, r, life, barrel, hit_r, self_r, max_b, lead,
             tx, ty, tvx, tvy, ox, oy, oflag, other_r, tick_rate):
    """Would a bullet fired at this angle hit the target? (using the game's own bounce physics)
    oflag[k]: 0 = ignore, 1 = hitting it is fine too (another enemy), 2 = hitting it is bad (teammate).
    Returns (flight time, hit)."""
    if not barrel_clear(W, mx, my, ang, barrel, r):
        return 0.0, False
    dx = math.cos(ang)
    dy = math.sin(ang)
    x = mx + dx * barrel
    y = my + dy * barrel
    vx = dx * speed
    vy = dy * speed
    bounces = 0
    sub = 3
    sdt = 1.0 / tick_rate / sub
    steps = int(min(3.0, life) * tick_rate)
    for s in range(1, steps + 1):
        t = s / tick_rate
        for k in range(sub):
            x, y, vx, vy, b = step_bounce(W, x, y, vx, vy, r, sdt)
            if b:
                bounces += 1
                if bounces > max_b:
                    return 0.0, False
        lt = min(t, lead)
        px = tx + tvx * lt
        py = ty + tvy * lt
        if math.hypot(x - px, y - py) < hit_r:
            return t, True
        if bounces > 0 and math.hypot(x - mx, y - my) < self_r:  # would bounce back and hit itself
            return 0.0, False
        for k in range(len(ox)):
            if oflag[k] == 0:
                continue
            if math.hypot(x - ox[k], y - oy[k]) < other_r:
                if oflag[k] == 1:
                    return t, True
                return 0.0, False
    return 0.0, False


@njit(cache=True)
def plan_shot(W, mx, my, a0, step, kmax, speed, r, life, barrel, hit_r, self_r, max_b, lead,
              tx, ty, tvx, tvy, ox, oy, oflag, other_r, tick_rate):
    """Scans the angles reachable by turning (k steps left/right) and returns the fastest hitting one.
    Returns (found, angle)."""
    best = 1e18
    found = False
    aim = 0.0
    for k in range(1, kmax + 1):
        rot = k / tick_rate
        if rot > best:
            break  # turning further cannot give a better solution
        for si in range(2):
            sgn = 1.0 if si == 0 else -1.0
            ang = a0 + sgn * k * step
            t, ok = sim_shot(W, mx, my, ang, speed, r, life, barrel, hit_r, self_r, max_b, lead,
                             tx, ty, tvx, tvy, ox, oy, oflag, other_r, tick_rate)
            if ok:
                cost = rot + t * 0.5
                if cost < best:
                    best = cost
                    aim = ang
                    found = True
    return found, aim


# ---------------------------------------------------------------- bot: dodge simulation

@njit(cache=True)
def clearance(W, P, x, y, a, u, d, l, rgt, mul,
              bx, by, bvx, bvy, br, bmis, mx_, my_, mage, mine_arm, tank_hit_r, tank_r, mine_r,
              laser_step, bot, lshooter, lsx, lsy, lsa, tx, ty, alive, lenemy, ldmg, lparams, tick_rate):
    """How close the bot gets to threats if it applies input (u,d,l,r) for 0.6 s.
    Positive: safe distance (pixels). Negative: it gets hit (the earlier, the worse).
    Laser: at step laser_step, would the bot be hit if the enemy about to fire (lsx,lsy,lsa) fires."""
    horizon = 0.6
    n = len(bx)
    px = bx.copy()
    py = by.copy()
    pvx = bvx.copy()
    pvy = bvy.copy()
    min_c = 1e18
    steps = int(horizon * tick_rate)
    sdt = 1.0 / tick_rate / 3
    for s in range(1, steps + 1):
        t = s / tick_rate
        x, y, a = sim_move(W, P, x, y, a, u, d, l, rgt, mul, 1.0 / tick_rate)
        for i in range(n):
            if bmis[i]:
                px[i] += pvx[i] / tick_rate
                py[i] += pvy[i] / tick_rate
            else:
                for k in range(3):
                    px[i], py[i], pvx[i], pvy[i], _b = step_bounce(W, px[i], py[i], pvx[i], pvy[i], br[i], sdt)
            c = math.hypot(px[i] - x, py[i] - y) - (tank_hit_r + br[i])
            if c < 0:
                return -100 * (horizon - t + 0.01)
            if c < min_c:
                min_c = c
        for j in range(len(mx_)):
            if mage[j] + t >= mine_arm:
                c = math.hypot(mx_[j] - x, my_[j] - y) - (tank_r + mine_r)
                if c < 0:
                    return -100 * (horizon - t + 0.01)
                if c < min_c:
                    min_c = c
        if s == laser_step:
            tx2 = tx.copy()
            ty2 = ty.copy()
            tx2[bot] = x
            ty2[bot] = y
            _pts, hit = laser_path(W, lshooter, lsx, lsy, lsa, tx2, ty2, alive, lenemy, ldmg,
                                   lparams[0], lparams[1], lparams[2], lparams[3], lparams[4], lparams[5], lparams[6])
            if hit == bot:
                return -100 * (horizon - t + 0.01)
    return min_c


def warmup(log=None):
    """Compile the numba kernels up front (a few seconds on the first start, then loaded from the cache)."""
    if not HAVE_NUMBA:
        return
    if log:
        log(t("warmup"))
    walls = np.array([[-2.5, -2.5, 85, 5], [-2.5, 77.5, 85, 5], [-2.5, -2.5, 5, 85], [77.5, -2.5, 5, 85]], dtype=np.float64)
    gs, gi = build_wall_grid(walls, 2, 2, 40.0)
    W = (walls, gs, gi, 2, 2, 40.0)
    P = (3.4, 100.0, 70.0, 9.75)
    east = np.zeros((2, 2), dtype=np.uint8)
    south = np.zeros((2, 2), dtype=np.uint8)
    blocked = np.zeros((2, 2), dtype=np.uint8)
    circle_hits_wall(W, 20.0, 20.0, 3.0)
    resolve_circle(W, 1.0, 1.0, 9.0)
    step_bounce(W, 20.0, 20.0, 1.0, 1.0, 2.0, 0.005)
    barrel_clear(W, 20.0, 20.0, 0.0, 14.0, 2.0)
    sim_move(W, P, 20.0, 20.0, 0.0, True, False, True, False, 1.0, 1 / 60)
    line_clear(W, 10.0, 10.0, 60.0, 60.0, 2.0)
    bfs(east, south, 2, 2, 0, 0)
    find_path(east, south, 2, 2, 0, 0, 1, 1, blocked)
    tx = np.array([20.0, 60.0])
    ty = np.array([20.0, 60.0])
    alive = np.array([True, True])
    en = np.array([False, True])
    laser_path(W, 0, 20.0, 20.0, 0.5, tx, ty, alive, en, en, 14.5, 400.0, 0.003, 0.4, 0.7, 9.1, 5.0)
    ox = np.zeros(0)
    of = np.zeros(0, dtype=np.int8)
    sim_shot(W, 20.0, 20.0, 0.5, 150.0, 2.8, 9.0, 14.5, 12.0, 14.0, 3, 0.5, 60.0, 60.0, 0.0, 0.0, ox, ox, of, 12.0, 60.0)
    plan_shot(W, 20.0, 20.0, 0.5, 0.05, 3, 150.0, 2.8, 9.0, 14.5, 12.0, 14.0, 3, 0.5, 60.0, 60.0, 0.0, 0.0, ox, ox, of, 12.0, 60.0)
    lp = np.array([14.5, 400.0, 0.003, 0.4, 0.7, 9.1, 5.0])
    f = np.zeros(1)
    clearance(W, P, 20.0, 20.0, 0.0, True, False, False, False, 1.0,
              f, f, f, f, f, np.zeros(1, dtype=np.bool_), ox, ox, ox, 1.5, 9.1, 9.75, 5.0,
              -1, 0, 1, 0.0, 0.0, 0.0, tx, ty, alive, en, en, lp, 60.0)
