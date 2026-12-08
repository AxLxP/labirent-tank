"""Server-side texts in English and Turkish.

The language comes from the `language` setting in settings.txt (en / tr). The browser UI has its own
translations in static/index.html and follows the server language unless the page is opened with
?lang=en or ?lang=tr.
"""

LANGS = ("en", "tr")
LANG = "en"

TEXTS = {
    # ---- console
    "title_duel": ("LABIRENT TANK - Server running", "LABİRENT TANK - Sunucu çalışıyor"),
    "title_single": ("LABIRENT TANK - Single player (vs bot)", "LABİRENT TANK - Tek Kişilik (bota karşı)"),
    "title_party": ("LABIRENT TANK - Multiplayer (2-8 players)", "LABİRENT TANK - Çok Oyunculu (2-8 oyuncu)"),
    "title_local": ("LABIRENT TANK - Local 2 players (same keyboard, up to 6 bots)",
                    "LABİRENT TANK - Yerel 2 Oyuncu (aynı klavye, en fazla 6 bot)"),
    "local_only": ("Local mode: both players use this computer's keyboard; the game only runs on this computer.",
                   "Yerel mod: iki oyuncu da bu bilgisayarın klavyesini kullanır; oyun sadece bu bilgisayarda çalışır."),
    "open_here": ("To play on this computer, open in your browser:", "Bu bilgisayarda oynamak için tarayıcıda açın:"),
    "single_local": ("Single player mode: the game only runs on this computer.",
                     "Tek kişilik mod: oyun sadece bu bilgisayarda çalışır."),
    "no_ip": ("WARNING: no local network address found. Is this computer connected to a network?",
              "UYARI: Yerel ağ adresi bulunamadı. Bilgisayar ağa bağlı mı?"),
    "others_open": ("Players on other computers should open:", "Diğer bilgisayardaki oyuncu tarayıcısına şunu yazsın:"),
    "many_ips": ("(If there are several addresses, the one starting with 192.168... is usually right.)",
                 "(Birden fazla adres varsa genellikle 192.168... ile başlayan doğrudur.)"),
    "edit_settings": ("   (To change them: %s)", "   (Değiştirmek için: %s)"),
    "warning": ("WARNING: %s", "UYARI: %s"),
    "no_numba": ("WARNING: numba is not installed; the game still works but bots compute less.",
                 "UYARI: numba kurulu değil; oyun yine çalışır ama botlar daha az hesap yapar."),
    "no_numba2": ("         To install it:  python -m pip install numba", "       Kurmak için:  python -m pip install numba"),
    "how_to_quit": ("Close this window (or press Ctrl+C) to stop the game.",
                    "Oyunu kapatmak için bu pencereyi kapatın (veya Ctrl+C)."),
    "warmup": ("Preparing the physics engine (may take a few seconds the first time)...",
               "Fizik motoru hazırlanıyor (ilk açılışta biraz sürebilir)..."),
    "port_busy": ("Could not start the server: port in use.", "Sunucu başlatılamadı: port kullanımda."),
    "slow": ("WARNING: this computer cannot simulate the game at 60 steps/s (step took %.1f ms).",
             "UYARI: bu bilgisayar oyunu 60 adım/sn hızında hesaplayamıyor (adım %.1f ms)."),
    "joined": ("Player %d connected (%s)", "Oyuncu %d bağlandı (%s)"),
    "left": ("Player %d left", "Oyuncu %d ayrıldı"),
    "conn_error": ("Connection error:", "Bağlantı hatası:"),
    "closed": ("Closed.", "Kapatıldı."),
    "press_enter": ("Press Enter to close...", "Kapatmak için Enter'a basın..."),

    # ---- settings
    "settings_changed": ("Settings (changed ones; everything else is default):",
                         "Ayarlar (değiştirilenler; diğerleri varsayılan):"),
    "settings_default": ("   all default", "   hepsi varsayılan"),
    "settings_default_was": ("(default %s)", "(varsayılan %s)"),
    "w_create": ("could not create %s: %s", "%s oluşturulamadı: %s"),
    "w_read": ("could not read %s: %s", "%s okunamadı: %s"),
    "w_update": ("could not update %s: %s", "%s güncellenemedi: %s"),
    "w_syntax": ("line %d not understood: %r", "satır %d anlaşılamadı: %r"),
    "w_unknown": ("line %d: unknown setting %r", "satır %d: bilinmeyen ayar %r"),
    "w_number": ("line %d: expected a number for %s, got %r", "satır %d: %s için sayı bekleniyordu, %r yazılmış"),
    "w_choice": ("line %d: %s must be one of %s", "satır %d: %s şunlardan biri olmalı: %s"),
    "w_range": ("line %d: %s must be between %s and %s, using the default",
                "satır %d: %s %s ile %s arasında olmalı, varsayılan kullanılıyor"),
    "w_fit": ("the tank does not fit in the corridors (2 x %s + 4 > %s - %s); tank_radius, cell_size and "
              "wall_thickness were reset to their defaults",
              "tank koridora sığmıyor (2 x %s + 4 > %s - %s); tank_radius, cell_size ve wall_thickness "
              "varsayılana döndü"),
    "w_migrated": ("settings were taken over from the old %s file", "ayarlar eski %s dosyasından aktarıldı"),
    "w_key": ("line %d: %s must be a key name such as f, g, space, enter, rshift, rctrl, num0 or 1 "
              "(not w, a, s, d), using the default",
              "satır %d: %s bir tuş adı olmalı, ör. f, g, space, enter, rshift, rctrl, num0 veya 1 "
              "(w, a, s, d olamaz), varsayılan kullanılıyor"),
    "w_same_keys": ("the two local players have the same fire key (%s); both fire keys were reset to their defaults",
                    "iki yerel oyuncunun ateş tuşu aynı (%s); iki ateş tuşu da varsayılana döndü"),

    # ---- lobby
    "need2": ("At least 2 players (or bots) are needed", "En az 2 oyuncu (veya bot) gerekli"),
    "need_teams": ("Both teams need at least one player", "İki takımda da en az bir oyuncu olmalı"),
    "player_n": ("Player %d", "Oyuncu %d"),
}

BOT_LEVEL_NAMES = {
    "en": ["Easy", "Medium", "Hard", "Very Hard"],
    "tr": ["Kolay", "Orta", "Zor", "Çok Zor"],
}


def set_lang(lang):
    global LANG
    LANG = lang if lang in LANGS else "en"


def t(key, *args):
    s = TEXTS[key][LANGS.index(LANG)]
    return s % args if args else s


def level_names():
    return list(BOT_LEVEL_NAMES[LANG])
