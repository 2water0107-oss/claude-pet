// 클립보드 AI: 복사해 둔 글을 단축키 한 번으로 요약·번역·교정·답장 초안·쉬운 설명
'use strict';

const MODES = {
  summarize: ['요약', '다음 글을 핵심만 3줄 이내로 한국어로 요약하십시오.'],
  translate: ['번역', '다음 글이 한국어면 영어로, 그 외 언어면 한국어로 자연스럽게 번역하십시오. 번역문만 쓰십시오.'],
  proofread: ['맞춤법 교정', '다음 글의 맞춤법·띄어쓰기·어색한 표현을 고쳐서 고친 글만 쓰십시오. 의미는 바꾸지 마십시오.'],
  reply: ['답장 초안', '다음 메시지에 보낼 정중하고 간결한 답장 초안을 한국어로 쓰십시오. 초안만 쓰십시오.'],
  explain: ['쉬운 설명', '다음 글의 내용을 초등학생도 이해할 수 있게 짧고 쉽게 한국어로 설명하십시오.'],
};

module.exports = {
  id: 'clipai', name: '클립보드 AI 단축키', icon: '📋', needs: null, hotkey: 'clip',
  desc: '글을 복사한 뒤 단축키(기본 Ctrl+Alt+V)를 누르면 AI가 바로 요약·번역·교정 등을 해서 말풍선으로 보여 줍니다. 결과는 [복사] 버튼으로 가져갑니다. (AI 연결 필요)',
  fields: [
    { key: 'mode', label: '기본 작업', type: 'select', def: 'summarize', options: Object.entries(MODES).map(([v, a]) => [v, a[0]]) },
  ],
  MODES,
  create(ctx) {
    async function run(modeOverride) {
      const c = ctx.cfg(), mode = MODES[modeOverride || c.mode] ? (modeOverride || c.mode) : 'summarize';
      let text = String(ctx.sys.readClip() || '').trim();
      if (!text) { ctx.notify({ title: '📋 클립보드 AI', lines: ['클립보드가 비어 있습니다. 글을 복사한 뒤 다시 누르십시오.'], level: 'warn' }); return { ok: false, text: '클립보드가 비어 있습니다.' }; }
      if (text.length > 6000) text = text.slice(0, 6000);
      ctx.notify({ title: '📋 ' + MODES[mode][0], lines: ['처리 중입니다…'], key: 'clipai-wait', ttl: 4000, silent: true });
      try {
        const out = String(await ctx.ai.quick(`${MODES[mode][1]}\n\n[글]\n${text}`, { maxTokens: 700 })).trim();
        ctx.notify({ title: '📋 ' + MODES[mode][0], lines: out.split('\n').slice(0, 8), ttl: 30000, actions: [{ label: '복사', kind: 'copy', text: out }] });
        return { ok: true, text: out };
      } catch (e) { ctx.notify({ title: '📋 클립보드 AI', lines: [ctx.errText(e)], level: 'warn' }); return { ok: false, text: String(e.message || e) }; }
    }
    return {
      start() { ctx.setStatus('ok', `단축키 ${ctx.settings.get().hotkeys.clip} · 기본 작업: ${MODES[ctx.cfg().mode] ? MODES[ctx.cfg().mode][0] : '요약'}`); },
      stop() {}, run,
      async test() { return run(); },
    };
  },
};
