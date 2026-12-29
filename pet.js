(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;

  const petWrap = $('#pet-wrap'), pet = $('#pet');
  const headG = $('#head'), eyesG = $('#eyes');

  let chatOpen = false, thinking = false;
  let cursor = null;               // 창 기준 마우스 위치 (멀리 있으면 null)
  let walkDir = 0, airborne = false, dragMoved = false;
  let cursorAt = 0;                // 마우스 신호를 마지막으로 받은 시각 (한동안 안 움직이면 화면 갱신을 줄여 CPU 절약)

  // ───────────── 표정 / 생각 그림 ─────────────
  const thinkSvg = $('#think-fx');
  window.__fx.mountFaces(eyesG);
  const SCENES = window.__fx.mountThink(thinkSvg);
  let face = '', faceTimer = null, scene = '', sceneTimer = null, lastActive = Date.now();
  function setFace(name, ms) {                      // ms 동안만 표정을 바꾸고 원래대로
    clearTimeout(faceTimer);
    if (face === 'sleepy' && name !== 'sleepy' && name) face = '';
    face = name || '';
    if (face) pet.setAttribute('data-face', face); else pet.removeAttribute('data-face');
    if (name && ms) faceTimer = setTimeout(() => setFace(''), ms);
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const happy = () => setFace(pick(['happy', 'happy', 'sparkle', 'wink']), 1800);
  function wake() { lastActive = Date.now(); if (face === 'sleepy') setFace(''); }
  function startThinking() {                        // 장면을 돌아가며 보여 줌 (겹치지 않게)
    let i = Math.floor(Math.random() * SCENES.length);
    const show = () => { scene = SCENES[i % SCENES.length]; petWrap.setAttribute('data-scene', scene); i += 1 + Math.floor(Math.random() * (SCENES.length - 1)); };
    show();
    sceneTimer = setInterval(show, 2600);
  }
  function stopThinking() { clearInterval(sceneTimer); sceneTimer = null; scene = ''; petWrap.removeAttribute('data-scene'); }
  // 오래 가만히 있으면 졸고, 마우스가 오래 가까이 있으면 하트 눈
  setInterval(() => {
    if (!thinking && !chatOpen && !face && !airborne && !dragMoved && !walkDir && Date.now() - lastActive > 120000) setFace('sleepy');
  }, 5000);
  let nearSince = 0, heartAt = 0;


  // ───────────── 시선 추적 (필요할 때만 매 프레임, 한가하면 가끔만 갱신해서 CPU 절약) ─────────────
  const NEAR = 520, ARMS_UP = 150, MAXX = 8, MAXY = 7;
  let cur = { x: 0, y: 0 }, idleT = { x: 0, y: 0 }, idleNext = 0, lastKey = '';

  function target(now) {
    if (airborne || dragMoved) return { x: 0, y: -4 };                           // 공중·들린 상태: 놀란 눈
    if (thinking) {                                                              // 생각 중: 장면에 따라 시선이 다름
      switch (scene) {
        case 'bubble': case 'bulb': return { x: 5, y: -6 };
        case 'question': return { x: Math.round(Math.sin(now / 600) * 4), y: -6 };
        case 'magnify': return { x: Math.round(Math.sin(now / 400) * MAXX), y: 2 };
        case 'loading': return { x: 0, y: 4 };
        case 'code': return { x: Math.round(((now / 180) % 6 - 3) * 2.6), y: 1 };
        default: return { x: Math.round(Math.sin(now / 450) * MAXX), y: -5 };
      }
    }
    if (walkDir) { pet.classList.remove('near'); return { x: walkDir * MAXX, y: 0 }; }     // 걷거나 달릴 때는 마우스를 보지 않고 가는 쪽을 봄
    const r = pet.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.45;
    if (cursor) {
      const dx = cursor.x - cx, dy = cursor.y - cy, d = Math.hypot(dx, dy);
      pet.classList.toggle('near', d < ARMS_UP);
      if (d < ARMS_UP) { wake(); if (!nearSince) nearSince = now; else if (now - nearSince > 4000 && now - heartAt > 20000 && !face && !thinking) { heartAt = now; setFace('heart', 2200); } } else nearSince = 0;
      if (d < NEAR) {
        const k = Math.min(1, d / 90), n = d || 1;
        return { x: (dx / n) * MAXX * k, y: (dy / n) * MAXY * k };
      }
    } else pet.classList.remove('near');
    if (now > idleNext) {
      idleNext = now + 1800 + Math.random() * 3200;
      idleT = Math.random() < 0.4 ? { x: 0, y: 0 }
        : { x: Math.round((Math.random() * 2 - 1) * 6), y: Math.round((Math.random() * 2 - 1) * 3) };
    }
    return idleT;
  }

  function frame(now) {
    const t = target(now);
    cur.x += (t.x - cur.x) * 0.28;
    cur.y += (t.y - cur.y) * 0.28;
    const ex = Math.round(cur.x), ey = Math.round(cur.y);
    const key = ex + ',' + ey + ',' + walkDir;
    if (key !== lastKey) {
      lastKey = key;
      eyesG.style.transform = `translate(${ex}px, ${ey}px)`;
      headG.style.transform = `translate(${Math.round(ex / 4) + walkDir * 3}px, ${Math.round(ey / 4)}px)`;   // 걸을 때 진행 방향으로 살짝 기울임
    }
    const settled = Math.abs(t.x - cur.x) < 0.35 && Math.abs(t.y - cur.y) < 0.35;
    if ((cursor && now - cursorAt < 1500) || thinking || airborne || walkDir || dragMoved || !settled) requestAnimationFrame(frame);
    else setTimeout(() => requestAnimationFrame(frame), 120);
  }
  requestAnimationFrame(frame);

  (function blinkLoop() {
    setTimeout(() => {
      if (!face) { pet.classList.add('blink'); setTimeout(() => pet.classList.remove('blink'), 120); }
      blinkLoop();
    }, 2500 + Math.random() * 3500);
  })();

  function oneShot(cls) { petWrap.classList.remove(cls); void petWrap.offsetWidth; petWrap.classList.add(cls); }
  const hop = () => oneShot('hop');
  petWrap.addEventListener('animationend', (e) => {
    if (e.animationName === 'hop') petWrap.classList.remove('hop');
    if (e.animationName === 'squash') petWrap.classList.remove('squash');
  });

  api.onCursor((p) => { cursor = p; cursorAt = performance.now(); });
  api.onPetFace((n) => { wake(); setFace(n, n === 'sleepy' ? 0 : 2600); });
  // 몸 색 · 소품 적용
  function applyStyle(color, items) {
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) document.documentElement.style.setProperty('--skin', color);
    const list = (Array.isArray(items) ? items : []).filter((x) => /^[a-z]+$/.test(x));
    if (list.length) pet.setAttribute('data-items', list.join(' ')); else pet.removeAttribute('data-items');
  }
  api.onPetStyle((p) => p && applyStyle(p.color, p.items));
  api.onPetEyes((p) => p && window.__fx.setEyes(eyesG, p.gap, p.dy));
  api.getSettings().then((st) => window.__fx.setEyes(eyesG, st.eyeGap, st.eyeDy)).catch(() => {});   // 화면이 새로 고쳐져도 눈 위치 유지
  api.onPetState((s) => {
    const cl = petWrap.classList;
    wake();
    if (s.mode === 'land') { if (s.impact > 700) oneShot('squash'); if (s.impact > 1500) setFace('dizzy', 2200); return; }
    if (s.mode === 'hop') { hop(); setTimeout(hop, 600); setTimeout(hop, 1200); happy(); return; }
    cl.remove('walk', 'run', 'air', 'slide', 'jump', 'act-dance', 'act-wave', 'act-spin', 'act-sit', 'act-stretch', 'act-clap', 'act-shake'); walkDir = 0; airborne = false;
    if (face === 'happy' && s.mode === 'idle') setFace('');
    if (s.mode === 'walk') { cl.add('walk'); walkDir = s.dir; }
    else if (s.mode === 'run') { cl.add('walk', 'run'); walkDir = s.dir; petWrap.style.setProperty('--run-dir', s.dir || 1); }
    else if (s.mode === 'jump') { cl.add('jump'); setFace('happy', 1500); }
    else if (s.mode === 'act') { cl.add('act-' + s.name); if (['dance', 'wave', 'clap'].includes(s.name)) setFace('happy', 2200); else if (s.name === 'stretch') setFace('happy', 2800); }
    else if (s.mode === 'air') { cl.add('air'); airborne = true; if (face !== 'dizzy') setFace('surprised'); }
    else if (s.mode === 'slide') { cl.add('slide'); petWrap.style.setProperty('--dir', s.dir || 1); }
    if (s.mode === 'idle' && !dragMoved && (face === 'surprised')) setFace('');
    if (dragMoved) cl.add('air');
  });
  // ───────────── 클릭 통과 (투명한 곳은 아래 창으로) ─────────────
  let ignoring = true;
  function setIgnore(v) { if (v !== ignoring) { ignoring = v; api.setIgnore(v); } }

  // ───────────── 클릭 = 대화창 열기/닫기 · 끌기 = 들어 올리기 (놓으면 중력, 던지기) ─────────────
  let down = null, lastClick = 0;
  pet.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    down = { mx: e.screenX, my: e.screenY, wx: window.screenX, wy: window.screenY, moved: false };
    dragMoved = false;
    pet.classList.add('press');
    api.petGrab();
  });
  window.addEventListener('mousemove', (e) => {
    if (down) {
      setIgnore(false);
      const dx = e.screenX - down.mx, dy = e.screenY - down.my;
      if (!down.moved && Math.hypot(dx, dy) > 5) {
        down.moved = true; dragMoved = true;
        petWrap.classList.remove('walk', 'slide'); petWrap.classList.add('air');     // 들린 상태: 팔다리를 늘어뜨림
        setFace('surprised');
      }
      if (down.moved) api.moveTo(down.wx + dx, down.wy + dy);       // 대화창·말풍선은 메인 프로세스가 실시간으로 따라 붙임
      return;
    }
    const t = e.target;
    setIgnore(!(t && t.closest && (t.closest('#pet rect') || t.closest('#dock-tab'))));
  }, true);
  window.addEventListener('mouseup', () => {
    if (!down) return;
    const moved = down.moved;
    down = null; dragMoved = false;
    if (face === 'surprised' && !airborne) setFace('');
    pet.classList.remove('press');
    if (!airborne) petWrap.classList.remove('air');
    api.petRelease(moved);
    if (!moved) {
      const now = Date.now();
      if (now - lastClick > 350) { lastClick = now; api.petClick(); }   // 한 번 누른 게 두 번으로 처리되는 것 방지
      wake(); setFace('happy', 900);
    }
  });
  pet.addEventListener('contextmenu', (e) => { e.preventDefault(); api.petMenu(); });

  // ───────────── 메인 프로세스가 보내는 신호: 생각 중 · 반응 · 안 읽은 알림 · 대화창 열림 ─────────────
  api.onPanelOpen((v) => { chatOpen = !!v; });
  // 벽에 숨기: 숨으면 화살표 칸만 보이고, 화살표를 누르면 다시 나옴
  const htmlEl = document.documentElement;
  api.onPetDock((d) => {
    htmlEl.classList.toggle('docked', !!d);
    if (d) { htmlEl.dataset.dock = d.side; petWrap.classList.remove('walk', 'slide', 'air'); } else delete htmlEl.dataset.dock;
  });
  $('#dock-tab').addEventListener('click', () => api.dockOut());
  api.onPetThink((v) => {
    if (v) { thinking = true; petWrap.classList.add('think'); setFace(''); wake(); startThinking(); }
    else { thinking = false; petWrap.classList.remove('think'); stopThinking(); }
  });
  api.onPetReact((k) => {
    wake();
    if (k === 'happy') { hop(); happy(); }
    else if (k === 'sad') setFace('sad', 3200);
    else if (k === 'angry') setFace('angry', 1400);
    else if (k === 'surprised') { hop(); setFace('surprised', 1800); }
    else if (k === 'notify') { hop(); setFace(pick(['sparkle', 'happy', 'wink']), 1800); }
    else hop();
  });
  api.onPetBadge((n) => { if (n > 0) petWrap.setAttribute('data-badge', n > 9 ? '9+' : String(n)); else petWrap.removeAttribute('data-badge'); });

  // 배터리 상태를 알려 줌 (시스템 경고 스킬이 씀). 지원하지 않는 PC에서는 조용히 건너뜀
  try {
    if (navigator.getBattery) navigator.getBattery().then((b) => {
      const rep = () => api.batteryReport({ level: b.level, charging: b.charging });
      rep(); b.addEventListener('levelchange', rep); b.addEventListener('chargingchange', rep);
    }).catch(() => {});
  } catch { /* 무시 */ }
})();
