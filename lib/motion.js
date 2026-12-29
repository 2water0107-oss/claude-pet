// 캐릭터의 움직임: 중력(떨어짐·던지기·튕김) · 걷기 · 달리기 · 점프 · 몸짓(춤·손흔들기·빙글·앉기)
// 위치는 '캐릭터 칸'(가로 200) 기준이고, 대화창이 열려 있으면 창을 알아서 화면 안으로 밀어 줍니다 (place 가 처리).
const { screen } = require('electron');

const PW = 200;            // 캐릭터 칸 너비
const G = 2600;            // 중력 (px/s²)
const FLOOR_E = 0.38;      // 바닥 반발 (대화창이 열려 있으면 튕기지 않음. 벽·천장은 항상 튕기지 않고 멈춤)
const FRICTION = 1500;     // 바닥 마찰
const TANGENT = 0.8;
const AIR_DRAG = 0.25;
const MAXV = 4000;
const BOUNCE_MIN = 320;
const FLOOR_PAD = 6;
const WALK_SPEED = 60;
const RUN_SPEED = 240;
const JUMP_V = 950;

function createMotion({ getWin, getSize, getPetPos, place, isChatOpen, cfg, send, isDocked = () => false, onDrop = () => false, onRest = () => {} }) {
  let phys = null, walk = null, dragging = false, actTimer = null, thrown = false;
  let samples = [];
  let nextWalk = Date.now() + 4000;
  let busyUntil = 0;
  let scheduler = null;

  const win = () => { const w = getWin(); return w && !w.isDestroyed() ? w : null; };
  const areaOf = (x, y) => screen.getDisplayNearestPoint({ x: Math.round(x + PW / 2), y: Math.round(y + getSize().h - 60) }).workArea;
  const world = () => {
    const all = screen.getAllDisplays().map((d) => d.workArea);
    return {
      left: Math.min(...all.map((a) => a.x)), right: Math.max(...all.map((a) => a.x + a.width)),
      top: Math.min(...all.map((a) => a.y)), bottom: Math.max(...all.map((a) => a.y + a.height)),
    };
  };
  const floorOf = (wa) => wa.y + wa.height - getSize().h + FLOOR_PAD;
  const setPos = (x, y) => { if (win()) place(Math.round(x), Math.round(y)); };
  function cursorNear(p) {
    const c = screen.getCursorScreenPoint();
    return Math.hypot(c.x - (p.x + PW / 2), c.y - (p.y + getSize().h - 50)) < 150;
  }
  const idleAgain = (min, spread) => { nextWalk = Date.now() + min + Math.random() * spread; };

  // ── 중력 ──
  function stopPhysics() { if (phys) { clearInterval(phys.timer); phys = null; } }
  function startPhysics(vx = 0, vy = 0, jump = false) {
    const w = win();
    if (!w || !cfg().gravity || isDocked()) return false;
    stopWalk(true);
    stopPhysics();
    const p = getPetPos();
    phys = { x: p.x, y: p.y, vx, vy, jump, last: Date.now(), state: 'idle', timer: setInterval(stepPhysics, 16) };
    return true;
  }
  function stepPhysics() {
    const w = win();
    if (!phys || !w) { stopPhysics(); return; }
    const now = Date.now();
    const dt = Math.min(0.05, (now - phys.last) / 1000);
    phys.last = now;
    const wa = areaOf(phys.x, phys.y), wd = world();
    const floor = floorOf(wa), left = wd.left, right = wd.right - PW, top = wd.top;

    if (phys.y < floor - 1.5) phys.vx *= Math.max(0, 1 - AIR_DRAG * dt);
    phys.vy += G * dt;
    phys.x += phys.vx * dt;
    phys.y += phys.vy * dt;

    if (phys.x < left) { phys.x = left; phys.vx = 0; }              // 벽·천장: 튕기지 않고 그대로 멈춤
    else if (phys.x > right) { phys.x = right; phys.vx = 0; }
    if (phys.y < top) { phys.y = top; if (phys.vy < 0) phys.vy = 0; }

    let onFloor = false;
    if (phys.y >= floor) {
      phys.y = floor; onFloor = true;
      const e = isChatOpen() ? 0 : FLOOR_E;                         // 대화창이 열려 있으면 바닥에서도 튕기지 않음
      if (phys.vy > BOUNCE_MIN) {
        send('pet-state', { mode: 'land', impact: phys.vy });
        phys.vy = e ? -phys.vy * e : 0;
        phys.vx *= TANGENT;
        phys.jump = false;
      } else {
        phys.vy = 0;
        const dec = FRICTION * dt;
        phys.vx = Math.abs(phys.vx) <= dec ? 0 : phys.vx - Math.sign(phys.vx) * dec;
      }
    }
    const air = phys.y < floor - 1.5;
    const sliding = onFloor && phys.vy === 0 && Math.abs(phys.vx) > 30;
    const state = air ? (phys.jump ? 'jump' : 'air') : sliding ? 'slide' : 'idle';
    if (state !== phys.state) { phys.state = state; send('pet-state', { mode: state, dir: Math.sign(phys.vx) }); }
    setPos(phys.x, phys.y);

    if (onFloor && phys.vy === 0 && Math.abs(phys.vx) < 8) {
      stopPhysics();
      send('pet-state', { mode: 'idle' });
      idleAgain(2500, 4500);
      thrown = false;
    }
  }

  // ── 걷기 / 달리기 ──
  function stopWalk(silent) {
    if (!walk) return;
    clearInterval(walk.timer); walk = null;
    idleAgain(4000, 8000);
    if (!silent) send('pet-state', { mode: 'idle' });
  }
  function startWalk(p, wa, run = false) {
    let dir = Math.random() < 0.5 ? -1 : 1;
    const roomL = p.x - wa.x, roomR = wa.x + wa.width - PW - p.x;
    if (dir < 0 && roomL < 80) dir = 1;
    if (dir > 0 && roomR < 80) dir = -1;
    walk = {
      dir, run, speed: run ? RUN_SPEED : WALK_SPEED, remaining: run ? 220 + Math.random() * 520 : 40 + Math.random() * 150,
      x: p.x, y: p.y, last: Date.now(), timer: setInterval(stepWalk, 16),
    };
    send('pet-state', { mode: run ? 'run' : 'walk', dir });
  }
  function stepWalk() {
    const w = win();
    if (!walk || !w || !w.isVisible() || dragging || phys || isChatOpen() || !cfg().autoWalk || cursorNear(walk)) { stopWalk(); return; }
    const now = Date.now();
    const dt = Math.min(0.05, (now - walk.last) / 1000);
    walk.last = now;
    const wa = areaOf(walk.x, walk.y);
    const step = walk.speed * dt;
    walk.x += walk.dir * step;
    walk.remaining -= step;
    const min = wa.x, max = wa.x + wa.width - PW;
    if (walk.x <= min || walk.x >= max) { walk.x = Math.max(min, Math.min(max, walk.x)); setPos(walk.x, walk.y); stopWalk(); return; }
    setPos(walk.x, walk.y);
    if (walk.remaining <= 0) stopWalk();
  }

  // ── 점프 / 몸짓 ──
  function jump(big = false) {
    const w = win(); if (!w || dragging || phys) return false;
    const wa = areaOf(getPetPos().x, getPetPos().y);
    if (getPetPos().y < floorOf(wa) - 3) return false;
    stopWalk(true);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const vx = Math.random() < 0.5 ? 0 : dir * (160 + Math.random() * 160);
    const ok = startPhysics(vx, -(big ? JUMP_V * 1.25 : JUMP_V), true);
    if (!ok) { send('pet-state', { mode: 'hop' }); }
    return true;
  }
  const ACTS = { dance: 3200, wave: 2200, spin: 1400, sit: 5000, stretch: 2800, clap: 2400, shake: 1500 };
  function act(name) {
    if (!ACTS[name] || dragging || phys) return false;
    stopWalk(true);
    clearTimeout(actTimer);
    busyUntil = Date.now() + ACTS[name];
    send('pet-state', { mode: 'act', name });
    actTimer = setTimeout(() => { send('pet-state', { mode: 'idle' }); idleAgain(3000, 6000); }, ACTS[name]);
    return true;
  }
  function run() {
    const w = win(); if (!w || dragging || phys || isChatOpen()) return false;
    const p = getPetPos();
    stopWalk(true); startWalk(p, areaOf(p.x, p.y), true);
    return true;
  }

  // 모니터 추가/제거/해상도 변경 후: 화면 밖에 있으면 안으로 옮기고 다시 바닥에 내려놓음
  function refit() {
    const w = win(); if (!w || isDocked()) return;
    const p = getPetPos(), s = getSize();
    const wa = areaOf(p.x, p.y);
    const x = Math.max(wa.x, Math.min(p.x, wa.x + wa.width - PW));
    const y = Math.max(wa.y, Math.min(p.y, wa.y + wa.height - s.h + FLOOR_PAD));
    stopPhysics(); stopWalk(true);
    setPos(x, y);
    startPhysics(0, 0);
  }

  // 0.7초마다: 떠 있으면 떨어뜨리고, 한가하면 걷기·달리기·점프·몸짓 중 하나를 함
  function tick() {
    const w = win();
    if (!w || !w.isVisible() || dragging || phys || isDocked()) return;
    const p = getPetPos();
    const wa = areaOf(p.x, p.y);
    if (cfg().gravity && p.y < floorOf(wa) - 2) { startPhysics(0, 0); return; }
    if (isChatOpen() || !cfg().autoWalk || walk || Date.now() < nextWalk || Date.now() < busyUntil || cursorNear(p)) return;
    const r = Math.random();
    if (r < 0.42) startWalk(p, wa);
    else if (r < 0.58) startWalk(p, wa, true);
    else if (r < 0.74 && cfg().gravity) jump(Math.random() < 0.25);
    else if (r < 0.80) act('dance');
    else if (r < 0.86) act('wave');
    else if (r < 0.90) act('spin');
    else if (r < 0.94) act('stretch');
    else if (r < 0.97) act('clap');
    else if (r < 0.99) act('shake');
    else act('sit');
    if (!walk && !phys) idleAgain(3000, 5000);
  }

  return {
    start() { if (!scheduler) scheduler = setInterval(tick, 700); },
    refit, jump, act, run,
    grab() { dragging = true; samples = []; stopPhysics(); stopWalk(true); clearTimeout(actTimer); busyUntil = 0; send('pet-state', { mode: 'idle' }); },
    sample(x, y) { samples.push({ t: Date.now(), x, y }); if (samples.length > 12) samples.shift(); },
    release(moved) {
      dragging = false;
      if (!moved) return;
      if (onDrop()) return;                          // 벽에 붙여서 놓았으면 숨기고 끝
      if (!cfg().gravity) return;
      thrown = true;
      const now = Date.now();
      const recent = samples.filter((s) => now - s.t <= 120);
      let vx = 0, vy = 0;
      if (recent.length >= 2) {
        const a = recent[0], z = recent[recent.length - 1];
        const dt = (z.t - a.t) / 1000;
        if (dt > 0.005) { vx = (z.x - a.x) / dt; vy = (z.y - a.y) / dt; }
      }
      const sp = Math.hypot(vx, vy);
      if (sp > MAXV) { vx *= MAXV / sp; vy *= MAXV / sp; }
      startPhysics(vx, vy);
    },
    chatChanged() { stopPhysics(); stopWalk(true); startPhysics(0, 0); },
    halt() { stopPhysics(); stopWalk(true); thrown = false; },
    stop() { stopPhysics(); stopWalk(true); clearTimeout(actTimer); if (scheduler) { clearInterval(scheduler); scheduler = null; } },
  };
}

module.exports = { createMotion };
