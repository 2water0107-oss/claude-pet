// 구글 계정으로 로그인해서 Google Workspace 공식 MCP 서버(Gmail·캘린더·드라이브 등)에 연결합니다.
//  - 로그인: 내 브라우저에서 구글 로그인 → 내 컴퓨터(127.0.0.1)로 돌아오는 방식(PKCE). 비밀번호는 이 프로그램을 거치지 않습니다.
//  - 토큰: 암호화 금고에 저장하고, 만료되기 전에 알아서 새로 받습니다. (MCP 키를 찾아 붙여넣을 필요 없음)
//  - 처음 한 번만 필요한 준비: 구글 클라우드에서 만든 '클라이언트 ID/비밀번호'(데스크톱 앱 유형 + AI 에이전트용 체크)
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const settings = require('./settings');

const SCOPE = (s) => 'https://www.googleapis.com/auth/' + s;
// 승인 확인 창(form elicitation)을 못 띄우는 프로그램용 공식 주소(/mcp/v1self)를 씁니다. (확인은 이 프로그램의 자체 확인 창이 담당)
const SERVICES = {
  gmail: { name: 'Gmail', url: 'https://gmailmcp.googleapis.com/mcp/v1self', on: true, scopes: ['gmail.readonly', 'gmail.compose', 'gmail.modify'].map(SCOPE) },
  calendar: { name: 'Google 캘린더', url: 'https://calendarmcp.googleapis.com/mcp/v1self', on: true, scopes: ['calendar.calendarlist.readonly', 'calendar.events.freebusy', 'calendar.events.readonly', 'calendar.events'].map(SCOPE) },
  drive: { name: 'Google 드라이브', url: 'https://drivemcp.googleapis.com/mcp/v1self', on: true, scopes: ['drive.readonly', 'drive.file'].map(SCOPE) },
  tasks: { name: 'Google 할 일', url: 'https://tasksmcp.googleapis.com/mcp/v1self', on: true, scopes: ['tasks.readonly', 'tasks'].map(SCOPE) },
  docs: { name: 'Google 문서', url: 'https://docsmcp.googleapis.com/mcp/v1self', on: false, scopes: ['drive.readonly', 'drive.file', 'documents.readonly', 'documents'].map(SCOPE) },
  sheets: { name: 'Google 시트', url: 'https://sheetsmcp.googleapis.com/mcp/v1self', on: false, scopes: ['drive.readonly', 'drive.file', 'spreadsheets.readonly', 'spreadsheets'].map(SCOPE) },
  slides: { name: 'Google 슬라이드', url: 'https://slidesmcp.googleapis.com/mcp/v1self', on: false, scopes: ['drive.readonly', 'drive.file', 'presentations.readonly', 'presentations'].map(SCOPE) },
  chat: { name: 'Google 채팅', url: 'https://chatmcp.googleapis.com/mcp/v1self', on: false, scopes: ['chat.spaces.readonly', 'chat.memberships.readonly', 'chat.messages.readonly', 'chat.messages.create', 'chat.users.readstate'].map(SCOPE) },
  people: { name: 'Google 연락처', url: 'https://people.googleapis.com/mcp/v1', on: false, scopes: ['directory.readonly', 'userinfo.profile', 'contacts.readonly'].map(SCOPE) },
};
const SETUP_URL = 'https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true';
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';

const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sanitize = (keys) => [...new Set((keys || []).map(String).filter((k) => SERVICES[k]))];
const list = (keys) => keys.map((k) => ({ key: k, name: SERVICES[k].name, url: SERVICES[k].url }));

// ── 클라이언트 ID/비밀번호 ──
function readClientFile() {                                   // google-oauth.json (구글에서 내려받은 JSON 그대로): 프로그램 폴더 / exe 옆 / 사용자 데이터 폴더
  const dirs = [path.join(__dirname, '..'), process.env.PORTABLE_EXECUTABLE_DIR, require('electron').app.getPath('userData')].filter(Boolean);
  for (const d of dirs) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(d, 'google-oauth.json'), 'utf8'));
      const c = j.installed || j;
      if (c && c.client_id && c.client_secret) return { id: String(c.client_id), secret: String(c.client_secret) };
    } catch { /* 파일 없음 */ }
  }
  return null;
}
function getClient() {
  try { const c = JSON.parse(settings.getSecret('google:client') || 'null'); if (c && c.id && c.secret) return c; } catch { /* 없음 */ }
  return readClientFile();
}
function setClient({ id, secret }) {
  id = String(id || '').trim(); secret = String(secret || '').trim();
  if (!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(id)) return { ok: false, error: '클라이언트 ID 형식이 올바르지 않습니다. (…apps.googleusercontent.com 으로 끝나야 합니다)' };
  if (!/^[\w-]{10,}$/.test(secret)) return { ok: false, error: '클라이언트 보안 비밀 형식이 올바르지 않습니다. (GOCSPX-… 형태)' };
  const r = settings.putSecret('google:client', JSON.stringify({ id, secret }));
  settings.save();
  return { ok: true, persisted: r.persisted };
}
function importFile(file) {
  let j;
  try {
    if (fs.statSync(file).size > 100000) throw new Error('큰 파일입니다');
    j = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { return { ok: false, error: '읽을 수 없는 파일입니다. 구글에서 내려받은 클라이언트 JSON 파일을 고르십시오.' }; }
  if (j.web && !j.installed) return { ok: false, error: '"웹 애플리케이션" 유형으로 만든 클라이언트입니다. "데스크톱 앱" 유형으로 새로 만들어야 합니다.' };
  const c = j.installed || j;
  return setClient({ id: c.client_id, secret: c.client_secret });
}

// ── 토큰 ──
const readTokens = () => { try { const t = JSON.parse(settings.getSecret('google:tokens') || 'null'); return t && t.refresh ? t : null; } catch { return null; } };
const writeTokens = (t) => { settings.putSecret('google:tokens', t ? JSON.stringify(t) : ''); settings.save(); };
const state = () => settings.get().google || (settings.get().google = { email: '', services: [] });

let refreshing = null;
async function getAccessToken(force) {
  const t = readTokens();
  if (!t) throw new Error('Google 로그인이 필요합니다. 설정 > MCP · 구글에서 "Google 계정으로 로그인"을 누르십시오.');
  if (!force && t.access && t.expiry - Date.now() > 120000) return t.access;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const c = getClient();
    if (!c) throw new Error('Google 클라이언트 ID/보안 비밀이 없습니다.');
    const r = await fetch(TOKEN, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: t.refresh, grant_type: 'refresh_token' }),
      signal: AbortSignal.timeout(20000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) {
      if (d.error === 'invalid_grant') { writeTokens(null); throw new Error('Google 로그인이 만료되었습니다. 다시 로그인하십시오.'); }
      throw new Error('Google 토큰 갱신 실패: ' + (d.error_description || d.error || r.status));
    }
    writeTokens({ ...t, access: d.access_token, expiry: Date.now() + (Number(d.expires_in) || 3600) * 1000, scope: d.scope || t.scope });
    return d.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// ── 로그인 (브라우저 → 내 컴퓨터로 돌아오기) ──
let pending = null;
function startServer(expectState) {              // 임시 서버를 열고 { port, code(Promise) } 를 돌려줌
  return new Promise((resolveStart, rejectStart) => {
    let done = false, timer = null, finishCode, failCode;
    const code = new Promise((res, rej) => { finishCode = res; failCode = rej; });
    code.catch(() => {});                          // 아직 기다리는 쪽이 없어도 경고가 나지 않게
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/oauth2callback') { res.writeHead(404); res.end(); return; }
      const err = u.searchParams.get('error'), c = u.searchParams.get('code');
      const ok = !err && c && u.searchParams.get('state') === expectState;
      res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      const en = settings.get().language === 'en';
      const pageTitle = en ? 'Claude Pet' : '클로드 비서';
      const resultHtml = ok
        ? (en ? '<h2>Connected ✔</h2><p>You can close this window.</p>' : '<h2>연결되었습니다 ✔</h2><p>이 창은 닫으셔도 됩니다.</p>')
        : (en ? `<h2>Connection failed</h2><p>${esc(err || 'Invalid request')}</p>` : `<h2>연결하지 못했습니다</h2><p>${esc(err || '잘못된 요청입니다')}</p>`);
      res.end(`<!doctype html><meta charset="utf-8"><title>${pageTitle}</title><body style="font:16px sans-serif;background:#14202b;color:#e6eef2;text-align:center;padding-top:20vh">${resultHtml}</body>`);
      finish(ok ? null : new Error(err === 'access_denied' ? '로그인을 취소했습니다.' : '구글 로그인에 실패했습니다: ' + (err || '잘못된 요청')), c);
    });
    function finish(e, c) {
      if (done) return; done = true; clearTimeout(timer);
      server.close(); pending = null;
      if (e) failCode(e); else finishCode(c);
    }
    server.on('error', (e) => { finish(e); rejectStart(e); });
    timer = setTimeout(() => finish(new Error('로그인 시간이 지났습니다. 다시 시도하십시오.')), 5 * 60 * 1000);
    server.listen(0, '127.0.0.1', () => {
      pending = { cancel: () => finish(new Error('로그인을 취소했습니다.')) };
      resolveStart({ port: server.address().port, code });
    });
  });
}

async function login(keys) {
  const { shell } = require('electron');
  const c = getClient();
  if (!c) throw new Error('먼저 Google 클라이언트 ID/보안 비밀을 등록하십시오.');
  keys = sanitize(keys);
  if (!keys.length) throw new Error('연결할 서비스를 하나 이상 고르십시오.');
  if (pending) throw new Error('이미 로그인 창이 열려 있습니다. 브라우저에서 마저 진행하거나 취소하십시오.');

  const verifier = b64u(crypto.randomBytes(48));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const st = b64u(crypto.randomBytes(16));
  const srv = await startServer(st);
  const redirect = `http://127.0.0.1:${srv.port}/oauth2callback`;
  const scopes = ['openid', 'email', ...new Set(keys.flatMap((k) => SERVICES[k].scopes))];
  const url = AUTH + '?' + new URLSearchParams({
    client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '),
    code_challenge: challenge, code_challenge_method: 'S256', state: st,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
  });
  await shell.openExternal(url);
  const code = await srv.code;

  const r = await fetch(TOKEN, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: c.id, client_secret: c.secret, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error('구글 토큰을 받지 못했습니다: ' + (d.error_description || d.error || r.status));
  const old = readTokens();
  const refresh = d.refresh_token || (old && old.refresh);
  if (!refresh) throw new Error('구글이 갱신용 토큰을 주지 않았습니다. https://myaccount.google.com/connections 에서 이 앱의 연결을 지운 뒤 다시 로그인하십시오.');
  let email = '';
  try { email = JSON.parse(Buffer.from(String(d.id_token).split('.')[1], 'base64url').toString('utf8')).email || ''; } catch { /* 표시용 */ }
  writeTokens({ access: d.access_token, expiry: Date.now() + (Number(d.expires_in) || 3600) * 1000, refresh, scope: d.scope || '' });

  // 동의 화면에서 일부 권한을 뺐으면 그 서비스는 연결하지 않음
  const granted = new Set(String(d.scope || '').split(' '));
  const okKeys = keys.filter((k) => SERVICES[k].scopes.every((s) => granted.has(s)));
  const skipped = keys.filter((k) => !okKeys.includes(k)).map((k) => SERVICES[k].name);
  state().email = email; state().services = okKeys; settings.save();
  return { email, services: okKeys, list: list(okKeys), notes: skipped.length ? [`권한이 일부만 허용되어 연결하지 않은 서비스: ${skipped.join(', ')}`] : [] };
}

// 이미 허용된 권한 안에서 서비스만 바꿀 때는 다시 로그인할 필요가 없음
function apply(keys) {
  const t = readTokens();
  keys = sanitize(keys);
  if (!t) return { needLogin: true };
  const granted = new Set(String(t.scope || '').split(' '));
  if (keys.some((k) => !SERVICES[k].scopes.every((s) => granted.has(s)))) return { needLogin: true };
  state().services = keys; settings.save();
  return { ok: true, services: keys, list: list(keys) };
}

function cancelLogin() { if (pending) pending.cancel(); }

async function logout() {
  const t = readTokens();
  cancelLogin();
  if (t) fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: t.refresh }), signal: AbortSignal.timeout(10000),
  }).catch(() => {});
  writeTokens(null);
  settings.get().google = { email: '', services: [] }; settings.save();
}
function forgetClient() { settings.putSecret('google:client', ''); settings.save(); }

function status() {
  const c = getClient(), t = readTokens(), s = state();
  return {
    configured: !!c, clientTail: c ? c.id.split('-')[0].slice(-4) : '', fromFile: !!c && !settings.getSecret('google:client'),
    loggedIn: !!t, email: s.email || '', services: s.services || [], waiting: !!pending,
    catalog: Object.entries(SERVICES).map(([key, v]) => ({ key, name: v.name, on: v.on })),
    persisted: settings.encryptionAvailable(), setupUrl: SETUP_URL,
  };
}

module.exports = { SERVICES, SETUP_URL, getAccessToken, setClient, importFile, login, apply, cancelLogin, logout, forgetClient, status, list };
