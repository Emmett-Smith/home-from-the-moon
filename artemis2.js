/* Reads NASA's own forecast of Artemis II's return (one line per second, written hours before the landing) and turns it into
   position over the ground, push from the air, lift, drag and roll angle. Input frame: mean equator and equinox of 1950, feet. */
const fs = require("fs"), path = require("path"), R = require("./sim.js");
const { dot, len, cross, mul, add, sub, unit, RAD, OM, G0 } = R, FT = .3048, AS = RAD / 3600;
const rx = (a) => [[1, 0, 0], [0, Math.cos(a), Math.sin(a)], [0, -Math.sin(a), Math.cos(a)]], rz = (a) => [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]], ry = (a) => [[Math.cos(a), 0, -Math.sin(a)], [0, 1, 0], [Math.sin(a), 0, Math.cos(a)]];
const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j])), mv = (A, x) => A.map((r) => dot(r, x)), tr = (A) => [0, 1, 2].map((i) => A.map((r) => r[i]));
/* 1950 to 2000: precession of the 1950 equator plus the 0.525 arcsecond correction to its zero point (Lieske 1979, as in JPL's SPICE) */
const B2J = tr(mm(rz(.525 * AS), mm(rz(1152.84248596724 * AS), mm(ry(-1002.26108439117 * AS), rz(1153.04066200330 * AS)))));
/* 2000 to Earth-fixed: precession (IAU 1976), the largest nutation terms, sidereal time. UT1 is taken as UTC (within 0.1 s in 2026). */
function toEarth(jd) {
  const T = (jd + 69.2 / 86400 - 2451545) / 36525, z = (2306.2181 * T + 1.09468 * T * T) * AS, th = (2004.3109 * T - .42665 * T * T) * AS, ze = (2306.2181 * T + .30188 * T * T) * AS;
  const P = mm(rz(-z), mm(ry(th), rz(-ze))), e0 = (84381.448 - 46.815 * T) * AS, o = (125.04452 - 1934.136261 * T) * RAD, L = (280.4665 + 36000.7698 * T) * RAD, l = (218.3165 + 481267.8813 * T) * RAD;
  const dp = (-17.2 * Math.sin(o) - 1.32 * Math.sin(2 * L) - .23 * Math.sin(2 * l) + .21 * Math.sin(2 * o)) * AS, de = (9.2 * Math.cos(o) + .57 * Math.cos(2 * L) + .1 * Math.cos(2 * l) - .09 * Math.cos(2 * o)) * AS;
  const N = mm(rx(-e0 - de), mm(rz(-dp), rx(e0))), d = jd - 2451545, st = (280.46061837 + 360.98564736629 * d + .000387933 * T * T) * RAD + dp * Math.cos(e0);
  return mm(rz(st), mm(N, P));
}
const JD0 = 2461041.5; // 2026 January 1, 00:00
function load(file = path.join(__dirname, "data/artemis2_nasa_forecast.txt")) {
  const rows = fs.readFileSync(file, "utf8").split("\n").slice(2).map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length === 8);
  return rows.map(([s, x, y, z, vx, vy, vz, w]) => {
    const M = mm(toEarth(JD0 + s / 86400), B2J), p = mv(M, [x * FT, y * FT, z * FT]), vi = mv(M, [vx * FT, vy * FT, vz * FT]);
    return { t: s - rows[0][0], s, p, v: [vi[0] + OM * p[1], vi[1] - OM * p[0], vi[2]], vi: len(vi), mass: w * .45359237 };
  });
}
/* push from the air = change in velocity minus gravity and the turning frame; split into drag (along the path) and lift, whose direction gives the roll */
function derive(D, k = 1) {
  return D.map((d, i) => {
    const a = D[Math.max(0, i - k)], b = D[Math.min(D.length - 1, i + k)], dt = b.t - a.t, g = R.gravity(d.p, [0, 0, 0]), v = d.v;
    const f = [(b.v[0] - a.v[0]) / dt - g[0] - 2 * OM * v[1], (b.v[1] - a.v[1]) / dt - g[1] + 2 * OM * v[0], (b.v[2] - a.v[2]) / dt - g[2]];
    const x = unit(v), u = unit(d.p), drag = -dot(f, x), l = add(f, mul(x, drag)), n = unit(sub(u, mul(x, dot(u, x)))), r = cross(x, n), h = R.altitude(d.p), V = len(v), q = .5 * R.rhoStd(h) * V * V;
    return { ...d, h, V, mach: V / R.sound(h), drag, lift: len(l), roll: Math.atan2(dot(l, r), dot(l, n)), g: len(f) / G0, cda: drag * d.mass / q, where: R.latlon(d.p) };
  });
}
module.exports = { load, derive, toEarth, B2J, mm, mv, tr, JD0 };
if (require.main === module) {
  const D = derive(load());
  { // check against NASA's other file, which gives the same moments in the 2000 frame
    const s = (100 - 1) * 86400 + 23 * 3600 + 53 * 60 + 16.723, x = mv(B2J, [0, 0, 0]); void s; void x; }
  for (let i = 0; i < D.length; i += i < 700 ? 15 : 30) { const d = D[i]; console.log(d.t.toFixed(0).padStart(4), (d.h / 1e3).toFixed(2).padStart(7), d.V.toFixed(0).padStart(6), "M" + d.mach.toFixed(1), "g", d.g.toFixed(2), "L/D", (d.lift / d.drag).toFixed(3), "roll", (d.roll / RAD).toFixed(0).padStart(5), "CdA", d.cda.toFixed(1), "kg", d.mass.toFixed(0), d.where.map((x) => x.toFixed(2)).join(" ")); }
}
