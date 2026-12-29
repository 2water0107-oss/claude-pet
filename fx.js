// 표정(눈 모양)과 '생각하는 중' 애니메이션을 그려 넣습니다. 모두 도트(사각형)로 그려서 이미지 파일이 필요 없습니다.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };

  // 글자로 그린 도트 그림을 사각형으로 바꿈 (가로로 이어진 칸은 하나로 합쳐 개수를 줄임)
  function art(parent, rows, pal, cell, x0, y0, cls) {
    const g = mk('g', cls ? { class: cls } : {}, parent);
    rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const c = row[x];
        if (c === '.' || !pal[c]) { x++; continue; }
        let n = 1;
        while (x + n < row.length && row[x + n] === c) n++;
        mk('rect', { x: x0 + x * cell, y: y0 + y * cell, width: n * cell, height: cell, fill: pal[c] }, g);
        x += n;
      }
    });
    return g;
  }
  const rects = (parent, list, fill, cls) => {
    const g = mk('g', cls ? { class: cls } : {}, parent);
    for (const [x, y, w, h, f] of list) mk('rect', { x, y, width: w, height: h, ...(f || fill ? { fill: f || fill } : { class: 'eye' }) }, g);
    return g;
  };

  // ───────── 표정: 눈 한 쌍 (왼쪽 눈 가운데 51,40 / 오른쪽 눈 가운데 110,40) ─────────
  let LX = 51, RX = 110, CY = 40;   // 눈 위치(setEyes 로 바뀜)
  const both = (fn) => [...fn(LX), ...fn(RX)];
  const caret = (cx) => [[cx - 8, 44, 4, 5], [cx - 4, 39, 8, 5], [cx + 4, 44, 4, 5]];                 // ^
  const line = (cx) => [[cx - 7, 44, 14, 3]];                                                          // ㅡ (감은 눈)
  const cross = (cx) => { const o = []; for (let i = 0; i < 5; i++) { o.push([cx - 10 + i * 4, CY - 10 + i * 4, 4, 4]); if (i !== 2) o.push([cx + 6 - i * 4, CY - 10 + i * 4, 4, 4]); } return o; };   // X
  const star = (cx) => [[cx - 8, CY - 2, 16, 4], [cx - 2, CY - 8, 4, 16], [cx - 5, CY - 5, 10, 10]];   // ✦
  const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

  function mountFaces(eyes) {
    const zx = RX - 110;
    rects(eyes, both(caret), null, 'fx fx-happy');
    rects(eyes, caret(RX), null, 'fx fx-wink');
    const sl = rects(eyes, both(line), null, 'fx fx-sleepy');
    mk('text', { x: 124 + zx, y: 22, class: 'zzz z1' }, sl).textContent = 'z';
    mk('text', { x: 134 + zx, y: 12, class: 'zzz z2' }, sl).textContent = 'Z';
    // 어지러움·반짝눈은 눈 하나하나를 따로 움직여야 두 눈의 위치가 흐트러지지 않음 (한 덩어리로 돌리면 눈이 위아래로 쌓임)
    const dz = mk('g', { class: 'fx fx-dizzy' }, eyes);
    rects(dz, cross(LX), null); rects(dz, cross(RX), null);
    const sp = mk('g', { class: 'fx fx-sparkle' }, eyes);
    rects(sp, star(LX), '#fff2a8'); rects(sp, star(RX), '#fff2a8');
    const hp = { X: '#ff6b81' };
    const heart = mk('g', { class: 'fx fx-heart' }, eyes);
    art(heart, HEART, hp, 3, LX - 10, CY - 9);
    art(heart, HEART, hp, 3, RX - 10, CY - 9);
    // 슬픔: 처진 눈썹 + 눈물
    const sad = mk('g', { class: 'fx fx-sad' }, eyes);
    rects(sad, [[LX - 9, 22, 6, 3], [LX - 4, 25, 6, 3], [RX + 4, 22, 6, 3], [RX - 2, 25, 6, 3]], null);
    mk('rect', { x: LX - 2, y: 54, width: 4, height: 6, fill: '#7fd6e8', class: 'tear' }, sad);
    // 화남: 안쪽이 내려간 눈썹
    const ang = mk('g', { class: 'fx fx-angry' }, eyes);
    rects(ang, [[LX - 10, 21, 6, 3], [LX - 5, 24, 6, 3], [LX, 27, 6, 3], [RX + 4, 21, 6, 3], [RX - 1, 24, 6, 3], [RX - 6, 27, 6, 3]], null);
  }

  // ───────── 생각하는 중: 머리 위에 나오는 그림들 (칸 4px, 왼쪽 위가 (0,0), 영역 200×56) ─────────
  const Y = '#ffd84a', G = '#8fa3b0', M = '#7fd6c8', W = '#e6eef2', O = '#d97757';
  function mountThink(svg) {
    // 1) 말풍선 … (점이 차례로 켜짐)
    const bub = mk('g', { class: 'th th-bubble' }, svg);
    art(bub, ['..XXXXXXXXX..', '.X.........X.', 'X...........X', 'X...........X', '.X.........X.', '..XXXXXXXXX..'], { X: W }, 4, 100, 6);
    art(bub, ['.X', '..'], { X: W }, 4, 96, 32);
    mk('rect', { x: 90, y: 40, width: 4, height: 4, fill: W }, bub);
    [0, 1, 2].forEach((i) => mk('rect', { x: 118 + i * 10, y: 22, width: 6, height: 6, fill: M, class: 'dot d' + i }, bub));
    // 2) 전구 (번쩍)
    const bulb = mk('g', { class: 'th th-bulb' }, svg);
    art(bulb, ['..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...YYY...', '...YYY...', '....Y....'], { X: Y, Y: G }, 4, 82, 4);
    rects(bulb, [[74, 6, 4, 4], [122, 6, 4, 4], [68, 22, 6, 3], [126, 22, 6, 3], [96, 0, 4, 3]], Y, 'rays');
    // 3) 물음표 (통통)
    const q = mk('g', { class: 'th th-question' }, svg);
    art(q, ['.XXXXX.', 'XX...XX', '.....XX', '....XX.', '...XX..', '...XX..', '.......', '...XX..', '...XX..'], { X: M }, 5, 82, 4);
    // 4) 톱니바퀴 두 개 (맞물려 돎)
    const gear = ['....X....', '.X.XXX.X.', '..XXXXX..', '.XXX.XXX.', 'XXX...XXX', '.XXX.XXX.', '..XXXXX..', '.X.XXX.X.', '....X....'];
    const g1 = mk('g', { class: 'th th-gears' }, svg);
    const pa = mk('g', { transform: 'translate(84 26)' }, g1), pb = mk('g', { transform: 'translate(112 20)' }, g1);
    art(mk('g', { class: 'gearA' }, pa), gear, { X: G }, 3, -13.5, -13.5);
    art(mk('g', { class: 'gearB' }, pb), gear, { X: M }, 3, -13.5, -13.5);
    // 5) 돋보기 (좌우로 살핌)
    const mg = mk('g', { class: 'th th-magnify' }, svg);
    art(mg, ['..XXXX...', '.X....X..', 'X......X.', 'X......X.', 'X......X.', '.X....X..', '..XXXXXY.', '.......YY', '........Y'], { X: W, Y: O }, 5, 70, 4);
    // 6) 로딩 막대 (칸이 차오름)
    const ld = mk('g', { class: 'th th-loading' }, svg);
    rects(ld, [[62, 16, 76, 4, W], [62, 36, 76, 4, W], [62, 16, 4, 24, W], [134, 16, 4, 24, W]], null);
    for (let i = 0; i < 6; i++) mk('rect', { x: 70 + i * 10, y: 23, width: 8, height: 10, fill: M, class: 'blk b' + i }, ld);
    // 7) 반짝반짝
    const sp = mk('g', { class: 'th th-sparkle' }, svg);
    [[70, 20, 0], [100, 6, 1], [128, 24, 2], [86, 38, 3], [116, 40, 4]].forEach(([x, y, i]) => {
      art(sp, ['..X..', '..X..', 'XXXXX', '..X..', '..X..'], { X: i % 2 ? Y : W }, 3, x, y, 'tw t' + i);
    });
    // 8) 코드 </>
    const cd = mk('g', { class: 'th th-code' }, svg);
    mk('text', { x: 100, y: 34, 'text-anchor': 'middle', class: 'codetxt' }, cd).textContent = '</>';
    mk('rect', { x: 126, y: 18, width: 5, height: 20, fill: M, class: 'caret' }, cd);
    // 9) 모래시계
    const hg = mk('g', { class: 'th th-hourglass' }, svg);
    art(hg, ['XXXXXXXXX', '.XYYYYYX.', '..XYYYX..', '...XYX...', '....X....', '...X.X...', '..X...X..', '.X..Y..X.', '.XYYYYYX.', 'XXXXXXXXX'], { X: W, Y: Y }, 4, 82, 4);
    mk('rect', { x: 98, y: 22, width: 4, height: 4, fill: Y, class: 'grain' }, hg);
    // 10) 시계 (바늘이 돎)
    const ck = mk('g', { class: 'th th-clock' }, svg);
    art(ck, ['..XXXXX..', '.X.....X.', 'X.......X', 'X.......X', 'X.......X', 'X.......X', 'X.......X', '.X.....X.', '..XXXXX..'], { X: W }, 5, 77, 4);
    const ctr = mk('g', { transform: 'translate(100 26.5)' }, ck);
    mk('rect', { x: -1.5, y: -16, width: 3, height: 16, fill: M }, mk('g', { class: 'hand min' }, ctr));
    mk('rect', { x: -1.5, y: -10, width: 3, height: 10, fill: Y }, mk('g', { class: 'hand' }, ctr));
    // 11) 커피 (김이 오름)
    const cf = mk('g', { class: 'th th-coffee' }, svg);
    art(cf, ['XXXXXXXX..', 'XYYYYYYXXX', 'XYYYYYYX.X', 'XYYYYYYXXX', '.XYYYYX...', '..XXXX....'], { X: W, Y: O }, 5, 80, 22);
    mk('rect', { x: 92, y: 10, width: 4, height: 8, fill: W, class: 'steam' }, cf);
    mk('rect', { x: 104, y: 10, width: 4, height: 8, fill: W, class: 'steam s2' }, cf);
    // 12) 책 (페이지가 넘어감)
    const bk = mk('g', { class: 'th th-book' }, svg);
    art(bk, ['XXXXXXXXXXXX', 'XYYYYXYYYYYX', 'XYYYYXYYYYYX', 'XYYYYXYYYYYX', 'XYYYYXYYYYYX', 'XXXXXXXXXXXX'], { X: M, Y: W }, 5, 70, 14);
    mk('rect', { x: 100, y: 19, width: 25, height: 20, fill: '#b9c7d0', class: 'page' }, bk);
    // 13) 로켓
    const rk = mk('g', { class: 'th th-rocket' }, svg);
    art(rk, ['...X...', '..XXX..', '..XYX..', '..XXX..', '.XXXXX.', '.XXXXX.', 'XX.X.XX', 'X..X..X'], { X: W, Y: M }, 4, 86, 2);
    mk('rect', { x: 98, y: 36, width: 4, height: 10, fill: O, class: 'flame' }, rk);
    mk('rect', { x: 94, y: 36, width: 4, height: 6, fill: Y, class: 'flame' }, rk);
    // 14) 레이더 (빙글 훑고 점이 깜빡)
    const rd = mk('g', { class: 'th th-radar' }, svg);
    art(rd, ['..XXXXX..', '.X.....X.', 'X.......X', 'X.......X', 'X.......X', 'X.......X', 'X.......X', '.X.....X.', '..XXXXX..'], { X: M }, 5, 77, 4);
    const rc = mk('g', { transform: 'translate(100 26.5)' }, rd);
    mk('rect', { x: -1.5, y: -18, width: 3, height: 18, fill: '#5fd49a' }, mk('g', { class: 'sweep' }, rc));
    mk('rect', { x: 8, y: 16, width: 5, height: 5, fill: Y, class: 'blip' }, rd);
    mk('rect', { x: 88, y: 14, width: 5, height: 5, fill: Y, class: 'blip b2' }, rd);
    // 15) 주사위
    const dc = mk('g', { class: 'th th-dice' }, svg);
    art(dc, ['XXXXXXXX', 'XYY..YYX', 'XYY..YYX', 'X..YY..X', 'X..YY..X', 'XYY..YYX', 'XYY..YYX', 'XXXXXXXX'], { X: W, Y: '#1b2b39' }, 5, 80, 6);
    // 16) 신호 물결
    const wvg = mk('g', { class: 'th th-waves' }, svg);
    [0, 1, 2].forEach((i) => mk('rect', { x: 70 + i * 4, y: 12 + i * 10, width: 60 - i * 8, height: 4, fill: i % 2 ? M : W, class: 'wv w' + (i + 1) }, wvg));
    return ['bubble', 'bulb', 'question', 'gears', 'magnify', 'loading', 'sparkle', 'code', 'hourglass', 'clock', 'coffee', 'book', 'rocket', 'radar', 'dice', 'wave'];
  }

  // 눈 위치 조정: gap = 양쪽 눈을 바깥으로 벌리는 칸 수(음수면 모음), dy = 아래로 내리는 칸 수(음수면 올림)
  let curGap = 0, curDy = 0;
  function setEyes(eyes, gap, dy) {
    gap = Math.max(-8, Math.min(8, Math.round(Number(gap) || 0))); dy = Math.max(-8, Math.min(8, Math.round(Number(dy) || 0)));
    if (gap === curGap && dy === curDy) return;          // 그대로면 다시 그리지 않음 (표정이 깜빡이는 것 방지)
    curGap = gap; curDy = dy;
    for (const n of [...eyes.querySelectorAll('.fx')]) n.remove();
    const L = eyes.querySelector('#eyeL'), R = eyes.querySelector('#eyeR');
    if (L) { L.setAttribute('x', 45 - gap); L.setAttribute('y', 29 + dy); }
    if (R) { R.setAttribute('x', 104 + gap); R.setAttribute('y', 29 + dy); }
    LX = 51 - gap; RX = 110 + gap; CY = 40 + dy;
    mountFaces(eyes);
    if (dy) for (const n of eyes.querySelectorAll('.fx rect, .fx text')) n.setAttribute('y', Number(n.getAttribute('y')) + dy);
  }

  window.__fx = { mountFaces, mountThink, setEyes };
})();
