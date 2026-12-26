// Citta' fotografica: Google Photorealistic 3D Tiles tramite Cesium ion.
// La chiave la inserisce chi gioca e resta solo nel suo browser.
import * as T from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { CesiumIonAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/gltf-plugin';
import { ReorientationPlugin } from '3d-tiles-renderer/three/reorient-plugin';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export function createPhotoCity({ scene, camera, renderer, zone, token, onError }) {
  const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
  const tiles = new TilesRenderer();
  tiles.registerPlugin(new CesiumIonAuthPlugin({ apiToken: token, assetId: '2275207', autoRefreshToken: true }));
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco, autoDispose: false }));
  tiles.registerPlugin(new ReorientationPlugin({ lat: zone.lat * Math.PI / 180, lon: zone.lon * Math.PI / 180 }));
  tiles.errorTarget = 12;
  // il riorientamento mette X a ovest e Z a nord: il gioco usa X a est e Z a sud
  const root = new T.Group(); root.rotation.y = Math.PI; root.add(tiles.group); scene.add(root);

  let night = false, failed = false, loaded = 0;
  const tint = (o) => o.traverse((m) => { if (m.isMesh) m.material.color.setHex(night ? 0x39415c : 0xffffff); });
  tiles.addEventListener('load-model', (e) => { loaded++; tint(e.scene); });
  tiles.addEventListener('load-error', (e) => {
    if (failed || loaded) return; // un singolo riquadro mancante non conta
    failed = true; onError(String(e.error?.message || e.error || ''));
  });

  const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0), from = new T.Vector3(), list = [];
  return {
    setNight(on) { night = on; tint(tiles.group); },
    update() {
      camera.updateMatrixWorld();
      tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer); tiles.update();
    },
    // il punto piu' basso sotto (x, z): la strada, non tetti o chiome
    ground(x, z) {
      root.updateMatrixWorld(true);
      ray.set(from.set(x, 900, z), down);
      const hits = ray.intersectObject(tiles.group, true);
      return hits.length ? hits[hits.length - 1].point.y : null;
    },
    credits() {
      list.length = 0; tiles.getAttributions(list);
      return ['Google', ...list.filter((a) => a.type === 'string').map((a) => a.value), 'Cesium ion'].join(' · ');
    },
    dispose() { scene.remove(root); tiles.dispose(); draco.dispose(); },
  };
}
