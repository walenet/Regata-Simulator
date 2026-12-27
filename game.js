import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildMap } from './map.js';
import { finish, buildWheel } from './interni.js';
import { cockpitReady, showCockpit, drawCockpit } from './cockpit.js';

const $ = (s) => document.getElementById(s);
document.addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }); // nel campo del token serve "Incolla"

// ---------- scena ----------
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x9fc4e4);
scene.fog = new T.Fog(0x9fc4e4, 90, 420);
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 700);
const hemi = new T.HemisphereLight(0xdbeaff, 0x7a6650, 1.4);
const sun = new T.DirectionalLight(0xffe4bf, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

// ---------- stato ----------
const S = { running: false, dir: 0, v: 0, rpm: 0, gear: 1, steer: 0, gas: false, brake: false, heading: 0, signal: 0, lights: false, night: false, rain: false, wipe: false, wipeT: 0, temp: 3, air: 0, cam: 0, lookX: 0, lookY: 0, odo: 50891 };
window.REGATA = S;

const car = new T.Group();   // x = sinistra, z = avanti
scene.add(car);
const parts = { lamps: {}, wheels: [] };
let map = null;

let toastT;
function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 1800); }

// ---------- clima: pannello disegnato dal vivo (stesso nella plancia e a schermo) ----------
const climaCanvas = document.createElement('canvas'); climaCanvas.width = 256; climaCanvas.height = 512;
const climaTex = new T.CanvasTexture(climaCanvas); climaTex.colorSpace = T.SRGBColorSpace; climaTex.flipY = false; climaTex.anisotropy = 8;
const climaGlow = document.createElement('canvas'); climaGlow.width = 256; climaGlow.height = 512;
const glowTex = new T.CanvasTexture(climaGlow); glowTex.colorSpace = T.SRGBColorSpace; glowTex.flipY = false;
const AIR_COL = ['#3dff6a', '#8dff3d', '#e6ff3d', '#ffb02e', '#ff4a2e'];
const TEMP_COL = ['#2e7bff', '#3fd0ff', '#e8f4ff', '#ffa03a', '#ff3326'];
function drawClima() {
  const g = climaCanvas.getContext('2d'), e = climaGlow.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, 256, 512);
  g.fillStyle = '#101113'; g.fillRect(0, 0, 256, 512);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const box = (x, y, w, h, label, size = 30) => { g.fillStyle = '#24262a'; g.fillRect(x, y, w, h); g.strokeStyle = '#6a7077'; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.fillStyle = '#e6e8ea'; g.font = `bold ${size}px sans-serif`; g.fillText(label, x + w / 2, y + h / 2); };
  const leds = (y, level, cols) => { for (let i = 0; i < 5; i++) { const on = i < level, c = on ? cols[i] : '#1d2b20'; g.fillStyle = c; g.fillRect(26 + i * 42, y, 34, 26); if (on) { e.fillStyle = c; e.fillRect(26 + i * 42, y, 34, 26); } } };
  g.fillStyle = '#060707'; g.fillRect(30, 14, 196, 50);
  g.fillStyle = S.running ? '#ff6a3c' : '#3a1d16'; g.font = 'bold 30px monospace'; g.fillText(`${17 + S.temp * 2}°  A${S.air}`, 128, 40);
  if (S.running) { e.fillStyle = '#ff6a3c'; e.font = g.font; e.textAlign = 'center'; e.textBaseline = 'middle'; e.fillText(`${17 + S.temp * 2}°  A${S.air}`, 128, 40); }
  box(18, 80, 220, 66, '−  TEMP  +'); leds(160, S.running ? S.temp : 0, TEMP_COL);
  box(18, 204, 220, 66, '−  ARIA  +'); leds(286, S.running ? S.air : 0, AIR_COL);
  ['AUTO', 'ECO', 'OFF'].forEach((l, i) => box(18 + i * 75, 336, 70, 74, l, 19));
  ['⌒', '≋', '⌄'].forEach((l, i) => box(18 + i * 75, 420, 70, 74, l, 36));
  climaTex.needsUpdate = glowTex.needsUpdate = true;
  const v = $('climaView').getContext('2d'); v.drawImage(climaCanvas, 0, 0, 128, 256);
}

// ---------- quadro strumenti ----------
const clu = document.createElement('canvas'); clu.width = 1024; clu.height = 300;
const cluTex = new T.CanvasTexture(clu); cluTex.colorSpace = T.SRGBColorSpace; cluTex.flipY = false; cluTex.anisotropy = 8;
function drawCluster(blinkL, blinkR) {
  const g = clu.getContext('2d'), on = S.running, kmh = Math.abs(S.v) * 3.6;
  g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, 1024, 300);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [x, w] of [[14, 168], [190, 280], [478, 120], [606, 244], [858, 152]]) { g.fillStyle = '#2b2d30'; g.fillRect(x, 10, w, 236); g.strokeStyle = '#55585d'; g.lineWidth = 2; g.strokeRect(x, 10, w, 236); }
  const pos = (cx, cy, r, a) => [cx + Math.cos(a * Math.PI / 180) * r, cy - Math.sin(a * Math.PI / 180) * r];
  const dial = (cx, cy, r, labels, a0, a1, val, fs, sub = 4) => {
    const n = (labels.length - 1) * sub;
    g.strokeStyle = g.fillStyle = '#f1f1ec'; g.font = `bold ${fs}px Arial`;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, big = i % sub === 0; g.lineWidth = big ? 4 : 2; g.beginPath(); g.moveTo(...pos(cx, cy, r * (big ? 0.84 : 0.91), a)); g.lineTo(...pos(cx, cy, r, a)); g.stroke(); }
    labels.forEach((l, i) => g.fillText(l, ...pos(cx, cy, r * 0.66, a0 + (a1 - a0) * i / (labels.length - 1))));
    g.strokeStyle = '#ff5a14'; g.lineCap = 'round'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(...pos(cx, cy, r * 0.82, a0 + (a1 - a0) * val)); g.stroke(); g.lineCap = 'butt';
    g.fillStyle = '#0c0c0d'; g.beginPath(); g.arc(cx, cy, r * 0.12 + 3, 0, 7); g.fill();
  };
  // econometro con arco colorato
  g.lineWidth = 11;
  [['#2fae5a', 180, 115], ['#e2c22c', 115, 60], ['#ee7b1f', 60, 0]].forEach(([c, a, z]) => { g.strokeStyle = c; g.beginPath(); g.arc(98, 130, 62, -a * Math.PI / 180, -z * Math.PI / 180); g.stroke(); });
  dial(98, 130, 56, ['', ''], 180, 0, on && S.gas ? 0.8 : 0.18, 10);
  g.fillStyle = '#ddd'; g.font = 'bold 20px Arial'; g.fillText('econ', 98, 205);
  dial(330, 132, 112, ['0', '20', '40', '60', '80', '100', '120', '140', '160', '180', '200'], 225, -45, Math.min(1, kmh / 200), 20, 2);
  g.fillStyle = '#000'; g.fillRect(282, 78, 96, 27); g.fillStyle = '#eee'; g.font = 'bold 20px monospace'; g.fillText(String(Math.floor(S.odo)).padStart(6, '0'), 330, 92);
  g.font = 'bold 18px Arial'; g.fillText('km/h', 330, 222);
  dial(538, 80, 50, ['0', '½', '1'], 165, 15, on ? 0.65 : 0, 16);
  dial(538, 200, 50, ['50', '90', '130'], 165, 15, on ? 0.45 : 0, 15);
  g.strokeStyle = '#ee7b1f'; g.lineWidth = 9; g.beginPath(); g.arc(728, 132, 103, -5 * Math.PI / 180, 45 * Math.PI / 180); g.stroke();
  dial(728, 132, 108, ['0', '10', '20', '30', '40', '50', '60', '70', '80'], 225, -45, Math.min(1, S.rpm / 8000), 20, 2);
  g.fillStyle = '#eee'; g.font = 'bold 18px Arial'; g.fillText('x100', 728, 222);
  // schema di controllo della vettura
  g.strokeStyle = '#b9bdc2'; g.lineWidth = 3; g.beginPath();
  g.moveTo(888, 150); g.lineTo(888, 128); g.lineTo(912, 124); g.lineTo(926, 100); g.lineTo(962, 100); g.lineTo(976, 124); g.lineTo(986, 130); g.lineTo(986, 150); g.closePath(); g.stroke();
  for (const x of [908, 966]) { g.beginPath(); g.arc(x, 152, 11, 0, 7); g.stroke(); }
  for (const [x, y] of [[880, 40], [934, 34], [988, 40], [880, 200], [934, 208], [988, 200]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y < 100 ? y + 22 : y - 22); g.lineTo(934, y < 100 ? 96 : 164); g.stroke(); g.fillStyle = on ? '#4a1512' : '#e02a1c'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
  g.fillStyle = '#cfd2d6'; g.font = 'bold 13px Arial'; g.fillText('ELECTRONIC CHECK', 934, 178);
  // fila di spie
  g.fillStyle = '#101112'; g.fillRect(14, 252, 996, 42);
  const lamp = (x, txt, col, lit) => { g.fillStyle = lit ? col : '#4a4d52'; g.font = 'bold 26px Arial'; g.fillText(txt, x, 274); };
  lamp(220, '▲', '#f33', S.signal === 2 && (blinkL || blinkR)); lamp(290, '◀', '#3f5', blinkL); lamp(330, '▶', '#3f5', blinkR);
  lamp(400, '≡D', '#4af', S.lights); lamp(480, '☼', '#3f5', S.lights); lamp(560, '🔋', '#f33', !on);
  lamp(760, S.dir < 0 ? 'R' : S.dir > 0 ? String(S.gear) : 'N', '#ffb02e', true);
  cluTex.needsUpdate = true;
}

// ---------- tergicristalli ----------
const wipers = [];
{
  const blade = new T.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6 });
  // il parabrezza va da (z=.845,y=1.00) a (z=.305,y=1.375)
  const up = new T.Vector3(0, 0.375, -0.54).normalize(), normal = new T.Vector3(0, 0.54, 0.375).normalize(), across = new T.Vector3().crossVectors(up, normal);
  for (const x of [0.40, -0.10]) {
    const pivot = new T.Group();
    pivot.position.set(x, 1.012, 0.845).addScaledVector(normal, 0.065);
    pivot.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across, up, normal)); // locale: y = su lungo il vetro
    const swing = new T.Group(); pivot.add(swing);
    const arm = new T.Mesh(new T.BoxGeometry(0.014, 0.30, 0.012), blade); arm.position.y = 0.15;
    const rubber = new T.Mesh(new T.BoxGeometry(0.022, 0.38, 0.014), blade); rubber.position.set(0, 0.24, -0.006);
    swing.add(arm, rubber); car.add(pivot); wipers.push(swing);
  }
}
const REST = 1.45; // radianti: spazzola coricata verso il lato passeggero

// ---------- pioggia e gocce sul parabrezza ----------
const rainGeo = new T.BufferGeometry();
{ const p = new Float32Array(1500 * 6); for (let i = 0; i < 1500; i++) { const x = Math.random() * 30 - 15, y = Math.random() * 12, z = Math.random() * 30 - 15; p.set([x, y, z, x, y + 0.28, z], i * 6); } rainGeo.setAttribute('position', new T.BufferAttribute(p, 3)); }
const rain = new T.LineSegments(rainGeo, new T.LineBasicMaterial({ color: 0xcfe0ee, transparent: true, opacity: 0.45 }));
rain.visible = false; scene.add(rain);
const drops = document.createElement('canvas'); drops.width = 512; drops.height = 256;
const dropsTex = new T.CanvasTexture(drops);
const glassDrops = new T.Mesh(new T.PlaneGeometry(1.28, 0.64), new T.MeshBasicMaterial({ map: dropsTex, transparent: true, depthWrite: false, side: T.DoubleSide }));
{ const up = new T.Vector3(0, 0.375, -0.54).normalize(), normal = new T.Vector3(0, 0.54, 0.375).normalize(); glassDrops.position.set(0, 1.19, 0.61); glassDrops.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(up, normal), up, normal)); glassDrops.visible = false; car.add(glassDrops); }
function updateDrops() {
  const g = drops.getContext('2d');
  if (S.rain) for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(225,240,255,.55)'; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 256, 1.6 + Math.random() * 2, 2 + Math.random() * 3, 0, 0, 7); g.fill(); }
  // le spazzole puliscono il loro settore (stesse misure delle spazzole 3D)
  g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = 34;
  wipers.forEach((w, i) => {
    const px = (0.5 + [0.40, -0.10][i] / 1.28) * 512, py = 256 + 8, a = w.rotation.z;
    const dx = -Math.sin(a), dy = -Math.cos(a); // +angolo = verso il passeggero
    g.beginPath(); g.moveTo(px + dx * 20, py + dy * 20); g.lineTo(px + dx * 172, py + dy * 172); g.stroke();
  });
  g.restore();
  if (!S.rain) { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.03)'; g.fillRect(0, 0, 512, 256); g.restore(); }
  dropsTex.needsUpdate = true;
  glassDrops.visible = S.rain || S.wipe;
}

// ---------- modello auto ----------
new GLTFLoader().load('assets/regata.glb', (gltf) => {
  const model = gltf.scene.getObjectByName('Fiat_Regata_70S') || gltf.scene;
  gltf.scene.rotation.y = -Math.PI / 2; // il muso del modello guarda +X
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let p = o; while (p.parent && p.parent !== model) p = p.parent;
    const name = p.name;
    o.castShadow = !/Vetro|Lente/.test(o.material.name);
    o.receiveShadow = false;
    finish(o);
    if (o.material.name === 'Vernice_Rossa') { // vernice con trasparente lucido
      paint ||= new T.MeshPhysicalMaterial({ name: 'Vernice_Rossa', color: 0x9c0d12, metalness: 0.35, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.25, side: o.material.side });
      o.material = paint;
    }
    if (o.material.name === 'Vetro') { o.material.opacity = 0.16; o.material.depthWrite = false; }
    if (/^(Fari|Freccia|Stop|Retro)/.test(name)) {
      o.material = o.material.clone();
      const key = name;
      (parts.lamps[key] ||= []).push(o.material);
    }
    if (o.material.name === 'Clima_Elettronico') Object.assign(o.material, { map: climaTex, emissiveMap: glowTex, emissive: new T.Color(0xffffff), emissiveIntensity: 1.6, color: new T.Color(0xcccccc) });
    if (o.material.name === 'Quadro') Object.assign(o.material, { map: cluTex, emissiveMap: cluTex, emissive: new T.Color(0xffffff), emissiveIntensity: 1.05, color: new T.Color(0x222222) });
  });
  for (const n of ['Ant_SX', 'Ant_DX', 'Post_SX', 'Post_DX']) {
    const w = model.getObjectByName('Ruota_' + n); if (!w) continue; w.rotation.order = 'YZX';
    parts.wheels.push({ o: w, front: n.startsWith('Ant') });
  }
  const steering = model.getObjectByName('Volante');
  car.add(gltf.scene);
  if (steering) { // volante rifatto nella posizione di quello del modello
    car.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(steering), c = car.worldToLocal(box.getCenter(new T.Vector3())), size = box.getSize(new T.Vector3());
    const radius = Math.max(0.17, Math.min(0.205, Math.max(size.x, size.z) / 2));
    const back = new T.Vector3(0, -0.352, -0.936).normalize(), right = new T.Vector3(-1, 0, 0), up = new T.Vector3().crossVectors(back, right);
    const mount = new T.Group(); mount.position.copy(c); mount.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, back));
    const wheel = buildWheel(radius); mount.add(wheel); car.add(mount); steering.visible = false;
    parts.steering = { o: wheel, axis: new T.Vector3(0, 0, -1) };
  }
  S.ready = true;
}, undefined, () => toast('Non riesco a caricare assets/regata.glb: apri il gioco da un server web, non dal file.'));

// ---------- luci ----------
const beams = [0.55, -0.55].map((x) => {
  const l = new T.SpotLight(0xfff0cf, 0, 70, 0.42, 0.55, 1.2); l.position.set(x, 0.72, 2.2); l.target.position.set(x * 1.3, 0.1, 16); car.add(l, l.target); return l;
});
const backLight = new T.PointLight(0xffffff, 0, 7, 1.5); backLight.position.set(0, 0.7, -2.5);
const brakeGlow = new T.PointLight(0xff2010, 0, 5, 1.5); brakeGlow.position.set(0, 0.75, -2.45);
const cabinLight = new T.PointLight(0xfff2dd, 0.35, 2.2, 1.5); cabinLight.position.set(0, 1.33, -0.1);
car.add(backLight, brakeGlow, cabinLight);
function glow(prefix, color, intensity) {
  for (const [k, ms] of Object.entries(parts.lamps)) if (k.startsWith(prefix)) ms.forEach((m) => { m.emissive.setHex(color); m.emissiveIntensity = intensity; });
}

// bagliore delle frecce, per vederle anche di giorno
const haloCanvas = document.createElement('canvas'); haloCanvas.width = haloCanvas.height = 64;
{ const g = haloCanvas.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,190,60,1)'); r.addColorStop(0.35, 'rgba(255,135,0,.55)'); r.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
const haloMat = new T.SpriteMaterial({ map: new T.CanvasTexture(haloCanvas), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
const halos = [];
for (const s of [1, -1]) for (const [x, y, z] of [[0.73, 0.69, 2.11], [0.69, 0.765, -2.16], [0.85, 0.805, 1.02]]) {
  const h = new T.Sprite(haloMat); h.position.set(s * x, y, z); h.scale.setScalar(z === 1.02 ? 0.2 : 0.46); h.visible = false; car.add(h); halos.push({ h, side: s });
}

// ---------- audio ----------
let ac, engine, engineGain, fanGain;
function audio() {
  if (ac) { ac.resume(); return; }
  ac = new AudioContext();
  engine = ac.createOscillator(); engine.type = 'sawtooth'; engineGain = ac.createGain(); engineGain.gain.value = 0;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
  engine.connect(lp).connect(engineGain).connect(ac.destination); engine.start();
  const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = ac.createBufferSource(); noise.buffer = buf; noise.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900; fanGain = ac.createGain(); fanGain.gain.value = 0;
  noise.connect(bp).connect(fanGain).connect(ac.destination); noise.start();
}
function tone(f, d, vol = 0.06, type = 'sine') {
  if (!ac) return; const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = f;
  a.gain.setValueAtTime(vol, ac.currentTime); a.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d);
  o.connect(a).connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
}

// ---------- comandi ----------
function sync() {
  for (const [id, on] of [['key', S.running], ['sl', S.signal === -1], ['sr', S.signal === 1], ['haz', S.signal === 2], ['light', S.lights], ['night', S.night], ['rain', S.rain], ['wipe', S.wipe], ['gD', S.dir > 0], ['gN', S.dir === 0], ['gR', S.dir < 0]]) $(id).classList.toggle('on', on);
  drawClima();
}
function setDir(d) {
  if (d && Math.sign(S.v) === -d && Math.abs(S.v) > 0.5) return toast('Fermati prima di cambiare direzione');
  S.dir = d; S.gear = 1; if (d < 0) toast('Retromarcia inserita'); if (d && !S.running) toast('Gira la chiave per partire'); sync();
}
function setNight(on) {
  S.night = on; const sky = on ? 0x0b1224 : S.rain ? 0x8d9aa5 : 0x9fc4e4;
  scene.background.setHex(sky); scene.fog.color.setHex(sky);
  hemi.intensity = on ? 0.22 : S.rain ? 1.1 : 1.4; sun.intensity = on ? 0.15 : S.rain ? 0.7 : 2.6;
  scene.environmentIntensity = on ? 0.08 : 0.45; cabinLight.intensity = on ? 0.12 : 0.35;
  map?.setNight(on); photo?.setNight(on); sync();
}
const ACTIONS = {
  key: () => { S.running = !S.running; tone(S.running ? 70 : 50, 0.5, 0.15, 'square'); },
  cam: () => { S.cam = (S.cam + 1) % 3; S.lookX = S.lookY = 0; toast(['Esterna', 'Posto guida (trascina per guardare)', 'Clima da vicino'][S.cam]); },
  sl: () => S.signal = S.signal === -1 ? 0 : -1,
  sr: () => S.signal = S.signal === 1 ? 0 : 1,
  haz: () => S.signal = S.signal === 2 ? 0 : 2,
  light: () => { S.lights = !S.lights; if (S.lights && !S.night) toast('Fari accesi (si vedono meglio di notte)'); },
  night: () => setNight(!S.night),
  rain: () => { S.rain = !S.rain; setNight(S.night); },
  wipe: () => S.wipe = !S.wipe,
  horn: () => { tone(392, 0.5, 0.12, 'square'); tone(330, 0.5, 0.08, 'square'); },
  tm: () => { S.temp = Math.max(0, S.temp - 1); climaUsed(); },
  tp: () => { S.temp = Math.min(5, S.temp + 1); climaUsed(); },
  am: () => { S.air = Math.max(0, S.air - 1); climaUsed(); },
  ap: () => { S.air = Math.min(5, S.air + 1); climaUsed(); },
};
function climaUsed() { tone(900, 0.04, 0.03); if (!S.running) toast('Accendi il quadro con la chiave per vedere i led'); }
for (const [id, fn] of Object.entries(ACTIONS)) $(id).onclick = () => { audio(); fn(); sync(); };
for (const [id, d] of [['gD', 1], ['gN', 0], ['gR', -1]]) $(id).onclick = () => { audio(); setDir(d); };
function hold(id, key) {
  const e = $(id);
  e.onpointerdown = (p) => { p.preventDefault(); audio(); e.setPointerCapture(p.pointerId); S[key] = true; if (key === 'gas') { if (!S.running) toast('Gira la chiave'); else if (!S.dir) toast('Scegli D (avanti) o R (retro)'); } };
  e.onpointerup = e.onpointercancel = e.onlostpointercapture = () => S[key] = false;
}
hold('gas', 'gas'); hold('brake', 'brake');
const stick = $('stick');
function move(e) { const r = stick.getBoundingClientRect(); S.steer = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 44)); $('knob').style.transform = `translateX(${S.steer * 40}px)`; }
stick.onpointerdown = (e) => { e.preventDefault(); stick.setPointerCapture(e.pointerId); move(e); };
stick.onpointermove = (e) => { if (stick.hasPointerCapture(e.pointerId)) move(e); };
stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = () => { S.steer = 0; $('knob').style.transform = 'none'; };
let drag = null;
renderer.domElement.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; S.lookX += (e.clientX - drag.x) * 0.006; S.lookY = Math.max(-0.6, Math.min(0.5, S.lookY + (e.clientY - drag.y) * 0.004)); drag.x = e.clientX; drag.y = e.clientY; });
addEventListener('pointerup', () => drag = null);
addEventListener('pointercancel', () => drag = null);
addEventListener('blur', () => { S.gas = S.brake = false; S.steer = 0; });
addEventListener('keydown', (e) => { const k = { ArrowUp: 'gas', ArrowDown: 'brake' }[e.key]; if (k) S[k] = true; if (e.key === 'ArrowLeft') S.steer = -1; if (e.key === 'ArrowRight') S.steer = 1; });
addEventListener('keyup', (e) => { const k = { ArrowUp: 'gas', ArrowDown: 'brake' }[e.key]; if (k) S[k] = false; if (/Arrow(Left|Right)/.test(e.key)) S.steer = 0; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

let paint;
// ombra di contatto sotto la scocca: l'auto appoggia a terra
const blob = document.createElement('canvas'); blob.width = 128; blob.height = 256;
{ const g = blob.getContext('2d'); g.filter = 'blur(14px)'; g.fillStyle = '#000'; g.beginPath(); g.roundRect(28, 30, 72, 196, 26); g.fill(); }
const contact = new T.Mesh(new T.PlaneGeometry(2.5, 5.2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(blob), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
contact.rotation.x = -Math.PI / 2; contact.position.y = 0.075; car.add(contact);

// ---------- citta' fotografica ----------
const KEY = 'regata-cesium-token';
const store = { get() { try { return localStorage.getItem(KEY); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* memoria del browser non disponibile */ } } };
let photo = null, photoTicket = 0, groundT = 0, groundY = 0;
const carShadow = new T.Mesh(new T.PlaneGeometry(14, 14), new T.ShadowMaterial({ opacity: 0.45, depthWrite: false }));
carShadow.rotation.x = -Math.PI / 2; carShadow.receiveShadow = true; carShadow.visible = false; scene.add(carShadow);
function photoOff() {
  photoTicket++; photo?.dispose(); photo = null; carShadow.visible = false; car.position.y = groundY = 0;
  if (map) { map.root.visible = true; $('status').textContent = map.real ? '© OpenStreetMap contributors' : 'Mappa di riserva (non reale)'; }
  scene.fog.near = 90; scene.fog.far = 420; camera.far = 700; camera.updateProjectionMatrix();
  $('photo').classList.remove('on');
}
async function photoOn(token) {
  photoOff(); if (!map) return;
  const ticket = photoTicket;
  $('status').textContent = 'Carico la città fotografica…';
  try {
    const { createPhotoCity } = await import('./photo.js');
    if (ticket !== photoTicket) return;
    photo = createPhotoCity({ scene, camera, renderer, zone: map.zone, token, onError: (msg) => {
      photoOff();
      const why = (msg.match(/\b(401|403|404)\b/) || [])[0] ? 'errore ' + msg.match(/\b(401|403|404)\b/)[0] : 'servizio non raggiungibile';
      $('status').textContent = 'Foto 3D non disponibile: ' + why;
      explain(token, msg);
    } });
    photo.setNight(S.night);
    map.root.visible = false; carShadow.visible = true;
    scene.fog.near = 400; scene.fog.far = 2500; camera.far = 3000; camera.updateProjectionMatrix();
    $('photo').classList.add('on');
  } catch { toast('Non riesco a caricare il modulo Foto 3D'); photoOff(); }
}
// riapre il riquadro e dice in chiaro perche' non va (il token non viene mai mostrato)
function ionMessage(text) { $('ionMsg').textContent = text; $('ion').hidden = false; }
async function explain(token, msg) {
  let code = (msg.match(/\b(401|403|404)\b/) || [])[1], server = '';
  try {
    const r = await fetch('https://api.cesium.com/v1/assets/2275207/endpoint?access_token=' + encodeURIComponent(token));
    if (!r.ok) { code = String(r.status); server = (await r.json()).message || ''; } else code ||= 'ok';
  } catch { /* rete assente */ }
  const text = {
    401: 'Errore 401: Cesium non riconosce il token. Copialo di nuovo con il tasto di copia; se hai limitato gli indirizzi (Allowed URLs), togli il limite.',
    403: 'Errore 403: accesso negato. Controlla il permesso assets:read del token.',
    404: 'Errore 404: il token non vede la città 3D. Su Cesium apri Asset Depot, aggiungi "Google Photorealistic 3D Tiles" e controlla che il token possa usarlo.',
    ok: 'Cesium accetta il token, ma Google non invia la città (' + msg.slice(0, 90) + ').',
  }[code] || 'Non riesco a contattare Cesium: ' + msg.slice(0, 90);
  ionMessage(text + (server ? ' Risposta di Cesium: ' + server.slice(0, 120) : ''));
}
$('photo').onclick = () => { if (photo) return photoOff(); ionMessage(''); $('ionToken').value = store.get() || ''; };
$('ionClose').onclick = () => $('ion').hidden = true;
$('ionOff').onclick = () => { store.set(''); $('ionToken').value = ''; photoOff(); toast('Token cancellato da questo telefono'); };
$('ionSave').onclick = () => {
  const t = $('ionToken').value.replace(/[\s"']/g, ''); // spazi, a capo e virgolette presi per sbaglio copiando
  if (!t) return ionMessage('Incolla il token.');
  if (!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) return ionMessage(`Questo non è un token Cesium completo (${t.length} caratteri). Il token è molto lungo, inizia con "eyJ" e contiene due punti.`);
  store.set(t); $('ion').hidden = true; photoOn(t); };
function updatePhoto(dt) {
  if (!photo) return;
  photo.update();
  groundT -= dt;
  if (groundT <= 0) { groundT = 0.2; const y = photo.ground(car.position.x, car.position.z); if (y !== null) groundY = y; $('status').textContent = y === null ? 'Carico la città fotografica…' : photo.credits(); }
  car.position.y += (groundY - car.position.y) * Math.min(1, dt * 8);
  carShadow.position.set(car.position.x, car.position.y + 0.04, car.position.z);
}

// ---------- mappa ----------
let loading = 0;
async function loadZone(z) {
  const ticket = ++loading; S.v = 0;
  const wasPhoto = !!photo; photoOff();
  map?.dispose(); map = null;
  const m = await buildMap(scene, z, (t) => $('status').textContent = t);
  if (ticket !== loading) return m.dispose();
  map = m; S.heading = m.spawn.heading; car.position.set(m.spawn.x, 0, m.spawn.z); m.setNight(S.night);
  $('status').textContent = m.real ? '© OpenStreetMap contributors' : 'Mappa di riserva (non reale): OpenStreetMap non raggiungibile';
  if (!m.real) toast('Non riesco a scaricare la mappa vera: controlla la connessione');
  if (wasPhoto && store.get()) photoOn(store.get());
}
$('zone').onchange = (e) => loadZone(e.target.value);

function drawMini() {
  const g = $('mini').getContext('2d'); g.clearRect(0, 0, 150, 150);
  if (!map) return;
  g.save(); g.translate(75, 75); g.rotate(S.heading - Math.PI); g.scale(1, 1); g.translate(-car.position.x * 0.9, -car.position.z * 0.9);
  g.strokeStyle = '#d8d8d0'; g.lineCap = 'round';
  for (const r of map.roads) { if (/footway|path|steps|cycle/.test(r.type)) continue; g.lineWidth = /primary|secondary/.test(r.type) ? 6 : 3; g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x * 0.9, p.y * 0.9) : g.moveTo(p.x * 0.9, p.y * 0.9)); g.stroke(); }
  g.restore();
  g.fillStyle = '#e8231f'; g.beginPath(); g.moveTo(75, 66); g.lineTo(81, 83); g.lineTo(69, 83); g.fill();
}

// ---------- ciclo ----------
const MAXV = [0, 13, 23, 33, 40, 44]; // m/s per marcia
let last = performance.now(), wasBlink = false, uiT = 0;
function step(dt, t) {
  // motore e cambio automatico
  const speed = Math.abs(S.v);
  if (S.dir > 0) { if (S.gear < 5 && speed > MAXV[S.gear] * 0.82) S.gear++; if (S.gear > 1 && speed < MAXV[S.gear - 1] * 0.6) S.gear--; }
  if (S.running && S.gas && S.dir && map) {
    const limit = S.dir < 0 ? 6 : 43;
    if (speed < limit) S.v += S.dir * (S.dir < 0 ? 2.2 : [0, 3.6, 2.8, 2.1, 1.5, 1.1][S.gear]) * dt;
  }
  const drag = (0.15 + speed * speed * 0.0004 + (S.brake ? 8 : 0)) * dt;
  S.v = Math.sign(S.v) * Math.max(0, Math.abs(S.v) - drag);
  // sterzo (modello bicicletta): destra = heading diminuisce
  const angle = -S.steer * 0.55 / (1 + speed * 0.07);
  const heading = S.heading + S.v / 2.45 * Math.tan(angle) * dt;
  const nx = car.position.x + Math.sin(heading) * S.v * dt, nz = car.position.z + Math.cos(heading) * S.v * dt;
  if (map && S.v) {
    const s = Math.sin(heading), c = Math.cos(heading), end = S.v > 0 ? 2.15 : -2.15;
    const hit = [0.8, -0.8].some((side) => map.collides(nx + s * end + c * side, nz + c * end - s * side)) || Math.hypot(nx, nz) > 500;
    if (hit) { if (speed > 3) tone(80, 0.25, 0.2, 'square'); S.v = -S.v * 0.15; } else { S.heading = heading; car.position.set(nx, car.position.y, nz); }
  }
  car.rotation.y = S.heading;
  S.odo += Math.abs(S.v) * dt / 1000;
  const inGear = S.dir ? speed / (S.dir < 0 ? 7 : MAXV[S.gear]) : 0;
  const target = !S.running ? 0 : Math.min(6200, 850 + (S.dir ? inGear * 4300 : 0) + (S.gas ? (S.dir ? 700 : 3300) : 0));
  S.rpm += (target - S.rpm) * Math.min(1, dt * 6);

  // ruote e volante
  for (const w of parts.wheels) { w.o.rotation.z -= S.v * dt / 0.272; w.o.rotation.y = w.front ? angle : 0; }
  if (parts.steering) parts.steering.o.quaternion.setFromAxisAngle(parts.steering.axis, S.steer * 2.2);

  // luci
  const blink = !!S.signal && Math.floor(t / 420) % 2 === 0;
  if (blink !== wasBlink && S.signal) tone(blink ? 1100 : 800, 0.03, 0.05, 'square');
  wasBlink = blink;
  const L = blink && (S.signal === -1 || S.signal === 2), R = blink && (S.signal === 1 || S.signal === 2);
  for (const [side, on] of [['SX', L], ['DX', R]]) for (const w of ['Ant', 'Post', 'Lat']) glow(`Freccia_${w}_${side}`, on ? 0xff8a00 : 0, on ? 3 : 0);
  halos.forEach(({ h, side }) => h.visible = side > 0 ? L : R);
  glow('Fari', S.lights ? 0xfff1d0 : 0, S.lights ? 2.5 : 0);
  const braking = S.brake;
  glow('Stop', braking || S.lights ? 0xff0800 : 0, braking ? 3 : S.lights ? 0.7 : 0);
  brakeGlow.intensity = braking ? 2.5 : 0;
  const reversing = S.running && S.dir < 0;
  glow('Retro', reversing ? 0xffffff : 0, reversing ? 2.5 : 0);
  backLight.intensity = reversing ? 3 : 0;
  beams.forEach((l) => l.intensity = S.lights ? (S.night ? 130 : 45) : 0);
  $('arL').classList.toggle('on', L); $('arR').classList.toggle('on', R);

  // tergicristalli: vanno avanti e indietro; spenti tornano a riposo
  if (S.wipe || S.wipeT % 1 > 0.001) { const before = Math.floor(S.wipeT); S.wipeT += dt * (S.rain ? 0.95 : 0.7); if (!S.wipe && Math.floor(S.wipeT) !== before) S.wipeT = 0; }
  const phase = 0.5 - 0.5 * Math.cos((S.wipeT % 1) * Math.PI * 2);
  wipers.forEach((w) => w.rotation.z = REST - phase * 1.75);
  updateDrops();
  rain.visible = S.rain;
  if (S.rain) { const p = rainGeo.attributes.position; for (let i = 0; i < p.count; i += 2) { let y = p.getY(i) - 13 * dt; if (y < 0) y += 12; p.setY(i, y); p.setY(i + 1, y + 0.28); } p.needsUpdate = true; rain.position.set(car.position.x, car.position.y, car.position.z); }

  if (ac) {
    engineGain.gain.setTargetAtTime(S.running ? 0.045 + (S.gas ? 0.025 : 0) : 0, ac.currentTime, 0.08);
    engine.frequency.setTargetAtTime(Math.max(20, S.rpm / 30), ac.currentTime, 0.05);
    fanGain.gain.setTargetAtTime(S.running ? S.air * 0.022 : 0, ac.currentTime, 0.15);
  }

  // telecamere (coordinate auto)
  const local = (x, y, z) => car.localToWorld(new T.Vector3(x, y, z));
  car.updateMatrixWorld();
  let fov = 62, eye, at;
  // vista di guida fotografica: solo guardando avanti; trascinando si torna all'abitacolo 3D
  const photoDash = S.cam === 1 && cockpitReady() && Math.abs(S.lookX) < 0.2 && Math.abs(S.lookY) < 0.15;
  if (S.cam === 0) { const a = S.lookX; eye = local(Math.sin(a) * 6.4, 2.35 + S.lookY * 2, -Math.cos(a) * 6.4); at = local(0, 0.9, 0.6 * Math.cos(a)); }
  else if (S.cam === 1) { fov = Math.max(40, Math.min(72, 2 * Math.atan(Math.tan(46 * Math.PI / 180) / camera.aspect) * 180 / Math.PI));
    eye = local(0.33, 1.23, -0.26); at = local(0.33 - Math.sin(S.lookX), 1.23 - (photoDash ? 0.11 : 0.24) - S.lookY, -0.26 + Math.cos(S.lookX)); }
  else { fov = innerWidth < innerHeight ? 55 : 42; eye = local(0.08, 1.16, -0.02); at = local(-0.03, 0.91, 0.62); }
  camera.position.copy(eye); camera.lookAt(at);
  const near = S.cam === 0 ? 0.5 : 0.07; // piu' precisione di profondita' all'esterno: niente sfarfallio delle strade
  if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
  updatePhoto(dt);
  showCockpit(photoDash);
  if (photoDash) drawCockpit({ kmh: Math.abs(S.v) * 3.6, rpm: S.running ? S.rpm : 0, left: L, right: R, lights: S.lights });
  sun.position.copy(car.position).add(new T.Vector3(-18, 34, 14)); sun.target.position.copy(car.position);

  $('speed').textContent = Math.round(Math.abs(S.v) * 3.6);
  $('gear').textContent = S.dir < 0 ? 'R' : S.dir > 0 ? 'D' + S.gear : 'N';
  uiT += dt; if (uiT > 0.08) { uiT = 0; drawCluster(L, R); drawMini(); }
}
function loop(t) {
  const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t;
  step(dt, t); renderer.render(scene, camera); requestAnimationFrame(loop);
}
window.REGATA_TEST = { photoOn, get photo() { return photo; }, step, scene, renderer, camera, car, get map() { return map; }, loadZone, wipers, parts };
sync();
requestAnimationFrame(loop);
loadZone('colosseo');
