#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { ASG, createGame, sim, noop } = require('./harness');
const db = new Map();
window.localStorage = {
  getItem: key => db.get(key) ?? null,
  setItem: (key, value) => db.set(key, value),
};

function clearStage(game, delay = 0, jump = false) {
  // 保留实际关卡与运动，移除敌人以隔离录像和计时。
  game.entities = [game.player];
  sim(game, delay);
  if (jump) sim(game, 0.5, { right: true, jump: true }, { jump: true });
  sim(game, 25, { right: true });
  assert.ok(game.win);
  return game.elapsed;
}

function draw(game) {
  const trace = {};
  const ctx = new Proxy({
    translate(x, y) { trace.x ??= x; trace.y ??= y; },
    fillText(text) { trace.label = text; trace.alpha = this.globalAlpha; },
  }, { get: (obj, key) => obj[key] ?? noop });
  game.ghost.draw(ctx, game);
  return trace;
}

// 暂停不计时。关闭显示不影响纪录，保存的是 20Hz 位置与最后一帧。
const first = createGame();
const key = first.ghost.key;
assert.ok(!first.ghost.available);
first.ghost.enabled = false;
first.setState('paused');
sim(first, 12);
first.setState('playing');
const time = clearStage(first, 1, true);
const record = JSON.parse(db.get(key));
assert.equal(record.time, time);
assert.deepEqual(Object.keys(record).sort(), ['layout', 'path', 'time', 'v']);
assert.equal(record.path.length, (Math.ceil(time * 20 - 1e-7) + 1) * 2);
assert.deepEqual(record.path.slice(-2), [Math.round(first.player.x), Math.round(first.player.y)]);
assert.equal(db.size, 1);

// 半采样插值、重叠避让、离屏裁剪、终点淡出和开关。
{
  const game = createGame();
  const { player, ghost, entities } = game;
  const start = { ...player };
  game.sfx = new Proxy({}, { get() { assert.fail('残影不应播放音效'); } });
  assert.ok(ghost.available);
  game.elapsed = 1.41;
  draw(game);
  assert.ok(!ghost.model.onGround, '在跳跃顶点保持腾空动作');
  game.elapsed = 2.025;
  const frame = draw(game);
  assert.ok(ghost.model.onGround);
  assert.equal(frame.label, '最佳');
  assert.ok(Math.abs(frame.x - (record.path[80] + record.path[82]) / 2) < 0.01);
  assert.deepEqual({ ...player }, start);
  assert.equal(game.entities, entities);
  assert.ok(!entities.includes(ghost.model));
  ghost.enabled = false;
  assert.deepEqual(draw(game), {});
  ghost.enabled = true;
  player.x = frame.x;
  player.y = frame.y;
  assert.deepEqual(draw(game), {});
  player.x -= 45;
  assert.ok(draw(game).alpha < frame.alpha);
  game.elapsed = time;
  assert.deepEqual(draw(game), {});
  game.camera.x = game.world.finish.x - 600;
  assert.equal(draw(game).x, record.path.at(-2));
  game.elapsed += 0.3;
  assert.ok(draw(game).alpha < frame.alpha);
  game.elapsed += 0.3;
  assert.deepEqual(draw(game), {});
}

// 两个标签页先后以更好成绩过关，模拟乱序执行写入任务。
{
  const requests = [];
  window.navigator = { locks: { request(name, fn) {
    assert.equal(name, key);
    requests.push(fn);
    return Promise.resolve();
  } } };
  const slower = createGame();
  const faster = createGame();
  clearStage(slower, 0.8);
  const best = clearStage(faster, 0.4);
  assert.equal(requests.length, 2);
  assert.equal(createGame().ghost.best.time, best, '等待落盘时立即重试');
  requests[1]();
  requests[0]();
  assert.equal(JSON.parse(db.get(key)).time, best);
  delete window.navigator;

  const stale = createGame();
  const newBest = clearStage(createGame(), 0.1);
  clearStage(stale, 0.2);
  clearStage(createGame(), 2);
  const demo = createGame();
  demo.demoInput = noop;
  demo.elapsed = 2;
  assert.deepEqual(draw(demo), {});
  demo.elapsed = 0;
  clearStage(demo);
  assert.equal(JSON.parse(db.get(key)).time, newBest);
}

// 残缺数据、版本不匹配、异常坐标、错误终点与改版后的关卡均不回放。
for (const raw of [
  '{bad', 'x'.repeat(80000), 'null',
  ...[
    { v: 2 }, { time: -1 }, { path: record.path.slice(0, -1) },
    { path: record.path.map((n, i) => i === 15 ? null : n) },
    { path: record.path.map((n, i) => i === 10 ? 1000 : n) },
    { path: record.path.map((n, i) => i === record.path.length - 2 ? n - 7 : n) },
  ].map(change => JSON.stringify({ ...record, ...change })),
]) {
  db.set(key, raw);
  assert.ok(!createGame().ghost.available);
}
db.set(key, JSON.stringify(record));
const changed = createGame();
changed.world.segments[1].ay--;
assert.ok(!new ASG.Ghost(changed).available);
assert.ok(!createGame(1).ghost.available);

// 长局自动停止采样。接近上限时单章 UTF-16 存储仍小于 80 KB。
{
  const endless = createGame(2);
  clearStage(endless, 181);
  assert.equal(endless.ghost.route, null);
  assert.ok(!db.has(endless.ghost.key));
  const long = createGame(2);
  clearStage(long, 158);
  const raw = db.get(long.ghost.key);
  assert.ok(raw.length * 2 < 80000 && JSON.parse(raw).time > 175);
}

// 配额不足与浏览器拦截存储都不影响当前页重试。
window.localStorage.setItem = () => { throw Error('quota'); };
const local = clearStage(createGame(1));
assert.equal(createGame(1).ghost.best.time, local);
Object.defineProperty(window, 'localStorage', { get() { throw Error('禁用'); } });
const blocked = clearStage(createGame());
assert.equal(createGame().ghost.best.time, blocked);

console.log('最佳残影插值、显示开关、跨标签页、损坏存档、容量上限与页内降级通过。');
