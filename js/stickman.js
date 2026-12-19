/* 主角。物理与输入使用固定步长，骨架、围巾与剑术姿态只改变画面。 */
window.ASG = window.ASG || {};

ASG.Stickman = class {
  static radius = 14;

  constructor(x, y) {
    this.r = ASG.Stickman.radius; // 髋部为物理圆圆心
    this.maxHp = 100;
    this.onEvent = null;
    this.prop = {
      headR: 7, neckY: -16, shoulderY: -13,
      thigh: 9.5, shin: 9.5, upperArm: 9, foreArm: 8,
    };
    this.physics = {
      maxSpeed: 260, accel: 2400, airAccel: 1500, friction: 2200,
      gravity: 1500, jumpV: 620, jumpCut: 240, maxFall: 900,
      coyoteTime: 0.1, jumpBuffer: 0.12,
    };
    this.scarf = Array.from({ length: 9 }, () => ({ angle: 0 }));
    this.reset({ x, y });
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.state = 'idle';
    this.time = 0;
    this.phase = 0;
    this.onGround = false;
    this.slope = 0;
    this.shadowDist = 0;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.win = false;
    this.hp = this.maxHp;
    this.invuln = 0;
    this.attackT = 0;
    this.stopMelee();
    this.landT = 0;
    this.leanVis = 0;
    this.hipLift = -4;
    this.scarfPhase = 0;
    this.updateScarf(0, true);
  }

  emit(type, data) {
    if (this.onEvent) return this.onEvent(type, data);
  }

  stopMelee() {
    if (this.swing) this.swing.dead = true;
    this.swing = null;
    this.meleeBuf = this.combo = this.comboT = 0;
  }

  finish(victory = true) {
    if (this.win || this.state === 'lost') return;
    this.win = victory;
    this.state = victory ? 'win' : 'lost';
    this.stopMelee();
    this.attackT = this.invuln = this.landT = 0;
    this.vx = this.jumpBuf = this.coyote = 0;
    this.vy = Math.max(0, this.vy);
    if (victory) this.emit('win');
  }

  // 结算时停用输入与战斗。空中冲线后自然落地，避免角色悬在半空。
  idle(dt, world) {
    this.time += dt;
    const lost = this.state === 'lost';
    if ((this.win || lost) && !this.onGround && world) {
      this.vy = Math.min(this.physics.maxFall, this.vy + this.physics.gravity * dt);
      this.collide(dt, world);
      this.trackShadow(world);
    }
    const kneel = lost && this.onGround;
    this.leanVis = ASG.math.lerp(this.leanVis, kneel ? 0.38 : 0, 1 - Math.exp(-dt * 12));
    this.hipLift = ASG.math.lerp(this.hipLift, kneel ? 6 : -4, Math.min(1, dt * 10));
    this.updateScarf(dt);
  }

  update(dt, engine) {
    if (this.win) return this.idle(dt, engine.world);
    this.time += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.landT = Math.max(0, this.landT - dt);
    const input = engine.input;
    const axis = Number(input.isDown('right')) - Number(input.isDown('left'));
    this.combat(dt, engine, axis);
    this.move(dt, engine.world, input, this.attackT > 0 ? 0 : axis);
    this.animate(dt);
  }

  combat(dt, engine, axis) {
    const { input } = engine;
    this.attackT = Math.max(0, this.attackT - dt);
    this.comboT = Math.max(0, this.comboT - dt);
    this.meleeBuf = input.pressed('melee') ? 0.11 : Math.max(0, this.meleeBuf - dt);
    if (this.swing?.dead) this.swing = null;

    // 同一帧按方向与出招时朝新方向出招。挥剑前半段只锁朝向，可自由跑跳。
    if (axis && this.attackT === 0 && !this.swing?.active) this.facing = axis;
    if (input.pressed('attack') && this.emit('attack') !== false) {
      this.attackT = 0.3;
      this.jumpBuf = 0;
      this.stopMelee();
    }
    if (this.attackT > 0 || this.swing) return;
    if (!this.meleeBuf && !input.isDown('melee')) return;

    this.combo = this.comboT > 0 && this.combo === 1 ? 2 : 1;
    this.comboT = 0.62;
    this.meleeBuf = 0;
    this.swing = new ASG.Melee(this, this.combo);
    engine.addEntity(this.swing);
    this.emit('melee', { combo: this.combo });
  }

  move(dt, world, input, axis) {
    const P = this.physics;
    if (axis) {
      const a = this.onGround ? P.accel : P.airAccel;
      this.vx = ASG.math.clamp(this.vx + axis * a * dt, -P.maxSpeed, P.maxSpeed);
    } else {
      const f = (this.onGround ? P.friction : 500) * dt;
      this.vx = Math.sign(this.vx) * Math.max(0, Math.abs(this.vx) - f);
    }

    if (input.pressed('jump') && !this.attackT) this.jumpBuf = P.jumpBuffer;
    else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.coyote = this.onGround ? P.coyoteTime : Math.max(0, this.coyote - dt);

    this.vy = Math.min(P.maxFall, this.vy + P.gravity * dt);
    this.collide(dt, world);
    // 允许落地当帧消费跳跃缓冲，也允许离开边缘后短暂起跳。
    if (this.jumpBuf > 0 && (this.onGround || this.coyote > 0)) {
      this.vy = -P.jumpV;
      this.onGround = false;
      this.jumpBuf = this.coyote = this.landT = 0;
      this.emit('jump');
    }
    if (!input.isDown('jump') && this.vy < -P.jumpCut) this.vy = -P.jumpCut;
    this.trackShadow(world);

    if (this.y > world.worldH + 120) {
      this.x = world.spawn.x;
      this.y = world.spawn.y;
      this.vx = this.vy = this.coyote = this.jumpBuf = 0;
    }
  }

  trackShadow(world) {
    this.shadowDist = this.onGround ? 0 : world.raycastDown(this.x, this.y + this.r, 175)?.dist;
  }

  collide(dt, world) {
    this.x += this.vx * dt;
    const wall = world.collideCircle(this.x, this.y, this.r);
    if (wall && Math.abs(wall.nx) > 0.6) {
      this.x += wall.nx * wall.overlap;
      this.vx = 0;
    }
    const bounded = ASG.math.clamp(this.x, this.r, world.worldW - this.r);
    if (bounded !== this.x) {
      this.x = bounded;
      this.vx = 0;
    }

    const prevBottom = this.y + this.r;
    const impact = this.vy;
    this.y += this.vy * dt;
    // 平台仅在从上方下落时接住玩家。斜坡沿 Y 轴消除穿透，水平速度不受影响。
    const hit = world.collideCircle(this.x, this.y, this.r, prevBottom);
    let floor;
    if (hit && Math.abs(hit.ny) >= 0.6) {
      this.y += hit.overlap / hit.ny;
      if (hit.ny < 0 && this.vy >= 0) floor = hit;
      else if (hit.ny > 0 && this.vy < 0) this.vy = 0;
    }
    // 下坡时地面下降得比重力更快，向下探测几像素以保持接地。
    if (!floor && this.vy >= 0) {
      floor = world.raycastDown(this.x, this.y + this.r, 4);
      if (floor) this.y = floor.y - this.r;
    }
    this.onGround = !!floor;
    this.slope = 0;
    if (!floor) return;
    this.vy = 0;
    const seg = floor.seg;
    if (seg && seg.ax !== seg.bx) this.slope = (seg.by - seg.ay) / (seg.bx - seg.ax);
    if (!this.win && this.hp > 0 && impact > 340) {
      this.landT = 0.12;
      this.emit('land', { impact });
    }
  }

  get speedRatio() { return Math.min(1, Math.abs(this.vx) / this.physics.maxSpeed); }
  get stride() { return 8 + 11 * this.speedRatio; }
  get halfStance() { return 0.5 - 0.225 * this.speedRatio; }

  animate(dt) {
    const speed = this.speedRatio;
    this.state = this.onGround ? (Math.abs(this.vx) > 30 ? 'walk' : 'idle')
      : (this.vy < -40 ? 'jump' : 'fall');
    if (this.state === 'walk') {
      // 扬尘跟随脚掌离地的瞬间。挥剑时可以倒退，步态相位也随之反向。
      const offset = this.vx * this.facing * dt * Math.PI / (2 * this.stride);
      const toeOff = Math.PI * (0.5 + this.halfStance);
      const before = this.phase % Math.PI;
      this.phase = (this.phase + offset + ASG.math.TAU) % ASG.math.TAU;
      if (speed > 0.7 && before < toeOff && before + offset >= toeOff) this.emit('step');
    }
    const lean = this.state === 'walk' ? 0.12 * speed * Math.sign(this.vx) * this.facing : 0;
    this.leanVis += (lean - this.leanVis) * Math.min(1, dt * 12);
    const lift = this.state === 'idle' ? -4 : 0;
    this.hipLift += (lift - this.hipLift) * Math.min(1, dt * 10);
    this.updateScarf(dt);
  }

  // 每节丝带保持定长。末端的转向延迟较长，因此转身时不会跟着身体瞬间翻面。
  updateScarf(dt, snap = false) {
    const speed = this.state === 'walk' ? this.speedRatio : 0;
    const drop = 0.39 - 0.49 * speed - ASG.math.clamp(this.vy / 530, -0.6, 1);
    this.scarfPhase = (this.scarfPhase + dt * (5 + 4 * speed)) % ASG.math.TAU;
    let x = 0;
    let y = 0;
    for (let i = 0; i < this.scarf.length; i++) {
      const point = this.scarf[i];
      const t = (i + 1) / this.scarf.length;
      const wind = Math.sin(this.scarfPhase - t * 7) * (0.32 + 0.28 * t);
      const angle = drop + wind;
      const target = this.facing > 0 ? angle : Math.PI - angle;
      point.angle = snap ? target : ASG.math.lerp(point.angle, target, Math.min(1, dt * (30 - 21 * t)));
      const dx = -Math.cos(point.angle);
      const dy = Math.sin(point.angle);
      const width = 2.5 - t * 1.1;
      point.x = x += dx * 3.7;
      point.y = y += dy * 3.7;
      point.nx = -dy * width;
      point.ny = dx * width;
    }
  }

  // 支撑期的脚与地面相对静止。跑快时缩短支撑期，避免腿长不足造成滑步。
  stepFoot(u) {
    const half = this.halfStance;
    const y = this.r + 1;
    if (Math.abs(u - 0.5) <= half) return { x: this.stride * (1 - 2 * u), y };
    if (u < 0.5) u += 2;
    const a = Math.PI * (u - 0.5 - half) / (2 - 2 * half);
    return {
      x: -2 * this.stride * half * Math.cos(a) - 1.4 * Math.sin(2 * a),
      y: y - Math.sin(a) * (3 + 4 * this.speedRatio),
    };
  }

  // 先沿坡面摆放脚掌，再反向旋转抵消身体前倾。
  groundFoot(foot) {
    const c = Math.cos(this.leanVis);
    const s = Math.sin(this.leanVis);
    const x = foot.x;
    const y = foot.y + this.slope * x * this.facing;
    foot.x = x * c + y * s;
    foot.y = y * c - x * s;
  }

  computePose() {
    const p = this.prop;
    const speed = this.speedRatio;
    const ground = this.r + 1;
    const walking = this.state === 'walk';
    const swing = !this.win && this.hp > 0 && this.swing?.dir === this.facing ? this.swing : null;
    const weight = swing?.weight || 0;
    const bob = walking ? -Math.abs(Math.cos(this.phase)) * 1.2 * speed
      : (this.state === 'idle' || this.win ? Math.sin(this.time * 2.4) * 0.65 : 0);
    const hipY = this.hipLift + bob + 2.6 * Math.sin(this.landT / 0.12 * Math.PI) + weight * 1.9;

    let f1 = { x: 3.5 + 5 * weight, y: ground };
    let f2 = { x: -3.5 - 4 * weight, y: ground };
    let h1 = { x: 4, y: 6 + hipY };
    let h2 = { x: 0, y: 6 + hipY };
    switch (this.state) {
      case 'walk': {
        const ph = this.phase;
        f1 = this.stepFoot(ph / Math.PI);
        f2 = this.stepFoot((ph + Math.PI) % ASG.math.TAU / Math.PI);
        const sway = -Math.cos(ph) * (5 + 5 * speed);
        h1 = { x: 4 + sway, y: -7 + hipY - sway * 0.3 };
        h2 = { x: 1 - sway, y: -7 + hipY + sway * 0.3 };
        break;
      }
      case 'jump':
      case 'fall': {
        const t = ASG.math.clamp((this.vy + 200) / 520, 0, 1);
        f1 = { x: 3 + t * 7, y: ground - 12 + t * 10 };
        f2 = { x: -11 + t * 4, y: ground - 7 + t * 5 };
        h1 = { x: 12 + t * 2, y: -24 + t * 17 + hipY };
        h2 = { x: -11 + t, y: -3 - t * 12 + hipY };
        break;
      }
      case 'win':
        h1 = { x: 5 + Math.sin(this.time * 6) * 2.5, y: -23 + Math.sin(this.time * 8) * 1.5 + hipY };
        break;
      case 'lost':
        f1.x = 11;
        f2.x = -6;
        h1 = { x: 13, y: 3 };
        h2 = { x: 5, y: 4 };
        break;
    }
    if (this.onGround) {
      this.groundFoot(f1);
      this.groundFoot(f2);
    }

    const neck = { x: 0.5, y: p.neckY + hipY };
    const shoulderF = { x: 2, y: p.shoulderY + hipY };
    const shoulderB = { x: -0.5, y: p.shoulderY + 0.5 + hipY };
    if (!this.win && this.attackT > 0) {
      h1 = { x: 17, y: -11 };
      h2 = { x: 2.5, y: -9 };
    } else if (weight) {
      const a = swing.angle * 0.72 - this.leanVis;
      h1.x = ASG.math.lerp(h1.x, shoulderF.x + 16 * Math.cos(a), weight);
      h1.y = ASG.math.lerp(h1.y, shoulderF.y + 16 * Math.sin(a), weight);
      h2.x = ASG.math.lerp(h2.x, -10, weight);
      h2.y = ASG.math.lerp(h2.y, -4, weight);
    }

    // 局部 +x 为面朝方向，膝盖朝前、手肘向后。
    const { solveIK } = ASG.math;
    return {
      neck, hipY, shoulderF, shoulderB, swing,
      head: { x: 0.5, y: p.neckY - 6.5 + hipY },
      legF: solveIK(0, hipY, p.thigh, p.shin, f1.x, f1.y, -1),
      legB: solveIK(0, hipY, p.thigh, p.shin, f2.x, f2.y, -1),
      armF: solveIK(shoulderF.x, shoulderF.y, p.upperArm, p.foreArm, h1.x, h1.y, 1),
      armB: solveIK(shoulderB.x, shoulderB.y, p.upperArm, p.foreArm, h2.x, h2.y, 1),
    };
  }

  drawScarf(ctx, neck) {
    ctx.save();
    ctx.translate(neck.x, neck.y);
    ctx.rotate(-this.leanVis);
    ctx.scale(this.facing, 1);
    const tail = this.scarf[this.scarf.length - 1];
    const gradient = ctx.createLinearGradient(0, 0, tail.x, tail.y);
    gradient.addColorStop(0, '#ff9d4e');
    gradient.addColorStop(0.43, '#ff5637');
    gradient.addColorStop(1, '#df3045');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const p of this.scarf) ctx.lineTo(p.x + p.nx, p.y + p.ny);
    const notch = this.scarf[this.scarf.length - 2];
    ctx.lineTo(notch.x, notch.y);
    for (let i = this.scarf.length - 1; i >= 0; i--) {
      const p = this.scarf[i];
      ctx.lineTo(p.x - p.nx, p.y - p.ny);
    }
    ctx.fill();
    ctx.strokeStyle = '#ffab59';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const p of this.scarf) ctx.lineTo(p.x + p.nx * 0.75, p.y + p.ny * 0.75);
    ctx.stroke();
    ctx.restore();
  }

  draw(ctx, engine) {
    if (this.shadowDist != null) {
      const strength = 1 - this.shadowDist / 180;
      ctx.save();
      ctx.globalAlpha = strength * 0.35;
      ctx.fillStyle = '#02161f';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + this.r + this.shadowDist + 1, 16 * strength, 2.6, this.slope, 0, ASG.math.TAU);
      ctx.fill();
      ctx.restore();
    }

    const pose = this.computePose();
    const hip = { x: 0, y: pose.hipY };
    const { neck, head } = pose;
    ctx.save();
    const hurt = this.invuln > 0 && this.hp > 0 && !this.win;
    // 无敌期仍能看清主角。减少动态效果时仅用固定的红色轮廓提示。
    if (hurt && !engine?.reducedMotion) ctx.globalAlpha = 0.82 - 0.18 * Math.cos(this.invuln * 16);
    ctx.translate(this.x, this.y);
    // 先镜像再旋转。前倾在局部坐标中计算，左右转身时方向一致。
    ctx.scale(this.facing, 1);
    ctx.rotate(this.leanVis);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const glow = ctx.createRadialGradient(0, -10, 2, 0, -10, 32);
    glow.addColorStop(0, 'rgba(169,239,255,0.18)');
    glow.addColorStop(1, 'rgba(169,239,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-32, -42, 64, 64);
    this.drawScarf(ctx, neck);

    const ink = hurt ? '#932e38' : '#092333';
    const line = '#fff9e8';
    const back = '#afced3';
    const limb = (root, { jx, jy, ex, ey }, color, w) => {
      ctx.beginPath();
      ctx.moveTo(root.x, root.y);
      ctx.lineTo(jx, jy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = ink;
      ctx.lineWidth = w + 1.8;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    };
    limb(pose.shoulderB, pose.armB, back, 3.2);
    limb(hip, pose.legB, back, 3.6);
    limb(hip, pose.legF, line, 3.8);

    ctx.beginPath();
    ctx.moveTo(neck.x, neck.y);
    ctx.lineTo(0, pose.hipY);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = 5;
    ctx.stroke();
    limb(pose.shoulderF, pose.armF, line, 3.4);
    if (pose.swing) pose.swing.drawSword(ctx, pose.armF);

    ctx.beginPath();
    ctx.arc(head.x, head.y, this.prop.headR, 0, ASG.math.TAU);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffdf87';
    ctx.beginPath();
    ctx.arc(head.x + 2.4, head.y - 0.8, 1.5, 0, ASG.math.TAU);
    ctx.fill();

    ctx.strokeStyle = '#ef4631';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-4, neck.y - 0.5);
    ctx.lineTo(4.2, neck.y + 1.4);
    ctx.stroke();
    ctx.strokeStyle = '#ffae60';
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.restore();
  }
};
