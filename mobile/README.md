# Labirent Tank for Android

The phone version of the game: no computer needed. One phone opens a room, the others join over the same
Wi-Fi or hotspot; or play alone against 1-15 bots. **In development.**

## Install

1. Download `LabirentTank.apk` from the `mobile-latest` pre-release on the repository's Releases page.
2. Open it on the phone and allow installing from this source.
3. All phones in a room need the same version. The release notes say whether the build is signed with the permanent
   key. If Android refuses an update, the old app was signed with another key: uninstall it first.

## Signing key

Android installs an update only if it is signed with the same key as the installed app. The owner creates the key once
with `android/make_key.py` and stores it as the repository secrets `ANDROID_KEYSTORE` and `ANDROID_KEYSTORE_PASSWORD`.
Never commit it; without the secrets the build uses a temporary key. Planned work: [TODO.md](TODO.md).

## How it works

| Part | What it does |
|---|---|
| `web/index.html`, `style.css`, `app.js` | The page every phone shows (a WebView inside the app): menus, room, game screen |
| `web/render.js`, `input.js`, `controls.js`, `demo.js`, `i18n.js` | Drawing, joystick and buttons, their places and sizes, joystick example in the settings, English and Turkish texts |
| `web/sound.js`, `changes.js` | Sounds computed by formula and vibration; finds shots, bounces, lasers and mines by comparing two states |
| `web/ground.js`, `storm.js` | Themes, floor and walls painted once per round (big maps in sharp tiles around you), craters; storms |
| `web/slides/` | Pictures behind the menu, made from the real game by `tools/make_slides.js` (run it again when the look changes) |
| `web/host.js` | Web Worker on the host's phone that runs the game and sends its state 60 times a second |
| `web/engine/rules.js`, `web/i18n_rules.js` | The game rules that can be changed in the settings: limits, defaults; their texts |
| `web/engine/settings.js` | All tunables and codes, the types of tanks included (`TANK_...`) |
| `web/engine/mortar.js` | Mortar tank: the sector it reaches, the target circle, flight time, what the camera shows |
| `web/engine/shift.js` | Changing maze: the countdown, the freeze, waiting for every phone |
| `web/engine/flags.js`, `area.js`, `endless.js` | Capture the flag; holding an area; what both share (coming back, protection, clock) |
| `web/engine/cup.js`, `web/bracket.js` | Tournament: the draw, the matches of a stage side by side, ranking; its tree and podium on the screen |
| `web/engine/practice.js` | The test area of the settings: a maze without opponents |
| `web/engine/tutorial.js` | The tutorial: short tasks in the real game |
| `web/engine/` | The game itself: port of the Python engine (rules, physics, mazes, bots) |
| `android/…/Relay.java` | WebSocket server on the host's phone; passes messages between `host.js` and the players |
| `android/…/Discovery.java` | Finds rooms on the network (UDP broadcast, port 38381) |
| `android/…/MainActivity.java` | WebView, full screen, Wi-Fi handling, the `LT` bridge used by the page |
| `test/relay.test.js` | Tests of the relay and discovery (Java 17+, Node 22+) |
| `test/engine.test.js` | Compares the engine with recorded Python matches (`fixtures.json`, made by `make_fixtures.py`) and tests the phone-only parts; `node mobile/test/engine.test.js <word>` runs a subset |

The APK is built by `.github/workflows/android.yml`; nothing has to be installed to build it.
