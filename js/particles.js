/* 粒子共享对象池，限制同屏数量，密集命中时避免频繁分配和移动数组。 */
window.ASG = window.ASG || {};

ASG.Particles = class {
  constructor(limit = 320) {
    this.list = [];
    this.pool = [];
    this.limit = limit;
    this.reducedMotion = false;
  }

  burst(x, y, options = {}) {
    const {
      n = 10, speed = 150, spread = Math.PI * 2, dir = 0,
      life = 0.6, size = 2.5, color = '#ffcf4d', grav = 300, shape = 'circle',
    } = options;
    const count = Math.min(this.reducedMotion ? Math.ceil(n / 3) : n, this.limit - this.list.length);
    for (let i = 0; i < count; i++) {
      const p = this.pool.pop() || {};
      const angle = dir + (Math.random() - 0.5) * spread;
      const velocity = speed * (0.4 + Math.random() * 0.8);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * velocity;
      p.vy = Math.sin(angle) * velocity;
      p.life = p.maxLife = life * (0.6 + Math.random() * 0.7);
      p.size = size * (0.7 + Math.random() * 0.6);
      p.color = color;
      p.grav = grav;
      p.shape = shape;
      p.rot = angle;
      p.spin = (Math.random() - 0.5) * 10;
      this.list.push(p);
    }
  }

  dust(x, y, n = 6, speed = 100) {
    if (this.reducedMotion) return;
    this.burst(x, y, {
      n, speed, dir: -Math.PI / 2, spread: Math.PI * 0.9,
      life: 0.33, size: 2, color: 'rgba(170,202,205,0.58)', grav: 220,
    });
  }

  reward(x, y, points, color) {
    if (this.reducedMotion || this.list.length >= this.limit) return;
    const p = this.pool.pop() || {};
    Object.assign(p, {
      x, y, vx: 0, vy: -48, life: 0.68, maxLife: 0.68, size: points === 100 ? 19 : 14,
      color, grav: 32, shape: 'score', rot: 0, spin: 0, label: '+' + points,
    });
    this.list.push(p);
  }

  confetti(x, y) {
    const colors = ['#ffcf4d', '#ff8a5c', '#7fd8a4', '#7fb2ff', '#fff1c3'];
    for (const color of colors) {
      this.burst(x, y, {
        n: 9, speed: 235, dir: -Math.PI / 2, spread: Math.PI * 0.85,
        life: 1.4, size: 3.6, color, grav: 310, shape: 'leaf',
      });
    }
  }

  update(dt) {
    let next = 0;
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.push(p);
        continue;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      this.list[next++] = p;
    }
    this.list.length = next;
  }

  draw(ctx) {
    if (!this.list.length) return;
    ctx.save();
    for (const p of this.list) {
      const a = p.life / p.maxLife;
      const s = p.size * (0.45 + 0.55 * a);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'score') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.font = 'bold ' + p.size + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#031626c9';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(p.label, p.x, p.y);
        ctx.fillText(p.label, p.x, p.y);
      } else if (p.shape === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = s;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 'leaf') {
          ctx.beginPath();
          ctx.moveTo(-s * 1.8, 0);
          ctx.quadraticCurveTo(s * 0.4, -s * 1.5, s * 1.8, 0);
          ctx.quadraticCurveTo(-s * 0.3, s, -s * 1.8, 0);
          ctx.fill();
        } else if (p.shape === 'shard') {
          ctx.beginPath();
          ctx.moveTo(s * 2.5, 0);
          ctx.lineTo(-s, -s * 0.7);
          ctx.lineTo(-s * 0.6, s);
          ctx.fill();
        } else {
          ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  clear() {
    for (const p of this.list) this.pool.push(p);
    this.list.length = 0;
  }
};
