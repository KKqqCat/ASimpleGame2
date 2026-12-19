/** 单局生命周期及固定步长模拟。界面通过 onStateChange / onFrame 观察，不参与碰撞。 */
window.ASG = window.ASG || {};

ASG.Engine = class {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = ASG.Input;
    this.sfx = ASG.Sfx;
    this.particles = new ASG.Particles();
    this.camera = new ASG.Camera(0, 0);
    this.world = this.player = null;
    this.entities = [];
    this.drawers = [];
    this.step = 1 / 120;
    this.acc = this.fps = 0;
    this.time = this.ringFlash = this.damageFlash = this.shake = 0;
    this.debug = false;
    this.showGhost = true;
    this.trial = false;
    this.state = 'playing';
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.particles.reducedMotion = this.reducedMotion;
    this.clearStats();
    this.resize();
  }

  get win() { return this.state === 'won'; }
  get lastChapter() { return this.world.levelIndex === ASG.Levels.length - 1; }
  get activeShield() { return this.entities.find(e => e instanceof ASG.EarthShield && !e.dead); }
  get bossAlive() { return this.entities.some(e => e.type === 'boss' && !e.dead); }
  get spiritGot() { return ASG.Spirit.order.reduce((sum, key) => sum + this.spiritCounts[key], 0); }

  clearStats() {
    this.elapsed = 0;
    this.kills = this.collected = this.score = 0;
    this.spiritCounts = Object.fromEntries(ASG.Spirit.order.map(key => [key, 0]));
    this.currentSpirit = 'gold';
  }

  prepareWorld(index) {
    this.world = new ASG.Scene().build(index);
    const { x, y } = this.world.spawn;
    this.player = new ASG.Stickman(x, y);
    this.player.onEvent = type => this.handlePlayerEvent(type);
  }

  loadLevel(index, state = 'playing') {
    this.trial = false;
    this.prepareWorld(index);
    this.reset(state);
  }

  startTrial() {
    this.trial = true;
    this.prepareWorld(0);
    this.reset();
  }

  nextChapter() {
    if (!this.win || this.lastChapter) return;
    const index = this.world.levelIndex + 1;
    if (!this.trial) return this.loadLevel(index);
    // 连战允许在两章间休息。只继承血量、库存、装备和累计成绩，不携带护盾和攻击。
    const hp = this.player.hp;
    this.prepareWorld(index);
    this.startChapter('playing', hp);
  }

  reset(state = 'playing') {
    if (this.trial && this.world.levelIndex !== 0) this.prepareWorld(0);
    this.clearStats();
    this.spiritTotal = this.trial ? ASG.Levels.reduce((n, level) => n + level.spirits.length, 0) : this.world.spirits.length;
    this.enemyTotal = this.trial ? ASG.Levels.reduce((n, level) => n + level.enemies.length, 0) : this.world.enemies.length;
    this.startChapter(state);
  }

  startChapter(state, hp = this.player.maxHp) {
    const { player, world } = this;
    this.time = this.ringFlash = this.damageFlash = this.shake = 0;
    this.demoInput = null;
    this.particles.clear();
    player.reset(world.spawn);
    player.hp = hp;
    for (const spirit of world.spirits) spirit.taken = false;
    // 每次从关卡定义恢复完整队列，已被移除的敌人也能重生。旧技能随旧队列一起释放。
    this.entities = [player, ...world.spirits];
    for (const { x, y, type } of world.enemies) this.addEntity(new ASG.Zombie(x, y, type));
    this.ghost = this.trial ? null : new ASG.Ghost(this, this.showGhost);
    this.camera.follow(player, world);
    this.setState(state);
  }

  setState(state) {
    this.input.clear();
    this.state = state;
    this.acc = 0;
    this.needsRender = true;
    this.onStateChange?.(state);
  }

  addEntity(e) { this.entities.push(e); }
  addDrawer(fn) { this.drawers.push(fn); }

  advance(seconds) {
    // 限制单次追帧量，后台恢复时不追算整段离开时间。
    this.acc += Math.min(seconds, 0.1);
    const advanced = this.acc + 1e-10 >= this.step;
    // 144 Hz 等非整数分频在整秒边界会留下一个极小的负舍入误差。
    while (this.acc + 1e-10 >= this.step) {
      this.acc = Math.max(0, this.acc - this.step);
      this.fixedUpdate(this.step);
      // 高刷新屏上没有物理步的帧仍要保留短按。低刷新屏一次按键仅消费一次。
      this.input.endFrame();
    }
    return advanced;
  }

  start() {
    if (this.rafId != null) return;
    let previous, lastPaint = -Infinity, frames = 0, duration = 0;
    const frame = now => {
      this.rafId = requestAnimationFrame(frame);
      const dt = previous == null ? 0 : (now - previous) / 1000;
      previous = now;
      this.beforeFrame?.();
      const still = this.state === 'paused' || (this.reducedMotion && this.state === 'title');
      const advanced = !still && this.advance(dt);
      // 不重复绘制相同物理状态。菜单只更新环境动画，限制在约 30 帧。
      const animate = this.state === 'playing' || now - lastPaint >= 32;
      if (this.needsRender || (advanced && animate)) {
        this.render();
        lastPaint = now;
        frames++;
      }
      this.onFrame?.();
      duration += dt;
      if (duration >= 0.5) {
        this.fps = Math.round(frames / duration);
        duration = frames = 0;
      }
    };
    this.rafId = requestAnimationFrame(frame);
  }

  stop() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.acc = 0;
  }

  fixedUpdate(dt) {
    if (this.state === 'paused') return;
    this.time += dt;
    this.particles.update(dt);
    this.shake = Math.max(0, this.shake - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt);
    this.ringFlash = Math.max(0, this.ringFlash - dt);
    if (this.state !== 'playing') {
      // 标题和结算保留环境动画，但敌人、得分与计时全部冻结。
      this.player.idle(dt, this.world);
      return;
    }
    if (this.input.pressed('reset')) return this.reset();
    this.demoInput?.(this.input, this.player.x);
    if (this.input.pressed('debug')) this.debug = !this.debug;
    if (this.input.pressed('switch')) this.switchSpirit();
    for (const key of ASG.Spirit.order) {
      if (this.input.pressed('equip-' + key) && this.spiritCounts[key] && key !== this.currentSpirit) {
        this.currentSpirit = key;
        this.sfx.switch_();
        break;
      }
    }
    this.elapsed += dt;

    // 先移动玩家，再处理当步产生的攻击和护盾，最后才判定敌人接触伤害。
    this.player.update(dt, this);
    if (this.player.x > this.world.finish.x - this.player.r && this.bossAlive) {
      this.player.x = this.world.finish.x - this.player.r;
      this.player.vx = Math.min(0, this.player.vx);
    }
    for (const e of this.entities) {
      if (e !== this.player && !(e instanceof ASG.Zombie) && !e.dead) e.update?.(dt, this);
    }
    const shield = this.activeShield ?? null;
    for (const e of this.entities) {
      if (!(e instanceof ASG.Zombie) || e.dead) continue;
      e.update(dt, this, shield);
      if (this.state === 'lost') return;
    }
    for (let i = this.entities.length - 1; i >= 0; i--) {
      if (this.entities[i].dead) this.entities.splice(i, 1);
    }
    this.ghost?.step(this);
    this.camera.follow(this.player, this.world, dt);
    if (this.player.x >= this.world.finish.x - 10 && !this.bossAlive) {
      this.player.finish();
      this.ghost?.commit(this);
      this.setState('won');
    }
  }

  handlePlayerEvent(type) {
    const p = this.player;
    switch (type) {
      case 'jump':
      case 'land':
        this.sfx[type]();
        this.particles.dust(p.x, p.y + p.r, type === 'jump' ? 6 : 8, 100);
        break;
      case 'step':
        this.particles.dust(p.x - p.facing * 8, p.y + p.r, 3, 60);
        break;
      case 'win':
        this.sfx.win();
        this.particles.confetti(p.x, p.y - 24);
        break;
      case 'melee': this.sfx.melee(); break;
      case 'attack': return this.tryAttack(p);
    }
  }

  enemyDefeated(enemy) {
    this.kills++;
    const points = enemy.type === 'boss' ? 100 : 20;
    this.score += points;
    this.particles.reward(enemy.x, enemy.y - enemy.r - 23, points, '#ffe1a5');
    this.shake = enemy.type === 'boss' ? 0.23 : 0.065;
  }

  shieldBlock(enemy, shield, nx, ny) {
    shield.block();
    this.sfx.shieldHit();
    this.particles.burst(shield.x + nx * shield.r, shield.y + ny * shield.r, {
      n: 10, speed: 140, life: 0.4, size: 2.4, color: '#ffd588', grav: 100, shape: 'spark',
    });
  }

  hitPlayer(enemy) {
    const p = this.player;
    if (!p || this.state !== 'playing' || p.invuln > 0) return;
    const shield = this.activeShield;
    if (shield) {
      const dx = enemy.x - shield.x;
      const dy = enemy.y - shield.y;
      const dist = Math.hypot(dx, dy) || 1;
      this.shieldBlock(enemy, shield, dx / dist, dy / dist);
      enemy.vx = (Math.sign(dx) || 1) * 100;
      enemy.attackCd = 1;
      return;
    }
    p.invuln = 1.2;
    p.vx = (Math.sign(p.x - enemy.x) || 1) * 320;
    p.vy = -260;
    p.hp = Math.max(0, p.hp - 25);
    this.shake = 0.15;
    this.damageFlash = 0.3;
    // 扣除当前装备，结果可预期。累计收集数量独立于可用灵气。
    if (this.spiritCounts[this.currentSpirit]) this.consumeSpirit();
    this.particles.burst(p.x, p.y - 10, {
      n: 12, speed: 160, life: 0.5, size: 2.4, color: '#ff705a', grav: 300,
    });
    if (p.hp > 0) this.sfx.hurt();
    else {
      p.finish(false);
      this.sfx.death();
      this.setState('lost');
    }
  }

  switchSpirit(silent = false) {
    const order = ASG.Spirit.order;
    const index = order.indexOf(this.currentSpirit);
    for (let i = 1; i <= order.length; i++) {
      const key = order[(index + i) % order.length];
      if (this.spiritCounts[key]) {
        this.currentSpirit = key;
        if (!silent) this.sfx.switch_();
        return true;
      }
    }
    return false;
  }

  consumeSpirit() {
    if (--this.spiritCounts[this.currentSpirit] === 0) this.switchSpirit(true);
  }

  tryAttack(player) {
    const type = this.currentSpirit;
    if (!this.spiritCounts[type]) {
      this.ringFlash = 0.5;
      this.sfx.denied();
      return false;
    }
    const spell = ASG.Spells[type];
    this.consumeSpirit();
    const x = player.x + player.facing * 16;
    const y = player.y - 12;
    const entity = spell.create(player, x, y, this);
    if (entity) this.addEntity(entity);
    this.sfx[spell.sound]();
    this.particles.burst(x, y, {
      n: 10, speed: 165, life: 0.38, size: 2.4, grav: 0,
      shape: spell.shape, color: ASG.Spirit.colors[type],
    });
    return true;
  }

  collectSpirit(spirit) {
    this.collected++;
    this.spiritCounts[spirit.color]++;
    if (!this.spiritCounts[this.currentSpirit]) this.currentSpirit = spirit.color;
    this.score += 10;
    // 空中拾取时数字出现在头顶偏后，避免挡住起跳方向。
    const { x, y, facing } = this.player;
    this.particles.reward(x - 12 * facing, Math.min(y - 46, spirit.y - 26), 10, ASG.Spirit.colors[spirit.color]);
    this.sfx.coin();
    this.particles.burst(spirit.x, spirit.y, {
      n: 10, speed: 130, life: 0.55, size: 2.4, color: ASG.Spirit.colors[spirit.color], grav: 260,
    });
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4e6 / (w * h)));
    const scale = Math.max(h / 860, Math.min(h / 600, w / 420));
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    // 重复 resize 事件不清空画布，也不打断正在平滑跟随的镜头。
    if (this.canvas.width === width && this.canvas.height === height &&
        this.viewW === w / scale && this.viewH === h / scale) return;
    this.viewW = this.camera.viewW = w / scale;
    this.viewH = this.camera.viewH = h / scale;
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    if (this.world) this.camera.follow(this.player, this.world);
    this.needsRender = true;
  }

  render() {
    const { ctx, camera, world, viewW, viewH } = this;
    this.needsRender = false;
    world.time = this.reducedMotion ? 0 : this.time;
    world.gateLocked = this.bossAlive;
    world.title = this.state === 'title';
    ASG.Background.draw(ctx, camera, viewW, viewH, world.time, world.levelIndex);
    camera.apply(ctx);
    if (!this.reducedMotion && this.shake > 0) {
      ctx.translate(this.shake * 21 * Math.sin(this.time * 114), this.shake * 15 * Math.cos(this.time * 162));
    }
    world.draw(ctx, camera);
    for (const draw of this.drawers) draw(ctx, this);
    if (!world.title) {
      this.ghost?.draw(ctx, this);
      for (const e of this.entities) {
        if (e instanceof ASG.Spirit || e instanceof ASG.Zombie) e.draw(ctx, this);
      }
    }
    this.player.draw(ctx, this);
    if (this.state === 'playing' || this.state === 'paused') {
      for (const e of this.entities) {
        if (e === this.player || e instanceof ASG.Spirit || e instanceof ASG.Zombie) continue;
        e.draw?.(ctx, this);
      }
    }
    this.particles.draw(ctx);
    if (this.debug && !world.title) this.drawDebug(ctx);
    camera.restore(ctx);
  }

  drawDebug(ctx) {
    const p = this.player;
    ctx.save();
    ctx.strokeStyle = '#ffcd74';
    ctx.lineWidth = 1;
    for (const e of this.entities) {
      if (!e.r || e.taken) continue;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.translate(this.camera.x + 10, this.camera.y + this.viewH - 88);
    ctx.fillStyle = 'rgba(2,12,20,.85)';
    ctx.fillRect(0, 0, 330, 51);
    ctx.fillStyle = '#e4ffef';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(this.fps + ' FPS   ' + p.state + '   entities ' + this.entities.length +
      '   spirits ' + this.collected + '/' + this.spiritTotal, 10, 19);
    ctx.fillText('pos ' + Math.round(p.x) + ',' + Math.round(p.y) + '   v ' +
      Math.round(p.vx) + ',' + Math.round(p.vy) + '   ground ' + p.onGround, 10, 38);
    ctx.restore();
  }
};
