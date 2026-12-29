// 파일 찾기·읽기·수정 (허용된 폴더 안에서만, 쓰기 전에는 반드시 확인 + 자동 백업)
const os = require('os');
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const store = require('./store');

const SENSITIVE_DIR = /(^|[\\/])(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.config[\\/]gcloud)([\\/]|$)/i;
const SENSITIVE_FILE = /(^|[\\/])(\.env(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|pfx|p12|kdbx|ppk|keystore|jks)|credentials(\.json)?|secrets?\.(json|ya?ml|txt)|login data|cookies|web data|\.npmrc|\.netrc)$/i;
const SKIP_DIR = new Set(['node_modules', '.git', 'appdata', '$recycle.bin', 'windows', 'program files', 'program files (x86)', 'programdata', '.cache', '.npm', '.gradle', 'library', 'system volume information', '__pycache__', '.venv', 'venv', 'dist']);
const SKIP_HOME_DOT = (dir, name) => name.startsWith('.') && path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase();
const PRIORITY_HOME = (name) => /^(onedrive|desktop|documents|downloads|바탕\s*화면|문서|다운로드)/i.test(name);
const BLOCK_WRITE = /\.(exe|dll|bat|cmd|ps1|vbs|vbe|msi|lnk|scr|reg|com|sys)$/i;
const TEXT_EXT = /\.(txt|md|markdown|json|jsonc|ya?ml|toml|ini|cfg|conf|csv|tsv|log|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|java|kt|c|h|cpp|hpp|cs|go|rs|rb|php|sh|sql|vue|svelte|tex|srt|bat|ps1)$/i;
const MAX_READ = 200 * 1024, MAX_EDIT = 2 * 1024 * 1024;

const win = process.platform === 'win32';
const norm = (p) => (win ? p.toLowerCase() : p);
const undoStack = [];

function roots() {
  const r = (settings.get().fileRoots || []).filter(Boolean);
  return (r.length ? r : [os.homedir()]).map((x) => path.resolve(x));
}
function within(root, p) {
  const rel = path.relative(norm(root), norm(p));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
function realOrParent(p) {
  try { return fs.realpathSync(p); } catch {
    try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return p; }
  }
}
function resolveSafe(input) {
  let p = String(input || '').trim().replace(/^["']|["']$/g, '');
  if (!p) throw new Error('경로가 비어 있습니다.');
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) p = path.join(os.homedir(), p.slice(1));
  if (!path.isAbsolute(p)) p = path.join(os.homedir(), p);
  const real = realOrParent(path.resolve(p));
  if (!roots().some((r) => within(realOrParent(r), real))) {
    throw new Error(`허용된 폴더 밖입니다: ${real}\n(설정 > 도구 > 파일 도구 허용 폴더에서 추가할 수 있습니다. 현재 허용: ${roots().join(', ')})`);
  }
  if (SENSITIVE_DIR.test(real) || SENSITIVE_FILE.test(real)) throw new Error('비밀번호·키·인증 정보가 들어 있을 수 있는 파일이라 보호를 위해 접근할 수 없습니다.');
  return real;
}

async function find({ query = '', folder = '', contains = '', ext = '', max = 30 } = {}) {
  const startDirs = folder ? [resolveSafe(folder)] : roots();
  const toks = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const glob = /[*?]/.test(query) ? new RegExp('^' + String(query).trim().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
  const extSet = String(ext).split(/[,\s]+/).filter(Boolean).map((e) => e.replace(/^\./, '').toLowerCase());
  const needle = String(contains).toLowerCase();
  if (!toks.length && !needle && !extSet.length) throw new Error('찾을 이름(query)이나 내용(contains), 확장자(ext) 중 하나는 필요합니다.');
  const limit = Math.max(1, Math.min(100, Number(max) || 30));
  const deadline = Date.now() + 15000;
  const out = [], queue = [...startDirs];
  let visited = 0, truncated = false;
  while (queue.length) {
    if (Date.now() > deadline || visited > 100000 || out.length >= 200) { truncated = true; break; }
    const dir = queue.shift();
    let ents;
    try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    if (path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase()) {
      ents = [...ents].sort((a, b) => (PRIORITY_HOME(b.name) ? 1 : 0) - (PRIORITY_HOME(a.name) ? 1 : 0));
    }
    const subDirs = [];
    for (const e of ents) {
      visited++;
      const full = path.join(dir, e.name);
      let isDir = e.isDirectory(), isFile = e.isFile();
      if (e.isSymbolicLink()) {
        // Windows OneDrive 폴더는 NTFS 재분석 지점이라 isSymbolicLink() === true 로 잡힘 (realpath 검증 후 허용)
        if (/^onedrive/i.test(e.name) && path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase()) {
          try {
            const real = fs.realpathSync(full);
            if (!roots().some((r) => within(realOrParent(r), real))) continue;
            isDir = fs.statSync(full).isDirectory();
            isFile = false;
          } catch { continue; }
        } else continue;
      }
      if (isDir) {
        if (SKIP_DIR.has(e.name.toLowerCase()) || SKIP_HOME_DOT(dir, e.name) || SENSITIVE_DIR.test(full)) continue;
        subDirs.push(full);
        if (!extSet.length && !needle && toks.length && !glob && toks.every((t) => e.name.toLowerCase().includes(t))) {
          try {
            const st = await fs.promises.stat(full);
            out.push({ path: full, kind: 'folder', size: 0, modified: st.mtime.toISOString().slice(0, 16).replace('T', ' ') });
          } catch { /* 무시 */ }
        }
        continue;
      }
      if (!isFile || SENSITIVE_FILE.test(full)) continue;
      const lower = e.name.toLowerCase();
      const fullLower = full.toLowerCase();
      if (glob ? !glob.test(e.name) : !(toks.every((t) => lower.includes(t)) || toks.every((t) => fullLower.includes(t)))) continue;
      if (extSet.length && !extSet.includes(path.extname(lower).slice(1))) continue;
      let st; try { st = await fs.promises.stat(full); } catch { continue; }
      if (needle) {
        if (st.size > 1024 * 1024 || !TEXT_EXT.test(lower)) continue;
        try { if (!(await fs.promises.readFile(full, 'utf8')).toLowerCase().includes(needle)) continue; } catch { continue; }
      }
      out.push({ path: full, size: st.size, modified: st.mtime.toISOString().slice(0, 16).replace('T', ' ') });
    }
    if (path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase()) {
      queue.unshift(...subDirs);
    } else {
      queue.push(...subDirs);
    }
  }
  out.sort((a, b) => b.modified.localeCompare(a.modified));
  return { results: out.slice(0, limit), total: out.length, truncated: truncated || out.length > limit };
}

async function readText(p, cap) {
  const st = await fs.promises.stat(p);
  if (!st.isFile()) throw new Error('파일이 아닙니다.');
  if (st.size > MAX_EDIT) throw new Error('파일이 너무 큽니다 (2MB 초과).');
  const buf = await fs.promises.readFile(p);
  if (buf.subarray(0, 8000).includes(0)) throw new Error('텍스트 파일이 아닙니다.');
  const text = buf.toString('utf8');
  return cap ? { text: text.slice(0, cap), truncated: text.length > cap, size: st.size } : { text, size: st.size };
}
async function read({ path: p, max_chars }) {
  const real = resolveSafe(p);
  const r = await readText(real, Math.min(MAX_READ, Number(max_chars) || 20000));
  return { path: real, size: r.size, truncated: r.truncated, content: r.text };
}
async function readLines({ path: p, start_line = 1, end_line = 200 }) {
  const real = resolveSafe(p);
  const r = await readText(real, MAX_READ);
  const lines = r.text.split(/\r?\n/);
  const total = lines.length;
  const s = Math.max(1, Math.min(total || 1, Math.floor(Number(start_line) || 1)));
  const e = Math.max(s, Math.min(total || 1, Math.floor(Number(end_line) || (s + 199))));
  const slice = lines.slice(s - 1, e).map((line, i) => `${s + i}: ${line}`).join('\n');
  return { path: real, start_line: s, end_line: Math.min(e, total), total_lines: total, truncated: e < total || r.truncated, content: slice };
}
async function grep({ pattern = '', folder = '', ext = '', regex = false, ignore_case = true, max = 40 } = {}) {
  const pat = String(pattern || '');
  if (!pat) throw new Error('검색할 문자열(pattern)이 필요합니다.');
  const re = regex
    ? new RegExp(pat, ignore_case ? 'i' : '')
    : new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignore_case ? 'i' : '');
  const startDirs = folder ? [resolveSafe(folder)] : roots();
  const extSet = String(ext).split(/[,\s]+/).filter(Boolean).map((e) => e.replace(/^\./, '').toLowerCase());
  const limit = Math.max(1, Math.min(120, Number(max) || 40));
  const deadline = Date.now() + 15000;
  const out = [], queue = [...startDirs];
  let visited = 0, truncated = false;
  while (queue.length) {
    if (Date.now() > deadline || visited > 80000 || out.length >= limit) { truncated = true; break; }
    const dir = queue.shift();
    let ents;
    try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    if (path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase()) {
      ents = [...ents].sort((a, b) => (PRIORITY_HOME(b.name) ? 1 : 0) - (PRIORITY_HOME(a.name) ? 1 : 0));
    }
    for (const e of ents) {
      visited++;
      if (out.length >= limit) { truncated = true; break; }
      const full = path.join(dir, e.name);
      let isDir = e.isDirectory(), isFile = e.isFile();
      if (e.isSymbolicLink()) {
        if (/^onedrive/i.test(e.name) && path.resolve(dir).toLowerCase() === path.resolve(os.homedir()).toLowerCase()) {
          try {
            const real = fs.realpathSync(full);
            if (!roots().some((r) => within(realOrParent(r), real))) continue;
            isDir = fs.statSync(full).isDirectory();
            isFile = false;
          } catch { continue; }
        } else continue;
      }
      if (isDir) {
        if (SKIP_DIR.has(e.name.toLowerCase()) || SKIP_HOME_DOT(dir, e.name) || SENSITIVE_DIR.test(full)) continue;
        queue.push(full); continue;
      }
      if (!isFile || SENSITIVE_FILE.test(full)) continue;
      const lower = e.name.toLowerCase();
      if (!TEXT_EXT.test(lower)) continue;
      if (extSet.length && !extSet.includes(path.extname(lower).slice(1))) continue;
      let st; try { st = await fs.promises.stat(full); } catch { continue; }
      if (st.size > 1024 * 1024) continue;
      let text; try { text = await fs.promises.readFile(full, 'utf8'); } catch { continue; }
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i])) {
          out.push({ path: full, line: i + 1, text: lines[i].slice(0, 220) });
          if (out.length >= limit) { truncated = true; break; }
        }
      }
    }
  }
  return { results: out, total: out.length, truncated };
}
async function list({ path: p = '~' }) {
  const real = resolveSafe(p);
  const ents = await fs.promises.readdir(real, { withFileTypes: true });
  return ents.filter((e) => !SENSITIVE_FILE.test(e.name)).slice(0, 200).map((e) => (e.isDirectory() ? e.name + '/' : e.name));
}

async function backup(real) {
  const dir = path.join(store.dir(), 'backups');
  await fs.promises.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const dest = path.join(dir, `${stamp}__${path.basename(real)}`);
  await fs.promises.copyFile(real, dest);
  try {                                    // 오래된 백업 정리 (최근 50개 유지)
    const all = (await fs.promises.readdir(dir)).sort();
    for (const f of all.slice(0, Math.max(0, all.length - 50))) fs.promises.unlink(path.join(dir, f)).catch(() => {});
  } catch { /* 무시 */ }
  return dest;
}
async function atomicWrite(real, text, bom) {
  const tmp = real + '.pet-tmp';
  await fs.promises.writeFile(tmp, (bom ? '\uFEFF' : '') + text, 'utf8');
  await fs.promises.rename(tmp, real);
}
const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

async function edit({ path: p, old_text, new_text, replace_all }, confirm) {
  const real = resolveSafe(p);
  if (BLOCK_WRITE.test(real)) throw new Error('실행 파일·스크립트 형식은 수정할 수 없습니다.');
  if (typeof old_text !== 'string' || !old_text || typeof new_text !== 'string') throw new Error('old_text(바꿀 기존 글)와 new_text(새 글)가 필요합니다.');
  const { text: raw } = await readText(real);
  const bom = raw.charCodeAt(0) === 0xFEFF;
  const src = bom ? raw.slice(1) : raw;
  let a = old_text, b = new_text;
  const count = (s, x) => s.split(x).length - 1;
  if (count(src, a) === 0 && src.includes('\r\n')) { a = a.replace(/\r?\n/g, '\r\n'); b = b.replace(/\r?\n/g, '\r\n'); }   // 줄바꿈 형식 맞추기
  const n = count(src, a);
  if (n === 0) throw new Error('바꿀 글을 파일에서 찾지 못했습니다. read_file로 현재 내용을 다시 확인하십시오.');
  if (n > 1 && !replace_all) throw new Error(`같은 글이 ${n}곳에 있습니다. 앞뒤 문맥을 더 포함하거나 replace_all을 사용하십시오.`);
  const ok = await confirm({
    title: '파일을 수정할까요?', ok: '수정',
    detail: `${real}\n\n[기존]\n${clip(old_text, 400)}\n\n[변경]\n${clip(new_text, 400)}\n\n수정 전 원본은 자동으로 백업됩니다.`,
  });
  if (!ok) throw new Error('사용자가 수정을 거부했습니다.');
  const bk = await backup(real);
  await atomicWrite(real, replaceAll(src, a, b), bom);
  undoStack.push({ real, bk });
  return { path: real, replaced: replace_all ? n : 1, backup: bk };
}
const replaceAll = (s, a, b) => s.split(a).join(b);

async function write({ path: p, content }, confirm) {
  const real = resolveSafe(p);
  if (BLOCK_WRITE.test(real)) throw new Error('실행 파일·스크립트 형식은 만들 수 없습니다.');
  if (typeof content !== 'string') throw new Error('content(파일 내용)가 필요합니다.');
  if (Buffer.byteLength(content) > 1024 * 1024) throw new Error('내용이 너무 큽니다 (1MB 초과).');
  const exists = fs.existsSync(real);
  const ok = await confirm({
    title: exists ? '기존 파일을 덮어쓸까요?' : '새 파일을 만들까요?', ok: exists ? '덮어쓰기' : '만들기',
    detail: `${real}\n\n[내용 미리보기]\n${clip(content, 500)}` + (exists ? '\n\n덮어쓰기 전 원본은 자동으로 백업됩니다.' : ''),
  });
  if (!ok) throw new Error('사용자가 거부했습니다.');
  let bk = null;
  if (exists) bk = await backup(real);
  await fs.promises.mkdir(path.dirname(real), { recursive: true });
  await atomicWrite(real, content, false);
  undoStack.push({ real, bk });
  return { path: real, created: !exists, backup: bk };
}

// 마지막 수정 되돌리기
async function undoLast() {
  const u = undoStack.pop();
  if (!u) throw new Error('되돌릴 수정 기록이 없습니다. (이 실행 중에 한 수정만 되돌릴 수 있습니다)');
  if (u.bk) await fs.promises.copyFile(u.bk, u.real); else await fs.promises.unlink(u.real);
  return { path: u.real, restored: !!u.bk };
}

module.exports = { find, read, readLines, grep, list, edit, write, undoLast, roots, resolveSafe };
