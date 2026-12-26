"""Records reference results of the Python engine for engine.test.js (needs numpy; numba optional but faster).
Run from the repository root after changing the rules or the physics:  python mobile/test/make_fixtures.py"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
import numpy as np  # noqa: E402
from labirent_tank import physics as F  # noqa: E402
from labirent_tank.bot import Bot  # noqa: E402
from labirent_tank.party import PartyGame  # noqa: E402
from labirent_tank.settings import C  # noqa: E402


class Lcg:
    """Small random source; engine.test.js has the same one, so both engines get the same numbers."""

    def __init__(self, seed):
        self.s = seed

    def random(self):
        self.s = (self.s * 1664525 + 1013904223) % 4294967296
        return self.s / 4294967296

    def randrange(self, n):
        return int(self.random() * n)

    def shuffle(self, a):
        for i in range(len(a) - 1, 0, -1):
            j = self.randrange(i + 1)
            a[i], a[j] = a[j], a[i]


def match(seed, cols, rows, algo, levels, team, seconds):
    """One round between bots, sampled every 10 steps."""
    g = PartyGame()
    g.rng = Lcg(seed)
    g.generate_maze(cols, rows, algo)
    p = g.party
    p.team_mode, p.time_limit, p.target = team, 0, 0
    for i, lvl in enumerate(levels):
        p.present[i], p.bot_level[i], p.team[i], g.part[i] = True, lvl, i % 2, True
        g.bots[i] = Bot(i, lvl, g.rng)
    g.spawn_tanks()
    g.clear_round_objects()
    g.phase = "playing"
    out = []
    for n in range(int(seconds * 60)):
        g.step(1 / 60)
        if n % 10 == 0:
            out.append([[round(v, 4) for t in g.tanks[:len(levels)] for v in (t.x, t.y, t.a, t.alive, t.weapon, t.passive)],
                        [[round(b.x, 3), round(b.y, 3), b.kind] for b in g.bullets], len(g.mines), len(g.items), list(g.score[:len(levels)])])
        if g.phase != "playing":
            break
    return dict(seed=seed, cols=cols, rows=rows, algo=algo, levels=levels, team=team, end=g.phase, steps=n + 1, trace=out)


def mazes():
    out = []
    for algo in range(5):
        g = PartyGame()
        g.rng = Lcg(100 + algo)
        g.generate_maze(17, 11, algo)
        out.append(dict(algo=algo, seed=100 + algo, walls=[list(w) for w in g.walls], next=g.rng.random()))
    return out


def shots():
    g = PartyGame()
    g.rng = Lcg(7)
    g.generate_maze(28, 18, 0)
    r, cases = Lcg(9), []
    ox, of = np.zeros(0), np.zeros(0, dtype=np.int8)
    for _ in range(150):
        a, b = [g.cell_center((r.randrange(28), r.randrange(18))) for _ in range(2)]
        ang, vx, vy = r.random() * 6 - 3, r.random() * 100 - 50, r.random() * 100 - 50
        ok, aim = F.plan_shot(g.W, a[0], a[1], ang, C.turn_speed / 60, 58, C.bullet_speed, C.bullet_r, C.bullet_life, C.barrel,
                              C.tank_hit_r + C.bullet_r, C.tank_hit_r + C.bullet_r + 2, 5, 0.6, b[0], b[1], vx, vy, ox, ox, of, 11.9, 60.0)
        cases.append([a[0], a[1], ang, b[0], b[1], vx, vy, float(aim) if ok else None])
    return cases


if __name__ == "__main__":
    data = dict(mazes=mazes(), shots=shots(), matches=[
        match(11, 14, 9, 0, [3, 3], False, 40), match(12, 14, 9, 1, [2, 1], False, 40), match(13, 14, 9, 4, [3, 2, 1, 0], False, 40),
        match(14, 20, 13, 2, [3, 3, 3, 3, 2, 2, 2, 2], False, 40), match(15, 20, 13, 3, [3, 2, 3, 2, 3, 2], True, 40),
        match(16, 14, 9, 3, [2, 2, 2], False, 40), match(17, 28, 18, 0, [3] * 8, True, 40), match(18, 14, 9, 2, [0, 0], False, 60)])
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures.json")
    with open(path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    print(path, os.path.getsize(path) // 1024, "KB", [(m["end"], m["steps"]) for m in data["matches"]])
