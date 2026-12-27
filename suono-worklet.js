// Sintesi del 4 cilindri: uno scoppio ogni mezzo giro, risonanze di scarico e aspirazione.
class Motore extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 0 }, { name: 'load', defaultValue: 0 }]; }
  constructor() { super(); this.phase = 0; this.cyl = 0; this.env = 0; this.rpm = 0; this.load = 0; this.a = [0, 0]; this.b = [0, 0]; this.lp = 0; this.dc = 0; this.prev = 0; this.gain = [1, 0.86, 0.95, 0.8]; }
  reson(s, x, f, q) { const w = 2 * Math.PI * f / sampleRate, k = w / q; s[1] += w * s[0]; const hp = x - s[1] - k * s[0]; s[0] += w * hp; return s[0] * k; }
  process(_, outputs, p) {
    const out = outputs[0][0];
    for (let i = 0; i < out.length; i++) {
      this.rpm += (p.rpm[0] - this.rpm) * 0.0015; this.load += (p.load[0] - this.load) * 0.001;
      const f = this.rpm / 30;
      this.phase += f / sampleRate;
      if (this.phase >= 1) { this.phase -= 1 + (Math.random() - 0.5) * 0.02; this.cyl = (this.cyl + 1) % 4; }
      const t = this.phase;
      const pulse = Math.exp(-t * (7 - this.load * 3)) * Math.sin(Math.PI * Math.min(1, t * 9)) * this.gain[this.cyl];
      const x = pulse * (0.55 + this.load * 0.75) + (Math.random() - 0.5) * pulse * (0.25 + this.load * 0.45);
      let y = this.reson(this.a, x, 95 + this.rpm * 0.012, 2.2) * 1.3 + this.reson(this.b, x, 420 + this.load * 380, 1.6) * 0.7 + x * 0.45;
      this.lp += (y - this.lp) * Math.min(1, (900 + this.rpm * 0.45 + this.load * 2200) * 6.283 / sampleRate);
      this.dc = this.lp - this.prev + 0.996 * this.dc; this.prev = this.lp;
      out[i] = this.rpm > 100 ? Math.tanh(this.dc * 1.8) * 0.5 : 0;
    }
    return true;
  }
}
registerProcessor('motore', Motore);
