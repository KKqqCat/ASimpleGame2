/* ============================================================
 * background.js — 程序化视差背景
 * 天空渐变 / 闪烁星空 / 月亮 / 远山剪影 / 云层 / 底部前景草丛
 * 全部为确定性伪随机 + 正弦生成 → 无限平铺，无需手工摆放
 * 视差系数：月亮 0.04 < 星星 0.06 < 远山 0.2 < 近山 0.45 < 云 0.7 < 场景 1.0 < 前景 1.35
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Background = {
  draw(ctx, cam, viewW, viewH, time) {
    // —— 天空渐变（替代纯色填充）——
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, '#080c14');
    sky.addColorStop(0.5, '#0d1320');
    sky.addColorStop(1, '#131b2c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    // —— 月亮（视差 0.04，几乎贴在天上）——
    const mx = 920 - cam.x * 0.04;
    if (mx > -80 && mx < viewW + 80) {
      const my = 92;
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#e8e4d8';
      ctx.beginPath(); ctx.arc(mx, my, 40, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(mx, my, 22, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#0d1320';
      ctx.beginPath(); ctx.arc(mx - 6, my - 3, 17, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // —— 星星（视差 0.06，平铺闪烁；亮星带十字星芒）——
    const period = 1500;
    const base = ((cam.x * 0.06) % period + period) % period;
    for (let i = 0; i < 170; i++) {
      const wx = (i * 173.7 + 40) % period;
      const wy = 10 + ((i * 61.3) % 1) * viewH * 0.45;
      let x = wx - base;
      if (x < -6) x += period;
      if (x > viewW + 6) continue;
      const tw = Math.abs(Math.sin(time * (0.8 + (i % 5) * 0.25) + i * 1.7));
      const big = i % 11 === 0; // 少数大亮星
      const size = big ? 2.4 : 1.3 + (i % 4) * 0.55;
      ctx.globalAlpha = big ? 0.5 + tw * 0.45 : 0.35 + tw * 0.5;
      ctx.fillStyle = i % 7 === 0 ? '#ffe9b8' : '#dbe4f2';
      ctx.fillRect(x, wy, size, size);
      if (big) {
        // 十字星芒
        ctx.globalAlpha *= 0.6;
        ctx.fillRect(x - 3.5, wy + size / 2 - 0.5, 9, 1);
        ctx.fillRect(x + size / 2 - 0.5, wy - 3.5, 1, 9);
      }
    }

    // —— 远山剪影（视差 0.2）——
    ASG.Background._hill(ctx, cam.x * 0.2, viewW, viewH, 175, 60, 0.0035, 0.0105, '#0f1726');
    // —— 近山剪影（视差 0.45）——
    ASG.Background._hill(ctx, cam.x * 0.45, viewW, viewH, 255, 85, 0.0055, 0.016, '#162137');
    // —— 地平线雾带（增强纵深）——
    const fog = ctx.createLinearGradient(0, viewH - 300, 0, viewH - 120);
    fog.addColorStop(0, 'rgba(24,33,52,0)');
    fog.addColorStop(1, 'rgba(24,33,52,0.5)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, viewH - 300, viewW, 180);

    // —— 云层（视差 0.7，缓慢漂移）——
    const cP = 1800;
    const cBase = ((cam.x * 0.7) % cP + cP) % cP;
    for (let i = 0; i < 5; i++) {
      const wx = (i * 421.3 + 200) % cP;
      let x = wx - cBase;
      if (x < -90) x += cP;
      if (x > viewW + 90) continue;
      const y = 50 + (i % 3) * 54 + Math.sin(time * 0.05 + i * 2.1) * 6;
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#3a4a63';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(x, y, 17, 0, Math.PI * 2);
      ctx.arc(x + 20, y - 5, 13, 0, Math.PI * 2);
      ctx.arc(x - 19, y + 3, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // —— 底部前景草丛剪影（视差 1.35，快速掠过增加深度）——
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#06090f';
    ctx.beginPath();
    ctx.moveTo(0, viewH);
    for (let sx = 0; sx <= viewW; sx += 12) {
      const wx = sx + cam.x * 1.35;
      const h = 13 + 11 * Math.sin(wx * 0.05) + 6 * Math.sin(wx * 0.019 + 2);
      ctx.lineTo(sx, viewH - h);
    }
    ctx.lineTo(viewW, viewH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  /** 山剪影：从屏幕底延伸到山顶（正弦组合轮廓，随视差平移） */
  _hill(ctx, base, viewW, viewH, h0, amp, f1, f2, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-10, viewH);
    for (let sx = -10; sx <= viewW + 12; sx += 10) {
      const wx = sx + base;
      const h = h0 + amp * Math.sin(wx * f1) + amp * 0.5 * Math.sin(wx * f2 + 2.1);
      ctx.lineTo(sx, viewH - h);
    }
    ctx.lineTo(viewW + 12, viewH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
};
