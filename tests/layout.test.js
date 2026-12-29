// 배치 계산 핵심 검증: 겹치지 않음 · 화면 밖으로 안 나감 · 깜빡임 없음
const assert = require('assert');
const { place, intersects } = require('../lib/layout');
const A = { x: 0, y: 0, width: 1920, height: 1040 };       // 작업표시줄 제외한 영역
const A2 = { x: 1920, y: 0, width: 1280, height: 1000 };   // 오른쪽 보조 모니터
const PET = (x, y) => ({ x, y, w: 200, h: 164 });
const inside = (r, wa, m = 8) => r.x >= wa.x + m && r.y >= wa.y + m && r.x + r.w <= wa.x + wa.width - m && r.y + r.h <= wa.y + wa.height - m;
let n = 0;

// 1) 여러 위치에서: 캐릭터와 겹치지 않고, 화면 안에 있어야 함 (대화창 360x430)
for (const areas of [[A], [A, A2]]) {
  for (let x = -100; x <= 3200; x += 137) for (let y = 0; y <= 880; y += 59) {
    const pet = PET(x, y);
    const r = place({ pet, size: { w: 360, h: 430 }, areas });
    const wa = areas.find((a) => pet.x + 100 >= a.x && pet.x + 100 < a.x + a.width) || areas[0];
    assert(!intersects(r, pet), `겹침 pet=${x},${y} side=${r.side}`);
    if (x >= 0 && x <= 1720) assert(inside(r, wa) || r.shrunk, `화면 밖 pet=${x},${y} ${JSON.stringify(r)}`);
    n++;
  }
}
// 2) 천장 근처: 위에 자리가 없으면 아래로 가야 함
let r = place({ pet: PET(800, 20), size: { w: 360, h: 430 }, areas: [A] });
assert.strictEqual(r.side, 'below'); assert(!intersects(r, PET(800, 20)));
// 3) 바닥에 있을 때(일반적): 위
r = place({ pet: PET(800, 1040 - 164 + 6), size: { w: 360, h: 430 }, areas: [A] });
assert.strictEqual(r.side, 'above');
// 4) 오른쪽 끝: 가로로 화면 밖으로 안 나가고 꼬리는 캐릭터를 가리킴
r = place({ pet: PET(1720, 800), size: { w: 360, h: 430 }, areas: [A] });
assert(r.x + r.w <= 1920 - 8); assert(r.tail > 18 && r.tail <= r.w - 18);
// 5) 깜빡임 방지: 경계에서 캐릭터를 1px씩 움직여도 위↔아래가 계속 뒤바뀌면 안 됨
let side = null, flips = 0;
for (let y = 700; y >= 350; y -= 1) {
  const q = place({ pet: PET(800, y), size: { w: 360, h: 430 }, areas: [A], prev: side });
  if (side && q.side !== side) flips++;
  side = q.side;
}
for (let y = 350; y <= 700; y += 1) {
  const q = place({ pet: PET(800, y), size: { w: 360, h: 430 }, areas: [A], prev: side });
  if (side && q.side !== side) flips++;
  side = q.side;
}
assert(flips <= 2, `위/아래 전환이 너무 잦음: ${flips}`);
// 6) 아주 작은 화면(1366x680): 원하는 크기가 안 들어가면 줄여서라도 겹치지 않아야 함
const S = { x: 0, y: 0, width: 1366, height: 680 };
for (let x = 0; x <= 1166; x += 100) for (let y = 0; y <= 520; y += 40) {
  const pet = PET(x, y); const q = place({ pet, size: { w: 360, h: 430 }, areas: [S] });
  assert(!intersects(q, pet), `작은 화면 겹침 ${x},${y} ${q.side}`); n++;
}
// 7) 말풍선(작은 창)은 거의 항상 그대로 들어감
r = place({ pet: PET(900, 500), size: { w: 300, h: 90 }, areas: [A], min: { w: 200, h: 50 } });
assert.strictEqual(r.side, 'above'); assert(!r.shrunk);
console.log(`layout OK (${n}개 위치 검사 + 경계 테스트, 위/아래 전환 ${flips}회)`);
