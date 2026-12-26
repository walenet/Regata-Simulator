// Mappa di Roma da dati reali OpenStreetMap (Overpass API), con quartiere di riserva se la rete manca.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ZONES = {
  colosseo:  { name: 'Colosseo',  lat: 41.8904, lon: 12.4925 },
  sanpietro: { name: 'San Pietro', lat: 41.9026, lon: 12.4604 },
  aurelio:   { name: 'Aurelio',   lat: 41.8968, lon: 12.4262 },
};
const RADIUS = 420;
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const ROAD_W = { motorway: 13, trunk: 12, primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 7, living_street: 6, service: 4.5, pedestrian: 6, footway: 2, path: 1.5, steps: 2, cycleway: 2, track: 3 };
const WALK = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian']);

async function download(zone) {
  const a = `(around:${RADIUS},${zone.lat},${zone.lon})`;
  const q = `[out:json][timeout:25];(way["highway"]${a};way["building"]${a};relation["building"]${a};way["leisure"~"park|garden"]${a};way["landuse"~"grass|forest"]${a};way["natural"="water"]${a};node["natural"="tree"]${a};);out body geom;`;
  const key = 'https://cache.local/osm-' + zone.lat + '-' + zone.lon;
  let cache = null;
  try { cache = await caches.open('regata-osm'); const hit = await cache.match(key); if (hit) return await hit.json(); } catch {}
  for (const url of SERVERS) {
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 20000);
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal: c.signal });
      clearTimeout(t);
      if (!r.ok) continue;
      const data = await r.json();
      if (!data.elements?.length) continue;
      try { await cache?.put(key, new Response(JSON.stringify(data))); } catch {}
      return data;
    } catch {}
  }
  return null;
}

// ---------- quartiere di riserva (non reale), stesso formato di OSM ----------
function fallback(zone) {
  const el = []; const k = 111320, kx = k * Math.cos(zone.lat * Math.PI / 180);
  const ll = (x, y) => ({ lon: zone.lon + x / kx, lat: zone.lat + y / k });
  const way = (tags, pts) => el.push({ type: 'way', tags, geometry: pts.map(p => ll(...p)) });
  const bend = (i, t) => Math.sin(t / 90 + i) * 12;
  const step = 76;
  for (let i = -4; i <= 4; i++) {
    const v = [], h = [];
    for (let t = -380; t <= 380; t += 20) { v.push([i * step + bend(i, t), t]); h.push([t, i * step + bend(i + 2, t)]); }
    way({ highway: i % 3 ? 'residential' : 'secondary' }, v);
    way({ highway: i % 3 ? 'residential' : 'secondary' }, h);
  }
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
    const cx = i * step + step / 2 + bend(i, j * step + 38), cy = j * step + step / 2 + bend(j + 2, i * step + 38);
    if (rnd() < 0.12) { way({ leisure: 'park' }, [[cx - 24, cy - 24], [cx + 24, cy - 24], [cx + 24, cy + 24], [cx - 24, cy + 24]]); continue; }
    for (const [dx, dy] of [[-13, -13], [13, -13], [13, 13], [-13, 13]]) {
      const w = 9 + rnd() * 3, d = 9 + rnd() * 3, x = cx + dx, y = cy + dy;
      way({ building: 'yes', 'building:levels': String(3 + Math.floor(rnd() * 4)) }, [[x - w, y - d], [x + w, y - d], [x + w, y + d], [x - w, y + d], [x - w, y - d]]);
    }
  }
  return { elements: el };
}

// ---------- texture ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
function noise(g, w, h, base, amp, n) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * amp})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
}
// una campata (3,4 m) x un piano (3,3 m): finestra romana con persiane e cornice
function facade(wall, shutter, lit) {
  return canvasTex(128, 128, (g) => {
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); if (Math.random() < 0.9) { g.fillStyle = '#ffcf7a'; g.fillRect(46, 30, 36, 66); } return; }
    noise(g, 128, 128, wall, 0.08, 900);
    g.fillStyle = '#e8dcc3'; g.fillRect(38, 22, 52, 80);
    g.fillStyle = '#2b333a'; g.fillRect(46, 30, 36, 66);
    g.fillStyle = '#5d7385'; g.fillRect(48, 32, 15, 30);
    g.fillStyle = shutter; g.fillRect(28, 30, 17, 66); g.fillRect(83, 30, 17, 66);
    g.strokeStyle = 'rgba(0,0,0,.35)'; for (let y = 34; y < 94; y += 6) { g.beginPath(); g.moveTo(29, y); g.lineTo(44, y); g.moveTo(84, y); g.lineTo(99, y); g.stroke(); }
    g.fillStyle = '#cbbfa6'; g.fillRect(34, 100, 60, 6);
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 124, 128, 4);
  });
}
function shopfront() {
  return canvasTex(128, 128, (g) => {
    noise(g, 128, 128, '#a89a86', 0.1, 900);
    g.fillStyle = '#3a2f28'; g.fillRect(14, 28, 100, 100);
    g.fillStyle = '#6f8791'; g.fillRect(20, 40, 56, 80);
    g.fillStyle = '#4a382b'; g.fillRect(84, 40, 26, 88);
    g.fillStyle = ['#7d1f1f', '#1f4d35', '#22345e'][Math.floor(Math.random() * 3)]; g.fillRect(14, 22, 100, 14);
  });
}

export async function buildMap(scene, zoneKey, onStatus) {
  const zone = ZONES[zoneKey];
  onStatus(`Scarico le strade di ${zone.name} da OpenStreetMap…`);
  let data = await download(zone), real = true;
  if (!data) { data = fallback(zone); real = false; }
  const k = 111320, kx = k * Math.cos(zone.lat * Math.PI / 180);
  const P = (p) => new T.Vector2((p.lon - zone.lon) * kx, -(p.lat - zone.lat) * k); // x = est, z = sud
  const root = new T.Group(); scene.add(root);
  const bins = new Map();
  const put = (mat, geo) => { if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(geo.index ? geo.toNonIndexed() : geo); };
  const std = (o) => new T.MeshStandardMaterial({ roughness: 0.92, ...o });

  const asphalt = std({ map: canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#47494c', 0.16, 9000)) });
  const cobble = std({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#2c2c2e'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { const v = 62 + Math.random() * 30; g.fillStyle = `rgb(${v},${v - 2},${v - 4})`; g.fillRect(x + ((y / 16) % 2) * 8 + 1, y + 1, 14, 14); } }) });
  const walk = std({ map: canvasTex(128, 128, (g) => { noise(g, 128, 128, '#a49c90', 0.12, 1800); g.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } }) });
  const ground = std({ map: canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#8f8574', 0.14, 9000)) });
  const grass = std({ map: canvasTex(128, 128, (g, w, h) => noise(g, w, h, '#597238', 0.22, 3500)) });
  const water = std({ color: 0x3c6675, roughness: 0.15, metalness: 0.3 });
  const paint = std({ color: 0xe8e6da, roughness: 0.7 });
  const roof = std({ color: 0x9a5a40 });
  const palette = [['#c98f55', '#3f5b45'], ['#d8a866', '#6a4a35'], ['#b4644a', '#41564a'], ['#dcc39a', '#4c6150'], ['#c57b52', '#5a5248']];
  const walls = palette.map(([w, s]) => std({ map: facade(w, s), emissive: 0xffffff, emissiveMap: facade(w, s, true), emissiveIntensity: 0 }));
  const shops = std({ map: shopfront() });
  const stone = std({ map: canvasTex(128, 128, (g) => { noise(g, 128, 128, '#c3ab86', 0.2, 1600); g.fillStyle = '#4a3b2c'; g.beginPath(); g.moveTo(34, 128); g.lineTo(34, 60); g.arc(64, 60, 30, Math.PI, 0); g.lineTo(94, 128); g.fill(); g.fillStyle = '#d9c6a3'; g.fillRect(0, 0, 128, 12); }) });

  const flat = (pts, y, mat, uvScale = 8, holes = []) => {
    if (pts.length < 3) return;
    const s = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.y)));
    holes.forEach(h => s.holes.push(new T.Path(h.map(p => new T.Vector2(p.x, -p.y)))));
    const g = new T.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / uvScale, u.getY(i) / uvScale);
    put(mat, g);
  };
  const quads = (list, mat) => { // list di [a,b,c,d] Vector3 + uv
    const pos = [], uv = [];
    for (const [v, t] of list) for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(v[i].x, v[i].y, v[i].z); uv.push(t[i][0], t[i][1]); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); put(mat, g);
  };
  const ribbon = (pts, width, y, mat, uvScale = 6) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], d = b.clone().sub(a); const len = d.length(); if (len < 0.05) continue; d.divideScalar(len);
      const n = new T.Vector2(-d.y, d.x).multiplyScalar(width / 2);
      const v = [a.clone().add(n), b.clone().add(n), b.clone().sub(n), a.clone().sub(n)].map(p => new T.Vector3(p.x, y, p.y));
      out.push([v, [[0, 0], [len / uvScale, 0], [len / uvScale, width / uvScale], [0, width / uvScale]]]);
      // giunto tondo
      const c = new T.CircleGeometry(width / 2, 10); c.rotateX(-Math.PI / 2); c.translate(b.x, y - 0.001, b.y);
      const u = c.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, u.getX(j) * width / uvScale, u.getY(j) * width / uvScale); put(mat, c);
    }
    if (out.length) quads(out, mat);
  };

  const roads = [], buildings = [], parks = [], trees = [], lamps = [];
  for (const e of data.elements) {
    const t = e.tags || {};
    if (e.type === 'node' && t.natural === 'tree') { trees.push(P(e)); continue; }
    if (e.type === 'relation') {
      if (!t.building) continue;
      // unisce i tratti "outer"/"inner" in anelli chiusi
      const rings = (role) => {
        const segs = (e.members || []).filter(m => m.role === role && m.geometry).map(m => m.geometry.map(P)); const res = [];
        while (segs.length) {
          const r = segs.shift();
          for (let grew = true; grew && r[0].distanceTo(r.at(-1)) > 0.5;) {
            grew = false;
            for (let i = 0; i < segs.length; i++) {
              const s = segs[i];
              if (s[0].distanceTo(r.at(-1)) < 0.5) r.push(...s.slice(1)); else if (s.at(-1).distanceTo(r.at(-1)) < 0.5) r.push(...s.reverse().slice(1)); else continue;
              segs.splice(i, 1); grew = true; break;
            }
          }
          if (r.length > 3) res.push(r);
        }
        return res;
      };
      const inner = rings('inner');
      for (const o of rings('outer')) buildings.push({ pts: o, holes: inner, tags: t });
      continue;
    }
    if (!e.geometry) continue;
    const pts = e.geometry.map(P);
    if (t.highway) { if (ROAD_W[t.highway] && t.tunnel !== 'yes' && t.area !== 'yes') roads.push({ pts, type: t.highway, tags: t }); else if (t.area === 'yes') flat(pts, 0.015, cobble, 3); }
    else if (t.building) buildings.push({ pts, holes: [], tags: t });
    else if (t.natural === 'water') flat(pts, 0.012, water);
    else if (t.leisure || t.landuse) parks.push(pts);
  }

  // terreno, parchi, strade
  flat([new T.Vector2(-600, -600), new T.Vector2(600, -600), new T.Vector2(600, 600), new T.Vector2(-600, 600)], -0.02, ground);
  parks.forEach(p => flat(p, 0.005, grass, 5));
  for (const r of roads) {
    const w = +r.tags.width || ROAD_W[r.type];
    if (WALK.has(r.type)) { ribbon(r.pts, w, 0.02, r.type === 'pedestrian' ? cobble : walk, 3); continue; }
    ribbon(r.pts, w + 4, 0.025, walk, 3);
    const sett = /sett|cobble|paving/.test(r.tags.surface || '');
    ribbon(r.pts, w, 0.04 + (w % 5) * 0.001, sett ? cobble : asphalt, sett ? 3 : 8);
    if (w >= 7 && !sett) {
      let carry = 0; const dashes = [];
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i], d = r.pts[i + 1].clone().sub(a); const len = d.length(); if (!len) continue; d.divideScalar(len);
        for (let s = carry; s < len; s += 7) {
          const p = a.clone().addScaledVector(d, s), q = a.clone().addScaledVector(d, Math.min(len, s + 3)), n = new T.Vector2(-d.y, d.x).multiplyScalar(0.07);
          dashes.push([[p.clone().add(n), q.clone().add(n), q.clone().sub(n), p.clone().sub(n)].map(v => new T.Vector3(v.x, 0.052, v.y)), [[0, 0], [1, 0], [1, 1], [0, 1]]]);
          if (lamps.length < 260 && Math.round(s / 7) % 4 === 0) lamps.push(p.clone().add(new T.Vector2(-d.y, d.x).multiplyScalar(w / 2 + 1.2)));
        }
        carry = (carry + Math.ceil((len - carry) / 7) * 7) - len;
      }
      if (dashes.length) quads(dashes, paint);
    }
  }

  // edifici: pareti con finestre in scala reale, negozi al piano terra, tetto
  let n = 0;
  for (const b of buildings) {
    let pts = b.pts.slice(); if (pts.length > 2 && pts[0].distanceTo(pts.at(-1)) < 0.5) pts.pop(); if (pts.length < 3) continue;
    const id = n++, t = b.tags;
    const monument = t.historic || t.building === 'church' || t.amenity === 'place_of_worship' || t.tourism === 'attraction';
    let h = parseFloat(t.height) || (parseFloat(t['building:levels']) || (monument ? 6 : 4 + (id * 7) % 3)) * 3.3;
    h = Math.min(60, Math.max(3.3, h));
    const mat = monument ? stone : walls[id % walls.length];
    for (const ring of [pts, ...b.holes]) {
      const list = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], len = a.distanceTo(c); if (len < 0.2) continue;
        const bays = Math.max(1, Math.round(len / 3.4));
        const wall = (y0, y1, m) => { const v = [new T.Vector3(a.x, y0, a.y), new T.Vector3(c.x, y0, c.y), new T.Vector3(c.x, y1, c.y), new T.Vector3(a.x, y1, a.y)]; const q = [v, [[0, 0], [bays, 0], [bays, (y1 - y0) / 3.3], [0, (y1 - y0) / 3.3]]]; m === mat ? list.push(q) : quads([q], m); };
        if (!monument && h > 6) { wall(0, 3.6, shops); wall(3.6, h, mat); } else wall(0, h, mat);
      }
      if (list.length) quads(list, mat);
    }
    flat(pts, h, monument ? stone : roof, 4, b.holes);
    b.ring = pts; b.minx = Math.min(...pts.map(p => p.x)); b.maxx = Math.max(...pts.map(p => p.x)); b.minz = Math.min(...pts.map(p => p.y)); b.maxz = Math.max(...pts.map(p => p.y));
  }
  walls.forEach(m => m.side = T.DoubleSide); shops.side = stone.side = T.DoubleSide;

  for (const [mat, geos] of bins) {
    const m = new T.Mesh(mergeGeometries(geos, false), mat); m.receiveShadow = true; root.add(m); geos.forEach(g => g.dispose());
  }

  // pini romani e lampioni (istanze)
  const inPoly = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > z) !== (r[j].y > z) && x < (r[j].x - r[i].x) * (z - r[i].y) / (r[j].y - r[i].y) + r[i].x) c = !c; return c; };
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const p of parks) {
    const xs = p.map(v => v.x), zs = p.map(v => v.y), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let i = 0; i < Math.min(60, (x1 - x0) * (z1 - z0) / 160) && trees.length < 700; i++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (inPoly(x, z, p)) trees.push(new T.Vector2(x, z)); }
  }
  const inst = (geo, mat, spots, y) => { const m = new T.InstancedMesh(geo, mat, spots.length); const d = new T.Object3D(); spots.forEach((p, i) => { d.position.set(p.x, y, p.y); d.scale.setScalar(0.85 + ((i * 13) % 7) / 20); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = false; root.add(m); };
  const crown = new T.SphereGeometry(2.6, 9, 6); crown.scale(1, 0.45, 1);
  inst(new T.CylinderGeometry(0.16, 0.27, 6, 7), std({ color: 0x6b4a33 }), trees, 3);
  inst(crown, std({ color: 0x35532c }), trees, 6.4);
  const bulb = std({ color: 0xeeeeee, emissive: 0xffd28a, emissiveIntensity: 0 });
  inst(new T.CylinderGeometry(0.07, 0.1, 5, 6), std({ color: 0x2b302c }), lamps, 2.5);
  inst(new T.SphereGeometry(0.24, 8, 6), bulb, lamps, 5.1);

  // partenza: punto di strada carrabile piu' vicino al centro
  let spawn = { x: 0, z: 0, heading: 0, d: 1e9 };
  for (const r of roads) if (!WALK.has(r.type) && r.type !== 'service') for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], c = r.pts[i + 1]; if (a.distanceTo(c) < 3) continue;
    const m = a.clone().lerp(c, 0.5), d = m.length(); if (d < spawn.d) spawn = { x: m.x, z: m.y, heading: Math.atan2(c.x - a.x, c.y - a.y), d };
  }

  const solid = buildings.filter(b => b.ring);
  const collides = (x, z) => solid.some(b => x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && inPoly(x, z, b.ring) && !b.holes.some(h => inPoly(x, z, h)));

  return {
    real, spawn, collides, roads, root, zone,
    setNight(on) { walls.forEach(m => m.emissiveIntensity = on ? 0.55 : 0); bulb.emissiveIntensity = on ? 3 : 0; },
    dispose() {
      scene.remove(root);
      root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [o.material].flat().forEach(m => { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }); } });
    },
  };
}
