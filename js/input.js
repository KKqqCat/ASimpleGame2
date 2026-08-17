/* ============================================================
 * input.js — 输入管理（键盘 + 触屏虚拟按键）
 * 扩展点：ASG.Input.bind(action, ...code) 支持任意新按键
 * ============================================================ */
window.ASG = window.ASG || {};

ASG.Input = {
  map: {},          // action -> Set<KeyboardEvent.code>
  down: {},         // action -> bool（按住）
  pressedSet: {},   // action -> bool（本帧刚按下，边沿触发）
  virtual: {},      // action -> bool（触屏虚拟按键）

  init() {
    const prevent = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'];
    window.addEventListener('keydown', (e) => {
      for (const action in this.map) {
        if (this.map[action].has(e.code)) {
          if (!e.repeat) this.pressedSet[action] = true;
          this.down[action] = true;
          if (prevent.includes(e.code)) e.preventDefault();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      for (const action in this.map) {
        if (this.map[action].has(e.code)) this.down[action] = false;
      }
    });
    window.addEventListener('blur', () => {
      this.down = {};
      this.virtual = {};
    });
  },

  bind(action, ...codes) {
    if (!this.map[action]) this.map[action] = new Set();
    for (const c of codes) this.map[action].add(c);
  },

  isDown(action) {
    return !!this.down[action] || !!this.virtual[action];
  },

  pressed(action) {
    return !!this.pressedSet[action];
  },

  setVirtual(action, v) {
    // 上升沿也计入 pressed，触屏/演示的跳跃等边沿动作才有效
    if (v && !this.virtual[action]) this.pressedSet[action] = true;
    this.virtual[action] = v;
  },

  /** 每帧末尾调用，清空边沿触发标记 */
  endFrame() {
    this.pressedSet = {};
  },
};
