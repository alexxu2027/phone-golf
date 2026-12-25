# Handoff

## Done
- **Step 1:** bag setup, ball flight, closest to the pin (1 to 4 players), thumb swing.
- **Step 2:** phone swing reading, three warm-up swings per player, swing test page that saves recordings as CSV.
- **Course:** nine original holes (par 36) or the first three, with putting, for 1 to 4 players. A round is saved after every shot and can be carried on later.
- **Swing arc:** a drawing of the swing next to each full phone shot.
- **Feel:** strike sounds that change with how clean the hit was, slow motion and a close-up near the cup, holed balls drop in, no flag in the way on short putts.
- **Look:** a theme for each hole, raised greens, sunken bunkers, moving water, tree sprites, overhead map. The raised ground is only drawn; ball physics still treat the land as flat apart from green slope.
- **Coaching:** one sentence after each shot names the biggest cause of the miss, found by replaying the shot with each fault removed. The last three swings show faintly behind the new one.
- **Daily hole:** laid out from the date in `src/daily.js`, sized to the player's longest club. The first finished try counts, with a streak and a share button.
- **Bests:** kept in the browser only. Rounds with any sample swing don't count.
- **Published:** https://alexxu2027.github.io/phone-golf/ (public repo, GitHub Pages from `main`).

## Checked
- Unit tests (`npm test`), and rounds in desktop Chrome at iPhone size, with thumb, sample and simulated-sensor swings.
- Swing reader against real golf swings from a wrist sensor and motion capture, and real putts from a putter sensor: see `docs/testing.md`.

## Not checked
- **No real phone and no swing made with a phone.**
- Safari: permission prompt, sensor timing, sound, sharing the CSV, and staying in portrait.

## Guesses to tune with real phone swings
- `SETTINGS` in `src/swing.js`, chosen on one golfer's wrist data.
- `PUTT_SETTINGS` and `PUTT_PACE` in `src/swing.js`: how strokes are read and how far they roll.
- `PUTT_FACE` in `src/main.js`, green speed in `src/flight.js`, and `GIMME` in `src/course.js` (putts within 0.75 m are picked up for one more stroke).
- `FORGIVENESS` in `src/swing.js`: how much of a crooked face reaches the ball.

## Next
- Alex: strap the phone on, open the swing test, make five similar swings, and save the recordings.
- **Step 4:** tune with real swings.
