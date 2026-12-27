/* What the air did to each heat shield, second by second: speed, air density, heating, surface pressure.
   Artemis II: NASA's forecast. Artemis I: speed worked out from the flown push and height read off NASA's charts. */
(function (root, make) { if (typeof module === "object") module.exports = make(require("./sim.js"), require("./orion.js"), require("./shield.js")); else root.History2 = make(root.Reentry, root.Orion, root.ShieldLib); })(this, (R, O, S) => {
"use strict";
const row = (t, h, V, D, mass) => { const [cda] = O.look(O.aero, V / R.sound(h)), rho = D > .05 ? 2 * D * mass / (V * V * cda) : R.rhoStd(h), c = R.heating(rho, V, O.nose)[0], r = R.heating(rho, V, 3)[1]; // the glow formula was made for noses up to 3 m
  return { t, h, V, rho, conv: c, rad: r, he: V * V / 2 + 3e5, ps: rho * V * V * .95 }; };
function artemis2() { const P = O.path2.filter((r) => r[0] < 590), out = []; for (let t = 0; t < 585; t++) { const [h, V, g] = O.look(P, t), ld = O.look(O.aero, V / R.sound(h))[1]; out.push(row(t, h, V, g * R.G0 / Math.hypot(1, ld), O.look(O.mass2, t)[0])); } return out; }
function artemis1() {
  const v0 = O.MISSIONS.artemis1.start; let V = R.len(v0.v); const out = [], H = (t) => O.look(O.alt1, t)[0] * 304.8;
  for (let t = 0; t < 948; t++) { const h = H(t), g = O.look(O.g1, t)[0], ld = O.look(O.aero, V / R.sound(h))[1], D = g * R.G0 / Math.hypot(1, ld), up = (H(t + 5) - H(Math.max(0, t - 5))) / (t < 5 ? t + 5 : 10); out.push(row(t, h, V, D, O.MISSIONS.artemis1.veh.mass)); V = Math.max(60, V - D - 9.4 * up / V); }
  return out;
}
/* one shield through one return, kept second by second: temperature, char, pressure and rising gas at every depth */
function bake(P, mat, dx = 4e-4) {
  const s = new S.Shield({ mat, dx, T0: 285 }), n = s.n, N = P.length, o = { n, N, dx, T: new Float32Array(n * N), char: new Float32Array(n * N), p: new Float32Array(n * N), gas: new Float32Array(n * N), Ts: new Float32Array(N), cut: new Float32Array(N), over: new Float32Array(N), q: new Float32Array(N), best: { p: 0, t: 0 } };
  P.forEach((r, j) => { for (let i = 0; i < 4; i++) s.step(.25, { q: r.conv, rad: r.rad, he: r.he, ps: Math.max(1, r.ps) }); for (let i = 0; i < n; i++) { const k = j * n + i, gone = i < s.top; o.T[k] = gone ? s.Ts : s.T[i]; o.char[k] = gone ? 1 : s.char(i); o.p[k] = gone ? 0 : Math.max(0, s.p[i] - r.ps); o.gas[k] = gone ? 0 : s.g[i]; } o.Ts[j] = s.Ts; o.cut[j] = s.recession; o.q[j] = r.conv + r.rad; o.over[j] = s.peak().p - r.ps; if (o.over[j] > o.best.p) o.best = { p: o.over[j], t: r.t, front: s.front() }; });
  return o;
}
return { artemis1, artemis2, bake };
});
