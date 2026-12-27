/* The heat shield, seen as a line from the hot surface to the glue: heat soaking in, resin turning to char and gas, gas pushing its way out.
   Properties of Apollo Avcoat from NASA CR-1980 (1972), Appendix A and section 3.2. SI units inside. */
(function (root, make) { if (typeof module === "object") module.exports = make(); else root.ShieldLib = make(); })(this, () => {
"use strict";
const RK = 5 / 9, BTU = 1055.06, LB = .45359237, FT = .3048, SIG = 5.670374e-8, RU = 8.314463, CP = BTU / LB / RK, KK = BTU / FT / RK, FLUX = BTU / FT / FT, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const table = (rows, s) => { const N = 400, T = new Float64Array(N + 1); for (let i = 0; i <= N; i++) { const x = i * 10 / RK; let k = 0; while (k < rows.length - 2 && x > rows[k + 1][0]) k++; const [a, b] = [rows[k], rows[k + 1]]; T[i] = s * (a[1] + (b[1] - a[1]) * clamp((x - a[0]) / (b[0] - a[0]), 0, 1)); } return (t) => { const x = clamp(t / 10, 0, N - 1e-6), i = x | 0; return T[i] + (T[i + 1] - T[i]) * (x - i); }; };
const cpV = table([[560, .329], [660, .364], [760, .397], [860, .406], [960, .418], [1060, .424], [1160, .425]], CP), cpC = table([[720, .25], [1080, .3], [1440, .348], [1800, .397], [2160, .445], [2520, .494], [2574, .5], [5000, .5]], CP);
const kV = table([[500, 1.4e-5], [600, 1.4e-5], [723, 1.46e-5], [973, 1.68e-5], [1070, 1.71e-5], [1135, 1.59e-5], [1244, 1.42e-5], [1250, 1.31e-5], [1400, 1.31e-5]], KK), kC = table([[540, 3.88e-5], [1660, 3.88e-5], [1860, 6.1e-5], [2060, 8.33e-5], [2460, 11.7e-5], [3060, 16.7e-5], [3460, 19.5e-5], [5460, 20e-5]], KK);
const cpG = table([[850, 1], [1200, 1.35], [1600, 1.65], [2000, 1.75], [2500, 1.55], [3000, 1.25], [3500, 1.2], [4000, 1.5], [4500, 2.5], [5000, 5], [5400, 6.1], [7000, 6.1]], CP), burn = table([[1800, 4110], [2700, 4266], [3600, 4450], [4500, 4800], [5400, 5800], [6300, 8000]], BTU / LB);
const MAT = { rv: 31 * LB / FT ** 3, rc: 18 * LB / FT ** 3, A: 2.15e5, B: 19600 * RK, hp: 225 * BTU / LB, eps: .8, carbon: .5, phiV: .15, phiC: .6, M: .02, kv: 1e-15, kc: 1e-13 };
const hot = (T) => 1005 * T + 60 * Math.max(0, T - 900);       // air at the wall, J/kg
class Shield {
  constructor(o = {}) {
    this.m = { ...MAT, ...o.mat }; this.L = o.thick ?? .0406; this.dx = o.dx ?? 2.5e-4; const n = this.n = Math.round(this.L / this.dx);
    this.T = new Float64Array(n).fill(o.T0 ?? 294.4); this.r = new Float64Array(n).fill(this.m.rv); this.p = new Float64Array(n).fill(o.p0 ?? 10); this.w = new Float64Array(n); this.g = new Float64Array(n + 1); this.top = 0; this.cut = 0; this.Ts = this.T[0]; this.t = 0; this.hottest = new Float64Array(n).fill(this.T[0]); this.gas = 0; this.lost = 0; this.speed = new Float64Array(n); this.when = new Float64Array(n).fill(-1);
    this.a = new Float64Array(n); this.b = new Float64Array(n); this.c = new Float64Array(n); this.d = new Float64Array(n);
  }
  get recession() { return this.top * this.dx + this.cut; }
  size(i) { return i === this.top ? this.dx - this.cut : this.dx; }
  char(i) { return (this.m.rv - this.r[i]) / (this.m.rv - this.m.rc); }
  k(i) { const f = this.char(i), T = this.T[i]; return kV(T) * (1 - f) + kC(T) * f; }
  solve(s) { const { a, b, c, d, n } = this; for (let i = s + 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; } d[n - 1] /= b[n - 1]; for (let i = n - 2; i >= s; i--) d[i] = (d[i] - c[i] * d[i + 1]) / b[i]; return d; }
  /* q: convective heating of a cold wall, rad: glow of the hot gas (W/m²), he: energy of the air (J/kg), ps: surface pressure (Pa), rate: fixed surface loss (m/s) if known */
  step(dt, { q, rad = 0, he, ps, rate, oxygen = .232 }) {
    const m = this.m, n = this.n, { T, r, w, g, a, b, c, d } = this;
    /* 1. resin breaks down */
    let s = this.top; g[n] = 0;
    for (let i = n - 1; i >= s; i--) { const left = r[i] - m.rc, k = m.A * Math.exp(-m.B / T[i]), lose = left * (1 - Math.exp(-k * dt)); w[i] = lose / dt; r[i] -= lose; g[i] = g[i + 1] + w[i] * this.size(i); }
    /* 2. what the surface loses: carbon burning, limited by how fast oxygen arrives and by reaction speed */
    const ch = q / Math.max(he, 1e5), mg = g[s]; let mc = this.mc || 0, open = 1;
    if (rate === undefined) for (let i = 0; i < 4; i++) { const B = (mg + .5 * mc) / Math.max(ch, 1e-9); open = clamp(1 - .724 * B + .13 * B * B, .1, 1); if (B > 2.78) open = .1; const max = 1.5 * oxygen * ch * open * 1.2, K = 6.73e8 * Math.exp(-39875 * RK / this.Ts) * LB / FT ** 2 * Math.sqrt(oxygen * Math.max(ps, 0) / 101325); mc = max > 0 ? K * K / (2 * max) * (Math.sqrt(1 + 4 * (max / K) ** 2) - 1) : 0; if (!(mc >= 0)) mc = 0; if (mc > max) mc = max; }
    else { mc = rate * r[s]; const B = (mg + .5 * mc) / Math.max(ch, 1e-9); open = B > 2.78 ? .1 : clamp(1 - .724 * B + .13 * B * B, .1, 1); }
    this.mc = mc; this.open = open;
    /* 3. heat: implicit, surface balance linearised around the last surface temperature */
    let qs = 0, slope = 0; const Ts = this.Ts, ks = this.k(s), half = ks / (this.size(s) / 2);
    const inn = q * open * (1 - hot(Ts) / he) + m.eps * rad + mc * m.carbon * burn(Ts) * (oxygen > 0 ? 1 : 0) - m.eps * SIG * (Ts ** 4 - 250 ** 4), dinn = -q * open * 1065 / he - 4 * m.eps * SIG * Ts ** 3;
    qs = (inn - dinn * Ts) * half / (half - dinn); slope = half * -dinn / (half - dinn);              // heat into the first cell = qs - slope * T0
    for (let i = s; i < n; i++) {
      const h = this.size(i), f = this.char(i), C = (r[i] * (cpV(T[i]) * (1 - f) + cpC(T[i]) * f)) * h / dt, up = i > s ? 1 / (.5 * this.size(i - 1) / this.k(i - 1) + .5 * h / this.k(i)) : 0, dn = i < n - 1 ? 1 / (.5 * h / this.k(i) + .5 * this.size(i + 1) / this.k(i + 1)) : 0, G = g[i + 1] * cpG(T[i]);
      a[i] = -up; c[i] = -dn - G; b[i] = C + up + dn + G + (i === s ? slope : 0); d[i] = C * T[i] - w[i] * h * m.hp + (i === s ? qs : 0); if (i === n - 1) { b[i] -= G; c[i] = 0; }
    }
    this.solve(s); for (let i = s; i < n; i++) { if (w[i] > 0) this.speed[i] += (d[i] - T[i]) / dt * w[i] * dt / (m.rv - m.rc); if (this.when[i] < 0 && this.char(i) > .5) this.when[i] = this.t; T[i] = clamp(d[i], 100, 4000); if (T[i] > this.hottest[i]) this.hottest[i] = T[i]; }
    this.Ts = clamp((inn - dinn * Ts + half * T[s]) / (half - dinn), 150, 4200); this.qin = half * (this.Ts - T[s]);
    /* 4. gas pressure: flow through pores, implicit */
    const p = this.p, R = RU / m.M, mob = (i) => p[i] * this.leak(i) / (this.mu(T[i]) * R * T[i]);
    for (let i = s; i < n; i++) {
      const h = this.size(i), f = this.char(i), S = (m.phiV * (1 - f) + m.phiC * f) * h / (R * T[i] * dt), up = i > s ? 1 / (.5 * this.size(i - 1) / mob(i - 1) + .5 * h / mob(i)) : 1 / (.5 * h / mob(i)), dn = i < n - 1 ? 1 / (.5 * h / mob(i) + .5 * this.size(i + 1) / mob(i + 1)) : 0;
      a[i] = i > s ? -up : 0; c[i] = -dn; b[i] = S + up + dn; d[i] = S * p[i] + w[i] * h + (i === s ? up * Math.max(ps, 1) : 0);
    }
    this.solve(s); for (let i = s; i < n; i++) p[i] = Math.max(1, d[i]);
    /* 5. surface moves back */
    this.gas = mg; this.lost += (mg + mc) * dt; this.cut += mc / r[s] * dt; while (this.cut >= .7 * this.dx && this.top < n - 5) { this.top++; this.cut -= this.dx; if (this.cut < 0) { const e = -this.cut / this.dx; void e; } }
    this.t += dt; return this;
  }
  mu(T) { return 1.8e-5 * (T / 300) ** .7; }
  /* how easily gas gets through: sealed resin, then char. If m.slow is set, char cooked slower than that (K/s) stays tighter, down to m.kslow */
  leak(i) { const f = this.char(i), m = this.m; let c = Math.log(m.kc); if (m.slow && f > 1e-3) { const x = clamp(Math.log10(Math.max(this.speed[i] / f, .01) / m.slow) + .5, 0, 1); c = Math.log(m.kslow) * (1 - x) + c * x; } return Math.exp(Math.log(m.kv) * (1 - f) + c * f); }
  at(depth) { const i = depth / this.dx - .5; if (depth < this.recession) return this.Ts; const j = clamp(i | 0, this.top, this.n - 2), f = clamp(i - j, 0, 1); return this.T[j] + (this.T[j + 1] - this.T[j]) * f; }
  front(level = .5) { for (let i = this.top; i < this.n; i++) if (this.char(i) < level) return i * this.dx; return this.L; }
  peak() { let j = this.top; for (let i = this.top; i < this.n; i++) if (this.p[i] > this.p[j]) j = i; return { p: this.p[j], depth: (j + .5) * this.dx, T: this.T[j] }; }
}
return { Shield, MAT, cpV, FLUX, BTU, LB, RK, FT };
});
