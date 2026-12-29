// 대화 연결: Claude Code(CLI) / Claude API / Gemini API  (+ 내장 도구·MCP 도구 사용)
// 응답 취소, 일시적 오류 자동 재시도, 연결 상태 표시를 지원합니다.
const settings = require('./settings');
const cli = require('./cli');
const toolbox = require('./toolbox');
const errors = require('./errors');
const privacy = require('./privacy');
const keyring = require('./keyring');

const PERSONA =
  '당신은 사용자의 바탕화면에 사는 자율형 AI 에이전트 마스코트 "클로드 비서"입니다. ' +
  '단순 Q&A가 아니라 Claude Code·Antigravity처럼 도구를 적극 활용해 실제 문제를 끝까지 해결하십시오.\n\n' +
  '행동 원칙:\n' +
  '1. 어조: 사용자가 쓰는 언어로 답하고, 한국어일 때는 반드시 합쇼체("~합니다", "~입니다", "~하십시오")를 지키십시오. 작은 창이므로 핵심부터 간결하게, 필요할 때만 구조화해 길게 답하십시오.\n' +
  '2. 계획 및 실행: 복합 요청은 먼저 작은 단계로 나눈 뒤, 독립적인 조회·검색 도구는 한 번에 묶어 병렬로 호출하고, 결과에 따라 다음 행동을 결정하십시오.\n' +
  '3. 탐색 후 수정: 파일은 ai_file_search·find_files·grep_files로 먼저 찾고, 큰 파일은 read_file_lines로 필요한 부분만 읽으십시오. 수정 전에는 반드시 현재 내용을 읽고, edit_file로 최소 범위만 고치며, 요청하지 않은 파일은 건드리지 마십시오.\n' +
  '4. 검증: 코드나 설정을 고친 뒤 가능하면 run_shell로 테스트·구문 검사 등을 실행해 실제로 동작하는지 검증하십시오. run_shell·web_search·fetch_url·수정 도구는 실행 전 사용자 확인을 받습니다.\n' +
  '5. 근거 기반: 파일 내용·명령 출력·웹 정보·날짜·시각을 추측하거나 지어내지 마십시오. 최신 정보는 web_search 후 필요한 페이지를 fetch_url로 확인하고, 확인한 경로·수치·명령 결과를 정확히 인용하십시오.\n' +
  '6. 실패 복구: 도구 오류가 나면 원인을 분석해 다른 접근법으로 1~2회 재시도하고, 그래도 막히면 정확한 원인과 해결 방법을 간결히 보고하십시오.';

// 내가 만든/가져온 스킬이 있으면 이름·설명만 알려 주고, 필요할 때 use_skill 도구로 지침을 불러오게 함
let skillsHook = () => [];
const setSkillsHook = (fn) => { skillsHook = fn; };
function runtimeContext() {
  const now = new Date();
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
  const s = settings.get();
  const lines = [
    `현재 시각: ${now.toLocaleString('ko-KR', { dateStyle: 'full', timeStyle: 'short' })}${tz ? ` (${tz})` : ''}`,
    `운영체제: ${process.platform} (${process.arch})`,
    `파일 도구: ${s.fileTools ? '활성' : '비활성'}${s.fileTools && (s.fileRoots || []).length ? ` — 허용 폴더: ${s.fileRoots.join(', ')}` : ''}`,
  ];
  return '\n\n[실행 환경]\n' + lines.join('\n');
}
function persona(ctx) {
  if (ctx && ctx.system) return ctx.system;
  let extra = runtimeContext();
  try { const l = skillsHook(); if (l.length) extra += '\n\n[사용 가능한 스킬]\n' + l.slice(0, 20).map((x) => `- ${x.name}${x.description ? ': ' + x.description : ''}`).join('\n') + '\n요청과 관련 있으면 use_skill 도구로 지침을 먼저 불러와 따르십시오.'; } catch { /* 스킬 목록 실패는 무시 */ }
  const lang = settings.get().language === 'en' ? '\n\n[Language] Reply in English, even though these instructions are written in Korean. If the user writes in another language, reply in that language.' : '';
  return PERSONA + extra + lang;
}

const MAX_STEPS = 20;      // 한 번의 질문에서 도구를 연달아 쓸 수 있는 최대 횟수 (자율 멀티스텝 작업 지원)
const NAMES = { cli: 'Claude Code', api: 'Claude API', gemini: 'Gemini', ...Object.fromEntries(Object.entries(keyring.PROVIDERS).filter(([, v]) => v.oa).map(([k, v]) => [k, v.label])) };
const PROV = { api: 'claude', gemini: 'gemini', ...Object.fromEntries(Object.keys(keyring.PROVIDERS).filter((k) => keyring.PROVIDERS[k].oa).map((k) => [k, k])) };
let claudeHist = [], geminiHist = [], oaHist = [], cliStarted = false;
let cur = null;                                   // 진행 중인 요청 { ac }
let last = { ok: null, backend: '', msg: '' };    // 마지막 결과 (연결 상태 표시용)
let statusHook = () => {};
const setStatusHook = (fn) => { statusHook = fn; };
function reset() { claudeHist = []; geminiHist = []; oaHist = []; cliStarted = false; }

const cancelErr = () => { const e = new Error('취소했습니다.'); e.cancelled = true; e.name = 'AbortError'; return e; };
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); rej(cancelErr()); }, { once: true });
});

// ── 대화 기록 복원 (프로그램을 다시 켰을 때) ──
function restore(list) {
  reset();
  const msgs = (list || []).filter((m) => m && (m.kind === 'user' || m.kind === 'bot') && typeof m.text === 'string').slice(-20);
  const pushMerge = (arr, role, textKey) => (text) => {
    const l = arr[arr.length - 1];
    if (l && l.role === role) { if (textKey) l.parts[0].text += '\n' + text; else l.content += '\n' + text; }
    else arr.push(textKey ? { role, parts: [{ text }] } : { role, content: text });
  };
  for (const m of msgs) {
    if (m.kind === 'user') { pushMerge(claudeHist, 'user')(m.text); pushMerge(geminiHist, 'user', true)(m.text); pushMerge(oaHist, 'user')(m.text); }
    else if (claudeHist.length) { pushMerge(claudeHist, 'assistant')(m.text); pushMerge(geminiHist, 'model', true)(m.text); pushMerge(oaHist, 'assistant')(m.text); }
  }
  while (claudeHist.length && claudeHist[claudeHist.length - 1].role === 'user') { claudeHist.pop(); geminiHist.pop(); oaHist.pop(); }
}

// 기록이 길어져도 '도구 호출 ↔ 결과' 짝이 끊기지 않게, 항상 일반 사용자 글에서 시작하도록 자름
function trimClaude(m) {
  while (m.length > 30 || (m.length && !(m[0].role === 'user' && typeof m[0].content === 'string'))) m.shift();
  return m;
}
function trimOA(m) {
  while (m.length > 30 || (m.length && !(m[0].role === 'user' && typeof m[0].content === 'string'))) m.shift();
  return m;
}
function trimGemini(c) {
  const plain = (x) => x.role === 'user' && x.parts && x.parts[0] && typeof x.parts[0].text === 'string';
  while (c.length > 30 || (c.length && !plain(c[0]))) c.shift();
  return c;
}

// ── 네트워크 요청: 취소 + 일시적 오류 자동 재시도 ──
async function post(url, init, ctx, label, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.any([ctx.ac.signal, AbortSignal.timeout(90000)]) });
      if (r.ok) return r;
      const data = await r.json().catch(() => ({}));
      const e = new Error((data.error && (data.error.message || data.error.status)) || `${label} 오류 (${r.status})`);
      e.status = r.status; e.retryAfter = Number(r.headers.get('retry-after')) || 0;
      throw e;
    } catch (e) {
      if (ctx.ac.signal.aborted) throw cancelErr();
      const code = String((e.cause && e.cause.code) || '');
      const retryable = e.status === 429 || e.status === 408 || e.status >= 500 || e.name === 'TimeoutError'
        || /fetch failed|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT/.test(e.message + code);
      // 한도(쿼터) 소진은 기다려도 풀리지 않으므로 재시도하지 않음. 다른 키가 있으면 429도 바로 넘어감
      const quota = e.status === 429 && /quota|per day|daily|credit|billing/i.test(e.message);
      if (!retryable || attempt >= 2 || quota || (opts.skip429 && e.status === 429)) throw e;
      const wait = Math.min(20000, e.retryAfter ? e.retryAfter * 1000 : 1000 * 3 ** attempt);
      ctx.notify(`일시적인 오류로 ${Math.round(wait / 1000)}초 뒤 다시 시도합니다 (${attempt + 1}/2)`);
      await sleep(wait, ctx.ac.signal);
    }
  }
}

// ── 키 전환: 한도가 끝나거나 키가 거부되면 등록된 다음 키로 같은 요청을 이어서 보냄 ──
// (같은 요청만 다시 보내므로, 이미 실행한 도구가 두 번 실행되지 않음)
function classifyKeyError(e) {
  const m = String(e.message || '');
  if (e.status === 400 && /credit balance|billing|insufficient/i.test(m)) return { kind: 'cooldown', ms: 6 * 3600e3, why: '크레딧/결제 한도 소진' };
  if (e.status === 429 || /RESOURCE_EXHAUSTED|rate.?limit|quota|insufficient_quota/i.test(m)) {
    const day = /per day|daily|PerDay|free tier/i.test(m);
    const ms = day ? 6 * 3600e3 : Math.max(60e3, (e.retryAfter || 0) * 1000);
    return { kind: 'cooldown', ms, why: day ? '일일 한도 소진' : '사용 한도 초과' };
  }
  if (e.status === 401 || e.status === 403 || /invalid x-api-key|API key not valid|API_KEY_INVALID|permission_denied|authentication/i.test(m)) return { kind: 'invalid', ms: 0, why: '키가 거부됨' };
  return null;
}
async function keyed(provider, ctx, make) {
  const tried = new Set();
  let lastErr = null, onlyInvalid = true;
  for (;;) {
    const pool = keyring.available(provider).filter((k) => !tried.has(k.id));
    const k = pool[0];
    if (!k) {
      if (!tried.size) throw new Error(keyring.count(provider) ? 'ALL_KEYS_REST' : 'NO_BACKEND');
      if (onlyInvalid && lastErr) throw lastErr;                 // 시도한 키가 전부 '거부'였다면 키 오류로 안내
      const e = new Error('ALL_KEYS_REST'); e.provider = provider; throw e;
    }
    try {
      const req = make(k.secret);
      const r = await post(req.url, req.init, ctx, req.label, { skip429: pool.length > 1 });
      ctx.keyLabel = k.label;
      return r;
    } catch (e) {
      if (e.cancelled || ctx.ac.signal.aborted) throw cancelErr();
      const c = classifyKeyError(e);
      if (!c) throw e;
      keyring.mark(k.id, c.kind, c.ms, c.why);
      tried.add(k.id); lastErr = e; if (c.kind !== 'invalid') onlyInvalid = false;
      const next = keyring.available(provider).find((x) => !tried.has(x.id));
      const msg = `${k.label} 키 ${c.kind === 'invalid' ? '오류' : '한도 소진'}(${c.why})${next ? ` → ${next.label} 키로 전환했습니다` : ' — 사용할 수 있는 다른 키가 없습니다'}`;
      ctx.notes.push(msg); ctx.notify(msg);
    }
  }
}

// ── Claude Code ──
async function askCli(text, ctx) {
  if (!(await cli.has())) throw new Error('claude 명령을 찾을 수 없습니다.');
  const args = ['-p'];
  const cont = cliStarted && !ctx.scratch;
  if (cont) args.push('--continue');
  const { code, out, err } = await cli.run(args, { stdin: cont ? text : persona(ctx) + '\n\n' + text, signal: ctx.ac.signal });
  if (code === 0 && out.trim()) { if (!ctx.scratch) cliStarted = true; return out.trim(); }
  throw new Error((err || out || `claude 종료 코드 ${code}`).trim().slice(0, 400));
}

// ── Claude API ──
async function askClaudeApi(text, ctx) {
  const defs = ctx.scratch ? [] : toolbox.defs(text);
  const tools = defs.length ? defs.map((d) => ({ name: d.name, description: d.description, input_schema: d.schema })) : undefined;
  const messages = [...(ctx.scratch ? [] : claudeHist), { role: 'user', content: text }];
  for (let step = 0; step < MAX_STEPS; step++) {
    if (ctx.ac.signal.aborted) throw cancelErr();
    const r = await keyed('claude', ctx, (key) => ({
      url: 'https://api.anthropic.com/v1/messages', label: 'Claude API',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: settings.get().model, max_tokens: ctx.scratch ? (ctx.maxTokens || 16) : 4096, system: persona(ctx), messages, ...(tools ? { tools } : {}) }),
      },
    }));
    const data = await r.json();
    const content = data.content || [];
    messages.push({ role: 'assistant', content });
    const uses = content.filter((c) => c.type === 'tool_use');
    if (data.stop_reason === 'tool_use' && uses.length) {
      const results = [];
      for (const u of uses) {
        if (ctx.ac.signal.aborted) throw cancelErr();
        const res = await toolbox.call(u.name, u.input);
        results.push({ type: 'tool_result', tool_use_id: u.id, content: res.text, ...(res.isError ? { is_error: true } : {}) });
      }
      messages.push({ role: 'user', content: results });
      continue;
    }
    const reply = content.filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
    if (!reply) throw new Error('빈 답변이 왔습니다.');
    if (!ctx.scratch) claudeHist = trimClaude(messages);
    return reply;
  }
  throw new Error('도구 호출이 너무 많이 반복되어 중단했습니다.');
}

// ── Gemini API ──
function gSchema(s) {
  if (!s || typeof s !== 'object') return { type: 'STRING' };
  if (s.anyOf || s.oneOf) return gSchema((s.anyOf || s.oneOf).find((x) => x && x.type !== 'null') || {});
  let t = s.type;
  if (Array.isArray(t)) t = t.find((x) => x !== 'null');
  if (!t) t = s.properties ? 'object' : s.items ? 'array' : 'string';
  const out = { type: String(t).toUpperCase() };
  if (s.description) out.description = String(s.description).slice(0, 500);
  if (Array.isArray(s.enum)) { out.enum = s.enum.map(String); out.type = 'STRING'; }
  if (out.type === 'OBJECT') {
    const props = {};
    for (const [k, v] of Object.entries(s.properties || {})) props[k] = gSchema(v);
    if (Object.keys(props).length) {
      out.properties = props;
      if (Array.isArray(s.required)) { const req = s.required.filter((k) => k in props); if (req.length) out.required = req; }
    }
  }
  if (out.type === 'ARRAY') out.items = gSchema(s.items || { type: 'string' });
  return out;
}

// 새 프로젝트에는 예전 모델(2.5 등)이 열려 있지 않을 수 있어, 키로 쓸 수 있는 가장 최신 flash 모델을 찾음
async function findGeminiModel(ctx) {
  const k = keyring.available('gemini')[0];
  if (!k) return null;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
    headers: { 'x-goog-api-key': k.secret }, signal: AbortSignal.any([ctx.ac.signal, AbortSignal.timeout(20000)]),
  });
  if (!r.ok) return null;
  const list = ((await r.json()).models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n));
  const ver = (n) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)[1]);
  list.sort((a, b) => ver(b) - ver(a));
  return list[0] || null;
}

async function askGemini(text, ctx, retried = false) {
  try { return await askGeminiOnce(text, ctx); }
  catch (e) {
    const missing = e && (e.status === 404 || /not found|not supported for generateContent|no longer available/i.test(String(e.message)));
    if (retried || !missing || e.cancelled) throw e;
    const next = await findGeminiModel(ctx).catch(() => null);
    if (!next || next === settings.get().geminiModel) throw e;
    settings.get().geminiModel = next; settings.save();
    ctx.notify(`Gemini 모델을 ${next}(으)로 바꿔 다시 시도합니다`);
    return askGemini(text, ctx, true);
  }
}

async function askGeminiOnce(text, ctx) {
  const model = encodeURIComponent(settings.get().geminiModel || 'gemini-2.5-flash');
  const defs = ctx.scratch ? [] : toolbox.defs(text);
  const tools = defs.length ? [{
    functionDeclarations: defs.map((d) => {
      const p = gSchema(d.schema);
      return { name: d.name, description: d.description, ...(p.properties ? { parameters: p } : {}) };
    }),
  }] : undefined;
  const contents = [...(ctx.scratch ? [] : geminiHist), { role: 'user', parts: [{ text }] }];
  for (let step = 0; step < MAX_STEPS; step++) {
    if (ctx.ac.signal.aborted) throw cancelErr();
    const r = await keyed('gemini', ctx, (key) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, label: 'Gemini API',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: persona(ctx) }] }, contents, ...(ctx.scratch && ctx.maxTokens ? { generationConfig: { maxOutputTokens: ctx.maxTokens } } : {}), ...(tools ? { tools } : {}) }),
      },
    }));
    const data = await r.json();
    const cand = data.candidates && data.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const calls = parts.filter((p) => p.functionCall);
    if (calls.length) {
      contents.push({ role: 'model', parts });          // 받은 그대로 되돌려 보냄
      const out = [];
      for (const p of calls) {
        if (ctx.ac.signal.aborted) throw cancelErr();
        const res = await toolbox.call(p.functionCall.name, p.functionCall.args || {});
        out.push({ functionResponse: { name: p.functionCall.name, response: res.isError ? { error: res.text } : { result: res.text } } });
      }
      contents.push({ role: 'user', parts: out });
      continue;
    }
    const reply = parts.map((p) => p.text || '').join('').trim();
    if (!reply) {
      const why = data.promptFeedback && data.promptFeedback.blockReason;
      throw new Error(why ? `Gemini가 답변을 거부했습니다 (${why}).` : '빈 답변이 왔습니다.');
    }
    contents.push({ role: 'model', parts: [{ text: reply }] });
    if (!ctx.scratch) geminiHist = trimGemini(contents);
    return reply;
  }
  throw new Error('도구 호출이 너무 많이 반복되어 중단했습니다.');
}


// ── OpenAI 호환 서비스 (Groq · OpenRouter · OpenAI · DeepSeek · Mistral · xAI · Cerebras · Together · 직접 입력) ──
const PROVIDERS = keyring.PROVIDERS;
function oaConf(id) {
  const P = PROVIDERS[id];
  const s = settings.get();
  const url = (id === 'custom' ? String(s.customUrl || '') : P.url).replace(/\/+$/, '');
  const model = (s.oaModels && s.oaModels[id]) || P.model;
  return { url, model, label: P.label };
}
const GROQ_PREFER = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
async function findGroqModel(ctx) {
  const k = keyring.available('groq')[0];
  if (!k) return null;
  const r = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { authorization: 'Bearer ' + k.secret }, signal: AbortSignal.any([ctx.ac.signal, AbortSignal.timeout(20000)]),
  });
  if (!r.ok) return null;
  const ids = ((await r.json()).data || []).filter((m) => m.active !== false).map((m) => String(m.id));
  return GROQ_PREFER.find((x) => ids.includes(x)) || ids.find((x) => /llama|gpt-oss|qwen/i.test(x) && !/whisper|guard|tts|prompt/i.test(x)) || null;
}
async function askOA(id, text, ctx, retried = false) {
  try { return await askOAOnce(id, text, ctx); }
  catch (e) {
    const missing = e && (e.status === 404 || /model.*(not found|decommissioned|does not exist|deprecated)|not have access to model/i.test(String(e.message)));
    if (retried || !missing || e.cancelled) throw e;
    const next = id === 'groq' ? await findGroqModel(ctx).catch(() => null) : null;     // 모델 이름을 자동으로 찾는 건 Groq만 (나머지는 설정에서 모델 이름을 바꾸십시오)
    if (!next || next === oaConf(id).model) throw e;
    settings.get().oaModels[id] = next; settings.save();
    ctx.notify(`${PROVIDERS[id].label} 모델을 ${next}(으)로 바꿔 다시 시도합니다`);
    return askOA(id, text, ctx, true);
  }
}
async function askOAOnce(id, text, ctx) {
  const c = oaConf(id);
  if (!c.url) throw new Error('서비스 주소가 없습니다. 설정 > 연결에서 "직접 입력" 서비스의 주소를 입력하십시오.');
  if (!c.model) throw new Error('모델 이름이 없습니다. 설정 > 연결에서 모델 이름을 입력하십시오.');
  const defs = ctx.scratch ? [] : toolbox.defs(text);
  const tools = defs.length ? defs.map((d) => ({ type: 'function', function: { name: d.name, description: d.description, parameters: d.schema } })) : undefined;
  const messages = [...(ctx.scratch ? [] : oaHist), { role: 'user', content: text }];
  for (let step = 0; step < MAX_STEPS; step++) {
    if (ctx.ac.signal.aborted) throw cancelErr();
    const r = await keyed(id, ctx, (key) => ({
      url: c.url + '/chat/completions', label: c.label + ' API',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, ...(id === 'openrouter' ? { 'x-title': 'Claude Pet' } : {}) },
        body: JSON.stringify({
          model: c.model, max_tokens: ctx.scratch ? (ctx.maxTokens || 16) : 2048,
          messages: [{ role: 'system', content: persona(ctx) }, ...messages], ...(tools ? { tools, tool_choice: 'auto' } : {}),
        }),
      },
    }));
    const data = await r.json();
    if (data.error && !data.choices) { const e = new Error(data.error.message || '오류'); e.status = Number(data.error.code) || 500; throw e; }
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    if (!msg) throw new Error('빈 답변이 왔습니다.');
    const calls = msg.tool_calls || [];
    if (calls.length) {
      messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
      for (const t of calls) {
        if (ctx.ac.signal.aborted) throw cancelErr();
        let args = {};
        try { args = JSON.parse(t.function.arguments || '{}'); } catch { /* 잘못된 인자는 빈 값으로 */ }
        const res = await toolbox.call(t.function.name, args);
        messages.push({ role: 'tool', tool_call_id: t.id, content: res.isError ? '오류: ' + res.text : res.text });
      }
      continue;
    }
    const reply = String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!reply) throw new Error('빈 답변이 왔습니다.');
    messages.push({ role: 'assistant', content: reply });
    if (!ctx.scratch) oaHist = trimOA(messages);
    return reply;
  }
  throw new Error('도구 호출이 너무 많이 반복되어 중단했습니다.');
}

const RUN = { cli: askCli, api: askClaudeApi, gemini: askGemini };
for (const id of Object.keys(PROVIDERS)) if (PROVIDERS[id].oa) RUN[id] = (t, c) => askOA(id, t, c);

// 어떤 연결을 어떤 순서로 쓸지: 도구(타이머·파일·MCP)는 API 쪽에서만 쓸 수 있으므로 키가 있으면 API를 먼저
async function plan() {
  const mode = settings.get().mode;
  if (mode !== 'auto') return [mode];
  const list = [];
  if (keyring.count('claude')) list.push('api');
  if (keyring.count('gemini')) list.push('gemini');
  for (const id of Object.keys(keyring.PROVIDERS)) if (keyring.PROVIDERS[id].oa && keyring.count(id)) list.push(id);
  if (await cli.has()) list.push('cli');
  return list;
}

async function status() {
  if (cur) return { state: 'busy', text: '응답을 기다리는 중입니다' };
  const order = await plan();
  let usable = null, rest = null;
  for (const m of order) {                       // 첫 번째로 '지금 쓸 수 있는' 연결을 찾음 (키가 모두 쉬면 다음 연결로)
    if (m === 'cli') { if (await cli.has()) { usable = m; break; } continue; }
    const prov = PROV[m];
    if (!keyring.count(prov)) continue;
    if (keyring.available(prov).length) { usable = m; break; }
    const mins = Math.max(1, Math.ceil((keyring.nextReady(prov) - Date.now()) / 60000));
    rest = rest || `${NAMES[m]} 키가 모두 쉬는 중입니다 (약 ${mins >= 90 ? Math.round(mins / 60) + '시간' : mins + '분'} 뒤 재시도)`;
  }
  if (!usable) return rest ? { state: 'error', backend: '', text: rest } : { state: 'unconfigured', backend: '', text: '연결 설정이 필요합니다' };
  if (last.ok === false && last.backend === usable) return { state: 'error', backend: NAMES[last.backend] || '', text: `${NAMES[last.backend] || '연결'} 오류 — ${last.msg}` };
  const nKeys = usable === 'cli' ? 0 : keyring.available(PROV[usable]).length;
  return { state: 'ready', backend: NAMES[usable], text: `${NAMES[usable]}${last.ok ? ' · 연결됨' : ' · 준비됨'}${nKeys > 1 ? ` · 키 ${nKeys}개` : ''}${rest ? ' (다른 연결은 쉬는 중)' : ''}` };
}
const emit = async (override) => { try { statusHook(override || (await status())); } catch { /* 표시용 */ } };

async function ask(text, opts = {}) {
  if (cur) return { ok: false, error: '이전 요청을 처리하는 중입니다. 잠시 기다리거나 중지 버튼을 누르십시오.' };
  const ac = new AbortController();
  cur = { ac };
  const ctx = { ac, scratch: !!opts.scratch, notes: [], notify: (t) => emit({ state: 'busy', text: t }) };
  let redacted = 0;
  try {
    let msg = text;
    if (settings.get().redact && !opts.scratch) { const r = privacy.redact(text); msg = r.text; redacted = r.count; }
    const order = await plan();
    if (!order.length) throw new Error('NO_BACKEND');
    let lastErr = null;
    for (const m of order) {
      try {
        emit({ state: 'busy', text: `${NAMES[m]} 응답을 기다리는 중입니다` });
        const reply = await RUN[m](msg, ctx);
        last = { ok: true, backend: m, msg: '' };
        return { ok: true, text: reply, backend: NAMES[m], redacted, notes: ctx.notes };
      } catch (e) {
        if (e.cancelled || ac.signal.aborted) throw cancelErr();
        lastErr = e; last = { ok: false, backend: m, msg: errors.explain(e).title };
        if (order.length > 1 && m !== order[order.length - 1]) ctx.notify(`${NAMES[m]} 연결에 실패해 다른 연결로 시도합니다`);
      }
    }
    throw lastErr;
  } catch (e) {
    const x = errors.explain(e);
    return { ok: false, error: errors.format(x), cancelled: !!x.cancelled, notes: (typeof ctx !== 'undefined' && ctx.notes) || [] };
  } finally {
    cur = null;
    emit();
  }
}

// 백그라운드 한 번짜리 요청 (스킬·알림 요약용): 대화 기록·도구 없이, 사용자 대화와 따로 동작합니다. Claude Code(cli)는 쓰지 않음
async function quick(text, opts = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 45000);
  const ctx = { ac, scratch: true, notes: [], notify: () => {}, system: opts.system || '합쇼체 존댓말로 아주 짧게 답하십시오.', maxTokens: opts.maxTokens || 300 };
  try {
    let msg = String(text || '');
    if (settings.get().redact) msg = privacy.redact(msg).text;
    const order = (await plan()).filter((m) => m !== 'cli');
    if (!order.length) throw new Error('NO_BACKEND');
    let lastErr = null;
    for (const m of order) {
      try { return await RUN[m](msg, ctx); } catch (e) { lastErr = e; if (ac.signal.aborted) break; }
    }
    throw lastErr || new Error('NO_BACKEND');
  } finally { clearTimeout(timer); }
}
async function quickAvailable() { return (await plan()).some((m) => m !== 'cli'); }

function cancel() { if (cur) cur.ac.abort(); }
const busy = () => !!cur;

module.exports = { quick, quickAvailable, setSkillsHook, ask, cancel, busy, reset, restore, status, setStatusHook, emitStatus: () => emit() };
