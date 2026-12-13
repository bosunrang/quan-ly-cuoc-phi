'use strict';

const { Worker } = require('node:worker_threads');
const { join } = require('node:path');
const { HttpError } = require('../http.cjs');

// Một worker cho mỗi máy chủ. Các lượt xuất chạy lần lượt, không nhân số
// workbook lớn trong bộ nhớ khi nhiều máy cùng xuất. Thu hồi sau khi rảnh.
function createRenderer() {
  const pending = new Map();
  let sequence = 0;
  let worker;
  let idle;
  let closed = false;

  function fail(thread, error) {
    if (thread !== worker) return;
    worker = null;
    clearTimeout(idle);
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }

  function start() {
    const thread = new Worker(join(__dirname, 'render-worker.cjs'));
    thread.on('error', (error) => fail(thread, error));
    thread.on('exit', () => fail(thread, new Error('Tác vụ xuất báo cáo đã dừng.')));
    thread.on('message', ({ id, result, error }) => {
      const task = pending.get(id);
      if (!task) return;
      pending.delete(id);
      if (error)
        task.reject(
          error.status ? new HttpError(error.status, error.message) : new Error(error.message),
        );
      else task.resolve(result);
      if (!pending.size) {
        idle = setTimeout(() => {
          worker = null;
          void thread.terminate();
        }, 30_000);
        idle.unref();
      }
    });
    return thread;
  }

  return {
    render(job) {
      if (closed) throw new Error('Máy chủ đang đóng.');
      clearTimeout(idle);
      worker ??= start();
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        worker.postMessage({ id, job });
        pending.set(id, { resolve, reject });
      });
    },
    async close() {
      closed = true;
      if (!worker) return;
      const thread = worker;
      fail(thread, new Error('Máy chủ đang đóng.'));
      await thread.terminate();
    },
  };
}

module.exports = { createRenderer };
