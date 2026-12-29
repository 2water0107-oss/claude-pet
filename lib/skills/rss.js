// RSS/Atom 새 글 알림 + 웹페이지 변경 감시
'use strict';
const crypto = require('crypto');
const net = require('../net');
const { lines } = require('./util');

const strip = (s) => net.entities(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (b, n) => { const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(b); return m ? strip(m[1]) : ''; };
function parseFeed(xml) {
  const head = String(xml).split(/<(?:item|entry)[\s>]/i)[0];
  const items = [];
  for (const b of String(xml).match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || []) {
    let link = tag(b, 'link');
    if (!link) { const m = /<link[^>]*href=["']([^"']+)["']/i.exec(b); link = m ? net.entities(m[1]) : ''; }
    const title = tag(b, 'title') || '(제목 없음)';
    items.push({ id: tag(b, 'guid') || tag(b, 'id') || link || title, title: title.slice(0, 140), link });
  }
  return { title: tag(head, 'title').slice(0, 60), items };
}
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');

module.exports = {
  id: 'rss', name: 'RSS · 웹페이지 변경 감시', icon: '📰', needs: null,
  desc: 'RSS/Atom 주소의 새 글, 또는 웹페이지가 바뀌었는지 확인해서 알려 줍니다. (공개 주소만)',
  fields: [
    { key: 'feeds', label: 'RSS/Atom 주소 (한 줄에 하나, 최대 10개)', type: 'textarea', def: '', hint: '예: https://example.com/feed.xml' },
    { key: 'pages', label: '변경을 감시할 웹페이지 (한 줄에 하나: 주소 이름)', type: 'textarea', def: '', hint: '예: https://example.com/notice 공지사항 — 광고·시계가 있는 페이지는 자주 바뀐 것으로 보일 수 있습니다' },
    { key: 'interval', label: '확인 간격 (분)', type: 'number', def: 15, min: 5, max: 240 },
    { key: 'maxPerPoll', label: '한 번에 보여 줄 최대 알림 수', type: 'number', def: 3, min: 1, max: 10 },
  ],
  parseFeed,
  create(ctx) {
    async function poll() {
      const c = ctx.cfg(), st = ctx.state.get('feeds', {}), pg = ctx.state.get('pages', {});
      let shown = 0, problems = [];
      for (const url of lines(c.feeds).slice(0, 10)) {
        try {
          const r = await net.fetchText(url, { accept: 'application/rss+xml, application/atom+xml, text/xml, */*' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const f = parseFeed(r.text), seen = new Set(st[url] || []);
          const fresh = f.items.filter((i) => !seen.has(i.id));
          if (st[url]) for (const i of fresh.slice(0, Math.max(0, c.maxPerPoll - shown)).reverse()) {
            shown++; ctx.notify({ title: f.title || 'RSS', icon: '📰', lines: [i.title], key: 'rss:' + i.id, actions: i.link ? [{ label: '열기', kind: 'url', url: i.link }] : [] });
            ctx.emit('rss', { 제목: i.title, 링크: i.link, 사이트: f.title });
          }
          st[url] = [...new Set([...f.items.map((i) => i.id), ...(st[url] || [])])].slice(0, 100);
        } catch (e) { problems.push(`${url.slice(0, 40)}: ${e.message}`); }
      }
      for (const l of lines(c.pages).slice(0, 10)) {
        const m = /^(\S+)\s*(.*)$/.exec(l); if (!m) continue;
        try {
          const r = await net.fetchText(m[1], { accept: 'text/html,*/*' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const h = sha(net.htmlToText(r.text).slice(0, 30000));
          if (pg[m[1]] && pg[m[1]] !== h) ctx.notify({ title: '페이지 변경', icon: '🔔', lines: [`${m[2] || m[1]} 페이지가 바뀌었습니다.`], key: 'page:' + h, actions: [{ label: '열기', kind: 'url', url: m[1] }] });
          pg[m[1]] = h;
        } catch (e) { problems.push(`${m[1].slice(0, 40)}: ${e.message}`); }
      }
      ctx.state.set('feeds', st); ctx.state.set('pages', pg);
      ctx.setStatus(problems.length ? 'error' : 'ok', problems.length ? problems.slice(0, 2).join(' / ') : `감시 중 · 피드 ${lines(c.feeds).length}개 · 페이지 ${lines(c.pages).length}개`);
    }
    return {
      start() { ctx.setStatus('wait', '확인 준비 중…'); ctx.every(Math.max(5, ctx.cfg().interval) * 60000, poll, { delay: 5000 }); },
      stop() {}, poll,
      async test() {
        const l = lines(ctx.cfg().feeds)[0];
        if (!l) return { ok: false, text: '확인할 RSS 주소를 먼저 입력하십시오.' };
        try { const r = await net.fetchText(l); const f = parseFeed(r.text); if (!f.items.length) return { ok: false, text: '글 목록을 찾지 못했습니다. RSS/Atom 주소가 맞는지 확인하십시오.' }; ctx.notify({ title: f.title || 'RSS (예시)', icon: '📰', lines: [f.items[0].title] }); return { ok: true, text: `${f.title || '피드'}: 글 ${f.items.length}개 확인` }; }
        catch (e) { return { ok: false, text: String(e.message || e) }; }
      },
    };
  },
};
