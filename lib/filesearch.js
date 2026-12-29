// AI 파일 검색 연동 모듈 (기존 AI_FileSearch의 index.db를 읽기 전용으로 공유)
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const DEFAULT_DIR = path.join(os.homedir(), 'Downloads', 'AI_FileSearch', 'AI_FileSearch');
const DEFAULT_DB = path.join(DEFAULT_DIR, 'index.db');

const defaults = {
  dbPath: DEFAULT_DB,
  mode: 'hybrid',   // hybrid | semantic | keyword
  topN: 20,
};

function normalizeCfg(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const dbPath = typeof c.dbPath === 'string' && c.dbPath.trim() ? c.dbPath.trim() : DEFAULT_DB;
  const mode = ['hybrid', 'semantic', 'keyword'].includes(c.mode) ? c.mode : 'hybrid';
  const topN = [10, 20, 30, 50].includes(Number(c.topN)) ? Number(c.topN) : 20;
  return { dbPath, mode, topN };
}

function readNeighborConfig(dbPath) {
  try {
    const cfgPath = path.join(path.dirname(dbPath), 'config.json');
    if (fs.existsSync(cfgPath)) return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch { /* 무시 */ }
  return {};
}

function findLauncher(dbPath, kind) {
  const dir = path.dirname(dbPath || DEFAULT_DB);
  const candidates = kind === 'quick'
    ? ['start_quick.vbs', 'quick_search.py']
    : ['AI_FileSearch.exe', 'start.vbs', 'app.py'];
  for (const name of candidates) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function runPython(script, envExtra, timeout = 25000) {
  return new Promise((resolve) => {
    execFile(
      'python',
      ['-X', 'utf8', '-c', script],
      {
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', ...envExtra },
        windowsHide: true,
        timeout,
        maxBuffer: 4 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, error: (stderr || err.message || 'Python 실행 실패').trim().slice(0, 300) });
          return;
        }
        try {
          resolve(JSON.parse(stdout.trim()));
        } catch (e) {
          resolve({ ok: false, error: '응답 파싱 실패: ' + (stdout || e.message).slice(0, 200) });
        }
      },
    );
  });
}

const PY_STATUS = `
import os, json, sqlite3
db_path = os.environ.get('FS_DB', '')
if not os.path.isfile(db_path):
    print(json.dumps({'ok': False, 'exists': False, 'error': 'index.db 파일을 찾을 수 없습니다.'}, ensure_ascii=False))
else:
    uri = 'file:' + db_path.replace('\\\\', '/') + '?mode=ro'
    conn = sqlite3.connect(uri, uri=True, timeout=10)
    total = conn.execute('SELECT COUNT(*) FROM files').fetchone()[0]
    folders = conn.execute("SELECT COUNT(*) FROM files WHERE kind='folder'").fetchone()[0]
    conn.close()
    print(json.dumps({'ok': True, 'exists': True, 'total': total, 'files': total - folders, 'folders': folders, 'size': os.path.getsize(db_path)}, ensure_ascii=False))
`;

const PY_SEARCH = `
import os, json, re, time, sqlite3, urllib.request
import numpy as np

t0 = time.time()
db_path = os.environ.get('FS_DB', '')
q = os.environ.get('FS_Q', '').strip()
mode = os.environ.get('FS_MODE', 'hybrid')
kind_f = os.environ.get('FS_KIND', 'all')
top_n = max(1, min(100, int(os.environ.get('FS_N', '20'))))
api_key = os.environ.get('FS_KEY', '').strip()

if not q:
    print(json.dumps({'ok': True, 'results': [], 'elapsed': 0, 'note': ''}, ensure_ascii=False))
    raise SystemExit(0)
if not os.path.isfile(db_path):
    print(json.dumps({'ok': False, 'results': [], 'error': 'index.db 파일을 찾을 수 없습니다.'}, ensure_ascii=False))
    raise SystemExit(0)

# 인라인 스마트 필터 파싱: ext:pdf, in:폴더, kind:folder
exts, ins, kinds, rest = [], [], [], []
for tok in q.split():
    tl = tok.lower()
    if tl.startswith('ext:') and len(tl) > 4: exts.append('.' + tl[4:].lstrip('.'))
    elif tl.startswith('in:') and len(tl) > 3: ins.append(tl[3:])
    elif tl.startswith('kind:') and tl[5:] in ('file', 'folder'): kinds.append(tl[5:])
    else: rest.append(tok)
clean_q = ' '.join(rest).strip()
eff_q = clean_q or q
ql = eff_q.lower()
tokens = [t for t in re.split(r'\\s+', ql) if t]
only_filters = not clean_q and bool(exts or ins or kinds)

uri = 'file:' + db_path.replace('\\\\', '/') + '?mode=ro'
conn = sqlite3.connect(uri, uri=True, timeout=10)
rows = conn.execute('SELECT path, kind, summary, mtime, size, vec FROM files').fetchall()
conn.close()

expected = 768 * 4
paths, kds, sums, mtimes, sizes, vecs = [], [], [], [], [], []
for p, k, s, mt, sz, vb in rows:
    if vb is None or len(vb) != expected: continue
    paths.append(p); kds.append(k or 'file'); sums.append(s or '')
    mtimes.append(mt or 0); sizes.append(sz or 0)
    vecs.append(np.frombuffer(vb, dtype=np.float32))

mat = np.vstack(vecs) if vecs else None
if mat is None:
    print(json.dumps({'ok': True, 'results': [], 'elapsed': time.time() - t0, 'note': '저장된 항목이 없습니다.'}, ensure_ascii=False))
    raise SystemExit(0)

sc = None
note = ''
if mode in ('hybrid', 'semantic') and not only_filters:
    if not api_key:
        mode = 'keyword'
        note = 'API 키가 없어 키워드 검색으로 대체했습니다.'
    else:
        try:
            url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent'
            body = json.dumps({'content': {'parts': [{'text': eff_q[:4000]}]}, 'taskType': 'RETRIEVAL_QUERY', 'outputDimensionality': 768}).encode('utf-8')
            req = urllib.request.Request(url, data=body, headers={'x-goog-api-key': api_key, 'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode('utf-8'))
            v = np.array(data['embedding']['values'], dtype=np.float32)
            nv = np.linalg.norm(v)
            if nv: v = v / nv
            sc = (mat @ v).astype(np.float32)
        except Exception:
            if mode == 'hybrid':
                mode = 'keyword'
                note = 'AI 응답이 지연되어 키워드 검색으로 보여드립니다.'
            else:
                print(json.dumps({'ok': False, 'results': [], 'error': 'AI 검색에 실패했습니다. 즉시 키워드 검색을 이용해 보십시오.'}, ensure_ascii=False))
                raise SystemExit(0)
elif only_filters:
    mode = 'keyword'

if sc is None:
    sc = np.zeros(len(paths), dtype=np.float32)

out = []
for i, p in enumerate(paths):
    k = kds[i]
    if kind_f in ('file', 'folder') and k != kind_f: continue
    if kinds and k not in kinds: continue
    pl = p.lower()
    if exts and not any(pl.endswith(e) for e in exts): continue
    if ins and not all(x in pl for x in ins): continue
    bn = os.path.basename(p.rstrip('\\\\/')).lower()
    sl = sums[i].lower()
    score = float(sc[i])
    if only_filters:
        score = 1.0
    elif mode == 'keyword':
        kw = 0.0; hit = False
        if ql in bn: kw += 0.65; hit = True
        if ql in sl: kw += 0.35; hit = True
        if tokens:
            nh = sum(1 for t in tokens if t in bn)
            sh = sum(1 for t in tokens if t in sl)
            ph = sum(1 for t in tokens if t in pl)
            if nh or sh or ph:
                hit = True
                kw += 0.30 * (nh / len(tokens)) + 0.20 * (sh / len(tokens)) + 0.10 * (ph / len(tokens))
        if not hit: continue
        score = min(1.0, kw)
    elif mode == 'hybrid':
        if ql in bn: score += 0.22
        if ql in sl: score += 0.10
        if tokens:
            score += 0.08 * (sum(1 for t in tokens if t in bn) / len(tokens))
            score += 0.05 * (sum(1 for t in tokens if t in sl) / len(tokens))
    else:
        if ql in bn: score += 0.15
    out.append({'kind': k, 'path': p, 'name': os.path.basename(p.rstrip('\\\\/')) or p, 'score': round(score, 4), 'summary': sums[i][:200], 'size': int(sizes[i]), 'mtime': float(mtimes[i])})

out.sort(key=lambda x: x['score'], reverse=True)
print(json.dumps({'ok': True, 'mode': mode, 'results': out[:top_n], 'elapsed': round(time.time() - t0, 3), 'note': note}, ensure_ascii=False))
`;

async function getStatus(cfg) {
  const c = normalizeCfg(cfg);
  const res = await runPython(PY_STATUS, { FS_DB: c.dbPath }, 8000);
  const neighbor = readNeighborConfig(c.dbPath);
  return {
    ...res,
    dbPath: c.dbPath,
    mode: c.mode,
    topN: c.topN,
    hasNeighborKey: !!neighbor.api_key,
    hasApp: !!findLauncher(c.dbPath, 'app'),
    hasQuick: !!findLauncher(c.dbPath, 'quick'),
  };
}

async function search(cfg, opts, fallbackKey = '') {
  const c = normalizeCfg(cfg);
  const o = opts && typeof opts === 'object' ? opts : {};
  const q = String(o.query || '').trim();
  const mode = ['hybrid', 'semantic', 'keyword'].includes(o.mode) ? o.mode : c.mode;
  const kind = ['all', 'file', 'folder'].includes(o.kind) ? o.kind : 'all';
  const topN = Math.max(1, Math.min(100, Number(o.topN) || c.topN));
  const neighbor = readNeighborConfig(c.dbPath);
  const key = neighbor.api_key || fallbackKey || '';
  return runPython(PY_SEARCH, {
    FS_DB: c.dbPath,
    FS_Q: q,
    FS_MODE: mode,
    FS_KIND: kind,
    FS_N: String(topN),
    FS_KEY: key,
  }, 25000);
}

module.exports = {
  DEFAULT_DB,
  defaults,
  normalizeCfg,
  findLauncher,
  getStatus,
  search,
};
