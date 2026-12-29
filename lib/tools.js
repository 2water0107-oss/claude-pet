// 편의 기능: 컴퓨터 상태, 클립보드 기록, 메모, 바로가기, 알림, 휴식 알림
const os = require('os');
const fs = require('fs');
const { clipboard, Notification, shell } = require('electron');
const { spawn } = require('child_process');
const settings = require('./settings');

// ── 컴퓨터 상태 ──
function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const k in c.times) total += c.times[k]; idle += c.times.idle; }
  return { idle, total };
}
let prev = cpuTimes();
function stats() {
  const cur = cpuTimes();
  const di = cur.idle - prev.idle, dt = cur.total - prev.total;
  prev = cur;
  const cpu = dt > 0 ? Math.max(0, Math.min(100, Math.round((1 - di / dt) * 100))) : 0;
  const memTotal = os.totalmem(), memUsed = memTotal - os.freemem();
  let diskTotal = 0, diskUsed = 0;
  try {
    const root = process.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/';
    const st = fs.statfsSync(root);
    diskTotal = st.blocks * st.bsize; diskUsed = diskTotal - st.bavail * st.bsize;
  } catch { /* 디스크 정보 없음 */ }
  return { cpu, memTotal, memUsed, diskTotal, diskUsed, uptime: os.uptime() };
}

// ── 클립보드 기록 (메모리에만 보관, 파일로 저장하지 않음) ──
let clips = [], lastClip = '', clipTimer = null, clipId = 1;
function clipPoll() {
  let t = '';
  try { t = clipboard.readText(); } catch { return; }
  if (!t || !t.trim() || t === lastClip) return;
  lastClip = t;
  clips = clips.filter((c) => c.text !== t);
  clips.unshift({ id: clipId++, text: t.slice(0, 2000), t: Date.now() });
  clips = clips.slice(0, 20);
}
function clipStart() { if (!clipTimer) { lastClip = (() => { try { return clipboard.readText(); } catch { return ''; } })(); clipTimer = setInterval(clipPoll, 1000); } }
function clipStop() { if (clipTimer) { clearInterval(clipTimer); clipTimer = null; } }
function clipApply() { settings.get().clipOn ? clipStart() : clipStop(); }
const clipList = () => clips;
function clipClear() { clips = []; }
function clipRemove(id) { clips = clips.filter((c) => c.id !== id); }
function clipCopy(id) {
  const c = clips.find((x) => x.id === id);
  if (c) { lastClip = c.text; clipboard.writeText(c.text); }
}

// ── 메모 ──
function notesList() { return settings.get().notes || []; }
function notesAdd(text) {
  const t = String(text || '').trim().slice(0, 500);
  if (!t) return notesList();
  const n = settings.get().notes || [];
  n.unshift({ id: Date.now(), text: t });
  settings.get().notes = n.slice(0, 50); settings.save();
  return settings.get().notes;
}
function notesRemove(id) {
  settings.get().notes = (settings.get().notes || []).filter((n) => n.id !== id); settings.save();
  return settings.get().notes;
}

// ── 바로가기 (정해 둔 프로그램만 실행) ──
const APPS = { calc: 'calc.exe', notepad: 'notepad.exe', taskmgr: 'taskmgr.exe', explorer: 'explorer.exe', paint: 'mspaint.exe' };
function launch(key) {
  if (process.platform !== 'win32') return { ok: false, error: '윈도우에서만 지원합니다.' };
  if (key === 'snip') { shell.openExternal('ms-screenclip:'); return { ok: true }; }
  if (key === 'winsettings') { shell.openExternal('ms-settings:'); return { ok: true }; }
  if (!APPS[key]) return { ok: false, error: '알 수 없는 항목입니다.' };
  try { spawn(APPS[key], [], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); return { ok: true }; }
  catch (e) { return { ok: false, error: e.message }; }
}


// ── 할 일 ──
const todosList = () => settings.get().todos || [];
function todosAdd(text) {
  const t = String(text || '').trim().slice(0, 200);
  if (!t) return todosList();
  const l = todosList();
  l.push({ id: Date.now() + Math.floor(Math.random() * 1000), text: t, done: false });
  settings.get().todos = l.slice(-100); settings.save();
  return settings.get().todos;
}
function todosToggle(id, done) {
  const x = todosList().find((v) => v.id === id);
  if (x) { x.done = typeof done === 'boolean' ? done : !x.done; settings.save(); }
  return todosList();
}
function todosRemove(id) { settings.get().todos = todosList().filter((v) => v.id !== id); settings.save(); return settings.get().todos; }
function todosClearDone() { settings.get().todos = todosList().filter((v) => !v.done); settings.save(); return settings.get().todos; }
// 글 일부로 찾아서 완료/삭제 (AI 도구용)
function todosFind(q) {
  q = String(q || '').trim();
  const l = todosList();
  return l.find((v) => String(v.id) === q) || l.find((v) => v.text === q) || l.find((v) => q && v.text.includes(q));
}

// ── 알람 (정한 시각에 알림. 프로그램이 꺼져 있는 동안 지났으면 켤 때 알려 줌) ──
const alarmsList = () => settings.get().alarms || [];
function nextTime(h, m) {
  const d = new Date(); d.setHours(h, m, 0, 0);
  if (d.getTime() <= Date.now() + 1000) d.setDate(d.getDate() + 1);
  return d.getTime();
}
function alarmsAdd(hour, minute, label, daily) {
  const h = Number(hour), m = Number(minute) || 0;
  if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59) || !Number.isInteger(h) || !Number.isInteger(m)) throw new Error('시각은 0~23시, 0~59분으로 말씀해 주십시오.');
  const l = alarmsList();
  if (l.length >= 30) throw new Error('알람은 최대 30개까지 만들 수 있습니다.');
  const a = { id: Date.now() + Math.floor(Math.random() * 1000), h, m, at: nextTime(h, m), label: String(label || '').slice(0, 40), daily: !!daily };
  l.push(a); l.sort((x, y) => x.at - y.at);
  settings.get().alarms = l; settings.save();
  return a;
}
function alarmsRemove(id) { settings.get().alarms = alarmsList().filter((a) => a.id !== id); settings.save(); return settings.get().alarms; }
let alarmTimer = null;
function alarmStart(onFire) {
  clearInterval(alarmTimer);
  const check = () => {
    const now = Date.now();
    const l = alarmsList();
    const due = l.filter((a) => a.at <= now);
    if (!due.length) return;
    settings.get().alarms = l.filter((a) => a.at > now);
    for (const a of due) {
      const missed = now - a.at > 90000;                    // 꺼져 있었거나 PC가 잠들어 있던 경우
      if (a.daily) { settings.get().alarms.push({ ...a, at: nextTime(a.h, a.m) }); }
      // 알림 표시는 main.js 의 알림 센터가 함(말풍선 · 대화창 · 윈도우 알림)
      try { onFire && onFire({ ...a, missed }); } catch { /* 무시 */ }
    }
    settings.save();
  };
  alarmTimer = setInterval(check, 15000);
  setTimeout(check, 3000);
}

// ── 알림 / 휴식 알림 ──
function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title: String(title).slice(0, 60), body: String(body).slice(0, 200) }).show(); } catch { /* 무시 */ }
}
let breakTimer = null;
function breakApply(onFire) {
  if (breakTimer) { clearInterval(breakTimer); breakTimer = null; }
  const s = settings.get();
  if (!s.breakOn) return;
  const min = Math.max(5, Math.min(240, Number(s.breakMin) || 30));
  breakTimer = setInterval(() => {
    const en = settings.get().language === 'en';
    notify(en ? 'Time for a break' : '휴식 시간입니다', en ? 'Rest your eyes and stretch for a moment.' : '잠시 눈을 쉬게 하고 스트레칭하십시오.');
    onFire && onFire();
  }, min * 60000);
}

module.exports = {
  stats, clipApply, clipList, clipClear, clipRemove, clipCopy,
  notesList, notesAdd, notesRemove, launch, notify, breakApply,
  todosList, todosAdd, todosToggle, todosRemove, todosClearDone, todosFind,
  alarmsList, alarmsAdd, alarmsRemove, alarmStart,
};
