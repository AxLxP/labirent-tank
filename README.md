# Labirent Tank

A fast 2D tank battle in a random maze, played in the browser over your local network.
One computer runs a small Python server; everyone else just opens a web page, with nothing to install.
Bullets bounce off the walls, a new maze is generated every round, and power-ups appear on the map.

*Labirent* is Turkish for *maze*. The game and this repository are in English, and the game can also be played in Turkish ([Türkçe kılavuz](README.tr.md)).

![Eight players in a multiplayer match](docs/multiplayer.png)

## Features

- **Four ways to play**
  - **Two players**: you and a friend on two computers on the same network.
  - **Single player**: against a computer opponent with four difficulty levels.
  - **Multiplayer**: 2–8 players, free-for-all or two teams, with bots to fill empty slots.
  - **Local two players**: two players on one keyboard and one screen, plus up to 6 bots if you like.
- **A new maze every round**: five maze algorithms (recursive backtracker, Prim, Kruskal, growing tree, recursive division), plus loops so there is always more than one way around.
- **Bouncing bullets**: aim around corners, and watch out for your own shots.
- **9 power-ups**:
  - Weapons: a laser that passes through walls, gatling gun, frag bomb, homing missile, and mines.
  - Passives: shield, speed, invisibility, and aim line.
- **A bot that plays well**:
  - It plans bounce shots with the game's own physics, dodges bullets and lasers, remembers mines, and uses every power-up tactically.
  - It has to search for you when you are invisible.
- **Smooth over Wi-Fi**: the server runs the simulation at 60 Hz and the browser interpolates between updates. Press F2 for connection and performance info.
- **Highly tunable**: almost every number in the game (speeds, sizes, maze size, power-up frequency and behavior, bot difficulty…) is in a commented `settings.txt` file.
- **English and Turkish**: the server console, the browser UI and the settings file.

| Single player | Multiplayer lobby |
|---|---|
| ![Difficulty picker](docs/single-player.png) | ![Lobby](docs/lobby.png) |

## Quick start

You need **Python 3.10 or newer** on the computer that runs the server. The other players only need a browser (Chrome, Edge, Firefox…).

```bash
git clone https://github.com/AxLxP/labirent-tank.git
cd labirent-tank
python -m pip install -r requirements.txt
```

Then start one of the four modes:

```bash
python LabirentTank.py              # two players on two computers
python LabirentTankSinglePlayer.py  # you against the bot
python LabirentTankMultiplayer.py   # 2-8 players, free-for-all or teams
python LabirentTankLocal.py         # two players on one keyboard (+ up to 6 bots)
```

A console window shows the address(es) to open, and your browser opens the game automatically.
Other players type the address shown in the console (for example `http://192.168.1.23:8080`) into their browser.

**On Windows:**
- **Python installation:** when installing Python, tick **"Add python.exe to PATH"**.
- **Firewall:** the first time a server starts, Windows Firewall asks whether Python may accept connections. Allow it on **private networks**, otherwise other computers cannot connect.
- **Without a terminal:** you can also start the game by double-clicking one of the four `.py` files.

The first start takes a few seconds while the physics engine is compiled. After that it starts almost instantly.

### Options

```bash
python LabirentTank.py 9000           # use another port (default 8080 / 8180 / 8280 / 8380)
python LabirentTank.py --no-browser   # do not open the browser automatically
```

If the port is busy, the next free one is used. The console always shows the right address.

## How to play

| Action | Keys |
|---|---|
| Forward / back | ↑ / ↓ or W / S |
| Turn | ← / → or A / D |
| Fire / use power-up | Space (or Enter) |
| Change difficulty (single player) | Esc |
| Connection / performance info | F2 |

**Rules**
- The first hit wins the round, and the score keeps counting across rounds.
- Bullets bounce off walls, and your own bullets can hit you; the point then goes to your opponent.
- A player can have up to 8 bullets at once. A bullet bounces up to 10 times and disappears on the next bounce or after 9 seconds.
- Every round has a new random maze, with the tanks starting far apart.

### Power-ups

Power-ups appear at random places every few seconds. Drive over one to pick it up.
You can carry one weapon and one passive power-up at the same time. Use a weapon with Space; when it is used up you are back to normal bullets.

| | Power-up | What it does |
|:-:|---|---|
| <img src="docs/icons/laser.png" width="24" height="24" alt=""> | **Laser** | Aim for half a second, then fire a beam that passes through walls and bends slightly towards an opponent in front of you. |
| <img src="docs/icons/gatling.png" width="24" height="24" alt=""> | **Gatling** | Hold Space: 20 small bullets or 3 seconds. |
| <img src="docs/icons/frag-bomb.png" width="24" height="24" alt=""> | **Frag bomb** | A slow bomb. Press Space again (or wait 3 s) and it bursts into shards in every direction. |
| <img src="docs/icons/homing-missile.png" width="24" height="24" alt=""> | **Homing missile** | Starts locked on an opponent and finds its way through the maze. If it loses sight of its target for 3 s, it searches the corridors and locks on to the first tank it sees, **which can be you**. The light on its nose shows its target's color (yellow while searching). |
| <img src="docs/icons/mine.png" width="24" height="24" alt=""> | **Mine** | Drop 2 mines. They arm after 1.5 s and become invisible to opponents after 2 s. They also explode under you. |
| <img src="docs/icons/shield.png" width="24" height="24" alt=""> | **Shield** | Protects you for 8 s or from one hit. |
| <img src="docs/icons/speed.png" width="24" height="24" alt=""> | **Speed** | 60% faster for 6 s. |
| <img src="docs/icons/invisibility.png" width="24" height="24" alt=""> | **Invisibility** | Opponents cannot see you for 5 s (you see yourself faded). Firing anything ends it; dropping mines does not. |
| <img src="docs/icons/aim-line.png" width="24" height="24" alt=""> | **Aim line** | For 8 s you see the full bounce path of your next bullet as a dashed line from your barrel. Only you see it, and it fades out as the time runs down. |

### Single player

Pick a difficulty with the mouse or the keys 1–4.

| Level | Behavior |
|---|---|
| Easy | Slow reactions, misses often, only direct shots. |
| Medium | Can hit with one bounce, predicts your movement, dodges bullets. |
| Hard | Plans up to 3 bounces, reacts fast, uses power-ups tactically. |
| Very Hard | Near-perfect aim and dodging, up to 5 bounces. |

The bot always knows where you are and path-finds to you through the maze. When you are invisible it cannot see you: it goes to where it last saw you and searches the area. It only listens on this computer (`127.0.0.1`), so no firewall prompt appears.

### Multiplayer (2–8 players)

1. Start `LabirentTankMultiplayer.py` and enter your name in the browser that opens. The player on the server computer is the **host**.
2. The other players open the address shown in the lobby and enter their names.
3. The host sets up the match:
   - **Mode:** free-for-all or two teams (red and blue).
   - **Teams:** chosen by the players, or auto-balanced.
   - **Friendly fire:** on or off.
   - **Round time limit:** when time runs out, the round is a draw.
   - **Match target:** the first to reach it wins the match.
   - **Bots:** fill empty slots with bots of any difficulty.
4. The host presses **Start**.

**Scoring:**
- **Free-for-all:** +1 per hit and +1 for being the last one standing; −1 for hitting yourself (or a teammate with friendly fire).
- **Teams:** the team that eliminates the other team wins the round.

**How tanks look:**
- In team mode all tanks of a team have the same color.
- Your own tank has a colored circle under it, shown only on your screen, and your name label is highlighted.

**Joining late:** players who join during a match take part from the next round.

### Local two players (one keyboard)

1. Start `LabirentTankLocal.py`. The browser opens the lobby for both players.
2. Type both names, and add up to 6 bots if you want (or play just the two of you).
3. Pick the mode, teams, friendly fire, round time and match target as in multiplayer, then press **Start**.

| | Move | Fire / power-up |
|---|---|---|
| Player 1 | W A S D | F |
| Player 2 | Arrow keys | Space |

- **Changing the fire keys:** press **Change** next to a player in the lobby and press the new key. The browser remembers it; **Default** goes back.
  The defaults come from `local_p1_fire_key` and `local_p2_fire_key` in `settings.txt` (for example `g`, `enter`, `rctrl`, `num0`).
- **Shared screen:** both players see everything, so invisibility and hidden mines only work against the bots.
- **Map, rules and scoring** are the same as in multiplayer. The game only runs on this computer (`127.0.0.1`) and can be open in one browser tab at a time.
- Some keyboards cannot register many keys pressed at once. If a key sometimes does nothing while the other player holds keys, try other fire keys.

## Settings

On the first start a commented `settings.txt` file is created next to the launchers.
Open it in any text editor, change a value after the `=`, save, and restart the server.
The console lists every setting that differs from the default and warns about invalid values. Delete the file to get the defaults back.

Some things you can change:
- **Language:** `language = en` or `language = tr`. This applies to the console, the browser UI and the descriptions in the file.
- **Tanks, bullets and maze:** sizes, speeds, maze size, number of loops.
- **Power-ups:** which ones appear, how often, and how each one behaves.
- **Bot:** the preselected difficulty.
- **Multiplayer:** default lobby options, map size, team colors, and the own-tank circle.
- **Local two players:** the default fire keys of both players.

Each browser can override the language with `?lang=en` or `?lang=tr`, for example `http://192.168.1.23:8280/?lang=tr`.
Names and lobby messages generated by the server stay in the server's language.

An `ayarlar.txt` file from an older Turkish version is migrated to `settings.txt` automatically.

## Troubleshooting

- **The other computer cannot connect**
  - Both computers must be on the same Wi-Fi or router.
  - Allow Python through the Windows Firewall on private networks. If you missed the prompt: *Windows Security → Firewall → Allow an app through firewall*, then tick "Private" for Python.
  - If your network is set to "Public", switch it to "Private".
  - If several addresses are shown, try the one starting with `192.168.`.
- **The game stutters on one computer:** press **F2** on that computer. The value shown in red points to the cause:
  - **Network jitter or ping is red:** use a cable or 5 GHz Wi-Fi, or disable Wi-Fi power saving (plug the laptop in).
  - **FPS is red:** enable hardware acceleration in the browser settings. The game also lowers its resolution automatically.
- **"cannot simulate the game at 60 steps/s" in the console:** install numba (`python -m pip install numba`) or use fewer bots.
- **"python is not recognized":** reinstall Python with "Add python.exe to PATH" ticked, or use `py` instead of `python`.

## How it works

- **Server** (`labirent_tank/`):
  - It is authoritative: it runs the whole simulation at 60 steps per second and sends the game state to every browser as JSON over WebSocket.
  - It uses only the Python standard library (`asyncio`) for HTTP and WebSocket.
  - The physics and bot computations (wall collisions, bounce simulation, path finding, laser paths, dodge planning) are compiled with [numba](https://numba.pydata.org/).
  - Without numba the same code runs as plain Python; the game still works, but the bots plan less.
- **Client** (`labirent_tank/static/index.html`): a single HTML page with a canvas renderer. It sends key presses and draws the state, interpolating between updates for smooth movement.

```
LabirentTank.py                two-player launcher
LabirentTankSinglePlayer.py    single-player launcher
LabirentTankMultiplayer.py     multiplayer launcher
LabirentTankLocal.py           local two-player launcher
labirent_tank/
  server.py                    HTTP + WebSocket server, 60 Hz game loop
  game.py                      game engine: tanks, bullets, power-ups, rounds, messages
  party.py                     multiplayer mode: lobby, teams, scoring
  local.py                     local mode: two players on one browser connection
  bot.py                       computer player
  physics.py                   collisions, bouncing, laser, path finding, bot kernels (numba)
  maze.py                      maze generation
  settings.py                  settings and settings.txt
  i18n.py                      English / Turkish server texts
  static/index.html            browser client
tests.py                       automated tests
```

## Running the tests

```bash
python tests.py          # all tests (about 2 minutes)
python tests.py party    # only tests with "party" in their name
LABIRENT_NUMBA=0 python tests.py maze   # run without numba
```

The tests cover:
- maze generation, physics and every power-up;
- the multiplayer rules and the local two-player mode;
- the bot: bounce shots, dodging, hunting a player on every difficulty, bot-vs-bot and 8-bot matches, including performance limits.

## Contributing

Contributions are welcome. [AGENTS.md](AGENTS.md) describes the architecture, the network protocol, the rules the code
follows and how to add settings, power-ups and texts. It is written for AI coding assistants but is a good
starting point for people too. Please run `python tests.py` before opening a pull request.

## Security note

The server has no passwords or accounts. It is meant for a home or office network.
Do **not** expose it to the internet (for example through port forwarding on your router).

## Acknowledgements

Developed with the help of Claude (Anthropic).

## License

[MIT](LICENSE)
