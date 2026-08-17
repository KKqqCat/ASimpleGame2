/* ============================================================
 * wave.js — 攻击技能实体：金色光波（消耗金属性灵气）
 * 扩展点：新技能 = 新实体（参考本类），main.js 里挂到输入事件即可
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.GoldWave = class {
  constructor(x, y, dir) {
    this.x = x;
    this.y = y;
    this.vx = 430 * dir;   // 沿面朝方向飞行
    this.age = 0;
    this.maxLife = 0.75;   // 存活时长
    this.dead = false;
    this._trail = 0;
  }

  update(dt, engine) {
    this.age += dt;
    this.x += this.vx * dt;
    if (this.age >= this.maxLife) {
      this.dead = true;
      return;
    }
    // 命中丧尸（穿透：光波继续飞行）
    for (const e of engine.entities) {
      if (e instanceof ASG.Zombie && !e.dead &&
          Math.hypot(e.x - this.x, e.y - this.y) < e.r + 16) {
        e.hurt(engine);
      }
    }
    // 拖尾金粒子
    this._trail -= dt;
    if (this._trail <= 0) {
      this._trail = 0.03;
      engine.particles.burst(this.x - Math.sign(this.vx) * 14, this.y, {
        n: 1, speed: 26, life: 0.35, size: 2.6, color: '#ffcf4d', grav: 0,
      });
    }
  }

  draw(ctx) {
    const k = this.age / this.maxLife;   // 0..1
    const r = 8 + 26 * k;                // 波环扩散
    const alpha = (1 - k) * 0.9;         // 逐渐消散
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffcf4d';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(this.x, this.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = alpha * 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(this.x, this.y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = '#ffcf4d';
    ctx.beginPath(); ctx.arc(this.x, this.y, r * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
};
