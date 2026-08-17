/* ============================================================
 * camera.js — 横向卷轴相机（平滑跟随 + 世界边界钳制）
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Camera = class {
  constructor(viewW, viewH) {
    this.x = 0;
    this.y = 0;
    this.viewW = viewW;
    this.viewH = viewH;
  }

  follow(tx, ty, dt) {
    const targetX = tx - this.viewW * 0.45;
    const targetY = Math.max(0, ty - this.viewH * 0.55);
    const k = 1 - Math.pow(0.0015, dt); // 帧率无关的平滑系数
    this.x += (targetX - this.x) * k;
    this.y += (targetY - this.y) * k;
  }

  clampWorld(worldW, worldH) {
    this.x = ASG.math.clamp(this.x, 0, Math.max(0, worldW - this.viewW));
    this.y = ASG.math.clamp(this.y, 0, Math.max(0, worldH - this.viewH));
  }

  apply(ctx) {
    ctx.save();
    ctx.translate(-Math.round(this.x), -Math.round(this.y));
  }

  restore(ctx) {
    ctx.restore();
  }
};
