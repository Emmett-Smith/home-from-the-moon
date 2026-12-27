/* The live flight: controls, cameras, instruments. */
(() => {
const R = window.Reentry, F = window.Flight, S = window.Stage, $ = (s) => document.querySelector(s), { unit, cross, dot, add, sub, mul, len, RAD, clamp } = R, KM = 1e-3, still = matchMedia("(prefers-reduced-motion: reduce)").matches, Q = new URLSearchParams(location.search);
R.plasma(1e-4, 7000);                                            // work out the plasma table before the first frame
const plans = {}, faults = { gps: false, cheap: false, lift: false }; let f, m, sun, speed = 5, paused = false, acc = 0, big = false, many = null, foot = [], ahead = null, footAt = -9, chute = 0, marks = [], hand = 0, seed = +Q.get("seed") || 11, rowsAt = 0;
const O = window.Orion, missionOf = (n) => O.MISSIONS[n] || F.mission(n), real = (n) => n === "artemis1" ? O.alt1.map(([t, k]) => [t, k * 304.8]) : n === "artemis2" ? O.path2.map((r) => [r[0], r[1]]) : null; let known = null;
const LEDE = { artemis2: "April 10, 2026. Four people come home at 11 km/s with no engine and no wings. Rolling the capsule to point its small lift is the only way to steer.", artemis1: "December 11, 2022. An empty Orion dips into the air, hops back up to 88 km, and comes down 5,900 km away.", moon: "You arrive at 11 km/s. No engine, no wings. Rolling the capsule to point its small lift is the only way to steer.", skip: "Dip into the air, bounce back out, and come down 5,600 km away. Rolling the capsule is the only way to steer.", station: "From orbit you arrive slower, at 7.8 km/s. Rolling the capsule is still the only way to steer." };

const heat = S.ribbon("#ff7a38", 9, { glow: true, cap: 2600, opacity: .85 }), track = S.ribbon("#fff3e2", 1.8, { cap: 2600, opacity: .95 }), next = S.ribbon("#8fd3ff", 1.6, { cap: 900, opacity: .8 }), reach = S.ribbon("#f6e27a", 1.5, { cap: 80, opacity: .75 }), goal = S.ribbon("#f6e27a", 2.6, { cap: 60 }), dotA = S.ribbon("#ffffff", 3, { cap: 40 });
const threads = [];
const ringAt = (c, r, n = 40) => { const u = unit(c), e = unit(cross([0, 0, 1], u)), k = cross(u, e); return Array.from({ length: n + 1 }, (_, i) => add(c, add(mul(e, r * Math.cos(i / n * 6.2832)), mul(k, r * Math.sin(i / n * 6.2832))))); };

function start(keep) {
  const mission = $("#mission").value, guide = $("#guide").value, base = missionOf(mission); if (!keep) seed++;
  if (guide === "follow") plans[mission] ??= F.reference(base, { ...R.CAPSULE, ...base.veh });
  f = new F.Flight({ mission: base, guide, seed, rows: plans[mission], dAngle: +$("#angle").value * (mission === "station" ? .4 : 1), dens: +$("#air").value, lift: faults.lift ? .75 : 1, imu: faults.cheap ? "cheap" : "good", faults, hand: 0 }); m = f.m; hand = 0;
  const t = unit(f.target), a = unit(sub(f.target, f.p)), go = unit(sub(a, mul(t, dot(a, t)))), el = 24 * RAD; sun = base.utc ? O.sunAt(base.utc) : add(mul(t, Math.sin(el)), mul(go, Math.cos(el))); known = real(mission); S.orion(!!base.veh);
  acc = 0; chute = 0; foot = []; footAt = -9; marks = []; many = null; $("#stage").classList.remove("many"); threads.forEach((x) => { x.mesh.visible = false; }); $("#many").textContent = "120 flights at once"; $("#end").style.display = "none"; $("#lede").textContent = LEDE[mission]; $("h1").textContent = mission === "station" ? "Home from orbit" : "Home from the Moon"; aim(); labels(); trackAt = 0; paused = false; $("#pause").textContent = "Pause"; reachNow();
}
function aim() { const c = mul(f.target, KM); goal.set(ringAt(c, 1)); goalC = c; } let goalC, trackAt = 0;
function labels() { const a = m.angle + f.o.dAngle; $("#anglev").textContent = a.toFixed(1).replace("-", "−") + "°"; const d = Math.round((f.o.dens - 1) * 100); $("#airv").textContent = d ? (d > 0 ? "+" : "−") + Math.abs(d) + "%" : "as forecast"; }

/* what is still in reach, and the path the computer expects */
function reachNow() {
  if (many) return;
  if (f.state !== "entry") { reach.set([]); next.set([]); return; }
  foot = f.footprint(30); reach.set(foot.length > 14 ? [...foot, foot[0]].map((p) => mul(p, KM * 1.0004)) : []);
  const path = [], g = f.g, e0 = F.energy(f.np, f.nv), b = f.o.guide === "hand" ? () => hand : f.want0 || (g.profile && g.eEnd ? g.profile(e0, g.s0, g.sign) : (e) => f.want); ahead = F.predict(f.np, f.nv, b, f.felt, f.kD, path); const pts = path.map((r) => mul([r[1], r[2], r[3]], KM)); if (ahead.down) pts.push(mul(ahead.p, KM)); next.set(pts.slice(0, 900), (i, n) => .35 + .65 * (1 - i / n)); ahead.path = path;
}
function drawTrack() {
  const L = f.log, pts = L.map((l) => mul(l.p, KM)); pts.push(mul(f.p, KM)); track.set(pts.slice(-2600)); heat.set(pts.slice(-2600), (i) => { const l = L[Math.min(i, L.length - 1)]; return l ? Math.min(1, Math.sqrt(l.q / 2.2e6)) : 0; });
}

/* ---------- cameras ---------- */
const cam = { az: Q.has("az") ? +Q.get("az") : 1.02, el: Q.has("el") ? +Q.get("el") : .16, dist: 15, azV: 0, zoom: +Q.get("zoom") || 1 }, mapCam = { az: 0, tilt: Q.has("tilt") ? +Q.get("tilt") : .12, zoom: 1 }; let grab = null, moved = 0;
const canvas = $("#gl");
canvas.addEventListener("pointerdown", (e) => { grab = [e.clientX, e.clientY]; moved = 0; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => { if (!grab) return; const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; moved += Math.abs(dx) + Math.abs(dy); grab = [e.clientX, e.clientY]; if (big || many) { mapCam.az -= dx * .005; mapCam.tilt = clamp(mapCam.tilt + dy * .004, 0, 1.25); } else { cam.az -= dx * .006; cam.el = clamp(cam.el + dy * .005, -.5, 1.35); } });
canvas.addEventListener("pointerup", (e) => { grab = null; if (moved < 6) pick(e); });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); const k = Math.exp(e.deltaY * .0012); if (big || many) mapCam.zoom = clamp(mapCam.zoom * k, .25, 3); else cam.zoom = clamp(cam.zoom * k, .55, 5); }, { passive: false });
const boxes = { main: [0, 0, 1, 1], small: [0, 0, 1, 1] }; let views = {};
function pick(e) {                                               // click the map to move the landing point
  if (f.state !== "entry" || many) return; const x = e.offsetX, y = e.offsetY, v = Object.values(views).find((v) => v.map && x >= v.box[0] && x <= v.box[0] + v.box[2] && y >= v.box[1] && y <= v.box[1] + v.box[3]); if (!v) return;
  const t = Math.tan(v.fov * RAD / 2), sx = ((x - v.box[0]) / v.box[2] * 2 - 1 + v.off[0]) * t * v.box[2] / v.box[3], sy = (1 - (y - v.box[1]) / v.box[3] * 2 + v.off[1]) * t, r = unit(cross(v.look, v.up)), u = cross(r, v.look), d = unit(add(v.look, add(mul(r, sx), mul(u, sy)))), b = dot(v.eye, d), c = dot(v.eye, v.eye) - 6371 ** 2, q = b * b - c; if (q < 0) return;
  const p = add(v.eye, mul(d, -b - Math.sqrt(q))), [la, lo] = R.latlon(p); f.retarget(la, lo); aim(); marks.push([f.t, "Target moved"]); reachNow();
}
function mapView(box, from, to, zoom = 1) {
  const u1 = unit(from), u2 = unit(to), mid = unit(add(u1, u2)), d = len(sub(mul(u1, 6371), mul(u2, 6371))), wide = box[2] / box[3] * (big && box[2] === S.W && S.W > 1100 ? .6 : 1), fov = 34, n = unit(cross(u1, u2)), along = cross(n, mid);
  const h = Math.max(420, (d * .62 + 150) / Math.tan(fov * RAD / 2) / Math.max(1, wide) * 1.12) * zoom, ca = Math.cos(mapCam.az), sa = Math.sin(mapCam.az), A = add(mul(along, ca), mul(n, sa)), N = add(mul(n, ca), mul(along, -sa)), tl = mapCam.tilt, back = add(mul(mid, Math.cos(tl)), mul(N, -Math.sin(tl))); void A;
  const c = mul(mid, 6371 + 20), eye = add(c, mul(back, h)), look = mul(back, -1), up = unit(sub(N, mul(look, dot(N, look)))); return { box, eye, look, up, fov, map: true, h };
}

/* ---------- frame ---------- */
const qt = new THREE.Quaternion(), M4 = new THREE.Matrix4(); let last = performance.now(), clock = 0, shown = 0;
function pose(p, v, bank) {
  const x = unit(v), u = unit(p), n = unit(sub(u, mul(x, dot(u, x)))), r = cross(x, n), lift = add(mul(n, Math.cos(bank)), mul(r, Math.sin(bank)));
  let y = unit(add(mul(x, -Math.cos(.35)), mul(lift, Math.sin(.35)))); if (chute) y = unit(add(u, mul(r, .05 * Math.sin(clock * .9)))); const z = unit(sub(mul(lift, -1), mul(y, -dot(lift, y)))), X = cross(y, z); M4.makeBasis(S.V3(X), S.V3(y), S.V3(z)); qt.setFromRotationMatrix(M4); return { x, u, n, r, lift };
}
let inView = true; new IntersectionObserver(([e]) => { inView = e.isIntersecting; }).observe($("#stage"));
function frame(now) {
  if (!inView) { last = now; requestAnimationFrame(frame); return; }                      // scrolled away: rest
  const dt = Math.min(.06, (now - last) / 1000); last = now; if (!paused) clock += dt; S.pace(dt); S.size();
  if (!paused && !many && f.state === "entry") { acc = Math.min(acc + dt * speed, 6); let n = 0; const t0 = performance.now(); while (acc >= F.DT && f.state === "entry" && performance.now() - t0 < 22) { if (f.o.guide === "hand") f.o.hand = hand; f.step(); acc -= F.DT; n++; } if (n > 0) { events(); if (f.log.length !== trackAt) { trackAt = f.log.length; drawTrack(); } } if (acc > 1) acc = 1; }
  if (f.t - footAt > Math.max(1.5, speed * .35) || (f.state !== "entry" && footAt < 1e8)) { footAt = f.state === "entry" ? f.t : 1e9; reachNow(); }
  const p = add(f.p, mul(f.v, f.state === "entry" ? Math.min(acc, .1) : 0)); let P = p, V = f.v;
  if (f.state === "chute") { if (!chute) chute = clock; const u = unit(p); P = mul(u, len(p) - Math.max(0, R.altitude(p) - 3000 + (clock - chute) * 8.5)); }
  const a = pose(P, V, f.bank), km = mul(P, KM), q = f.conv + f.rad, g = S.gasU, power = chute ? 0 : .5 * Math.min(1.15, (q / 3e6) ** .42) * (q > 3e3 ? 1 : q / 3e3), hot = clamp((f.V - 8000) / 2600, 0, 1);
  shown += (power - shown) * (1 - Math.exp(-dt * 6)); g.power.value = shown * (1 + .05 * Math.sin(clock * 31) + .04 * Math.sin(clock * 53)); g.white.value = hot; g.time.value = clock; g.tint.value.setRGB(1, .40 + .10 * hot, .17 + .40 * hot); S.hotU.heat.value = chute ? 0 : (q / 4.8e-8) ** .25 / (f.plan.shape ? 3150 : 2700); S.chutes.visible = !!chute; if (chute) { const o = Math.min(1, .15 + (clock - chute) * .9); S.chutes.scale.set(o, .6 + .4 * o, o); }
  const e = S.earthU; e.sun.value.set(...sun); e.glow.value.set(...km, shown * 1.3); e.glowCol.value.setRGB(1, .5 + .1 * hot, .25 + .3 * hot);
  const W = S.W, H = S.H, bottom = innerWidth < 760 ? 62 : 94, ins = $("#inset").getBoundingClientRect(), st = canvas.getBoundingClientRect(), small = [ins.left - st.left, ins.top - st.top, ins.width, ins.height], full = [0, 0, W, H], mapMain = !!(big || many); views = {}; S.renderer.setScissorTest(false); S.renderer.setRenderTarget(null); S.renderer.setClearColor(0x05070c, 1); S.renderer.clear();
  if (many) { manyFrame(dt); const v = views.main = mapView(full, many.a, many.b, .84 * mapCam.zoom); marker(null, v); S.globe(v.eye, v.look, v.up, v.fov, v.box, [0, .04], true); }
  else for (const [name, box] of [["main", full], ["small", small]]) {
    if (box[2] < 20) continue; const isMap = (name === "main") === mapMain;
    if (isMap) { const v = views[name] = mapView(box, P, f.target, name === "main" ? mapCam.zoom : 1); marker(km, v); v.off = name === 'main' && W > 1100 ? [-.17, -.06] : [0, 0]; S.globe(v.eye, v.look, v.up, v.fov, box, v.off, true); }
    else { const drift = still ? 0 : .10 * Math.sin(clock * .07), az = cam.az + drift, flat = unit(sub(a.x, mul(a.u, dot(a.x, a.u)))), sd = cross(flat, a.u), c = add(mul(add(mul(flat, Math.cos(az)), mul(sd, Math.sin(az))), Math.cos(cam.el)), mul(a.u, Math.sin(cam.el))), look = mul(c, -1), dist = (chute ? 95 : f.plan.shape ? 16.5 : 13.5) * cam.zoom * (name === "small" ? .8 : box[2] < box[3] * .8 ? 1.55 : 1), eye = add(km, mul(c, dist * KM)); track.mesh.visible = heat.mesh.visible = next.mesh.visible = dotA.mesh.visible = false;
      const off = name === "main" ? [W > 1100 ? .05 : 0, chute ? -.1 : W < 760 ? .06 : -.10] : [0, 0]; S.globe(eye, look, a.u, 42, box, off); const day = clamp((dot(a.u, sun) + .10 + Math.sqrt(2 * Math.max(0, f.h) / 6.4e6)) * 5, .02, 1); S.capsule({ q: qt, sun, day, look: chute ? S.V3(mul(a.u, 22)) : undefined }, look, a.u, 42, dist, box, off); track.mesh.visible = heat.mesh.visible = next.mesh.visible = dotA.mesh.visible = true; }
  }
  instruments(a); requestAnimationFrame(frame);
}
function marker(km, v) { const s = v.h * .012; goal.set(ringAt(goalC, s * 1.15)); if (km) dotA.set(ringAt(km, s * .5, 16)); dotA.mesh.visible = !!km; }

/* ---------- 120 recorded test flights, same start, different luck ---------- */
function showMany() {
  if (many) { start(true); return; } if ($("#mission").value !== "moon") { $("#mission").value = "moon"; start(true); } const D = window.RESULTS; if (!D) return; if (!threads.length) for (const [k, color] of [["plan", "#ff7a38"], ["predict", "#8fd3ff"]]) for (const s of D.tracks[k]) { const raw = new Int32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer), pts = []; for (let i = 0; i < raw.length; i += 3) pts.push([raw[i] / 100, raw[i + 1] / 100, raw[i + 2] / 100]); const r = S.ribbon(color, k === "plan" ? 1.7 : 2, { cap: pts.length, opacity: k === "plan" ? .55 : .9, glow: k === "plan" }); r.set(pts); r.pts = pts; threads.push(r); }
  const base = F.mission("moon"); goalC = mul(R.place(...base.target, F.CHUTE), KM); many = { t: 0, a: R.place(base.lat, base.lon, R.EI), b: R.place(...R.ahead(base.lat, base.lon, base.az, base.range * 1.8)) }; $("#stage").classList.add("many"); $("#many").textContent = "Back to one flight"; $("#end").style.display = "none"; for (const x of [heat, track, next, reach, dotA]) x.set([]); threads.forEach((x) => { x.mesh.visible = true; }); mapCam.tilt = .5; mapCam.az = 0; mapCam.zoom = 1;
}
function manyFrame(dt) { if (!paused) many.t += dt * speed * 1.6; threads.forEach((x) => x.upto(Math.ceil(many.t / 6) + 1)); if (many.t > 1100) many.t = 1100; }

/* ---------- words and instruments ---------- */
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`, far = (x) => x >= 1e5 ? Math.round(x / 1e3).toLocaleString() + " km" : x >= 1e4 ? (x / 1e3).toFixed(0) + " km" : x >= 1e3 ? (x / 1e3).toFixed(1) + " km" : Math.round(x / 10) * 10 + " m";
let was = { radio: true, peak: 0 };
function events() {
  if (f.t < 1) was = { radio: true, peak: 0 }; if (was.radio && !f.radio) { if (!marks.some((x) => x[1] === "Radio lost")) marks.push([f.t, "Radio lost"]); } if (!was.radio && f.radio && f.V < 8600) { marks = marks.filter((x) => x[1] !== "Radio back"); marks.push([f.t, "Radio back"]); } was.radio = f.radio;
  if (f.state === "chute") { const hard = f.peak > 10 ? ` ${f.peak.toFixed(1)} g is more than a crew should take.` : ""; end(`Parachutes open ${far(f.miss)} from the target`, `Peak ${f.peak.toFixed(1)} g. ${f.dark === null ? "The radio never cut out." : `Radio silent until ${mmss(f.lit)}.`}${hard}`); marks.push([f.t, "Parachutes"]); }
  if (f.state === "lost") end("Skipped off the atmosphere", "Too shallow. The capsule is back in space with no engine to return.");
}
const end = (a, b) => { $("#end").innerHTML = `<b>${a}</b><p>${b}</p>`; $("#end").style.display = "block"; };
function fit(c) { const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h]; }
let tick = 0;
function instruments(a) {
  if (tick++ % 3) return; const go = R.arc(f.p, f.target), call = $("#call");
  if (many) { call.innerHTML = `120 capsules, same plan, different luck<small><span style="color:#ff9a63">Orange: nobody steers.</span> <span style="color:#a9deff">Blue: predict and correct.</span></small>`; $("#maph").textContent = ""; $("#tele").innerHTML = ""; }
  else {
    call.innerHTML = chute ? "" : !f.radio ? `Radio blackout<small>Plasma blocks every signal. ${f.dark !== null ? mmss(f.t - f.dark) + " so far." : ""}</small>` : f.t < 40 && f.conv < 2e5 ? "Touching the air<small>120 km up</small>" : f.dark !== null && f.t - f.lit < 14 ? `Signal is back<small>${f.gps ? "GPS corrects the position at once." : "But GPS is dead."}</small>` : "";
    $("#tele").innerHTML = [["Height", (f.h / 1e3).toFixed(f.h < 2e4 ? 1 : 0), "km"], ["Speed", (f.V / 1e3).toFixed(f.V < 1e3 ? 2 : 1), "km/s"], ["Load", f.gee.toFixed(1), "g"], ["Heating", (f.conv + f.rad) / 1e4 < 1 ? "0" : ((f.conv + f.rad) / 1e4).toFixed(0), "W/cm²"], ["To target", far(go).split(" ")[0], far(go).split(" ")[1]]].map(([k, v, u]) => `<dt>${k}</dt><dd>${chute ? (k === "Height" ? "3.0" : k === "Speed" ? "0.01" : k === "Load" ? "1.0" : k === "Heating" ? "0" : v) : v}<small>${u}</small></dd>`).join("");
    $("#maph").textContent = big ? "" : ahead && !ahead.down && f.state === "entry" ? "On this roll it leaves the air" : f.state === "entry" ? "Yellow: where it can still land. Click to move the target." : "";
  }
  const L = f.log, l = L.at(-1), err = l ? l.err : len(sub(f.np, f.p)), sig = l ? l.sig : f.f.spread; $("#fix").textContent = f.gps ? `GPS is on. Off by ${err < 100 ? err.toFixed(0) + " m" : far(err)}.` : `No GPS. Off by ${err < 100 ? err.toFixed(0) + " m" : far(err)}, expects ${sig < 100 ? sig.toFixed(0) + " m" : far(sig)}.`;
  if ($("#err").clientHeight) { const [x, w, h] = fit($("#err")), T = Math.max(300, f.t * 1.05), top = Math.max(200, ...L.map((l) => Math.max(l.err, l.sig))) * 1.1, X = (t) => t / T * w, Y = (v) => h - 2 - v / top * (h - 16); shade(x, X, 0, h); x.lineWidth = 1.8; for (const [k, c] of [["sig", "#8fd3ff"], ["err", "#f4eee4"]]) { x.strokeStyle = c; x.beginPath(); L.forEach((l, i) => x[i ? "lineTo" : "moveTo"](X(l.t), Y(l[k]))); x.stroke(); } x.fillStyle = "#b9b6b0"; x.font = "13px Barlow"; x.fillText(far(top), 2, 11); }
  dial(); timeline();
}
function shade(x, X, y0, y1) { x.fillStyle = "rgba(255,122,56,.26)"; let from = null; const L = f.log, dark = (l) => l.ne > R.critical(R.GPS); for (let i = 0; i <= L.length; i++) { const d = i < L.length && dark(L[i]); if (d && from === null) from = L[i].t; if (!d && from !== null) { const to = i < L.length ? L[i].t : f.t; x.fillRect(X(from), y0, Math.max(1, X(to) - X(from)), y1 - y0); from = null; } } }
function dial() {
  if (many || !$("#dial").clientHeight) return;                  // hidden: nothing to draw
  const [x, w, h] = fit($("#dial")), cx = w / 2, cy = h / 2 + 1, r = h / 2 - 15, ar = (b, len, c, lw) => { const dx = Math.sin(b), dy = -Math.cos(b); x.strokeStyle = x.fillStyle = c; x.lineWidth = lw; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + dx * len, cy + dy * len); x.stroke(); x.beginPath(); x.moveTo(cx + dx * (len + 9), cy + dy * (len + 9)); x.lineTo(cx + dx * len - dy * 5, cy + dy * len + dx * 5); x.lineTo(cx + dx * len + dy * 5, cy + dy * len - dx * 5); x.fill(); };
  x.strokeStyle = "rgba(244,238,228,.28)"; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); x.font = "13px Barlow"; x.fillStyle = "#b9b6b0"; x.textAlign = "center"; x.fillText("up", cx, 10); x.fillText("down", cx, h - 1); x.textAlign = "right"; x.fillText("left", cx - r - 9, cy + 4); x.textAlign = "left"; x.fillText("right", cx + r + 9, cy + 4);
  ar(f.want, r - 9, "rgba(143,211,255,.75)", 2); ar(f.bank, r - 9, "#f4eee4", 3.5);
  const mine = f.o.guide === "hand"; $("#rollh").textContent = mine ? "Roll: you have control" : "Roll"; $("#rollp").textContent = mine ? "Drag the dial, or use the arrow keys. Put the blue path on the yellow ring." : "White: which way the lift points. Blue: what the computer wants."; $("#dial").style.cursor = mine ? "grab" : "default";
}
const setHand = (e) => { if (f.o.guide !== "hand" || !(e.buttons & 1 || e.type === "pointerdown")) return; const b = $("#dial").getBoundingClientRect(); hand = Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)); footAt = -9; }; $("#dial").addEventListener("pointerdown", setHand); $("#dial").addEventListener("pointermove", setHand);
addEventListener("keydown", (e) => { if (/INPUT|SELECT/.test(e.target.tagName)) return; if (e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); $("#pause").click(); } if (f.o.guide === "hand" && /Arrow(Left|Right)/.test(e.key)) { hand += (e.key === "ArrowLeft" ? -1 : 1) * 5 * RAD; footAt = -9; e.preventDefault(); } });
function timeline() {                                            // the whole flight in one strip: flown, expected, and dark
  const [x, w, h] = fit($("#line")); if (many) return; const L = f.log, pad = w < 700 ? 16 : 30, w2 = w - pad * 2, fut = f.state === "entry" && ahead && ahead.down ? ahead.t : 0, T = Math.max(60, f.t + fut), X = (t) => pad + t / T * w2, Y = (z) => h - 24 - Math.min(1, z / 122e3) * (h - 46);
  const back = x.createLinearGradient(0, 0, 0, h); back.addColorStop(0, "rgba(8,11,18,0)"); back.addColorStop(.6, "rgba(8,11,18,.6)"); back.addColorStop(1, "rgba(8,11,18,.82)"); x.fillStyle = back; x.fillRect(0, 0, w, h); shade(x, X, 20, h - 22);
  if (known) { x.strokeStyle = "rgba(244,238,228,.5)"; x.lineWidth = 1.3; x.beginPath(); known.forEach(([t, z], i) => { if (t <= T) x[i ? "lineTo" : "moveTo"](X(t), Y(z)); }); x.stroke(); const k = known.find((r) => r[0] > T * .43) || known[0]; x.font = "14px Barlow"; x.fillStyle = "#d3cdc3"; x.fillText($("#mission").value === "artemis1" ? "thin line: what NASA flew" : "thin line: NASA's own forecast", X(k[0]), Y(k[1]) - 12); }
  if (fut) { x.setLineDash([3, 5]); x.strokeStyle = "rgba(143,211,255,.85)"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(X(f.t), Y(f.h)); for (const r of ahead.path) { const t = f.t + r[0]; if (t < T) x.lineTo(X(t), Y(R.altitude([r[1], r[2], r[3]]))); } x.stroke(); x.setLineDash([]); }
  x.lineWidth = 2.5; for (let i = 1; i < L.length; i++) { const k = Math.min(1, Math.sqrt(L[i].q / 2.5e6)); x.strokeStyle = `rgb(255,${243 - 121 * k | 0},${226 - 170 * k | 0})`; x.beginPath(); x.moveTo(X(L[i - 1].t), Y(L[i - 1].h)); x.lineTo(X(L[i].t), Y(L[i].h)); x.stroke(); }
  x.fillStyle = "#fff"; x.beginPath(); x.arc(X(f.t), Y(f.h), 4, 0, 7); x.fill(); x.font = "14px Barlow"; x.fillStyle = "#b9b6b0"; for (let t = 0; t <= T; t += T > 700 ? 120 : 60) { x.textAlign = "center"; x.fillText(mmss(t), X(t), h - 6); } x.textAlign = "left"; let end = -99;
  x.fillStyle = "#f4eee4"; for (const [t, s] of marks) { const tw = x.measureText(s).width, at = clamp(X(t) + 5, pad, w - pad - tw); x.fillRect(X(t), 20, 1, h - 42); if (at > end) { x.fillText(s, at, 15); end = at + tw + 10; } }
}

/* ---------- controls ---------- */
$("#go").onclick = () => start(); $("#pause").onclick = () => { paused = !paused; $("#pause").textContent = paused ? "Continue" : "Pause"; };
for (const id of ["mission", "angle", "air"]) $("#" + id).oninput = () => start(true); $("#guide").onchange = () => start(true); $("#speed").onchange = (e) => { speed = +e.target.value; };
document.querySelectorAll("[data-f]").forEach((b) => { b.onclick = () => { const k = b.dataset.f; faults[k] = !faults[k]; b.setAttribute("aria-pressed", faults[k]); if (k !== "gps") start(true); }; });
$("#swap").onclick = () => { big = !big; mapCam.zoom = 1; $("#stage").classList.toggle("big", big); $("#swap").textContent = big ? "Enlarge capsule" : "Enlarge map"; }; $("#many").onclick = showMany;
for (const k of ["mission", "guide", "speed"]) if (Q.has(k)) $("#" + k).value = Q.get(k); speed = +$("#speed").value; start(true);
if (Q.has("t")) { const t = +Q.get("t"); while (f.t < t && f.state === "entry") { f.step(); events(); } trackAt = f.log.length; drawTrack(); reachNow(); clock = 3; if (Q.has("hold")) { $("#pause").click(); } } if (Q.has("map")) $("#swap").click(); if (Q.has("many")) { showMany(); many && (many.t = +Q.get("many")); }
window.Live = { get f() { return f; }, start, set speed(x) { speed = x; } };
requestAnimationFrame(frame);
})();
