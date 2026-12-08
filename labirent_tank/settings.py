"""Game settings and the settings.txt file.

All values live in a single object (C) and are read everywhere as e.g. C.tank_speed.
settings.txt is created next to the launcher on first start; every setting has an English key and a
description in the selected language (English or Turkish). Turkish keys from the older ayarlar.txt
file are still accepted, and an existing ayarlar.txt is migrated automatically.
"""

import math
import os
import sys

from . import i18n
from .i18n import t

DEG = math.pi / 180  # degrees -> radians
TICK_RATE = 60       # simulation steps per second

# Power-up kinds (same order as in the browser client)
PW_NONE, PW_LASER, PW_GATLING, PW_FRAG, PW_HOMING, PW_MINE, PW_SHIELD, PW_SPEED, PW_INVIS, PW_AIM = range(10)
PW_COUNT = 10


class _Settings:
    def __init__(self):
        self.language = "en"

        # ---- tank / basics ----
        self.cell_size = 40.0        # maze cell size (pixels)
        self.wall_t = 5.0            # wall thickness
        self.tank_r = 9.75           # tank collision radius
        self.tank_hit_r = 9.1        # bullet hit radius (derived from tank_r)
        self.barrel = 14.5           # distance of the barrel tip (derived from tank_r)
        self.bullet_r = 2.8
        self.turn_speed = 195 * DEG  # radians/s (degrees/s in the settings file)
        self.fire_cooldown = 0.2
        self.round_over_time = 3.0
        self.start_time = 1.2

        self.tank_speed = 100.0
        self.tank_back_ratio = 0.7
        self.tank_back_speed = 70.0
        self.bullet_speed = 150.0
        self.bullet_life = 9.0
        self.max_bullets = 8
        self.max_bounces = 10

        self.min_cols, self.max_cols = 18, 22
        self.rows_ratio = 0.6
        self.braid_chance = 0.85

        # ---- power-ups: general ----
        self.item_min_delay = 4.0
        self.item_max_delay = 8.0
        self.item_max = 10
        self.item_life = 15.0
        self.power_on = [0, 1, 1, 1, 1, 1, 1, 1, 1, 1]
        self.power_weights = [0, 2, 3, 3, 1, 2, 3, 3, 2, 2]

        # ---- laser ----
        self.laser_charge = 0.5
        self.laser_max_len = 1400.0
        self.laser_show = 0.35
        self.laser_turn = 0.15 * DEG
        self.laser_max_bend = 20 * DEG
        self.laser_cone = 40 * DEG

        # ---- gatling ----
        self.gatling_ammo = 20
        self.gatling_time = 3.0
        self.gatling_rate = 0.07
        self.gatling_speed = 210.0
        self.gatling_life = 2.0
        self.gatling_spread = 5 * DEG

        # ---- frag bomb ----
        self.bomb_speed = 100.0
        self.bomb_fuse = 3.0
        self.shard_count = 18
        self.shard_speed = 200.0
        self.shard_life = 0.9

        # ---- homing missile ----
        self.missile_speed = 115.0
        self.missile_turn = 230 * DEG
        self.missile_turn_nav = 460 * DEG
        self.missile_life = 8.0
        self.missile_lose_time = 3.0
        self.missile_straight = 0.35
        self.missile_safe = 1.5

        # ---- mine ----
        self.mine_count = 2
        self.mine_arm = 1.5
        self.mine_hide = 2.0

        # ---- passive power-ups ----
        self.shield_time = 8.0
        self.speed_time = 6.0
        self.speed_mul = 1.6
        self.invis_time = 5.0
        self.aim_time = 8.0          # aim line: shows your own bullet's bounce path (only on your screen)

        # ---- single player / multiplayer ----
        self.bot_start_level = 2
        self.party_team_mode = 0
        self.party_team_pick = 0
        self.party_friendly_fire = 0
        self.party_time_limit = 90
        self.party_target = 10
        self.party_min_cols = 26
        self.party_max_cols = 30
        # multiplayer: how tanks look
        self.party_team_color = 1        # team mode: every tank of a team has the same color
        self.party_own_ring = 1          # colored circle under your own tank (only on your own screen)
        self.party_own_ring_size = 1.7   # circle radius = tank radius x this
        self.party_own_outline = 0.0     # black outline around your own tank (pixels)
        self.party_own_label = 1         # highlighted own name label (dark background, colored border)
        self.party_mate_alpha = 1.0      # team mode: opacity of teammates
        self.party_enemy_alpha = 1.0     # team mode: opacity of the other team
        self.party_ffa_alpha = 1.0       # free-for-all: opacity of the other tanks
        # local 2 players (same keyboard): fire keys; player 1 moves with WASD, player 2 with the arrow keys
        self.local_p1_fire = "f"
        self.local_p2_fire = "space"

    def derive(self):
        """Values derived from the settings."""
        self.tank_back_speed = self.tank_speed * self.tank_back_ratio
        self.tank_hit_r = self.tank_r * (9.1 / 9.75)
        self.barrel = self.tank_r * (14.5 / 9.75)


C = _Settings()

# Visual/collision sizes (fixed)
ITEM_R = 9.0
GATLING_R = 2.0
BOMB_R = 5.0
SHARD_R = 1.8
MISSILE_R = 3.5
MINE_R = 5.0

# Key names allowed for the local mode's fire keys (settings.txt) -> browser KeyboardEvent.code.
# W, A, S, D and the arrow keys are left out: they move the tanks.
KEY_CODES = {c: "Key" + c.upper() for c in "bcefghijklmnopqrtuvxyz"}
KEY_CODES.update({str(d): "Digit%d" % d for d in range(10)})
KEY_CODES.update({"num%d" % d: "Numpad%d" % d for d in range(10)})
KEY_CODES.update({
    "space": "Space", "enter": "Enter", "numenter": "NumpadEnter",
    "lshift": "ShiftLeft", "rshift": "ShiftRight", "lctrl": "ControlLeft", "rctrl": "ControlRight",
    "numadd": "NumpadAdd", "numsub": "NumpadSubtract", "nummul": "NumpadMultiply", "numdiv": "NumpadDivide",
    "numdot": "NumpadDecimal", "comma": "Comma", "period": "Period", "slash": "Slash", "semicolon": "Semicolon",
    "quote": "Quote", "minus": "Minus", "equal": "Equal", "backslash": "Backslash", "backquote": "Backquote",
    "bracketleft": "BracketLeft", "bracketright": "BracketRight", "insert": "Insert", "delete": "Delete",
    "home": "Home", "end": "End", "pageup": "PageUp", "pagedown": "PageDown",
})

SETTINGS_NAME = "settings.txt"
LEGACY_NAME = "ayarlar.txt"  # settings file of older (Turkish) versions


class Setting:
    __slots__ = ("section", "key", "old_key", "desc", "attr", "index", "is_int", "scale", "min", "max", "choices",
                 "is_key")

    def __init__(self, key, old_key, desc, attr, mn=0, mx=0, is_int=False, scale=1.0, section=None, index=None,
                 choices=None, is_key=False):
        self.section, self.key, self.old_key, self.desc, self.attr = section, key, old_key, desc, attr
        self.index, self.is_int, self.scale, self.min, self.max = index, is_int, scale, mn, mx
        self.choices = tuple(KEY_CODES) if is_key else choices  # a key setting: one of the KEY_CODES names
        self.is_key = is_key

    def get(self):
        v = getattr(C, self.attr)
        return v[self.index] if self.index is not None else v

    def set_internal(self, v):
        if self.index is not None:
            getattr(C, self.attr)[self.index] = v
        else:
            setattr(C, self.attr, v)

    def value_str(self):
        if self.choices:
            return str(self.get())
        if self.is_int:
            return str(int(self.get()))
        return fmt_num(self.get() / self.scale)

    def set_from_file(self, n):
        if self.is_int:
            self.set_internal(int(round(n)))
        else:
            self.set_internal(n * self.scale)

    def description(self):
        return self.desc[i18n.LANGS.index(i18n.LANG)]


def fmt_num(v):
    r = round(v, 4)
    if r == int(r):
        return str(int(r))
    return repr(r)


def settings_list():
    def S(key, old, en, tr, attr, mn=0, mx=0, section=None, **kw):
        return Setting(key, old, (en, tr), attr, mn, mx, section=section, **kw)
    I = dict(is_int=True)
    sec = lambda en, tr: (en, tr)  # noqa: E731
    PW_NAMES = {PW_LASER: ("Laser", "Lazer"), PW_GATLING: ("Gatling", "Makineli"), PW_FRAG: ("Frag bomb", "Parça bombası"),
                PW_HOMING: ("Homing missile", "Güdümlü füze"), PW_MINE: ("Mine", "Mayın"), PW_SHIELD: ("Shield", "Kalkan"),
                PW_SPEED: ("Speed", "Hız"), PW_INVIS: ("Invisibility", "Görünmezlik"),
                PW_AIM: ("Aim line", "Nişan çizgisi")}
    PW_KEYS = {PW_LASER: ("laser", "lazer"), PW_GATLING: ("gatling", "makineli"), PW_FRAG: ("bomb", "bomba"),
               PW_HOMING: ("missile", "fuze"), PW_MINE: ("mine", "mayin"), PW_SHIELD: ("shield", "kalkan"),
               PW_SPEED: ("speed", "hiz"), PW_INVIS: ("invisibility", "gorunmezlik"),
               PW_AIM: ("aim_line", "nisan_cizgisi")}
    L = [
        Setting("language", "dil", ("Language of the game, the browser UI and this file: en = English, tr = Türkçe",
                                    "Oyunun, tarayıcı arayüzünün ve bu dosyanın dili: en = English, tr = Türkçe"),
                "language", choices=i18n.LANGS, section=sec("GENERAL", "GENEL")),

        S("tank_speed", "tank_hizi", "Forward speed of a tank (pixels/s; one cell is 40 pixels)",
          "Tankın ileri gitme hızı (piksel/sn; bir hücre 40 piksel)", "tank_speed", 10, 400, section=sec("TANK", "TANK")),
        S("reverse_speed_ratio", "geri_hiz_orani", "Reverse speed = forward speed x this ratio",
          "Geri gitme hızı = ileri hız x bu oran", "tank_back_ratio", 0.1, 2),
        S("turn_speed", "donus_hizi", "Turning speed of a tank (degrees/s)", "Tankın dönme hızı (derece/sn)",
          "turn_speed", 20, 1440, scale=DEG),
        S("tank_radius", "tank_yaricapi",
          "Tank size (collision radius, pixels). Must fit in the corridors: 2 x radius + 4 < cell - wall",
          "Tank boyutu (çarpışma yarıçapı, piksel). Koridora sığmalı: 2 x yarıçap + 4 < hücre - duvar", "tank_r", 3, 30),
        S("fire_interval", "atis_araligi", "Shortest time between two normal shots (s)",
          "Normal atışlar arası en kısa süre (sn)", "fire_cooldown", 0.02, 5),
        S("round_start_time", "round_baslangic_suresi", "Time the tanks stand still at the start of a round (s)",
          "Round başında tankların hareketsiz beklediği süre (sn)", "start_time", 0, 10),
        S("round_end_time", "round_bitis_suresi", "Time from the winning hit to the next maze (s)",
          "Vuruştan sonra yeni haritaya kadar geçen süre (sn)", "round_over_time", 0.5, 15),

        S("bullet_life", "mermi_omru", "Seconds until a bullet disappears", "Mermi kaç saniye sonra kaybolur",
          "bullet_life", 0.5, 60, section=sec("NORMAL BULLETS", "NORMAL MERMİ")),
        S("max_bounces", "max_sekme",
          "How many times a bullet can bounce (it disappears on the next bounce). 0 = no bouncing. "
          "Also applies to gatling bullets and bomb shards",
          "Mermi en fazla kaç kez seker (bir sonraki sekmede kaybolur). 0 = hiç sekmez. "
          "Makineli ve bomba parçaları için de geçerli", "max_bounces", 0, 100, **I),
        S("max_bullets", "max_mermi", "Most bullets a player can have on the field at once",
          "Bir oyuncunun aynı anda sahada olabilecek en fazla mermisi", "max_bullets", 1, 50, **I),
        S("bullet_speed", "mermi_hizi", "Bullet speed (pixels/s)", "Mermi hızı (piksel/sn)", "bullet_speed", 20, 400),
        S("bullet_radius", "mermi_yaricapi", "Bullet size (pixels)", "Mermi boyutu (piksel)", "bullet_r", 1, 8),

        S("maze_min_width", "labirent_min_genislik", "Smallest maze width (cells)",
          "Labirentin en az kaç hücre genişliğinde olacağı", "min_cols", 4, 40, section=sec("MAZE", "LABİRENT"), **I),
        S("maze_max_width", "labirent_max_genislik", "Largest maze width (cells)",
          "Labirentin en fazla kaç hücre genişliğinde olacağı", "max_cols", 4, 40, **I),
        S("maze_aspect_ratio", "labirent_en_boy_orani", "Maze height = width x this ratio",
          "Labirent yüksekliği = genişlik x bu oran", "rows_ratio", 0.2, 2),
        S("loop_ratio", "dongu_orani", "Share of dead ends opened up into loops (0 = none, 1 = all)",
          "Çıkmazların açılıp döngüye çevrilme oranı (0 = hiç, 1 = hepsi)", "braid_chance", 0, 1),
        S("cell_size", "hucre_boyutu", "Size of a maze cell (pixels). Smaller = narrower corridors",
          "Bir labirent hücresinin boyutu (piksel). Küçüldükçe koridorlar daralır", "cell_size", 15, 120),
        S("wall_thickness", "duvar_kalinligi", "Wall thickness (pixels)", "Duvar kalınlığı (piksel)", "wall_t", 2, 20),

        S("power_delay_min", "guc_aralik_min", "Shortest wait between two power-ups (s)",
          "İki güç arasındaki en kısa bekleme (sn)", "item_min_delay", 0.5, 120,
          section=sec("POWER-UPS - GENERAL", "ÖZEL GÜÇLER - GENEL")),
        S("power_delay_max", "guc_aralik_max", "Longest wait between two power-ups (s)",
          "İki güç arasındaki en uzun bekleme (sn)", "item_max_delay", 0.5, 120),
        S("power_max_count", "guc_max_sayi", "Most power-ups on the map at once (0 = power-ups off)",
          "Haritada aynı anda en fazla kaç güç olabilir (0 = güçler kapalı)", "item_max", 0, 20, **I),
        S("power_life", "guc_omru", "Seconds until an uncollected power-up disappears",
          "Alınmayan güç kaç saniye sonra kaybolur", "item_life", 3, 300),
    ]
    first = True
    for k in range(1, PW_COUNT):
        en, tr = PW_NAMES[k]
        L.append(S("power_" + PW_KEYS[k][0], "guc_" + PW_KEYS[k][1], en, tr, "power_on", 0, 1, index=k,
                   section=sec("WHICH POWER-UPS APPEAR? (1 = on, 0 = off)", "HANGİ GÜÇLER ÇIKSIN? (1 = açık, 0 = kapalı)")
                   if first else None, **I))
        first = False
    first = True
    for k in range(1, PW_COUNT):
        en, tr = PW_NAMES[k]
        L.append(S("power_" + PW_KEYS[k][0] + "_weight", "guc_" + PW_KEYS[k][1] + "_siklik", en, tr, "power_weights",
                   0, 100, index=k,
                   section=sec("HOW OFTEN POWER-UPS APPEAR (bigger = more often; e.g. 3 appears 3 times as often as 1)",
                               "GÜÇLERİN ÇIKMA SIKLIĞI (büyük sayı = daha sık; ör. 3 olan, 1 olandan 3 kat sık çıkar)")
                   if first else None, **I))
        first = False
    L += [
        S("laser_aim_time", "lazer_nisan_suresi", "Aiming time from pressing fire until the laser fires (s)",
          "Ateşe bastıktan sonra lazerin çıkmasına kadar geçen nişan süresi (sn)", "laser_charge", 0, 5,
          section=sec("LASER", "LAZER")),
        S("laser_range", "lazer_menzil", "Longest distance the laser travels (pixels)",
          "Lazerin gidebileceği en uzun mesafe (piksel)", "laser_max_len", 50, 5000),
        S("laser_bend_rate", "lazer_kivrilma_hizi", "How fast the laser bends towards an opponent (degrees/pixel). 0 = never",
          "Lazerin rakibe doğru kıvrılma hızı (derece/piksel). 0 = hiç kıvrılmaz", "laser_turn", 0, 10, scale=DEG),
        S("laser_max_bend", "lazer_max_kivrilma", "Most the laser can bend in total (degrees)",
          "Lazerin toplamda en fazla kaç derece kıvrılabileceği", "laser_max_bend", 0, 360, scale=DEG),
        S("laser_target_angle", "lazer_hedef_acisi",
          "The laser bends towards an opponent within this angle (degrees) of its direction",
          "Rakip, lazerin gidiş yönüne göre bu açı (derece) içindeyse lazer ona kıvrılır", "laser_cone", 0, 180, scale=DEG),
        S("laser_show_time", "lazer_gorunme_suresi", "How long the beam stays on screen (s)",
          "Lazer ışınının ekranda kalma süresi (sn)", "laser_show", 0.05, 5),

        S("gatling_ammo", "makineli_mermi", "Number of bullets", "Toplam mermi sayısı", "gatling_ammo", 1, 500,
          section=sec("GATLING", "MAKİNELİ"), **I),
        S("gatling_time", "makineli_sure", "Usable time after the first shot (s)",
          "İlk atıştan sonra kullanılabileceği süre (sn)", "gatling_time", 0.2, 60),
        S("gatling_interval", "makineli_atis_araligi", "Time between two bullets (s)", "İki mermi arası süre (sn)",
          "gatling_rate", 0.01, 2),
        S("gatling_bullet_speed", "makineli_mermi_hizi", "Bullet speed (pixels/s)", "Mermi hızı (piksel/sn)",
          "gatling_speed", 20, 400),
        S("gatling_bullet_life", "makineli_mermi_omru", "Seconds until a bullet disappears",
          "Mermi kaç saniye sonra kaybolur", "gatling_life", 0.1, 30),
        S("gatling_spread", "makineli_sapma", "Random spread of the bullets (degrees, +/-)",
          "Mermilerin rastgele sapma açısı (derece, +/-)", "gatling_spread", 0, 90, scale=DEG),

        S("bomb_speed", "bomba_hizi", "Speed of the bomb (pixels/s)", "Bombanın hızı (piksel/sn)", "bomb_speed", 10, 400,
          section=sec("FRAG BOMB", "PARÇA BOMBASI")),
        S("bomb_fuse", "bomba_fitil", "Seconds until the bomb explodes by itself",
          "Bomba kendiliğinden kaç saniye sonra patlar", "bomb_fuse", 0.2, 30),
        S("bomb_shard_count", "bomba_parca_sayisi", "Number of shards when it explodes", "Patlayınca çıkan parça sayısı",
          "shard_count", 1, 100, **I),
        S("bomb_shard_speed", "bomba_parca_hizi", "Shard speed (pixels/s)", "Parçaların hızı (piksel/sn)",
          "shard_speed", 20, 400),
        S("bomb_shard_life", "bomba_parca_omru", "Seconds until the shards disappear", "Parçalar kaç saniye sonra kaybolur",
          "shard_life", 0.1, 10),

        S("missile_speed", "fuze_hizi", "Missile speed (pixels/s). A little faster than a tank is recommended",
          "Füzenin hızı (piksel/sn). Tank hızından biraz fazla olması önerilir", "missile_speed", 20, 400,
          section=sec("HOMING MISSILE", "GÜDÜMLÜ FÜZE")),
        S("missile_life", "fuze_omru", "Seconds after launch until the missile burns out",
          "Füze ateşlendikten kaç saniye sonra kendiliğinden söner", "missile_life", 0.5, 120),
        S("missile_turn_speed", "fuze_donus_hizi",
          "Turning speed while chasing a visible target (degrees/s). Lower = easier to escape",
          "Gördüğü hedefe yönelirken dönüş hızı (derece/sn). Düşük = kaçması kolay", "missile_turn", 10, 2000, scale=DEG),
        S("missile_corner_turn_speed", "fuze_kose_donus_hizi",
          "Turning speed at corners while path-finding or searching (degrees/s)",
          "Labirentte yol bulurken/ararken köşe dönüş hızı (derece/sn)", "missile_turn_nav", 10, 2000, scale=DEG),
        S("missile_lose_lock_time", "fuze_kilit_kaybetme_suresi",
          "If the target is out of sight this long (s), the lock breaks and the missile starts searching",
          "Hedef bu kadar saniye görünmezse kilit kopar ve füze aramaya geçer", "missile_lose_time", 0, 120),
        S("missile_straight_time", "fuze_duz_gitme_suresi", "Time the missile flies straight after launch (s)",
          "Ateşlendikten sonra dönmeden düz gittiği süre (sn)", "missile_straight", 0, 5),
        S("missile_owner_safe_time", "fuze_sahip_koruma_suresi", "For this long after launch it cannot hit its owner (s)",
          "Ateşlendikten sonra bu süre boyunca atan oyuncuyu vuramaz (sn)", "missile_safe", 0, 30),

        S("mine_count", "mayin_sayisi", "Mines per power-up", "Bir güçle kaç mayın bırakılabilir", "mine_count", 1, 20,
          section=sec("MINE", "MAYIN"), **I),
        S("mine_arm_time", "mayin_kurulma_suresi", "Seconds after dropping until it can explode",
          "Bırakıldıktan kaç saniye sonra patlayabilir hale gelir", "mine_arm", 0, 30),
        S("mine_hide_time", "mayin_gizlenme_suresi", "Seconds after dropping until opponents can no longer see it",
          "Bırakıldıktan kaç saniye sonra rakibin ekranından kaybolur", "mine_hide", 0, 120),

        S("bot_difficulty", "bot_zorluk",
          "Preselected difficulty in single player: 1 = Easy, 2 = Medium, 3 = Hard, 4 = Very Hard (can be changed in game)",
          "Tek kişilik oyunda seçili gelen zorluk: 1 = Kolay, 2 = Orta, 3 = Zor, 4 = Çok Zor (oyunda da değiştirilebilir)",
          "bot_start_level", 1, 4, section=sec("SINGLE PLAYER (BOT)", "TEK KİŞİLİK (BOT)"), **I),

        S("party_mode", "parti_mod", "Preselected mode: 0 = free-for-all, 1 = teams",
          "Açılışta seçili mod: 0 = herkes tek, 1 = takımlı", "party_team_mode", 0, 1,
          section=sec("MULTIPLAYER (LabirentTankMultiplayer and LabirentTankLocal) - the host can change these in the lobby",
                      "ÇOK OYUNCULU (LabirentTankMultiplayer ve LabirentTankLocal) - lobide oda sahibi değiştirebilir"),
          **I),
        S("party_team_pick", "parti_takim_secimi", "Team mode: 0 = players choose their team, 1 = auto-balanced",
          "Takımlı modda: 0 = oyuncular takımını kendisi seçer, 1 = otomatik dengeli dağıtılır", "party_team_pick", 0, 1, **I),
        S("party_friendly_fire", "parti_dost_atesi",
          "Friendly fire: 1 = on, 0 = off (when off, bullets pass through teammates)",
          "Takım arkadaşını vurabilme: 1 = açık, 0 = kapalı (kapalıyken mermiler arkadaşın içinden geçer)",
          "party_friendly_fire", 0, 1, **I),
        S("party_round_time", "parti_round_suresi", "Round time limit (s). When it runs out the round is a draw. 0 = no limit",
          "Round süre sınırı (sn). Süre dolunca round berabere biter. 0 = sınır yok", "party_time_limit", 0, 600, **I),
        S("party_match_target", "parti_mac_hedefi",
          "Match target: the first to reach this score (in team mode: rounds won by a team) wins. 0 = unlimited",
          "Maç hedefi: bu puana ilk ulaşan (takımlıda bu kadar round kazanan takım) maçı kazanır. 0 = sınırsız",
          "party_target", 0, 100, **I),
        S("party_maze_min_width", "parti_labirent_min_genislik", "Smallest multiplayer maze width (cells)",
          "Çok oyunculu harita genişliği en az (hücre)", "party_min_cols", 8, 60, **I),
        S("party_maze_max_width", "parti_labirent_max_genislik", "Largest multiplayer maze width (cells)",
          "Çok oyunculu harita genişliği en fazla (hücre)", "party_max_cols", 8, 60, **I),
        S("party_team_same_color", "parti_takim_tek_renk",
          "Team mode: all tanks of a team have the same color. 1 = yes, 0 = each player gets a shade of the team color",
          "Takımlı modda takımdaki tüm tanklar aynı renk: 1 = evet, 0 = her oyuncu kendi tonunda", "party_team_color", 0, 1, **I),
        S("party_own_circle", "parti_kendi_daire", "Colored circle under your own tank, shown only on your screen: 1 = on, 0 = off",
          "Kendi tankının altında, sadece senin ekranında görünen renkli daire: 1 = açık, 0 = kapalı", "party_own_ring", 0, 1, **I),
        S("party_own_circle_size", "parti_kendi_daire_boyutu", "Size of that circle (times the tank radius)",
          "Bu dairenin büyüklüğü (tank yarıçapının kaç katı)", "party_own_ring_size", 1, 4),
        S("party_own_outline", "parti_kendi_cerceve", "Thickness of a black outline around your own tank (pixels). 0 = none",
          "Kendi tankının etrafındaki siyah çerçevenin kalınlığı (piksel). 0 = çerçeve yok", "party_own_outline", 0, 6),
        S("party_own_label", "parti_kendi_etiket", "Highlight your own name label (dark background, colored border): 1 = yes, 0 = no",
          "Kendi isim etiketin belirgin olsun (opak koyu zemin, renkli çerçeve): 1 = evet, 0 = hayır", "party_own_label", 0, 1, **I),
        S("party_teammate_opacity", "parti_takim_arkadasi_opaklik",
          "Team mode: opacity of teammates (1 = fully visible, 0.5 = half transparent). Your own tank is always 1",
          "Takımlı modda takım arkadaşlarının opaklığı (1 = tam görünür, 0.5 = yarı saydam). Kendi tankın hep 1",
          "party_mate_alpha", 0.2, 1),
        S("party_enemy_team_opacity", "parti_rakip_takim_opaklik", "Team mode: opacity of the other team's tanks",
          "Takımlı modda rakip takım tanklarının opaklığı", "party_enemy_alpha", 0.2, 1),
        S("party_ffa_opacity", "parti_herkes_tek_opaklik", "Free-for-all: opacity of the other players' tanks",
          "Herkes tek modunda diğer oyuncuların tanklarının opaklığı", "party_ffa_alpha", 0.2, 1),

        S("local_p1_fire_key", "yerel_o1_ates_tusu",
          "Fire key of player 1 (moves with W A S D). A key name: a letter (not w a s d), a digit, num0-num9, "
          "space, enter, numenter, lshift, rshift, lctrl, rctrl, comma, period, slash, ... "
          "Each browser can also change it in the lobby",
          "1. oyuncunun ateş tuşu (W A S D ile hareket eder). Bir tuş adı: harf (w a s d olamaz), rakam, num0-num9, "
          "space, enter, numenter, lshift, rshift, lctrl, rctrl, comma, period, slash, ... "
          "Lobide de değiştirilebilir (o tarayıcıda hatırlanır)", "local_p1_fire", is_key=True,
          section=sec("LOCAL 2 PLAYERS (LabirentTankLocal) - two players on one keyboard, up to 6 bots; "
                      "the other settings come from MULTIPLAYER above",
                      "YEREL 2 OYUNCU (LabirentTankLocal) - aynı klavyede iki oyuncu, en fazla 6 bot; "
                      "diğer ayarlar yukarıdaki ÇOK OYUNCULU bölümünden gelir")),
        S("local_p2_fire_key", "yerel_o2_ates_tusu",
          "Fire key of player 2 (moves with the arrow keys). Same key names as above",
          "2. oyuncunun ateş tuşu (ok tuşlarıyla hareket eder). Tuş adları yukarıdaki gibi", "local_p2_fire",
          is_key=True),

        S("shield_time", "kalkan_suresi", "Shield duration (s); it also breaks on the first hit",
          "Kalkanın süresi (sn); ilk isabette de kırılır", "shield_time", 0.5, 120,
          section=sec("PASSIVE POWER-UPS", "PASİF GÜÇLER")),
        S("speed_time", "hiz_suresi", "Speed power-up duration (s)", "Hız gücünün süresi (sn)", "speed_time", 0.5, 120),
        S("speed_multiplier", "hiz_carpani", "Tank speed multiplier with the speed power-up",
          "Hız gücü alınca tank hızı kaç katına çıkar", "speed_mul", 1, 5),
        S("invisibility_time", "gorunmezlik_suresi",
          "Invisibility duration (s). Opponents cannot see you at all; firing ends it immediately",
          "Görünmezliğin süresi (sn). Rakip seni hiç göremez; ateş edersen görünmezlik hemen biter", "invis_time", 0.5, 120),
        S("aim_line_time", "nisan_cizgisi_suresi",
          "Aim line duration (s). Shows the full bounce path of your next bullet, only on your own screen; "
          "the line fades out as the time runs down",
          "Nişan çizgisinin süresi (sn). Bir sonraki merminin tüm sekme rotasını sadece senin ekranında gösterir; "
          "süre azaldıkça çizgi soluklaşır", "aim_time", 0.5, 120),
    ]
    return L


# Default values at program start (before the settings file is read)
DEFAULT_VALUES = {s.key: s.value_str() for s in settings_list()}

HEADER = {
    "en": ["# =====================================================================",
           "#  LABIRENT TANK SETTINGS",
           "#  Change a value after the '=' sign, save, and restart the game.",
           "#  Use a dot for decimals (e.g. 4.5).",
           "#  Delete this file to get the defaults back on the next start.",
           "# ====================================================================="],
    "tr": ["# =====================================================================",
           "#  LABİRENT TANK AYARLARI",
           "#  Değeri '=' işaretinden sonra değiştirin, kaydedin ve oyunu yeniden açın.",
           "#  Ondalık sayılar için nokta kullanın (ör. 4.5).",
           "#  Bu dosyayı silerseniz bir sonraki açılışta varsayılanlar geri gelir.",
           "# ====================================================================="],
}


def base_dir():
    """settings.txt lives next to the launcher (.py) that started the game."""
    return os.path.dirname(os.path.abspath(sys.argv[0])) if sys.argv and sys.argv[0] else os.getcwd()


def settings_path():
    return os.path.join(base_dir(), SETTINGS_NAME)


def write_settings(path):
    li = i18n.LANGS.index(i18n.LANG)
    text = "\r\n".join(HEADER[i18n.LANG]) + "\r\n"
    for s in settings_list():
        if s.section:
            text += "\r\n\r\n# ---------- %s ----------\r\n" % s.section[li]
        text += "\r\n# %s\r\n%s = %s\r\n" % (s.description(), s.key, s.value_str())
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def _read(path):
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            return f.read()
    except UnicodeDecodeError:
        with open(path, "r", encoding="cp1254", errors="replace") as f:  # saved as ANSI by Notepad
            return f.read()


def load_settings(path=None):
    """Reads the settings; returns (file path, warnings). Warnings are in the configured language."""
    path = path or settings_path()
    warns = []  # (text key, args) — formatted once the language is known
    lst = settings_list()
    name = os.path.basename(path)
    try:
        source = path
        migrated = False
        if not os.path.exists(path):
            legacy = os.path.join(os.path.dirname(path), LEGACY_NAME)
            if os.path.exists(legacy):  # older Turkish version: take its values over
                source, migrated = legacy, True
                C.language = "tr"
            else:
                i18n.set_lang(C.language)
                try:
                    write_settings(path)
                except OSError as e:
                    warns.append(("w_create", (name, e)))
                return path, [t(k, *a) for k, a in warns]
        try:
            data = _read(source)
        except OSError as e:
            warns.append(("w_read", (os.path.basename(source), e)))
            return path, [t(k, *a) for k, a in warns]

        by_key = {}
        for s in lst:
            by_key[s.key] = s
            by_key[s.old_key] = s
        seen = set()
        for line_no, raw in enumerate(data.splitlines(), 1):
            ln = raw.strip().lstrip("﻿")
            if not ln or ln.startswith("#"):
                continue
            if "=" not in ln:
                warns.append(("w_syntax", (line_no, ln)))
                continue
            k, v = ln.split("=", 1)
            k = k.strip().lower()
            v = v.strip()
            s = by_key.get(k)
            if s is None:
                warns.append(("w_unknown", (line_no, k)))
                continue
            seen.add(s.key)
            if s.choices:
                v = v.lower()
                if v not in s.choices:
                    if s.is_key:
                        warns.append(("w_key", (line_no, s.key)))
                    else:
                        warns.append(("w_choice", (line_no, s.key, " / ".join(s.choices))))
                    continue
                s.set_internal(v)
                continue
            v = v.replace(",", ".")
            try:
                n = float(v)
            except ValueError:
                warns.append(("w_number", (line_no, s.key, v)))
                continue
            if n < s.min or n > s.max:
                warns.append(("w_range", (line_no, s.key, fmt_num(s.min), fmt_num(s.max))))
                continue
            s.set_from_file(n)

        # consistency checks
        if C.min_cols > C.max_cols:
            C.min_cols, C.max_cols = C.max_cols, C.min_cols
        if C.party_min_cols > C.party_max_cols:
            C.party_min_cols, C.party_max_cols = C.party_max_cols, C.party_min_cols
        if C.item_min_delay > C.item_max_delay:
            C.item_min_delay, C.item_max_delay = C.item_max_delay, C.item_min_delay
        if 2 * C.tank_r + 4 > C.cell_size - C.wall_t:
            warns.append(("w_fit", (fmt_num(C.tank_r), fmt_num(C.cell_size), fmt_num(C.wall_t))))
            for s in lst:
                if s.attr in ("tank_r", "cell_size", "wall_t"):
                    s.set_from_file(float(DEFAULT_VALUES[s.key]))
        if C.local_p1_fire == C.local_p2_fire:
            warns.append(("w_same_keys", (C.local_p1_fire,)))
            for s in lst:
                if s.attr in ("local_p1_fire", "local_p2_fire"):
                    s.set_internal(DEFAULT_VALUES[s.key])

        i18n.set_lang(C.language)
        if migrated:
            warns.append(("w_migrated", (LEGACY_NAME,)))
        # Settings missing from the file (older version) or a migrated file: rewrite, keeping the values.
        # The file is also rewritten when the language was changed, so the descriptions follow it.
        if migrated or any(s.key not in seen for s in lst) or HEADER[i18n.LANG][1] not in data:
            try:
                write_settings(path)
            except OSError as e:
                warns.append(("w_update", (name, e)))
        return path, [t(k, *a) for k, a in warns]
    finally:
        i18n.set_lang(C.language)
        C.derive()


def print_settings():
    print(t("settings_changed"))
    changed = False
    for s in settings_list():
        v, d = s.value_str(), DEFAULT_VALUES[s.key]
        if v != d:
            print("   %-28s = %s   %s" % (s.key, v, t("settings_default_was", d)))
            changed = True
    if not changed:
        print(t("settings_default"))
