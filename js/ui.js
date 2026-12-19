/** 页面界面负责菜单、快捷键、显示与存档，不直接改变游戏内的坐标或战斗数值。 */
window.ASG = window.ASG || {};

(() => {
  const byId = id => document.getElementById(id);
  const write = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };
  const chapterName = i => '第' + ['一', '二', '三'][i] + '章';
  const bestTime = seconds => ASG.Hud.clock(seconds, true);

  ASG.UI = class {
    constructor(engine, progress) {
      this.engine = engine;
      this.progress = progress;
      this.dialog = byId('panel');
      this.views = ['guide', 'chapters', 'summary'];
      this.hud = new ASG.Hud();
      this.syncSound();
      this.syncFullscreen();
      document.addEventListener('fullscreenchange', () => this.syncFullscreen());
      this.dialog.addEventListener('cancel', e => {
        e.preventDefault();
        this.back();
      });
      document.addEventListener('click', event => {
        const button = event.target.closest('button[data-action]');
        if (button) this.action(button.dataset.action, button);
      });
      window.addEventListener('keydown', e => this.shortcut(e));
      engine.onStateChange = state => this.enter(state);
      try { engine.showGhost = window.localStorage.getItem('stickline.showGhost') !== '0'; } catch {}
      byId('ghost').addEventListener('change', event => {
        engine.ghost.enabled = engine.showGhost = event.target.checked;
        engine.needsRender = true;
        try { window.localStorage.setItem('stickline.showGhost', engine.showGhost ? '1' : '0'); } catch {}
      });
      byId('music').addEventListener('change', () => ASG.Music.toggle());
    }

    syncSound() {
      const muted = this.engine.sfx.muted;
      const button = byId('audio');
      const label = muted ? '开启声音' : '静音';
      button.setAttribute('aria-label', label);
      button.title = label + ' (M)';
      button.classList.toggle('muted', muted);
    }

    syncFullscreen() {
      const active = !!document.fullscreenElement;
      const button = byId('expand');
      button.hidden = !document.fullscreenEnabled;
      button.classList.toggle('full', active);
      button.title = active ? '退出全屏' : '全屏';
      button.setAttribute('aria-label', button.title);
    }

    action(action, button) {
      const game = this.engine;
      switch (action) {
        case 'equip': {
          const key = 'equip-' + button.dataset.key;
          game.input.setVirtual(key, true, 'inventory');
          game.input.setVirtual(key, false, 'inventory');
          button.blur();
          break;
        }
        case 'sound':
          game.sfx.toggle();
          this.syncSound();
          button?.blur();
          break;
        case 'fullscreen':
          (document.fullscreenElement ? document.exitFullscreen() :
            document.documentElement.requestFullscreen()).catch(() => this.syncFullscreen());
          button.blur();
          break;
        case 'pause': game.setState('paused'); break;
        case 'home': game.loadLevel(0, 'title'); break;
        case 'start': game.loadLevel(this.progress.next); break;
        case 'choose': game.loadLevel(Number(button.dataset.level)); break;
        case 'retry': game.reset(); break;
        case 'chapters': this.chapters(); break;
        case 'help': this.show('guide', '行旅手册', '玩法指南'); break;
        case 'continue':
          if (game.state === 'paused') game.setState('playing');
          else if (game.state === 'lost' || game.demoInput) game.reset();
          else if (game.world.levelIndex + 1 < ASG.Levels.length) game.loadLevel(game.world.levelIndex + 1);
          else this.action('home');
          break;
        case 'back': this.back(); break;
      }
    }

    shortcut(e) {
      if (e.repeat && e.code === 'Escape' && this.dialog.open) e.preventDefault();
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const state = this.engine.state;
      const key = e.code;
      if (key === 'KeyM') return this.action('sound');
      if (key === 'Escape' && this.dialog.open) return; // 原生 dialog 的 cancel
      if (key === 'KeyP' || key === 'Escape') {
        if (state === 'playing') {
          e.preventDefault(); // 避免同一 Escape 又被刚打开的 dialog 当成取消。
          this.action('pause');
        } else if (state === 'paused' && this.view === 'summary') this.action('continue');
        return;
      }
      if (key === 'KeyR' && this.dialog.open && this.view === 'summary') {
        e.preventDefault();
        return this.action('retry');
      }
      if (state !== 'title' || this.dialog.open || e.target.closest?.('button')) return;
      if (['Enter', 'NumpadEnter', 'Space'].includes(key)) {
        e.preventDefault();
        this.action('start');
      } else if (['KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft', 'KeyW', 'ArrowUp', 'KeyH'].includes(key)) {
        // 先开局，再由后注册的输入管理器接收同一次按键。
        this.action('start');
      }
    }

    enter(state) {
      const game = this.engine;
      document.body.dataset.state = state;
      byId('damage').style.opacity = 0;
      if (state === 'title' || state === 'playing') {
        if (this.dialog.open) this.dialog.close();
        this.view = null;
        if (state === 'title') {
          write(byId('start-text'), this.progress.next ? '继续旅程' : '开始游戏');
        } else {
          game.canvas.focus({ preventScroll: true });
          write(byId('chapter'), chapterName(game.world.levelIndex) + '　' + game.world.name);
          this.hud.update(game);
        }
        return;
      }
      if (state === 'won' && !game.demoInput) this.progress.record(game);
      this.summary();
    }

    show(view, kicker, heading) {
      this.view = view;
      this.dialog.dataset.view = view;
      for (const id of this.views) byId(id).hidden = id !== view;
      write(byId('panel-kicker'), kicker);
      write(byId('panel-title'), heading);
      if (!this.dialog.open) this.dialog.showModal();
      const section = byId(view);
      section.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
      this.dialog.scrollTop = 0;
    }

    back() {
      if (this.engine.state === 'title') this.dialog.close();
      else if (this.view !== 'summary') this.summary();
      else if (this.engine.state === 'paused') this.action('continue');
      else this.action('home');
    }

    summary() {
      const game = this.engine;
      const index = game.world.levelIndex;
      const last = index === ASG.Levels.length - 1;
      const paused = game.state === 'paused';
      const lost = game.state === 'lost';
      const heading = paused ? '暂停' : lost ? '此行未竟' : last ? '三境已渡' : '本章通关';
      const action = paused ? '继续游戏' : game.demoInput ? '亲自挑战' : lost ? '再次挑战' : last ? '返回首页' : '下一章';
      write(byId('result-time'), bestTime(game.elapsed));
      write(byId('result-spirits'), game.collected + ' / ' + game.spiritTotal);
      write(byId('result-kills'), game.kills + ' / ' + game.world.enemies.length);
      write(byId('result-score'), String(game.score));
      byId('route').hidden = !paused;
      byId('options').hidden = !paused;
      if (paused) {
        ASG.Hud.drawMap(game);
        byId('music').checked = ASG.Music.enabled;
        byId('ghost').checked = game.showGhost;
      }
      byId('achievements').hidden = !game.win;
      const earned = [true, game.collected === game.spiritTotal, game.kills === game.world.enemies.length];
      [...byId('achievements').children].forEach((badge, i) => badge.classList.toggle('earned', earned[i]));
      let note = game.bossAlive ? '击败暮影君，解除山门封印。' : '穿过右侧山门即可过关。';
      if (lost) note = game.bossAlive ? '红光蓄满前跳起或施放土盾，趁收招时反击。' : '按住挥剑可连续出招，不消耗灵气。';
      if (paused && game.ghost.available) note = '本章最快　' + bestTime(game.ghost.best.time) + '　·　青色残影标记最佳路线';
      if (game.demoInput) note = '演示模式不计入通关成绩。';
      else if (game.win) note = '最佳用时　' + bestTime(this.progress.records[index].time) +
        (this.progress.persistent ? '' : '　进度仅保留至本页关闭');
      write(byId('result-note'), note);
      write(byId('continue'), action);
      byId('summary').querySelector('[data-action="retry"]').hidden = lost || (game.win && !!game.demoInput);
      byId('summary').querySelector('[data-action="home"]').hidden = game.win && last;
      this.show('summary', chapterName(index) + ' · ' + game.world.name, heading);
    }

    chapters() {
      const list = byId('chapter-list');
      if (!list.children.length) {
        ASG.Levels.forEach((level, i) => {
          const button = document.createElement('button');
          button.dataset.action = 'choose';
          button.dataset.level = i;
          const canvas = document.createElement('canvas');
          canvas.width = 490;
          canvas.height = 220;
          const ctx = canvas.getContext('2d');
          ctx.scale(0.5, 0.5);
          ASG.Background.draw(ctx, { x: 0, y: 0 }, 980, 600, 0, i);
          const name = document.createElement('strong');
          name.textContent = level.name;
          const badges = document.createElement('div');
          badges.className = 'badges';
          for (const title of ['通关', '全收集', '全歼']) {
            const label = document.createElement('span');
            label.textContent = title;
            badges.append(label);
          }
          button.append(canvas, chapterName(i), name, document.createElement('span'), badges);
          list.append(button);
        });
      }
      [...list.children].forEach((button, i) => {
        const entry = this.progress.records[i];
        button.disabled = !this.progress.unlocked(i);
        let info = button.disabled ? '通过上一章解锁' : '开始挑战';
        if (entry) info = '最佳 ' + bestTime(entry.time);
        write(button.querySelector('span'), info);
        const badges = button.querySelector('.badges');
        badges.hidden = !this.progress.records.some(Boolean);
        const earned = [!!entry, entry?.spirits, entry?.enemies];
        [...badges.children].forEach((badge, n) => {
          badge.classList.toggle('earned', !!earned[n]);
          badge.setAttribute('aria-label', badge.textContent + (earned[n] ? '已获得' : '未获得'));
        });
      });
      write(byId('save-note'), '通关、全收集、全歼各得一印，可分次达成。' +
        (this.progress.persistent ? '' : ' 当前浏览器无法保存进度。'));
      this.show('chapters', '三境行旅', '章节选择');
    }
  };
})();
