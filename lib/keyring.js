// API 키 보관함: 여러 개를 등록해 두고, 한도가 끝나거나 키가 거부되면 다음 키로 넘어갑니다.
// 키 자체는 암호화 금고에만 저장하고, 목록에는 이름과 끝 4자리만 둡니다.
const crypto = require('crypto');
const settings = require('./settings');

// 지원하는 서비스. oa:true 는 OpenAI 호환 방식(주소만 다름)이라 같은 코드로 연결합니다.
const PROVIDERS = {
  claude:     { label: 'Claude' },
  gemini:     { label: 'Gemini' },
  groq:       { label: 'Groq', oa: true, url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', prefix: /^gsk_/ },
  openrouter: { label: 'OpenRouter', oa: true, url: 'https://openrouter.ai/api/v1', model: 'openrouter/auto', prefix: /^sk-or-/ },
  openai:     { label: 'OpenAI', oa: true, url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', prefix: /^sk-(proj|svcacct)-/ },
  deepseek:   { label: 'DeepSeek', oa: true, url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  mistral:    { label: 'Mistral', oa: true, url: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' },
  xai:        { label: 'xAI (Grok)', oa: true, url: 'https://api.x.ai/v1', model: 'grok-3-mini', prefix: /^xai-/ },
  cerebras:   { label: 'Cerebras', oa: true, url: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b', prefix: /^csk-/ },
  together:   { label: 'Together', oa: true, url: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  custom:     { label: '직접 입력(OpenAI 호환)', oa: true, url: '', model: '' },
};
const LIST = Object.fromEntries(Object.keys(PROVIDERS).map((p) => [p, p + 'Keys']));
const LABEL = Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, v.label]));
const MAX_PER_PROVIDER = 20;
const state = new Map();           // 키 id → { until, invalid, why }  (메모리에만: 껐다 켜면 다시 시도)
let onChange = () => {};
const setOnChange = (fn) => { onChange = fn; };

const entries = (p) => settings.get()[LIST[p]] || (settings.get()[LIST[p]] = []);
const secretOf = (id) => settings.getSecret('key:' + id);

// 예전 버전의 단일 키를 목록으로 옮김
function migrate() {
  for (const [old, p] of [['apiKey', 'claude'], ['geminiKey', 'gemini']]) {
    const v = settings.getSecret(old);
    if (v && !entries(p).length) { add(p, '기존 키', v); }
    if (v) settings.putSecret(old, '');
  }
}

function detect(key) {
  if (/^sk-ant-/.test(key)) return 'claude';
  if (/^AIza/.test(key)) return 'gemini';
  if (/^AQ\./.test(key)) return 'gemini';      // AI Studio 새 형식(인증 키)
  for (const [id, v] of Object.entries(PROVIDERS)) if (v.prefix && v.prefix.test(key)) return id;
  if (/^sk-/.test(key)) return 'openai';       // 그 밖의 sk- 키: 기본은 OpenAI (DeepSeek 등은 종류를 직접 고르십시오)
  return null;
}
const mask = (k) => (k.length > 8 ? k.slice(0, 4) + '…' + k.slice(-4) : '…');

function add(provider, label, value) {
  const list = entries(provider);
  if (list.length >= MAX_PER_PROVIDER) return { ok: false, why: `${LABEL[provider]} 키는 ${MAX_PER_PROVIDER}개까지 등록할 수 있습니다.` };
  if (list.some((e) => secretOf(e.id) === value)) return { ok: false, why: '이미 등록된 키입니다.' };
  const id = crypto.randomUUID();
  const r = settings.putSecret('key:' + id, value);
  list.push({ id, label: label || `${LABEL[provider]} 키 ${list.length + 1}`, last4: value.slice(-4) });
  settings.save(); onChange();
  return { ok: true, id, persisted: r.persisted };
}

// 여러 줄 붙여넣기: 한 줄에 키 하나, "이름: 키" 형식도 가능. 앞 글자(sk-ant-, AIza)로 종류를 자동 판별
function addBulk(text, hint) {
  const added = [], skipped = [];
  let notPersisted = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/["'`“”‘’]/g, '').replace(/,$/, '').trim();   // 복사할 때 딸려온 따옴표 제거
    if (!line) continue;
    const m = /^(?:(.{1,40}?)\s*[:=]\s*)?([A-Za-z0-9_\-.]{20,})$/.exec(line);
    if (!m) { skipped.push({ shown: line.slice(0, 12) + '…', why: '형식을 알 수 없습니다 (키 한 줄, 또는 "이름: 키")' }); continue; }
    const provider = detect(m[2]) || hint;
    if (!provider) { skipped.push({ shown: mask(m[2]), why: '어느 서비스 키인지 알 수 없습니다. 위의 "종류"에서 서비스를 직접 고르십시오' }); continue; }
    const r = add(provider, (m[1] || '').trim(), m[2]);
    if (r.ok) { added.push({ provider, label: LABEL[provider] }); if (!r.persisted) notPersisted = true; }
    else skipped.push({ shown: mask(m[2]), why: r.why });
  }
  return { added, skipped, notPersisted };
}

function remove(id) {
  for (const p of Object.keys(LIST)) settings.get()[LIST[p]] = entries(p).filter((e) => e.id !== id);
  settings.putSecret('key:' + id, ''); state.delete(id);
  settings.save(); onChange();
}
function move(id, dir) {
  for (const p of Object.keys(LIST)) {
    const l = entries(p), i = l.findIndex((e) => e.id === id);
    if (i < 0) continue;
    const j = i + (dir < 0 ? -1 : 1);
    if (j >= 0 && j < l.length) { [l[i], l[j]] = [l[j], l[i]]; settings.save(); onChange(); }
  }
}
function rename(id, label) {
  for (const p of Object.keys(LIST)) for (const e of entries(p)) if (e.id === id) { e.label = String(label).slice(0, 40) || e.label; settings.save(); onChange(); }
}
function clearState(id) { if (id) state.delete(id); else state.clear(); onChange(); }

// 한도 소진(잠시 쉬게 함) / 키 오류(수정 전까지 제외)
function mark(id, kind, ms, why) {
  state.set(id, kind === 'invalid' ? { invalid: true, why } : { until: Date.now() + ms, why });
  onChange();
}
function stateOf(id) {
  const s = state.get(id);
  if (!s) return { state: 'ready' };
  if (s.invalid) return { state: 'invalid', why: s.why };
  if (s.until > Date.now()) return { state: 'cooldown', until: s.until, why: s.why };
  state.delete(id);
  return { state: 'ready' };
}

// 지금 쓸 수 있는 키 (등록 순서대로)
function available(p) {
  return entries(p).map((e) => ({ ...e, secret: secretOf(e.id) })).filter((e) => e.secret && stateOf(e.id).state === 'ready');
}
const count = (p) => entries(p).filter((e) => secretOf(e.id)).length;      // 값이 남아 있는 키 수
// 모두 쉬는 중일 때 가장 빨리 돌아오는 시각
function nextReady(p) {
  const t = entries(p).map((e) => stateOf(e.id)).filter((s) => s.state === 'cooldown').map((s) => s.until);
  return t.length ? Math.min(...t) : 0;
}

function view() {
  const out = {};
  for (const p of Object.keys(LIST)) {
    let usedFirst = false;
    if (!entries(p).length) { out[p] = []; continue; }
    out[p] = entries(p).map((e) => {
      const has = !!secretOf(e.id), st = has ? stateOf(e.id) : { state: 'missing' };
      const active = st.state === 'ready' && !usedFirst;
      if (active) usedFirst = true;
      return { id: e.id, label: e.label, last4: e.last4, state: st.state, until: st.until || 0, why: st.why || '', active };
    });
  }
  out._labels = LABEL;
  return out;
}
const providers = () => Object.entries(PROVIDERS).map(([id, v]) => ({ id, label: v.label, oa: !!v.oa, model: v.model || '', url: v.url || '', count: count(id) }));

module.exports = { PROVIDERS, providers, setOnChange, migrate, add, addBulk, remove, move, rename, clearState, mark, available, count, nextReady, view, detect };
