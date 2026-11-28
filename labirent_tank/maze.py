"""Maze generation: 5 algorithms (one is picked at random every round) + braiding (opening dead ends into loops).

east[r][c] = is there a wall between (c,r) and (c+1,r); south[r][c] = is there a wall between (c,r) and (c,r+1).
"""

ALGO_BACKTRACKER, ALGO_PRIM, ALGO_KRUSKAL, ALGO_GROWING_TREE, ALGO_DIVISION = range(5)
ALGO_COUNT = 5
ALGO_NAMES = ["Backtracker", "Prim", "Kruskal", "Growing Tree", "Recursive Division"]

DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


class MazeGrid:
    def __init__(self, cols, rows, filled, rng):
        self.cols, self.rows, self.rng = cols, rows, rng
        self.east = [[filled and c < cols - 1 for c in range(cols)] for _ in range(rows)]
        self.south = [[filled and r < rows - 1 for _ in range(cols)] for r in range(rows)]

    def inside(self, c):
        return 0 <= c[0] < self.cols and 0 <= c[1] < self.rows

    def get_wall(self, a, b):
        (ac, ar), (bc, br) = a, b
        if bc == ac + 1:
            return self.east[ar][ac]
        if bc == ac - 1:
            return self.east[br][bc]
        if br == ar + 1:
            return self.south[ar][ac]
        return self.south[br][bc]

    def set_wall(self, a, b, v):
        (ac, ar), (bc, br) = a, b
        if bc == ac + 1:
            self.east[ar][ac] = v
        elif bc == ac - 1:
            self.east[br][bc] = v
        elif br == ar + 1:
            self.south[ar][ac] = v
        else:
            self.south[br][bc] = v

    def carve(self, a, b):
        self.set_wall(a, b, False)

    def neighbors(self, a):
        out = []
        for dc, dr in DIRS:
            n = (a[0] + dc, a[1] + dr)
            if self.inside(n):
                out.append(n)
        return out

    def open_count(self, a):
        return sum(1 for b in self.neighbors(a) if not self.get_wall(a, b))

    def random_cell(self):
        return (self.rng.randrange(self.cols), self.rng.randrange(self.rows))

    # growing tree: picks the newest cell with probability pick_newest, otherwise a random one.
    # pick_newest=1 -> recursive backtracker, 0.5 -> a mix of backtracker and Prim.
    def growing_tree(self, pick_newest):
        vis = [[False] * self.cols for _ in range(self.rows)]
        s = self.random_cell()
        vis[s[1]][s[0]] = True
        active = [s]
        while active:
            i = len(active) - 1
            if self.rng.random() >= pick_newest:
                i = self.rng.randrange(len(active))
            cur = active[i]
            opts = [n for n in self.neighbors(cur) if not vis[n[1]][n[0]]]
            if not opts:
                active.pop(i)
                continue
            n = opts[self.rng.randrange(len(opts))]
            self.carve(cur, n)
            vis[n[1]][n[0]] = True
            active.append(n)

    # "true" randomized Prim: connects a random frontier cell to the maze.
    def prim(self):
        inside = [[False] * self.cols for _ in range(self.rows)]
        front = [[False] * self.cols for _ in range(self.rows)]
        frontier = []

        def add(c):
            inside[c[1]][c[0]] = True
            for n in self.neighbors(c):
                if not inside[n[1]][n[0]] and not front[n[1]][n[0]]:
                    front[n[1]][n[0]] = True
                    frontier.append(n)

        add(self.random_cell())
        while frontier:
            i = self.rng.randrange(len(frontier))
            f = frontier[i]
            frontier[i] = frontier[-1]
            frontier.pop()
            ins = [n for n in self.neighbors(f) if inside[n[1]][n[0]]]
            self.carve(f, ins[self.rng.randrange(len(ins))])
            add(f)

    # Kruskal: shuffle all walls, remove the ones separating different sets.
    def kruskal(self):
        parent = list(range(self.cols * self.rows))

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        edges = []
        for r in range(self.rows):
            for c in range(self.cols):
                if c < self.cols - 1:
                    edges.append(((c, r), (c + 1, r)))
                if r < self.rows - 1:
                    edges.append(((c, r), (c, r + 1)))
        self.rng.shuffle(edges)
        for a, b in edges:
            ra, rb = find(a[1] * self.cols + a[0]), find(b[1] * self.cols + b[0])
            if ra != rb:
                parent[ra] = rb
                self.carve(a, b)

    # Recursive division: splits open space with walls that have one door; small areas sometimes stay rooms.
    def division(self, x, y, w, h):
        stack = [(x, y, w, h)]
        while stack:
            x, y, w, h = stack.pop()
            if w < 2 or h < 2:
                continue
            if w * h <= 6 and self.rng.random() < 0.35:
                continue
            horizontal = h > w or (h == w and self.rng.randrange(2) == 0)
            if horizontal:
                k = y + self.rng.randrange(h - 1)
                gap = x + self.rng.randrange(w)
                for c in range(x, x + w):
                    self.south[k][c] = c != gap
                stack.append((x, k + 1, w, y + h - k - 1))
                stack.append((x, y, w, k - y + 1))
            else:
                k = x + self.rng.randrange(w - 1)
                gap = y + self.rng.randrange(h)
                for r in range(y, y + h):
                    self.east[r][k] = r != gap
                stack.append((k + 1, y, x + w - k - 1, h))
                stack.append((x, y, k - x + 1, h))

    # braid: opens a new passage at some of the dead ends to create loops.
    def braid(self, p):
        order = [(c, r) for r in range(self.rows) for c in range(self.cols)]
        self.rng.shuffle(order)
        for a in order:
            if self.open_count(a) != 1 or self.rng.random() >= p:
                continue
            walled, dead = [], []
            for b in self.neighbors(a):
                if self.get_wall(a, b):
                    walled.append(b)
                    if self.open_count(b) == 1:
                        dead.append(b)
            if dead:  # connecting two dead ends is the most effective
                walled = dead
            if walled:
                self.carve(a, walled[self.rng.randrange(len(walled))])


def generate(cols, rows, algo, braid_chance, rng):
    if algo == ALGO_DIVISION:
        m = MazeGrid(cols, rows, False, rng)
        m.division(0, 0, cols, rows)
    else:
        m = MazeGrid(cols, rows, True, rng)
        if algo == ALGO_BACKTRACKER:
            m.growing_tree(1)
        elif algo == ALGO_PRIM:
            m.prim()
        elif algo == ALGO_KRUSKAL:
            m.kruskal()
        else:
            m.growing_tree(0.5)
    m.braid(braid_chance)
    return m.east, m.south


def build_walls(east, south, cols, rows, cell, wall_t):
    """Wall rectangles; consecutive pieces on the same line are merged into one rectangle."""
    W, H = cols * cell, rows * cell
    h = wall_t / 2
    walls = [
        (-h, -h, W + wall_t, wall_t),
        (-h, H - h, W + wall_t, wall_t),
        (-h, -h, wall_t, H + wall_t),
        (W - h, -h, wall_t, H + wall_t),
    ]
    for r in range(rows - 1):  # horizontal lines
        y = (r + 1) * cell
        c = 0
        while c < cols:
            if not south[r][c]:
                c += 1
                continue
            c0 = c
            while c < cols and south[r][c]:
                c += 1
            walls.append((c0 * cell - h, y - h, (c - c0) * cell + wall_t, wall_t))
    for c in range(cols - 1):  # vertical lines
        x = (c + 1) * cell
        r = 0
        while r < rows:
            if not east[r][c]:
                r += 1
                continue
            r0 = r
            while r < rows and east[r][c]:
                r += 1
            walls.append((x - h, r0 * cell - h, wall_t, (r - r0) * cell + wall_t))
    return walls
