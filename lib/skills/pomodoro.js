// 포모도로: 집중 → 짧은 휴식 → … → 긴 휴식. 도구 탭 · /집중 · 트레이 메뉴로 조작합니다.
'use strict';
const { pad } = require('./util');

module.exports = {
  id: 'pomodoro', name: '포모도로 (집중 타이머)', icon: '🍅', needs: null, manual: true,
  desc: '집중 25분 · 휴식 5분을 반복합니다. 단계가 바뀔 때 말풍선으로 알려 주고, 방해 금지 중에도 알립니다. 시작/중지는 도구 탭 또는 /집중 명령으로 합니다.',
  fields: [
    { key: 'focusMin', label: '집중 시간 (분)', type: 'number', def: 25, min: 1, max: 120 },
    { key: 'shortMin', label: '짧은 휴식 (분)', type: 'number', def: 5, min: 1, max: 60 },
    { key: 'longMin', label: '긴 휴식 (분)', type: 'number', def: 15, min: 1, max: 90 },
    { key: 'rounds', label: '몇 번 집중하면 긴 휴식', type: 'number', def: 4, min: 2, max: 10 },
    { key: 'autoNext', label: '단계가 끝나면 자동으로 다음 단계 시작', type: 'bool', def: true },
  ],
  create(ctx) {
    let s = { phase: 'idle', running: false, endsAt: 0, left: 0, round: 0, done: 0, day: '' };
    const today = () => new Date().toDateString();
    const len = (phase) => { const c = ctx.cfg(); return (phase === 'focus' ? c.focusMin : phase === 'short' ? c.shortMin : c.longMin) * 60000; };
    const NAME = { focus: '집중', short: '짧은 휴식', long: '긴 휴식', idle: '대기' };
    function view() {
      const left = s.running ? Math.max(0, s.endsAt - Date.now()) : s.left;
      return { phase: s.phase, name: NAME[s.phase], running: s.running, left: Math.ceil(left / 1000), round: s.round, rounds: ctx.cfg().rounds, done: s.day === today() ? s.done : 0 };
    }
    const fmt = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
    function push() {
      const v = view();
      ctx.sys.pomo && ctx.sys.pomo(v);
      ctx.sys.setTip && ctx.sys.setTip(v.phase === 'idle' ? '' : `${v.name} ${fmt(v.left)}${v.running ? '' : ' (멈춤)'}`);
    }
    function begin(phase) { s.phase = phase; s.running = true; s.endsAt = Date.now() + len(phase); s.left = len(phase); push(); }
    function finish() {
      if (s.day !== today()) { s.day = today(); s.done = 0; }
      if (s.phase === 'focus') {
        s.done++; s.round++;
        const long = s.round >= ctx.cfg().rounds;
        if (long) s.round = 0;
        ctx.notify({ title: '🍅 집중 끝', lines: [`오늘 ${s.done}번째 집중을 마쳤습니다. 수고하셨습니다!`, `${long ? '긴' : '짧은'} 휴식을 시작합니다 (${(long ? ctx.cfg().longMin : ctx.cfg().shortMin)}분).`], level: 'urgent', ttl: 15000 });
        ctx.sys.petDo && ctx.sys.petDo('stretch');
        ctx.emit('pomodoro', { 단계: '집중 끝', 횟수: s.done });
        if (ctx.cfg().autoNext) begin(long ? 'long' : 'short'); else { s.phase = 'idle'; s.running = false; push(); }
      } else {
        ctx.notify({ title: '🍅 휴식 끝', lines: ['다시 집중할 시간입니다.'], level: 'urgent', ttl: 12000 });
        if (ctx.cfg().autoNext) begin('focus'); else { s.phase = 'idle'; s.running = false; push(); }
      }
    }
    function tick() {
      if (s.running && Date.now() >= s.endsAt) finish(); else if (s.running) push();
    }
    return {
      start() { ctx.setStatus('ok', '도구 탭에서 시작하십시오'); ctx.every(1000, async () => tick(), { delay: 1000 }); },
      stop() { s = { ...s, running: false }; ctx.sys.setTip && ctx.sys.setTip(''); },
      state: view,
      begin() { if (s.phase === 'idle') { s.round = 0; begin('focus'); } else if (!s.running) { s.running = true; s.endsAt = Date.now() + s.left; push(); } return view(); },
      pause() { if (s.running) { s.left = Math.max(0, s.endsAt - Date.now()); s.running = false; push(); } return view(); },
      reset() { s = { phase: 'idle', running: false, endsAt: 0, left: 0, round: 0, done: s.done, day: s.day }; push(); return view(); },
      skip() { if (s.phase !== 'idle') finish(); return view(); },
      async test() { ctx.notify({ title: '🍅 포모도로 (예시)', lines: ['집중 시간이 끝나면 이렇게 알려 드립니다.'] }); return { ok: true, text: '예시 알림을 띄웠습니다.' }; },
    };
  },
};
