// 아침 브리핑: 날씨 · 오늘 일정 · 안 읽은 메일 · 할 일 · D-day 를 한 번에
'use strict';
const gapi = require('../gapi');
const weather = require('./weather');
const dday = require('./dday');
const { hhmm } = require('./util');

module.exports = {
  id: 'briefing', name: '아침 브리핑', icon: '🌅', needs: null,
  desc: '정한 시각(또는 그날 처음 켰을 때)에 날씨·오늘 일정·안 읽은 메일·할 일·D-day를 한 번에 요약해 줍니다. 연결된 것만 포함합니다.',
  fields: [
    { key: 'at', label: '브리핑 시각', type: 'time', def: '08:30' },
    { key: 'city', label: '날씨 도시 (비우면 날씨 알림 스킬의 도시)', type: 'text', def: '' },
    { key: 'weather', label: '날씨 포함', type: 'bool', def: true },
    { key: 'calendar', label: '오늘 일정 포함 (Google 로그인 필요)', type: 'bool', def: true },
    { key: 'mail', label: '안 읽은 메일 수 포함 (Google 로그인 필요)', type: 'bool', def: true },
    { key: 'todos', label: '할 일 포함', type: 'bool', def: true },
    { key: 'dday', label: 'D-day 포함', type: 'bool', def: true },
  ],
  create(ctx) {
    const geo = new Map();
    async function build() {
      const c = ctx.cfg(), lines = ['좋은 아침입니다. 오늘의 브리핑입니다.'];
      if (c.weather) {
        try { const city = c.city || (ctx.settings.get().skills.weather || {}).city || '서울'; const w = await weather.fetchWeather(city, geo); lines.push(`${w.icon} ${w.summary}${w.rainToday >= 60 ? ' · ☔ 우산 필요' : ''}`); } catch { /* 연결 안 됨 */ }
      }
      if (c.calendar && ctx.google.status().loggedIn) {
        try {
          const s = new Date(); s.setHours(0, 0, 0, 0); const e = new Date(s.getTime() + 86400000);
          let ev; try { ev = await gapi.calEvents('primary', s.toISOString(), e.toISOString()); } catch (x) { if (x.kind !== 'disabled') throw x; ev = await gapi.calViaMcp('primary', s.toISOString(), e.toISOString()); }
          ev = ev.filter((x) => x.end >= Date.now()).sort((a, b) => a.start - b.start);
          lines.push(ev.length ? `📅 오늘 일정 ${ev.length}개: ` + ev.slice(0, 3).map((x) => (x.allDay ? '종일 ' : hhmm(new Date(x.start)) + ' ') + x.title).join(' · ') : '📅 오늘 남은 일정이 없습니다.');
        } catch { /* 일정 못 읽음 */ }
      }
      if (c.mail && ctx.google.status().loggedIn) { try { lines.push(`📧 안 읽은 메일 ${await gapi.gmailUnreadCount()}통`); } catch { /* 메일 못 읽음 */ } }
      if (c.todos) { const t = ctx.tools.todosList().filter((x) => !x.done); if (t.length) lines.push(`✅ 할 일 ${t.length}개: ` + t.slice(0, 3).map((x) => x.text).join(' · ')); }
      if (c.dday) { const s = ctx.settings.get().skills.dday || {}; const l = dday.ddayLines(s.list, s.before || '7,3,1,0'); if (l.length) lines.push('🎂 ' + l.join(' · ')); }
      return lines;
    }
    async function show(test) { const lines = await build(); ctx.notify({ title: '🌅 아침 브리핑', lines, key: test ? undefined : 'briefing-daily', ttl: 25000 }); ctx.setStatus('ok', `마지막 브리핑 ${hhmm(new Date())}`); return lines; }
    return {
      start() { ctx.setStatus('ok', `매일 ${ctx.cfg().at}에 알림`); ctx.at(ctx.cfg().at, () => show(false), { catchUp: 240 }); },
      stop() {},
      async test() { try { const l = await show(true); return { ok: true, text: `${l.length - 1}개 항목으로 브리핑을 띄웠습니다.` }; } catch (e) { return { ok: false, text: String(e.message || e) }; } },
    };
  },
};
