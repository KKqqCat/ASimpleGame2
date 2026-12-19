# 开发与验证

## 运行方式

项目使用经典脚本。入口 [index.html](../index.html) 决定加载顺序，测试和单文件打包也读取这份顺序。运行游戏无需构建或安装 npm 包。开发时可以直接刷新页面，或从项目根目录运行 `python3 -m http.server 8000 --bind 127.0.0.1`。

| 想做的事 | 入口 |
| --- | --- |
| 自动演示第一章 | <http://127.0.0.1:8000/?demo=1>，按 R 接手，演示不会写入成绩 |
| 检查画布是否有内容 | <http://127.0.0.1:8000/?probe=1>，约 1.5 秒后读取 `document.querySelector('#probe-out').textContent` |
| 查看碰撞与帧率 | 游玩时按 F，显示碰撞圆、速度、着地状态与绘制帧率 |
| 查看当前局 | 控制台读取 `window.__ASG_engine` 和 `window.__ASG_player`，换章时玩家引用自动指向新角色 |
| 生成离线版 | `node scripts/build.js`，输出 `dist/stickline.html`，修改源码后重新生成 |

## 模块边界

| 文件 | 职责 |
| --- | --- |
| [main.js](../js/main.js) | 连接浏览器事件、输入、引擎、音频和界面 |
| [engine.js](../js/engine.js) | 单局状态、固定步更新、战斗事件、重开、连战和绘制顺序 |
| [input.js](../js/input.js)、[touch.js](../js/touch.js)、[controller.js](../js/controller.js) | 将键盘、每个触点和手柄映射到动作，释放输入时按来源区分 |
| [levels.js](../js/levels.js)、[scene.js](../js/scene.js) | 关卡定义、运行时实体、圆与线段碰撞、地面查询 |
| [stickman.js](../js/stickman.js)、[math.js](../js/math.js)、[melee.js](../js/melee.js) | 移动、跳跃缓冲、双骨骼 IK、围巾、连斩和命中判定 |
| [enemy.js](../js/enemy.js) | 追击、蓄力、突进、震地、收招及护盾碰撞 |
| [spells.js](../js/spells.js)、[wave.js](../js/wave.js)、[skills.js](../js/skills.js) | 灵术名称、说明、施法工厂和攻击实体 |
| [background.js](../js/background.js)、[scenery.js](../js/scenery.js)、[camera.js](../js/camera.js)、[particles.js](../js/particles.js) | 远景缓存、近景、镜头、粒子与得分反馈 |
| [sfx.js](../js/sfx.js)、[music.js](../js/music.js) | Web Audio 合成音效、三章配乐和首领战变奏 |
| [ui.js](../js/ui.js)、[hud.js](../js/hud.js) | 菜单流转、键盘焦点、战斗信息、暂停地图和结算 |
| [progress.js](../js/progress.js)、[ghost.js](../js/ghost.js) | 单章和连战成绩、路线采样、校验与回放 |

### 单局状态

- `title`、`playing`、`paused`、`won`、`lost` 在 `setState()` 统一切换，同时清理输入边沿和未消费的时间。暂停冻结模拟，结算只保留环境与角色收尾动作。
- `advance(seconds)` 以 1/120 秒为一步，单帧最多追算 0.1 秒。没有物理步时保留短按，在实际更新后清除按下沿。操作顺序为玩家移动、灵术与护盾、敌人伤害、移除阵亡实体、记录路线、跟随相机和判断过关。
- `time` 是本章动画时钟，`elapsed` 是计入成绩的时长。`collected` 统计拾取总量，`spiritCounts` 是库存，`spiritGot` 是库存合计。
- `reset()` 从关卡数据重建队列，已阵亡的敌人会复原。单章重开当前关，连战重开第一章。`nextChapter()` 只在通关后生效，连战保留生命、库存、装备及累计成绩。
- 主画布以世界坐标绘制，设备像素比上限为 2，像素预算约 400 万。选关缩略图直接绘制，保留主场景的视差缓存。粒子池默认最多 320 个对象。开启系统的减少动态效果后会关闭镜头震动、飘字和伤害闪屏，减少粒子数量。

### 调整关卡

在 [levels.js](../js/levels.js) 编辑相应章节。坐标原点在左上角，向右和向下为正。地面点按横坐标递增排列，覆盖出生点、敌人和山门。

| 字段 | 示例 | 含义 |
| --- | --- | --- |
| `ground` | `[[0, 480], [520, 480], [760, 430]]` | 连续地面折线 |
| `platforms` | `[840, 1080, 346]` | 单个水平平台的左端、右端和高度，允许从下方穿过 |
| `spirits` | `[995, 312, 'water']` | 单枚灵气的位置和属性 |
| `enemies` | `[3340, 'guard', 'platform']` | 敌人横坐标、类型和可选的出生平面，默认落在地面 |

角色满跳高度约 128 个世界单位。调整平台间距后，更新 [routes.js](../scripts/routes.js) 的起跳点，第一章使用关卡里的 `demoJumps`。测试从出生点开始走真实物理流程，分别在标称起跳点和前后 16 个单位处尝试全收集、全歼与登上每个平台。修改地形或敌人配置会使该章旧残影自动失效。

### 调整技能

[spells.js](../js/spells.js) 定义每种属性的显示名、玩法说明、音效和实体工厂，界面和实际施法共用这张表。修改攻击范围或寿命时，同步检查 [skills.js](../scripts/skills.js) 的双向命中、重复命中和护盾刷新用例。长时间覆盖同一目标的招式应复用同一个攻击对象，由敌人按来源去重。

## 运行测试

使用支持现代 JavaScript 的 Node.js。此版本在 Node.js 24 下验证。每组测试在独立进程中运行，互不共享浏览器模拟对象和存档。

```sh
node scripts/test.js
node scripts/routes.js
node scripts/trial.js
```

第一条执行全部回归测试。后两条可以单独检查三章路线和满分连战。

浏览器验收另需 Playwright，游戏本身不依赖它。以下命令可在临时开发环境中使用。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium firefox webkit
node scripts/browser.js chromium
node scripts/browser.js firefox
node scripts/browser.js webkit
```

验收脚本通过内存路由提供项目文件，使用隔离的浏览器上下文。可以通过 `CHROMIUM_PATH`、`FIREFOX_PATH`、`WEBKIT_PATH` 指定兼容的浏览器可执行文件。测试覆盖真实帧循环、菜单、暂停、失焦恢复、重试、存档、单文件离线包以及完整三章和连战。触屏由浏览器模拟，Chromium 另验三指组合与触摸中断。手柄测试使用标准布局的模拟按钮和摇杆快照。

[返回游戏说明](../README.md)
