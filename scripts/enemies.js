#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');

// 沿用守关战的平地与玩家，移除本场测试之外的实体。
function duel(type, distance) {
  const game = createGame(ASG.Levels.length - 1);
  const boss = game.entities.find(e => e.type === 'boss');
  const floor = boss.y + boss.r;
  const enemy = new ASG.Zombie(boss.x, floor - ASG.Zombie.radius(type), type);
  const p = game.player;
  p.reset({ x: enemy.x - distance, y: floor - p.r });
  game.entities = [p, enemy];
  return { game, enemy, p };
}

// 开局等待不导致关底的怪物越过全图围攻。进出警戒区后回到原位。
for (const type of ['walker', 'guard', 'runner', 'boss']) {
  const { game, enemy, p } = duel(type, 0);
  p.reset(game.world.spawn);
  sim(game, 8);
  assert.equal(enemy.x, enemy.spawnX);
  p.reset({ x: enemy.spawnX - 320, y: enemy.y + enemy.r - p.r });
  sim(game, 0.9);
  assert.ok(enemy.x < enemy.spawnX - 24);
  p.reset(game.world.spawn);
  sim(game, 2);
  assert.ok(Math.abs(enemy.x - enemy.spawnX) < 4);
}

// 疾行者蓄力时不伤人，越过它能避开已锁定方向的突进。
for (const cross of [false, true]) {
  const { game, enemy, p } = duel('runner', 78);
  sim(game, 0.25);
  assert.equal(enemy.mode, 'windup');
  assert.equal(p.hp, p.maxHp);
  if (cross) p.x = enemy.x + 70;
  sim(game, 0.8);
  assert.equal(enemy.mode, 'recover');
  assert.ok(enemy.x < enemy.spawnX - 130);
  assert.equal(p.hp, p.maxHp - (cross ? 0 : 25));
}

// 同一击不能重复触发硬直、伤害或加分。守卫受击后暂时没有接触伤害。
{
  const { game, enemy, p } = duel('guard', 7);
  const strike = { dir: 1 };
  assert.ok(enemy.hurt(game, strike));
  assert.equal(enemy.hurt(game, strike), false);
  sim(game, 0.25);
  assert.equal(enemy.mode, 'stagger');
  assert.ok(enemy.x > enemy.spawnX);
  assert.equal(p.hp, p.maxHp);
  assert.ok(enemy.hurt(game, { dir: 1 }));
  assert.equal(enemy.hurt(game, { dir: 1 }), false);
  assert.equal(game.kills, 1);
  assert.equal(game.score, 20);
}

// 贴脸与边界重叠时物理阻挡也必须生效，不能将怪物挤出世界。
for (const side of [-1, 1]) {
  const { game, enemy, p } = duel('boss', 0);
  p.x = enemy.x = side < 0 ? p.r : game.world.finish.x - p.r;
  const floor = game.world.raycastDown(p.x, 0, game.world.worldH).y;
  p.y = floor - p.r;
  enemy.y = floor - enemy.r;
  const shield = new ASG.EarthShield(p);
  game.addEntity(shield);
  sim(game, 0.1);
  assert.ok(enemy.x >= enemy.r && enemy.x <= game.world.finish.x - enemy.r);
  assert.ok(Math.hypot(enemy.x - p.x, enemy.y - p.y) >= shield.r + enemy.r - 0.01);
  assert.ok(shield.flash > 0 && p.hp === p.maxHp);
}

// 在空中开盾时，影怪需沿山坡推出去，不能先水平推开又因上坡嵌回盾内。
{
  const game = createGame();
  const p = game.player;
  const ramp = game.world.segments.find(s => s.kind === 'ground' && s.ay > s.by);
  const x = (ramp.ax + ramp.bx) / 2;
  const floor = (ramp.ay + ramp.by) / 2;
  const enemy = new ASG.Zombie(x, floor - ASG.Zombie.radius());
  p.reset({ x: x - 10, y: floor - p.r - 35 });
  game.entities = [p, enemy];
  sim(game, game.step);
  const shield = new ASG.EarthShield(p);
  game.addEntity(shield);
  sim(game, game.step);
  assert.ok(enemy.onGround && shield.flash > 0);
  assert.ok(Math.abs(Math.hypot(enemy.x - p.x, enemy.y - p.y) - shield.r - enemy.r) < 0.01);
}

// 护盾把影怪从平地推过坡脚时，接触点必须用新坡度重新计算。
{
  const game = createGame();
  const p = game.player;
  p.reset({ x: 504, y: 414 });
  const enemy = new ASG.Zombie(519, 466, 'guard');
  const shield = new ASG.EarthShield(p);
  game.entities = [p, enemy, shield];
  sim(game, game.step);
  const floor = game.world.raycastDown(enemy.x, 0, game.world.worldH, 'ground');
  assert.ok(enemy.x > 520 && enemy.slope < 0);
  assert.ok(Math.abs(floor.y - enemy.y - enemy.r) < 0.01);
  assert.ok(Math.abs(Math.hypot(enemy.x - p.x, enemy.y - p.y) - shield.r - enemy.r) < 0.01);
}

// 土盾能先格挡突进，继而格挡双向震地，格挡后允许立即反击。
{
  const { game, enemy, p } = duel('boss', 100);
  const shield = new ASG.EarthShield(p);
  game.addEntity(shield);
  const blocked = new Set();
  const block = game.shieldBlock.bind(game);
  game.shieldBlock = (...args) => { blocked.add(enemy.mode); block(...args); };
  sim(game, 2.95);
  assert.deepEqual([...blocked], ['rush', 'quake']);
  assert.equal(enemy.mode, 'recover');
  assert.equal(p.hp, p.maxHp);
}

// 只用移动、长跳和收招时的连斩，能无伤躲开两种攻击并消灭首领。
{
  const { game, enemy, p } = duel('boss', 250);
  const attacks = new Set();
  for (let i = 0; i < 1200 && !enemy.dead; i++) {
    const dx = enemy.x - p.x;
    const jump = enemy.mode === 'windup' && enemy.timer <= 0.25;
    sim(game, game.step, {
      left: dx < -50, right: dx > 50,
      jump: jump || !p.onGround, melee: enemy.mode === 'recover',
    }, { jump: jump && p.onGround });
    if (enemy.mode === 'windup') attacks.add(enemy.attack.kind);
    enemy.draw(game.ctx, game);
  }
  assert.deepEqual([...attacks], ['rush', 'quake']);
  assert.ok(enemy.dead && !game.bossAlive);
  assert.equal(p.hp, p.maxHp);
  assert.equal(game.spiritGot, 0);
  assert.equal(game.score, 100);
  assert.equal(game.kills, 1);
}

// 一直朝门外挥剑不会自动取胜，首领始终停在封印的可战斗侧。
{
  const { game, enemy } = duel('boss', 250);
  sim(game, 18, { right: true, melee: true });
  assert.equal(game.state, 'lost');
  assert.ok(game.bossAlive && enemy.x + enemy.r < game.world.finish.x);
}

console.log('影怪警戒、锁定、硬直、边界、土盾格挡与无伤剑术守关战通过。');
