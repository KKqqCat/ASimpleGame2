#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { ASG, createGame, sim } = require('./harness');

function checkFresh(g) {
  const { world, player } = g;
  const roster = g.entities.filter(e => e instanceof ASG.Zombie);
  assert.deepEqual(roster.map(({ x, y, type }) => ({ x, y, type })), world.enemies);
  assert.ok(roster.every(e => !e.dead && e.hp === e.maxHp && e.mode === 'seek'));
  assert.equal(g.entities.length, world.spirits.length + world.enemies.length + 1);
  assert.equal(new Set(g.entities).size, g.entities.length);
  assert.ok(world.spirits.every(s => !s.taken && g.entities.includes(s)));
  assert.equal(g.state, 'playing');
  assert.equal(player.hp, player.maxHp);
  assert.deepEqual({ x: player.x, y: player.y }, world.spawn);
  assert.equal(player.swing, null);
  assert.equal(g.currentSpirit, 'gold');
  assert.equal(g.activeShield, undefined);
  assert.equal(g.particles.list.length, 0);
  assert.equal(g.camera.x, 0);
  assert.equal(g.demoInput, null);
  for (const n of [g.time, g.elapsed, g.acc, g.score, g.kills, g.spiritGot, g.collected, g.shake,
    g.damageFlash, g.ringFlash, player.invuln, player.attackT]) assert.equal(n, 0);
  assert.ok(!g.input.isDown('right') && !g.input.pressed('melee'));
}

for (let index = 0; index < ASG.Levels.length; index++) {
  const g = createGame(index);
  const { world, player } = g;
  checkFresh(g);
  g.setState('title');
  sim(g, 10, { right: true, melee: true });
  assert.equal(g.elapsed, 0);
  assert.equal(player.x, world.spawn.x);
  assert.equal(g.kills, 0);
  g.setState('playing');
  sim(g, 1, { right: true });
  assert.equal(g.collected, 2);
  const other = ASG.Spirit.order.find(key => key !== g.currentSpirit && g.spiritCounts[key]);
  sim(g, g.step, {}, { ['equip-' + other]: true });
  assert.equal(g.currentSpirit, other, '可以直接选择已拾取的灵气');
  sim(g, g.step, {}, { 'equip-fire': true });
  assert.equal(g.currentSpirit, other, '无法选中空槽');
  sim(g, g.step, {}, { 'equip-gold': true }); // 第二关的另一枚是护盾，此处验证无盾受伤。
  const available = g.spiritGot;
  sim(g, g.step, {}, { attack: true });
  assert.equal(g.spiritGot, available - 1);
  assert.equal(g.collected, 2);
  assert.ok(g.spiritCounts[g.currentSpirit] > 0, '自动装备可用属性');
  g.hitPlayer({ x: player.x + 30 });
  assert.equal(g.spiritGot, 0);
  assert.equal(g.collected, 2);
  assert.equal(player.hp, 75);

  const enemy = g.entities.find(e => e instanceof ASG.Zombie);
  while (!enemy.dead) enemy.hurt(g, {});
  sim(g, g.step);
  assert.ok(!g.entities.includes(enemy));
  g.spiritCounts.earth = 1;
  g.currentSpirit = 'earth';
  g.tryAttack(player);
  g.input.setVirtual('right', true, 5);
  g.setState('paused');
  const frozen = [player.x, g.camera.x, g.time, g.elapsed, g.activeShield.age];
  sim(g, 4, { right: true, jump: true }, { attack: true });
  assert.deepEqual([player.x, g.camera.x, g.time, g.elapsed, g.activeShield.age], frozen);
  g.setState('playing');
  assert.ok(!g.input.isDown('right'));
  g.input.setVirtual('melee', true, 1);
  g.advance(g.step * 1.5);
  assert.ok(g.activeShield);
  g.reset();
  checkFresh(g);

  // 死亡当步停止结算，不在遍历中途替换队列，也不会原地再次扣血。
  player.hp = 25;
  const z = new ASG.Zombie(player.x + 10, player.y);
  g.addEntity(z);
  sim(g, 1);
  assert.equal(g.state, 'lost');
  assert.equal(player.hp, 0);
  assert.equal(player.state, 'lost');
  assert.ok(player.onGround && !player.swing && !player.attackT);
  assert.equal(g.elapsed, g.step);
  g.reset();
  checkFresh(g);

  player.x = world.finish.x;
  player.y = world.finish.y - player.r;
  if (g.bossAlive) {
    sim(g, 0.1, { right: true });
    assert.ok(!g.win && player.x + player.r <= world.finish.x);
    const boss = g.entities.find(e => e.type === 'boss');
    while (!boss.dead) boss.hurt(g, {});
  }
  sim(g, 0.1, { right: true });
  assert.ok(g.win);
  const time = g.elapsed;
  sim(g, 5, { left: true, melee: true });
  assert.equal(g.elapsed, time);
  g.reset();
  checkFresh(g);
}

// 高频渲染保留边沿，低频渲染不重复出招，物理和相机跟随一致。
const snapshots = [];
for (const hz of [30, 60, 120, 144, 240]) {
  const g = createGame();
  g.input.down = { right: true, melee: true };
  for (let frame = 0; frame < 4 * hz; frame++) g.advance(1 / hz);
  snapshots.push([g.player.x, g.player.hp, g.kills, g.elapsed, g.camera.x]);
}
for (const snap of snapshots) assert.deepEqual(snap, snapshots[0]);

// 手机浏览器可能连续发送相同尺寸的 resize。只有真正改变视口时才重置镜头。
{
  const g = createGame();
  sim(g, 2.5, { right: true, melee: true });
  const x = g.camera.x;
  const width = g.viewW;
  g.resize();
  assert.equal(g.camera.x, x);
  g.canvas.clientWidth = 390;
  g.canvas.clientHeight = 844;
  g.resize();
  assert.ok(g.viewW < width && g.camera.x > x && g.needsRender);
}

// 保留不同挑战的最佳成绩，拒绝把演示写入存档。
const db = new Map();
window.localStorage = { getItem: k => db.get(k) ?? null, setItem: (k, v) => db.set(k, v) };
const progress = new ASG.Progress();
const other = new ASG.Progress();
const game = createGame();
assert.ok(progress.unlocked(0) && !progress.unlocked(1));
game.state = 'won';
game.elapsed = 15;
game.demoInput = () => {};
progress.record(game);
assert.equal(db.size, 0);
game.demoInput = null;
game.collected = game.spiritTotal;
progress.record(game);
game.collected = 0;
game.elapsed = 21;
game.kills = game.world.enemies.length;
other.record(game);
const saved = new ASG.Progress();
assert.equal(saved.next, 1);
assert.deepEqual(saved.records[0], { time: 15, spirits: true, enemies: true });
assert.ok(saved.unlocked(1) && !saved.unlocked(2));

for (const raw of ['{bad', 'null', '[{"time":-1}]', '[{"time":"7"}]']) {
  db.set(ASG.Progress.key, raw);
  assert.equal(new ASG.Progress().next, 0);
}
Object.defineProperty(window, 'localStorage', { get() { throw Error('不可用'); } });
const transient = new ASG.Progress();
transient.record(game);
assert.ok(transient.unlocked(1) && !transient.persistent);

console.log('三章重开、暂停、死亡、首领封印、帧率一致性、存档合并和降级通过。');
