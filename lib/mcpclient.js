// MCP 클라이언트: Claude Code 없이 MCP 서버에 직접 연결합니다.
//  - stdio  : npx / uvx / 임의 명령으로 서버 프로세스를 띄워 JSON-RPC 로 통신
//  - http   : 원격 서버 (Streamable HTTP, JSON 또는 SSE 응답)
const { spawn } = require('child_process');
const crypto = require('crypto');
const settings = require('./settings');
const cli = require('./cli');
const { shortName } = require('./mcp');
const google = require('./google');
const errors = require('./errors');

const PROTOCOL = '2025-03-26';
const live = new Map();          // 서버 id → { status, error, tools, conn }
let toolIndex = new Map();       // 도구 이름 → { s, st, tool }
let hooks = { confirm: null, log: () => {} };
function setHooks(h) { hooks = { ...hooks, ...h }; }

// ───────────── JSON-RPC ─────────────
class Rpc {
  constructor(sendFn) { this.send = sendFn; this.n = 1; this.pending = new Map(); }
  request(method, params, timeout = 30000) {
    const id = this.n++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} 응답 시간이 초과되었습니다.`)); }, timeout);
      this.pending.set(id, { resolve, reject, t });
      Promise.resolve(this.send({ jsonrpc: '2.0', id, method, params }))
        .catch((e) => { clearTimeout(t); this.pending.delete(id); reject(e); });
    });
  }
  notify(method, params) { return this.send({ jsonrpc: '2.0', method, params }); }
  handle(msg) {
    if (Array.isArray(msg)) { msg.forEach((m) => this.handle(m)); return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.id != null && (msg.result !== undefined || msg.error)) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      clearTimeout(p.t); this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'MCP 오류')); else p.resolve(msg.result);
    } else if (msg.method && msg.id != null) {      // 서버가 보낸 요청: ping 만 응답
      const reply = msg.method === 'ping'
        ? { jsonrpc: '2.0', id: msg.id, result: {} }
        : { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: '지원하지 않는 요청입니다.' } };
      Promise.resolve(this.send(reply)).catch(() => {});
    }
  }
  failAll(err) { for (const p of this.pending.values()) { clearTimeout(p.t); p.reject(err); } this.pending.clear(); }
}

// ───────────── stdio ─────────────
function connectStdio(cfg, env) {
  const full = { ...process.env, ...env };
  const child = process.platform === 'win32'
    ? spawn([cfg.command, ...cfg.args].join(' '), { shell: true, windowsHide: true, env: full })
    : spawn(cfg.command, cfg.args, { env: full });
  let buf = '', tail = '';
  const conn = { alive: true, onClose: null, setVersion() {}, close: () => cli.kill(child) };
  const rpc = new Rpc((m) => new Promise((res, rej) => child.stdin.write(JSON.stringify(m) + '\n', (e) => (e ? rej(e) : res()))));
  conn.rpc = rpc;
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try { rpc.handle(JSON.parse(line)); } catch { /* JSON 이 아닌 출력은 무시 */ }
    }
  });
  child.stderr.on('data', (d) => { tail = (tail + d).slice(-1500); });
  child.stdin.on('error', () => {});
  child.on('error', (e) => { conn.alive = false; rpc.failAll(e); });
  child.on('close', (code) => {
    conn.alive = false;
    const err = new Error(`서버가 종료되었습니다 (코드 ${code}). ${tail.trim().slice(-300)}`);
    rpc.failAll(err);
    if (conn.onClose) conn.onClose(err.message);
  });
  return conn;
}

// ───────────── 원격 HTTP ─────────────
async function readSse(r, onData) {
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const ev = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data) { try { onData(JSON.parse(data)); } catch { /* 무시 */ } }
    }
  }
}

function connectHttp(cfg, token) {
  let session = null, version = PROTOCOL;
  // token 은 문자열이거나, 매번 새 값을 돌려주는 함수(구글 로그인: 만료 전에 알아서 갱신)
  const getAuth = async (force) => { const t = typeof token === 'function' ? await token(force) : token; return t ? { authorization: 'Bearer ' + t } : {}; };
  const conn = { alive: true, onClose: null, setVersion: (v) => { version = v; } };
  const rpc = new Rpc(async (m) => {
    const post = async (force) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(await getAuth(force)) };
      if (session) headers['mcp-session-id'] = session;
      if (m.method !== 'initialize') headers['mcp-protocol-version'] = version;
      return fetch(cfg.url, { method: 'POST', headers, body: JSON.stringify(m), signal: AbortSignal.timeout(130000) });
    };
    let r = await post(false);
    if (r.status === 401 && typeof token === 'function') r = await post(true);     // 토큰이 막 만료됐으면 새로 받아 한 번 더
    const sid = r.headers.get('mcp-session-id');
    if (sid) session = sid;
    if (r.status === 202) return;
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
    if ((r.headers.get('content-type') || '').includes('text/event-stream')) await readSse(r, (d) => rpc.handle(d));
    else rpc.handle(await r.json());
  });
  conn.rpc = rpc;
  conn.close = () => {
    if (session) getAuth(false).then((auth) => fetch(cfg.url, { method: 'DELETE', headers: { 'mcp-session-id': session, ...auth } })).catch(() => {});
  };
  return conn;
}

// ───────────── 서버 목록 / 연결 관리 ─────────────
const cfgs = () => settings.get().mcpServers;
const find = (id) => cfgs().find((s) => s.id === id);
const sec = (s) => { try { return JSON.parse(settings.getSecret('mcp:' + s.id) || '{}'); } catch { return {}; } };

function disconnect(id) {
  const st = live.get(id);
  if (st && st.conn) { try { st.conn.close(); } catch { /* 이미 종료 */ } }
  live.delete(id);
}

async function listTools(conn) {
  let cursor, all = [];
  for (let i = 0; i < 5; i++) {
    const r = await conn.rpc.request('tools/list', cursor ? { cursor } : {}, 30000);
    all.push(...(r.tools || []));
    cursor = r.nextCursor;
    if (!cursor) break;
  }
  return all;
}

// 도구 목록은 가볍게 줄여서 저장해 두었다가, 다음 실행 때는 서버를 띄우지 않고 바로 보여 줌(실제로 쓸 때만 연결)
function slimTool(t) {
  let schema = t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} };
  if (JSON.stringify(schema).length > 4000) schema = { type: 'object', properties: Object.fromEntries(Object.keys(schema.properties || {}).slice(0, 20).map((k) => [k, {}])) };
  return { name: t.name, description: String(t.description || '').slice(0, 300), inputSchema: schema, annotations: t.annotations || {} };
}
const connecting = new Map();
const IDLE_MS = 10 * 60 * 1000;
const ensure = (id) => {                         // 대기 중인 서버를 필요할 때 연결 (동시에 여러 번 불러도 한 번만)
  const st = live.get(id);
  if (st && st.status === 'on' && st.conn && st.conn.alive) return Promise.resolve();
  if (!connecting.has(id)) connecting.set(id, connect(id).finally(() => connecting.delete(id)));
  return connecting.get(id);
};

async function connect(id) {
  const s = find(id);
  if (!s) return;
  const prev = live.get(id);
  const keep = prev && prev.tools && prev.tools.length ? prev.tools : (s.cache || []);
  disconnect(id);
  const st = { status: 'connecting', error: '', tools: keep, conn: null, last: Date.now() };
  live.set(id, st);
  try {
    const secret = sec(s);
    const token = s.google ? (force) => google.getAccessToken(force) : secret.token;
    const conn = s.kind === 'http' ? connectHttp(s, token) : connectStdio(s, secret.env || {});
    st.conn = conn;
    conn.onClose = (msg) => { if (live.get(id) === st && st.status === 'on') { st.status = s.cache && s.cache.length ? 'idle' : 'error'; st.error = s.cache && s.cache.length ? '' : msg; st.conn = null; } };
    const init = await conn.rpc.request('initialize', {
      protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'claude-pet', version: '1.0.0' },
    }, 90000);          // npx 가 처음 내려받을 때 오래 걸릴 수 있음
    if (init && init.protocolVersion) conn.setVersion(init.protocolVersion);
    await conn.rpc.notify('notifications/initialized');
    st.tools = await listTools(conn);
    s.cache = st.tools.map(slimTool); settings.save();
    st.status = 'on'; st.last = Date.now();
  } catch (e) {
    st.status = 'error';
    st.error = errors.oneLine(e).slice(0, 400);
    try { st.conn && st.conn.close(); } catch { /* 무시 */ }
    st.conn = null;
  }
}

function servers() {
  const on = settings.get().mcpOn;
  return cfgs().map((s) => {
    const st = live.get(s.id) || {};
    const active = on && s.enabled;
    return {
      id: s.id, name: s.name, kind: s.kind, enabled: !!s.enabled,
      status: active ? (st.status || (s.cache && s.cache.length ? 'idle' : 'connecting')) : 'off',
      google: !!s.google,
      error: active ? st.error || '' : '',
      tools: ((st.tools && st.tools.length ? st.tools : s.cache) || []).map((t) => ({ name: t.name, readOnly: !!(t.annotations && t.annotations.readOnlyHint), destructive: !!(t.annotations && t.annotations.destructiveHint) })),
      summary: s.kind === 'http' ? s.url : [s.command, ...s.args].join(' '),
    };
  });
}

// 시작할 때: 켜 둔 서버를 모두 연결
// 시작할 때: 도구 목록이 저장된 서버는 띄우지 않고 '대기'로 두고(필요할 때 연결), 목록이 없는 서버만 하나씩 천천히 연결
function init() {
  dedupe();
  if (settings.get().mcpOn) {
    const need = [];
    for (const s of cfgs().filter((x) => x.enabled)) {
      if (s.cache && s.cache.length) live.set(s.id, { status: 'idle', error: '', tools: s.cache, conn: null, last: 0 });
      else need.push(s.id);
    }
    need.forEach((id, i) => setTimeout(() => { if (settings.get().mcpOn && find(id) && (!live.get(id) || live.get(id).status !== 'on')) ensure(id).then(() => hooks.changed && hooks.changed()); }, 1500 + i * 2500));
  }
  if (!sweeper) sweeper = setInterval(() => {            // 오래 안 쓴 서버 프로그램은 꺼서 메모리·CPU 절약 (도구 목록은 유지)
    for (const [id, st] of live) {
      const s = find(id);
      if (s && s.kind === 'stdio' && st.status === 'on' && st.conn && Date.now() - st.last > IDLE_MS) { disconnect(id); live.set(id, { status: 'idle', error: '', tools: s.cache || st.tools, conn: null, last: 0 }); }
    }
  }, 60000);
}
let sweeper = null;
function shutdown() { if (sweeper) clearInterval(sweeper); for (const id of [...live.keys()]) disconnect(id); }


// ───────────── 프로그램 하나당 연결 하나 ─────────────
function programKey(s) {
  if (s.kind === 'http') { try { return 'host:' + new URL(s.url).hostname.toLowerCase(); } catch { return 'url:' + s.url; } }
  const pkg = (s.args || []).filter((a) => !String(a).startsWith('-')).pop() || s.command;
  return 'pkg:' + String(pkg).replace(/(?!^)@[\w.-]+$/, '').toLowerCase();
}
function dropServer(s) {
  disconnect(s.id);
  settings.putSecret('mcp:' + s.id, '');
  settings.get().mcpServers = cfgs().filter((x) => x.id !== s.id);
}
// 같은 프로그램이 여러 개면 하나만 남김 (구글 로그인 연결 > 켜져 있는 것 > 먼저 등록한 것)
function dedupe() {
  const best = new Map();
  const rank = (s) => (s.google ? 2 : 0) + (s.enabled ? 1 : 0);
  for (const s of cfgs()) { const k = programKey(s), b = best.get(k); if (!b || rank(s) > rank(b)) best.set(k, s); }
  const drop = cfgs().filter((s) => best.get(programKey(s)) !== s);
  drop.forEach(dropServer);
  if (drop.length) settings.save();
  return drop.map((s) => s.name);
}
// 구글 계정으로 로그인한 서비스 목록에 맞춰 연결을 만들고/지움 (키를 따로 넣을 필요 없음)
async function syncGoogle(list) {
  const want = new Map(list.map((x) => [x.key, x]));
  for (const s of cfgs().filter((x) => x.google && !want.has(x.gkey))) dropServer(s);
  for (const x of want.values()) {
    const id = 'google-' + x.key;
    for (const o of cfgs().filter((c) => c.id !== id && programKey(c) === 'host:' + new URL(x.url).hostname)) dropServer(o);   // 같은 서비스의 다른 연결 정리
    let s = find(id);
    if (!s) { s = { id, name: x.name, short: x.key, kind: 'http', url: x.url, enabled: true, google: true, gkey: x.key }; cfgs().push(s); }
    else { s.url = x.url; s.name = x.name; s.enabled = true; }
  }
  dedupe();
  settings.get().mcpOn = true; settings.save();
  await Promise.all([...want.values()].map((x) => connect('google-' + x.key)));
}

// ───────────── 추가 / 켜기·끄기 / 삭제 ─────────────
const WIN_UNSAFE = /[\s&|<>^"'`$;()%!*?\[\]{}\\]/;
function buildCfg(spec) {
  const env = {};
  for (const e of spec.env || []) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(e.name || ''))) throw new Error('환경변수 이름이 올바르지 않습니다.');
    const v = String(e.value || '');
    if (!v) { if (e.required) throw new Error(`필수 값이 비어 있습니다: ${e.name}`); continue; }
    if (/[\r\n]/.test(v) || v.length > 1000) throw new Error(`${e.name} 값이 올바르지 않습니다.`);
    env[e.name] = v;
  }
  let cfg;
  if (spec.manual) {
    const text = String(spec.manual).trim();
    if (/^https?:\/\//i.test(text)) cfg = { kind: 'http', url: text };
    else {
      const t = text.split(/\s+/);
      if (!t[0] || t.some((x) => WIN_UNSAFE.test(x))) throw new Error('명령에 사용할 수 없는 문자가 있습니다. (공백으로 나눈 단순한 명령만 가능합니다)');
      cfg = { kind: 'stdio', command: t[0], args: t.slice(1) };
    }
  } else {
    const o = spec.option || {};
    if (o.kind === 'npm') {
      if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.-]+)?$/i.test(String(o.identifier || ''))) throw new Error('패키지 이름이 올바르지 않습니다.');
      cfg = { kind: 'stdio', command: 'npx', args: ['-y', o.identifier] };
    } else if (o.kind === 'pypi') {
      if (!/^[A-Za-z0-9][\w.-]*$/.test(String(o.identifier || ''))) throw new Error('패키지 이름이 올바르지 않습니다.');
      cfg = { kind: 'stdio', command: 'uvx', args: [o.identifier] };
    } else if (o.kind === 'remote') cfg = { kind: 'http', url: String(o.url || '') };
    else throw new Error('지원하지 않는 방식입니다.');
  }
  if (cfg.kind === 'http') {
    if (!/^https?:\/\/[^\s"'`<>\\]+$/i.test(cfg.url)) throw new Error('주소 형식이 올바르지 않습니다.');
    if (/^http:\/\//i.test(cfg.url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(cfg.url)) throw new Error('http 주소는 내 컴퓨터(localhost)만 가능하며, 그 외에는 https 여야 합니다.');
  }
  const fallback = cfg.kind === 'http' ? (() => { try { return new URL(cfg.url).hostname.split('.').slice(-2, -1)[0] || 'remote'; } catch { return 'remote'; } })() : (cfg.args.filter((a) => !a.startsWith('-')).pop() || cfg.command);
  const name = String(spec.name || '').trim().slice(0, 40) || fallback;
  return { ...cfg, name, token: String(spec.token || '').trim(), env };
}

function preview(spec) {
  try {
    const c = buildCfg(spec);
    return { ok: true, text: c.kind === 'http' ? `연결 주소: ${c.url}` : `실행 명령: ${[c.command, ...c.args].join(' ')}` };
  } catch (e) { return { ok: false, error: e.message }; }
}

async function add(spec) {
  try {
    const c = buildCfg(spec);
    let short = shortName(spec.short || c.name), n = 2;
    const base = short;
    while (cfgs().some((s) => s.short === short)) short = `${base}-${n++}`;
    const s = {
      id: crypto.randomUUID(), name: c.name, short, kind: c.kind, enabled: true,
      ...(c.kind === 'http' ? { url: c.url } : { command: c.command, args: c.args }),
    };
    const replaced = cfgs().filter((o) => programKey(o) === programKey(s));
    replaced.forEach(dropServer);                   // 같은 프로그램이 이미 있으면 새 것으로 교체 (하나만 유지)
    const put = settings.putSecret('mcp:' + s.id, JSON.stringify({ env: c.env, token: c.token }));
    cfgs().push(s);
    settings.get().mcpOn = true;
    settings.save();
    await connect(s.id);
    const me = servers().find((x) => x.id === s.id);
    return { ok: true, server: me, replaced: replaced.map((o) => o.name), secretsPersisted: put.persisted || (!Object.keys(c.env).length && !c.token) };
  } catch (e) { return { ok: false, error: e.message }; }
}

async function setEnabled(id, on) {
  const s = find(id);
  if (!s) return;
  s.enabled = !!on; settings.save();
  if (on && settings.get().mcpOn) await connect(id); else disconnect(id);
}
async function setMaster(on) {
  settings.get().mcpOn = !!on; settings.save();
  if (on) {
    for (const s of cfgs().filter((x) => x.enabled)) {
      if (s.cache && s.cache.length) live.set(s.id, { status: 'idle', error: '', tools: s.cache, conn: null, last: 0 });
      else ensure(s.id).then(() => hooks.changed && hooks.changed());
    }
  } else for (const s of cfgs()) disconnect(s.id);
}
function remove(id) {
  disconnect(id);
  settings.putSecret('mcp:' + id, '');
  settings.get().mcpServers = cfgs().filter((s) => s.id !== id);
  settings.save();
}

// ───────────── 대화에서 도구 쓰기 ─────────────
const safe = (x) => {
  let n = String(x).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
  if (!/^[A-Za-z_]/.test(n)) n = '_' + n.slice(0, 63);
  return n;
};
function toolDefs() {
  toolIndex = new Map();
  if (!settings.get().mcpOn) return [];
  const defs = [], used = new Set();
  for (const s of cfgs()) {
    const st = live.get(s.id);
    if (!s.enabled || !st || (st.status !== 'on' && st.status !== 'idle')) continue;
    for (const t of st.tools) {
      let q = safe(`${s.short}__${t.name}`);
      while (used.has(q)) q = safe(q + '_');
      used.add(q);
      toolIndex.set(q, { s, st, tool: t });
      defs.push({
        name: q, server: s.name, tool: t.name, annotations: t.annotations || {},
        description: `[${s.name}] ${t.description || t.name}`.slice(0, 900),
        schema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} },
      });
    }
  }
  return defs;
}

async function call(q, args) {
  const e = toolIndex.get(q);
  if (!e) return { isError: true, text: '알 수 없는 도구입니다.' };
  const mode = settings.get().mcpConfirm;
  const ann = e.tool.annotations || {};
  const need = ann.destructiveHint === true || mode === 'all' || (mode !== 'never' && ann.readOnlyHint !== true);
  if (need && hooks.confirm) {
    const ok = await hooks.confirm(e.s.name, e.tool.name, args || {}, ann);
    if (!ok) { hooks.log(`${e.s.name} · ${e.tool.name} 실행을 거부했습니다`); return { isError: true, text: '사용자가 도구 실행을 거부했습니다.' }; }
  }
  hooks.log(`${e.s.name} · ${e.tool.name} 실행 중`);
  try {
    let st = live.get(e.s.id);
    if (!st || st.status !== 'on' || !st.conn || !st.conn.alive) {      // 대기 중이던 서버는 지금 연결
      hooks.log(`${e.s.name} 연결 중…`);
      await ensure(e.s.id);
      st = live.get(e.s.id);
      if (!st || st.status !== 'on') return { isError: true, text: 'MCP 서버에 연결하지 못했습니다. ' + ((st && st.error) || '') };
    }
    st.last = Date.now();
    const r = await st.conn.rpc.request('tools/call', { name: e.tool.name, arguments: args || {} }, 120000);
    let text = (r.content || []).map((c) => (c.type === 'text' ? c.text : `[${c.type}]`)).join('\n');
    if (!text && r.structuredContent) text = JSON.stringify(r.structuredContent);
    return { isError: !!r.isError, text: (text || '(결과 없음)').slice(0, 6000) };
  } catch (err) { return { isError: true, text: '도구 실행 오류: ' + err.message }; }
}

// 백그라운드 알림용: 읽기 전용 도구만(이름 규칙으로 고름) 확인 창 없이 호출. 삭제 표시 도구·쓰기 도구는 부르지 않음
async function callReadOnly(id, nameRe, buildArgs) {
  const s = find(id);
  if (!s || !s.enabled || !settings.get().mcpOn) throw new Error('해당 MCP 연결이 없거나 꺼져 있습니다. 설정 > MCP·구글에서 Google 로그인을 하십시오.');
  await ensure(id);
  const st = live.get(id);
  if (!st || st.status !== 'on' || !st.conn) throw new Error('MCP 서버에 연결하지 못했습니다. ' + ((st && st.error) || ''));
  const tool = (st.tools || []).find((t) => nameRe.test(t.name) && !(t.annotations && (t.annotations.destructiveHint === true || t.annotations.readOnlyHint === false)));
  if (!tool) throw new Error('읽기 전용 조회 도구를 찾지 못했습니다.');
  st.last = Date.now();
  const r = await st.conn.rpc.request('tools/call', { name: tool.name, arguments: buildArgs(tool.inputSchema || {}) }, 60000);
  if (r.isError) throw new Error(((r.content || []).map((c) => c.text || '').join(' ') || 'MCP 도구 오류').slice(0, 200));
  let text = (r.content || []).map((c) => (c.type === 'text' ? c.text : '')).join('\n');
  if (!text && r.structuredContent) text = JSON.stringify(r.structuredContent);
  return text;
}

module.exports = { setHooks, init, shutdown, servers, preview, add, setEnabled, setMaster, remove, toolDefs, call, connect, syncGoogle, dedupe, callReadOnly };
