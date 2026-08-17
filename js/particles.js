/* ============================================================
 * particles.js — 轻量粒子系统（金币闪光 / 尘土 / 通关彩带）
 * 扩展点：调用 engine.particles.burst(x, y, {...}) 即可任意发射
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Particles = class {
  constructor() {
    this.list = [];
  }

  burst(x, y, o = {}) {
    const {
      n = 10, speed = 150, spread = Math.PI * 2, dir = 0,
      life = 0.6, size = 2.5, color = '#ffcf4d', grav = 300, shape = 'circle',
    } = o;
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.list.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: life * (0.6 + Math.random() * 0.7),
        maxLife: life,
        size: size * (0.7 + Math.random() * 0.6),
        color, grav, shape,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 10,
      });
    }
  }

  dust(x, y, n = 6, speed = 100) {
    this.burst(x, y, {
      n, speed, dir: -Math.PI / 2, spread: Math.PI * 0.9,
      life: 0.4, size: 2.2, color: '#8b97a6', grav: 220,
    });
  }

  confetti(x, y) {
    const colors = ['#ffcf4d', '#ff8a5c', '#7fd8a4', '#7fb2ff', '#f2e9d8'];
    for (let i = 0; i < 42; i++) {
      const c = colors[i % colors.length];
      this.burst(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 40, {
        n: 1, speed: 220, dir: -Math.PI / 2 + (Math.random() - 0.5), spread: Math.PI * 0.7,
        life: 1.1, size: 3.2, color: c, grav: 320, shape: 'rect',
      });
    }
  }

  update(dt) {
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  clear() {
    this.list.length = 0;
  }
};
