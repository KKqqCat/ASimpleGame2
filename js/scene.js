/* ============================================================
 * scene.js — 场景：全部由线段构成（地形/平台），装饰为独立对象
 *
 * 扩展点：
 *   world.seg(x1,y1,x2,y2)   —— 任意加一条地形线（地面/平台/墙）
 *   world.add({draw(ctx, world)}) —— 任意加装饰
 *   world.addCoin(x, y)      —— 加金币
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Scene = class {
  constructor() {
    this.worldW = 3200;
    this.worldH = 600;
    this.segments = [];
    this.decor = [];
    this.spirits = [];
    this.spawn = { x: 120, y: 0 };
    this.finish = { x: 3050, y: 0 };
    this.time = 0;
  }

  seg(ax, ay, bx, by, kind = 'ground') {
    this.segments.push({ ax, ay, bx, by, kind }); // kind: ground 地面 / platform 浮空平台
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

  /** 圆 vs 所有线段：返回穿透最深的碰撞 {nx, ny, overlap} 或 null */
  collideCircle(cx, cy, r) {
    let best = null;
    for (const s of this.segments) {
      const abx = s.bx - s.ax;
      const aby = s.by - s.ay;
      const len2 = abx * abx + aby * aby;
      let t = len2 > 0 ? ((cx - s.ax) * abx + (cy - s.ay) * aby) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = s.ax + abx * t;
      const py = s.ay + aby * t;
      const dx = cx - px;
      const dy = cy - py;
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

  /**
   * 从 (x, y) 正下方探测最近线段（用于下坡贴地吸附）
   * 返回 { y, dist }（线段上对应点的 y 与距离），或 null
   */
  raycastDown(x, y, maxDist) {
    let best = null;
    for (const s of this.segments) {
      const xmin = Math.min(s.ax, s.bx);
      const xmax = Math.max(s.ax, s.bx);
      if (x < xmin - 0.01 || x > xmax + 0.01) continue;
      const t = s.bx !== s.ax ? (x - s.ax) / (s.bx - s.ax) : 0;
      const sy = s.ay + (s.by - s.ay) * t;
      const dy = sy - y;
      if (dy >= -0.5 && dy <= maxDist && (!best || dy < best.dist)) {
        best = { y: sy, dist: dy };
      }
    }
    return best;
  }

  /** 关卡布局：想改地形就改这里（全线段，一眼看懂） */
  build() {
    const G = 480; // 起点地面高度
    this.spawn = { x: 120, y: G - 14 };
    this.finish = { x: 3050, y: G - 14 };

    // —— 地形：平地 + 缓坡 + 高地 ——
    this.seg(0, G, 520, G);
    this.seg(520, G, 760, 430);     // 上坡
    this.seg(760, 430, 3200, 430);  // 高地

    // —— 浮空平台（都可跳上去）——
    this.seg(1050, 330, 1300, 330, 'platform');
    this.seg(1600, 360, 1800, 360, 'platform');
    this.seg(1950, 300, 2150, 300, 'platform');
    this.seg(2550, 360, 2700, 360, 'platform');

    // —— 装饰（线条画工厂，见文件底部）——
    this.add(ASG.Scene.sun(130, 95));
    this.add(ASG.Scene.cloud(480, 150));
    this.add(ASG.Scene.cloud(1500, 110));
    this.add(ASG.Scene.cloud(2330, 160));
    this.add(ASG.Scene.hill(-60, G, 420, 150));
    this.add(ASG.Scene.hill(1500, 430, 520, 170));
    this.add(ASG.Scene.hill(2600, 430, 600, 200));
    this.add(ASG.Scene.tree(300, G));
    this.add(ASG.Scene.tree(1380, 430));
    this.add(ASG.Scene.tree(1830, 430));
    this.add(ASG.Scene.tree(2300, 430));
    this.add(ASG.Scene.tree(680, 430, 0.8));
    this.add(ASG.Scene.tree(2900, 430, 0.9));
    this.add(ASG.Scene.grassRow(40, 480, G, 40));
    this.add(ASG.Scene.grassRow(820, 1500, 430, 46));
    this.add(ASG.Scene.grassRow(2380, 3200, 430, 54));
    this.add(ASG.Scene.rock(210, G, 1));
    this.add(ASG.Scene.rock(430, G, 1.3));
    this.add(ASG.Scene.rock(900, 430, 1.1));
    this.add(ASG.Scene.rock(1550, 430, 0.9));
    this.add(ASG.Scene.rock(2530, 430, 1.2));
    this.add(ASG.Scene.rock(3000, 430, 1.4));
    this.add(ASG.Scene.flower(150, G));
    this.add(ASG.Scene.flower(365, G, '#7fb2ff'));
    this.add(ASG.Scene.flower(860, 430, '#7fd8a4'));
    this.add(ASG.Scene.flower(1450, 430, '#c79bff'));
    this.add(ASG.Scene.flower(2470, 430, '#7fb2ff'));
    this.add(ASG.Scene.flower(2860, 430, '#ff8a5c'));
    this.add(ASG.Scene.flag(this.finish.x - 8, 430));

    // —— 五色灵气（金木水火土，收集后计入灵气环成分）——
    this.addSpirit(1150, 290, 'gold');
    this.addSpirit(1700, 320, 'gold');
    this.addSpirit(2050, 258, 'water');
    this.addSpirit(880, 388, 'water');
    this.addSpirit(940, 388, 'wood');
    this.addSpirit(1000, 388, 'wood');
    this.addSpirit(2400, 388, 'wood');
    this.addSpirit(2460, 388, 'earth');
    this.addSpirit(2625, 318, 'earth');
    this.addSpirit(2520, 388, 'earth');
    this.addSpirit(2920, 388, 'fire');
    this.addSpirit(2980, 388, 'fire');

    return this;
  }

  draw(ctx) {
    // 地形：先画"土体"（粗暗线，体量感；地面厚、平台薄），再画亮色顶线
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#232d3f';
    for (const s of this.segments) {
      ctx.lineWidth = s.kind === 'platform' ? 7 : 11;
      ctx.beginPath();
      ctx.moveTo(s.ax, s.ay);
      ctx.lineTo(s.bx, s.by);
      ctx.stroke();
    }
    ctx.strokeStyle = '#7e8b9c';
    ctx.lineWidth = 3;
    for (const s of this.segments) {
      ctx.beginPath();
      ctx.moveTo(s.ax, s.ay);
      ctx.lineTo(s.bx, s.by);
      ctx.stroke();
    }
    // 浮空平台支柱（两端小竖线，增加支撑感）
    ctx.strokeStyle = '#4a5668';
    ctx.lineWidth = 2.5;
    for (const s of this.segments) {
      if (s.kind === 'platform') {
        ctx.beginPath();
        ctx.moveTo(s.ax + 7, s.ay);
        ctx.lineTo(s.ax + 7, s.ay + 15);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s.bx - 7, s.by);
        ctx.lineTo(s.bx - 7, s.by + 15);
        ctx.stroke();
      }
    }
    // 装饰
    for (const d of this.decor) {
      if (d.draw) d.draw(ctx, this);
    }
  }

  // ---------- 装饰工厂（每个都是独立线条画，方便增删） ----------

  static sun(x, y) {
    return {
      draw(ctx) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = '#ffcf4d';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * 32, y + Math.sin(a) * 32);
          ctx.lineTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40);
          ctx.stroke();
        }
        ctx.restore();
      },
    };
  }

  static cloud(x, y) {
    return {
      draw(ctx) {
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = '#5c6b84';
        ctx.lineWidth = 2.5;
        const cs = [[x, y, 15], [x + 16, y - 4, 11], [x - 16, y + 2, 10], [x + 2, y - 7, 13]];
        for (const [cx, cy, cr] of cs) {
          ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      },
    };
  }

  static hill(x, baseY, w, h) {
    return {
      draw(ctx) {
        ctx.strokeStyle = '#2b3342';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.quadraticCurveTo(x + w / 2, baseY - h, x + w, baseY);
        ctx.stroke();
      },
    };
  }

  static tree(x, baseY, s = 1) {
    return {
      draw(ctx) {
        ctx.save();
        ctx.translate(x, baseY);
        ctx.scale(s, s);
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7a5b3a';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -46); ctx.stroke();
        ctx.strokeStyle = '#4c7a52';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(76,122,82,0.16)';
        const blobs = [[0, -60, 17], [-12, -49, 12], [13, -49, 12]];
        for (const [bx, by, br] of blobs) {
          ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      },
    };
  }

  static rock(x, y, s = 1) {
    return {
      draw(ctx) {
        ctx.save();
        ctx.strokeStyle = '#5d6b7d';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.moveTo(x - 10 * s, y);
        ctx.lineTo(x - 4 * s, y - 7 * s);
        ctx.lineTo(x + 3 * s, y - 9 * s);
        ctx.lineTo(x + 9 * s, y - 3 * s);
        ctx.lineTo(x + 12 * s, y);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      },
    };
  }

  static flower(x, y, color = '#ff8a5c') {
    return {
      draw(ctx) {
        ctx.save();
        ctx.strokeStyle = '#5d6b7d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - 8);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y - 10, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      },
    };
  }

  static grassRow(x0, x1, y, step) {
    return {
      draw(ctx) {
        ctx.save();
        ctx.strokeStyle = '#5d6b7d';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.55;
        for (let x = x0; x <= x1; x += step) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y - 7); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 7, y - 5); ctx.stroke();
        }
        ctx.restore();
      },
    };
  }

  static flag(x, baseY) {
    return {
      draw(ctx, world) {
        const t = world.time;
        ctx.strokeStyle = '#9aa7b8';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, baseY); ctx.lineTo(x, baseY - 72); ctx.stroke();
        const wv = Math.sin(t * 4) * 3;
        ctx.fillStyle = 'rgba(255,207,77,0.9)';
        ctx.beginPath();
        ctx.moveTo(x, baseY - 72);
        ctx.lineTo(x + 34, baseY - 66 + wv);
        ctx.lineTo(x + 30, baseY - 50 + wv);
        ctx.lineTo(x, baseY - 56);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffcf4d';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#ffcf4d';
        ctx.font = '11px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('GOAL', x - 22, baseY - 80);
      },
    };
  }
};

/**
 * 实体示例：五色灵气（五行：金木水火土）
 * 每种属性一种灵气，收集后计入火柴人的灵气成分；
 * 最简单的实体 = update(dt, engine) + draw(ctx)。
 */
ASG.Spirit = class {
  static colors = {
    gold:  '#ffcf4d', // 金
    wood:  '#7fd8a4', // 木（青绿）
    water: '#7fb2ff', // 水（蓝）
    fire:  '#ff8a5c', // 火（赤）
    earth: '#d0a05a', // 土（土黄）
  };
  static names = { gold: '金', wood: '木', water: '水', fire: '火', earth: '土' };
  static order = ['gold', 'wood', 'water', 'fire', 'earth'];

  constructor(x, y, color = 'gold') {
    this.x = x;
    this.y = y;
    this.r = 9;
    this.color = ASG.Spirit.colors[color] ? color : 'gold';
    this.taken = false;
    this.time = Math.random() * 10;
  }

  update(dt, engine) {
    this.time += dt;
    if (this.taken) return;
    const p = engine.player;
    if (p && !p.win && Math.hypot(p.x - this.x, p.y - this.y) < p.r + this.r + 2) {
      this.taken = true;
      engine.collectSpirit(this);
    }
  }

  draw(ctx) {
    if (this.taken) return;
    const bob = Math.sin(this.time * 3 + this.x * 0.05) * 3;
    const y = this.y + bob;
    const c = ASG.Spirit.colors[this.color];
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = c;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(this.x, y, this.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(this.x, y, 4.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(this.x, y, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
};
