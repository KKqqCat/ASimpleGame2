#!/usr/bin/env node
'use strict';

// 用真实的键盘监听器验证输入边沿、组合按键及失焦处理，不需要浏览器。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ASG = {};
const window = Object.assign(new EventTarget(), { ASG });
const document = new EventTarget();
vm.runInNewContext(fs.readFileSync(require.resolve('../js/input.js'), 'utf8'), { window, document, ASG });

const input = ASG.Input;
input.init();
input.bind('jump', 'Space', 'KeyW', 'ArrowUp');
input.bind('melee', 'KeyH');
input.bind('right', 'ArrowRight', 'KeyD');
const key = (type, code, props) => {
  const event = Object.assign(new Event(type, { cancelable: true }), { code }, props);
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

// 同一动作按下两个键，第二个键不额外触发，任意键松开也不影响仍按住的键。
assert.ok(key('keydown', 'Space'));
assert.ok(input.pressed('jump'));
input.endFrame();
key('keydown', 'Space', { repeat: true });
key('keydown', 'KeyW');
key('keyup', 'Space');
assert.ok(input.isDown('jump'));
assert.ok(!input.pressed('jump'));
key('keyup', 'KeyW');
assert.ok(!input.isDown('jump'));

// 快速轻点时，按下沿要保留到下一次物理更新。
key('keydown', 'KeyH');
key('keyup', 'KeyH');
assert.ok(!input.isDown('melee'));
assert.ok(input.pressed('melee'));
input.endFrame();
assert.ok(!input.pressed('melee'));

// 键盘、演示与两个触点互不抢占。
input.setVirtual('right', true, 1);
assert.ok(input.pressed('right'));
input.endFrame();
input.setVirtual('right', true, 2);
input.setVirtual('right', true);
key('keydown', 'KeyD');
assert.ok(!input.pressed('right'));
input.setVirtual('right', false, 1);
input.setVirtual('right', false);
key('keyup', 'KeyD');
assert.ok(input.isDown('right'));
input.setVirtual('right', false, 2);
assert.ok(!input.isDown('right'));

// 快捷键、文字输入和聚焦按钮保留浏览器默认行为。
assert.ok(!key('keydown', 'KeyH', { ctrlKey: true }));
assert.ok(!key('keydown', 'KeyH', { isComposing: true }));
assert.ok(!input.isDown('melee'));
window.closest = selector => selector.includes('button');
assert.ok(!key('keydown', 'Space'));
assert.ok(!input.pressed('jump'));
window.closest = selector => selector.includes('input');
assert.ok(!key('keydown', 'ArrowUp'));
assert.ok(!input.pressed('jump'));
window.closest = selector => selector.includes('dialog');
assert.ok(!key('keydown', 'ArrowUp'));
assert.ok(!input.pressed('jump'));
delete window.closest;

// 暂停、失焦或切到后台清掉按住状态与未消费的按下沿，也不响应系统自动重复。
let releases = 0;
const off = input.onClear(() => releases++);
key('keydown', 'ArrowUp');
input.setVirtual('right', true, 1);
window.dispatchEvent(new Event('blur'));
assert.ok(!input.isDown('jump') && !input.pressed('jump'));
assert.ok(!input.isDown('right') && !input.pressed('right'));
key('keydown', 'ArrowUp', { repeat: true });
assert.ok(!input.isDown('jump'));
key('keydown', 'KeyH');
document.hidden = true;
document.dispatchEvent(new Event('visibilitychange'));
assert.ok(!input.isDown('melee') && !input.pressed('melee'));
off();
input.clear();
assert.equal(releases, 2);

console.log('✓ 输入边沿、多来源组合、菜单快捷键、失焦和暂停');
