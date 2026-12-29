// 말풍선(알림) 화면: 알림 카드를 쌓아 보여 주고, 시간이 지나면 사라집니다. (마우스를 올리면 잠시 멈춤)
// 알림 내용은 바깥(메일·웹)에서 온 글일 수 있어서 항상 textContent 로만 넣습니다.
(() => {
  const api = window.api;
  const stack = document.getElementById('stack');
  const root = document.documentElement;
  const MAX = 3;
  const cards = new Map();                       // id → { el, left, ttl, hover, bar }

  const chime = (m) => { try { if (window.appSound) window.appSound.play(m.soundType, m.volume); } catch { /* 소리를 못 내도 알림은 계속 */ } };

  let rt = 0;
  const report = () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => api.size(stack.offsetHeight)); };
  new ResizeObserver(report).observe(stack);

  function remove(id, why, silent) {
    const c = cards.get(id);
    if (!c) return;
    cards.delete(id);
    c.el.remove();
    if (!silent) api.gone({ id, why });
    report();
  }

  function add(msg) {
    const card = msg && msg.card;
    if (!card || cards.has(card.id)) return;
    while (cards.size >= MAX) remove(cards.keys().next().value, 'bumped');
    const el = document.createElement('div');
    el.className = 'card ' + (card.level || 'info');
    const hd = document.createElement('div'); hd.className = 'hd';
    const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = card.icon || '🔔';
    const tt = document.createElement('span'); tt.className = 'tt'; if (!['app', 'timer', 'alarm', 'system'].includes(card.source)) tt.setAttribute('data-no-i18n', ''); tt.textContent = card.title || '';
    const x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '✕'; x.title = '닫기';
    x.addEventListener('click', () => remove(card.id, 'closed'));
    if (Number(msg.snoozeMin) > 0) {                 // 다시 알림(스누즈): 지금은 치우고 N분 뒤에 같은 알림을 다시 보여 줌
      const z = document.createElement('button'); z.className = 'x z'; z.type = 'button'; z.textContent = '💤'; z.title = `스누즈 · ${Number(msg.snoozeMin)}분`;
      z.addEventListener('click', () => { api.snooze({ id: card.id }); remove(card.id, 'snooze'); });
      hd.append(ic, tt, z, x);
    } else hd.append(ic, tt, x);
    el.appendChild(hd);
    (card.lines || []).forEach((l, i) => { const d = document.createElement('div'); d.className = 'ln' + (i === 0 ? ' first' : ''); if (!['app', 'timer', 'alarm', 'system'].includes(card.source)) d.setAttribute('data-no-i18n', ''); d.textContent = l; el.appendChild(d); });
    if ((card.actions || []).length) {
      const a = document.createElement('div'); a.className = 'acts';
      card.actions.forEach((ac, idx) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = ac.label;
        b.addEventListener('click', () => { api.action({ id: card.id, idx }); remove(card.id, 'action'); });
        a.appendChild(b);
      });
      el.appendChild(a);
    }
    const rec = { el, left: card.ttl || 0, ttl: card.ttl || 0, hover: false, bar: null };
    if (rec.ttl) { const bar = document.createElement('div'); bar.className = 'bar'; el.appendChild(bar); rec.bar = bar; }
    el.addEventListener('mouseenter', () => { rec.hover = true; });
    el.addEventListener('mouseleave', () => { rec.hover = false; });
    stack.appendChild(el);
    cards.set(card.id, rec);
    if (msg.sound && !card.silent) chime(msg);
    report();
  }

  setInterval(() => {                            // 남은 시간 줄이기 (마우스가 올라가 있으면 멈춤)
    for (const [id, c] of [...cards]) {
      if (!c.ttl || c.hover) continue;
      c.left -= 200;
      if (c.bar) c.bar.style.transform = `scaleX(${Math.max(0, c.left / c.ttl)})`;
      if (c.left <= 0) remove(id, 'timeout');
    }
  }, 200);

  api.onAdd(add);
  api.onClear(() => { for (const id of [...cards.keys()]) remove(id, 'clear', true); });
  api.onLayout((l) => {
    if (!l) return;
    root.classList.remove('side-above', 'side-below', 'side-left', 'side-right', 'side-none');
    root.classList.add('side-' + l.side);
    root.style.setProperty('--tail', l.tail + 'px');
    report();
  });
  api.ready();
})();
