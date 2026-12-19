#!/usr/bin/env node
'use strict';

// 可选 Chromium 集成测试。通过 Playwright 在内存中提供本站文件，无需启动服务器。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const playwright = require('playwright');
const target = process.argv[2] || 'chromium';
assert.ok(['chromium', 'firefox', 'webkit'].includes(target));
const replay = require('./routes');
const build = require('./build');
const root = path.join(__dirname, '..');
const errors = [];

async function open(browser, { mobile = false, standalone = false, params = '' } = {}) {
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
  await page.evaluate(() => {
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

async function menus(browser) {
  const page = await open(browser);
  await state(page, 'title');
  await page.click('[data-action="chapters"]');
  assert.equal(await page.locator('#chapter-list button:disabled').count(), 2);
  await page.keyboard.press('Escape');
  await page.click('#title [data-action="help"]');
  assert.equal(await page.locator('#spell-list li').count(), 5);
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
  await page.keyboard.press('Escape');
  await state(page, 'paused');
  assert.ok(await page.locator('#map').isVisible());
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
  await page.click('#continue');
  await state(page, 'playing');
  await page.reload();
  assert.ok(await page.evaluate(() => ASG.Sfx.muted && !ASG.Music.enabled && !window.__ASG_engine.showGhost));
  await page.close();
  console.log('✓ 菜单、快捷键、技能栏、失焦暂停、死亡重试与偏好记忆');
}

// 用物理套件验证过的路线生成按键变化序列，在真实页面派发键盘事件，逐步模拟同一次游玩。
function recording(index) {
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
  });
  return { changes, frames };
}

async function campaign(browser) {
  const page = await open(browser, { standalone: true });
  await page.keyboard.press('KeyM');
  await page.click('.start');
  for (let index = 0; index < 3; index++) {
    if (index) await page.click('#continue');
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
      return [g.world.levelIndex, g.collected, g.kills, g.ghost.available];
    }, recording(index));
    assert.deepEqual(result, [index, [12, 16, 20][index], [4, 7, 10][index], true]);
    await state(page, 'won');
    assert.equal(await page.locator('#achievements .earned').count(), 3);
  }
  await page.waitForFunction(() => localStorage.getItem('stickline.ghost.2'));
  await page.reload();
  await page.click('[data-action=chapters]');
  assert.equal(await page.locator('#chapter-list button:enabled').count(), 3);
  assert.equal(await page.locator('.badges .earned').count(), 9);
  await page.click('#chapter-list button[data-level="2"]');
  assert.ok(await page.evaluate(() => window.__ASG_engine.ghost.available));
  await page.close();
  console.log('✓ 单文件离线包无额外请求，三章九印、最佳路线及读档通过');
}

async function touch(browser) {
  const page = await open(browser, { mobile: true });
  const cdp = target === 'chromium' ? await page.context().newCDPSession(page) : null;
  const dispatch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await page.tap('.start');
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.advance(.02));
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
      await page.evaluate(() => window.advance(0.1));
      assert.ok(await page.evaluate(() => window.__ASG_player.vx > 0 &&
        window.__ASG_player.vy < 0 && !!window.__ASG_player.swing));
      await dispatch('touchCancel');
    } else {
      await page.tap('#touch [data-act=jump]');
      await page.evaluate(() => window.advance(0.1));
      assert.ok(await page.evaluate(() => window.__ASG_player.vy < 0));
    }
    assert.equal(await page.locator('#touch .is-down').count(), 0);
    await page.tap('#pause');
    await state(page, 'paused');
    await page.tap('[data-action=retry]');
    await state(page, 'playing');
  }
  await page.close();
  console.log('✓ 五种触屏尺寸的' + (cdp ? '三指输入、中断清理' : '轻触跳跃') + '、暂停和重开');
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
    await menus(browser);
    await campaign(browser);
    await touch(browser);
    await demo(browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
