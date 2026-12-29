const b = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const r = document.getElementById('r'), a = document.getElementById('a');
Object.assign(r.style, { left: b.x - 11 + 'px', top: b.y - 11 + 'px', width: b.w + 12 + 'px', height: b.h + 12 + 'px' });
const below = b.y + b.h + 70 < innerHeight;
a.textContent = below ? '👆' : '👇';
Object.assign(a.style, { left: b.x + b.w / 2 - 22 + 'px', top: (below ? b.y + b.h + 12 : b.y - 72) + 'px' });
