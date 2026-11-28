"""Party mode (LabirentTankMultiplayer): 2-8 players, free-for-all or 2 teams, bots.

Flow: lobby -> (host presses "Start") -> rounds -> match over when the target is reached -> lobby.
Host: the browser on the server computer (connection from this machine); otherwise the first to join.
"""

import math
import unicodedata

from . import i18n
from .i18n import t
from .settings import C
from .game import Game, Input, Tank, dumps, r1, PHASE_PLAYING, PHASE_STARTING, PHASE_ROUNDOVER

PHASE_LOBBY = "lobby"
PHASE_MATCHOVER = "matchover"
PARTY_SLOTS = 8         # most players (bots included)
MATCH_OVER_TIME = 9.0   # how long the match-over screen is shown (s)

# Team colors (same as in the browser). Below: 8 colors that look good on the light floor and differ the most;
TEAM_COLORS = ["#e0483e", "#3d84e0"]  # the first N are always the N most distinguishable ones.
FFA_PALETTE = ["#e6194b", "#4363d8", "#2fa84f", "#f58231", "#911eb4", "#1ba3c6", "#f032e6", "#9a6324"]


def hsl_hex(h, s, l):
    h = math.fmod(h, 360) / 360
    if s == 0:
        r = g = b = l
    else:
        q = l * (1 + s) if l < 0.5 else l + s - l * s
        p = 2 * l - q

        def hue(t):
            if t < 0:
                t += 1
            if t > 1:
                t -= 1
            if t < 1 / 6:
                return p + (q - p) * 6 * t
            if t < 0.5:
                return q
            if t < 2 / 3:
                return p + (q - p) * (2 / 3 - t) * 6
            return p
        r, g, b = hue(h + 1 / 3), hue(h), hue(h - 1 / 3)
    return "#%02x%02x%02x" % (int(r * 255 + 0.5), int(g * 255 + 0.5), int(b * 255 + 0.5))


def clamp_int(v, lo, hi):
    try:
        v = int(v)
    except (TypeError, ValueError):
        v = 0
    return lo if v < lo else hi if v > hi else v


def clean_name(s):
    s = str(s or "").strip()
    out = []
    for ch in s:
        if unicodedata.category(ch) == "Cc" or ch in "<>&\"'`":
            continue
        out.append(ch)
        if len(out) >= 14:
            break
    return "".join(out).strip()


class PartyState:
    def __init__(self, n):
        self.team_mode = C.party_team_mode == 1
        self.team_pick = C.party_team_pick          # 0: players choose, 1: auto-balanced
        self.friendly_fire = C.party_friendly_fire == 1
        self.time_limit = float(C.party_time_limit)  # s, 0 = off
        self.target = C.party_target                # match target, 0 = off
        self.host = -1
        self.present = [False] * n
        self.local = [False] * n
        self.names = [""] * n
        self.colors = [""] * n
        self.team = [0] * n
        self.bot_level = [-1] * n   # -1: human
        self.join_order = [0] * n
        self.join_seq = 0
        self.kills = [0] * n
        self.deaths = [0] * n
        self.team_score = [0, 0]
        self.in_match = False
        self.round_time = 0.0
        self.round_winner = -1
        self.winner_team = -1
        self.draw = False
        self.match_over = False


class PartyGame(Game):
    def __init__(self):
        super().__init__(PARTY_SLOTS)
        self.party = PartyState(PARTY_SLOTS)
        self.part = [False] * PARTY_SLOTS
        self.phase = PHASE_LOBBY
        self.new_maze()
        self.spawn_tanks()

    # ---------------------------------------------------------------- colors
    def assign_colors(self):
        p = self.party
        idx = [i for i in range(PARTY_SLOTS) if p.present[i]]
        if not p.team_mode:
            for k, i in enumerate(idx):
                p.colors[i] = FFA_PALETTE[k] if k < len(FFA_PALETTE) else hsl_hex(k * 137.5, 0.7, 0.45)
            return
        if C.party_team_color:  # everybody in a team has the same color (own tank is marked on the client)
            for i in idx:
                p.colors[i] = TEAM_COLORS[p.team[i]]
            return
        hues = ((0, 22, 345, 35), (215, 195, 240, 180))
        lights = (0.47, 0.58, 0.38, 0.52)
        cnt = [0, 0]
        for i in idx:
            t = p.team[i]
            k = cnt[t] % 4
            p.colors[i] = hsl_hex(hues[t][k], 0.72, lights[k])
            cnt[t] += 1

    # ---------------------------------------------------------------- joining / leaving
    def party_join(self, c, local):
        with self.mu:
            p = self.party
            slot = next((i for i in range(PARTY_SLOTS) if not p.present[i]), -1)
            if slot < 0:
                return -1
            p.join_seq += 1
            self.players[slot] = c
            self.inputs[slot] = Input()
            p.present[slot], p.local[slot], p.bot_level[slot] = True, local, -1
            p.names[slot] = ("Player %d" if i18n.LANG == "en" else "Oyuncu %d") % (slot + 1)
            p.join_order[slot] = p.join_seq
            p.team[slot] = self.smaller_team(slot)
            p.kills[slot] = p.deaths[slot] = self.score[slot] = 0
            self.part[slot] = False  # if a match is running, joins in the next round
            self.tanks[slot] = Tank()
            if p.host < 0 or (local and not p.local[p.host]):
                p.host = slot
            self.assign_colors()
            c.send(self.welcome_json(slot), True)
            c.send(self.maze_msg, True)
            self.broadcast_roster()
            return slot

    def party_leave(self, slot, c):
        with self.mu:
            if self.players[slot] is not c:
                return
            self.players[slot] = None
            self.remove_slot(slot)

    def remove_slot(self, slot):
        """Removes a player or a bot from its slot."""
        p = self.party
        p.present[slot] = p.local[slot] = False
        p.bot_level[slot] = -1
        self.bots[slot] = None
        self.inputs[slot] = Input()
        self.part[slot] = False
        self.tanks[slot].alive = False
        if p.host == slot:
            p.host = -1
            best = 1 << 30
            for i in range(PARTY_SLOTS):  # first a player on this computer, then the oldest one
                if p.present[i] and self.players[i] is not None:
                    key = p.join_order[i] - ((1 << 20) if p.local[i] else 0)
                    if key < best:
                        best, p.host = key, i
        if p.in_match and self.count_present() < 2:  # only one left: back to the lobby
            self.to_lobby()
        elif self.phase == PHASE_PLAYING:
            self.check_round_end()
        self.assign_colors()
        self.broadcast_roster()

    def count_present(self):
        return sum(1 for v in self.party.present if v)

    def smaller_team(self, except_):
        p = self.party
        cnt = [0, 0]
        for i in range(PARTY_SLOTS):
            if p.present[i] and i != except_:
                cnt[p.team[i]] += 1
        return 1 if cnt[1] < cnt[0] else 0

    def balance_teams(self):
        """Shuffles the players and splits them evenly into two teams."""
        p = self.party
        idx = [i for i in range(PARTY_SLOTS) if p.present[i]]
        self.rng.shuffle(idx)
        for k, i in enumerate(idx):
            p.team[i] = k % 2

    # ---------------------------------------------------------------- lobby messages
    def party_message(self, slot, c, m):
        """Handles lobby/host messages. True: the message was handled."""
        from .bot import Bot, BOT_LEVELS
        with self.mu:
            p = self.party
            if self.players[slot] is not c:
                return True
            t = m.get("t")
            is_host = p.host == slot
            in_lobby = self.phase == PHASE_LOBBY
            v = clamp_int(m.get("v", 0), -1000, 1000)
            s = clamp_int(m.get("s", 0), -1000, 1000)
            if t == "name":
                n = clean_name(m.get("name", ""))
                if n:
                    p.names[slot] = n
            elif t == "team":  # a player picks their own team
                if p.team_pick == 0 and in_lobby and v in (0, 1):
                    p.team[slot] = v
                    self.assign_colors()
            elif t == "settings":
                if not is_host or not in_lobby:
                    return True
                p.team_mode = clamp_int(m.get("mode", 0), -1000, 1000) == 1
                p.team_pick = clamp_int(m.get("pick", 0), 0, 1)
                p.friendly_fire = bool(m.get("ff", False))
                p.time_limit = float(clamp_int(m.get("time", 0), 0, 600))
                p.target = clamp_int(m.get("target", 0), 0, 100)
                if p.team_mode and p.team_pick == 1:
                    self.balance_teams()
                self.assign_colors()
            elif t == "addbot":
                if not is_host or not in_lobby or self.count_present() >= PARTY_SLOTS:
                    return True
                for i in range(PARTY_SLOTS):
                    if not p.present[i]:
                        lvl = clamp_int(v, 0, len(BOT_LEVELS) - 1)
                        p.present[i], p.bot_level[i] = True, lvl
                        p.join_seq += 1
                        p.join_order[i] = p.join_seq
                        p.names[i] = "Bot %d" % (i + 1)
                        p.team[i] = self.smaller_team(i)
                        p.kills[i] = p.deaths[i] = self.score[i] = 0
                        self.bots[i] = Bot(i, lvl, self.rng)
                        break
                self.assign_colors()
            elif t == "rmbot":
                if is_host and in_lobby and 0 <= s < PARTY_SLOTS and p.bot_level[s] >= 0:
                    self.remove_slot(s)
                    return True
            elif t == "setteam":  # the host changes the team of a player/bot
                if is_host and in_lobby and 0 <= s < PARTY_SLOTS and p.present[s] and v in (0, 1):
                    p.team[s] = v
                    self.assign_colors()
            elif t == "start":
                if is_host and in_lobby:
                    self.start_match()
            elif t == "lobby":
                if is_host and self.phase != PHASE_LOBBY:
                    self.to_lobby()
            else:
                return False
            self.broadcast_roster()
            return True

    def can_start(self):
        """Can the match start? If not, returns the reason."""
        p = self.party
        if self.count_present() < 2:
            return t("need2")
        if p.team_mode and p.team_pick == 0:
            cnt = [0, 0]
            for i in range(PARTY_SLOTS):
                if p.present[i]:
                    cnt[p.team[i]] += 1
            if cnt[0] == 0 or cnt[1] == 0:
                return t("need_teams")
        return ""

    def start_match(self):
        if self.can_start():
            return
        p = self.party
        if p.team_mode and p.team_pick == 1:
            self.balance_teams()
        for i in range(PARTY_SLOTS):
            self.score[i] = p.kills[i] = p.deaths[i] = 0
            if self.bots[i] is not None:
                self.bots[i].reset()
        p.team_score = [0, 0]
        p.in_match, p.match_over = True, False
        self.assign_colors()
        self.new_round()

    def to_lobby(self):
        p = self.party
        p.in_match = p.match_over = False
        for i in range(PARTY_SLOTS):
            self.part[i] = False
            self.tanks[i].alive = False
        self.clear_round_objects()
        self.phase = PHASE_LOBBY

    def party_new_round(self):
        """At the start of a round everybody in the match (late joiners too) takes part."""
        p = self.party
        for i in range(PARTY_SLOTS):
            self.part[i] = p.present[i]
        p.round_time, p.round_winner, p.winner_team, p.draw = 0.0, -1, -1, False

    # ---------------------------------------------------------------- hits, scoring, round end
    # Scoring (free-for-all): every hit +1, being the last one standing +1, hitting yourself (or a
    # teammate with friendly fire) -1. In team mode the team score = rounds won.
    def party_tank_hit(self, i, owner):
        p = self.party
        p.deaths[i] += 1
        if owner == i:
            self.score[i] -= 1
        elif self.same_team(owner, i):
            self.score[owner] -= 1
        else:
            self.score[owner] += 1
            p.kills[owner] += 1
        t = self.tanks[i]
        self.add_event("kill", t.x, t.y, owner, i)
        self.check_round_end()
        self.broadcast_roster()

    def check_round_end(self):
        """The round ends when only one player (or one team) is left."""
        if self.phase != PHASE_PLAYING:
            return
        p = self.party
        alive = [i for i in range(PARTY_SLOTS) if self.part[i] and self.tanks[i].alive]
        teams = {p.team[i] for i in alive}
        if p.team_mode:
            if len(teams) <= 1:
                wt = next(iter(teams)) if teams else -1
                self.end_round(-1, wt, False)
            return
        if len(alive) <= 1:
            self.end_round(alive[0] if alive else -1, -1, False)

    def end_round(self, winner, winner_team, draw):
        p = self.party
        p.round_winner, p.winner_team, p.draw = winner, winner_team, draw
        if winner >= 0:
            self.score[winner] += 1  # last-standing bonus
        if winner_team >= 0:
            p.team_score[winner_team] += 1
        self.phase = PHASE_ROUNDOVER
        self.timer = C.round_over_time
        if p.target > 0:
            if p.team_mode:
                p.match_over = p.team_score[0] >= p.target or p.team_score[1] >= p.target
            else:
                for i in range(PARTY_SLOTS):
                    if p.present[i] and self.score[i] >= p.target:
                        p.match_over = True
        self.broadcast_roster()

    def party_step(self, dt):
        """Timers specific to party mode. If it returns True the normal step is skipped."""
        p = self.party
        if self.phase == PHASE_LOBBY:
            self.clear_fire()
            return True
        if self.phase == PHASE_MATCHOVER:
            self.clear_fire()
            self.timer -= dt
            if self.timer <= 0:
                self.to_lobby()
                self.broadcast_roster()
            return True
        if self.phase == PHASE_PLAYING:
            p.round_time += dt
            if p.time_limit > 0 and p.round_time >= p.time_limit:
                self.end_round(-1, -1, True)  # time is up: nobody wins
        elif self.phase == PHASE_ROUNDOVER:
            if p.match_over and self.timer - dt <= 0:
                self.phase, self.timer = PHASE_MATCHOVER, MATCH_OVER_TIME
                self.clear_round_objects()
                self.broadcast_roster()
                return True
        return False

    # ---------------------------------------------------------------- messages
    def broadcast_roster(self):
        self.broadcast(self.roster_json(), True)

    def roster_json(self):
        p = self.party
        idx = sorted((i for i in range(PARTY_SLOTS) if p.present[i]), key=lambda i: p.join_order[i])
        return dumps({
            "t": "roster", "host": p.host, "mode": 1 if p.team_mode else 0, "pick": p.team_pick,
            "ff": p.friendly_fire, "time": int(p.time_limit), "target": p.target,
            "inMatch": p.in_match, "canStart": self.can_start(), "teamScore": list(p.team_score),
            "levels": i18n.level_names(),
            "players": [{"s": i, "n": p.names[i], "c": p.colors[i], "tm": p.team[i], "bot": p.bot_level[i],
                         "k": p.kills[i], "d": p.deaths[i]} for i in idx],
        })

    def party_state(self):
        p = self.party
        rt = -1.0
        if p.time_limit > 0 and self.phase in (PHASE_PLAYING, PHASE_STARTING):
            rt = max(0.0, p.time_limit - p.round_time)
        return {"rt": r1(rt), "rw": p.round_winner, "wt": p.winner_team, "draw": p.draw,
                "mo": p.match_over, "ts": list(p.team_score)}
