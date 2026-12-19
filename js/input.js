/* input.js — 将键盘、触屏和演示输入合并为动作。按下沿一直保留到物理步消费。 */
window.ASG = window.ASG || {};

ASG.Input = {
  map: {},          // 动作 -> 绑定的 KeyboardEvent.code 集合
  keys: new Set(),  // 当前按住的物理键
  down: {},         // 动作 -> 是否至少有一个物理键按住
  pressedSet: {},
  virtual: {},      // 动作 -> 触点 ID / 其他虚拟输入来源的集合
  clearListeners: new Set(),

  init() {
    if (this.initialized) return;
    this.initialized = true;
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target?.isContentEditable || target?.closest?.('dialog, input, textarea, select')) return;
      // 给菜单按钮保留原生键盘激活行为，避免空格同时触发跳跃。
      if (['Enter', 'NumpadEnter', 'Space'].includes(e.code) &&
          target?.closest?.('button, a[href], [role="button"]')) return;
      for (const action in this.map) {
        if (!this.map[action].has(e.code)) continue;
        e.preventDefault();
        if (e.repeat) continue;
        if (!this.isDown(action)) this.pressedSet[action] = true;
        this.keys.add(e.code);
        this.down[action] = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      // 即使焦点已经移到菜单，也要释放之前按下的键。
      if (!this.keys.delete(e.code)) return;
      for (const action in this.map) {
        const codes = this.map[action];
        if (codes.has(e.code)) this.down[action] = [...codes].some(code => this.keys.has(code));
      }
    });
    window.addEventListener('blur', () => this.clear());
    window.addEventListener('pagehide', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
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

  setVirtual(action, value, source = 'demo') {
    if (value) {
      if (!this.isDown(action)) this.pressedSet[action] = true;
      if (!this.virtual[action]) this.virtual[action] = new Set();
      this.virtual[action].add(source);
    } else if (this.virtual[action]) {
      this.virtual[action].delete(source);
      if (!this.virtual[action].size) delete this.virtual[action];
    }
  },

  onClear(fn) {
    this.clearListeners.add(fn);
    return () => this.clearListeners.delete(fn);
  },

  clear() {
    this.keys.clear();
    this.down = {};
    this.virtual = {};
    this.endFrame();
    for (const listener of this.clearListeners) listener();
  },

  /** 只在处理完一次物理步后调用，渲染帧可能不含物理步。 */
  endFrame() {
    this.pressedSet = {};
  },
};
