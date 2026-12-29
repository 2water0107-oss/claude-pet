// 대화창·말풍선 창을 캐릭터 옆에 놓는 계산 (화면·창 API 없이 숫자만 다루는 순수 함수라 테스트하기 쉽습니다)
//  - 캐릭터 창과 겹치지 않고, 작업표시줄·화면 가장자리 밖으로 나가지 않게 위 → 아래 → 오른쪽 → 왼쪽 순서로 자리를 고릅니다.
//  - 어디에도 원하는 크기가 안 들어가면 가장 넓은 쪽에 맞춰 줄입니다. (저장된 원래 크기는 그대로 둡니다)
//  - 위/아래를 오가는 경계에서 깜빡이지 않도록, 지금 있는 쪽이 아직 들어가면 유지하고 '위'로 돌아갈 때는 여유가 있어야 합니다.
'use strict';

const TAIL = 12;          // 캐릭터를 가리키는 꼬리 칸 (창 안쪽 여백)
const PAD = 4;            // 테두리가 잘리지 않게 창 둘레에 두는 여백
const ORDER = ['above', 'below', 'right', 'left'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const horizontal = (side) => side === 'left' || side === 'right';
// 창 전체 크기 = 내용 + 둘레 여백 + (캐릭터 쪽) 꼬리
const extra = (side) => ({ w: PAD * 2 + (horizontal(side) ? TAIL : 0), h: PAD * 2 + (horizontal(side) ? 0 : TAIL) });

const bodyY = (pet) => pet.y + pet.h - 61;      // 캐릭터 몸통의 높이 (창 아래쪽에서 61px 위)

function pickArea(pet, areas) {
  const cx = pet.x + pet.w / 2, cy = bodyY(pet);
  let best = areas[0], bd = Infinity;
  for (const a of areas) {
    const dx = cx < a.x ? a.x - cx : cx > a.x + a.width ? cx - (a.x + a.width) : 0;
    const dy = cy < a.y ? a.y - cy : cy > a.y + a.height ? cy - (a.y + a.height) : 0;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

// side 쪽에 둘 수 있는 '내용' 최대 크기
function room(side, pet, wa, gap, margin) {
  const L = wa.x + margin, R = wa.x + wa.width - margin, T = wa.y + margin, B = wa.y + wa.height - margin;
  const e = extra(side);
  let w, h;
  if (side === 'above') { w = R - L; h = pet.y - gap - T; }
  else if (side === 'below') { w = R - L; h = B - (pet.y + pet.h + gap); }
  else if (side === 'right') { w = R - (pet.x + pet.w + gap); h = B - T; }
  else { w = pet.x - gap - L; h = B - T; }
  return { w: w - e.w, h: h - e.h };
}

function rectFor(side, s, pet, wa, gap, margin) {
  const e = extra(side);
  const w = Math.round(s.w + e.w), h = Math.round(s.h + e.h);
  const L = wa.x + margin, R = wa.x + wa.width - margin, T = wa.y + margin, B = wa.y + wa.height - margin;
  const cx = pet.x + pet.w / 2, cy = bodyY(pet);
  let x, y;
  if (side === 'above') { x = cx - w / 2; y = pet.y - gap - h; }
  else if (side === 'below') { x = cx - w / 2; y = pet.y + pet.h + gap; }
  else if (side === 'right') { x = pet.x + pet.w + gap; y = cy - h / 2; }
  else { x = pet.x - gap - w; y = cy - h / 2; }
  // 캐릭터와 마주 보는 축은 그대로 두고, 나란한 축만 화면 안으로 밀어 넣음
  if (horizontal(side)) y = clamp(y, T, Math.max(T, B - h)); else x = clamp(x, L, Math.max(L, R - w));
  x = Math.round(x); y = Math.round(y);
  const tail = horizontal(side) ? clamp(Math.round(cy - y), 18, Math.max(18, h - 18)) : clamp(Math.round(cx - x), 18, Math.max(18, w - 18));
  return { x, y, w, h, side, tail, content: { w: Math.round(s.w), h: Math.round(s.h) } };
}

// pet: 캐릭터 창 {x,y,w,h} · size: 원하는 내용 크기 {w,h} · areas: 모니터 작업 영역들 [{x,y,width,height}] · prev: 지난번에 고른 쪽
function place({ pet, size, areas, prev, min, gap = 4, margin = 8, hyst = 28 }) {
  min = min || { w: 220, h: 100 };
  const wa = pickArea(pet, areas);
  const want = { w: Math.max(1, size.w), h: Math.max(1, size.h) };
  const ok = (side, more = 0) => {
    const r = room(side, pet, wa, gap, margin);
    return horizontal(side) ? r.w >= want.w + more && r.h >= want.h : r.h >= want.h + more && r.w >= want.w;
  };

  let side = null;
  if (ok('above', prev && prev !== 'above' ? hyst : 0)) side = 'above';
  else if (prev && prev !== 'above' && ok(prev)) side = prev;
  else side = ORDER.find((s) => ok(s)) || null;

  let s = want, shrunk = false;
  if (!side) {                                    // 어디에도 안 들어감 → 가장 넓은 쪽에 맞춰 줄임
    const c = ORDER.map((o) => {
      const r = room(o, pet, wa, gap, margin);
      const w = Math.min(want.w, r.w), h = Math.min(want.h, r.h);
      return { o, w, h, valid: w >= min.w && h >= min.h, area: Math.max(0, w) * Math.max(0, h) };
    });
    const pool = c.some((x) => x.valid) ? c.filter((x) => x.valid) : c;
    pool.sort((a, b) => b.area - a.area || ORDER.indexOf(a.o) - ORDER.indexOf(b.o));
    const best = pool[0];
    side = best.o; s = { w: Math.max(80, best.w), h: Math.max(60, best.h) }; shrunk = true;
  }
  const r = rectFor(side, s, pet, wa, gap, margin);
  r.shrunk = shrunk;
  return r;
}

const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// ── 화면 구석 고정 배치 (알림 위치를 '화면 구석'으로 정했을 때) ──
//  - 캐릭터가 어디 있든 알림은 정해 둔 구석(작업표시줄 위)에 쌓입니다. 꼬리는 없습니다. (side: 'none')
//  - 캐릭터가 그 구석에 있어서 가리게 되면, 캐릭터 창을 비켜서 같은 쪽 가장자리에 붙입니다. 어디에도 못 두면 null (→ 캐릭터 옆 배치로 대신함)
const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'top-center'];
function corner({ pet, size, areas, corner: where = 'bottom-right', gap = 4, margin = 12 }) {
  if (!CORNERS.includes(where)) where = 'bottom-right';
  const wa = pickArea(pet, areas);
  const w = Math.round(Math.min(Math.max(1, size.w) + PAD * 2, wa.width - margin * 2));
  const h = Math.round(Math.min(Math.max(1, size.h) + PAD * 2, wa.height - margin * 2));
  const L = wa.x + margin, R = wa.x + wa.width - margin - w, T = wa.y + margin, B = wa.y + wa.height - margin - h;
  const x = where.endsWith('left') ? L : where === 'top-center' ? Math.round(wa.x + (wa.width - w) / 2) : R;
  const y = where.startsWith('top') ? T : B;
  let r = { x, y, w, h };
  if (intersects(r, pet)) {
    const tries = where.startsWith('top')
      ? [{ x, y: pet.y + pet.h + gap }, { x, y: pet.y - gap - h }]
      : [{ x, y: pet.y - gap - h }, { x, y: pet.y + pet.h + gap }];
    tries.push({ x: pet.x - gap - w, y }, { x: pet.x + pet.w + gap, y });
    const fit = tries.find((t) => t.x >= L && t.x <= Math.max(L, R) && t.y >= T && t.y <= Math.max(T, B) && !intersects({ x: t.x, y: t.y, w, h }, pet));
    if (!fit) return null;
    r = { x: Math.round(fit.x), y: Math.round(fit.y), w, h };
  }
  return { ...r, side: 'none', tail: 0, content: { w: w - PAD * 2, h: h - PAD * 2 }, shrunk: size.w + PAD * 2 > w || size.h + PAD * 2 > h };
}

// ── 벽에 붙이면 숨기기: 캐릭터 창이 화면 왼쪽/오른쪽 벽에 닿았는지 판정 ──
//  strict(끌어서 놓음): 캐릭터 팔이 벽에 닿을 만큼(창이 벽 밖으로 12px 이상) 붙여야 함 / 느슨(던져서 벽에 부딪혀 멈춤): 창이 벽에 닿으면 됨
//  모니터가 옆에 이어져 있는 쪽은 벽이 아니므로 제외합니다. 결과: { side, homeX(나와 있을 때 x), hiddenX(숨었을 때 x), wa }
function dockSide({ pos, size, areas, strict = true, tab = 30, near = 12 }) {
  const wa = pickArea({ x: pos.x, y: pos.y, w: size.w, h: size.h }, areas);
  const others = areas.filter((a) => a !== wa);
  const vOverlap = (a) => a.y < wa.y + wa.height && a.y + a.height > wa.y;
  const leftFree = !others.some((a) => vOverlap(a) && a.x < wa.x && a.x + a.width > wa.x - 4);
  const rightFree = !others.some((a) => vOverlap(a) && a.x + a.width > wa.x + wa.width && a.x < wa.x + wa.width + 4);
  const left = strict ? pos.x <= wa.x - near : pos.x <= wa.x + 2;
  const right = strict ? pos.x + size.w >= wa.x + wa.width + near : pos.x + size.w >= wa.x + wa.width - 2;
  if (left && leftFree) return { side: 'left', homeX: wa.x, hiddenX: wa.x - size.w + tab, wa };
  if (right && rightFree) return { side: 'right', homeX: wa.x + wa.width - size.w, hiddenX: wa.x + wa.width - tab, wa };
  return null;
}

// ── 대화창 전체화면: 캐릭터가 있는 모니터의 작업 영역(작업표시줄 제외)을 가득 채움 ──
function fullArea({ pet, areas }) {
  const wa = pickArea(pet, areas);
  return { x: wa.x, y: wa.y, w: wa.width, h: wa.height, side: 'none', tail: 0, full: true, content: { w: wa.width - PAD * 2, h: wa.height - PAD * 2 } };
}

module.exports = { place, corner, dockSide, fullArea, pickArea, intersects, TAIL, PAD, ORDER, CORNERS };
