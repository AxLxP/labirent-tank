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
- [x] Teams start together: mixed, in one group or along the left and right border (0.28); the decisions are in AGENTS.md; not yet tried on the owner's phone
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
    - [x] Larger view while aiming, bullet goes through tanks (0.28); not yet tried on the owner's phone
  - [x] **Mortar tank** (0.27). What it does and the owner's decisions: `AGENTS.md`; all numbers are rules (`mortar_*`).
  - [ ] **Types and power-ups together** (the owner is writing his list; nothing is built before everything is agreed)
    - **Sniper tank, weapons** (owner): explosive bullets, frag bomb ("the bullet that scatters"), gatling and the like become part of its own way of
      shooting: it fires them as it fires its own bullet, through 2 walls and with 1 bounce
    - **Sniper tank, passives** (owner): stay as they are, used as usual; he is open to proposals for special ones
    - **Decided by the owner:** explosive bullets, frag bomb and gatling go through walls and tanks exactly like the sniper's own bullet
      (walls and tanks share the 2, so each of them can hit two tanks one behind the other); an explosive bullet explodes at every tank it hits
    - Questions and proposals (not decided):
      - explosive: does not explode at the walls it goes through, but where its way ends; 3 shots instead of 5
      - frag bomb: hits the first tank and flies on, scatters once: at the second tank or where its way ends, or earlier when fire is pressed again;
        the pieces are as today
      - gatling: aims once, then a burst of about 8 bullets while it still turns slowly
      - laser: aims like its own shot, with the large view; missile and mine: as today
      - aim line: nothing to do, it already shows the path through the walls while the sniper drives
      - new: "quick aim" (for a while it aims in half the time)
    - **Mortar tank** (owner's example): explosive bullets make it fire explosive shells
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
