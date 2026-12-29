// 대화창 안의 추가 기능: 버튼 줄 · 슬래시 명령 · 그림 첨부 · 말하기 · 카드
(() => {
  const api = window.api, pet = window.__pet;
  const $ = (s) => document.querySelector(s);
  const form = $('#composer'), input = $('#input'), log = $('#log');
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const T = (ko, en) => (window.appI18n && window.appI18n.getLanguage() === 'ko' ? ko : en);
  const call = async (name, arg) => { const r = await api.addon(name, arg); if (!r.ok) throw new Error(r.error); return r.value; };
  const fail = (e) => pet.addMsg('err', e.message);
  const button = (label, fn, title = '') => {
    const b = el('button', { type: 'button', textContent: label, title });
    b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { fail(e); } b.disabled = false; };
    return b;
  };
  const card = (title, ...kids) => pet.addCard(el('div', { className: 'ax-card' }, el('b', { textContent: title }), ...kids));
  const scroll = () => { log.scrollTop = log.scrollHeight; };

  // ── 그림 첨부 (자른 화면 · 붙여넣기 · 끌어다 놓기) ──
  let shot = null, busy = false;
  const att = el('div', { className: 'ax-att hidden' });
  const thumb = el('img');
  att.append(thumb, el('span', { textContent: T('질문을 적고 Enter (비워도 됩니다)', 'Type a question and press Enter (optional)') }), button('✕', async () => attach(null), T('첨부 지우기', 'Remove attachment')));
  function attach(url) {
    shot = url; att.classList.toggle('hidden', !url);
    if (url) { thumb.src = url; input.focus(); }
  }
  async function askShot(q) {
    if (busy) return;
    const url = shot;
    busy = true; attach(null); input.value = '';
    pet.addMsg('user', `🖼 ${q || T('이 화면 설명해 줘', 'Explain this screen')}`, true);
    const wait = pet.addMsg('note', T('그림을 보는 중입니다…', 'Looking at the image…'));
    try { pet.addMsg('bot', await call('ask', { url, q }), true); }
    catch (e) { fail(e); attach(url); input.value = q; }
    wait.remove(); busy = false;
  }
  form.addEventListener('submit', (e) => {          // 첨부가 있으면 일반 대화보다 먼저 처리
    const q = input.value.trim();
    if (!shot || q.startsWith('/')) return;
    e.preventDefault(); e.stopImmediatePropagation(); askShot(q);
  }, true);
  function takeFile(file) {
    if (!file || !/^image\//.test(file.type) || file.size > 10e6) return false;
    const r = new FileReader();
    r.onload = () => attach(r.result);
    r.readAsDataURL(file);
    return true;
  }
  input.addEventListener('paste', (e) => { if (takeFile([...e.clipboardData.files][0])) e.preventDefault(); });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); });

  // ── 말하기 ──
  let rec = null;
  async function talk() {
    if (rec) { rec.stop(); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { throw new Error(T('마이크를 사용할 수 없습니다. 윈도우 설정의 마이크 권한을 확인해 주십시오.', 'Microphone unavailable. Check the microphone permission in Windows settings.')); }
    const chunks = [], r = new MediaRecorder(stream, { mimeType: 'audio/webm' });
    rec = r;
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); rec = null; mic.textContent = T('🎤 말하기', '🎤 Talk'); mic.classList.remove('rec');
      const wait = pet.addMsg('note', T('알아듣는 중입니다…', 'Listening to what you said…'));
      try {
        const x = await call('voice', await new Blob(chunks).arrayBuffer());
        pet.addMsg('user', '🎤 ' + x.said, true); pet.addMsg('bot', x.answer, true);
      } catch (e) { fail(e); }
      wait.remove();
    };
    r.start(); mic.textContent = T('■ 다 말했어요', '■ Done talking'); mic.classList.add('rec');
    setTimeout(() => { if (r.state === 'recording') r.stop(); }, 60000);
  }

  // ── 카드들 ──
  async function guide(text) {
    const q = typeof text === 'string' ? text : input.value.trim();
    if (!q) { input.value = '/길잡이 '; input.focus(); pet.addMsg('note', T('하고 싶은 일을 이어서 적고 Enter 를 누르세요. 예: /길잡이 블루투스 켜기', 'Type what you want to do and press Enter. e.g. /길잡이 turn on Bluetooth')); return; }
    input.value = '';
    const out = el('div', { textContent: T('화면을 보는 중…', 'Looking at the screen…') });
    const run = async (goal) => {
      try { const r = await call('guide', goal); out.textContent = (r.done ? '✅ ' : '👉 ') + r.say; }
      catch (e) { out.textContent = '⚠ ' + e.message; }
      scroll();
    };
    card(T(`화면 길잡이: ${q}`, `Screen guide: ${q}`), out, button(T('다음 단계', 'Next step'), () => run('')), button(T('표시 지우기', 'Clear marker'), () => call('endGuide')));
    await run(q);
  }
  async function files() {
    const p = await call('plan');
    const checks = p.files.map((f) => el('input', { type: 'checkbox', checked: f.kind !== 'Installers', value: f.name }));
    const rows = p.files.map((f, i) => el('label', { className: 'ax-row' }, checks[i], el('span', { textContent: f.name, title: f.name }), '→ ' + f.kind));
    const out = el('div', { textContent: p.files.length ? '' : T('정리할 파일이 없습니다.', 'Nothing to tidy.') });
    const btns = [];
    if (p.files.length) btns.push(button(T('선택한 파일 옮기기', 'Move selected'), async (b) => { const r = await call('move', checks.filter((c) => c.checked).map((c) => c.value)); out.textContent = T(`${r.n}개를 옮겼습니다.`, `Moved ${r.n} file(s).`) + (r.failed.length ? T(' 실패: ', ' Failed: ') + r.failed.join(', ') : ''); b.remove(); btns.push(undo); out.after(undo); }));
    const undo = button(T('되돌리기', 'Undo'), async () => { const r = await call('undo'); out.textContent = T(`${r.n}개를 되돌렸습니다.`, `Restored ${r.n} file(s).`) + (r.left ? T(` ${r.left}개는 되돌리지 못했습니다.`, ` ${r.left} could not be restored.`) : ''); });
    if (p.undo) btns.push(undo);
    card(T('🗂 다운로드 정리', '🗂 Tidy Downloads'), ...rows, ...btns, out);
  }
  async function slow() {
    const out = el('div', { textContent: T('1~2초 동안 확인 중…', 'Checking for a second or two…') });
    card(T('🐢 PC 느림 진단', '🐢 Why is my PC slow?'), out);
    let r;
    try { r = await call('processes'); } catch (e) { out.textContent = '⚠ ' + e.message; return; }
    out.textContent = T(`메모리 ${r.ram}% 사용 중`, `Memory in use: ${r.ram}%`);
    for (const p of r.list) {
      const row = el('div', { className: 'ax-row' }, el('span', { textContent: p.name }), `CPU ${p.cpu.toFixed(0)}% · ${p.mb.toFixed(0)}MB`);
      if (!p.locked) row.append(button(T('끄기', 'Close'), async () => { if (await call('kill', p.name)) row.remove(); }));
      out.parentNode.append(row);
    }
    scroll();
  }
  async function sets() {
    const list = el('div'), name = el('input', { type: 'text', placeholder: T('이름 (예: 숙제 모드)', 'Name (e.g. Study mode)') });
    const items = el('textarea', { rows: 3, placeholder: T('한 줄에 하나: 사이트 주소나 파일·프로그램 경로', 'One per line: website address or file/program path') });
    const draw = async () => {
      list.textContent = '';
      for (const s of await call('sets')) {
        list.append(el('div', { className: 'ax-row' }, el('span', { textContent: `${s.name} (${s.items.length})` }),
          button(T('열기', 'Open'), async () => pet.addMsg('note', await call('runSet', s.name))),
          button(T('수정', 'Edit'), async () => { name.value = s.name; items.value = s.items.join('\n'); })));
      }
    };
    card(T('🚀 작업 세트', '🚀 Work sets'), list, name, items, button(T('저장 (내용을 비우면 삭제)', 'Save (empty list deletes)'), async () => { await call('saveSet', { name: name.value, items: items.value }); name.value = items.value = ''; await draw(); }));
    await draw(); scroll();
  }
  const exportChat = async () => {
    const text = [...log.querySelectorAll('.msg.user, .msg.bot')].map((m) => (m.classList.contains('user') ? T('나: ', 'Me: ') : T('비서: ', 'Pet: ')) + m.firstChild.textContent).join('\r\n\r\n');
    const p = await call('save', text);
    if (p) pet.addMsg('note', T('저장했습니다: ', 'Saved: ') + p);
  };

  // ── 버튼 줄 (언어가 바뀌면 다시 그림) ──
  let mic = el('button');
  const acts = { guide, snip: () => call('snip'), voice: talk, files, slow, sets };
  const bar = el('div', { className: 'ax-bar' });
  function drawBar() {
    mic = button(T('🎤 말하기', '🎤 Talk'), talk, 'Ctrl+Alt+V');
    bar.replaceChildren(mic, button(T('✂ 화면질문', '✂ Snip'), acts.snip, 'Ctrl+Alt+S'), button(T('👉 길잡이', '👉 Guide'), () => guide(), 'Ctrl+Alt+G'),
      button(T('🗂 정리', '🗂 Tidy'), files), button(T('🐢 진단', '🐢 Slow PC'), slow), button(T('🚀 작업', '🚀 Sets'), sets), button(T('💾 저장', '💾 Save'), exportChat));
  }
  form.before(bar, att);
  Promise.resolve(window.appI18n && window.appI18n.ready).then(drawBar);
  api.onLanguageChanged(() => setTimeout(drawBar, 100));

  // ── 슬래시 명령 ──
  const cmds = { '/말하기': () => talk(), '/화면': () => call('snip'), '/길잡이': (a) => guide(a), '/정리': files, '/느림': slow, '/작업': sets, '/저장': exportChat };
  // panels.js 는 명령 처리기를 __pet.handle 에 두는데 chat.js 는 __panels.handle 을 찾아서, 여기서 이어 줌
  window.__panels = { handle: (text) => {
    const [c, ...rest] = text.split(' ');
    if (!Object.prototype.hasOwnProperty.call(cmds, c)) return pet.handle(text);
    Promise.resolve(cmds[c](rest.join(' ').trim())).catch(fail);
    return true;
  } };

  // ── 답변 복사 · ↑ 이전 입력 · 글자 크기 ──
  const addCopy = (m) => {
    if (!m.classList || !m.classList.contains('bot') || m.querySelector('.ax-copy')) return;
    const text = m.textContent;
    const b = el('button', { type: 'button', className: 'ax-copy', textContent: '⧉', title: T('복사', 'Copy') });
    b.onclick = () => { api.copyText(text); b.textContent = '✓'; setTimeout(() => { b.textContent = '⧉'; }, 1200); };
    m.append(b);
  };
  log.querySelectorAll('.msg.bot').forEach(addCopy);
  new MutationObserver((list) => list.forEach((x) => x.addedNodes.forEach(addCopy))).observe(log, { childList: true });
  const past = []; let at = 0;
  form.addEventListener('submit', () => { const v = input.value.trim(); if (v) { past.push(v); at = past.length; } }, true);
  input.addEventListener('keydown', (e) => {
    if (!$('#slash-menu').classList.contains('hidden') || e.isComposing) return;
    if (e.key === 'ArrowUp' && (!input.value || input.value === past[at]) && at > 0) { e.preventDefault(); input.value = past[--at]; }
    else if (e.key === 'ArrowDown' && at < past.length && input.value === past[at]) { e.preventDefault(); input.value = past[++at] || ''; }
  });
  let zoom = 1;
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || !['=', '+', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    zoom = e.key === '0' ? 1 : Math.min(1.6, Math.max(0.8, zoom + (e.key === '-' ? -0.1 : 0.1)));
    log.style.zoom = zoom;
  });

  // ── 트레이 메뉴·단축키에서 온 요청 ──
  api.onAddon((ev) => {
    if (ev.type === 'shot') return attach(ev.url);
    if (ev.type === 'error') return pet.addMsg('err', ev.text);
    if (acts[ev.type]) Promise.resolve(acts[ev.type]()).catch(fail);
  });
})();
