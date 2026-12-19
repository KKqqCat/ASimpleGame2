/* 近景。山道依照实际碰撞折线生长，树木、碎石和灯笼栅格化一次。
 * 栈道与关门单独绘制，便于标题模式和锁门状态切换。 */
window.ASG = window.ASG || {};

(() => {
  const { random, circle, gradient, glow, shape, Layer, resolution } = ASG.Landscape;
  const styles = [
    {
      shadow: '#06121e', bark: '#0b2130', ridge: '#123447', stone: '#23505a',
      foliage: '#155256', leaf: '#389389', light: '#82e2bc', rim: '#a9ead3',
      brass: '#d3a56a', silk: '#be4e3b', lamp: '#ffac50', bloom: '#fff9af',
    }, {
      shadow: '#110f20', bark: '#271830', ridge: '#402742', stone: '#6b4052',
      foliage: '#7e3341', leaf: '#c35547', light: '#f49b61', rim: '#ffce8e',
      brass: '#dc9762', silk: '#c03e33', lamp: '#ffbb54', bloom: '#fff6ae',
    }, {
      shadow: '#100a19', bark: '#28132a', ridge: '#41203e', stone: '#712b46',
      foliage: '#73243c', leaf: '#bc4342', light: '#fa7854', rim: '#ffad75',
      brass: '#e5865e', silk: '#aa2936', lamp: '#fc5536', bloom: '#ffda88',
    },
  ];

  function stroke(ctx, color, width, ...points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }

  function lantern(ctx, x, y, k, mood, cord) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    const { bark, lamp, bloom, brass, silk } = mood;
    ctx.fillStyle = bark;
    ctx.fillRect(-0.7, -cord, 1.4, cord);
    glow(ctx, 0, 0, 45, lamp + '48');
    glow(ctx, 0, 0, 20, lamp + '85');
    ctx.fillStyle = gradient(ctx, -11, 11, silk, lamp, bloom, lamp, silk);
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.fillStyle = bark;
      ctx.fillRect(-4, side * 10 - 1, 8, 2);
      ctx.fillStyle = brass;
      ctx.fillRect(-5, side * 9.1 - 0.7, 10, 1.4);
      ctx.strokeStyle = silk + 'a0';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(side * 2.5, -9);
      ctx.quadraticCurveTo(side * 7, 0, side * 2.5, 9);
      ctx.stroke();
    }
    circle(ctx, 0, 13, 1.6, brass);
    shape(ctx, silk, -1, 14, 1, 14, 2, 25, 0, 22, -2, 25);
    ctx.restore();
  }

  function branch(ctx, p, x, y, a, b, c, d, w) {
    ctx.fillStyle = p.bark;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(a - w * 0.62, b, c, d);
    ctx.quadraticCurveTo(a + w * 0.65, b + w * 0.7, x + w, y);
    ctx.fill();
    ctx.strokeStyle = p.ridge;
    ctx.lineWidth = w * 0.2;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.75, y);
    ctx.quadraticCurveTo(a + w * 0.64, b, c, d);
    ctx.stroke();
  }

  // 松针攒成伞形，晚霞关改为小叶团。
  function canopy(ctx, p, rnd, x, y, width, level) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(width / 40, width / 40);
    for (const [tint, base, span] of [[p.bark, 3, 54], [p.ridge, -3, 50], [p.foliage, -9, 42]]) {
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.moveTo(-span, base);
      for (let i = 0; i < 11; i++) {
        const at = (i + 1) / 11;
        const dx = (at * 2 - 1) * span;
        const dy = base - Math.sin(at * Math.PI) * (6 + rnd() * 5);
        ctx.quadraticCurveTo(dx - 5, dy - 6, dx, dy + rnd() * 3);
      }
      ctx.quadraticCurveTo(span * 0.6, base + 6, 7, base - 1);
      ctx.quadraticCurveTo(-span * 0.65, base + 5, -span, base);
      ctx.fill();
    }
    for (let i = 0; i < 32; i++) {
      const a = rnd() * Math.PI;
      const dx = Math.cos(a) * (27 + rnd() * 18);
      const dy = -Math.sin(a) * (12 + rnd() * 11) + Math.sin(dx * 0.2) * 2;
      const tint = dy < -16 && i % 3 === 0 ? p.leaf : p.foliage;
      if (level === 1) {
        const t = rnd() * 8;
        shape(ctx, tint, dx, dy, dx - 6, dy - t, dx + 1, dy - 3,
          dx + 4, dy - 7, dx + 5, dy - 1, dx + 10, dy + 2);
      } else {
        const d = Math.cos(a) * 6;
        shape(ctx, tint, dx - 4, dy + 4, dx + d * 0.4, dy, dx + d, dy - 3,
          dx + 3, dy + 1, dx + d + 5, dy + 2, dx + 6, dy + 4);
      }
    }
    ctx.restore();
  }

  function tree(ctx, x, y, scale, level, seed) {
    const p = styles[level];
    const rnd = random(seed);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, Math.abs(scale));
    // 弯曲主干，苍松横伸的次枝兼作挂灯点。
    shape(ctx, p.bark, -29, 0, -10, -14, 4, -69, -17, -102, -8, -139, 23, -170,
      15, -189, 27, -195, 30, -168, -1, -134, -4, -107, 24, -72, 16, -21, 36, 0);
    shape(ctx, p.ridge, 5, -3, 19, -70, -7, -110, 25, -72, 16, -21, 36, 0);
    shape(ctx, p.shadow, -18, 0, -2, -19, 7, -64, 10, -34, 1, -4);
    branch(ctx, p, 3, -84, 47, -109, 107, -120, 8);
    branch(ctx, p, -6, -125, 20, -143, 63, -147, 6);
    branch(ctx, p, -5, -116, -50, -137, -84, -123, 7);
    branch(ctx, p, 19, -162, -24, -186, -59, -186, 5);
    branch(ctx, p, 20, -171, 42, -199, 76, -197, 5);
    branch(ctx, p, 45, -102, 42, -125, 18, -127, 4);
    if (level < 2) {
      for (const [dx, dy, width] of [
        [-55, -180, 38], [-75, -118, 46], [44, -142, 33], [79, -106, 40],
        [17, -120, 19], [42, -188, 50], [-28, -78, 28], [93, -117, 23],
      ]) canopy(ctx, p, rnd, dx, dy, width, level);
    } else {
      // 余烬关枝头仅留残破的祈愿绸。
      for (const [dx, dy] of [[-55, -184], [44, -147], [15, -180], [92, -116]]) {
        stroke(ctx, p.bark, 2, dx - 12, dy + 5, dx + 3, dy - 2, dx + 13, dy - 22);
        stroke(ctx, p.bark, 1, dx + 5, dy - 9, dx + 4, dy - 22);
        shape(ctx, p.silk, dx - 4, dy, dx + 2, dy - 3, dx + 9, dy + 25,
          dx + 5, dy + 20, dx + 5, dy + 31);
      }
    }
    lantern(ctx, 72, -77, 0.85, p, 42);
    ctx.restore();
  }

  function lampPost(ctx, x, y, p) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = p.bark;
    ctx.fillRect(-2.5, -67, 5, 67);
    ctx.fillRect(-7, -10, 14, 10);
    ctx.fillRect(-9, -5, 18, 5);
    ctx.fillRect(-8, -64, 35, 3);
    stroke(ctx, p.bark, 3, 0, -44, 17, -61);
    stroke(ctx, p.brass, 1.3, -8, -64, 27, -64);
    stroke(ctx, p.brass, 1.3, -8, -11, 7, -11);
    lantern(ctx, 22, -43, 0.71, p, 27);
    ctx.restore();
  }

  function rock(ctx, x, y, r, p) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r);
    shape(ctx, p.bark, -1, 0, -0.79, -0.47, -0.11, -0.7, 0.53, -0.49, 1, 0);
    shape(ctx, p.ridge, -0.11, -0.7, 0.53, -0.49, 1, 0, 0.22, -0.15);
    shape(ctx, p.stone, -0.79, -0.47, -0.11, -0.7, 0.53, -0.49, -0.12, -0.5);
    ctx.restore();
  }

  function grass(ctx, x, y, radius, rnd, p) {
    for (let i = 0; i < 9; i++) {
      const dx = (rnd() - 0.5) * radius * 2.4;
      const h = (rnd() + 0.4) * radius;
      ctx.fillStyle = i % 4 === 0 ? p.leaf : i % 3 === 0 ? p.bark : p.foliage;
      ctx.beginPath();
      ctx.moveTo(x - 1.4, y + 1);
      ctx.quadraticCurveTo(x + dx * 0.4, y - h * 0.91, x + dx, y - h);
      ctx.quadraticCurveTo(x + dx * 0.4, y - h * 0.8, x + 1.4, y + 1);
      ctx.fill();
    }
  }

  function undergrowth(ctx, ground, p, level) {
    const rnd = random(level + 23);
    for (const seg of ground) {
      const { ax, ay, bx, by } = seg;
      const step = (by - ay) / (bx - ax);
      for (let x = ax; x < bx; x += 8 + rnd() * 23) {
        const y = ay + (x - ax) * step;
        const high = 5 + rnd() ** 3 * 16;
        if (rnd() < 0.17) rock(ctx, x, y + 1, 6 + rnd() * 16, p);
        grass(ctx, x, y, high, rnd, p);
        if (rnd() < 0.18) {
          for (let j = 0; j < 3; j++) {
            const a = x + rnd() * 15 - 7;
            const b = y - 7 - rnd() * 9;
            stroke(ctx, p.foliage, 1, x, y, a, b);
            circle(ctx, a, b, 1.6, j === 0 ? p.bloom : p.lamp);
          }
        }
      }
    }
  }

  function bank(ctx, ground, p, bottom) {
    const rnd = random(617);
    // 共用折线剪裁：地表高光、基岩和坡面之间不会露出天空。
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, bottom);
    for (const s of ground) {
      ctx.lineTo(s.ax, s.ay);
      ctx.lineTo(s.bx, s.by);
    }
    ctx.lineTo(ground[ground.length - 1].bx, bottom);
    ctx.closePath();
    ctx.fillStyle = gradient(ctx, 420, 565, p.bark, p.shadow);
    ctx.fill();
    ctx.clip();

    for (const { ax, ay, bx, by } of ground) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.transform(1, (by - ay) / (bx - ax), 0, 1, 0, 0);
      const w = bx - ax;
      for (let x = 0; x < w;) {
        const end = Math.min(w, x + 22 + rnd() * 76);
        const h = rnd() * 56 + 32;
        const mid = x + (end - x) * (0.26 + rnd() * 0.6);
        shape(ctx, gradient(ctx, 3, h, p.ridge, p.bark, p.shadow),
          x, -2, end, -2, end + 3, h * 0.32, mid, h, x + 4, h * 0.61, x - 1, h * 0.17);
        shape(ctx, '#0003193b', mid, h, mid + 7, h * 0.43, end - 7, h * 0.17, end + 3, h * 0.32);
        shape(ctx, p.ridge, x, 0, end, 0, end - 2, 12, mid - 4, 18, x, 10);
        shape(ctx, p.stone, x - 4, 0, mid + 7, 0, mid, 8, x + 6, 14);
        shape(ctx, p.foliage, x - 1, 0, end + 1, 0, end - 3, 7, mid + 3, 5, x + 1, 8);
        shape(ctx, p.leaf, x - 1, 0, end + 1, 0, end, 3, mid, 5, x + 2, 3);
        if (rnd() < 0.62) {
          const drop = 18 + rnd() * 32;
          stroke(ctx, p.foliage, 1.4, mid, 3, mid + 1, drop);
          for (let t = 5; t < drop; t += 4) {
            const d = t % 8 === 1 ? -5 : 7;
            shape(ctx, t > drop - 10 ? p.foliage : p.leaf,
              mid, t, mid + d, t + 1, mid + d * 0.6, t + 5);
          }
        }
        x = end;
      }
      for (let i = 0; i < w / 2; i++) {
        const x = rnd() * w;
        const y = 4 + rnd() ** 2 * 66;
        ctx.fillStyle = y < 12 ? p.rim + '7d' : p.stone + '8a';
        ctx.fillRect(x, y, 1 + rnd() * 4, 1.4);
      }
      ctx.fillStyle = p.rim;
      ctx.fillRect(-1, 0, w + 2, 1.65);
      ctx.restore();
    }
    ctx.restore();
  }

  function terrace(ctx, width, p) {
    // 透过栈道可看到山景。亮边恰在落脚高度，垂饰留在下方。
    ctx.fillStyle = gradient(ctx, 0, 14, p.stone, p.bark, p.shadow);
    ctx.fillRect(0, 0, width, 11);
    ctx.fillStyle = p.rim;
    ctx.fillRect(0, 0, width, 2.2);
    ctx.fillStyle = p.leaf;
    ctx.fillRect(2, 3.4, width - 4, 1.6);
    ctx.fillStyle = p.brass;
    ctx.fillRect(0, 9.8, width, 0.85);
    for (const side of [1, -1]) {
      ctx.save();
      if (side < 0) {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      shape(ctx, p.bark, 2, 11, 42, 11, 36, 16, 22, 16, 13, 24);
      stroke(ctx, p.brass, 1.6, 1, 2, 1, 10, 13, 20, 20, 14, 36, 14);
      stroke(ctx, p.brass, 1.4, 6, 2, 6, 10, 12, 15, 17, 10);
      circle(ctx, 13, 22, 2.25, p.brass);
      shape(ctx, p.silk, 12, 24, 14, 24, 15.5, 34, 13, 32, 11, 35);
      ctx.restore();
    }
    ctx.translate(width / 2, 9);
    shape(ctx, p.bark, -9, 0, 0, -7, 9, 0, 0, 8);
    stroke(ctx, p.brass, 1.3, -7, 0, 0, -5, 7, 0, 0, 5, -7, 0);
    circle(ctx, 0, 0, 1.4, p.rim);
  }

  function gateway(ctx, p) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.fillStyle = p.bark;
      ctx.fillRect(42, -113, 12, 114);
      ctx.fillRect(38, -93, 20, 7);
      ctx.fillRect(36, -11, 23, 13);
      ctx.fillRect(34, -4, 28, 6);
      ctx.fillStyle = p.stone;
      ctx.fillRect(44, -92, 2, 81);
      ctx.fillRect(34, -5, 26, 1.5);
      ctx.fillStyle = p.brass;
      ctx.fillRect(39, -88, 18, 2);
      ctx.fillRect(40, -13, 16, 2);
      stroke(ctx, p.brass, 1.6, 18, -99, 40, -77, 40, -86);
      stroke(ctx, p.bark, 5, 54, -87, 72, -104);
      lantern(ctx, 71, -76, 0.99, p, 30);
      ctx.restore();
    }
    ctx.fillStyle = p.bark;
    ctx.fillRect(-58, -112, 116, 15);
    ctx.fillStyle = p.brass;
    ctx.fillRect(-59, -99, 118, 1.6);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(0, -149);
      ctx.quadraticCurveTo(59, -111, 93, -135);
      ctx.quadraticCurveTo(87, -109, 64, -108);
      ctx.lineTo(-1, -108);
      ctx.lineTo(-1, -149);
      ctx.fillStyle = gradient(ctx, -149, -106, p.ridge, p.bark, p.shadow);
      ctx.fill();
      ctx.strokeStyle = p.brass;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, -149);
      ctx.quadraticCurveTo(59, -111, 93, -135);
      ctx.quadraticCurveTo(87, -109, 64, -108);
      ctx.lineTo(0, -108);
      ctx.stroke();
      for (let i = 0; i < 10; i++) {
        const dx = i * 6.9;
        stroke(ctx, p.stone, 2, dx * 0.55, -147 + i * 2.2, dx, -112);
      }
      ctx.restore();
    }
    shape(ctx, p.bark, -6, -147, 0, -162, 6, -147);
    shape(ctx, p.brass, -3, -152, 0, -159, 3, -152, 0, -148);
    shape(ctx, p.ridge, -14, -104, 0, -118, 14, -104, 0, -90);
    stroke(ctx, p.brass, 1.7, -13, -104, 0, -117, 13, -104, 0, -91, -13, -104);
  }

  function portal(ctx, x, y, p, time, locked) {
    ctx.save();
    ctx.translate(x, y);
    const tint = locked ? '#ff544e' : '#60f9d9';
    ctx.globalAlpha = 0.85 + Math.sin(time * 3) * 0.14;
    glow(ctx, 0, -39, 83, tint + '80');
    ctx.fillStyle = gradient(ctx, -97, 0, tint + '17', tint + '33', tint + 'a8');
    ctx.fillRect(-42, -97, 84, 97);
    for (let i = 0; i < 18; i++) {
      const u = (i * 0.653 + time * 0.33) % 1;
      ctx.fillStyle = tint;
      ctx.fillRect(Math.sin(i * 6.72) * 38, -u * 76, 1.4, -(1 - u) * 15);
    }
    ctx.globalAlpha = 1;
    gateway(ctx, p);
    if (locked) {
      stroke(ctx, p.bark, 5, -43, -75, 43, -17);
      stroke(ctx, p.bark, 5, 43, -75, -43, -17);
      stroke(ctx, tint, 1.5, -43, -75, 43, -17);
      stroke(ctx, tint, 1.5, 43, -75, -43, -17);
      shape(ctx, p.bark, -18, -46, 0, -64, 18, -46, 0, -28);
      stroke(ctx, tint, 2, -17, -46, 0, -63, 17, -46, 0, -29, -17, -46);
      stroke(ctx, tint, 2, -4, -44, -4, -51, 4, -51, 4, -44);
      ctx.fillStyle = tint;
      ctx.fillRect(-6, -46, 12, 9);
    } else {
      for (const dx of [-8, 3]) {
        const ax = dx + Math.sin(time * 3) * 3;
        stroke(ctx, '#ecffe4', 3.2, ax, -56, ax + 9, -46, ax, -36);
      }
    }
    glow(ctx, 0, -104, 19, tint + '98');
    shape(ctx, tint, -4, -104, 0, -111, 4, -104, 0, -97);
    ctx.restore();
  }

  function trail(ctx, world, p, bottom) {
    const ground = world.segments.filter(s => s.kind === 'ground');
    const level = styles[world.levelIndex] ? world.levelIndex : 0;
    const yAt = x => {
      const s = ground.find(g => x >= g.ax && x <= g.bx);
      return s && s.ay + (s.by - s.ay) * (x - s.ax) / (s.bx - s.ax);
    };
    // 近道剪影将跑道和湖面分开。
    for (const { ax, ay, bx, by } of ground) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.transform(1, (by - ay) / (bx - ax), 0, 1, 0, 0);
      ctx.fillStyle = gradient(ctx, -83, 0, p.bark + '00', p.bark + 'bd');
      ctx.fillRect(0, -83, bx - ax, 84);
      ctx.restore();
    }
    const details = [
      [[25, 1], [1475, -0.63], [2240, 0.67]],
      [[21, 1], [1365, -0.7], [2340, 0.86], [3490, -0.8]],
      [[5, 1], [1570, -0.76], [2860, 0.84], [4010, -0.65]],
    ];
    for (const [x, scale] of details[level] || []) {
      const y = yAt(x);
      if (y !== undefined) tree(ctx, x, y + 3, scale, level, 345 + x);
    }
    tree(ctx, world.finish.x + 205, world.finish.y + 3, -1, level, 789);
    for (let x = 510; x < world.finish.x - 175; x += 788) {
      const y = yAt(x);
      if (y !== undefined) lampPost(ctx, x, y, p);
    }
    undergrowth(ctx, ground, p, level);
    bank(ctx, ground, p, bottom);
  }

  const terrain = new Layer();
  let cache;
  ASG.Scenery = {
    draw(ctx, world, camera) {
      const x = camera?.x || 0;
      const width = camera?.viewW || world.worldW;
      const p = styles[world.levelIndex] || styles[0];
      const ratio = resolution(ctx);
      const top = 172;
      const bottom = Math.ceil((camera?.viewH || world.worldH) + (camera?.y || 0)) + 8;
      // 进入第一章时沿用标题画面上的山道，只保留当前布局的缓存。
      const layout = ASG.Levels?.[world.levelIndex] || world.segments;
      if (cache?.layout !== layout || cache.ratio !== ratio || cache.count !== world.segments.length ||
          cache.bottom !== bottom) {
        terrain.paint(world.worldW, bottom - top, ratio, g => {
          g.translate(0, -top);
          trail(g, world, p, bottom);
        });
        cache = { layout, count: world.segments.length, ratio, bottom };
      }
      ctx.save();
      terrain.draw(ctx, 0, top);
      if (!world.title) {
        for (const s of world.segments) {
          if (s.kind !== 'platform' || s.bx < x || s.ax > x + width) continue;
          ctx.save();
          ctx.translate(s.ax, s.ay);
          terrace(ctx, s.bx - s.ax, p);
          ctx.restore();
        }
      }
      if (world.finish.x + 120 >= x && world.finish.x - 120 <= x + width) {
        portal(ctx, world.finish.x, world.finish.y, p, world.time, world.gateLocked);
      }
      ctx.restore();
    },
  };
})();
