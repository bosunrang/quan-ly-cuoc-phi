'use strict';

const { spawnSync } = require('node:child_process');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const files = ['electron', 'server', 'shared', 'tools', 'public']
  .flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true })
      .filter((name) => /\.[cm]?js$/.test(name))
      .map((name) => join(dir, name)),
  )
  .sort();

for (const file of files) {
  // Kiểm tra cú pháp mà không khởi động Electron hay mở cơ sở dữ liệu.
  const result = spawnSync(process.execPath, ['--check', file], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(`Đã kiểm tra cú pháp ${files.length} tệp JavaScript.`);
