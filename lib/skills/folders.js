// 폴더 감시: 다운로드 폴더 등에 새 파일이 생기면 알림
'use strict';
const fs = require('fs');
const path = require('path');
const { fill, lines } = require('./util');

const size = (n) => (n > 1073741824 ? (n / 1073741824).toFixed(1) + 'GB' : n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');

module.exports = {
  id: 'folders', name: '폴더 감시 (새 파일 알림)', icon: '📁', needs: null,
  desc: '다운로드 폴더 등에 새 파일이 생기면 알려 줍니다. 내려받는 중인 파일은 완료된 뒤에 알립니다.',
  fields: [
    { key: 'paths', label: '감시할 폴더 (한 줄에 하나, 비우면 다운로드 폴더)', type: 'textarea', def: '', hint: '예: C:\\Users\\내이름\\Downloads' },
    { key: 'ignore', label: '무시할 확장자 (쉼표로)', type: 'text', def: '.crdownload,.tmp,.part,.partial,.download,.ini' },
    { key: 'template', label: '알림 문구', type: 'textarea', def: '새 파일이 생겼습니다.\n{이름}\n크기: {크기}', hint: '쓸 수 있는 값: {이름} {크기} {폴더}' },
    { key: 'maxPerMin', label: '1분에 최대 알림 수', type: 'number', def: 4, min: 1, max: 20 },
  ],
  create(ctx) {
    const watchers = [], timers = new Map(), seen = new Map();
    let sent = [];
    const dirs = () => { const l = lines(ctx.cfg().paths).filter((p) => path.isAbsolute(p)); return (l.length ? l : [ctx.sys.downloads()]).filter(Boolean).slice(0, 5); };
    async function stable(file) {                      // 크기가 1.5초 동안 그대로여야 '다 받은 파일'
      const a = await fs.promises.stat(file); await new Promise((r) => setTimeout(r, 1500));
      const b = await fs.promises.stat(file); return a.isFile() && b.size === a.size && b.size > 0 ? b : null;
    }
    async function check(dir, name) {
      const c = ctx.cfg(), file = path.join(dir, name);
      if (name.startsWith('.') || name.startsWith('~$')) return;
      const ig = String(c.ignore || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
      if (ig.includes(path.extname(name).toLowerCase())) return;
      let st; try { st = await stable(file); } catch { return; }      // 지워졌거나 폴더면 무시
      if (!st) return;
      const key = file + '|' + Math.round(st.mtimeMs);
      if (seen.has(key)) return;
      seen.set(key, 1); if (seen.size > 500) seen.delete(seen.keys().next().value);
      const now = Date.now(); sent = sent.filter((t) => now - t < 60000);
      if (sent.length >= c.maxPerMin) { ctx.notify({ title: '폴더 감시', lines: ['새 파일이 계속 생기고 있습니다. (알림을 줄였습니다)'], key: 'folders-flood' }); return; }
      sent.push(now);
      ctx.notify({ title: '새 파일', icon: '📁', lines: fill(c.template, { 이름: name, 크기: size(st.size), 폴더: dir }).split('\n'), key: 'file:' + key, actions: [{ label: '폴더에서 보기', kind: 'showFile', path: file }] });
      ctx.emit('folder', { 이름: name, 크기: size(st.size), 폴더: dir });
    }
    return {
      start() {
        const bad = [];
        for (const d of dirs()) {
          try {
            const w = fs.watch(d, { persistent: false }, (ev, name) => {
              if (!name) return; const k = d + '|' + name;
              clearTimeout(timers.get(k)); timers.set(k, setTimeout(() => { timers.delete(k); check(d, String(name)).catch(() => {}); }, 800));
            });
            w.on('error', () => {}); watchers.push(w);
          } catch { bad.push(d); }
        }
        ctx.setStatus(bad.length ? 'error' : 'ok', bad.length ? `열 수 없는 폴더: ${bad.join(', ')}` : `감시 중 · ${dirs().join(', ')}`);
      },
      stop() { for (const w of watchers) { try { w.close(); } catch { /* 이미 닫힘 */ } } watchers.length = 0; for (const t of timers.values()) clearTimeout(t); timers.clear(); },
      check,
      async test() { const d = dirs()[0]; if (!d || !fs.existsSync(d)) return { ok: false, text: '감시할 폴더를 찾지 못했습니다.' }; ctx.notify({ title: '새 파일 (예시)', icon: '📁', lines: ['예시.pdf', '크기: 1MB'] }); return { ok: true, text: `감시 폴더: ${dirs().join(', ')}` }; },
    };
  },
};
