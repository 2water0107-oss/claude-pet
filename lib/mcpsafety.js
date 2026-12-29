// MCP 서버 연결 전 안전성 확인: 제작자, 권한, 패키지 정보, 위험 경고
async function getJson(url, ms = 8000) {
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const ago = (iso) => {
  const d = (Date.now() - new Date(iso).getTime()) / 86400000;
  return d < 1 ? '오늘' : d < 60 ? `${Math.floor(d)}일 전` : d < 700 ? `${Math.floor(d / 30)}개월 전` : `${(d / 365).toFixed(1)}년 전`;
};

// 이름·설명으로 짐작하는 권한 (정확한 목록이 아니라 '주의해서 볼 점')
const PERMS = [
  ['파일 읽기·쓰기', /filesystem|file system|\bfiles?\b|director|folder|disk|파일|폴더/i, 'mid'],
  ['명령·코드 실행', /\bshell\b|terminal|\bbash\b|powershell|\bexec|run (code|command)|sandbox|eval\b|명령/i, 'high'],
  ['브라우저·웹 접근', /browser|puppeteer|playwright|scrap|crawl|selenium|웹/i, 'mid'],
  ['데이터베이스', /database|\bsql\b|postgres|mysql|mongo|redis|sqlite|supabase|데이터베이스/i, 'mid'],
  ['계정·클라우드 서비스', /github|gitlab|slack|gmail|e-?mail|calendar|drive|notion|aws|azure|gcp|cloud|kubernetes|docker|jira|salesforce|discord|계정/i, 'mid'],
  ['결제·금융', /payment|stripe|bank|wallet|crypto|trading|결제/i, 'high'],
];

function publisherOf(name) {
  const [ns] = String(name).split('/');
  if (/^io\.github\./i.test(ns)) return { who: ns.replace(/^io\.github\./i, ''), how: `GitHub 계정 "${ns.replace(/^io\.github\./i, '')}"` };
  const parts = ns.split('.').reverse();
  if (parts.length >= 2) return { who: parts.join('.'), how: `도메인 ${parts.join('.')}` };
  return { who: ns, how: '알 수 없음' };
}

async function npmFacts(id, facts, warns) {
  const base = id.replace(/^(@?[^@]+)@.*$/, '$1');          // 버전 꼬리표 제거
  let doc;
  try { doc = await getJson(`https://registry.npmjs.org/${base.replace('/', '%2F')}`); }
  catch { warns.push(['mid', 'npm에서 패키지 정보를 가져오지 못했습니다. 인터넷 연결이나 패키지 이름을 확인하십시오.']); return null; }
  const latest = doc['dist-tags'] && doc['dist-tags'].latest;
  const v = (doc.versions && doc.versions[latest]) || {};
  const created = doc.time && doc.time.created, modified = doc.time && (doc.time[latest] || doc.time.modified);
  facts.push(['최신 버전', latest || '?']);
  if (created) facts.push(['처음 공개', ago(created)]);
  if (modified) facts.push(['마지막 배포', ago(modified)]);
  const maint = (doc.maintainers || []).map((m) => m.name).slice(0, 3).join(', ');
  facts.push(['npm 관리자', maint || '정보 없음']);
  facts.push(['라이선스', (typeof v.license === 'string' ? v.license : (v.license && v.license.type)) || '표시 없음']);
  const repo = (doc.repository && (doc.repository.url || doc.repository)) || '';
  let downloads = null;
  try { downloads = (await getJson(`https://api.npmjs.org/downloads/point/last-week/${base.replace('/', '%2F')}`, 6000)).downloads; } catch { /* 선택 정보 */ }
  if (downloads != null) facts.push(['주간 다운로드', downloads.toLocaleString('ko-KR') + '회']);
  const sc = v.scripts || {};
  const hook = ['preinstall', 'install', 'postinstall'].find((k) => sc[k]);
  if (hook) warns.push(['high', `설치할 때 자동으로 실행되는 스크립트(${hook})가 있습니다: ${String(sc[hook]).slice(0, 80)}`]);
  if (v.deprecated) warns.push(['high', `이 버전은 사용 중단(deprecated)으로 표시되어 있습니다: ${String(v.deprecated).slice(0, 80)}`]);
  if (created && Date.now() - new Date(created).getTime() < 30 * 86400000) warns.push(['mid', '만든 지 30일이 안 된 새 패키지입니다.']);
  if (downloads != null && downloads < 500) warns.push(['mid', `주간 다운로드가 ${downloads}회로 적어 검증된 사용자가 많지 않습니다.`]);
  if (!repo) warns.push(['mid', '소스 코드 저장소가 표시되어 있지 않아 코드를 확인하기 어렵습니다.']);
  if (!(typeof v.license === 'string' ? v.license : v.license && v.license.type)) warns.push(['low', '라이선스가 표시되어 있지 않습니다.']);
  return { latest, repo: String(repo).replace(/^git\+/, '').replace(/\.git$/, '') };
}

async function pypiFacts(id, facts, warns) {
  let doc;
  try { doc = await getJson(`https://pypi.org/pypi/${encodeURIComponent(id)}/json`); }
  catch { warns.push(['mid', 'PyPI에서 패키지 정보를 가져오지 못했습니다.']); return null; }
  const i = doc.info || {};
  facts.push(['최신 버전', i.version || '?']);
  facts.push(['제작자', i.author || i.author_email || '정보 없음']);
  facts.push(['라이선스', i.license ? String(i.license).slice(0, 40) : '표시 없음']);
  const files = Object.values(doc.releases || {}).flat();
  const first = files.map((f) => f.upload_time_iso_8601).filter(Boolean).sort()[0];
  if (first) { facts.push(['처음 공개', ago(first)]); if (Date.now() - new Date(first).getTime() < 30 * 86400000) warns.push(['mid', '만든 지 30일이 안 된 새 패키지입니다.']); }
  if (i.yanked) warns.push(['high', '이 버전은 배포 철회(yanked)되었습니다.']);
  const repo = (i.project_urls && (i.project_urls.Source || i.project_urls.Repository || i.project_urls.Homepage)) || i.home_page || '';
  if (!repo) warns.push(['mid', '소스 코드 저장소가 표시되어 있지 않습니다.']);
  return { latest: i.version, repo };
}

async function inspect(server, option) {
  const facts = [], warns = [], perms = [];
  const pub = publisherOf(server.name || '');
  const text = `${server.name} ${server.description}`;
  for (const [label, re, level] of PERMS) if (re.test(text)) perms.push({ label, level });

  let pin = null, repo = server.repo || '';
  facts.push(['제작자(등록 이름)', `${pub.who}  (${pub.how}으로 등록)`]);
  if (server.version) facts.push(['등록된 버전', server.version]);
  if (server.publishedAt) facts.push(['레지스트리 등록', ago(server.publishedAt)]);

  if (option.kind === 'cmd') {
    facts.push(['연결 방식', '내 컴퓨터에서 직접 실행 (직접 입력한 명령)']);
  } else if (option.kind === 'remote') {
    let host = '';
    try { host = new URL(option.url).host; } catch { /* 형식 오류는 연결 단계에서 거절 */ }
    facts.push(['연결 방식', `원격 서버 (${host})`]);
    warns.push(['mid', `내가 입력하거나 AI가 보내는 내용이 외부 서버(${host})로 전송됩니다. 개인정보가 포함될 수 있습니다.`]);
    if (!/^https:/i.test(option.url)) warns.push(['mid', '암호화되지 않은 주소입니다 (내 컴퓨터 안의 서버일 때만 사용하십시오).']);
  } else if (option.kind === 'npm' || option.kind === 'pypi') {
    facts.push(['연결 방식', `내 컴퓨터에서 직접 실행 (${option.kind === 'npm' ? 'npm/npx' : 'PyPI/uvx'})`]);
    warns.push(['mid', '이 서버는 내 컴퓨터에서 실행되며, 이 프로그램과 같은 사용자 권한으로 파일·네트워크에 접근할 수 있습니다.']);
    const info = option.kind === 'npm' ? await npmFacts(option.identifier, facts, warns) : await pypiFacts(option.identifier, facts, warns);
    if (info) { pin = info.latest || null; repo = repo || info.repo; }
    if (option.kind === 'npm' && !/@[\w.-]+$/.test(option.identifier.replace(/^@/, ''))) {
      warns.push(['low', '버전을 고정하지 않으면 실행할 때마다 최신 코드를 받아 옵니다. 연결할 때 "버전 고정"을 켜 두는 것을 권장합니다.']);
    }
  }
  if ((option.env || []).some((e) => e.secret || /key|token|secret|password/i.test(e.name))) {
    warns.push(['mid', '비밀 키(토큰)를 입력해야 합니다. 키는 암호화되어 저장되며 이 서버에만 전달되지만, 서버가 키를 어떻게 쓰는지는 보증되지 않습니다. 가능하면 권한을 최소로 줄인 키를 사용하십시오.']);
  }
  for (const p of perms) if (p.level === 'high') warns.push(['high', `"${p.label}" 기능이 있는 서버로 보입니다. 잘못 쓰이면 피해가 클 수 있습니다.`]);
  if (!/^io\.github\.|^[a-z]+(\.[a-z0-9-]+)+\//i.test(server.name || '')) warns.push(['mid', '제작자 정보를 확인할 수 없는 이름입니다.']);
  warns.push(['info', '공식 레지스트리는 이름의 소유권(GitHub 계정·도메인)을 확인하지만, 코드의 안전성까지 보증하지는 않습니다.']);

  const rank = { info: 0, low: 1, mid: 2, high: 3 };
  const top = warns.reduce((m, w) => Math.max(m, rank[w[0]]), 0);
  const risk = top >= 3 ? 'high' : top >= 2 || perms.length ? 'mid' : 'low';
  return {
    risk, publisher: pub, repo, facts, perms, pin,
    warnings: warns.map(([level, text]) => ({ level, text })),
    summary: { low: '위험 낮음', mid: '주의 필요', high: '위험 높음 — 신중히 결정하십시오' }[risk],
  };
}

// 주소나 명령을 직접 입력했을 때의 점검
async function inspectManual(text) {
  const t = String(text || '').trim();
  const base = { name: '(직접 입력)', description: t, version: '', repo: '' };
  if (/^https?:\/\//i.test(t)) return inspect(base, { kind: 'remote', url: t, env: [] });
  const tok = t.split(/\s+/);
  const arg = tok.slice(1).find((x) => !x.startsWith('-'));
  if (tok[0] === 'npx' && arg) return inspect(base, { kind: 'npm', identifier: arg, env: [] });
  if (tok[0] === 'uvx' && arg) return inspect(base, { kind: 'pypi', identifier: arg, env: [] });
  const r = await inspect(base, { kind: 'cmd', env: [] });
  r.warnings.unshift({ level: 'high', text: `"${tok[0]}" 명령을 내 컴퓨터에서 그대로 실행합니다. 출처를 알 수 없는 명령은 연결하지 마십시오.` });
  r.risk = 'high'; r.summary = '위험 높음 — 신중히 결정하십시오';
  return r;
}

module.exports = { inspect, inspectManual };
