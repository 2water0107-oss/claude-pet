const s = document.getElementById('s');
let start = null, r = null;
window.addon.onShot((url) => { document.getElementById('i').src = url; });
onmousedown = (e) => { start = e; };
onmousemove = (e) => {
  if (!start) return;
  r = { x: Math.min(start.clientX, e.clientX), y: Math.min(start.clientY, e.clientY), w: Math.abs(e.clientX - start.clientX), h: Math.abs(e.clientY - start.clientY) };
  Object.assign(s.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
};
onmouseup = () => window.addon.crop(r && { x: r.x / innerWidth, y: r.y / innerHeight, w: r.w / innerWidth, h: r.h / innerHeight });
onkeydown = (e) => { if (e.key === 'Escape') window.addon.crop(null); };
