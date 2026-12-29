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
- [ ] **Tank types** (owner's idea; the mortar is to be planned with the owner before it is built). Tanks have a
  type, each with its own strengths and weaknesses. All numbers below have to be adjustable in the game rules.
  - **Normal tank:** as today
  - [x] **Sniper tank** (0.23), with everything all types need (choice, menu, setup, room, rules); the decisions are in AGENTS.md; the owner tried it: aiming time and handling are good
  - [ ] **Mortar tank**: wishes of the owner; the numbers marked with (s) are the assistant's suggestions. The plan waits for the owner's yes.
    - drives as fast as the normal tank. Its great weaknesses are outside of the mortar mode: a very small view (s: 0.75 of the normal one) and
      slow, inaccurate normal shots (s: every 1.5 s, up to 12 degrees off, slower bullet)
    - a button above the fire button starts and ends the mortar mode; as long as it lasts, every press of fire is a shot
    - going into the mode takes 2 s: extra feet come out on all four sides, like those of a crane, and the barrel rises a little in the
      direction it points to. It cannot drive or turn then and can be hit (s: folding up again takes 1 s)
    - the target is a circle moved with the joystick, not a touch; it starts in the direction the tank had. The shell comes down at a random
      place inside it. Size: 1.5 tanks (s: diameter, 30)
    - reach: a sector of 75 degrees in front of the tank, large, starting some way in front of it, like the mortar of Clash of Clans
      (s: from 3 to 12 cells)
    - the view grows and shows the whole sector with everybody in it (s: except invisible tanks); to be balanced by the weaknesses
    - the shell goes up and comes down again; the others see where it lands early enough to get away: a shadow that changes its size
      (s: 1.2 to 2 s of flight, 2.5 s between two shots)
    - damage like the explosive bullet: everybody in the circle, the shooter too, teammates only with friendly fire; walls stop it
    - weapons from power-ups for now as with the sniper tank (s: fired outside of the mode, inside it fire is always a shell)
    - look: short thick barrel that rises while it is fixed
    - to solve: the swap button is above the fire button today; bots have to use the mode and to run away from shells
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
