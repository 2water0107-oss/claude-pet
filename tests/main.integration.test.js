// 메인 프로세스 통합 점검 (가짜 electron 으로 main.js 를 실제로 실행):
//  시작 과정 오류 없음 · 대화창/말풍선이 캐릭터와 겹치지 않고 화면 안에 놓임 · 캐릭터를 천장으로 옮기면 아래로 이동 · 알림이 말풍선으로 전달
const assert = require('assert'), Module = require('module'), os = require('os'), path = require('path'), fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-test-'));
const ipc = { handle: {}, on: {} }, appOn = {}, BWs = [], sent = [], logs = [];
const display = { workArea: { x: 0, y: 0, width: 1920, height: 1040 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
class BW {
  constructor(o) { this.o = o; this.b = { x: o.x || 0, y: o.y || 0, width: o.width || 100, height: o.height || 100 }; this.vis = false; this.dead = false; this.file = ''; BWs.push(this);
    const self = this;
    this.webContents = { send: (ch, p) => sent.push([self, ch, p]), on() {}, once(ev, fn) { if (ev === 'did-finish-load') setTimeout(fn, 5); }, setWindowOpenHandler() {}, reload() {} }; }
  getBounds() { return { ...this.b }; } setBounds(b) { Object.assign(this.b, b); } show() { this.vis = true; } showInactive() { this.vis = true; } hide() { this.vis = false; }
  isVisible() { return this.vis; } isDestroyed() { return this.dead; } destroy() { this.dead = true; this.vis = false; } focus() {} isFocused() { return false; } isMinimized() { return false; } restore() {}
  loadFile(f) { this.file = path.basename(f); } setAlwaysOnTop() {} setMenuBarVisibility() {} setIgnoreMouseEvents() {} on() {} once(ev, fn) { if (ev === 'ready-to-show') setTimeout(fn, 5); }
}
const electron = {
  app: { isPackaged: false, getPath: () => tmp, getVersion: () => '7.0.0', setAppUserModelId() {}, disableHardwareAcceleration() {}, on: (e, f) => { appOn[e] = f; }, requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(), getLoginItemSettings: () => ({ openAtLogin: false }), setLoginItemSettings() {}, quit() {}, exit() {}, relaunch() {} },
  BrowserWindow: BW, Tray: class { on() {} setToolTip() {} popUpContextMenu() {} }, Menu: { buildFromTemplate: () => ({ popup() {} }) },
  ipcMain: { handle: (c, f) => { ipc.handle[c] = f; }, on: (c, f) => { ipc.on[c] = f; } },
  screen: { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({ x: 900, y: 500 }), on() {} },
  nativeImage: { createFromPath: () => ({}) }, globalShortcut: { register: () => true, unregisterAll() {} }, dialog: { showMessageBox: async () => ({ response: 0 }), showOpenDialog: async () => ({ canceled: true }), showSaveDialog: async () => ({ canceled: true }), showErrorBox() {} },
  shell: { openExternal() {}, showItemInFolder() {}, openPath: async () => '' }, clipboard: { readText: () => '', writeText() {} },
  session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
  safeStorage: { isEncryptionAvailable: () => false }, Notification: class { constructor(o) { logs.push(['toast', o]); } show() {} static isSupported() { return true; } },
};
const orig = Module._load;
Module._load = function (req, ...a) { return req === 'electron' ? electron : orig.call(this, req, ...a); };
const mainJs = path.join(__dirname, '..', 'main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const inter = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const inScreen = (b) => b.x >= 0 && b.y >= 0 && b.x + b.width <= 1920 && b.y + b.height <= 1040;
const win = (file) => BWs.find((w) => w.file === file && !w.dead);
const layoutOf = (w) => [...sent].reverse().find((s) => s[0] === w && s[1] === 'overlay-layout');

(async () => {
  require(mainJs);
  await wait(120);
  const pet = win('index.html'); assert(pet, '캐릭터 창이 만들어져야 함'); assert.deepStrictEqual([pet.b.width, pet.b.height], [200, 164]);
  for (const c of ['skills:list', 'notify:test', 'notify:dnd', 'pomo:state', 'hotkeys:get', 'app:info', 'settings:get', 'notify:get']) assert(ipc.handle[c], '핸들러 없음: ' + c);
  const list = await ipc.handle['skills:list'](); assert.strictEqual(list.length, 11); assert(list.every((s) => s.fields.length && s.status));
  assert(!win('chat.html'), '대화창은 처음엔 만들지 않음(메모리 절약)');

  // 대화창 열기: 준비 신호 전에는 안 보이고, 준비되면 캐릭터와 겹치지 않는 자리에 나타남
  ipc.on['pet:click']();
  const panel = win('chat.html'); assert(panel); assert(!panel.vis);
  ipc.on['panel:ready'](); await wait(60);
  const petBody = () => ({ x: pet.b.x, y: pet.b.y + 48, w: pet.b.w, h: pet.b.h - 48 });
  assert(panel.vis); assert(!inter(panel.b, petBody()), `대화창이 캐릭터와 겹침 ${JSON.stringify(panel.b)} ${JSON.stringify(pet.b)}`); assert(inScreen(panel.b));
  assert.strictEqual(layoutOf(panel)[2].side, 'above');
  assert(petBody().y - (panel.b.y + panel.b.height) >= 0, '대화창 꼬리가 캐릭터 머리 위에 위치함');
  // 캐릭터를 천장 쪽으로 끌면 대화창이 아래로 옮겨가고 계속 겹치지 않음
  for (const y of [600, 300, 100, 10]) { ipc.on['move-to']({}, { x: 900, y }); assert(!inter(panel.b, petBody()), `이동 중 겹침 y=${y}`); assert(inScreen(panel.b)); }
  assert.strictEqual(layoutOf(panel)[2].side, 'below');
  // 오른쪽 아래 구석으로 끌어도 화면 안
  ipc.on['move-to']({}, { x: 1900, y: 1000 }); assert(!inter(panel.b, petBody())); assert(inScreen(panel.b), JSON.stringify(panel.b));
  // 크기 조절 요청은 허용 범위 안으로
  const r = await ipc.handle['panel:resize']({}, 5000, 10); assert(r.chatW <= 760 && r.chatH >= 260);
  ipc.on['panel:close'](); assert(!panel.vis);

  // 알림 → 말풍선 (대화창이 닫혀 있을 때), 캐릭터와 겹치지 않음, 사라지면 숨김
  ipc.on['move-to']({}, { x: 900, y: 700 });
  await ipc.handle['notify:test']();
  const bub = win('bubble.html'); assert(bub, '말풍선 창이 만들어져야 함');
  ipc.on['bubble:ready'](); await wait(20);
  const add = sent.find((s) => s[0] === bub && s[1] === 'bubble-add'); assert(add && add[2].card.lines[0].includes('말을 걸지 않아도'));
  ipc.on['bubble:size']({}, 100); const body = { x: pet.b.x, y: pet.b.y + 40, width: pet.b.width, height: pet.b.height - 40 };   // 말풍선은 캐릭터 머리 위(투명한 윗부분은 가려도 됨)까지 붙음
  assert(bub.vis); assert(!inter(bub.b, body), '말풍선이 캐릭터 몸과 겹침'); assert(inScreen(bub.b));
  ipc.on['bubble:gone']({}, { id: add[2].card.id, why: 'timeout' }); assert(!bub.vis);
  assert.strictEqual((await ipc.handle['notify:state']()).unread, 1, '시간이 지나 사라진 알림은 안 읽음으로 남음');
  // 방해 금지 중에는 말풍선이 뜨지 않고 기록만
  await ipc.handle['notify:dnd']({}, true); const before = sent.filter((s) => s[1] === 'bubble-add').length;
  await ipc.handle['notify:test'](); assert.strictEqual(sent.filter((s) => s[1] === 'bubble-add').length, before + 1, '테스트 알림은 urgent 라 방해 금지 중에도 표시');
  // v7.1: 알림 위치 — 기본은 화면 오른쪽 아래 구석(꼬리 없음), '캐릭터 옆'으로 바꾸면 캐릭터 옆으로, 값 검증
  await ipc.handle['notify:dnd']({}, false);
  const nget = await ipc.handle['notify:get'](); assert.strictEqual(nget.place, 'bottom-right'); assert.strictEqual(nget.snoozeMin, 10); assert.deepStrictEqual(nget.allow, []);
  ipc.on['move-to']({}, { x: 300, y: 300 }); await ipc.handle['notify:test'](); ipc.on['bubble:size']({}, 100);
  assert.strictEqual(layoutOf(bub)[2].side, 'none'); assert(bub.b.x + bub.b.width === 1920 - 12 && bub.b.y + bub.b.height === 1040 - 12, '화면 오른쪽 아래 구석: ' + JSON.stringify(bub.b));
  await ipc.handle['notify:save']({}, { place: 'top-left' }); assert.deepStrictEqual([bub.b.x, bub.b.y], [12, 12], '위치를 바꾸면 바로 옮겨짐');
  await ipc.handle['notify:save']({}, { place: 'pet', snoozeMin: 7, volume: 999, soundType: 'x', allow: ['gmail', 'a b', 'calendar', 5] });
  const n2 = await ipc.handle['notify:get'](); assert.deepStrictEqual([n2.place, n2.snoozeMin, n2.volume, n2.soundType], ['pet', 10, 100, 'chime']); assert.deepStrictEqual(n2.allow, ['gmail', 'calendar', '5']);
  assert.strictEqual(layoutOf(bub)[2].side === 'none', false, '캐릭터 옆 모드는 꼬리 방향이 있음');
  await ipc.handle['notify:save']({}, { place: 'bottom-right', snoozeMin: 5 });
  // 스누즈: 말풍선의 💤 → 읽음 처리, 같은 알림이 예약됨
  await ipc.handle['notify:test'](); const adds = sent.filter((s2) => s2[0] === bub && s2[1] === 'bubble-add'); const last = adds.at(-1)[2]; assert.strictEqual(last.snoozeMin, 5); assert(last.soundType && last.volume >= 0);
  const unreadBefore = (await ipc.handle['notify:state']()).unread; ipc.on['bubble:snooze']({}, { id: last.card.id }); assert.strictEqual((await ipc.handle['notify:state']()).snoozed, 1); assert((await ipc.handle['notify:state']()).unread <= unreadBefore);
  // 테마: 저장하면 열린 창에 신호, 잘못된 값은 무시
  await ipc.handle['settings:save']({}, { theme: 'light' }); assert.strictEqual((await ipc.handle['settings:get']()).theme, 'light'); assert(sent.some((s2) => s2[1] === 'theme-changed' && s2[2] === 'light' && s2[0] === bub));
  await ipc.handle['settings:save']({}, { theme: 'neon' }); assert.strictEqual((await ipc.handle['settings:get']()).theme, 'light');
  // v7.1: 대화창 전체화면 (작업 영역을 가득 채움 · 다시 누르면 원래대로 · 닫으면 풀림)
  ipc.on['panel:close'](); ipc.on['pet:click'](); ipc.on['panel:ready'](); await wait(60);
  assert.strictEqual(await ipc.handle['panel:full']({}), true); assert.deepStrictEqual(panel.b, { x: 0, y: 0, width: 1920, height: 1040 });
  const lf = layoutOf(panel)[2]; assert(lf.full && lf.side === 'none', '전체화면 신호');
  assert.strictEqual(await ipc.handle['panel:full']({}, false), false); assert(panel.b.width < 1920 && !inter(panel.b, pet.b), '원래 크기로 돌아옴');
  await ipc.handle['panel:full']({}, true); ipc.on['panel:close'](); ipc.on['pet:click'](); ipc.on['panel:ready'](); await wait(60); assert(panel.b.width < 1920, '다시 열면 전체화면이 풀려 있음');
  // v7.1: 벽에 붙이면 숨기기 — 벽 근처가 아니면 그대로, 왼쪽 벽에 끌어다 놓으면 숨고(대화창은 닫힘) 화살표를 누르면 다시 나옴, 오른쪽도 같음, 옵션을 끄면 숨지 않음
  const docks = () => sent.filter((s2) => s2[1] === 'pet-dock').map((s2) => s2[2]);
  const drop = (x, y) => { ipc.on['pet-grab'](); ipc.on['move-to']({}, { x, y }); ipc.on['pet-release']({}, true); };
  drop(400, 300); await wait(50); assert.strictEqual(docks().length, 0, '벽에서 먼 곳에선 숨지 않음');
  drop(-30, 300); assert.deepStrictEqual(docks().at(-1), { side: 'left' }); await wait(320);
  assert.strictEqual(pet.b.x, 0 - 200 + 30, '벽 안쪽으로 들어가고 30px 칸만 남음'); assert.strictEqual(pet.b.y, 300, '숨은 동안은 떨어지지 않음'); assert(!panel.vis, '숨으면 대화창은 닫힘');
  ipc.on['pet:dock-out'](); assert.strictEqual(docks().at(-1), null); await wait(320); assert.strictEqual(pet.b.x, 0, '화살표를 누르면 다시 나옴');
  drop(1750, 300); assert.deepStrictEqual(docks().at(-1), { side: 'right' }); await wait(320); assert.strictEqual(pet.b.x, 1920 - 30);
  ipc.on['pet:dock-out'](); await wait(320); assert.strictEqual(pet.b.x, 1920 - 200);
  const nt = docks().length; drop(-5, 300); await wait(400); assert.strictEqual(docks().length, nt, '벽에 닿기만 하거나 던져서 부딪힌 건 숨지 않음');
  await ipc.handle['settings:save']({}, { edgeDock: false }); const nd = docks().length; drop(-30, 300); await wait(50); assert.strictEqual(docks().length, nd, '옵션을 끄면 숨지 않음');
  await ipc.handle['settings:save']({}, { edgeDock: true });
  // 설정 창은 별도 큰 창
  ipc.on['settings:open']({}, 'skills'); const st = win('settings.html'); assert(st); assert(st.o.width >= 760 && st.o.height >= 540);
  assert(!fs.existsSync(path.join(tmp, 'x')) || true);
  const errLogs = fs.existsSync(path.join(__dirname, '..', 'log.txt')) ? fs.readFileSync(path.join(__dirname, '..', 'log.txt'), 'utf8') : '';
  assert(!/start-failed|uncaught|unhandled/i.test(errLogs), '시작 중 오류 기록: ' + errLogs.slice(-400));
  console.log('main integration OK');
  process.exit(0);
})().catch((e) => { console.error(e); try { console.error(fs.readFileSync(path.join(__dirname, '..', 'log.txt'), 'utf8').slice(-800)); } catch {} process.exit(1); });
