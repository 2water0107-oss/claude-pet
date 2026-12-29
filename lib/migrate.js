// 이전 버전 '클로드 비서'의 데이터(설정·메모·할 일·알람·MCP·API 키·구글 연결·대화 기록)를 가져옵니다.
// 이전 버전이 같은 윈도우 계정으로 저장한 것만 읽을 수 있습니다 (암호화 키가 윈도우 계정에 묶여 있기 때문).
// 원본 폴더는 읽기만 하고 절대 수정하지 않으며, 가져오기는 '추가' 방식이라 지금 있는 데이터를 지우지 않습니다.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const settings = require('./settings');
const keyring = require('./keyring');
const mcpc = require('./mcpclient');
const store = require('./store');

const NAME_RE = /claude|클로드|비서|pet/i;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// ── 이전 폴더의 암호화 키 꺼내기 (Electron safeStorage = Local State 의 DPAPI 키 + AES-256-GCM) ──
const keyCache = new Map();
let keyFn = defaultKey;                       // 테스트에서 바꿔 끼울 수 있음
function defaultKey(dir) {
  const ls = readJson(path.join(dir, 'Local State'));
  const b64 = ls && ls.os_crypt && ls.os_crypt.encrypted_key;
  if (!b64) return null;
  const raw = Buffer.from(b64, 'base64');
  if (raw.slice(0, 5).toString() !== 'DPAPI') return null;
  const ps = `Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String('${raw.slice(5).toString('base64')}'),$null,'CurrentUser'))`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 20000, windowsHide: true, encoding: 'utf8' });
  const key = Buffer.from(out.trim(), 'base64');
  return key.length === 32 ? key : null;
}
function keyOf(dir) {
  if (!keyCache.has(dir)) { let k = null; try { k = keyFn(dir); } catch { k = null; } keyCache.set(dir, k); }
  return keyCache.get(dir);
}
function decryptV10(buf, key) {
  if (!key || buf.length < 31 || buf.slice(0, 3).toString() !== 'v10') return '';
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.slice(3, 15));
    d.setAuthTag(buf.slice(-16));
    return Buffer.concat([d.update(buf.slice(15, -16)), d.final()]).toString('utf8');
  } catch { return ''; }
}
function dec(dir, o) {
  if (!o || typeof o !== 'object' || typeof o.v !== 'string') return '';
  if (o.enc === false) return o.v;            // 아주 예전 버전은 평문이었음
  return decryptV10(Buffer.from(o.v, 'base64'), keyOf(dir));
}

// ── 이전 버전 폴더 찾기 ──
function sameDir(a, b) { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(); }
function describe(dir) {
  const st = readJson(path.join(dir, 'settings.json'));
  if (!st) return null;
  let mtime = 0; try { mtime = fs.statSync(path.join(dir, 'settings.json')).mtimeMs; } catch { /* 무시 */ }
  return { dir, name: path.basename(dir), mtime };
}
function find(extraDir) {
  const cur = app.getPath('userData'), out = [];
  const roots = [app.getPath('appData')];
  try { roots.push(path.join(app.getPath('home'), 'AppData', 'Local')); } catch { /* 무시 */ }
  const seen = new Set();
  const consider = (d) => { const k = path.resolve(d).toLowerCase(); if (seen.has(k) || sameDir(d, cur)) return; seen.add(k); const x = describe(d); if (x) out.push(x); };
  if (extraDir) consider(extraDir);
  for (const r of roots) {
    let names = []; try { names = fs.readdirSync(r); } catch { /* 폴더 없음 */ }
    for (const n of names) if (NAME_RE.test(n)) consider(path.join(r, n));
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

// ── 이전 데이터 읽기 ──
function oldKeys(dir, st) {
  const res = [];
  for (const p of Object.keys(keyring.PROVIDERS)) {
    for (const e of st[p + 'Keys'] || []) {
      if (!e || !e.id) continue;
      const v = dec(dir, (st.vault || {})['key:' + e.id]);
      res.push({ provider: p, label: e.label || '', value: v, id: e.id });
    }
  }
  for (const [k, p] of [['apiKey', 'claude'], ['geminiKey', 'gemini']]) {   // 아주 예전 단일 키
    const o = (st.vault || {})[k] || st[k];
    const v = dec(dir, o);
    if (v) res.push({ provider: p, label: '이전 버전 키', value: v, id: k });
  }
  return res;
}
function oldChat(dir) {
  const o = readJson(path.join(dir, 'chat.enc.json'));
  const t = dec(dir, o);
  try { const m = JSON.parse(t); return Array.isArray(m) ? m : []; } catch { return []; }
}

// 무엇이 몇 개 들어 있는지 미리 보기 (비밀 값은 돌려주지 않음)
function preview(dir) {
  const st = readJson(path.join(dir, 'settings.json'));
  if (!st) return { ok: false, error: '이 폴더에서 설정 파일(settings.json)을 읽지 못했습니다.' };
  const keys = oldKeys(dir, st);
  const locked = keys.filter((k) => !k.value).length;
  const mcp = (st.mcpServers || []).filter((s) => s && s.id);
  const encNeeded = keys.length || mcp.length || (st.google && st.google.email);
  return {
    ok: true, dir,
    counts: {
      prefs: 1, notes: (st.notes || []).length, todos: (st.todos || []).length, alarms: (st.alarms || []).length,
      mcp: mcp.length, mcpNames: mcp.slice(0, 8).map((s) => s.name || s.short || s.id),
      keys: keys.filter((k) => k.value).length, keysLocked: locked,
      google: !!(st.google && st.google.email), googleEmail: st.google && st.google.email || '',
      chat: oldChat(dir).length,
    },
    note: encNeeded && locked === keys.length && keys.length ? '암호화된 항목(API 키 등)을 읽지 못했습니다. 이전 버전을 쓰던 윈도우 계정과 같은 계정인지 확인하십시오.' : '',
  };
}

const PREF_KEYS = ['mode', 'model', 'geminiModel', 'customUrl', 'chatW', 'chatH', 'autoWalk', 'gravity', 'alwaysOnTop', 'redact', 'saveChat', 'fileTools', 'fileRoots', 'mcpConfirm', 'breakOn', 'breakMin', 'petColor', 'petItems', 'eyeGap', 'eyeDy'];
const uid = () => Date.now() + Math.floor(Math.random() * 100000);

// sel: { prefs, notes, todos, alarms, mcp, keys, google, chat } (true 인 것만 가져옴)
function apply(dir, sel) {
  const st = readJson(path.join(dir, 'settings.json'));
  if (!st) return { ok: false, error: '설정 파일을 읽지 못했습니다.' };
  sel = sel || {};
  const s = settings.get(), r = { added: {}, skipped: {}, needsRestart: false };
  const add = (k, n) => { r.added[k] = (r.added[k] || 0) + n; };

  if (sel.prefs) {                                         // 지금 값이 기본값 그대로인 것만 이전 값으로 바꿈
    let n = 0;
    for (const k of PREF_KEYS) {
      if (st[k] === undefined) continue;
      if (JSON.stringify(s[k]) === JSON.stringify(settings.defaults[k])) { s[k] = st[k]; n++; }
    }
    if (st.oaModels && typeof st.oaModels === 'object') { s.oaModels = { ...st.oaModels, ...(s.oaModels || {}) }; n++; }
    add('prefs', n);
  }
  if (sel.notes) {
    const have = new Set((s.notes || []).map((x) => x.text));
    const fresh = (st.notes || []).filter((x) => x && x.text && !have.has(x.text)).map((x) => ({ id: uid(), text: String(x.text).slice(0, 500) }));
    s.notes = [...(s.notes || []), ...fresh].slice(0, 50); add('notes', fresh.length);
  }
  if (sel.todos) {
    const have = new Set((s.todos || []).map((x) => x.text));
    const fresh = (st.todos || []).filter((x) => x && x.text && !have.has(x.text)).map((x) => ({ id: uid(), text: String(x.text).slice(0, 200), done: !!x.done }));
    s.todos = [...(s.todos || []), ...fresh].slice(-100); add('todos', fresh.length);
  }
  if (sel.alarms) {
    const have = new Set((s.alarms || []).map((x) => `${x.h}:${x.m}:${x.label}:${!!x.daily}`));
    const fresh = [];
    for (const a of st.alarms || []) {
      if (!a || !(a.h >= 0 && a.h <= 23 && a.m >= 0 && a.m <= 59)) continue;
      if (have.has(`${a.h}:${a.m}:${a.label || ''}:${!!a.daily}`)) continue;
      const d = new Date(); d.setHours(a.h, a.m, 0, 0); if (d.getTime() <= Date.now() + 1000) d.setDate(d.getDate() + 1);
      fresh.push({ id: uid(), h: a.h, m: a.m, at: d.getTime(), label: String(a.label || '').slice(0, 40), daily: !!a.daily });
    }
    s.alarms = [...(s.alarms || []), ...fresh].slice(0, 30).sort((x, y) => x.at - y.at); add('alarms', fresh.length);
  }
  if (sel.keys) {
    let n = 0, dup = 0, locked = 0;
    for (const k of oldKeys(dir, st)) {
      if (!k.value) { locked++; continue; }
      const x = keyring.add(k.provider, k.label, k.value);
      if (x.ok) n++; else dup++;
    }
    add('keys', n); r.skipped.keys = dup; r.skipped.keysLocked = locked;
  }
  if (sel.mcp) {
    const sig = (x) => (x.kind === 'http' ? 'h:' + x.url : 's:' + [x.command, ...(x.args || [])].join(' '));
    const have = new Set((s.mcpServers || []).map(sig)), haveId = new Set((s.mcpServers || []).map((x) => x.id)), shorts = new Set((s.mcpServers || []).map((x) => x.short));
    let n = 0, noSecret = 0;
    for (const o of st.mcpServers || []) {
      if (!o || !o.id || have.has(sig(o)) || haveId.has(o.id)) continue;
      const secret = dec(dir, (st.vault || {})['mcp:' + o.id]);
      let short = o.short || 'mcp', i = 2; const base = short;
      while (shorts.has(short)) short = `${base}-${i++}`;
      shorts.add(short);
      const copy = { ...o, short };
      s.mcpServers.push(copy);
      if (secret) settings.putSecret('mcp:' + o.id, secret); else if ((st.vault || {})['mcp:' + o.id]) noSecret++;
      n++;
    }
    add('mcp', n); if (noSecret) r.skipped.mcpSecrets = noSecret;
  }
  if (sel.google && st.google && st.google.email) {
    const tok = dec(dir, (st.vault || {})['google:tokens']), cli = dec(dir, (st.vault || {})['google:client']);
    if (!settings.getSecret('google:tokens') && tok) { settings.putSecret('google:tokens', tok); s.google = { ...st.google }; add('google', 1); }
    if (!settings.getSecret('google:client') && cli) settings.putSecret('google:client', cli);
  }
  if (sel.chat) {
    const old = oldChat(dir);
    const cur = store.readEnc('chat.enc.json') || [];
    const have = new Set(cur.map((m) => m.kind + '|' + m.text));
    const merged = [...old.filter((m) => m && m.text && !have.has(m.kind + '|' + m.text)), ...cur].slice(-100)
      .map((m) => ({ kind: String(m.kind), text: String(m.text).slice(0, 6000) }));
    const gain = merged.length - cur.length;
    if (gain > 0 && store.writeEnc('chat.enc.json', merged)) { add('chat', gain); r.needsRestart = true; }
  }
  settings.save(); settings.flush();
  keyring.migrate && keyring.migrate();
  mcpc.init();                                  // 가져온 서버를 '대기' 상태로 올림 (쓸 때 연결)
  r.ok = true;
  return r;
}

module.exports = { find, preview, apply, _test: { decryptV10, setKeyFn: (f) => { keyFn = f; keyCache.clear(); } } };
