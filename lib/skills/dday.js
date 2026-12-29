// D-day · 기념일 알림
'use strict';
const { lines, pad } = require('./util');

// 한 줄에 하나: "2026-12-25 크리스마스" (한 번만) 또는 "03-14 화이트데이" (매년)
function parse(text) {
  const out = [];
  for (const l of lines(text)) {
    const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})\s+(.+)$/.exec(l);
    if (!m) continue;
    const mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) continue;
    out.push({ year: m[1] ? Number(m[1]) : 0, mo, da, name: m[4].trim().slice(0, 40) });
  }
  return out;
}
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function daysLeft(e, today) {
  let t = new Date(e.year || today.getFullYear(), e.mo - 1, e.da);
  if (!e.year && t < today) t = new Date(today.getFullYear() + 1, e.mo - 1, e.da);
  return Math.round((t - today) / 86400000);
}
// 알릴 줄들: 오늘이면 "오늘은 ○○", 정한 날수 전이면 "D-3 ○○"
function ddayLines(listText, before, now = new Date()) {
  const today = midnight(now), set = new Set(String(before || '0').split(/[,\s]+/).map(Number).filter((n) => n >= 0));
  const out = [];
  for (const e of parse(listText)) {
    const n = daysLeft(e, today);
    if (n < 0 || !set.has(n)) continue;
    out.push(n === 0 ? `🎉 오늘은 ${e.name}입니다!` : `D-${n} ${e.name}`);
  }
  return out;
}

module.exports = {
  id: 'dday', name: 'D-day · 기념일', icon: '🎂', needs: null,
  desc: '생일·시험·기념일을 등록해 두면 정한 날수 전부터 아침에 알려 줍니다.',
  fields: [
    { key: 'list', label: '날짜 목록 (한 줄에 하나)', type: 'textarea', def: '', hint: '한 번만: 2026-12-25 크리스마스 / 매년: 03-14 화이트데이' },
    { key: 'before', label: '며칠 전에 알릴까요 (쉼표로 여러 개)', type: 'text', def: '7,3,1,0' },
    { key: 'at', label: '알릴 시각', type: 'time', def: '09:00' },
  ],
  parse, ddayLines,
  create(ctx) {
    const run = () => {
      const c = ctx.cfg(), l = ddayLines(c.list, c.before);
      ctx.shared.ddayLines = l;
      if (l.length) ctx.notify({ title: 'D-day', lines: l, key: 'dday-daily', ttl: 15000 });
      ctx.setStatus('ok', `등록 ${parse(c.list).length}개 · 오늘 알릴 것 ${l.length}개`);
    };
    return {
      start() { ctx.setStatus('ok', `등록 ${parse(ctx.cfg().list).length}개`); ctx.at(ctx.cfg().at, run, { catchUp: 240 }); },
      stop() {},
      async test() { const c = ctx.cfg(), n = parse(c.list).length; const l = ddayLines(c.list, '0,1,2,3,7,14,30,100'); if (!n) return { ok: false, text: '등록된 날짜가 없습니다. 예: 03-14 화이트데이' }; ctx.notify({ title: 'D-day (미리보기)', lines: l.length ? l : ['가까운 날짜가 없습니다.'] }); return { ok: true, text: `${n}개 등록됨` }; },
    };
  },
};
