/* 远景的两张视差画卷按分辨率缓存。天光、山峦、建筑都由路径绘成；
 * 粒子、飞鸟、水光留在实时层。坐标均为逻辑像素。 */
window.ASG = window.ASG || {};

(() => {
  const TAU = Math.PI * 2;
  const SKY_RATE = 0.035;
  const SHORE_RATE = 0.225;

  // 局部种子，重绘、重开与切换画幅时不影响战斗随机数。
  function random(seed) {
    let n = seed >>> 0;
    return () => {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      return n / 4294967296;
    };
  }

  function gradient(ctx, y0, y1, ...colors) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }

  function circle(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function glow(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function shape(ctx, fill, ...points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function resolution(ctx) {
    return ctx.getTransform?.()?.a || 1;
  }

  // 全程复用三张画布。切换关卡或转屏时重置尺寸，释放旧像素缓冲。
  class Layer {
    paint(width, height, scale, draw) {
      // 优先采用实际像素比，超大画面限制单层至约 32 MB。
      this.ratio = Math.min(scale, 12288 / width, Math.sqrt(8e6 / (width * height)));
      this.resample = this.ratio < scale;
      this.surface ||= typeof document !== 'undefined' && document.createElement?.('canvas');
      if (this.surface) {
        this.surface.width = Math.ceil(width * this.ratio);
        this.surface.height = Math.ceil(height * this.ratio);
      }
      const g = this.surface && this.surface.getContext('2d');
      this.direct = g ? null : draw;
      if (g) {
        g.scale(this.ratio, this.ratio);
        draw(g);
      }
    }

    draw(ctx, x, y) {
      if (this.direct) {
        // 无 DOM 的测试也用同一套路径直接绘制。
        ctx.save();
        ctx.translate(x, y);
        this.direct(ctx);
        ctx.restore();
        return;
      }
      // 原尺寸直接拷贝，避开每帧对整张画卷的双线性插值。
      const { surface, ratio } = this;
      const previous = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = this.resample;
      ctx.drawImage(surface, x, y, surface.width / ratio, surface.height / ratio);
      ctx.imageSmoothingEnabled = previous;
    }
  }

  // 与近景共用画笔与缓存。glow 接收 #rrggbb[aa]，避免每帧解析颜色。
  ASG.Landscape = { random, gradient, circle, glow, shape, resolution, Layer };

  const palettes = [
    {
      sky: ['#061526', '#102f4a', '#236178', '#58a5a8', '#9fc6ad'],
      halo: '#67f2ef', disk: '#fff7d8', wisp: '#b0f0e9',
      ridge: '#316075', ridge2: '#1c435b', cliff: '#122e43', mist: '#78b8ba',
      roof: '#102637', trim: '#446a76', lantern: '#ffb85e',
      river: '#275563', deep: '#0b1f31', spark: '#fae69c',
    }, {
      sky: ['#252044', '#5c3f67', '#b86168', '#fb956a', '#ffcf96'],
      halo: '#ffb353', disk: '#fff4b6', wisp: '#ffe8ad',
      ridge: '#a15c72', ridge2: '#673955', cliff: '#382b48', mist: '#f39880',
      roof: '#362039', trim: '#ae6462', lantern: '#ffd36f',
      river: '#ab6061', deep: '#251d38', spark: '#ffd47f',
    }, {
      sky: ['#120f27', '#351b3f', '#76314a', '#cb4d44', '#fa9c60'],
      halo: '#ff6829', disk: '#ffca79', wisp: '#ffb77f',
      ridge: '#83374a', ridge2: '#51203e', cliff: '#311b35', mist: '#d6594c',
      roof: '#29142f', trim: '#824052', lantern: '#ff8048',
      river: '#653048', deep: '#170f22', spark: '#ff8750',
    },
  ];

  function disk(ctx, p, x, y, r, level) {
    const rnd = random(21);
    const halo = ctx.createRadialGradient(x, y, r, x, y, r * 4.3);
    halo.addColorStop(0, (level === 0 ? p.wisp : p.disk) + '95');
    halo.addColorStop(0.06, p.halo + '70');
    halo.addColorStop(0.29, p.halo + '3a');
    halo.addColorStop(1, p.halo + '00');
    circle(ctx, x, y, r * 4.3, halo);
    const lower = level === 0 ? '#b6f5e2' : p.halo;
    circle(ctx, x, y, r, gradient(ctx, y - r, y + r, '#fffde4', p.disk, lower));
    if (level === 0) {
      // 月海：套用圆形剪裁，浅色水洗斑驳。
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 18; i++) {
        const angle = rnd() * TAU;
        const d = r * (0.38 + 0.7 * rnd());
        const cx = x + Math.sin(angle) * d;
        const cy = y + Math.cos(angle) * d;
        const size = r * (0.16 + 0.27 * rnd());
        ctx.beginPath();
        for (let j = 0; j < 32; j++) {
          const a = j / 32 * TAU;
          const len = (0.36 + rnd() * 0.64) * size;
          ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.8);
        }
        ctx.fillStyle = i % 3 ? '#4ca7b80c' : '#ffffff26';
        ctx.fill();
      }
      ctx.restore();
    } else if (level === 2) {
      circle(ctx, x, y - r * 0.02, r * 0.96, gradient(ctx, y - r, y + r, '#1e132c', '#471933'));
      glow(ctx, x - r * 0.51, y + r * 0.82, r * 0.42, '#ffd17dde');
      for (let i = 0; i < 50; i++) {
        const a = rnd() * TAU;
        const d = r * (1.05 + rnd() * 0.5);
        circle(ctx, x + Math.sin(a) * d, y + Math.cos(a) * d, rnd() * 1.2, '#ffc27899');
      }
    }
  }

  // 细长、渐隐的卷云，脊线上叠一层月光。
  function cloud(ctx, x, y, w, h, color, rnd) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const tint = ctx.createLinearGradient(-0.5, 0, 0.5, 0);
    tint.addColorStop(0, color + '00');
    tint.addColorStop(0.42, color + '36');
    tint.addColorStop(0.86, color + '18');
    tint.addColorStop(1, color + '00');
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(-0.5, 0);
    for (let i = 0; i < 8; i++) {
      const a = -0.5 + i / 8;
      const b = Math.sin(i * Math.PI / 8);
      ctx.quadraticCurveTo(a + 0.04, -rnd() * b, a + 0.125, -rnd() * b * 0.48);
    }
    ctx.quadraticCurveTo(0, 0.15, -0.5, 0);
    ctx.fill();
    ctx.fillRect(-0.65, 0.12, 1, 0.05);
    ctx.fillRect(-0.25, 0.21, 0.82, 0.03);
    ctx.restore();
  }

  function pine(ctx, x, y, h, color, rnd) {
    const dx = (rnd() - 0.5) * h * 0.16;
    const width = (0.085 + rnd() * 0.14) * h;
    ctx.beginPath();
    ctx.moveTo(x + dx, y - h);
    for (const side of [1, -1]) {
      for (let i = 1; i <= 5; i++) {
        const t = side === 1 ? i : 6 - i;
        const ax = x + dx * (1 - t / 6);
        const ay = y - h * (1 - t / 6);
        const w = side * width * (0.16 + t * 0.14) * (0.74 + rnd() * 0.5);
        if (side === -1) ctx.lineTo(ax + w * 0.34, ay - h * 0.045);
        ctx.lineTo(ax + w, ay);
        if (side === 1) ctx.lineTo(ax + w * 0.34, ay - h * 0.045);
      }
      if (side === 1) ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function ridge(ctx, width, base, peak, color, mist, seed, forest) {
    const rnd = random(seed);
    const rough = 10 + rnd() * 7;
    const points = [];
    let noise = 0;
    for (let x = -5; x <= width + 5; x += 4) {
      noise = noise * 0.86 + (rnd() - 0.5) * rough;
      const crags = Math.sin(x / 26 + seed) * 9 + Math.cos(x / 12 + seed) * 5;
      points.push({ x, y: peak(x) + noise + crags });
    }
    ctx.beginPath();
    ctx.moveTo(-5, base);
    for (const v of points) ctx.lineTo(v.x, v.y);
    ctx.lineTo(width + 5, base);
    ctx.closePath();
    ctx.fillStyle = gradient(ctx, base - 145, base + 24, color, color, mist);
    ctx.fill();

    // 山石皴纹从相邻的脊线采样点向下延伸，同色岩面一次填好。
    for (const shade of ['#0d123213', '#fdfaea0c']) {
      ctx.beginPath();
      for (let i = 0; i + 2 < points.length; i += 2) {
        if (rnd() < 0.38) continue;
        const a = points[i], b = points[i + 1], c = points[i + 2];
        const dy = Math.min(base - b.y, rnd() * 100 + 20);
        const dx = (rnd() - 0.3) * 26;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(c.x + dx * 0.65, b.y + dy * 0.53);
        ctx.lineTo(b.x + dx, b.y + dy);
        ctx.closePath();
      }
      ctx.fillStyle = shade;
      ctx.fill();
    }
    if (forest) {
      for (const v of points) {
        if (rnd() < 0.55 && base - v.y > 80) pine(ctx, v.x, v.y + 3, 6 + rnd() * 23, color, rnd);
      }
    }
  }

  function sky(ctx, s, width) {
    const { p, level, horizon, mx, my, radius, w } = s;
    const rnd = random(1210);
    ctx.fillStyle = gradient(ctx, 0, horizon, ...p.sky);
    ctx.fillRect(0, 0, width, s.h);
    glow(ctx, mx, my + radius, radius * 6.6, p.halo + '55');

    const stars = level === 1 ? 0.035 : 0.39;
    s.twinkles = [];
    for (let i = 0; i < width * stars; i++) {
      const x = rnd() * width;
      const y = rnd() * horizon * 0.74;
      const r = 0.25 + rnd() ** 4 * 1.05;
      ctx.globalAlpha = 0.25 + rnd() * 0.65;
      circle(ctx, x, y, r, i % 6 ? '#d9faff' : '#ffdea1');
      if (i % 19 === 0) {
        ctx.fillRect(x - 0.26, y - 3, 0.52, 6);
        ctx.fillRect(x - 2, y - 0.26, 4, 0.52);
        glow(ctx, x, y, 6, '#e2fff954');
        if (y < my && Math.abs(x - mx) > radius) s.twinkles.push({ x, y });
      }
    }
    ctx.globalAlpha = 1;
    disk(ctx, p, mx, my, radius, level);
    for (let i = 0; i < width / 58; i++) {
      cloud(ctx, rnd() * width, my * 0.65 + rnd() * 152, 84 + rnd() * 216, rnd() * 15 + 5, p.wisp, rnd);
    }
    cloud(ctx, mx - radius * 0.86, my + radius * 0.38, radius * 4.5, 14, p.wisp, rnd);
    cloud(ctx, mx + radius * 1.05, my + radius * 0.61, radius * 3.8, 9, p.wisp, rnd);

    // 月下的主峰两侧留白，雾气向谷底聚拢。
    const dist = x => (x - mx) / Math.max(630, Math.min(w, 1100));
    const peak = [
      d => 150 - 48 * Math.cos(d * 17) - 26 * Math.sin(d * 30),
      d => 132 - 29 * Math.cos(d * 14) + 18 * Math.sin(d * 19),
      d => 100 + 100 * Math.abs(Math.sin(d * 8)) ** 5 + 14 * Math.sin(d * 23),
    ][level];
    ridge(ctx, width, horizon, x => horizon - peak(dist(x)), p.ridge, p.mist, 26 + level, false);
    ridge(ctx, width, horizon, x => horizon - peak(dist(x) + 0.09) * 0.68
      + 18 * Math.sin(dist(x) * 21 + 1), p.ridge2, p.mist, 9 + level, level !== 2);

    for (let i = 0; i < width / 26; i++) {
      cloud(ctx, rnd() * width, horizon - 15 - rnd() * 80, 75 + rnd() * 210, 15 + rnd() * 17, p.wisp, rnd);
    }
    ctx.fillStyle = gradient(ctx, horizon - 88, horizon, p.mist + '00', p.mist + '95');
    ctx.fillRect(0, horizon - 88, width, 88);

    // 水面与月影。远处的反射细长，近处波纹舒展。
    const riverH = s.h - horizon;
    ctx.fillStyle = gradient(ctx, horizon, s.h, p.river, p.deep);
    ctx.fillRect(0, horizon, width, riverH);
    for (let i = 0; i < width * 0.54; i++) {
      const x = rnd() * width;
      const y = rnd() ** 2 * riverH;
      ctx.fillStyle = i % 3 ? p.wisp + '24' : p.deep + '44';
      ctx.fillRect(x, horizon + y, 4 + rnd() * 76, 0.45 + rnd() * 1.2);
    }
    if (level !== 2) {
      for (let i = 0; i < 160; i++) {
        const y = rnd() ** 2 * riverH;
        ctx.fillStyle = p.disk + (i % 3 ? '3a' : '72');
        ctx.fillRect(mx + (rnd() - 0.5) * (radius + y) - 18, horizon + y, 5 + rnd() * 44, 1);
      }
    }
  }

  // 歇山顶：屋脊、上翘翼角、瓦垄和挑檐。
  function roof(ctx, x, y, half, rise, p) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(half, rise);
    ctx.beginPath();
    ctx.moveTo(-1, -0.48);
    ctx.bezierCurveTo(-0.78, -0.16, -0.44, -0.42, -0.13, -1);
    ctx.lineTo(0.13, -1);
    ctx.bezierCurveTo(0.44, -0.42, 0.78, -0.16, 1, -0.48);
    ctx.quadraticCurveTo(0.87, -0.05, 0.68, 0);
    ctx.lineTo(-0.68, 0);
    ctx.quadraticCurveTo(-0.87, -0.05, -1, -0.48);
    ctx.fillStyle = p.roof;
    ctx.fill();
    ctx.strokeStyle = p.trim;
    ctx.lineWidth = 0.022;
    ctx.stroke();
    for (let i = -4; i <= 4; i++) {
      const dx = i / 5;
      ctx.beginPath();
      ctx.moveTo(dx * 0.21, -0.9);
      ctx.lineTo(dx, -0.145 - dx * dx * 0.18);
      ctx.stroke();
    }
    ctx.fillStyle = p.roof;
    ctx.fillRect(-0.65, -0.075, 1.3, 0.16);
    ctx.fillRect(-0.17, -1.05, 0.34, 0.11);
    ctx.restore();
  }

  function shrine(ctx, x, y, scale, p, floors, seed) {
    const rnd = random(seed);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    shape(ctx, p.roof, -35, -1, 35, -1, 27, 13, -29, 13);
    const h = 22;
    for (let i = 0; i < floors; i++) {
      const w = 32 - i * 3;
      ctx.fillStyle = p.roof;
      ctx.fillRect(-w - 4, -3, w * 2 + 8, 4);
      ctx.fillRect(-w, -h - 2, w * 2, h);
      for (let dx = -w + 4; dx < w - 4; dx += 5) {
        const lit = rnd() < 0.58;
        ctx.fillStyle = lit ? p.lantern : p.trim;
        ctx.fillRect(dx, -h + 6, 2.5, 7);
        if (lit) glow(ctx, dx + 1, -11, 7, p.lantern + '66');
      }
      ctx.fillStyle = p.roof;
      ctx.fillRect(-w, -h + 9, 2 * w, 1);
      ctx.fillRect(-w - 5, -6, 2 * w + 10, 1.6);
      for (let dx = -w - 4; dx <= w + 4; dx += 8) ctx.fillRect(dx, -7.5, 1.3, 6);
      ctx.fillStyle = p.trim;
      ctx.fillRect(-w - 5, -6, 2 * w + 10, 0.55);
      ctx.fillRect(-w, -h, 1.6, h - 5);
      const top = i === floors - 1;
      roof(ctx, 0, -h, w * 1.55, top ? 23 : 12, p);
      for (const side of [-1, 1]) {
        const dx = side * w * 1.36;
        ctx.fillStyle = p.roof;
        ctx.fillRect(dx, -h - 1, 0.85, 8);
        circle(ctx, dx, -h + 5.5, 1.3, p.lantern);
        glow(ctx, dx, -h + 5.5, 7, p.lantern + '86');
      }
      ctx.translate(0, -h - 4);
    }
    if (floors > 1) {
      shape(ctx, p.roof, -2.7, -18, 0, -45, 2.7, -18);
      for (let i = 0; i < 3; i++) circle(ctx, 0, -32 + i * 4, 1 + i * 0.7, p.roof);
      circle(ctx, 0, -39, 1.7, p.lantern);
    }
    ctx.restore();
  }

  function bridge(ctx, x, y, w, h, p, arches) {
    ctx.save();
    ctx.translate(x, y);
    const arch = w / arches;
    const span = i => (i / arches - 0.5) ** 2 * h * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 0; i < arches; i++) {
      const a = i * arch;
      ctx.lineTo(a + 5, 0);
      ctx.bezierCurveTo(a + 5, -h + span(i), a + arch - 5, -h + span(i + 1), a + arch - 5, 0);
    }
    ctx.lineTo(w, 0);
    for (let i = arches; i >= 0; i--) ctx.lineTo(i * arch, -h + span(i));
    ctx.closePath();
    ctx.fillStyle = p.cliff;
    ctx.fill();
    ctx.strokeStyle = p.cliff;
    ctx.lineWidth = 1.8;
    // 两头的桥台与岸相连，桥影在水中破碎。
    for (const end of [0, w]) {
      ctx.save();
      ctx.translate(end, 0);
      if (end === w) ctx.scale(-1, 1);
      shape(ctx, p.cliff, -h * 1.1, 0, -h * 0.65, -h * 0.34, -h * 0.43, -h * 0.38,
        -6, -h * 0.65, 5, -h * 0.65, 5, -6, 11, -3, 16, 0);
      ctx.restore();
    }
    for (let i = 0; i < arches; i++) {
      const ay = -h + span(i);
      const by = -h + span(i + 1);
      ctx.beginPath();
      ctx.moveTo(i * arch, ay - 5);
      ctx.lineTo((i + 1) * arch, by - 5);
      ctx.stroke();
      for (let j = 0; j < 6; j++) {
        const dx = (i + j / 6) * arch;
        const dy = ay + (by - ay) * j / 6;
        ctx.fillStyle = p.cliff;
        ctx.fillRect(dx, dy - 7, 1.7, 9);
        if (!j) {
          ctx.fillRect(dx, dy - 20, 1.7, 20);
          glow(ctx, dx, dy - 18, 9, p.lantern + 'c0');
          circle(ctx, dx, dy - 18, 2, p.lantern);
        }
      }
    }
    ctx.restore();
  }

  function boat(ctx, x, y, k, p) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, Math.abs(k));
    shape(ctx, p.roof, -57, -16, -40, -11, -33, -17, -6, -15, 2, -10, 47, -11, 58, -20,
      50, -4, 33, 0, -38, 0);
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(i ? -24 : 8, -9);
      if (i) ctx.scale(0.66, 0.66);
      ctx.fillStyle = p.roof;
      ctx.fillRect(-1, -94, 2, 94);
      ctx.strokeStyle = p.roof;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-26, 1);
      ctx.lineTo(0, -87);
      ctx.lineTo(40, 0);
      ctx.stroke();
      for (let j = 0; j < 7; j++) {
        const dx = 17 + 9 * Math.sin(j * 0.49);
        const dy = -84 + j * 11;
        shape(ctx, gradient(ctx, dy, dy + 12, '#5e243a', '#b54d43'),
          -dx * 0.48, dy + 2, dx * 0.97, dy + 10 - j * 1.2,
          dx, dy + 19 - j * 1.2, -dx * 0.5, dy + 12);
      }
      shape(ctx, p.roof, 0, -94, -22, -91, 0, -89);
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      const dx = -33 + 6 * i;
      glow(ctx, dx, -12, 6, p.lantern + '77');
      circle(ctx, dx, -12, 1.4, p.lantern);
    }
    ctx.fillStyle = p.deep + '99';
    ctx.fillRect(-47, 1, 97, 1.5);
    ctx.fillRect(-29, 4, 43, 1);
    ctx.fillRect(-8, 7, 36, 0.8);
    ctx.restore();
  }

  function floatingPeak(ctx, x, y, k, p, seed) {
    const rnd = random(seed);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const dx = side * (30 + rnd() * 92);
        const dy = rnd() * 102;
        shape(ctx, p.cliff, dx, dy, dx + 4, dy - 1, dx + 3, dy + rnd() * 10 + 2);
      }
    }
    shape(ctx, p.cliff, -77, 0, 82, 0, 46, 35, 18, 78, 5, 98, -40, 44);
    for (let x = -72; x <= 72; x += 8) {
      const h = (100 - Math.abs(x)) * (0.62 + rnd() * 0.47);
      shape(ctx, gradient(ctx, 0, h, p.roof, p.cliff, p.trim),
        x - 4, rnd() * -9, x + 19, 0, x * 0.65, h);
    }
    shrine(ctx, 0, 0, 0.91, p, 4, seed);
    for (const side of [-1, 1]) pine(ctx, side * 55, 2, 34 + rnd() * 20, p.roof, rnd);
    ctx.restore();
  }

  function shore(ctx, s, width) {
    const { p, level, horizon, mx, w } = s;
    const rnd = random(34);
    const scale = Math.max(0.63, Math.min(w / 900, 1.08));
    const temple = mx + 43 * scale;
    const span = Math.max(760, w * 0.93);
    const bridgeGap = x => {
      if (level !== 0) return 0;
      const d = ((temple - x) % span + span) % span / scale;
      return Math.max(0, Math.min(1, (d - 126) / 25, (467 - d) / 25));
    };
    const height = x => {
      const d = Math.abs((x - temple + span * 1.5) % span - span * 0.5);
      const a = Math.max(0, 1 - d / (198 * scale));
      const bank = level === 0 ? 74 : 18;
      const land = (level === 1 ? 22 : 5) + bank * a - Math.sin(x / 24) * 7 - Math.cos(x / 14) * 3;
      return horizon - Math.max(0, land * (1 - bridgeGap(x)));
    };
    if (level === 0) {
      for (let x = temple - span; x < width + 140; x += span) {
        bridge(ctx, x - 465 * scale, horizon, 342 * scale, 35 * scale, p, 5);
        const towerH = height(x) + 3;
        shrine(ctx, x, towerH, scale, p, 4, 95);
        shrine(ctx, x + 91 * scale, height(x + 91 * scale), scale * 0.75, p, 2, 45);
        shrine(ctx, x - 69 * scale, height(x - 69 * scale), scale * 0.62, p, 1, 29);
      }
    } else if (level === 1) {
      for (let i = 0; i < width / 84; i++) {
        const x = i * 84 + rnd() * 25;
        if (Math.abs(x - mx) > 120) shrine(ctx, x, height(x) + 1, 0.45 + rnd() * 0.46, p,
          i % 6 === 0 ? 3 : 1, i);
      }
    } else {
      const tower = horizon - 132;
      const small = horizon - 85;
      // 悬索两端固定在山体，随画幅和塔距一起伸缩。
      ctx.strokeStyle = p.cliff;
      for (let x = temple - span; x < width + span; x += span) {
        const middle = x - span * 0.43;
        for (const end of [x, x - span]) {
          for (const dy of [88, 108]) {
            ctx.lineWidth = dy === 88 ? 2.1 : 0.9;
            ctx.beginPath();
            ctx.moveTo(middle, small + 11);
            ctx.quadraticCurveTo((middle + end) / 2, small + dy, end, tower + 12);
            ctx.stroke();
          }
        }
      }
      for (let x = temple - span; x < width + span; x += span) {
        floatingPeak(ctx, x, tower, scale * 0.92, p, 123);
        floatingPeak(ctx, x - span * 0.43, small, scale * 0.54, p, 73);
      }
    }
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= width + 4; x += 4) ctx.lineTo(x, height(x) - rnd() * 6 * (1 - bridgeGap(x)));
    ctx.lineTo(width, horizon);
    ctx.fillStyle = gradient(ctx, horizon - 78, horizon + 2, p.roof, p.cliff, p.cliff);
    ctx.fill();
    for (let x = 0; x < width; x += 7) {
      const y = height(x);
      if (level === 2 || y > horizon - 1) continue;
      if (bridgeGap(x) > 0) continue;
      const h = (rnd() ** 3 * 42 + 9) * Math.min(1, (horizon - y) / 18 + 0.25);
      pine(ctx, x, y, h, p.cliff, rnd);
      if (rnd() < 0.12) {
        circle(ctx, x, y - 5, 1.35, p.lantern);
        glow(ctx, x, y - 5, 7, p.lantern + 'aa');
      }
    }
    ctx.fillStyle = gradient(ctx, horizon - 54, horizon, p.mist + '00', p.mist + '43');
    ctx.fillRect(0, horizon - 54, width, 54);
    ctx.fillStyle = p.deep + 'a0';
    ctx.fillRect(0, horizon, width, 2);
    for (let i = 0; i < width * 0.26; i++) {
      const x = rnd() * width;
      const y = (horizon - height(x)) * rnd() ** 2;
      ctx.fillStyle = p.deep + '50';
      ctx.fillRect(x, horizon + y, 1 + rnd() * 33, 1.1);
    }
    if (level === 1) {
      bridge(ctx, 0, horizon + 20, Math.max(180, mx - 105), 56, p, Math.max(2, Math.floor(w / 160)));
      for (let x = mx; x < width; x += Math.max(445, span * 0.7)) {
        boat(ctx, x, horizon + 32, scale * 1.12, p);
        boat(ctx, x + 100, horizon + 21, -0.42, p);
      }
    }
  }

  const skyLayer = new Layer();
  const shoreLayer = new Layer();

  function layout(ctx, w, h, index, travel = 0) {
    const level = palettes[index] ? index : 0;
    const p = palettes[level];
    const ratio = resolution(ctx);
    const horizon = h * 0.64;
    const mx = w * (w < 550 ? 0.76 : 0.72);
    const my = h * (w < 550 ? 0.233 : 0.25);
    const radius = Math.min(h * 0.098, w * 0.105);
    const shoreTop = horizon - 304;
    const s = { p, w, h, index, level, mx, my, horizon, radius, ratio, travel, shoreTop };
    const rnd = random(25);
    s.motes = Array.from({ length: w * (level === 2 ? 0.09 : 0.044) }, () => ({
      z: 0.3 + rnd() * 0.68, offset: rnd() * (w + 48), phase: rnd(),
    }));
    return s;
  }

  function makeLayers(ctx, w, h, index, travel) {
    const s = layout(ctx, w, h, index, travel);
    const { ratio, shoreTop } = s;
    const skyW = Math.ceil(w + travel * SKY_RATE);
    const shoreW = Math.ceil(w + travel * SHORE_RATE);
    skyLayer.paint(skyW, h, ratio, g => sky(g, s, skyW));
    shoreLayer.paint(shoreW, 392, ratio, g => {
      g.translate(0, -shoreTop);
      shore(g, s, shoreW);
    });
    return s;
  }

  // 波光、远处掠过的飞鸟、靠近镜头的流萤 / 落叶 / 火星分层移动。
  function air(ctx, s, x, time) {
    const { p, w, h, level } = s;
    for (const star of s.twinkles) {
      ctx.globalAlpha = 0.42 + 0.4 * Math.sin(time * 1.7 + star.y);
      circle(ctx, star.x - x * SKY_RATE, star.y, 1.2, '#f1ffff');
    }
    ctx.globalAlpha = 0.62;
    const drift = (s.mx + 180 + time * 4 - x * 0.09 + w + 400) % (w + 400) - 200;
    cloud(ctx, drift, s.my + 18, 270, 16, p.wisp, random(27));
    ctx.globalAlpha = 1;
    if (level !== 2) {
      ctx.fillStyle = p.disk;
      for (let i = 0; i < 14; i++) {
        const wave = Math.sin(time * 2 + i * 1.71);
        ctx.globalAlpha = 0.15 + wave * 0.14;
        ctx.fillRect(s.mx - x * SKY_RATE + Math.cos(i * 7) * 32 + wave * 5,
          s.horizon + 3 + i * 3.8, 11 + wave * 9, 1);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p.cliff;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const ax = ((w * 0.58 + time * 16 - i * 19 - x * 0.055) % (w + 200)) - 10;
        const ay = h * (w < 550 ? 0.204 : 0.278) + i * 6.2 + Math.sin(time + i * 1.75) * 6;
        const wing = 3.6 * Math.cos(time * 4 + i * 8) - 1.5;
        const width = i % 2 === 0 ? 7 : 5;
        ctx.beginPath();
        ctx.moveTo(ax - width, ay + wing);
        ctx.quadraticCurveTo(ax - 3, ay - 2.8, ax, ay);
        ctx.quadraticCurveTo(ax + 3, ay - 2.8, ax + width, ay + wing);
        ctx.stroke();
      }
    }
    const distance = w + 48;
    const speed = level === 2 ? 24 : 6;
    for (let i = 0; i < s.motes.length; i++) {
      const { z, offset, phase } = s.motes[i];
      const dx = offset - x * z + time * speed * z + Math.sin(time + i) * 7;
      const ax = (dx % distance + distance) % distance - 24;
      const u = (phase + time * z * speed / 300) % 1;
      const ay = h * (level === 1 ? 0.21 + u * 0.57 : 0.8 - u * 0.46) + Math.cos(i + time) * 6;
      const t = Math.sin(time * 1.5 + 7 * i);
      ctx.globalAlpha = (0.52 + t * 0.38) * z * Math.min(1, u * 10, (1 - u) * 10);
      if (level === 1 && i % 3 === 0) {
        shape(ctx, '#ffc36b', ax - 4, ay - t * 3, ax, ay - 1, ax + 5, ay + t * 3, ax, ay + 1.5);
        continue;
      }
      if (z > 0.63) glow(ctx, ax, ay, z * 8, p.spark + '65');
      circle(ctx, ax, ay, z * 1.7, p.spark);
    }
    ctx.globalAlpha = 1;
  }

  let cache;
  ASG.Background = {
    // 选关图只画一次，不需要视差余量，也不能覆盖当前画面的离屏缓存。
    preview(ctx, w, h, level) {
      const scene = layout(ctx, w, h, level);
      for (const draw of [sky, shore]) {
        ctx.save();
        draw(ctx, scene, w);
        ctx.restore();
      }
      ctx.save();
      air(ctx, scene, 0, 0);
      ctx.restore();
    },

    draw(ctx, cam, w, h, time, level = 0) {
      // 卷轴宽度只多出实际移动的视差距离，整关无需重新栅格化。
      const x = Math.max(0, cam.x);
      if (!cache || cache.w !== w || cache.h !== h || cache.index !== level ||
          cache.ratio !== resolution(ctx) || cache.travel < x) {
        const points = ASG.Levels?.[level]?.ground;
        const width = points ? points[points.length - 1][0] : w;
        cache = makeLayers(ctx, w, h, level, Math.ceil(Math.max(x + 100, width - w)));
      }
      ctx.save();
      skyLayer.draw(ctx, -x * SKY_RATE, 0);
      shoreLayer.draw(ctx, -x * SHORE_RATE, cache.shoreTop);
      air(ctx, cache, x, time);
      ctx.restore();
    },
  };
})();
