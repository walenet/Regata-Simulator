// Meccanica della Regata 70 S (1300 cm3, 5 marce): coppia, cambio automatico, resistenze.
const RATIO = [0, 3.91, 2.17, 1.35, 0.97, 0.78], REV = 3.73, FINAL = 3.76, R = 0.272, MASS = 960;
const CURVE = [[800, 70], [1500, 90], [2200, 100], [3000, 104], [4000, 100], [5000, 92], [5700, 82], [6300, 60]]; // giri, Nm
const torque = (rpm) => { for (let i = 1; i < CURVE.length; i++) if (rpm <= CURVE[i][0]) { const [a, x] = CURVE[i - 1], [b, y] = CURVE[i]; return x + (y - x) * Math.max(0, rpm - a) / (b - a); } return 40; };

export function drive(S, dt) {
  S.throttle += ((S.gas && S.running ? 1 : 0) - S.throttle) * Math.min(1, dt * (S.gas ? 4 : 9));
  const speed = Math.abs(S.v);
  const ratio = S.dir < 0 ? REV : RATIO[S.gear];
  const wheelRpm = speed / (2 * Math.PI * R) * 60 * ratio * FINAL;
  let rpm = 0, force = 0;
  if (S.running) {
    // alla partenza la frizione slitta e il motore sale piu' delle ruote
    const free = 850 + S.throttle * (S.dir ? 1900 : 4600);
    rpm = S.dir ? Math.max(wheelRpm, free) : free;
    S.shift = Math.max(0, S.shift - dt);
    if (S.dir && !S.shift && rpm < 6200) force = S.throttle * torque(rpm) * ratio * FINAL * 0.88 / R;
    if (S.dir < 0 && speed > 7) force = 0;
    if (S.dir > 0 && !S.shift) {
      if (S.gear < 5 && wheelRpm > 3200 + S.throttle * 2400) { S.gear++; S.shift = 0.28; }
      else if (S.gear > 1 && wheelRpm < 1500 + S.throttle * 900) { S.gear--; S.shift = 0.18; }
    }
  }
  S.rpm += (rpm - S.rpm) * Math.min(1, dt * (S.shift ? 7 : 12));
  const resist = 0.5 * 1.2 * 0.72 * speed * speed + 0.014 * MASS * 9.81 + (S.brake ? 7600 : 0) + (S.running && S.dir && !S.gas ? wheelRpm * 0.07 : 0);
  let v = speed + (force - resist) / MASS * dt;
  v = Math.max(0, v);
  S.v = (speed > 0.001 ? Math.sign(S.v) : S.dir) * v;
}
