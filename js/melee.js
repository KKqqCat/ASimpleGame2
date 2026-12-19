/* H 近战。正劈、反撩共用一次挥剑的判定，刀光与握剑姿态由同一计时驱动。 */
window.ASG = window.ASG || {};

ASG.Melee = class {
  static reach = 59;
  static activeTime = 0.14;
  static duration = 0.28;

  constructor(player, combo = 1) {
    this.player = player;
    this.dir = player.facing;
    this.combo = combo;
    this.age = 0;
    this.dead = false;
    this.hit = new Set();
  }

  get x() { return this.player.x; }
  get y() { return this.player.y - 11; }
  get active() { return !this.dead && this.age < ASG.Melee.activeTime; }

  // 挥动加速，收招时从剑术姿态平滑回到原来的跑跳动作。
  get angle() {
    const k = Math.min(1, this.age / ASG.Melee.activeTime);
    const t = k * k * (3 - 2 * k);
    return ASG.math.lerp(-1.25, 0.46, this.combo === 1 ? t : 1 - t);
  }

  get weight() {
    if (this.dead) return 0;
    const { activeTime, duration } = ASG.Melee;
    return ASG.math.clamp((duration - this.age) / (duration - activeTime), 0, 1);
  }

  // 生效帧内可以命中随后进入范围的敌人，每个目标只受一次伤害。
  strike(engine) {
    if (!this.active) return;
    for (const e of engine.entities) {
      if (!(e instanceof ASG.Zombie) || e.dead || this.hit.has(e)) continue;
      const dx = (e.x - this.x) * this.dir;
      const dy = e.y - this.y;
      if (dx < 0 || dy < -40 - e.r || dy > 22 + e.r) continue;
      if (dx * dx + dy * dy > (ASG.Melee.reach + e.r) ** 2) continue;
      this.hit.add(e);
      e.hurt(engine, this);
    }
  }

  update(dt, engine) {
    this.age += dt;
    if (this.player.win || this.age >= ASG.Melee.duration) this.dead = true;
    this.strike(engine);
  }

  // 在角色局部坐标绘制，剑柄始终跟随前臂 IK 末端。
  drawSword(ctx, hand) {
    ctx.save();
    ctx.translate(hand.ex, hand.ey);
    ctx.rotate(this.angle - this.player.leanVis);
    ctx.globalAlpha = this.weight ** 2;
    ctx.scale(0.6 + 0.4 * this.weight, 1);
    // 剑柄、剑格
    ctx.fillStyle = '#ac5638';
    ctx.fillRect(-6, -1.1, 12, 2.2);
    ctx.fillStyle = '#ffd47a';
    ctx.fillRect(-7, -1.5, 2, 3);
    ctx.fillRect(4, -4.2, 2, 8.4);
    // 寒铁剑锋
    ctx.fillStyle = '#ebfffe';
    ctx.beginPath();
    ctx.moveTo(6, -1.9);
    ctx.lineTo(36, -1.1);
    ctx.lineTo(43, 0);
    ctx.lineTo(36, 1.4);
    ctx.lineTo(6, 1.9);
    ctx.fill();
    ctx.fillStyle = '#77ccd5';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(43, 0);
    ctx.lineTo(6, 2);
    ctx.fill();
    ctx.restore();
  }

  draw(ctx) {
    if (this.dead) return;
    const up = this.combo === 2;
    const start = up ? 0.46 : -1.25;
    const end = this.angle;
    // 手腕沿肩部转动，轨迹中心比受击扇区略靠前。
    const r = ASG.Melee.reach - 4;
    const light = up ? '#ffcd77' : '#80eaff';
    const fade = this.weight * this.weight;
    ctx.save();
    ctx.translate(this.x + this.dir * 6, this.y - 3);
    ctx.scale(this.dir, 1);
    // 半透明扇面沿外缘变亮，保留敌人的可见度。
    const g = ctx.createRadialGradient(0, 0, 15, 0, 0, r);
    g.addColorStop(0, light + '00');
    g.addColorStop(0.75, light + '36');
    g.addColorStop(1, light + 'bb');
    ctx.globalAlpha = fade;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, start, end, up);
    ctx.fill();
    // 主弧与两道略微错开的光丝。
    ctx.lineCap = 'round';
    for (const [radius, offset, width] of [[r, 0, 2.2], [r + 4, 0.3, 1], [r - 6, 0.45, 1]]) {
      ctx.strokeStyle = offset ? light : '#fffde7';
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(0, 0, radius, ASG.math.lerp(start, end, offset), end, up);
      ctx.stroke();
    }
    // 剑尖星芒
    if (this.active) {
      ctx.rotate(end);
      ctx.fillStyle = '#fffadb';
      ctx.fillRect(r - 3.5, -0.65, 7, 1.3);
      ctx.fillRect(r - 0.65, -5, 1.3, 10);
    }
    ctx.restore();
  }
};
