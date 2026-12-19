#!/usr/bin/env node
'use strict';

// 可选的单文件发行版。使用与开发版相同的 HTML、脚本顺序和图形资源，运行时不请求网络。
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const svg = file => 'data:image/svg+xml;base64,' + Buffer.from(read(file)).toString('base64');

function build() {
  return read('index.html')
    .replace(/<script src="(js\/[^"]+\.js)"><\/script>/g, (_, file) =>
      '<script>\n' + read(file) + '\n</script>')
    .replace(/<link rel="stylesheet" href="(css\/[^"]+\.css)">/g, (_, file) => {
      const css = read(file).replace(/url\(['"]?\.\.\/(art\/[\w-]+\.svg)['"]?\)/g,
        (_, asset) => 'url("' + svg(asset) + '")');
      return '<style>\n' + css + '\n</style>';
    })
    .replace(/(src|href)="(art\/[\w-]+\.svg)"/g, (_, attr, file) => attr + '="' + svg(file) + '"');
}

if (require.main === module) {
  const output = path.join(root, 'dist', 'stickline.html');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, build());
  console.log(output);
}

module.exports = build;
