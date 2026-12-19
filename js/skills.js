/* 五行实体。共用的 ASG.Spell 和流金波见 wave.js，技能分发见 spells.js。 */
window.ASG = window.ASG || {};

/** 木 · 青风刃。飞行时逐渐张开的月牙，刃尖在前，两翼带出青叶。 */
ASG.WindBlade = class extends ASG.Spell {
  constructor(x, y, dir) {
    super('wood', x, y, dir, 0.65);
    this.vx = 460 * dir;
  }

  get reach() { return 24 + 35 * (this.age / this.maxLife); }

  advance(dt, engine) {
    const prevX = this.x;
    this.x += this.vx * dt;
    this.y -= 24 * dt;
    this.hitLine(engine, prevX - this.dir * this.reach * 0.5, this.x, this.reach, 4);
    if (!engine.reducedMotion && this.sparkDue(0.035)) {
      const offset = Math.sin(this.age * 50) * this.reach;
      engine.particles.burst(this.x - this.dir * 22, this.y + offset, {
        n: 1, speed: 66, life: 0.32, size: 3, color: '#96efad', grav: 70,
        shape: 'leaf', dir: this.dir > 0 ? Math.PI : 0, spread: 2.1,
      });
    }
  }

  draw(ctx, engine) {
    const h = this.reach;
    const x = -h * 0.86;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.dir, 1);
    ctx.globalAlpha = this.fade;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(90,225,162,0.38)';
    for (let i = 1; i < 4; i++) {
      const a = i * 8;
      const swing = engine?.reducedMotion ? 0 : Math.sin(this.age * 16 + i) * 8;
      ctx.lineWidth = 3.3 - i * 0.75;
      ctx.beginPath();
      ctx.moveTo(x - a, -h * 0.85 + swing);
      ctx.quadraticCurveTo(h * 0.75 - a, 0, x - a, h * 0.85 + swing);
      ctx.stroke();
    }
    // 两条二次曲线共享端点，收出尖细的月牙。
    ctx.beginPath();
    ctx.moveTo(x, -h);
    ctx.quadraticCurveTo(-x, 0, x, h);
    ctx.quadraticCurveTo(-x * 0.43, 0, x, -h);
    ctx.fillStyle = '#6ae39d';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(90,225,162,0.31)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, -h);
    ctx.quadraticCurveTo(-x, 0, x, h);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#e2ffcb';
    ctx.stroke();
    ctx.restore();
  }
};

/** 水 · 玄冰落。锁定前方近敌所站的一层，短暂标出落点，再砸下冰锥。 */
ASG.IcePillar = class extends ASG.Spell {
  constructor(x) {
    super('water', x, -80, 0, 0.4);
    this.w = 28;
    this.h = 94;
    this.radius = 50;
    this.ground = null;
  }

  aim(engine) {
    const p = engine.player;
    const world = engine.world;
    const dir = Math.sign(this.x - p.x) || p.facing;
    let target = null;
    let nearest = 300;
    for (const e of engine.entities) {
      if (!(e instanceof ASG.Zombie) || e.dead) continue;
      const ahead = (e.x - p.x) * dir;
      if (ahead >= 0 && ahead <= nearest) {
        target = e;
        nearest = ahead;
      }
    }
    // 从目标足下找地面，避免冰锥被更高的平台截断或误伤下层。
    const anchor = target || p;
    this.x = Math.max(0, Math.min(world.worldW, target ? target.x : this.x));
    const hit = world.raycastDown(this.x, anchor.y - 16, world.worldH + 200);
    this.ground = hit ? hit.y : world.worldH + 100;
  }

  advance(dt, engine) {
    if (this.ground === null) this.aim(engine);
    const fall = Math.max(0, (this.age - 0.12) / (this.maxLife - 0.12));
    this.y = this.ground - this.h - 260 * (1 - fall * fall);
    if (this.age < this.maxLife || this.ground > engine.world.worldH) return;

    for (const e of engine.entities) {
      if (e instanceof ASG.Zombie && !e.dead &&
          Math.hypot(e.x - this.x, e.y - this.ground + 12) <= this.radius + e.r) {
        this.hit(engine, e);
      }
    }
    engine.particles.burst(this.x, this.ground - 6, {
      n: 20, speed: 240, life: 0.52, size: 3.2, color: '#9fdcff',
      grav: 510, dir: -Math.PI / 2, spread: Math.PI * 0.88, shape: 'shard',
    });
    engine.particles.burst(this.x, this.ground - 28, {
      n: 10, speed: 115, life: 0.32, size: 2.1, color: '#e1fbff', grav: 190,
    });
    engine.sfx.iceHit();
  }

  draw(ctx) {
    if (this.ground === null) return;
    const h = this.h;
    const w = this.w / 2;
    ctx.save();
    ctx.translate(this.x, this.ground);
    ctx.globalAlpha = Math.min(1, this.age / 0.09);
    ctx.beginPath();
    ctx.ellipse(0, -1, this.radius, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(77,180,248,0.22)';
    ctx.fill();
    ctx.strokeStyle = '#91ddff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 逐渐向中心收束的瞄准标记。
    const offset = 4 + 30 * (1 - this.age / this.maxLife);
    for (const x of [-offset, offset]) {
      ctx.beginPath();
      ctx.moveTo(x, -4);
      ctx.lineTo(x, -17);
      ctx.stroke();
    }
    ctx.translate(0, this.y - this.ground);
    const glow = ctx.createLinearGradient(0, -58, 0, h);
    glow.addColorStop(0, '#80d4ff00');
    glow.addColorStop(0.42, '#70caff55');
    glow.addColorStop(1, '#98edff00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(-w * 2, -58);
    ctx.lineTo(w * 2, -58);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.strokeStyle = 'rgba(114,203,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * w * 0.9, -20 - Math.abs(i) * 8);
      ctx.lineTo(i * w * 0.9, h - Math.abs(i) * 21);
      ctx.stroke();
    }
    // 两侧的碎晶伴着主锥坠落。
    for (const side of [-1, 1]) {
      const x = side * w * 1.65;
      const y = -12 + side * 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 7);
      ctx.lineTo(x * 0.76, y + 43);
      ctx.lineTo(x - 5, y + 7);
      ctx.fillStyle = '#9adeff';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, h);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.fillStyle = '#398be5';
    ctx.fill();
    ctx.strokeStyle = '#c2f3ff';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(3, 7);
    ctx.lineTo(0, h);
    ctx.fillStyle = '#a8e9ff';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(w, 0);
    ctx.lineTo(3, 7);
    ctx.lineTo(-w, 0);
    ctx.fillStyle = '#e0fcff';
    ctx.fill();
    ctx.restore();
  }
};

/** 火 · 赤焰线。快速延伸的横向光束，随施法者移动，方向在起手时锁定。 */
ASG.FireLaser = class extends ASG.Spell {
  constructor(x, y, dir, caster = null) {
    super('fire', x, y, dir, 0.34);
    this.caster = caster;
    this.len = 0;
    this.maxLen = 620;
  }

  advance(dt, engine) {
    if (this.caster) {
      this.x = this.caster.x + this.dir * 16;
      this.y = this.caster.y - 12;
    }
    const t = Math.min(1, this.age / 0.09);
    this.len = this.maxLen * t * (2 - t);
    this.hitLine(engine, this.x, this.x + this.dir * this.len, 10, 4);
    if (!engine.reducedMotion && this.sparkDue(0.025)) {
      engine.particles.burst(this.x + this.dir * this.len * Math.random(), this.y, {
        n: 2, speed: 115, life: 0.32, size: 1.7, color: '#ffb854', grav: -60,
        shape: 'spark', dir: this.dir > 0 ? 0 : Math.PI, spread: 2.9,
      });
    }
  }

  draw(ctx, engine) {
    const len = this.len;
    const t = engine?.reducedMotion ? 0 : this.age;
    const h = 14 + 2 * Math.sin(t * 52);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.dir, 1);
    ctx.globalAlpha = this.fade;
    const glow = ctx.createLinearGradient(0, -h, 0, h);
    glow.addColorStop(0, 'rgba(255,81,32,0)');
    glow.addColorStop(0.32, '#ff6226');
    glow.addColorStop(0.45, '#ffe783');
    glow.addColorStop(0.5, '#fffbe6');
    glow.addColorStop(0.55, '#ffe783');
    glow.addColorStop(0.68, '#ff6226');
    glow.addColorStop(1, 'rgba(255,81,32,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, -h, len, h * 2);
    ctx.fillStyle = '#fff6cf';
    ctx.fillRect(0, -1.6, len, 3.2);
    // 火舌沿光束推进，射向左侧时与光束同步镜像。
    for (let i = 0; i < 16; i++) {
      const x = (i * 0.618 + t * 2.4) % 1 * len;
      const side = i % 2 ? 1 : -1;
      const height = side * (h + Math.sin(t * 40 + i) * 5);
      const width = Math.min(x, 24 + 8 * (i % 5));
      ctx.fillStyle = i % 3 ? '#ff9647cc' : '#ffdf7ae0';
      ctx.beginPath();
      ctx.moveTo(x, side * 4);
      ctx.quadraticCurveTo(x - width * 0.2, height, x - width, height);
      ctx.quadraticCurveTo(x - width * 0.65, height * 0.86, x - width * 0.4, side * 4);
      ctx.fill();
    }
    ctx.fillStyle = '#fff3cc';
    for (const x of [0, len]) {
      ctx.beginPath();
      ctx.moveTo(x, -h * 1.25);
      ctx.lineTo(x + 9, 0);
      ctx.lineTo(x, h * 1.25);
      ctx.lineTo(x - 8, 0);
      ctx.fill();
    }
    ctx.restore();
  }
};

/** 土 · 磐石盾。外圈显示剩余时间，八枚石印随盾旋转，受击时产生波纹。 */
ASG.EarthShield = class {
  constructor(player) {
    this.player = player;
    this.element = 'earth';
    this.r = 42;
    this.maxLife = 3;
    this.refresh();
  }

  get x() { return this.player.x; }
  get y() { return this.player.y; }

  refresh() {
    this.dead = false;
    this.age = this.flash = 0;
  }

  block() { this.flash = 1; }

  update(dt) {
    this.age += dt;
    this.flash = Math.max(0, this.flash - dt * 3.5);
    if (this.age >= this.maxLife - 1e-8) this.dead = true;
  }

  draw(ctx, engine) {
    const r = this.r * (0.65 + 0.35 * Math.min(1, this.age / 0.14));
    const f = this.flash;
    const fade = Math.min(1, Math.max(0, (this.maxLife - this.age) / 0.2));
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = fade;
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.35);
    glow.addColorStop(0, '#f6b95500');
    glow.addColorStop(0.55, '#f6b9551a');
    glow.addColorStop(0.74, '#ffaf4577');
    glow.addColorStop(1, '#ffaf4500');
    ctx.fillStyle = glow;
    ctx.fillRect(-r * 1.35, -r * 1.35, r * 2.7, r * 2.7);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (f > 0) {
      ctx.fillStyle = 'rgba(255,237,148,' + 0.24 * f + ')';
      ctx.fill();
    }
    ctx.strokeStyle = f > 0.2 ? '#fff8d0' : '#d69d57';
    ctx.lineWidth = 2 + f * 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, -Math.PI / 2, (0.75 - this.age / this.maxLife) * 2 * Math.PI);
    ctx.strokeStyle = '#ffdd95';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (f > 0 && !engine?.reducedMotion) {
      ctx.globalAlpha = f * fade;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.5 - 0.5 * f), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = fade;
    if (!engine?.reducedMotion) ctx.rotate(this.age * 0.5);
    ctx.fillStyle = '#ffe8b8';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(r + 2.5, 0);
      ctx.lineTo(r - 1, -4.5);
      ctx.lineTo(r - 6, 0);
      ctx.lineTo(r - 1, 4.5);
      ctx.fill();
      ctx.rotate(Math.PI / 4);
    }
    ctx.restore();
  }
};
