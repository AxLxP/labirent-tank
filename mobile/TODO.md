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
- [ ] Bots looking for opponents (`bot_hint`, 15 s: a bot that has seen nobody for so long goes near the nearest opponent) works only on maps
  bigger than "Large"; the owner wants it on all maps. Drop the condition `cols * rows > BIG` in `pickWander` (`bot.js`), and "Only on maps
  bigger than Large" in its explanation in both languages (`i18n_rules.js`), in `settings.js` and in AGENTS.md. Bots go for the nearest
  opponent in their view on every map already. To check: the point they go to is up to 4 cells beside the opponent, which is a lot on a
  14x9 map, so perhaps less there; does it make the small maps too hard (0 still switches it off); the test for big maps
- [ ] Changing maze: a mode in which the maze changes during the game, at certain intervals or triggered by something. Owner's wishes: in the moment of
  the change all players freeze (in a room too), the maze is built anew, and who would then stand in a wall starts at a free place close by.
  - Good to know: `newMaze` and the `maze` message exist already; a new maze of the same size has its walls only on the edges of cells, so
    it is enough to push a tank towards the middle of its own cell. The freeze also hides the time that painting the new picture takes
    (`ground.js`; measure it on a phone, above all on Mega) and gives every phone the time to get the new maze before it goes on
  - Questions to the owner, not answered yet:
    1. a kind of game of its own, or an option for every kind of game (suggested: option, like the timed power-ups)
    2. what triggers it: time, a hit, a power-up from the ground (suggested: begin with time; which intervals can be chosen)
    3. a warning before it, and how long is the freeze (suggested: a short warning 3 s before, freeze 1-1.5 s)
    4. does the whole maze change or only a part of it
    5. what happens to bullets in the air, mines and power-ups on the ground (suggested: bullets and mines go, power-ups stay)
    6. does it also work in holding an area, where the owner decided that the walls never change during a match
    7. can somebody be hit right after the change, or is everybody protected for a moment
  - Mind: in capture the flag the maze is mirrored and has open bases, in holding an area it has yards (see question 6); every match of a tournament has its own maze; bots, missiles and the aim line need the new walls at once; storms
  - Related to breaking walls in section 5: both need a maze that changes during a round, so think about them together
- [ ] The owner's own default values, when the owner asks for it: write a file like `settings.txt` on `main` with every value of the phone
  version (`engine/rules.js`, and the options of the match setup such as goals and times); the owner goes through it and changes
  values; these then become the defaults. Mind: the parity test compares with Python matches recorded with the PC's defaults, and
  the PC's defaults stay as they are unless the owner says otherwise. Until then the area goal stays at 100 points for everybody
  for himself too
- [ ] (postponed by the owner) Reconnect after a lost connection, see section 3

## 5. To think about (not decided)
- [ ] Explosive bullets break the wall they hit. Possible, but much more work than the power-up itself, which comes first and without it.
  Owner's idea: try it on a branch of its own and merge it into `mobile-port` only when it is good. Later as a rule that can be switched on and off.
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
