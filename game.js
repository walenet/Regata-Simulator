import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildTrack, LIMIT } from './pista.js';
import { drive } from './motore.js';
import { addDetails } from './ritocchi.js';
import { createFoto } from './foto.js';
import { finish, buildWheel } from './interni.js';
import { cockpitReady, showCockpit, drawCockpit } from './cockpit.js';

const $ = (s) => document.getElementById(s);
document.addEventListener('contextmenu', (e) => { e.preventDefault(); });

// ---------- scena ----------
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x9fc4e4);
scene.fog = new T.Fog(0x9fc4e4, 160, 850);
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 1900);
const hemi = new T.HemisphereLight(0xdbeaff, 0x7a6650, 1.4);
const sun = new T.DirectionalLight(0xffe4bf, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

// ---------- stato ----------
const S = { running: false, dir: 0, v: 0, rpm: 0, gear: 1, steer: 0, gas: false, brake: false, heading: 0, signal: 0, lights: false, night: false, rain: false, wipe: false, wipeT: 0, temp: 3, air: 0, foto: false, throttle: 0, shift: 0, lap: 0, best: 0, half: false, wasIdx: 0, squeal: 0, cam: 0, lookX: 0, lookY: 0, odo: 50891 };
window.REGATA = S;

const car = new T.Group();   // x = sinistra, z = avanti
scene.add(car);
const parts = { lamps: {}, wheels: [] };
let map = null, foto = null;
const CAMS = ['Esterna', 'Guida fotografica', 'Interni 3D (trascina per guardare)', 'Comandi aria'];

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
  g.fillStyle = '#131416'; g.fillRect(0, 0, 1024, 300);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [x, w, c] of [[14, 168, '#4b4d51'], [190, 280, '#242527'], [478, 120, '#595c60'], [606, 244, '#242527'], [858, 152, '#56595d']]) { g.fillStyle = c; g.fillRect(x, 10, w, 236); g.strokeStyle = '#0b0b0c'; g.lineWidth = 3; g.strokeRect(x, 10, w, 236); }
  const pos = (cx, cy, r, a) => [cx + Math.cos(a * Math.PI / 180) * r, cy - Math.sin(a * Math.PI / 180) * r];
  const dial = (cx, cy, r, labels, a0, a1, val, fs, sub = 4) => {
    const n = (labels.length - 1) * sub;
    g.strokeStyle = g.fillStyle = '#f1f1ec'; g.font = `bold ${fs}px Arial`;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, big = i % sub === 0; g.lineWidth = big ? 4 : 2; g.beginPath(); g.moveTo(...pos(cx, cy, r * (big ? 0.84 : 0.91), a)); g.lineTo(...pos(cx, cy, r, a)); g.stroke(); }
    labels.forEach((l, i) => g.fillText(l, ...pos(cx, cy, r * 0.66, a0 + (a1 - a0) * i / (labels.length - 1))));
    g.strokeStyle = '#ff9d12'; g.lineCap = 'round'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(...pos(cx, cy, r * 0.82, a0 + (a1 - a0) * val)); g.stroke(); g.lineCap = 'butt';
    g.fillStyle = '#3c4046'; g.beginPath(); g.arc(cx, cy, r * 0.12 + 3, 0, 7); g.fill(); g.strokeStyle = '#14161a'; g.lineWidth = 2; g.stroke();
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
  const details = addDetails(car, gltf.scene);
  if (steering) { // volante rifatto nella posizione di quello del modello
    car.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(steering), c = car.worldToLocal(box.getCenter(new T.Vector3())), size = box.getSize(new T.Vector3());
    const radius = Math.max(0.17, Math.min(0.205, Math.max(size.x, size.z) / 2));
    const back = new T.Vector3(0, -0.352, -0.936).normalize(), right = new T.Vector3(-1, 0, 0), up = new T.Vector3().crossVectors(back, right);
    const mount = new T.Group(); mount.position.copy(c); mount.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, back));
    const wheel = buildWheel(radius); mount.add(wheel); car.add(mount); steering.visible = false;
    parts.steering = { o: wheel, axis: new T.Vector3(0, 0, -1) };
  }
  foto = createFoto({ car, model: model, paint, wheels: parts.wheels, spoiler: details.spoiler, slats: details.slats, deckY: details.y });
  foto.set(S.foto);
  S.ready = true;
}, undefined, () => toast('Non riesco a caricare assets/regata.glb: apri il gioco da un server web, non dal file.'));

// ---------- luci ----------
const beams = [0.55, -0.55].map((x) => {
  const l = new T.SpotLight(0xfff0cf, 0, 70, 0.42, 0.55, 1.2); l.position.set(x, 0.72, 2.2); l.target.position.set(x * 1.3, 0.1, 16); car.add(l, l.target); return l;
});
const backLight = new T.PointLight(0xffffff, 0, 7, 1.5); backLight.position.set(0, 0.7, -2.5);
const brakeGlow = new T.PointLight(0xff2010, 0, 5, 1.5); brakeGlow.position.set(0, 0.75, -2.45);
const cabinLight = new T.PointLight(0xfff2dd, 0.35, 2.2, 1.5); cabinLight.position.set(0, 1.33, -0.1);
const fill = new T.PointLight(0xdfeaff, 1, 2.4, 1.2); fill.position.set(0, 1.3, 0.45); fill.visible = false;
car.add(backLight, brakeGlow, cabinLight, fill);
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
let ac, engineNode, engineGain, fanGain, roadGain, squealGain;
function audio() {
  if (ac) { ac.resume(); return; }
  ac = new AudioContext();
  engineGain = ac.createGain(); engineGain.gain.value = 0.55; engineGain.connect(ac.destination);
  ac.audioWorklet?.addModule('./suono-worklet.js').then(() => { engineNode = new AudioWorkletNode(ac, 'motore', { numberOfInputs: 0, outputChannelCount: [1] }); engineNode.connect(engineGain); }).catch(() => toast('Audio motore non disponibile su questo browser'));
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = ac.createBufferSource(); noise.buffer = buf; noise.loop = true; noise.start();
  const channel = (type, f, q = 0.7) => { const flt = ac.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q; const g = ac.createGain(); g.gain.value = 0; noise.connect(flt).connect(g).connect(ac.destination); return g; };
  fanGain = channel('lowpass', 900); roadGain = channel('lowpass', 420); squealGain = channel('bandpass', 1150, 14);
}
function tone(f, d, vol = 0.06, type = 'sine') {
  if (!ac) return; const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = f;
  a.gain.setValueAtTime(vol, ac.currentTime); a.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d);
  o.connect(a).connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
}

// ---------- comandi ----------
function sync() {
  document.body.classList.toggle('clima', S.cam === 3);
  for (const [id, on] of [['key', S.running], ['sl', S.signal === -1], ['sr', S.signal === 1], ['haz', S.signal === 2], ['light', S.lights], ['night', S.night], ['foto', S.foto], ['rain', S.rain], ['wipe', S.wipe], ['gD', S.dir > 0], ['gN', S.dir === 0], ['gR', S.dir < 0]]) $(id).classList.toggle('on', on);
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
  scene.environmentIntensity = on ? 0.08 : 0.45; cabinLight.intensity = on ? 0.12 : 0.35; fill.intensity = on ? 0.15 : 1;
  map?.setLook(on, S.rain); sync();
}
const ACTIONS = {
  key: () => { S.running = !S.running; tone(S.running ? 70 : 50, 0.5, 0.15, 'square'); },
  cam: () => { S.cam = (S.cam + 1) % CAMS.length; S.lookX = S.lookY = 0; toast(CAMS[S.cam]); },
  sl: () => S.signal = S.signal === -1 ? 0 : -1,
  sr: () => S.signal = S.signal === 1 ? 0 : 1,
  haz: () => S.signal = S.signal === 2 ? 0 : 2,
  light: () => { S.lights = !S.lights; if (S.lights && !S.night) toast('Fari accesi (si vedono meglio di notte)'); },
  night: () => setNight(!S.night),
  rain: () => { S.rain = !S.rain; setNight(S.night); },
  wipe: () => S.wipe = !S.wipe,
  foto: () => { S.foto = !S.foto; foto?.set(S.foto); if (S.foto) { S.cam = 0; S.lookX = -2.3; S.lookY = -0.12; } else S.lookX = S.lookY = 0; toast(S.foto ? 'Modalità foto: trascina per girare intorno' : 'Modalità normale'); },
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

// ---------- pista ----------
map = buildTrack(scene);
S.heading = map.spawn.heading; car.position.set(map.spawn.x, 0, map.spawn.z); map.setLook(false, false);
$('status').textContent = '';

function drawMini() {
  const g = $('mini').getContext('2d'); g.clearRect(0, 0, 150, 150);
  g.save(); g.translate(75, 75); g.rotate(S.heading - Math.PI); g.translate(-car.position.x * 0.45, -car.position.z * 0.45);
  g.strokeStyle = '#d8d8d0'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath();
  map.line.forEach((p, i) => i ? g.lineTo(p.x * 0.45, p.z * 0.45) : g.moveTo(p.x * 0.45, p.z * 0.45)); g.closePath(); g.stroke();
  g.restore();
  g.fillStyle = '#e8231f'; g.beginPath(); g.moveTo(75, 66); g.lineTo(81, 83); g.lineTo(69, 83); g.fill();
}
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
function updateLap(dt) {
  const n = map.nearest(car.position.x, car.position.z); if (n.i < 0) return;
  const rel = (n.i - map.start + map.N) % map.N;
  if (S.lap || Math.abs(S.v) > 0.5) S.lap += dt;
  if (rel > map.N * 0.45 && rel < map.N * 0.55) S.half = true;
  if (S.wasIdx > map.N * 0.9 && rel < map.N * 0.1) { // traguardo
    if (S.half && (!S.best || S.lap < S.best)) S.best = S.lap;
    if (S.half) toast('Giro completato: ' + clock(S.lap));
    S.lap = 0.001; S.half = false;
  }
  S.wasIdx = rel;
  $('status').textContent = `Giro ${clock(S.lap)}${S.best ? '  ·  Migliore ' + clock(S.best) : ''}`;
}

// ---------- ciclo ----------
let last = performance.now(), wasBlink = false, uiT = 0;
function step(dt, t) {
  drive(S, dt);
  const speed = Math.abs(S.v);
  // sterzo (modello bicicletta) con limite di aderenza: troppo forte in curva e l'auto allarga
  const angle = -S.steer * 0.55 / (1 + speed * 0.045);
  let yaw = S.v / 2.45 * Math.tan(angle);
  const grip = S.rain ? 5.2 : 8, lat = Math.abs(yaw) * speed;
  S.squeal = Math.max(0, Math.min(1, (lat - grip * 0.8) / 4));
  if (lat > grip) { yaw *= grip / lat; S.v -= Math.sign(S.v) * Math.min(speed, (lat - grip) * 0.15 * dt); }
  const heading = S.heading + yaw * dt;
  const nx = car.position.x + Math.sin(heading) * S.v * dt, nz = car.position.z + Math.cos(heading) * S.v * dt;
  if (S.v) {
    const s = Math.sin(heading), c = Math.cos(heading), end = S.v > 0 ? 2.15 : -2.15;
    let hit = null;
    for (const side of [0.85, -0.85]) { const n = map.nearest(nx + s * end + c * side, nz + c * end - s * side); if (n.dist > LIMIT) { hit = n; break; } }
    if (hit) { // guardrail: si striscia lungo la barriera invece di inchiodare
      if (speed > 4) tone(70, 0.2, Math.min(0.25, speed / 100), 'square');
      const along = hit.t && Math.sin(heading) * hit.t.x + Math.cos(heading) * hit.t.z;
      if (hit.t) { const target = Math.atan2(hit.t.x, hit.t.z) + (along < 0 ? Math.PI : 0); let d = target - S.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); S.heading += d * Math.min(1, dt * 6);
        const over = hit.dist - LIMIT, sgn = Math.sign(hit.side); car.position.x -= hit.n.x * sgn * Math.min(over, 4 * dt); car.position.z -= hit.n.z * sgn * Math.min(over, 4 * dt); }
      S.v *= Math.max(0, 1 - dt * 2.5);
      if (Math.abs(along || 0) < 0.6) S.v = -S.v * 0.2;
      else { car.position.x += Math.sin(S.heading) * S.v * dt; car.position.z += Math.cos(S.heading) * S.v * dt; }
    } else { S.heading = heading; car.position.set(nx, 0, nz); }
  }
  car.rotation.y = S.heading;
  S.odo += Math.abs(S.v) * dt / 1000;
  updateLap(dt); map.follow(car.position);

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
    const now = ac.currentTime, sp = Math.abs(S.v);
    engineNode?.parameters.get('rpm').setTargetAtTime(S.running ? S.rpm : 0, now, 0.03);
    engineNode?.parameters.get('load').setTargetAtTime(S.shift ? 0.1 : S.throttle, now, 0.05);
    fanGain.gain.setTargetAtTime(S.running ? S.air * 0.022 : 0, now, 0.15);
    roadGain.gain.setTargetAtTime(Math.min(0.22, sp * 0.0048), now, 0.2);
    squealGain.gain.setTargetAtTime(sp > 8 ? S.squeal * 0.5 : S.brake && sp > 20 ? 0.12 : 0, now, 0.05);
  }

  // telecamere (coordinate auto)
  const local = (x, y, z) => car.localToWorld(new T.Vector3(x, y, z));
  car.updateMatrixWorld();
  let fov = 62, eye, at;
  // 0 esterna, 1 guida fotografica, 2 interni 3D, 3 comandi aria
  const photoDash = S.cam === 1 && cockpitReady();
  if (S.foto && S.gas) { const k = Math.min(1, dt * 4); S.lookX -= S.lookX * k; S.lookY -= S.lookY * k; } // alla partenza la telecamera torna dietro
  if (S.cam === 0) { const a = S.lookX, showroom = S.foto && Math.abs(S.v) < 1, pull = showroom ? 5 : 6.1 + Math.min(1.1, Math.abs(S.v) * 0.028); eye = local(Math.sin(a) * pull, (showroom ? 1.8 : 2.1) + S.lookY * 2, -Math.cos(a) * pull); at = local(0, 0.95, 1.2 * Math.cos(a)); }
  else if (S.cam === 3) { fov = innerWidth < innerHeight ? 55 : 42; eye = local(0.08, 1.16, -0.02); at = local(-0.03, 0.91, 0.62); }
  else { const x = 0.33, y = 1.24, z = S.cam === 2 ? -0.17 : -0.26, lx = photoDash ? 0 : S.lookX, ly = photoDash ? 0 : S.lookY;
    fov = Math.max(S.cam === 2 ? 52 : 40, Math.min(78, 2 * Math.atan(Math.tan((S.cam === 2 ? 50 : 46) * Math.PI / 180) / camera.aspect) * 180 / Math.PI));
    eye = local(x, y, z); at = local(x - Math.sin(lx), y - (photoDash ? 0.11 : 0.26) - ly, z + Math.cos(lx)); }
  camera.position.copy(eye); camera.lookAt(at);
  fill.visible = S.cam >= 2;
  foto?.update(S.night);
  const near = S.cam === 0 ? 0.5 : 0.07; // piu' precisione di profondita' all'esterno: niente sfarfallio delle strade
  if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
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
window.REGATA_TEST = { step, scene, renderer, camera, car, map, wipers, parts };
sync();
requestAnimationFrame(loop);
