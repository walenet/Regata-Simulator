// Materiali della strada con rilievo: asfalto, sampietrini e marciapiede (colore + mappa delle normali + ruvidita').
import * as T from 'three';

let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// rumore che si ripete senza giunte
function noise(n, cells) {
  const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(n * n), k = cells / n;
  for (let y = 0; y < n; y++) {
    const fy = y * k, y0 = fy | 0, y1 = (y0 + 1) % cells; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < n; x++) {
      const fx = x * k, x0 = fx | 0, x1 = (x0 + 1) % cells; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
      out[y * n + x] = a + (b - a) * tx + (c - a + (a - b + d - c) * tx) * ty;
    }
  }
  return out;
}

function material(n, pixel, strength) {
  const h = new Float32Array(n * n), col = new Uint8ClampedArray(n * n * 4), rough = new Uint8ClampedArray(n * n * 4), nor = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, p = pixel(x, y, i);
    h[i] = p[3]; col.set([p[0], p[1], p[2], 255], i * 4); const r = p[4] * 255; rough.set([r, r, r, 255], i * 4);
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const at = (a, b) => h[((b + n) % n) * n + ((a + n) % n)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1);
    nor.set([128 - 127 * dx / l, 128 + 127 * dy / l, 128 + 127 / l, 255], (y * n + x) * 4);
  }
  const tex = (data, srgb) => {
    const c = document.createElement('canvas'); c.width = c.height = n;
    c.getContext('2d').putImageData(new ImageData(data, n, n), 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  return new T.MeshStandardMaterial({ map: tex(col, true), normalMap: tex(nor), roughnessMap: tex(rough), roughness: 1, metalness: 0 });
}

export function asphalt() {
  const n = 1024, patch = noise(n, 5), mid = noise(n, 48), grain = noise(n, 340), stone = noise(n, 200);
  return material(n, (x, y, i) => {
    const s = stone[i] > 0.66 ? (stone[i] - 0.66) * 150 : 0;               // pietrisco chiaro
    const wear = Math.exp(-(((y / n - 0.27) / 0.07) ** 2)) + Math.exp(-(((y / n - 0.73) / 0.07) ** 2)); // tracce delle ruote
    const v = 62 + (patch[i] - 0.5) * 26 + (mid[i] - 0.5) * 16 + (grain[i] - 0.5) * 30 + s * 0.7 - wear * 9;
    return [v, v, v + 3, grain[i] * 0.6 + s * 0.02, 0.92 - wear * 0.14 - (patch[i] - 0.5) * 0.1];
  }, 1.4);
}

export function sampietrini() {
  const n = 1024, per = 24, size = n / per, grain = noise(n, 260), mid = noise(n, 60);
  const tone = Array.from({ length: per * per }, () => [rnd(), rnd() - 0.5, rnd() - 0.5]);
  return material(n, (x, y, i) => {
    const row = (y / size) | 0, xx = (x + (row % 2) * size / 2 + (mid[i] - 0.5) * 7) % n, cx = (xx / size) | 0;
    const [v0, jx, jy] = tone[row * per + (cx % per)];
    const u = Math.abs((xx % size) / size - 0.5 - jx * 0.05) * 2, w = Math.abs(((y + (grain[i] - 0.5) * 5) % size) / size - 0.5 - jy * 0.05) * 2;
    const d = Math.pow(u ** 5 + w ** 5, 0.2);                             // quadrato con gli angoli tondi
    if (d > 0.9) { const f = 34 + grain[i] * 22; return [f, f - 3, f - 8, 0, 1]; }   // fuga
    const dome = Math.sqrt(Math.max(0, 1 - (d / 0.92) ** 4));
    const v = 48 + v0 * 34 + (grain[i] - 0.5) * 26 + dome * 10;
    return [v, v - 1, v - 1, dome * 3.2 + grain[i] * 0.5 + jx * (u - 0.5), 0.62 + (1 - dome) * 0.3 + (v0 - 0.5) * 0.2];
  }, 1.6);
}

export function marciapiede() {
  const n = 512, grain = noise(n, 200), patch = noise(n, 8);
  return material(n, (x, y, i) => {
    const joint = x % 128 < 4 || (y + (((x / 128) | 0) % 2) * 64) % 128 < 4;
    const v = (joint ? 90 : 158) + (grain[i] - 0.5) * 30 + (patch[i] - 0.5) * 30;
    return [v, v - 5, v - 14, joint ? 0 : 1.5 + grain[i] * 0.4, 0.85];
  }, 1.2);
}
