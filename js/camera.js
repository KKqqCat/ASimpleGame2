/** 横向跟随。相机、场景和碰撞都使用世界坐标，像素缩放仅在画布入口处理。 */
window.ASG = window.ASG || {};

ASG.Camera = class {
  constructor(viewW, viewH) {
    this.x = this.y = 0;
    this.viewW = viewW;
    this.viewH = viewH;
  }

  follow(player, world, dt) {
    const right = Math.max(0, world.worldW - this.viewW);
    const target = ASG.math.clamp(player.x - this.viewW * 0.41, 0, right);
    // 重开与旋转屏幕直接定位。移动中使用固定时间步，避免跟随速度随刷新率变化。
    this.x = dt ? ASG.math.lerp(this.x, target, 1 - Math.exp(-9 * dt)) : target;
    this.y = Math.min(0, world.worldH - this.viewH) * 0.64;
  }

  apply(ctx) {
    ctx.save();
    ctx.translate(-this.x, -this.y);
  }

  restore(ctx) {
    ctx.restore();
  }
};
