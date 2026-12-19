/** 最佳路线只存世界坐标。回放借用主角的姿态计算，不加入实体队列。 */
window.ASG = window.ASG || {};

(() => {
  const RATE = 20;
  const LIMIT = 180;
  const MAX_CHARS = 38000;
  const EPS = 1e-7;
  // 等待写入和浏览器禁止持久化时，仍可在当前页面重试。
  const pending = new Map();

  function layout(world) {
    return [
      world.levelIndex, world.worldW, world.worldH, world.spawn.x, world.spawn.y,
      world.finish.x, world.finish.y,
      ...world.segments.map(s => [s.ax, s.ay, s.bx, s.by, s.kind]),
      ...world.enemies.map(e => [e.x, e.y, e.type]),
      ...world.spirits.map(s => [s.x, s.y, s.color]),
    ].join('|');
  }

  ASG.Ghost = class {
    constructor(game, enabled = true) {
      this.enabled = enabled;
      this.world = game.world;
      this.key = 'stickline.ghost.' + this.world.levelIndex;
      this.layout = layout(this.world);
      this.route = [Math.round(game.player.x), Math.round(game.player.y)];
      this.best = this.load();
    }

    get available() { return !!this.best; }

    valid(run) {
      if (run?.v !== 1 || run.layout !== this.layout) return false;
      const { time, path } = run;
      if (!Number.isFinite(time) || time <= 0 || time > LIMIT + EPS) return false;
      if (!Array.isArray(path) || path.length !== 2 * (Math.ceil(time * RATE - EPS) + 1)) return false;
      const { spawn, finish, worldW, worldH } = this.world;
      if (path[0] !== Math.round(spawn.x) || path[1] !== Math.round(spawn.y)) return false;
      if (Math.abs(path[path.length - 2] - finish.x) > 11) return false;
      for (let i = 0; i < path.length; i += 2) {
        const x = path[i], y = path[i + 1];
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > worldW || y < 0 || y > worldH) return false;
        // 每 50ms 横移至多 16px，纵移至多 45px，给碰撞修正与取整留少量余量。
        if (i && (Math.abs(x - path[i - 2]) > 20 || Math.abs(y - path[i - 1]) > 51)) return false;
      }
      return true;
    }

    read(storage) {
      const text = storage.getItem(this.key);
      if (!text || text.length > MAX_CHARS) return null;
      try {
        const run = JSON.parse(text);
        return this.valid(run) ? run : null;
      } catch { return null; }
    }

    load() {
      let saved;
      try { saved = this.read(window.localStorage); } catch {}
      const recent = pending.get(this.key);
      return this.valid(recent) && (!saved || recent.time < saved.time) ? recent : saved;
    }

    step(game) {
      if (!this.route) return;
      // 开关仅控制显示。演示、超长局和已错过最佳时间的本局不再占用空间。
      if (game.demoInput || game.elapsed > LIMIT + EPS || (this.best && game.elapsed >= this.best.time)) {
        this.route = null;
        return;
      }
      if (game.elapsed * RATE + EPS >= this.route.length / 2) {
        this.route.push(Math.round(game.player.x), Math.round(game.player.y));
      }
    }

    commit(game) {
      if (!this.route || !game.player.win || game.demoInput || game.world !== this.world) return;
      const path = this.route;
      this.route = null;
      const time = game.elapsed;
      // 不足一个采样周期的最后一段仍然精确停在冲线时刻。
      if (path.length === Math.ceil(time * RATE - EPS) * 2) {
        path.push(Math.round(game.player.x), Math.round(game.player.y));
      }
      const run = { v: 1, layout: this.layout, time, path };
      if (!this.valid(run)) return;
      this.best = this.load();
      if (this.best && this.best.time <= time + EPS) return;
      this.best = run;
      pending.set(this.key, run);
      const save = () => {
        try {
          const storage = window.localStorage;
          // 在锁内重读，避免较早打开的标签页用慢成绩覆盖新纪录。
          const current = this.read(storage);
          if (current && current.time <= time + EPS) this.best = current;
          else {
            const text = JSON.stringify(run);
            if (text.length > MAX_CHARS) return;
            storage.setItem(this.key, text);
          }
          if (pending.get(this.key) === run) pending.delete(this.key);
        } catch { /* 读写均可能被浏览器阻止，保留页内纪录。 */ }
      };
      try {
        const locks = window.navigator?.locks;
        if (locks) {
          locks.request(this.key, save).catch(save);
          return;
        }
      } catch { /* 某些 file:// 环境不支持 Web Locks。 */ }
      save();
    }

    draw(ctx, game) {
      if (!this.enabled || !this.best || game.demoInput) return;
      if (game.state !== 'playing' && game.state !== 'paused') return;
      const { time, path } = this.best;
      const elapsed = game.elapsed;
      if (elapsed >= time + 0.55) return;

      const t = Math.min(time, elapsed);
      const index = Math.min(Math.floor(t * RATE), path.length / 2 - 2);
      const i = index * 2;
      const dt = Math.min(1 / RATE, time - index / RATE);
      const k = ASG.math.clamp((t - index / RATE) / dt, 0, 1);
      const x = ASG.math.lerp(path[i], path[i + 2], k);
      const y = ASG.math.lerp(path[i + 1], path[i + 3], k);
      const cam = game.camera;
      if (x < cam.x - 48 || x > cam.x + cam.viewW + 48) return;
      const distance = Math.hypot(x - game.player.x, y - game.player.y);
      const opacity = ASG.math.clamp((distance - 22) / 50, 0, 1) *
        ASG.math.clamp((time + 0.55 - elapsed) / 0.55, 0, 1);
      if (!opacity) return;

      // 最高点纵速也接近零。用前后 0.15 秒的平均高度与当前位置区分跳跃顶点和地面。
      const model = this.model ??= new ASG.Stickman(0, 0);
      model.time = t;
      model.vx = (path[i + 2] - path[i]) / dt;
      model.vy = (path[i + 3] - path[i + 1]) / dt;
      model.facing = Math.sign(model.vx) || model.facing;
      const apex = ((path[i - 5] ?? y) + (path[i + 7] ?? y)) / 2 > y + 11;
      model.onGround = Math.abs(model.vy) < 80 && !apex;
      model.state = !model.onGround ? 'jump' : Math.abs(model.vx) > 30 ? 'walk' : 'idle';
      model.phase = ((model.facing * x * 0.085) % ASG.math.TAU + ASG.math.TAU) % ASG.math.TAU;
      model.leanVis = model.state === 'walk' ? 0.12 : 0;
      model.hipLift = model.state === 'idle' ? -4 : 0;

      ctx.save();
      ctx.translate(x, y);
      drawLabel(ctx, opacity, game, x, y);
      ctx.globalAlpha = opacity * 0.55;
      ctx.scale(model.facing, 1);
      ctx.rotate(model.leanVis);
      drawFigure(ctx, model.computePose(), game.reducedMotion ? 0 : t);
      ctx.restore();
    }
  };

  function drawLabel(ctx, opacity, game, x, y) {
    // 手机横屏下保持字号。跃至屏幕上方时，标记从头顶移至脚下，避开计时器和角色。
    const height = game.canvas.clientHeight || window.innerHeight;
    const scale = height / game.camera.viewH;
    const size = ASG.math.clamp(1 / scale, 1, 1.65);
    const clearance = (y - game.camera.y - 50) * scale - Math.min(100, height * 0.2);
    const offset = clearance < 0 ? 35 : -50;
    const room = Math.hypot(x - game.player.x, y + offset - game.player.y + 10);
    if (room < 18) return;
    ctx.save();
    ctx.translate(0, offset);
    ctx.scale(size, size);
    ctx.globalAlpha = opacity * 0.87 * Math.min(1, Math.abs(clearance) / 10, (room - 18) / 20);
    ctx.fillStyle = '#0a3043';
    ctx.strokeStyle = '#8ae2e8';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(-14, -8);
    ctx.lineTo(14, -8);
    ctx.lineTo(18, 0);
    ctx.lineTo(14, 8);
    ctx.lineTo(-14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle = '#bffbfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('最佳', 0, 0.5);
    ctx.restore();
  }

  function drawFigure(ctx, pose, t) {
    const { head, neck, hipY } = pose;
    const limb = (x, y, ik) => {
      ctx.moveTo(x, y);
      ctx.lineTo(ik.jx, ik.jy);
      ctx.lineTo(ik.ex, ik.ey);
    };
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    limb(0, hipY, pose.legF);
    limb(0, hipY, pose.legB);
    limb(pose.shoulderF.x, pose.shoulderF.y, pose.armF);
    limb(pose.shoulderB.x, pose.shoulderB.y, pose.armB);
    ctx.moveTo(0, hipY);
    ctx.lineTo(neck.x, neck.y);
    ctx.moveTo(head.x + 7, head.y);
    ctx.arc(head.x, head.y, 7, 0, ASG.math.TAU);
    ctx.strokeStyle = '#10516d';
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = '#a9ffff';
    ctx.lineWidth = 3.3;
    ctx.stroke();
    ctx.fillStyle = '#a9ffff';
    ctx.fillRect(head.x + 1, head.y - 2, 2.6, 2.6);
    ctx.strokeStyle = '#46ecff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(4, neck.y + 1);
    ctx.bezierCurveTo(-12, neck.y - 6, -14, neck.y + 9, -29, neck.y + Math.sin(t * 7) * 4);
    ctx.stroke();
  }
})();
