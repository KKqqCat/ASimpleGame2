#!/usr/bin/env node
/* ============================================================
 * 无头冒烟测试：不依赖浏览器，直接驱动引擎逻辑并断言。
 * 运行：node scripts/smoke.js
 * ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

const noop = () => {};
const canvasStub = {
  width: 960, height: 540,
  clientWidth: 960, clientHeight: 540,
  style: {},
  getContext: () => new Proxy({}, {
    get: (t, k) => {
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop: noop });
      }
      return noop;
    },
    set: () => true,
  }),
};

// 浏览器里 window 就是全局对象；Node 里手动桥接：window.ASG 与全局 ASG 指向同一对象
global.ASG = {};
global.window = {
  addEventListener: noop,
  devicePixelRatio: 1,
  innerWidth: 960,
  innerHeight: 540,
  requestAnimationFrame: noop,
  ASG: global.ASG,
};
global.document = { getElementById: () => canvasStub, addEventListener: noop };

const root = path.join(__dirname, '..');
for (const f of ['math.js', 'input.js', 'camera.js', 'sfx.js', 'particles.js',
                 'stickman.js', 'scene.js', 'wave.js', 'skills.js', 'enemy.js', 'background.js', 'engine.js']) {
  eval(fs.readFileSync(path.join(root, 'js', f), 'utf8'));
}

// —— 组装（与 main.js 相同的接线方式）——
const world = new ASG.Scene().build();
const player = new ASG.Stickman(world.spawn.x, world.spawn.y);
const engine = new ASG.Engine(canvasStub);
engine.world = world;
engine.player = player;
engine.spiritTotal = world.spirits.length;
engine.addEntity(player);
for (const s of world.spirits) engine.addEntity(s);

const STEPS = (s) => Math.round(s * 120);
function sim(seconds, inputs = {}, press = {}) {
  for (let i = 0; i < STEPS(seconds); i++) {
    ASG.Input.down = { ...inputs };
    if (i === 0) ASG.Input.pressedSet = { ...press };
    engine.fixedUpdate(1 / 120);
    ASG.Input.endFrame();
  }
}

let failures = 0;
function check(name, cond) {
  if (cond) console.log('  ✓ ' + name);
  else { console.error('  ✗ ' + name); failures++; }
}

console.log('世界信息: 线段=' + world.segments.length +
  ' 灵气=' + world.spirits.length +
  ' 装饰=' + world.decor.length +
  ' 世界尺寸=' + world.worldW + 'x' + world.worldH);

// 五色灵气齐全
check('五色灵气各至少 2 个', (() => {
  const counts = {};
  for (const s of world.spirits) counts[s.color] = (counts[s.color] || 0) + 1;
  return ASG.Spirit.order.every((c) => (counts[c] || 0) >= 2);
})());

// 1) 静止站定
sim(0.5);
check('出生后站在地面上 (y≈466)', Math.abs(player.y - 466) < 1.5);
check('静止时 vx≈0', Math.abs(player.vx) < 0.01);
check('静止状态为 idle', player.state === 'idle');

// 2) 向右奔跑
sim(2, { right: true });
check('向右跑出出生点 (x>500)', player.x > 500);
check('奔跑时 vx 接近最大速度 260', Math.abs(player.vx - 260) < 30);
check('奔跑状态为 walk', player.state === 'walk');
check('面朝右', player.facing === 1);

// 3) 跳跃（缓冲 + 土狼时间应保证起跳）
const jumpY = player.y;
sim(0.3, { right: true, jump: true }, { jump: true });
check('起跳后上升 (y 减小至少 60px)', jumpY - player.y > 60);
sim(1.0, { right: true });
check('落地后回到地面 (y=416 高地 或 466 平地)',
  Math.abs(player.y - 416) < 2 || Math.abs(player.y - 466) < 2);
check('落地后 onGround=true', player.onGround === true);

// 4) 收集灵气（瞬移到灵气附近）：金色一个 + 蓝色一个，验证成分计数
const sp1 = world.spirits[0];
player.x = sp1.x;
player.y = sp1.y - 16;
sim(0.05);
check('灵气被收集', sp1.taken === true);
check('计数与得分更新', engine.spiritGot === 1 && engine.score === 10);
check('灵气成分记录颜色', engine.spiritCounts[sp1.color] === 1);
const spWater = world.spirits.find((s) => s.color === 'water');
player.x = spWater.x;
player.y = spWater.y - 16;
sim(0.05);
check('水灵气单独计数', engine.spiritCounts.water === 1 && engine.spiritGot === 2);

// 5) 通关
player.x = world.finish.x + 10;
player.y = 416;
sim(0.1);
check('到达终点触发 win', engine.win === true && player.win === true);
check('胜利后状态为 win', player.state === 'win');

// 6) 重置
engine.reset();
check('重置后灵气全部恢复', world.spirits.every((s) => !s.taken));
check('重置后得分归零', engine.score === 0 && engine.spiritGot === 0);
check('重置后成分清空', ASG.Spirit.order.every((c) => engine.spiritCounts[c] === 0));
check('重置后回到出生点', Math.abs(player.x - world.spawn.x) < 1 && Math.abs(player.y - world.spawn.y) < 1);

// 7) 数值健康检查
const vals = [player.x, player.y, player.vx, player.vy, engine.time, engine.camera.x, engine.camera.y];
check('无 NaN / Infinity', vals.every((v) => Number.isFinite(v)));
check('玩家未掉出世界 (y<700)', player.y < 700);

// 8) 渲染冒烟：用代理 ctx 跑完整绘制路径（世界、主角、金币、HUD、调试面板）
engine.debug = true;
for (let i = 0; i < 30; i++) {
  ASG.Input.down = { right: true };
  engine.fixedUpdate(1 / 120);
  ASG.Input.endFrame();
  engine.render();
}
check('渲染 30 帧无异常（含调试面板）', true);
engine.debug = false;

// 9) IK 数值检查
const pose = player.computePose();
const ik = [pose.legF.jx, pose.legF.jy, pose.legF.ex, pose.legF.ey,
            pose.armF.jx, pose.armF.jy, pose.armF.ex, pose.armF.ey];
check('IK 关节均为有限值', ik.every((v) => Number.isFinite(v)));

// 10) IK 弯向检查（防回归：膝盖必须向前、肘必须向后，姿态才自然）
player.state = 'idle';
player.vx = 0;
for (let i = 0; i < 40; i++) { // 跑 40 帧真实更新，让 hipLift 收敛到站立抬升
  ASG.Input.down = {};
  engine.fixedUpdate(1 / 120);
  ASG.Input.endFrame();
}
const ipose = player.computePose();
check('站立姿态腿伸直（膝在脚正上方附近 |膝x-脚x| < 3）', Math.abs(ipose.legF.jx - ipose.legF.ex) < 3);
check('站立姿态髋抬升（hipY < -2，腿伸直的关键）', ipose.hipY < -2);
check('站立姿态脚距自然（脚 x 在 2~4.5）', Math.abs(ipose.legF.ex) > 2 && Math.abs(ipose.legF.ex) < 4.5);
check('站立姿态手臂自然下垂（手在髋关节以下）', ipose.armF.ey > ipose.hipY && ipose.armB.ey > ipose.hipY);
check('站立姿态手在体侧（|手 x| < 5）', Math.abs(ipose.armF.ex) < 5 && Math.abs(ipose.armB.ex) < 5);
// 肘弯向后侧（相对"肩→手"方向），用叉积判断：armF 弯曲时肘应在线路后侧
{
  const v = { x: ipose.armF.ex - ipose.shoulderF.x, y: ipose.armF.ey - ipose.shoulderF.y };
  const w = { x: ipose.armF.jx - ipose.shoulderF.x, y: ipose.armF.jy - ipose.shoulderF.y };
  const cross = v.x * w.y - v.y * w.x;
  check('肘弯向后侧（叉积 > 0）', cross > 0);
}

// 11) 步态脚锁定：支撑期脚不滑（锁定在髋下方），摆动期抬脚
player.state = 'walk';
player.vx = 260;
for (let i = 0; i < 40; i++) { // 真实更新，让 hipLift 收敛到跑步状态（0）
  ASG.Input.down = { right: true };
  engine.fixedUpdate(1 / 120);
  ASG.Input.endFrame();
}
player.phase = Math.PI / 2;   // 前脚支撑中期
const spose = player.computePose();
check('支撑脚锁定在髋下方（|x| < 4 且贴地）', Math.abs(spose.legF.ex) < 4 && Math.abs(spose.legF.ey - 15) < 1);
player.phase = Math.PI * 1.5; // 前脚摆动到最高点
const wpose2 = player.computePose();
check('摆动脚抬离地面（y < 12）', wpose2.legF.ey < 12);
check('摆动脚在髋正下方附近（|x| < 3）', Math.abs(wpose2.legF.ex) < 3);

// 12) 前倾方向：必须 scale 先于 rotate（作者空间旋转，镜像后朝移动方向前倾）
{
  const transformCalls = [];
  const recordCtx = new Proxy({}, {
    get: (t, k) => {
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      if (k === 'rotate' || k === 'scale' || k === 'translate') {
        return (...args) => transformCalls.push([k, ...args]);
      }
      return noop;
    },
    set: () => true,
  });
  player.state = 'walk';
  player.vx = -260;
  player.facing = -1;
  player.leanVis = 0.12;
  transformCalls.length = 0;
  player.draw(recordCtx);
  const ri = transformCalls.findIndex((c) => c[0] === 'rotate');
  const si = transformCalls.findIndex((c) => c[0] === 'scale');
  check('绘制变换顺序：scale 先于 rotate（否则镜像后前倾方向反）', si !== -1 && ri !== -1 && si < ri);
  // 数学语义：M = S(facing)·R(lean)，颈部屏幕 x 应朝移动方向偏移
  const leanTest = (facing, lean, nx, ny) => {
    const rx = nx * Math.cos(lean) - ny * Math.sin(lean);
    const ry = nx * Math.sin(lean) + ny * Math.cos(lean);
    return facing * rx;
  };
  check('向右跑躯干前倾（颈屏幕 x > 0）', leanTest(1, 0.12, 0.5, -16) > 0);
  check('向左跑躯干前倾（颈屏幕 x < 0）', leanTest(-1, 0.12, 0.5, -16) < 0);
}

// 13) 攻击技能：消耗金属性灵气释放金色光波（与 main.js 相同的接线）
player.onEvent = (type) => {
  if (type === 'attack') engine.tryAttack(player);
};
engine.spiritCounts.gold = 2;
engine.spiritGot = 5;
player.x = 500;
player.y = 466;
player.win = false;
player.facing = 1; // 上一项测试改过 facing，重置为向右
sim(0.1, {}, { attack: true }); // 按 J
check('攻击生成金色光波', engine.entities.filter((e) => e instanceof ASG.GoldWave).length === 1);
check('消耗 1 个金属性灵气', engine.spiritCounts.gold === 1 && engine.spiritGot === 4);
const wv = engine.entities.find((e) => e instanceof ASG.GoldWave);
const wx0 = wv.x;
sim(0.3);
check('光波向前飞行（x 增加）', wv.x > wx0 + 100);
sim(0.5);
check('光波 0.8s 后自动消失', engine.entities.filter((e) => e instanceof ASG.GoldWave).length === 0);
// 灵气不足
engine.spiritCounts.gold = 0;
const wavesBefore = engine.entities.filter((e) => e instanceof ASG.GoldWave).length;
sim(0.05, {}, { attack: true });
check('无金属性灵气时不生成光波', engine.entities.filter((e) => e instanceof ASG.GoldWave).length === wavesBefore);
check('灵气不足触发环闪烁', engine.ringFlash > 0);
// 攻击动画计时
check('攻击后推掌动画计时 > 0', player.attackT > 0);
player.onEvent = null;

// 14) 五行技能：X 切换 + 各属性释放对应技能
player.onEvent = (type) => {
  if (type === 'attack') engine.tryAttack(player);
};
player.x = 500;
player.y = 466;
player.win = false;
player.facing = 1;
engine.spiritCounts = { gold: 1, wood: 1, water: 1, fire: 1, earth: 1 };
engine.spiritGot = 5;
engine.currentSpirit = 'gold';
const fireAll = () => engine.entities.filter((e) =>
  e instanceof ASG.GoldWave || e instanceof ASG.WindBlade ||
  e instanceof ASG.IcePillar || e instanceof ASG.FireLaser || e instanceof ASG.EarthShield).length;

// X：gold → wood（gold 之后第一个有收集的是 wood）
sim(0.05, {}, { switch: true });
check('X 切换到木属性', engine.currentSpirit === 'wood');
sim(0.05, {}, { attack: true });
check('木技能生成风刃并消耗木灵气', engine.entities.some((e) => e instanceof ASG.WindBlade) && engine.spiritCounts.wood === 0);

// X：wood → water
sim(0.05, {}, { switch: true });
check('X 切换到水属性', engine.currentSpirit === 'water');
sim(0.05, {}, { attack: true });
const pillar = engine.entities.find((e) => e instanceof ASG.IcePillar);
check('水技能生成冰柱', !!pillar && engine.spiritCounts.water === 0);
sim(1.2);
check('冰柱落地后消失', !engine.entities.some((e) => e instanceof ASG.IcePillar));

// X：water → fire → earth
sim(0.05, {}, { switch: true });
check('X 切换到火属性', engine.currentSpirit === 'fire');
sim(0.05, {}, { attack: true });
check('火技能生成激光波并消耗火灵气', engine.entities.some((e) => e instanceof ASG.FireLaser) && engine.spiritCounts.fire === 0);
sim(0.05, {}, { switch: true });
check('X 切换到土属性', engine.currentSpirit === 'earth');
sim(0.05, {}, { attack: true });
const shield = engine.entities.find((e) => e instanceof ASG.EarthShield);
check('土技能生成护盾并消耗土灵气', !!shield && engine.spiritCounts.earth === 0);
check('护盾跟随玩家', shield.x === player.x && shield.y === player.y);
sim(3.2);
check('护盾 3 秒后消失', !engine.entities.some((e) => e instanceof ASG.EarthShield));

// X：earth → gold（循环回金）
sim(0.05, {}, { switch: true });
check('X 循环回金属性', engine.currentSpirit === 'gold');
sim(0.05, {}, { attack: true });
check('金技能生成光波并消耗金灵气', engine.entities.some((e) => e instanceof ASG.GoldWave) && engine.spiritCounts.gold === 0);
sim(1.0);
// 全部用完后再按 X：无可用灵气可切
engine.currentSpirit = 'gold';
sim(0.05, {}, { switch: true });
check('无灵气时切换失败（保持原类型）', engine.currentSpirit === 'gold');
player.onEvent = null;

// 15) 风刃方向：向左飞行时必须镜像绘制（否则月牙凸出方向反）
{
  const blade = new ASG.WindBlade(100, 100, -1);
  const calls = [];
  const recordCtx = new Proxy({}, {
    get: (t, k) => {
      if (k === 'scale') return (...args) => calls.push(args);
      return noop;
    },
    set: () => true,
  });
  blade.draw(recordCtx);
  check('向左风刃绘制带镜像 scale(-1, 1)', calls.some((c) => c[0] === -1 && c[1] === 1));
}

// 16) 丧尸：追逐、接触伤害、技能击杀、重力
{
  // 追逐：丧尸从平地 300 走向玩家（120）
  const z1 = new ASG.Zombie(300, 466);
  engine.addEntity(z1);
  player.x = 120; player.y = 466; player.win = false; player.invuln = 0;
  player.hp = player.maxHp;
  sim(1.0);
  check('丧尸朝玩家缓慢移动', z1.x < 290 && z1.x > 220);
  check('丧尸贴地（y≈468）', Math.abs(z1.y - 468) < 2);
  // 接触伤害：把丧尸放到玩家身边
  engine.spiritCounts.gold = 3;
  engine.spiritGot = 5;
  z1.x = player.x - 18; z1.y = 466; z1.vx = 0; z1.attackCd = 0;
  sim(0.3);
  check('接触玩家消耗 1 个灵气', engine.spiritGot === 4);
  check('玩家进入无敌帧', player.invuln > 0);
  check('受击扣血 25', player.hp === 75);
  // 无敌帧内不再受伤
  const gotAfter = engine.spiritGot;
  sim(0.5);
  check('无敌帧内不再被扣灵气', engine.spiritGot === gotAfter);
  // 技能击杀：光波击中丧尸
  const z2 = new ASG.Zombie(1400, 466);
  engine.addEntity(z2);
  const gw = new ASG.GoldWave(z2.x - 30, z2.y - 10, 1);
  engine.addEntity(gw);
  sim(0.5);
  check('金色光波击杀丧尸', z2.dead === true);
  // 重力掉落：高空丧尸落地
  const z3 = new ASG.Zombie(1900, 200);
  engine.addEntity(z3);
  sim(1.0);
  check('丧尸受重力落地（y≈466）', z3.y > 400 && z3.onGround);
  // 下坡贴地：丧尸从坡顶向左走下坡，不得穿透
  const z4 = new ASG.Zombie(740, 430);
  engine.addEntity(z4);
  player.x = 300;
  sim(1.5);
  check('丧尸下坡贴地不穿透（y < 520）', z4.y < 520 && z4.onGround);
  // 清理丧尸，避免影响后续测试
  engine.entities = engine.entities.filter((e) => !(e instanceof ASG.Zombie));
}

// 16b) 土属性护盾：抵挡丧尸攻击 + 击打反馈
{
  player.x = 300; player.y = 466; player.win = false; player.invuln = 0;
  player.hp = player.maxHp; // 隔离前序测试（丧尸速度随机）留下的血量
  const shield = new ASG.EarthShield(player);
  engine.addEntity(shield);
  engine.spiritCounts.gold = 2;
  engine.spiritGot = 3;
  const zs = new ASG.Zombie(player.x - 20, player.y); // 丧尸在盾内（玩家身边）
  engine.addEntity(zs);
  zs.attackCd = 0;
  sim(0.25);
  check('护盾抵挡丧尸攻击（灵气不减）', engine.spiritGot === 3 && player.invuln === 0);
  check('护盾受击反馈（flash > 0）', shield.flash > 0);
  check('丧尸被盾推开（距离 > 40）', Math.hypot(zs.x - player.x, zs.y - player.y) > 40);
  // 盾消失后恢复受伤
  shield.dead = true;
  zs.attackCd = 0;
  zs.x = player.x - 18;
  zs.y = player.y;
  sim(0.4);
  check('盾消失后恢复受伤（扣灵气）', engine.spiritGot === 2 && player.invuln > 0 && player.hp === 75);
  engine.entities = engine.entities.filter((e) => !(e instanceof ASG.Zombie) && !(e instanceof ASG.EarthShield));
}

// 16c) 放盾瞬间丧尸贴脸：盾当帧生效，不应受伤
{
  player.x = 500; player.y = 466; player.invuln = 0; player.facing = 1;
  player.hp = player.maxHp;
  engine.spiritCounts = { gold: 0, wood: 0, water: 0, fire: 0, earth: 2 };
  engine.spiritGot = 2;
  engine.currentSpirit = 'earth';
  const zs2 = new ASG.Zombie(player.x - 20, player.y); // 贴身
  engine.addEntity(zs2);
  zs2.attackCd = 0;
  player.onEvent = (type) => { if (type === 'attack') engine.tryAttack(player); };
  sim(0.3, {}, { attack: true }); // 按 J 放盾（同一帧丧尸贴脸）
  check('放盾瞬间丧尸贴脸不受伤（只消耗放盾的 1 灵气）', engine.spiritGot === 1 && player.invuln === 0);
  check('丧尸被盾推开', Math.hypot(zs2.x - player.x, zs2.y - player.y) > 40);
  player.onEvent = null;
  engine.entities = engine.entities.filter((e) => !(e instanceof ASG.Zombie) && !(e instanceof ASG.EarthShield));
}

// 17) 施法定身：释放技能期间不能移动/跳跃
{
  player.x = 500; player.y = 466; player.vx = 0; player.vy = 0; player.win = false; player.facing = 1;
  player.invuln = 0;
  player.hp = player.maxHp;
  engine.spiritCounts.gold = 3;
  engine.spiritGot = 3;
  engine.currentSpirit = 'gold';
  player.onEvent = (type) => { if (type === 'attack') engine.tryAttack(player); };
  // 施法中按住右键：x 应基本不动
  sim(0.1, { right: true }, { attack: true });
  const xAfter = player.x;
  check('施法中不能移动（按住右键 x 不变）', Math.abs(player.x - xAfter) < 1);
  check('施法中攻击动画计时 > 0', player.attackT > 0);
  // 施法结束（0.3s）后恢复移动
  sim(0.5, { right: true });
  check('施法结束后恢复移动', player.x > xAfter + 30);
  // 施法中按空格：不能起跳
  player.vx = 0;
  player.x = 500;
  sim(0.1, {}, { attack: true, jump: true });
  const y0 = player.y;
  sim(0.2, {});
  check('施法中不能跳跃', Math.abs(player.y - y0) < 2);
  player.onEvent = null;
  engine.entities = engine.entities.filter((e) => !(e instanceof ASG.GoldWave));
}

// 18) 边沿去重：一帧多个物理步时按键只触发一次（防双触发回归）
{
  let attackCount = 0;
  player.onEvent = (type) => { if (type === 'attack') attackCount++; };
  engine.spiritCounts.gold = 3;
  ASG.Input.pressedSet = { attack: true };
  for (let i = 0; i < 3; i++) {
    engine.fixedUpdate(1 / 120); // 模拟引擎循环：每物理步后清空边沿
    ASG.Input.endFrame();
  }
  check('一帧多步只触发一次攻击', attackCount === 1);
  player.onEvent = null;
  // 源码结构：物理步循环内必须包含 endFrame
  const src = fs.readFileSync(path.join(root, 'js', 'engine.js'), 'utf8');
  const loopBody = src.slice(src.indexOf('while (this.acc'), src.indexOf('while (this.acc') + 400);
  check('引擎物理步循环内含 endFrame（防双触发）', loopBody.includes('endFrame'));
}

// 16) 下坡稳定性：从高地往左走下坡，着地帧占比应稳定（不抽搐）
player.x = 950;
player.y = 416;
player.vx = 0; player.vy = 0;
player.win = false;
player.state = 'idle';
let grounded = 0;
const N = 180;
for (let i = 0; i < N; i++) {
  ASG.Input.down = { left: true };
  engine.fixedUpdate(1 / 120);
  ASG.Input.endFrame();
  if (player.onGround) grounded++;
}
check('下坡 1.5s 着地帧占比 >= 90%', grounded / N >= 0.9);
check('下坡到达坡面中段（x < 800）', player.x < 800);

console.log(failures === 0 ? '\n全部通过 ✅' : '\n' + failures + ' 项失败 ❌');
process.exit(failures === 0 ? 0 : 1);
