// MCP 서버 검색 (공식 레지스트리). 연결은 mcpclient.js 가 직접 처리합니다.
const BASES = [
  'https://registry.modelcontextprotocol.io/v0.1/servers',
  'https://registry.modelcontextprotocol.io/v0/servers',
];

function shortName(full) {
  const last = String(full).split('/').pop() || 'mcp';
  let n = last.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  if (!n) n = 'server';                                   // 한글 이름 등 영문이 없을 때
  return /^[a-z]/.test(n) ? n : 's-' + n;
}

function normalize(item) {
  const s = item.server || item;
  if (!s || !s.name) return null;
  const options = [];
  for (const p of s.packages || []) {
    const type = p.registryType || p.registry_name;
    const id = p.identifier || p.name;
    if (!id || (type !== 'npm' && type !== 'pypi')) continue;
    const env = (p.environmentVariables || p.environment_variables || [])
      .filter((e) => e && e.name)
      .map((e) => ({ name: e.name, required: !!(e.isRequired || e.is_required), secret: !!(e.isSecret || e.is_secret) }));
    options.push({ kind: type, identifier: id, env });
  }
  for (const r of s.remotes || []) {
    const t = r.type || r.transport_type;
    if (r.url && (t === 'streamable-http' || t === 'http')) options.push({ kind: 'remote', url: r.url, env: [] });
  }
  const meta = (item._meta && (item._meta['io.modelcontextprotocol.registry/official'] || {})) || {};
  const repo = (s.repository && (s.repository.url || s.repository)) || '';
  return {
    name: s.name, short: shortName(s.name), description: s.description || '', version: s.version || '', options,
    repo: String(repo).replace(/^git\+/, '').replace(/\.git$/, ''), publishedAt: meta.publishedAt || '', status: meta.status || '',
  };
}

async function search(q) {
  let lastErr = null;
  for (const base of BASES) {
    try {
      const r = await fetch(`${base}?search=${encodeURIComponent(q)}&limit=25`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) { lastErr = new Error(`레지스트리 응답 오류 (${r.status})`); continue; }
      const data = await r.json();
      const seen = new Set(), list = [];
      for (const it of data.servers || []) {
        const n = normalize(it);
        if (n && !seen.has(n.name)) { seen.add(n.name); list.push(n); }
      }
      return list;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('검색에 실패했습니다.');
}

module.exports = { search, shortName };
