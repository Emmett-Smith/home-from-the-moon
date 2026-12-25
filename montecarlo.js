/* Every flight behind the results table. node montecarlo.js run PART PARTS   then   node montecarlo.js merge */
const fs = require("fs"), path = require("path"), F = require("./flight.js"), R = require("./sim.js"), A = require("./apollo.js");
const FIRST = 20001, N = 200, OUT = path.join(__dirname, "runs");     // tuned on seeds 1 to 60. A first run on 10001 up exposed a gap at shallow entry angles; after that fix, everything was run once more on these
const CASES = [
  ["normal", "Normal day", "moon", {}], ["thick", "Air 30% thicker than forecast", "moon", { dens: 1.3 }], ["thin", "Air 30% thinner", "moon", { dens: .7 }], ["lift", "Capsule makes 25% less lift", "moon", { lift: .75 }],
  ["steep", "Arrives 0.6° too steep", "moon", { dAngle: -.6 }], ["shallow", "Arrives 0.4° too shallow", "moon", { dAngle: .4 }], ["divert", "Target moved 400 km a minute in", "moon", { divert: 4e5 }],
  ["nogps", "GPS never comes back", "moon", { faults: { gps: true } }], ["cheap", "No GPS and a cheap motion sensor", "moon", { faults: { gps: true }, imu: "cheap" }], ["blind", "No GPS, cheap sensor, no filter", "moon", { faults: { gps: true }, imu: "cheap", nav: "inertial" }],
  ["skip", "Skip off the air to go 5,600 km", "skip", {}], ["station", "Return from a space station", "station", {}],
];
const ANGLES = []; for (let a = -5; a > -8.45; a -= .2) ANGLES.push(+a.toFixed(1));
const jobs = []; for (const [id, , mission, o] of CASES) for (const guide of id === "normal" ? ["predict", "follow", "plan"] : ["predict", "follow"]) for (let k = 0; k < N; k += 25) jobs.push({ id, mission, o, guide, from: FIRST + k, n: 25 });
for (const a of ANGLES) jobs.push({ id: "angle" + a, mission: "moon", o: { dAngle: a - F.mission("moon").angle }, guide: "predict", from: FIRST + 500, n: 40 });
const plans = {};
function run(part, parts) {
  fs.mkdirSync(OUT, { recursive: true });
  jobs.forEach((j, i) => {
    const file = path.join(OUT, i + ".json"); if (i % parts !== part || fs.existsSync(file)) return;
    const rows = j.guide === "follow" ? plans[j.mission] ??= F.reference(F.mission(j.mission), R.CAPSULE) : null, out = [];
    for (let s = j.from; s < j.from + j.n; s++) {
      const f = new F.Flight({ ...j.o, mission: j.mission, guide: j.guide, seed: s, rows }).fly(), dark = f.log.filter((l) => l.ne > R.critical(R.GPS)).length;
      const r = { seed: s, lost: f.state === "lost", miss: f.miss, along: f.along, side: f.side, peak: f.peak, flips: f.g.flips, dark, nav: Math.max(...f.log.map((l) => l.err)), nees: f.nees.map((x) => +x[0].toFixed(2)), hot: f.hot, load: f.load, t: f.t };
      if (j.id === "normal" && s < FIRST + 120) r.track = f.log.filter((l, i) => i % 6 === 0 || i === f.log.length - 1).map((l) => l.p.map((x) => Math.round(x / 10))); out.push(r);
    }
    fs.writeFileSync(file, JSON.stringify({ ...j, out }));
  });
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
function merge() {
  const all = jobs.map((_, i) => JSON.parse(fs.readFileSync(path.join(OUT, i + ".json")))), pick = (id, g) => all.filter((j) => j.id === id && j.guide === g).flatMap((j) => j.out);
  const sum = (r) => { const miss = r.map((x) => x.lost ? 1e8 : x.miss); return { n: r.length, mid: q(miss, .5), p95: q(miss, .95), within: r.filter((x) => !x.lost && x.miss < 2000).length / r.length, lost: r.filter((x) => x.lost).length, peak: q(r.map((x) => x.peak), .5), peak95: q(r.map((x) => x.peak), .95), dark: q(r.map((x) => x.dark), .5), nav: q(r.map((x) => x.nav), .5) }; };
  const table = CASES.map(([id, name]) => ({ id, name, predict: sum(pick(id, "predict")), follow: sum(pick(id, "follow")), ...(id === "normal" ? { plan: sum(pick(id, "plan")) } : {}) }));
  const corridor = ANGLES.map((a) => { const r = pick("angle" + a, "predict"), s = sum(r); return { angle: a, ...s }; });
  const nees = pick("normal", "predict").flatMap((r) => r.nees), dots = (g) => pick("normal", g).map((r) => [Math.round(r.along), Math.round(r.side)]);
  const pack = (g) => pick("normal", g).filter((r) => r.track).map((r) => Buffer.from(new Int32Array(r.track.flat()).buffer).toString("base64"));
  const apollo = A.T.map((row) => { const { name, range, f, real } = A.replay(row); return { name, range, peak: f.peak, sec: f.t + 388, hot: f.hot / 1e4, load: f.load / 1e7, miss: f.miss, real }; });
  const out = { table, corridor, nees: { mean: nees.reduce((a, b) => a + b, 0) / nees.length, n: nees.length }, dots: { predict: dots("predict"), follow: dots("follow"), plan: dots("plan") }, tracks: { predict: pack("predict"), plan: pack("plan") }, apollo };
  fs.writeFileSync(path.join(__dirname, "web/results.js"), "window.RESULTS=" + JSON.stringify(out, (k, v) => typeof v === "number" && !Number.isInteger(v) ? +v.toPrecision(5) : v) + ";");
  const km = (x) => x > 1e7 ? "lost" : (x / 1e3).toFixed(2); for (const t of table) for (const g of ["predict", "follow", "plan"]) if (t[g]) console.log(t.name.padEnd(36), g.padEnd(8), "mid", km(t[g].mid), "95%", km(t[g].p95), "in 2 km", (t[g].within * 100).toFixed(0) + "%", "lost", t[g].lost, "peak", t[g].peak.toFixed(1), t[g].peak95.toFixed(1), "dark", t[g].dark, "nav", t[g].nav.toFixed(0));
  for (const c of corridor) console.log(c.angle, "in 2 km", (c.within * 100).toFixed(0) + "%", "lost", c.lost, "peak", c.peak.toFixed(1), "mid", km(c.mid)); console.log("nees", out.nees); for (const a of apollo) console.log(a.name, a.peak.toFixed(2), a.real.peak, a.sec.toFixed(0), a.real.sec, a.hot.toFixed(0), a.real.hot?.toFixed(0), a.load.toFixed(1), a.real.load?.toFixed(1), (a.miss / 1e3).toFixed(2));
}
const [, , what, part, parts] = process.argv; if (what === "run") run(+part || 0, +parts || 1); else if (what === "merge") merge();
