// Ritocchi dalle foto: spoiler della Regata ES sul baule e lamelle orizzontali nella mascherina.
import * as T from 'three';

export function addDetails(car, model) {
  const black = new T.MeshPhysicalMaterial({ color: 0x111214, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  // quota del baule, misurata sul modello
  car.updateMatrixWorld(true);
  const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0).transformDirection(car.matrixWorld);
  const deck = (x, z) => { ray.set(car.localToWorld(new T.Vector3(x, 2, z)), down); const h = ray.intersectObject(model, true)[0]; return h ? car.worldToLocal(h.point.clone()).y : null; };
  const zTail = -2.0, y = deck(0, zTail) ?? 1.0;
  // profilo (z, y): rampa che sale verso la coda, con il bordo rialzato
  const shape = new T.Shape([[0.17, -0.005], [-0.09, -0.005], [-0.105, 0.075], [-0.06, 0.08], [0.02, 0.03]].map(([a, b]) => new T.Vector2(a, b)));
  const geo = new T.ExtrudeGeometry(shape, { depth: 1.44, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 2 });
  geo.rotateY(-Math.PI / 2); geo.translate(0.72, 0, 0); // x del profilo -> z dell'auto
  const spoiler = new T.Mesh(geo, black); spoiler.name = 'Spoiler'; spoiler.position.set(0, y, zTail); spoiler.castShadow = true; car.add(spoiler);
  // lamelle della mascherina, ai lati e dietro le cinque barre cromate
  const slats = [];
  for (let i = 0; i < 7; i++) { const s = new T.Mesh(new T.BoxGeometry(0.76, 0.006, 0.006), black); s.position.set(0, 0.645 + i * 0.017, 2.088); car.add(s); slats.push(s); }
  // le cinque barre oblique, intere
  const chrome = new T.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 0.9, roughness: 0.22 });
  for (let i = -2; i <= 2; i++) { const b = new T.Mesh(new T.BoxGeometry(0.012, 0.126, 0.008), chrome); b.position.set(i * 0.033, 0.69, 2.104); b.rotation.z = -0.34; car.add(b); }
  return { spoiler, slats, y };
}
