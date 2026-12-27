/* Capsule reentry: physics, plasma, navigation filter and guidance. No libraries. Runs in Node and the browser.
   Everything is in an Earth-fixed frame, SI units. See README.md for sources and limits. */
(function (root, make) { if (typeof module === "object") module.exports = make(); else root.Reentry = make(); })(this, () => {
"use strict";
const MU = 3.986004418e14, RE = 6378137, FLAT = 1 / 298.257223563, J2 = 1.08262668e-3, OM = 7.292115e-5, G0 = 9.80665, RAD = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.sqrt(dot(a, a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => mul(a, 1 / (len(a) || 1)), clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/* ---------- random numbers: one seed, one flight ---------- */
function rng(seed) {
  let a = (seed * 2654435761) >>> 0; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 8; i++) u();
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

/* ---------- atmosphere: 1976 US Standard to 86 km, its published densities above ---------- */
const TOP = 200000, STEP = 100, LNRHO = new Float64Array(TOP / STEP + 2), TEMP = new Float64Array(TOP / STEP + 2);
(() => {
  const L = [[0, 288.15, -.0065], [11000, 216.65, 0], [20000, 216.65, .001], [32000, 228.65, .0028], [47000, 270.65, 0], [51000, 270.65, -.0028], [71000, 214.65, -.002]], R = 287.053;
  const P = [101325]; for (let i = 1; i < L.length; i++) { const [h, T, a] = L[i - 1], d = L[i][0] - h; P.push(a ? P[i - 1] * ((T + a * d) / T) ** (-G0 / (a * R)) : P[i - 1] * Math.exp(-G0 * d / (R * T))); }
  const hi = [[86, 6.958e-6, 186.9], [90, 3.416e-6, 186.9], [95, 1.393e-6, 188.4], [100, 5.604e-7, 195.1], [105, 2.325e-7, 208.8], [110, 9.708e-8, 240], [115, 4.289e-8, 300], [120, 2.222e-8, 360], [130, 8.152e-9, 469], [140, 3.831e-9, 560], [150, 2.076e-9, 634], [160, 1.233e-9, 696], [180, 5.194e-10, 790], [200, 2.541e-10, 855]];
  for (let i = 0; i < LNRHO.length; i++) {
    const z = i * STEP;
    if (z < 86000) { const H = 6356766 * z / (6356766 + z); let k = L.length - 1; while (H < L[k][0]) k--; const [h, T0, a] = L[k], T = T0 + a * (H - h), p = a ? P[k] * (T / T0) ** (-G0 / (a * R)) : P[k] * Math.exp(-G0 * (H - h) / (R * T0)); LNRHO[i] = Math.log(p / (R * T)); TEMP[i] = T; }
    else { let k = 0; while (k < hi.length - 2 && z / 1000 > hi[k + 1][0]) k++; const [a, b] = [hi[k], hi[k + 1]], f = (z / 1000 - a[0]) / (b[0] - a[0]); LNRHO[i] = Math.log(a[1]) * (1 - f) + Math.log(b[1]) * f; TEMP[i] = a[2] * (1 - f) + b[2] * f; }
  }
})();
const look = (tab, h) => { const x = clamp(h / STEP, 0, TOP / STEP), i = x | 0; return tab[i] + (tab[i + 1] - tab[i]) * (x - i); };
const rhoStd = (h) => h > TOP ? 0 : Math.exp(look(LNRHO, h)), sound = (h) => Math.sqrt(1.4 * 287.053 * look(TEMP, h));
const scaleHeight = (h) => { const a = look(LNRHO, h - 500), b = look(LNRHO, h + 500); return 1000 / (a - b); };
/* how much the real air can differ from the standard: one standard deviation, growing with height */
const spread = (h) => { const k = h / 1000, T = [[0, .02], [20, .025], [40, .05], [60, .09], [80, .15], [100, .22], [125, .3]]; let i = 0; while (i < T.length - 2 && k > T[i + 1][0]) i++; return T[i][1] + (T[i + 1][1] - T[i][1]) * clamp((k - T[i][0]) / (T[i + 1][0] - T[i][0]), 0, 1); };

/* ---------- earth ---------- */
const surface = (p, r) => RE * (1 - FLAT * (p[2] / r) ** 2), altitude = (p) => { const r = len(p); return r - surface(p, r); };
const place = (lat, lon, h = 0) => { const c = Math.cos(lat * RAD), u = [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; return mul(u, RE * (1 - FLAT * u[2] ** 2) + h); };
const latlon = (p) => [Math.asin(p[2] / len(p)) / RAD, Math.atan2(p[1], p[0]) / RAD];
const arc = (a, b) => { const x = unit(a), y = unit(b); return Math.atan2(len(cross(x, y)), dot(x, y)) * 6371000; };
function gravity(p, out) {                                     // point mass + bulge + the rotating frame's outward push
  const r2 = dot(p, p), r = Math.sqrt(r2), k = -MU / (r2 * r), j = 1.5 * J2 * RE * RE / r2, z = 5 * p[2] * p[2] / r2;
  out[0] = p[0] * (k * (1 + j * (1 - z)) + OM * OM); out[1] = p[1] * (k * (1 + j * (1 - z)) + OM * OM); out[2] = p[2] * k * (1 + j * (3 - z)); return out;
}

/* ---------- capsule: Apollo command module size, drag and lift trimmed at a fixed tilt ---------- */
const CAPSULE = { mass: 4980, area: 12.02, nose: 4.69, cd: 1.29, ld: .30 };
function aero(mach) { // hypersonic values hold above Mach 6, then follow the published trend for a blunt capsule
  const T = [[0, .72, .72], [.7, .78, .75], [.95, .95, .78], [1.2, 1.09, .75], [2, 1.06, .85], [3, 1.02, .93], [6, 1, 1]];
  if (mach >= 6) return [1, 1]; let i = 0; while (mach > T[i + 1][0]) i++; const f = (mach - T[i][0]) / (T[i + 1][0] - T[i][0]);
  return [T[i][1] + (T[i + 1][1] - T[i][1]) * f, T[i][2] + (T[i + 1][2] - T[i][2]) * f];
}

/* ---------- acceleration on the capsule; `air` gives density and wind, lift points at bank angle s ---------- */
const g3 = [0, 0, 0];
function force(p, v, bank, veh, dens, wind, out) {
  const ax = v[0] - wind[0], ay = v[1] - wind[1], az = v[2] - wind[2], V = Math.sqrt(ax * ax + ay * ay + az * az), r = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
  const h = r - RE * (1 - FLAT * (p[2] / r) ** 2), [kd, kl] = (veh.shape || aero)(V / sound(h)), D = .5 * dens * V * V * veh.cd * kd * veh.area / veh.mass, L = D * veh.ld * kl;
  const x = ax / V, y = ay / V, z = az / V, ux = p[0] / r, uy = p[1] / r, uz = p[2] / r, s = ux * x + uy * y + uz * z;
  let nx = ux - s * x, ny = uy - s * y, nz = uz - s * z; const n = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9; nx /= n; ny /= n; nz /= n;
  const rx = y * nz - z * ny, ry = z * nx - x * nz, rz = x * ny - y * nx, c = Math.cos(bank) * L, q = Math.sin(bank) * L; // r: to the capsule's right
  out[0] = -D * x + c * nx + q * rx; out[1] = -D * y + c * ny + q * ry; out[2] = -D * z + c * nz + q * rz; out.V = V; out.D = D; out.L = L; out.h = h; return out;
}
function deriv(p, v, bank, veh, dens, wind, out) {
  force(p, v, bank, veh, dens, wind, out); gravity(p, g3);
  out[0] += g3[0] + 2 * OM * v[1]; out[1] += g3[1] - 2 * OM * v[0]; out[2] += g3[2]; return out;
}
const CALM = [0, 0, 0];

/* ---------- plasma: air in chemical balance behind the bow shock, from partition functions ---------- */
const kB = 1.380649e-23, hP = 6.62607015e-34, NA = 6.02214076e23, QE = 1.602176634e-19, AMU = 1.66053907e-27;
const SP = { // mass, energy of formation (eV per particle), rotation temp x symmetry, vibration temp, electronic levels [weight, eV]
  N2: { m: 28.0134, e: 0, rot: 2.88 * 2, vib: 3371, lv: [[1, 0], [3, 6.17], [6, 7.35]] }, O2: { m: 31.9988, e: 0, rot: 2.07 * 2, vib: 2256, lv: [[3, 0], [2, .98], [1, 1.63]] },
  NO: { m: 30.0061, e: .931, rot: 2.44, vib: 2719, lv: [[2, 0], [2, .015], [2, 5.45]] }, N: { m: 14.0067, e: 4.880, lv: [[4, 0], [10, 2.384], [6, 3.576], [12, 10.33]] },
  O: { m: 15.9994, e: 2.558, lv: [[5, 0], [3, .0196], [1, .0281], [5, 1.967], [1, 4.19]] }, NOp: { m: 30.0056, e: 10.196, rot: 2.84, vib: 3373, lv: [[1, 0]] },
  Np: { m: 14.0062, e: 19.414, lv: [[1, 0], [3, .006], [5, .016], [5, 1.899], [1, 4.05]] }, Op: { m: 15.9989, e: 16.176, lv: [[4, 0], [10, 3.33], [6, 5.02]] }, el: { m: 5.48579909e-4, e: 0, lv: [[2, 0]] },
};
function thermo(s, T) { // log of the partition function per volume (energies from formation zero), and enthalpy per particle in J
  const kT = kB * T; let q = 1.5 * Math.log(2 * Math.PI * s.m * AMU * kT / (hP * hP)), H = 2.5 * kT + s.e * QE, z = 0, ze = 0;
  if (s.rot) { q += Math.log(T / s.rot); H += kT; const x = s.vib / T; q -= Math.log(1 - Math.exp(-x)); H += kB * s.vib / (Math.exp(x) - 1); }
  for (const [g, e] of s.lv) { const b = g * Math.exp(-e * QE / kT); z += b; ze += b * e * QE; }
  return [q + Math.log(z) - s.e * QE / kT, H + ze / z];
}
/* Given temperature and mass density, share the atoms between species. Two unknowns (free N and O), charge balance inside. */
function equilibrium(T, rho) {
  const t = {}; for (const k in SP) t[k] = thermo(SP[k], T);
  const mAir = .79 * 28.0134 + .21 * 31.9988, n0 = rho / (mAir * AMU), aN = 2 * .79 * n0, aO = 2 * .21 * n0;
  const K = (a, b, c) => Math.exp(t[a][0] - t[b][0] - (c ? t[c][0] : 0)), kN2 = K("N2", "N", "N"), kO2 = K("O2", "O", "O"), kNO = K("NO", "N", "O"), kNOp = Math.exp(t.NOp[0] + t.el[0] - t.N[0] - t.O[0]), kNp = Math.exp(t.Np[0] + t.el[0] - t.N[0]), kOp = Math.exp(t.Op[0] + t.el[0] - t.O[0]);
  let N = aN / 2, O = aO / 2, e = 0;
  const quad = (a, b, c) => 2 * c / (b + Math.sqrt(b * b + 4 * a * c)); // positive root of a x² + b x = c, safe when a is tiny or huge
  for (let i = 0; i < 400; i++) {
    e = Math.sqrt(kNOp * N * O + kNp * N + kOp * O) || 1e-30;
    const N1 = quad(2 * kN2, 1 + kNO * O + (kNOp * O + kNp) / e, aN), O1 = quad(2 * kO2, 1 + kNO * N1 + (kNOp * N1 + kOp) / e, aO), d = Math.abs(N1 / N - 1) + Math.abs(O1 / O - 1);
    N = Math.sqrt(N * N1); O = Math.sqrt(O * O1); if (d < 1e-9) break;
  }
  const n = { N, O, N2: kN2 * N * N, O2: kO2 * O * O, NO: kNO * N * O, NOp: kNOp * N * O / e, Np: kNp * N / e, Op: kOp * O / e, el: e };
  let tot = 0, H = 0; for (const k in n) { tot += n[k]; H += n[k] * t[k][1]; }
  return { n, p: tot * kB * T, h: H / rho, e };
}
function shock(rho1, V, T1 = 220) { // mass, momentum and energy across a normal shock into balanced air
  const h1 = 3.5 * 287.053 * T1; let r = 10, T = 6000, q;
  for (let k = 0; k < 60; k++) {
    const want = h1 + .5 * V * V * (1 - 1 / (r * r)); let lo = 300, hi = 30000;
    for (let i = 0; i < 46; i++) { T = (lo + hi) / 2; q = equilibrium(T, rho1 * r); if (q.h < want) lo = T; else hi = T; }
    const p2 = rho1 * V * V * (1 - 1 / r) + rho1 * 287.053 * T1, r1 = clamp(r * p2 / q.p, 2, 30); if (Math.abs(r1 / r - 1) < 1e-5) break; r = Math.sqrt(r * r1);
  }
  return { T, ratio: r, ne: q.e, p: q.p, n: q.n };
}
/* Table of log10 electron density at the nose, by log density and speed. */
const GRID = { r0: -9.5, dr: .5, nr: 16, v0: 2000, dv: 500, nv: 20 }; let NE = null;
function plasma(rho, V) {
  if (V < 2000 || rho < 1e-10) return 0;
  if (!NE) { NE = []; for (let i = 0; i < GRID.nr; i++) for (let j = 0; j < GRID.nv; j++) NE.push(Math.log10(Math.max(1, shock(10 ** (GRID.r0 + i * GRID.dr), GRID.v0 + j * GRID.dv).ne))); }
  const x = clamp((Math.log10(rho) - GRID.r0) / GRID.dr, 0, GRID.nr - 1.001), y = clamp((V - GRID.v0) / GRID.dv, 0, GRID.nv - 1.001), i = x | 0, j = y | 0, a = x - i, b = y - j, q = (i, j) => NE[i * GRID.nv + j];
  return 10 ** ((q(i, j) * (1 - b) + q(i, j + 1) * b) * (1 - a) + (q(i + 1, j) * (1 - b) + q(i + 1, j + 1) * b) * a);
}
/* Antennas sit near the back, where only a small share of those electrons is left. WAKE and GROW are set so blackout starts and ends when
   Apollo 11's flight plan said it would, and are checked on other flights. In thick air electrons recombine faster, so the share falls as 1/density. */
const WAKE = .0014, GROW = .25, THICK = 1e-4, wake = (rho) => rho < THICK ? WAKE * (rho / 3e-7) ** GROW : WAKE * (THICK / 3e-7) ** GROW * THICK / rho;
const critical = (hz) => (hz / 8.978) ** 2;                    // electrons per m³ that stop a radio wave
const GPS = 1.57542e9, SBAND = 2.2875e9;

/* ---------- heating at the nose: Sutton-Graves for hot gas, Tauber-Sutton for the glow above 9 km/s ---------- */
const FV = [[9000, 1.5], [9250, 4.3], [9500, 9.7], [9750, 19.5], [10000, 35], [10250, 55], [10500, 81], [10750, 115], [11000, 151], [11500, 238], [12000, 359], [13000, 660]];
function heating(rho, V, nose) {
  const conv = 1.7415e-4 * Math.sqrt(rho / nose) * V ** 3; let rad = 0;
  if (V > 9000) { let i = 0; while (i < FV.length - 2 && V > FV[i + 1][0]) i++; const f = FV[i][1] + (FV[i + 1][1] - FV[i][1]) * (V - FV[i][0]) / (FV[i + 1][0] - FV[i][0]), a = Math.min(nose > 2 ? .5 : .6, 1.072e6 * V ** -1.88 * rho ** -.325); rad = 4.736e8 * nose ** a * rho ** 1.22 * f; }
  return [conv, rad];                                           // W/m²
}

/* ---------- entry states ---------- */
function entry(lat, lon, h, speed, gamma, azimuth) {            // speed, angle and heading as measured by someone not turning with the Earth
  const p = place(lat, lon, h), u = unit(p), e = unit([-p[1], p[0], 0]), n = cross(u, e), g = gamma * RAD, a = azimuth * RAD;
  const v = add(add(mul(u, speed * Math.sin(g)), mul(e, speed * Math.cos(g) * Math.sin(a))), mul(n, speed * Math.cos(g) * Math.cos(a)));
  return { p, v: [v[0] + OM * p[1], v[1] - OM * p[0], v[2]] };
}
/* the same kind of errors for a start given as a position and velocity: farther along, faster, steeper, turned */
function nudge(s, along, dv, da, dz) {
  if (!along && !dv && !da && !dz) return { p: s.p.slice(), v: s.v.slice() };
  const u = unit(s.p), vi = [s.v[0] - OM * s.p[1], s.v[1] + OM * s.p[0], s.v[2]], V = len(vi), c = unit(cross(u, vi)), f = cross(c, u), g = Math.asin(dot(vi, u) / V) + da * RAD, a = dz * RAD, r = len(s.p), t = along / r;
  const p = mul(add(mul(u, Math.cos(t)), mul(f, Math.sin(t))), r), u2 = unit(p), f2 = cross(c, u2), h = add(mul(f2, Math.cos(a)), mul(c, -Math.sin(a))), w = mul(add(mul(u2, Math.sin(g)), mul(h, Math.cos(g))), V + dv);
  return { p, v: [w[0] + OM * p[1], w[1] - OM * p[0], w[2]] };
}
const EI = 121920;                                              // 400,000 feet
function ahead(lat, lon, az, range) { const d = range / 6371000, a = lat * RAD, b = az * RAD, s = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b)); return [s / RAD, lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(s)) / RAD]; }

return { MU, RE, FLAT, OM, G0, RAD, EI, CAPSULE, GPS, SBAND, dot, len, cross, mul, add, sub, unit, clamp, rng, rhoStd, sound, scaleHeight, spread, surface, altitude, place, latlon, arc, gravity, aero, force, deriv, CALM, thermo, SP, equilibrium, shock, plasma, wake, critical, heating, entry, nudge, ahead };
});
