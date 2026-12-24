'use strict';
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, sep } = require('node:path');
const { auditProject } = require('./check-ui-standards.cjs');

// Khi chỉ stage một phần, kiểm cả nội dung Git sẽ ghi vào commit.
const paths = ['src', 'electron', 'package.json'];
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const staged = git('diff', '--cached', '--name-only', '-z', '--', ...paths);
if (staged) {
  const root = mkdtempSync(join(tmpdir(), 'cuoc-phi-index-'));
  try {
    const files = git('ls-files', '-z', '--', ...paths);
    execFileSync('git', ['checkout-index', '--prefix=' + root + sep, '-z', '--stdin'], {
      input: files,
    });
    const { errors } = auditProject(root);
    if (errors.length) {
      console.error('Lỗi giao diện trong phần đã stage:', errors.join('\n'));
      process.exitCode = 1;
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
