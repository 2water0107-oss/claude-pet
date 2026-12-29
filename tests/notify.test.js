// 알림 센터 핵심 규칙: 어디로 보내는지 · 방해 금지 · 중복 방지 · 버튼 동작
const assert = require('assert');
const { createHub, inQuiet } = require('../lib/notify');
function make(over = {}) {
  const log = { bubble: [], panel: [], toast: [], react: [], badge: [], actions: [], speak: [] };
  const st = { cfg: { on: true, ttl: 12, dnd: false, dndUntil: 0, quiet: { on: false, from: '22:00', to: '07:00' }, speak: false, toast: 'hidden' }, t: Date.UTC(2026, 11, 12, 3, 0, 0), pet: true, panel: false, ...over };
  const hub = createHub({
    cfg: () => st.cfg, save() {}, now: () => st.t, petVisible: () => st.pet, panelOpen: () => st.panel,
    showBubble: (c) => log.bubble.push(c), toPanel: (c) => log.panel.push(c), toast: (a, b) => log.toast.push([a, b]),
    react: (k) => log.react.push(k), badge: (n) => log.badge.push(n), speak: (s) => log.speak.push(s), runAction: (a) => log.actions.push(a),
  });
  return { hub, log, st };
}
// 1) 기본: 말풍선으로, 기록과 안읽음 표시, 버튼 내용(주소)은 화면으로 새지 않음
let { hub, log, st } = make();
let id = hub.push({ source: 'gmail', icon: '📧', title: 'Gmail', lines: ['Gmail이 왔습니다.', '제목: 안녕'], actions: [{ label: '열기', kind: 'url', url: 'https://mail.google.com/' }] });
assert.strictEqual(log.bubble.length, 1); assert.deepStrictEqual(log.bubble[0].actions, [{ label: '열기' }]);
assert.strictEqual(hub.unread(), 1); assert.strictEqual(log.badge.at(-1), 1);
assert(hub.action(id, 0)); assert.strictEqual(log.actions[0].url, 'https://mail.google.com/'); assert.strictEqual(hub.unread(), 0);
assert(!hub.action(id, 5)); assert(!hub.action(9999, 0));
// 2) 대화창이 열려 있으면 대화창으로, 캐릭터가 숨겨져 있으면 윈도우 알림으로
({ hub, log, st } = make({ panel: true })); hub.push({ title: 'a', lines: ['x'] });
assert.strictEqual(log.panel.length, 1); assert.strictEqual(log.bubble.length, 0);
({ hub, log, st } = make({ pet: false })); hub.push({ title: 'a', lines: ['x'] });
assert.strictEqual(log.toast.length, 1); assert.strictEqual(log.bubble.length, 0);
// 3) 방해 금지: 기록만 → urgent 는 통과 → 해제하면 놓친 알림 요약
({ hub, log, st } = make()); hub.setDnd(true);
hub.push({ title: '메일', lines: ['a'] }); hub.push({ title: '일정', lines: ['b'], key: 'k1' });
assert.strictEqual(log.bubble.length, 0); assert.strictEqual(hub.history().length, 2);
hub.push({ title: '타이머', lines: ['끝'], level: 'urgent' }); assert.strictEqual(log.bubble.length, 1);
hub.setDnd(false); assert.strictEqual(log.bubble.length, 2); assert(/방해 금지/.test(log.bubble[1].title)); assert(/2개/.test(log.bubble[1].lines[0]));
// 4) N분 동안 방해 금지 → 시간이 지나면 자동 해제되고 요약
({ hub, log, st } = make()); hub.dndFor(60); hub.push({ title: 'x', lines: ['y'] }); assert.strictEqual(log.bubble.length, 0);
st.t += 61 * 60000; hub.tick(); assert.strictEqual(log.bubble.length, 1);
// 5) 예약 시간(자정 넘김)
assert(inQuiet({ on: true, from: '22:00', to: '07:00' }, new Date(2026, 0, 1, 23, 30)));
assert(inQuiet({ on: true, from: '22:00', to: '07:00' }, new Date(2026, 0, 1, 6, 59)));
assert(!inQuiet({ on: true, from: '22:00', to: '07:00' }, new Date(2026, 0, 1, 7, 0)));
assert(!inQuiet({ on: false, from: '22:00', to: '07:00' }, new Date(2026, 0, 1, 23, 30)));
assert(inQuiet({ on: true, from: '13:00', to: '14:00' }, new Date(2026, 0, 1, 13, 10)) && !inQuiet({ on: true, from: '13:00', to: '14:00' }, new Date(2026, 0, 1, 15, 0)));
// 6) 같은 key 는 1분 안에 한 번만, 알림 끄면 기록만, 길이 제한
({ hub, log, st } = make()); hub.push({ title: 'a', lines: ['x'], key: 'same' }); hub.push({ title: 'a', lines: ['x'], key: 'same' });
assert.strictEqual(log.bubble.length, 1); st.t += 61000; hub.push({ title: 'a', lines: ['x'], key: 'same' }); assert.strictEqual(log.bubble.length, 2);
st.cfg.on = false; hub.push({ title: 'b', lines: ['y'] }); assert.strictEqual(log.bubble.length, 2);
hub.push({ title: 'c', lines: Array(20).fill('가'.repeat(500)), level: 'urgent' }); const big = log.bubble.at(-1);
assert(big.lines.length <= 8 && big.lines[0].length <= 300);
// 7) 읽어주기 옵션
({ hub, log, st } = make()); st.cfg.speak = true; hub.push({ title: '메일', lines: ['안녕'] }); assert.strictEqual(log.speak.length, 1);
console.log('notify OK');

// ── v7.1 추가: 방해 금지 예외 · 스누즈 · 전체화면/집중 자동 방해 금지 ──
(() => {
  const later = []; const mk = (over = {}) => {
    const r = make(over); r.st.cfg.allow = []; r.st.cfg.autoQuiet = false; r.st.cfg.focusQuiet = true; r.st.busy = false; r.st.focus = false;
    const hub = createHub({
      cfg: () => r.st.cfg, save() {}, now: () => r.st.t, petVisible: () => true, panelOpen: () => false,
      showBubble: (c) => r.log.bubble.push(c), toPanel() {}, toast() {}, react() {}, badge() {}, speak() {}, runAction: (a) => r.log.actions.push(a),
      busy: () => r.st.busy, focus: () => r.st.focus, later: (fn, ms) => { const h = { fn, ms }; later.push(h); return h; }, unlater: (h) => { h.cancelled = true; },
    });
    return { ...r, hub };
  };
  // 방해 금지 예외: 체크한 스킬(gmail)만 통과, 알림을 끄면 예외도 소용없음
  let { hub, log, st } = mk(); hub.setDnd(true); st.cfg.allow = ['gmail'];
  hub.push({ source: 'gmail', title: '메일', lines: ['a'] }); hub.push({ source: 'weather', title: '날씨', lines: ['b'] });
  assert.strictEqual(log.bubble.length, 1); assert.strictEqual(log.bubble[0].title, '메일'); assert.strictEqual(hub.history().length, 2);
  st.cfg.on = false; hub.push({ source: 'gmail', title: '메일2', lines: ['c'] }); assert.strictEqual(log.bubble.length, 1, '알림을 끄면 예외도 막힘');
  // 전체화면 자동 방해 금지: 옵션을 켠 경우에만, 끝나면 놓친 알림 요약
  ({ hub, log, st } = mk()); st.busy = true; hub.push({ title: 'x', lines: ['y'] }); assert.strictEqual(log.bubble.length, 1, '옵션이 꺼져 있으면 영향 없음');
  st.cfg.autoQuiet = true; hub.push({ title: 'x2', lines: ['y'] }); assert.strictEqual(log.bubble.length, 1); assert(hub.state().busy && hub.state().quiet);
  hub.push({ title: '타이머', lines: ['끝'], level: 'urgent' }); assert.strictEqual(log.bubble.length, 2, 'urgent 는 항상 보임');
  hub.tick(); st.busy = false; hub.tick(); assert.strictEqual(log.bubble.length, 3); assert(/1개/.test(log.bubble[2].lines[0]));
  // 집중(포모도로) 중 자동 방해 금지 (기본 켜짐) · 옵션 끄면 그대로 표시
  ({ hub, log, st } = mk()); st.focus = true; hub.push({ title: 'a', lines: ['b'] }); assert.strictEqual(log.bubble.length, 0);
  st.cfg.focusQuiet = false; hub.push({ title: 'a2', lines: ['b'] }); assert.strictEqual(log.bubble.length, 1);
  // 스누즈: 읽음 처리 → N분 뒤 같은 알림이 다시 뜸(방해 금지 중이어도), 버튼 내용은 화면에 안 새고 동작은 유지, 알림 끄면 안 뜸
  later.length = 0; ({ hub, log, st } = mk()); const id = hub.push({ source: 'gmail', icon: '📧', title: '메일', lines: ['안녕'], actions: [{ label: '열기', kind: 'url', url: 'https://mail.google.com/' }] });
  assert(hub.snooze(id, 10)); assert.strictEqual(hub.unread(), 0); assert.strictEqual(later.length, 1); assert.strictEqual(later[0].ms, 10 * 60000); assert.strictEqual(hub.state().snoozed, 1);
  assert(!hub.snooze(9999, 10), '없는 알림은 스누즈 불가');
  hub.setDnd(true); later[0].fn(); assert.strictEqual(log.bubble.length, 2); const again = log.bubble[1];
  assert(again.snoozed && again.title === '메일' && again.id !== id && !JSON.stringify(again).includes('mail.google.com'));
  assert(hub.action(again.id, 0) && log.actions.at(-1).url === 'https://mail.google.com/', '다시 뜬 알림의 버튼도 동작');
  hub.setDnd(false); later.length = 0; const id2 = hub.push({ title: 'z', lines: ['z'] }); hub.snooze(id2, 5); st.cfg.on = false; later[0].fn(); assert.strictEqual(log.bubble.length, 3, '알림을 끄면 스누즈된 알림도 안 뜸');
  hub.clear(); assert.strictEqual(hub.state().snoozed, 0);
  console.log('notify v7.1 OK');
})();
