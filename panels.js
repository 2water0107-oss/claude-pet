(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;
  const pet = window.__pet;
  const pad = (n) => String(n).padStart(2, '0');
  const gb = (b) => (b / 1073741824).toFixed(1) + 'GB';
  const locale = () => window.appI18n && window.appI18n.getLanguage() === 'en' ? 'en-US' : 'ko-KR';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(label, cls, fn) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  // ═════════════ 타이머 · 포모도로 · 실시간 상태바 배지 ═════════════
  const fmtClock = (sec) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s);
  };
  const fmtKor = (sec) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
    return [h ? h + '시간' : '', m ? m + '분' : '', s ? s + '초' : ''].filter(Boolean).join(' ');
  };
  const fmtMS = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  const at = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

  const liveBadges = $('#live-badges');
  let liveTimer = { left: 0, label: '' };
  let livePomo = { phase: 'idle', name: '', left: 0, running: false, done: 0, round: 1, rounds: 4 };

  function renderLiveBadges() {
    if (!liveBadges) return;
    liveBadges.textContent = '';
    if (liveTimer.left > 0) {
      const b = el('button', 'live-badge', `⏱ ${fmtClock(liveTimer.left)}`);
      b.type = 'button';
      b.title = liveTimer.label ? `${liveTimer.label} (클릭: 빠른 도구)` : '실행 중인 타이머 (클릭: 빠른 도구)';
      b.addEventListener('click', showToolsInline);
      liveBadges.appendChild(b);
    }
    if (livePomo && livePomo.phase !== 'idle') {
      const b = el('button', 'live-badge pomo', `🍅 ${fmtMS(livePomo.left)}${livePomo.running ? '' : ' ⏸'}`);
      b.type = 'button';
      b.title = `${livePomo.name} (클릭: 빠른 도구)`;
      b.addEventListener('click', showToolsInline);
      liveBadges.appendChild(b);
    }
  }

  api.onTimerTick(({ left, label }) => {
    liveTimer = { left: left || 0, label: label || '' };
    renderLiveBadges();
  });
  api.onTimerDone((t) => {
    liveTimer = { left: 0, label: '' };
    renderLiveBadges();
    const base = `${t.label ? t.label + ' — ' : ''}${fmtKor(t.seconds)} 타이머가 종료되었습니다.`;
    pet.addMsg('bot', t.missed ? '프로그램이 꺼져 있는 동안 ' + base : base, true, false);
  });
  api.onPomoState((v) => {
    if (!v) return;
    livePomo = v;
    renderLiveBadges();
  });

  // ═════════════ 자연어 타이머: "타이머 190분 맞춰줘", "1시간 30분 뒤에 알려줘" ═════════════
  const NATIVE_H = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  const SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
  function korSino(s) {
    let total = 0, cur = 0;
    for (const ch of s) {
      if (SINO[ch]) cur = SINO[ch];
      else if (ch === '백') { total += (cur || 1) * 100; cur = 0; }
      else if (ch === '십') { total += (cur || 1) * 10; cur = 0; }
      else return null;
    }
    return total + cur || null;
  }
  function parseDuration(raw) {
    let t = raw.replace(/\s+/g, '');
    t = t.replace(/([일이삼사오육칠팔구십백]+)(?=(시간|분|초))/g, (m) => { const n = korSino(m); return n ? String(n) : m; });
    t = t.replace(/(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?=시간)/g, (m) => String(NATIVE_H[m]));
    t = t.replace(/(\d+시간)반/, '$130분').replace(/반시간/, '30분');
    let sec = 0, found = false;
    const h = /(\d+(?:\.\d+)?)(시간|hr|h(?![a-z]))/i.exec(t); if (h) { sec += parseFloat(h[1]) * 3600; found = true; }
    const m = /(\d+(?:\.\d+)?)(분|min|m(?![a-z]))/i.exec(t); if (m) { sec += parseFloat(m[1]) * 60; found = true; }
    const s = /(\d+(?:\.\d+)?)(초|sec|s(?![a-z]))/i.exec(t); if (s) { sec += parseFloat(s[1]); found = true; }
    return found ? Math.round(sec) : null;
  }
  function parseClock(raw) {
    const t = raw.replace(/\s+/g, '');
    const m = /(오전|오후|아침|점심|저녁|밤)?(\d{1,2})시(\d{1,2}분|반)?/.exec(t) || /(오전|오후)?(\d{1,2}):(\d{2})/.exec(t);
    if (!m) return null;
    let h = Number(m[2]), mi = m[3] === '반' ? 30 : m[3] ? Number(m[3].replace('분', '')) : 0;
    const ap = m[1] || '';
    if (/오후|저녁|밤|점심/.test(ap) && h < 12) h += 12;
    if (/오전|아침/.test(ap) && h === 12) h = 0;
    return h >= 0 && h <= 23 && mi >= 0 && mi <= 59 ? { h, m: mi } : null;
  }
  async function natural(text) {
    const t = text.trim();
    if (/(방법|어떻게|뭐야|무엇|설명|코드|만들어|개발|구현|\?$)/.test(t) && !/(맞춰|설정해|시작해)/.test(t)) return false;
    const timerWord = /타이머|알람|카운트다운|(뒤|후|있다가|이따가)에?\s*(알려|깨워|울려)/.test(t);
    if (!timerWord) return false;
    const say = (r) => { pet.addMsg('user', text, true); pet.addMsg('bot', r, true, false); pet.hop(); };
    const clock = parseClock(t);
    if (clock && /(알람|알려|깨워|울려)/.test(t) && !/(취소|꺼줘|끄|삭제|해제)/.test(t)) {
      const r = await api.alarmsAdd(clock.h, clock.m, '', /매일|every ?day/.test(t));
      say(r.ok ? `${pad(clock.h)}:${pad(clock.m)}에 알람을 맞췄습니다.${/매일/.test(t) ? ' (매일 반복)' : ''}` : r.error);
      return true;
    }
    const sec = parseDuration(t);
    if (/(취소|꺼|끄|중지|멈춰|해제|삭제|그만)/.test(t) && !/(맞춰|설정|시작)/.test(t)) {
      say((await api.timerCancel()) ? '타이머를 취소했습니다.' : '실행 중인 타이머가 없습니다.');
      return true;
    }
    if (sec == null && /(얼마|남았|몇 분|상태|확인|남은)/.test(t)) {
      const s = await api.timerStatus();
      say(s.running ? `남은 시간은 ${fmtKor(s.left)}입니다. (${at(s.end)}에 종료)` : '실행 중인 타이머가 없습니다.');
      return true;
    }
    if (sec != null) {
      if (sec < 1) { say('시간을 1초 이상으로 말씀해 주십시오.'); return true; }
      const r = await api.timerStart(sec);
      say(r.ok ? `${fmtKor(sec)} 타이머를 맞췄습니다. ${at(r.status.end)}에 알려드리겠습니다.` : r.error);
      return true;
    }
    return false;
  }

  const hhmm = (a) => `${pad(a.h)}:${pad(a.m)}`;
  api.onAlarmFired((a) => {
    pet.addMsg('bot', `⏰ ${a.missed ? '꺼져 있는 동안 지난 알람입니다. ' : ''}${hhmm(a)}${a.label ? ' — ' + a.label : ''}`, true, false);
  });

  function evalExpr(src) {                       // eval 없이 직접 계산
    const s = src.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '');
    let i = 0;
    const bad = () => { throw new Error('bad'); };
    const num = () => { const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) bad(); i += m[0].length; return parseFloat(m[0]); };
    const atom = () => {
      if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') bad(); i++; return v; }
      if (s[i] === '-') { i++; return -atom(); }
      if (s[i] === '+') { i++; return atom(); }
      return num();
    };
    const pow = () => { const b = atom(); if (s[i] === '^') { i++; return Math.pow(b, pow()); } return b; };
    const term = () => {
      let v = pow();
      while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++]; const r = pow(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; }
      return v;
    };
    const expr = () => {
      let v = term();
      while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r; }
      return v;
    };
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) bad();
    return v;
  }
  const fmtNum = (v) => String(Math.round(v * 1e10) / 1e10);

  // ═════════════ 슬래시 명령 + 자동완성 ═════════════
  const SLASH_LIST = [
    ['/검색', 'AI 파일·폴더 검색'],
    ['/도구', '빠른 도구 카드 열기'],
    ['/알림', '최근 알림·방해 금지 카드'],
    ['/타이머', '타이머 맞추기 (예: /타이머 10)'],
    ['/집중', '포모도로 시작/일시정지/끝'],
    ['/방해금지', '켜기·끄기·분 (예: /방해금지 60)'],
    ['/상태', '컴퓨터 상태 한눈에 보기'],
    ['/할일', '할 일 보기/추가'],
    ['/메모', '빠른 메모 저장'],
    ['/계산', '수식 계산 (예: /계산 (12+8)*3)'],
    ['/찾기', '허용 폴더 파일 이름 검색'],
    ['/되돌리기', '마지막 파일 수정 되돌리기'],
    ['/스킬', '내 스킬 목록/실행'],
    ['/행동', '캐릭터 동작·표정'],
    ['/새대화', '대화 처음부터 다시 시작'],
    ['/설정', '큰 설정 창 열기'],
    ['/도움', '명령어 도움말'],
    ['/말하기', '마이크로 말해서 시키기'],
    ['/화면', '화면을 잘라 질문'],
    ['/길잡이', '누를 곳 안내 (예: /길잡이 블루투스 켜기)'],
    ['/정리', '다운로드 폴더 정리'],
    ['/느림', 'PC 느림 진단'],
    ['/작업', '작업 세트 열기·만들기'],
    ['/저장', '대화를 파일로 저장'],
  ];

  const HELP =
    '사용할 수 있는 명령입니다.\n' +
    '타이머 190분 맞춰줘 : 말로 해도 됩니다 (명령 입력 불필요)\n' +
    '/검색 <검색어> : AI 파일 검색\n' +
    '/도구 : 빠른 도구 카드 (상태·타이머·포모도로·클립보드AI·바로가기)\n' +
    '/알림 : 최근 알림 기록 · 방해 금지\n' +
    '/타이머 10 : 10분 타이머\n' +
    '/상태 : 컴퓨터 상태\n' +
    '/찾기 보고서 : 파일 이름으로 찾기\n' +
    '/되돌리기 : 마지막 파일 수정 되돌리기\n' +
    '/메모 내용 : 빠른 메모\n' +
    '/계산 (12+8)*3 : 계산\n' +
    '/할일 내용 : 할 일 추가 (그냥 /할일 만 쓰면 목록)\n' +
    '오후 3시 30분에 알람 : 정해진 시각 알람\n' +
    '/집중 : 집중 타이머(포모도로) 시작·일시정지 (/집중 끝 으로 종료)\n' +
    '/방해금지 켜기·끄기·60 : 알림 방해 금지 (숫자는 분)\n' +
    '/스킬 이름 : 내 스킬 실행 (이름 없이 쓰면 목록)\n' +
    '/행동 점프 : 점프·달리기·춤·손흔들기·빙글·앉기, 표정(기쁨·윙크·하트눈·반짝눈·놀람·슬픔·졸림)\n' +
    '/새대화 : 대화 처음부터 다시 시작\n' +
    '/설정 : 큰 설정 창 열기';

  const inputEl = $('#input');
  const slashMenu = $('#slash-menu');
  let slashIdx = 0;
  let slashItems = [];

  function hideSlash() {
    if (!slashMenu) return;
    slashMenu.classList.add('hidden');
    slashMenu.textContent = '';
    slashItems = [];
    slashIdx = 0;
  }
  function applySlash(cmd) {
    if (!inputEl) return;
    inputEl.value = cmd + (['/도구', '/알림', '/상태', '/되돌리기', '/새대화', '/설정', '/도움'].includes(cmd) ? '' : ' ');
    inputEl.dispatchEvent(new Event('input'));
    hideSlash();
    inputEl.focus();
  }
  function renderSlash() {
    if (!inputEl || !slashMenu) return;
    const v = inputEl.value;
    if (!v.startsWith('/') || /\s/.test(v) || v.includes('\n')) { hideSlash(); return; }
    const q = v.trim();
    slashItems = SLASH_LIST.filter(([c]) => c.startsWith(q));
    if (!slashItems.length) { hideSlash(); return; }
    if (slashIdx >= slashItems.length) slashIdx = 0;
    slashMenu.textContent = '';
    slashItems.forEach(([cmd, desc], i) => {
      const b = el('button', 'slash-item' + (i === slashIdx ? ' on' : ''));
      b.type = 'button';
      b.append(el('span', '', cmd), el('span', 'sd', desc));
      b.addEventListener('mousedown', (e) => { e.preventDefault(); applySlash(cmd); });
      slashMenu.appendChild(b);
    });
    slashMenu.classList.remove('hidden');
  }
  if (inputEl && slashMenu) {
    inputEl.addEventListener('input', () => { slashIdx = 0; renderSlash(); });
    inputEl.addEventListener('blur', () => setTimeout(hideSlash, 120));
    inputEl.addEventListener('keydown', (e) => {
      if (slashMenu.classList.contains('hidden') || !slashItems.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); slashIdx = (slashIdx + 1) % slashItems.length; renderSlash(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); slashIdx = (slashIdx - 1 + slashItems.length) % slashItems.length; renderSlash(); }
      else if (e.key === 'Tab') { e.preventDefault(); applySlash(slashItems[slashIdx][0]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideSlash(); }
    }, true);
  }

  function command(text) {
    hideSlash();
    const parts = text.split(/\s+/);
    const cmd = parts[0], arg = parts.slice(1).join(' ');
    const say = (t) => { pet.addMsg('user', text, true); pet.addMsg('bot', t, true, false); pet.hop(); };
    switch (cmd) {
      case '/도움': say(HELP); return true;
      case '/도구': showToolsInline(); return true;
      case '/상태': api.stats().then((s) => say(`CPU ${s.cpu}%, 메모리 ${gb(s.memUsed)}/${gb(s.memTotal)}, 디스크 ${gb(s.diskUsed)}/${gb(s.diskTotal)} 사용 중입니다.`)); return true;
      case '/타이머': {
        const sec = parseDuration(arg + (/\D/.test(arg) ? '' : '분'));
        if (!sec) { say('사용법: /타이머 10 (분) 또는 /타이머 1시간 30분'); return true; }
        api.timerStart(sec).then((r) => say(r.ok ? `${fmtKor(sec)} 타이머를 맞췄습니다. ${at(r.status.end)}에 알려드리겠습니다.` : r.error));
        return true;
      }
      case '/메모':
        if (!arg) { say('사용법: /메모 내용'); return true; }
        api.notesAdd(arg); say('메모를 저장했습니다.'); return true;
      case '/계산':
        try { say(`${arg} = ${fmtNum(evalExpr(arg))} 입니다.`); } catch { say('계산식을 이해하지 못했습니다. 예: /계산 (12+8)*3'); }
        return true;
      case '/찾기':
        if (!arg) { say('사용법: /찾기 파일이름'); return true; }
        api.filesFind(arg).then((r) => {
          if (!r.ok) return say(r.error);
          if (!r.results.length) return say('찾은 파일이 없습니다.');
          return say(r.results.slice(0, 10).map((f) => `${f.path}  (${f.modified})`).join('\n') + (r.truncated ? '\n… 결과가 더 있습니다.' : ''));
        });
        return true;
      case '/할일':
        if (!arg) { api.todosList().then((l) => say(l.length ? l.map((x) => (x.done ? '✔ ' : '• ') + x.text).join('\n') : '할 일이 없습니다.')); return true; }
        api.todosAdd(arg); say('할 일에 추가했습니다.'); return true;
      case '/되돌리기': api.filesUndo().then((r) => say(r.ok ? `되돌렸습니다: ${r.path}` : r.error)); return true;
      case '/새대화': api.resetChat().then(() => pet.clearChat()); return true;
      case '/집중': {
        (async () => {
          const v = await api.pomoState();
          const a = arg.replace(/\s+/g, '');
          const r = /끝|중지|종료|취소/.test(a) ? await api.pomoCmd('reset') : /일시|멈춤/.test(a) ? await api.pomoCmd('pause') : /다음|건너/.test(a) ? await api.pomoCmd('skip') : await api.pomoCmd(v.phase !== 'idle' && v.running ? 'pause' : 'start');
          livePomo = r; renderLiveBadges();
          say(r.phase === 'idle' ? '집중 타이머를 끝냈습니다.' : `${r.name} ${fmtMS(r.left)}${r.running ? ' (진행 중)' : ' (멈춤)'}`);
        })();
        return true;
      }
      case '/방해금지': {
        const a = arg.replace(/\s+/g, '');
        const v = /끄|해제|off/i.test(a) ? false : Number(a) > 0 ? Number(a) : true;
        api.notifyDnd(v).then((st) => { say(st.quiet ? '방해 금지를 켰습니다. 타이머·알람 외의 알림은 기록만 합니다.' : '방해 금지를 껐습니다.'); updateDndBtn(); });
        return true;
      }
      case '/알림':
        showAlertsInline();
        return true;
      case '/검색':
        if (!arg) {
          say('사용법: /검색 <검색어>\n예) /검색 계약서  ·  /검색 ext:pdf 보고서  ·  /검색 in:Downloads 사진');
          return true;
        }
        runInlineSearch(arg);
        return true;
      case '/스킬':
        if (!arg) { api.skillsCustomList().then((l) => say(l.length ? l.map((x) => `${x.icon} ${x.name}${x.enabled ? '' : ' (꺼짐)'}`).join('\n') + '\n\n사용법: /스킬 이름' : '만든 스킬이 없습니다. 설정 > 스킬에서 만들거나 SKILL.md 폴더를 가져오십시오.')); return true; }
        say(`"${arg}" 스킬을 실행합니다…`); api.skillsRunByName(arg).then((r) => { if (r && !r.ok) pet.addMsg('err', r.text); });
        return true;
      case '/설정': api.openSettings(''); return true;
      case '/행동': {
        const MAP = { 점프: 'jump', 달리기: 'run', 뛰기: 'run', 춤: 'dance', 춤추기: 'dance', 손흔들기: 'wave', 인사: 'wave', 빙글: 'spin', 빙글빙글: 'spin', 앉기: 'sit', 기지개: 'stretch', 박수: 'clap', 몸털기: 'shake', 기쁨: 'happy', 윙크: 'wink', 하트눈: 'heart', 하트: 'heart', 반짝눈: 'sparkle', 놀람: 'surprised', 슬픔: 'sad', 졸림: 'sleepy' };
        const k = MAP[arg.replace(/\s+/g, '')];
        if (!k) { say('사용법: /행동 점프 (점프·달리기·춤추기·손흔들기·빙글·앉기·기지개·박수·몸털기 / 기쁨·윙크·하트눈·반짝눈·놀람·슬픔·졸림)'); return true; }
        api.petAct(k).then((ok) => { if (!ok) say('지금은 그 동작을 할 수 없습니다. (대화창이 열려 있으면 달리기는 못 합니다)'); });
        return true;
      }
      default: return false;
    }
  }
  function parseSearchIntent(text) {
    const t = text.trim();
    if (/(방법|어떻게|만들어|코드|구현|설명)/.test(t)) return '';
    let m = /^(.+?)\s*(?:파일|폴더|문서|사진|이미지)?\s*(?:찾아\s*줘|찾아줘|찾아|검색해\s*줘|검색해줘|검색해|검색)\s*$/.exec(t);
    if (m && m[1] && m[1].trim().length >= 1 && m[1].trim().length <= 40 && /(파일|폴더|문서|사진|이미지|pdf|ppt|xls|doc|hwp|zip|txt|찾아|검색)/i.test(t)) {
      return m[1].trim();
    }
    return '';
  }
  function handle(text) {
    if (text.startsWith('/')) return command(text);
    const sq = parseSearchIntent(text);
    if (sq && !/타이머|알람|카운트다운/.test(text)) {
      pet.addMsg('user', text, true);
      runInlineSearch(sq);
      return true;
    }
    if (!/타이머|알람|카운트다운|알려|깨워|울려/.test(text)) return false;
    natural(text).then((done) => { if (!done) pet.ask(text); });
    return true;
  }
  window.__pet.handle = handle;

  // ═════════════ 인라인 빠른 도구 카드 (/도구 · 🧰 버튼, 다시 누르면 닫힘) ═════════════
  let toolsCard = null;
  async function showToolsInline() {
    if (toolsCard && toolsCard.isConnected) {
      toolsCard.remove();
      toolsCard = null;
      return;
    }
    const [stats, pomo, skills] = await Promise.all([
      api.stats().catch(() => null),
      api.pomoState().catch(() => livePomo),
      api.skillsCustomList().catch(() => []),
    ]);
    if (toolsCard && toolsCard.isConnected) return;
    const card = el('div', 'msg-card');
    const hd = el('div', 'mc-head');
    hd.append(el('span', '', '🧰 빠른 도구'), el('span', 'mc-tm', stats ? `가동 ${Math.floor(stats.uptime / 3600)}시간 ${Math.floor((stats.uptime % 3600) / 60)}분` : ''));
    card.appendChild(hd);

    if (stats) {
      const addBar = (label, pct, val) => {
        const row = el('div', 'mc-stat');
        const bar = el('div', 'bar');
        const fill = el('i', pct >= 85 ? 'hot' : '');
        fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        bar.appendChild(fill);
        row.append(el('span', '', label), bar, el('b', '', val));
        card.appendChild(row);
      };
      addBar('CPU', stats.cpu, `${stats.cpu}%`);
      addBar('메모리', Math.round((stats.memUsed / stats.memTotal) * 100), `${gb(stats.memUsed)}/${gb(stats.memTotal)}`);
      if (stats.diskTotal) addBar('디스크', Math.round((stats.diskUsed / stats.diskTotal) * 100), `${gb(stats.diskUsed)}/${gb(stats.diskTotal)}`);
      try {
        const b = await navigator.getBattery();
        const p = Math.round(b.level * 100);
        addBar('배터리', p, `${p}%${b.charging ? ' ⚡' : ''}`);
      } catch { /* 데스크톱 등 배터리 정보 없음 */ }
    }

    const tmSec = el('div', 'mc-sec');
    tmSec.appendChild(el('div', 'mc-lbl', '⏱ 빠른 타이머 · 🍅 집중 타이머'));
    const tmActs = el('div', 'mc-acts');
    for (const m of [5, 10, 25, 60]) {
      tmActs.appendChild(btn(m === 60 ? '1시간' : `${m}분`, 'chip', async () => {
        const r = await api.timerStart(m * 60);
        if (r && r.ok) pet.addMsg('note', `⏱ ${fmtKor(m * 60)} 타이머를 맞췄습니다. (${at(r.status.end)})`);
      }));
    }
    tmActs.appendChild(btn('취소', 'chip', async () => {
      const ok = await api.timerCancel();
      pet.addMsg('note', ok ? '타이머를 취소했습니다.' : '실행 중인 타이머가 없습니다.');
    }));
    tmActs.appendChild(btn(pomo && pomo.phase !== 'idle' && pomo.running ? '🍅 일시정지' : '🍅 집중 시작', 'chip', async () => {
      const v = await api.pomoState();
      const r = await api.pomoCmd(v.phase !== 'idle' && v.running ? 'pause' : 'start');
      livePomo = r; renderLiveBadges();
      pet.addMsg('note', `🍅 ${r.name} ${fmtMS(r.left)}${r.running ? ' 진행 중' : ' 멈춤'}`);
    }));
    if (pomo && pomo.phase !== 'idle') {
      tmActs.appendChild(btn('다음 단계', 'chip', async () => { const r = await api.pomoCmd('skip'); livePomo = r; renderLiveBadges(); }));
      tmActs.appendChild(btn('끝내기', 'chip', async () => { const r = await api.pomoCmd('reset'); livePomo = r; renderLiveBadges(); }));
    }
    tmSec.appendChild(tmActs);
    card.appendChild(tmSec);

    const clipSec = el('div', 'mc-sec');
    clipSec.appendChild(el('div', 'mc-lbl', '📋 클립보드 AI'));
    const clipActs = el('div', 'mc-acts');
    for (const [k, label] of [['summarize', '요약'], ['translate', '번역'], ['proofread', '맞춤법'], ['reply', '답장 초안'], ['explain', '쉬운 설명']]) {
      clipActs.appendChild(btn(label, 'chip', async () => {
        pet.addMsg('note', '클립보드 내용을 처리하는 중입니다…');
        const r = await api.clipAi(k);
        if (r && !r.ok) pet.addMsg('err', r.text);
      }));
    }
    clipSec.appendChild(clipActs);
    card.appendChild(clipSec);

    const enabledSkills = (skills || []).filter((x) => x.enabled);
    if (enabledSkills.length) {
      const skSec = el('div', 'mc-sec');
      skSec.appendChild(el('div', 'mc-lbl', '🧩 내 스킬'));
      const skActs = el('div', 'mc-acts');
      for (const s of enabledSkills.slice(0, 8)) {
        const sb = btn(`${s.icon} ${s.name}`, 'chip', () => {
          pet.addMsg('note', `"${s.name}" 스킬을 실행합니다…`);
          api.skillsCustomRun(s.id);
        });
        sb.setAttribute('data-no-i18n', '');
        skActs.appendChild(sb);
      }
      skSec.appendChild(skActs);
      card.appendChild(skSec);
    }

    const appSec = el('div', 'mc-sec');
    appSec.appendChild(el('div', 'mc-lbl', '⚡ 바로가기'));
    const appActs = el('div', 'mc-acts');
    for (const [id, label] of [['calc', '계산기'], ['notepad', '메모장'], ['taskmgr', '작업 관리자'], ['explorer', '탐색기'], ['snip', '화면 캡처']]) {
      appActs.appendChild(btn(label, 'chip', async () => {
        const r = await api.launch(id);
        if (r && !r.ok) pet.addMsg('err', r.error || '실행하지 못했습니다.');
      }));
    }
    appSec.appendChild(appActs);
    card.appendChild(appSec);

    toolsCard = card;
    pet.addCard(card);
  }

  // ═════════════ 알림 (대화창 메시지 카드 & 헤더 방해 금지 버튼) ═════════════
  const hm = (t) => new Date(t || Date.now()).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const btnDnd = $('#btn-dnd');
  async function updateDndBtn() {
    if (!btnDnd) return;
    try {
      const st = await api.notifyState();
      const on = !!(st && st.quiet);
      btnDnd.textContent = on ? '🔕' : (st && st.unread ? '🔔•' : '🔔');
      btnDnd.classList.toggle('dnd-on', on);
      btnDnd.title = on ? '방해 금지 중 (클릭해 끄기)' : '방해 금지 켜기/끄기';
    } catch { /* 무시 */ }
  }
  async function showAlertsInline() {
    const [st, hist] = await Promise.all([api.notifyState(), api.notifyHistory()]);
    const card = el('div', 'msg-card alert');
    const hd = el('div', 'mc-head');
    hd.append(el('span', '', `🔔 최근 알림 (${hist.length}건)`), el('span', 'mc-tm', st.quiet ? '방해 금지 중' : '알림 받는 중'));
    card.appendChild(hd);
    if (!hist.length) {
      card.appendChild(el('div', 'mc-body', '아직 도착한 알림이 없습니다.'));
    } else {
      for (const h of hist.slice(0, 12)) {
        const row = el('div', 'mc-item');
        const tx = el('div', 'mc-tx');
        const nm = el('div', 'mc-nm', `${h.icon || '🔔'} ${h.title || '알림'}`);
        const sub = el('div', 'mc-sub', (h.lines || []).slice(0, 2).join(' · '));
        if (!['app', 'timer', 'alarm', 'system'].includes(h.source)) {
          nm.setAttribute('data-no-i18n', '');
          sub.setAttribute('data-no-i18n', '');
        }
        tx.append(nm, sub);
        row.append(tx, el('span', 'mc-tm', hm(h.ts)));
        card.appendChild(row);
      }
    }
    const acts = el('div', 'mc-acts');
    acts.append(
      btn(st.quiet ? '방해 금지 끄기' : '방해 금지 켜기', 'chip', async () => {
        await api.notifyDnd(!st.quiet);
        updateDndBtn();
        showAlertsInline();
      }),
      btn('기록 지우기', 'chip', async () => { await api.notifyClear(); updateDndBtn(); pet.addMsg('note', '알림 기록을 지웠습니다.'); }),
      btn('알림 설정 ↗', 'chip', () => api.openSettings('notify')),
    );
    card.appendChild(acts);
    pet.addCard(card);
    await api.notifyRead();
    updateDndBtn();
  }
  if (btnDnd) {
    btnDnd.addEventListener('click', async () => {
      const st = await api.notifyState();
      const next = await api.notifyDnd(!(st.dnd || st.dndUntil > Date.now()));
      updateDndBtn();
      pet.addMsg('note', next.quiet ? '🔕 방해 금지를 켰습니다. 타이머·알람 외 알림은 기록만 합니다.' : '🔔 방해 금지를 껐습니다.');
    });
  }
  if ($('#btn-tools')) $('#btn-tools').addEventListener('click', showToolsInline);
  $('#btn-quick').addEventListener('click', async () => {
    const r = await api.fsQuick();
    if (r && !r.ok) pet.addMsg('err', r.error);
  });
  $('#btn-settings').addEventListener('click', () => api.openSettings(''));
  document.addEventListener('show-alerts-inline', showAlertsInline);
  document.addEventListener('show-tools-inline', showToolsInline);
  document.addEventListener('alerts-changed', updateDndBtn);
  api.onPanelShown(updateDndBtn);

  // ═════════════ 인라인 파일 검색 (대화창 안에 카드 출력) ═════════════
  const fsFmtSize = (b) => {
    if (!b || b <= 0) return '';
    const u = ['B', 'KB', 'MB', 'GB'];
    let i = 0, v = b;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i ? v.toFixed(1) : Math.round(v)) + u[i];
  };
  async function runInlineSearch(query) {
    const q = String(query || '').trim();
    if (!q) return;
    const wait = pet.addMsg('note', `🔎 "${q}" 찾는 중…`);
    let cfg = { mode: 'hybrid', topN: 10 };
    try { cfg = await api.fsGet(); } catch { /* 기본값 */ }
    let r;
    try { r = await api.fsSearch({ query: q, mode: cfg.mode || 'hybrid', kind: 'all', topN: Math.min(12, cfg.topN || 10) }); }
    catch (e) { r = { ok: false, error: e.message }; }
    wait.remove();
    if (!r || !r.ok) {
      pet.addMsg('err', '파일 검색 실패: ' + ((r && r.error) || 'index.db를 확인해 주십시오.'));
      return;
    }
    const list = r.results || [];
    const card = el('div', 'msg-card');
    const hd = el('div', 'mc-head');
    hd.append(el('span', '', `🔎 "${q}" · ${list.length}개`), el('span', 'mc-tm', `${r.elapsed}초`));
    card.appendChild(hd);
    if (!list.length) {
      card.appendChild(el('div', 'mc-body', r.note || '일치하는 파일·폴더가 없습니다.'));
    } else {
      if (r.note) card.appendChild(el('div', 'mc-sub', r.note));
      for (const item of list) {
        const row = el('div', 'mc-item');
        const tx = el('div', 'mc-tx');
        const pct = Math.max(0, Math.min(100, Math.round((item.score || 0) * 100)));
        const sz = item.kind === 'folder' ? '' : (item.size ? ' · ' + fsFmtSize(item.size) : '');
        const nm = el('div', 'mc-nm', `${item.kind === 'folder' ? '📁' : '📄'} ${item.name}`);
        const sub = el('div', 'mc-sub', `${pct}%${sz} · ${item.path}`);
        nm.setAttribute('data-no-i18n', '');
        sub.setAttribute('data-no-i18n', '');
        tx.append(nm, sub);
        tx.title = item.path + (item.summary ? '\n\n' + item.summary : '');
        tx.addEventListener('click', () => api.fsOpen(item.path));
        row.append(
          tx,
          btn('열기', 'chip', () => api.fsOpen(item.path)),
          btn('폴더', 'chip', () => api.fsReveal(item.path)),
        );
        card.appendChild(row);
      }
    }
    const acts = el('div', 'mc-acts');
    acts.append(
      btn('미니 검색바', 'chip', async () => { const res = await api.fsQuick(); if (res && !res.ok) pet.addMsg('err', res.error); }),
      btn('검색 앱 열기', 'chip', async () => { const res = await api.fsLaunch(); if (res && !res.ok) pet.addMsg('err', res.error); }),
      btn('검색 설정 ↗', 'chip', () => api.openSettings('search')),
    );
    card.appendChild(acts);
    pet.addCard(card);
  }

  // ═════════════ 초기 상태 복원 ═════════════
  updateDndBtn();
  api.timerStatus().then((s) => { if (s && s.running) { liveTimer = { left: s.left, label: s.label || '' }; renderLiveBadges(); } }).catch(() => {});
  api.pomoState().then((v) => { if (v) { livePomo = v; renderLiveBadges(); } }).catch(() => {});
})();
