// Claude Code(claude 명령) 실행 도우미
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');

let found = false;
const dir = () => {
  const d = path.join(app.getPath('userData'), 'claude-session');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

function has() {
  if (found) return Promise.resolve(true);
  return new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where' : 'which', ['claude'], { windowsHide: true }, (err) => {
      found = !err; resolve(!err);
    });
  });
}

function kill(child) {
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    else child.kill('SIGKILL');
  } catch { /* 이미 끝남 */ }
}

// args 는 호출하는 쪽에서 미리 검증한 값만 넘길 것 (shell 사용)
function run(args, { stdin = '', timeout = 120000, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(new Error('취소했습니다.')); return; }
    const child = spawn('claude', args, { cwd: dir(), shell: true, windowsHide: true });
    if (signal) signal.addEventListener('abort', () => { kill(child); reject(new Error('취소했습니다.')); }, { once: true });
    let out = '', err = '';
    const timer = setTimeout(() => { kill(child); reject(new Error('시간이 초과되었습니다.')); }, timeout);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.stdin.on('error', () => {});
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

module.exports = { has, run, kill };
