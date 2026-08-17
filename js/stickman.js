/* ============================================================
 * stickman.js — 主角：四肢可动的火柴人
 *
 * 动画 = 程序化姿态（脚/手的目标点）+ 双骨骼 IK（膝盖/肘弯向）
 * 状态：idle | walk | jump | fall | win
 *
 * 扩展点：想加新动作（比如滑铲、挥拳）→ 在 computePose 的
 * switch 里加一个 case，定义手脚目标点即可。
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Stickman = class {
  constructor(x, y) {
    this.x = x;              // 髋部位置 = 物理圆圆心
    this.y = y;
    this.r = 14;             // 物理碰撞半径
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;         // 1 右 / -1 左
    this.state = 'idle';
    this.phase = 0;          // 行走相位（驱动摆臂摆腿）
    this.time = 0;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.win = false;
    this.onEvent = null;     // 事件出口：jump / land / step / win
    this._stepT = 0;
    this.leanVis = 0;        // 前倾角的平滑值（视觉过渡用）
    this.hipLift = 0;        // 站立时髋部抬升量（腿伸直站直，平滑过渡）
    this.attackT = 0;        // 攻击动画计时（>0 时双手呈推掌姿态）
    this.invuln = 0;         // 受击无敌帧（>0 时免伤且闪烁）
    this.maxHp = 100;        // 最大血量
    this.hp = 100;           // 当前血量（受击 -25，归零死亡重置关卡）

    // 身体比例（像素）：腿长与髋-脚距（≈16px）匹配 → 站立时膝盖自然微屈
    this.prop = {
      headR: 7,
      neckY: -16,
      shoulderY: -13,
      thigh: 9.5,
      shin: 9.5,
      upperArm: 9,
      foreArm: 8,
    };

    // 手感参数（扩展点：调数值即可改手感）
    this.physics = {
      maxSpeed: 260,
      accel: 2400,
      airAccel: 1500,
      friction: 2200,
      gravity: 1500,
      jumpV: 620,
      jumpCut: 240,
      maxFall: 900,
      coyoteTime: 0.1,
      jumpBuffer: 0.12,
    };
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.state = 'idle';
    this.phase = 0;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.win = false;
    this._stepT = 0;
    this.leanVis = 0;
    this.hipLift = 0;
    this.attackT = 0;
    this.invuln = 0;
    this.hp = this.maxHp;
  }

  emit(type, data) {
    if (this.onEvent) this.onEvent(type, data);
  }

  update(dt, engine) {
    const input = engine.input;
    const P = this.physics;
    this.time += dt;

    if (this.win) return; // 通关后只播放胜利动画

    // 攻击技能（J）：边沿触发 → 抛事件给引擎（消耗灵气/生成光波在 main 接线）
    if (input.pressed('attack')) {
      this.attackT = 0.3;
      this.emit('attack');
    }
    this.attackT = Math.max(0, this.attackT - dt);
    this.invuln = Math.max(0, this.invuln - dt);

    // 施法定身：释放技能期间不能走动/转向（水平输入失效，靠摩擦减速），也不能起跳
    const casting = this.attackT > 0;
    const axis = casting ? 0
      : (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);

    // ---- 水平移动（地面加速度 > 空中加速度）----
    if (axis !== 0) {
      const a = (this.onGround ? P.accel : P.airAccel) * dt;
      this.vx = Math.max(-P.maxSpeed, Math.min(P.maxSpeed, this.vx + axis * a));
      this.facing = axis;
    } else {
      const f = (this.onGround ? P.friction : 500) * dt;
      if (Math.abs(this.vx) <= f) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * f;
    }

    // ---- 跳跃（土狼时间 + 输入缓冲，手感关键）----
    if (input.pressed('jump') && !casting) this.jumpBuf = P.jumpBuffer;
    if (this.onGround) this.coyote = P.coyoteTime;
    else this.coyote = Math.max(0, this.coyote - dt);
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);

    // ---- 重力 ----
    this.vy = Math.min(P.maxFall, this.vy + P.gravity * dt);

    // ---- 积分 + 碰撞（先 X 后 Y，圆 vs 线段）----
    const wasGround = this.onGround;
    this.onGround = false;

    this.x += this.vx * dt;
    let hit = engine.world.collideCircle(this.x, this.y, this.r);
    if (hit) {
      this.x += hit.nx * hit.overlap;
      if (Math.abs(hit.nx) > 0.6) this.vx = 0; // 撞墙
    }

    this.y += this.vy * dt;
    hit = engine.world.collideCircle(this.x, this.y, this.r);
    if (hit) {
      this.y += hit.ny * hit.overlap;
      if (hit.ny < -0.5 && this.vy > 0) {
        // 落地
        this.onGround = true;
        const impact = this.vy;
        this.vy = 0;
        if (impact > 340) this.emit('land', { impact });
      } else if (hit.ny > 0.5 && this.vy < 0) {
        this.vy = 0; // 顶头
      } else if (Math.abs(hit.nx) > 0.6) {
        this.vx = 0;
      }
    }

    // ---- 下坡吸附：坡面下降快于重力时圆会短暂悬空， ----
    // 用脚下探测保持贴地，避免 onGround 反复丢失导致姿态在 walk/fall 间抽搐
    if (!this.onGround && this.vy >= 0) {
      const down = engine.world.raycastDown(this.x, this.y + this.r, 4);
      if (down) {
        this.y = down.y - this.r;
        this.onGround = true;
        this.vy = 0;
      }
    }

    // ---- 起跳 ----
    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.vy = -P.jumpV;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuf = 0;
      this.emit('jump');
    }
    // 松键削高：按得越短跳得越矮
    if (!input.isDown('jump') && this.vy < -P.jumpCut) this.vy = -P.jumpCut;

    // ---- 动画状态机 ----
    if (!this.onGround) {
      this.state = this.vy < -40 ? 'jump' : 'fall';
    } else {
      this.state = Math.abs(this.vx) > 30 ? 'walk' : 'idle';
      if (this.state === 'walk') {
        const ratio = Math.min(1, Math.abs(this.vx) / P.maxSpeed);
        const stride = 8 + 11 * ratio; // 与 computePose 的半步幅保持一致
        // 相位与位移挂钩：每迈一步（相位 π）髋前进 2*stride → 脚锁定，视觉上不滑步
        this.phase += (Math.abs(this.vx) * dt * Math.PI) / (2 * stride);
        // 快跑时扬尘
        this._stepT -= dt;
        if (ratio > 0.7 && this._stepT <= 0) {
          this._stepT = 0.22;
          this.emit('step');
        }
      }
    }

    // 前倾角平滑：跑动前倾、停止回正，避免姿态突变
    const leanTarget = this.state === 'walk'
      ? 0.12 * Math.min(1, Math.abs(this.vx) / P.maxSpeed)
      : 0;
    this.leanVis += (leanTarget - this.leanVis) * Math.min(1, dt * 12);

    // 髋抬升平滑：站立时髋部上移 4px → 髋-脚距 ≈ 腿长 → 腿伸直站直（不再半蹲）
    const liftTarget = (this.state === 'idle' || this.state === 'win') ? -4 : 0;
    this.hipLift += (liftTarget - this.hipLift) * Math.min(1, dt * 10);

    // 安全网：掉出世界则回到出生点
    if (this.y > engine.world.worldH + 120) {
      this.x = engine.world.spawn.x;
      this.y = engine.world.spawn.y;
      this.vx = 0;
      this.vy = 0;
    }
  }

  /**
   * 计算当前姿态：返回躯干、头与四肢的关节位置（局部坐标，+x = 面朝方向）
   * 动画本质 = 给手和脚定目标点，IK 解出肘/膝。
   */
  computePose() {
    const p = this.prop;
    const ratio = Math.min(1, Math.abs(this.vx) / this.physics.maxSpeed);
    const groundOff = this.r + 1; // 站立时脚底的局部 y

    // 呼吸/步态起伏：idle 微微呼吸；walk 时髋随步态上下（迈步中间最高）
    let bob = 0;
    if (this.state === 'idle' || this.state === 'win') bob = Math.sin(this.time * 2.4) * 0.7;
    else if (this.state === 'walk') bob = -Math.abs(Math.sin(this.phase)) * 1.6 * ratio;

    // 髋部最终高度 = 站立抬升（平滑）+ 呼吸/步态起伏；
    // 手目标 y 需跟随髋（否则手臂会被 IK 拉弯），脚目标固定贴地（髋抬高后腿自然伸直）
    const hipY = this.hipLift + bob;

    // 默认姿态：挺拔站立（脚距与肩同宽、腿伸直、手臂自然下垂在体侧）
    let f1 = { x: 3.5, y: groundOff };
    let f2 = { x: -3.5, y: groundOff };
    let h1 = { x: 4, y: 6 + hipY };
    let h2 = { x: 0, y: 6 + hipY };

    switch (this.state) {
      case 'walk': {
        // 参数化步态（脚锁定）：支撑期脚相对地面静止（不滑步），
        // 摆动期从身后抬脚摆到身前；步幅/抬腿/摆臂随速度增强
        const stride = 8 + 11 * ratio;  // 半步幅（与 update 的相位推进保持一致）
        const lift = 2.5 + 3 * ratio;   // 抬腿高度
        const swing = 4 + 4 * ratio;    // 摆臂幅度
        const ph = this.phase;
        const step = (u) => {
          if (u < 1) return { x: stride * (1 - 2 * u), y: groundOff }; // 支撑：脚随髋后退（锁定）
          const v = u - 1;                                             // 摆动 0..1
          return { x: stride * (2 * v - 1), y: groundOff - Math.sin(v * Math.PI) * lift };
        };
        const u1 = (ph % ASG.math.TAU) / Math.PI;
        const u2 = ((ph + Math.PI) % ASG.math.TAU) / Math.PI;
        f1 = step(u1);
        f2 = step(u2);
        // 摆臂：前手与后腿同相（对侧同步），屈臂在腰腹高度前后摆
        h1 = { x: 5 + Math.sin(ph) * swing, y: -8 + hipY };
        h2 = { x: 1 - Math.sin(ph) * swing * 0.9, y: -8 + hipY };
        break;
      }
      case 'jump':
        // 收腿、双手上扬
        f1 = { x: 4, y: groundOff - 10 };
        f2 = { x: -5, y: groundOff - 3 };
        h1 = { x: 7, y: -21 + hipY };
        h2 = { x: -1, y: -20 + hipY };
        break;
      case 'fall':
        // 双腿张开缓冲，手臂张开保持平衡
        f1 = { x: 6, y: groundOff - 1 };
        f2 = { x: -6, y: groundOff - 1 };
        h1 = { x: 8, y: -15 + hipY };
        h2 = { x: -4, y: -14 + hipY };
        break;
      case 'win':
        // 原地站定，一只手举起来挥舞，另一只自然垂落
        f1 = { x: 3.5, y: groundOff };
        f2 = { x: -3.5, y: groundOff };
        h1 = { x: 5 + Math.sin(this.time * 6) * 2.5, y: -23 + Math.sin(this.time * 8) * 1.5 + hipY };
        h2 = { x: 0, y: 6 + hipY };
        break;
    }

    // 攻击推掌：短暂覆盖手目标（前手前伸、后手收于胸前）
    if (this.attackT > 0) {
      h1 = { x: 15, y: -9 };
      h2 = { x: 0.5, y: -8 };
    }

    // 肩/颈/头：整体跟随髋部高度（脚目标固定在地面，IK 自动伸缩腿）
    const neck = { x: 0.5, y: p.neckY + hipY };
    const shoulderF = { x: 2, y: p.shoulderY + hipY };
    const shoulderB = { x: -0.5, y: p.shoulderY + 0.5 + hipY };

    // 注意：canvas 的 y 轴向下，bend 符号与几何直觉相反——
    // bend=-1 使关节向目标的前侧（局部 +x）偏移 → 膝盖向前；
    // bend=+1 使关节向目标的后侧偏移 → 肘向后。
    const legF = ASG.math.solveIK(0, hipY, p.thigh, p.shin, f1.x, f1.y, -1);   // 膝向前
    const legB = ASG.math.solveIK(0, hipY, p.thigh, p.shin, f2.x, f2.y, -1);
    const armF = ASG.math.solveIK(shoulderF.x, shoulderF.y, p.upperArm, p.foreArm, h1.x, h1.y, 1); // 肘向后
    const armB = ASG.math.solveIK(shoulderB.x, shoulderB.y, p.upperArm, p.foreArm, h2.x, h2.y, 1);

    return {
      neck,
      hipY,
      head: { x: 0.5, y: p.neckY - 6.5 + hipY },
      shoulderF, shoulderB,
      legF, legB, armF, armB,
    };
  }

  draw(ctx) {
    const p = this.prop;

    // 地面影子
    const air = !this.onGround;
    ctx.save();
    ctx.globalAlpha = air ? 0.1 : 0.22;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + this.r + 2, air ? 11 : 24, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 跑动时身体前倾。canvas 变换是"后调用先作用"：
    // 必须先 scale 再 rotate（矩阵 S·R）→ 旋转发生在作者空间（+x = 面朝方向），
    // 镜像后自然表现为朝移动方向前倾；顺序反了（R·S）时旋转在屏幕空间，
    // 向左跑就会错误地向右倾。
    const lean = this.leanVis;
    const pose = this.computePose();

    ctx.save();
    // 受击无敌：闪烁
    if (this.invuln > 0 && Math.sin(this.time * 30) > 0) ctx.globalAlpha = 0.4;
    ctx.translate(this.x, this.y);
    ctx.scale(this.facing, 1);
    ctx.rotate(lean);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawLimb = (root, ik, color, w) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(root.x, root.y);
      ctx.lineTo(ik.jx, ik.jy);
      ctx.lineTo(ik.ex, ik.ey);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(ik.jx, ik.jy, w * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ik.ex, ik.ey, w * 0.42, 0, Math.PI * 2); ctx.fill();
    };

    const hip = { x: 0, y: pose.hipY };

    // 后层：后臂、后腿（暗一点，有层次感）
    drawLimb(pose.shoulderB, pose.armB, '#b3a68e', 3.2);
    drawLimb(hip, pose.legB, '#b3a68e', 3.6);

    // 躯干
    ctx.strokeStyle = '#f2e9d8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(pose.neck.x, pose.neck.y);
    ctx.lineTo(0, pose.hipY);
    ctx.stroke();

    // 头
    ctx.strokeStyle = '#f2e9d8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pose.head.x, pose.head.y, p.headR, 0, Math.PI * 2);
    ctx.stroke();

    // 眼睛（朝面朝方向看，一点即可，不画表情）
    ctx.fillStyle = '#ffcf4d';
    ctx.beginPath();
    ctx.arc(pose.head.x + 2.4, pose.head.y - 0.8, 1.4, 0, Math.PI * 2);
    ctx.fill();

    // 前层：前腿、前臂
    drawLimb(hip, pose.legF, '#f2e9d8', 3.8);
    drawLimb(pose.shoulderF, pose.armF, '#f2e9d8', 3.4);

    ctx.restore();
  }
};
