/** 只在此处连接浏览器生命周期。使用经典脚本，支持直接打开 index.html。 */
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search);
  const engine = new ASG.Engine(document.getElementById('game'));
  const input = engine.input;

  const ui = new ASG.UI(engine, new ASG.Progress());
  const controller = new ASG.Controller(engine, ui);
  engine.beforeFrame = () => controller.poll();
  engine.onFrame = () => {
    ASG.Music.update(engine);
    ui.hud.update(engine);
  };
  input.init();
  input.bind('left', 'ArrowLeft', 'KeyA');
  input.bind('right', 'ArrowRight', 'KeyD');
  input.bind('jump', 'Space', 'ArrowUp', 'KeyW', 'KeyK');
  input.bind('reset', 'KeyR');
  input.bind('debug', 'KeyF');
  input.bind('attack', 'KeyJ');
  input.bind('switch', 'KeyX');
  input.bind('melee', 'KeyH');
  ASG.Spirit.order.forEach((key, i) => input.bind('equip-' + key, 'Digit' + (i + 1), 'Numpad' + (i + 1)));
  ASG.Touch.init(document.getElementById('touch'), engine);

  const unlock = e => { if (e.isTrusted) engine.sfx.ensure(); };
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('pointerup', unlock, true);
  window.addEventListener('resize', () => engine.resize());
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', event => {
    engine.reducedMotion = engine.particles.reducedMotion = event.matches;
    engine.needsRender = true;
  });
  const pause = () => {
    ASG.Music.stop();
    if (engine.state === 'playing') engine.setState('paused');
  };
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });

  engine.loadLevel(0, params.has('demo') || params.has('probe') ? 'playing' : 'title');
  if (params.has('demo')) {
    // 演示和正常游玩走同一套输入与物理。重开撤销演示，演示成绩不写存档。
    engine.demoInput = (controls, x) => {
      controls.setVirtual('right', true);
      controls.setVirtual('melee', true);
      controls.setVirtual('jump', ASG.Levels[0].demoJumps.some(at => x >= at && x < at + 92));
    };
  }

  window.__ASG_engine = engine;
  Object.defineProperty(window, '__ASG_player', { get: () => engine.player });
  engine.start();
  if (params.has('probe')) setTimeout(() => reportCanvas(engine), 1500);
});

// 保留 ?probe=1 的画布读回接口。正常游戏不读取像素。
function reportCanvas(engine) {
  const { width: w, height: h } = engine.canvas;
  const pixels = engine.ctx.getImageData(0, 0, w, h).data;
  let dark = 0, gold = 0, white = 0;
  let minX = w, maxX = 0, minY = h, maxY = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    if (r < 30 && g < 30 && b < 40) dark++;
    if (r > 200 && g > 150 && b < 130) gold++;
    if (r > 215 && g > 205 && b > 180) {
      white++;
      const x = i / 4 % w, y = Math.floor(i / 4 / w);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const out = document.createElement('output');
  const percent = n => +(100 * n / (w * h)).toFixed(2);
  const p = engine.player;
  out.id = 'probe-out';
  out.hidden = true;
  out.textContent = JSON.stringify({
    w, h, darkPct: percent(dark), goldPct: percent(gold), whitePct: percent(white),
    whiteCount: white, whiteBox: white ? [minX, minY, maxX, maxY] : null,
    engineTime: +engine.time.toFixed(2), player: [Math.round(p.x), Math.round(p.y), p.state],
    fps: engine.fps,
  });
  document.body.append(out);
}
