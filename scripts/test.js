#!/usr/bin/env node
'use strict';

// 各组独立进程运行，避免模拟的浏览器全局变量或存档污染下一组。
const { execFileSync } = require('node:child_process');
for (const name of ['smoke', 'input', 'melee', 'skills', 'enemies', 'ghost', 'music', 'session', 'routes', 'trial']) {
  console.log('\n▶ ' + name);
  execFileSync(process.execPath, [require.resolve('./' + name)], { stdio: 'inherit' });
}
console.log('\n全部测试通过。');
