// 시스템 경고: 배터리 부족 · 디스크 부족 · 메모리 부족 · CPU 과열(오래 높음)
'use strict';

module.exports = {
  id: 'sysalert', name: '시스템 경고', icon: '🔋', needs: null,
  desc: '배터리가 부족하거나 디스크·메모리가 거의 찼을 때 캐릭터가 알려 줍니다. 같은 경고는 정한 시간 동안 다시 알리지 않습니다.',
  fields: [
    { key: 'battery', label: '배터리 부족 알림', type: 'bool', def: true }, { key: 'batteryPct', label: '배터리 기준 (%)', type: 'number', def: 20, min: 5, max: 50 },
    { key: 'disk', label: '디스크 부족 알림', type: 'bool', def: true }, { key: 'diskPct', label: '디스크 사용률 기준 (%)', type: 'number', def: 92, min: 70, max: 99 },
    { key: 'mem', label: '메모리 부족 알림', type: 'bool', def: true }, { key: 'memPct', label: '메모리 사용률 기준 (%)', type: 'number', def: 92, min: 70, max: 99 },
    { key: 'cpu', label: 'CPU 오래 높음 알림', type: 'bool', def: false }, { key: 'cpuPct', label: 'CPU 기준 (%)', type: 'number', def: 95, min: 70, max: 100 },
    { key: 'cooldown', label: '같은 경고 다시 알리기까지 (분)', type: 'number', def: 30, min: 5, max: 720 },
  ],
  create(ctx) {
    const last = {}, hits = { mem: 0, cpu: 0 };
    function warn(kind, title, lines) {
      const now = Date.now();
      if (last[kind] && now - last[kind] < ctx.cfg().cooldown * 60000) return;
      last[kind] = now; ctx.notify({ title, lines, level: 'warn', key: 'sys-' + kind, ttl: 15000 });
      ctx.emit('sysalert', { 종류: title });
    }
    function tick() {
      const c = ctx.cfg(), s = ctx.sys.stats();
      const b = ctx.sys.battery && ctx.sys.battery();
      if (c.battery && b && !b.charging && b.level * 100 <= c.batteryPct) warn('battery', '🔋 배터리 부족', [`배터리가 ${Math.round(b.level * 100)}% 남았습니다.`, '충전기를 연결하십시오.']);
      if (c.disk && s.diskTotal) { const p = Math.round(s.diskUsed / s.diskTotal * 100); if (p >= c.diskPct) warn('disk', '💾 디스크 부족', [`디스크가 ${p}% 찼습니다.`, `남은 공간 ${((s.diskTotal - s.diskUsed) / 1073741824).toFixed(1)}GB`]); }
      const mp = Math.round(s.memUsed / s.memTotal * 100);
      hits.mem = c.mem && mp >= c.memPct ? hits.mem + 1 : 0;
      if (hits.mem >= 3) warn('mem', '🧠 메모리 부족', [`메모리를 ${mp}% 쓰고 있습니다.`, '안 쓰는 프로그램을 닫아 보십시오.']);
      hits.cpu = c.cpu && s.cpu >= c.cpuPct ? hits.cpu + 1 : 0;
      if (hits.cpu >= 6) warn('cpu', '🔥 CPU 사용량 높음', [`CPU가 ${s.cpu}%로 계속 높습니다.`, '작업 관리자에서 원인을 확인하십시오.']);
      const bt = b ? ` · 배터리 ${Math.round(b.level * 100)}%${b.charging ? '(충전 중)' : ''}` : '';
      ctx.setStatus('ok', `감시 중 · 메모리 ${mp}%${bt}`);
    }
    return {
      start() { ctx.setStatus('wait', '확인 준비 중…'); ctx.every(20000, async () => tick(), { delay: 4000 }); },
      stop() {}, tick, _hits: hits, _last: last,
      async test() { ctx.notify({ title: '🔋 시스템 경고 (예시)', lines: ['이런 모양으로 알려 드립니다.'], level: 'warn' }); return { ok: true, text: '예시 알림을 띄웠습니다.' }; },
    };
  },
};
