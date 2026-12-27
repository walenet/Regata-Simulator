// Vista di guida fotografica: la foto del volante e del quadro sopra la strada, con lancette e spie vive.
const W = 1448, H = 1086;
const photo = new Image(); photo.src = './assets/cockpit.webp';
const cv = document.createElement('canvas');
cv.id = 'cockpit'; cv.hidden = true;
document.body.insertBefore(cv, document.getElementById('hud'));
const g = cv.getContext('2d');

export function cockpitReady() { return photo.complete && photo.naturalWidth > 0; }
export function showCockpit(on) { cv.hidden = !on; document.body.classList.toggle('cockpit', on); }

export function drawCockpit({ kmh, rpm, left, right, lights }) {
  const dpr = Math.min(devicePixelRatio || 1, 2), sw = innerWidth, sh = innerHeight;
  const portrait = sh > sw;
  // in orizzontale si vede dal bordo plancia (riga 40) fino a sotto il quadro; in verticale quasi tutta la foto
  const s = portrait ? sw * 1.18 / W : Math.min(sw * 0.74 / W, sh * 0.62 / 390);
  const ox = portrait ? (sw - W * s) / 2 : Math.max(0, sw * 0.44 - W * s / 2);
  const oy = portrait ? sh - H * s : sh - 470 * s;
  if (cv.width !== Math.round(sw * dpr) || cv.height !== Math.round(sh * dpr)) { cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, sw, sh);
  g.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  // la plancia continua ai lati specchiando le bocchette
  // ai lati la plancia continua specchiando le bocchette (solo la parte senza volante)
  const yTop = 128, yEnd = 300;
  const extend = (sx, w, edge, dir, need) => {
    for (let i = 0; i * w < need; i++) {
      g.save();
      g.translate(edge + dir * i * w, 0);
      if (i % 2 === 0) { g.scale(-1, 1); g.drawImage(photo, sx, yTop, w, yEnd - yTop, dir < 0 ? 0 : -w, yTop, w, yEnd - yTop); }
      else g.drawImage(photo, sx, yTop, w, yEnd - yTop, dir < 0 ? -w : 0, yTop, w, yEnd - yTop);
      g.restore();
    }
  };
  const low = g.createLinearGradient(0, yEnd, 0, H); low.addColorStop(0, '#2a2826'); low.addColorStop(1, '#121110');
  g.fillStyle = low;
  g.fillRect(-ox / s, yEnd - 2, ox / s + 1, H); g.fillRect(W - 1, yEnd - 2, (sw - ox) / s - W + 2, H);
  extend(0, 140, 0, -1, ox / s);
  extend(W - 130, 130, W, 1, (sw - ox) / s - W);
  g.drawImage(photo, 0, 0);
  // le lancette stanno sotto le razze del volante
  const needle = (cx, cy, a0, a1, v, len) => {
    const a = (a0 + (a1 - a0) * Math.max(0, Math.min(1, v))) * Math.PI / 180;
    g.strokeStyle = '#ff5b12'; g.lineCap = 'round'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * len, cy - Math.sin(a) * len); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill();
  };
  needle(536, 343, 210, -20, kmh / 200, 52);
  needle(828, 327, 201, -26, rpm / 8000, 52);
  const lamp = (x, y, on, col) => { if (!on) return; g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 18; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.shadowBlur = 0; };
  lamp(502, 420, left, '#3dff6a'); lamp(516, 420, right, '#3dff6a'); lamp(545, 420, lights, '#4aa8ff');
}
