// 전체화면·발표 감지: 결과 해석 · 윈도우가 아니면 항상 '아님' · 실패하면 '아님' · 동시에 여러 번 실행하지 않음
const assert = require('assert');
const fs = require('../lib/fullscreen');
assert.strictEqual(fs.parse('3\r\n'), 3); assert.strictEqual(fs.parse(' 5 '), 5); assert.strictEqual(fs.parse(''), null); assert.strictEqual(fs.parse('오류'), null);
for (const [n, b] of [[1, false], [2, true], [3, true], [4, true], [5, false], [6, false], [7, false], [null, false]]) assert.strictEqual(fs.isBusy(n), b, `상태 ${n}`);
(async () => {
  const calls = []; let reply = [null, '3\r\n'];
  const exec = (cmd, args, opt, cb) => { calls.push([cmd, args, opt]); setTimeout(() => cb(...reply), 5); };
  const w = fs.createWatcher({ exec, platform: 'win32' });
  assert.strictEqual(await w.check(), true); assert(w.busy());
  assert.strictEqual(calls[0][0], 'powershell.exe'); assert(calls[0][2].windowsHide && calls[0][2].timeout > 0); assert(calls[0][1].includes('-NoProfile'));
  reply = [null, '5\r\n']; assert.strictEqual(await w.check(), false);
  reply = [new Error('boom'), '']; assert.strictEqual(await w.check(), false, '실패하면 아님');
  reply = [null, '2']; const [a, b] = await Promise.all([w.check(), w.check()]); assert.strictEqual(a, true); assert.strictEqual(b, false, '실행 중에 또 부르면 직전 결과를 그대로 돌려줌'); assert.strictEqual(calls.length, 4, '동시에 두 번 실행하지 않음');
  w.reset(); assert.strictEqual(w.busy(), false);
  const lin = fs.createWatcher({ exec, platform: 'linux' }); assert.strictEqual(await lin.check(), false); assert.strictEqual(calls.length, 4, '윈도우가 아니면 실행 안 함');
  console.log('fullscreen OK');
})().catch((e) => { console.error(e); process.exit(1); });
