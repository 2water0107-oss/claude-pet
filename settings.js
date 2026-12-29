(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;
  const visible = (el) => !!el && el.offsetParent !== null;
  const pad = (n) => String(n).padStart(2, '0');
  const gb = (b) => (b / 1073741824).toFixed(1) + 'GB';
  const oneLine = (t) => String(t).replace(/\s+/g, ' ').trim();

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
  const note = (box, text, cls) => { box.textContent = ''; box.appendChild(el('p', cls || 'note', text)); };
  const LED = { ready: 'green', busy: 'amber', error: 'red', unconfigured: 'gray' };
  const pet = {                                   // 설정 창에는 캐릭터가 없어서, 연결 상태 표시만 맡는 작은 도우미
    setStatus(s) { if (!s) return; $('#ai-led').className = 'led ' + (LED[s.state] || 'gray'); $('#ai-status-line').textContent = s.text || ''; $('#ai-status-line').title = s.text || ''; },
  };
  function updateClipState() { /* 클립보드 목록은 대화창 도구 탭에 있음 */ }

  // ═════════════ 설정 (모든 설정을 한 곳에서, 바꾸면 바로 저장) ═════════════
  const setNote = $('#set-note');
  const F = {
    mode: $('#set-mode'), model: $('#set-model'), gmodel: $('#set-gmodel'),
    walk: $('#set-walk'), grav: $('#set-grav'), edge: $('#set-edge'), top: $('#set-top'), login: $('#set-login'),
    redact: $('#set-redact'), savechat: $('#set-savechat'), clip: $('#set-clip'),
    filetools: $('#set-filetools'), roots: $('#set-roots'), mcpconfirm: $('#set-mcpconfirm'), mcpon: $('#set-mcpon'),
    color: $('#set-petcolor'), items: $('#set-petitems'),
    eyegap: $('#set-eyegap'), eyedy: $('#set-eyedy'),
  };
  const showEyeVals = () => { $('#eye-gap-val').textContent = '(' + F.eyegap.value + ')'; $('#eye-dy-val').textContent = '(' + F.eyedy.value + ')'; };
  const ITEM_KO = { cap: '모자', crown: '왕관', ribbon: '리본', glasses: '안경', scarf: '목도리', flower: '꽃' };
  const COLOR_KO = { orange: '주황', sky: '하늘', mint: '민트', pink: '분홍', purple: '보라', yellow: '노랑', gray: '회색', red: '빨강' };
  let cfg = {}, provSig = '';
  // 서비스 목록(Groq·OpenRouter·OpenAI 등)에 맞춰 연결 방식 선택지 · 모델 입력칸 · 키 종류 선택을 만듦
  function buildProviders(s) {
    const oa = (s.providers || []).filter((x) => x.oa);
    const sig = oa.map((x) => x.id).join(',');
    if (sig !== provSig) {
      provSig = sig;
      for (const o of [...F.mode.querySelectorAll('option[data-oa]')]) o.remove();
      for (const x of oa) { const o = document.createElement('option'); o.value = x.id; o.dataset.oa = '1'; o.textContent = x.label + ' API 키'; F.mode.appendChild(o); }
      const hint = $('#keys-hint');
      for (const o of [...hint.querySelectorAll('option[data-p]')]) o.remove();
      for (const x of [{ id: 'claude', label: 'Claude' }, { id: 'gemini', label: 'Gemini' }, ...oa]) { const o = document.createElement('option'); o.value = x.id; o.dataset.p = '1'; o.textContent = x.label; hint.appendChild(o); }
      const box = $('#oa-models'); box.textContent = '';
      for (const x of oa) {
        if (x.id === 'custom') {
          const l = el('label', '', '직접 입력 서비스 주소 (예: https://서버주소/v1 · OpenAI 호환)');
          const i = document.createElement('input'); i.type = 'text'; i.id = 'set-customurl'; i.spellcheck = false; l.appendChild(i); box.appendChild(l);
        }
        const l = el('label', '', x.label + ' 모델');
        const i = document.createElement('input'); i.type = 'text'; i.dataset.id = x.id; i.spellcheck = false; i.placeholder = x.model || '모델 이름'; l.appendChild(i); box.appendChild(l);
      }
    }
    for (const i of $('#oa-models').querySelectorAll('input[data-id]')) i.value = (s.oaModels && s.oaModels[i.dataset.id]) || '';
    const cu = $('#set-customurl'); if (cu) cu.value = s.customUrl || '';
  }
  const collectModels = () => Object.fromEntries([...$('#oa-models').querySelectorAll('input[data-id]')].filter((i) => i.value.trim()).map((i) => [i.dataset.id, i.value.trim()]));
  function fill(s) {
    cfg = s;
    buildProviders(s);
    F.mode.value = s.mode; F.model.value = s.model; F.gmodel.value = s.geminiModel;
    F.walk.checked = s.autoWalk; F.grav.checked = s.gravity; F.edge.checked = s.edgeDock !== false; F.top.checked = s.alwaysOnTop; F.login.checked = s.openAtLogin;
    F.redact.checked = s.redact; F.savechat.checked = s.saveChat; F.clip.checked = s.clipOn;
    F.filetools.checked = s.fileTools; F.roots.value = s.fileRoots; F.mcpconfirm.value = s.mcpConfirm; F.mcpon.checked = s.mcpOn;
    if (s.colors && !F.color.options.length) for (const [k, hex] of Object.entries(s.colors)) { const o = document.createElement('option'); o.value = hex; o.textContent = COLOR_KO[k] || k; F.color.appendChild(o); }
    if (!F.items.children.length) for (const [k, ko] of Object.entries(ITEM_KO)) { const l = el('label', 'check'); const c = document.createElement('input'); c.type = 'checkbox'; c.value = k; l.append(c, document.createTextNode(' ' + ko)); F.items.appendChild(l); }
    F.color.value = s.petColor;
    F.eyegap.value = s.eyeGap; F.eyedy.value = s.eyeDy; showEyeVals();
    for (const c of F.items.querySelectorAll('input')) c.checked = (s.petItems || []).includes(c.value);
    $('#enc-note').textContent = s.encryption
      ? '키와 대화 기록은 윈도우 계정 암호화로 보호되어 저장됩니다.'
      : '⚠ 이 PC에서는 암호화 저장을 쓸 수 없어 키와 대화 기록을 디스크에 저장하지 않습니다. (키는 실행할 때마다 입력해야 합니다)';
    updateClipState();
  }
  async function loadSettings() {
    const s = await api.getSettings();
    fill(s);
    const language = s.language === 'en' ? 'en' : 'ko';
    const picker = $('#set-language');
    if (picker) picker.value = language;
    if (window.appI18n) window.appI18n.setLanguage(language);
  }
  // ═════════════ 화면 · 테마 ═════════════
  const THEME_NOTE = { dark: '다크 모드로 표시합니다.', light: '화이트 모드로 표시합니다.', system: '윈도우의 앱 모드(어둡게/밝게)를 따라갑니다.' };
  function markTheme(t) {
    document.querySelectorAll('.th-card').forEach((b) => { const on = b.dataset.themeVal === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    $('#th-note').textContent = (THEME_NOTE[t] || '') + ' 대화창·말풍선·설정 창에 바로 적용됩니다. 캐릭터는 그대로입니다.';
  }
  async function loadTheme() { const s = await api.getSettings(); markTheme(s.theme || 'dark'); }
  document.querySelectorAll('.th-card').forEach((b) => b.addEventListener('click', async () => {
    const theme = b.dataset.themeVal;
    if (window.appTheme) window.appTheme.set(theme);          // 이 창은 바로 바꾸고
    markTheme(theme);
    await api.saveSettings({ theme });                          // 나머지 창에는 메인이 알림
  }));
  $('#set-language').addEventListener('change', async () => {
    const language = $('#set-language').value === 'en' ? 'en' : 'ko';
    await api.saveSettings({ language });
    if (window.appI18n) window.appI18n.setLanguage(language);
  });
  async function saveSettings(extra) {
    const p = {
      mode: F.mode.value, model: F.model.value, geminiModel: F.gmodel.value, oaModels: collectModels(), customUrl: ($('#set-customurl') || {}).value || '',
      autoWalk: F.walk.checked, gravity: F.grav.checked, edgeDock: F.edge.checked, alwaysOnTop: F.top.checked, openAtLogin: F.login.checked,
      redact: F.redact.checked, saveChat: F.savechat.checked, clipOn: F.clip.checked,
      fileTools: F.filetools.checked, fileRoots: F.roots.value, mcpConfirm: F.mcpconfirm.value, mcpOn: F.mcpon.checked,
      petColor: F.color.value, petItems: [...F.items.querySelectorAll('input:checked')].map((c) => c.value),
      eyeGap: Number(F.eyegap.value), eyeDy: Number(F.eyedy.value), ...extra,
    };
    const r = await api.saveSettings(p);
    fill(r);
    setNote.textContent = r.notices && r.notices.length ? '⚠ ' + r.notices.join(' ') : '저장했습니다.';
    api.aiStatus().then(pet.setStatus);
  }
  document.querySelectorAll('.autosave').forEach((c) => c.addEventListener('change', (e) => { if (e.target.matches('input, select') && !e.target.closest('.noauto')) saveSettings(); }));

  // ── API 키 여러 개: 등록 / 순서 / 상태 / 삭제 ──
  const STATE_TXT = (k) => {
    if (k.state === 'cooldown') { const m = Math.max(1, Math.ceil((k.until - Date.now()) / 60000)); return [`한도 소진 (${k.why}) · 약 ${m >= 90 ? Math.round(m / 60) + '시간' : m + '분'} 뒤 자동 재시도`, 'rest']; }
    if (k.state === 'invalid') return [`키 오류 (${k.why}) · 삭제하고 새 키를 등록하십시오`, 'bad'];
    if (k.state === 'missing') return ['저장되지 않음 · 다시 등록해야 합니다 (이 PC는 암호화 저장 불가)', 'bad'];
    return [k.active ? '지금 사용 중' : '대기 중 (앞의 키가 한도에 걸리면 사용)', k.active ? 'use' : ''];
  };
  function renderKeys(v) {
    const root = $('#keys-all'); root.textContent = '';
    const labels = v._labels || {};
    let any = false;
    for (const prov of Object.keys(v)) {
      if (prov.startsWith('_')) continue;
      const list = v[prov] || [];
      if (!list.length) continue;
      any = true;
      const box = el('div', 'keybox');
      box.appendChild(el('div', 'kh', `${labels[prov] || prov} 키 ${list.length}개`));
      list.forEach((k, i) => {
        const row = el('div', 'krow');
        const nm = el('div', 'nm');
        const [txt, cls] = STATE_TXT(k);
        nm.append(document.createTextNode(`${i + 1}. ${k.label}  ····${k.last4}`), el('span', cls, txt));
        row.append(nm);
        if (i > 0) row.appendChild(btn('↑', 'chip', async () => renderKeys(await api.keysMove(k.id, -1))));
        if (i < list.length - 1) row.appendChild(btn('↓', 'chip', async () => renderKeys(await api.keysMove(k.id, 1))));
        if (k.state === 'cooldown' || k.state === 'invalid') row.appendChild(btn('다시 쓰기', 'chip', async () => renderKeys(await api.keysReset(k.id))));
        row.appendChild(btn('삭제', 'chip', async () => renderKeys(await api.keysRemove(k.id))));
        box.appendChild(row);
      });
      root.appendChild(box);
    }
    if (!any) root.appendChild(el('p', 'note', '등록된 키가 없습니다. 아래에 붙여넣어 등록하십시오.'));
  }
  const loadKeys = async () => renderKeys(await api.keysList());
  api.onKeysChanged(() => { if (visible($('#keys-all'))) loadKeys(); });
  $('#keys-add').addEventListener('click', async () => {
    const out = $('#keys-result');
    const text = $('#keys-bulk').value;
    if (!text.trim()) { out.textContent = '등록할 키를 붙여넣어 주십시오.'; return; }
    const r = await api.keysAdd(text, $('#keys-hint').value || null);
    $('#keys-bulk').value = '';
    const parts = [];
    if (r.added.length) { const by = {}; r.added.forEach((x) => { by[x.label] = (by[x.label] || 0) + 1; }); parts.push(`${r.added.length}개를 등록했습니다 (${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ')}).`); }
    if (r.skipped.length) parts.push('건너뜀: ' + r.skipped.map((s) => `${s.shown} (${s.why})`).join(', '));
    if (r.notPersisted) parts.push('⚠ 이 PC에서는 암호화 저장을 쓸 수 없어 키를 디스크에 저장하지 않았습니다. 이번 실행 동안만 사용됩니다.');
    out.textContent = parts.join(' ');
    loadKeys(); api.aiStatus().then(pet.setStatus);
  });
  $('#keys-reset').addEventListener('click', async () => { renderKeys(await api.keysReset(null)); api.aiStatus().then(pet.setStatus); });
  $('#set-test').addEventListener('click', async () => {
    const out = $('#test-result');
    out.textContent = '연결을 확인하는 중입니다…';
    const r = await api.aiTest();
    out.textContent = r.text;
    api.aiStatus().then(pet.setStatus);
  });
  $('#set-clearchat').addEventListener('click', async () => { await api.dataClear('chat'); });
  $('#set-clearall').addEventListener('click', async () => { const r = await api.dataClear('all'); if (r.ok) { await loadSettings(); refreshMcp(); } });
  $('#chat-size-reset').addEventListener('click', async () => { await api.chatSizeReset(); setNote.textContent = '다음에 대화창을 열 때 기본 크기로 돌아갑니다.'; });
  $('#set-new').addEventListener('click', async () => { await api.resetChat(); setNote.textContent = '새 대화를 시작했습니다. (대화창에서 확인하십시오)'; });


  // ── 눈 위치: 끄는 동안 바로 보이고, 놓으면 저장 ──
  let eyeT = null;
  const eyePreview = () => { showEyeVals(); clearTimeout(eyeT); eyeT = setTimeout(() => saveSettings(), 150); };      // 끄는 동안 캐릭터 눈에 바로 반영
  F.eyegap.addEventListener('input', eyePreview); F.eyedy.addEventListener('input', eyePreview);
  $('#eye-reset').addEventListener('click', () => { F.eyegap.value = 4; F.eyedy.value = 0; eyePreview(); saveSettings(); });

  // ── 이전 버전에서 가져오기 ──
  const MIG_ITEMS = [
    ['prefs', '설정 (연결 방식·모델·캐릭터 색/소품·눈 위치 등)'], ['notes', '빠른 메모'], ['todos', '할 일'], ['alarms', '알람'],
    ['mcp', 'MCP 서버 (키 포함)'], ['keys', 'API 키'], ['google', '구글 계정 연결'], ['chat', '대화 기록'],
  ];
  let migDir = '';
  const when = (t) => (t ? new Date(t).toLocaleString(window.appI18n && window.appI18n.getLanguage() === 'en' ? 'en-US' : 'ko-KR') : '');
  function migList(list) {
    const box = $('#mig-list'); box.textContent = '';
    if (!list.length) { note(box, '이 PC에서 이전 버전 폴더를 찾지 못했습니다. [폴더 직접 고르기]로 예전 데이터 폴더(settings.json 이 있는 곳)를 골라 주십시오. 보통 C:\\Users\\내이름\\AppData\\Roaming 아래에 있습니다.'); return; }
    for (const x of list) {
      const row = el('div', 'diag-item');
      const b = el('button', 'btn ghost', '선택'); b.type = 'button';
      b.addEventListener('click', () => migPreview(x.dir));
      row.append(document.createTextNode(`${x.name} · 마지막 사용 ${when(x.mtime)} `), b);
      box.appendChild(row);
    }
  }
  async function migPreview(dir) {
    migDir = dir; $('#mig-out').textContent = '';
    const r = await api.migPreview(dir);
    const checks = $('#mig-checks'); checks.textContent = '';
    if (!r.ok) { $('#mig-box').classList.add('hidden'); note($('#mig-out'), '⚠ ' + r.error, 'note'); return; }
    const c = r.counts;
    const info = { prefs: '', notes: c.notes + '개', todos: c.todos + '개', alarms: c.alarms + '개',
      mcp: c.mcp ? `${c.mcp}개 (${c.mcpNames.join(', ')})` : '없음',
      keys: c.keys ? `${c.keys}개` + (c.keysLocked ? ` · 읽지 못한 키 ${c.keysLocked}개` : '') : (c.keysLocked ? `읽지 못함 (${c.keysLocked}개)` : '없음'),
      google: c.google ? c.googleEmail : '없음', chat: c.chat + '개' };
    for (const [k, ko] of MIG_ITEMS) {
      const none = info[k] === '없음' || info[k] === '0개' || /^읽지 못함/.test(info[k]);
      const l = el('label', 'check'); const i = document.createElement('input'); i.type = 'checkbox'; i.value = k; i.checked = !none; i.disabled = none;
      l.append(i, document.createTextNode(` ${ko}${info[k] ? ' — ' + info[k] : ''}`)); checks.appendChild(l);
    }
    if (r.note) checks.appendChild(el('p', 'note', '⚠ ' + r.note));
    $('#mig-box').classList.remove('hidden');
  }
  $('#mig-find').addEventListener('click', async () => { $('#mig-box').classList.add('hidden'); $('#mig-out').textContent = ''; const l = await api.migFind(); migList(l); if (l.length === 1) migPreview(l[0].dir); });
  $('#mig-pick').addEventListener('click', async () => {
    const x = await api.migPick(); if (!x) return;
    if (x.error) { note($('#mig-out'), '⚠ ' + x.error); return; }
    migPreview(x.dir);
  });
  $('#mig-go').addEventListener('click', async () => {
    const sel = Object.fromEntries([...$('#mig-checks').querySelectorAll('input:checked')].map((i) => [i.value, true]));
    if (!Object.keys(sel).length) { note($('#mig-out'), '가져올 항목을 하나 이상 고르십시오.'); return; }
    const out = $('#mig-out'); note(out, '가져오는 중입니다…');
    const r = await api.migApply(migDir, sel);
    out.textContent = '';
    if (r.canceled) { note(out, '취소했습니다.'); return; }
    if (!r.ok) { note(out, '⚠ 가져오기에 실패했습니다: ' + (r.error || '알 수 없는 오류') + '\n해결: 설정 > 문제 해결 > 진단 실행, 또는 폴더의 log.txt 를 확인하십시오.', 'note'); return; }
    const NAMES = Object.fromEntries(MIG_ITEMS);
    const lines = Object.entries(r.added).map(([k, n]) => `✔ ${NAMES[k].split(' (')[0]}: ${n}개 추가`);
    if (r.skipped.keys) lines.push(`· 이미 등록되어 건너뛴 키 ${r.skipped.keys}개`);
    if (r.skipped.keysLocked) lines.push(`⚠ 암호를 풀지 못한 키 ${r.skipped.keysLocked}개 (직접 다시 등록해 주십시오)`);
    if (r.skipped.mcpSecrets) lines.push(`⚠ MCP 키를 풀지 못한 서버 ${r.skipped.mcpSecrets}개 (설정 > MCP · 구글에서 키를 다시 넣어 주십시오)`);
    for (const t of lines.length ? lines : ['새로 추가된 항목이 없습니다. (이미 있거나 비어 있음)']) out.appendChild(el('div', 'diag-item', t));
    await loadSettings(); refreshMcp();
    if (r.needsRestart) { const b = el('button', 'btn', '대화 기록 반영하려면 다시 시작'); b.type = 'button'; b.addEventListener('click', () => api.relaunch()); out.appendChild(b); }
  });
  $('#set-export').addEventListener('click', async () => { const r = await api.settingsExport(); const out = $('#mig-out'); if (r.ok) note(out, '저장했습니다: ' + r.path + '\n(API 키·MCP 키·구글 로그인 정보는 담기지 않습니다)'); else if (r.error) note(out, '⚠ ' + r.error); });

  // 문제 해결(진단)
  $('#diag-run').addEventListener('click', async () => {
    const box = $('#diag-out');
    note(box, '검사 중입니다… (네트워크 확인에 몇 초 걸릴 수 있습니다)');
    const list = await api.diag();
    box.textContent = '';
    for (const d of list) {
      const row = el('div', 'diag-item');
      row.append(el('span', d.ok ? 'ok' : 'bad', d.ok ? '✔ ' : '✖ '), document.createTextNode(d.label + (d.detail ? ` — ${d.detail}` : '')));
      if (!d.ok && d.fix) row.appendChild(el('span', 'fix', '해결: ' + d.fix));
      box.appendChild(row);
    }
  });


  // ═════════════ MCP: 직접 연결 · 안전성 확인 · 켜기/끄기 ═════════════
  const mcpRes = $('#mcp-results'), mcpInst = $('#mcp-installed');
  const DOT = { on: 'green', idle: 'green', connecting: 'amber', error: 'red', off: 'gray' };
  const STATE_KO = { on: '연결됨', idle: '준비됨(쓸 때 연결)', connecting: '연결 중', error: '오류', off: '꺼짐' };
  let mcpMaster = true;
  const openTools = new Set();

  async function refreshMcp() {
    const r = await api.mcpServers();
    mcpMaster = r.master;
    const list = r.servers;
    $('#mcp-master').textContent = mcpMaster ? 'MCP 전체 끄기' : 'MCP 전체 켜기';
    const on = list.filter((s) => s.status === 'on' || s.status === 'idle').length;
    $('#mcp-count').textContent = !mcpMaster ? 'MCP가 꺼져 있습니다' : list.length ? `서버 ${list.length}개 중 ${on}개 연결됨` : '연결된 MCP 없음';
    mcpInst.textContent = '';
    if (!list.length) mcpInst.appendChild(el('p', 'note', '아직 연결한 서버가 없습니다. 위에서 Google 계정으로 로그인하거나, 아래에서 검색해 연결하십시오.'));
    for (const s of list) {
      const row = el('div', 'srv');
      const nm = el('div', 'nm');
      const sub = el('span', 'sub', `${STATE_KO[s.status]}${s.status === 'on' || s.status === 'idle' ? ` · 도구 ${s.tools.length}개` : ''}${s.google ? ' · Google 로그인' : ''} · ${s.summary}`);
      sub.title = s.summary;
      nm.append(el('b', '', s.name), sub);
      if (s.status === 'error' && s.error) nm.appendChild(el('span', 'err', s.error));
      row.append(el('i', 'led ' + DOT[s.status]), nm);
      if (s.tools.length) row.appendChild(btn('도구', 'chip', () => { openTools.has(s.id) ? openTools.delete(s.id) : openTools.add(s.id); refreshMcp(); }));
      row.appendChild(btn(s.enabled ? '끄기' : '켜기', 'chip', async () => { await api.mcpToggle(s.id, !s.enabled); refreshMcp(); }));
      row.appendChild(btn('삭제', 'chip', async () => { await api.mcpRemove(s.id); openTools.delete(s.id); refreshMcp(); }));
      mcpInst.appendChild(row);
      if (openTools.has(s.id)) {
        const box = el('div', 'perms');
        for (const t of s.tools) {
          const flag = t.destructive ? ' · 삭제 가능' : t.readOnly ? ' · 읽기 전용' : ' · 쓰기 가능/미확인';
          box.appendChild(el('span', t.destructive ? 'high' : '', t.name + flag));
        }
        mcpInst.appendChild(box);
      }
    }
    return list;
  }
  $('#mcp-master').addEventListener('click', async () => { await api.mcpMaster(!mcpMaster); loadSettings(); refreshMcp(); });
  api.onMcpChanged(() => { refreshMcp(); loadSettings(); });
  setInterval(async () => {                      // 연결 중인 서버가 있을 때만 상태를 계속 갱신
    if (!visible($('#sec-mcp'))) return;
    const r = await api.mcpServers();
    if (r.servers.some((s) => s.status === 'connecting')) refreshMcp();
  }, 2500);


  // ═════════════ Google 계정으로 연결 (로그인 한 번으로 MCP 자동 연결) ═════════════
  const gState = $('#g-state'), gRes = $('#g-result'), gSvc = $('#g-svc');
  let gInfo = null, gBusy = false;
  const gChosen = () => [...gSvc.querySelectorAll('input:checked')].map((i) => i.dataset.key);
  async function refreshGoogle() {
    const s = gInfo = await api.gStatus();
    $('#g-setup').classList.toggle('hidden', s.configured);
    $('#g-logout').classList.toggle('hidden', !s.loggedIn);
    gState.textContent = s.loggedIn ? `로그인됨: ${s.email || 'Google 계정'} · 연결 ${s.services.length}개` : s.configured ? '준비되었습니다. 연결할 서비스를 고르고 로그인하십시오.' : '처음 한 번만 클라이언트 설정이 필요합니다.';
    $('#g-login').textContent = s.loggedIn ? '선택한 서비스로 적용' : 'Google 계정으로 로그인';
    $('#g-login').disabled = !s.configured || gBusy;
    const chosen = new Set(s.loggedIn ? s.services : s.catalog.filter((x) => x.on).map((x) => x.key));
    gSvc.textContent = '';
    for (const x of s.catalog) {
      const lab = el('label', 'check');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.key = x.key; cb.checked = chosen.has(x.key);
      lab.append(cb, document.createTextNode(' ' + x.name));
      gSvc.appendChild(lab);
    }
  }
  const gDone = (r) => {
    gBusy = false; $('#g-login').disabled = false;
    gRes.className = r.ok ? 'note' : 'note bad';
    gRes.textContent = r.ok ? `연결했습니다${r.email ? ` (${r.email})` : ''}. ${(r.notes || []).join(' ')}` : r.error || '실패했습니다.';
    refreshGoogle(); refreshMcp();
  };
  $('#g-open').addEventListener('click', () => api.gSetup());
  $('#g-import').addEventListener('click', async () => { const r = await api.gImport(); if (r.cancelled) return; gRes.className = r.ok ? 'note' : 'note bad'; gRes.textContent = r.ok ? '클라이언트를 저장했습니다. 이제 로그인하십시오.' : r.error; refreshGoogle(); });
  $('#g-save').addEventListener('click', async () => { const r = await api.gClient({ id: $('#g-id').value, secret: $('#g-secret').value }); gRes.className = r.ok ? 'note' : 'note bad'; gRes.textContent = r.ok ? '저장했습니다. 이제 로그인하십시오.' : r.error; if (r.ok) { $('#g-id').value = ''; $('#g-secret').value = ''; } refreshGoogle(); });
  $('#g-login').addEventListener('click', async () => {
    const keys = gChosen();
    if (!keys.length) { gRes.className = 'note bad'; gRes.textContent = '연결할 서비스를 하나 이상 고르십시오.'; return; }
    gBusy = true; $('#g-login').disabled = true;
    gRes.className = 'note'; gRes.textContent = '연결하는 중입니다…';
    if (gInfo && gInfo.loggedIn) {
      const r = await api.gApply(keys);                       // 이미 허용한 권한이면 로그인 없이 바로 적용
      if (!r.needLogin) { gDone(r); return; }
      gRes.textContent = '새 권한이 필요해 브라우저에서 로그인 창을 엽니다…';
    } else gRes.textContent = '브라우저에서 구글 로그인을 진행해 주십시오…';
    gDone(await api.gLogin(keys));
  });
  $('#g-logout').addEventListener('click', async () => { await api.gCancel(); gDone(await api.gLogout()); gRes.textContent = '로그아웃하고 Google 연결을 모두 지웠습니다.'; });

  // 안전성 확인 → 동의 → 연결 패널
  function buildInspect(box, info, makeSpec, option) {
    box.textContent = '';
    if (!info.ok) { box.appendChild(el('p', 'note bad', info.error)); return; }
    const head = el('div', 'row');
    head.append(el('span', 'risk ' + info.risk, info.summary));
    box.appendChild(head);
    const facts = el('div', 'facts');
    for (const [k, v] of info.facts) { const r = el('div'); r.append(el('span', '', k), document.createTextNode(v)); facts.appendChild(r); }
    if (info.repo) { const r = el('div'); r.append(el('span', '', '소스 코드'), document.createTextNode(info.repo)); facts.appendChild(r); }
    box.appendChild(facts);
    if (info.perms.length) {
      const p = el('div', 'perms');
      for (const x of info.perms) p.appendChild(el('span', x.level, '권한 추정: ' + x.label));
      box.appendChild(p);
    }
    const ul = el('ul', 'warns');
    for (const w of info.warnings) ul.appendChild(el('li', w.level, w.text));
    box.appendChild(ul);

    const envs = [];
    for (const e of (option && option.env) || []) {
      const lab = el('label', '', e.name + (e.required ? ' (필수)' : ' (선택)'));
      const inp = el('input'); inp.type = e.secret ? 'password' : 'text'; inp.autocomplete = 'off'; inp.spellcheck = false;
      lab.appendChild(inp); box.appendChild(lab); envs.push({ name: e.name, required: e.required, inp });
    }
    let token = null, pin = null;
    if (!option || option.kind === 'remote') {
      const lab = el('label', '', '접속 토큰 (필요한 서버만, 선택)');
      token = el('input'); token.type = 'password'; token.autocomplete = 'off'; token.spellcheck = false;
      lab.appendChild(token); box.appendChild(lab);
    }
    if (option && option.kind === 'npm' && info.pin && !/@[\w.-]+$/.test(option.identifier.replace(/^@/, ''))) {
      const lab = el('label', 'check');
      pin = el('input'); pin.type = 'checkbox'; pin.checked = true;
      lab.append(pin, document.createTextNode(` 버전 고정 (${info.pin}) — 권장`));
      box.appendChild(lab);
    }
    const cmd = el('code', 'cmd', '');
    box.appendChild(cmd);
    const ackLab = el('label', 'check');
    const ack = el('input'); ack.type = 'checkbox';
    ackLab.append(ack, document.createTextNode(' 위 내용을 확인했으며, 이 서버를 내 컴퓨터에 연결하는 데 동의합니다'));
    box.appendChild(ackLab);
    const out = el('p', 'note');
    function collect() {
      const spec = makeSpec();
      if (pin && pin.checked && spec.option) spec.option = { ...spec.option, identifier: `${spec.option.identifier}@${info.pin}` };
      spec.env = envs.map((x) => ({ name: x.name, required: x.required, value: x.inp.value.trim() }));
      if (token) spec.token = token.value.trim();
      return spec;
    }
    const go = btn('연결', 'btn', async () => {
      go.disabled = true; out.className = 'note'; out.textContent = '연결 중입니다. 처음에는 패키지를 내려받느라 1~2분 걸릴 수 있습니다…';
      const r = await api.mcpAdd({ ...collect(), ack: true });
      go.disabled = !ack.checked;
      if (!r.ok) { out.className = 'note bad'; out.textContent = '연결하지 못했습니다: ' + r.error; return; }
      if (r.server.status === 'error') { out.className = 'note bad'; out.textContent = '서버는 등록했지만 연결에 실패했습니다: ' + r.server.error; }
      else out.textContent = `연결되었습니다. 도구 ${r.server.tools.length}개를 사용할 수 있습니다.` + (r.replaced && r.replaced.length ? ` (같은 프로그램의 기존 연결 ${r.replaced.length}개는 하나만 남기도록 교체했습니다)` : '') + (r.secretsPersisted ? '' : ' (이 PC에서는 키를 저장하지 않으므로 다음 실행 때 다시 입력해야 합니다)');
      refreshMcp();
    });
    go.disabled = true;
    const refreshCmd = async () => { const p = await api.mcpPreview(collect()); cmd.textContent = p.ok ? p.text : '⚠ ' + p.error; };
    box.addEventListener('input', refreshCmd); box.addEventListener('change', refreshCmd);
    ack.addEventListener('change', () => { go.disabled = !ack.checked; });
    refreshCmd();
    box.append(go, out);
  }

  async function mcpSearch(q) {
    note(mcpRes, '검색 중입니다…');
    const r = await api.mcpSearch(q);
    if (!r.ok) { note(mcpRes, r.error, 'note bad'); return; }
    if (!r.servers.length) { note(mcpRes, '검색 결과가 없습니다. 다른 검색어를 입력하거나 아래 "주소·명령으로 직접 연결"을 사용하십시오.'); return; }
    mcpRes.textContent = '';
    for (const s of r.servers) {
      const card = el('div', 'card');
      card.append(el('div', 'nm', s.name + (s.version ? '  v' + s.version : '')), el('div', 'ds', s.description.slice(0, 160)));
      const act = el('div', 'row chips'), detail = el('div');
      card.append(act, detail);
      if (!s.options.length) act.appendChild(el('span', 'note', '바로 연결할 수 있는 방식이 없습니다.'));
      for (const o of s.options) {
        const label = o.kind === 'npm' ? '확인 후 연결 (npx)' : o.kind === 'pypi' ? '확인 후 연결 (uvx)' : '확인 후 연결 (원격)';
        act.appendChild(btn(label, 'btn', async () => {
          note(detail, '안전성 정보를 확인하는 중입니다…');
          const info = await api.mcpInspect({ server: s, option: o });
          buildInspect(detail, info, () => ({ short: s.short, name: s.name.split('/').pop(), option: { ...o } }), o);
        }));
      }
      mcpRes.appendChild(card);
    }
  }
  $('#mcp-form').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#mcp-q').value.trim(); if (q) mcpSearch(q); });
  $('#mcp-manual-go').addEventListener('click', async () => {
    const text = $('#mcp-manual').value.trim();
    if (!text) return;
    const box = $('#mcp-manual-box');
    note(box, '확인 중입니다…');
    const info = await api.mcpInspect({ manual: text });
    buildInspect(box, info, () => ({ manual: text }), null);
  });


  // ═════════════ 구역 전환 (왼쪽 메뉴) ═════════════
  const SECS = ['ai', 'notify', 'skills', 'pet', 'mcp', 'tools', 'search', 'privacy', 'migrate', 'diag', 'theme', 'language', 'about'];
  function showSec(name) {
    if (!SECS.includes(name)) name = 'ai';
    document.querySelectorAll('#nav button[data-sec]').forEach((b) => b.classList.toggle('on', b.dataset.sec === name));
    for (const s of SECS) $('#sec-' + s).classList.toggle('hidden', s !== name);
    $('#main').scrollTop = 0;
    if (name === 'ai') loadKeys();
    if (name === 'mcp') { refreshMcp(); refreshGoogle(); }
    if (name === 'notify') loadNotify();
    if (name === 'theme') loadTheme();
    if (name === 'skills') loadSkills();
    if (name === 'tools') loadHotkeys();
    if (name === 'search') loadFileSearch();
    if (name === 'about') loadAbout();
  }
  document.querySelectorAll('#nav button[data-sec]').forEach((b) => b.addEventListener('click', () => showSec(b.dataset.sec)));
  api.onSection((s) => showSec(s || 'ai'));
  api.onAiStatus(pet.setStatus);
  api.aiStatus().then(pet.setStatus).catch(() => {});

  // ═════════════ 알림 · 방해 금지 ═════════════
  const NT = {
    on: $('#nt-on'), sound: $('#nt-sound'), speak: $('#nt-speak'), ttl: $('#nt-ttl'), toast: $('#nt-toast'), qOn: $('#nt-q-on'), qFrom: $('#nt-q-from'), qTo: $('#nt-q-to'),
    place: $('#nt-place'), snooze: $('#nt-snooze'), soundType: $('#nt-soundtype'), volume: $('#nt-volume'), focusQ: $('#nt-focusq'), autoQ: $('#nt-autoq'),
  };
  const ALLOW = [['gmail', '📧', 'Gmail'], ['calendar', '📅', '캘린더'], ['sysalert', '🔋', '시스템 경고'], ['weather', '🌤', '날씨'], ['briefing', '🌅', '아침 브리핑'], ['habits', '💧', '습관 알림'], ['folders', '📁', '폴더 감시'], ['rss', '📰', 'RSS'], ['dday', '🎂', 'D-day']];
  const allowBox = () => $('#nt-allow');
  function buildAllow(sel) {
    const box = allowBox();
    if (!box.children.length) {
      for (const [id, ic, name] of ALLOW) {
        const l = el('label', 'check'), i = document.createElement('input');
        i.type = 'checkbox'; i.dataset.src = id;
        i.addEventListener('change', saveNotify);
        l.append(i, el('span', '', ic), el('span', '', name));
        box.appendChild(l);
      }
    }
    for (const i of box.querySelectorAll('input')) i.checked = sel.includes(i.dataset.src);
  }
  const pickedAllow = () => [...allowBox().querySelectorAll('input:checked')].map((i) => i.dataset.src);
  const hm = (t) => new Date(t).toLocaleTimeString(window.appI18n && window.appI18n.getLanguage() === 'en' ? 'en-US' : 'ko-KR', { hour: '2-digit', minute: '2-digit' });
  async function loadNotify() {
    const n = await api.notifyGet();
    NT.on.checked = n.on !== false; NT.sound.checked = !!n.sound; NT.speak.checked = !!n.speak; NT.ttl.value = n.ttl; NT.toast.value = n.toast;
    NT.qOn.checked = !!n.quiet.on; NT.qFrom.value = n.quiet.from; NT.qTo.value = n.quiet.to;
    NT.place.value = n.place || 'bottom-right'; NT.snooze.value = String(n.snoozeMin != null ? n.snoozeMin : 10);
    NT.soundType.value = n.soundType || 'chime'; NT.volume.value = n.volume != null ? n.volume : 60;
    NT.focusQ.checked = n.focusQuiet !== false; NT.autoQ.checked = !!n.autoQuiet; buildAllow(n.allow || []);
    renderDnd(); renderNtHist();
  }
  async function saveNotify() {
    await api.notifySave({ on: NT.on.checked, sound: NT.sound.checked, speak: NT.speak.checked, ttl: Number(NT.ttl.value), toast: NT.toast.value, quiet: { on: NT.qOn.checked, from: NT.qFrom.value, to: NT.qTo.value },
      place: NT.place.value, snoozeMin: Number(NT.snooze.value), soundType: NT.soundType.value, volume: Number(NT.volume.value), focusQuiet: NT.focusQ.checked, autoQuiet: NT.autoQ.checked, allow: pickedAllow() });
    $('#nt-note').textContent = '저장했습니다.'; renderDnd();
  }
  Object.values(NT).forEach((e) => e.addEventListener('change', saveNotify));
  $('#nt-sound-test').addEventListener('click', () => { if (window.appSound) window.appSound.play(NT.soundType.value, Number(NT.volume.value)); });   // 저장하지 않고 지금 고른 소리·크기로 미리듣기
  async function renderDnd() {
    const st = await api.notifyState();
    $('#nt-dnd-state').textContent = st.quiet ? '지금 방해 금지 중입니다.' + (st.dndUntil > Date.now() ? ` (${hm(st.dndUntil)}까지)` : '') : '지금은 알림을 받고 있습니다.';
  }
  const dnd = (v) => async () => { await api.notifyDnd(v); renderDnd(); };
  $('#nt-dnd-on').addEventListener('click', dnd(true)); $('#nt-dnd-off').addEventListener('click', dnd(false));
  for (const m of [30, 60, 180]) $('#nt-dnd-' + m).addEventListener('click', dnd(m));
  $('#nt-test').addEventListener('click', async () => { await api.notifyTest(); $('#nt-note').textContent = '알림이 뜬 곳을 확인하십시오. (방해 금지 중이어도 테스트는 표시됩니다)'; setTimeout(renderNtHist, 600); });
  async function renderNtHist() {
    const box = $('#nt-hist'), list = await api.notifyHistory();
    box.textContent = '';
    if (!list.length) box.appendChild(el('p', 'note', '아직 알림이 없습니다.'));
    for (const h of list.slice(0, 40)) {
      const row = el('div', 'nt-item'), tx = el('div', 'tx', `${h.title}${h.lines.length ? '\n' + h.lines.slice(0, 3).join('\n') : ''}`);
      row.append(el('span', 'ic', h.icon), tx, el('span', 'tm', hm(h.ts)));
      box.appendChild(row);
    }
  }
  $('#nt-clear').addEventListener('click', async () => { await api.notifyClear(); renderNtHist(); });

  // ═════════════ 스킬 ═════════════
  let SK = [], TRIG = {}, CS = [];
  async function loadSkills() { [SK, TRIG, CS] = await Promise.all([api.skillsList(), api.skillsTriggers(), api.skillsCustomList()]); renderSkills(); renderCustom(); }
  function fieldEl(f, v) {                        // 스킬이 선언한 항목(f)을 입력칸으로 바꿈
    let inp;
    if (f.type === 'bool') { inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!v; }
    else if (f.type === 'textarea') { inp = document.createElement('textarea'); inp.rows = 4; inp.value = v; inp.spellcheck = false; }
    else if (f.type === 'select') { inp = document.createElement('select'); for (const [val, name] of f.options) { const o = document.createElement('option'); o.value = val; o.textContent = name; inp.appendChild(o); } inp.value = v; }
    else { inp = document.createElement('input'); inp.type = f.type === 'number' ? 'number' : f.type === 'time' ? 'time' : 'text'; inp.value = v; inp.spellcheck = false; if (f.type === 'number') { inp.min = f.min; inp.max = f.max; inp.className = 'narrow'; } }
    inp.dataset.key = f.key;
    const lab = el('label', f.type === 'bool' ? 'check' : '');
    if (f.type === 'bool') lab.append(inp, document.createTextNode(' ' + f.label)); else lab.append(document.createTextNode(f.label), inp);
    if (f.hint) lab.appendChild(el('span', 'hint', f.hint));
    return lab;
  }
  function readCard(card, s) {
    const v = { on: s.manual ? true : card.querySelector('.switch input') ? card.querySelector('.switch input').checked : false };
    for (const f of s.fields) { const i = card.querySelector(`[data-key="${f.key}"]`); if (i) v[f.key] = f.type === 'bool' ? i.checked : i.value; }
    return v;
  }
  function paintStatus(card, s) {
    const st = card.querySelector('.sk-status'); if (!st) return;
    const state = s.values.on || s.manual ? (s.status.state || 'wait') : 'off';
    st.className = 'sk-status ' + state;
    st.textContent = s.manual ? (s.status.text || '준비됨') : s.values.on ? (s.status.text || '확인 준비 중…') : '꺼짐';
    card.classList.toggle('on', !!s.values.on);
  }
  function skillCard(s) {
    const card = el('div', 'skill'); card.dataset.id = s.id;
    const head = el('div', 'sk-head'); head.appendChild(el('span', 'sk-ic', s.icon));
    const nm = el('div', 'sk-name'); nm.appendChild(el('b', '', s.name)); head.appendChild(nm);
    if (!s.manual) {
      const sw = el('label', 'switch'); const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!s.values.on; sw.append(cb, document.createElement('i')); head.appendChild(sw);
      cb.addEventListener('change', () => saveSkill(card, s));
    }
    card.appendChild(head);
    card.appendChild(el('div', 'sk-desc', s.desc));
    if (!s.needOk) card.appendChild(el('div', 'sk-warn', '⚠ ' + s.needMsg));
    card.appendChild(el('div', 'sk-status', ''));
    const det = document.createElement('details'); det.appendChild(el('summary', '', '설정'));
    const body = el('div', 'sk-body');
    for (const f of s.fields) body.appendChild(fieldEl(f, s.values[f.key]));
    const act = el('div', 'sk-actions'), out = el('span', 'note sk-result', '');
    act.append(btn('저장', 'btn', () => saveSkill(card, s)), btn(s.manual ? '예시 알림 보기' : '지금 확인 · 테스트', 'btn ghost', async () => { out.textContent = '확인 중…'; await saveSkill(card, s, true); const r = await api.skillsTest(s.id); out.textContent = (r.ok ? '✔ ' : '✖ ') + r.text; }), out);
    body.appendChild(act); det.appendChild(body); card.appendChild(det);
    det.addEventListener('change', () => { clearTimeout(card._t); card._t = setTimeout(() => saveSkill(card, s), 500); });
    paintStatus(card, s);
    return card;
  }
  async function saveSkill(card, s, quiet) {
    const r = await api.skillsSave(s.id, readCard(card, s));
    if (r) { const i = SK.findIndex((x) => x.id === s.id); if (i >= 0) SK[i] = r; Object.assign(s, r); paintStatus(card, s); }
    if (!quiet) { const o = card.querySelector('.sk-result'); if (o) o.textContent = '저장했습니다.'; }
  }
  function renderSkills() { const box = $('#sk-list'); box.textContent = ''; for (const s of SK) box.appendChild(skillCard(s)); }
  api.onSkillsChanged(async () => {               // 상태 줄만 새로 그림 (입력 중인 칸은 건드리지 않음)
    if ($('#sec-skills').classList.contains('hidden')) return;
    SK = await api.skillsList();
    for (const s of SK) { const c = document.querySelector(`.skill[data-id="${s.id}"]`); if (c) paintStatus(c, s); }
    if ($('#sk-editor').classList.contains('hidden')) { CS = await api.skillsCustomList(); renderCustom(); }
  });

  // ── 내 스킬 ──
  const ED = { icon: $('#sk-ed-icon'), name: $('#sk-ed-name'), desc: $('#sk-ed-desc'), prompt: $('#sk-ed-prompt'), trigger: $('#sk-ed-trigger'), at: $('#sk-ed-at'), out: $('#sk-ed-out'), ai: $('#sk-ed-ai'), en: $('#sk-ed-en') };
  let editing = null, delArmed = false;
  function renderCustom() {
    const box = $('#sk-custom'); box.textContent = '';
    if (!CS.length) box.appendChild(el('p', 'note', '아직 만든 스킬이 없습니다.'));
    for (const c of CS) {
      const row = el('div', 'cs-item'), nm = el('div', 'nm', `${c.icon} ${c.name}`);
      nm.appendChild(el('small', '', `${TRIG[c.trigger.type] || ''}${c.trigger.type === 'daily' ? ' ' + c.trigger.at : ''}${c.dir ? ' · 가져온 스킬' : ''}${c.enabled ? '' : ' · 꺼짐'}`));
      row.append(nm, btn('편집', 'btn ghost', () => openEditor(c)), btn('실행', 'btn ghost', async () => { const r = await api.skillsCustomRun(c.id); $('#sk-note').textContent = r.ok ? '실행했습니다. 결과는 말풍선(또는 대화창)에 나옵니다.' : '실패: ' + r.text; }));
      box.appendChild(row);
    }
  }
  function openEditor(c) {
    editing = c || { id: '', icon: '🧩', name: '', desc: '', prompt: '', trigger: { type: 'manual', at: '09:00' }, out: 'bubble', useAI: true, enabled: true };
    if (!ED.trigger.options.length) for (const [k, v] of Object.entries(TRIG)) { const o = document.createElement('option'); o.value = k; o.textContent = v; ED.trigger.appendChild(o); }
    $('#sk-ed-title').textContent = c ? `편집: ${c.name}` : '새 스킬';
    ED.icon.value = editing.icon; ED.name.value = editing.name; ED.desc.value = editing.desc; ED.prompt.value = editing.prompt;
    ED.trigger.value = editing.trigger.type; ED.at.value = editing.trigger.at || '09:00'; ED.out.value = editing.out; ED.ai.checked = editing.useAI; ED.en.checked = editing.enabled;
    $('#sk-ed-at-row').classList.toggle('hidden', ED.trigger.value !== 'daily');
    $('#sk-ed-del').classList.toggle('hidden', !editing.id); $('#sk-ed-result').textContent = ''; delArmed = false; $('#sk-ed-del').textContent = '삭제';
    $('#sk-editor').classList.remove('hidden'); $('#sk-editor').scrollIntoView({ block: 'nearest' });
  }
  ED.trigger.addEventListener('change', () => $('#sk-ed-at-row').classList.toggle('hidden', ED.trigger.value !== 'daily'));
  const edPayload = () => ({ id: editing.id, icon: ED.icon.value || '🧩', name: ED.name.value, desc: ED.desc.value, prompt: ED.prompt.value, trigger: { type: ED.trigger.value, at: ED.at.value }, out: ED.out.value, useAI: ED.ai.checked, enabled: ED.en.checked, dir: editing.dir });
  async function saveEditor() {
    const r = await api.skillsCustomSave(edPayload());
    if (!r.ok) { $('#sk-ed-result').textContent = '⚠ ' + r.error; return null; }
    editing = r.skill; CS = await api.skillsCustomList(); renderCustom(); $('#sk-ed-title').textContent = `편집: ${editing.name}`; $('#sk-ed-del').classList.remove('hidden');
    $('#sk-ed-result').textContent = '저장했습니다.'; return editing;
  }
  $('#sk-new').addEventListener('click', () => openEditor(null));
  $('#sk-ed-save').addEventListener('click', saveEditor);
  $('#sk-ed-cancel').addEventListener('click', () => $('#sk-editor').classList.add('hidden'));
  $('#sk-ed-run').addEventListener('click', async () => { const s = await saveEditor(); if (!s) return; $('#sk-ed-result').textContent = '실행 중…'; const r = await api.skillsCustomRun(s.id); $('#sk-ed-result').textContent = r.ok ? '✔ 실행했습니다. 결과는 말풍선(또는 대화창)에 나옵니다.' : '✖ ' + r.text; });
  $('#sk-ed-del').addEventListener('click', async () => {
    if (!delArmed) { delArmed = true; $('#sk-ed-del').textContent = '정말 삭제'; return; }
    await api.skillsCustomRemove(editing.id); $('#sk-editor').classList.add('hidden'); CS = await api.skillsCustomList(); renderCustom();
  });
  $('#sk-import').addEventListener('click', async () => {
    const r = await api.skillsImport();
    if (r.canceled) return;
    $('#sk-note').textContent = r.ok ? `가져왔습니다: ${r.added.join(', ')} (스크립트는 실행하지 않고 SKILL.md 지침만 사용합니다)` : '⚠ ' + r.error;
    if (r.ok) { CS = await api.skillsCustomList(); renderCustom(); }
  });

  // ═════════════ AI 파일 검색 설정 ═════════════
  const fsSize = (b) => {
    if (!b || b <= 0) return '-';
    const u = ['B', 'KB', 'MB', 'GB'];
    let i = 0, v = b;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i ? v.toFixed(1) : Math.round(v)) + ' ' + u[i];
  };
  async function refreshFsStatus() {
    const box = $('#fs-set-stat');
    box.textContent = '상태 확인 중…';
    const st = await api.fsStatus();
    box.textContent = '';
    const line = (k, v, cls) => {
      const d = el('div');
      const sp = el('span', '', k);
      const val = el('b', cls || '', v);
      val.style.fontWeight = '400';
      val.style.wordBreak = 'break-all';
      d.append(sp, val);
      box.appendChild(d);
    };
    if (st.ok) {
      line('상태', '● 연결됨', 'ok');
      line('전체 항목', `${st.total.toLocaleString()}개 (파일 ${st.files.toLocaleString()} · 폴더 ${st.folders.toLocaleString()})`);
      line('DB 용량', fsSize(st.size));
      line('API 키', st.hasNeighborKey ? 'AI_FileSearch 키 자동 감지됨' : '클로드 비서 Gemini 키 사용 (없으면 키워드 검색)');
      line('런처', `검색 앱 ${st.hasApp ? '○' : '✕'} · 미니 검색바 ${st.hasQuick ? '○' : '✕'}`);
    } else {
      line('상태', '✕ ' + (st.error || 'index.db를 찾을 수 없음'), 'bad');
    }
    line('경로', st.dbPath || '');
  }
  async function loadFileSearch() {
    const c = await api.fsGet();
    $('#fs-set-db').value = c.dbPath || '';
    $('#fs-set-mode').value = c.mode || 'hybrid';
    $('#fs-set-topn').value = String(c.topN || 20);
    $('#fs-set-note').textContent = '';
    refreshFsStatus();
  }
  $('#fs-set-pick').addEventListener('click', async () => {
    const p = await api.fsPickDb();
    if (p) { $('#fs-set-db').value = p; $('#fs-set-note').textContent = '저장 버튼을 눌러 적용하십시오.'; }
  });
  $('#fs-set-save').addEventListener('click', async () => {
    await api.fsSave({
      dbPath: $('#fs-set-db').value.trim(),
      mode: $('#fs-set-mode').value,
      topN: Number($('#fs-set-topn').value),
    });
    $('#fs-set-note').textContent = '저장했습니다.';
    refreshFsStatus();
  });
  $('#fs-set-refresh').addEventListener('click', refreshFsStatus);
  $('#fs-set-quick').addEventListener('click', async () => {
    const r = await api.fsQuick();
    $('#fs-set-note').textContent = r && r.ok ? '미니 검색바를 실행했습니다.' : '⚠ ' + ((r && r.error) || '실행 실패');
  });
  $('#fs-set-launch').addEventListener('click', async () => {
    const r = await api.fsLaunch();
    $('#fs-set-note').textContent = r && r.ok ? 'AI 파일 검색 앱을 실행했습니다.' : '⚠ ' + ((r && r.error) || '실행 실패');
  });
  $('#fs-set-testform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#fs-set-q').value.trim();
    if (!q) return;
    $('#fs-set-tres').textContent = '검색 중…';
    const r = await api.fsSearch({ query: q, mode: $('#fs-set-mode').value, topN: 10 });
    const box = $('#fs-set-tlist'); box.textContent = '';
    if (!r || !r.ok) { $('#fs-set-tres').textContent = '⚠ ' + ((r && r.error) || '검색 실패'); return; }
    const list = r.results || [];
    $('#fs-set-tres').textContent = `${list.length}개 결과 · ${r.elapsed}초${r.note ? ' (' + r.note + ')' : ''}`;
    for (const item of list) {
      const row = el('div', 'list-item');
      const tx = el('div', 'txt', `${item.kind === 'folder' ? '📁' : '📄'} ${item.name}  —  ${item.path}`);
      tx.title = item.path;
      row.append(tx, btn('열기', 'chip', () => api.fsOpen(item.path)), btn('폴더', 'chip', () => api.fsReveal(item.path)));
      box.appendChild(row);
    }
  });

  // ═════════════ 단축키 · 정보 ═════════════
  const HK = { chat: $('#hk-chat'), clip: $('#hk-clip'), settings: $('#hk-settings') };
  async function loadHotkeys() { const h = await api.hotkeysGet(); for (const k of Object.keys(HK)) HK[k].value = h[k] || ''; }
  $('#hk-save').addEventListener('click', async () => {
    const r = await api.hotkeysSet({ chat: HK.chat.value.trim(), clip: HK.clip.value.trim(), settings: HK.settings.value.trim() });
    const bad = Object.keys(HK).filter((k) => HK[k].value.trim() && r[k] === false && !(k === 'clip'));
    $('#hk-note').textContent = bad.length ? `⚠ 등록하지 못한 단축키: ${bad.join(', ')} (다른 프로그램이 쓰고 있거나 형식이 틀림)` : '적용했습니다.' + (HK.clip.value.trim() && r.clip === false ? ' (클립보드 AI 단축키는 스킬을 켜야 등록됩니다)' : '');
  });
  async function loadAbout() {
    const i = await api.appInfo();
    $('#ab-info').textContent = `버전 ${i.version} · Electron ${i.electron} · ${i.platform}\n데이터 폴더: ${i.userData}\n오류 기록: ${i.log}${i.packaged ? '' : '\n(개발 모드로 실행 중)'}`;
    $('#ab-info').style.whiteSpace = 'pre-wrap'; $('#ver').textContent = 'v' + i.version;
  }
  $('#ab-data').addEventListener('click', () => api.openData());
  $('#ab-log').addEventListener('click', () => api.openLog());

  // ═════════════ 시작할 때 ═════════════
  loadSettings();
  loadAbout();
  showSec(new URLSearchParams(location.search).get('s') || 'ai');
})();

// 전체화면 버튼 (다시 누르면 원래 크기)
document.getElementById('btn-full').addEventListener('click', async (e) => { e.target.textContent = (await window.api.toggleFull()) ? '🗗 원래 크기' : '⛶ 전체화면'; });
