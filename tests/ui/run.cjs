'use strict';
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawn } = require('node:child_process');
const { createApp } = require('../../server/index.cjs');
const seed = require('./fixtures.cjs');

async function run() {
  const { build } = await import('vite');
  const work = mkdtempSync(join(tmpdir(), 'cuoc-phi-ui-'));
  const staticRoot = join(work, 'web');
  let api;
  try {
    // Không dùng dist đang chạy, tệp .env, cổng dev hoặc SQLite của người dùng.
    await build({
      envFile: false,
      logLevel: 'error',
      build: {
        outDir: staticRoot,
        rollupOptions: { input: [resolve('index.html'), resolve(__dirname, 'preview.html')] },
      },
    });
    delete process.env.VIETMAP_API_KEY;
    global.fetch = async () => {
      throw new Error('Không gọi dịch vụ bên ngoài trong kiểm thử giao diện');
    };
    api = createApp({ dbFile: ':memory:', staticRoot, allowDevLogin: true });
    seed(api.db);
    const { port } = await api.listen(0, '127.0.0.1');
    await new Promise((ok, fail) => {
      const child = spawn(
        require('electron'),
        [join(__dirname, 'screen.cjs'), String(port), '--user-data-dir=' + join(work, 'profile')],
        { windowsHide: true, stdio: 'inherit', timeout: 180000 },
      );
      child.on('error', fail);
      child.on('close', (code, signal) =>
        code === 0 ? ok() : fail(new Error('Kiểm tra Electron thất bại ' + (signal ?? code))),
      );
    });
  } finally {
    await api?.close();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
