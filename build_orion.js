/* Makes data/orion_data.js: Orion's drag and lift by Mach number and NASA's Artemis II path, both from NASA's forecast file; Artemis I's flown curves from its charts. */
const fs = require("fs"), R = require("./sim.js"), A = require("./artemis2.js"), C = JSON.parse(fs.readFileSync(__dirname + "/data/artemis1_flown.json", "utf8"));
const D = A.derive(A.load(), 1), med = (a) => a.sort((x, y) => x - y)[a.length >> 1], r = (x, n) => +x.toFixed(n);
const fly = D.filter((d) => d.t > 45 && d.t < 588 && d.g > .25), aero = [];
for (const [lo, hi] of [[.45, .55], [.55, .65], [.65, .75], [.75, .85], [.85, .95], [.95, 1.1], [1.1, 1.3], [1.3, 1.6], [1.6, 2], [2, 2.5], [2.5, 3.2], [3.2, 4], [4, 5], [5, 6], [6, 7], [7, 8.5], [8.5, 10], [10, 12], [12, 14], [14, 17], [17, 20], [20, 24], [24, 28], [28, 32], [32, 38]]) {
  const b = fly.filter((d) => d.mach >= lo && d.mach < hi); if (b.length) aero.push([r(b.reduce((s, d) => s + d.mach, 0) / b.length, 2), r(med(b.map((d) => d.cda)), 2), r(med(b.map((d) => d.lift / d.drag)), 4)]);
}
const thin = (c, step) => { const o = []; for (const [t, v] of c) if (!o.length || t - o[o.length - 1][0] >= step) o.push([r(t, 1), r(v, 4)]); return o; };
/* where the flown line hides under the forecast line on the chart, the two agree to within the line's width */
const patch = (a, b, gap) => { const o = b.filter((r) => r[0] < a[0][0] - 4); a.forEach((r, i) => { if (i && r[0] - a[i - 1][0] > gap) o.push(...b.filter((q) => q[0] > a[i - 1][0] + 4 && q[0] < r[0] - 4)); o.push(r); }); return o; };
const roll2 = D.filter((d) => d.t >= 20 && d.t < 590).map((d) => [d.t, r(d.roll / R.RAD, 1)]);
const out = {
  aero, nose: 6.03, start2: { p: D[0].p.map((x) => r(x, 1)), v: D[0].v.map((x) => r(x, 4)), mass: r(D[0].mass, 0) }, mass2: D.filter((d, i) => i % 10 === 0 && d.t < 592).map((d) => [d.t, r(d.mass, 0)]),
  path2: D.filter((d, i) => i % 5 === 0 || i === D.length - 1).map((d) => [r(d.t, 1), r(d.h, 0), r(d.V, 0), r(d.g, 2), ...R.latlon(d.p).map((x) => r(x, 4))]), roll2,
  start1: { lat: -25.82847, lon: -120.08071, speed: 36062.6568, angle: -5.66367, az: 4.65389 }, aim1: [27.34817, -118.12188, 22273.99], splash1: [27.34852, -118.10181],
  roll1: thin(C.roll.filter((x) => x[0] < 951), 2), alt1: [[0, 400], ...thin(patch(C.alt_kft.filter((x) => x[0] < 1200), C.alt_kft_forecast, 12), 4)], g1: thin(patch(C.g, C.g_forecast, 12), 3), dens1: thin(C.density.filter((x) => x[0] > 36), 8), ld1: thin(C.ld.filter((x) => x[0] > 100), 8), alt1f: thin(C.alt_kft_forecast, 8), g1f: thin(C.g_forecast, 4), dens1f: thin(C.density_forecast.filter((x) => x[0] > 36), 8), ld1f: thin(C.ld_forecast.filter((x) => x[0] > 100), 8),
};
fs.writeFileSync(__dirname + "/data/orion_data.js", "(function (r, d) { if (typeof module === \"object\") module.exports = d; else r.OrionData = d; })(this, " + JSON.stringify(out) + ");\n");
console.log(aero.map((a) => a.join(" ")).join("\n"), fs.statSync(__dirname + "/data/orion_data.js").size);
