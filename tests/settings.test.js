// 설정 이어받기: v6 설정 파일을 읽어도 새 항목이 기본값으로 채워지고, 예전 '휴식 알림'은 습관 알림으로 이어짐
const assert = require('assert'), Module = require('module'), os = require('os'), path = require('path'), fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-set-'));
const orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: { getPath: () => tmp }, safeStorage: { isEncryptionAvailable: () => false } } : orig.call(this, r, ...a); };
const store = require('../lib/store'), settings = require('../lib/settings');
store.writePlain('settings.json', { mode: 'api', language: 'en', breakOn: true, breakMin: 45, chatW: 400, notify: { sound: false } });
settings.load();
const s = settings.get();
assert.strictEqual(s.mode, 'api'); assert.strictEqual(s.chatW, 400); assert.strictEqual(s.language, 'en');
assert.strictEqual(s.notify.sound, false); assert.strictEqual(s.notify.on, true); assert.strictEqual(s.notify.quiet.from, '22:00'); assert.strictEqual(s.hotkeys.clip, 'CommandOrControl+Alt+V');
assert(s.skills.habits.on && s.skills.habits.stretch && s.skills.habits.stretchMin === 45, '휴식 알림 → 스트레칭 습관');
assert.strictEqual(s.breakOn, false); assert.deepStrictEqual(s.customSkills, []);
console.log('settings OK');
