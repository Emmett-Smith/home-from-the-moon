# Home from the Moon: fly a capsule through reentry

**[Open the simulator](https://emmett-smith.github.io/home-from-the-moon/web/)** (runs in your browser)

Fly Artemis II home from the Moon at 11 km/s with no engine and no wings. The flight physics, plasma chemistry, Kalman filter, steering and heat shield model are written from scratch, then checked against real NASA flights.

![Artemis II in blackout](screenshots/artemis2.jpg)

## Why did NASA change the way home?

Artemis I came back in 2022 with more than 100 chips missing from its heat shield. It had dipped into the air, hopped back up to 88 km, and dipped again. NASA blamed gas trapped in the shield and flew Artemis II's crew home without the hop.

I built a model of the shield charring from the outside in and flew it through both returns.

![Cores through both heat shields, with gas pressure at each depth](screenshots/cores.jpg)

[Watch both shields char, from first air to parachutes](screenshots/shields.mp4)

| Gas pressure, Artemis I compared with Artemis II | Typical | 9 in 10 fall within | Artemis I more than 20% worse |
| --- | ---: | ---: | ---: |
| All char leaks equally | 1.04× | 1.01 to 1.12× | 0 of 300 |
| Char that cooked slowly stays sealed | **1.53×** | 1.12 to 2.78× | **276 of 300** |

- **The hop alone explains almost nothing.** It matters only if slowly cooked char stays sealed, which is what NASA found.
- **The danger is the second dip.** In 282 of 300 cases the pressure peaked there, about 12 minutes in.
- This tests NASA's explanation. It does not prove it. The real leakiness is not public, so the 300 shields are random draws from wide ranges.

## Does it match real flights?

My steering gets the real entry point and landing point, and nothing about the route. It is set for one goal: the lowest load on the crew.

![Height and load, NASA against this simulation](screenshots/match.jpg)

| | Artemis I, as flown | Mine | Artemis II, NASA's forecast | Mine |
| --- | ---: | ---: | ---: | ---: |
| Bottom of first dip | 60.3 km | 62.6 km | 60.3 km | 61.1 km |
| Top of the rise | 87.7 km | 85.3 km | 64.2 km | 64.3 km |
| Peak load, first dip | 4.0 g | 3.8 g | 3.9 g | 3.8 g |
| Peak load, second dip | 3.9 g | 4.5 g | 3.6 g | 3.7 g |
| Time to parachute height | 952 s | 956 s | 595 s | 605 s |

With random air, wind and sensor errors, all 200 Artemis test flights opened parachutes within 800 m of the target.

**Eleven Apollo flights** ([NASA SP-2000-4029](https://history.nasa.gov/SP-4029/)): peak load is within 0.4 g on all nine Moon returns, and about 1 g too high on the two from orbit. Flight times are within 46 seconds. Total heat is 29% low.

## Things to try

Move the landing target mid-flight, take the controls yourself, kill the GPS, come in too shallow, or fly Artemis I with Apollo's 1960s steering and watch it fall short.

![Artemis I at the top of its hop](screenshots/hop.jpg)

## How close does it land?

5,720 flights of an Apollo capsule with random air, wind, sensor and entry errors, 200 for each number.

| | Predict and correct: typical | 19 in 20 within | Apollo's fixed plan: typical | 19 in 20 within |
| --- | ---: | ---: | ---: | ---: |
| Normal day | 190 m | 690 m | 230 m | 780 m |
| Air 30% thicker | 400 m | 1.0 km | 330 m | 1.0 km |
| Target moved 400 km mid-flight | 220 m | **760 m** | 12 km | 42 km |
| No GPS, cheap motion sensor | 3.1 km | 9.1 km | 3.3 km | 10 km |

With nobody steering, a normal day misses by about 1,070 km. The page has all twelve cases.

## How it works

1. **Physics** (`sim.js`). A flattened, turning Earth and the 1976 Standard Atmosphere, plus random density and wind the computer never sees.
2. **Plasma.** Nine kinds of particle in balance behind the shock wave. Too many free electrons, and GPS cuts out.
3. **Kalman filter** (`flight.js`). 16 numbers. In blackout it adds up motion sensor readings and uses drag as an altimeter.
4. **Steering.** Once a second, simulate the rest of the flight several times and pick the roll that lands on target.
5. **Heat shield** (`shield.js`). Heat, char, gas and pressure in thin layers. Properties come from [NASA CR-1980](https://ntrs.nasa.gov/citations/19720011302) (1972).
6. **Reading NASA's file** (`artemis2.js`). NASA's [Artemis II file](https://www.nasa.gov/missions/artemis/artemis-2/track-nasas-artemis-ii-mission-in-real-time/) gives position, speed and weight each second. Taking out gravity leaves the air's push, which reveals Orion's lift, drag and every roll NASA planned.
7. **Artemis I** (`data/read_charts.py`). Flown curves read off the charts in [NASA's flight report](https://ntrs.nasa.gov/citations/20240000024).

## What is wrong or uncertain

- NASA's Artemis II file was made hours before landing. It is a forecast, not a recording.
- Orion's lift and drag come from that file, so matching Artemis II is partly circular. Artemis I is the fair test. Its entry weight is not published, so I estimated it.
- The steering was set on four practice flights of each Artemis mission.
- The shield model misses NASA's four 1972 furnace tests by 158 °C typically (39 readings, up to 1,400 °C), and chars up to a quarter too deep. A fifth test is left out because its printed axis skips a number.
- It uses Apollo's Avcoat, not Orion's, and predicts pressure, not cracks. It says nothing about absolute pressure.
- Blackout on Artemis II lasts 4 to 5 minutes here. NASA planned for six.
- The capsule is a point that holds a steady tilt: no wobble, no thruster fuel.

## Run it

```bash
node --test tests/test.js tests/artemis.test.js
node artemis.js      # both Artemis returns against NASA
node apollo.js       # eleven Apollo returns
node oven.js         # heat shield against the furnace tests
node shield_study.js 0 1 && node shield_study.js merge 1   # 300 shields, about 8 minutes
```

Needs Node 18 or later and nothing else. All sources are public NASA releases. Earth image: NASA Blue Marble. Drawing: [three.js](https://threejs.org) (MIT). Font: Barlow (OFL). Built with AI assistance. Not affiliated with NASA.
