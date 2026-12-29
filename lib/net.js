// 웹 주소 읽기 도구 모음: 내 컴퓨터·내부 네트워크 주소는 막고, 글만 가져옵니다. (fetch_url 도구와 RSS·웹페이지 감시가 함께 씀)
'use strict';

function privateHost(h) {
  h = String(h).toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '::1' || h === '0.0.0.0') return true;
  if (/^(::ffff:)?(127|10|0)\./.test(h) || /^(::ffff:)?192\.168\./.test(h) || /^(::ffff:)?169\.254\./.test(h) || /^(::ffff:)?172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (/^(fc|fd|fe80)/.test(h)) return true;
  return false;
}
function assertPublic(urlStr) {
  const u = new URL(String(urlStr || ''));
  if (!/^https?:$/.test(u.protocol)) throw new Error('http, https 주소만 읽을 수 있습니다.');
  if (privateHost(u.hostname)) throw new Error('내부 네트워크 주소는 읽을 수 없습니다.');
  return u;
}
const entities = (s) => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
  .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch { return ''; } })
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function htmlToText(raw) {
  return entities(String(raw).replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
async function fetchText(urlStr, { timeout = 15000, max = 600000, accept = '*/*' } = {}) {
  const u = assertPublic(urlStr);
  const r = await fetch(u.href, { headers: { 'user-agent': 'ClaudePet/7.0', accept }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  assertPublic(r.url);                           // 다른 주소로 넘어가서 내부 주소가 되는 경우도 막음
  const text = (await r.text()).slice(0, max);
  return { ok: r.ok, status: r.status, url: r.url, type: r.headers.get('content-type') || '', text };
}

module.exports = { privateHost, assertPublic, htmlToText, entities, fetchText };
