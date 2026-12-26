# Home from the Moon: fly a capsule through reentry

**[Open it in your browser](https://emmett-smith.github.io/home-from-the-moon/web/)**. Nothing to install.

A capsule hits the air at 11 km/s with no engine and no wings. It can only roll, which points its small lift up, down or sideways. For about four minutes, glowing plasma blocks GPS and radio. This simulator flies the whole thing in 3D in your browser, with the physics, plasma chemistry, Kalman filter and steering written from scratch.

Open [web/index.html](web/index.html). No install, works offline.

![Capsule in blackout](screenshots/blackout.png)

Things to try: click the map to move the landing target mid-flight, take the controls yourself, kill the GPS, come in too shallow, or launch 120 capsules at once.

![120 capsules: orange have no steering, blue steer](screenshots/many.png)

## Does it match real flights?

NASA published how all 11 crewed Apollo capsules entered (SP-2000-4029). I fed in those numbers and steered for the real splash points.

| Flight | Peak g, flown | Peak g, simulated | Flight time error |
| --- | ---: | ---: | ---: |
| Apollo 8 | 6.84 | 6.88 | 0 s |
| Apollo 10 | 6.78 | 6.91 | -19 s |
| Apollo 11 | 6.56 | 6.74 | -29 s |
| Apollo 12 | 6.57 | 6.56 | -15 s |
| Apollo 13 | 5.56 | 5.71 | -5 s |
| Apollo 14 | 6.76 | 6.66 | -32 s |
| Apollo 15 | 6.23 | 6.34 | +46 s |
| Apollo 16 | 7.19 | 7.35 | -6 s |
| Apollo 17 | 6.49 | 6.89 | +3 s |
| Apollo 7 (from orbit) | 3.33 | 4.35 | +23 s |
| Apollo 9 (from orbit) | 3.35 | 4.35 | +21 s |

What does not match:

- From orbit my steering pulls about 1 g more than Apollo did.
- Total heat is about 29% below NASA's figures. Peak heating is within 10% on eight Moon flights and 23% high on Apollo 16.
- Apollo 8's published entry point is 140 nautical miles closer to its splash point than its published range. My steering overshoots there by 65 km. It reaches the other ten within 200 m.
- Apollo 7's entry point is printed as 29.92 S, 92.62 E. Its range only fits 29.92 N, 92.62 W, so I used that.

## How close does it land?

5,720 test flights with random air, wind, sensor errors and entry errors. Distance from the target when the parachutes open, 200 flights for each number.

| | Predict and correct: typical | 19 in 20 within | Apollo's fixed plan: typical | 19 in 20 within |
| --- | ---: | ---: | ---: | ---: |
| Normal day | 190 m | 690 m | 230 m | 780 m |
| Air 30% thicker | 400 m | 1.0 km | 330 m | 1.0 km |
| Air 30% thinner | 110 m | **460 m** | 160 m | 1.3 km |
| 25% less lift | 170 m | 610 m | 180 m | 600 m |
| 0.6° too steep | 210 m | **810 m** | 270 m | 3.9 km |
| 0.4° too shallow | 210 m | 770 m | 200 m | 730 m |
| Target moved 400 km mid-flight | 220 m | **760 m** | 12 km | 42 km |
| GPS never comes back | 600 m | 1.5 km | 660 m | 1.6 km |
| No GPS, cheap motion sensor | 3.1 km | 9.1 km | 3.3 km | 10 km |
| Same, without the filter | 3.2 km | 9.2 km | 3.3 km | 10 km |
| Skip to 5,600 km | 250 m | 2.7 km | 200 m | **790 m** |
| Return from a space station | 210 m | 630 m | 210 m | 850 m |

With nobody steering, a normal day misses by about 1,070 km.

- On ordinary days the 1960s method is about as good as the modern one. The modern one wins when the plan changes or the entry is off. The old one is steadier on the long skip.
- With no GPS and a cheap sensor, the filter cuts the largest position error from 6.7 to 3.8 km, but landing misses barely change.
- The way in is 1.8 degrees wide: shallower than 5.2° can bounce back into space, steeper than 7° passes 10 g.

![Map with every place still in reach](screenshots/map.png)

## How it works

1. **Physics** (`sim.js`). Gravity of a flattened, turning Earth. The 1976 US Standard Atmosphere, plus random density and wind the computer never sees.
2. **Plasma.** The shock heats air to about 11,000 K. The code finds the balance of nine kinds of particle from their energy levels, across a shock that conserves mass, momentum and energy. If electrons near the antennas pass the limit for the GPS frequency, GPS is off.
3. **Kalman filter** (`flight.js`). 16 numbers: errors in position, speed, platform tilt, two sensor drifts, and the air forecast. In blackout it adds up motion sensor readings and uses drag as an altimeter.
4. **Predict and correct.** Hold lift up through the first drag peak. Then, once a second, simulate the rest of the flight several times and pick the roll that lands on target. Roll to the other side when that side alone would nearly cancel the sideways error.
5. **Apollo's fixed plan.** Work out one path beforehand, and how far the landing moves for a small change in drag, climb rate or lift. In flight, correct small departures from it. Mars rovers used the same idea.
6. Both share the last leg, below 700 m/s: find where the capsule would fall with no lift, and point the lift from there to the target.

## Honest limits

- The capsule is a point that holds a steady tilt. No wobble or thruster fuel. Drag and lift are rounded from Apollo reports.
- The share of electrons reaching the antennas is not computed. Two numbers are set so blackout matches Apollo 11's flight plan. On Apollo 10, 12, 14, 15 and 16, blackout then starts within 2 seconds of the plan but ends 9 to 41 seconds early.
- The filter is told the right sensor noise. It is a bit too cautious: its squared error averages 2.0, and 3 is ideal.
- Steering was tuned on seeds 1 to 60. A first full test (seeds 10,001 up) showed it reacting too late to some shallow entries: at 5.6° it lost 23 of 40. After that fix, everything was run once more on new seeds (20,001 up). Those are the numbers above.

## Run it

```bash
node --test tests/test.js
node apollo.js                                          # the Apollo comparison
node montecarlo.js run 0 1 && node montecarlo.js merge  # all 5,720 flights, about 20 minutes on one core
```

Needs Node 18 or later and nothing else. Earth image: NASA Blue Marble. Drawing: [three.js](https://threejs.org) (MIT). Font: Barlow (OFL). Built with AI assistance.
