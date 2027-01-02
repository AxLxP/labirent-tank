# AGENTS.md — guide for AI assistants working on Labirent Tank

Read this file first. It describes what the project is, how it is built, the rules that must not be
broken, and the decisions the owner has already made. Keep it up to date when you change the architecture,
the protocol, the settings or a design decision (see "Keeping this file current" at the end).

## What the project is

A LAN multiplayer 2D tank game in a random maze, played in the browser.
- One computer runs a Python server; the other players only open a web page. There are no accounts and no internet.
- The server is authoritative: it runs the whole simulation at 60 Hz. Browsers only send key presses and draw the state they receive.
- Bullets bounce off walls. The first hit wins the round, a new random maze is generated every round, and power-ups spawn on the map.

Four modes, each started by its own launcher (all four use the same code):

| Launcher | Mode | Default port | Listens on |
|---|---|---|---|
| `LabirentTank.py` | 2 players (duel) | 8080 | 0.0.0.0 |
| `LabirentTankSinglePlayer.py` | 1 player vs bot | 8180 | 127.0.0.1 only |
| `LabirentTankMultiplayer.py` | 2–8 players ("party"): free-for-all or 2 teams, bots | 8280 | 0.0.0.0 |
| `LabirentTankLocal.py` | 2 players on one keyboard + up to 6 bots ("local"); party rules | 8380 | 127.0.0.1 only |

The owner is Turkish and plays with friends on Windows PCs. The repo is in English and the game is
bilingual (English default, Turkish selectable). Talk to the owner in Turkish unless asked otherwise.

## How to run and test

```bash
python -m pip install -r requirements.txt     # numpy, numba
python LabirentTankMultiplayer.py             # opens the browser; --no-browser, or a port number as argument
python tests.py                               # all tests (~2 min); python tests.py <substring> for a subset
LABIRENT_NUMBA=0 python tests.py maze         # run without numba (pure-Python fallback)
```

- **Always run `python tests.py` after a change.** CI (`.github/workflows/tests.yml`) runs it on Ubuntu and Windows. It skips changes that only touch `mobile/` or `.md` files (owner's decision); `android.yml` tests the phone app.
- **For UI changes,** also open the page in a browser and look at it. A headless Chrome screenshot via Playwright works well.

## File map

```
LabirentTank*.py              launchers: check Python/numpy, then labirent_tank.server.main(mode)
labirent_tank/
  server.py      asyncio HTTP + minimal RFC 6455 WebSocket (stdlib only); game loop thread at 60 Hz; console output
  game.py        Game: tanks, bullets, power-ups, missile AI, laser, mines, items, rounds, JSON messages
  party.py       PartyGame(Game): lobby, host, teams, colors, scoring, round/match end, roster message
  local.py       LocalGame(PartyGame): one browser connection holds two slots (local 2-player mode)
  bot.py         Bot: perception, target picking, shot planning, special-weapon use, navigation, dodging
  physics.py     numba kernels: wall collision, bounce step, tank move, line of sight, BFS, laser path,
                 bot shot simulation (sim_shot/plan_shot) and dodge simulation (clearance); warmup()
  maze.py        5 maze algorithms + braid (loops) + wall-rectangle building (merged runs)
  settings.py    all tunables in object C; settings.txt read/write (EN keys, legacy TR keys accepted)
  i18n.py        server-side EN/TR texts (console, warnings, lobby messages, bot level names)
  static/index.html   the whole browser client (HTML + CSS + JS in one file, canvas rendering)
tests.py         tests (plain functions named test_*, own tiny runner, no pytest needed)
docs/            README screenshots; docs/icons/*.png = power-up icons for the README (48x48, rendered from
                 drawIcon() in index.html, e.g. with headless Edge/Chrome; re-render if an icon changes)
README.md / README.tr.md   user documentation (English / Turkish)
mobile/          Android app (in development, see "Android app" below); .github/workflows/android.yml builds the APK
```

## Architecture

### Server loop (`server.py`)
- **Game loop thread:** a separate thread calls `game.step(dt)` 60 times per second, with dt measured and clamped to at most 0.05 s. After each step it broadcasts `state_json()`. On Windows it calls `timeBeginPeriod(1)` so `time.sleep` is precise.
- **Networking:** the asyncio event loop handles HTTP and WebSocket. `Client.send()` is thread-safe: it uses a deque plus `call_soon_threadsafe`. State messages are dropped when a client's queue is full. If an important message cannot be queued, the connection is closed.
- **Locking:** every game access holds `game.mu`, an RLock.
- **HTTP routes:** `/` → index.html, `/ws` → WebSocket, `/favicon.ico` → 204.

### Simulation (`game.py`)
- **`step(dt)` order:**
  1. Party hook (`party_step`).
  2. Phase handling (`waiting` / `starting` / `playing` / `roundover`).
  3. Bots `think()`.
  4. `update_tank` for each tank (movement, fire handling, item pickup).
  5. `separate_tanks`.
  6. Bullets.
  7. Mines.
  8. Laser beams.
  9. Items.
  10. Round-over timer → `new_round()`.
- **Bullets:** advance in 3 sub-steps per tick with `physics.step_bounce`. Bouncing is axis-separated; a corner bounce counts as one bounce. A bullet disappears when `bounces > max_bounces`.
- **"Armed" rule:** a projectile cannot hit its owner until it has moved more than `tank_hit_r + r + 2` away from the owner, or has bounced.
- **Hit handling:** `hit_tank()` breaks a shield first; otherwise it calls `tank_hit()`. `can_damage(owner, i)` handles friendly fire.
- **Invisibility:** any shot (`spawn_proj`) or the start of laser aiming ends it (`break_invis` emits a "reveal" fx). Dropping mines does not end it.
- **Aim line:** a passive with only a time limit (`aim_time`); firing does not end it. The server only sets `passive`/`ptime`; it never computes or sends the path. The owner's browser simulates the next normal bullet's bounce path itself (see Client below).
- **Homing missile:**
  - It starts locked on the nearest enemy.
  - **Target visible:** it turns towards the target at `missile_turn`.
  - **Locked but out of sight:** it follows the BFS path (`path_heading`).
  - **Lost lock:** after `missile_lose_time` out of sight it switches to search mode: cell-by-cell waypoints, prefers unvisited cells, going straight has weight 2, never turns back.
  - **In search mode:** it locks on to the first damageable visible tank, which can be its owner. It cannot see invisible tanks. It cannot hit its owner during `missile_safe`.
- **Laser:** it passes through walls. It bends towards the enemy with the smallest angle inside `laser_cone`, limited by `laser_turn` per pixel and `laser_max_bend` in total.

### Maze
- **Grid:** `east[r][c]` / `south[r][c]` say whether a wall closes that side of a cell. They are stored as numpy uint8 arrays.
- **Algorithms:** backtracker, Prim, Kruskal, growing tree, recursive division; then `braid(braid_chance)` turns dead ends into loops.
- **Wall rectangles:** collinear wall pieces are merged into rectangles. For fast lookup, `W` is the tuple `(walls (M,4), gstart, gidx, cols, rows, cell)`, where `gstart`/`gidx` list, for each cell, the walls touching it (CSR layout).
- **Spawns:** tanks are spread by farthest-point sampling on BFS distances. Candidates are cells at ≥ 0.6 × the current maximum minimum-distance.
- **Party mode** always uses a big map (`party_min_cols..party_max_cols`, rows ratio at least 0.66).

### Bot (`bot.py`)
- **Levels:** Easy, Medium, Hard, Very Hard; parameters are in the `BOT_LEVELS` dataclasses.
- **Perception:** it always knows where its target is, except while the target is invisible; then it goes to the last-seen spot and searches. It picks the nearest visible enemy by BFS distance and re-evaluates every 0.4 s.
- **Normal shots:**
  - It first checks the current angle with `sim_shot`, which uses the game's own bounce physics.
  - If that misses, `plan_shot` scans turning angles (k = 1..58 steps each way) and picks the one with the lowest cost, `rot + t * 0.5`.
  - `same_miss` stops it from repeating a shot that already missed.
- **Dodging:** `clearance` simulates 9 maneuvers over 0.6 s against bullets, mines and the enemy laser at its fire step.
- **Getting unstuck:** if it is stuck for 0.7 s it reverses with a random turn for 0.35 s. It also remembers the mines it has seen.
- **Pure-Python fallback (no numba):** shot simulation is limited to 1.5 s and `PLAN_K` = 40.

### Party mode (`party.py`)
- **Phases:** `lobby` → `starting` → `playing` → `roundover` → … → `matchover` → `lobby`.
- **Host:** the connection from 127.0.0.1; otherwise the oldest player. If the host leaves, it is reassigned.
- **Scoring (free-for-all):** hit +1, last standing +1, hitting yourself or a teammate −1. In team mode the team score is rounds won.
- **Colors:**
  - **Free-for-all:** `FFA_PALETTE` in join order.
  - **Team mode:** `TEAM_COLORS` (`#e0483e` red, `#3d84e0` blue) for every member when `party_team_color = 1`; otherwise HSL shades of the team color.
- **Late joiners** take part from the next round.

### Local mode (`local.py`)
- `LocalGame(PartyGame)`: everything from party mode, but one browser connection holds **two slots**
  (`local_slots`, player 1 is the host). `players[slot]` is the same client object for both slots.
- `Game.broadcast` sends each message once per connection (not once per slot).
- `input_slot(slot, m)` maps `p: 1` in `in`/`fire`/`name`/`team` messages to player 2's slot; host-only messages
  stay with player 1's slot. The base `Game.input_slot` returns the slot unchanged.
- Only one tab can play: a second connection gets `{"t":"full","local":true}` (`full_json()`).
- When the tab closes, both slots are removed and the game goes back to the lobby; bots stay for the next join.
- Fire keys: `local_p1_fire_key` / `local_p2_fire_key` in settings.txt (key names from `settings.KEY_CODES`,
  sent as `KeyboardEvent.code` in `welcome.cfg.fireKeys`). Each browser can override them in the lobby (localStorage).
- Client: `local`, `localIds`, `viewers()` and `isMine(i)`. Own-tank ring/label, aim line and `friend()` work for
  both local players, so on the shared screen nothing is hidden between them.

## Protocol (JSON over WebSocket at `/ws`)

Client → server:

| `t` | fields | notes |
|---|---|---|
| `in` | `u d l r f` (bools), `p` | held keys, sent on change; local mode: `p` = 0/1 picks the player |
| `fire` | `p` | fire press (queued, so short taps are never lost); `p` as in `in` |
| `ping` | `c` | answered with `pong` |
| `level` | `v` | single player: pick difficulty and start a new match |
| `name` | `name`, `p` | party: set name (`clean_name`: max 14 chars, no control chars or ``<>&"'` ``); local: `p` |
| `team` | `v`, `p` | party: pick own team (lobby, when players choose teams); local: `p` |
| `settings` | `mode pick ff time target` | party, host only, lobby only |
| `addbot` / `rmbot` / `setteam` | `v` (level or team), `s` (slot) | party, host only |
| `start` / `lobby` | — | party, host only |

Server → client:

- **`welcome`:**
  - Always: `id` (your slot), `lang`, `port`, `ips`, `cfg` (power-up numbers for the legend, plus the normal bullet physics for the aim line: `aim bSpeed bLife maxB barrel tick`).
  - Party mode adds `party`, `slots`, and appearance settings in `cfg`: `ring`, `outline`, `ownLabel`, `mateA`, `enemyA`, `ffaA`.
  - Single player adds `single`, `level`, `levels`.
  - Local mode adds `local`, `ids` (the two slots) and `cfg.fireKeys` (two `KeyboardEvent.code` strings).
- **`maze`:** `id cols rows cell wt tr br lc algo walls[[x,y,w,h]...]`. It is sent on join and on every new round.
- **`state`:** every tick. Fields:
  - **Game:** `phase maze st(server ms) timer winner selfHit score[] players[] part[]`.
  - **`tanks`:** `[[x,y,a,alive,weapon,ammo,passive,ptime,charge]]`.
  - **`bullets`:** `[[x,y,owner,kind,angle,target|-1,id]]`.
  - **`mines`:** `[[x,y,owner,armed,hidden]]`.
  - **`items`:** `[[x,y,kind,blink]]`.
  - **`beams` / `aims`:** `beams` is `[[owner,frac,[pts]]]`, `aims` is `[[owner,[pts]]]`.
  - **`party`:** `{rt,rw,wt,draw,mo,ts}`.
  - **`fx`:** `[[id,kind,x,y,a,b]]`. fx kinds: `boom puff shield pick reveal kill`.
- **`roster`** (party): `host mode pick ff time target inMatch canStart teamScore levels players[{s,n,c,tm,bot,k,d}]`.
- **`pong`**, and **`full`** when there is no free slot (local mode adds `local: true`).

**Fixed numeric codes, shared with the client (do not reorder):**
- **Power-ups:** 0 none, 1 laser, 2 gatling, 3 frag bomb, 4 homing missile, 5 mine, 6 shield, 7 speed, 8 invisibility, 9 aim line.
- **Projectile kinds:** 0 normal, 1 gatling, 2 shard, 3 bomb, 4 missile.

**Client (`index.html`):**
- **Rendering:** state snapshots are buffered by server time `st` and drawn slightly in the past with interpolation (bullets matched by `id`). The buffer delay is 25–250 ms and adapts to jitter.
- **Caching:** the floor and the walls are drawn once into cached canvases.
- **Drawing order:** floor → mines/items → tanks → walls → aim line → bullets/beams → name labels (party mode; in the duel modes labels are part of the tank).
- **Aim line:** drawn only when your own tank (`myId`) has passive 9. `aimPath()` ports `circle_hits_wall`/`step_bounce`/`barrel_clear` to JS (wall grid built from the `maze` message, 3 sub-steps per tick) and ends at the bounce limit or the bullet life. It ignores tanks, so it never reveals an invisible tank. Opacity = `ptime / cfg.aim`. If you change bullet physics in `physics.py`, change the JS port too.
- **Diagnostics:** F2 shows the connection/performance panel.

## Rules that must not be broken

1. **numba kernels never read settings globals.** `@njit(cache=True)` freezes globals into the compiled cache, so every tunable is passed as an argument. Keep it that way when adding kernels or parameters.
2. **Kernels must also run as plain Python** (numba is optional). `physics.py` has a no-numba fallback, including a faster list-based `circle_hits_wall`. Test with `LABIRENT_NUMBA=0`.
3. **The bot must use the game's own physics functions** (`step_bounce`, `sim_move`, `laser_path`), so its predictions match the game exactly.
4. **Keep the protocol stable.** If you change a message, change `game.py`/`party.py` and `index.html` together, and update the protocol table above.
5. **Every user-visible text exists in both English and Turkish:**
   - Server texts go in `i18n.TEXTS`.
   - Client texts go in the `I18N` object in `index.html`; use `T('key')`.
   - Setting descriptions are in `settings_list()`.
   - Never hard-code a UI string in one language.
6. **Code, comments, identifiers and docs are in English.**
7. **Server code uses only the standard library plus numpy/numba.** The client is a single HTML file with no external assets, CDNs or fonts, so it works offline.
8. **The server is for a LAN only.** Do not add features that suggest exposing it to the internet.

## How to …

**Add a setting**
1. Add a default attribute to `_Settings.__init__` in `settings.py`.
2. Add an `S(...)` entry in `settings_list()` with:
   - an English key and the legacy Turkish key (`old_key`; make one up in Turkish style if the setting is new);
   - English and Turkish descriptions;
   - min/max, `is_int` and `scale` (e.g. `DEG` for angles).
3. Existing `settings.txt` files are completed automatically on the next start, keeping the user's values.
4. If a numba kernel needs the value, pass it as an argument.
5. If the client needs it, send it in `welcome.cfg`.

**Add a power-up**
1. Add a `PW_*` code at the end, plus `power_on` and `power_weights` entries. Note that `is_weapon()` is a range check (`PW_LASER..PW_MINE`), so a new code at the end counts as a passive unless you change it.
2. In `settings.py`: add names/keys in `PW_NAMES`/`PW_KEYS`.
3. In `game.py`: update `apply_power`, `handle_fire` (if it is a weapon) and `is_weapon`.
4. In `index.html`: add the icon in `drawIcon`, the `PW` color, and `I18N.*.pw` / `pwDesc` texts in both languages.
5. Teach the bot to use it in `bot.use_weapon`.
6. Add tests.
7. Add the power-up to both READMEs, with its icon rendered into `docs/icons/`.

**Add a UI text:** add the key to both `I18N.en` and `I18N.tr` in `index.html`, then use `T('key')`. Static page texts are set in `applyLang()`.

## Design decisions made by the owner (keep them unless the owner asks otherwise)

- **Platform:** browser-based on purpose, so anyone on the network can join without installing anything; a Qt client was rejected. It runs from Python source; the earlier Go/.exe version was retired because unsigned exes are blocked by Windows Smart App Control.
- **Game rules:** bullets bounce; endless rounds with a running score; first hit wins the round; random distinct spawns.
- **Default values:** the defaults in `settings.py` are the owner's own tuned values. Do not change defaults casually.
- **Single-player bot:** it knows the player's position except while the player is invisible; difficulty can be picked in the game.
- **Multiplayer:**
  - Up to 8 players; the host picks free-for-all or teams.
  - Players choose their team, or the host turns on auto-balance.
  - Optional bots, friendly fire, round time limit and match target.
- **Multiplayer look:**
  - In team mode all tanks of a team have one color.
  - **All tanks are fully opaque.** The owner tried and disliked transparency for teammates/opponents and an outline around the own tank; both are still available as settings, but their defaults stay 1.0 / 0.
  - Your own tank is marked by a colored circle under it, visible only on your own screen, plus a highlighted name label.
- **Power-up behavior requested by the owner:**
  - Bullets are drawn in their tank's color.
  - The laser does not bounce; it passes through walls and bends slightly towards opponents.
  - The missile is only a little faster than a tank. It loses its lock after ~3 s out of sight, then searches by turning at corners and locks on to the first tank it sees, its owner included.
- **Local 2-player mode** (requested by the owner):
  - Same logic and map size as multiplayer, but two players on one computer instead of the LAN; 0–6 optional bots.
  - Player 1: WASD + F, player 2: arrow keys + Space. The fire keys are configurable: default in settings.txt,
    and each browser can change them in the lobby.
  - Shared screen: nothing is hidden between the two local players (invisibility and hidden mines only work against bots).
  - Its own launcher (`LabirentTankLocal.py`), listening on 127.0.0.1 only.
- **Invisibility:** opponents see nothing; you see yourself faded; firing ends it.
- **Aim line:** a passive power-up that shows the full bounce path of your next bullet from the barrel tip (up to the bounce limit), only on your own screen. Only a time limit (`aim_line_time`, default 8 s), no use count; the line fades out as the time runs down.
- **Languages:** English by default, Turkish via `language = tr` in `settings.txt` or `?lang=tr` in the URL. File, module and setting names are English; old `ayarlar.txt` files are migrated automatically.

## Android app (`mobile/`, in development on the `mobile-port` branch)

A separate, self-contained version for phones; the Python version does not change. File overview: `mobile/README.md`.

- **No computer:** the host's phone runs the simulation in JavaScript (Web Worker `host.js`, so it does not slow down
  drawing); every phone draws its own screen. `Relay.java` only passes messages; it knows nothing about the game.
- **Relay prefixes** (`+id|`, `-id|`, `id|text`, `*|`, `~|`, `!id|`, `.`) are described at the top of `Relay.java`.
- `Relay.java` and `Discovery.java` must not use Android classes, so `node mobile/test/relay.test.js` can test them.
- No third-party libraries. The page is served from the APK as `http://localhost` (Workers do not work from `file://`,
  and `https://` could not open `ws://` connections).
- **`mobile/web/engine/`** is a port of `game.py`/`party.py`/`bot.py`/`physics.py`/`maze.py`. `node mobile/test/engine.test.js`
  replays recorded Python matches (`fixtures.json`) and must get identical results. **If you change rules, physics, bot or
  default settings in Python, change the port too** and re-record with `python mobile/test/make_fixtures.py`.
- **Phone-only differences in the engine:** `game.vision` (bots only see the screen area, `viewCenter`/`VIEW_W`/`VIEW_H`, and
  search with `pickWander`), `plansPerTick` (one bot plans a shot per step), analog input (`{t:'in', m, r, f}`: drive and turn
  -1..1, or `{m, d, b, f}`: d = map direction the tank goes to by itself, m = speed 0..1, b = may
  reverse; see `steer.js`), map sizes chosen by the player (`MAPS`, or `CUSTOM` with `opt.cols`/`opt.rows`; `mapCells(opt)`), more power-ups on maps above `BIG` (`itemFactor`), and 1 point per round won when only two tanks play. The parity test turns the first two off.
- **Connections:** the host's own screen talks to `host.js` by `postMessage`, guests through the relay. Single player uses the
  same worker without a relay. All phones need the same `versionName`; raise it when messages or rules change.
- **Sounds and effects:** `sound.js` computes all sounds by formula. `changes.js` finds shots, bounces, lasers and mines by
  comparing two states on each phone, so the protocol has no messages for them. They run when a state is shown, not when it
  arrives. An opponent's mine makes no sound and an invisible opponent leaves no track marks: effects must not give away
  what the player cannot see. Every effect has a switch in the settings (`lt_feel`) and an upper limit in number.
- **Game rules (settings):** the phone does not read `settings.txt`; `engine/rules.js` lists every tunable with limits and step (`RULES`), its
  names and explanations in both languages are in `i18n_rules.js`. Only changed values are saved, sent (`opt.rules`, also in the `maze` message)
  and written into `C` by `applyRules`, which starts from the defaults. `C` exists once in the worker and once per page: whoever plays uses the
  rules of the `maze` message, after leaving the phone's own ones. **A new tunable gets a line in both files**; code must read `C` when it runs,
  not when it is loaded.
- **Big maps:** above 8 million pixels `ground.js` keeps a coarse whole picture and paints the area around you from sharp tiles, at most
  one per frame (`sharpen`, 20 kept). `bot_hint`: a bot that saw nobody for 15 s goes near the nearest opponent, on every map (owner's wish).
- **Look:** `ground.js` paints floor and walls once per round into one picture (at most 8 million pixels, 4096 per side; bigger maps as
  described above; key: `mazeCount` in `render.js`, never `maze.id`, which starts again with every game); a frame only copies the visible part and then
  the visible walls again above the tanks. Do not draw into it during a round: that would copy all of it. Do not draw floor or
  wall details per frame. The wall's rectangle is exactly the collision edge; everything except the soft shadow stays inside it.
- **Themes and storms:** the host chooses `opt.theme` (0-4, 5 = new every round) and `opt.weather`; the `maze` message carries
  `theme`, the state carries `storm` (0..1). The game decides when a storm comes; it also shortens the bots' sight (`inView`,
  `STORM_VIEW`). Each phone can switch themes off (`lt_feel.themes`), but never storms: that would be an advantage.
- **Places of the controls:** `controls.js` (only geometry, tested) computes joystick, turn buttons, fire and swap button for the game screen,
  the touches (`input.js`) and the screen that moves them (`#arrange`, `drawArrange` in `app.js`). `layout.place` holds only what the player
  changed, as shares of the screen and as for the right-handed layout. `touch.at`: where the thumb brought the joystick (`layout.float`).
- **Tutorial:** `engine/tutorial.js` (`Tutorial extends Game`, tasks in `LESSONS`) runs in the worker like single player; the state
  carries `tut`, the texts are `tut` in `i18n.js` and depend on the player's joystick settings. **A new feature that players must
  know gets a lesson, or goes into one, in the same change** (owner's wish); a test plays through all of them.
- **Test area:** `engine/practice.js` (`Practice extends Game`), opened from the settings ("Try it out") and going back to them: a small
  maze, standing targets, one of every power-up; theme, storm and maze change while playing. Owner's wish: players test their settings there.
- **Tournament:** `engine/cup.js`. `Cup extends Game` is what `host.js` always runs: normally the plain game with its lobby
  (`opt.mode` 0 free-for-all, 1 teams, 2 tournament 1v1, 3 tournament 2v2). A tournament makes one `CupMatch` (a small `Game` with
  its own maze) per match of the stage and steps them all; slot numbers are the same in the lobby and in every match. Everybody gets
  only the messages of the match he sees (`view`, `sendMany`, relay prefix `~id|`); the message `cup` carries the whole tree, the
  state has `cup` (`m` match, `g` golden hit, `w` winner side, `run`, `f` fast forward possible). `mazeId` is different in every match.
  Client -> game: `watch` (next match), and from the host `next` (start now), `fast`, `cupteam {s, v}`, `cuplots`.
  The tree and the podium are built in `bracket.js`.
- **Capture the flag:** `opt.mode` 4 (`FLAG`; `hasTeams(mode)` is true for 1 and 4), options `flagGoal`, `flagTime`, `flagHome`.
  `engine/flags.js`: `game.flags` (null in every other mode) holds the two flags, coming back, protection and clock; `Game` calls it at
  a few places. `generateMirrored` in `maze.js` makes a mirrored maze with two open bases and limits the way between them. No rounds:
  who joins plays at once, mines disappear after 60 s. The `maze` message has `bases`, the state has `flag` (`f` per team
  `[x, y, 0 home / 1 taken / 2 down, carrier, seconds]`, `g` golden flag, `need`, `back`, `safe`), players in the roster have `fc`/`fr`
  (brought/saved flags), fx kinds `take drop home cap` (`a` who, -1 nobody; `b` team of the flag). `Flags.job` tells every bot what to
  do; everybody knows where the flags are, so bots may too. Attackers and carriers fire while driving instead of stopping.
- **Modes without rounds:** `engine/endless.js` (`Endless`) has what capture the flag and holding an area share: coming back, protection,
  match clock, golden point; `game.live` is the one that runs (`game.flags` or `game.area`), null in the modes with rounds.
- **Holding an area:** `opt.mode` 5 (`AREA`, everybody for himself) and 6 (`AREA_TEAMS`), options `areaGoal`, `areaTime`, `areaMove` (0 never),
  `areaArrow`. `engine/area.js`: `carveYards` opens 3-24 yards of 3 x 3 cells in a normal maze before the match; the area moves between
  them. Points are in `score` (alone) or `teamScore`; hits give none. The state has `area` (`at`, `on` 0 empty /
  1 held / 2 contested, `h` side that holds it, `left` seconds and `next` in the last 10 s, `arrow`, `g`, `back`, `safe`), the roster `ah`
  (seconds inside), fx kinds `own` (`a` new side, `b` the one before, -1 nobody), `soon`, `moved`. `Area.job` tells the bots what to do.
- **Changing maze:** options `shift` (0 off, 1 fixed time, 2 by chance) and `shiftTime`, in every kind of game. `engine/shift.js`: `game.shift` (null when
  off, new in every round) freezes the whole step, `rebuildMaze` makes a maze of the same size (bases and yards stay), `settle` moves whatever stands in
  a new wall out of it inside its own cell; bullets, mines and power-ups stay. The `maze` message then has `shift: true`; every phone answers `drawn {v: maze id}` when its
  picture is ready (`ground.ready`), the game waits for all of them (at most 1.5 s) and then for the rule `shift_wait`. The state has `shift` (3, 2, 1, otherwise 0).
  Whatever remembers ways through the maze needs a `newWalls()` (bots, flags, area).
- **Types of tanks:** `TANK_NORMAL` 0, `TANK_SNIPER` 1, `TANK_MORTAR` 2 in `settings.js`. `slot.type` is what the player (bots: the host) has chosen, roster `ty`; the option
  `tanks` (0 everybody his own, otherwise type + 1 for all) decides with `tankType(opt, type)`: ask `game.typeOf(i)` / `typeOf(i)` in the page, never `slot.type`.
  Chosen in the menu (`lt_tank`, sent with `hello`/`open`), at the setup and in the room (message `tank {v, s?}`, lobby only), so it is fixed during a match.
  Tournament bots that fill up: option `fillTank` (`TANK_COUNT`: mixed). **A new type gets an entry in `tanks`/`tankInfo`/`tankOpts` in `i18n.js`** and a lesson.
- **Sniper tank:** `handleAim` in `game.js`: a press starts `t.aim` seconds without driving and with slow turning, then it fires by itself and loads (`t.cooldown`);
  missile and mine work as with the normal tank; the other weapons (`snipes(kind)`) are fired by `handleAim` too: `t.shot` weapon, `t.left` shots (gatling: a burst at the end of `t.aim`),
  `snipeShot` makes a projectile of the usual kind with `snipe: true`, which is what `moveBullet` and the bots look at, not the kind. State `aims` has a third field 1 while only the shooter may see the laser's path. The bullet (`K_SNIPE` 6) moves with `stepPierce`: goes through `sniper_pierce` inner walls, always bounces off the
  outer ones, after a bounce goes through nothing; it starts inside the tank. The state's tanks have two more fields: aiming (s) and loading (s, sniper only); fx kind
  `pierce`. Its view is larger (`viewOf`: camera, preview, `inView`, bots). Bots: `snipe`, `keepAim`, `retreat` in `bot.js`. Only the shooter's phone draws the path.
  While it aims the view is `aimView` (`settings.js`; camera in `app.js` with `raised`/`high` like the mortar, `inView` for bots). Walls and tanks share `b.pierce`: a tank that is hit uses up one,
  the tank hit with the last one stops the bullet (`moveBullet`).
- **Start of the teams:** option `start` (`START_MIXED` 0, `START_GROUP` 1, `START_BORDER` 2, the default) in the team game, the 2v2 tournament and holding an area with teams (there only at the
  start of the match; `Area.middle` then picks a first area with equal ways). `spawnTeams` in `game.js`; `sideSwap` changes every round. The parity test uses 0.
- **Mortar tank:** `engine/mortar.js` (geometry: sector, target circle, flight, `modeView` = what the camera shows; used by game, bots and page) and `toggleMode`/`updateMode`/
  `updateShells` in `game.js`. Message `mode` (the button) sets it up or folds it up: tank fields `want`, `dug` (0..1), `tx`, `ty`; `fixed(t)`: no driving or turning, the input moves the
  circle; `ready(t)`: fires. `game.shells` is separate from the bullets (they hit nothing on the way) and ends in `blast()` with `mortar_blast`. A mortar's entry in the state's tanks has four more
  fields (`dug want tx ty`, field 10 is its loading time), state `shells` `[[x, y, 0..1, owner, id, x0, y0]]`, fx kind `nospot` (no place on the map in this direction). Every phone gets the
  circle, but only the player's own page draws it; everybody sees the shadow. Bots: `digIn`, `inMode`, `flee` (all types run from shells) in `bot.js`. The mode button is a part
  of its own in `controls.js` (`lay.mortar`); with it the swap button has a second place (`swapM`). Camera: `raised`/`high` in `app.js`; the ground picture is not painted again for it (`w0`).
- **Timed power-ups:** options `gift` (0 off, 1 every time, 2 by chance), `giftTime`, `giftChance` (%) and `groundItems`, in every kind of game
  (`updateGifts` in `game.js`; the kind is drawn by the weights of the rules). The time runs only while a tank carries nothing at all.
- **Swapping a power-up:** in every kind of game. `swapFor` finds a power-up within half a cell, in sight, of another kind for a place (weapon /
  passive) that is taken; the state has it as `swap` `[[slot, kind]]` (people only, bots do not swap), the green button above the fire
  button sends `{t:'swap', v: kind}`. A free place is filled by driving over a power-up as before.
- **Explosive bullets** (phone only: `PW_BLAST` 10, a weapon although it is at the end; projectile `K_BLAST` 5; rules `blast_count`, `blast_r`,
  `blast_tank_r`, `blast_chain`). `blast()` in `game.js` hits every tank whose body the circle touches, unless a wall is between; at a wall
  with `blast_r`, around a tank that was hit directly with `blast_tank_r` (a shield only stops the bullet: small circle). fx kind `blast`
  (`a` owner, `b` radius). Bots aim with `S.blast` in `simShot` and keep their distance; `clearance` knows the explosion at a wall. The PC
  version has no such power-up, so the parity test sets its weight to 0.
- **Statistics:** each phone counts for its own player (`lt_stats`, `countResult`/`countCup` in `app.js`) from the messages `result` and `cup`.
- **End of a match:** 3 s after the last hit or point (`match_over_time`; in the modes with rounds the last round's end is 1 s of it, `LAST_ROUND`)
  the game sends `result` (`mode duel ts` and `players`: the roster's fields plus `w` rounds won, `sc` points) and goes back to the lobby.
  `showResult` shows it over the room or the setup screen until it is closed or the next match starts. **A new mode gets its own columns
  there.** In a tournament the final ranking shows the hits instead (`stat` in the `cup` message). The PC version still waits 9 s.
- **Done:** connection test, engine, single player, rooms; the owner played both modes on a Redmi Note 13 (host) and a Galaxy
  Tab S6 Lite without any stutter, and is happy with the controls. **Next:** `mobile/TODO.md`, which records the
  owner's wishes: start an item only when the owner asks for it.
- **Signing:** builds of pushes are signed with the owner's permanent key from the GitHub Secrets (`mobile/README.md`; never
  commit it or ask for it). SHA-256 of its certificate: `eb0851645db8129f5903a76ff2006dc6024139ea627576f4f7f855efd59aa364`.
  An APK signed with anything else cannot update the installed apps.

**Owner decisions for the phone version:**
- Android only for now.
- One app with one menu (single player, open room, join room, settings) instead of one launcher per mode.
- Joystick on the left, fire button on the right. The tank goes where the joystick points on the screen whichever way it
  faces: like converting the joystick vector to the tank's body axes. If that is behind the tank it reverses without turning;
  "back" never means the bottom of the screen. It always drives at full speed. Two turn
  buttons turn the tank on the spot for aiming (starts slowly, so a tap is a small correction): small curved pieces
  that touch the joystick at its upper left and upper right (the owner disliked the tall ones beside it).
  The joystick has a fixed place, or by a setting comes under the thumb together with the turn buttons. In the settings every control
  (joystick, both turn buttons, fire, swap) can be dragged to any place and resized on its own.
  An earlier aiming zone inside the joystick was too small to be useful and was removed. Reversing and speed can be changed
  in the settings (turn around first; proportional speed), next to an animated demo and an explanation of the chosen options (`demo.js`, uses the real steering code). The owner first asked for an arrow-key-like joystick
  (up/down drives, left/right turns), tried it and found it uncomfortable; it is still available in the settings.
- Single player: 1-15 bots, number and difficulty chosen by the player.
- Up to 32 tanks in a match, bots included (`SLOTS`; the PC version stays at 8). Above 8 the page shows a warning about
  performance, and about the space where it is crowded. It never forbids adding more.
  In a room a row with -5 / - / number / + / +5 stays at the top of the player list (owner: no scrolling to add bots); a new player scrolls into view.
- Overview map in the corner (on big maps the part around you, at most 28x18 cells; touched: the whole map, larger) with the maze, yourself and teammates, never opponents. Nearly transparent, so a tank behind it
  stays visible; touching it makes it opaque for a few seconds.
- After being hit: watch the other players in the close view (arrows switch between them) or see the whole map; a button next
  to the arrows changes between the two. No second small view on the screen (the owner found that it blocks the sight).
- The camera follows the tank closely. No permanent player panel: kill messages stay at the top right, a button opens
  the player list.
- Bots only know about players inside a view area as big as a player's screen: they go for the nearest one there,
  otherwise they search the maze.
- The player (in a room: the host) picks the map size, never automatically by player count: six sizes from 14x9 (the absolute
  minimum) to 84x54 ("Mega", the maximum the owner chose from the measurements), or an own size between them.
  Every size has a preview showing the maze and the tank to scale.
- Look: five themes, chosen by whoever sets up the match and the same for all players; walls with depth, but it must stay
  obvious where bullets bounce; tracks and craters that fit the ground. As little work per frame as possible.
- Storms that fit the theme (downpour, sandstorm, blizzard, fog) come up suddenly and make seeing harder, for more competition;
  on or off is chosen when the match is set up. No real-time light and shadows.
- Tournament like a world cup: 1v1, or 2v2 where the teams advance and are ranked. Knockout, all matches of a stage at the same
  time, whoever is finished watches; the losers of the semi-finals play for the 3rd place just before the final. Bots fill up to 4, 8,
  16 or 32 tanks (the tree for 32 scrolls). 2v2: the host puts the teams together or leaves them to the lot. Proposed by the assistant and accepted: 1/2/3/5 rounds
  to win, a match clock (then the leader goes through, after a tie a golden hit, then a lot), people are drawn apart from each other,
  a bot takes over for somebody who leaves, fast forward when only bots are playing.
- Capture the flag: who is hit comes back at the own base after 3 s (protected for 2 s, firing or taking a flag ends it); a flag whose
  carrier is hit stays on the ground, a touch of its own team or 15 s send it home; whether the own flag must be at home to score is
  chosen by whoever sets up the match. The carrier drives and fires normally, but everybody sees him on the overview map (the
  exception from "never opponents") and by a small arrow at the edge of the view, only while he is outside of it; its size is in the
  settings. Invisibility does not work while carrying. When a flag is taken, dropped, back or scored: a short small text below the
  score for 2.6 s, and as long as the flag is away its small icon in the score line blinks. No large or permanent texts.
- Holding an area: one area that moves to another yard; two teams or everybody for himself, chosen at the setup. The side with more tanks
  inside gets 1 point per second whatever the difference, nobody when it is equal. The walls change during a match only with the option "changing maze". A small arrow
  to the area can be switched on or off at the setup, for all players; the overview map always shows it. Color of the holder, white when
  empty, blinking when contested; the next place is shown 10 s before. Only short small texts.
- Changing maze, for fun like the timed power-ups: an option beside the kinds of game, off by default, at a fixed time or by chance. The whole maze changes
  at once, without an effect; a small countdown 3 s before; everybody is frozen only while it is computed and drawn plus 0.25 s (a rule in steps of 0.25);
  bullets, mines and power-ups stay; no protection afterwards. In capture the flag and holding an area too, bases and yards stay in their places.
- Types of tanks, each with strengths and weaknesses (normal, sniper, mortar). Every player chooses his own in the Tank menu of the main menu, which shows
  pictures and what they can do; also at the setup and in the room, not during a match. Whoever sets up the match can switch the types off (all normal) or give everybody the
  same one, with an explanation below. Single player: how many of the bots are snipers; room: the type of every bot, like its level.
- Sniper tank: sees 30% more; pressing fire stops it, the path of the bullet shows only while it aims (1.25 s, tried by the owner: good), it can turn very slowly (15%)
  meanwhile, then it fires by itself. Small, very fast bullet through the first 2 walls, then 1 bounce, gone at the next wall. Shoots less often (aiming 1.25 s + loading 1 s = the
  owner's 2 s more than the normal tank) and drives a little more slowly. Opponents see only a small light at the barrel. Weapons from power-ups: see below.
  After the shot the shooter's own screen jumps back and trembles clearly (`recoil` in `render.js`, switch "screen shake"). The shot is a dry crack with a dark tail; a deeper, longer one with an echo sounded like an empty drum to the owner and was taken back. Everything
  can be changed in the rules. Look: longer, thinner barrel, a little wider at its end.
- Sniper, added later: while it aims the view grows to 1.6 times the normal one in 0.4 s and moves a bit forward, back in 0.5 s after the shot. Its bullet goes through tanks too, two walls or
  tanks together: a bullet that met no wall hits two tanks one behind the other, the second one stops it. A shield stops it, teammates without friendly fire cost nothing, nothing after a bounce.
- Sniper and power-ups: it fires explosive bullets, frag bomb and gatling as its own bullet: aims, large view, fast, through walls and tanks (two together), 1 bounce. Explosive: explodes at every tank
  it hits and where its way ends, not at the walls it goes through; 3 instead of 5, each one aimed. Frag bomb: scatters only once, at the tank that stops it, at the end of its way or earlier when fire is
  pressed; the pieces are as usual. Gatling: aims once, then a burst of 8 while it turns slowly. Laser: aims first. Missile, mine and passives as with every tank; no special passive for the sniper.
- Teams start together, not mixed: an option, by default along the left and the right border so that mortars get no advantage on small maps; the tanks fill the column at the border first, then
  the one behind it, like a matrix; the teams change sides every round. Also in the 2v2 tournament; in holding an area only at the start, not when a hit tank comes back.
- Mortar tank: weak outside of its mode (view 25% smaller, one slow and inaccurate shot in 1.5 s), drives as fast as the normal tank. A button above the fire button sets it up in 2 s: feet on
  four sides like a crane, the barrel rises; it can neither drive nor turn but can be hit; the same button folds it up (1 s), as long as the mode lasts every press of fire is a shell.
  Reach: a sector of 75 degrees in front, 3 to 12 cells (not close, like the mortar of Clash of Clans); the camera rises until all of it is visible and everybody in that view is seen except
  invisible tanks. The joystick, not a touch, moves the circle (1.5 tanks wide, starts in the tank's direction); the shell lands anywhere in it. The shell grows and shrinks on its way (1.2-2 s) and
  everybody sees its shadow at the landing place; it hits two tanks when it lands between them, the shooter too. The swap button moves beside the mode button; both can be moved in the settings.
  Every number is a rule. Later: power-ups that work together with the types, balancing with the owner's default values.
- Timed power-ups are an option beside the kinds of game, off by default; bots get them too. A new one comes only after everything carried is used up.
- Explosive bullets: 5 bullets that explode at the first wall or tank instead of bouncing and hit who is close, the shooter too; teammates only
  with friendly fire. Walls stop the explosion. The radius at a wall is about the size of a tank (20, raised from 15 at the owner's wish), a bit more around a hit tank; other weapons do not
  get this circle. Chain reaction off, only to be changed in the game rules. Breaking walls is an idea for later (`mobile/TODO.md`).
- Swap button above the fire button, only visible while it can be used (half a cell around the power-up; a whole cell was too much); the old power-up is lost. For all kinds of game.
- Statistics in the settings with a reset button: matches, wins, hits, times hit, winning streak, tournaments won; matches that are left do not count.
- After a match: back after 3 s, then a page with what everybody did in it: hits, times hit, and how much he did for the goal of
  that kind of game (flags, time in the area, rounds won).
- Settings: everything that `settings.txt` offers can be changed in the app; categories open and close one at a time. In a room the host's
  rules count for everybody and guests see what was changed. Bots looking for opponents they have not seen for a while is a setting, on by default.
- Behind the menu: pictures of the game that fade into each other, a new one every 2.5 s, not a live game.
- Sounds are deep and full, not shrill. Phone speakers hardly play anything below 250 Hz, so the weight must come from 200-600 Hz.
- The host's phone must not get too much work; bot computations can be spread over the connected phones if needed.

## Known limits / ideas not done yet

- Without numba, 8-bot party matches cannot keep 60 steps/s; single player with one bot is fine.
- Server-generated texts (default player names, lobby warnings, bot level names in the roster) follow the server language even when a browser uses `?lang=`.
- No sound; no touch controls in the browser version.

## Keeping this file current

When you change the architecture, the protocol, the settings mechanism or a design decision, update
the matching section of this file in the same change. Record new owner decisions under
"Design decisions made by the owner".
