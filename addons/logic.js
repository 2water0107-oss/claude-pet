// 화면이 필요 없는 순수 로직 (테스트 가능)
const fs = require('fs');
const path = require('path');
let lang = () => 'en';
try { const s = require('../lib/settings'); lang = () => s.get().language; } catch { /* 단독 테스트 */ }
const T = (ko, en) => (lang() === 'ko' ? ko : en);
const KINDS = {
  Pictures: 'jpg jpeg png gif webp bmp heic svg', Videos: 'mp4 mkv mov avi webm', Music: 'mp3 wav flac m4a ogg',
  Documents: 'pdf doc docx hwp hwpx ppt pptx xls xlsx txt md csv', Archives: 'zip 7z rar tar gz', Installers: 'exe msi msix',
};
function kindOf(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return Object.keys(KINDS).find((k) => KINDS[k].split(' ').includes(ext)) || null;
}
// 다운로드 폴더 바로 아래의 파일만. 방금 바뀐 파일(받는 중일 수 있음)·숨김 파일은 제외
function planMoves(dir, now = Date.now(), minAge = 2 * 60e3) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).flatMap((e) => {
    const kind = kindOf(e.name);
    if (!kind) return [];
    try { if (now - fs.statSync(path.join(dir, e.name)).mtimeMs < minAge) return []; } catch { return []; }
    return [{ name: e.name, kind }];
  });
}
function freeName(p) {
  const { dir, name, ext } = path.parse(p);
  let out = p;
  for (let i = 2; fs.existsSync(out); i++) out = path.join(dir, `${name} (${i})${ext}`);
  return out;
}
function applyMoves(dir, names) {
  const done = [], failed = [];
  for (const m of planMoves(dir).filter((x) => names.includes(x.name))) {
    try {
      fs.mkdirSync(path.join(dir, m.kind), { recursive: true });
      const from = path.join(dir, m.name), to = freeName(path.join(dir, m.kind, m.name));
      fs.renameSync(from, to); done.push({ from, to });
    } catch { failed.push(m.name); }
  }
  return { done, failed };
}
function undoMoves(list) {
  const left = [];
  let n = 0;
  for (const m of [...list].reverse()) {
    try {
      if (fs.existsSync(m.from)) throw new Error(T('같은 이름이 있음', 'name already exists'));   // 덮어쓰지 않음
      fs.renameSync(m.to, m.from); n++;
    } catch { left.unshift(m); }
  }
  return { n, left };
}
function parseTarget(text) {
  const m = /\{[\s\S]*\}/.exec(String(text || ''));
  if (!m) throw new Error(T('AI 답변을 읽지 못했습니다. 다시 시도해 주십시오.', 'Could not read the AI answer. Please try again.'));
  const j = JSON.parse(m[0]);
  const c = (v) => Math.max(0, Math.min(1000, Number(v) || 0));
  const box = Array.isArray(j.box) && j.box.length === 4 ? j.box.map(c) : null;   // [y1,x1,y2,x2] 0~1000
  return { box: box && box[2] > box[0] && box[3] > box[1] ? box : null, say: String(j.say || ''), done: !!j.done };
}
module.exports = { kindOf, planMoves, applyMoves, undoMoves, parseTarget };
