# STICKLINE · 2D 横版火柴人游戏原型

一个**可扩展**的 2D 横版游戏原型：主角是**四肢可动（双骨骼 IK 程序化动画）**的火柴人，
场景完全由**简单线条**构成。纯原生 Canvas 2D，无任何依赖、无美术素材，
直接双击 `index.html` 即可在浏览器里玩。

![运行预览](docs/preview.png)

---

## 快速开始

```bash
# 方式一：直接双击 index.html（本地 file:// 即可运行）
# 方式二：起个静态服务器
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

跑一下无头冒烟测试（不需要浏览器，验证物理与玩法逻辑）：

```bash
node scripts/smoke.js
```

## 操作

| 按键 | 功能 |
| --- | --- |
| ← → / A D | 左右移动 |
| 空格 / ↑ / W / K | 跳跃（短按跳矮、长按跳高） |
| X | 切换当前灵气（在已收集的五行间循环） |
| J | 释放当前灵气技能：金=圆形光波 · 木=月牙风刃 · 水=天降冰锥 · 火=激光波 · 土=护盾（可击杀丧尸；土盾物理抵挡丧尸并带击打反馈） |
| R | 重置关卡 |
| F | 调试面板（状态、命中盒、FPS） |
| M | 静音 |
| （触屏） | 自动显示虚拟按键 |

游戏目标：一路向右，跳过浮空平台、收集 12 枚**五色灵气**（金木水火土），击杀挡路的**丧尸**，
抵达 GOAL 旗帜。左上角的**灵气环**实时显示火柴人的灵气值（中心数字）与灵气成分（环上的五色分段 + 下方五行计数），
旁边的**血量半圆环**显示生命值（受击 -25，归零死亡并重置关卡；颜色随血量 绿→黄→红）。

---

## 架构

```
index.html           入口（经典 script 按依赖顺序加载，file:// 可直接打开）
css/style.css        全屏画布 + 触屏按键
js/
  math.js            clamp / lerp / 双骨骼 IK 求解器
  input.js           键盘 + 触屏虚拟按键（动作绑定表）
  camera.js          横版卷轴相机（平滑跟随 + 边界钳制）
  sfx.js             WebAudio 合成音效（跳跃/落地/灵气/通关）
  particles.js       粒子系统（尘土 / 灵气闪光 / 彩带）
  stickman.js        主角：程序化姿态 + IK 四肢动画 + 平台物理
  scene.js           线段场景 + 装饰工厂 + 五色灵气实体 + 碰撞查询
  wave.js            攻击技能实体：金色光波
  skills.js          五行技能实体：月牙风刃 / 冰锥 / 激光波 / 护盾（技能 = 实体，照此扩展）
  enemy.js           敌人：丧尸火柴人（追逐 / 接触伤害 / 可被技能击杀）
  engine.js          引擎：固定步长主循环 / 实体注册表 / HUD / 调试
  main.js            组装接线（按键、世界、事件→音效/粒子）
scripts/smoke.js     无头冒烟测试
```

核心设计：

- **固定步长主循环**：物理以 120Hz 固定步长推进，渲染按 RAF，帧率波动不影响手感与碰撞。
- **实体注册表**：任何对象只要提供 `update(dt, engine)` 和/或 `draw(ctx, engine)`，
  就能 `engine.addEntity(obj)` 加入游戏 —— 灵气实体就是最小示例。
- **线段物理**：地形是一堆线段，主角是圆。圆 vs 线段求最近点 + 法向推出，
  天然支持平地、缓坡、平台、顶头、撞墙。
- **程序化动画**：每个状态只定义"手和脚该放哪"，膝盖/肘由 2-bone IK 解出，
  所以火柴人永远"踩"在地面上、动作连贯。
- **事件系统**：主角把 `jump / land / step / win / attack` 抛给 `player.onEvent`，
  玩法逻辑（音效、粒子、计分、技能消耗）在 `main.js` 一处接线，互不耦合。
- **技能系统**：`X` 切换当前灵气（`engine.switchSpirit`），`J` 释放技能
  （`engine.tryAttack` 按五行分发到 `GoldWave / WindBlade / IcePillar / FirePillar / EarthShield`）
  —— 新技能 = 新实体 + switch 里一个 case。

---

## 扩展指南（这就是本原型存在的意义）

### 1. 加一个新实体（比如敌人）

```js
// 任意文件，甚至 main.js 里直接写：
class WalkerEnemy {
  constructor(x, y) { this.x = x; this.y = y; this.t = 0; }
  update(dt, engine) {
    this.t += dt;
    this.x += 60 * dt;                    // 朝右走
    this.y = Math.sin(this.t * 3) * 4;    // 上下浮动
    // 碰到主角 → 重置关卡（示例）
    const p = engine.player;
    if (Math.hypot(p.x - this.x, p.y - this.y) < 24) engine.reset();
  }
  draw(ctx) {
    // 用线条画个"！"或小幽灵，几行代码
    ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(this.x, this.y, 10, 0, Math.PI * 2); ctx.stroke();
  }
}
engine.addEntity(new WalkerEnemy(900, 400));   // 一行接入
```

### 2. 改地形 / 加平台

打开 `js/scene.js` 的 `build()`，加一行就是一块新地形：

```js
this.seg(1050, 330, 1300, 330); // 平台
this.seg(0, 480, 520, 480);     // 地面
// 任意形状：斜坡、墙、浮空岛，都是线段
```

### 3. 加装饰

```js
world.add(ASG.Scene.tree(300, 480));        // 现成工厂
world.add({ draw(ctx) { /* 画什么都行 */ } }); // 或完全自定义
```

### 4. 给火柴人加新动作（滑铲 / 挥拳 / 跳舞）

在 `js/stickman.js` 的 `computePose()` switch 里加一个 case，
只需定义手脚目标点，IK 自动处理关节弯曲：

```js
case 'dance':  // 前提：state 被某处置为 'dance'
  f1 = { x: 6 + Math.sin(this.time * 8) * 6, y: groundOff - 6 };
  f2 = { x: -6 + Math.sin(this.time * 8) * 6, y: groundOff - 6 };
  h1 = { x: 8, y: -20 }; h2 = { x: -6, y: -20 };
  break;
```

### 5. 加按键 / 改手感

```js
ASG.Input.bind('dash', 'ShiftLeft');        // main.js：新动作
// 手感：改 stickman.js 里 this.physics 的一组数值
```

### 6. 加粒子效果

```js
engine.particles.burst(x, y, { n: 20, speed: 200, color: '#7fb2ff', shape: 'rect' });
```

---

## 后续路线（原型之外）

- [ ] 敌人 AI 与受击/无敌帧、血量与 HUD 血条
- [ ] 关卡数据外置为 JSON（场景 = 数据，引擎 = 代码，彻底解耦）
- [ ] 二段跳 / 冲刺 / 蹬墙跳等新动作（动画状态机已就绪）
- [ ] 存档、关卡切换、Boss
- [ ] 移植原生端：引擎只依赖"画布上下文 + 输入"，不碰 DOM，可平移到其他渲染层

## 技术备注

- 物理步长 1/120s，重力 1500px/s²，跳跃初速 620px/s（跳高约 128px，平台高差按此设计）
- 碰撞为"圆 vs 线段"，先 X 后 Y 两次解析，斜坡与平台下沿天然成立
- 全部使用经典 script（非 ES module），保证 `file://` 双击可用
