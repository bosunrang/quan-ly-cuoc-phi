'use strict';

const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync, renameSync, unlinkSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { badRequest } = require('../http.cjs');

// Node và Electron cùng dùng DPAPI của tài khoản Windows chạy máy chủ.
// Truyền qua stdin để khóa không xuất hiện trong dòng lệnh hoặc nhật ký.
function windowsProtect(bytes, decrypt) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    '$inputBytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$out = [Security.Cryptography.ProtectedData]::' +
      (decrypt ? 'Unprotect' : 'Protect') +
      '($inputBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($out))',
  ].join('\n');
  return new Promise((resolve, reject) => {
    const child = execFile(
      join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 10000 },
      (error, stdout) => {
        if (error || !stdout.trim()) return reject(new Error('Không xử lý được khóa VietMap.'));
        resolve(Buffer.from(stdout.trim(), 'base64'));
      },
    );
    child.stdin.on('error', reject);
    child.stdin.end(bytes.toString('base64'));
  });
}

function valid(key) {
  return /^[\x21-\x7e]{1,512}$/.test(key);
}

function readVietMapKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!valid(key)) throw badRequest('Nhập khóa API VietMap hợp lệ, không có khoảng trắng.');
  return key;
}

function createVietMapKeys(dbFile) {
  const file = dbFile + '.vietmap.key';
  const windows = process.platform === 'win32';
  let cached;
  // Đọc lại khi một tiến trình khác dùng cùng hồ sơ công ty vừa thay khóa.
  async function read() {
    let bytes;
    try {
      bytes = readFileSync(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const key = process.env.VIETMAP_API_KEY?.trim() || '';
      return { key, source: key ? 'environment' : 'none' };
    }
    if (!cached?.bytes.equals(bytes)) {
      cached = { bytes, decoded: windows ? windowsProtect(bytes, true) : Promise.resolve(bytes) };
    }
    const current = cached;
    try {
      const key = (await current.decoded).toString('utf8');
      if (!valid(key)) throw new Error('Khóa không hợp lệ.');
      return { key, source: 'saved' };
    } catch (error) {
      if (current === cached) cached = undefined;
      throw error;
    }
  }

  return {
    async status() {
      try {
        return { source: (await read()).source };
      } catch {
        return { source: 'unreadable' };
      }
    },
    async get() {
      try {
        return (await read()).key;
      } catch {
        return '';
      }
    },
    async save(value) {
      const key = readVietMapKey(value);
      const temp = file + '.' + randomUUID() + '.key';
      try {
        const decoded = Buffer.from(key);
        const bytes = windows ? await windowsProtect(decoded, false) : decoded;
        writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 });
        renameSync(temp, file);
        cached = { bytes, decoded: Promise.resolve(decoded) };
      } catch {
        try {
          unlinkSync(temp);
        } catch {
          // Có thể chưa tạo được tệp tạm.
        }
        throw badRequest('Không lưu được khóa VietMap. Hãy kiểm tra quyền ghi trên máy chủ.');
      }
    },
  };
}

module.exports = { createVietMapKeys, readVietMapKey };
