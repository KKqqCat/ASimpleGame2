#!/usr/bin/env node
'use strict';

// 只发送正常按键，按实际物理步从出生点通关。保留所有敌人和受击判定。
const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');

// 一直向右跑时的起跳坐标，每次按住跳跃约 350ms。
const jumps = [
  ASG.Levels[0].demoJumps,
  [402, 620, 890, 1580, 1795, 1980, 2255, 2830, 3085, 3305, 3555],
  [365, 550, 775, 1270, 1460, 1660, 1940, 2215, 2420, 2720, 3035, 3275, 3555, 3860],
];

function checkPlatforms(world, radius) {
  const platforms = world.segments.filter(s => s.kind === 'platform');
  for (const platform of platforms) {
    const x = (platform.ax + platform.bx) / 2;
    const y = platform.ay;
    assert.equal(world.collideCircle(x, y - radius + 2, radius), null, '平台不阻挡横移');
    assert.equal(world.collideCircle(x, y - radius + 2, radius, y + 5), null, '能穿过平台向上跳');
    const landing = world.collideCircle(x, y - radius + 5, radius, y - 2);
    assert.equal(landing?.seg, platform, '向下跨过平台时准确着陆');
    assert.equal(landing.overlap, 5);
  }
  return platforms;
}

function replay(index, offset = 0, onInput, engine = createGame(index)) {
  const { player, world, step } = engine;
  assert.equal(world.levelIndex, index);
  const targetSpirits = engine.collected + world.spirits.length;
  const targetKills = engine.kills + world.enemies.length;
  const platforms = checkPlatforms(world, player.r);
  const visited = new Set();
  const boss = engine.entities.find(e => e.type === 'boss');
  let next = 0, jumpUntil = 0, switchAt = 0;
  let castShield = false;
  const label = world.name + ' 起跳偏移 ' + offset;

  for (let tick = 0; tick < 90 / step && engine.state === 'playing'; tick++) {
    const held = { melee: true };
    const pressed = {};
    if (boss && !boss.dead && (player.x >= 4540 || castShield)) {
      // 用盾挡住冲锋，保持在剑的攻击范围内。
      pressed.attack = !castShield;
      castShield = true;
      held.right = boss.x - player.x > 68;
      held.left = boss.x < player.x;
    } else if (engine.collected === targetSpirits && engine.kills < targetKills) {
      // 全收集后沿地面折返，逐一清理跑酷时越过的敌人。
      const target = engine.entities.filter(e => e instanceof ASG.Zombie)
        .sort((a, b) => b.x - a.x)[0];
      const dx = target.x - player.x;
      const approach = Math.abs(dx) > 53 || Math.sign(dx) !== player.facing;
      held.left = approach && dx < 0;
      held.right = approach && dx > 0;
    } else {
      held.right = true;
      if (next < jumps[index].length && player.x >= jumps[index][next] + offset) {
        pressed.jump = true;
        jumpUntil = engine.time + 0.35;
        next++;
      }
      held.jump = engine.time < jumpUntil;
      if (boss && !boss.dead && player.x > 1500 && engine.currentSpirit !== 'earth' &&
          engine.time >= switchAt) {
        pressed.switch = true;
        switchAt = engine.time + 0.3;
      }
    }
    onInput?.(tick, held, pressed);
    sim(engine, step, held, pressed);
    if (player.onGround) {
      const floor = world.raycastDown(player.x, player.y + player.r - 1, 3);
      if (floor?.seg.kind === 'platform') visited.add(floor.seg);
    }
  }

  assert.equal(engine.state, 'won', label + ' 未通关');
  assert.equal(engine.kills, targetKills, label + ' 敌人未清空');
  assert.equal(engine.collected, targetSpirits, label + ' 收集计数不符');
  assert.deepEqual(world.spirits.filter(s => !s.taken).map(s => s.x), [], label + ' 遗漏灵气');
  assert.deepEqual(platforms.filter(s => !visited.has(s)).map(s => s.ax), [], label + ' 未登上平台');
  if (!offset && !onInput) console.log('✓ ' + world.name + '  ' + visited.size + ' 个平台  ' +
    engine.collected + ' 枚灵气  ' + engine.kills + ' 名敌人  ' + engine.elapsed.toFixed(2) + ' 秒');
}

if (require.main === module) {
  assert.equal(jumps.length, ASG.Levels.length, '每个关卡都需要一条通关路线');
  for (let i = 0; i < ASG.Levels.length; i++) {
    // 提前和延迟约 60ms，验证路线不要求逐帧精确操作。
    for (const offset of [0, -16, 16]) replay(i, offset);
  }
}

module.exports = replay;
