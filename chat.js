// 대화창 화면: 대화 · 도구 · 알림 탭. 캐릭터 화면(pet.js)과는 별도 창이라 메인 프로세스를 통해서만 이야기합니다.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;
  const root = document.documentElement;
  const chat = $('#chat'), log = $('#log'), form = $('#composer');
  const input = $('#input'), btnSend = $('#btn-send');
  let busy = false, side = 'above';

  // ───────────── 메인 프로세스가 정해 주는 자리(위·아래·옆)와 꼬리 위치 ─────────────
  const btnFull = $('#btn-full');
  function setFullUi(on) {                         // 전체화면 상태에 맞춰 모양·안내 문구를 바꿈
    root.classList.toggle('full', on);
    btnFull.textContent = on ? '🗗' : '⛶';
    btnFull.title = on ? '전체화면 해제 (F11 · Esc)' : '전체화면 (F11)';
  }
  api.onLayout((l) => {
    if (!l) return;
    side = l.side;
    for (const s of ['above', 'below', 'left', 'right', 'none', 'full']) root.classList.toggle('side-' + s, s === l.side);
    root.style.setProperty('--tail', l.tail + 'px');
    setFullUi(!!l.full || l.side === 'full');
  });

  // ───────────── 대화창 크기 조절 (가장자리·모서리를 끌기. 캐릭터 쪽 변은 없음) ─────────────
  let rz = null, rzLatest = null, rzBusy = false;
  for (const edge of ['l', 'r', 't', 'tl', 'tr', 'b', 'bl', 'br']) {
    const h = document.createElement('div');
    h.className = 'rz rz-' + edge; h.dataset.edge = edge; h.title = '끌어서 크기 조절';
    chat.appendChild(h);
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      h.setPointerCapture(e.pointerId);          // 창이 커지며 움직여도 끌기가 끊기지 않게
      rz = { h, edge, mx: e.screenX, my: e.screenY, w: chat.offsetWidth, hh: chat.offsetHeight };
    });
    h.addEventListener('pointermove', (e) => {
      if (!rz || rz.h !== h) return;
      const dx = e.screenX - rz.mx, dy = e.screenY - rz.my;
      const fx = side === 'above' || side === 'below' ? 2 : 1;       // 캐릭터 가운데 기준이라 양쪽으로 같이 커지는 방향은 2배
      const fy = side === 'left' || side === 'right' ? 2 : 1;
      let w = rz.w, hh = rz.hh;
      if (rz.edge.includes('r')) w = rz.w + dx * fx;
      if (rz.edge.includes('l')) w = rz.w - dx * fx;
      if (rz.edge.includes('b')) hh = rz.hh + dy * fy;
      if (rz.edge.includes('t')) hh = rz.hh - dy * fy;
      rzLatest = { w, h: hh }; applyResize();
    });
    const end = () => { rz = null; };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }
  async function applyResize() {
    if (rzBusy || !rzLatest) return;
    rzBusy = true;
    const { w, h } = rzLatest; rzLatest = null;
    try { await api.panelResize(w, h); } catch { /* 창이 닫히는 중 */ }
    rzBusy = false;
    if (rzLatest) applyResize();
  }

  // ───────────── 탭 (단일 대화창: 도구·알림은 인라인 카드와 헤더 버튼으로 열림) ─────────────
  function showTab(name) {
    if (name === 'settings' || name === 'mcp' || name === 'search') { api.openSettings(name === 'settings' ? '' : name); return; }
    if (name === 'alerts') { document.dispatchEvent(new CustomEvent('show-alerts-inline')); }
    else if (name === 'tools') { document.dispatchEvent(new CustomEvent('show-tools-inline')); }
    input.focus();
  }
  api.onShowTab((name) => showTab(name || 'chat'));
  api.onPanelShown(() => { input.focus(); api.notifyRead().catch(() => {}); });

  // ───────────── 대화 기록 (암호화 저장 · 다시 켜도 유지) ─────────────
  let msgs = [], saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.chatSave(msgs.slice(-100)), 800);
  }
  function addMsg(kind, text, persist, noI18n = (kind === 'user' || kind === 'bot')) {
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    if (noI18n) d.setAttribute('data-no-i18n', '');
    d.textContent = text;
    log.appendChild(d);
    while (log.children.length > 200) log.removeChild(log.firstChild);     // 오래된 말풍선은 지워서 메모리 절약
    log.scrollTop = log.scrollHeight;
    if (persist) { msgs.push({ kind, text }); if (msgs.length > 100) msgs.shift(); scheduleSave(); }
    return d;
  }
  function addCard(node) {
    log.appendChild(node);
    while (log.children.length > 200) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
    return node;
  }
  const hop = () => api.petReact('hop');
  function addTyping() {
    const d = document.createElement('div');
    d.className = 'msg typing';
    d.innerHTML = '생각하는 중입니다 <i>●</i><i>●</i><i>●</i>';
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  const GREETING = '안녕하십니까. 클로드 비서입니다.\n궁금한 점을 물어보시거나 시킬 일을 말씀해 주십시오.\n예) "타이머 30분 맞춰줘", "계약서 파일 찾아줘"\n/검색 · /알림 · /도움 명령도 바로 쓸 수 있습니다.';
  const GREETING_EN = 'Hello! I’m Claude Pet.\nAsk me a question or tell me what you need.\nFor example: “set a 30-minute timer” or “find the report on my desktop.”\nType /search, /alerts, or /help to see available commands.';
  function greet() { log.textContent = ''; msgs = []; addMsg('bot', window.appI18n && window.appI18n.getLanguage() === 'en' ? GREETING_EN : GREETING); }
  async function loadHistory() {
    try { if (window.appI18n && window.appI18n.ready) await window.appI18n.ready; } catch { /* use the default language */ }
    try {
      const r = await api.chatLoad();
      if (r && r.messages && r.messages.length) {
        log.textContent = '';
        for (const m of r.messages) { addMsg(m.kind === 'user' ? 'user' : 'bot', m.text); msgs.push(m); }
        addMsg('note', '이전 대화를 불러왔습니다.');
        return;
      }
    } catch { /* 기록 없음 */ }
    greet();
  }

  // ───────────── 연결 상태 표시 ─────────────
  const LED = { ready: 'green', busy: 'amber', error: 'red', unconfigured: 'gray' };
  function setStatus(s) {
    if (!s) return;
    $('#status-led').className = 'led ' + (LED[s.state] || 'gray');
    $('#status-text').textContent = s.text || '';
    $('#status-text').title = s.text || '';
  }
  api.onAiStatus(setStatus);
  api.onToolLog((t) => addMsg('tool', '🔧 ' + t));

  // ───────────── 알림이 대화창 메시지로 도착 ─────────────
  const fmtTime = (t) => new Date(t || Date.now()).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  api.onNotify((c) => {
    if (!c) return;
    if (c.source === 'timer' || c.source === 'alarm') return;      // 타이머·알람은 전용 처리가 대화에 남김
    const card = document.createElement('div');
    card.className = 'msg-card alert';
    const hd = document.createElement('div');
    hd.className = 'mc-head';
    const ttl = document.createElement('span');
    ttl.textContent = `${c.icon || '🔔'} ${c.title || '알림'}`;
    const tm = document.createElement('span');
    tm.className = 'mc-tm';
    tm.textContent = fmtTime(c.ts);
    hd.append(ttl, tm);
    card.appendChild(hd);
    const bodyText = (c.lines || []).filter(Boolean).join('\n');
    if (bodyText) {
      const body = document.createElement('div');
      body.className = 'mc-body';
      body.textContent = bodyText;
      card.appendChild(body);
    }
    addCard(card);
    api.notifyRead().catch(() => {});
    document.dispatchEvent(new CustomEvent('alerts-changed'));
  });
  api.onMigrateFound((p) => { if (p && p.count) { addMsg('note', '예전 버전 클로드 비서의 데이터가 이 PC에서 발견되었습니다.\n설정 > 가져오기 · 내보내기에서 메모·할 일·MCP·API 키를 가져올 수 있습니다.'); hop(); } });

  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(96, input.scrollHeight) + 'px'; }
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }   // 한글 조합 중 Enter는 보내기가 아님
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F11') { e.preventDefault(); api.panelFull(); return; }
    if (e.key === 'Escape') { if (root.classList.contains('full')) api.panelFull(false); else api.panelClose(); }    // 전체화면이면 Esc 로 먼저 원래 크기로
  });
  btnFull.addEventListener('click', () => api.panelFull());
  $('#chat header').addEventListener('dblclick', (e) => { if (!e.target.closest('button')) api.panelFull(); });

  // 클로드에게 질문 보내기 (알림 탭 등 다른 곳에서도 사용). 캐릭터의 '생각하는 모습'은 메인 프로세스가 시킴
  async function ask(text, shown) {
    if (busy) { addMsg('err', '이전 답변을 기다리는 중입니다.\n해결: 기다리거나 [중지] 버튼을 누르십시오.'); return; }
    showTab('chat');
    addMsg('user', shown || text, true);
    busy = true;
    btnSend.textContent = '중지'; btnSend.classList.add('stop'); btnSend.title = '응답 취소';
    const tip = addTyping();
    let res;
    try { res = await api.ask(text); } catch (e) { res = { ok: false, error: '화면과 프로그램 사이 통신에 실패했습니다.\n원인: ' + e.message + '\n해결: 프로그램을 종료 후 다시 실행하십시오.' }; }
    tip.remove();
    busy = false;
    btnSend.textContent = '보내기'; btnSend.classList.remove('stop'); btnSend.title = '보내기 (Enter)';
    if (res.ok) {
      if (res.redacted) addMsg('note', `개인정보 ${res.redacted}건을 가려서 전송했습니다.`);
      for (const n of res.notes || []) addMsg('note', '🔑 ' + n);
      addMsg('bot', res.text, true); api.petReact('happy');
    } else if (res.cancelled) { addMsg('note', '응답을 취소했습니다.'); api.petReact('angry'); }
    else { for (const n of res.notes || []) addMsg('note', '🔑 ' + n); addMsg('err', res.error); api.petReact('sad'); }
    input.focus();
  }
  btnSend.addEventListener('click', (e) => { if (busy) { e.preventDefault(); api.askCancel(); } });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = ''; autosize();
    if (window.__panels && window.__panels.handle(text)) return;     // /명령, "타이머 N분 맞춰줘" 같은 자연어는 바로 처리
    ask(text);
  });
  $('#btn-close').addEventListener('click', () => api.panelClose());

  // 화면 오류도 조용히 사라지지 않게 안내
  let lastFatal = 0;
  const fatal = (m) => {
    if (Date.now() - lastFatal < 10000) return;
    lastFatal = Date.now();
    addMsg('err', `화면에서 오류가 발생했습니다.\n원인: ${String(m).slice(0, 160)}\n해결: 반복되면 설정 > 문제 해결에서 진단을 실행하거나, 트레이 아이콘에서 종료 후 다시 실행하십시오.`);
  };
  window.addEventListener('error', (e) => fatal(e.message));
  window.addEventListener('unhandledrejection', (e) => fatal(e.reason && e.reason.message));

  // 패널(panels.js)이 쓰는 도우미
  window.__pet = {
    ask, addMsg, addCard, hop, showTab, setStatus, clearChat: greet, flushChat: () => api.chatSave(msgs.slice(-100)),
  };
  api.onNewChat(greet);
  api.aiStatus().then(setStatus).catch(() => {});
  loadHistory().finally(() => api.panelReady());
})();
