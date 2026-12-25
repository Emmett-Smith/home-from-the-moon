/* The table prints Apollo 7's entry point as 29.92 S, 92.62 E. Its range and splash point only fit 29.92 N, 92.62 W, used here.
   Replays the 11 crewed Apollo entries from their published entry states to their published splash points.
   Source: Apollo by the Numbers, NASA SP-2000-4029, "Entry, Splashdown and Recovery" table. */
const R = require("./sim.js"), F = require("./flight.js");
const FT = .3048, LB = .45359237, NM = 1852, BTU = 11356.5; // BTU per square foot (per second) to J/m² (W/m²)
// name, speed ft/s, angle deg, heading deg, entry lat, lon, splash lat, lon, weight lb, lift/drag, peak g, range nmi, seconds, peak heating, heat load
const T = [
  ["Apollo 7", 25846.4, -2.072, 87.47, 29.92, -92.62, 27.63, -64.15, 11409, null, 3.33, 1594, 937.0, null, null],
  ["Apollo 8", 36221.1, -6.50, 121.57, 20.83, -179.89, 8.10, -165.00, 10977, .300, 6.84, 1292, 869.2, 296, 26140],
  ["Apollo 9", 25894, -1.74, 99.26, 33.52, -99.05, 23.22, -67.98, 11094, null, 3.35, 1835, 1003.8, null, null],
  ["Apollo 10", 36314, -6.54, 71.89, -23.60, 174.39, -15.07, -164.65, 10901, .305, 6.78, 1295, 868.5, 296, 25728],
  ["Apollo 11", 36194.4, -6.48, 50.18, -3.19, 171.96, 13.30, -169.15, 10873, .300, 6.56, 1497, 929.3, 286, 26482],
  ["Apollo 12", 36116.618, -6.48, 98.16, -13.80, 173.52, -15.78, -165.15, 11050.2, .309, 6.57, 1250, 845.9, 285, 26224],
  ["Apollo 13", 36210.6, -6.269, 77.21, -28.23, 173.44, -21.63, -165.37, 11132.9, .291, 5.56, 1250, 835.3, 271, 25710],
  ["Apollo 14", 36170.2, -6.370, 70.84, -36.36, 165.80, -27.02, -172.67, 11481.2, .280, 6.76, 1234, 852.8, 310, 27111],
  ["Apollo 15", 36096.4, -6.51, 52.06, 14.23, -175.02, 26.13, -158.13, 11731, .290, 6.23, 1184, 778.3, 289, 25881],
  ["Apollo 16", 36196.1, -6.55, 21.08, -19.87, -162.13, -.70, -156.22, 11995, .286, 7.19, 1190, 814.0, 346, 27939],
  ["Apollo 17", 36090.3, -6.49, 156.53, .71, -173.34, -17.88, -166.11, 12120, .290, 6.49, 1190, 801.0, 346, 27939],
];
function replay(row, opt = {}) {
  const [name, v, g, az, la, lo, sa, so, w, ld, peak, nmi, sec, hot, load] = row;
  const m = { name, lat: la, lon: lo, az, speed: v * FT, angle: g, target: [sa, so], veh: { mass: w * LB, ld: ld ?? .30 } };
  const f = new F.Flight({ mission: m, spread: 0, nav: "truth", guide: "predict", ...opt }).fly();
  return { name, range: R.arc(R.place(la, lo), R.place(sa, so)) / NM, f, real: { peak, nmi, sec, hot: hot && hot * BTU / 1e4, load: load && load * BTU / 1e7 } };
}
module.exports = { T, replay };
if (require.main === module) for (const row of T) {
  const { name, range, f, real } = replay(row), S = f.log.filter((l) => l.ne > R.critical(R.SBAND));
  console.log(name.padEnd(10), "range", range.toFixed(0), real.nmi, "| peak g", f.peak.toFixed(2), real.peak, "| s", (f.t + 388).toFixed(0), real.sec, "| W/cm2", (f.hot / 1e4).toFixed(0), real.hot?.toFixed(0), "| kJ/cm2", (f.load / 1e7).toFixed(1), real.load?.toFixed(1), "| dark", S[0]?.t.toFixed(0), S.at(-1)?.t.toFixed(0), "| miss km", (f.miss / 1e3).toFixed(1), "bank0", (f.log[5].want / R.RAD).toFixed(0));
}
