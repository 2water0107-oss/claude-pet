// 알림 '화면 구석' 배치: 구석에 고정 · 화면 안 · 캐릭터를 가리지 않음 · 안 되면 null
const assert = require('assert');
const layout = require('../lib/layout');
const A = [{ x: 0, y: 0, width: 1920, height: 1040 }], B = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1280, height: 1000 }];
const inside = (r, a) => r.x >= a.x && r.y >= a.y && r.x + r.w <= a.x + a.width && r.y + r.h <= a.y + a.height;
const size = { w: 300, h: 120 }, W = 200, H = 124;           // 캐릭터 몸통(창에서 위 40px 제외)
let bad = 0, n = 0;
for (const corner of layout.CORNERS) {
  for (let px = -100; px <= 1900; px += 140) for (let py = -60; py <= 1000; py += 90) {
    const pet = { x: px, y: py, w: W, h: H }, r = layout.corner({ pet, size, areas: A, corner });
    n++;
    if (!r) continue;
    if (!inside(r, A[0]) || layout.intersects(r, pet) || r.side !== 'none' || r.content.w !== r.w - layout.PAD * 2) { bad++; console.log('✖', corner, px, py, JSON.stringify(r)); }
  }
}
assert.strictEqual(bad, 0, `${bad}곳 잘못된 배치`);
// 캐릭터가 멀리 있으면 정확히 그 구석 (여백 12px)
const far = { x: 800, y: 400, w: W, h: H };
let r = layout.corner({ pet: far, size, areas: A, corner: 'bottom-right' }); assert.deepStrictEqual([r.x + r.w, r.y + r.h], [1920 - 12, 1040 - 12]);
r = layout.corner({ pet: far, size, areas: A, corner: 'top-left' }); assert.deepStrictEqual([r.x, r.y], [12, 12]);
r = layout.corner({ pet: far, size, areas: A, corner: 'top-center' }); assert.strictEqual(r.x, Math.round((1920 - r.w) / 2));
// 캐릭터가 오른쪽 아래(기본 위치)에 있어도 비켜서 뜸: 캐릭터 머리 위
const home = { x: 1680, y: 916 + 40, w: W, h: H }; r = layout.corner({ pet: home, size, areas: A, corner: 'bottom-right' });
assert(r && !layout.intersects(r, home) && r.y + r.h <= home.y, '캐릭터 위로 비켜서 쌓임');
// 둘째 모니터에 캐릭터가 있으면 그 모니터의 구석
r = layout.corner({ pet: { x: 2400, y: 300, w: W, h: H }, size, areas: B, corner: 'bottom-left' }); assert(inside(r, B[1]) && r.x === 1920 + 12);
// 알림이 너무 크면 화면 안으로 줄임, 어디에도 못 두면 null
r = layout.corner({ pet: far, size: { w: 5000, h: 300 }, areas: A, corner: 'bottom-right' }); assert(inside(r, A[0]) && r.shrunk);
assert.strictEqual(layout.corner({ pet: far, size: { w: 5000, h: 5000 }, areas: A, corner: 'bottom-right' }), null, '화면 전체를 덮어야 하면 null (→ 캐릭터 옆 배치가 줄여서 처리)');
assert.strictEqual(layout.corner({ pet: { x: 0, y: 0, w: 1920, h: 1040 }, size, areas: A, corner: 'bottom-right' }), null);
console.log(`corner OK (${n}곳 검사)`);
