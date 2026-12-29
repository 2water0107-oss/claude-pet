// 알림 센터: 스킬·타이머·알람 등이 보낸 알림을 한곳에서 받아 알맞은 방식으로 보여 줍니다.
//   대화창이 열려 있으면 → 대화창에 한 줄로 · 캐릭터가 보이면 → 머리 위 말풍선 · 캐릭터가 숨겨져 있으면 → 윈도우 알림
//   방해 금지(수동 · N분 · 예약 시간 · 전체화면/발표 중 · 집중 타이머 중)일 때는 기록만 하고, 끝나면 놓친 알림 수를 알려 줍니다. level:'urgent'(타이머·알람)는 항상 보입니다.
//   '방해 금지 중에도 알릴 스킬'(allow)로 지정한 알림은 방해 금지를 통과합니다. 알림은 '스누즈'로 N분 뒤에 다시 받을 수 있습니다.
// 화면·창 코드를 직접 쓰지 않고 deps 로 주입받아서, 동작 규칙만 따로 테스트할 수 있습니다.
'use strict';

const MAX_HIST = 100, MAX_LIVE = 60;

function inQuiet(q, d) {                       // 예약된 방해 금지 시간대 (밤 10시~아침 7시처럼 자정을 넘겨도 됨)
  if (!q || !q.on) return false;
  const p = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const f = p(q.from), t = p(q.to);
  if (f == null || t == null || f === t) return false;
  const now = d.getHours() * 60 + d.getMinutes();
  return f < t ? now >= f && now < t : now >= f || now < t;
}

function createHub(deps) {
  let seq = 0, hist = [], missed = 0, wasQuiet = false;
  const live = new Map();                       // 알림 id → { actions } (버튼 동작은 이 안에만 있고, 화면에는 이름만 보냄)
  const lastKey = new Map();                    // 같은 알림이 짧은 시간에 반복되지 않게
  const cfg = () => deps.cfg() || {};
  const now = () => (deps.now ? deps.now() : Date.now());

  const busyNow = () => { try { return !!(cfg().autoQuiet && deps.busy && deps.busy()); } catch { return false; } };    // 게임·영상 전체화면 · 발표 중
  const focusNow = () => { try { return !!(cfg().focusQuiet && deps.focus && deps.focus()); } catch { return false; } };  // 포모도로 '집중' 진행 중
  function quiet(t = now()) {
    const c = cfg();
    if (c.dnd) return true;
    if (c.dndUntil && c.dndUntil > t) return true;
    if (busyNow() || focusNow()) return true;
    return inQuiet(c.quiet, new Date(t));
  }
  const timersLeft = new Set();                // 스누즈 예약 (알림 id 가 아니라 타이머 핸들)
  const later = (fn, ms) => (deps.later ? deps.later(fn, ms) : setTimeout(fn, ms));
  const unlater = (h) => (deps.unlater ? deps.unlater(h) : clearTimeout(h));
  const unread = () => hist.filter((h) => !h.read).length;
  const publicCard = (c) => ({ id: c.id, ts: c.ts, source: c.source, icon: c.icon, title: c.title, lines: c.lines, level: c.level, ttl: c.ttl, actions: c.actions.map((a) => ({ label: a.label })), silent: c.silent, snoozed: !!c.snoozed });
  const badge = () => { try { deps.badge && deps.badge(unread()); } catch { /* 표시용 */ } };

  function push(n) {
    if (!n) return null;
    const t = now();
    if (n.key) {
      const last = lastKey.get(n.key);
      if (last && t - last < 60000) return null;
      lastKey.set(n.key, t);
      if (lastKey.size > 300) lastKey.delete(lastKey.keys().next().value);
    }
    const c = cfg();
    const lines = (Array.isArray(n.lines) ? n.lines : String(n.body || '').split('\n')).map((s) => String(s).slice(0, 300)).filter((s) => s.trim() !== '').slice(0, 8);
    const ttl = n.sticky ? 0 : Number.isFinite(n.ttl) ? n.ttl : Math.max(3, Math.min(120, Number(c.ttl) || 12)) * 1000;
    const card = {
      id: ++seq, ts: t, source: String(n.source || 'app').slice(0, 40), icon: String(n.icon || '🔔').slice(0, 4),
      title: String(n.title || '클로드 비서').slice(0, 60), lines, ttl,
      level: n.level === 'urgent' ? 'urgent' : n.level === 'warn' ? 'warn' : 'info',
      actions: (n.actions || []).slice(0, 3).map((a) => ({ ...a, label: String(a.label || '열기').slice(0, 12) })),
      silent: !!n.silent, toChat: !!n.toChat,
    };
    live.set(card.id, { actions: card.actions, card });
    if (live.size > MAX_LIVE) live.delete(live.keys().next().value);
    const entry = { id: card.id, ts: t, source: card.source, icon: card.icon, title: card.title, lines, level: card.level, read: false, missed: false };
    hist.unshift(entry);
    if (hist.length > MAX_HIST) hist.length = MAX_HIST;

    const allowed = Array.isArray(c.allow) && c.allow.includes(card.source);   // 방해 금지 중에도 알리기로 한 스킬
    if ((c.on === false || (quiet(t) && !allowed)) && card.level !== 'urgent') { entry.missed = true; missed++; badge(); return card.id; }
    deliver(card);
    badge();
    return card.id;
  }

  function deliver(card) {
    const c = cfg();
    const pub = publicCard(card);
    if (card.toChat && deps.toPanel) { deps.openPanel && deps.openPanel(); deps.toPanel(pub); return; }   // 결과를 대화창에 남기는 스킬
    if (deps.panelOpen && deps.panelOpen()) { deps.toPanel && deps.toPanel(pub); deps.react && deps.react('hop'); }
    else if (deps.petVisible && deps.petVisible()) {
      deps.showBubble && deps.showBubble(pub);
      deps.react && deps.react(card.level === 'warn' ? 'surprised' : 'notify');
      if (c.speak && !card.silent && deps.speak) deps.speak([card.title, ...card.lines].join('. '));
    } else deps.toast && deps.toast(card.title, card.lines.join('\n'));
    if (c.toast === 'always' && deps.toast && !(deps.petVisible && !deps.petVisible())) deps.toast(card.title, card.lines.join('\n'));
  }

  // 말풍선 창에서 온 신호: 닫기/버튼은 '읽음', 시간이 지나 사라진 것은 '안 읽음'으로 남김
  function gone(id, why) { if (why === 'closed' || why === 'action') markRead(id); }
  function markRead(id) {
    let ch = false;
    for (const h of hist) if (!h.read && (id == null || h.id === id)) { h.read = true; ch = true; }
    if (ch) badge();
  }
  function action(id, idx) {
    const e = live.get(id);
    const a = e && e.actions[idx];
    if (!a) return false;
    try { deps.runAction && deps.runAction(a); } catch { /* 동작 실패는 무시 */ }
    markRead(id);
    return true;
  }

  // ── 스누즈: 지금은 치우고 N분 뒤에 같은 알림을 다시 보여 줌 (직접 누른 것이므로 방해 금지 중이어도 보여 줌, 알림을 끈 상태면 안 보여 줌) ──
  function snooze(id, min) {
    const e = live.get(id);
    if (!e || !e.card) return false;
    min = Math.max(1, Math.min(240, Math.round(Number(min)) || 10));
    markRead(id);
    const old = e.card;
    const h = later(() => { timersLeft.delete(h); resurface(old); }, min * 60000);
    if (h && typeof h.unref === 'function') h.unref();
    timersLeft.add(h);
    return true;
  }
  function resurface(old) {
    if (cfg().on === false) return;
    const t = now();
    const card = { ...old, id: ++seq, ts: t, actions: old.actions.map((a) => ({ ...a })), snoozed: true };
    live.set(card.id, { actions: card.actions, card });
    if (live.size > MAX_LIVE) live.delete(live.keys().next().value);
    hist.unshift({ id: card.id, ts: t, source: card.source, icon: card.icon, title: card.title, lines: card.lines, level: card.level, read: false, missed: false });
    if (hist.length > MAX_HIST) hist.length = MAX_HIST;
    deliver(card); badge();
  }

  // ── 방해 금지 ──
  function summary() {
    if (!missed) return;
    const list = hist.filter((h) => h.missed).slice(0, 4);
    const n = missed; missed = 0;
    for (const h of hist) h.missed = false;
    push({ source: 'app', icon: '🔕', title: '방해 금지 중에 온 알림', lines: [`${n}개의 알림이 있었습니다.`, ...list.map((h) => `${h.icon} ${h.title}${h.lines[0] ? ' — ' + h.lines[0].slice(0, 40) : ''}`)], actions: [{ label: '보기', kind: 'tab', tab: 'alerts' }], key: 'dnd-summary' });
  }
  function save() { deps.save && deps.save(); }
  function setDnd(on) { const c = cfg(); c.dnd = !!on; if (!on) c.dndUntil = 0; save(); tick(); }
  function dndFor(min) { const c = cfg(); c.dndUntil = now() + Math.max(1, Number(min) || 60) * 60000; c.dnd = false; save(); wasQuiet = true; badge(); }
  function tick() {                              // 30초마다: 방해 금지가 끝났는지 확인
    const q = quiet();
    if (wasQuiet && !q) { const c = cfg(); if (c.dndUntil && c.dndUntil <= now()) { c.dndUntil = 0; save(); } summary(); }
    wasQuiet = q;
    return q;
  }
  wasQuiet = false;

  return {
    push, action, gone, markRead, tick, quiet, setDnd, dndFor, unread, snooze,
    history: () => hist.map((h) => ({ ...h })),
    clear() { hist = []; live.clear(); missed = 0; for (const h of timersLeft) unlater(h); timersLeft.clear(); badge(); },
    state: () => { const c = cfg(); return { dnd: !!c.dnd, dndUntil: c.dndUntil || 0, quiet: quiet(), unread: unread(), missed, snoozed: timersLeft.size, busy: busyNow(), focus: focusNow() }; },
  };
}

module.exports = { createHub, inQuiet };
