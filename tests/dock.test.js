// 벽에 붙이면 숨기기 판정(layout.dockSide)과 대화창 전체화면 영역(layout.fullArea)
const assert = require('assert');
const layout = require('../lib/layout');
const S = { w: 200, h: 164 }, one = [{ x: 0, y: 0, width: 1920, height: 1040 }], two = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1280, height: 1000 }];
const d = (x, y = 500, areas = one, strict = true) => layout.dockSide({ pos: { x, y }, size: S, areas, strict });
// 끌어서 놓기(엄격): 캐릭터 팔이 벽에 닿아야 숨음 (창이 벽 밖으로 12px 이상)
assert.strictEqual(d(100), null); assert.strictEqual(d(-5), null); assert.strictEqual(d(-12).side, 'left');
assert.strictEqual(d(1720), null); assert.strictEqual(d(1920 - 200 + 11), null); assert.strictEqual(d(1920 - 200 + 12).side, 'right');
let r = d(-40); assert.deepStrictEqual([r.homeX, r.hiddenX], [0, -170], '왼쪽: 30px 칸만 남기고 숨음');
r = d(1740); assert.deepStrictEqual([r.homeX, r.hiddenX], [1720, 1890], '오른쪽');
// 던져서 벽에 부딪혀 멈춤(느슨): 창이 벽에 닿으면 숨음
assert.strictEqual(d(0, 500, one, false).side, 'left'); assert.strictEqual(d(1720, 500, one, false).side, 'right'); assert.strictEqual(d(30, 500, one, false), null);
// 모니터가 옆에 이어진 쪽은 벽이 아님 (첫 모니터 오른쪽 = 둘째 모니터로 이어짐), 바깥쪽 벽만 해당
assert.strictEqual(d(1735, 500, two), null, '이어진 모니터 사이는 벽이 아님'); assert.strictEqual(d(-20, 500, two).side, 'left');
r = d(3200 - 200 + 15, 500, two); assert(r && r.side === 'right' && r.hiddenX === 3200 - 30, '둘째 모니터 바깥 벽');
r = d(1920 - 20, 500, two); assert.strictEqual(r, null, '둘째 모니터 왼쪽도 이어져 있음');
// 전체화면: 캐릭터가 있는 모니터의 작업 영역을 가득 채움
let f = layout.fullArea({ pet: { x: 300, y: 300, w: 200, h: 124 }, areas: two }); assert.deepStrictEqual([f.x, f.y, f.w, f.h, f.side, f.full], [0, 0, 1920, 1040, 'none', true]); assert.deepStrictEqual(f.content, { w: 1912, h: 1032 });
f = layout.fullArea({ pet: { x: 2400, y: 300, w: 200, h: 124 }, areas: two }); assert.deepStrictEqual([f.x, f.w, f.h], [1920, 1280, 1000]);
console.log('dock OK');
