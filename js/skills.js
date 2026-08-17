/* ============================================================
 * skills.js — 五行技能实体（木/水/火/土；金属性 GoldWave 见 wave.js）
 * 每个技能 = 一个实体（update/draw），engine.tryAttack 按当前灵气分发
 * ============================================================ */
window.ASG = window.ASG || {};

/** 木：风刃 —— 大月牙，随飞行距离逐渐变大，平移不旋转 */
ASG.WindBlade = class {
  constructor(x, y, dir) {
    this.x = x;
    this.y = y;
    this.vx = 460 * dir;
    this.age = 0;
    this.maxLife = 0.65;
    this.dead = false;
    this._trail = 0;
  }

  update(dt, engine) {
    this.age += dt;
    this.x += this.vx * dt;
    if (this.age >= this.maxLife) { this.dead = true; return; }
    // 命中丧尸（穿透）
    for (const e of engine.entities) {
      if (e instanceof ASG.Zombie && !e.dead &&
          Math.hypot(e.x - this.x, e.y - this.y) < e.r + 20) {
        e.hurt(engine);
      }
    }
    this._trail -= dt;
    if (this._trail <= 0) {
      this._trail = 0.03;
      engine.particles.burst(this.x - Math.sign(this.vx) * 20, this.y, {
        n: 1, speed: 18, life: 0.3, size: 2.2, color: '#7fd8a4', grav: 0,
      });
    }
  }

  draw(ctx) {
    // 瘦长月牙：外弧跨约 110°，内弧为大半径弧（圆心后置 → 月牙细长如镰刀）
    // 尺寸随飞行距离明显变大（外弧半径 24 → 64）。
    // 注意：arc 的角度是绝对的，必须按飞行方向镜像（scale(dir,1)），
    // 否则向左飞时月牙凸出方向会反。
    const k = this.age / this.maxLife;
    const R = 24 + 40 * k;
    const dir = Math.sign(this.vx);
    const span = 1.92;    // 外弧跨角（弧度，约 110°）
    const r = R * 1.75;   // 内弧半径（更平 → 月牙瘦长）
    const phi = Math.asin(Math.min(1, R * Math.sin(span / 2) / r));
    const off = r * Math.cos(phi) - R * Math.cos(span / 2); // 内弧圆心后置量（保证端点闭合）
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(dir, 1);    // 镜像：月牙始终朝飞行方向凸出
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(0, 0, R, -span / 2, span / 2);
    ctx.arc(-off, 0, r, phi, -phi, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(127,216,164,0.22)';
    ctx.fill();
    ctx.strokeStyle = '#7fd8a4';
    ctx.lineWidth = 3;
    ctx.stroke();
    // 内侧亮线：增强刀锋感
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.88, -span * 0.35, span * 0.35);
    ctx.stroke();
    ctx.restore();
  }
};

/** 水：天降冰锥 —— 三角冰锥（尖端朝下）砸向面前地面，落地碎裂成冰晶 */
ASG.IcePillar = class {
  constructor(x) {
    this.x = x;
    this.y = -80;          // 从天上落下
    this.w = 22;           // 锥底宽
    this.h = 95;           // 锥高（尖端朝下）
    this.vy = 900;
    this.dead = false;
  }

  update(dt, engine) {
    this.y += this.vy * dt;
    // 落地检测：柱底贴近地面 → 碎裂
    const down = engine.world.raycastDown(this.x, this.y + this.h, this.vy * dt + 4);
    if (down) {
      this.dead = true;
      // 冰锥落地伤害：落点附近的丧尸
      for (const e of engine.entities) {
        if (e instanceof ASG.Zombie && !e.dead &&
            Math.abs(e.x - this.x) < 34 && e.y > down.y - 60) {
          e.hurt(engine);
        }
      }
      engine.particles.burst(this.x, down.y - 6, {
        n: 16, speed: 220, life: 0.5, size: 2.6, color: '#9fd4ff',
        grav: 500, dir: -Math.PI / 2, spread: Math.PI * 0.8,
      });
      engine.particles.burst(this.x, down.y - 40, {
        n: 10, speed: 120, life: 0.4, size: 2.2, color: '#7fb2ff', grav: 300,
      });
      engine.sfx.iceHit();
    }
  }

  draw(ctx) {
    const x = this.x - this.w / 2;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(127,178,255,0.35)';
    ctx.strokeStyle = '#9fd4ff';
    ctx.lineWidth = 2.5;
    // 三角冰锥：底边在上、尖端朝下
    ctx.beginPath();
    ctx.moveTo(x, this.y);               // 底左
    ctx.lineTo(this.x, this.y + this.h); // 尖端（下）
    ctx.lineTo(x + this.w, this.y);      // 底右
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 高光（沿锥体左侧）
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 3, this.y + 8);
    ctx.lineTo(this.x - 1, this.y + this.h - 12);
    ctx.stroke();
    ctx.restore();
  }
};

/** 火：激光波 —— 从手掌向前延伸的水平光束（快速展开，脉冲 + 消散） */
ASG.FireLaser = class {
  constructor(x, y, dir) {
    this.x = x;            // 手掌发射点
    this.y = y;
    this.dir = dir;
    this.len = 0;
    this.maxLen = 620;     // 光束长度
    this.age = 0;
    this.maxLife = 0.34;   // 展开 + 保持 + 消散
    this.dead = false;
  }

  update(dt, engine) {
    this.age += dt;
    // 0.06s 内展开到全长，随后保持
    this.len = Math.min(this.maxLen, this.maxLen * (this.age / 0.06));
    if (this.age >= this.maxLife) { this.dead = true; return; }
    // 激光命中丧尸：光束路径（横向 ±10）内的丧尸受击
    const x0 = Math.min(this.x, this.x + this.dir * this.len);
    const x1 = Math.max(this.x, this.x + this.dir * this.len);
    for (const e of engine.entities) {
      if (e instanceof ASG.Zombie && !e.dead &&
          e.x > x0 - 10 && e.x < x1 + 10 && Math.abs(e.y - this.y) < 24) {
        e.hurt(engine);
      }
    }
    // 光束路径上随机闪点
    if (Math.random() < 0.5) {
      engine.particles.burst(
        this.x + this.dir * this.len * Math.random(),
        this.y + (Math.random() - 0.5) * 8,
        { n: 1, speed: 20, life: 0.25, size: 2,
          color: Math.random() > 0.5 ? '#ffcf4d' : '#ff8a5c', grav: 0 },
      );
    }
  }

  draw(ctx) {
    const fade = this.age > this.maxLife - 0.08 ? (this.maxLife - this.age) / 0.08 : 1;
    const pulse = 1 + Math.sin(this.age * 45) * 0.12; // 能量脉冲
    const x0 = this.x;
    const x1 = this.x + this.dir * this.len;
    const h = 15 * pulse;
    ctx.save();
    // 外层：红
    ctx.globalAlpha = 0.45 * fade;
    ctx.fillStyle = 'rgba(255,138,92,0.8)';
    ctx.fillRect(Math.min(x0, x1), this.y - h / 2, Math.abs(x1 - x0), h);
    // 中层：橙
    ctx.globalAlpha = 0.7 * fade;
    ctx.fillStyle = 'rgba(255,176,90,0.9)';
    ctx.fillRect(Math.min(x0, x1), this.y - h * 0.3, Math.abs(x1 - x0), h * 0.6);
    // 内核：白亮
    ctx.globalAlpha = 0.95 * fade;
    ctx.fillStyle = 'rgba(255,246,214,1)';
    ctx.fillRect(Math.min(x0, x1), this.y - 2.5, Math.abs(x1 - x0), 5);
    // 前端光芒
    ctx.globalAlpha = 0.9 * fade;
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(x1, this.y, 7 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
};

/** 土：护盾 —— 黄色半透明圆盾，跟随玩家，持续 3 秒；物理阻挡丧尸并给出击打反馈 */
ASG.EarthShield = class {
  constructor(player) {
    this.player = player;
    this.x = player.x;
    this.y = player.y;
    this.r = 42;   // 足够包裹整个火柴人（身高约 45px）
    this.age = 0;
    this.maxLife = 3;
    this.flash = 0; // 受击反馈：1 → 0 衰减
    this.dead = false;
  }

  /** 被丧尸击中：闪光反馈 */
  block() {
    this.flash = 1;
  }

  update(dt, engine) {
    this.age += dt;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.x = this.player.x;   // 跟随玩家
    this.y = this.player.y;
    if (this.age >= this.maxLife) this.dead = true;
  }

  draw(ctx) {
    const k = Math.min(1, this.age / 0.25);                       // 展开
    const fade = this.age > this.maxLife - 0.3 ? (this.maxLife - this.age) / 0.3 : 1; // 淡出
    const f = this.flash;                                          // 受击反馈 0..1
    const r = this.r * (0.5 + 0.5 * k);
    ctx.save();
    // 填充（受击时更亮）
    ctx.globalAlpha = (0.22 + f * 0.3) * fade;
    ctx.fillStyle = '#d0a05a';
    ctx.beginPath(); ctx.arc(this.x, this.y, r, 0, Math.PI * 2); ctx.fill();
    // 外环（受击时闪白 + 变粗）
    ctx.globalAlpha = (0.85 + f * 0.1) * fade;
    ctx.strokeStyle = f > 0.05 ? '#f0e0b8' : '#d0a05a';
    ctx.lineWidth = 3 + f * 4;
    ctx.beginPath(); ctx.arc(this.x, this.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.5 * fade;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(this.x, this.y, r * 0.72, 0, Math.PI * 2); ctx.stroke();
    // 受击冲击波（向外扩张消散）
    if (f > 0.03) {
      const wr = r * (1 + (1 - f) * 0.3);
      ctx.globalAlpha = f * 0.7 * fade;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#d0a05a';
      ctx.beginPath(); ctx.arc(this.x, this.y, wr, 0, Math.PI * 2); ctx.stroke();
    }
    // 旋转的装饰弧
    const rot = this.age * 1.6;
    ctx.beginPath();
    ctx.arc(this.x, this.y, r, rot, rot + 0.5);
    ctx.arc(this.x, this.y, r, rot + Math.PI, rot + Math.PI + 0.5);
    ctx.stroke();
    ctx.restore();
  }
};
