#!/usr/bin/env node
'use strict';

// 可选的跨浏览器集成测试。通过 Playwright 在内存中提供本站文件，无需启动服务器。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const playwright = require('playwright');
const target = process.argv[2] || 'chromium';
assert.ok(['chromium', 'firefox', 'webkit'].includes(target));
const replay = require('./routes');
const { createGame } = require('./harness');
const build = require('./build');
const root = path.join(__dirname, '..');
const errors = [];

async function open(browser, { mobile = false, standalone = false, live = false, params = '' } = {}) {
  const page = await browser.newPage({
    locale: 'zh-CN', hasTouch: mobile, isMobile: mobile && target !== 'firefox', reducedMotion: 'reduce',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1) || 'index.html';
    if (url.origin !== 'http://localhost' || !/^(index\.html|(js|css|art)\/[\w.-]+)$/.test(file) ||
        (standalone && file !== 'index.html')) {
      errors.push('意外的资源请求 ' + url.href);
      return route.abort();
    }
    if (standalone) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: build() });
    return route.fulfill({ path: path.join(root, file) });
  });
  await page.goto('http://localhost/' + params);
  if (!live) await page.evaluate(() => {
    const g = window.__ASG_engine;
    g.stop();
    g.render();
    window.advance = seconds => {
      for (let i = 0; i < Math.round(seconds / g.step); i++) g.advance(g.step);
      g.render();
      g.onFrame();
    };
  });
  assert.ok(await page.locator('h1 img').evaluate(img => img.complete && img.naturalWidth > 0));
  return page;
}

async function state(page, expected) {
  assert.equal(await page.locator('body').getAttribute('data-state'), expected);
  assert.equal(await page.evaluate(() => window.__ASG_engine.state), expected);
}

// 其余场景按固定步精确重放。此处保留浏览器原生帧循环，验证启动、渲染和暂停。
async function liveLoop(browser) {
  const page = await open(browser, { live: true, standalone: true });
  await page.waitForFunction(() => !window.__ASG_engine.needsRender);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => window.__ASG_engine.time > 0);
  await page.keyboard.down('KeyD');
  await page.waitForFunction(() => window.__ASG_engine.collected >= 1);
  await page.keyboard.up('KeyD');
  await page.keyboard.press('KeyP');
  await state(page, 'paused');
  const paused = await page.evaluate(() => window.__ASG_engine.elapsed);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => window.__ASG_engine.particles.reducedMotion && !window.__ASG_engine.needsRender);
  assert.equal(await page.evaluate(() => window.__ASG_engine.elapsed), paused);
  await page.keyboard.press('KeyP');
  await page.waitForFunction(t => window.__ASG_engine.elapsed > t, paused);
  await page.close();
  console.log('✓ 真实帧循环、运行中切换减少动态效果、暂停和继续');
}

async function menus(browser) {
  const page = await open(browser);
  await state(page, 'title');
  // 选关缩略图直接绘制，不能让主场景的视差图层失效。
  await page.evaluate(() => {
    const proto = ASG.Landscape.Layer.prototype;
    const original = proto.paint;
    let paints = 0;
    proto.paint = function (...args) { paints++; return original.apply(this, args); };
    window.endPaintCount = () => { proto.paint = original; return paints; };
  });
  await page.click('[data-action="chapters"]');
  assert.equal(await page.locator('#chapter-list button:disabled').count(), 2);
  const paints = await page.evaluate(() => {
    window.__ASG_engine.render();
    return window.endPaintCount();
  });
  assert.equal(paints, 0);
  assert.ok(await page.locator('#chapter-list canvas').evaluateAll(tiles =>
    tiles.length === 3 && tiles.every(c => c.getContext('2d').getImageData(10, 10, 1, 1).data[3] === 255)));
  await page.keyboard.press('Escape');
  await page.click('#title [data-action="help"]');
  assert.equal(await page.locator('#spell-list li').count(), 5);
  await page.keyboard.press('ArrowUp');
  assert.ok(await page.evaluate(() => !ASG.Input.pressed('jump')));
  await page.keyboard.press('Enter');
  assert.ok(!await page.locator('#panel').isVisible());
  await page.focus('.start');
  await page.keyboard.press('Enter');
  await state(page, 'playing');
  await page.keyboard.down('KeyD');
  await page.evaluate(() => window.advance(1));
  await page.keyboard.up('KeyD');
  assert.equal(await page.locator('#collected').innerText(), '2 / 12');
  await page.click('#inventory [data-key=wood]');
  await page.evaluate(() => window.advance(0.02));
  assert.equal(await page.locator('#inventory .active').getAttribute('data-key'), 'wood');
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyJ');
  await page.evaluate(() => window.advance(0.02));
  assert.equal(await page.evaluate(() => window.__ASG_engine.spiritCounts.gold), 0);
  // 焦点切到暂停菜单时，持续的跳跃输入不能触发默认的「继续游戏」。
  await page.keyboard.down('Space');
  await page.keyboard.press('Escape');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await state(page, 'paused');
  assert.ok(await page.locator('#map').isVisible());
  await page.evaluate(() => document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, repeat: true, cancelable: true })));
  await state(page, 'paused');
  await page.click('#music');
  await page.click('#ghost');
  await page.click('#summary [data-action=help]');
  await page.keyboard.press('Escape');
  await state(page, 'paused');
  await page.keyboard.press('Escape');
  await state(page, 'playing');
  await page.click('#audio');
  await page.keyboard.down('KeyD');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('KeyD');
  await state(page, 'paused');
  await page.click('#continue');
  assert.ok(await page.evaluate(() => !ASG.Input.isDown('right')));
  await page.keyboard.press('KeyR');
  await page.evaluate(() => window.advance(0.02));
  assert.equal(await page.locator('#collected').innerText(), '0 / 12');
  await page.keyboard.down('KeyD');
  await page.evaluate(() => window.advance(30));
  await page.keyboard.up('KeyD');
  await state(page, 'lost');
  await page.keyboard.press('Space');
  await state(page, 'playing');
  await page.reload();
  assert.ok(await page.evaluate(() => ASG.Sfx.muted && !ASG.Music.enabled && !window.__ASG_engine.showGhost));
  await page.close();
  console.log('✓ 菜单、快捷键、技能栏、失焦暂停、死亡重试与偏好记忆');
}

// 用物理套件验证过的路线生成按键变化序列，在真实页面派发键盘事件，逐步模拟同一次游玩。
function recording(index, game) {
  const changes = [];
  const codes = { right: 'KeyD', left: 'KeyA', jump: 'Space', melee: 'KeyH', attack: 'KeyJ', switch: 'KeyX' };
  let frames = 0;
  const previous = {};
  replay(index, 0, (tick, held, pressed) => {
    for (const [key, code] of Object.entries(codes)) {
      const down = !!(held[key] || pressed[key]);
      if (down !== !!previous[key]) changes.push([tick, code, down]);
      previous[key] = down;
    }
    frames++;
  }, game);
  return { changes, frames };
}

async function runChapters(page, trial) {
  const simulation = trial ? createGame() : undefined;
  simulation?.startTrial();
  await page.click('.start');
  for (let index = 0; index < 3; index++) {
    if (index) {
      simulation?.nextChapter();
      await page.click('#continue');
    }
    await state(page, 'playing');
    const result = await page.evaluate(({ changes, frames }) => {
      const g = window.__ASG_engine;
      let next = 0;
      for (let tick = 0; tick < frames; tick++) {
        while (changes[next]?.[0] === tick) {
          const [, code, down] = changes[next++];
          document.activeElement.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup',
            { code, bubbles: true, cancelable: true }));
        }
        g.advance(g.step);
        if (tick % 120 === 0) { g.onFrame(); g.render(); }
      }
      g.render();
      return [g.world.levelIndex, g.collected, g.kills, !!g.ghost?.available];
    }, recording(index, simulation));
    const counts = trial ? [[12, 28, 48], [4, 11, 21]] : [[12, 16, 20], [4, 7, 10]];
    assert.deepEqual(result, [index, counts[0][index], counts[1][index], !trial]);
    await state(page, 'won');
    if (trial && index < 2) assert.ok(!await page.locator('#achievements').isVisible());
    else assert.equal(await page.locator('#achievements .earned').count(), 3);
  }
}

async function campaign(browser) {
  const page = await open(browser, { standalone: true });
  await page.keyboard.press('KeyM');
  await runChapters(page, false);
  await page.waitForFunction(() => localStorage.getItem('stickline.ghost.2'));
  const before = await page.evaluate(() => localStorage.getItem(ASG.Progress.key));
  await page.click('#continue');
  assert.equal(await page.locator('#start-text').textContent(), '一命三境');
  await runChapters(page, true);
  assert.equal(await page.locator('#result-score').textContent(), '980');
  assert.equal(await page.evaluate(() => localStorage.getItem(ASG.Progress.key)), before);
  await page.reload();
  assert.match(await page.locator('#trial-note').textContent(), /980 分/);
  await page.click('[data-action=chapters]');
  assert.equal(await page.locator('#chapter-list button:enabled').count(), 3);
  assert.equal(await page.locator('.badges .earned').count(), 9);
  await page.click('#chapter-list button[data-level="2"]');
  assert.ok(await page.evaluate(() => window.__ASG_engine.ghost.available));
  await page.close();
  console.log('✓ 单文件离线包无额外请求，三章九印、连战满分、最佳路线及读档通过');
}

async function touch(browser) {
  const page = await open(browser, { mobile: true });
  const cdp = target === 'chromium' ? await page.context().newCDPSession(page) : null;
  const dispatch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await page.tap('.start');
  await page.keyboard.press('KeyD');
  assert.ok(!await page.locator('#touch').isVisible());
  await page.touchscreen.tap(200, 300);
  assert.ok(await page.locator('#touch').isVisible());
  await page.tap('#pause');
  await page.tap('#summary [data-action=home]');
  const sizes = [[320, 480], [320, 568], [390, 844], [480, 320], [568, 320], [844, 390], [1024, 768]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const title = await page.locator('h1').boundingBox();
    assert.ok(title.x >= 0 && title.x + title.width <= width);
    await page.tap('.start');
    await page.evaluate(() => window.advance(.02));
    const hud = await page.locator('#player-info').boundingBox();
    const journey = await page.locator('#journey').boundingBox();
    assert.ok(hud.x + hud.width <= journey.x, '生命与进度栏不重叠');
    const points = await page.locator('#touch button').evaluateAll(buttons => buttons.map((b, i) => {
      const rect = b.getBoundingClientRect();
      return { key: b.dataset.act, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
        fits: rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.y >= 0 &&
          rect.right <= innerWidth && rect.bottom <= innerHeight, id: i + 1 };
    }));
    assert.equal(points.length, 6);
    assert.ok(points.every(p => p.fits));
    const active = points.filter(p => ['right', 'melee', 'jump'].includes(p.key));
    if (cdp) {
      await dispatch('touchStart', active.map(({ x, y, id }) => ({ x, y, id })));
      await page.waitForFunction(() => document.querySelectorAll('#touch .is-down').length === 3);
      await page.evaluate(() => window.advance(0.1));
      assert.ok(await page.evaluate(() => window.__ASG_player.vx > 0 &&
        window.__ASG_player.vy < 0 && !!window.__ASG_player.swing));
      await dispatch('touchCancel');
      // CDP 可能先返回，再由浏览器派发三次 pointercancel。等待输入和视觉状态一起释放。
      await page.waitForFunction(() => !document.querySelector('#touch .is-down') &&
        ['right', 'melee', 'jump'].every(key => !ASG.Input.isDown(key)));
    } else {
      await page.tap('#touch [data-act=jump]');
      await page.evaluate(() => window.advance(0.1));
      assert.ok(await page.evaluate(() => window.__ASG_player.vy < 0));
    }
    assert.equal(await page.locator('#touch .is-down').count(), 0);
    await page.tap('#pause');
    await state(page, 'paused');
    assert.ok(await page.locator('#panel').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.tap('[data-action=retry]');
    await state(page, 'playing');
    await page.tap('#pause');
    await page.tap('#summary [data-action=home]');
    await state(page, 'title');
  }
  await page.close();
  console.log('✓ ' + sizes.length + ' 种触屏布局、' + (cdp ? '三指输入、中断清理' : '轻触跳跃') + '、暂停和重开');
}

// 无需物理手柄。使用标准映射的轴与按钮快照，覆盖页面焦点、长按与拔出。
async function gamepad(browser) {
  const page = await open(browser);
  const result = await page.evaluate(() => {
    const g = window.__ASG_engine;
    const pad = { mapping: 'standard', connected: true, index: 0 };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
    const poll = (buttons = [], axis = 0) => {
      pad.buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: buttons.includes(i) }));
      pad.axes = [axis, 0];
      g.beforeFrame();
      g.advance(g.step);
    };
    const press = n => { poll([n]); poll(); };
    press(15);                  // 标题右移至章节选择
    press(0);
    const chapterOpen = document.getElementById('panel').open;
    press(1);                  // 退回标题
    press(14);
    press(0);
    const started = g.state === 'playing' && g.player.onGround;
    poll([2], 0.6);
    for (let i = 0; i < 120; i++) poll([2], 0.38);
    const run = g.player.vx > 0 && !!g.player.swing && g.collected === 2;
    poll([], 0.2);
    const centered = !g.input.isDown('right');
    press(5);
    const equip = g.currentSpirit;
    press(3);
    const cast = g.spiritCounts.wood === 0 && g.spiritCounts.gold === 1;
    press(9);
    const paused = g.state === 'paused';
    press(1);
    const resumed = g.state === 'playing';
    for (let i = 0; i < 45; i++) poll();
    press(0);
    const jumped = g.player.vy < 0;
    poll([], -0.9);
    pad.connected = false;
    poll();
    return { chapterOpen, started, run, centered, equip, cast, paused, resumed, jumped,
      unplugged: g.state === 'paused' && !g.input.isDown('left') };
  });
  assert.deepEqual(result, { chapterOpen: true, started: true, run: true, centered: true,
    equip: 'wood', cast: true, paused: true, resumed: true, jumped: true, unplugged: true });
  await page.close();
  console.log('✓ 模拟标准手柄导航、摇杆回中、招式、暂停和断开');
}

async function demo(browser) {
  const page = await open(browser, { params: '?demo=1&probe=1' });
  await page.evaluate(() => window.advance(20));
  await state(page, 'won');
  assert.equal(await page.evaluate(() => localStorage.getItem(ASG.Progress.key)), null);
  await page.waitForSelector('#probe-out', { state: 'attached' });
  const probe = JSON.parse(await page.locator('#probe-out').textContent());
  assert.ok(probe.whiteCount > 100 && probe.darkPct > 0);
  await page.click('#continue');
  assert.ok(await page.evaluate(() => !window.__ASG_engine.demoInput));
  await page.close();
  console.log('✓ 像素读回、演示通关和存档隔离');
}

(async () => {
  const executablePath = process.env[target.toUpperCase() + '_PATH'] ||
    (target === 'chromium' && fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await playwright[target].launch({ executablePath });
  console.log(target, browser.version());
  try {
    await liveLoop(browser);
    await menus(browser);
    await campaign(browser);
    await touch(browser);
    await gamepad(browser);
    await demo(browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
