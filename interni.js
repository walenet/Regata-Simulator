// Finiture dell'abitacolo: grana delle plastiche, velluto a righine, moquette e volante a 4 razze.
// Tutto disegnato dal codice, usando le foto solo come riferimento.
import * as T from 'three';

function noiseTexture(size = 256, cells = 3) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < size * size; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 128; img.data[i * 4 + 3] = 255; }
  for (let n = 0; n < size * size / 5; n++) {
    const x = rnd() * size | 0, y = rnd() * size | 0, r = 1 + rnd() * cells, v = rnd() < 0.5 ? -1 : 1;
    for (let dy = -r | 0; dy <= r; dy++) for (let dx = -r | 0; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const k = (((y + dy + size) % size) * size + ((x + dx + size) % size)) * 4;
      const p = Math.max(0, Math.min(255, img.data[k] + v * 22));
      img.data[k] = img.data[k + 1] = img.data[k + 2] = p;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}
let NOISE;

// proiezione su tre piani nello spazio dell'oggetto: non servono coordinate UV
function detail(m, { scale = 9, amp = 0.35, stripes = 0 } = {}) {
  NOISE ||= noiseTexture();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: NOISE };
    sh.vertexShader = 'varying vec3 vObj; varying vec3 vObjN;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vObj = position; vObjN = normal;');
    sh.fragmentShader = 'uniform sampler2D uNoise; varying vec3 vObj; varying vec3 vObjN;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = abs(normalize(vObjN)); wn = pow(wn, vec3(4.0)); wn /= wn.x + wn.y + wn.z;
        float nz = texture2D(uNoise, vObj.zy * ${scale.toFixed(2)}).r * wn.x + texture2D(uNoise, vObj.xz * ${scale.toFixed(2)}).r * wn.y + texture2D(uNoise, vObj.xy * ${scale.toFixed(2)}).r * wn.z;
        float grain = (nz - 0.5) * 2.0;
        diffuseColor.rgb *= 1.0 + grain * ${amp.toFixed(3)};
        ${stripes ? `float st = sin(vObj.z * ${stripes.toFixed(1)}); diffuseColor.rgb *= 1.0 + 0.16 * smoothstep(-0.2, 0.9, st) - 0.09;` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - grain * 0.18, 0.05, 1.0);`);
  };
  m.customProgramCacheKey = () => `det${scale}_${amp}_${stripes}`;
  m.needsUpdate = true;
}

const STYLE = {
  Interno_Plancia: { color: 0x3b3837, roughness: 0.62, detail: { scale: 11, amp: 0.3 } },
  Interno_Plastica: { color: 0x55524f, roughness: 0.55, detail: { scale: 11, amp: 0.24 } },
  Moquette: { color: 0x2c2b29, roughness: 1, detail: { scale: 5, amp: 0.8 } },
  Cielo: { color: 0x8f897d, roughness: 1, detail: { scale: 6, amp: 0.22 } },
  Tessuto: { color: 0xa9a7a4, roughness: 1, detail: { scale: 7, amp: 0.3, stripes: 520 } },
  Tessuto_Lato: { color: 0x94928f, roughness: 1, detail: { scale: 7, amp: 0.3, stripes: 520 } },
  Poggiatesta: { color: 0x9b9996, roughness: 1, detail: { scale: 7, amp: 0.3, stripes: 520 } },
};
const done = new Set();
export function finish(mesh) {
  const m = mesh.material, s = STYLE[m.name];
  if (!s) return;
  mesh.receiveShadow = true;
  if (done.has(m)) return;
  done.add(m);
  m.color.setHex(s.color); m.roughness = s.roughness; m.metalness = 0; m.envMapIntensity = 0.7;
  detail(m, s.detail);
}

// Volante: corona grossa, quattro razze e grande tampone rettangolare. Assi locali: x destra, y alto, z verso chi guida.
export function buildWheel(radius) {
  const skin = new T.MeshStandardMaterial({ color: 0x45413e, roughness: 0.42 });
  const pad = new T.MeshStandardMaterial({ color: 0x4d4946, roughness: 0.55 });
  detail(skin, { scale: 22, amp: 0.3 }); detail(pad, { scale: 22, amp: 0.34 });
  const R = radius, g = new T.Group();
  const rim = new T.Mesh(new T.TorusGeometry(R - 0.018, 0.018, 16, 72), skin);
  const u = R - 0.022;
  const web = new T.Shape(); web.absarc(0, 0, u, 0, Math.PI * 2, false);
  const hole = (pts) => { const p = new T.Path(); pts(p); web.holes.push(p); };
  const A = (d) => [Math.cos(d * Math.PI / 180) * u * 0.985, Math.sin(d * Math.PI / 180) * u * 0.985];
  // apertura superiore, inferiore e le due laterali
  hole((p) => { p.moveTo(...A(16)); p.absarc(0, 0, u * 0.985, 16 * Math.PI / 180, 164 * Math.PI / 180, false); p.lineTo(-u * 0.55, u * 0.22); p.lineTo(u * 0.55, u * 0.22); p.closePath(); });
  hole((p) => { p.moveTo(...A(238)); p.absarc(0, 0, u * 0.985, 238 * Math.PI / 180, 302 * Math.PI / 180, false); p.lineTo(u * 0.3, -u * 0.36); p.lineTo(-u * 0.3, -u * 0.36); p.closePath(); });
  for (const s of [1, -1]) hole((p) => {
    const q = (x, y) => [s * x, y];
    p.moveTo(...q(u * 0.64, -u * 0.04)); p.lineTo(...q(u * 0.94, -u * 0.06)); p.lineTo(...q(u * 0.69, -u * 0.67)); p.lineTo(...q(u * 0.5, -u * 0.34)); p.closePath();
  });
  const spokes = new T.Mesh(new T.ExtrudeGeometry(web, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, curveSegments: 32 }), skin);
  spokes.position.z = -0.022;
  const w = R * 1.04, h = R * 0.5, r = 0.014;
  const box = new T.Shape();
  box.moveTo(-w / 2 + r, -h / 2); box.lineTo(w / 2 - r, -h / 2); box.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); box.lineTo(w / 2, h / 2 - r); box.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); box.lineTo(-w / 2 + r, h / 2); box.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); box.lineTo(-w / 2, -h / 2 + r); box.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const center = new T.Mesh(new T.ExtrudeGeometry(box, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 3 }), pad);
  center.position.set(0, -R * 0.06, -0.012);
  g.add(rim, spokes, center);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
