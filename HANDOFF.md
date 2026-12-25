# Handoff

## Done
- **Step 1:** bag setup, ball flight, closest to the pin (1 to 4 players), thumb swing.
- **Step 2:** phone swing reading, three warm-up swings per player, swing test page that saves recordings as CSV.

- **Published:** https://alexxu2027.github.io/phone-golf/ (public repo, GitHub Pages from `main`).

## Checked
- Unit tests (`npm test`), and rounds in desktop Chrome at iPhone size, with thumb, sample and simulated-sensor swings.
- Swing reader against real golf swings from a wrist sensor and motion capture: see `docs/testing.md`.

## Not checked
- **No real phone and no swing made with a phone.**
- Safari: permission prompt, sensor timing, sound, sharing the CSV, and staying in portrait.

## Guesses to tune with real phone swings
- `SETTINGS` in `src/swing.js`, chosen on one golfer's wrist data.
- `FORGIVENESS` in `src/swing.js`: how much of a crooked face reaches the ball.

## Next
- Alex: strap the phone on, open the swing test, make five similar swings, and save the recordings.
- **Step 3:** three original holes with putting. Not started; needs Alex's go. Putting needs its own swing settings.
- **Step 4:** tune with real swings.
