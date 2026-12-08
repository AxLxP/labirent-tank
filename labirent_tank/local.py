"""Local mode (LabirentTankLocal): two players share one keyboard and one screen, plus up to 6 bots.

It is party mode (lobby, free-for-all or teams, bots, scoring, map size) with a single browser connection
that holds two slots. Input and name messages carry `p` (0 = player 1, 1 = player 2) to say which local
player they are for. Only one browser tab can play at a time; the server listens on 127.0.0.1 only.
"""

import json

from .i18n import t
from .settings import C, KEY_CODES
from .game import Input, Tank, dumps
from .party import PartyGame, PARTY_SLOTS, PHASE_LOBBY

LOCAL_PLAYERS = 2


class LocalGame(PartyGame):
    def __init__(self):
        super().__init__()
        self.local_client = None  # the browser connection that controls both players
        self.local_slots = []     # slots of player 1 and player 2

    # ---------------------------------------------------------------- joining / leaving
    def party_join(self, c, local):
        with self.mu:
            p = self.party
            if self.local_client is not None:
                return -1  # already open in another tab
            free = [i for i in range(PARTY_SLOTS) if not p.present[i]]
            while len(free) < LOCAL_PLAYERS:  # cannot normally happen (bots are only added while players are here)
                bot = max(i for i in range(PARTY_SLOTS) if p.bot_level[i] >= 0)
                self.remove_slot(bot)
                free = [i for i in range(PARTY_SLOTS) if not p.present[i]]
            self.local_client = c
            self.local_slots = free[:LOCAL_PLAYERS]
            for k, slot in enumerate(self.local_slots):
                p.join_seq += 1
                self.players[slot] = c
                self.inputs[slot] = Input()
                p.present[slot], p.local[slot], p.bot_level[slot] = True, True, -1
                p.names[slot] = t("player_n", k + 1)
                p.join_order[slot] = p.join_seq
                p.team[slot] = self.smaller_team(slot)
                p.kills[slot] = p.deaths[slot] = self.score[slot] = 0
                self.part[slot] = False
                self.tanks[slot] = Tank()
            p.host = self.local_slots[0]
            if self.phase != PHASE_LOBBY:
                self.to_lobby()
            self.assign_colors()
            c.send(self.welcome_json(p.host), True)
            c.send(self.maze_msg, True)
            self.broadcast_roster()
            return p.host

    def party_leave(self, slot, c):
        with self.mu:
            if c is not self.local_client:
                return
            slots, self.local_slots, self.local_client = self.local_slots, [], None
            for s in slots:
                self.players[s] = None
            for s in slots:
                self.remove_slot(s)
            if self.phase != PHASE_LOBBY:  # the bots that are left wait in the lobby for the players to return
                self.to_lobby()

    # ---------------------------------------------------------------- messages
    def input_slot(self, slot, m):
        if m.get("p") == 1 and len(self.local_slots) == LOCAL_PLAYERS and slot == self.local_slots[0]:
            return self.local_slots[1]
        return slot

    def party_message(self, slot, c, m):
        if m.get("t") in ("name", "team"):  # per-player messages; host messages stay with player 1's slot
            slot = self.input_slot(slot, m)
        return super().party_message(slot, c, m)

    def full_json(self):
        return '{"t":"full","local":true}'

    def welcome_json(self, slot):
        m = json.loads(super().welcome_json(slot))
        m["local"] = True
        m["ids"] = list(self.local_slots)
        m["cfg"]["fireKeys"] = [KEY_CODES[C.local_p1_fire], KEY_CODES[C.local_p2_fire]]
        return dumps(m)
