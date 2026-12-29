// 습관 알림: 물 마시기 · 스트레칭 · 눈 쉬기(20-20-20) · 자세 바로잡기
'use strict';
const { minsOf, rand } = require('./util');

const MSG = {
  water: ['💧 물 한 잔 드실 시간입니다.', '💧 목이 마르기 전에 물을 드십시오.', '💧 물을 마시고 잠시 쉬십시오.'],
  stretch: ['🧘 일어나서 몸을 쭉 펴 보십시오.', '🧘 목과 어깨를 천천히 돌려 주십시오.', '🧘 잠깐 걸으며 스트레칭하십시오.'],
  eyes: ['👀 20초 동안 먼 곳(6m 이상)을 바라보십시오.', '👀 눈을 깜빡이며 잠시 쉬게 하십시오.'],
  posture: ['🪑 허리를 펴고 어깨를 내리십시오.', '🪑 턱을 당기고 화면과 거리를 확인하십시오.'],
};
const NAME = { water: '물 마시기', stretch: '스트레칭', eyes: '눈 쉬기', posture: '자세' };

module.exports = {
  id: 'habits', name: '습관 알림', icon: '💧', needs: null,
  desc: '물 마시기·스트레칭·눈 쉬기·자세를 정한 간격으로 알려 줍니다. 활동 시간 안에서만 알립니다. (예전 \"휴식 알림\"은 스트레칭으로 이어집니다)',
  fields: [
    { key: 'from', label: '활동 시작 시각', type: 'time', def: '09:00' },
    { key: 'to', label: '활동 종료 시각', type: 'time', def: '22:00' },
    { key: 'water', label: '물 마시기', type: 'bool', def: true }, { key: 'waterMin', label: '물 간격 (분)', type: 'number', def: 60, min: 10, max: 240 },
    { key: 'stretch', label: '스트레칭', type: 'bool', def: false }, { key: 'stretchMin', label: '스트레칭 간격 (분)', type: 'number', def: 50, min: 10, max: 240 },
    { key: 'eyes', label: '눈 쉬기 (20-20-20)', type: 'bool', def: true }, { key: 'eyesMin', label: '눈 간격 (분)', type: 'number', def: 20, min: 10, max: 120 },
    { key: 'posture', label: '자세', type: 'bool', def: false }, { key: 'postureMin', label: '자세 간격 (분)', type: 'number', def: 40, min: 10, max: 180 },
  ],
  MSG,
  create(ctx) {
    const next = {};
    const active = () => { const c = ctx.cfg(), d = new Date(), m = d.getHours() * 60 + d.getMinutes(), f = minsOf(c.from), t = minsOf(c.to); return f == null || t == null || (f <= t ? m >= f && m < t : m >= f || m < t); };
    function tick() {
      const c = ctx.cfg(), now = Date.now();
      for (const k of Object.keys(MSG)) {
        if (!c[k]) { delete next[k]; continue; }
        const every = Math.max(10, c[k + 'Min']) * 60000;
        if (!next[k]) { next[k] = now + every; continue; }
        if (now < next[k]) continue;
        next[k] = now + every;
        if (!active()) continue;
        ctx.notify({ title: NAME[k], lines: [rand(MSG[k])], key: 'habit-' + k, ttl: 10000 });
        if (k === 'stretch') ctx.sys.petDo && ctx.sys.petDo('stretch');
      }
    }
    return {
      start() { ctx.setStatus('ok', '켜짐 · 활동 시간 안에서 알립니다'); ctx.every(30000, async () => tick(), { delay: 3000 }); },
      stop() {},
      tick, _next: next,
      async test() { ctx.notify({ title: NAME.water, lines: [rand(MSG.water)] }); return { ok: true, text: '예시 알림을 띄웠습니다.' }; },
    };
  },
};
