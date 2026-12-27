/* Checks the heat shield against furnace tests NASA published in 1972 (CR-1980, figures 10, 36, 37, 39): thermocouples buried in Avcoat.
   Curves were read by eye off the printed charts, good to about 20 degrees Rankine and a third of a second. Surface loss is set to the measured amount, as the report does,
   so this checks what happens inside. Case 46 is left out: its printed temperature axis skips 1000. */
const { Shield, FLUX, BTU, LB, RK } = require("./shield.js"), IN = .0254;
const TESTS = [
  { name: "66", q: 119, rad: 0, p: .0279, he: 10976, end: 30, loss: .096, pen: .236, tc: [[.127, [[5, 540], [7.5, 650], [10, 890], [12.5, 1300], [15, 1770], [17.5, 2130], [19.2, 2305]]], [.297, [[15, 540], [20, 565], [25, 640], [30, 770]]]] },
  { name: "27", q: 102, rad: 66, p: .071, he: 5100, end: 26, loss: .081, pen: .191, tc: [[.134, [[5, 555], [7.5, 620], [10, 870], [12.5, 1470], [15, 1930], [20, 2500], [25, 2990]]], [.288, [[20, 560], [26, 610]]]] },
  { name: "41", q: 155, rad: 0, p: .008, he: 16300, end: 60, loss: .147, pen: .317, tc: [[.132, [[5, 545], [10, 670], [15, 1010], [20, 1580], [25, 2090]]], [.284, [[20, 555], [30, 600], [40, 790], [50, 1200], [60, 1890]]], [.446, [[60, 600]]]] },
  { name: "55", q: 313, rad: 0, p: .0287, he: 17400, end: 45, loss: .215, pen: .335, tc: [[.136, [[5, 640], [7.5, 950], [9.1, 1530]]], [.287, [[20, 660], [25, 860], [30, 1350], [33, 1800]]], [.455, [[45, 610]]]] },
];
function bake(c, mat) {
  const s = new Shield({ mat, thick: .03, dx: 2e-4 }), dt = .05, out = c.tc.map(() => []), rate = c.loss * IN / c.end; let j = 0;
  for (let k = 0; k <= c.end / dt + 1e-6; k++) { const t = k * dt; c.tc.forEach(([d, r], i) => { for (const [x, y] of r) if (Math.abs(x - t) < dt / 2 + 1e-9) out[i].push([x, y, s.at(d * IN) / RK]); }); s.step(dt, { q: c.q * FLUX, rad: c.rad * FLUX, he: c.he * BTU / LB, ps: c.p * 101325, rate }); } void j;
  return { out, s };
}
module.exports = { TESTS, bake };
if (require.main === module) { let S = 0, N = 0; for (const c of TESTS) { const { out, s } = bake(c); console.log("case", c.name, "char edge in", (s.front(.5) / IN).toFixed(3), "to", (s.front(.05) / IN).toFixed(3), "measured", c.pen, "surface R", (s.Ts / RK).toFixed(0)); out.forEach((o, i) => { console.log("  ", c.tc[i][0], o.map(([t, y, z]) => `${t}s ${y}/${z.toFixed(0)}`).join("  ")); for (const [, y, z] of o) { S += (y - z) ** 2; N++; } }); } console.log("typical miss, R:", Math.sqrt(S / N).toFixed(0), "K:", (Math.sqrt(S / N) * RK).toFixed(0), "n", N); }
