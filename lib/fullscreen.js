// 전체화면·발표 감지 (Windows 전용): 게임·영상 전체화면이나 발표(PowerPoint 쇼 등) 중인지 확인합니다.
//  - 윈도우 자체 판정(SHQueryUserNotificationState)을 PowerShell 로 읽기만 합니다. 화면을 캡처하거나 다른 창의 내용을 보지 않습니다.
//  - 켜 둔 동안에만 30초마다 한 번 확인하고, 확인에 실패하면 '아님'으로 봅니다. (Windows 가 아니면 항상 '아님')
'use strict';
const { execFile } = require('child_process');

const PS = "Add-Type -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern int SHQueryUserNotificationState(out int s);' -Name Q -Namespace W; $s = 0; [void][W.Q]::SHQueryUserNotificationState([ref]$s); [int]$s";
const BUSY = new Set([2, 3, 4]);      // 2 전체화면 앱·발표 설정 · 3 D3D 전체화면(게임) · 4 발표 모드  (1 화면보호기/잠금, 5~7 알림 받을 수 있음)

const parse = (out) => { const m = /(\d+)\s*$/.exec(String(out == null ? '' : out).trim()); return m ? Number(m[1]) : null; };
const isBusy = (n) => BUSY.has(n);

function createWatcher({ exec = execFile, platform = process.platform, log = () => {} } = {}) {
  let busy = false, running = false;
  function check() {
    if (platform !== 'win32') { busy = false; return Promise.resolve(false); }
    if (running) return Promise.resolve(busy);
    running = true;
    return new Promise((resolve) => {
      try {
        exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS], { timeout: 8000, windowsHide: true }, (err, stdout) => {
          running = false;
          if (err) { busy = false; log('fullscreen-check', err && err.message); return resolve(false); }
          busy = isBusy(parse(stdout)); resolve(busy);
        });
      } catch (e) { running = false; busy = false; log('fullscreen-check', e && e.message); resolve(false); }
    });
  }
  return { check, busy: () => busy, reset() { busy = false; } };
}

module.exports = { parse, isBusy, createWatcher, PS };
