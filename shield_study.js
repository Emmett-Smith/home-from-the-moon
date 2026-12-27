/* Does the skip build more gas pressure than Artemis II's path? 300 made-up heat shields, drawn from wide ranges because the real numbers are not public.
   Each one flies both missions twice: with char that leaks the same everywhere, and with char that stays sealed where it was cooked slowly (NASA's explanation).
   Ranges and random numbers were fixed before the first run. That run used a grid twice as coarse; the answer for sealed char did not move, and evenly leaking char came out even closer to no difference.
   node shield_study.js K N   runs part K of N;   node shield_study.js merge N   writes data/shield_study.json */
const { Shield } = require("./shield.js"), H = require("./history.js"), R = require("./sim.js");
function fly(P, mat, loc = 1, thick = .0406, watch) {
  const s = new Shield({ mat, thick, dx: 2e-4, T0: 285 }), best = { p: 0, t: 0 };
  for (const r of P) { for (let i = 0; i < 4; i++) s.step(.25, { q: r.conv * loc, rad: r.rad * loc, he: r.he, ps: Math.max(1, r.ps) }); const d = s.peak().p - r.ps; if (d > best.p) { best.p = d; best.t = r.t; best.front = s.front() * 1e3; } if (watch) watch(s, r, d); }
  best.char = s.front() * 1e3; best.lost = s.recession * 1e3; best.glue = s.T[s.n - 1]; return best;
}
module.exports = { fly };
if (require.main === module) {
  const merge = process.argv[2] === "merge", K0 = +process.argv[2] || 0, N0 = +process.argv[3] || 1, fs = require("fs"), A = H.artemis1(), B = H.artemis2(), r = R.rng(4242), log = (a, b) => 10 ** (a + (b - a) * r.u()), lin = (a, b) => a + (b - a) * r.u(), rows = [];
  if (merge) { for (let k = 0; k < N0; k++) rows.push(...JSON.parse(fs.readFileSync(__dirname + `/runs/study_${k}.json`, "utf8"))); rows.sort((a, b) => a.i - b.i); } else for (let i = 0; i < 300; i++) {
    const kv = log(-17, -14), kc = log(-13, -11), kslow = Math.max(kv, log(-17, -14)), slow = log(-.3, .9), loc = lin(.6, 1.3), thick = lin(.033, .05), base = { kv, kc, M: lin(.014, .026), phiV: lin(.05, .3), phiC: lin(.45, .75), A: 2.15e5 * log(-.5, .5), rc: 288 * lin(.9, 1.15) };
    if (i % N0 !== K0) continue;
    const f = [fly(A, base, loc, thick), fly(B, base, loc, thick), fly(A, { ...base, slow, kslow }, loc, thick), fly(B, { ...base, slow, kslow }, loc, thick)];
    rows.push({ i, kv, kc, kslow, slow, loc, p: f.map((x) => +(x.p / 1e3).toFixed(1)), t: f.map((x) => x.t), char: f.slice(0, 2).map((x) => +x.char.toFixed(1)) });
  }
  if (!merge) { fs.mkdirSync(__dirname + "/runs", { recursive: true }); fs.writeFileSync(__dirname + `/runs/study_${K0}.json`, JSON.stringify(rows)); return; }
  const q = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor(f * (a.length - 1))], sum = (i, j) => { const x = rows.map((w) => w.p[i] / w.p[j]); return { median: +q(x, .5).toFixed(2), low: +q(x, .05).toFixed(2), high: +q(x, .95).toFixed(2), worse: x.filter((v) => v > 1).length, worse20: x.filter((v) => v > 1.2).length }; };
  fs.writeFileSync(__dirname + "/data/shield_study.json", JSON.stringify({ n: rows.length, same: sum(0, 1), sealed: sum(2, 3), when1: { median: q(rows.map((w) => w.t[2]), .5), second: rows.filter((w) => w.t[2] > 560).length }, when2: q(rows.map((w) => w.t[3]), .5), rows }));
}
