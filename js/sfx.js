/* Web Audio 合成。由启动代码在键盘或指针手势内调用 ensure，自动播放不会解锁音频。 */
window.ASG = window.ASG || {};

ASG.Sfx = {
  ctx: null,
  master: null,
  noiseBuffer: null,
  muted: false,

  ensure() {
    if (this.muted) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AC();
        this.lastSwing = -1;
        this.master = null;
        this.noiseBuffer = null;
      }
      const ctx = this.ctx;
      if (!this.master) {
        this.master = ctx.createGain();
        this.master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        // 移动端切后台可能中断音频。保留重试机会，且不积压未解锁时的音效。
        ctx.resume().catch(() => {});
      }
    } catch {
      // 设备无音频输出时，玩法逻辑照常运行。
      this.master = null;
    }
  },

  setMuted(value) {
    this.muted = !!value;
    try { window.localStorage.setItem('stickline.muted', this.muted ? '1' : '0'); } catch {}
    if (this.muted) {
      // 切断旧总线，重新开启时不会重播已经排队的通关旋律。
      if (this.master) this.master.disconnect();
      this.master = null;
    } else {
      this.ensure();
    }
    return this.muted;
  },

  toggle() { return this.setMuted(!this.muted); },

  // 采用短起音避免波形在零点以外突然开启，引入爆音。
  play(source, output, time, dur, vol, attack = 0.006) {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(vol, time + Math.min(attack, dur / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    output.connect(gain);
    gain.connect(this.master);
    source.start(time);
    source.stop(time + dur + 0.01);
  },

  tone(f0, f1, dur, type = 'sine', vol = 0.08, delay = 0) {
    const ctx = this.ctx;
    if (this.muted || !this.master || ctx.state !== 'running') return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, at);
    osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
    this.play(osc, osc, at, dur, vol);
  },

  // 共享一小段噪声，通过带通滤波器扫频，模拟风刃、碎冰、碰撞等瞬态声音。
  sweep(f0, f1, dur, vol, delay = 0, attack) {
    const ctx = this.ctx;
    if (this.muted || !this.master || ctx.state !== 'running') return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const at = ctx.currentTime + delay;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(f0, at);
    filter.frequency.exponentialRampToValueAtTime(f1, at + dur);
    noise.connect(filter);
    this.play(noise, filter, at, dur, vol, attack);
  },

  jump() { this.tone(293, 523, 0.24, 'sine', 0.064); },
  land() {
    this.sweep(660, 180, 0.11, 0.16);
    this.tone(145, 62, 0.13, 'sine', 0.1);
  },
  coin() {
    this.tone(880, 880, 0.4, 'sine', 0.051);
    this.tone(1318, 1318, 0.52, 'sine', 0.036, 0.06);
  },
  win() {
    [587, 740, 880, 988, 1175].forEach((f, i) => {
      this.tone(f, f, i === 4 ? 1.1 : 0.55, 'sine', 0.09, i * 0.12);
      this.tone(f / 2, f / 2, 0.4, 'triangle', 0.065, i * 0.12);
    });
  },
  denied() { this.tone(168, 105, 0.18, 'triangle', 0.1); },
  switch_() { this.tone(587, 880, 0.12, 'sine', 0.065); },
  melee() {
    if (this.muted || this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime;
    // 连斩正劈与反撩分别向下、向上扫频，久按时逐渐收轻，留出命中和预警的空间。
    this.swing = now - this.lastSwing < 0.43 ? this.swing + 1 : 0;
    this.lastSwing = now;
    const up = this.swing % 2;
    const strength = Math.max(0.28, 1 - this.swing * 0.29);
    this.sweep(up ? 810 : 2380, up ? 2700 : 460, 0.23, 0.125 * strength, 0, 0.052);
    this.tone(up ? 260 : 495, up ? 590 : 148, 0.17, 'triangle', 0.022 * strength);
  },
  wave() {
    this.tone(370, 740, 0.4, 'triangle', 0.1);
    this.tone(1480, 1480, 0.36, 'sine', 0.052, 0.025);
  },
  wood() {
    this.sweep(940, 4800, 0.25, 0.23);
    this.sweep(3900, 390, 0.32, 0.15, 0.08);
    this.tone(1560, 460, 0.28, 'sine', 0.05);
  },
  water() {
    this.tone(880, 1760, 0.3, 'sine', 0.065);
    this.tone(1318, 2636, 0.25, 'sine', 0.048, 0.06);
  },
  iceHit() {
    this.sweep(6400, 580, 0.22, 0.24);
    this.tone(1175, 1175, 0.24, 'sine', 0.065);
    this.tone(1760, 1760, 0.32, 'sine', 0.047, 0.035);
  },
  fire() {
    this.sweep(1200, 120, 0.38, 0.28);
    this.tone(185, 53, 0.4, 'sawtooth', 0.075);
    this.tone(390, 100, 0.24, 'triangle', 0.08, 0.02);
  },
  earth() {
    this.tone(146, 146, 0.68, 'triangle', 0.13);
    this.tone(220, 220, 0.55, 'sine', 0.1, 0.04);
    this.tone(440, 440, 0.42, 'sine', 0.05, 0.08);
  },
  shieldHit() {
    this.sweep(2500, 480, 0.14, 0.18);
    this.tone(293, 275, 0.26, 'triangle', 0.11);
    this.tone(880, 880, 0.24, 'sine', 0.05);
  },
  hurt() {
    this.sweep(1500, 230, 0.17, 0.24);
    this.tone(180, 60, 0.28, 'sawtooth', 0.09);
  },
  zombieHit() {
    this.sweep(2100, 240, 0.14, 0.19);
    this.tone(210, 75, 0.16, 'triangle', 0.12);
  },
  zombieDie() {
    this.sweep(870, 290, 0.24, 0.21);
    this.tone(260, 52, 0.34, 'triangle', 0.13);
  },
  bossWindup() {
    this.tone(110, 96, 0.5, 'triangle', 0.16);
    this.tone(220, 324, 0.45, 'sawtooth', 0.055, 0.09);
  },
  death() {
    this.tone(196, 98, 0.86, 'triangle', 0.14);
    this.tone(146, 73, 0.98, 'sine', 0.13, 0.13);
  },
};

try { ASG.Sfx.muted = window.localStorage.getItem('stickline.muted') === '1'; } catch {}
