#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');

function arena(x = 180) {
  const game = createGame();
  game.player.x = x;
  game.entities = [game.player];
  return game;
}

function cast(game, element) {
  game.currentSpirit = element;
  game.spiritCounts[element] = 1;
  assert.equal(game.tryAttack(game.player), true);
  assert.equal(game.spiritGot, 0);
  return game.entities.at(-1);
}

// 保持靶子静止，排除敌人行为对穿透、多段伤害和施法方向测试的影响。
for (const element of ['gold', 'wood', 'water', 'fire']) {
  for (const dir of [-1, 1]) {
    const game = arena(270);
    game.player.facing = dir;
    const guard = new ASG.Zombie(270 + 125 * dir, 466, 'guard');
    const boss = new ASG.Zombie(270 + 175 * dir, 460, 'boss');
    const behind = new ASG.Zombie(270 - 70 * dir, 468);
    game.entities.push(boss, behind, guard);
    const spell = cast(game, element);
    for (let i = 0; i < 120; i++) {
      spell.update(game.step, game);
      if (!spell.dead) spell.draw(game.ctx);
    }
    assert.ok(spell.dead, element + ' 应当及时回收');
    assert.equal(guard.hp, guard.maxHp - 1, element + ' 对每个目标仅生效一次');
    assert.equal(boss.hp, boss.maxHp - 1, element + ' 应穿透或波及相邻目标');
    assert.ok(!behind.dead, element + ' 不应误伤身后目标');
  }
}

{
  const game = arena(480);
  const wave = cast(game, 'gold');
  const airborne = new ASG.GoldWave(wave.x, 350, 1);
  for (let i = 0; i < 84; i++) {
    wave.update(game.step, game);
    airborne.update(game.step, game);
  }
  assert.equal(wave.y, 404, '流金波应沿坡上升 50 像素');
  assert.equal(airborne.y, 350, '空中流金波应保持高度');
}

{
  const game = arena(850);
  const lower = new ASG.Zombie(980, 418);
  const upper = new ASG.Zombie(995, 334);
  game.entities.push(upper, lower);
  const ice = cast(game, 'water');
  ice.update(0.1, game);
  assert.equal(ice.x, lower.x, '冰锥优先锁定前方近敌');
  assert.ok(!lower.dead, '完成下落前不应造成伤害');
  ice.update(0.3, game);
  assert.ok(lower.dead && !upper.dead, '应命中目标所在楼层');
  game.world.segments = [];
  const falling = cast(game, 'water');
  falling.update(1, game);
  assert.ok(falling.dead, '没有落脚点的冰锥也会回收');
}

{
  const game = arena();
  const beam = cast(game, 'fire');
  game.player.y -= 74;
  beam.update(game.step, game);
  assert.equal(beam.y, game.player.y - 12, '光束跟随施法者移动');
  const shield = cast(game, 'earth');
  sim(game, 2);
  cast(game, 'earth');
  assert.equal(game.activeShield, shield);
  assert.equal(game.entities.filter(e => e instanceof ASG.EarthShield).length, 1);
  sim(game, 2.5);
  assert.ok(game.activeShield, '再次施法刷新三秒护盾');
  sim(game, 0.5);
  assert.ok(!game.activeShield, '刷新后三秒护盾消失');
}

{
  const particles = new ASG.Particles(12);
  particles.burst(0, 0, { n: 8, life: 0.1 });
  particles.burst(0, 0, { n: 999, life: 1, shape: 'leaf' });
  assert.equal(particles.list.length, 12);
  particles.update(0.2);
  assert.equal(particles.list.length, 4);
  particles.clear();
  particles.burst(42, 35, { n: 12, life: 0.1, shape: 'shard' });
  assert.equal(new Set(particles.list).size, 12);
  assert.ok(particles.list.every(p => p.x === 42 && p.y === 35 && p.shape === 'shard'));
  particles.update(0.2);
  assert.equal(particles.list.length, 0);
  particles.reward(10, 20, 100, '#ffe1a5');
  assert.equal(particles.list[0].label, '+100');
  particles.update(0.3);
  assert.ok(particles.list[0].y < 20);
  particles.update(0.4);
  assert.equal(particles.list.length, 0);
  particles.reducedMotion = true;
  particles.reward(10, 20, 10, '#fff');
  particles.dust(0, 0);
  assert.equal(particles.list.length, 0);
  particles.burst(0, 0, { n: 12 });
  assert.equal(particles.list.length, 4);
}

// 本地文件、隐私窗口可能禁用存储。静音和音效入口仍须可用。
{
  const sfx = ASG.Sfx;
  assert.equal(sfx.ctx, null);
  assert.equal(sfx.setMuted(true), true);
  sfx.ensure();
  assert.equal(sfx.ctx, null);
  assert.equal(sfx.toggle(), false);
  sfx.melee();
  sfx.win();
  assert.equal(sfx.ctx, null);
}

console.log('五行技能、双向命中、护盾刷新、粒子回收与无音频环境通过');
