/* ============================================================
 * main.js — 启动：组装 输入 → 引擎 → 世界 → 主角，挂载事件
 * ============================================================ */
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search);
  const canvas = document.getElementById('game');
  const engine = new ASG.Engine(canvas);

  // —— 按键绑定（扩展点：改键 / 加键）——
  ASG.Input.init();
  ASG.Input.bind('left', 'ArrowLeft', 'KeyA');
  ASG.Input.bind('right', 'ArrowRight', 'KeyD');
  ASG.Input.bind('jump', 'Space', 'ArrowUp', 'KeyW', 'KeyK');
  ASG.Input.bind('reset', 'KeyR');
  ASG.Input.bind('debug', 'KeyF');
  ASG.Input.bind('mute', 'KeyM');
  ASG.Input.bind('attack', 'KeyJ');
  ASG.Input.bind('switch', 'KeyX');

  // —— 世界与主角 ——
  const world = new ASG.Scene().build();
  const player = new ASG.Stickman(world.spawn.x, world.spawn.y);
  engine.world = world;
  engine.player = player;
  engine.addEntity(player);
  for (const s of world.spirits) engine.addEntity(s);
  engine.spiritTotal = world.spirits.length;

  // —— 敌人：丧尸火柴人（会缓慢追逐玩家，技能可击杀）——
  engine.addEntity(new ASG.Zombie(680, 430));
  engine.addEntity(new ASG.Zombie(1250, 418));
  engine.addEntity(new ASG.Zombie(1850, 418));
  engine.addEntity(new ASG.Zombie(2750, 418));

  // —— 事件 → 音效 / 粒子（扩展点：在这里挂新玩法）——
  player.onEvent = (type, data) => {
    switch (type) {
      case 'jump':
        engine.sfx.jump();
        engine.particles.dust(player.x, player.y + player.r, 6, 90);
        break;
      case 'land':
        engine.sfx.land();
        engine.particles.dust(player.x, player.y + player.r, 8, 120);
        break;
      case 'step':
        engine.particles.dust(player.x - player.facing * 8, player.y + player.r, 3, 60);
        break;
      case 'win':
        engine.sfx.win();
        engine.particles.confetti(player.x, player.y - 24);
        break;
      case 'attack':
        engine.tryAttack(player);
        break;
    }
  };

  // —— 触屏按钮（桌面端自动隐藏）——
  setupTouch(engine);

  // —— 像素探针：?probe=1 时输出画布像素统计（无头验证用，见 scripts）——
  if (params.get('probe')) {
    setTimeout(() => {
      const ctx2 = canvas.getContext('2d');
      const W = canvas.width, H = canvas.height;
      const img = ctx2.getImageData(0, 0, W, H).data;
      let dark = 0, gold = 0, white = 0;
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      for (let i = 0; i < img.length; i += 4) {
        const r = img[i], g = img[i + 1], b = img[i + 2];
        if (r < 30 && g < 30 && b < 40) dark++;
        if (r > 200 && g > 150 && b < 130) gold++;
        if (r > 215 && g > 205 && b > 180) {
          white++;
          const x = (i / 4) % W, y = Math.floor((i / 4) / W);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      const total = W * H;
      const out = document.createElement('div');
      out.id = 'probe-out';
      out.textContent = JSON.stringify({
        w: W, h: H,
        darkPct: +(dark / total * 100).toFixed(1),
        goldPct: +(gold / total * 100).toFixed(2),
        whitePct: +(white / total * 100).toFixed(2),
        whiteCount: white,
        whiteBox: white ? [minX, minY, maxX, maxY] : null,
        engineTime: +window.__ASG_engine.time.toFixed(2),
        player: [Math.round(window.__ASG_player.x), Math.round(window.__ASG_player.y), window.__ASG_player.state],
        fps: window.__ASG_engine.fps,
      });
      document.body.appendChild(out);
    }, 1500);
  }

  // —— 演示模式：?demo=1 时自动向右跑并定期起跳（用于无头截图/录屏）——
  if (params.get('demo') !== null) {
    let cycle = 0;
    setInterval(() => {
      cycle++;
      ASG.Input.setVirtual('right', true);
      if (cycle % 2 === 0) {
        ASG.Input.setVirtual('jump', true);
        setTimeout(() => ASG.Input.setVirtual('jump', false), 320);
      }
    }, 1000);
  }

  engine.start();

  // 调试出口：?probe=1 时也输出引擎内部状态
  window.__ASG_engine = engine;
  window.__ASG_player = player;
});

function setupTouch(engine) {
  const wrap = document.getElementById('touch');
  if (!wrap) return;
  if (!('ontouchstart' in window)) {
    wrap.remove();
    return;
  }
  wrap.classList.remove('hidden');
  const set = (act, v) => {
    ASG.Input.setVirtual(act, v);
    engine.sfx.ensure();
  };
  wrap.querySelectorAll('button').forEach((b) => {
    const act = b.dataset.act;
    const down = (e) => { e.preventDefault(); set(act, true); };
    const up = (e) => { e.preventDefault(); set(act, false); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}
