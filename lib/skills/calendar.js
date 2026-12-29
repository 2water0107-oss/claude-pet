// 구글 캘린더 일정 알림: 일정이 곧 시작하면 말풍선으로 알려 줍니다
'use strict';
const gapi = require('../gapi');
const { fill, hhmm } = require('./util');

module.exports = {
  id: 'calendar', name: '캘린더 일정 알림', icon: '📅', needs: 'calendar',
  desc: '구글 캘린더 일정이 시작하기 전에 말풍선으로 알려 줍니다. (Google 로그인 필요)',
  fields: [
    { key: 'leadMin', label: '몇 분 전에 알릴까요', type: 'number', def: 10, min: 1, max: 180 },
    { key: 'alsoAtStart', label: '시작 시각에도 한 번 더 알리기', type: 'bool', def: true },
    { key: 'calendarId', label: '캘린더 (기본: 내 주 캘린더)', type: 'text', def: 'primary' },
    { key: 'template', label: '알림 문구', type: 'textarea', def: '{분}\n{제목}\n시각: {시각}\n장소: {장소}', hint: '쓸 수 있는 값: {분} {제목} {시각} {장소}' },
  ],
  create(ctx) {
    let cache = [], fetchedAt = 0, route = null;
    async function load(c) {
      const now = Date.now(), min = new Date(now - 10 * 60000).toISOString(), max = new Date(now + 30 * 3600000).toISOString();
      if (route !== 'mcp') {
        try { const l = await gapi.calEvents(c.calendarId, min, max); route = 'rest'; return l; }
        catch (e) { if (['auth', 'net', 'quota', 'scope'].includes(e.kind)) throw e; route = 'mcp'; ctx.state.set('why', gapi.friendly(e)); }
      }
      try { return await gapi.calViaMcp(c.calendarId, min, max); }
      catch (e) { throw new Error(`${ctx.state.get('why', '')} / MCP로도 실패: ${e.message}`.slice(0, 400)); }
    }
    function label(mins) { return mins > 0 ? `${mins}분 뒤에 시작합니다.` : '지금 시작합니다.'; }
    function alert(e, mins, c, tag) {
      const vars = { 분: label(mins), 제목: e.title, 시각: hhmm(new Date(e.start)), 장소: e.location || '-' };
      const lines = fill(c.template, vars).split('\n').filter((l) => !/장소: -$/.test(l));
      ctx.notify({ title: '캘린더', lines, key: `cal:${e.id}@${e.start}:${tag}`, ttl: 20000, level: 'warn', actions: e.link ? [{ label: '열기', kind: 'url', url: e.link }] : [] });
      ctx.emit('calendar', { ...vars, 분: mins });
    }
    function check() {
      const c = ctx.cfg(), now = Date.now();
      const done = new Set(ctx.state.get('done', []));
      for (const e of cache) {
        if (e.allDay) continue;
        const mins = Math.ceil((e.start - now) / 60000);
        const lead = `${e.id}@${e.start}:lead`, st = `${e.id}@${e.start}:start`;
        if (mins > 0 && mins <= c.leadMin && !done.has(lead)) { done.add(lead); alert(e, mins, c, 'lead'); }
        else if (c.alsoAtStart && mins <= 0 && mins >= -2 && !done.has(st)) { done.add(st); alert(e, 0, c, 'start'); }
      }
      ctx.state.set('done', [...done].slice(-200));
    }
    async function tick() {
      const c = ctx.cfg();
      if (Date.now() - fetchedAt > 5 * 60000) {
        cache = await load(c); fetchedAt = Date.now();
        ctx.shared.calendarEvents = cache;
        ctx.setStatus('ok', `감시 중 (${route === 'rest' ? 'Calendar API' : 'MCP'}) · 앞으로 30시간 일정 ${cache.length}개`);
      }
      check();
    }
    return {
      start() { ctx.setStatus('wait', '확인 준비 중…'); ctx.every(30000, tick); },
      stop() {},
      check, _setCache(l) { cache = l; fetchedAt = Date.now(); },
      async test() {
        try {
          const l = (await load(ctx.cfg())).filter((e) => !e.allDay && e.start > Date.now()).sort((a, b) => a.start - b.start);
          if (!l.length) return { ok: true, text: '연결은 정상입니다. 앞으로 30시간 안에 시간이 정해진 일정이 없습니다.' };
          alert(l[0], Math.max(1, Math.ceil((l[0].start - Date.now()) / 60000)), ctx.cfg(), 'test' + Date.now());
          return { ok: true, text: `연결 정상 — 다음 일정 "${l[0].title}"으로 예시 알림을 띄웠습니다.` };
        } catch (e) { return { ok: false, text: gapi.friendly(e) }; }
      },
    };
  },
};
