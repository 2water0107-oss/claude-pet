// 이미지 질문 · 음성 받아쓰기 (설정에 등록된 API 키 사용)
const fs = require('fs');
const os = require('os');
const path = require('path');
const settings = require('../lib/settings');
const cli = require('../lib/cli');
const keyring = require('../lib/keyring');

async function send(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
  return j;
}
const T = (ko, en) => (settings.get().language === 'ko' ? ko : en);
const J = { 'content-type': 'application/json' };
async function gemini(key, parts) {
  const model = encodeURIComponent(settings.get().geminiModel || 'gemini-2.5-flash');
  const j = await send(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { ...J, 'x-goog-api-key': key }, JSON.stringify({ contents: [{ role: 'user', parts }] }));
  return ((j.candidates && j.candidates[0].content.parts) || []).map((p) => p.text || '').join('').trim();
}
async function tryKeys(list, none) {
  let last = new Error(none);
  for (const [prov, run] of list) {
    for (const k of keyring.available(prov)) {
      try { const t = await run(k.secret); if (t) return t; last = new Error(T('빈 답변이 왔습니다.', 'The answer was empty.')); }
      catch (e) { last = e; }
    }
  }
  throw last;
}
async function look(png, prompt) {
  try { return await lookByKey(png, prompt); }
  catch (e) {
    if (!(await cli.has())) throw e;                    // API 키가 없거나 실패하면 Claude Code 로
    const file = path.join(os.tmpdir(), `claude-pet-shot-${process.pid}.png`);
    fs.writeFileSync(file, png);
    try {
      const r = await cli.run(['-p', '--allowedTools', 'Read'], { stdin: `Open only this image file with the Read tool, then answer: ${file}\n\n${prompt}`, timeout: 90000 });
      if (r.code === 0 && r.out.trim()) return r.out.trim();
      throw new Error((r.err || r.out || T('Claude Code 호출에 실패했습니다.', 'Claude Code call failed.')).trim().slice(0, 300));
    } finally { fs.rmSync(file, { force: true }); }
  }
}
function lookByKey(png, prompt) {
  const data = png.toString('base64');
  return tryKeys([
    ['gemini', (k) => gemini(k, [{ inlineData: { mimeType: 'image/png', data } }, { text: prompt }])],
    ['claude', async (k) => {
      const j = await send('https://api.anthropic.com/v1/messages', { ...J, 'x-api-key': k, 'anthropic-version': '2023-06-01' },
        JSON.stringify({ model: settings.get().model, max_tokens: 1500, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }, { type: 'text', text: prompt }] }] }));
      return j.content.map((c) => c.text || '').join('').trim();
    }],
    ['openai', async (k) => {
      const j = await send('https://api.openai.com/v1/chat/completions', { ...J, authorization: 'Bearer ' + k },
        JSON.stringify({ model: (settings.get().oaModels || {}).openai || keyring.PROVIDERS.openai.model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + data } }] }] }));
      return String(j.choices[0].message.content || '').trim();
    }],
  ], T('화면을 보려면 Claude Code 또는 Gemini · Claude · OpenAI API 키가 필요합니다.', 'Screen questions need Claude Code or a Gemini, Claude, or OpenAI API key.'));
}
function transcribe(buf) {
  const whisper = (url, model) => async (k) => {
    const f = new FormData();
    f.append('file', new Blob([buf], { type: 'audio/webm' }), 'a.webm'); f.append('model', model);
    return String((await send(url, { authorization: 'Bearer ' + k }, f)).text || '').trim();
  };
  return tryKeys([
    ['groq', whisper('https://api.groq.com/openai/v1/audio/transcriptions', 'whisper-large-v3-turbo')],
    ['openai', whisper('https://api.openai.com/v1/audio/transcriptions', 'whisper-1')],
    ['gemini', (k) => gemini(k, [{ inlineData: { mimeType: 'audio/webm', data: buf.toString('base64') } }, { text: 'Transcribe this audio exactly. Output only the transcript.' }])],
  ], T('말하기를 쓰려면 Groq · OpenAI · Gemini API 키 중 하나가 필요합니다.', 'Voice needs a Groq, OpenAI, or Gemini API key.'));
}
module.exports = { look, transcribe };
