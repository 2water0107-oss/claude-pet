// Gmail 새 메일 알림: 새 메일이 오면 말을 걸지 않아도 말풍선으로 "Gmail이 왔습니다. 내용: …"
'use strict';
const gapi = require('../gapi');
const { fill, hhmm } = require('./util');

module.exports = {
  id: 'gmail', name: 'Gmail 새 메일 알림', icon: '📧', needs: 'gmail',
  desc: '새 메일이 오면 캐릭터가 말풍선으로 보낸 사람·제목·내용을 알려 줍니다. (Google 로그인 필요)',
  fields: [
    { key: 'interval', label: '확인 간격 (초)', type: 'number', def: 60, min: 30, max: 900 },
    { key: 'query', label: '알릴 메일 조건 (Gmail 검색식)', type: 'text', def: 'in:inbox is:unread newer_than:3d', hint: '예: in:inbox is:unread category:primary · from:회사.com' },
    { key: 'maxPerPoll', label: '한 번에 보여 줄 최대 알림 수', type: 'number', def: 3, min: 1, max: 10 },
    { key: 'snippetLen', label: '내용 미리보기 글자 수', type: 'number', def: 140, min: 30, max: 400 },
    { key: 'aiSummary', label: 'AI로 한 줄 요약해서 보여 주기', type: 'bool', def: false, hint: '켜면 메일 제목·내용이 연결된 AI 서비스로 전송됩니다. (개인정보 가리기 설정은 적용)' },
    { key: 'template', label: '알림 문구', type: 'textarea', def: 'Gmail이 왔습니다.\n보낸 사람: {보낸사람}\n제목: {제목}\n내용: {내용}', hint: '쓸 수 있는 값: {보낸사람} {주소} {제목} {내용} {시각}' },
  ],
  create(ctx) {
    let route = null;                                   // 'rest' | 'mcp'
    async function list(c) {
      if (route !== 'mcp') {
        try { const ids = await gapi.gmailIds(c.query, 15); route = 'rest'; return ids; }
        catch (e) {
          if (['auth', 'net', 'quota', 'scope'].includes(e.kind)) throw e;
          route = 'mcp'; ctx.state.set('why', gapi.friendly(e));
        }
      }
      try { return (await gapi.gmailViaMcp(c.query, 15)).filter((m) => !m.read); }
      catch (e) { throw new Error(`${ctx.state.get('why', '')} / MCP로도 실패: ${e.message}`.slice(0, 400)); }
    }
    const inboxUrl = (threadId) => {
      const email = ctx.google.status().email;
      return `https://mail.google.com/mail/${email ? '?authuser=' + encodeURIComponent(email) : 'u/0/'}#inbox/${encodeURIComponent(threadId || '')}`;
    };
    async function show(m, c, test) {
      let mail = m;
      if (!m.from) { try { mail = { ...m, ...(await gapi.gmailMeta(m.id)) }; } catch { mail = { ...m, from: '(알 수 없음)', subject: '(제목을 읽지 못함)', snippet: '' }; } }
      let body = gapi.clip(mail.snippet, c.snippetLen);
      if (c.aiSummary && ctx.ai) {
        try { const s = await ctx.ai.quick(`다음 메일을 한국어 한 문장(60자 이내)으로 요약하십시오. 요약만 쓰십시오.\n\n제목: ${mail.subject}\n내용: ${mail.snippet}`, { maxTokens: 120 }); if (s) body = s.trim(); } catch { /* 요약 실패 시 원문 미리보기 */ }
      }
      const vars = { 보낸사람: mail.from, 주소: mail.addr || '', 제목: mail.subject, 내용: body || '(내용 없음)', 시각: hhmm(new Date(mail.ts || Date.now())) };
      ctx.notify({ title: 'Gmail', lines: fill(c.template, vars).split('\n'), key: test ? undefined : 'gmail:' + mail.id, ttl: 16000, actions: [{ label: '열기', kind: 'url', url: inboxUrl(mail.threadId || mail.id) }] });
      if (!test) ctx.emit('gmail', vars);
    }
    async function poll() {
      const c = ctx.cfg();
      const items = await list(c);
      const prev = ctx.state.get('seen', null);
      const seen = new Set(prev || []);
      const fresh = items.filter((m) => !seen.has(m.id));
      for (const m of items) seen.add(m.id);
      ctx.state.set('seen', [...seen].slice(-400));
      ctx.shared.unreadCount = items.length;
      const via = route === 'rest' ? 'Gmail API' : 'MCP';
      if (!Array.isArray(prev)) { ctx.setStatus('ok', `감시 시작 (${via}) · 이미 있던 안 읽은 메일 ${items.length}통은 알리지 않습니다`); return; }
      const showList = fresh.slice(0, c.maxPerPoll).reverse();            // 오래된 것부터 차례로
      for (const m of showList) await show(m, c, false);
      if (fresh.length > showList.length) ctx.notify({ title: 'Gmail', lines: [`새 메일이 ${fresh.length - showList.length}통 더 있습니다.`], actions: [{ label: '열기', kind: 'url', url: inboxUrl('') }] });
      ctx.setStatus('ok', `감시 중 (${via}) · 마지막 확인 ${hhmm(new Date())}${fresh.length ? ` · 새 메일 ${fresh.length}통` : ''}`);
    }
    return {
      start() { ctx.setStatus('wait', '확인 준비 중…'); ctx.every(Math.max(30, ctx.cfg().interval) * 1000, poll); },
      stop() {},
      async test() {
        try {
          const c = { ...ctx.cfg(), query: 'in:inbox' };
          const items = await list(c);
          if (!items.length) { await show({ id: 'sample', from: '테스트', subject: '받은편지함이 비어 있습니다', snippet: '이 알림이 보이면 Gmail 연결은 정상입니다.', ts: Date.now() }, c, true); return { ok: true, text: '연결은 정상입니다. (받은편지함이 비어 있어 예시 알림을 띄웠습니다)' }; }
          await show(items[0], c, true);
          return { ok: true, text: `연결 정상 (${route === 'rest' ? 'Gmail API' : 'MCP'}) — 가장 최근 메일로 예시 알림을 띄웠습니다.` };
        } catch (e) { return { ok: false, text: gapi.friendly(e) }; }
      },
    };
  },
};
