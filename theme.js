// 화면 색상 모드(다크 / 화이트 / 시스템 설정 따라가기). 창을 열 때 바로 적용하고, 설정에서 바꾸면 열려 있는 창에도 곧바로 반영합니다.
(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'cp-theme';
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const ok = (v) => (v === 'light' || v === 'system' ? v : 'dark');
  let pref = 'dark';
  try { pref = ok(window.localStorage.getItem(KEY)); } catch { /* 저장소를 못 써도 괜찮음 */ }   // 지난번 값을 먼저 적용해서 창이 열릴 때 색이 번쩍이지 않게 함

  function apply() {
    const t = pref === 'light' || (pref === 'system' && mq && mq.matches) ? 'light' : 'dark';
    root.dataset.theme = t;
    root.style.colorScheme = t;
  }
  function set(v) {
    pref = ok(v);
    try { window.localStorage.setItem(KEY, pref); } catch { /* 무시 */ }
    apply();
  }
  window.appTheme = { set, get: () => pref, resolved: () => root.dataset.theme };
  if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', apply);
  apply();

  const api = window.api;
  if (api && typeof api.getSettings === 'function') Promise.resolve(api.getSettings()).then((s) => set(s && s.theme)).catch(() => {});
  if (api && typeof api.onThemeChanged === 'function') api.onThemeChanged((v) => set(v));
})();
