/* Flies both Artemis returns with my own steering, from the real entry points to the real landing points, and compares with what NASA flew or forecast.
   node artemis.js            the comparison
   node artemis.js many K N   flights with random air, wind, sensors and entry errors (part K of N), seeds 30001 up */
const fs = require("fs"), path = require("path"), R = require("./sim.js"), F = require("./flight.js"), O = require("./orion.js");
const r = (x, n = 2) => +x.toFixed(n), rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
function compare(name) {
  const f = new F.Flight({ mission: O.MISSIONS[name], spread: 0, nav: "truth" }).fly(), L = f.log, at = (t) => L[Math.min(L.length, Math.max(1, Math.round(t))) - 1], one = name === "artemis1";
  const real = one ? O.alt1.map(([t, k]) => [t, k * .3048]) : O.path2.map((q) => [q[0], q[1] / 1e3]), g = one ? O.g1 : O.path2.map((q) => [q[0], q[3]]), end = L.at(-1).t, dip = (P) => { let i = P.findIndex((q, j) => j > 2 && P[j + 1] && P[j + 1][1] > q[1] && q[1] < 70); return P[i]; }, top = (P) => { const d = dip(P); return P.filter((q) => q[0] > d[0] && q[0] < d[0] + 450).reduce((a, b) => b[1] > a[1] ? b : a); };
  const sim = L.map((l) => [l.t, l.h / 1e3]), G = L.map((l) => [l.t, l.g]), pk = (P, a, b) => Math.max(...P.filter((q) => q[0] >= a && q[0] < b).map((q) => q[1])), split = one ? 350 : 240, chute = one ? 940 : 588;
  return { name, miss: r(f.miss, 0), end: r(end, 0), realEnd: real.reduce((a, b) => Math.abs(b[1] - F.CHUTE / 1e3) < Math.abs(a[1] - F.CHUTE / 1e3) ? b : a)[0], alt: r(rms(real.filter((q) => q[0] < Math.min(end, chute)).map(([t, h]) => h - at(t).h / 1e3))), g: r(rms(g.filter((q) => q[0] < Math.min(end, chute)).map(([t, x]) => x - at(t).g))), low: [r(dip(sim)[1], 1), r(dip(real)[1], 1)], top: [r(top(sim)[1], 1), r(top(real)[1], 1)], topAt: [r(top(sim)[0], 0), r(top(real)[0], 0)], g1: [r(pk(G, 0, split)), r(pk(g, 0, split))], g2: [r(pk(G, split, chute)), r(pk(g, split, chute))], sim: L.filter((l, i) => i % 6 === 0).map((l) => [r(l.t, 0), r(l.h / 1e3, 1), r(l.g), r(l.bank / R.RAD, 0)]) };
}
if (require.main === module) {
  if (process.argv[2] === "many") {
    const [K, N] = process.argv.slice(3).map(Number), out = []; for (const name of ["artemis1", "artemis2"]) for (let s = K; s < 100; s += N) { const f = new F.Flight({ mission: O.MISSIONS[name], seed: 30001 + s }).fly(); out.push([name, s, r(Math.min(f.miss, 1e7), 0), r(f.peak), r(Math.max(...f.log.filter((l) => l.t > 140).map((l) => l.h / 1e3)), 1)]); }
    fs.mkdirSync(path.join(__dirname, "runs"), { recursive: true }); fs.writeFileSync(path.join(__dirname, `runs/artemis_${K}.json`), JSON.stringify(out));
  } else for (const n of ["artemis1", "artemis2"]) { const { sim, ...c } = compare(n); console.log(JSON.stringify(c)); }
}
module.exports = { compare };
