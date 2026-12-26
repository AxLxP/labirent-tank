# Phone version: to-do list

Agreed with the owner, **not to be started until the owner says so**. Every item that changes how the game looks,
sounds or feels gets its own on/off switch in the settings.

## 1. Sound, vibration, effects
- [ ] Sounds (generated in code, no files): shot, bounce, explosion, power-up, end of round
- [ ] Short vibration when firing and when hit
- [ ] Muzzle flash, bullet trails, sparks at bounces, light screen shake at explosions, track marks

The owner wants these only if they do not slow the game down: limit the number of particles and marks, and compare the
FPS in the player list with everything on and off on a real phone.

## 2. Look
- [ ] Map themes (floor and wall colors: desert, snow, night, ...)
- [ ] Depth: walls with height and shadow. **It must stay obvious where a bullet bounces:** the sharp, bright edge of a wall
  is exactly its collision edge; the side face is drawn inside the wall's rectangle, and only a soft shadow on the floor
  may lie outside it
- [ ] Live maze with bots playing behind the main menu

The tanks stay as they are: the owner has other plans for them.

## 3. Play and technology
- [ ] Reconnect automatically after a lost connection and get the score back
- [ ] Tutorial at the first start (joystick, turn buttons, fire, power-ups), also reachable later. Important to the owner.
  From then on every new feature that a player has to know goes into the tutorial in the same change
- [ ] Statistics on the phone (wins, hits, best streak), with a reset button

## 4. Later
- [ ] New game modes, for example capture the flag or holding an area
