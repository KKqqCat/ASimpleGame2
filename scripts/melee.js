#!/usr/bin/env node
'use strict';

// 使用正式的物理循环与输入边沿。每个场景只放入该测试实际用到的实体。
const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');

function arena() {
  const game = createGame();
  game.entities = [game.player];
  return game;
}

function enemy(game, dx, type = 'walker') {
  const floor = game.world.spawn.y + game.player.r;
  const e = new ASG.Zombie(game.player.x + dx, floor - ASG.Zombie.radius(type), type);
  game.addEntity(e);
  return e;
}

// 面向、先手、背后与距离判定。贴脸出剑优先于敌人接触伤害。
for (const dir of [-1, 1]) {
  const g = arena();
  const p = g.player;
  const close = enemy(g, 16 * dir);
  const behind = enemy(g, -48 * dir);
  const guard = enemy(g, 50 * dir, 'guard');
  const far = enemy(g, 96 * dir);
  const oldHurt = guard.hurt.bind(guard);
  let hits = 0;
  guard.hurt = (engine, source) => {
    assert.equal(source, p.swing);
    hits++;
    return oldHurt(engine, source);
  };
  const movement = dir === 1 ? { right: true } : { left: true };
  sim(g, g.step, movement, { melee: true });
  assert.equal(p.facing, dir);
  assert.equal(close.dead, true);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.combo, 1);
  assert.equal(g.spiritGot, 0);
  sim(g, 0.18);
  assert.equal(hits, 1);
  assert.equal(guard.hp, 1);
  assert.equal(behind.dead || far.dead, false);

  // 收招最后一小段里轻按，下一个物理动作可接反撩。
  sim(g, 0.05);
  sim(g, 0.1, {}, { melee: true });
  assert.equal(p.combo, 2);
  assert.equal(hits, 2);
  assert.equal(guard.dead, true);
  sim(g, 0.45);
  assert.ok(!g.entities.some(e => e instanceof ASG.Melee));
}

// 进入剑弧的目标只在生效期内受到伤害。
{
  const g = arena();
  sim(g, 0.07, {}, { melee: true });
  const early = enemy(g, 46);
  sim(g, 0.1);
  const late = enemy(g, 46);
  sim(g, 0.08);
  assert.ok(early.dead && !late.dead);
}

// 按住连招期间可以跑跳。中途反向不会把生效中的剑弧翻到另一侧。
{
  const g = arena();
  const p = g.player;
  const combos = [];
  p.onEvent = (type, data) => { if (type === 'melee') combos.push(data.combo); };
  sim(g, 0.05, { left: true, melee: true, jump: true }, { jump: true, melee: true });
  sim(g, 0.05, { right: true, melee: true, jump: true });
  assert.equal(p.facing, -1);
  assert.ok(p.y < g.world.spawn.y - 35);
  sim(g, 0.8, { right: true, melee: true });
  assert.ok(p.x > g.world.spawn.x + 120);
  assert.deepEqual(combos, [1, 2, 1, 2]);
  sim(g, 0.7);
  sim(g, g.step, {}, { melee: true });
  assert.equal(combos.at(-1), 1);
  const swing = p.swing;
  g.reset();
  assert.ok(swing.dead && !p.swing);
  assert.equal(p.combo, 0);
  assert.equal(p.meleeBuf, 0);
  assert.equal(p.time, 0);
  assert.ok(!g.entities.includes(swing));
}

// 无灵气不定身。成功施法时取消挥剑并清理连段。
{
  const g = arena();
  const p = g.player;
  sim(g, 0.07, { right: true }, { attack: true, melee: true });
  assert.ok(p.attackT === 0 && p.vx > 0 && p.swing);
  const swing = p.swing;
  g.spiritCounts.gold = 1;
  sim(g, g.step, {}, { attack: true, melee: true });
  assert.ok(p.attackT > 0 && !p.swing && swing.dead);
  assert.equal(g.spiritGot, 0);
  assert.equal(p.combo, 0);
}

// 一次长跳可从下穿过首个平台，松手降落，离台后短暂允许起跳。
{
  const g = arena();
  const p = g.player;
  const platform = g.world.segments.find(s => s.kind === 'platform');
  const x = (platform.ax + platform.bx) / 2;
  const y = g.world.raycastDown(x, platform.ay + 1, g.world.worldH).y - p.r;
  p.reset({ x, y });
  sim(g, 0.45, { jump: true }, { jump: true });
  assert.ok(p.y + p.r < platform.ay);
  sim(g, 0.5);
  assert.equal(p.y + p.r, platform.ay);
  p.x = platform.bx - 2;
  sim(g, 0.075, { right: true });
  assert.ok(!p.onGround && p.coyote > 0);
  sim(g, g.step, { jump: true }, { jump: true });
  assert.equal(p.vy, -p.physics.jumpV);
  assert.equal(p.coyote, 0);
}

// 落地前输入跳跃，第一次着地就起跳；两侧边界不漏出关卡。
{
  const g = arena();
  const p = g.player;
  p.y -= 36;
  p.vy = 360;
  sim(g, 0.1, { jump: true }, { jump: true });
  assert.ok(p.vy < -450 && !p.onGround);
  sim(g, 1.2, { left: true });
  assert.equal(p.x, p.r);
  g.world.finish.x = g.world.worldW + 100;
  p.reset({ x: g.world.worldW - 25, y: g.world.finish.y - p.r });
  sim(g, 0.5, { right: true });
  assert.equal(p.x, g.world.worldW - p.r);
  assert.equal(p.vx, 0);
}

// 反复转向、起跳与挥剑，围巾不能瞬移，所有关节和刀光都能实际绘制。
{
  const g = arena();
  const p = g.player;
  const tail = p.scarf.at(-1);
  assert.ok(tail.x < 0);
  sim(g, g.step, { left: true });
  assert.ok(tail.x < 0);
  for (let i = 0; i < 180; i++) {
    sim(g, g.step, { melee: true, left: i < 45, right: i >= 45, jump: true }, { jump: i === 50 });
    const pose = p.computePose();
    for (const part of [pose.legF, pose.legB, pose.armF, pose.armB, tail]) {
      assert.ok(Object.values(part).every(Number.isFinite));
    }
    p.draw(g.ctx, g);
    p.swing?.draw(g.ctx);
    if (i === 44) assert.ok(tail.x > 0);
  }
  assert.ok(tail.x < 0);
}

// 空中挥剑冲线，停止战斗，自然落地，计时与结算状态保持不变。
{
  const g = arena();
  const p = g.player;
  p.reset({ x: g.world.finish.x, y: g.world.finish.y - 112 });
  sim(g, g.step, {}, { melee: true });
  assert.ok(g.win && p.win && !p.swing);
  const t = g.elapsed;
  sim(g, 0.75, { right: true, melee: true });
  assert.ok(p.onGround && p.state === 'win');
  assert.equal(p.y + p.r, g.world.finish.y);
  assert.equal(g.elapsed, t);
}

console.log('近战、跳跃缓冲、单向平台、边界和冲线动作通过。');
