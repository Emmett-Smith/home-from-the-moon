/* Two cores through the heat shield, one per mission, on the same clock. Heat, char and pressure are worked out in this page when it loads. */
(() => {
const H = window.History2, $ = (s) => document.querySelector(s), box = $("#cores"), canvas = $("#slab"), chart = $("#press"), COL = ["#ff8a4c", "#8fd3ff"], mm = (x) => x * 1e3;
const paths = [H.artemis1(), H.artemis2()], SEALED = { kv: 1e-16, kc: 1e-12, kslow: 3e-15, slow: 3 }, LEAKY = { kv: 1e-16, kc: 1e-12 }, made = {};
let mode = "sealed", D, t = 60, play = false, seen = false, last = 0;
const bake = (m) => made[m] ??= paths.map((P) => H.bake(P, m === "sealed" ? SEALED : LEAKY, 2e-4));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: /shot/.test(location.search) }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(11, 1, 1, 400), W = 5, L = 5, DEEP = 3.2; renderer.setClearColor(0x0c0f16, 1);
const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){return n2(p)*.5+n2(p*2.1+7.)*.28+n2(p*4.3+3.)*.15+n2(p*9.1)*.07;}`;
const FRAG = `precision highp float;varying vec3 vp,vn;varying vec2 vu;uniform sampler2D tex;uniform float time,cut,Ts,glow,seed;${NOISE}
vec3 body(float T){float x=clamp((T-700.)/1700.,0.,1.3);return vec3(smoothstep(0.,.45,x)*1.25,smoothstep(.2,.95,x)*.95,smoothstep(.55,1.25,x)*.7)*(.12+1.9*x*x);}
void main(){vec3 n=normalize(vn);float d=${(L / 2).toFixed(2)}-vp.y;vec2 q=abs(n.z)>.5?vec2(vp.x+seed,vp.y):abs(n.x)>.5?vec2(vp.z+seed*3.,vp.y):vec2(vp.x+seed,vp.z);
 float edge=.05*fb(q*3.)*smoothstep(.0,.6,1.);float u=clamp((d+.10*(fb(q*2.4)-.5))/${L.toFixed(1)},.002,.998);if(d<cut-.09*fb(q*6.)&&n.y<.5)discard;
 vec4 s=texture2D(tex,vec2(u,.5));float T=n.y>.5?Ts:s.r*3000.,ch=n.y>.5?1.:s.g;float g=fb(q*7.),fine=n2(q*46.);
 vec3 fresh=mix(vec3(.60,.42,.25),vec3(.44,.29,.165),g)*(.86+.28*fine);float spot=smoothstep(.80,.9,n2(q*15.));fresh=mix(fresh,vec3(.74,.60,.42),spot*.55);
 vec3 coal=mix(vec3(.055,.048,.045),vec3(.12,.10,.092),g)*(.6+.75*fine);float crack=smoothstep(.055,.0,abs(fb(q*vec2(5.2,3.1)+3.)-.5))*smoothstep(.75,1.,ch);coal*=1.-.75*crack;
 vec3 zone=vec3(.21,.115,.06);vec3 c=mix(fresh,zone,smoothstep(.03,.4,ch));c=mix(c,coal,smoothstep(.4,.97,ch));
 float lit=n.y>.5?1.05:abs(n.z)>.5?.98:.50;c*=lit;c+=body(T)*(1.-.35*g)*(1.+.8*crack);
 float rise=n2(vec2(q.x*9.+.6*fb(q*2.),vp.y*1.5-time*1.7))*.6+n2(vec2(q.x*21.+4.,vp.y*2.6-time*2.9))*.4;c+=vec3(.62,.78,.95)*smoothstep(.56,.95,rise)*s.a*.5*(n.y>.5?0.:1.);
 gl_FragColor=vec4(pow(c/(1.+c*.35),vec3(1./2.2)),1.);}`;
const VERT = `varying vec3 vp,vn;varying vec2 vu;void main(){vp=position;vn=normal;vu=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const cores = [0, 1].map((i) => {
  const g = new THREE.Group(), data = new Float32Array(128 * 4), tex = new THREE.DataTexture(data, 128, 1, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter;
  const u = { tex: { value: tex }, time: { value: 0 }, cut: { value: 0 }, Ts: { value: 300 }, glow: { value: 0 }, seed: { value: 3.7 + i * 11 } }, side = new THREE.Mesh(new THREE.BoxGeometry(W, L, DEEP), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG })); g.add(side);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W, DEEP).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT.replace("vp=position;", `vp=position+vec3(0.,${(L / 2).toFixed(2)},0.);`), fragmentShader: FRAG })); g.add(top); side.material.onBeforeCompile = () => {}; side.geometry.groups.length = 0;
  /* the box's own lid is hidden: the surface moves down as the shield wears away */
  const idx = side.geometry.index.array, keep = []; for (let k = 0; k < idx.length; k += 3) { const a = idx[k]; if (side.geometry.attributes.normal.getY(a) < .5) keep.push(idx[k], idx[k + 1], idx[k + 2]); } side.geometry.setIndex(keep);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(W, .28, DEEP), new THREE.MeshBasicMaterial({ color: "#59616d" })); plate.position.y = -L / 2 - .16; g.add(plate);
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.9, 4.6), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VERT, fragmentShader: `precision highp float;varying vec3 vp,vn;varying vec2 vu;uniform float glow,time,seed;${NOISE}void main(){float y=vu.y,x=abs(vu.x-.5)*2.;float f=fb(vec2(vu.x*5.-time*1.6+seed,y*3.));float a=glow*exp(-y*3.4)*(1.-smoothstep(.38,.60,x+.10*y-.06*f))*(.55+.9*f);gl_FragColor=vec4(mix(vec3(1.,.42,.17),vec3(1.,.83,.72),glow*exp(-y*7.))*a,1.);}` })); fire.position.set(0, L / 2 + 2.2, 0); g.add(fire);
  const N = 100, P = new Float32Array((N + 1) * 6), I = []; for (let k = 0; k < N; k++) I.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3); const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setIndex(I); const bar = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COL[i], transparent: true, opacity: .82, side: THREE.DoubleSide })); bar.frustumCulled = false; g.add(bar);
  const axis = new THREE.Mesh(new THREE.PlaneGeometry(.025, L), new THREE.MeshBasicMaterial({ color: "#f4eee4", transparent: true, opacity: .4 })); axis.position.set(W / 2 + .3, 0, DEEP / 2); g.add(axis); scene.add(g); return { g, u, data, tex, P, geo, top, fire, N };
});
let ref = 1, vw = 0, vh = 0, gap = 5.6;
function pick(m) { mode = m; D = bake(m); ref = D[1].best.p; document.querySelectorAll("[data-char]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.char === m)); words(); draw(); }
const at = (d, a, j, i) => { const j0 = Math.min(d.N - 1, j | 0), j1 = Math.min(d.N - 1, j0 + 1), f = Math.min(1, j - j0), i0 = Math.max(0, Math.min(d.n - 1, i | 0)), i1 = Math.min(d.n - 1, i0 + 1), g = Math.max(0, Math.min(1, i - i0)), v = (jj) => a[jj * d.n + i0] * (1 - g) + a[jj * d.n + i1] * g; return v(j0) * (1 - f) + v(j1) * f; }, one = (a, j) => { const k = Math.min(a.length - 1, j | 0), m = Math.min(a.length - 1, k + 1); return a[k] + (a[m] - a[k]) * Math.min(1, j - k); };
function place() {
  const w = box.clientWidth, h = canvas.clientHeight, pr = Math.min(2, devicePixelRatio); if (w !== vw || h !== vh) { vw = w; vh = h; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); }
  const a = w / h; gap = a > 1.5 ? 5.9 : 4.7; const need = a > 1.5 ? 24 : 18.6; cam.aspect = a; const dist = Math.max(48, need / 2 / Math.tan(5.5 * Math.PI / 180) / a); cam.position.set(.9, dist * .19, dist); cam.lookAt(.9, .55, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  cores.forEach((c, i) => { c.g.position.x = (i ? 1 : -1) * gap; });
}
const c0 = () => cores[0].u.cut.value;
function draw() {
  if (!D) return; place(); const wide = 3.1;
  cores.forEach((c, i) => {
    const d = D[i], j = Math.min(t, d.N - 1), over = t > d.N - 1; for (let k = 0; k < 128; k++) { const x = k / 127 * (d.n - 1); c.data[k * 4] = at(d, d.T, j, x) / 3000; c.data[k * 4 + 1] = at(d, d.char, j, x); c.data[k * 4 + 2] = 0; c.data[k * 4 + 3] = Math.min(1, Math.sqrt(at(d, d.gas, j, x) / .02)); } c.tex.needsUpdate = true;
    c.u.time.value = last / 1000; c.u.Ts.value = one(d.Ts, j); c.u.cut.value = one(d.cut, j) / (d.n * d.dx) * L; c.top.position.y = L / 2 - c.u.cut.value; c.fire.position.y = L / 2 + 2.2 - c.u.cut.value; c.u.glow.value = over ? 0 : Math.min(1.25, (one(d.q, j) / 1.1e6) ** .55);
    for (let k = 0; k <= c.N; k++) { const y = L / 2 - k / c.N * L, p = at(d, d.p, j, k / c.N * d.n - .5) / ref * wide / 1.55, o = k * 6; c.P.set([W / 2 + .32, y, DEEP / 2, W / 2 + .32 + Math.max(0, p), y, DEEP / 2], o); } c.geo.attributes.position.needsUpdate = true;
    const s = $("#core" + i), v = new THREE.Vector3(c.g.position.x - W / 2, L / 2 + .0, DEEP / 2).project(cam), b = new THREE.Vector3(c.g.position.x - W / 2, -L / 2 - .3, DEEP / 2).project(cam), r = new THREE.Vector3(c.g.position.x + W / 2 + .32, -L / 2, DEEP / 2).project(cam); s.style.left = (v.x + 1) / 2 * vw + "px"; s.style.top = (1 - b.y) / 2 * vh + 8 + "px"; s.style.width = (r.x - v.x) / 2 * vw + 150 + "px";
    const depth = over ? (i === 0 || t > 818 ? "Landed" : "Under parachutes") : `${Math.round(one(d.Ts, j) - 273).toLocaleString()} °C at the surface`; s.querySelector("p").innerHTML = `${depth}<br>Gas pressure <b>${(one(d.over, j) / ref).toFixed(2)}×</b>`;
  });
  { const d = D[0], j = Math.min(t, d.N - 1), at2 = (k) => { let q = 0; while (q < d.n - 1 && d.char[Math.floor(j) * d.n + q] > k) q++; return q / d.n * L; }, a = at2(.5), top = c0(), Y = (y) => (1 - new THREE.Vector3(cores[0].g.position.x - W / 2, L / 2 - y, DEEP / 2).project(cam).y) / 2 * vh, x = (new THREE.Vector3(cores[0].g.position.x - W / 2, 0, DEEP / 2).project(cam).x + 1) / 2 * vw; for (const [id, y, on] of [["tchar", (top + a) / 2, a - top > .55], ["tfresh", (a + L) / 2, true], ["twall", L + .16, true]]) { const e = $("#" + id); e.style.opacity = on ? 1 : 0; e.style.right = vw - x + 14 + "px"; e.style.top = Y(y) - 10 + "px"; } const g = $("#tgas"), gx = (new THREE.Vector3(cores[0].g.position.x + W / 2 + .4, 0, DEEP / 2).project(cam).x + 1) / 2 * vw; g.style.left = gx + "px"; g.style.top = Y(L) + 8 + "px"; }
  renderer.render(scene, cam); graph(); const m = Math.floor(t / 60), s = String(Math.floor(t % 60)).padStart(2, "0"); $("#when").textContent = `${m}:${s}`; if (document.activeElement !== $("#scrub") || play) $("#scrub").value = t;
}
function graph() {
  const w = chart.clientWidth, h = chart.clientHeight, k = Math.min(2, devicePixelRatio); if (chart.width !== Math.round(w * k)) { chart.width = Math.round(w * k); chart.height = Math.round(h * k); } const x = chart.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); const X = (s) => s / 950 * w, half = h * .43, top = Math.max(1, D[0].best.p / ref) * 1.12;
  x.font = "14px Barlow"; x.fillStyle = "#b9b6b0"; x.fillText("Heating", 0, 13); x.fillText("Gas pressure inside", 0, half + 27);
  D.forEach((d, i) => { const Q = 2.9e6, y0 = half, yb = h - 20; x.strokeStyle = COL[i]; x.lineWidth = 2.4; for (const [a, b, c, e] of [[d.q, Q, y0, half - 20], [d.over, ref * top, yb, h - half - 52]]) { x.beginPath(); for (let s = 0; s < d.N; s += 2) { let m = 0, k = 0; for (let g = Math.max(0, s - 6); g <= Math.min(d.N - 1, s + 6); g++) { m += a[g]; k++; } x[s ? "lineTo" : "moveTo"](X(s), c - Math.min(1, m / k / b) * e); } x.stroke(); } const bx = X(d.best.t), by = yb - d.best.p / (ref * top) * (h - half - 52); x.fillStyle = COL[i]; x.beginPath(); x.arc(bx, by, 5, 0, 7); x.fill(); x.font = "600 15px Barlow"; x.fillText(`${(d.best.p / ref).toFixed(2)}×`, bx, by - 10); x.font = "14px Barlow"; });
  x.strokeStyle = "rgba(244,238,228,.22)"; x.lineWidth = 1; for (const y of [half, h - 20]) { x.beginPath(); x.moveTo(0, y + .5); x.lineTo(w, y + .5); x.stroke(); } x.fillStyle = "#b9b6b0"; for (let m = 0; m <= 15; m += w < 600 ? 5 : 3) { x.textAlign = m ? "center" : "left"; x.fillText(m ? `${m} min` : "First air", X(m * 60), h - 4); } x.textAlign = "left"; x.fillStyle = "#f4eee4"; x.fillRect(X(t) - 1, 0, 2, h - 20);
}
function words() {
  const [a, b] = D, m = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`, x = a.best.p / b.best.p;
  $("#verdict").innerHTML = mode === "sealed" ? `<b>${x.toFixed(1)} times the pressure.</b> Between the two dips, Artemis I's shield keeps cooking slowly under a cooling surface. That char stays sealed. When the second dip heats it again, new gas is trapped underneath. The pressure peaks ${m(a.best.t)} after first air.` : `<b>Almost no difference.</b> If all char leaks equally well, both shields peak in the first ${Math.round(Math.max(a.best.t, b.best.t) / 10) * 10} seconds, when heating is fiercest, and the hop adds only ${Math.round((x - 1) * 100)}%. The hop is a problem only for a shield that seals.`;
}
document.querySelectorAll("[data-char]").forEach((b) => { b.onclick = () => pick(b.dataset.char); });
$("#scrub").oninput = (e) => { t = +e.target.value; play = false; $("#run").textContent = "Play"; draw(); }; $("#run").onclick = () => { if (t > 940) t = 0; play = !play; $("#run").textContent = play ? "Pause" : "Play"; };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let visible = false, first = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !D) pick(mode); if (visible && first && D) { first = false; if (!calm) $("#run").click(); } }, { threshold: .15 }).observe(box);
function loop(now) { requestAnimationFrame(loop); if (!visible || !D) return; const dt = Math.min(.05, (now - last) / 1000); last = now; if (play) { t += dt * 32; if (t >= 948) { t = 948; play = false; $("#run").textContent = "Play again"; } } if (play || !calm) draw(); }
requestAnimationFrame(loop); addEventListener("resize", () => D && draw()); window.Cores = { pick, set(s) { t = s; play = false; first = false; $("#run").textContent = "Play"; if (!D) pick(mode); draw(); } };
})();
