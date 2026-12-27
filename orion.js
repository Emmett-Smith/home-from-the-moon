/* Orion: how it flies (worked out from NASA's Artemis II forecast), and the two real returns.
   Artemis I: entry point from NASA's flight report (AAS 24-174), roll angle and air density as flown, read off its charts. */
(function (root, make) { if (typeof module === "object") module.exports = make(require("./sim.js"), require("./data/orion_data.js")); else root.Orion = make(root.Reentry, root.OrionData); })(this, (R, D) => {
"use strict";
const { RAD, G0, clamp } = R, FT = .3048;
const E2 = R.FLAT * (2 - R.FLAT), toCentric = (lat) => Math.atan((1 - E2) * Math.tan(lat * RAD)) / RAD, toMap = (lat) => Math.atan(Math.tan(lat * RAD) / (1 - E2)) / RAD;
const look = (T, x) => { if (x <= T[0][0]) return T[0].slice(1); let i = 1; while (i < T.length - 1 && x > T[i][0]) i++; const a = T[i - 1], b = T[i], f = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * f); };
const lookAngle = (T, x) => { let i = 1; while (i < T.length - 1 && x > T[i][0]) i++; const a = T[i - 1], b = T[i], f = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); let d = b[1] - a[1]; d -= 360 * Math.round(d / 360); return a[1] + d * f; };
/* a point and its up, north and east, from map latitude (measured from the true vertical) */
function geoAxes(lat, lon) {
  const s = Math.sin(lat * RAD), c = Math.cos(lat * RAD), S = Math.sin(lon * RAD), C = Math.cos(lon * RAD), N = R.RE / Math.sqrt(1 - E2 * s * s);
  return { up: [c * C, c * S, s], east: [-S, C, 0], north: [-s * C, -s * S, c], at: (h) => [(N + h) * c * C, (N + h) * c * S, (N * (1 - E2) + h) * s] };
}
/* the capsule as the simulator wants it. Reference: drag area at Mach 20+, scaled by the measured trend below that. */
const AREA = 19.8, CDA = 29.4, LD = .265, TAB = [], out = [1, 1];
for (let i = 0; i <= 400; i++) { const [a, l] = look(D.aero, i / 10); TAB.push(a / CDA, l / LD); }
const shape = (mach) => { const x = clamp(mach * 10, 0, 399.99), i = x | 0, f = x - i; out[0] = TAB[2 * i] + (TAB[2 * i + 2] - TAB[2 * i]) * f; out[1] = TAB[2 * i + 1] + (TAB[2 * i + 3] - TAB[2 * i + 1]) * f; return out; };
const ORION = { mass: 10320, area: AREA, nose: D.nose, cd: CDA / AREA, ld: LD, shape, wait: 140 * RAD, end: 35 * RAD }; // wait, end: chosen for the lowest peak load on four practice flights of each mission
/* Artemis I's entry point. The report's descent angle is measured from the line to Earth's centre: NASA's own tracking data (JPL Horizons) gives 5.69 degrees that way and 5.84 from the local vertical. */
function start1() {
  const s = D.start1, g = geoAxes(s.lat, s.lon), p = g.at(R.EI), u = R.unit(p), n = R.unit(R.cross(u, g.east)), a = s.az * RAD, c = s.angle * RAD, V = s.speed * FT;
  const w = R.add(R.add(R.mul(u, V * Math.sin(c)), R.mul(g.east, V * Math.cos(c) * Math.sin(a))), R.mul(n, V * Math.cos(c) * Math.cos(a)));
  return { p, v: [w[0] + R.OM * p[1], w[1] - R.OM * p[0], w[2]] };
}
const MASS1 = 9335, // published landing weight (18,200 lb) plus the weight Artemis II sheds on the way down (2,379 lb)
   aim2 = D.path2.find((r) => r[1] < 7300);
const MISSIONS = {
  artemis1: { name: "artemis1", utc: 2459925.2223, angle: -5.66, start: start1(), target: [toCentric(D.aim1[0]), D.aim1[1]], veh: { ...ORION, mass: MASS1 } },
  artemis2: { name: "artemis2", utc: 2461141.4955, angle: -5.94, start: { p: D.start2.p, v: D.start2.v }, target: [aim2[4], aim2[5]], veh: ORION },
};
/* direction of the Sun over the turning Earth at a moment (julian day), good to a fraction of a degree */
function sunAt(jd) { const d = jd - 2451545, g = (357.529 + .98560028 * d) * RAD, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD, st = (280.46061837 + 360.98564736629 * d) * RAD, a = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) - st, z = Math.sin(e) * Math.sin(l), c = Math.sqrt(1 - z * z); return [c * Math.cos(a), c * Math.sin(a), z]; }
return { ...D, geoAxes, sunAt, ORION, MISSIONS, start1, look, lookAngle, toCentric, toMap };
});
