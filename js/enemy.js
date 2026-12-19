/* 四种影怪共用地形、伤害及护盾判定。蓄力时锁定方向，出招后留下反击时间。 */
window.ASG = window.ASG || {};

{
  const TYPES = {
    walker: { r: 12, hp: 1, speed: 54, rim: '#98bdc8', lean: 5 },
    runner: { r: 12, hp: 1, speed: 85, rim: '#ffae7e', lean: 7 },
    guard:  { r: 14, hp: 2, speed: 44, rim: '#e7be7b', lean: 1 },
    boss:   { r: 20, hp: 6, speed: 95, rim: '#e6c5ff', lean: 1 },
  };

  // 时间均以秒计。预警范围和真实判定读取同一份数据。
  const LUNGE = { kind: 'rush', reach: 150, windup: 0.45, duration: 0.325, recovery: 0.8 };
  const RUSH  = { kind: 'rush', reach: 184, windup: 0.65, duration: 0.40, recovery: 1.1 };
  const QUAKE = { kind: 'quake', reach: 112, windup: 0.72, duration: 0.20, recovery: 1.1 };

  ASG.Zombie = class {
    static radius(type = 'walker') { return TYPES[type].r; }

    constructor(x, y, type = 'walker') {
      this.type = type;
      this.spawnX = x;
      this.spawnY = y;
      this.r = TYPES[type].r;
      this.speed = TYPES[type].speed;
      this.maxHp = TYPES[type].hp;
      this.reset();
    }

    reset() {
      this.x = this.spawnX;
      this.y = this.spawnY;
      this.vx = this.vy = 0;
      this.facing = -1;
      this.onGround = false;
      this.slope = 0;
      this.hp = this.maxHp;
      this.dead = false;
      this.phase = 0;
      this.time = this.x * 0.017; // 各自的呼吸相位，重玩时保持一致
      this.attackCd = this.flash = this.timer = 0;
      this.mode = 'seek';
      this.attack = null;
      this.hits = new WeakSet();
    }

    update(dt, engine, shield = engine.activeShield) {
      if (this.dead || !engine.player || engine.player.win) return;
      this.time += dt;
      this.flash = Math.max(0, this.flash - dt);
      this.attackCd = Math.max(0, this.attackCd - dt);
      this.decide(dt, engine);

      this.move(dt, engine, shield);
      this.strike(engine, shield);

      if (this.onGround) this.phase += Math.abs(this.vx) * dt * 0.17;
      if (this.y > engine.world.worldH + 200) this.reset();
    }

    decide(dt, engine) {
      this.timer = Math.max(0, this.timer - dt);
      if (this.mode !== 'seek' && this.timer <= 1e-6) {
        if (this.mode === 'windup') {
          this.mode = this.attack.kind;
          this.timer = this.attack.duration;
          if (this.mode === 'rush') {
            this.vx = this.facing * this.attack.reach / this.attack.duration;
          } else {
            engine.particles.burst(this.x, this.y + this.r, {
              n: 20, speed: 200, life: 0.42, grav: 340, color: '#ff9569',
              dir: -Math.PI / 2, spread: Math.PI,
            });
          }
        } else if (this.mode === 'rush' || this.mode === 'quake') {
          this.recover();
        } else {
          this.mode = 'seek';
        }
      }

      if (this.mode === 'stagger') this.vx *= Math.max(0, 1 - dt * 10);
      if (this.mode !== 'seek') return;

      const p = engine.player;
      const boss = this.type === 'boss';
      // 以出生点划分警戒区，防止玩家在起点等待时整关怪物涌来。
      const alert = Math.abs(p.x - this.spawnX) <= (boss ? 500 : 360);
      const dx = (alert ? p.x : this.spawnX) - this.x;
      if (Math.abs(dx) > 2) this.facing = Math.sign(dx);
      const next = boss ? (this.attack === RUSH ? QUAKE : RUSH) :
        (this.type === 'runner' ? LUNGE : null);

      if (alert && next && this.onGround && Math.abs(dx) <= next.reach &&
          Math.abs(p.y - this.y) < 54) {
        this.attack = next;
        this.mode = 'windup';
        this.timer = next.windup;
        this.vx = 0;
        if (boss) engine.sfx.bossWindup();
        return;
      }

      // 冲过头后尽快回到交战距离，进入近身区再恢复正常步速。
      const chase = boss && alert && this.attack && Math.abs(dx) > 230;
      const speed = Math.abs(dx) > 3 ? this.facing * (chase ? 215 : this.speed) : 0;
      this.vx += (speed - this.vx) * Math.min(1, dt * 8);
    }

    recover() {
      this.mode = 'recover';
      this.timer = this.attack.recovery;
      this.vx = 0;
    }

    // 将盾心投影到经过 (anchorX, this.y) 的坡面平行线上，求接触圆在该线上的出口。
    shieldExit(player, shield, anchorX, limit) {
      const m = this.slope;
      const base = 1 + m * m;
      const h = (this.y - player.y + m * (player.x - anchorX)) / base;
      const center = player.x - m * h;
      const dx = this.x - center;
      const half2 = (shield.r + this.r) ** 2 / base - h * h;
      if (dx * dx >= half2) return null;
      const gap = Math.sqrt(half2);
      let side = Math.sign(dx) || -this.facing;
      const goal = center + side * gap;
      if (goal < this.r || goal > limit) side = -side;
      return ASG.math.clamp(center + side * gap, this.r, limit);
    }

    move(dt, engine, shield) {
      const { world, player } = engine;
      const prevX = this.x;
      const prevSlope = this.slope;
      // 守关者和主角同样受封印阻挡，不能突进到门后无法反击的位置。
      const limit = this.type === 'boss' ? world.finish.x - 2 * this.r : world.worldW - this.r;
      this.x = ASG.math.clamp(this.x + this.vx * dt, this.r, limit);

      // 沿地面推到圆外，防止贴脸、踩头或下坡时把影怪压进地面。
      const exit = shield ? this.shieldExit(player, shield, prevX, limit) : null;
      if (exit !== null) {
        this.x = exit;
        this.block(engine, shield);
      }

      // 影怪只沿地面行走。以横移量限定可爬坡高度，可从平台边缘跌落。
      this.vy = Math.min(650, this.vy + 1200 * dt);
      const step = 1 + Math.abs(this.x - prevX) * 0.5;
      const floor = world.raycastDown(this.x, this.y + this.r - step,
        step + this.vy * dt + (this.onGround ? step : 0));
      // 出生点或外力可能把脚底压进实地，此时向下射线看不到地面。
      // 不传上一步脚底位置，使 collideCircle 排除上方的单向平台。
      const overlap = !floor && world.collideCircle(this.x, this.y, this.r);
      if (floor) {
        this.y = floor.y - this.r;
      } else if (overlap && overlap.ny < -0.5) {
        this.y += overlap.overlap / overlap.ny;
      } else {
        this.onGround = false;
        this.slope = 0;
        this.y += this.vy * dt;
        return;
      }
      const { seg } = floor || overlap;
      this.slope = seg && seg.bx !== seg.ax ? (seg.by - seg.ay) / (seg.bx - seg.ax) : 0;
      // 跨过坡脚或坡顶时，旧切线的交点可能落回盾内。沿新线段校正，保持脚底贴地。
      if (shield && seg && prevSlope !== this.slope) {
        const x = this.shieldExit(player, shield, this.x, limit);
        if (x !== null && x >= seg.ax && x <= seg.bx) {
          this.y += (x - this.x) * this.slope;
          this.x = x;
          if (exit === null) this.block(engine, shield);
        }
      }
      this.onGround = true;
      this.vy = 0;
    }

    block(engine, shield) {
      const dx = this.x - engine.player.x;
      const dy = this.y - engine.player.y;
      const length = Math.hypot(dx, dy) || 1;
      if (this.attackCd <= 0) {
        engine.shieldBlock(this, shield, dx / length, dy / length);
        this.attackCd = 0.8;
      }
      if (this.mode === 'rush' || this.mode === 'quake') this.recover();
      else if (this.mode === 'seek') this.vx = Math.sign(dx) * 58;
    }

    strike(engine, shield) {
      const p = engine.player;
      const dx = Math.abs(p.x - this.x);
      const dy = Math.abs(p.y - this.y);
      // 疾行者与首领只有红色预警后的出招阶段有伤害。
      if (this.mode === 'quake') {
        if (dx > this.attack.reach || dy > 36) return;
      } else {
        const contact = this.mode === 'seek' && (this.type === 'walker' || this.type === 'guard');
        if (!contact && this.mode !== 'rush') return;
        if (Math.hypot(dx, dy) >= this.r + p.r + 4) return;
      }
      if (shield) this.block(engine, shield);
      else if (this.attackCd <= 0 && p.invuln <= 0) {
        this.attackCd = 0.9;
        engine.hitPlayer(this);
      }
    }

    /** 每个技能对象对同一影怪只造成一次伤害，即使激光持续覆盖很多物理步。 */
    hurt(engine, source) {
      if (this.dead || this.hits.has(source)) return false;
      if (source) this.hits.add(source);
      this.hp--;
      this.flash = 0.14;
      engine.particles.burst(this.x, this.y - 10, {
        n: 8, speed: 165, life: 0.33, size: 2, color: '#ff926a', grav: 310,
      });
      if (this.hp > 0) {
        if (this.type === 'guard') {
          this.mode = 'stagger';
          this.timer = 0.4;
          this.vx = 134 * (source?.dir || Math.sign(this.x - engine.player.x) || -this.facing);
        }
        engine.sfx.zombieHit();
      } else {
        this.dead = true;
        engine.particles.burst(this.x, this.y - 6, {
          n: this.type === 'boss' ? 40 : 15, speed: 175, life: 0.63,
          size: 2.7, color: TYPES[this.type].rim, grav: 320,
        });
        engine.sfx.zombieDie();
        engine.enemyDefeated(this);
      }
      return true;
    }

    draw(ctx, engine) {
      if (this.dead) return;
      const camera = engine?.camera;
      if (camera && (this.x < camera.x - 260 || this.x > camera.x + camera.viewW + 260)) return;
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.fillStyle = '#05091488';
      ctx.beginPath();
      ctx.ellipse(0, this.r + 1, this.r * 1.5, 3, this.slope, 0, Math.PI * 2);
      ctx.fill();
      drawWarning(ctx, this, engine);
      drawFigure(ctx, this);
      drawHealth(ctx, this, camera);
      ctx.restore();
    }
  };

  function path(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  }

  function line(ctx, color, width, points) {
    path(ctx, points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function fill(ctx, color, points, rim, width = 1) {
    path(ctx, points);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function drawWarning(ctx, e, engine) {
    if (e.mode !== 'windup' && e.mode !== 'rush' && e.mode !== 'quake') return;
    ctx.save();
    ctx.translate(0, e.r);
    ctx.scale(e.facing, 1);
    const { kind, windup, duration } = e.attack;
    const world = engine?.world;
    // 突进以接触为命中条件，因此预警需要多覆盖两个角色的碰撞半径。
    const reach = e.attack.reach + (kind === 'rush' ? e.r + (engine?.player?.r || 14) + 4 : 0);
    if (e.mode === 'windup') {
      const progress = 1 - e.timer / windup;
      const sides = kind === 'quake' ? 2 : 1;
      for (let side = 0; side < sides; side++) {
        if (side) ctx.scale(-1, 1);
        const dir = (side ? -1 : 1) * e.facing;
        const room = dir < 0 ? e.x : (e.type === 'boss' ? world?.finish.x : world?.worldW) - e.x;
        const length = world ? Math.min(reach, room) : reach;
        const ground = world?.raycastDown(e.x + dir * length, e.y + e.r - 50, 100);
        const y = ground ? ground.y - e.y - e.r : 0;
        const x = progress * length;
        fill(ctx, '#ff444466', [0, 0, 0, -18, length, y - 9, length, y]);
        line(ctx, '#ff5b48', 2, [0, -3, length - 5, y - 3]);
        line(ctx, '#fff1c2', 3, [0, -3, x, progress * y - 3]);
        fill(ctx, '#ff6352', [length, y - 4, length - 11, y - 11, length - 8, y]);
        if (x > 14) {
          const tip = progress * y - 11;
          line(ctx, '#ffd294', 2, [x - 5, tip - 4, x, tip, x - 5, tip + 4]);
        }
      }
    } else if (e.mode === 'rush') {
      for (let i = 0; i < 4; i++) {
        const y = -6 - 7 * i;
        fill(ctx, i % 2 ? '#ff583eaa' : '#ffbb7388', [
          8, y, -52 - i * 12, y + 1, 5, y + 4,
        ]);
      }
    } else {
      const fade = e.timer / duration;
      ctx.globalAlpha = fade;
      for (let side = 0; side < 2; side++) {
        if (side) ctx.scale(-1, 1);
        for (let x = 0; x < reach; x += 16) {
          const height = 13 + 22 * Math.abs(Math.sin(x * 0.7)) * fade;
          fill(ctx, '#ff7755', [x, 1, x + 16, -height, x + 10, -6, x + 16, 0]);
        }
        line(ctx, '#fff6b4', 4, [0, -2, reach, -2]);
      }
    }
    ctx.restore();
  }

  // 影怪沿用主角的双骨骼模型，蓝灰描边保证在山影中仍能读出剪影。
  function limb(ctx, rim, ink, x, y, tx, ty, bend, width) {
    const joint = ASG.math.solveIK(x, y, 8.5, 8.5, tx, ty, bend);
    const chain = [x, y, joint.jx, joint.jy, joint.ex, joint.ey];
    line(ctx, rim, width + 1.7, chain);
    line(ctx, ink, width, chain);
  }

  function drawFigure(ctx, e) {
    const boss = e.type === 'boss';
    const guard = e.type === 'guard';
    const runner = e.type === 'runner';
    const rush = e.mode === 'rush';
    const winding = e.mode === 'windup';
    const tired = e.mode === 'recover';
    const hit = e.flash > 0;
    const rim = hit ? '#fff6d3' : TYPES[e.type].rim;
    const ink = hit ? '#d66f64' : '#101322';
    const t = e.time;
    const gait = Math.min(1, Math.abs(e.vx) / e.speed);
    const step = Math.sin(e.phase) * gait;
    const footX = rush ? 10 : step * 7 + (1 - gait) * (boss || guard ? 5 : 4);
    // 蓄力时压低重心、抬刀，收招末尾缓慢站起。
    const wind = winding ? 1 - (e.timer / e.attack.windup) ** 3 : 0;
    const rest = tired ? Math.min(1, e.timer * 3) : 0;
    const crouch = rush ? 4 : 3 * (wind + rest);
    const hip = Math.sin(t * 3.1) * 0.55 + crouch - Math.abs(step) - 2 * (1 - gait);
    const lean = rush ? 11 : TYPES[e.type].lean * (1 - wind - rest) - 2 * wind + 8 * rest;
    const neck = hip - 11 + crouch * 0.6;
    const handX = lean + (boss || guard ? 6 + 6 * wind : 10);
    const handY = hip - 5 - 5 * wind + 8 * rest + 1.5 * Math.sin(t * 3) * (1 - wind - rest);
    const incline = footX * e.slope * e.facing;
    ctx.save();
    ctx.scale(e.facing * e.r / 12, e.r / 12);

    // 飘动的破袍和远侧肢体。
    const tail = -12 - 4 * gait + 2 * Math.cos(t * 3.5);
    if (boss || runner) {
      fill(ctx, boss ? '#332444' : '#431d26', [
        lean, neck, tail, hip + 6, tail + 5, hip + 4, tail - 2, hip + 9,
        -5, hip + 3, -8, hip + 8, 4, hip + 3,
      ], boss ? '#af8bbb' : '#ed7766', 0.8);
    }
    limb(ctx, '#7a839c', ink, 0, hip, -footX, 12 - incline - Math.max(0, Math.cos(e.phase)) * 4 * gait, -1, 3.2);
    limb(ctx, '#7a839c', ink, lean - 2, neck + 2, boss || runner ? tail * 0.6 : handX - 2, hip, 1, 3);
    limb(ctx, rim, ink, 0, hip, footX, 12 + incline - Math.max(0, -Math.cos(e.phase)) * 4 * gait, -1, 3.5);

    if (boss || guard) {
      fill(ctx, ink, [lean - 5, neck, lean + 6, neck + 2, 4, hip - 2, 7, hip + 5, -8, hip + 3, -4, hip - 3], rim);
      line(ctx, '#efb069', 1.5, [-3, hip - 1, 4, hip]);
    } else {
      line(ctx, rim, 6.4, [0, hip, lean, neck]);
      line(ctx, ink, 4.4, [0, hip, lean, neck]);
    }

    // 暮影君收刀、突进、震地三种不同持刃角度。
    if (boss) {
      ctx.save();
      ctx.translate(handX, handY);
      ctx.rotate(rush ? -0.1 : e.mode === 'quake' ? 0.5 : -0.88 - 0.44 * wind + 1.24 * rest);
      line(ctx, '#311f31', 3.2, [-14, 0, 17, 0]);
      line(ctx, '#ffc582', 1.3, [-14, 0, 17, 0]);
      fill(ctx, '#f17269', [14, -3, 22, -2, 28, -5, 24, 1, 13, 3], '#ffdfac');
      line(ctx, ink, 2, [13, -4, 13, 4]);
      ctx.restore();
    }

    limb(ctx, rim, ink, lean, neck + 2, handX, handY, 1, 3.1);
    if (guard) {
      fill(ctx, '#372839', [3, hip - 13, 11, hip - 11, 12, hip, 6, hip + 5, 2, hip - 4], rim, 1.3);
      fill(ctx, '#f5bd5e', [7, hip - 10, 10, hip - 6, 7, hip - 2, 5, hip - 6]);
    }
    ctx.translate(lean + 1.5, neck - 5);
    ctx.rotate(0.07 * Math.sin(t * 3) + 0.24 * rest);
    ctx.beginPath();
    ctx.arc(0, 0, 6.6, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (runner) {
      fill(ctx, '#692e2d', [-12, -2, -2, -10, 11, -2], rim);
      line(ctx, '#ff7948', 1.2, [-6, -2, -15, -3, -18, Math.sin(t * 6) * 2]);
    } else if (guard || boss) {
      const height = boss ? -14 : -10;
      fill(ctx, '#5c3442', [-6, -2, -10, height, -4, -6, 0, -8, 5, -5, 9, height + 2, 6, -1, 2, -3, -1, 0], '#f2c081');
      if (boss) {
        fill(ctx, '#ffdec0', [-4, 2, 1, 4, 5, 3, 2, 7, -2, 5]);
        fill(ctx, '#ff5a43', [0, -10, 2, -6, 0, -3, -2, -6]);
      }
    } else {
      line(ctx, rim, 1, [-3, -5, -1, -3, -3, -1]);
    }
    // 眼光始终朝向出招方向。
    line(ctx, '#ff393d66', 5, [0, 0, 6, 1]);
    line(ctx, '#ff524a', 2.6, [rush || winding ? -6 : 0, 0, 6, 1]);
    line(ctx, '#ffe1bc', 1.3, [3, 0.5, 6, 1]);
    ctx.restore();
  }

  function drawHealth(ctx, e, camera) {
    if (e.maxHp === 1 && e.mode !== 'windup') return;
    const boss = e.type === 'boss';
    // 窄屏上靠近画面边缘时，让完整的预警和血量条留在可视区内。
    if (camera) {
      const x = e.x - camera.x;
      if (x < -e.r || x > camera.viewW + e.r) return;
      const margin = boss ? 54 : 15;
      ctx.translate(ASG.math.clamp(x, margin, camera.viewW - margin) - x, 0);
    }
    if (e.type === 'runner' && e.mode === 'windup') {
      fill(ctx, '#b42b31', [0, -48, 9, -38, 0, -28, -9, -38], '#ffbd80');
      line(ctx, '#fff3d8', 2.3, [0, -43, 0, -38]);
      line(ctx, '#fff3d8', 2.3, [0, -34, 0, -34.2]);
    }
    if (e.maxHp === 1) return;
    const y = boss ? -70 : -40;
    const w = boss ? 15 : 10;
    const x = -w * e.maxHp / 2;
    ctx.fillStyle = '#110f1fee';
    ctx.fillRect(x - 2, y - 2, w * e.maxHp + 3, 8);
    for (let i = 0; i < e.hp; i++) {
      ctx.fillStyle = e.flash > 0 ? '#fff5cd' : '#ff715d';
      ctx.fillRect(x + i * w, y, w - 1.5, 4);
    }
    if (!boss) return;
    const windup = e.mode === 'windup';
    const ready = e.mode === 'recover';
    const title = windup ? (e.attack === RUSH ? '突进 · 跳跃' : '震地 · 跳跃') :
      ready ? '破绽 · 出剑' : '暮影君';
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.strokeStyle = '#160e21';
    ctx.lineWidth = 3;
    ctx.strokeText(title, 0, y - 7);
    ctx.fillStyle = windup ? '#ffb080' : ready ? '#9afae5' : '#ffe3ba';
    ctx.fillText(title, 0, y - 7);
  }
}
