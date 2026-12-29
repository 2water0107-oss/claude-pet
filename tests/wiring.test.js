// 연결 검사: (1) 화면 코드가 찾는 id가 HTML에 있는지 (2) preload 에 열어 준 기능이 메인에 있는지 (3) 화면이 부르는 api 이름이 preload 에 있는지
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let bad = 0;
const fail = (m) => { console.log('✖', m); bad++; };

const WIN = { pet: ['index.html', ['pet.js'], 'preload-pet.js'], panel: ['chat.html', ['chat.js', 'panels.js'], 'preload-panel.js'], bubble: ['bubble.html', ['bubble.js'], 'preload-bubble.js'], settings: ['settings.html', ['settings.js'], 'preload-settings.js'] };
const DYNAMIC = new Set(['set-customurl']);      // 코드가 직접 만드는 칸
const main = read('main.js') + read('addons/index.js');
const handled = new Set([...main.matchAll(/ipcMain\.(?:handle|on)\('([^']+)'/g)].map((m) => m[1]));
const sent = new Set([...main.matchAll(/(?:send|toPet|toPanel|toSettings|webContents\.send)\('([a-z:-]+)'/g)].map((m) => m[1]));
const dups = [...main.matchAll(/ipcMain\.handle\('([^']+)'/g)].map((m) => m[1]).filter((c, i, a) => a.indexOf(c) !== i);
if (dups.length) fail('같은 채널에 핸들러가 두 번 등록됨: ' + dups.join(', '));

for (const [role, [html, scripts, pre]] of Object.entries(WIN)) {
  const h = read(html);
  const ids = new Set([...h.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const exposed = new Set([...read(pre).matchAll(/\b([a-zA-Z]+):\s/g)].map((m) => m[1]));
  for (const m of read(pre).matchAll(/(?:inv|snd)\('([^']+)'\)|ipcRenderer\.send\('([^']+)'/g)) { const ch = m[1] || m[2]; if (!handled.has(ch)) fail(`[${role}] 메인에 핸들러 없음: ${ch}`); }
  for (const m of read(pre).matchAll(/on\('([^']+)', cb\)/g)) if (!sent.has(m[1])) fail(`[${role}] 메인이 보내지 않는 신호: ${m[1]}`);
  for (const f of scripts) {
    const js = read(f);
    for (const m of js.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)|getElementById\('([^']+)'\)/g)) { const id = m[1] || m[2]; if (!ids.has(id) && !DYNAMIC.has(id)) fail(`[${f}] HTML(${html})에 없는 id: #${id}`); }
    for (const m of js.matchAll(/\bapi\.([a-zA-Z]+)\b/g)) if (!exposed.has(m[1])) fail(`[${f}] preload(${pre})에 없는 api: ${m[1]}`);
  }
  for (const m of h.matchAll(/<script src="([^"]+)"/g)) if (!fs.existsSync(path.join(root, m[1]))) fail(`[${html}] 없는 스크립트 ${m[1]}`);
  for (const m of h.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) if (!fs.existsSync(path.join(root, m[1]))) fail(`[${html}] 없는 스타일 ${m[1]}`);
}
// 동적으로 만드는 id 는 예외 (settings.js 의 set-customurl 등은 코드가 직접 만듦)
console.log(bad ? `wiring FAIL (${bad})` : 'wiring OK');
process.exit(bad ? 1 : 0);
