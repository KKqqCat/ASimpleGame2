/* 场景负责将关卡数据实例化，并提供碰撞查询。场景绘制见 scenery.js。 */
window.ASG = window.ASG || {};

ASG.Scene = class {
  constructor() {
    this.worldW = 0;
    this.worldH = 600;
    this.segments = [];
    this.decor = [];
    this.spirits = [];
    this.enemies = [];
    this.time = 0;
  }

  build(levelIndex = 0) {
    const level = ASG.Levels[levelIndex];
    if (!level || !Number.isInteger(levelIndex)) throw new RangeError('无效关卡 ' + levelIndex);
    this.levelIndex = levelIndex;
    this.name = level.name;
    this.time = 0;
    this.segments = [];
    this.decor = [];
    this.spirits = [];

    const points = level.ground;
    this.worldW = points[points.length - 1][0];
    for (let i = 1; i < points.length; i++) {
      this.seg(...points[i - 1], ...points[i]);
    }
    for (const [left, right, y] of level.platforms) this.seg(left, y, right, y, 'platform');
    const floorY = (x, kind = 'ground') => this.raycastDown(x, 0, this.worldH, kind).y;
    this.spawn = { x: level.spawnX, y: floorY(level.spawnX) - ASG.Stickman.radius };
    this.finish = { x: level.finishX, y: floorY(level.finishX) };
    this.enemies = level.enemies.map(([x, type, kind]) => ({
      x, y: floorY(x, kind) - ASG.Zombie.radius(type), type,
    }));
    for (const [x, y, color] of level.spirits) this.addSpirit(x, y, color);
    return this;
  }

  seg(ax, ay, bx, by, kind = 'ground') {
    this.segments.push({ ax, ay, bx, by, kind });
    return this;
  }

  add(obj) {
    this.decor.push(obj);
    return this;
  }

  addSpirit(x, y, color) {
    const s = new ASG.Spirit(x, y, color);
    this.spirits.push(s);
    return s;
  }

  /**
   * 查询圆与地形最深的接触点。水平移动只检测实地；
   * 竖直移动传入上一步的脚底高度，向下穿过浮台上表面才会着地。
   */
  collideCircle(cx, cy, r, prevBottom) {
    let best = null;
    for (const s of this.segments) {
      if (cx + r < Math.min(s.ax, s.bx) || cx - r > Math.max(s.ax, s.bx)) continue;
      if (s.kind === 'platform') {
        const feet = cy + r;
        if (prevBottom === undefined || prevBottom > s.ay + 0.5 || feet < prevBottom ||
            feet < s.ay || cx < s.ax || cx > s.bx) continue;
        const overlap = feet - s.ay;
        if (!best || overlap > best.overlap) best = { nx: 0, ny: -1, overlap, seg: s };
        continue;
      }
      const abx = s.bx - s.ax;
      const aby = s.by - s.ay;
      const len2 = abx * abx + aby * aby;
      const t = len2 > 0 ? ASG.math.clamp(((cx - s.ax) * abx + (cy - s.ay) * aby) / len2, 0, 1) : 0;
      const dx = cx - (s.ax + abx * t);
      const dy = cy - (s.ay + aby * t);
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-6 ? dx / d : 0;
      const ny = d > 1e-6 ? dy / d : -1;
      const overlap = r - d;
      if (!best || overlap > best.overlap) best = { nx, ny, overlap, seg: s };
    }
    return best;
  }

  /** 从 (x, y) 向下探测最近线段，半像素容差用于坡面吸附。 */
  raycastDown(x, y, maxDist, kind) {
    let best = null;
    for (const s of this.segments) {
      if (kind && s.kind !== kind) continue;
      if (x < Math.min(s.ax, s.bx) - 0.01 || x > Math.max(s.ax, s.bx) + 0.01) continue;
      const t = s.bx !== s.ax ? (x - s.ax) / (s.bx - s.ax) : 0;
      const sy = s.ay + (s.by - s.ay) * t;
      const dy = sy - y;
      if (dy >= -0.5 && dy <= maxDist && (!best || dy < best.dist)) {
        best = { y: sy, dist: dy, seg: s };
      }
    }
    return best;
  }

  draw(ctx, camera) {
    ASG.Scenery.draw(ctx, this, camera);
    for (const d of this.decor) if (d.draw) d.draw(ctx, this);
  }
};

ASG.Spirit = class {
  static colors = {
    gold: '#ffcf4d', wood: '#7fd8a4', water: '#7fb2ff', fire: '#ff8a5c', earth: '#d0a05a',
  };
  static names = { gold: '金', wood: '木', water: '水', fire: '火', earth: '土' };
  static order = ['gold', 'wood', 'water', 'fire', 'earth'];

  constructor(x, y, color = 'gold') {
    this.x = x;
    this.y = y;
    this.r = 9;
    this.color = ASG.Spirit.colors[color] ? color : 'gold';
    this.taken = false;
  }

  update(dt, engine) {
    const p = engine.player;
    if (this.taken || !p || p.win) return;
    // 以固定中心判定，浮动仅用于绘制，避免在同一路线偶尔漏捡。
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const reach = p.r + this.r + 3;
    if (dx * dx + dy * dy < reach * reach) {
      this.taken = true;
      engine.collectSpirit(this);
    }
  }

  /** 图纹和颜色同时标识五行，原点在图纹中心。 */
  static drawGlyph(ctx, color, radius) {
    ctx.save();
    ctx.scale(radius / 8, radius / 8);
    ctx.fillStyle = ASG.Spirit.colors[color];
    ctx.beginPath();
    switch (color) {
      case 'gold':
        ctx.moveTo(0, -8); ctx.lineTo(6, 0); ctx.lineTo(0, 8); ctx.lineTo(-6, 0);
        ctx.moveTo(0, -3); ctx.lineTo(-2, 0); ctx.lineTo(0, 3); ctx.lineTo(2, 0);
        break;
      case 'wood':
        ctx.moveTo(-5, 6);
        ctx.quadraticCurveTo(-10, -4, 6, -7);
        ctx.quadraticCurveTo(7, 5, -3, 6);
        ctx.lineTo(3, -3);
        break;
      case 'water':
        ctx.moveTo(0, -8); ctx.bezierCurveTo(1, -5, 6, -1, 6, 2);
        ctx.arc(0, 2, 6, 0, Math.PI);
        ctx.quadraticCurveTo(-6, -1, 0, -8);
        break;
      case 'fire':
        ctx.moveTo(-2, 7);
        ctx.quadraticCurveTo(-9, 4, -5, -4);
        ctx.quadraticCurveTo(-5, -1, -3, -1);
        ctx.quadraticCurveTo(1, -5, -1, -8);
        ctx.bezierCurveTo(6, -5, 9, 5, 2, 7);
        ctx.quadraticCurveTo(3, 3, 0, 1);
        ctx.quadraticCurveTo(-3, 4, -2, 7);
        break;
      case 'earth':
        ctx.moveTo(-8, 5); ctx.lineTo(-2, -7); ctx.lineTo(1, 0);
        ctx.lineTo(4, -4); ctx.lineTo(8, 5);
        break;
    }
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();
  }

  draw(ctx, engine) {
    if (this.taken) return;
    const cam = engine?.camera;
    if (cam && (this.x < cam.x - 32 || this.x > cam.x + cam.viewW + 32)) return;
    const time = engine?.reducedMotion ? 0 : engine?.time || 0;
    const phase = time * 2.8 + this.x * 0.05;
    const c = ASG.Spirit.colors[this.color];
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(phase) * 2.5);

    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 28);
    glow.addColorStop(0, c + '88');
    glow.addColorStop(1, c + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(-28, -28, 56, 56);
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, ASG.math.TAU);
    ctx.fillStyle = '#0a1e2e';
    ctx.fill();
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ASG.Spirit.drawGlyph(ctx, this.color, 7.2);

    // 两段游动的弧光，后随一点流萤。
    ctx.rotate(phase * 0.46);
    ctx.lineWidth = 0.85;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 13.5, -0.8, 0.55);
      ctx.stroke();
      ctx.fillStyle = '#fffceb';
      ctx.fillRect(10.4, 5.8, 2.5, 2.5);
      ctx.rotate(Math.PI);
    }
    ctx.restore();
  }
};
