/* ============================================================
 * enemy.js — 敌人：丧尸火柴人
 * 灰绿皮肤 / 驼背前倾 / 双手前伸 / 红眼 / 蹒跚摇摆
 * 会缓慢追逐玩家；接触造成伤害（击退 + 消耗灵气）；
 * 五行技能命中即可击杀。扩展点：新敌人照此写一个类即可。
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Zombie = class {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.spawnX = x; // 出生点（关卡重置时归位）
    this.spawnY = y;
    this.r = 12;
    this.vx = 0;
    this.vy = 0;
    this.speed = 42 + Math.random() * 18; // 缓慢蹒跚
    this.facing = -1;
    this.onGround = false;
    this.hp = 1;
    this.dead = false;
    this.phase = Math.random() * 6;
    this.time = Math.random() * 10;
    this.attackCd = 0;
    this.anim = Math.random() * 5; // 动作变体（随机相位）
  }

  update(dt, engine) {
    this.time += dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    const p = engine.player;
    if (!p) return;

    // 朝玩家缓慢移动（丧尸不会跳跃，平台边缘会直接掉下去）
    const dx = p.x - this.x;
    this.facing = dx >= 0 ? 1 : -1;
    const targetVx = this.facing * this.speed;
    this.vx += (targetVx - this.vx) * Math.min(1, dt * 3);

    // 简单重力 + 圆 vs 线段碰撞（与主角相同的世界）
    this.vy = Math.min(500, this.vy + 1200 * dt);
    this.x += this.vx * dt;
    let hit = engine.world.collideCircle(this.x, this.y, this.r);
    if (hit) {
      this.x += hit.nx * hit.overlap;
      if (Math.abs(hit.nx) > 0.6) this.vx = 0;
    }
    this.y += this.vy * dt;
    hit = engine.world.collideCircle(this.x, this.y, this.r);
    if (hit) {
      this.y += hit.ny * hit.overlap;
      if (hit.ny < -0.5 && this.vy > 0) { this.onGround = true; this.vy = 0; }
      else if (Math.abs(hit.nx) > 0.6) this.vx = 0;
    } else {
      this.onGround = false;
    }

    // 下坡吸附：坡面下降快于重力时圆会短暂悬空，
    // 用脚下探测保持贴地（否则会悬空穿透坡面）
    if (!this.onGround && this.vy >= 0) {
      const down = engine.world.raycastDown(this.x, this.y + this.r, 4);
      if (down) {
        this.y = down.y - this.r;
        this.onGround = true;
        this.vy = 0;
      }
    }

    // 蹒跚步态相位
    if (this.onGround) this.phase += dt * 6;

    // 土属性护盾：物理阻挡（推离 + 击打反馈），丧尸进不了盾
    const shield = engine.entities.find((e) => e instanceof ASG.EarthShield && !e.dead);
    if (shield) {
      const sdx = this.x - shield.x;
      const sdy = this.y - shield.y;
      const sdist = Math.hypot(sdx, sdy);
      const minDist = shield.r + this.r;
      if (sdist < minDist && sdist > 0.01) {
        const nx = sdx / sdist;
        const ny = sdy / sdist;
        this.x = shield.x + nx * minDist; // 径向推离盾外
        this.y = shield.y + ny * minDist;
        this.vx = nx * 40;
        if (this.attackCd <= 0) {
          this.attackCd = 1.0; // 反馈冷却
          engine.shieldBlock(this, shield, nx, ny);
        }
      }
    }

    // 接触攻击（带冷却）
    if (this.attackCd <= 0 && !p.win &&
        Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r + 4) {
      this.attackCd = 0.9;
      engine.hitPlayer(this);
    }

    // 掉出世界则消失
    if (this.y > engine.world.worldH + 200) this.dead = true;
  }

  /** 关卡重置：回到出生点 */
  reset() {
    this.x = this.spawnX;
    this.y = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.hp = 1;
    this.dead = false;
    this.attackCd = 0;
  }

  /** 受到技能伤害 */
  hurt(engine) {
    if (this.dead) return;
    this.hp--;
    if (this.hp <= 0) {
      this.dead = true;
      engine.particles.burst(this.x, this.y - 6, {
        n: 16, speed: 150, life: 0.6, size: 2.5, color: '#8fa382', grav: 350,
      });
      engine.particles.burst(this.x, this.y - 6, {
        n: 6, speed: 120, life: 0.5, size: 2, color: '#ff5a4d', grav: 300,
      });
      engine.sfx.zombieDie();
    }
  }

  draw(ctx) {
    // 影子
    ctx.save();
    ctx.globalAlpha = this.onGround ? 0.18 : 0.08;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + this.r + 2, 15, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const C = '#9aab87'; // 丧尸灰绿
    const sway = Math.sin(this.time * 3 + this.anim) * 0.08;              // 身体左右晃
    const bob = this.onGround ? -Math.abs(Math.sin(this.phase)) * 1.2 : 0; // 蹒跚颠簸
    const reach = Math.sin(this.time * 2.4 + this.anim) * 2;              // 手臂前伸微摆

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(sway);
    ctx.scale(this.facing, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const limb = (root, ik, w) => {
      ctx.strokeStyle = C;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(root.x, root.y);
      ctx.lineTo(ik.jx, ik.jy);
      ctx.lineTo(ik.ex, ik.ey);
      ctx.stroke();
      ctx.fillStyle = C;
      ctx.beginPath(); ctx.arc(ik.jx, ik.jy, w * 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ik.ex, ik.ey, w * 0.4, 0, Math.PI * 2); ctx.fill();
    };

    const hipY = bob;
    // 蹒跚小步（腿 IK，膝向前）
    const f1x = Math.sin(this.phase) * 7;
    const f2x = -Math.sin(this.phase) * 7;
    const footY = this.r + 1;
    const legF = ASG.math.solveIK(0, hipY, 8.5, 8.5, f1x, footY, -1);
    const legB = ASG.math.solveIK(0, hipY, 8.5, 8.5, f2x, footY, -1);
    // 驼背：髋 → 前伸的颈（弧线）
    const neckX = 4;
    const neckY = -11 + bob * 0.6;
    // 双臂前伸（经典丧尸姿势）
    const s1 = { x: 3.5, y: -9.5 + bob * 0.5 };
    const h1 = { x: 13 + reach, y: -5 };
    const s2 = { x: 2, y: -8.5 + bob * 0.5 };
    const h2 = { x: 11 - reach, y: -1.5 };
    const armF = ASG.math.solveIK(s1.x, s1.y, 7.5, 7, h1.x, h1.y, 1); // 肘向后
    const armB = ASG.math.solveIK(s2.x, s2.y, 7.5, 7, h2.x, h2.y, 1);
    // 头：前伸 + 歪
    const headX = neckX + 3;
    const headY = neckY - 5;

    // 后层：后臂、后腿
    limb(s2, armB, 3);
    limb({ x: 0, y: hipY }, legB, 3.2);
    // 驼背躯干（弧线）
    ctx.strokeStyle = C;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.quadraticCurveTo(2.5, -6 + bob * 0.5, neckX, neckY);
    ctx.stroke();
    // 头（歪圆 + 裂纹）
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(headX, headY, 6.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(headX - 3, headY - 4);
    ctx.lineTo(headX - 1, headY - 1.5);
    ctx.lineTo(headX - 3.5, headY + 1.5);
    ctx.stroke();
    // 红色眼睛
    ctx.fillStyle = '#ff5a4d';
    ctx.beginPath();
    ctx.arc(headX + 3, headY - 1.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // 前层：前腿、前臂
    limb({ x: 0, y: hipY }, legF, 3.4);
    limb(s1, armF, 3.2);
    ctx.restore();
  }
};
