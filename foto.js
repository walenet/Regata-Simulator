// Modalita' "Foto": la carrozzeria viene rivestita con le fotografie (fiancate, muso e coda),
// con copriruota bianchi, portapacchi e targa come nelle immagini.
import * as T from 'three';

const BODY = /^(Carrozzeria|Porta_|Cofano|Baule|Paraurti|Frontale|Fari|Freccia|Coda|Stop|Retro|Tetto)/;
const SKIP = /Vetro|Cielo|Interno|Moquette|Tessuto|Specchio/;

export function createFoto({ car, model, paint, wheels, spoiler, slats, deckY }) {
  const loader = new T.TextureLoader();
  const tex = (n) => { const t = loader.load(`assets/foto_${n}.webp`); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t; };
  const uni = { uFoto: { value: 0 }, uGlow: { value: 0.2 }, uInv: { value: new T.Matrix4() }, uDx: { value: tex('dx') }, uSx: { value: tex('sx') }, uMuso: { value: tex('muso') }, uCoda: { value: tex('coda') } };

  const patch = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = 'uniform mat4 uInv; varying vec3 vCar; varying vec3 vCarN;\n' + sh.vertexShader.replace('#include <project_vertex>',
        `#include <project_vertex>
        mat4 toCar = uInv * modelMatrix; vCar = (toCar * vec4(transformed, 1.0)).xyz; vCarN = mat3(toCar) * objectNormal;`);
      sh.fragmentShader = `uniform float uFoto, uGlow; uniform sampler2D uDx, uSx, uMuso, uCoda; varying vec3 vCar; varying vec3 vCarN;
        vec4 fotoColor() {
          if (uFoto < 0.5) return vec4(0.0);
          vec3 n = normalize(vCarN);
          if (abs(vCar.x) > 0.6 && n.x * sign(vCar.x) > 0.45 && vCar.z < 2.12 && vCar.z > -2.13) {
            vec2 uv = vec2((vCar.z + 2.2) / 4.4, (vCar.y - 0.2) / 1.3);
            return vec4(vCar.x > 0.0 ? texture2D(uSx, uv).rgb : texture2D(uDx, uv).rgb, 1.0);
          }
          if (vCar.z > 1.85 && n.z > 0.35 && vCar.y < 0.8) return vec4(texture2D(uMuso, vec2((vCar.x + 0.85) / 1.7, (vCar.y - 0.25) / 0.7)).rgb, 1.0);
          if (vCar.z < -1.85 && n.z < -0.35 && vCar.y < 0.95) return vec4(texture2D(uCoda, vec2((0.85 - vCar.x) / 1.7, (vCar.y - 0.25) / 0.7)).rgb, 1.0);
          return vec4(0.0);
        }\n` + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n vec4 foto = fotoColor(); diffuseColor.rgb = mix(diffuseColor.rgb, foto.rgb * (1.0 - uGlow), foto.a);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - foto.a; roughnessFactor = mix(roughnessFactor, 0.38, foto.a);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += foto.rgb * uGlow * foto.a;');
    };
    m.customProgramCacheKey = () => 'foto';
    m.needsUpdate = true;
  };
  const done = new Set();
  model.traverse((o) => {
    if (!o.isMesh || SKIP.test(o.material.name)) return;
    let p = o; while (p.parent && p.parent !== model) p = p.parent;
    if (!BODY.test(p.name)) return;
    if (!done.has(o.material)) { done.add(o.material); patch(o.material); }
  });

  // copriruota bianchi: un disco fotografato sul lato esterno di ogni ruota
  const cap = tex('ruota');
  const capMat = new T.MeshStandardMaterial({ map: cap, emissive: 0xffffff, emissiveMap: cap, emissiveIntensity: 0.15, roughness: 0.4 });
  const caps = wheels.map(({ o }) => {
    const d = new T.Mesh(new T.CircleGeometry(0.19, 48), capMat);
    car.updateMatrixWorld(true);
    const left = car.worldToLocal(o.getWorldPosition(new T.Vector3())).x > 0;
    const side = left ? -1 : 1; // il modello e' ruotato: il lato sinistro guarda -z locale
    d.position.z = side * 0.104; if (left) d.rotation.y = Math.PI;
    o.add(d); return d;
  });

  // portapacchi sul baule
  const tube = new T.MeshStandardMaterial({ color: 0x0e0f10, roughness: 0.35, metalness: 0.5 });
  const rack = new T.Group(); car.add(rack);
  const bar = (pts, r) => { const c = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)), false, 'catmullrom', 0.08); const m = new T.Mesh(new T.TubeGeometry(c, 48, r, 10), tube); m.castShadow = true; rack.add(m); };
  const h = deckY + 0.085, z0 = -1.55, z1 = -2.06;
  for (const x of [-0.62, 0.62]) { bar([[x, h, z0], [x, h, z1]], 0.019); for (const z of [z0 - 0.03, z1 + 0.04]) bar([[x, deckY - 0.04, z], [x, h, z]], 0.022); }
  for (let i = 0; i < 6; i++) { const z = z0 + (z1 - z0) * i / 5; bar([[-0.62, h, z], [0.62, h, z]], 0.012); }
  bar([[-0.64, h, z1 + 0.09], [-0.66, h + 0.17, z1 - 0.04], [-0.6, h + 0.2, z1 - 0.06], [0.6, h + 0.2, z1 - 0.06], [0.66, h + 0.17, z1 - 0.04], [0.64, h, z1 + 0.09]], 0.022);

  const normal = { color: paint.color.clone(), metalness: paint.metalness };
  function set(on) {
    uni.uFoto.value = on ? 1 : 0;
    paint.color.set(on ? 0x9c0003 : normal.color); paint.metalness = on ? 0.05 : normal.metalness;
    rack.visible = on; spoiler.visible = !on; slats.forEach((s) => s.visible = !on); caps.forEach((c) => c.visible = on);
  }
  set(false);
  return { set, update(night) { car.updateMatrixWorld(); uni.uInv.value.copy(car.matrixWorld).invert(); uni.uGlow.value = night ? 0.03 : 0.22; } };
}
