/* 攻击法术共用寿命、命中区和受击入口；单次施法对同一目标的伤害由敌人去重。 */
window.ASG = window.ASG || {};

ASG.Spell = class {
  constructor(element, x, y, dir, maxLife) {
    this.element = element;
    this.x = x;
    this.y = y;
    this.dir = dir;
    this.age = 0;
    this.maxLife = maxLife;
    this.dead = false;
    this.nextSpark = 0;
  }

  update(dt, engine) {
    if (this.dead) return;
    const step = Math.min(dt, this.maxLife - this.age);
    this.age += step;
    if (this.maxLife - this.age < 1e-8) this.age = this.maxLife;
    this.advance(step, engine);
    if (this.age >= this.maxLife) this.dead = true;
  }

  get fade() { return Math.min(1, (this.maxLife - this.age) / 0.1); }

  // 发射频率随时间而非帧数变化。
  sparkDue(interval) {
    if (this.age < this.nextSpark) return false;
    this.nextSpark = this.age + interval;
    return true;
  }

  hit(engine, enemy) {
    if (enemy.hurt(engine, this)) {
      engine.particles.burst(enemy.x, enemy.y - 8, {
        n: 6, speed: 145, life: 0.24, size: 1.8, color: ASG.Spirit.colors[this.element],
        grav: 170, shape: 'spark',
      });
    }
  }

  // 检测从上一物理步到当前位置扫过的整条路径。敌人坐标在髋部，命中区向躯干偏移。
  hitLine(engine, from, to, halfHeight, padding) {
    const left = Math.min(from, to) - padding;
    const right = Math.max(from, to) + padding;
    for (const e of engine.entities) {
      if (e instanceof ASG.Zombie && !e.dead &&
          e.x + e.r >= left && e.x - e.r <= right &&
          Math.abs(e.y - 7 - this.y) <= halfHeight + e.r) {
        this.hit(engine, e);
      }
    }
  }
};

/** 金 · 流金波。贴近地面释放时沿坡飞行，在空中或离开平台则保持高度。 */
ASG.GoldWave = class extends ASG.Spell {
  constructor(x, y, dir) {
    super('gold', x, y, dir, 0.75);
    this.vx = 430 * dir;
    this.groundGap = null;
    this.angle = 0;
  }

  advance(dt, engine) {
    const prevX = this.x;
    const prevY = this.y;
    if (this.groundGap === null) {
      const floor = engine.world.raycastDown(prevX, this.y, 38);
      this.groundGap = floor ? floor.dist : 0;
    }
    this.x += this.vx * dt;
    if (this.groundGap > 0) {
      const floor = engine.world.raycastDown(this.x, this.y + this.groundGap - 12, 24);
      if (floor) this.y = floor.y - this.groundGap;
      else this.groundGap = 0;
    }
    this.angle = Math.atan2(this.y - prevY, Math.abs(this.x - prevX));
    this.hitLine(engine, prevX, this.x, 17, 15);
    if (!engine.reducedMotion && this.sparkDue(0.032)) {
      engine.particles.burst(this.x - this.dir * 14, this.y, {
        n: 2, speed: 60, life: 0.28, size: 1.7, color: '#ffd367', grav: 70,
        shape: 'spark', dir: this.dir > 0 ? Math.PI : 0, spread: 2.2,
      });
    }
  }

  draw(ctx, engine) {
    const r = 12 + 9 * Math.min(1, this.age / 0.26);
    const tail = Math.min(92, this.age * 430);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.dir, 1);
    ctx.rotate(this.angle);
    ctx.globalAlpha = this.fade;
    const trail = ctx.createLinearGradient(-tail, 0, 0, 0);
    trail.addColorStop(0, '#ffba3900');
    trail.addColorStop(0.68, '#ffba3988');
    trail.addColorStop(1, '#ffec98b8');
    ctx.fillStyle = trail;
    const bend = engine?.reducedMotion ? 0 : Math.sin(this.age * 24) * 8;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, side * r * 0.82);
      ctx.quadraticCurveTo(-tail * 0.53, side * r + bend, -tail, -bend);
      ctx.quadraticCurveTo(-tail * 0.4, bend, 0, side * r * 0.5);
      ctx.fill();
    }

    // 旋转的方孔金轮，四枚棱形钉与圆弧一起构成轮廓。
    if (!engine?.reducedMotion) ctx.rotate(this.age * 5);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2);
    glow.addColorStop(0, '#ffe69433');
    glow.addColorStop(0.48, '#ffc03199');
    glow.addColorStop(1, '#ffac2500');
    ctx.fillStyle = glow;
    ctx.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    ctx.strokeStyle = 'rgba(255,175,48,0.32)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#ffcd54';
    ctx.stroke();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#fffbe0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(-r * 0.29, -r * 0.29, r * 0.58, r * 0.58);
    ctx.fillStyle = '#fff6c0';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(r - 4, 0);
      ctx.lineTo(r, -2.5);
      ctx.lineTo(r + 7, 0);
      ctx.lineTo(r, 2.5);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }
};
