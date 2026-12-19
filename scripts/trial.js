#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');
const replay = require('./routes');

const db = new Map();
window.localStorage = { getItem: k => db.get(k) ?? null, setItem: (k, v) => db.set(k, v) };
const progress = new ASG.Progress();
const game = createGame();

// 逐章通关后才出现连战。连战另存最快用时和最高分，不能覆盖单章的成绩或残影。
for (let i = 0; i < ASG.Levels.length; i++) {
  assert.ok(!progress.cleared);
  game.loadLevel(i);
  replay(i, 0, () => {}, game);
  progress.record(game);
}
assert.ok(progress.cleared);
const original = [...db];

game.startTrial();
assert.equal(game.ghost, null);
assert.equal(game.spiritTotal, 48);
assert.equal(game.enemyTotal, 21);
for (let i = 0; i < ASG.Levels.length; i++) {
  replay(i, 0, () => {}, game);
  progress.record(game);
  if (game.lastChapter) break;
  assert.deepEqual([...db], original);
  const inventory = { ...game.spiritCounts };
  const hp = game.player.hp;
  const elapsed = game.elapsed;
  sim(game, 5, { right: true });
  game.nextChapter();
  assert.equal(game.elapsed, elapsed);
  assert.equal(game.player.hp, hp);
  assert.deepEqual(game.spiritCounts, inventory);
  assert.equal(game.activeShield, undefined);
  assert.equal(game.time, 0);
}
assert.equal(game.score, 980);
assert.equal(game.collected, 48);
assert.equal(game.kills, 21);
const time = game.elapsed;
assert.deepEqual(new ASG.Progress().trialBest, { time, score: 980 });
assert.deepEqual([...db].filter(([key]) => key !== ASG.Progress.trialKey), original);
game.elapsed = time - 1;
game.score = 100;
progress.record(game);
assert.deepEqual(new ASG.Progress().trialBest, { time: time - 1, score: 980 });

// 带伤及装备换章。中途重开必须清空跨章状态并回到第一章。
game.reset();
game.hitPlayer({ x: game.player.x - 10 });
game.spiritCounts.earth = 2;
game.currentSpirit = 'earth';
game.tryAttack(game.player);
game.player.x = game.world.finish.x;
sim(game, 0.1);
assert.ok(game.win && game.activeShield);
game.nextChapter();
assert.equal(game.player.hp, 75);
assert.equal(game.currentSpirit, 'earth');
assert.equal(game.spiritGot, 1);
assert.ok(!game.activeShield);
sim(game, game.step, {}, { reset: true });
assert.equal(game.world.levelIndex, 0);
assert.ok(game.trial && game.state === 'playing');
assert.deepEqual([game.player.hp, game.spiritGot, game.score, game.collected, game.kills, game.elapsed],
  [100, 0, 0, 0, 0, 0]);
game.loadLevel(0, 'title');
assert.ok(!game.trial && game.ghost.available);
assert.equal(game.spiritTotal, 12);
db.set(ASG.Progress.trialKey, '{');
assert.ok(new ASG.Progress().cleared);
db.set(ASG.Progress.key, '{');
db.set(ASG.Progress.trialKey, JSON.stringify({ time, score: 980 }));
assert.deepEqual(new ASG.Progress().trialBest, { time, score: 980 });
console.log('✓ 一命三境连战，48 枚灵气、21 名敌人、980 分，跨章继承、重开与独立存档');
