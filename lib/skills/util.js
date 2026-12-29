// 스킬 공용 도우미
'use strict';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minsOf = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
// {키} 자리표시자를 값으로 바꿈 (없는 키는 빈 글)
const fill = (tpl, vars) => String(tpl || '').replace(/\{([^{}\n]{1,20})\}/g, (m, k) => (k in vars ? String(vars[k] == null ? '' : vars[k]) : m));
const lines = (text) => String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const rand = (a) => a[Math.floor(Math.random() * a.length)];
module.exports = { pad, hhmm, ymd, minsOf, fill, lines, rand };
