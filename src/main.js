// Gece Virajı: mobil neon yarış oyunu (three.js)
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const store = {
  get(k, d) { try { const v = localStorage.getItem('gv.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('gv.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }
};
const DEMO = /[?&]demo\b/.test(location.search);
const fmt = t => { if (!isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
const vib = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not allowed */ } };

// ---------------------------------------------------------------- settings
const LAPS = 3, ROAD = 8, CURB = 1.4, WALL = 11, LIMIT = WALL - 1.05;
const VMAX = 64, VBOOST = 84;
const COLORS = [0xff2d55, 0x2ec5ff, 0xffcf1a, 0x3dff8a];
const AI_DEFS = [
  { name: 'Volt', color: 0x9b5cff, skill: 0.985 },
  { name: 'Kor', color: 0xff8a1f, skill: 0.97 },
  { name: 'Buz', color: 0xe8f4ff, skill: 0.955 },
  { name: 'Zehir', color: 0xb6ff2e, skill: 0.94 },
  { name: 'Gölge', color: 0x5560ff, skill: 0.925 }
];
const opts = {
  color: store.get('color', 0),
  autoGas: store.get('autoGas', true),
  tilt: false,
  sfx: store.get('sfx', true),
  music: store.get('music', true)
};

// ---------------------------------------------------------------- renderer
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').textContent = 'Bu cihazda 3B grafik (WebGL) açılamadı. Başka bir tarayıcıyla deneyebilirsin.';
  throw e;
}
const MAX_PR = Math.min(window.devicePixelRatio || 1, 2);
let pr = Math.min(MAX_PR, 1.75);
renderer.setPixelRatio(pr);
const scene = new THREE.Scene();
const FOG = new THREE.Color(0x2a1140);
scene.background = FOG.clone();
scene.fog = new THREE.Fog(FOG, 90, 720);
const camera = new THREE.PerspectiveCamera(70, 1, 0.5, 3200);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xa58cff, 0x2a0f3a, 1.7));
const sunLight = new THREE.DirectionalLight(0xffb48c, 2.4);
sunLight.position.set(-30, 60, -100);
scene.add(sunLight);
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  return t;
}
const radialTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

// ---------------------------------------------------------------- track
const CTRL = [[0, 0], [0, -150], [15, -230], [70, -270], [140, -255], [175, -200], [150, -140], [165, -80], [225, -55], [275, -90], [320, -50], [310, 30], [255, 75], [190, 60], [140, 100], [120, 170], [60, 200], [10, 170], [-5, 90]];
const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
const N = 1200;
const spaced = curve.getSpacedPoints(N);
const TL = curve.getLength(), SEG = TL / N;
const PX = new Float32Array(N), PZ = new Float32Array(N), TX = new Float32Array(N), TZ = new Float32Array(N), KC = new Float32Array(N);
for (let i = 0; i < N; i++) { PX[i] = spaced[i].x; PZ[i] = spaced[i].z; }
for (let i = 0; i < N; i++) {
  const a = (i - 1 + N) % N, b = (i + 1) % N;
  const tx = PX[b] - PX[a], tz = PZ[b] - PZ[a], l = Math.hypot(tx, tz);
  TX[i] = tx / l; TZ[i] = tz / l;
}
for (let i = 0; i < N; i++) {
  const a = (i - 5 + N) % N, b = (i + 5) % N;
  KC[i] = Math.atan2(TX[a] * TZ[b] - TZ[a] * TX[b], TX[a] * TX[b] + TZ[a] * TZ[b]) / (10 * SEG);
}
let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
for (let i = 0; i < N; i++) { minX = Math.min(minX, PX[i]); maxX = Math.max(maxX, PX[i]); minZ = Math.min(minZ, PZ[i]); maxZ = Math.max(maxZ, PZ[i]); }
const CX = (minX + maxX) / 2, CZ = (minZ + maxZ) / 2;
const tmp = { x: 0, z: 0, tx: 0, tz: 1 };
function trackPoint(s, d, out) {
  s = ((s % TL) + TL) % TL;
  const f = s / SEG, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
  const tx = lerp(TX[i], TX[j], t), tz = lerp(TZ[i], TZ[j], t);
  out.x = lerp(PX[i], PX[j], t) - tz * d;
  out.z = lerp(PZ[i], PZ[j], t) + tx * d;
  out.tx = tx; out.tz = tz;
  return out;
}
function locate(c, full) {
  let best = 0, bd = 1e18;
  const r = full ? N / 2 : 40;
  for (let k = -r; k <= r; k++) {
    const i = (c.idx + k + N) % N;
    const dx = c.x - PX[i], dz = c.z - PZ[i], d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; best = i; }
  }
  c.idx = best;
  const dx = c.x - PX[best], dz = c.z - PZ[best];
  c.s = (((best * SEG + dx * TX[best] + dz * TZ[best]) % TL) + TL) % TL;
  c.d = -dx * TZ[best] + dz * TX[best];
}
function trackDist(x, z) {
  let bd = 1e18;
  for (let i = 0; i < N; i += 3) { const dx = x - PX[i], dz = z - PZ[i]; bd = Math.min(bd, dx * dx + dz * dz); }
  return Math.sqrt(bd);
}

// strips that follow the track
function ribbon(o0, o1, y, vLen, mat) {
  const reps = Math.max(1, Math.round(TL / vLen)), vs = TL / reps;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const j = i % N, sx = -TZ[j], sz = TX[j], v = (i * SEG) / vs;
    pos.push(PX[j] + sx * o0, y, PZ[j] + sz * o0, PX[j] + sx * o1, y, PZ[j] + sz * o1);
    uv.push(0, v, 1, v);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); scene.add(m); return m;
}
function wallStrip(off, h, uLen, mat) {
  const reps = Math.max(1, Math.round(TL / uLen)), us = TL / reps;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const j = i % N, x = PX[j] - TZ[j] * off, z = PZ[j] + TX[j] * off, u = (i * SEG) / us;
    pos.push(x, 0, z, x, h, z); uv.push(u, 0, u, 1);
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); scene.add(m); return m;
}

const roadTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#2b2836'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = 30 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v + 12},.55)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h);
  g.fillStyle = 'rgba(255,214,90,.92)'; g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(56, 0, 22, h); g.fillRect(w - 78, 0, 22, h);
});
ribbon(-ROAD, ROAD, 0, 16, new THREE.MeshLambertMaterial({ map: roadTex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
const curbTex = canvasTex(32, 64, (g, w, h) => { g.fillStyle = '#ff2d55'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f4f0ff'; g.fillRect(0, h / 2, w, h / 2); });
const curbMat = new THREE.MeshLambertMaterial({ map: curbTex, side: THREE.DoubleSide, emissive: 0x220010, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
ribbon(ROAD, ROAD + CURB, 0.01, 4, curbMat);
ribbon(-ROAD - CURB, -ROAD, 0.01, 4, curbMat);
ribbon(ROAD + CURB, WALL, 0.005, 20, new THREE.MeshLambertMaterial({ color: 0x1b1028, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
ribbon(-WALL, -ROAD - CURB, 0.005, 20, new THREE.MeshLambertMaterial({ color: 0x1b1028, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));

function wallTex(col) {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#12061f'; g.fillRect(0, 0, w, h);
    g.fillStyle = col; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 4, w, 4);
    g.globalAlpha = 0.85;
    for (let k = 0; k < 4; k++) {
      const x = k * 64 + 14; g.beginPath();
      g.moveTo(x, 14); g.lineTo(x + 18, 14); g.lineTo(x + 36, 36); g.lineTo(x + 18, 58); g.lineTo(x, 58); g.lineTo(x + 18, 36); g.closePath(); g.fill();
    }
  });
}
const wallTexR = wallTex('#ff3d8b'), wallTexL = wallTex('#35e8ff');
wallStrip(WALL, 1.2, 8, new THREE.MeshBasicMaterial({ map: wallTexR, side: THREE.DoubleSide }));
wallStrip(-WALL, 1.2, 8, new THREE.MeshBasicMaterial({ map: wallTexL, side: THREE.DoubleSide }));

// ground grid
const gridTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#0e0619'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(190,60,220,.9)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,120,240,.5)'; g.lineWidth = 1; g.strokeRect(1.5, 1.5, w - 3, h - 3);
});
gridTex.repeat.set(200, 200);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshBasicMaterial({ map: gridTex }));
ground.rotation.x = -Math.PI / 2; ground.position.set(CX, -0.06, CZ); scene.add(ground);

// sky
const SUN_DIR = new THREE.Vector3(0.0, 0.08, -1).normalize();
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTime: { value: 0 }, uSun: { value: SUN_DIR } },
  vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float uTime;uniform vec3 uSun;varying vec3 vDir;
  float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  void main(){vec3 d=normalize(vDir);float h=d.y;
    vec3 top=vec3(.04,.02,.13),mid=vec3(.34,.08,.42),hor=vec3(1.,.38,.45),fogc=vec3(.165,.067,.25);
    vec3 col=mix(mid,top,smoothstep(.06,.55,h));col=mix(hor,col,smoothstep(0.,.2,h));col=mix(fogc,col,smoothstep(-.03,.02,h));
    float ang=acos(clamp(dot(d,uSun),-1.,1.));float R=.17;float sy=(h-uSun.y)/R;
    float disk=smoothstep(R,R-.004,ang)*smoothstep(-.004,.006,h);
    float th=clamp(-sy*.6,0.,.65);float cut=sy<0.?step(1.-th,fract(sy*7.+uTime*.3)):0.;disk*=1.-cut;
    vec3 sunc=mix(vec3(1.,.2,.55),vec3(1.,.88,.35),clamp(sy*.5+.55,0.,1.));
    col+=vec3(1.,.35,.5)*(exp(-ang*5.)*.45+exp(-ang*16.)*.35)*smoothstep(-.05,.02,h);
    col=mix(col,sunc,disk);
    if(h>.12){vec3 q=floor(d*420.);float s=hash(q);float tw=.55+.45*sin(uTime*3.+s*60.);col+=step(.9972,s)*tw*smoothstep(.12,.4,h)*vec3(.95,.9,1.);}
    gl_FragColor=vec4(col,1.);}`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), skyMat);
sky.renderOrder = -10; scene.add(sky);

// mountains
function mountainRing(R, base, amp, seed, col, line) {
  const segs = 180, pos = [], idx = [], ridge = [];
  for (let k = 0; k <= segs; k++) {
    const a = (k / segs) * Math.PI * 2;
    let h = base + amp * (0.5 * Math.sin(a * 3 + seed) + 0.3 * Math.sin(a * 7 + seed * 2) + 0.2 * Math.sin(a * 17 + seed * 3)) + (k % 2 ? amp * 0.15 : 0);
    if (k === segs) h = ridge[1];
    h = Math.max(12, h);
    const x = CX + Math.cos(a) * R, z = CZ + Math.sin(a) * R;
    pos.push(x, -20, z, x, h, z); ridge.push(x, h, z);
    if (k < segs) { const i = k * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, fog: false, side: THREE.DoubleSide })); scene.add(m);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(ridge, 3));
  scene.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: line, fog: false, transparent: true, opacity: 0.8 })));
}
mountainRing(2100, 150, 140, 2.1, 0x2a1048, 0x35e8ff);
mountainRing(1500, 70, 90, 0.4, 0x170828, 0xff3d8b);

// start gate + line
const checkTex = canvasTex(256, 32, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f5f5ff'; g.fillRect(x * 16, y * 16, 16, 16); } });
{
  const line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2, 2.4), new THREE.MeshBasicMaterial({ map: checkTex, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  line.position.set(PX[0], 0.02, PZ[0]);
  line.rotation.set(-Math.PI / 2, 0, Math.atan2(TX[0], TZ[0]) + Math.PI);
  scene.add(line);
}
const bannerCanvas = document.createElement('canvas'); bannerCanvas.width = 1024; bannerCanvas.height = 96;
const bannerTex = new THREE.CanvasTexture(bannerCanvas); bannerTex.colorSpace = THREE.SRGBColorSpace;
function drawBanner() {
  const g = bannerCanvas.getContext('2d'), w = 1024, h = 96;
  g.fillStyle = '#12061f'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < 8; x++) for (let y = 0; y < 3; y++) { g.fillStyle = (x + y) % 2 ? '#ff3d8b' : '#12061f'; g.fillRect(x * 12, y * 32, 12, 32); g.fillRect(w - 96 + x * 12, y * 32, 12, 32); }
  g.font = '700 64px "Chakra Petch", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#35e8ff'; g.shadowBlur = 18; g.fillStyle = '#ffffff'; g.fillText('GECE VİRAJI', w / 2, h / 2 + 4);
  bannerTex.needsUpdate = true;
}
drawBanner();
if (document.fonts && document.fonts.load) document.fonts.load('700 64px "Chakra Petch"').then(drawBanner).catch(() => {});
{
  const gate = new THREE.Group();
  const pillarM = new THREE.MeshLambertMaterial({ color: 0x241338, emissive: 0x16081f });
  const neonM = new THREE.MeshBasicMaterial({ color: 0xff3d8b });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 10, 1.4), pillarM); p.position.set(sx * (WALL + 0.9), 5, 0); gate.add(p);
    const n = new THREE.Mesh(new THREE.BoxGeometry(0.25, 10, 0.25), neonM); n.position.set(sx * (WALL + 0.9) - sx * 0.75, 5, 0.75); gate.add(n);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(WALL * 2 + 3.2, 2.4, 1.2), [pillarM, pillarM, pillarM, pillarM, new THREE.MeshBasicMaterial({ map: bannerTex }), new THREE.MeshBasicMaterial({ map: bannerTex })]);
  beam.position.y = 10.6; gate.add(beam);
  gate.position.set(PX[0], 0, PZ[0]);
  gate.rotation.y = Math.atan2(TX[0], TZ[0]);
  scene.add(gate);
}

// boost pads
const padTex = canvasTex(64, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(53,232,255,.18)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#35e8ff';
  for (let k = 0; k < 2; k++) { const y = k * 64 + 50; g.beginPath(); g.moveTo(8, y); g.lineTo(32, y - 30); g.lineTo(56, y); g.lineTo(44, y); g.lineTo(32, y - 14); g.lineTo(20, y); g.closePath(); g.fill(); }
});
padTex.repeat.set(1, 2);
const PADS = [];
{
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (const [f, d] of [[0.06, -3.5], [0.33, 3.5], [0.55, -2.5], [0.79, 3]]) {
    let s = f * TL, bi = idxOfS(s);
    // nudge to the flattest spot nearby
    let bk = 1e9;
    for (let k = -40; k <= 40; k++) { const i = (bi + k + N) % N; if (Math.abs(KC[i]) < bk) { bk = Math.abs(KC[i]); s = i * SEG; } }
    trackPoint(s, d, tmp);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), padMat);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(tmp.tx, tmp.tz) + Math.PI);
    m.position.set(tmp.x, 0.03, tmp.z); scene.add(m);
    PADS.push({ s, d });
  }
}
function idxOfS(s) { let i = Math.floor(s / SEG) % N; if (i < 0) i += N; return i; }

// lamps
const LAMPS = [];
{
  const poleG = new THREE.CylinderGeometry(0.12, 0.18, 8, 6); poleG.translate(0, 4, 0);
  const headG = new THREE.BoxGeometry(0.5, 0.25, 2.2);
  const cnt = Math.floor(TL / 34);
  const poles = new THREE.InstancedMesh(poleG, new THREE.MeshLambertMaterial({ color: 0x2a1840 }), cnt);
  const heads = new THREE.InstancedMesh(headG, new THREE.MeshBasicMaterial({ color: 0xfff1d6 }), cnt);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: radialTex, color: 0x6a4a3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), cnt);
  const o = new THREE.Object3D();
  for (let k = 0; k < cnt; k++) {
    const side = k % 2 ? 1 : -1, s = k * 34 + 12;
    trackPoint(s, side * (WALL + 1.6), tmp);
    const yaw = Math.atan2(tmp.tx, tmp.tz);
    o.position.set(tmp.x, 0, tmp.z); o.rotation.set(0, yaw, 0); o.scale.set(1, 1, 1); o.updateMatrix(); poles.setMatrixAt(k, o.matrix);
    trackPoint(s, side * (WALL - 0.2), tmp);
    o.position.set(tmp.x, 8, tmp.z); o.rotation.set(0, yaw + Math.PI / 2, 0); o.updateMatrix(); heads.setMatrixAt(k, o.matrix);
    trackPoint(s, side * (ROAD - 2), tmp);
    o.position.set(tmp.x, 0.025, tmp.z); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); pools.setMatrixAt(k, o.matrix);
    trackPoint(s, side * (WALL - 0.2), tmp); LAMPS.push(tmp.x, 7.8, tmp.z);
  }
  scene.add(poles, heads, pools);
}

// floating crystals
const crystals = [];
const crystalMesh = (() => {
  const cols = [0xff3d8b, 0x35e8ff, 0xb45cff, 0xffd23f];
  const list = [];
  let tries = 0;
  while (list.length < 70 && tries++ < 3000) {
    const x = rand(minX - 260, maxX + 260), z = rand(minZ - 260, maxZ + 260);
    const td = trackDist(x, z);
    if (td < 24 || td > 260) continue;
    list.push({ x, z, sc: rand(2, 6.5), y: rand(4, 14), ph: rand(0, 6.28), sp: rand(0.3, 1), col: cols[list.length % 4] });
  }
  const m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshPhongMaterial({ flatShading: true, shininess: 90, emissive: 0x3a1050 }), list.length);
  const c = new THREE.Color();
  list.forEach((p, i) => { m.setColorAt(i, c.setHex(p.col)); crystals.push(p); });
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(m);
  return m;
})();

// ---------------------------------------------------------------- particles
class Particles {
  constructor(max, additive) {
    this.max = max; this.cur = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max); this.a0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('pcol', this.aCol); g.setAttribute('psize', this.aSize); g.setAttribute('palpha', this.aAlpha);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec3 pcol;attribute float psize;attribute float palpha;varying vec3 vC;varying float vA;uniform float uScale;void main(){vC=pcol;vA=palpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=psize*uScale/max(.5,-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,0.,d);if(vA*a<.004)discard;gl_FragColor=vec4(vC,a*vA);}'
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    this.dirtyCol = false;
  }
  spawn(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, drag = 1, grav = 0) {
    const i = this.cur; this.cur = (i + 1) % this.max; const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.col[j] = r; this.col[j + 1] = g; this.col[j + 2] = b;
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size; this.grow[i] = grow;
    this.a0[i] = a; this.alpha[i] = a; this.drag[i] = drag; this.grav[i] = grav; this.dirtyCol = true;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      const j = i * 3, k = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= k; this.vel[j + 1] = this.vel[j + 1] * k - this.grav[i] * dt; this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.05) { this.pos[j + 1] = 0.05; this.vel[j + 1] *= -0.4; }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = this.a0[i] * t;
    }
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
    if (this.dirtyCol) { this.aCol.needsUpdate = true; this.dirtyCol = false; }
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.size.fill(0); }
}
const smoke = new Particles(360, false);
const sparks = new Particles(520, true);

// lamp glow halos (static points)
{
  const n = LAMPS.length / 3, g = new THREE.BufferGeometry();
  const col = new Float32Array(n * 3), sz = new Float32Array(n), al = new Float32Array(n);
  for (let i = 0; i < n; i++) { col[i * 3] = 1; col[i * 3 + 1] = 0.75; col[i * 3 + 2] = 0.55; sz[i] = 7; al[i] = 0.55; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(LAMPS, 3));
  g.setAttribute('pcol', new THREE.BufferAttribute(col, 3)); g.setAttribute('psize', new THREE.BufferAttribute(sz, 1)); g.setAttribute('palpha', new THREE.BufferAttribute(al, 1));
  const p = new THREE.Points(g, sparks.mat); scene.add(p);
}

// skid marks
const SKIDS = 420;
const skidMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050208, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), SKIDS);
skidMesh.count = 0; skidMesh.frustumCulled = false; skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(skidMesh);
let skidCur = 0;
const so = new THREE.Object3D();
function addSkid(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
  if (l < 0.05 || l > 4) return;
  so.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2); so.rotation.set(0, Math.atan2(dx, dz), 0); so.scale.set(1, 1, l + 0.05); so.updateMatrix();
  skidMesh.setMatrixAt(skidCur, so.matrix); skidCur = (skidCur + 1) % SKIDS; skidMesh.count = Math.min(SKIDS, skidMesh.count + 1);
  skidMesh.instanceMatrix.needsUpdate = true;
}

// speed lines attached to the camera
const LINES = 70;
const lineArr = new Float32Array(LINES * 6);
const lineData = [];
for (let i = 0; i < LINES; i++) lineData.push({ a: rand(0, Math.PI * 2), r: rand(2.2, 6), z: rand(-70, -2) });
const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(lineArr, 3).setUsage(THREE.DynamicDrawUsage));
const lineMat = new THREE.LineBasicMaterial({ color: 0xcff8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const speedLines = new THREE.LineSegments(lineGeo, lineMat); speedLines.frustumCulled = false; camera.add(speedLines);

// ---------------------------------------------------------------- cars
const G = {
  body: (() => {
    const s = new THREE.Shape();
    [[-2.1, 0.28], [2.15, 0.28], [2.22, 0.55], [0.7, 0.8], [-1.9, 0.84], [-2.18, 0.76]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 2 });
    g.rotateY(-Math.PI / 2); g.translate(0.95, 0, 0); return g;
  })(),
  cabin: (() => {
    const s = new THREE.Shape();
    [[0.6, 0.76], [-0.15, 1.22], [-1.05, 1.22], [-1.7, 0.82]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
    g.rotateY(-Math.PI / 2); g.translate(0.75, 0, 0); return g;
  })(),
  tire: new THREE.CylinderGeometry(0.42, 0.42, 0.36, 16).rotateZ(Math.PI / 2),
  rim: new THREE.CylinderGeometry(0.26, 0.26, 0.38, 10).rotateZ(Math.PI / 2),
  spoke: new THREE.BoxGeometry(0.39, 0.08, 0.46),
  light: new THREE.BoxGeometry(0.46, 0.14, 0.06),
  wing: new THREE.BoxGeometry(1.9, 0.08, 0.38),
  post: new THREE.BoxGeometry(0.08, 0.3, 0.12),
  flame: new THREE.ConeGeometry(0.16, 1, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
  plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
};
const M = {
  tire: new THREE.MeshLambertMaterial({ color: 0x111116 }),
  rim: new THREE.MeshPhongMaterial({ color: 0xc9c9d6, shininess: 80 }),
  cabin: new THREE.MeshPhongMaterial({ color: 0x0a0d1c, shininess: 120, specular: 0x9fa8ff }),
  head: new THREE.MeshBasicMaterial({ color: 0xfffbe6 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x15131c })
};
const shadowTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const beamTex = canvasTex(64, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(w * 0.35, 0); g.lineTo(w * 0.65, 0); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill(); });

function nameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = '700 40px "Chakra Petch", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(18,8,31,.65)'; const w = g.measureText(text).width + 36; g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 6, w, 52, 26) : g.rect(128 - w / 2, 6, w, 52); g.fill();
  g.fillStyle = '#' + new THREE.Color(color).getHexString(); g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(4.4, 1.1, 1); sp.position.set(0, 2.9, 0); return sp;
}

function buildCar(color) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhongMaterial({ color, shininess: 110, specular: 0xffffff, emissive: color, emissiveIntensity: 0.12 });
  const tailM = new THREE.MeshBasicMaterial({ color: 0x80101e });
  body.add(new THREE.Mesh(G.body, paint));
  body.add(new THREE.Mesh(G.cabin, M.cabin));
  const wing = new THREE.Mesh(G.wing, paint); wing.position.set(0, 1.12, -1.98); body.add(wing);
  for (const sx of [-0.6, 0.6]) { const p = new THREE.Mesh(G.post, M.dark); p.position.set(sx, 0.95, -1.98); body.add(p); }
  for (const sx of [-0.62, 0.62]) {
    const h = new THREE.Mesh(G.light, M.head); h.position.set(sx, 0.5, 2.24); body.add(h);
    const t = new THREE.Mesh(G.light, tailM); t.position.set(sx, 0.7, -2.2); body.add(t);
  }
  const flameM = new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [];
  for (const sx of [-0.42, 0.42]) { const f = new THREE.Mesh(G.flame, flameM); f.position.set(sx, 0.36, -2.22); f.visible = false; body.add(f); flames.push(f); }
  const wheels = [], pivots = [];
  for (const [sx, sz] of [[-0.98, 1.36], [0.98, 1.36], [-0.98, -1.34], [0.98, -1.34]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx, 0.42, sz);
    const w = new THREE.Group(); w.add(new THREE.Mesh(G.tire, M.tire)); w.add(new THREE.Mesh(G.rim, M.rim)); w.add(new THREE.Mesh(G.spoke, M.dark));
    pivot.add(w); root.add(pivot); wheels.push(w); if (sz > 0) pivots.push(pivot);
  }
  const shadow = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.scale.set(3, 1, 5.4); shadow.position.y = 0.04; root.add(shadow);
  const glowM = new THREE.MeshBasicMaterial({ map: radialTex, color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(G.plane, glowM); glow.scale.set(4, 1, 6.5); glow.position.y = 0.06; root.add(glow);
  const beam = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: beamTex, color: 0x77684e, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  beam.scale.set(7, 1, 16); beam.position.set(0, 0.05, 10); root.add(beam);
  scene.add(root);
  return { root, body, paint, tailM, flames, flameM, wheels, pivots, glowM };
}

class Racer {
  constructor(name, color, isPlayer, skill) {
    this.name = name; this.color = color; this.isPlayer = isPlayer; this.skill = skill || 1;
    this.mesh = buildCar(color);
    if (!isPlayer) { this.tag = nameTag(name, color); this.mesh.root.add(this.tag); }
    this.reset(0, 0, 0, 0);
  }
  setColor(c) { this.color = c; this.mesh.paint.color.setHex(c); this.mesh.paint.emissive.setHex(c); this.mesh.glowM.color.setHex(c); }
  reset(x, z, yaw, dist) {
    Object.assign(this, { x, z, yaw, vx: 0, vz: 0, vF: 0, vL: 0, steer: 0, throttle: 0, brake: 0, drifting: false, driftCharge: 0, driftLevel: 0,
      boostT: 0, slip: 0, idx: 0, s: 0, d: 0, dist, lapsDone: 0, lapStart: 0, bestLap: Infinity, lastLap: 0, finished: false, finishTime: 0,
      offroad: false, curb: false, wallT: 0, stuckT: 0, wrongT: 0, padCD: 0, lane: rand(-4, 4), laneT: rand(2, 5), rubber: 1, roll: 0, pitch: 0, spin: 0, auto: !this.isPlayer, padHit: false,
      lastSkid: null });
    locate(this, true); this.sPrev = this.s;
    this.syncMesh(0);
  }
  physics(dt, events) {
    // heading
    const sp = Math.abs(this.vF);
    const auth = clamp(sp / 9, 0, 1) * (2.15 - 1.05 * clamp(sp / 70, 0, 1.2));
    const drift = this.drifting;
    this.yaw += -this.steer * auth * (drift ? 1.55 : 1) * (this.vF < -0.5 ? -1 : 1) * dt;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz, vL = this.vx * rx + this.vz * rz;
    const boosting = this.boostT > 0;
    const vmax = (boosting ? VBOOST : VMAX) * (this.isPlayer ? 1 : this.skill * this.rubber) * (this.offroad ? 0.62 : 1);
    if (this.throttle > 0 && vF > -2) {
      const a = (boosting ? 44 : 26) * (1 - Math.pow(clamp(vF / vmax, 0, 1), 1.6)) + 2.5;
      vF += a * this.throttle * dt;
    }
    if (boosting && vF < vmax) vF = Math.min(vmax, vF + 22 * dt);
    if (this.brake > 0) { if (vF > 0.5) vF -= 42 * this.brake * dt; else vF = Math.max(-13, vF - 16 * this.brake * dt); }
    vF -= vF * (this.throttle > 0 ? 0.04 : 0.32) * dt;
    if (vF > vmax) vF = damp(vF, vmax, 1.6, dt);
    const grip = drift ? 1.9 : this.offroad ? 4.5 : 9;
    vL *= Math.exp(-grip * dt);
    if (drift) vF -= Math.abs(vL) * 0.22 * dt;
    this.vF = vF; this.vL = vL;
    this.slip = Math.atan2(Math.abs(vL), Math.max(2, Math.abs(vF)));
    this.vx = fx * vF + rx * vL; this.vz = fz * vF + rz * vL;
    const px = this.x, pz = this.z;
    this.x += this.vx * dt; this.z += this.vz * dt;
    // track
    locate(this, false);
    const ad = Math.abs(this.d);
    this.curb = ad > ROAD - 0.4 && ad < ROAD + CURB;
    this.offroad = ad > ROAD + CURB - 0.2;
    this.wallT = Math.max(0, this.wallT - dt);
    if (ad > LIMIT) {
      const i = this.idx, sx = -TZ[i], sz = TX[i], sg = Math.sign(this.d), over = ad - LIMIT;
      this.x -= sx * over * sg; this.z -= sz * over * sg;
      const vs = this.vx * sx + this.vz * sz;
      if (vs * sg > 0) {
        const impact = Math.abs(vs);
        this.vx -= sx * vs * 1.55; this.vz -= sz * vs * 1.55;
        const loss = clamp(impact / 40, 0.04, 0.45);
        this.vx *= 1 - loss; this.vz *= 1 - loss;
        const fwd = Math.sin(this.yaw) * TX[i] + Math.cos(this.yaw) * TZ[i] >= 0;
        const ty = Math.atan2(TX[i], TZ[i]) + (fwd ? 0 : Math.PI);
        this.yaw += wrapA(ty - this.yaw) * clamp(impact / 25, 0.08, 0.45);
        if (impact > 1.5) { this.driftCharge = 0; stats.wall++; events.push({ type: 'wall', car: this, impact, x: this.x + sx * sg * 1.1, z: this.z + sz * sg * 1.1 }); }
      }
      this.wallT = 0.12;
      locate(this, false);
    }
    // distance & laps
    let ds = this.s - this.sPrev;
    if (ds < -TL / 2) ds += TL; else if (ds > TL / 2) ds -= TL;
    this.dist += ds; this.sPrev = this.s;
    // boost pads
    this.padCD = Math.max(0, this.padCD - dt);
    if (this.padCD <= 0) for (const p of PADS) {
      let dd = this.s - p.s; if (dd > TL / 2) dd -= TL; if (dd < -TL / 2) dd += TL;
      if (Math.abs(dd) < 4.5 && Math.abs(this.d - p.d) < 2.9) {
        this.boostT = Math.max(this.boostT, 1.4); this.padCD = 0.8;
        const f2x = Math.sin(this.yaw), f2z = Math.cos(this.yaw); const add = Math.min(12, VBOOST - this.vF);
        if (add > 0) { this.vx += f2x * add; this.vz += f2z * add; }
        events.push({ type: 'pad', car: this });
      }
    }
    this.boostT = Math.max(0, this.boostT - dt);
    this.moved = Math.hypot(this.x - px, this.z - pz);
  }
  syncMesh(dt) {
    const m = this.mesh;
    m.root.position.set(this.x, 0, this.z);
    m.root.rotation.y = this.yaw;
    const targetRoll = clamp(-this.steer * Math.abs(this.vF) * 0.0035 - this.vL * 0.012, -0.12, 0.12);
    this.roll = damp(this.roll, targetRoll, 8, dt);
    this.pitch = damp(this.pitch, clamp((this.throttle - this.brake * 1.5) * -0.025, -0.05, 0.04), 6, dt);
    m.body.rotation.set(this.pitch, 0, this.roll);
    m.body.position.y = this.curb && Math.abs(this.vF) > 8 ? Math.random() * 0.05 : 0;
    this.spin += (this.vF / 0.42) * dt;
    for (const w of m.wheels) w.rotation.x = this.spin;
    for (const p of m.pivots) p.rotation.y = -this.steer * 0.45;
    m.tailM.color.setHex(this.brake > 0 ? 0xff2244 : 0x80101e);
    const boosting = this.boostT > 0;
    for (const f of m.flames) { f.visible = boosting || this.throttle > 0.9 && Math.abs(this.vF) < 20; f.scale.set(1, 1, boosting ? rand(1.4, 2.4) : rand(0.4, 0.7)); }
    m.flameM.color.setHex(boosting ? 0x66e0ff : 0xff8a3a);
    m.glowM.opacity = 0.45 + Math.sin(performance.now() * 0.006 + this.x) * 0.12;
  }
}

const player = new Racer('Sen', COLORS[opts.color] || COLORS[0], true, 1);
const racers = [...AI_DEFS.map(d => new Racer(d.name, d.color, false, d.skill)), player];

function placeGrid() {
  racers.forEach((r, k) => {
    const row = Math.floor(k / 2), col = k % 2;
    const back = 12 + row * 10 + col * 4, lat = col ? 3.6 : -3.6;
    trackPoint(TL - back, lat, tmp);
    r.reset(tmp.x, tmp.z, Math.atan2(tmp.tx, tmp.tz), -back);
    if (r.isPlayer) r.auto = DEMO;
  });
}

// ---------------------------------------------------------------- AI driver
const ai = { pt: { x: 0, z: 0, tx: 0, tz: 1 } };
function drive(r, dt) {
  const v = Math.max(0, r.vF);
  // lane changes
  r.laneT -= dt;
  if (r.laneT <= 0) { r.laneT = rand(2.5, 6); r.lane = rand(-4.5, 4.5); }
  let lane = r.lane;
  for (const o of racers) {
    if (o === r) continue;
    let dd = o.dist - r.dist;
    if (dd > 0 && dd < 14 && Math.abs(o.d - lane) < 2.6) { lane = o.d + (o.d > 0 ? -3.6 : 3.6); }
  }
  lane = clamp(lane, -5.5, 5.5);
  // look ahead and cut inside of curves
  const ahead = 9 + v * 0.42;
  const kAhead = KC[idxOfS(r.s + ahead)];
  lane = clamp(lane + Math.sign(kAhead) * Math.min(3.5, Math.abs(kAhead) * 120), -6, 6);
  trackPoint(r.s + ahead, lane, ai.pt);
  const dx = ai.pt.x - r.x, dz = ai.pt.z - r.z;
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
  const lx = dx * -fz + dz * fx, lz = dx * fx + dz * fz;
  const want = clamp(Math.atan2(lx, lz) * 2.6, -1, 1);
  r.steer = damp(r.steer, want, 12, dt);
  // speed from curvature ahead (matches the steering limit of the physics model)
  let kmax = 0;
  const i0 = r.idx, span = Math.floor((10 + v * 1.1) / SEG);
  for (let k = 0; k < span; k += 4) kmax = Math.max(kmax, Math.abs(KC[(i0 + k) % N]));
  const R = 1 / Math.max(kmax, 1e-4);
  const vCurve = (2.1 * R / (1 + R / 70)) * 0.93 * (r.isPlayer ? 1 : (r.skill / 0.97) * r.rubber);
  const vT = Math.min(VMAX * (r.isPlayer ? 1 : r.skill * r.rubber), vCurve);
  r.throttle = r.vF < vT ? 1 : 0.15;
  r.brake = r.vF > vT + 5 ? 0.8 : 0;
  r.drifting = false;
  // rubber band against the player
  if (!r.isPlayer) {
    const gap = r.dist - player.dist;
    const target = gap > 90 ? 0.88 : gap > 40 ? 0.94 : gap < -90 ? 1.06 : gap < -35 ? 1.02 : 1;
    r.rubber = damp(r.rubber, target, 0.5, dt);
  }
}

// ---------------------------------------------------------------- audio
class Sound {
  constructor() { this.ctx = null; this.rpm = 0.2; this.musTimer = null; }
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iOS */ }
    const c = this.ctx = new AC();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.sfx = c.createGain(); this.sfx.gain.value = opts.sfx ? 1 : 0; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = opts.music ? 0.55 : 0; this.mus.connect(this.master);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // engine: three oscillators -> lowpass -> tremolo -> gain
    this.engG = c.createGain(); this.engG.gain.value = 0; this.engG.connect(this.sfx);
    this.trem = c.createGain(); this.trem.gain.value = 0.8; this.trem.connect(this.engG);
    this.engLP = c.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.Q.value = 3; this.engLP.frequency.value = 800; this.engLP.connect(this.trem);
    const osc = (type, g) => { const o = c.createOscillator(); o.type = type; const gg = c.createGain(); gg.gain.value = g; o.connect(gg); gg.connect(this.engLP); o.start(); return o; };
    this.o1 = osc('sawtooth', 0.5); this.o2 = osc('square', 0.22); this.o3 = osc('sine', 0.8);
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 25; const lg = c.createGain(); lg.gain.value = 0.2; this.lfo.connect(lg); lg.connect(this.trem.gain); this.lfo.start();
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(0, Math.random()); return { g, f: fl }; };
    this.wind = loop('lowpass', 650, 0.7); this.skid = loop('bandpass', 1800, 5); this.rumble = loop('lowpass', 130, 1);
    // one rival engine that follows the nearest opponent
    this.rG = c.createGain(); this.rG.gain.value = 0; this.rG.connect(this.sfx);
    const rLP = c.createBiquadFilter(); rLP.type = 'lowpass'; rLP.frequency.value = 700; rLP.connect(this.rG);
    this.rO = c.createOscillator(); this.rO.type = 'sawtooth'; this.rO.frequency.value = 80; this.rO.connect(rLP); this.rO.start();
  }
  get t() { return this.ctx.currentTime; }
  set(p, v, tc = 0.05) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  setSfx(on) { if (this.ctx) this.set(this.sfx.gain, on ? 1 : 0, 0.02); }
  setMusic(on) { if (this.ctx) this.set(this.mus.gain, on ? 0.55 : 0, 0.05); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  update(dt, p, active, rival) {
    if (!this.ctx) return;
    const v = Math.abs(p.vF);
    const gears = [0, 15, 27, 39, 51, 63, 100];
    let gi = 0; while (gi < gears.length - 2 && v > gears[gi + 1]) gi++;
    let target = 0.22 + 0.78 * clamp((v - gears[gi]) / (gears[gi + 1] - gears[gi]), 0, 1) * (gi === 0 ? 0.9 : 1);
    if (gi > 0) target = 0.42 + 0.58 * clamp((v - gears[gi]) / (gears[gi + 1] - gears[gi]), 0, 1);
    if (v < 3) target = 0.18 + p.throttle * 0.7;
    this.rpm = damp(this.rpm, target, v < 3 ? 6 : 14, dt);
    const f = 44 + this.rpm * 165 + (p.boostT > 0 ? 18 : 0);
    this.set(this.o1.frequency, f, 0.03); this.set(this.o2.frequency, f * 1.007, 0.03); this.set(this.o3.frequency, f * 0.5, 0.03);
    this.set(this.lfo.frequency, f * 0.5, 0.05);
    this.set(this.engLP.frequency, 320 + this.rpm * 1500 + p.throttle * 1300, 0.05);
    this.set(this.engG.gain, active ? 0.09 + p.throttle * 0.08 + this.rpm * 0.05 : 0, 0.08);
    this.set(this.wind.g.gain, active ? Math.min(0.32, Math.pow(v / 70, 2) * 0.3) : 0, 0.1);
    const sk = active && v > 8 && p.slip > 0.09 ? Math.min(0.32, (p.slip - 0.09) * 1.3) : 0;
    this.set(this.skid.g.gain, sk, 0.04); this.set(this.skid.f.frequency, 1400 + v * 9 + Math.random() * 200, 0.05);
    this.set(this.rumble.g.gain, active && v > 6 ? (p.curb ? 0.5 : p.offroad ? 0.3 : 0) * Math.min(1, v / 30) : 0, 0.05);
    if (rival && active) {
      this.set(this.rG.gain, Math.max(0, 1 - rival.dist / 45) * 0.06, 0.1);
      this.set(this.rO.frequency, 55 + Math.abs(rival.r.vF) * 2.3 * (rival.closing > 0 ? 1.05 : 0.95), 0.1);
    } else this.set(this.rG.gain, 0, 0.1);
  }
  env(node, t, peak, a, dcy) { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
  noiseHit(t, freq, type, peak, dur, sweepTo) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, peak, 0.005, dur); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(t, type, f0, f1, peak, dur, dest) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); o.connect(g); g.connect(dest || this.sfx); this.env(g, t, peak, 0.006, dur); o.start(t); o.stop(t + dur + 0.05);
  }
  crash(impact) {
    if (!this.ctx) return; const t = this.t, k = clamp(impact / 25, 0.15, 1);
    this.noiseHit(t, 2600, 'lowpass', 0.7 * k, 0.35 + k * 0.2, 300);
    this.tone(t, 'sine', 120, 38, 0.8 * k, 0.3);
    this.tone(t, 'square', 900, 260, 0.08 * k, 0.12);
  }
  bump() { if (!this.ctx) return; const t = this.t; this.noiseHit(t, 900, 'lowpass', 0.35, 0.15, 200); this.tone(t, 'sine', 90, 50, 0.4, 0.15); }
  boost(level) {
    if (!this.ctx) return; const t = this.t, k = 0.5 + level * 0.2;
    this.noiseHit(t, 300, 'bandpass', 0.5 * k, 0.7, 3200);
    this.tone(t, 'sawtooth', 180, 720, 0.08 * k, 0.5);
  }
  beep(f, dur = 0.18, vol = 0.22) { if (!this.ctx) return; this.tone(this.t, 'square', f, 0, vol, dur); this.tone(this.t, 'sine', f * 2, 0, vol * 0.4, dur); }
  chime() { if (!this.ctx) return; [784, 988, 1319].forEach((f, i) => this.tone(this.t + i * 0.09, 'triangle', f, 0, 0.22, 0.35)); }
  fanfare() { if (!this.ctx) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { this.tone(this.t + i * 0.12, 'square', f, 0, 0.12, i === 5 ? 0.9 : 0.2); this.tone(this.t + i * 0.12, 'triangle', f / 2, 0, 0.18, i === 5 ? 0.9 : 0.2); }); }
  tick() { if (!this.ctx) return; this.tone(this.t, 'triangle', 1400, 900, 0.12, 0.06); }
  // simple synth loop
  startMusic() { if (!this.ctx || this.musTimer) return; this.step = 0; this.nextT = this.ctx.currentTime + 0.08; this.musTimer = setInterval(() => this.sched(), 25); }
  stopMusic() { clearInterval(this.musTimer); this.musTimer = null; }
  sched() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.nextT < this.ctx.currentTime - 0.2) this.nextT = this.ctx.currentTime + 0.05;
    const spb = 60 / 116 / 4;
    while (this.nextT < this.ctx.currentTime + 0.12) { this.playStep(this.step, this.nextT, spb); this.nextT += spb; this.step = (this.step + 1) % 64; }
  }
  playStep(s, t, spb) {
    const mf = m => 440 * Math.pow(2, (m - 69) / 12);
    const bar = Math.floor(s / 16) % 4, st = s % 16;
    const chords = [[45, 0, 3, 7], [41, 0, 4, 7], [48, 0, 4, 7], [43, 0, 4, 7]];
    const [root, a, b, cc] = chords[bar];
    if (st % 2 === 0) this.tone(t, 'sawtooth', mf(root + (st % 4 === 2 ? 12 : 0) - 12), 0, 0.16, spb * 1.6, this.mus);
    const arp = [a, b, cc, b + 12, cc + 12, b + 12, cc, b][st % 8];
    this.tone(t, 'square', mf(root + 24 + arp), 0, 0.035, spb * 0.9, this.mus);
    if (st % 8 === 0) { this.tone(t, 'sine', 140, 45, 0.55, 0.18, this.mus); }
    if (st % 8 === 4) this.noiseHitTo(t, 1800, 'bandpass', 0.22, 0.12);
    if (st % 2 === 1) this.noiseHitTo(t, 8000, 'highpass', 0.07, 0.04);
  }
  noiseHitTo(t, f, type, peak, dur) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(this.mus); this.env(g, t, peak, 0.003, dur); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
}
const sound = new Sound();

// ---------------------------------------------------------------- input
const input = { left: 0, right: 0, gas: false, brake: false, drift: false, tilt: 0, keyL: false, keyR: false };
const steerPtrs = new Map();
{
  const zone = $('steer');
  const upd = () => {
    let l = 0, r = 0; for (const v of steerPtrs.values()) { if (v < 0) l = 1; else r = 1; }
    input.left = l; input.right = r;
    $('sL').classList.toggle('on', !!l); $('sR').classList.toggle('on', !!r);
  };
  const side = e => { const b = zone.getBoundingClientRect(); return e.clientX < b.left + b.width / 2 ? -1 : 1; };
  zone.addEventListener('pointerdown', e => { e.preventDefault(); try { zone.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } steerPtrs.set(e.pointerId, side(e)); upd(); vib(6); });
  zone.addEventListener('pointermove', e => { if (steerPtrs.has(e.pointerId)) { const s = side(e); if (s !== steerPtrs.get(e.pointerId)) { steerPtrs.set(e.pointerId, s); upd(); } } });
  const end = e => { steerPtrs.delete(e.pointerId); upd(); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => zone.addEventListener(t, end));
}
function hold(id, key) {
  const el = $(id);
  el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } input[key] = true; el.classList.add('on'); vib(6); });
  const up = () => { input[key] = false; el.classList.remove('on'); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => el.addEventListener(t, up));
}
hold('bBrake', 'brake'); hold('bDrift', 'drift'); hold('bGas', 'gas');
const keys = { ArrowLeft: 'keyL', KeyA: 'keyL', ArrowRight: 'keyR', KeyD: 'keyR', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'drift', ShiftLeft: 'drift' };
addEventListener('keydown', e => { if (keys[e.code]) { input[keys[e.code]] = true; e.preventDefault(); } if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); });
addEventListener('keyup', e => { if (keys[e.code]) input[keys[e.code]] = false; });
addEventListener('contextmenu', e => e.preventDefault());
// tilt steering
let tiltNeutral = null, tiltSeen = false;
function tiltValue(e) {
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  if (ang === 90) return e.beta; if (ang === -90 || ang === 270) return -e.beta; return e.gamma;
}
addEventListener('deviceorientation', e => {
  if (e.beta == null) return; tiltSeen = true;
  const v = tiltValue(e); if (tiltNeutral == null) tiltNeutral = v;
  let d = v - tiltNeutral; d = Math.abs(d) < 2 ? 0 : d - Math.sign(d) * 2;
  input.tilt = clamp(d / 18, -1, 1);
});

// ---------------------------------------------------------------- UI
const ui = {
  hud: $('hud'), ctl: $('ctl'), menu: $('menu'), pause: $('pause'), results: $('results'),
  pos: $('pos'), lap: $('lap'), time: $('time'), bestLap: $('bestLap'), spd: $('spd'), arc: $('spdArc'), drift: $('drift'), driftBar: $('drift').firstElementChild,
  count: $('count'), toast: $('toast'), fxV: $('fxV'), fxH: $('fxH'), map: $('map')
};
const cache = {};
const setText = (el, k, v) => { if (cache[k] !== v) { cache[k] = v; el.textContent = v; } };
function toast(txt, color) {
  ui.toast.textContent = txt; ui.toast.style.color = color || '';
  ui.toast.classList.remove('show'); void ui.toast.offsetWidth; ui.toast.classList.add('show');
}
function showCount(txt) { ui.count.textContent = txt; ui.count.classList.remove('pop'); void ui.count.offsetWidth; ui.count.classList.add('pop'); }
const show = (el, on) => el.classList.toggle('hide', !on);

// colours
{
  const box = $('colors');
  COLORS.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'sw'; b.style.background = '#' + c.toString(16).padStart(6, '0');
    b.setAttribute('aria-label', ['Kırmızı', 'Mavi', 'Sarı', 'Yeşil'][i]); b.setAttribute('aria-pressed', String(i === opts.color));
    b.addEventListener('click', () => { opts.color = i; store.set('color', i); player.setColor(c); box.querySelectorAll('.sw').forEach((x, k) => x.setAttribute('aria-pressed', String(k === i))); sound.tick(); });
    box.appendChild(b);
  });
}
function bindToggle(id, key, onChange) {
  const el = $(id); el.setAttribute('aria-pressed', String(!!opts[key]));
  el.addEventListener('click', async () => { const v = !opts[key]; const ok = onChange ? await onChange(v) : true; if (ok === false) return; opts[key] = v; el.setAttribute('aria-pressed', String(v)); if (key !== 'tilt') store.set(key, v); sound.tick(); updateHint(); });
}
bindToggle('optGas', 'autoGas');
bindToggle('optSfx', 'sfx', v => { sound.setSfx(v); return true; });
bindToggle('optMusic', 'music', v => { sound.setMusic(v); return true; });
bindToggle('optTilt', 'tilt', async v => {
  if (!v) return true;
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') { toast('Eğim izni verilmedi', '#ff8aa8'); return false; }
    }
  } catch (e) { toast('Eğim sensörü açılamadı', '#ff8aa8'); return false; }
  tiltNeutral = null;
  await new Promise(r => setTimeout(r, 700));
  if (!tiltSeen) { toast('Bu ortamda eğim sensörü yok', '#ff8aa8'); return false; }
  return true;
});
if (!('DeviceOrientationEvent' in window)) $('optTilt').disabled = true;
function updateHint() {
  const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  $('hint').textContent = !touch
    ? 'Ok tuşları veya WASD ile sür, Boşluk ile drift yap. Drift bırakılınca turbo verir.'
    : opts.tilt ? 'Telefonu sağa sola eğerek sür. Virajda DRIFT’e basılı tut, bırakınca turbo kazanırsın.'
      : 'Sol tuşlarla direksiyonu çevir. Virajda DRIFT’e basılı tut, bırakınca turbo kazanırsın.';
  show($('bGas'), !opts.autoGas);
  show($('steer'), !opts.tilt);
}
updateHint();
function updateBest() {
  const b = store.get('bestTotal', null), bl = store.get('bestLap', null);
  $('bestTxt').textContent = b ? `Rekorun: ${fmt(b)} · en iyi tur ${fmt(bl)}` : '';
}
updateBest();

// minimap
const mapCtx = ui.map.getContext('2d');
const mapBg = document.createElement('canvas'); mapBg.width = mapBg.height = 208;
const mapScale = 180 / Math.max(maxX - minX, maxZ - minZ);
const mx = x => 104 + (x - CX) * mapScale, mz = z => 104 + (z - CZ) * mapScale;
{
  const g = mapBg.getContext('2d');
  g.beginPath(); for (let i = 0; i <= N; i += 6) { const j = i % N; i ? g.lineTo(mx(PX[j]), mz(PZ[j])) : g.moveTo(mx(PX[j]), mz(PZ[j])); } g.closePath();
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(18,8,31,.75)'; g.lineWidth = 14; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#ff3d8b'; g.fillRect(mx(PX[0]) - 7, mz(PZ[0]) - 2, 14, 4);
}
function drawMap() {
  mapCtx.clearRect(0, 0, 208, 208); mapCtx.drawImage(mapBg, 0, 0);
  for (const r of racers) {
    mapCtx.beginPath(); mapCtx.arc(mx(r.x), mz(r.z), r.isPlayer ? 9 : 6, 0, 7);
    mapCtx.fillStyle = '#' + r.color.toString(16).padStart(6, '0'); mapCtx.fill();
    if (r.isPlayer) { mapCtx.lineWidth = 3; mapCtx.strokeStyle = '#fff'; mapCtx.stroke(); }
  }
}

// ---------------------------------------------------------------- game state
const game = { state: 'menu', t: 0, raceT: 0, countT: 0, lastCount: -1, timeScale: 1, slowT: 0, shake: 0, fov: 70, camYaw: 0, rank: 6, finishT: 0, orbit: 0, resultsShown: false, boostKick: 0, wrongShown: 0 };
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3();

function toMenu() {
  game.state = 'menu'; placeGrid(); smoke.clear(); sparks.clear(); skidMesh.count = 0;
  show(ui.menu, true); show(ui.hud, false); show(ui.ctl, false); show(ui.pause, false); show(ui.results, false);
  sound.stopMusic(); updateBest();
}
function startRace() {
  sound.init(); sound.resume();
  placeGrid(); smoke.clear(); sparks.clear(); skidMesh.count = 0; skidCur = 0;
  game.state = 'countdown'; game.countT = 0; game.lastCount = -1; game.raceT = 0; game.timeScale = 1; game.slowT = 0; game.resultsShown = false; game.rank = 6;
  game.camYaw = player.yaw; snapCamera();
  tiltNeutral = null;
  for (const k in cache) delete cache[k];
  show(ui.menu, false); show(ui.results, false); show(ui.pause, false); show(ui.hud, true); show(ui.ctl, !DEMO);
  if (opts.music) sound.startMusic();
}
function togglePause(force) {
  const paused = game.state === 'paused';
  if (!paused && (game.state === 'race' || game.state === 'countdown') && force !== false) {
    game.prev = game.state; game.state = 'paused'; show(ui.pause, true); sound.suspend();
  } else if (paused && force !== true) {
    game.state = game.prev; show(ui.pause, false); sound.resume(); clock.getDelta();
  }
}
$('startBtn').addEventListener('click', startRace);
$('pauseBtn').addEventListener('click', () => togglePause(true));
$('resumeBtn').addEventListener('click', () => togglePause(false));
$('restartBtn').addEventListener('click', () => { sound.resume(); startRace(); });
$('quitBtn').addEventListener('click', () => { sound.resume(); toMenu(); });
$('againBtn').addEventListener('click', startRace);
$('menuBtn').addEventListener('click', toMenu);
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (game.state === 'race' || game.state === 'countdown') togglePause(true); else sound.suspend(); } else if (game.state !== 'paused') sound.resume(); });

function rankOf(r) {
  let k = 1;
  for (const o of racers) {
    if (o === r) continue;
    if (o.finished && (!r.finished || o.finishTime < r.finishTime)) k++;
    else if (!o.finished && !r.finished && o.dist > r.dist) k++;
  }
  return k;
}

function onLap(r) {
  const lt = game.raceT - r.lapStart; r.lapStart = game.raceT; r.lastLap = lt;
  if (lt < r.bestLap) r.bestLap = lt;
  if (r.lapsDone >= LAPS && !r.finished) {
    r.finished = true; r.finishTime = game.raceT;
    if (r.isPlayer) finishRace();
  } else if (r.isPlayer) {
    sound.chime();
    toast(r.lapsDone === LAPS - 1 ? 'Son tur!' : `Tur ${r.lapsDone + 1}/${LAPS}`, r.lapsDone === LAPS - 1 ? '#ff3d8b' : '');
  }
}
function finishRace() {
  game.state = 'finished'; game.finishT = 0; game.slowT = 1.4; player.auto = true;
  sound.fanfare(); vib([40, 60, 40]);
  const rk = rankOf(player); game.rank = rk;
  showCount(rk === 1 ? 'Birinci!' : rk + '.');
  for (let i = 0; i < 160; i++) {
    const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
    sparks.spawn(player.x + rand(-3, 3), rand(1, 3), player.z + rand(-3, 3), rand(-8, 8), rand(6, 16), rand(-8, 8), rand(1.2, 2.4), rand(0.5, 0.9), 0, c.r, c.g, c.b, 1, 0.8, 9);
  }
  show(ui.ctl, false);
  const total = player.finishTime;
  const bt = store.get('bestTotal', null);
  game.newRecord = rk === 1 && (!bt || total < bt);
  if (game.newRecord) store.set('bestTotal', total);
  const bl = store.get('bestLap', null);
  if (!bl || player.bestLap < bl) store.set('bestLap', player.bestLap);
}
function showResults() {
  game.resultsShown = true;
  const avg = racers.map(r => r.finished ? r.finishTime : game.raceT + Math.max(0, LAPS * TL - r.dist) / Math.max(30, Math.abs(r.vF) * 0.92));
  const order = racers.map((r, i) => ({ r, t: avg[i] })).sort((a, b) => a.t - b.t);
  const rk = order.findIndex(o => o.r === player) + 1;
  $('resTitle').textContent = rk === 1 ? 'Birinci oldun!' : rk <= 3 ? `${rk}. oldun, kürsüdesin!` : `${rk}. oldun`;
  $('resSub').textContent = `Süren ${fmt(player.finishTime)} · en iyi turun ${fmt(player.bestLap)}` + (game.newRecord ? ' · yeni rekor!' : '');
  const list = $('resList'); list.textContent = '';
  order.forEach((o, i) => {
    const li = document.createElement('li'); if (o.r.isPlayer) li.className = 'me';
    const b = document.createElement('b'); b.textContent = i + 1 + '.';
    const n = document.createElement('span'); const dot = document.createElement('i'); dot.style.background = '#' + o.r.color.toString(16).padStart(6, '0'); n.append(dot, o.r.name);
    const t = document.createElement('span'); t.textContent = (o.r.finished ? '' : '≈ ') + fmt(o.t);
    li.append(b, n, t); list.appendChild(li);
  });
  show(ui.results, true); show(ui.hud, false);
}

// ---------------------------------------------------------------- effects
function fxWall(e) {
  const k = clamp(e.impact / 20, 0.2, 1);
  for (let i = 0; i < 10 + k * 30; i++) sparks.spawn(e.x, rand(0.3, 1), e.z, rand(-6, 6) + e.car.vx * 0.3, rand(2, 7), rand(-6, 6) + e.car.vz * 0.3, rand(0.25, 0.6), rand(0.18, 0.35), 0, 1, rand(0.55, 0.9), 0.3, 1, 2, 14);
  if (e.car.isPlayer) {
    game.shake = Math.min(1.2, game.shake + k * 0.9); sound.crash(e.impact); vib(Math.round(20 + k * 60));
    ui.fxH.style.transition = 'none'; ui.fxH.style.opacity = String(0.4 + k * 0.5); void ui.fxH.offsetWidth; ui.fxH.style.transition = 'opacity .5s'; ui.fxH.style.opacity = '0';
  }
}
function fxBoost(r, level) {
  if (!r.isPlayer) return;
  sound.boost(level); game.boostKick = 10 + level * 3; vib(25);
  ui.fxV.style.transition = 'none'; ui.fxV.style.opacity = '0.9'; void ui.fxV.offsetWidth; ui.fxV.style.transition = 'opacity 1.1s'; ui.fxV.style.opacity = '0';
}
const DRIFT_COL = [[1, 1, 1], [0.3, 0.9, 1], [1, 0.6, 0.15], [1, 0.25, 0.65]];
function carFx(r, dt) {
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), rx = -fz, rz = fx;
  const v = Math.abs(r.vF);
  // tyre smoke and drift sparks
  if (r.slip > 0.14 && v > 10) {
    const n = r.isPlayer ? 2 : 1;
    for (const sd of [-0.95, 0.95]) {
      const wx = r.x - fx * 1.4 + rx * sd, wz = r.z - fz * 1.4 + rz * sd;
      for (let i = 0; i < n; i++) smoke.spawn(wx, 0.3, wz, -r.vx * 0.15 + rand(-1, 1), rand(0.6, 1.6), -r.vz * 0.15 + rand(-1, 1), rand(0.6, 1.1), 0.9, 2.6, 0.8, 0.76, 0.88, 0.32, 1.2, -0.6);
      if (r.driftLevel > 0) { const c = DRIFT_COL[r.driftLevel]; sparks.spawn(wx, 0.25, wz, rand(-3, 3) - fx * 4, rand(1, 4), rand(-3, 3) - fz * 4, rand(0.15, 0.35), 0.28, 0, c[0], c[1], c[2], 1, 2, 10); }
    }
    if (r.lastSkid) {
      for (let k = 0; k < 2; k++) { const sd = k ? 0.95 : -0.95; addSkid(r.lastSkid[k * 2], r.lastSkid[k * 2 + 1], r.x - fx * 1.34 + rx * sd, r.z - fz * 1.34 + rz * sd); }
    }
    r.lastSkid = [r.x - fx * 1.34 - rx * 0.95, r.z - fz * 1.34 - rz * 0.95, r.x - fx * 1.34 + rx * 0.95, r.z - fz * 1.34 + rz * 0.95];
  } else r.lastSkid = null;
  // boost exhaust
  if (r.boostT > 0 && Math.random() < (r.isPlayer ? 1 : 0.5)) {
    for (const sd of [-0.42, 0.42]) sparks.spawn(r.x - fx * 2.5 + rx * sd, 0.4, r.z - fz * 2.5 + rz * sd, -fx * 10 + rand(-1, 1), rand(0, 1), -fz * 10 + rand(-1, 1), 0.25, 0.5, -1, 0.35, 0.85, 1, 0.9, 3, 0);
  }
  // wall scrape
  if (r.wallT > 0 && v > 10 && Math.random() < 0.6) {
    const sg = Math.sign(r.d), i = r.idx;
    sparks.spawn(r.x - TZ[i] * sg * 1.1, 0.5, r.z + TX[i] * sg * 1.1, -r.vx * 0.2 + rand(-2, 2), rand(1, 4), -r.vz * 0.2 + rand(-2, 2), 0.3, 0.25, 0, 1, 0.8, 0.4, 1, 2, 12);
  }
  // dust when off the tarmac
  if (r.offroad && v > 10 && Math.random() < 0.5) smoke.spawn(r.x - fx * 2, 0.4, r.z - fz * 2, rand(-1, 1), rand(0.5, 1.5), rand(-1, 1), 0.8, 1, 2.5, 0.5, 0.35, 0.6, 0.35, 1, -0.3);
}

// ---------------------------------------------------------------- camera
function baseFov() {
  const asp = camera.aspect;
  if (asp >= 1) return 66;
  return Math.min(100, (2 * Math.atan(Math.tan((31 * Math.PI) / 180) / asp) * 180) / Math.PI);
}
function camTarget(out, look) {
  const asp = camera.aspect, portrait = asp < 1;
  const v = Math.abs(player.vF);
  const dist = (portrait ? 9.2 : 7.6) + v * 0.025, h = (portrait ? 4.2 : 3.1) + v * 0.006;
  out.set(player.x - Math.sin(game.camYaw) * dist, h, player.z - Math.cos(game.camYaw) * dist);
  look.set(player.x + Math.sin(game.camYaw) * 7, portrait ? 0.6 : 1.1, player.z + Math.cos(game.camYaw) * 7);
}
function snapCamera() { camTarget(camPos, camLook); camera.position.copy(camPos); camera.lookAt(camLook); }
function updateCamera(dt) {
  if (game.state === 'menu') {
    game.orbit += dt * 0.25;
    const r = camera.aspect < 1 ? 13 : 10.5;
    camera.position.set(player.x + Math.sin(game.orbit) * r, 3.2 + Math.sin(game.orbit * 0.7) * 0.8, player.z + Math.cos(game.orbit) * r);
    camera.lookAt(player.x, 1.3, player.z);
    setFov(camera.aspect < 1 ? 62 : 50);
    return;
  }
  if (game.state === 'finished' && game.finishT > 1.4) {
    game.orbit += dt * 0.35;
    camera.position.set(player.x + Math.sin(game.orbit) * 12, 4.5, player.z + Math.cos(game.orbit) * 12);
    camera.lookAt(player.x, 1, player.z);
    setFov(baseFov());
    return;
  }
  // follow heading, lag a little behind the velocity in drifts
  const velYaw = Math.abs(player.vF) > 4 ? Math.atan2(player.vx, player.vz) : player.yaw;
  const targetYaw = player.yaw + wrapA(velYaw - player.yaw) * 0.45 * (player.vF > 0 ? 1 : 0);
  game.camYaw += wrapA(targetYaw - game.camYaw) * (1 - Math.exp(-6 * dt));
  camTarget(tmpV, camLook);
  camPos.lerp(tmpV, 1 - Math.exp(-12 * dt));
  camera.position.copy(camPos);
  if (game.shake > 0.001) {
    const s = game.shake * game.shake;
    camera.position.x += rand(-1, 1) * s * 0.6; camera.position.y += rand(-1, 1) * s * 0.4; camera.position.z += rand(-1, 1) * s * 0.6;
    game.shake = Math.max(0, game.shake - dt * 2.2);
  }
  camera.lookAt(camLook);
  camera.rotateZ(player.steer * clamp(player.vF / 60, 0, 1) * 0.03);
  game.boostKick = damp(game.boostKick, player.boostT > 0 ? 8 : 0, 3, dt);
  setFov(baseFov() + clamp(player.vF / VMAX, 0, 1.3) * 11 + game.boostKick);
}
function setFov(f) { if (Math.abs(camera.fov - f) > 0.05) { camera.fov = damp(camera.fov, f, 6, 1 / 60); camera.updateProjectionMatrix(); updatePointScale(); } }
function updatePointScale() {
  const s = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
  smoke.mat.uniforms.uScale.value = s; sparks.mat.uniforms.uScale.value = s;
}

// ---------------------------------------------------------------- resize & quality
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = game.state === 'menu' ? (w < h ? 62 : 50) : baseFov();
  camera.updateProjectionMatrix(); updatePointScale();
}
addEventListener('resize', resize);
if (window.visualViewport) visualViewport.addEventListener('resize', resize);
let perfAcc = 0, perfN = 0, perfT = 0;
function adaptQuality(rawDt) {
  perfAcc += rawDt; perfN++; perfT += rawDt;
  if (perfT > 2.5) {
    const avg = perfAcc / perfN; perfAcc = perfN = perfT = 0;
    if (avg > 0.024 && pr > 1) { pr = Math.max(1, pr - 0.25); renderer.setPixelRatio(pr); resize(); }
  }
}

// ---------------------------------------------------------------- main loop
let lastNow = performance.now();
const clock = { getDelta() { const n = performance.now(), d = (n - lastNow) / 1000; lastNow = n; return d; } };
const events = [];
const stats = { wall: 0, stuck: 0 };
const crystalObj = new THREE.Object3D();
let fpsSm = 60;

function stepRace(dt) {
  // player controls
  if (!player.auto) {
    let target = (input.right || input.keyR ? 1 : 0) - (input.left || input.keyL ? 1 : 0);
    if (opts.tilt) target = input.tilt;
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(player.steer) ? 9 : 5;
    player.steer += clamp(target - player.steer, -rate * dt, rate * dt);
    player.throttle = (opts.autoGas || input.gas) && !input.brake ? 1 : 0;
    player.brake = input.brake ? 1 : 0;
    const wantDrift = input.drift && player.vF > 14;
    if (player.drifting && !wantDrift) {
      if (player.driftLevel > 0) { player.boostT = Math.max(player.boostT, [0, 0.7, 1.2, 1.8][player.driftLevel]); fxBoost(player, player.driftLevel); if (player.driftLevel >= 2) toast('Turbo!', '#35e8ff'); }
      player.driftCharge = 0; player.driftLevel = 0;
    }
    player.drifting = wantDrift;
    if (player.drifting && player.slip > 0.1) {
      player.driftCharge += dt * (0.6 + Math.abs(player.steer) * 0.7);
      const lvl = player.driftCharge > 3 ? 3 : player.driftCharge > 1.8 ? 2 : player.driftCharge > 0.75 ? 1 : 0;
      if (lvl > player.driftLevel) { player.driftLevel = lvl; sound.tick(); }
    }
  } else drive(player, dt);
  for (const r of racers) if (!r.isPlayer) drive(r, dt);
  events.length = 0;
  for (const r of racers) r.physics(dt, events);
  // car vs car
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) collide(racers[i], racers[j]);
  for (const e of events) {
    if (e.type === 'wall') fxWall(e);
    else if (e.type === 'pad' && e.car.isPlayer) { fxBoost(e.car, 1); }
  }
  // laps, stuck recovery, wrong way
  for (const r of racers) {
    const done = Math.floor(r.dist / TL);
    while (done > r.lapsDone) { r.lapsDone++; onLap(r); }
    const fwdDot = Math.sin(r.yaw) * TX[r.idx] + Math.cos(r.yaw) * TZ[r.idx];
    if (Math.abs(r.vF) < 2.5 && (r.throttle > 0 || r.auto)) r.stuckT += dt; else r.stuckT = 0;
    if (r.stuckT > (r.isPlayer ? 2.5 : 1.5)) {
      trackPoint(r.s + 3, clamp(r.d, -4, 4), tmp); r.x = tmp.x; r.z = tmp.z; r.yaw = Math.atan2(tmp.tx, tmp.tz); r.vx = r.vz = 0; r.stuckT = 0;
      locate(r, true); r.sPrev = r.s;
      stats.stuck++; if (r.isPlayer) toast('Piste döndün', '#cbb9ea');
    }
    if (r.isPlayer && !r.auto) {
      r.wrongT = fwdDot < -0.3 && Math.abs(r.vF) > 4 ? r.wrongT + dt : 0;
      if (r.wrongT > 1.2 && game.t - game.wrongShown > 2) { game.wrongShown = game.t; toast('Ters yön!', '#ff6b6b'); }
    }
  }
  for (const r of racers) carFx(r, dt);
}
function collide(a, b) {
  for (const ka of [-1.1, 1.1]) for (const kb of [-1.1, 1.1]) {
    const ax = a.x + Math.sin(a.yaw) * ka, az = a.z + Math.cos(a.yaw) * ka;
    const bx = b.x + Math.sin(b.yaw) * kb, bz = b.z + Math.cos(b.yaw) * kb;
    let dx = bx - ax, dz = bz - az; const d2 = dx * dx + dz * dz, R = 2.05;
    if (d2 > R * R || d2 < 1e-6) continue;
    const d = Math.sqrt(d2); dx /= d; dz /= d;
    const push = (R - d) / 2;
    a.x -= dx * push; a.z -= dz * push; b.x += dx * push; b.z += dz * push;
    const rv = (b.vx - a.vx) * dx + (b.vz - a.vz) * dz;
    if (rv < 0) {
      const j = -rv * 0.75;
      a.vx -= dx * j; a.vz -= dz * j; b.vx += dx * j; b.vz += dz * j;
      if ((a.isPlayer || b.isPlayer) && -rv > 2.5) {
        sound.bump(); game.shake = Math.min(1, game.shake + 0.35); vib(25);
        for (let i = 0; i < 14; i++) sparks.spawn((ax + bx) / 2, 0.7, (az + bz) / 2, rand(-5, 5), rand(1, 5), rand(-5, 5), 0.4, 0.25, 0, 1, 0.85, 0.5, 1, 2, 12);
      }
    }
    return;
  }
}

function updateHud() {
  const rk = game.state === 'finished' ? game.rank : rankOf(player);
  if (game.state === 'race' && rk < game.rank && game.raceT > 2) { sound.tick(); }
  if (game.state === 'race') game.rank = rk;
  if (cache.rank !== rk) { cache.rank = rk; ui.pos.innerHTML = rk + '<small>/' + racers.length + '</small>'; }
  setText(ui.lap, 'lap', 'TUR ' + clamp(player.lapsDone + 1, 1, LAPS) + '/' + LAPS);
  setText(ui.time, 'time', fmt(game.state === 'finished' ? player.finishTime : game.raceT));
  setText(ui.bestLap, 'best', isFinite(player.bestLap) ? 'En iyi tur ' + fmt(player.bestLap) : '');
  const kmh = Math.round(Math.abs(player.vF) * 3.6);
  if (cache.kmh !== kmh) {
    cache.kmh = kmh; ui.spd.textContent = kmh;
    ui.arc.setAttribute('stroke-dasharray', (clamp(kmh / 310, 0, 1) * 197.9).toFixed(1) + ' 263.9');
    ui.arc.setAttribute('stroke', player.boostT > 0 ? '#ff3d8b' : '#35e8ff');
  }
  const dOn = player.drifting && player.driftCharge > 0.05;
  if (cache.dOn !== dOn) { cache.dOn = dOn; ui.drift.classList.toggle('on', dOn); }
  if (dOn) {
    ui.driftBar.style.width = Math.min(100, (player.driftCharge / 3) * 100) + '%';
    ui.driftBar.style.background = ['#ffffff', '#35e8ff', '#ff9a26', '#ff3d8b'][player.driftLevel];
  }
  drawMap();
}

function frame() {
  requestAnimationFrame(frame);
  const raw = Math.min(clock.getDelta(), 0.1);
  if (game.state === 'paused') { renderer.render(scene, camera); return; }
  adaptQuality(raw);
  fpsSm = lerp(fpsSm, 1 / Math.max(raw, 1e-3), 0.05);
  if (game.slowT > 0) { game.slowT -= raw; game.timeScale = game.slowT > 0 ? 0.35 : 1; }
  const dt = Math.min(raw, 0.05) * game.timeScale;
  game.t += raw;

  if (game.state === 'countdown') {
    game.countT += raw;
    const c = Math.floor(game.countT);
    if (c !== game.lastCount && c <= 3) {
      game.lastCount = c;
      if (c < 3) { showCount(String(3 - c)); sound.beep(440); vib(15); }
      else { showCount('Başla!'); sound.beep(880, 0.4, 0.28); vib(40); game.state = 'race'; game.raceT = 0; for (const r of racers) r.lapStart = 0; }
    }
    // let the player rev the engine
    player.throttle = (opts.autoGas || input.gas) ? (game.countT > 2.2 ? 1 : 0.35) : 0;
  }
  if (game.state === 'race' || game.state === 'finished') {
    game.raceT += dt;
    const sub = dt > 0.025 ? 2 : 1;
    for (let k = 0; k < sub; k++) stepRace(dt / sub);
    if (game.state === 'finished') { game.finishT += raw; if (game.finishT > 2.6 && !game.resultsShown) showResults(); }
  }
  for (const r of racers) r.syncMesh(dt || raw);
  // name tags only near
  for (const r of racers) if (r.tag) r.tag.visible = game.state !== 'menu' && camera.position.distanceToSquared(r.mesh.root.position) < 85 * 85;

  smoke.update(dt || raw); sparks.update(dt || raw);
  updateCamera(raw);
  sky.position.copy(camera.position);

  // scenery motion
  const t = game.t;
  skyMat.uniforms.uTime.value = t;
  wallTexR.offset.x = -t * 1.4; wallTexL.offset.x = -t * 1.4;
  padTex.offset.y = -t * 1.6;
  crystals.forEach((p, i) => {
    crystalObj.position.set(p.x, p.y + Math.sin(t * p.sp + p.ph) * 1.2, p.z);
    crystalObj.rotation.set(0, t * p.sp + p.ph, 0.3); crystalObj.scale.set(p.sc * 0.6, p.sc, p.sc * 0.6); crystalObj.updateMatrix();
    crystalMesh.setMatrixAt(i, crystalObj.matrix);
  });
  crystalMesh.instanceMatrix.needsUpdate = true;

  // speed lines
  const sp = Math.max(0, player.vF);
  lineMat.opacity = game.state === 'menu' ? 0 : clamp((sp - 34) / 45, 0, 0.55) + (player.boostT > 0 ? 0.35 : 0);
  if (lineMat.opacity > 0) {
    const len = 1.5 + sp * 0.09;
    for (let i = 0; i < LINES; i++) {
      const L = lineData[i]; L.z += sp * raw * 1.4;
      if (L.z > -1) { L.z = rand(-75, -40); L.a = rand(0, Math.PI * 2); L.r = rand(2.2, 6); }
      const x = Math.cos(L.a) * L.r, y = Math.sin(L.a) * L.r * 0.7, j = i * 6;
      lineArr[j] = x; lineArr[j + 1] = y; lineArr[j + 2] = L.z; lineArr[j + 3] = x; lineArr[j + 4] = y; lineArr[j + 5] = L.z - len;
    }
    lineGeo.attributes.position.needsUpdate = true;
  }

  // audio
  if (sound.ctx) {
    let rival = null;
    for (const r of racers) { if (r.isPlayer) continue; const d = Math.hypot(r.x - player.x, r.z - player.z); if (!rival || d < rival.dist) rival = { r, dist: d, closing: r.dist - player.dist }; }
    sound.update(raw, player, game.state === 'race' || game.state === 'countdown' || game.state === 'finished', rival);
  }
  if (game.state !== 'menu') updateHud();
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- boot
window.__gv = { game, player, racers, opts, input, stats, KC, TX, TZ, get fps() { return fpsSm; }, get pr() { return pr; }, TL };
resize();
placeGrid();
$('loading').remove();
toMenu();
requestAnimationFrame(frame);
if (DEMO) setTimeout(startRace, 300);
