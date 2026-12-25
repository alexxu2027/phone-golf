# Phone Golf

A phone game for passing the time: closest to the pin, with your own clubs and yardages. The phone is both the screen and the club.

Run it on this computer with `npm start`, then open http://localhost:5173. Run the tests with `npm test`. There is nothing to install.

| Path | What it does |
| --- | --- |
| `src/flight.js` | Ball flight, bounce and roll |
| `src/clubs.js` | Clubs, yardages, and turning a swing into launch numbers |
| `src/game.js` | Holes, wind, scoring, club advice |
| `src/thumb.js` | The three-tap thumb swing |
| `src/swing.js` | Reads a swing from phone motion |
| `src/motion.js` | Gets motion readings from the browser |
| `src/fake-swing.js` | Made-up swings with known answers, for tests and trying the game on a computer |
| `src/phone.js` | Safety note, locked swing screen, swing test |
| `src/render.js` | Draws the hole |
| `src/players.js` | Player profiles, saved in the browser |
| `src/main.js` | Screens |

## Playing on a phone

Phones only share motion readings with a secure (https) page, so the game has to be hosted before **Phone as club** works there. On a computer, that mode offers sample swings instead. Use a wrist strap for real swings.
