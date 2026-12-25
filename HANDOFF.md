# Handoff

## Done
- **Step 1:** bag setup, ball flight, closest to the pin (1 to 4 players), thumb swing.
- **Step 2:** phone swing reading, three warm-up swings per player, swing test page that saves recordings as CSV.

## Checked
- Unit tests (`npm test`), and full rounds in desktop Chrome at iPhone size, with thumb and sample swings.
- Swing reader against made-up swings at 60 readings a second: face usually within 1 degree, path within 0.6, speed within 6%.
- Rotation math against three slow AirPod recordings from `alexxu2027/airswing`: typical error under 1 degree over 1.5 seconds.

## Not checked
- **No real phone and no real swing has been tried.** Real swings will be messier than made-up ones.
- Safari: permission prompt, sensor timing, sound, sharing the CSV, and staying in portrait.

## Guesses to tune with real swings
- `SETTINGS` in `src/swing.js`: how still counts as still, how fast counts as a swing.
- `FORGIVENESS` in `src/swing.js`: how much of a crooked face reaches the ball.
- Ball flight in `src/flight.js` was fitted to typical tour numbers from general knowledge, not a cited source.

## Next
- Alex: choose where to host it, then try the swing test on a phone and save the recordings.
- **Step 3:** three original holes with putting. Not started; needs Alex's go.
- **Step 4:** tune with real swings.
