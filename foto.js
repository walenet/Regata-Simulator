// Modalita' "Foto": la carrozzeria viene rivestita con le fotografie (fiancate, muso e coda),
// con copriruota bianchi, portapacchi e targa come nelle immagini.
import * as T from 'three';

const BODY = /^(Carrozzeria|Porta_|Cofano|Baule|Fari|Freccia_Post|Coda|Stop|Retro|Tetto)/; // paraurti e mascherina restano quelli del modello
const SKIP = /Vetro|Cielo|Interno|Moquette|Tessuto|Specchio/;
const HIDE = /^(Targa|Logo_FIAT|Scritta)$/; // sostituite da targhe e scritte ritagliate dalle foto

export function createFoto({ car, model, paint, wheels, spoiler, deckY }) {
  const loader = new T.TextureLoader();
  const tex = (n) => { const t = loader.load(`assets/${n}.webp`); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t; };
  const uni = { uFoto: { value: 0 }, uGlow: { value: 0.2 }, uInv: { value: new T.Matrix4() }, uDx: { value: tex('foto_dx') }, uMuso: { value: tex('foto_muso') }, uCoda: { value: tex('foto_coda') } };

  const patch = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = 'uniform mat4 uInv; varying vec3 vCar; varying vec3 vCarN;\n' + sh.vertexShader.replace('#include <project_vertex>',
        `#include <project_vertex>
        mat4 toCar = uInv * modelMatrix; vCar = (toCar * vec4(transformed, 1.0)).xyz; vCarN = mat3(toCar) * objectNormal;`);
      sh.fragmentShader = `uniform float uFoto, uGlow; uniform sampler2D uDx, uMuso, uCoda; varying vec3 vCar; varying vec3 vCarN;
        vec4 fotoColor() {
          if (uFoto < 0.5) return vec4(0.0);
          vec3 n = normalize(vCarN);
          if (abs(vCar.x) > 0.6 && n.x * sign(vCar.x) > 0.45 && vCar.z < 1.88 && vCar.z > -2.13) {
            vec2 uv = vec2((vCar.z + 2.2) / 4.4, (vCar.y - 0.2) / 1.3);
            return vec4(texture2D(uDx, uv).rgb, 1.0);
          }
          if (vCar.z > 1.85 && n.z > 0.35 && vCar.y > 0.59 && vCar.y < 0.79 && abs(vCar.x) > 0.39 && abs(vCar.x) < 0.71) return vec4(texture2D(uMuso, vec2((vCar.x + 0.85) / 1.7, (vCar.y - 0.25) / 0.7)).rgb, 1.0);
          if (vCar.z < -1.85 && n.z < -0.35 && vCar.y > 0.665 && vCar.y < 0.875 && abs(vCar.x) > 0.27 && abs(vCar.x) < 0.745) return vec4(texture2D(uCoda, vec2((0.85 - vCar.x) / 1.7, (vCar.y - 0.25) / 0.7)).rgb, 1.0);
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

  // targhe e scritte: ritagli nitidi dalle foto, appoggiati sulla superficie
  const hidden = [], clear = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (HIDE.test(o.material.name)) hidden.push(o);
    let p = o; while (p.parent && p.parent !== model) p = p.parent;
    if (/^Freccia_Ant/.test(p.name)) clear.push({ m: o.material, color: o.material.color.clone() }); // davanti la freccia ha il vetro bianco
  });
  car.updateMatrixWorld(true);
  const ray = new T.Raycaster(), decals = new T.Group(); car.add(decals);
  const decal = (name, x, y, w, h, front) => {
    const dir = new T.Vector3(0, 0, front ? -1 : 1).transformDirection(car.matrixWorld);
    // il punto piu' sporgente sotto il riquadro, cosi' niente resta affondato
    let z = null;
    for (let dx = -0.5; dx <= 0.5; dx += 0.125) for (let dy = -0.5; dy <= 0.5; dy += 0.125) {
      ray.set(car.localToWorld(new T.Vector3(x + dx * w, y + dy * h, front ? 3.5 : -3.5)), dir);
      const hit = ray.intersectObject(model, true).find((k) => !hidden.includes(k.object));
      if (hit) { const q = car.worldToLocal(hit.point.clone()).z; z = z === null ? q : front ? Math.max(z, q) : Math.min(z, q); }
    }
    if (z === null) return;
    if (front && y > 0.6) z = Math.max(z, 2.104); // davanti alle lamelle della mascherina
    const t = tex('dec_' + name);
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.5, transparent: true, alphaTest: 0.05 }));
    m.position.set(x, y, z + (front ? 0.006 : -0.006)); if (!front) m.rotation.y = Math.PI; decals.add(m);
  };
  decal('targa_ant', 0, 0.475, 0.40, 0.125, true);
  decal('fiat', 0.27, 0.66, 0.135, 0.036, true);
  decal('targa_post', 0, 0.772, 0.50, 0.152, false);
  decal('fiat', 0.54, 0.912, 0.14, 0.037, false);
  decal('super', 0.54, 0.955, 0.17, 0.034, false);
  decal('regata', -0.5, 0.93, 0.27, 0.047, false);

  // copriruota bianchi: un disco fotografato sul lato esterno di ogni ruota
  const cap = tex('foto_ruota');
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
    rack.visible = decals.visible = on; spoiler.visible = !on; hidden.forEach((o) => o.visible = !on);
    clear.forEach(({ m, color }) => m.color.copy(on ? new T.Color(0xe4e8ea) : color)); caps.forEach((c) => c.visible = on);
  }
  set(false);
  return { set, update(night) { car.updateMatrixWorld(); uni.uInv.value.copy(car.matrixWorld).invert(); uni.uGlow.value = night ? 0.03 : 0.22; } };
}
