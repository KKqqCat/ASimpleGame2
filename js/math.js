/* ============================================================
 * math.js — 数学工具（钳制、插值、双骨骼 IK）
 * 依赖：无
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.math = {
  TAU: Math.PI * 2,

  clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  },

  lerp(a, b, t) {
    return a + (b - a) * t;
  },

  /**
   * 双骨骼逆向运动学（2-bone IK）
   * 给定根节点 (ox,oy)、两段骨骼长 l1/l2、目标点 (tx,ty)，
   * 解出中间关节 (jx,jy) 与末端 (ex,ey)。
   * bend = +1 关节朝一侧弯，-1 朝另一侧（用正负号控制膝盖/肘弯向）。
   */
  solveIK(ox, oy, l1, l2, tx, ty, bend) {
    let dx = tx - ox;
    let dy = ty - oy;
    let d = Math.max(Math.hypot(dx, dy), 1e-4);
    const maxD = l1 + l2 - 1e-4;
    if (d > maxD) {
      dx *= maxD / d;
      dy *= maxD / d;
      d = maxD;
    }
    const cosA = ASG.math.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const a = Math.acos(cosA);
    const base = Math.atan2(dy, dx);
    const m = base + bend * a;
    const jx = ox + Math.cos(m) * l1;
    const jy = oy + Math.sin(m) * l1;
    const kx = tx - jx;
    const ky = ty - jy;
    const kd = Math.hypot(kx, ky) || 1;
    return { jx, jy, ex: jx + (kx / kd) * l2, ey: jy + (ky / kd) * l2 };
  },
};
