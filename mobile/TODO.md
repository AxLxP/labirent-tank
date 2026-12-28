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
- [ ] **Tank types** (owner's idea; to be planned with the owner before anything is built). A setting that applies to the whole game: tanks have a
  type, each with its own strengths and weaknesses. All numbers below have to be adjustable in the game rules.
  - **Normal tank:** as today
  - **Sniper tank**
    - \+ sees a larger area
    - \+ sees the path of its bullet up to 3 bounces
    - \+ its bullets go through the first 2 walls they hit
    - \- waits 2 s longer between shots than the normal tank
    - \- drives more slowly
  - **Mortar tank**
    - drives as fast as the normal tank
    - the fire button fixes the tank to its place and raises the barrel; then the player touches a place inside a round area and it fires
      there; a button leaves the mortar mode
    - long range; the camera rises until the whole area it can reach is on the screen
    - it cannot hit a zone close around itself
    - waits longer between shots than the normal tank
    - not exact: the shell lands somewhere inside a circle around the touched place
    - the shell is seen flying from the tank to its target, slowly enough that the others notice it coming from above and can get away
  - Difficulties (assistant's notes):
    - the simulation, the bots' shot planning and the aim line know one kind of tank: speed, reload time and bullet must become values of each tank
    - the bots see only the area of a player's screen (`VIEW_W`, `VIEW_H`); a larger view per type changes that, the camera, and how much the phone draws
    - the shell flies over the walls, so it needs its own flight, shadow and landing (the explosion can use `blast`), and bots that aim and dodge it
    - the sniper's aim line has to show the walls it goes through; what about the outer walls
  - Questions to the owner:
    - who chooses the type: every player in the room, the host for all, or by chance; may it change during a match, and which types do bots get
    - is it an option of the match setup, off by default like the changing maze, and for every kind of game, tournament too
    - sniper: does the bullet bounce as usual after the 2 walls, and does its path show the walls it goes through; does it always see
      more, or only while aiming
    - mortar: does the fire button only open the mode, and every touch fires; can it still fire normal bullets; can it be hit while it is fixed
      (suggested: yes); how large are range, dead zone, scatter circle and explosion; does it hit its owner and teammates
    - mortar: does it see opponents in the whole area it can reach, or only the maze there; do the others see where the shell will land
      (suggested: a shadow that grows)
    - how do power-ups work with the types, for example the laser on a sniper or a mortar with explosive bullets
    - how do the types look different: the tanks keep their look so far, because the owner has other plans for them (section 2); is this that plan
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
