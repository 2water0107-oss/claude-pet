// 타이머 (메인에서 관리: 프로그램을 껐다 켜도 남은 시간 유지)
const store = require('./store');

const MAX = 24 * 3600;
let t = null, tick = null;
let hooks = { onTick() {}, onDone() {}, onMissed() {} };
const setHooks = (h) => { hooks = { ...hooks, ...h }; };

const left = () => Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
function persist() { store.patchState({ timer: t }); }

function step() {
  if (!t) return;
  const l = left();
  if (l <= 0) { const done = t; stop(); hooks.onDone(done); }
  else hooks.onTick(l, t.label);
}
function run() { clearInterval(tick); tick = setInterval(step, 1000); step(); }   // 켜져 있는 동안에만 1초마다 확인
function stop() { clearInterval(tick); tick = null; t = null; persist(); hooks.onTick(0, ''); }

function start(seconds, label = '') {
  seconds = Math.round(Number(seconds));
  if (!(seconds >= 1)) throw new Error('시간은 1초 이상이어야 합니다.');
  if (seconds > MAX) throw new Error('타이머는 최대 24시간까지 설정할 수 있습니다.');
  t = { end: Date.now() + seconds * 1000, seconds, label: String(label || '').slice(0, 40) };
  persist(); run();
  return status();
}
function cancel() { const was = !!t; if (t) stop(); return was; }
function status() {
  if (!t) return { running: false };
  return { running: true, left: left(), seconds: t.seconds, label: t.label, end: t.end };
}
// 프로그램을 시작할 때: 남아 있으면 이어서, 꺼져 있는 동안 끝났으면 알려 줌
function restore() {
  const st = store.readPlain('state.json') || {};
  if (!st.timer) return;
  if (st.timer.end > Date.now()) { t = st.timer; run(); }
  else { store.patchState({ timer: null }); hooks.onMissed(st.timer); }
}
function format(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}시간 ${m}분${s ? ' ' + s + '초' : ''}` : m ? `${m}분${s ? ' ' + s + '초' : ''}` : `${s}초`;
}
module.exports = { setHooks, start, cancel, status, restore, format };
