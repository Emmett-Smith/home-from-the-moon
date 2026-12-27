/* Drawing: the Earth and its air by ray casting, lines on the globe, and the capsule with its plasma. three.js only talks to the graphics card. */
(() => {
const R = window.Reentry, KM = 1 / 1000, { unit, cross, dot, sub, add, mul, len } = R;
const canvas = document.querySelector("#gl"), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: /shot/.test(location.search) });
renderer.autoClear = false; const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const map = new THREE.Texture(); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; const img = new Image(); img.onload = () => { map.image = img; map.needsUpdate = true; }; img.src = window.EARTH_JPG;

/* ---------- Earth: one full-screen shader. Units km, camera at the origin of its own ray. ---------- */
const NOISE = `
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<8;i++){if(i>=o)break;s+=a*n3(p);p=p*2.03+17.1;a*=.5;}return s;}`;
const earthU = { map: { value: map }, eye: { value: new THREE.Vector3() }, high: { value: 100 }, fwd: { value: new THREE.Vector3() }, rgt: { value: new THREE.Vector3() }, upv: { value: new THREE.Vector3() }, tanv: { value: new THREE.Vector2() }, shift: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector3(1, 0, 0) }, flat2: { value: 0 }, glow: { value: new THREE.Vector4() }, glowCol: { value: new THREE.Color() } };
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: earthU, depthTest: false, depthWrite: false,
  vertexShader: `varying vec2 uvv; void main(){uvv=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `precision highp float; varying vec2 uvv; uniform sampler2D map; uniform vec3 eye,fwd,rgt,upv,sun; uniform vec2 tanv,shift; uniform float high,flat2; uniform vec4 glow; uniform vec3 glowCol;
  const float RE=6371.; ${NOISE}
  /* distance to a shell h km up, from height "high": the difference form keeps precision near the ground */
  vec2 shell(vec3 o,vec3 d,float h){float b=dot(o,d),c=(high-h)*(2.*RE+high+h),q=b*b-c;if(q<0.)return vec2(-1.);q=sqrt(q);float t=b>0.?-b-q:-b+q;float u=c/t;return t<u?vec2(t,u):vec2(u,t);}
  float air(float z,float mu){ /* air mass toward direction mu from height z */ float x=max(mu,-.12);return exp(-z/8.)*(1./(x+.15*pow(max(93.9-degrees(acos(clamp(x,-1.,1.))),.6),-1.253)));}
  void main(){
    vec3 d=normalize(fwd+rgt*(uvv.x*tanv.x+shift.x)+upv*(uvv.y*tanv.y+shift.y)),o=eye; vec3 col=vec3(0.); float mu0=dot(normalize(o),sun);
    vec2 g=shell(o,d,0.),a=shell(o,d,75.); float far=1e9; bool hit=g.x>0.;
    if(!hit){ /* stars */ vec3 q=d*210.,c=floor(q);float r=h13(c);if(r>.9955&&(high>45.||mu0<-.05)){vec3 p=c+.5+.3*(vec3(h13(c+3.),h13(c+5.),h13(c+7.))-.5);float s=length(q-p);col+=vec3(1.,.96,.9)*smoothstep(.22,.0,s)*(.25+.75*h13(c+9.));}
      float sd=dot(d,sun);col+=vec3(1.,.93,.82)*(smoothstep(.99988,.99996,sd)*6.+pow(max(sd,0.),900.)*.5);}
    if(hit){ far=g.x; vec3 p=o+d*g.x,n=normalize(p); vec2 uv=vec2(atan(n.y,n.x)/6.2831853+.5,asin(clamp(n.z,-1.,1.))/3.14159265+.5);
      vec2 dx=dFdx(uv),dy=dFdy(uv); if(abs(dx.x)>.5)dx.x-=sign(dx.x); if(abs(dy.x)>.5)dy.x-=sign(dy.x); vec3 base=textureGrad(map,uv,dx,dy).rgb; float sea=smoothstep(.02,.1,base.b-max(base.r,base.g)*.92);
      base=mix(base,base*vec3(.55,.75,1.)+vec3(0.,.004,.012),sea); float mu=dot(n,sun),day=smoothstep(-.12,.22,mu); vec3 light=mix(vec3(.9,.42,.2),vec3(1.,.97,.92),smoothstep(-.02,.3,mu))*max(mu,0.)*1.25+vec3(.10,.15,.26)*day+vec3(.006,.009,.016);
      vec3 s=base*light; float c0m=0.; vec3 hv=normalize(sun-d); s+=sea*vec3(1.,.8,.55)*pow(max(dot(n,hv),0.),260.)*1.1*smoothstep(0.,.1,mu);
      /* clouds: broad weather systems first, then finer texture close up */
      vec2 cs=shell(o,d,9.); if(cs.x>0.&&high>9.){vec3 cp=o+d*cs.x,cn=normalize(cp);float fine=clamp(1.-cs.x/2600.,0.,1.);
        vec3 w=cn*9.+vec3(fbm(cn*7.,4),fbm(cn*7.+40.,4),fbm(cn*7.+80.,4))*2.6;float big=fbm(w,5)+.16*smoothstep(.25,.0,abs(cn.z-.09))-.10*smoothstep(.0,.25,abs(cn.z)-.2)*step(abs(cn.z),.6);
        float det=fbm(cn*180.+w*2.,5)*.55+(fine>.01?fbm(cn*1500.,4)*.45*fine+.22*(1.-fine):.22);float c=smoothstep(.50,.86,big+.42*(det-.45));
        float cm=dot(cn,sun),e=.03;float sh=clamp((fbm(cn*180.+w*2.+sun*1.3,3)-fbm(cn*180.+w*2.,3))*2.2,-.4,.4);
        vec3 cl=mix(vec3(1.,.50,.27),vec3(1.,.98,.95),smoothstep(-.02,.22,cm))*max(cm+.06,0.)*1.25*(1.-sh)+vec3(.13,.18,.29)*smoothstep(-.14,.2,cm)+vec3(.007,.01,.017);s=mix(s,cl,c*.93);c0m=c;}
      /* light the plasma throws on the clouds below */
      s+=glowCol*glow.w/(1.+pow(length(p-glow.xyz)/90.,2.)*3.)*.12; if(flat2>.5){ /* map mode: even, dark, with a faint grid every 10 degrees */ float lum=clamp(c0m,0.,1.); vec3 ll=base*.42*vec3(.8,.95,1.15)+vec3(.012,.02,.036)+lum*.055; vec2 g2=vec2(uv.x*36.,(asin(clamp(n.z,-1.,1.))/3.14159265)*18.); vec2 fw=max(fwidth(g2),1e-5); if(fw.x>.5)fw.x=.02; vec2 gl=1.-smoothstep(.6,1.5,abs(fract(g2-.5)-.5)/fw); s=ll*(.55+.45*smoothstep(-.1,.2,mu))+vec3(.10,.14,.19)*max(gl.x,gl.y)*.35; } col=s; }
    if(a.y>0.){ /* the air itself, lit by the sun along the ray */ float t0=max(a.x,0.),t1=min(a.y,far),st=(t1-t0)/18.; vec3 sum=vec3(0.),tr=vec3(1.); const vec3 br=vec3(.0058,.0135,.0331)*1.0; float c0=dot(d,sun),ph=.0597*(1.+c0*c0),mie=.006*pow(max(0.,.5+.5*c0),18.);
      for(int i=0;i<18;i++){float t=t0+(float(i)+.5)*st;vec3 p=o+d*t;float r=length(p),z=max(0.,r-RE),de=exp(-z/8.);float m=dot(p/r,sun);float low=r*sqrt(max(0.,1.-m*m))-RE;float vis=m>0.?1.:smoothstep(-12.,18.,low);vec3 sunT=exp(-br*8.*min(air(z,m),60.));vec3 od=br*de*st;sum+=tr*od*(ph*14.*vec3(1.)+mie*30.)*sunT*vis;tr*=exp(-od);} if(flat2>.5){sum*=.22;tr=mix(tr,vec3(1.),.6);} col=col*tr+sum; }
    col=col*1.5; col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14); gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.); }` }));
quad.frustumCulled = false; const earthScene = new THREE.Scene(); earthScene.add(quad); const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/* ---------- lines on the globe with a real pixel width, hidden behind the Earth ---------- */
const HIDE = `float hidden(vec3 p,vec3 e){vec3 d=p-e;float L=length(d);d/=L;float b=dot(e,d);float c=dot(e,e)-6368.*6368.;float q=b*b-c;if(q<0.)return 0.;float t=-b-sqrt(q);return t>0.&&t<L-8.?1.:0.;}`;
const lineU = { res: { value: new THREE.Vector2(1, 1) }, eye: { value: new THREE.Vector3() } }, lineScene = new THREE.Scene();
function ribbon(color, width, opt = {}) {                       // points in km from the Earth's center; a: brightness from 0 to 1
  const cap = opt.cap || 1200, P = new Float32Array(cap * 6), A = new Float32Array(cap * 6), B = new Float32Array(cap * 6), S = new Float32Array(cap * 2), G = new Float32Array(cap * 2), I = []; for (let i = 0; i < cap - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [["position", P, 3], ["prev", A, 3], ["next", B, 3], ["side", S, 1], ["lit", G, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, n)); g.setIndex(I);
  const u = { ...lineU, color: { value: new THREE.Color(color) }, width: { value: width }, opacity: { value: opt.opacity ?? 1 }, off: { value: new THREE.Vector3() }, dash: { value: opt.dash || 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: opt.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec3 prev,next;attribute float side,lit;uniform vec2 res;uniform float width;uniform vec3 eye,off;varying float vL,vS;varying vec3 vP;
      vec2 scr(vec4 c){return c.xy/max(c.w,1e-4)*res*.5;} void main(){vec4 c=projectionMatrix*viewMatrix*vec4(position-eye,1.),a=projectionMatrix*viewMatrix*vec4(prev-eye,1.),b=projectionMatrix*viewMatrix*vec4(next-eye,1.);vec2 d=scr(b)-scr(a);float l=length(d);d=l>1e-5?d/l:vec2(1.,0.);c.xy+=vec2(-d.y,d.x)*side*width/res*c.w;gl_Position=c;vL=lit;vS=side;vP=position;}`,
    fragmentShader: `uniform vec3 color,eye;uniform float opacity;varying float vL,vS;varying vec3 vP;${HIDE} void main(){if(hidden(vP,eye)>.5)discard;gl_FragColor=vec4(color,opacity*vL*(1.-smoothstep(.55,1.,abs(vS))));}` })); m.frustumCulled = false; lineScene.add(m);
  let n = 0; const put = (i, p, a) => { for (const s of [0, 1]) { const k = (i * 2 + s) * 3; P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = p[2]; S[i * 2 + s] = s ? 1 : -1; G[i * 2 + s] = a; } };
  return { mesh: m, u, get n() { return n; }, set(pts, lit) { n = Math.min(cap, pts.length); for (let i = 0; i < n; i++) put(i, pts[i], lit ? lit(i, n) : 1); for (let i = 0; i < n; i++) for (const s of [0, 1]) for (let j = 0; j < 3; j++) { A[(i * 2 + s) * 3 + j] = P[Math.max(0, i - 1) * 6 + j]; B[(i * 2 + s) * 3 + j] = P[Math.min(n - 1, i + 1) * 6 + j]; } for (const k in g.attributes) g.attributes[k].needsUpdate = true; g.setDrawRange(0, Math.max(0, n - 1) * 6); }, upto(k) { g.setDrawRange(0, Math.max(0, Math.min(n, k) - 1) * 6); } };
}

/* ---------- capsule, in meters. Its long axis is +y, heat shield down ---------- */
const ship = new THREE.Scene(), craft = new THREE.Group(); ship.add(craft); const sunLight = new THREE.DirectionalLight(0xffffff, 3), fill = new THREE.HemisphereLight(0x9ec4ff, 0x14202c, .5), fire = new THREE.PointLight(0xff8a4c, 0, 0, 0); ship.add(sunLight, fill, craft); fire.position.set(0, -3.4, 0); craft.add(fire);
function skin() {                                               // metal tape panels, windows, thruster ports and hatch, painted on a canvas
  const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const x = c.getContext("2d"), r = R.rng(4); x.fillStyle = "#b9bcbd"; x.fillRect(0, 0, 2048, 1024);
  for (let j = 0; j < 22; j++) for (let i = 0; i < 64; i++) { const v = 172 + r.u() * 46 | 0; x.fillStyle = `rgb(${v},${v + 1},${v + 1 - r.u() * 9 | 0})`; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 46.5 + 1, 30.5, 45); }
  const char = x.createLinearGradient(0, 1024, 0, 0); char.addColorStop(0, "rgba(38,26,19,.95)"); char.addColorStop(.16, "rgba(74,50,35,.62)"); char.addColorStop(.5, "rgba(90,66,48,.2)"); char.addColorStop(1, "rgba(60,48,40,.12)"); x.fillStyle = char; x.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 260; i++) { const a = r.u() * 2048, h = 200 + r.u() * 800; const g = x.createLinearGradient(0, 1024, 0, 1024 - h); g.addColorStop(0, `rgba(24,15,10,${.12 + r.u() * .2})`); g.addColorStop(1, "rgba(24,15,10,0)"); x.fillStyle = g; x.fillRect(a, 1024 - h, 5 + r.u() * 26, h); }
  const win = (u, v, w, h) => { x.fillStyle = "#4a4d50"; x.beginPath(); x.roundRect(u - w / 2 - 9, v - h / 2 - 9, w + 18, h + 18, 16); x.fill(); x.fillStyle = "#080b10"; x.beginPath(); x.roundRect(u - w / 2, v - h / 2, w, h, 10); x.fill(); x.fillStyle = "rgba(150,190,230,.16)"; x.fillRect(u - w / 2 + 5, v - h / 2 + 5, w * .4, h * .3); };
  win(1024, 560, 80, 88); win(840, 470, 62, 120); win(1208, 470, 62, 120); win(560, 600, 74, 74); win(1488, 600, 74, 74); x.strokeStyle = "rgba(20,20,22,.8)"; x.lineWidth = 5; x.strokeRect(924, 440, 200, 330); x.fillStyle = "#121315"; for (const u of [300, 340, 1700, 1740, 40, 80]) { x.beginPath(); x.arc(u, 800, 11, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const prof = (pts) => pts.map((p) => new THREE.Vector2(p[0], p[1])), cone = [[1.955, 0], [1.93, .12], [1.84, .26]]; for (let i = 1; i <= 8; i++) cone.push([1.84 - (1.84 - .68) * i / 8, .26 + 1.92 * i / 8]); cone.push([.62, 2.27], [.5, 2.33], [.42, 2.62], [.40, 2.66], [0, 2.68]);
const body = new THREE.Mesh(new THREE.LatheGeometry(prof(cone), 96), new THREE.MeshStandardMaterial({ map: skin(), metalness: .55, roughness: .42 })); craft.add(body);
const dish = [[0, -.42]]; for (let i = 1; i <= 24; i++) { const a = i / 24 * .418; dish.push([4.69 * Math.sin(a), 4.69 - .42 - 4.69 * Math.cos(a)]); } dish.push([1.955, 0]);
const hotU = { heat: { value: 0 }, sunv: { value: new THREE.Vector3() }, time: { value: 0 } };
const shield = new THREE.Mesh(new THREE.LatheGeometry(prof(dish), 96), new THREE.ShaderMaterial({ uniforms: hotU, side: THREE.DoubleSide, vertexShader: `varying vec3 n,p;void main(){n=normalize(mat3(modelMatrix)*normal);p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform float heat;uniform vec3 sunv;varying vec3 n,p;${NOISE} void main(){float r=length(p.xz)/1.95,g=fbm(p*5.,4);float T=heat*(.86+.16*r)*(.93+.14*g);vec3 hot=vec3(smoothstep(.18,.62,T),smoothstep(.38,.95,T)*.86,smoothstep(.62,1.15,T)*.8)*(.10+.62*T*T*(.72+.5*g));vec3 c=vec3(.085,.07,.06)*(.5+g)*(.15+max(0.,-dot(normalize(n),sunv)))+hot;gl_FragColor=vec4(pow(c/(1.+c*.6),vec3(1./2.2)),1.);}` })); craft.add(shield);

/* Orion: 5 m across, blunter nose, darker tiles with a silver coat, and a shield made of about 180 blocks */
const orion = new THREE.Group(); orion.visible = false; craft.add(orion);
{ const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const x = c.getContext("2d"), r = R.rng(9); x.fillStyle = "#8d9196"; x.fillRect(0, 0, 2048, 1024);
  for (let j = 0; j < 19; j++) for (let i = 0; i < 64; i++) { const v = 146 + r.u() * 62 | 0; x.fillStyle = `rgb(${v},${v + 2},${v + 6})`; x.fillRect(i * 32 + 1.2, j * 54 + 1.2, 29.8, 51.6); }
  const g = x.createLinearGradient(0, 1024, 0, 0); g.addColorStop(0, "rgba(34,24,18,.92)"); g.addColorStop(.12, "rgba(60,44,34,.5)"); g.addColorStop(.5, "rgba(70,56,46,.12)"); g.addColorStop(1, "rgba(50,44,40,.1)"); x.fillStyle = g; x.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 300; i++) { const a = r.u() * 2048, h = 120 + r.u() * 760, q = x.createLinearGradient(0, 1024, 0, 1024 - h); q.addColorStop(0, `rgba(20,14,10,${.08 + r.u() * .2})`); q.addColorStop(1, "rgba(20,14,10,0)"); x.fillStyle = q; x.fillRect(a, 1024 - h, 4 + r.u() * 20, h); }
  for (const [u, v, w, h] of [[900, 520, 70, 92], [1148, 520, 70, 92], [760, 560, 58, 70], [1288, 560, 58, 70]]) { x.fillStyle = "#33373c"; x.beginPath(); x.roundRect(u - w / 2 - 9, v - h / 2 - 9, w + 18, h + 18, 20); x.fill(); x.fillStyle = "#07090d"; x.beginPath(); x.roundRect(u - w / 2, v - h / 2, w, h, 14); x.fill(); x.fillStyle = "rgba(160,200,240,.2)"; x.fillRect(u - w / 2 + 6, v - h / 2 + 6, w * .36, h * .3); }
  x.fillStyle = "#0e0f11"; for (const u of [420, 470, 1600, 1650, 40, 90, 1980]) for (const v of [770, 812]) { x.beginPath(); x.arc(u, v, 10, 0, 7); x.fill(); } x.strokeStyle = "rgba(15,16,18,.8)"; x.lineWidth = 5; x.strokeRect(1500, 420, 170, 260);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const pts = [[2.49, .0], [2.505, .12], [2.47, .26], [2.38, .38]]; for (let i = 1; i <= 8; i++) pts.push([2.38 - 1.42 * i / 8, .38 + 2.23 * i / 8]); pts.push([.93, 2.68], [.86, 2.72], [.84, 2.98], [.8, 3.03], [0, 3.05]);
  orion.add(new THREE.Mesh(new THREE.LatheGeometry(prof(pts), 128), new THREE.MeshStandardMaterial({ map: t, metalness: .62, roughness: .36 })));
  const d = [[0, -.54]]; for (let i = 1; i <= 24; i++) { const a = i / 24 * .4; d.push([6.03 * Math.sin(a), 6.03 - .54 - 6.03 * Math.cos(a)]); } d.push([2.44, -.03], [2.49, .0]); const m = shield.material.clone(); m.uniforms = hotU;
  m.fragmentShader = m.fragmentShader.replace("float r=length(p.xz)/1.95,", "float r=length(p.xz)/2.5; vec2 bl=p.xz/vec2(.33,.31);bl.x+=.5*mod(floor(bl.y),2.);vec2 bf=abs(fract(bl)-.5);float seam=smoothstep(.455,.49,max(bf.x,bf.y)),tone=h13(vec3(floor(bl),1.));float ").replace("(.93+.14*g);", "(.93+.14*g)*(.955+.075*tone)*(1.-.07*seam);").replace("vec3(.085,.07,.06)*(.5+g)", "vec3(.16,.125,.10)*(.5+g)*(.75+.5*tone)*(1.-.6*seam)"); orion.add(new THREE.Mesh(new THREE.LatheGeometry(prof(d), 128), m)); }
const gasBox = new THREE.Group(); craft.add(gasBox);
/* glowing gas: a cap in front of the shield, a sheath round the sides and a long wake, all additive */
const gasU = { power: { value: 0 }, white: { value: 0 }, time: { value: 0 }, tint: { value: new THREE.Color(1, .5, .3) } };
const gasFrag = (body) => `uniform float power,white,time;uniform vec3 tint;varying vec3 n,e,p;varying vec2 q;${NOISE} void main(){float f=abs(dot(normalize(n),normalize(e)));${body}}`;
const gasVert = `varying vec3 n,e,p;varying vec2 q;void main(){vec4 v=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-v.xyz;p=position;q=uv;gl_Position=projectionMatrix*v;}`;
const gas = (geo, frag) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: gasU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: gasVert, fragmentShader: gasFrag(frag) })); gasBox.add(m); return m; };
const capPts = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * .52; capPts.push([4.75 * Math.sin(a), 4.75 - .60 - 4.75 * Math.cos(a) + .55 * (i / 30) ** 5]); }
gas(new THREE.LatheGeometry(prof(capPts), 96), `float r=length(p.xz)/2.36;float edge=pow(1.-f,1.4);float w=.8+.35*n3(vec3(p.xz*2.,time*9.));float a=power*(.03+.95*edge)*w*(1.-smoothstep(.86,1.,r));vec3 c=mix(tint,vec3(1.,.93,.86),clamp(white*.3+edge*.35,0.,1.));gl_FragColor=vec4(c*a,1.);`);
for (const [k, L, w0, w1, s] of [[0, 9, 2.12, 1.2, 1], [1, 22, 2.3, 2.1, .55], [2, 52, 2.0, 3.6, .3]]) { const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, neck = Math.exp(-(((t * L) - 5.5) ** 2) / 14); pts.push([w0 + (w1 - w0) * t - neck * (k ? .75 : .5), -.05 + t * L]); }
  gas(new THREE.LatheGeometry(prof(pts), 64), `float t=q.y;float an=q.x*6.2831853;vec3 s=vec3(cos(an)*2.6,sin(an)*2.6,t*${(L * .22).toFixed(1)}-time*${(9 + k * 4).toFixed(1)});float st=n3(s)*.55+n3(s*vec3(3.4,3.4,1.6)+7.)*.45;st=smoothstep(.28,.85,st);float a=power*${s.toFixed(2)}*(st*1.15+.10)*pow(1.-t,${k ? "1.5" : "1.1"})*smoothstep(.0,.03,t)*(.35+.65*pow(f,.7));vec3 c=mix(tint*vec3(1.,.72,.62),mix(tint,vec3(1.,.86,.92),white*.6),pow(1.-t,3.));gl_FragColor=vec4(c*a,1.);`); }

/* parachutes */
const chutes = new THREE.Group(); craft.add(chutes); chutes.visible = false;
{ const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const x = c.getContext("2d"); for (let i = 0; i < 32; i++) { x.fillStyle = i % 4 < 2 ? "#d8512f" : "#efe9df"; x.fillRect(i * 32, 0, 32, 256); } x.fillStyle = "rgba(20,20,20,.55)"; for (let j = 1; j < 11; j++) x.fillRect(0, j * 23, 1024, j < 4 ? 5 : 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  for (let k = 0; k < 3; k++) { const g = new THREE.Group(), pts = []; for (let i = 0; i <= 20; i++) { const a = i / 20 * 1.62; pts.push([12 * Math.sin(a), 7.5 * Math.cos(a)]); } const top = new THREE.Mesh(new THREE.LatheGeometry(prof(pts), 64), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: .9 })); top.position.y = 46; g.add(top); const L = []; for (let i = 0; i < 32; i++) { const a = i / 32 * 6.2832; L.push(0, 2.6, 0, 11.95 * Math.cos(a), 45.7, 11.95 * Math.sin(a)); } const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(L), 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xcfc8bd, transparent: true, opacity: .45 }))); g.rotation.set(.27 * Math.cos(k * 2.094), 0, .27 * Math.sin(k * 2.094)); chutes.add(g); } }

/* ---------- soft glow: draw the hot parts small, blur, add ---------- */
const mk = (d) => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: d }), g1 = mk(true), g2 = mk(false), blurU = { t: { value: null }, d: { value: new THREE.Vector2() }, k: { value: 1 } };
const pass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: blurU, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `uniform sampler2D t;uniform vec2 d;uniform float k;varying vec2 q;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-7;i<=7;i++){float a=exp(-float(i*i)/22.);s+=min(texture2D(t,q+d*float(i)).rgb,4.)*a;w+=a;}gl_FragColor=vec4(s/w*k,1.);}` })); pass.frustumCulled = false; const passScene = new THREE.Scene(); passScene.add(pass);

const shipCam = new THREE.PerspectiveCamera(40, 1, .3, 4000), geoCam = new THREE.PerspectiveCamera(40, 1, .05, 60000); let W = 0, H = 0, sharp = 1.75, was = 0, slow = 0;
function pace(dt) { slow += (dt - slow) * .03; if (slow > .024 && sharp > 1) { sharp = Math.max(1, sharp - .25); slow = .016; } }   // fewer pixels on slower machines
function size() { const w = canvas.clientWidth, h = canvas.clientHeight, pr = Math.min(devicePixelRatio, sharp); if (w === W && h === H && pr === was) return; was = pr; W = w; H = h; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); g1.setSize(w / 3 | 0, h / 3 | 0); g2.setSize(w / 3 | 0, h / 3 | 0); }
/* Draw one view. eye in km from the Earth's center, look: unit forward, up; box in css pixels from the top left; off shifts the picture's center */
function globe(eye, look, up, fov, box, off = [0, 0], flat = false) {
  earthU.flat2.value = flat ? 1 : 0;
  const [x, y, w, h] = box, r = unit(cross(look, up)), u = cross(r, look), t = Math.tan(fov * R.RAD / 2); renderer.setViewport(x, H - y - h, w, h); renderer.setScissor(x, H - y - h, w, h); renderer.setScissorTest(true);
  const e = earthU; e.eye.value.set(...eye); e.high.value = len(eye) - 6371; e.fwd.value.set(...look); e.rgt.value.set(...r); e.upv.value.set(...u); e.tanv.value.set(t * w / h, t); e.shift.value.set(off[0] * t * w / h, off[1] * t); renderer.render(earthScene, flatCam);
  geoCam.fov = fov; geoCam.aspect = w / h; geoCam.position.set(0, 0, 0); geoCam.up.set(...u); geoCam.lookAt(...look); if (off[0] || off[1]) geoCam.setViewOffset(w, h, off[0] * w / 2, -off[1] * h / 2, w, h); else geoCam.clearViewOffset(); geoCam.updateProjectionMatrix(); geoCam.updateMatrixWorld(); lineU.eye.value.set(...eye); lineU.res.value.set(w, h); renderer.render(lineScene, geoCam);
}
function capsule(state, look, up, fov, dist, box, off) {        // the same direction as the globe view, with the capsule `dist` meters away
  const [x, y, w, h] = box; craft.quaternion.copy(state.q); const c = shipCam; c.fov = fov; c.aspect = w / h; c.position.copy(V3(mul(look, -dist))).add(state.look || new THREE.Vector3()); c.up.set(...up); c.lookAt(...c.position.clone().add(V3(look)).toArray()); c.setViewOffset(w, h, off[0] * w / 2, -off[1] * h / 2, w, h); c.updateProjectionMatrix();
  sunLight.position.copy(V3(state.sun)).multiplyScalar(100); sunLight.intensity = 3.4 * state.day; fill.intensity = .10 + .8 * state.day; fire.intensity = 3 * gasU.power.value; fire.color.copy(gasU.tint.value); hotU.sunv.value.copy(V3(state.sun));
  renderer.clearDepth(); renderer.render(ship, c);
  if (gasU.power.value > .01) { renderer.setScissorTest(false); renderer.setRenderTarget(g1); renderer.setClearColor(0, 1); renderer.clear(); chutes.visible = false; renderer.render(ship, c); blurU.t.value = g1.texture; for (const [to, d, k] of [[g2, [1.6 / g1.width, 0], 1], [null, [0, 1.6 / g1.height], .42]]) { renderer.setRenderTarget(to); if (to) renderer.clear(); else { renderer.setViewport(x, H - y - h, w, h); } blurU.d.value.set(...d); blurU.k.value = k; renderer.render(passScene, flatCam); blurU.t.value = g2.texture; } renderer.setRenderTarget(null); }
}
function setOrion(on) { orion.visible = on; body.visible = shield.visible = !on; gasBox.scale.setScalar(on ? 1.28 : 1); }
window.Stage = { orion: setOrion, renderer, ribbon, globe, capsule, size, pace, craft, chutes, gasU, hotU, earthU, lineScene, geoCam, V3, get W() { return W; }, get H() { return H; } };
})();
