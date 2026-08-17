/* ============================================================
 * engine.js — 引擎：固定步长主循环、实体注册表、相机、HUD、调试
 *
 * 扩展点：
 *   engine.addEntity(obj)  —— obj 可有 update(dt, engine) / draw(ctx, engine)
 *   engine.addDrawer(fn)   —— 每帧在世界坐标系绘制（背景层等）
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Engine = class {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = ASG.Input;
    this.sfx = ASG.Sfx;
    this.particles = new ASG.Particles();
    this.camera = new ASG.Camera(0, 0);

    this.world = null;
    this.player = null;
    this.entities = [];
    this.drawers = [];

    this.step = 1 / 120; // 固定物理步长（120Hz，稳定不依赖帧率）
    this.acc = 0;
    this.time = 0;
    this.lastDt = this.step;

    this.debug = false;
    this.win = false;
    this.score = 0;
    this.spiritGot = 0;   // 已收集灵气总数
    this.spiritTotal = 0; // 关卡灵气总数
    this.spiritCounts = { gold: 0, wood: 0, water: 0, fire: 0, earth: 0 }; // 五行各计数
    this.currentSpirit = 'gold'; // 当前装备的灵气（X 切换，J 释放对应技能）
    this.ringFlash = 0;   // 灵气不足时灵气环闪烁提示计时
    this.damageFlash = 0; // 受击红晕计时
    this.hintAlpha = 1;

    this.fps = 0;
    this._frames = 0;
    this._fpsTime = 0;
    this._t0 = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.camera) {
      this.camera.viewW = w;
      this.camera.viewH = h;
    }
  }

  addEntity(e) { this.entities.push(e); }
  addDrawer(fn) { this.drawers.push(fn); }

  start() {
    const loop = (t) => {
      if (!this._t0) this._t0 = t;
      const dt = Math.min((t - this._t0) / 1000, 0.05);
      this._t0 = t;
      this.acc += dt;
      let n = 0;
      while (this.acc >= this.step && n < 8) {
        this.fixedUpdate(this.step);
        this.acc -= this.step;
        n++;
        // 每个物理步后清空边沿输入：一帧多步时按键只触发一次（防双触发）
        ASG.Input.endFrame();
      }
      if (this.acc > 0.25) this.acc = 0; // 大掉帧时丢弃积压
      this.render();
      this._frames++;
      this._fpsTime += dt;
      if (this._fpsTime >= 0.5) {
        this.fps = Math.round(this._frames / this._fpsTime);
        this._frames = 0;
        this._fpsTime = 0;
      }
      ASG.Input.endFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  fixedUpdate(dt) {
    this.lastDt = dt;
    this.time += dt;

    const inp = this.input;
    if (inp.pressed('reset')) this.reset();
    if (inp.pressed('debug')) this.debug = !this.debug;
    if (inp.pressed('mute')) this.sfx.toggle();
    if (inp.pressed('switch')) this.switchSpirit();
    if (this.hintAlpha > 0 &&
        (inp.isDown('left') || inp.isDown('right') || inp.isDown('jump'))) {
      this.hintAlpha = Math.max(0, this.hintAlpha - dt * 0.8);
    }

    // 正序遍历：玩家先更新（技能/护盾当帧生成并生效），
    // 后续实体本帧即可看到新实体（如丧尸检测到刚放出的护盾）
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.update) e.update(dt, this);
    }
    // 独立清理：实体可自毁（光波飞完即散、丧尸死亡移除）
    for (let i = this.entities.length - 1; i >= 0; i--) {
      if (this.entities[i].dead) this.entities.splice(i, 1);
    }
    this.particles.update(dt);
    this.ringFlash = Math.max(0, this.ringFlash - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt);

    // 通关检测
    if (!this.win && this.player && !this.player.win &&
        this.player.x >= this.world.finish.x - 10) {
      this.win = true;
      this.player.win = true;
      this.player.state = 'win';
      this.player.emit('win');
    }
  }

  /** 护盾抵挡丧尸攻击：盾闪光 + 冲击粒子 + 音效（不消耗灵气） */
  shieldBlock(zombie, shield, nx, ny) {
    shield.block();
    this.sfx.shieldHit();
    this.particles.burst(shield.x + nx * shield.r, shield.y + ny * shield.r, {
      n: 10, speed: 140, life: 0.4, size: 2.4, color: '#d0a05a', grav: 100,
    });
  }

  /** 玩家被丧尸击中：先检查土属性护盾（有盾则抵挡），否则击退 + 无敌帧 + 消耗灵气 */
  hitPlayer(zombie) {
    const p = this.player;
    if (!p || p.win || p.invuln > 0) return;
    // 土属性护盾兜底抵挡（正常情况丧尸在盾外就被推开，这里防漏）
    const shield = this.entities.find((e) => e instanceof ASG.EarthShield && !e.dead);
    if (shield) {
      const dx = p.x - shield.x;
      const dy = p.y - shield.y;
      const dist = Math.hypot(dx, dy) || 1;
      this.shieldBlock(zombie, shield, dx / dist, dy / dist);
      zombie.vx = -Math.sign(zombie.vx || 1) * 100; // 丧尸被弹开
      zombie.attackCd = 1.0;
      return;
    }
    p.invuln = 1.2;
    this.damageFlash = 0.3;
    this.sfx.hurt();
    const dir = Math.sign(p.x - zombie.x) || 1;
    p.vx = dir * 320;   // 击退
    p.vy = -260;
    // 扣血
    p.hp = Math.max(0, p.hp - 25);
    // 随机消耗 1 个已收集灵气（五行之一）
    const have = ASG.Spirit.order.filter((c) => this.spiritCounts[c] > 0);
    if (have.length) {
      const c = have[Math.floor(Math.random() * have.length)];
      this.spiritCounts[c]--;
      this.spiritGot--;
    }
    this.particles.burst(p.x, p.y - 10, {
      n: 12, speed: 160, life: 0.5, size: 2.4, color: '#ff5a4d', grav: 300,
    });
    // 血量归零：死亡 → 红屏 + 音效 + 重置关卡
    if (p.hp <= 0) {
      this.damageFlash = 0.6;
      this.sfx.death();
      this.reset();
    }
  }

  /** 切换当前灵气：在已收集（计数 > 0）的五行中循环，X 键触发 */
  switchSpirit() {
    const order = ASG.Spirit.order;
    let idx = order.indexOf(this.currentSpirit);
    if (idx < 0) idx = 0;
    for (let i = 1; i <= order.length; i++) {
      const c = order[(idx + i) % order.length];
      if ((this.spiritCounts[c] || 0) > 0) {
        this.currentSpirit = c;
        this.sfx.switch_();
        return true;
      }
    }
    return false; // 一种灵气都没有
  }

  /** 攻击技能：消耗 1 个当前灵气，按五行类型释放对应技能 */
  tryAttack(player) {
    const type = this.currentSpirit;
    if (!ASG.Spirit.colors[type] || (this.spiritCounts[type] || 0) <= 0) {
      this.ringFlash = 0.25; // 灵气不足：灵气环闪烁提示
      this.sfx.denied();
      return;
    }
    this.spiritCounts[type]--;
    this.spiritGot--;
    const fx = player.x + player.facing * 16;
    const fy = player.y - 12;
    switch (type) {
      case 'gold': // 金：圆形光波
        this.sfx.wave();
        this.particles.burst(fx, fy, { n: 14, speed: 180, life: 0.4, size: 2.4, color: '#ffcf4d', grav: 0 });
        this.addEntity(new ASG.GoldWave(fx, fy, player.facing));
        break;
      case 'wood': // 木：绿色风刃
        this.sfx.wood();
        this.particles.burst(fx, fy, { n: 8, speed: 140, life: 0.35, size: 2.2, color: '#7fd8a4', grav: 0 });
        this.addEntity(new ASG.WindBlade(fx, fy, player.facing));
        break;
      case 'water': // 水：天降冰柱（砸向面前地面）
        this.sfx.water();
        this.addEntity(new ASG.IcePillar(player.x + player.facing * 110));
        break;
      case 'fire': // 火：水平激光波（从手掌向前延伸的光束）
        this.sfx.fire();
        this.particles.burst(fx, fy, { n: 12, speed: 170, life: 0.4, size: 2.8, color: '#ff8a5c', grav: 0 });
        this.addEntity(new ASG.FireLaser(fx, fy, player.facing));
        break;
      case 'earth': // 土：黄色护盾
        this.sfx.earth();
        this.particles.burst(player.x, player.y, {
          n: 12, speed: 120, life: 0.45, size: 2.6, color: '#d0a05a',
          grav: 0, dir: -Math.PI / 2, spread: Math.PI * 1.4,
        });
        this.addEntity(new ASG.EarthShield(player));
        break;
    }
  }

  collectSpirit(spirit) {
    this.spiritGot++;
    this.spiritCounts[spirit.color] = (this.spiritCounts[spirit.color] || 0) + 1;
    this.score += 10;
    this.sfx.coin();
    this.particles.burst(spirit.x, spirit.y, {
      n: 10, speed: 130, life: 0.55, size: 2.4, color: ASG.Spirit.colors[spirit.color], grav: 260,
    });
  }

  reset() {
    if (this.player) this.player.reset(this.world.spawn);
    this.win = false;
    this.score = 0;
    this.spiritGot = 0;
    this.spiritCounts = { gold: 0, wood: 0, water: 0, fire: 0, earth: 0 };
    for (const s of this.world.spirits) s.taken = false;
    for (const e of this.entities) {
      if (e instanceof ASG.Zombie) e.reset(); // 丧尸归位
    }
    this.particles.clear();
  }

  render() {
    const ctx = this.ctx;
    const { viewW, viewH } = this;

    // 程序化视差背景（天空渐变 / 星空 / 山 / 云 / 前景）
    ASG.Background.draw(ctx, this.camera, viewW, viewH, this.time);

    if (this.world && this.player) {
      this.world.time = this.time;
      this.camera.follow(this.player.x, this.player.y, this.lastDt);
      this.camera.clampWorld(this.world.worldW, this.world.worldH);
      this.camera.apply(ctx);

      this.world.draw(ctx);
      for (const d of this.drawers) if (d) d(ctx, this);
      for (const e of this.entities) if (e.draw) e.draw(ctx, this);
      this.particles.draw(ctx);

      this.camera.restore(ctx);
    }

    this.drawHUD(ctx);
    if (this.debug) this.drawDebug(ctx);
  }

  drawHUD(ctx) {
    const { viewW, viewH } = this;
    const font = '"PingFang SC","Microsoft YaHei",ui-monospace,Menlo,Consolas,monospace';

    ctx.save();
    // —— 灵气环：左上角，分段显示成分占比，中心显示灵气值 ——
    const RING = { cx: 52, cy: 52, r: 30, w: 8 };
    // 底环（灵气不足时闪红）
    ctx.lineWidth = RING.w;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = this.ringFlash > 0 ? '#ff5a4d' : '#1a2230';
    ctx.beginPath();
    ctx.arc(RING.cx, RING.cy, RING.r, 0, Math.PI * 2);
    ctx.stroke();
    // 成分分段（从顶部顺时针，按各色占比）
    let a0 = -Math.PI / 2;
    for (const color of ASG.Spirit.order) {
      const n = this.spiritCounts[color];
      if (n > 0 && this.spiritGot > 0) {
        const frac = n / this.spiritGot;
        ctx.strokeStyle = ASG.Spirit.colors[color];
        ctx.beginPath();
        ctx.arc(RING.cx, RING.cy, RING.r, a0 + 0.03, a0 + frac * Math.PI * 2 - 0.03);
        ctx.stroke();
        a0 += frac * Math.PI * 2;
      }
    }
    // 中心：当前灵气类型（五行字，无可用时灰色）+ 灵气值
    const curName = ASG.Spirit.names[this.currentSpirit] || '—';
    const hasCur = (this.spiritCounts[this.currentSpirit] || 0) > 0;
    ctx.fillStyle = hasCur ? ASG.Spirit.colors[this.currentSpirit] : '#4a5566';
    ctx.font = 'bold 17px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(curName, RING.cx, RING.cy - 5);
    ctx.fillStyle = '#9fb0c0';
    ctx.font = '9px ' + font;
    ctx.fillText(String(this.spiritGot * 10), RING.cx, RING.cy + 12);
    // 环下：成分文字（如 金2 蓝1）
    ctx.fillStyle = '#9fb0c0';
    ctx.font = '10px ' + font;
    const parts = [];
    for (const color of ASG.Spirit.order) {
      if (this.spiritCounts[color] > 0) parts.push(ASG.Spirit.names[color] + this.spiritCounts[color]);
    }
    ctx.fillText(parts.length ? parts.join('  ') : '—', RING.cx, RING.cy + RING.r + RING.w + 10);

    // —— 血量半圆环：与灵气环同圆心并包裹其外（r44 > 灵气环外缘 38）——
    // 鲜红色弧长 = 血量比例（不显示数值，避免遮挡灵气环）
    if (this.player) {
      const HP = { cx: 52, cy: 52, r: 44, w: 7 };
      const ratio = Math.max(0, Math.min(1, this.player.hp / this.player.maxHp));
      // 底环（上半圆）
      ctx.lineCap = 'round';
      ctx.lineWidth = HP.w;
      ctx.strokeStyle = '#1a2230';
      ctx.beginPath();
      ctx.arc(HP.cx, HP.cy, HP.r, Math.PI, 0);
      ctx.stroke();
      // 血量弧（鲜红色，从左端顺时针按比例）。
      // 注意终点角必须 > 起点（π + π·ratio），否则 canvas 顺时针会跨过 2π 绕远路，
      // 导致受伤后弧反而变长。
      ctx.strokeStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(HP.cx, HP.cy, HP.r, Math.PI, Math.PI + Math.PI * ratio);
      ctx.stroke();
    }

    // 操作提示（首次输入后淡出）
    if (this.hintAlpha > 0.01) {
      ctx.globalAlpha = Math.min(1, this.hintAlpha);
      ctx.fillStyle = '#8fa0b3';
      ctx.font = '12px ' + font;
      ctx.textAlign = 'center';
      ctx.fillText('← → / A D 移动 · 空格 跳跃 · X 切换灵气 · J 释放技能 · R 重置 · M 静音', viewW / 2, viewH - 24);
      ctx.globalAlpha = 1;
    }

    // 受击红晕（从屏幕边缘向内渐晕）
    if (this.damageFlash > 0) {
      const a = Math.min(1, this.damageFlash / 0.3) * 0.4;
      const g = ctx.createRadialGradient(viewW / 2, viewH / 2, viewH * 0.25, viewW / 2, viewH / 2, viewH * 0.75);
      g.addColorStop(0, 'rgba(255,59,48,0)');
      g.addColorStop(1, 'rgba(255,59,48,' + a.toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 通关横幅
    if (this.win) {
      ctx.fillStyle = 'rgba(255,207,77,0.95)';
      ctx.font = 'bold 26px ' + font;
      ctx.textAlign = 'center';
      ctx.fillText('✦ 通关！ ✦', viewW / 2, viewH * 0.38);
      ctx.fillStyle = '#c9d4e0';
      ctx.font = '13px ' + font;
      ctx.fillText('按 R 重新开始', viewW / 2, viewH * 0.38 + 26);
    }
    ctx.restore();
  }

  drawDebug(ctx) {
    const p = this.player;
    ctx.save();
    ctx.fillStyle = 'rgba(255,207,77,0.9)';
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = [
      'state=' + p.state + '  vx=' + p.vx.toFixed(1) + '  vy=' + p.vy.toFixed(1) + '  onGround=' + p.onGround,
      'phase=' + p.phase.toFixed(2) + '  facing=' + p.facing + '  coyote=' + p.coyote.toFixed(2) + '  jumpBuf=' + p.jumpBuf.toFixed(2),
      'fps=' + this.fps + '  entities=' + this.entities.length + '  segments=' + this.world.segments.length + '  coins=' + this.coinsGot + '/' + this.coinTotal,
      'camera=(' + this.camera.x.toFixed(0) + ',' + this.camera.y.toFixed(0) + ')  pos=(' + p.x.toFixed(0) + ',' + p.y.toFixed(0) + ')',
    ];
    lines.forEach((t, i) => ctx.fillText(t, 12, this.viewH - 84 + i * 15));
    // 命中盒 + 速度向量
    ctx.strokeStyle = 'rgba(127,178,255,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x - this.camera.x, p.y - this.camera.y, p.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - this.camera.x, p.y - this.camera.y);
    ctx.lineTo(p.x - this.camera.x + p.vx * 0.06, p.y - this.camera.y + p.vy * 0.06);
    ctx.stroke();
    ctx.restore();
  }
};
