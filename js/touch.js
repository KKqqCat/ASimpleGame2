/* touch.js — 独立追踪每根手指，方向键之间可以滑动换向。 */
window.ASG = window.ASG || {};

ASG.Touch = {
  active: false,

  init(container, engine) {
    if (!container || this.initialized) return;
    this.initialized = true;
    container.setAttribute('role', 'group');
    container.setAttribute('aria-label', '触屏操作');
    const input = engine.input;
    const pointers = new Map();
    const coarse = window.matchMedia('(pointer: coarse)');
    const show = (active) => {
      this.active = active;
      document.body.classList.toggle('has-touch', active);
    };
    show(coarse.matches);
    coarse.addEventListener?.('change', event => show(event.matches));
    // 带鼠标的触屏电脑，第一次触摸时也显示虚拟按键。
    window.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' && !this.active) show(true);
    }, { capture: true });
    // 触屏电脑切回实体键盘时归还画面空间，混合操作时不打断仍按住的触点。
    window.addEventListener('keydown', event => {
      if (!this.active || pointers.size || event.repeat || event.isComposing ||
          event.ctrlKey || event.metaKey || event.altKey) return;
      if (Object.values(input.map).some(codes => codes.has(event.code))) show(false);
    }, { capture: true });

    const group = (name, actions) => {
      const wrap = document.createElement('div');
      wrap.className = name;
      for (const [action, label, path] of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1;
        button.dataset.act = action;
        button.setAttribute('aria-label', label);
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
        if (name === 'touch-actions') button.append(label);
        wrap.append(button);
      }
      container.append(wrap);
      return wrap;
    };

    const move = group('touch-move', [
      ['left', '向左', 'M16 4 6 12l10 8M18 9l-4 3 4 3'],
      ['right', '向右', 'M8 4l10 8-10 8M6 9l4 3-4 3'],
    ]);
    group('touch-actions', [
      ['switch', '换灵', 'M20 10a8 8 0 0 0-14-3L3 10m0-5v5h5M4 14a8 8 0 0 0 14 3l3-3m0 5v-5h-5'],
      ['attack', '施法', 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2ZM19 2v4m-2-2h4'],
      ['melee', '挥剑', 'M7 14 17 4l5-2-2 5-10 10M5 12l7 7M8.5 15.5l-5 5M2 19l3 3'],
      ['jump', '跳跃', 'M5 10l7-7 7 7M12 3v13M5 21h14'],
    ]);

    const press = (id, button) => {
      const previous = pointers.get(id);
      if (button === previous) return;
      if (previous) {
        pointers.delete(id);
        input.setVirtual(previous.dataset.act, false, id);
        if (![...pointers.values()].includes(previous)) previous.classList.remove('is-down');
      }
      if (button) {
        pointers.set(id, button);
        input.setVirtual(button.dataset.act, true, id);
        button.classList.add('is-down');
      }
    };
    container.addEventListener('pointerdown', event => {
      const button = event.target.closest('button[data-act]');
      if (!button || event.button !== 0) return;
      event.preventDefault();
      container.setPointerCapture(event.pointerId);
      press(event.pointerId, button);
    });
    container.addEventListener('pointermove', event => {
      if (pointers.get(event.pointerId)?.parentElement !== move) return;
      const next = document.elementFromPoint(event.clientX, event.clientY)?.closest('button[data-act]');
      if (next?.parentElement === move) press(event.pointerId, next);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      container.addEventListener(type, event => press(event.pointerId));
    }
    container.addEventListener('contextmenu', event => event.preventDefault());

    input.onClear(() => {
      for (const [id, button] of pointers) {
        button.classList.remove('is-down');
        if (container.hasPointerCapture(id)) container.releasePointerCapture(id);
      }
      pointers.clear();
    });
  },
};
