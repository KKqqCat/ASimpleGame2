/* ============================================================
 * sfx.js — 极简 WebAudio 音效合成（无需音频文件）
 * 扩展点：往原型上挂新方法即可新增音效
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Sfx = {
  ctx: null,
  muted: false,

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
    }
  },

  tone(f0, f1, dur, type = 'square', vol = 0.08, delay = 0) {
    this.ensure();
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    } catch (e) { /* 忽略音频错误 */ }
  },

  jump() { this.tone(230, 470, 0.16, 'square', 0.07); },
  land() { this.tone(150, 70, 0.09, 'triangle', 0.09); },
  coin() { this.tone(880, 880, 0.07, 'square', 0.06); this.tone(1318, 1318, 0.12, 'square', 0.06, 0.07); },
  win() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.15, 'square', 0.06, i * 0.11));
  },
  wave() {
    this.tone(320, 80, 0.22, 'triangle', 0.12);
    this.tone(640, 160, 0.18, 'sine', 0.08, 0.02);
  },
  denied() {
    this.tone(140, 90, 0.15, 'square', 0.07);
  },
  switch_() {
    this.tone(520, 780, 0.06, 'square', 0.05);
  },
  wood() {
    this.tone(900, 300, 0.18, 'sawtooth', 0.06);
  },
  water() {
    this.tone(1400, 900, 0.12, 'sine', 0.09);
  },
  iceHit() {
    this.tone(2000, 400, 0.15, 'square', 0.06);
    this.tone(2600, 800, 0.1, 'sine', 0.05, 0.03);
  },
  fire() {
    this.tone(180, 60, 0.3, 'sawtooth', 0.1);
    this.tone(90, 40, 0.3, 'square', 0.08, 0.02);
  },
  earth() {
    this.tone(200, 260, 0.2, 'triangle', 0.1);
    this.tone(300, 400, 0.25, 'triangle', 0.07, 0.05);
  },
  hurt() {
    this.tone(160, 60, 0.2, 'square', 0.1);
    this.tone(90, 40, 0.25, 'sawtooth', 0.08, 0.02);
  },
  zombieDie() {
    this.tone(300, 60, 0.3, 'sawtooth', 0.08);
  },
  shieldHit() {
    this.tone(180, 90, 0.15, 'triangle', 0.12);
    this.tone(500, 250, 0.08, 'square', 0.05, 0.02);
  },
  death() {
    this.tone(220, 40, 0.6, 'sawtooth', 0.12);
    this.tone(150, 30, 0.8, 'square', 0.1, 0.1);
  },
  toggle() { this.muted = !this.muted; return this.muted; },
};
