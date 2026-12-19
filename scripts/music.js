#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../js/music.js'), 'utf8');
const document = { hidden: false };
const userActivation = { hasBeenActive: false };

function boot(localStorage) {
  const ASG = {};
  vm.runInNewContext(source, { ASG, document, window: { localStorage, navigator: { userActivation } } });
  return ASG.Music;
}

// 私密浏览、没有音频设备、关闭配乐后重新加载。
const denied = () => { throw new Error('存储不可用'); };
const fallback = boot({ getItem: denied, setItem: denied });
fallback.update({ state: 'playing', sfx: {} });
assert.equal(fallback.toggle(), false);
const prefs = new Map();
const storage = { getItem: key => prefs.get(key), setItem: (key, value) => prefs.set(key, value) };
const music = boot(storage);
assert.equal(music.enabled, true);
assert.equal(music.toggle(), false);
assert.equal(boot(storage).enabled, false);
assert.equal(music.toggle(), true);
assert.equal(boot(storage).enabled, true);

// 记录 Web Audio 的开始与终止时间，模拟一段长于完整乐曲的运行。
const active = new Set();
const rates = [];
let buffers = 0;
const param = () => ({
  setValueAtTime(value, time) {
    assert.ok(Number.isFinite(value) && Number.isFinite(time));
    if (this.first === undefined) this.first = value;
  },
  linearRampToValueAtTime(value, time) { this.setValueAtTime(value, time); },
});
const node = () => ({ connect() {}, disconnect() {} });
const voice = () => ({
  ...node(), detune: param(), frequency: {}, playbackRate: param(), setPeriodicWave() {},
  start(at) {
    assert.ok(at >= ctx.currentTime && at <= ctx.currentTime + 0.16, '超出预排时间');
    active.add(this);
    if (this.buffer) rates.push(this.playbackRate.first);
  },
  stop(at) { this.end = at; },
});
const ctx = {
  state: 'running', currentTime: 0,
  createGain: () => ({ ...node(), gain: param() }),
  createBiquadFilter: () => ({ ...node(), frequency: {} }),
  createDelay: () => ({ ...node(), delayTime: {} }),
  createPeriodicWave: () => ({}),
  createOscillator: voice,
  createBufferSource: voice,
  createBuffer(channels, length) {
    buffers++;
    return { getChannelData: () => new Float32Array(length) };
  },
};
const engine = {
  state: 'playing', elapsed: 0, world: { levelIndex: 0 }, player: { x: 100 },
  entities: [{ type: 'boss', spawnX: 2000 }], sfx: { ctx, master: node(), muted: false },
};
function advance(dt) {
  ctx.currentTime += dt;
  engine.elapsed += dt;
  for (const v of active) {
    if (v.end <= ctx.currentTime) {
      active.delete(v);
      v.onended?.();
    }
  }
}

music.update(engine);
assert.equal(active.size, 0, '未激活，不播放');
userActivation.hasBeenActive = true;
const themes = new Set();
for (const [level, x] of [[0, 100], [1, 100], [2, 100], [2, 1800]]) {
  engine.world = { levelIndex: level };
  engine.elapsed = 0;
  engine.player.x = x;
  const before = rates.length;
  music.update(engine);
  themes.add(rates.at(-1));
  for (let i = 0; i < 1800; i++) {
    advance(0.05);
    music.update(engine);
    assert.ok(active.size <= 10, '已结束的声部没有及时回收');
  }
  assert.ok(rates.length - before > 64);
}
assert.equal(themes.size, 4, '三章和守关战有不同主题');
assert.equal(buffers, 1, '所有琴音共用一次合成的拨弦采样');
advance(7200);
music.update(engine);
assert.ok(active.size <= 3, '长时间卡顿后不集中播放历史音符');
for (const [obj, key, state] of [
  [engine, 'state', 'paused'], [engine, 'state', 'won'], [document, 'hidden', true],
  [engine.sfx, 'muted', true], [ctx, 'state', 'suspended'],
]) {
  const previous = obj[key];
  obj[key] = state;
  music.update(engine);
  advance(.06);
  assert.equal(active.size, 0, '退出可播放状态后及时停止所有声部');
  obj[key] = previous;
  music.update(engine);
  assert.ok(active.size > 0);
}
music.toggle();
advance(.06);
assert.equal(active.size, 0);
assert.equal(engine.sfx.muted, false, '配乐开关独立于音效总开关');
console.log('配乐解锁、记忆、四段主题、调度与回收通过。');
