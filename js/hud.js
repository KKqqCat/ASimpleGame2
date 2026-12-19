/** 战斗界面与暂停地图只读取本局快照。颜色以外，五行还各有独立图纹。 */
window.ASG = window.ASG || {};

(() => {
  const byId = id => document.getElementById(id);
  const write = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };

  ASG.Hud = class {
    constructor() {
      this.slots = ASG.Spirit.order.map((key, i) => {
        const name = ASG.Spirit.names[key];
        const spell = ASG.Spells[key];
        const slot = document.createElement('button');
        slot.style.setProperty('--ink', ASG.Spirit.colors[key]);
        slot.dataset.action = 'equip';
        slot.dataset.key = key;
        slot.title = name + ' · ' + spell.name + ' (' + (i + 1) + ')';
        const glyph = document.createElement('canvas');
        glyph.width = glyph.height = 48;
        const ctx = glyph.getContext('2d');
        ctx.translate(24, 24);
        ASG.Spirit.drawGlyph(ctx, key, 20);
        const count = document.createElement('b');
        slot.append(glyph, count);
        byId('inventory').append(slot);
        const item = document.createElement('li');
        const label = document.createElement('strong');
        label.style.color = ASG.Spirit.colors[key];
        label.textContent = name + ' · ' + spell.name;
        item.append(label, spell.hint);
        byId('spell-list').append(item);
        return { key, slot, count };
      });
    }

    update(game) {
      if (game.state !== 'playing') return;
      const hp = byId('hp');
      if (Number(hp.getAttribute('aria-valuenow')) !== game.player.hp) {
        hp.setAttribute('aria-valuenow', game.player.hp);
        hp.querySelectorAll('i').forEach((piece, i) => piece.classList.toggle('empty', i * 25 >= game.player.hp));
      }
      const { spawn, finish } = game.world;
      const progress = ASG.math.clamp((game.player.x - spawn.x) / (finish.x - spawn.x), 0, 1);
      byId('distance').style.width = (progress * 100).toFixed(1) + '%';
      write(byId('clock'), ASG.Hud.clock(game.elapsed));
      write(byId('collected'), game.collected + ' / ' + game.spiritTotal);
      write(byId('notice'), this.notice(game));
      byId('damage').style.opacity = game.damageFlash / 0.3;
      byId('shortcuts').classList.toggle('fade', game.elapsed > 9 || game.debug);
      this.inventory(game);
    }

    inventory(game) {
      for (const entry of this.slots) {
        const { key, slot, count } = entry;
        const n = game.spiritCounts[key];
        const active = key === game.currentSpirit && !!n;
        if (entry.amount === n && entry.active === active) continue;
        entry.amount = n;
        entry.active = active;
        slot.classList.toggle('active', active);
        slot.classList.toggle('empty', !n);
        slot.disabled = !n;
        slot.setAttribute('aria-pressed', active);
        slot.setAttribute('aria-label', ASG.Spells[key].name + '，剩余 ' + n + ' 枚');
        write(count, String(n || ''));
      }
      const equipped = game.spiritCounts[game.currentSpirit] ? game.currentSpirit : null;
      if (equipped === this.equipped) return;
      this.equipped = equipped;
      document.body.style.setProperty('--equipped', ASG.Spirit.colors[equipped] || '#a8dfdd');
      write(byId('equipped'), equipped ? ASG.Spirit.names[equipped] + ' · ' + ASG.Spells[equipped].name : '未持灵气');
    }

    notice(game) {
      const { x } = game.player;
      const distance = game.world.finish.x - x;
      const touch = ASG.Touch.active || document.body.classList.contains('using-pad');
      if (game.demoInput) return touch ? '演示中 · 暂停后可重新挑战' : '演示中 · 按 R 亲自挑战';
      if (game.ringFlash > 0) return '灵气不足，可挥剑迎敌';
      if (game.bossAlive && distance < 860) {
        const boss = game.entities.find(e => e.type === 'boss');
        return distance < 150 && x - boss.x > 52 ? '← 回身迎战暮影君' : '击败暮影君，解除封印';
      }
      if (distance < 420 && !game.bossAlive) {
        if (game.collected === game.spiritTotal && game.kills === game.enemyTotal) return '三印齐备，穿过山门';
        if (game.world.spirits.some(s => !s.taken && s.x < x - 45)) return '暂停可查看遗漏的灵气';
        return '穿过山门 →';
      }
      if (game.world.levelIndex === 0 && !game.trial) {
        if (x > 300 && x < 655 && !game.kills) {
          return touch ? '按住挥剑连斩，或施法迎敌' : '按住 H 连斩，或按 J 施法';
        }
        if (x >= 580 && x < 990 && game.elapsed < 9) {
          return touch ? '长按跳跃登上栈道' : '长按空格，跳上栈道';
        }
      }
      if (game.time < 3) {
        if (game.trial) return game.bossAlive ? '连战终章，击败暮影君' : '一命三境 · 生命与灵气跨章保留';
        return game.bossAlive ? '向右前行，击败暮影君' : '向右前行，穿过山门';
      }
      return '';
    }

    static clock(seconds, precise = false) {
      const pad = n => String(n).padStart(2, '0');
      const tenths = Math.floor(seconds * 10 + 1e-7);
      return pad(Math.floor(tenths / 600)) + ':' + pad(Math.floor(tenths / 10) % 60) +
        (precise ? '.' + tenths % 10 : '');
    }

    // 缩略图按横向真实距离、纵向放大后的高度绘制，短平台仍能辨认。
    static drawMap(game) {
      const { world, player, camera } = game;
      const canvas = byId('map');
      const ctx = canvas.getContext('2d');
      const x = v => 18 + (canvas.width - 40) * v / world.finish.x;
      const y = v => 22 + (v - 170) * 0.32;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#9ce6e910';
      const right = x(Math.min(world.finish.x, camera.x + camera.viewW));
      ctx.fillRect(x(camera.x), 0, right - x(camera.x), canvas.height);
      ctx.lineCap = 'round';
      for (const s of world.segments) {
        ctx.strokeStyle = s.kind === 'ground' ? '#68a8a9' : '#a4ccd0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x(s.ax), y(s.ay));
        ctx.lineTo(x(Math.min(s.bx, world.finish.x)), y(s.by));
        ctx.stroke();
      }
      for (const s of world.spirits) {
        if (s.taken) continue;
        ctx.fillStyle = ASG.Spirit.colors[s.color];
        ctx.beginPath();
        ctx.arc(x(s.x), y(s.y) - 4, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const e of game.entities) {
        if (!(e instanceof ASG.Zombie) || e.dead) continue;
        const size = e.type === 'boss' ? 12 : 7;
        ctx.fillStyle = '#ff7d70';
        ctx.beginPath();
        ctx.moveTo(x(e.x) - size, y(e.y) - 3);
        ctx.lineTo(x(e.x), y(e.y) - 3 - size * 1.8);
        ctx.lineTo(x(e.x) + size, y(e.y) - 3);
        ctx.fill();
      }
      ctx.strokeStyle = game.bossAlive ? '#ff7d70' : '#ffc86a';
      ctx.lineWidth = 4;
      ctx.strokeRect(x(world.finish.x) - 8, y(world.finish.y) - 24, 16, 24);
      const px = x(player.x), py = Math.max(23, y(player.y) - 6);
      ctx.fillStyle = '#fff8e2';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 11, py - 20);
      ctx.lineTo(px + 11, py - 20);
      ctx.closePath();
      ctx.strokeStyle = '#112637';
      ctx.stroke();
      ctx.fill();
    }
  };
})();
