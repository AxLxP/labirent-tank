# Phone version: to-do list

Agreed with the owner, **not to be started until the owner says so**. Every item that changes how the game looks,
sounds or feels gets its own on/off switch in the settings.

## 1. Sound, vibration, effects (done in 0.6)
- [x] Sounds, vibration, muzzle flash, bullet trails, bounce sparks, screen shake, track marks; each with its own switch
- [x] Deeper sounds (0.7): the owner found the first ones too shrill
- [ ] Vibration: the owner hardly felt it in 0.6 and will say more after further tests

The owner likes the sounds and sees a stable 60 FPS with all effects on (0.7).

## 2. Look (done in 0.9)
- [x] Themes, wall depth, floor painted once per round, craters and dust, glow, storms, pictures behind the menu
- [x] 60 FPS on the owner's phone, storms included; the owner likes the maps (rooms not tried yet)
- [ ] Fine-tuning of themes after the owner's feedback (low priority)

The owner does not want real-time light and shadows. The tanks stay as they are: the owner has other plans for them.

## 3. Play and technology
- [ ] Reconnect automatically after a lost connection and get the score back
- [x] Tutorial in nine short tasks (0.10), offered at the first start and in the menu. Important to the owner:
  every new feature that a player has to know goes into the tutorial in the same change
- [x] Test area in the settings: try controls, power-ups, themes and storms without opponents (0.11)
- [x] Statistics on the phone (wins, hits, best streak), with a reset button (0.18)

## Bugs to fix
- [x] Tournament: the menu opened partly behind the matches (0.18)

## 4. Later
- [x] Tournament 1v1 and 2v2 (0.13), alone or in a room; the decisions are in AGENTS.md
- [x] Capture the flag (0.14), alone or in a room; the decisions are in AGENTS.md
- [x] Game rules in the settings, own and mega map sizes, 32 tanks, tournament for 32 (0.15); the owner likes it
- [x] Holding an area (0.16), alone or in a room; the decisions are in AGENTS.md; not yet tried on the owner's phone
- [x] Power-ups by time, swap button, statistics (0.18); the decisions are in AGENTS.md; not yet tried on the owner's phone
- [x] Team game in single player, half the distance for swapping, explosive bullets (0.19); the decisions are in AGENTS.md; not yet tried on the owner's phones
- [x] Bots look for opponents (`bot_hint`) on all maps (0.21). Measured with a hiding player: 14x9 and 20x13 as before, 28x18 found after at most 44 s, before that not always within 120 s
- [x] Changing maze (0.22), an option for every kind of game, alone or in a room; the decisions are in AGENTS.md; not yet tried on the owner's phones
- [ ] **Teams start together** (owner's wish): in team games every team starts in one group, the teams in different parts of the map, not mixed as today.
  - Owner's ideas: an option at the setup. Starting close together would be a great advantage for mortar tanks on small maps, so the tanks of a team
    can be spread along the left and the right border of the map instead
  - Good to know: `spawnTanks` in `game.js` spreads all tanks as far from each other as possible and does not look at the teams; it is used by the team game
    and by the 2v2 tournament. Capture the flag already starts at the own base. Holding an area with teams has its own way (`Area.spawn`: not too far from the area)
  - Questions to the owner:
    - which choices has the option (suggested: mixed as today / team in one group / along the left and right border), and which is the default
      (suggested: along the borders)
    - also in the 2v2 tournament (suggested: yes) and in holding an area with teams, there only at the start or also when a hit tank comes back
      (suggested: only at the start, so that nobody has a long way back to the area)
    - do the teams change sides every round (suggested: yes, so that no side of a maze is an advantage)
    - big teams on small maps: a border has as many cells as the map has rows (9 on the smallest). Suggested: then also the columns next to it
- [ ] The owner's own default values, when the owner asks for it: write a file like `settings.txt` on `main` with every value of the phone
  version (`engine/rules.js`, and the options of the match setup such as goals and times); the owner goes through it and changes
  values; these then become the defaults. Mind: the parity test compares with Python matches recorded with the PC's defaults, and
  the PC's defaults stay as they are unless the owner says otherwise. Until then the area goal stays at 100 points for everybody
  for himself too
- [ ] (postponed by the owner) Reconnect after a lost connection, see section 3

## 5. To think about (not decided)
- [ ] Explosive bullets break the wall they hit. Possible, but much more work than the power-up itself, which comes first and without it.
  Owner's idea: try it on a branch of its own and merge it into `mobile-port` only when it is good. Later as a rule that can be switched on and off.
  - Good to know: the changing maze (0.22, `engine/shift.js`) already replaces the walls during a round, on every phone and for bots, missiles, flags and areas; but it freezes the game for that
  - Difficulties:
    - the walls are merged into long rectangles, so they have to be built anew without the piece
    - the maze grid, the collision grid (`W`), the bots' stored ways, the missile's way and the areas' ways have to follow at once
    - every phone has to be told, also who joins later; the aim line is computed on each phone with the same walls
    - the picture of the maze is painted once per round (`ground.js`) and must not be drawn into during a round, because the phone would
      copy all of it: the hole needs a small picture of its own on top, also in the overview map; to be measured on a real phone
  - Questions to the owner:
    - do the outer walls stay (suggested: yes, otherwise tanks leave the map)
    - does every explosion remove a piece one cell long
    - in the modes without rounds matches are long and the maze gets emptier and emptier: a limit, or do the walls come back after a while
    - may the walls around flag bases go, and what about the mirrored mazes, which are then no longer the same for both teams
- [ ] **Tank types** (owner's idea). Tanks have a
  type, each with its own strengths and weaknesses. All numbers below have to be adjustable in the game rules.
  - **Normal tank:** as today
  - [x] **Sniper tank** (0.23), with everything all types need (choice, menu, setup, room, rules); the decisions are in AGENTS.md; the owner tried it: aiming time and handling are good
    - [ ] **Larger view while aiming** (owner's wish): the sniper has to see more. Owner's idea: like the camera of the mortar, on top of today's larger view: when
      the player presses fire the view grows at the start of the aiming time, and goes back after the shot
      - Good to know: the mortar's camera (`raised`/`high` in `app.js`) can be used again. Bots see as much as a player (`inView`), so theirs grows as well
      - Questions to the owner:
        - how much larger (suggested: 1.6 times the normal view while aiming, today 1.3 all the time; a rule), and does the 1.3 stay as it is
        - does the view grow around the tank, or does it move forward in the direction of the barrel (suggested: a bit forward, because
          the bullet goes there and what is behind the tank does not help while aiming)
        - how fast (suggested: within the first 0.4 s, so that there is time left to aim; back in about 0.5 s after the shot)
    - [ ] **The bullet goes through tanks** (owner's wish): as it goes through 2 walls it also has to go through tanks. A bullet that has met no wall can hit two
      tanks one behind the other: after the first tank it flies on
      - Good to know: today the bullet is gone at the first tank (`moveBullet` in `game.js`). With rounds, the hit that ends the round still ends it
      - Questions to the owner:
        - do walls and tanks share the 2 (one wall + one tank, then the next thing stops it), or are they counted separately, 2 walls and 2 tanks
          (understood and suggested: shared)
        - does the second tank stop the bullet, or is the third one the first to stop it, like the walls, where it goes through 2 and bounces off the
          third (understood: two tanks are hit, the second one stops it)
        - does a shield stop it (suggested: yes, the shield breaks and the bullet is gone, as today)
        - teammates without friendly fire: it flies through them today without a hit; does that use up one of the 2 (suggested: no)
        - does it still go through a tank after it has bounced (suggested: no, as with the walls)
  - [x] **Mortar tank** (0.27). What it does and the owner's decisions: `AGENTS.md`; all numbers are rules (`mortar_*`).
  - [ ] **Types and power-ups together** (owner's idea, later; he will say more): special tanks do not use some power-ups, or use them in their own
    way, for example explosive bullets make the mortar fire explosive shells
  - Balancing all types is done together with the owner's own default values (section 4)
  - other types later

## 6. To test: exceptions
Things that work in the normal case; to be tried in the unusual ones, and changed only where something is wrong or unclear.
- [ ] Joining a room while a match is running. The owner likes how it works and it stays: with rounds the new player watches and plays from
  the next round, in capture the flag and holding an area he plays at once, in a tournament he watches until it is over. Exceptions:
  - the room is full (32). **Decided by the owner: a bot gives up its place to the real player.** Today bots count as well, so he reads
    "The room is full." and stays outside (`addSlot` in `game.js`, `full` in `host.js`). To build and test: in the lobby and during a match,
    which bot goes (suggested: in team games one of the bigger team), what happens to its tank, a flag it carries and its points, and in a
    tournament. Only with 32 real players the room is full; can he then come in once somebody leaves
  - the match ends, or the round changes, in the very moment he joins; he leaves and joins again; two join at the same time
  - he joins in the last round, or with 0 points shortly before the end: does the result page and his statistics count that match
  - teams: which team does he get, are they still even, what if one team has only bots or its last player just left
  - no time limit for the round: he may watch for very long
  - in a tournament a bot has taken over for somebody who left: may a new player take that place
  - other version of the app, or the host closes the room while he connects
  - does the screen tell him clearly enough what is going on in each of these cases
