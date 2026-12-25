# How the swing reader was tested

No swing made with a phone has been tested yet. These are the closest stand-ins found, and what they changed.

## Data

| Source | What it is | In this repo? |
| --- | --- | --- |
| [dgeneau/Golf-Analysis](https://github.com/dgeneau/Golf-Analysis) | One golfer's lead-wrist sensor, 60 readings a second: 42 strokes, 22 of them in a range session with Toptracer ball data | No. It has no license, so it was only analysed, not copied |
| [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), subject 64, from the [BVH conversion](https://github.com/una-dinosauria/cmu-mocap) | Ten full swings and five putts at 120 frames a second | Yes, lead-hand orientation from nine swings |
| [alexxu2027/airswing](https://github.com/alexxu2027/airswing) | Slow handheld AirPod movements | No |

In each case the wrist or hand stood in for a phone held as a club. Both turn less than a club does and are held differently, so speeds and face angles here are not what a phone will show.

## Results

- **Range session:** 21 of 22 swings read, no false swings, nearly all tempos between 2.2 and 2.8 to 1 (the golfer's own app gave 2.7 to 2.8). Impact usually landed within 60 ms of the ball strike.
- **All wrist sessions:** 34 of 42 strokes read. In the other 8 the golfer never held still long enough to get the "set" tone, which the game requires.
- **Motion capture:** nine of ten full swings read; the tenth starts moving before a "set" is possible. Reading at 60 instead of 120 a second typically changes face by 0.2 degrees and path by 0.4.
- **Played through the game:** on a calm 145 yard shot at the default strictness, the range golfer's swings finish a median 45 ft from the pin, with 44% on the green.
- **Ball flight:** for the same ball speeds, the game carries an 8 iron 5 to 10% further than Toptracer's good strikes and a 5 wood or driver 15 to 24% further. Launch angle and spin weren't recorded, so the cause is unknown. Carry in the game is set by each player's own yardages, so this affects ball speed and rollout, not distance.

The settings were chosen on the wrist data, so those results flatter the reader. The motion capture swings were not used to choose settings, though they did expose the takeaway bug below.

## What real swings changed

- The reader now uses the phone's **orientation**, not its rotation rate. Devices disagree about whether a rate describes an instant or the interval before it. Guessing wrong costs about 10 degrees at impact.
- A waggle no longer cancels being set. Real golfers waggle and go.
- Tempo starts at the real takeaway, not at a waggle or forward press.
- Address is taken from the quietest moment, and slowly creeping away from the ball no longer crashes the reader.

## Known limits

- Path is noisier than face. It depends on which way the phone leans at address, which varied by up to 8 degrees between swings while the golfer's real direction varied by 2 to 4.
- Putts are too small and slow for the current settings. Putting needs its own.
