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
- [ ] Single player: the plain team game (`opt.mode` 1, rounds) is missing among the kinds of game; until now it needs a room. Add it to
  the list in `drawSingle` (`app.js`) with team size, difficulty, friendly fire, target and round time, like the other team games there
- [ ] Swap button: the owner finds the distance from which a power-up can be swapped much too big; make it half of what it is in 0.18
  (`swapFor` in `game.js`: `reach` from `C.cell_size` to half of it, and the tolerance in `swap`, 1.6 cells, along with it; update the
  tests, AGENTS.md and, if needed, the lesson `swap`)
- [ ] New power-up: explosive bullets (similar to the frag bomb, but for the normal bullets). Owner's wishes:
  - a bullet that would normally bounce explodes at the first wall it touches and also destroys the tanks within a small radius
  - if it hits a tank directly, that tank explodes and with it the other tanks in a circle around it, not a very big one either
  - radius of the bullet's own explosion: about 75% of the size of a tank (a rough idea, not an exact number). The tank's radius is
    9.75 and its diameter 19.5 units, a cell is 40: so about 7 (of the radius) or 15 (of the diameter) from the point of the explosion;
    the circle around a hit tank a bit bigger. Both become game rules, to be tried out
  - its own explosion effect
  - To clear up with the owner before building: how long it lasts (a number of bullets or a time); does the explosion hit the player
    himself and teammates; is it stopped by walls (suggested: yes); does a tank destroyed by the circle set off another one (suggested: no);
    does the circle around a tank belong only to this power-up (understood so) or to every tank that is hit
  - Belongs to it: icon, texts, weight and rules (`rules.js`, `i18n_rules.js`), bots, tutorial and test area, sound, tests. Power-up
    codes are shared: the new one goes at the end, and `isWeapon` is a range check
- [ ] The owner's own default values, when the owner asks for it: write a file like `settings.txt` on `main` with every value of the phone
  version (`engine/rules.js`, and the options of the match setup such as goals and times); the owner goes through it and changes
  values; these then become the defaults. Mind: the parity test compares with Python matches recorded with the PC's defaults, and
  the PC's defaults stay as they are unless the owner says otherwise. Until then the area goal stays at 100 points for everybody
  for himself too
- [ ] (postponed by the owner) Reconnect after a lost connection, see section 3
