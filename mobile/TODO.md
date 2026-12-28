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
- [ ] (postponed by the owner) Statistics on the phone (wins, hits, best streak), with a reset button

## Bugs to fix
- [ ] Tournament: on the screen with the matches (the tree) the menu button opens the menu ("Resume", "Leave game") partly behind the
  matches, so it cannot be seen completely (reported by the owner, 0.17). Probable cause, from reading `style.css` only: `.tree .m` has
  `z-index: 1`, and `#cup` does not keep that to itself, so the match boxes lie above `#gameMenu`

## 4. Later
- [x] Tournament 1v1 and 2v2 (0.13), alone or in a room; the decisions are in AGENTS.md
- [x] Capture the flag (0.14), alone or in a room; the decisions are in AGENTS.md
- [x] Game rules in the settings, own and mega map sizes, 32 tanks, tournament for 32 (0.15); the owner likes it
- [x] Holding an area (0.16), alone or in a room; the decisions are in AGENTS.md; not yet tried on the owner's phone
- [ ] Power-ups by time, a fun option next to the kinds of game (not a kind of its own): every player regularly gets a random power-up
  without picking one up. Owner's wishes:
  - the time can be changed like the other settings, for example 10 s; it can count from the moment the player has used up the last one
  - two ways to draw, for each player separately: (1) a random power-up from a list, every time; (2) in two steps: first by chance
    whether he gets one at all this time, then which one
  - To clear up with the owner before building: do both ways become a choice in the setup, and is the chance in (2) a setting; do
    power-ups still lie on the map; does the time run for weapons and passives separately (a tank can carry one of each)
- [ ] The owner's own default values, when the owner asks for it: write a file like `settings.txt` on `main` with every value of the phone
  version (`engine/rules.js`, and the options of the match setup such as goals and times); the owner goes through it and changes
  values; these then become the defaults. Mind: the parity test compares with Python matches recorded with the PC's defaults, and
  the PC's defaults stay as they are unless the owner says otherwise. Until then the area goal stays at 100 points for everybody
  for himself too
- [ ] (postponed by the owner) Reconnect after a lost connection, see section 3
