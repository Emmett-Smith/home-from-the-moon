/* One capsule, from first air to parachutes: a random real world, sensors, a 16-number Kalman filter, and two ways to steer. */
(function (root, make) { if (typeof module === "object") module.exports = make(require("./sim.js")); else root.Flight = make(root.Reentry); })(this, (R) => {
"use strict";
const { RAD, G0, OM, MU, dot, len, cross, mul, add, sub, unit, clamp } = R;
const DT = .1, CHUTE = 7300, energy = (p, v) => MU / len(p) - .5 * dot(v, v) - .5 * OM * OM * (p[0] * p[0] + p[1] * p[1]); // rises steadily as air slows the capsule

/* ---------- missions ---------- */
function mission(name) {
  const M = { moon: { lat: -4, lon: 172, az: 50.2, speed: 11032, angle: -6.48, range: 2450e3 }, skip: { lat: -20, lon: 150, az: 55, speed: 11032, angle: -6.0, range: 5600e3 }, station: { lat: 12, lon: 178, az: 60, speed: 7850, angle: -1.75, range: 2650e3 } }[name];
  return { ...M, name, target: R.ahead(M.lat, M.lon, M.az, M.range) };
}

/* ---------- the real air on one day: density and wind the computer is not told ---------- */
function weather(r, dens = 1) {
  const bias = .6 * r.n(), W = [[7e3, 3e5, .25], [15e3, 7e5, .4], [32e3, 1.5e6, .5], [70e3, 3e6, .6]].map(([a, b, s]) => [2 * Math.PI / a, 2 * Math.PI / b, s * r.n(), 2 * Math.PI * r.u()]);
  const H = [0, 5e3, 12e3, 20e3, 40e3, 60e3, 80e3, 100e3, 130e3], S = [5, 8, 15, 8, 15, 25, 30, 40, 40], E = S.map((s) => s * r.n()), N = S.map((s) => .6 * s * r.n());
  return {
    rho(h, s) { let x = bias; for (const [a, b, k, f] of W) x += k * Math.sin(a * h + b * s + f); return R.rhoStd(h) * dens * Math.max(.3, 1 + R.spread(h) * x); },
    wind(h, p, out) { let i = 0; while (i < H.length - 2 && h > H[i + 1]) i++; const f = clamp((h - H[i]) / (H[i + 1] - H[i]), 0, 1), e = E[i] + (E[i + 1] - E[i]) * f, n = N[i] + (N[i + 1] - N[i]) * f, c = Math.hypot(p[0], p[1]), r = len(p), ex = -p[1] / c, ey = p[0] / c, sz = p[2] / r, cx = p[0] / r, cy = p[1] / r; out[0] = ex * e - ey * sz * n; out[1] = ey * e + ex * sz * n; out[2] = (cx * ey - cy * ex) * n; return out; },
  };
}

/* ---------- predictor: fly the standard air (scaled by what the capsule has felt) to parachute height ---------- */
const k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0], q = [0, 0, 0], w = [0, 0, 0];
function predict(p0, v0, bankOf, veh, kD, path) {
  const p = p0.slice(), v = v0.slice(), V = { ...veh, cd: veh.cd * kD }; let peak = 0, t = 0, h = R.altitude(p);
  for (let i = 0; i < 1500; i++) {
    const s = bankOf(energy(p, v), v);
    R.deriv(p, v, s, V, R.rhoStd(h), R.CALM, k1);
    if (k1.D > peak) peak = k1.D; if (path) path.push([t, ...p, ...v, s, k1.D, k1.L]);
    const dt = k1.D < .02 ? 8 : k1.D < 1 ? 4 : k1.V < 900 ? 1.5 : 2.5;
    for (let j = 0; j < 3; j++) { q[j] = p[j] + v[j] * dt / 2; w[j] = v[j] + k1[j] * dt / 2; } R.deriv(q, w, s, V, R.rhoStd(R.altitude(q)), R.CALM, k2);
    for (let j = 0; j < 3; j++) { q[j] = p[j] + (v[j] + k1[j] * dt / 2) * dt / 2; w[j] = v[j] + k2[j] * dt / 2; } R.deriv(q, w, s, V, R.rhoStd(R.altitude(q)), R.CALM, k3);
    for (let j = 0; j < 3; j++) { q[j] = p[j] + (v[j] + k2[j] * dt / 2) * dt; w[j] = v[j] + k3[j] * dt; } R.deriv(q, w, s, V, R.rhoStd(R.altitude(q)), R.CALM, k4);
    const old = h, was = p.slice();
    for (let j = 0; j < 3; j++) { p[j] += dt * (v[j] + dt * (k1[j] + k2[j] + k3[j]) / 6); v[j] += dt * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6; }
    t += dt; h = R.altitude(p);
    if (h < CHUTE) { const f = (old - CHUTE) / (old - h); for (let j = 0; j < 3; j++) p[j] = was[j] + (p[j] - was[j]) * f; return { p, t, peak, down: true }; }
    if (h > 400e3 || t > 5000) return { p, t, peak, down: false };
  }
  return { p, t, peak, down: false };
}
/* where a point lies relative to the line from here to the target: along it, and to the right of it (m) */
function split(from, target, x) {
  const u = unit(from), n = unit(cross(u, target)), e = cross(n, u), y = unit(x);
  let a = Math.atan2(dot(y, e), dot(y, u)); if (a < -.5) a += 2 * Math.PI; return [a * 6371000, -Math.asin(clamp(dot(y, n), -1, 1)) * 6371000];
}

/* last leg, shared by both: find where the capsule would come down with no lift, then point the lift from there to the target */
function lastLeg(p, v, target, veh, kD) {
  const b = predict(p, v, () => 0, { ...veh, ld: 0 }, kD).p, gap = sub(target, b), u = unit(p), x = unit(v), ahead = unit(sub(x, mul(u, dot(x, u)))), right = cross(x, ahead), r = unit(sub(right, mul(u, dot(right, u))));
  return [Math.atan2(dot(gap, r), dot(gap, ahead)), Math.hypot(dot(gap, r), dot(gap, ahead))];
}
const SLOW = 700;

/* ---------- guidance 1: predict the landing, correct the bank, once a second ---------- */
const END = 70 * RAD, WAIT = 105 * RAD;
class Predictor {
  constructor(m, veh) { this.t = R.place(...m.target, CHUTE); this.veh = veh; this.s0 = 60 * RAD; this.sign = 1; this.flips = 0; }
  /* lift straight up through the first drag peak, to soften it; after that the bank slides evenly from s0 to 70 degrees */
  profile(e0, s0, sign) { const e1 = this.eEnd, sw = this.eUp ?? -1e99; e0 = Math.max(e0, sw); return (e) => e < sw ? 0 : sign * (s0 + ((this.veh.end ?? END) - s0) * clamp((e - e0) / (e1 - e0), 0, 1)); }
  open(p, v, kD) {                                               // the energy at which a lift-up entry passes its first peak
    const path = []; predict(p, v, () => 0, this.veh, kD, path); let i = 1; while (i < path.length - 1 && !(path[i][8] > 5 && path[i + 1][8] < path[i][8])) i++;
    const r = path[i]; this.eUp = energy([r[1], r[2], r[3]], [r[4], r[5], r[6]]); return path[i][8];
  }
  miss(p, v, s0, sign, kD) { const r = predict(p, v, this.profile(energy(p, v), s0, sign), this.veh, kD), [a, c] = split(p, this.t, r.p), go = split(p, this.t, this.t)[0]; return { along: r.down ? a - go : 9e6, side: c, r }; }
  command(p, v, kD) {
    const u = unit(this.t); this.eEnd = MU / len(this.t) - .5 * 200 ** 2 - .5 * OM * OM * (this.t[0] ** 2 + this.t[1] ** 2); void u;
    if (this.eUp === undefined && len(v) < 9000) this.eUp = -1e99; // from orbit the first peak is mild
    if (this.eUp === undefined) { this.open(p, v, kD); } // then, until that peak, keep checking that waiting still leaves room to steer; if not, start turning now
    if (energy(p, v) < this.eUp && this.miss(p, v, this.veh.wait ?? WAIT, 1, kD).along > 0) this.eUp = -1e99;
    if (energy(p, v) > this.eUp) this.eUp = -1e99;
    let a = this.s0, fa = this.miss(p, v, a, this.sign, kD).along, b = clamp(a + (fa > 0 ? .06 : -.06), 0, Math.PI), lo = 0, hi = Math.PI, flo = 1e9, fhi = -1e9, best = [Math.abs(fa), a];
    const note = (s, f) => { if (f > 0 && s > lo) { lo = s; flo = f; } if (f <= 0 && s < hi) { hi = s; fhi = f; } if (Math.abs(f) < best[0]) best = [Math.abs(f), s]; };
    note(a, fa);
    for (let i = 0; i < 14 && best[0] > 150; i++) {              // longer range needs less bank, so keep a bracket and close it
      const fb = this.miss(p, v, b, this.sign, kD).along; note(b, fb);
      let s = Math.abs(fb - fa) > 1 ? b - fb * (b - a) / (fb - fa) : (lo + hi) / 2; a = b; fa = fb;
      if (!(s > lo && s < hi) || i > 6) s = (lo + hi) / 2; if (hi - lo < 2e-4) break; b = s;
    }
    this.s0 = best[1]; this.error = best[0];
    const V = len(v), keep = this.miss(p, v, this.s0, this.sign, kD), turn = this.miss(p, v, this.s0, -this.sign, kD); // side to side: roll over when the other side alone would nearly do it
    this.keep = keep;
    const wait = 1.3 + 1.7 * clamp((V - 1200) / 2500, 0, 1); // fewer second chances as speed runs out
    if (keep.side * this.sign > 0 && Math.abs(turn.side) * wait < Math.abs(keep.side)) { this.sign = -this.sign; this.flips++; }
    return energy(p, v) < this.eUp ? 0 : this.sign * this.s0;
  }
}

/* ---------- guidance 2: stay near one path worked out before the flight (Apollo's final phase, also used on Mars) ---------- */
function reference(m, veh) {                                     // the planned path, and how much farther it lands for a small change in height rate, drag or lift
  const s = m.start || R.entry(m.lat, m.lon, R.EI, m.speed, m.angle, m.az), P = new Predictor(m, veh), path = []; P.command(s.p, s.v, 1);
  const plan = P.profile(energy(s.p, s.v), P.s0, 1); predict(s.p, s.v, plan, veh, 1, path);
  const end = (p, v, extra) => { const r = predict(p, v, (e) => { const c = clamp(Math.cos(plan(e)) + extra, -1, 1); return Math.acos(c); }, veh, 1); return r.down ? r.p : null; };
  const rows = [];
  for (let i = 0; i < path.length; i += 2) {
    const [, px, py, pz, vx, vy, vz, bank, D] = path[i], p = [px, py, pz], v = [vx, vy, vz]; if (D < .5 || len(v) < 260) continue;
    const u = unit(p), hs = R.scaleHeight(R.altitude(p)), base = end(p, v, 0); if (!base) continue; const go = R.arc(p, base), far = (x) => x ? R.arc(p, x) - go : NaN;
    const hdot = dot(u, v), dv = 4, V = len(v), up = mul(add(v, mul(u, dv)), V / len(add(v, mul(u, dv))));
    const rh = far(end(p, up, 0)) / dv, dz = 150, p2 = add(p, mul(u, dz)), V2 = Math.sqrt(V * V - 2 * dz * MU / dot(p, p)), rd = far(end(p2, mul(v, V2 / V), 0)) / (D * (Math.exp(-dz / hs) - 1)), ru = far(end(p, v, .03)) / .03;
    if (isFinite(rh + rd + ru)) rows.push({ e: energy(p, v), hdot, D, go, rh, rd, ru, c: Math.cos(plan(energy(p, v))) });
  }
  return rows;
}
class Follower {
  constructor(m, veh, rows) { this.t = R.place(...m.target, CHUTE); this.rows = rows || reference(m, veh); this.sign = 1; this.flips = 0; this.s0 = Math.acos(this.rows[0].c); this.i = 0; }
  command(p, v, kD, D) {
    const e = energy(p, v), Q = this.rows, V = len(v); if (e < Q[0].e) return this.sign * this.s0;
    while (this.i < Q.length - 2 && e > Q[this.i + 1].e) this.i++; const a = Q[this.i], b = Q[this.i + 1], f = clamp((e - a.e) / (b.e - a.e), 0, 1), g = (k) => a[k] + (b[k] - a[k]) * f;
    const [go, side] = [R.arc(p, this.t), 0]; void side;
    const lands = g("go") + g("rh") * (dot(unit(p), v) - g("hdot")) + g("rd") * (D - g("D")), c = g("c") + 4 * (go - lands) / Math.max(2e4, g("ru")); this.error = Math.abs(go - lands);
    this.s0 = Math.acos(clamp(c, -1, 1)); this.s0 = clamp(this.s0, 15 * RAD, 165 * RAD);
    const n = unit(cross(unit(p), v)), off = Math.asin(clamp(dot(unit(this.t), n), -1, 1)) * 6371000, band = 1500 + 32000 * (V / 7800) ** 2; // + : target is to the left
    if (Math.abs(off) > band && off * this.sign > 0) { this.sign = -this.sign; this.flips++; }
    return this.sign * this.s0;
  }
}

/* ---------- Kalman filter: errors in position, speed, platform tilt, gyro drift, accelerometer bias, and how wrong the air model is ---------- */
const NX = 16;
class Filter {
  constructor(imu) { this.P = new Float64Array(NX * NX); const s = [150, 150, 150, .3, .3, .3, imu.tilt, imu.tilt, imu.tilt, imu.gyro, imu.gyro, imu.gyro, imu.acc, imu.acc, imu.acc, .15]; s.forEach((x, i) => { this.P[i * NX + i] = x * x; }); this.x = new Float64Array(NX); this.imu = imu; }
  grow(dt, f, C, p, h) {                                         // one second of drift, using the average measured push f
    const F = new Float64Array(NX * NX), r = len(p), u = unit(p), k = MU / r ** 3; for (let i = 0; i < NX; i++) F[i * NX + i] = 1;
    for (let i = 0; i < 3; i++) { F[i * NX + 3 + i] = dt; for (let j = 0; j < 3; j++) { F[(3 + i) * NX + j] = k * (3 * u[i] * u[j] - (i === j)) * dt; F[(3 + i) * NX + 12 + j] = C[j][i] * dt; F[(6 + i) * NX + 9 + j] = C[j][i] * dt; } }
    const S = [[0, f[2], -f[1]], [-f[2], 0, f[0]], [f[1], -f[0], 0]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) F[(3 + i) * NX + 6 + j] = S[i][j] * dt; // tilt x f
    F[3 * NX + 4] += 2 * OM * dt; F[4 * NX + 3] -= 2 * OM * dt; const keep = Math.exp(-dt / 60); F[15 * NX + 15] = keep;
    const A = new Float64Array(NX * NX), P = this.P; for (let i = 0; i < NX; i++) for (let l = 0; l < NX; l++) { const a = F[i * NX + l]; if (a) for (let j = 0; j < NX; j++) A[i * NX + j] += a * P[l * NX + j]; }
    P.fill(0); for (let i = 0; i < NX; i++) for (let l = 0; l < NX; l++) { const a = F[i * NX + l]; if (a) for (let j = 0; j < NX; j++) P[j * NX + i] += A[j * NX + l] * a; }
    const sp = R.spread(h) * 1.1 + .03, im = this.imu, Q = [.3, (im.accNoise ** 2 + (5e-4 * len(f)) ** 2) * dt, im.gyroNoise ** 2 * dt, 0, 0]; for (let b = 0; b < 5; b++) for (let i = 0; i < 3; i++) P[(b * 3 + i) * (NX + 1)] += Q[b]; P[15 * NX + 15] += sp * sp * (1 - keep * keep);
    this.x[15] *= keep;
  }
  update(H, z, s) {                                              // one number at a time; H is a list of [state, weight]
    const P = this.P, K = new Float64Array(NX); let S = s * s, y = z; for (const [i, a] of H) y -= a * this.x[i]; for (let r = 0; r < NX; r++) for (const [i, a] of H) K[r] += P[r * NX + i] * a; for (const [i, a] of H) S += a * K[i];
    for (let r = 0; r < NX; r++) { this.x[r] += K[r] * y / S; for (let c = 0; c < NX; c++) A1[r * NX + c] = P[r * NX + c] - K[r] * K[c] / S; } P.set(A1); return y * y / S;
  }
  get spread() { return Math.sqrt(this.P[0] + this.P[NX + 1] + this.P[2 * NX + 2]); }
}
const A1 = new Float64Array(NX * NX);
const IMU = { good: { tilt: 3e-4, gyro: 2.4e-7, acc: 1e-3, accNoise: 5e-4, gyroNoise: 1e-6 }, cheap: { tilt: 2e-3, gyro: 5e-6, acc: 1e-2, accNoise: 3e-3, gyroNoise: 2e-5 } };

/* ---------- the flight ---------- */
class Flight {
  constructor(o = {}) {
    this.o = o = { seed: 1, mission: "moon", guide: "predict", nav: "filter", imu: "good", dens: 1, dAngle: 0, spread: 1, faults: {}, ...o };
    const m = this.m = typeof o.mission === "string" ? mission(o.mission) : o.mission, r = this.r = R.rng(o.seed), k = o.spread, air = R.rng(o.seed + 5e6), sen = this.sen = R.rng(o.seed + 9e6);
    this.plan = { ...R.CAPSULE, ...m.veh }; const j = [1 + .03 * r.n() * k, 1 + .05 * r.n() * k, 1 + .005 * r.n() * k];
    this.veh = { ...this.plan, cd: this.plan.cd * j[0], ld: this.plan.ld * j[1] * (o.lift ?? 1), mass: this.plan.mass * j[2] };
    const d = [r.n(), r.n(), r.n(), r.n(), r.n()].map((x) => x * k), at = R.ahead(m.lat, m.lon, m.az, 3000 * d[0]), s = m.start ? R.nudge(m.start, 3000 * d[0], 4 * d[1], .05 * d[2] + o.dAngle, .03 * d[3]) : R.entry(at[0], at[1], R.EI, m.speed + 4 * d[1], m.angle + .05 * d[2] + o.dAngle, m.az + .03 * d[3]);
    this.p = s.p; this.v = s.v; this.p0 = s.p.slice(); this.w = k ? weather(air, o.dens) : { rho: (h) => R.rhoStd(h) * o.dens, wind: (h, p, x) => { x[0] = x[1] = x[2] = 0; return x; } };
    this.target = R.place(...m.target, CHUTE);
    const imu = this.imu = IMU[o.imu], three = (s) => [sen.n() * s, sen.n() * s, sen.n() * s];
    this.tilt = three(imu.tilt); this.bg = three(imu.gyro); this.ba = three(imu.acc);
    this.np = add(this.p, three(120)); this.nv = add(this.v, three(.25)); this.f = new Filter(imu); this.fsum = [0, 0, 0]; this.kD = 1; this.kL = 1; this.felt = this.plan;
    if (o.nav === "truth") { this.np = this.p.slice(); this.nv = this.v.slice(); }
    this.g = o.guide === "follow" ? new Follower(m, this.plan, o.rows) : new Predictor(m, this.plan);
    this.bank = 0; this.rate = 0; this.want = 0; this.t = 0; this.n = 0; this.peak = 0; this.load = 0; this.hot = 0; this.dark = null; this.lit = null; this.dist = 0; this.state = "entry"; this.log = []; this.force = [0, 0, 0]; this.wnd = [0, 0, 0]; this.nees = [];
    this.sense(0);
  }
  sense() {                                                      // everything a passenger or a radio would notice right now
    const h = R.altitude(this.p), rho = this.rho = this.w.rho(h, this.dist); this.w.wind(h, this.p, this.wnd); R.force(this.p, this.v, this.bank, this.veh, rho, this.wnd, this.force);
    this.h = h; this.V = this.force.V; this.gee = Math.hypot(this.force.D, this.force.L) / G0; const [c, q] = R.heating(rho, this.V, this.veh.nose); this.conv = c; this.rad = q; this.ne = R.plasma(rho, this.V) * R.wake(rho); this.radio = this.ne < R.critical(R.GPS); this.gps = this.radio && !this.o.faults.gps;
  }
  step() {
    const p = this.p, v = this.v, c = this.o.nav === "truth", s0 = this.bank;
    /* roll: thrusters turn the capsule with limited speed and push */
    if (this.o.faults.stuck) { this.rate = 0; } else { let e = this.want - this.bank; e -= 2 * Math.PI * Math.round(e / (2 * Math.PI)); const top = 15 * RAD, acc = 5 * RAD, go = Math.sign(e) * Math.min(top, Math.sqrt(2 * acc * .8 * Math.abs(e)), Math.abs(e) * 1.5); this.rate += clamp(go - this.rate, -acc * DT, acc * DT); this.bank += this.rate * DT; }
    /* truth: fourth-order steps */
    const st = [0, .5, .5, 1], K = [k1, k2, k3, k4], P = [], V = []; const s = (s0 + this.bank) / 2;
    for (let i = 0; i < 4; i++) { const a = st[i] * DT, kv = i ? K[i - 1] : null, pp = i ? add(p, mul(V[i - 1], a)) : p, vv = i ? add(v, mul(kv, a)) : v; P.push(pp); V.push(vv); const h = R.altitude(pp); R.deriv(pp, vv, s, this.veh, this.w.rho(h, this.dist), this.wnd, K[i]); }
    const np = [0, 0, 0], nv = [0, 0, 0]; for (let j = 0; j < 3; j++) { np[j] = p[j] + DT * (V[0][j] + 2 * V[1][j] + 2 * V[2][j] + V[3][j]) / 6; nv[j] = v[j] + DT * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6; }
    const mid = mul(add(p, np), .5), vm = mul(add(v, nv), .5), g = R.gravity(mid, [0, 0, 0]), f = [(nv[0] - v[0]) / DT - g[0] - 2 * OM * vm[1], (nv[1] - v[1]) / DT - g[1] + 2 * OM * vm[0], (nv[2] - v[2]) / DT - g[2]];
    this.dist += R.arc(p, np); this.p = np; this.v = nv; this.t += DT; this.n++;
    this.sense(); this.peak = Math.max(this.peak, this.gee); this.load += (this.conv + this.rad) * DT; this.hot = Math.max(this.hot, this.conv + this.rad);
    if (!this.radio && this.dark === null) this.dark = this.t; if (!this.radio) this.lit = this.t;
    if (c) { this.np = np.slice(); this.nv = nv.slice(); this.fm = f; } else this.dead(f);
    if (this.n % 10 === 0) this.second(); if (this.o.divert && this.n === 600) this.retarget(...R.ahead(this.m.lat, this.m.lon, this.m.az, this.m.range + this.o.divert));
    if (this.h < CHUTE) { this.state = "chute"; this.miss = R.arc(this.p, this.target); [this.along, this.side] = split(this.p0, this.target, this.p); this.along -= split(this.p0, this.target, this.target)[0]; }
    if (this.h > 350e3 || this.t > 6000) { this.state = "lost"; this.miss = 1e7; }
  }
  axes(p, v, bank) { const x = unit(v), u = unit(p), n = unit(sub(u, mul(x, dot(u, x)))), r = cross(x, n), z = add(mul(n, Math.cos(bank)), mul(r, Math.sin(bank))); return [x, cross(z, x), z]; }
  dead(f) {                                                      // dead reckoning from the motion sensor alone
    const C = this.axes(this.p, this.v, this.bank), s = this.sen, im = this.imu, sq = Math.sqrt(1 / DT), toE = (b) => [C[0][0] * b[0] + C[1][0] * b[1] + C[2][0] * b[2], C[0][1] * b[0] + C[1][1] * b[1] + C[2][1] * b[2], C[0][2] * b[0] + C[1][2] * b[1] + C[2][2] * b[2]];
    const noise = (a, k) => [a[0] + s.n() * k * sq, a[1] + s.n() * k * sq, a[2] + s.n() * k * sq]; this.tilt = add(this.tilt, mul(toE(noise(this.bg, im.gyroNoise)), DT));
    const m = add(add(f, cross(this.tilt, f)), toE(noise(this.ba, im.accNoise))), g = R.gravity(this.np, [0, 0, 0]), v = this.nv, a = [m[0] + g[0] + 2 * OM * v[1], m[1] + g[1] - 2 * OM * v[0], m[2] + g[2]];
    this.np = add(this.np, mul(add(v, mul(a, DT / 2)), DT)); this.nv = add(v, mul(a, DT)); this.fm = m; this.fsum = add(this.fsum, mul(m, DT));
  }
  second() {                                                     // once a second: correct the estimate, then steer
    const F = this.f, o = this.o;
    if (o.nav !== "truth") {
      const h = R.altitude(this.np), C = this.axes(this.np, this.nv, this.bank); F.grow(1, this.fsum, C, this.np, h); this.fsum = [0, 0, 0];
      if (o.nav === "filter") {
        if (this.gps) for (let i = 0; i < 3; i++) { F.update([[i, 1]], this.np[i] - (this.p[i] + 5 * this.sen.n()), 5); F.update([[3 + i, 1]], this.nv[i] - (this.v[i] + .1 * this.sen.n()), .1); }
        const V = len(this.nv), D = -dot(this.fm, unit(this.nv)); // the air as an altimeter: thicker than expected means lower than thought, or a denser day
        if (V > 2500 && D > .5) { const model = Math.log(.5 * R.rhoStd(h) * V * V * this.plan.cd * this.plan.area / this.plan.mass), u = unit(this.np), H = R.scaleHeight(h); F.update([[0, u[0] / H], [1, u[1] / H], [2, u[2] / H], [15, 1]], Math.log(D) - model, .04); }
        const x = F.x;
        this.np = sub(this.np, [x[0], x[1], x[2]]); this.nv = sub(this.nv, [x[3], x[4], x[5]]); const t = [x[6], x[7], x[8]]; this.tilt = sub(this.tilt, t); this.bg = sub(this.bg, [x[9], x[10], x[11]]); this.ba = sub(this.ba, [x[12], x[13], x[14]]); for (let i = 0; i < 15; i++) x[i] = 0;
        if (this.n % 50 === 0 && h < 1.1e5) this.nees.push([neesOf(F, sub(this.np, this.p)), this.gps]);
      }
    }
    const h = R.altitude(this.np), V = len(this.nv), D = -dot(this.fm, unit(this.nv)), [cd] = (this.plan.shape || R.aero)(V / R.sound(h)), model = .5 * R.rhoStd(h) * V * V * this.plan.cd * cd * this.plan.area / this.plan.mass; this.Dm = D;
    if (D > .5) this.kD += (clamp(D / model, .4, 2.2) - this.kD) * .15;
    if (D > 5 && V > 1800) { const L = len(add(this.fm, mul(unit(this.nv), D))); this.kL += (clamp(L / D / this.plan.ld, .5, 1.5) - this.kL) * .05; this.g.veh = this.felt = { ...this.plan, ld: this.plan.ld * this.kL }; }
    if (o.guide === "hand") this.want = o.hand ?? 0; else if (o.guide === "plan") { if (this.want0 === undefined) { this.g.command(this.np, this.nv, 1); this.e0 = energy(this.np, this.nv); this.want0 = this.g.profile(this.e0, this.g.s0, 1); } this.want = this.want0(energy(this.np, this.nv)); }
    else { if (V > SLOW) this.want = this.g.command(this.np, this.nv, this.kD, D); else [this.want, this.g.error] = lastLeg(this.np, this.nv, this.g.t, this.felt, this.kD); if (o.limit !== 0) { const max = o.limit ?? 8, rise = (this.gee - (this.was ?? 0)); if (this.gee > 2 && this.gee + rise * 6 > max) this.want = this.g.sign * 0; } }
    this.was = this.gee; const err = len(sub(this.np, this.p));
    this.log.push({ t: this.t, h: this.h, V: this.V, g: this.gee, q: this.conv + this.rad, bank: this.bank, want: this.want, ne: this.ne, rho: this.rho, gps: this.gps, err, sig: F.spread, kD: this.kD, p: this.p.slice() });
  }
  retarget(lat, lon) { this.target = R.place(lat, lon, CHUTE); this.g.t = this.target; }
  fly() { while (this.state === "entry") this.step(); return this; }
  footprint(n = 28) {                                            // every place still in reach, from the estimate the capsule has
    const out = []; for (let i = 0; i < n; i++) { const b = -Math.PI + 2 * Math.PI * i / n, r = predict(this.np, this.nv, () => b, this.felt, this.kD); if (r.down) out.push(r.p); } return out;
  }
}
function neesOf(F, e) { const P = F.P, N = NX, a = P[0], b = P[1], c = P[2], d = P[N + 1], f = P[N + 2], g = P[2 * N + 2], A = d * g - f * f, B = c * f - b * g, C = b * f - c * d, D = a * A + b * B + c * C; return (e[0] * (A * e[0] + B * e[1] + C * e[2]) + e[1] * (B * e[0] + (a * g - c * c) * e[1] + (b * c - a * f) * e[2]) + e[2] * (C * e[0] + (b * c - a * f) * e[1] + (a * d - b * b) * e[2])) / D; }
return { Flight, Predictor, Follower, reference, predict, split, mission, weather, energy, Filter, IMU, CHUTE, DT };
});
