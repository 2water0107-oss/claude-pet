// 구글 데이터 읽기 (Gmail · 캘린더): 알림 스킬이 씁니다.
//  1순위: 구글 REST API (로그인 토큰 사용). 구글 클라우드에서 해당 API가 꺼져 있으면 →
//  2순위: 이미 연결해 둔 Gmail/캘린더 MCP 서버의 '읽기 전용' 도구로 같은 내용을 가져옵니다.
//  (쓰기·삭제 도구는 여기서 절대 부르지 않습니다)
'use strict';
const google = require('./google');
const mcpc = require('./mcpclient');
const { entities } = require('./net');

class GErr extends Error { constructor(kind, message, extra) { super(message); this.kind = kind; Object.assign(this, extra || {}); } }

// ── 구글이 주는 오류를 "무슨 문제인지"로 분류 ──
function classify(status, j, text) {
  const e = (j && j.error) || {};
  const blob = JSON.stringify(e) + ' ' + String(text || '').slice(0, 400);
  const msg = e.message || String(text || '').slice(0, 200) || `HTTP ${status}`;
  if (status === 403 && (/SERVICE_DISABLED|accessNotConfigured/i.test(blob) || /has not been used|is disabled/i.test(msg))) {
    const m = /https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s"'\\)]+/.exec(blob);
    return new GErr('disabled', 'Google Cloud에서 이 API가 꺼져 있습니다.', { url: m ? m[0] : '' });
  }
  if (status === 401) return new GErr('auth', 'Google 로그인이 필요합니다.');
  if (status === 403 && /insufficient|scope|permission/i.test(blob)) return new GErr('scope', '이 기능에 필요한 권한이 허용되지 않았습니다. 설정 > MCP · 구글에서 다시 로그인하십시오.');
  if (status === 429 || /rateLimit|quota/i.test(blob)) return new GErr('quota', '구글 사용 한도를 잠시 넘었습니다.');
  return new GErr('other', msg.slice(0, 200), { status });
}
async function req(url) {
  let token;
  try { token = await google.getAccessToken(); } catch (e) { throw new GErr('auth', e.message); }
  for (let attempt = 0; attempt < 2; attempt++) {
    let r;
    try { r = await fetch(url, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) }); }
    catch { throw new GErr('net', '인터넷에 연결하지 못했습니다.'); }
    if (r.status === 401 && attempt === 0) { try { token = await google.getAccessToken(true); } catch (e) { throw new GErr('auth', e.message); } continue; }
    const text = await r.text();
    let j = null; try { j = JSON.parse(text); } catch { /* JSON 아님 */ }
    if (r.ok) return j || {};
    throw classify(r.status, j, text);
  }
  throw new GErr('auth', 'Google 로그인이 필요합니다.');
}

// ── 글자 다루기 ──
function decodeMime(s) {                          // 메일 제목·보낸 사람의 =?UTF-8?B?...?= 를 읽을 수 있는 글로
  s = String(s || '').replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s+(?==\?[^?]+\?[bBqQ]\?)/g, '$1');
  return s.replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bBqQ])\?([^?]*)\?=/g, (m, cs, enc, txt) => {
    try {
      let buf;
      if (enc.toUpperCase() === 'B') buf = Buffer.from(txt, 'base64');
      else {
        const t = txt.replace(/_/g, ' '), bytes = [];
        for (let i = 0; i < t.length; i++) {
          if (t[i] === '=' && /^[0-9a-f]{2}$/i.test(t.substr(i + 1, 2))) { bytes.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; } else bytes.push(t.charCodeAt(i) & 255);
        }
        buf = Buffer.from(bytes);
      }
      const label = cs.toLowerCase().replace(/^ks_c_5601-1987$/, 'euc-kr');
      return new TextDecoder(label).decode(buf);
    } catch { return m; }
  });
}
function parseFrom(raw) {
  const d = decodeMime(raw || '').trim();
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(d);
  if (m) return { name: m[1].trim() || m[2], addr: m[2] };
  return { name: d.replace(/[<>]/g, '') || '(알 수 없음)', addr: d };
}
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// ── Gmail REST ──
const GM = 'https://gmail.googleapis.com/gmail/v1/users/me';
async function gmailIds(q, max = 15) {
  const j = await req(`${GM}/messages?q=${encodeURIComponent(q)}&maxResults=${max}`);
  return (j.messages || []).map((m) => ({ id: m.id, threadId: m.threadId }));
}
async function gmailMeta(id) {
  const j = await req(`${GM}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
  const h = {};
  for (const x of (j.payload && j.payload.headers) || []) h[String(x.name).toLowerCase()] = x.value;
  const f = parseFrom(h.from);
  return { id: j.id || id, threadId: j.threadId || id, from: f.name, addr: f.addr, subject: clip(decodeMime(h.subject || ''), 120) || '(제목 없음)', snippet: entities(j.snippet || ''), ts: Number(j.internalDate) || Date.now() };
}
async function gmailUnreadCount() { const j = await req(`${GM}/labels/INBOX`); return Number(j.messagesUnread) || 0; }

// ── 캘린더 REST ──
function normEvent(e) {
  if (!e || e.status === 'cancelled') return null;
  const self = (e.attendees || []).find((a) => a.self);
  if (self && self.responseStatus === 'declined') return null;
  const s = e.start || {};
  const allDay = !!(s.date && !s.dateTime);
  const start = Date.parse(s.dateTime || (s.date ? s.date + 'T00:00:00' : ''));
  if (!Number.isFinite(start)) return null;
  const endRaw = e.end && (e.end.dateTime || (e.end.date ? e.end.date + 'T00:00:00' : ''));
  return { id: String(e.id || start), title: clip(e.summary || '(제목 없음)', 100), start, end: Date.parse(endRaw) || start, allDay, location: clip(e.location || '', 80), link: e.htmlLink || '' };
}
async function calEvents(calId, timeMin, timeMax) {
  const p = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '30' });
  const j = await req(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId || 'primary')}/events?${p}`);
  return (j.items || []).map(normEvent).filter(Boolean);
}

// ── MCP 폴백: 서버마다 도구 이름·결과 모양이 달라서, 이름 규칙으로 읽기 전용 도구만 찾아 최대한 해석 ──
function jsonFrom(text) {
  try { return JSON.parse(text); } catch { /* 아래에서 다시 */ }
  const m = /[\[{][\s\S]*[\]}]/.exec(String(text || ''));
  if (m) { try { return JSON.parse(m[0]); } catch { /* 해석 불가 */ } }
  return null;
}
const ALIAS = {
  query: ['query', 'q', 'search', 'search_query', 'searchQuery', 'filter'],
  max: ['maxResults', 'max_results', 'limit', 'pageSize', 'page_size', 'count', 'max'],
  timeMin: ['timeMin', 'time_min', 'start_time', 'startTime', 'start', 'time_start'],
  timeMax: ['timeMax', 'time_max', 'end_time', 'endTime', 'end', 'time_end'],
  calendarId: ['calendarId', 'calendar_id', 'calendar'],
};
function fillArgs(schema, want) {
  const props = (schema && schema.properties) || {};
  const out = {};
  for (const [k, v] of Object.entries(want)) { const hit = (ALIAS[k] || [k]).find((n) => n in props); if (hit) out[hit] = v; }
  if (!Object.keys(props).length && want.query) out.query = want.query;
  return out;
}
function headerOf(v, name) {
  const hs = v.headers || (v.payload && v.payload.headers);
  if (!hs) return '';
  if (Array.isArray(hs)) { const x = hs.find((h) => String(h.name).toLowerCase() === name); return x ? x.value : ''; }
  return hs[name] || hs[name[0].toUpperCase() + name.slice(1)] || '';
}
function mailsFromMcp(text) {
  const j = jsonFrom(text);
  if (!j) return null;
  const out = [], seen = new Set();
  (function walk(v, d) {
    if (!v || typeof v !== 'object' || d > 6) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
    const id = v.id || v.messageId || v.threadId;
    const mail = id && (v.subject || v.snippet || v.from || v.sender || v.headers || v.payload || v.messages || v.preview);
    if (mail) {
      if (Array.isArray(v.messages) && v.messages.length) { walk(v.messages[v.messages.length - 1], d + 1); return; }   // 대화(스레드)는 가장 최근 메시지로
      if (seen.has(String(id))) return;
      seen.add(String(id));
      const f = parseFrom(v.from || v.sender || headerOf(v, 'from'));
      const labels = v.labelIds || v.labels || [];
      out.push({
        id: String(id), threadId: String(v.threadId || id), from: f.name, addr: f.addr,
        subject: clip(decodeMime(v.subject || headerOf(v, 'subject')), 120) || '(제목 없음)',
        snippet: entities(v.snippet || v.preview || v.body || v.text || ''), ts: Number(v.internalDate) || Date.parse(v.date || '') || 0,
        read: Array.isArray(labels) && labels.length ? !labels.includes('UNREAD') : false,
      });
      return;
    }
    for (const x of Object.values(v)) walk(x, d + 1);
  })(j, 0);
  return out;
}
function eventsFromMcp(text) {
  const j = jsonFrom(text);
  if (!j) return null;
  const out = [];
  (function walk(v, d) {
    if (!v || typeof v !== 'object' || d > 6) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
    if ((v.summary || v.title) && (v.start || v.startTime)) {
      const st = v.start, flat = typeof st === 'string' ? { dateTime: st } : st || { dateTime: v.startTime };
      const en = v.end, endFlat = typeof en === 'string' ? { dateTime: en } : en || { dateTime: v.endTime };
      const e = normEvent({ ...v, summary: v.summary || v.title, start: /^\d{4}-\d\d-\d\d$/.test(flat.dateTime || '') ? { date: flat.dateTime } : flat, end: endFlat });
      if (e) out.push(e);
      return;
    }
    for (const x of Object.values(v)) walk(x, d + 1);
  })(j, 0);
  return out;
}
const MAIL_TOOL = /^(search|list|find)_?(email|mail|message|thread)s?$|^(email|mail|message|thread)s?_?(search|list)$/i;
const EVENT_TOOL = /^(list|search|get|find)_?(calendar_?)?events?$|^events?_?(list|search)$/i;

async function gmailViaMcp(q, max = 15) {
  const text = await mcpc.callReadOnly('google-gmail', MAIL_TOOL, (schema) => fillArgs(schema, { query: q, max }));
  const list = mailsFromMcp(text);
  if (!list) throw new GErr('other', 'Gmail MCP 결과를 해석하지 못했습니다.');
  return list;
}
async function calViaMcp(calId, timeMin, timeMax) {
  const text = await mcpc.callReadOnly('google-calendar', EVENT_TOOL, (schema) => fillArgs(schema, { timeMin, timeMax, calendarId: calId || 'primary', max: 30 }));
  const list = eventsFromMcp(text);
  if (!list) throw new GErr('other', '캘린더 MCP 결과를 해석하지 못했습니다.');
  return list;
}

module.exports = {
  GErr, classify, decodeMime, parseFrom, clip, gmailIds, gmailMeta, gmailUnreadCount, calEvents, normEvent,
  gmailViaMcp, calViaMcp, mailsFromMcp, eventsFromMcp, fillArgs, jsonFrom, MAIL_TOOL, EVENT_TOOL,
};

// 사용자에게 보여 줄 오류 설명
function friendly(e) {
  const k = e && e.kind;
  if (k === 'disabled') return 'Google Cloud에서 이 API가 꺼져 있습니다. ' + (e.url ? `아래 주소에서 \"사용\"을 누르십시오: ${e.url}` : '구글 클라우드 콘솔에서 Gmail·캘린더 API를 사용 설정하십시오.');
  if (k === 'auth') return 'Google 로그인이 필요합니다. 설정 > MCP·구글에서 로그인하십시오.';
  if (k === 'scope') return (e && e.message) || '권한이 부족합니다.';
  if (k === 'net') return '인터넷에 연결하지 못했습니다.';
  return String((e && e.message) || e).slice(0, 220);
}
module.exports.friendly = friendly;
