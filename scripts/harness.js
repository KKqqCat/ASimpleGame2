'use strict';

// 沿用浏览器脚本加载顺序。仅替代画布及浏览器外壳，游戏逻辑直接使用生产代码。
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const noop = () => {};
const canvasStub = {
  width: 960, height: 540,
  clientWidth: 960, clientHeight: 540,
  style: {},
  getContext: () => new Proxy({}, {
    get: (target, key) => {
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') {
        return () => ({ addColorStop: noop });
      }
      return noop;
    },
  }),
};

global.ASG = {};
global.window = {
  addEventListener: noop, removeEventListener: noop,
  devicePixelRatio: 1, innerWidth: 960, innerHeight: 540,
  requestAnimationFrame: noop, ASG: global.ASG,
};
global.document = { getElementById: () => canvasStub, addEventListener: noop };

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const [, file] of html.matchAll(/<script src="(js\/[^"]+\.js)"/g)) {
  require(path.join(root, file));
}

function createGame(levelIndex = 0) {
  const engine = new global.ASG.Engine({ ...canvasStub });
  engine.loadLevel(levelIndex);
  return engine;
}

function sim(engine, seconds, inputs = {}, press = {}) {
  const steps = Math.round(seconds / engine.step);
  engine.input.down = { ...inputs };
  engine.input.pressedSet = { ...press };
  for (let i = 0; i < steps; i++) {
    engine.fixedUpdate(engine.step);
    engine.input.endFrame();
  }
}

module.exports = { ASG: global.ASG, canvasStub, createGame, sim, noop };
