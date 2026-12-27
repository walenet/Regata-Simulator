// La pista: un anello di strada di montagna/campagna tutto disegnato, con guardrail, cordoli, alberi e cielo.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HALF = 5.6;            // mezza carreggiata (m)
export const LIMIT = 7.0;    // distanza del guardrail dall'asse

let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 16; return t;
}
const speckle = (g, w, h, base, cols, n, s = 3) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = cols[rnd() * cols.length | 0]; const x = rnd() * w, y = rnd() * h, a = 1 + rnd() * s; g.fillRect(x, y, a * 0.6, a); } };

function skyDome() {
  const uni = { night: { value: 0 }, cloud: { value: 0 }, sunDir: { value: new T.Vector3(-0.42, 0.5, 0.32).normalize() } };
  const m = new T.ShaderMaterial({
    uniforms: uni, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float night, cloud; uniform vec3 sunDir; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
      void main(){
        vec3 v = normalize(d); float up = max(v.y, 0.0);
        vec3 c = mix(vec3(0.62,0.75,0.88), vec3(0.10,0.28,0.62), pow(up, 0.55));
        float s = max(dot(v, sunDir), 0.0); c += vec3(1.0,0.85,0.6) * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.18);
        float cl = smoothstep(0.5 - cloud*0.3, 0.85 - cloud*0.3, fbm(v.xz / (up + 0.12) * 1.6)) * smoothstep(0.0, 0.12, up);
        c = mix(c, vec3(0.95,0.95,0.97) - cloud*0.35, cl);
        c = mix(c, vec3(0.36,0.40,0.44), cloud*0.7);
        vec3 nc = vec3(0.008,0.014,0.035) + vec3(1.0) * step(0.9975, h(floor(v.xz/(up+0.2)*260.0))) * up;
        gl_FragColor = vec4(mix(c, nc, night), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(900, 32, 16), m); mesh.frustumCulled = false; mesh.renderOrder = -1;
  return { mesh, uni };
}

export function buildTrack(scene) {
  seed = 5;
  const ctrl = [[0, -60], [0, 120], [20, 230], [100, 290], [200, 270], [250, 190], [210, 110], [250, 30], [340, -20], [360, -130], [280, -210], [170, -190], [100, -250], [10, -220]];
  const curve = new T.CatmullRomCurve3(ctrl.map(([x, z]) => new T.Vector3(x, 0, z)), true, 'centripetal');
  const length = curve.getLength(), N = Math.round(length / 2);
  const pts = [], tan = [], nor = [];
  for (let i = 0; i < N; i++) { const p = curve.getPointAt(i / N), t = curve.getTangentAt(i / N); pts.push(p); tan.push(t); nor.push(new T.Vector3(t.z, 0, -t.x)); } // normale verso sinistra
  const curv = pts.map((_, i) => { const a = tan[(i - 4 + N) % N], b = tan[(i + 4) % N]; return (a.z * b.x - a.x * b.z) / 16; });

  // griglia per trovare in fretta il punto di pista piu' vicino
  const CELL = 20, grid = new Map();
  pts.forEach((p, i) => { const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  const nearest = (x, z, reach = 1) => {
    let best = null, bd = Infinity; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (const i of grid.get(`${cx + a},${cz + b}`) || []) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best === null ? { i: -1, dist: Infinity } : { i: best, dist: Math.sqrt(bd), side: (x - pts[best].x) * nor[best].x + (z - pts[best].z) * nor[best].z, n: nor[best], t: tan[best], p: pts[best] };
  };
  const clear = (x, z) => nearest(x, z, 2).dist; // Infinity se lontano piu' di due celle

  const root = new T.Group(); scene.add(root);
  const add = (geo, mat, receive = true) => { const m = new T.Mesh(geo, mat); m.receiveShadow = receive; root.add(m); return m; };
  const std = (o) => new T.MeshStandardMaterial({ roughness: 0.9, ...o });

  // nastro lungo la pista fra due distanze laterali
  const band = (a, b, ya, yb, vScale, pick = () => true) => {
    const pos = [], uv = [], idx = []; let dist = 0, n = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, len = pts[i].distanceTo(pts[j]);
      if (pick(i)) {
        for (const [k, d] of [[i, dist], [j, dist + len]]) for (const [off, y] of [[a, ya], [b, yb]]) { pos.push(pts[k].x + nor[k].x * off, y, pts[k].z + nor[k].z * off); uv.push(d / vScale, off === a ? 0 : 1); }
        idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); n += 4;
      }
      dist += len;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const roadTex = canvasTex(1024, 1024, (g, w, h) => {
    speckle(g, w, h, '#4b4d50', ['#585a5e', '#414346', '#535458', '#46484b', '#626367'], 60000, 1.6);
    for (const x of [0.17, 0.34, 0.66, 0.83]) { const gr = g.createLinearGradient((x - 0.06) * w, 0, (x + 0.06) * w, 0); gr.addColorStop(0, 'rgba(15,15,18,0)'); gr.addColorStop(0.5, 'rgba(15,15,18,.2)'); gr.addColorStop(1, 'rgba(15,15,18,0)'); g.save(); g.fillStyle = gr; g.fillRect((x - 0.06) * w, 0, 0.12 * w, h); g.restore(); } // gommatura
  });
  roadTex.rotation = Math.PI / 2; // v attraversa la strada
  const road = std({ map: roadTex, roughness: 0.88, side: T.DoubleSide });
  { const g = band(HALF, -HALF, 0.02, 0.02, 11.2); add(g, road); }
  const white = std({ color: 0xeeeade, roughness: 0.6, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  add(band(HALF - 0.25, HALF - 0.45, 0.028, 0.028, 1), white);
  add(band(-HALF + 0.45, -HALF + 0.25, 0.028, 0.028, 1), white);
  add(band(0.09, -0.09, 0.028, 0.028, 1, (i) => i % 6 < 3), white);
  // cordoli in curva
  const kerb = std({ map: canvasTex(64, 16, (g) => { g.fillStyle = '#c92a22'; g.fillRect(0, 0, 32, 16); g.fillStyle = '#e8e6df'; g.fillRect(32, 0, 32, 16); }), side: T.DoubleSide });
  for (const s of [1, -1]) add(band(s * (HALF + 0.75), s * HALF, 0.07, 0.025, 2.4, (i) => Math.abs(curv[i]) > 0.012), kerb);
  // banchina di ghiaia
  const gravel = std({ map: canvasTex(256, 256, (g, w, h) => speckle(g, w, h, '#857b69', ['#a49a86', '#6b6253', '#b7ad99', '#564f43'], 5000)), side: T.DoubleSide });
  for (const s of [1, -1]) { gravel.map.repeat.set(1, 1); add(band(s * 8.4, s * HALF, 0.005, 0.012, 2.8), gravel); }
  // guardrail: nastro metallico e paletti
  const metal = std({ color: 0xb9c0c4, metalness: 0.85, roughness: 0.38, side: T.DoubleSide });
  for (const s of [1, -1]) for (const [y0, y1] of [[0.42, 0.56], [0.6, 0.74]]) add(band(s * LIMIT, s * (LIMIT + 0.04), y0, y1, 1), metal);
  const posts = [];
  for (let i = 0; i < N; i += 2) for (const s of [1, -1]) posts.push([pts[i].x + nor[i].x * s * (LIMIT + 0.09), pts[i].z + nor[i].z * s * (LIMIT + 0.09)]);
  const dummy = new T.Object3D();
  const instances = (geo, mat, list, place) => { const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((v, i) => { dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); place(dummy, v, i); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); if (v.color) m.setColorAt(i, v.color); }); root.add(m); return m; };
  instances(new T.BoxGeometry(0.09, 0.8, 0.09), metal, posts, (d, [x, z]) => d.position.set(x, 0.4, z));
  const glowMat = new T.MeshBasicMaterial({ color: 0x8a5a20 });
  instances(new T.BoxGeometry(0.1, 0.09, 0.1), glowMat, posts.filter((_, i) => i % 6 < 2), (d, [x, z]) => d.position.set(x, 0.78, z));

  // terreno: piano vicino alla strada, colline e monti lontano
  const hill = (x, z) => {
    const near = Math.min(1, Math.max(0, (clear(x, z) - 16) / 34));
    const far = Math.min(1, Math.max(0, (Math.hypot(x - 160, z - 20) - 420) / 300));
    const roll = Math.sin(x / 47) * Math.cos(z / 61) * 7 + Math.sin((x + z) / 29) * 2.5 + 6;
    const peaks = 90 + 55 * Math.sin(Math.atan2(z - 20, x - 160) * 7) + 25 * Math.sin(Math.atan2(z - 20, x - 160) * 17 + 1);
    return near * Math.max(0, roll) + far * far * peaks;
  };
  const gg = new T.PlaneGeometry(1600, 1600, 220, 220); gg.rotateX(-Math.PI / 2); gg.translate(160, 0, 20);
  { const p = gg.attributes.position, col = [], c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = hill(x, z); p.setY(i, y - 0.04);
      const f = Math.sin(x / 23) * Math.sin(z / 31) * 0.5 + 0.5;
      c.set(f > 0.62 ? 0xa8a15a : f > 0.3 ? 0x6f8a3c : 0x567334); if (y > 60) c.lerp(new T.Color(0x77706a), Math.min(1, (y - 60) / 45));
      c.multiplyScalar(0.9 + rnd() * 0.2); col.push(c.r, c.g, c.b);
    }
    gg.setAttribute('color', new T.Float32BufferAttribute(col, 3)); gg.computeVertexNormals(); }
  const grassTex = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, '#c9ccbb', ['#ffffff', '#9ea48a', '#e4e6d2', '#7f8570'], 7000, 4)); grassTex.repeat.set(320, 320);
  add(gg, std({ vertexColors: true, map: grassTex, roughness: 1 }));

  // erba a ciuffi vicino al guardrail
  const tuftTex = canvasTex(128, 128, (g) => { for (let i = 0; i < 90; i++) { const x = 14 + rnd() * 100; g.strokeStyle = ['#7f9a3f', '#5f7d2f', '#a9a95a'][i % 3]; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + rnd() * 20 - 10, 80, x + rnd() * 44 - 22, 30 + rnd() * 60); g.stroke(); } });
  const card = (w, h) => { const a = new T.PlaneGeometry(w, h); a.translate(0, h / 2, 0); const b = a.clone(); b.rotateY(Math.PI / 2); return mergeGeometries([a, b]); };
  const tufts = [];
  for (let i = 0; i < N; i++) for (const s of [1, -1]) for (let k = 0; k < 3; k++) { const off = s * (8.3 + rnd() * 7), x = pts[i].x + nor[i].x * off + rnd() * 2 - 1, z = pts[i].z + nor[i].z * off + rnd() * 2 - 1; if (clear(x, z) > 7.8) tufts.push([x, z]); }
  instances(card(1.1, 0.55), std({ map: tuftTex, alphaTest: 0.4, side: T.DoubleSide }), tufts, (d, [x, z], i) => { d.position.set(x, hill(x, z) - 0.04, z); d.rotation.y = i; d.scale.setScalar(0.6 + (i % 9) / 12); });

  // alberi: cipressi, pini marittimi e querce
  const leaf = (base, cols) => canvasTex(128, 128, (g, w, h) => speckle(g, w, h, base, cols, 2600, 5));
  const lumpy = (g, k) => { const p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + k * Math.sin(v.x * 4.1 + v.y * 5.3) * Math.cos(v.z * 4.7)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
  const at = (min, max, count, ok = () => true) => { const out = []; for (let t = 0; t < count * 6 && out.length < count; t++) { const i = rnd() * N | 0, off = (rnd() < 0.5 ? -1 : 1) * (min + rnd() * (max - min)); const x = pts[i].x + nor[i].x * off, z = pts[i].z + nor[i].z * off; if (clear(x, z) > min - 0.5 && ok(x, z)) out.push({ x, z, y: hill(x, z), s: 0.75 + rnd() * 0.6 }); } return out; };
  const trunk = std({ color: 0x5d4531 });
  const trunkGeo = new T.CylinderGeometry(0.14, 0.24, 1, 7); trunkGeo.translate(0, 0.5, 0);
  const tree = (list, th, crownGeo, crownY, mat) => {
    instances(trunkGeo, trunk, list, (d, v) => { d.position.set(v.x, v.y - 0.1, v.z); d.scale.set(v.s, th * v.s, v.s); });
    list.forEach((v) => v.color = new T.Color().setScalar(0.8 + rnd() * 0.4));
    instances(crownGeo, mat, list, (d, v, i) => { d.position.set(v.x, v.y + crownY * v.s, v.z); d.scale.setScalar(v.s); d.rotation.y = i; });
  };
  const cyp = new T.SphereGeometry(1, 12, 14); cyp.scale(0.85, 3.6, 0.85);
  tree(at(10.5, 30, 230), 1.5, lumpy(cyp, 0.08), 4.4, std({ map: leaf('#2b472a', ['#3d6236', '#1c321c', '#4a7040']) }));
  const pine = new T.SphereGeometry(3, 16, 10); pine.scale(1, 0.42, 1);
  tree(at(11, 60, 240), 5.6, lumpy(pine, 0.07), 6, std({ map: leaf('#3a5a2b', ['#54793a', '#27421d', '#6b8c46']) }));
  const oak = new T.IcosahedronGeometry(2.3, 3);
  tree(at(14, 130, 800), 2.2, lumpy(oak, 0.11), 3.4, std({ map: leaf('#4b6b2c', ['#69893a', '#34501f', '#87a04c']) }));

  // casali di campagna
  const wallTex = canvasTex(256, 128, (g) => { speckle(g, 256, 128, '#d9a766', ['#e5b87a', '#c99453'], 1500); for (let x = 22; x < 256; x += 62) { g.fillStyle = '#efe4c8'; g.fillRect(x - 4, 34, 34, 46); g.fillStyle = '#3d4a3a'; g.fillRect(x, 38, 26, 38); g.fillStyle = '#2a2f33'; g.fillRect(x + 12, 38, 2, 38); } });
  const houses = at(24, 75, 16, (x, z) => hill(x, z) < 3);
  for (const h of houses) {
    const g = new T.Group(); g.position.set(h.x, h.y, h.z); g.rotation.y = rnd() * 6.3;
    const body = new T.Mesh(new T.BoxGeometry(11, 6, 7), std({ map: wallTex })); body.position.y = 3;
    const roofShape = new T.Shape([new T.Vector2(-4.2, 0), new T.Vector2(4.2, 0), new T.Vector2(0, 2.3)]);
    const roof = new T.Mesh(new T.ExtrudeGeometry(roofShape, { depth: 12, bevelEnabled: false }), std({ color: 0xa4512f })); roof.rotation.y = Math.PI / 2; roof.position.set(-6, 6, 0);
    g.add(body, roof); root.add(g);
  }

  // arco del traguardo
  const sign = canvasTex(1024, 128, (g) => { g.fillStyle = '#10233f'; g.fillRect(0, 0, 1024, 128); for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#000'; g.fillRect(i * 32, j * 14, 32, 14); g.fillRect(i * 32, 100 + j * 14, 32, 14); } g.fillStyle = '#fff'; g.font = 'bold 60px Arial'; g.textAlign = 'center'; g.fillText('GRAN PREMIO REGATA', 512, 88); });
  const start = 12, sp = pts[start], st = tan[start], yaw = Math.atan2(st.x, st.z);
  const arch = new T.Group(); arch.position.copy(sp); arch.rotation.y = yaw; root.add(arch);
  for (const s of [1, -1]) { const p = new T.Mesh(new T.BoxGeometry(0.4, 6, 0.4), metal); p.position.set(s * 7.6, 3, 0); arch.add(p); }
  for (const s of [1, -1]) { const b = new T.Mesh(new T.PlaneGeometry(15.6, 1.9), new T.MeshBasicMaterial({ map: sign })); b.position.set(0, 5.6, s * 0.02); b.rotation.y = s > 0 ? 0 : Math.PI; arch.add(b); }

  const sky = skyDome(); root.add(sky.mesh);
  const sIdx = 2, sq = pts[sIdx], sn = nor[sIdx];
  return {
    length, start, N, nearest, sky,
    spawn: { x: sq.x - sn.x * 2.6, z: sq.z - sn.z * 2.6, heading: Math.atan2(tan[sIdx].x, tan[sIdx].z) }, // corsia di destra
    line: pts,
    setLook(night, rain) { sky.uni.night.value = night ? 1 : 0; sky.uni.cloud.value = rain ? 1 : 0; glowMat.color.setHex(night ? 0xffb347 : 0x8a5a20); road.roughness = rain ? 0.28 : 0.88; },
    follow(p) { sky.mesh.position.set(p.x, 0, p.z); },
  };
}
