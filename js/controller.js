/** 标准布局手柄。仅连接后逐帧读取，和触屏共用动作接口，不持久化设备信息。 */
window.ASG = window.ASG || {};

ASG.Controller = class {
  constructor(game, ui) {
    this.game = game;
    this.ui = ui;
    this.index = null;
    this.held = {};
    window.addEventListener('gamepadconnected', event => {
      const pad = event.gamepad;
      if (pad.mapping !== 'standard' || this.index !== null) return;
      this.index = pad.index;
    });
    window.addEventListener('gamepaddisconnected', event => {
      if (this.index === event.gamepad.index) this.disconnect();
    });
    const switchBack = () => this.setActive(false);
    window.addEventListener('pointerdown', switchBack);
    window.addEventListener('keydown', switchBack);
  }

  setActive(active) {
    if (this.active === active) return;
    this.active = active;
    document.body.classList.toggle('using-pad', active);
  }

  disconnect() {
    for (const key in this.held) this.game.input.setVirtual(key, false, 'pad');
    this.held = {};
    this.index = null;
    if (this.active && this.game.state === 'playing') this.game.setState('paused');
    this.setActive(false);
  }

  poll() {
    if (this.index === null || document.hidden || !document.hasFocus()) return;
    let pad;
    try {
      pad = navigator.getGamepads()[this.index];
    } catch {
      // 嵌入页面或浏览器隐私设置可能限制设备读取。
      this.disconnect();
      return;
    }
    if (!pad?.connected) return this.disconnect();

    const prev = this.held;
    const button = n => !!pad.buttons[n]?.pressed;
    // 摇杆回中阈值小于启动阈值，消除边缘抖动。
    const direction = (n, axis, name) => button(n) || axis > (prev[name] ? 0.28 : 0.52);
    const x = pad.axes[0], y = pad.axes[1];
    const held = this.held = {
      left: direction(14, -x, 'left'), right: direction(15, x, 'right'),
      up: direction(12, -y, 'up'), down: direction(13, y, 'down'),
      jump: button(0), back: button(1), melee: button(2), attack: button(3),
      switch: button(5), pause: button(9),
    };
    const pressed = key => held[key] && !prev[key];
    const game = this.game;
    for (const key in held) {
      if (pressed(key)) this.setActive(true);
    }
    if (game.state === 'playing') {
      if (pressed('pause')) return game.setState('paused');
      for (const key of ['left', 'right', 'jump', 'melee', 'attack', 'switch']) {
        if (held[key] !== prev[key]) game.input.setVirtual(key, held[key], 'pad');
      }
      return;
    }
    if (pressed('back') && this.ui.dialog.open) return this.ui.back();
    if (pressed('pause') && game.state === 'paused') return this.ui.action('continue');
    const step = Number(pressed('right') || pressed('down')) - Number(pressed('left') || pressed('up'));
    if (!step && !pressed('jump') && !pressed('pause')) return;
    this.navigate(step);
  }

  navigate(step) {
    if (this.ui.dialog.open && this.ui.view === 'guide' && step) {
      const panel = this.ui.dialog;
      panel.scrollBy(0, step * Math.floor(panel.clientHeight * 0.7));
      return;
    }
    const selector = this.ui.dialog.open
      ? '#panel section button, #panel input' : '#title button';
    const choices = [...document.querySelectorAll(selector)].filter(el => !el.disabled && el.getClientRects().length);
    if (!choices.length) return;
    let index = choices.indexOf(document.activeElement);
    if (index < 0) index = 0;
    const target = choices[(index + step + choices.length) % choices.length];
    target.focus();
    if (!step) target.click();
  }
};
