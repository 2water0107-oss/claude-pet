// 다크/화이트 모드 · 알림 소리: 모든 창에 연결 · 모드 전환과 지난 값 복원 · 소리 종류/크기 · 설정 저장 검증
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
for (const page of ['chat.html', 'bubble.html', 'settings.html']) {            // 캐릭터 창(index.html)은 투명한 캐릭터라 색 모드를 쓰지 않음
  const h = read(page);
  assert(h.includes('href="theme.css"') && h.includes('src="theme.js"'), `${page} 에 테마 연결`);
  assert(h.indexOf('theme.css') > h.search(/href="(ui|panel|bubble|settings)\.css"/), `${page}: theme.css 는 다른 스타일 뒤에`);
}
for (const pre of ['preload-bubble.js', 'preload-panel.js', 'preload-settings.js']) assert(read(pre).includes("onThemeChanged: (cb) => on('theme-changed', cb)"), `${pre} 테마 신호`);
const css = read('theme.css');
for (const v of ['--ink', '--dim', '--panel', '--panel-2', '--line', '--mint', '--err']) assert(css.includes(v + ':'), `화이트 모드에 ${v} 필요`);
assert(read('package.json').includes('"theme.js"') && read('package.json').includes('"sound.js"') && read('build-exe.bat').includes('theme.js sound.js'), '배포 파일 목록에 포함');

function runTheme({ saved, light = false, settings }) {
  const store = { 'cp-theme': saved }, listeners = {};
  const dataset = {}, style = {};
  const mq = { matches: light, addEventListener: (_e, f) => { listeners.mq = f; } };
  let changed = null;
  const window = { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, matchMedia: () => mq,
    api: { getSettings: async () => settings, onThemeChanged: (cb) => { changed = cb; } } };
  vm.runInNewContext(read('theme.js'), { window, document: { documentElement: { dataset, style } }, Promise });
  return { window, dataset, style, store, mq, listeners, changed: () => changed };
}
(async () => {
  let t = runTheme({ saved: null, settings: { theme: 'light' } });
  assert.strictEqual(t.dataset.theme, 'dark', '처음엔 기본(다크)으로 시작'); await new Promise((r) => setTimeout(r, 5));
  assert.strictEqual(t.dataset.theme, 'light'); assert.strictEqual(t.style.colorScheme, 'light'); assert.strictEqual(t.store['cp-theme'], 'light');
  t.changed()('dark'); assert.strictEqual(t.dataset.theme, 'dark');
  t = runTheme({ saved: 'light', settings: { theme: 'light' } }); assert.strictEqual(t.dataset.theme, 'light', '지난번 값으로 바로 시작(깜빡임 없음)');
  t = runTheme({ saved: 'system', light: true, settings: { theme: 'system' } }); assert.strictEqual(t.dataset.theme, 'light');
  t.mq.matches = false; t.listeners.mq(); assert.strictEqual(t.dataset.theme, 'dark', '시스템 모드는 윈도우 설정 변화를 따라감');
  t.window.appTheme.set('엉뚱한값'); assert.strictEqual(t.window.appTheme.get(), 'dark');

  // 소리: 종류별 음 개수 · 크기 0 이면 소리 안 냄 · 크기가 소리 세기에 반영
  const made = [];
  class AC { constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createOscillator() { const o = { frequency: {}, connect() {}, start() {}, stop() {} }; made.push(o); return o; }
    createGain() { return { gain: { peaks: [], setValueAtTime() {}, exponentialRampToValueAtTime(v) { this.peaks.push(v); } }, connect() {} }; } }
  const win = { AudioContext: AC }; vm.runInNewContext(read('sound.js'), { window: win });
  const S = win.appSound; assert.deepStrictEqual(Array.from(S.TYPES).sort(), ['bell', 'chime', 'pop', 'soft']);
  const cnt = (type, vol) => { made.length = 0; const r = S.play(type, vol); return r ? made.length : 0; };
  assert.strictEqual(cnt('chime', 60), 2); assert.strictEqual(cnt('soft', 60), 3); assert.strictEqual(cnt('bell', 60), 3); assert.strictEqual(cnt('pop', 60), 2);
  assert.strictEqual(cnt('chime', 0), 0, '크기 0 은 소리 없음'); assert.strictEqual(cnt('없는종류', 60), 2, '모르는 종류는 차임');
  assert.strictEqual(S.play('chime', 'abc'), true, '이상한 크기는 기본값');
  console.log('theme/sound OK');
})().catch((e) => { console.error(e); process.exit(1); });
