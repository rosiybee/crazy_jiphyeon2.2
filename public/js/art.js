/*
 * 크레이지 집현동 - 절차적 2.5D 장난감 그래픽 (Canvas 2D)
 * 모든 그래픽은 최초 로딩 시 한 번 그려서 텍스처로 재사용한다.
 * 향후 PNG/WebP 에셋으로 교체할 때는 같은 키로 이미지를 등록하면 된다.
 * 광원: 화면 좌측 상단 / 그림자: 우측 하단
 */
(function (root) {
  'use strict';
  var R = 2; // 내부 해상도 배율 (선명도)
  var T = 48;

  // ---------- 공통 도우미 ----------
  function canvas(w, h, r) {
    r = r || R;
    var c = document.createElement('canvas');
    c.width = Math.ceil(w * r); c.height = Math.ceil(h * r);
    var ctx = c.getContext('2d');
    ctx.scale(r, r);
    c.logicalW = w; c.logicalH = h;
    return { c: c, ctx: ctx };
  }
  function hexToRgb(h) {
    if (h.indexOf('rgb') === 0) return h.replace(/[^\d,.]/g, '').split(',').slice(0, 3).map(Number);
    h = h.replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function shade(hex, a) {
    var c = hexToRgb(hex);
    var t = a < 0 ? 0 : 255, p = Math.abs(a);
    return 'rgb(' + c.map(function (v) { return Math.round((t - v) * p + v); }).join(',') + ')';
  }
  function rgba(hex, a) { var c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, Math.PI * 2); }
  function lin(ctx, x0, y0, x1, y1, stops) { var g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
  function rad(ctx, x, y, r, stops, x0, y0) { var g = ctx.createRadialGradient(x0 != null ? x0 : x, y0 != null ? y0 : y, 0, x, y, r); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
  function fillWith(ctx, style) { ctx.fillStyle = style; ctx.fill(); }
  // 구 형태 (방사형 그라데이션 + 하이라이트 + 반사광)
  function sphere(ctx, x, y, r, base, opts) {
    opts = opts || {};
    ell(ctx, x, y, r, r * (opts.squash || 1));
    fillWith(ctx, rad(ctx, x, y, r * 1.05, [[0, shade(base, 0.55)], [0.45, base], [1, shade(base, -0.28)]], x - r * 0.42, y - r * 0.45));
    // 반사광
    ctx.save(); ell(ctx, x, y, r, r * (opts.squash || 1)); ctx.clip();
    ell(ctx, x + r * 0.35, y + r * 0.62, r * 0.65, r * 0.32, -0.4);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
    ctx.restore();
    ell(ctx, x - r * 0.38, y - r * 0.42, r * 0.32, r * 0.2, -0.7);
    ctx.fillStyle = 'rgba(255,255,255,' + (opts.gloss != null ? opts.gloss : 0.6) + ')'; ctx.fill();
  }
  // 2.5D 상자: (x,y)~(x+w,y+d) 바닥 점유, 높이 h
  function box(ctx, x, y, w, d, h, top, front, r, opts) {
    opts = opts || {};
    r = r == null ? 6 : r;
    // 앞면
    rr(ctx, x, y + d - h - r, w, h + r, r);
    fillWith(ctx, lin(ctx, 0, y + d - h, 0, y + d, [[0, shade(front, 0.08)], [1, shade(front, -0.18)]]));
    // 윗면
    rr(ctx, x, y - h, w, d, r);
    fillWith(ctx, lin(ctx, x, y - h, x + w * 0.6, y + d - h, [[0, shade(top, 0.22)], [1, top]]));
    // 윗면 모서리 하이라이트
    ctx.save();
    rr(ctx, x + 1, y - h + 1, w - 2, d - 2, Math.max(1, r - 1));
    ctx.strokeStyle = 'rgba(255,255,255,' + (opts.rim != null ? opts.rim : 0.45) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
    // 앞면 상단 경계 음영
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    ctx.fillRect(x + r * 0.5, y + d - h, w - r, 1.5);
  }
  function softShadow(ctx, x, y, w, d, r, a) {
    ctx.save();
    if ('filter' in ctx) ctx.filter = 'blur(3px)';
    rr(ctx, x + 3, y + 4, w, d, r);
    ctx.fillStyle = 'rgba(40,30,60,' + (a || 0.16) + ')'; ctx.fill();
    ctx.restore();
  }
  function star(ctx, x, y, r1, r2, n) {
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / n;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }
  function seeded(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // ======================================================================
  // 캐릭터: 모든 플레이어 공통 마시멜로 (머리·몸통 구분 없는 말랑한 둥근 사각 몸 + 아주 작은 발 두 개)
  // 몸통과 눈을 별도 텍스처로 만들어 겹쳐 그린다 → 몸 변형(Squash & Stretch)은 이미지 배율로, 감정은 눈 텍스처 교체로 표현.
  // 좌표계 58x62, 발밑 기준점 y=60.8 (탈것·말풍선·라벨 위치와 호환)
  // ======================================================================
  var CH_W = 58, CH_H = 62, CX = 29;
  var MM = { body: '#FFF9F1', side: '#F2E4D2', pink: '255,170,170', line: '#6B4E3D', eye: '#3B2A22', foot: '#F6EADC' };
  var SKIN_L = MM.body, SKIN_D = MM.side, INK = MM.eye; // 탈것 손잡이 등에서 쓰는 손 색 = 마시멜로 색
  // 말랑한 네모: 세로가 가로보다 아주 약간 더 길고 모서리는 크게 둥글다. 눈은 가운데보다 조금 아래, 간격은 넓게
  var MM_TOP = 14.6, MM_BOT = 58.4, MM_L = 8, MM_R = 50, EYE_Y = 39, EYE_GAP = 8.6;

  function mmPath(ctx) {
    var l = MM_L, r = MM_R, t = MM_TOP, b = MM_BOT, k = 14;
    ctx.beginPath();
    ctx.moveTo(l + k, t);
    ctx.bezierCurveTo(CX - 7, t - 2, CX + 7, t - 2, r - k, t);           // 윗면이 살짝 봉긋
    ctx.bezierCurveTo(r - 3, t, r, t + 4, r + 0.6, t + k);
    ctx.bezierCurveTo(r + 1.6, CX + 12, r + 1.4, b - 9, r - 1, b - 3.5);  // 옆구리가 말랑하게 부풂
    ctx.bezierCurveTo(r - 3.5, b + 0.2, r - 9, b + 0.8, CX, b + 0.8);
    ctx.bezierCurveTo(l + 9, b + 0.8, l + 3.5, b + 0.2, l + 1, b - 3.5);
    ctx.bezierCurveTo(l - 1.4, b - 9, l - 1.6, CX + 12, l - 0.6, t + k);
    ctx.bezierCurveTo(l, t + 4, l + 3, t, l + k, t);
    ctx.closePath();
  }
  // 굽기 단계별 색 (0 = 원래 색, 3 = 진하게 탄 갈색). [위, 가운데, 아래, 발]
  var ROAST = [
    ['#FFFCF6', MM.body, '#FBEDE3', MM.foot],
    ['#FBE7C8', '#F1D2A6', '#E7BF8F', '#EBCDA5'],
    ['#EBB980', '#D99E62', '#C6874D', '#D4A06C'],
    ['#B97A4B', '#9E6037', '#874B2B', '#A36A42']
  ];
  function mmFoot(ctx, x, y, lv) { // 동글동글한 작은 발
    ell(ctx, x, y, 4.6, 2.7); ctx.fillStyle = ROAST[lv || 0][3]; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = MM.line; ctx.stroke();
  }
  // frame: 'idle' | 'w1' | 'w2' (걷기: 발을 번갈아 앞으로), lv: 굽기 단계 0~3
  function marshmallowBodyCanvas(frame, r, lv) {
    lv = Math.max(0, Math.min(3, lv | 0));
    var k = canvas(CH_W, CH_H, r), ctx = k.ctx, col = ROAST[lv];
    var fl = 0, fr = 0;
    if (frame === 'w1') { fl = -1.3; fr = 0.2; } else if (frame === 'w2') { fl = 0.2; fr = -1.3; }
    mmFoot(ctx, CX - 8, 59.2 + fl, lv); mmFoot(ctx, CX + 8, 59.2 + fr, lv);
    mmPath(ctx);
    ctx.fillStyle = lin(ctx, 0, MM_TOP, 0, MM_BOT, [[0, col[0]], [0.55, col[1]], [1, col[2]]]); ctx.fill();
    ctx.save(); mmPath(ctx); ctx.clip();
    // 옆면의 아주 옅은 그늘 + 하단의 은은한 분홍빛
    ctx.fillStyle = lin(ctx, MM_L, 0, MM_L + 7, 0, [[0, 'rgba(232,214,192,0.55)'], [1, 'rgba(232,214,192,0)']]); ctx.fillRect(MM_L - 2, MM_TOP, 9, 46);
    ctx.fillStyle = lin(ctx, MM_R, 0, MM_R - 7, 0, [[0, 'rgba(232,214,192,0.55)'], [1, 'rgba(232,214,192,0)']]); ctx.fillRect(MM_R - 7, MM_TOP, 9, 46);
    if (lv < 2) { ctx.fillStyle = lin(ctx, 0, MM_BOT - 13, 0, MM_BOT + 1, [[0, 'rgba(' + MM.pink + ',0)'], [1, 'rgba(' + MM.pink + ',' + (lv ? 0.22 : 0.42) + ')']]); ctx.fillRect(MM_L - 2, MM_BOT - 13, 48, 15); }
    if (lv) { // 구워진 자국: 윗면과 모서리가 더 진하게
      ctx.fillStyle = lin(ctx, 0, MM_TOP - 1, 0, MM_TOP + 9, [[0, 'rgba(90,50,25,' + (0.18 * lv) + ')'], [1, 'rgba(90,50,25,0)']]); ctx.fillRect(MM_L - 2, MM_TOP - 2, 48, 12);
    }
    // 보송한 무광 질감: 강한 반사광 대신 넓고 옅은 밝은 면
    ell(ctx, CX - 6, MM_TOP + 8, 14, 6, -0.15); ctx.fillStyle = 'rgba(255,255,255,' + (lv ? 0.12 : 0.32) + ')'; ctx.fill();
    // 볼 터치 (모든 마시멜로 공통, 구워질수록 옅어짐)
    if (lv < 3) [[CX - EYE_GAP - 4.2, EYE_Y + 5.4], [CX + EYE_GAP + 4.2, EYE_Y + 5.4]].forEach(function (c) {
      ell(ctx, c[0], c[1], 3.8, 2.2); ctx.fillStyle = rad(ctx, c[0], c[1], 4, [[0, 'rgba(' + MM.pink + ',' + (lv ? 0.25 : 0.5) + ')'], [1, 'rgba(' + MM.pink + ',0)']]); ctx.fill();
    });
    ctx.restore();
    mmPath(ctx); ctx.lineWidth = 1.15; ctx.lineJoin = 'round'; ctx.strokeStyle = MM.line; ctx.stroke();
    return k.c;
  }
  // 눈만으로 감정 표현 (입·코·눈썹 없음)
  var MM_EXPRS = ['normal', 'blink', 'joy', 'star', 'surprised', 'tense', 'angry', 'tired', 'dizzy', 'faint'];
  function mmEye(ctx, x, y, expr, s) { // s: -1 왼쪽 눈, 1 오른쪽 눈
    var c = MM.eye;
    ctx.save(); ctx.translate(x, y); ctx.scale(1.12, 1.12); ctx.translate(-x, -y); // 눈을 살짝 크게
    ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 1.1;
    switch (expr) {
      case 'blink': ctx.beginPath(); ctx.moveTo(x - 1.7, y + 0.6); ctx.lineTo(x + 1.7, y + 0.6); ctx.stroke(); break;
      case 'joy': ctx.beginPath(); ctx.moveTo(x - 2.3, y + 1.3); ctx.lineTo(x, y - 1.4); ctx.lineTo(x + 2.3, y + 1.3); ctx.stroke(); break;
      case 'star': star(ctx, x, y, 2.9, 1.25, 5); ctx.fill(); break;
      case 'surprised': ell(ctx, x, y, 2.3, 2.6); ctx.fill(); break;
      case 'tense': ctx.beginPath(); ctx.moveTo(x + s * 1.9, y - 2); ctx.lineTo(x - s * 1.7, y); ctx.lineTo(x + s * 1.9, y + 2); ctx.stroke(); break;
      case 'angry':
        // 눈 안쪽(얼굴 가운데 쪽)이 낮게 깎인 눈 = 화남
        ctx.save(); ctx.beginPath(); ctx.moveTo(x - s * 3, y + 0.4); ctx.lineTo(x + s * 3, y - 3.6); ctx.lineTo(x + s * 3, y + 4); ctx.lineTo(x - s * 3, y + 4); ctx.closePath(); ctx.clip();
        ell(ctx, x, y + 0.3, 2, 2.7); ctx.fill(); ctx.restore();
        ctx.beginPath(); ctx.moveTo(x - s * 2.6, y + 0.1); ctx.lineTo(x + s * 2.4, y - 2.9); ctx.stroke(); break;
      case 'tired':
        ctx.save(); ctx.beginPath(); ctx.rect(x - 3, y, 6, 4); ctx.clip(); ell(ctx, x, y, 1.9, 2.4); ctx.fill(); ctx.restore();
        ctx.beginPath(); ctx.moveTo(x - 2.3, y); ctx.lineTo(x + 2.3, y); ctx.stroke(); break;
      case 'dizzy':
        ctx.lineWidth = 0.9; ctx.beginPath();
        for (var a = 0; a <= Math.PI * 4.2; a += 0.25) { var rr2 = 0.25 + a * 0.19; var px2 = x + Math.cos(a * s) * rr2, py2 = y + Math.sin(a * s) * rr2; if (a === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2); }
        ctx.stroke(); break;
      case 'faint': ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - 2.4, y + 0.4); ctx.lineTo(x + 2.4, y + 0.4); ctx.stroke(); break;
      default: // 단순한 짙은 갈색 세로 타원 눈 (반짝임 없음)
        ell(ctx, x, y, 1.75, 2.75); ctx.fill();
    }
    ctx.restore();
  }
  function marshmallowEyesCanvas(expr, r) {
    var k = canvas(CH_W, CH_H, r), ctx = k.ctx;
    mmEye(ctx, CX - EYE_GAP, EYE_Y, expr, -1); mmEye(ctx, CX + EYE_GAP, EYE_Y, expr, 1);
    return k.c;
  }
  // DOM UI(대기실·결과 화면)용 합성 이미지
  function marshmallowCanvas(expr, frame, r, lv) {
    var k = canvas(CH_W, CH_H, r || 3);
    var b = marshmallowBodyCanvas(frame || 'idle', r || 3, lv), e = marshmallowEyesCanvas(expr || 'normal', r || 3);
    k.ctx.drawImage(b, 0, 0, CH_W, CH_H); k.ctx.drawImage(e, 0, 0, CH_W, CH_H);
    return k.c;
  }
  // 어지러움 상태: 머리 위를 도는 작은 별
  function dizzyStarCanvas() {
    var k = canvas(10, 10), ctx = k.ctx;
    star(ctx, 5, 5, 4.2, 1.9, 5); ctx.fillStyle = '#FFD54A'; ctx.fill(); ctx.lineWidth = 0.8; ctx.strokeStyle = '#D79A2A'; ctx.stroke();
    return k.c;
  }

  // ======================================================================
  // 탈것 (캐릭터와 같은 58x62 좌표계, 발밑 기준점 동일) — back: 캐릭터 뒤 / front: 캐릭터 앞
  // ======================================================================
  var RIDE_LIFT = { chair: 7, cart: 6, cup: 4, sled: 3 };
  function wheel(ctx, x, y, r) { ell(ctx, x, y, r, r * 0.9); ctx.fillStyle = '#3A3F4D'; ctx.fill(); ell(ctx, x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.3); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(); }
  function drawRide(ctx, type, dir, layer) {
    var cx = CX, side = dir === 'side', up = dir === 'up';
    var hw = side ? 0.8 : 1; // 측면은 폭을 약간 줄임
    if (type === 'chair') { // 사무실: 사무용 의자
      var seatC = '#5C7BC4';
      var backrest = function () { rr(ctx, side ? cx - 13 : cx - 9.5, side ? 33 : 35, side ? 6 : 19, 17, 6); fillWith(ctx, lin(ctx, 0, 33, 0, 52, [[0, shade(seatC, 0.2)], [1, shade(seatC, -0.1)]])); };
      if (layer === 'back') { if (!up) backrest(); return; }
      ell(ctx, cx, 59.6, 11 * hw, 2.4); ctx.fillStyle = '#9AA3B5'; ctx.fill();
      wheel(ctx, cx - 9 * hw, 60.2, 1.7); wheel(ctx, cx + 9 * hw, 60.2, 1.7); if (!side) { wheel(ctx, cx - 3.5, 61, 1.6); wheel(ctx, cx + 3.5, 61, 1.6); }
      ctx.fillStyle = '#B8C0CE'; ctx.fillRect(cx - 1.2, 55.5, 2.4, 4);
      rr(ctx, cx - 11 * hw, 51.5, 22 * hw, 5, 2.5); fillWith(ctx, lin(ctx, 0, 51.5, 0, 56.5, [[0, shade(seatC, 0.25)], [1, seatC]]));
      if (up) backrest();
    } else if (type === 'cart') { // 마트: 쇼핑카트 (철망 바구니 + 빨간 손잡이)
      var w = 26 * hw;
      if (layer === 'back') {
        rr(ctx, cx - w / 2, 44, w, 4, 2); ctx.fillStyle = '#AEB8C6'; ctx.fill();
        if (!up) { rr(ctx, cx - w / 2 - 1, 38, w + 2, 3, 1.5); ctx.fillStyle = '#F25C5C'; ctx.fill(); }
        return;
      }
      wheel(ctx, cx - 9 * hw, 60.6, 2); wheel(ctx, cx + 9 * hw, 60.6, 2);
      ctx.fillStyle = '#9AA6B6'; ctx.fillRect(cx - 10 * hw, 57.5, 20 * hw, 1.6);
      ctx.beginPath(); ctx.moveTo(cx - w / 2, 47); ctx.lineTo(cx + w / 2, 47); ctx.lineTo(cx + w / 2 - 2, 57); ctx.lineTo(cx - w / 2 + 2, 57); ctx.closePath();
      ctx.fillStyle = 'rgba(220,230,242,0.55)'; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = '#B9C4D3'; ctx.stroke();
      ctx.strokeStyle = 'rgba(160,172,190,0.9)'; ctx.lineWidth = 0.8;
      for (var i = 1; i < 6; i++) { var gx = cx - w / 2 + i * w / 6; ctx.beginPath(); ctx.moveTo(gx, 47.5); ctx.lineTo(gx - (gx - cx) * 0.1, 56.5); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(cx - w / 2 + 1, 52); ctx.lineTo(cx + w / 2 - 1, 52); ctx.stroke();
      rr(ctx, cx - w / 2, 46, w, 2.2, 1.1); ctx.fillStyle = '#E5EBF2'; ctx.fill();
      if (up) { rr(ctx, cx - w / 2 - 1, 44, w + 2, 3, 1.5); ctx.fillStyle = '#F25C5C'; ctx.fill(); }
    } else if (type === 'cup') { // 카페: 커피잔 (마시멜로가 잔 안에 쏙)
      var cw = side ? 24 : 28;
      if (layer === 'back') {
        ell(ctx, cx, 46, cw / 2, 3.6); ctx.fillStyle = '#C98B5A'; ctx.fill();
        ell(ctx, cx, 46, cw / 2 - 1.5, 2.6); ctx.fillStyle = '#8A5434'; ctx.fill();
        return;
      }
      ell(ctx, cx, 60.4, cw / 2 + 5, 2.8); ctx.fillStyle = '#F2E6D8'; ctx.fill(); // 받침 접시
      ell(ctx, cx, 59.6, cw / 2 + 4, 2.2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx - cw / 2, 46); ctx.lineTo(cx + cw / 2, 46); ctx.quadraticCurveTo(cx + cw / 2 - 1, 58.5, cx, 59); ctx.quadraticCurveTo(cx - cw / 2 + 1, 58.5, cx - cw / 2, 46); ctx.closePath();
      fillWith(ctx, lin(ctx, cx - cw / 2, 0, cx + cw / 2, 0, [[0, '#FFFFFF'], [0.6, '#FFF4F0'], [1, '#EBD9D0']]));
      rr(ctx, cx - cw / 2 + 2, 50, cw - 4, 2.4, 1.2); ctx.fillStyle = '#FF9FB0'; ctx.fill();
      if (!side || true) { ctx.beginPath(); ctx.arc(cx + cw / 2 + 0.5, 51.5, 3.6, -1.3, 1.3); ctx.lineWidth = 2; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(); }
      ell(ctx, cx - cw / 4, 49, 2, 3, 0.2); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    } else if (type === 'sled') { // 크리스마스: 눈썰매 (빨간 나무 썰매 + 금색 날)
      var sw = 28 * hw;
      if (layer === 'back') { if (!up) { rr(ctx, cx - sw / 2 + 1, 45, sw - 2, 6, 3); ctx.fillStyle = '#C94A4A'; ctx.fill(); } return; }
      ctx.lineWidth = 1.8; ctx.strokeStyle = '#E9B949'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - sw / 2 + 2, 60.5); ctx.lineTo(cx + sw / 2 - 3, 60.5); ctx.quadraticCurveTo(cx + sw / 2 + 2, 60.5, cx + sw / 2 + 1, 56); ctx.stroke();
      ctx.fillStyle = '#E9B949'; ctx.fillRect(cx - sw / 2 + 5, 57, 1.6, 3.5); ctx.fillRect(cx + sw / 2 - 7, 57, 1.6, 3.5);
      rr(ctx, cx - sw / 2, 51, sw, 6.5, 3); fillWith(ctx, lin(ctx, 0, 51, 0, 57.5, [[0, '#F47A7A'], [1, '#D04848']]));
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (var s2 = 0; s2 < 4; s2++) ctx.fillRect(cx - sw / 2 + 4 + s2 * (sw - 8) / 3, 53.2, 2.2, 2.2);
      if (up) { rr(ctx, cx - sw / 2 + 1, 46, sw - 2, 6, 3); ctx.fillStyle = '#C94A4A'; ctx.fill(); }
    }
  }
  function rideCanvas(type, dir, layer) {
    var k = canvas(CH_W, CH_H);
    drawRide(k.ctx, type, dir, layer);
    return k.c;
  }
  // 아이템 아이콘용 미니 탈것
  function rideIcon(ctx, type, cx, cy) {
    ctx.save(); ctx.translate(cx - 29 * 0.62, cy - 56 * 0.62); ctx.scale(0.62, 0.62);
    drawRide(ctx, type, 'down', 'back'); drawRide(ctx, type, 'down', 'front');
    if (type === 'chair') { rr(ctx, CX - 9.5, 35, 19, 17, 6); ctx.fillStyle = '#4A5A80'; ctx.fill(); drawRide(ctx, type, 'down', 'front'); }
    ctx.restore();
  }

  // ---------- 기믹 연출 텍스처 ----------
  function sprayCanvas() { // 정수기 분출: 피해 물줄기와 구분되는 점선형 물보라
    var k = canvas(T, T), ctx = k.ctx;
    var rnd = seeded(21);
    for (var i = 0; i < 16; i++) { ell(ctx, 6 + rnd() * 36, 8 + rnd() * 32, 1.5 + rnd() * 2.6, 1.5 + rnd() * 2.6); ctx.fillStyle = 'rgba(120,205,255,' + (0.45 + rnd() * 0.4) + ')'; ctx.fill(); }
    rr(ctx, 4, 4, T - 8, T - 8, 10); ctx.strokeStyle = 'rgba(120,205,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    return k.c;
  }
  function splashBigCanvas() {
    var k = canvas(150, 130), ctx = k.ctx;
    var rnd = seeded(77);
    ell(ctx, 75, 96, 66, 26); ctx.fillStyle = rad(ctx, 75, 96, 66, [[0, 'rgba(150,220,255,0.75)'], [1, 'rgba(150,220,255,0)']]); ctx.fill();
    // 왕관 모양 물기둥
    for (var i = 0; i < 9; i++) {
      var a = -Math.PI / 2 + (i - 4) * 0.32, len = 54 + rnd() * 26, w = 9 + rnd() * 5;
      ctx.save(); ctx.translate(75, 92); ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(-w * 0.6, -len * 0.6, 0, -len); ctx.quadraticCurveTo(w * 0.6, -len * 0.6, w, 0); ctx.closePath();
      fillWith(ctx, lin(ctx, 0, 0, 0, -len, [[0, 'rgba(70,170,250,0.85)'], [0.6, 'rgba(140,215,255,0.9)'], [1, 'rgba(255,255,255,0.95)']]));
      ell(ctx, 0, -len - 4, w * 0.55, w * 0.55); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
      ctx.restore();
    }
    for (var j = 0; j < 22; j++) { var r = 2 + rnd() * 5; ell(ctx, 10 + rnd() * 130, 6 + rnd() * 90, r, r); ctx.fillStyle = j % 3 ? 'rgba(120,205,255,0.85)' : 'rgba(255,255,255,0.95)'; ctx.fill(); }
    ell(ctx, 75, 90, 30, 14); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    return k.c;
  }
  // 정수기 특수 물줄기 한 칸 (가로 방향, 세로는 회전해서 재사용). 일반 물줄기와 구분되도록 넓은 하늘색 띠 + 흰 심
  function jetCanvas() {
    var k = canvas(T, T), ctx = k.ctx;
    ctx.fillStyle = lin(ctx, 0, 6, 0, T - 6, [[0, 'rgba(90,185,255,0)'], [0.2, 'rgba(90,185,255,0.75)'], [0.5, 'rgba(225,246,255,0.95)'], [0.8, 'rgba(90,185,255,0.75)'], [1, 'rgba(90,185,255,0)']]);
    ctx.fillRect(0, 6, T, T - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, T / 2 - 2.5, T, 5);
    var rnd = seeded(5);
    for (var i = 0; i < 6; i++) { ell(ctx, rnd() * T, 8 + rnd() * (T - 16), 2 + rnd() * 2, 1.5 + rnd()); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
    return k.c;
  }
  function glowCanvas(color) {
    var k = canvas(96, 96), ctx = k.ctx;
    ell(ctx, 48, 48, 46, 40); ctx.fillStyle = rad(ctx, 48, 48, 46, [[0, rgba(color, 0.75)], [0.6, rgba(color, 0.35)], [1, rgba(color, 0)]]); ctx.fill();
    return k.c;
  }

  // ======================================================================
  // 물풍선 / 물줄기 / 감금 물방울
  // ======================================================================
  function balloonCanvas() {
    var k = canvas(44, 46), ctx = k.ctx;
    var cx = 22, cy = 26, r = 16.5;
    ell(ctx, cx, cy, r, r * 0.97);
    fillWith(ctx, rad(ctx, cx, cy, r * 1.05, [[0, 'rgba(235,250,255,0.96)'], [0.35, 'rgba(140,220,255,0.88)'], [0.8, 'rgba(50,170,240,0.9)'], [1, 'rgba(30,130,215,0.95)']], cx - 6, cy - 7));
    // 내부 반사광
    ctx.save(); ell(ctx, cx, cy, r, r * 0.97); ctx.clip();
    ell(ctx, cx + 5, cy + 9, 11, 5, -0.5); ctx.fillStyle = 'rgba(200,245,255,0.35)'; ctx.fill();
    ctx.restore();
    ell(ctx, cx - 6.5, cy - 7, 5.5, 3.4, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    ell(ctx, cx + 1, cy - 11.5, 1.6, 1.1); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    // 매듭
    ctx.beginPath(); ctx.moveTo(cx - 3, cy - r + 1.5); ctx.quadraticCurveTo(cx, cy - r - 4, cx + 3, cy - r + 1.5); ctx.closePath();
    fillWith(ctx, lin(ctx, 0, cy - r - 4, 0, cy - r + 2, [[0, '#7FD3FF'], [1, '#2E9BE0']]));
    ell(ctx, cx, cy - r - 3.6, 2, 1.4); ctx.fillStyle = '#40A8EA'; ctx.fill();
    return k.c;
  }

  function flameCanvas(kind) {
    var k = canvas(T, T), ctx = k.ctx;
    var core = 'rgba(255,255,255,0.95)';
    if (kind === 'center') {
      ell(ctx, 24, 24, 21, 21);
      fillWith(ctx, rad(ctx, 24, 24, 22, [[0, core], [0.35, 'rgba(190,240,255,0.95)'], [0.75, 'rgba(70,190,250,0.85)'], [1, 'rgba(60,170,245,0)']]));
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4 + 0.3;
        ell(ctx, 24 + Math.cos(a) * 15, 24 + Math.sin(a) * 15, 4.5, 4.5);
        ctx.fillStyle = 'rgba(210,245,255,0.8)'; ctx.fill();
      }
      ell(ctx, 18, 18, 4, 2.6, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    } else {
      var tip = kind === 'tip';
      ctx.beginPath();
      if (tip) { ctx.moveTo(0, 9); ctx.lineTo(26, 9); ctx.quadraticCurveTo(46, 9, 46, 24); ctx.quadraticCurveTo(46, 39, 26, 39); ctx.lineTo(0, 39); ctx.closePath(); }
      else rr(ctx, -6, 9, 60, 30, 13);
      fillWith(ctx, lin(ctx, 0, 9, 0, 39, [[0, 'rgba(90,195,250,0.75)'], [0.3, 'rgba(180,238,255,0.92)'], [0.5, core], [0.7, 'rgba(180,238,255,0.92)'], [1, 'rgba(70,175,240,0.8)']]));
      // 거품
      var rnd = seeded(kind === 'tip' ? 7 : 3);
      for (var j = 0; j < 7; j++) {
        ell(ctx, rnd() * 44 + 2, 12 + rnd() * 24, 1.2 + rnd() * 2.2, 1.2 + rnd() * 2.2);
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(0, 14, tip ? 30 : 48, 2);
    }
    return k.c;
  }

  function bubbleCanvas() {
    var k = canvas(64, 64), ctx = k.ctx;
    ell(ctx, 32, 32, 29, 29);
    fillWith(ctx, rad(ctx, 32, 32, 30, [[0, 'rgba(220,248,255,0.12)'], [0.75, 'rgba(150,225,255,0.3)'], [0.95, 'rgba(90,195,250,0.6)'], [1, 'rgba(255,255,255,0.8)']], 24, 22));
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
    ell(ctx, 20, 18, 8, 4.5, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    ell(ctx, 45, 47, 5, 2.2, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
    ell(ctx, 30, 9, 1.8, 1.2); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    return k.c;
  }

  // ======================================================================
  // 아이템 (공통 토큰 + 장난감 오브젝트)
  // ======================================================================
  var ITEM_TINT = { balloon: '#BFE8FF', water: '#C9F1FF', coffee: '#F5DEC4', needle: '#FFD1D6', umbrella: '#FFF0B8', glove: '#FFD6D6', ride: '#E7DDFF', coupon_throw: '#FFD9D0', coupon_piggy: '#FFDCEB', coupon_roast: '#FFE6C7', coupon_flat: '#DDF3FF' };

  function drawItemObject(ctx, type, cx, cy) {
    if (type.indexOf('ride_') === 0) { rideIcon(ctx, type.slice(5), cx, cy + 2); return; }
    switch (type) {
      case 'coupon_throw': case 'coupon_piggy': case 'coupon_roast': case 'coupon_flat': { // 쿠폰 4종: 같은 쿠폰 모양 + 기술 아이콘
        var cw = 22, ch = 14, x0 = cx - cw / 2, y0 = cy - ch / 2 + 1;
        var cc = { coupon_throw: ['#FF9E8F', '#F26F64', '#C9514A'], coupon_piggy: ['#FFC2DA', '#F78BB5', '#C95B88'], coupon_roast: ['#FFC98A', '#EE9B47', '#BE6E25'], coupon_flat: ['#A8DCFF', '#6BB8F0', '#3F8CC9'] }[type];
        ctx.save(); ctx.translate(cx, cy + 1); ctx.rotate(-0.12); ctx.translate(-cx, -cy - 1);
        ctx.beginPath(); ctx.moveTo(x0 + 2, y0); ctx.lineTo(x0 + cw - 2, y0); ctx.quadraticCurveTo(x0 + cw, y0, x0 + cw, y0 + 2);
        ctx.lineTo(x0 + cw, y0 + ch / 2 - 2); ctx.arc(x0 + cw, y0 + ch / 2, 2, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(x0 + cw, y0 + ch - 2);
        ctx.quadraticCurveTo(x0 + cw, y0 + ch, x0 + cw - 2, y0 + ch); ctx.lineTo(x0 + 2, y0 + ch); ctx.quadraticCurveTo(x0, y0 + ch, x0, y0 + ch - 2);
        ctx.lineTo(x0, y0 + ch / 2 + 2); ctx.arc(x0, y0 + ch / 2, 2, Math.PI / 2, -Math.PI / 2, true); ctx.lineTo(x0, y0 + 2); ctx.quadraticCurveTo(x0, y0, x0 + 2, y0); ctx.closePath();
        fillWith(ctx, lin(ctx, 0, y0, 0, y0 + ch, [[0, cc[0]], [1, cc[1]]]));
        ctx.lineWidth = 0.9; ctx.strokeStyle = cc[2]; ctx.stroke();
        ctx.setLineDash([1.2, 1.2]); ctx.beginPath(); ctx.moveTo(x0 + 6, y0 + 2); ctx.lineTo(x0 + 6, y0 + ch - 2); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke(); ctx.setLineDash([]);
        var mini = function (mx, my, w, h, eyes) { rr(ctx, mx, my, w, h, 1.6); ctx.fillStyle = '#FFF8EE'; ctx.fill(); ctx.lineWidth = 0.7; ctx.strokeStyle = '#5A4436'; ctx.stroke(); if (eyes) { ctx.fillStyle = '#3B2A22'; ell(ctx, mx + w * 0.33, my + h * 0.5, 0.35, 0.6); ctx.fill(); ell(ctx, mx + w * 0.67, my + h * 0.5, 0.35, 0.6); ctx.fill(); } };
        if (type === 'coupon_throw') { // 던지는 궤적 + 마시멜로
          ctx.beginPath(); ctx.moveTo(x0 + 9, y0 + ch - 3.5); ctx.quadraticCurveTo(x0 + 13, y0 + 1, x0 + 17, y0 + 4.5); ctx.lineWidth = 0.9; ctx.strokeStyle = '#FFFFFF'; ctx.setLineDash([1.4, 1]); ctx.stroke(); ctx.setLineDash([]);
          mini(x0 + 15.2, y0 + 4.2, 5.2, 5, true);
        } else if (type === 'coupon_piggy') { // 머리 위에 올라탄 마시멜로
          mini(x0 + 11, y0 + 7.4, 6.4, 5.4, true); mini(x0 + 11.8, y0 + 2.2, 4.8, 4.6, true);
        } else if (type === 'coupon_flat') { // 납작해진 마시멜로 + 화살표
          rr(ctx, x0 + 10, y0 + ch - 5.2, 10, 2.8, 1.4); ctx.fillStyle = '#FFF8EE'; ctx.fill(); ctx.lineWidth = 0.7; ctx.strokeStyle = '#5A4436'; ctx.stroke();
          ctx.fillStyle = '#3B2A22'; ell(ctx, x0 + 13.5, y0 + ch - 3.8, 0.6, 0.35); ctx.fill(); ell(ctx, x0 + 16.5, y0 + ch - 3.8, 0.6, 0.35); ctx.fill();
          ctx.beginPath(); ctx.moveTo(x0 + 15, y0 + 1.5); ctx.lineTo(x0 + 15, y0 + 6); ctx.moveTo(x0 + 12.8, y0 + 4); ctx.lineTo(x0 + 15, y0 + 6.4); ctx.lineTo(x0 + 17.2, y0 + 4); ctx.lineWidth = 1.1; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
        } else { // 토치 불꽃 + 구워진 마시멜로
          mini(x0 + 14.6, y0 + 5, 5.6, 5.6, true); rr(ctx, x0 + 14.6, y0 + 5, 5.6, 2, 1); ctx.fillStyle = 'rgba(150,80,30,0.6)'; ctx.fill();
          ctx.beginPath(); ctx.moveTo(x0 + 10.5, y0 + ch - 2.5); ctx.quadraticCurveTo(x0 + 8, y0 + 6, x0 + 11, y0 + 2.5); ctx.quadraticCurveTo(x0 + 11.5, y0 + 6, x0 + 13.2, y0 + 5); ctx.quadraticCurveTo(x0 + 13.8, y0 + 9, x0 + 10.5, y0 + ch - 2.5); ctx.fillStyle = '#FFE36B'; ctx.fill(); ctx.lineWidth = 0.6; ctx.strokeStyle = '#E2702A'; ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'balloon': {
        ell(ctx, cx, cy + 1, 9.5, 9.3);
        fillWith(ctx, rad(ctx, cx, cy + 1, 10, [[0, 'rgba(240,252,255,1)'], [0.4, '#8FDAFF'], [1, '#2491DB']], cx - 3.5, cy - 3));
        ell(ctx, cx - 3.6, cy - 2.6, 3, 1.9, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - 2, cy - 7.8); ctx.quadraticCurveTo(cx, cy - 11, cx + 2, cy - 7.8); ctx.fillStyle = '#3BA3E6'; ctx.fill();
        ell(ctx, cx + 7, cy + 6.5, 4.2, 4.2); ctx.fillStyle = '#FF8A3D'; ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(cx + 4.8, cy + 6, 4.4, 1.2); ctx.fillRect(cx + 6.4, cy + 4.3, 1.2, 4.4);
        break;
      }
      case 'water': {
        rr(ctx, cx - 7.5, cy - 6, 15, 16, 5);
        fillWith(ctx, lin(ctx, cx - 8, 0, cx + 8, 0, [[0, 'rgba(160,225,255,0.95)'], [0.4, 'rgba(225,248,255,0.95)'], [1, 'rgba(90,180,240,0.95)']]));
        ctx.save(); rr(ctx, cx - 7.5, cy - 6, 15, 16, 5); ctx.clip();
        ctx.beginPath(); ctx.moveTo(cx - 8, cy - 1); ctx.quadraticCurveTo(cx - 3, cy - 3, cx, cy - 1); ctx.quadraticCurveTo(cx + 4, cy + 1, cx + 8, cy - 1); ctx.lineTo(cx + 8, cy + 11); ctx.lineTo(cx - 8, cy + 11); ctx.closePath();
        ctx.fillStyle = 'rgba(40,150,230,0.55)'; ctx.fill(); ctx.restore();
        rr(ctx, cx - 3.5, cy - 10.5, 7, 5, 1.5); ctx.fillStyle = '#2E86DE'; ctx.fill();
        rr(ctx, cx - 4.5, cy - 7, 9, 2, 1); ctx.fillStyle = '#1F6DBA'; ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(cx - 5.5, cy - 4, 1.8, 11);
        break;
      }
      case 'coffee': {
        ctx.beginPath(); ctx.moveTo(cx - 7, cy - 5); ctx.lineTo(cx + 7, cy - 5); ctx.lineTo(cx + 5.2, cy + 10); ctx.lineTo(cx - 5.2, cy + 10); ctx.closePath();
        fillWith(ctx, lin(ctx, cx - 7, 0, cx + 7, 0, [[0, '#FFFFFF'], [1, '#E3DDD6']]));
        ctx.beginPath(); ctx.moveTo(cx - 6.6, cy - 0.5); ctx.lineTo(cx + 6.6, cy - 0.5); ctx.lineTo(cx + 6, cy + 5); ctx.lineTo(cx - 6, cy + 5); ctx.closePath();
        ctx.fillStyle = '#A8693F'; ctx.fill();
        ell(ctx, cx, cy + 2.2, 2, 1.4); ctx.fillStyle = '#F4E2C8'; ctx.fill();
        rr(ctx, cx - 8, cy - 8, 16, 3.6, 1.8); ctx.fillStyle = '#5B3A29'; ctx.fill();
        rr(ctx, cx - 5, cy - 9.8, 10, 2.4, 1.2); ctx.fillStyle = '#6E4732'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx - 2, cy - 11.5); ctx.quadraticCurveTo(cx - 4, cy - 14, cx - 2, cy - 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 2.2, cy - 11.5); ctx.quadraticCurveTo(cx + 0.2, cy - 14, cx + 2.2, cy - 16); ctx.stroke();
        break;
      }
      case 'needle': {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.6);
        rr(ctx, -0.9, 2, 1.8, 11, 0.9); fillWith(ctx, lin(ctx, -1, 0, 1, 0, [[0, '#F4F7FA'], [1, '#8E99A6']]));
        rr(ctx, -4, -1, 8, 4, 1.5); ctx.fillStyle = '#E0434E'; ctx.fill();
        ctx.restore();
        sphere(ctx, cx - 1.5, cy - 3, 7.5, '#F0505C');
        break;
      }
      case 'umbrella': { // 노란 우산 (접힌 모습 + 손잡이)
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.5);
        ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(5.5, -4, 4.2, 6); ctx.lineTo(-4.2, 6); ctx.quadraticCurveTo(-5.5, -4, 0, -12); ctx.closePath();
        fillWith(ctx, lin(ctx, -5, 0, 5, 0, [[0, '#FFE680'], [0.5, '#FFD230'], [1, '#E9A912']]));
        ctx.strokeStyle = 'rgba(200,140,10,0.6)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 5.5); ctx.stroke();
        rr(ctx, -3, 2.5, 6, 2, 1); ctx.fillStyle = '#FF8FA3'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#8A5A3C'; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, 10); ctx.arc(-2.4, 10, 2.4, 0, Math.PI); ctx.stroke();
        ell(ctx, -1.8, -4, 1.2, 4, 0.1); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
        ctx.restore();
        break;
      }
      case 'glove': { // 빨간 권투장갑
        ctx.save(); ctx.translate(cx, cy + 1); ctx.rotate(-0.25);
        rr(ctx, -6, 5, 12, 6, 2.5); fillWith(ctx, lin(ctx, 0, 5, 0, 11, [[0, '#FFFFFF'], [1, '#DDE2EA']]));
        ell(ctx, 0.5, -2, 9, 8.5); fillWith(ctx, rad(ctx, 0.5, -2, 10, [[0, '#FF9A9A'], [0.5, '#F2484D'], [1, '#C42A33']], -2.5, -5));
        ell(ctx, -7.5, 1, 3.6, 4.4, -0.4); fillWith(ctx, rad(ctx, -7.5, 1, 4.5, [[0, '#FF8A8A'], [1, '#C9343C']], -8.5, -0.5));
        ctx.strokeStyle = 'rgba(150,20,30,0.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0.5, -2, 5, 0.9, 2.3); ctx.stroke();
        ell(ctx, -2.5, -6, 3, 1.6, -0.5); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
        ctx.restore();
        break;
      }
    }
  }

  function itemCanvas(type) {
    var k = canvas(40, 42), ctx = k.ctx;
    ell(ctx, 21, 37, 12, 3.4); ctx.fillStyle = 'rgba(40,30,60,0.18)'; ctx.fill();
    var tint = ITEM_TINT[type.indexOf('ride_') === 0 ? 'ride' : type] || '#FFFFFF';
    ell(ctx, 20, 19, 17, 17);
    fillWith(ctx, rad(ctx, 20, 19, 18, [[0, '#FFFFFF'], [0.55, tint], [1, shade(tint, -0.18)]], 14, 12));
    ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    drawItemObject(ctx, type, 20, 20);
    ell(ctx, 12.5, 10.5, 4.5, 2.4, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    return k.c;
  }
  // ---------- 캐릭터 장비 (우산·권투장갑) ----------
  // 우산: open=false 몸 뒤에 접힌 노란 우산 / open=true 펼쳐진 반원 우산
  function umbrellaCanvas(open) {
    var k = canvas(56, 56), ctx = k.ctx;
    if (!open) {
      ctx.save(); ctx.translate(28, 30); ctx.rotate(0.35);
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.quadraticCurveTo(7, -6, 5.2, 10); ctx.lineTo(-5.2, 10); ctx.quadraticCurveTo(-7, -6, 0, -20); ctx.closePath();
      fillWith(ctx, lin(ctx, -6, 0, 6, 0, [[0, '#FFE680'], [0.5, '#FFD230'], [1, '#E9A912']]));
      ctx.strokeStyle = 'rgba(200,140,10,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 9); ctx.stroke();
      rr(ctx, -4, 4, 8, 2.4, 1.2); ctx.fillStyle = '#FF8FA3'; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = '#8A5A3C'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, 15); ctx.arc(-3, 15, 3, 0, Math.PI); ctx.stroke();
      ell(ctx, -2.4, -6, 1.4, 6, 0.1); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
      ctx.restore();
      return k.c;
    }
    ctx.beginPath(); ctx.moveTo(4, 30); ctx.quadraticCurveTo(28, -2, 52, 30);
    for (var i = 0; i < 4; i++) { var x0 = 52 - i * 12; ctx.quadraticCurveTo(x0 - 6, 25, x0 - 12, 30); }
    ctx.closePath();
    fillWith(ctx, rad(ctx, 28, 24, 30, [[0, '#FFF3B5'], [0.5, '#FFD230'], [1, '#E9A912']], 22, 12));
    ctx.strokeStyle = 'rgba(200,140,10,0.5)'; ctx.lineWidth = 1;
    [16, 28, 40].forEach(function (x) { ctx.beginPath(); ctx.moveTo(28, 9); ctx.quadraticCurveTo(x, 18, x, 29); ctx.stroke(); });
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#8A5A3C'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(28, 28); ctx.lineTo(28, 46); ctx.arc(25, 46, 3, 0, Math.PI); ctx.stroke();
    ell(ctx, 20, 14, 6, 2.4, -0.5); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
    return k.c;
  }
  // 권투장갑 (오른쪽을 향함, 회전해서 사용)
  function gloveCanvas() {
    var k = canvas(34, 26), ctx = k.ctx;
    rr(ctx, 1, 8, 10, 10, 3); fillWith(ctx, lin(ctx, 0, 8, 0, 18, [[0, '#FFFFFF'], [1, '#D9DFE8']]));
    ell(ctx, 20, 13, 12, 10.5); fillWith(ctx, rad(ctx, 20, 13, 13, [[0, '#FF9A9A'], [0.5, '#F2484D'], [1, '#C42A33']], 16, 8));
    ell(ctx, 16, 21, 5, 3.4, 0.2); fillWith(ctx, rad(ctx, 16, 21, 5, [[0, '#FF8A8A'], [1, '#C9343C']]));
    ell(ctx, 18, 7, 4, 2, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    return k.c;
  }


  // ======================================================================
  // 가구 / 장애물
  // ======================================================================
  var FURN_H = { desk: 18, dispenser: 12, shelf: 22, checkout: 18, coffeemachine: 16, cafecounter: 18, xmastree: 14, fireplace: 20,
    meeting: 14, plantpot: 10, copierx: 20, milkshelf: 22, freezer: 14, fridge: 24, sodastand: 16, breadcase: 18, wallshelf: 20, mixer: 14, oven: 20, reindeer: 6, iceblock: 14 };
  var EXTRA = 30; // 위쪽 소품 여유 공간

  function monitor(ctx, x, y, w, screen) {
    rr(ctx, x + w / 2 - 2, y - 2, 4, 6, 1); ctx.fillStyle = '#CBD2DA'; ctx.fill();
    ell(ctx, x + w / 2, y + 4.5, 6, 1.8); ctx.fillStyle = '#B8C0CA'; ctx.fill();
    rr(ctx, x, y - 17, w, 15, 2.5); ctx.fillStyle = '#3A4150'; ctx.fill();
    rr(ctx, x + 1.6, y - 15.4, w - 3.2, 11.8, 1.6);
    fillWith(ctx, lin(ctx, x, y - 15, x + w, y - 4, [[0, shade(screen, 0.35)], [1, screen]]));
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 3, y - 13.5, w * 0.35, 1.4); ctx.fillRect(x + 3, y - 11, w * 0.5, 1.2);
  }
  function mug(ctx, x, y, c) {
    rr(ctx, x - 3, y - 6, 6, 6.5, 1.6); ctx.fillStyle = c || '#FFFFFF'; ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3.4, y - 3, 1.8, -1.2, 1.2); ctx.strokeStyle = c || '#FFFFFF'; ctx.lineWidth = 1.2; ctx.stroke();
    ell(ctx, x, y - 6, 3, 1); ctx.fillStyle = '#8A5A3C'; ctx.fill();
  }
  function ballOrn(ctx, x, y, r, c) { ell(ctx, x, y, r, r); fillWith(ctx, rad(ctx, x, y, r, [[0, '#FFFFFF'], [0.35, c], [1, shade(c, -0.25)]], x - r * 0.4, y - r * 0.4)); }
  function bread(ctx, x, y, w, h, c) {
    ell(ctx, x, y, w, h); fillWith(ctx, rad(ctx, x, y, w, [[0, shade(c, 0.35)], [0.6, c], [1, shade(c, -0.22)]], x - w * 0.3, y - h * 0.5));
    ctx.strokeStyle = 'rgba(255,240,210,0.7)'; ctx.lineWidth = 0.9;
    for (var i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(x + i * w * 0.4 - 1.5, y - h * 0.4); ctx.lineTo(x + i * w * 0.4 + 1.5, y + h * 0.2); ctx.stroke(); }
  }
  function cake(ctx, x, y, s, top) {
    rr(ctx, x - 6 * s, y - 7 * s, 12 * s, 8 * s, 2.5 * s); ctx.fillStyle = '#FFF4E6'; ctx.fill();
    rr(ctx, x - 6 * s, y - 7 * s, 12 * s, 3 * s, 1.5 * s); ctx.fillStyle = top; ctx.fill();
    ell(ctx, x, y - 8 * s, 1.8 * s, 1.8 * s); ctx.fillStyle = '#F2484D'; ctx.fill();
  }

  var FURN = {
    // ---------- 사무실 ----------
    desk: function (ctx, W, D, H, opt) {
      box(ctx, 0, 0, W, D, H, '#EED6AE', '#E8E2D6', 8);
      rr(ctx, 6, D - H + 3, W - 12, H - 6, 3); ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fill();
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var bx = i * T;
        monitor(ctx, bx + 10, 8 - H + 6, 28, i % 2 ? '#7FD6C2' : '#86C6F0');
        rr(ctx, bx + 13, 24 - H + 2, 22, 6, 2); ctx.fillStyle = '#FAFBFC'; ctx.fill();
        ctx.fillStyle = '#D5DBE2'; for (var k = 0; k < 4; k++) ctx.fillRect(bx + 15 + k * 5, 26 - H + 2, 3.5, 1.2);
        if ((i + (opt.seed || 0)) % 2 === 0) mug(ctx, bx + 40, 30 - H + 4, '#FFFFFF');
        else { rr(ctx, bx + 37, 22 - H + 4, 7, 7, 1); ctx.fillStyle = '#FFE066'; ctx.fill(); }
        rr(ctx, bx + 30, -H - 8, 5, 5, 0.8); ctx.fillStyle = i % 2 ? '#FFB3C7' : '#FFE873'; ctx.fill();
      }
    },
    dispenser: function (ctx, W, D, H) { // 사무실 정수기 (후반 기믹 장치, 파괴 불가)
      box(ctx, 9, 6, W - 18, D - 8, H, '#F7FAFD', '#D7E2EE', 7);
      rr(ctx, 14, D - 2 - H + 6, 9, 5, 2); ctx.fillStyle = '#5AB8E6'; ctx.fill();
      rr(ctx, W - 23, D - 2 - H + 6, 9, 5, 2); ctx.fillStyle = '#FF8A5B'; ctx.fill();
      rr(ctx, 15, D - 2 - H + 18, W - 30, 4, 2); ctx.fillStyle = '#B9C6D6'; ctx.fill();
      rr(ctx, 13, -H - 14, W - 26, 18, 8);
      fillWith(ctx, lin(ctx, 13, 0, W - 13, 0, [[0, 'rgba(120,205,255,0.95)'], [0.45, 'rgba(225,248,255,0.95)'], [1, 'rgba(60,165,235,0.95)']]));
      ctx.save(); rr(ctx, 13, -H - 14, W - 26, 18, 8); ctx.clip(); ctx.fillStyle = 'rgba(40,150,230,0.35)'; ctx.fillRect(13, -H - 6, W - 26, 10); ctx.restore();
      rr(ctx, W / 2 - 4, -H - 17, 8, 4, 2); ctx.fillStyle = '#2E86DE'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(16, -H - 11, 2, 10);
    },
    // ---------- 마트 ----------
    shelf: function (ctx, W, D, H) { // 진열 선반 (파괴 불가)
      box(ctx, 2, 6, W - 4, D - 10, H, '#F4F6FA', '#DCE2EC', 8);
      var cols = ['#FF8FA3', '#FFD45C', '#7ED7C1', '#8EC5FF', '#C7A6FF', '#FFAE6B'];
      for (var r = 0; r < 2; r++) {
        var y = D - 4 - H + 3 + r * (H - 3) / 2;
        rr(ctx, 5, y + (H - 3) / 2 - 3, W - 10, 2, 1); ctx.fillStyle = '#C3CCDA'; ctx.fill();
        for (var i = 0; i < Math.floor((W - 12) / 9); i++) { rr(ctx, 7 + i * 9, y + 1, 7, (H - 3) / 2 - 4, 2); ctx.fillStyle = cols[(i + r * 2) % cols.length]; ctx.fill(); }
      }
      for (var j = 0; j < Math.floor((W - 12) / 9); j++) { rr(ctx, 7 + j * 9, 4 - H, 7, 10, 2.5); ctx.fillStyle = cols[(j + 3) % cols.length]; ctx.fill(); ell(ctx, 9 + j * 9, 6 - H, 1.2, 2); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill(); }
      rr(ctx, W / 2 - 14, -H - 10, 28, 9, 4); ctx.fillStyle = '#FF7A8A'; ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SALE', W / 2, -H - 5.5);
    },
    checkout: function (ctx, W, D, H) { // 계산대 (파괴 불가)
      box(ctx, 3, 6, W - 6, D - 8, H, '#FFF3DC', '#FFC27A', 7);
      rr(ctx, 6, -H + 8, W - 12, 8, 3); ctx.fillStyle = '#3A4150'; ctx.fill();
      rr(ctx, 8, -H + 10, W - 16, 4, 2); ctx.fillStyle = '#8EE0C8'; ctx.fill();
      rr(ctx, W - 20, -H - 12, 14, 14, 3); ctx.fillStyle = '#5A6476'; ctx.fill();
      rr(ctx, W - 18, -H - 10, 10, 6, 1.5); ctx.fillStyle = '#9DF0D0'; ctx.fill();
      rr(ctx, 8, D - 2 - H + 5, W - 16, 4, 2); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
    },
    // ---------- 카페 ----------
    coffeemachine: function (ctx, W, D, H) { // 커피머신 (후반 기믹 장치, 파괴 불가)
      box(ctx, 5, 6, W - 10, D - 8, H, '#F2E8DE', '#D9C6B4', 7);
      rr(ctx, 9, -H - 14, W - 18, 22, 6); fillWith(ctx, lin(ctx, 0, -H - 14, 0, -H + 8, [[0, '#FF9FB0'], [1, '#E96D86']]));
      rr(ctx, 13, -H - 10, W - 26, 6, 3); ctx.fillStyle = '#FFE9EE'; ctx.fill();
      ell(ctx, 16, -H - 7, 1.6, 1.6); ctx.fillStyle = '#7ED7C1'; ctx.fill(); ell(ctx, 22, -H - 7, 1.6, 1.6); ctx.fillStyle = '#FFD45C'; ctx.fill();
      rr(ctx, W / 2 - 3, -H + 2, 6, 6, 2); ctx.fillStyle = '#5A4436'; ctx.fill();
      mug(ctx, W / 2, D - 6 - H + 12, '#FFFFFF');
    },
    cafecounter: function (ctx, W, D, H) { // 카페 카운터 (파괴 불가)
      box(ctx, 1, 4, W - 2, D - 6, H, '#F6E3C8', '#D7A97C', 8);
      for (var x = 6; x < W - 6; x += 8) { rr(ctx, x, D - 2 - H + 3, 5, H - 6, 2); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill(); }
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var bx = i * T;
        ell(ctx, bx + 16, 14 - H, 9, 4); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        bread(ctx, bx + 16, 11 - H, 6, 4, '#E6A55E');
        cake(ctx, bx + 34, 20 - H, 1, i % 2 ? '#FFB3C7' : '#9EDFC8');
      }
    },
    // ---------- 크리스마스 ----------
    xmastree: function (ctx, W, D, H) { // 크리스마스트리 (파괴 불가)
      ell(ctx, W / 2, D - 6, 16, 6); ctx.fillStyle = '#C97A4A'; ctx.fill();
      rr(ctx, W / 2 - 9, D - 16 - H + 10, 18, 12, 3); ctx.fillStyle = '#E86A6A'; ctx.fill();
      [[D - 12 - H, 20], [D - 22 - H, 16], [D - 31 - H, 11]].forEach(function (l, i) {
        ctx.beginPath(); ctx.moveTo(W / 2, l[0] - 14); ctx.quadraticCurveTo(W / 2 + l[1] * 0.4, l[0] - 8, W / 2 + l[1], l[0] + 4);
        ctx.quadraticCurveTo(W / 2, l[0] + 9, W / 2 - l[1], l[0] + 4); ctx.quadraticCurveTo(W / 2 - l[1] * 0.4, l[0] - 8, W / 2, l[0] - 14); ctx.closePath();
        fillWith(ctx, lin(ctx, W / 2 - l[1], 0, W / 2 + l[1], 0, [[0, '#8FE0A0'], [0.5, '#4FBF73'], [1, '#2E9B58']]));
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(W / 2 - l[1] * 0.8, l[0] + 2); ctx.quadraticCurveTo(W / 2, l[0] + 6, W / 2 + l[1] * 0.8, l[0] + 1); ctx.stroke();
        ballOrn(ctx, W / 2 - l[1] * 0.5, l[0] + 2, 2.4, ['#FF6B6B', '#FFD45C', '#7FB8FF'][i]);
        ballOrn(ctx, W / 2 + l[1] * 0.45, l[0] - 1, 2.2, ['#FFD45C', '#FF9FD0', '#FF6B6B'][i]);
      });
      star(ctx, W / 2, D - 48 - H, 6, 2.6, 5); ctx.fillStyle = '#FFE066'; ctx.fill(); ctx.strokeStyle = '#E9A912'; ctx.lineWidth = 0.8; ctx.stroke();
    },
    // ---------- 19x15 리뉴얼 추가 가구 / 기믹 장치 ----------
    meeting: function (ctx, W, D, H) { // 사무실 회의 테이블 (2x2) + 의자
      box(ctx, 6, 8, W - 12, D - 16, H, '#F3E1C2', '#D9B98E', 14);
      for (var i = 0; i < 2; i++) { rr(ctx, 14 + i * 40, 18 - H, 22, 14, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#C9D2DE'; ctx.fillRect(17 + i * 40, 22 - H, 16, 1.2); ctx.fillRect(17 + i * 40, 26 - H, 10, 1.2); }
      mug(ctx, W / 2, D / 2 - H + 4, '#FFFFFF');
      ell(ctx, W / 2 + 14, D / 2 - H + 10, 6, 4); ctx.fillStyle = '#9EDFC8'; ctx.fill();
      [[4, D / 2], [W - 4, D / 2]].forEach(function (c) { rr(ctx, c[0] - 5, c[1] - 9, 10, 16, 4); ctx.fillStyle = '#5C7BC4'; ctx.fill(); });
    },
    plantpot: function (ctx, W, D, H) { // 큰 화분
      ell(ctx, W / 2, D - 8, 13, 5); ctx.fillStyle = '#B9744A'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(W / 2 - 13, D - 22); ctx.lineTo(W / 2 + 13, D - 22); ctx.lineTo(W / 2 + 10, D - 8); ctx.lineTo(W / 2 - 10, D - 8); ctx.closePath();
      fillWith(ctx, lin(ctx, W / 2 - 13, 0, W / 2 + 13, 0, [[0, '#F7F1E8'], [1, '#CDBBA4']]));
      [[-10, -30, 9], [10, -32, 9], [0, -42, 10], [-4, -24, 7], [7, -22, 7]].forEach(function (l) { ell(ctx, W / 2 + l[0], D + l[1], l[2], l[2] * 0.85); fillWith(ctx, rad(ctx, W / 2 + l[0], D + l[1], l[2], [[0, '#9BE08C'], [1, '#3DA55A']], W / 2 + l[0] - 2, D + l[1] - 3)); });
    },
    copierx: function (ctx, W, D, H) { // 기믹 장치: 대형 복합기 (분홍 상태등)
      box(ctx, 3, 4, W - 6, D - 6, H, '#F4F6FA', '#D3D9E2', 8);
      rr(ctx, 7, -H + 4, W - 14, 12, 3); ctx.fillStyle = '#5D6B80'; ctx.fill();
      rr(ctx, 9, -H + 6, 16, 4, 1.5); ctx.fillStyle = '#9DF0D0'; ctx.fill();
      ell(ctx, W - 12, -H + 8, 2.4, 2.4); ctx.fillStyle = '#FF7A9A'; ctx.fill();
      rr(ctx, 9, D - 4 - H + 4, W - 18, 5, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      rr(ctx, 9, D - 4 - H + 11, W - 18, 3, 1.5); ctx.fillStyle = '#C9D2DE'; ctx.fill();
      rr(ctx, 12, -H - 10, W - 24, 10, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); // 위쪽 종이
    },
    milkshelf: function (ctx, W, D, H) { // 우유·식품 진열대 (냉장)
      box(ctx, 2, 6, W - 4, D - 10, H, '#EAF6FF', '#BFE0F5', 8);
      for (var i = 0; i < Math.floor((W - 10) / 9); i++) { var x = 6 + i * 9; rr(ctx, x, -H + 2, 7, 11, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); rr(ctx, x + 1, -H + 7, 5, 3, 1); ctx.fillStyle = i % 2 ? '#5AA9F0' : '#FF8FA3'; ctx.fill(); }
      rr(ctx, 5, D - 4 - H + 4, W - 10, H - 7, 3); ctx.fillStyle = 'rgba(150,210,255,0.35)'; ctx.fill();
    },
    freezer: function (ctx, W, D, H) { // 냉동식품 진열대 (유리 뚜껑)
      box(ctx, 4, 6, W - 8, D - 8, H - 4, '#FFFFFF', '#CFE4F2', 7);
      rr(ctx, 7, -H + 7, W - 14, D - 14, 4); ctx.fillStyle = 'rgba(170,220,255,0.55)'; ctx.fill();
      for (var i = 0; i < 3; i++) { rr(ctx, 10 + i * 10, -H + 10, 8, 6, 1.5); ctx.fillStyle = ['#FFB347', '#FF8FA3', '#9EDFC8'][i]; ctx.fill(); }
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(10, -H + 9); ctx.lineTo(18, -H + 20); ctx.stroke();
    },
    fridge: function (ctx, W, D, H) { // 기믹 장치: 대형 냉장고 (하늘색, 성에)
      box(ctx, 5, 4, W - 10, D - 6, H, '#E8F6FF', '#A9D6F2', 8);
      rr(ctx, 9, D - 2 - H + 3, W - 18, H - 6, 3); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
      rr(ctx, W - 14, D - 2 - H + 6, 3, H - 12, 1.5); ctx.fillStyle = '#7FAFD6'; ctx.fill();
      rr(ctx, 9, -H - 16, W - 18, 20, 5); fillWith(ctx, lin(ctx, 0, -H - 16, 0, -H + 4, [[0, '#FFFFFF'], [1, '#CFEAFB']]));
      star(ctx, W / 2, -H - 6, 5, 2, 6); ctx.fillStyle = '#7FC4F0'; ctx.fill();
    },
    sodastand: function (ctx, W, D, H) { // 기믹 장치: 탄산음료 진열대 (병들)
      box(ctx, 4, 6, W - 8, D - 8, H - 6, '#FFF1E0', '#E8B98A', 7);
      [['#C98B5A', 10], ['#FF7A7A', 20], ['#8EE07A', 30]].forEach(function (b) {
        rr(ctx, b[1], -H - 6, 8, 18, 3); fillWith(ctx, lin(ctx, b[1], 0, b[1] + 8, 0, [[0, shade(b[0], 0.25)], [1, b[0]]]));
        rr(ctx, b[1] + 2, -H - 10, 4, 5, 1.5); ctx.fillStyle = '#F2484D'; ctx.fill();
        ell(ctx, b[1] + 2.5, -H - 2, 1, 3); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
      });
    },
    breadcase: function (ctx, W, D, H) { // 베이커리 진열대 (유리)
      box(ctx, 2, 6, W - 4, D - 10, H, '#FFF3E2', '#E3BE92', 8);
      rr(ctx, 5, -H + 3, W - 10, D - 16, 4); ctx.fillStyle = 'rgba(210,240,255,0.4)'; ctx.fill();
      for (var i = 0; i < Math.round(W / T) * 2; i++) bread(ctx, 14 + i * 20, 12 - H, 6, 4, i % 2 ? '#E6A55E' : '#D98C46');
    },
    wallshelf: function (ctx, W, D, H) { // 카페 벽 선반 (원두 봉투·병)
      box(ctx, 2, 8, W - 4, D - 12, H, '#E7C9A6', '#C79C70', 6);
      for (var i = 0; i < Math.floor((W - 10) / 11); i++) { rr(ctx, 6 + i * 11, -H - 2, 9, 12, 2); ctx.fillStyle = ['#8A5A3C', '#FFFFFF', '#C98B5A'][i % 3]; ctx.fill(); }
    },
    mixer: function (ctx, W, D, H) { // 기믹 장치: 대형 반죽기 (민트 스탠드 믹서)
      ell(ctx, W / 2, D - 8, 16, 6); ctx.fillStyle = '#7FCDB5'; ctx.fill();
      rr(ctx, W / 2 - 16, D - 16, 32, 10, 5); fillWith(ctx, lin(ctx, 0, D - 16, 0, D - 6, [[0, '#A9E8D6'], [1, '#6DBFA6']]));
      ell(ctx, W / 2, D - 20, 13, 9); fillWith(ctx, lin(ctx, W / 2 - 13, 0, W / 2 + 13, 0, [[0, '#FFFFFF'], [1, '#D3DCE6']]));
      ell(ctx, W / 2, D - 26, 12, 4); ctx.fillStyle = '#FFF4DC'; ctx.fill(); // 반죽
      rr(ctx, W / 2 + 10, -H - 4, 8, D - 6, 4); ctx.fillStyle = '#8FD9C2'; ctx.fill();
      rr(ctx, W / 2 - 10, -H - 10, 28, 12, 6); fillWith(ctx, lin(ctx, 0, -H - 10, 0, -H + 2, [[0, '#B8EEDD'], [1, '#7FCDB5']]));
      ctx.strokeStyle = '#B9C4D3'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W / 2 - 2, -H + 2); ctx.lineTo(W / 2 - 2, D - 26); ctx.stroke();
    },
    oven: function (ctx, W, D, H) { // 기믹 장치: 베이커리 오븐 (문은 맵 안쪽을 향함)
      box(ctx, 3, 4, W - 6, D - 6, H, '#F2D3C2', '#D79B82', 8);
      rr(ctx, 8, D - 2 - H + 3, W - 16, H - 7, 4); ctx.fillStyle = '#5A3A2E'; ctx.fill();
      rr(ctx, 11, D - 2 - H + 6, W - 22, H - 13, 3); fillWith(ctx, lin(ctx, 0, D - H, 0, D, [[0, '#FFB86B'], [1, '#FF7A4A']]));
      rr(ctx, 12, D - 2 - H + 1, W - 24, 2.4, 1.2); ctx.fillStyle = '#E8E0D8'; ctx.fill();
      ell(ctx, 12, -H + 8, 2.6, 2.6); ctx.fillStyle = '#5A3A2E'; ctx.fill(); ell(ctx, 20, -H + 8, 2.6, 2.6); ctx.fill();
    },
    reindeer: function (ctx, W, D, H) { // 루돌프 장식 (둥근 몸 + 빨간 코, 뿔은 단순한 곡선)
      ell(ctx, W / 2, D - 10, 14, 9); fillWith(ctx, rad(ctx, W / 2, D - 10, 15, [[0, '#E2B68A'], [1, '#B98656']], W / 2 - 4, D - 14));
      ell(ctx, W / 2, D - 26, 10, 9); fillWith(ctx, rad(ctx, W / 2, D - 26, 11, [[0, '#E9C29A'], [1, '#B98656']], W / 2 - 3, D - 30));
      ctx.strokeStyle = '#8A5A3C'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(W / 2 - 5, D - 33); ctx.quadraticCurveTo(W / 2 - 12, D - 42, W / 2 - 8, D - 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W / 2 + 5, D - 33); ctx.quadraticCurveTo(W / 2 + 12, D - 42, W / 2 + 8, D - 46); ctx.stroke();
      ell(ctx, W / 2, D - 22, 3, 2.6); ctx.fillStyle = '#F2484D'; ctx.fill();
      ell(ctx, W / 2 - 4, D - 28, 1.2, 1.6); ctx.fillStyle = '#3B2A22'; ctx.fill(); ell(ctx, W / 2 + 4, D - 28, 1.2, 1.6); ctx.fill();
      rr(ctx, W / 2 - 9, D - 19, 18, 3, 1.5); ctx.fillStyle = '#4FBF73'; ctx.fill();
    },
    iceblock: function (ctx, W, D, H) { // 얼음 덩어리
      box(ctx, 3, 6, W - 6, D - 10, H, '#E6F6FF', '#A9D6F2', 10, { rim: 0.8 });
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(10, -H + 8); ctx.lineTo(22, -H + 18); ctx.moveTo(W - 20, -H + 6); ctx.lineTo(W - 12, -H + 16); ctx.stroke();
      for (var i = 0; i < 4; i++) { ell(ctx, 12 + i * (W - 24) / 3, -H + 2, 5, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
    },
    fireplace: function (ctx, W, D, H) { // 벽난로 (파괴 불가)
      box(ctx, 2, 6, W - 4, D - 10, H, '#F7E3D3', '#E7B9A0', 8);
      rr(ctx, W / 2 - 18, D - 4 - H + 4, 36, H - 6, 10); ctx.fillStyle = '#5A3A2E'; ctx.fill();
      ell(ctx, W / 2, D - 6, 12, 4); ctx.fillStyle = 'rgba(255,170,90,0.6)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(W / 2 - 8, D - 6); ctx.quadraticCurveTo(W / 2 - 6, D - 18, W / 2, D - 22); ctx.quadraticCurveTo(W / 2 + 6, D - 16, W / 2 + 8, D - 6); ctx.closePath();
      fillWith(ctx, lin(ctx, 0, D - 22, 0, D - 6, [[0, '#FFE680'], [1, '#FF8A5B']]));
      [W / 2 - 26, W / 2 + 20].forEach(function (x, i) { rr(ctx, x, -H + 8, 7, 12, 2); ctx.fillStyle = i ? '#7FD3A0' : '#FF7A7A'; ctx.fill(); rr(ctx, x, -H + 8, 7, 3, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill(); });
      ctx.strokeStyle = '#4FBF73'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, -H + 4); ctx.quadraticCurveTo(W / 2, -H + 12, W - 6, -H + 4); ctx.stroke();
      for (var i = 0; i < 5; i++) ballOrn(ctx, 10 + i * (W - 20) / 4, -H + 6 + Math.sin(i / 4 * Math.PI) * 4, 1.8, ['#FF6B6B', '#FFD45C', '#7FB8FF'][i % 3]);
    }
  };

  function furnitureCanvas(type, w, h, seed) {
    var W = w * T, D = h * T, H = FURN_H[type] || 20;
    var k = canvas(W + 10, EXTRA + H + D + 8), ctx = k.ctx;
    ctx.translate(3, EXTRA + H);
    softShadow(ctx, 0, 0, W, D, 10, 0.2);
    FURN[type](ctx, W, D, H, { seed: seed || 0 });
    k.c.footX = 3; k.c.footY = EXTRA + H + D; // 바닥 점유 영역 좌하단 (논리 좌표)
    return k.c;
  }

  // ---------- 구조물 (고정 파괴형 + 이동형) ----------
  var BLOCK_H = 17;
  function pot(ctx) {
    ell(ctx, 24, 40, 11, 4); ctx.fillStyle = '#B9744A'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(14, 24); ctx.lineTo(34, 24); ctx.lineTo(31.5, 40); ctx.lineTo(16.5, 40); ctx.closePath();
    fillWith(ctx, lin(ctx, 14, 0, 34, 0, [[0, '#F7F1E8'], [0.6, '#E9DCCB'], [1, '#CDBBA4']]));
    ell(ctx, 24, 24, 10, 3.2); ctx.fillStyle = '#8A5A3A'; ctx.fill();
    ctx.fillStyle = 'rgba(120,200,180,0.55)'; ctx.fillRect(15, 29, 18, 2.4);
  }
  function leafMonstera(ctx, x, y, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ell(ctx, 0, 0, 7, 5.5); fillWith(ctx, rad(ctx, 0, 0, 7, [[0, '#86D97A'], [1, '#2E8B4E']], -2, -2));
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.restore();
  }
  function crate(ctx, top, front, slot) { // 플라스틱 상자 (손잡이 구멍)
    box(ctx, 5, 8, 38, 34, BLOCK_H - 2, top, front, 6);
    rr(ctx, 18, 42 - BLOCK_H + 6, 12, 4, 2); ctx.fillStyle = slot || 'rgba(0,0,0,0.25)'; ctx.fill();
  }
  function bow(ctx, x, y, c) {
    ell(ctx, x - 4, y, 4, 2.8, -0.4); ctx.fillStyle = c; ctx.fill();
    ell(ctx, x + 4, y, 4, 2.8, 0.4); ctx.fill();
    ell(ctx, x, y, 1.8, 1.8); ctx.fillStyle = shade(c, -0.2); ctx.fill();
  }
  var BLOCKS = {
    // ===== 사무실 =====
    paperbox: function (ctx) { // 고정: A4 박스
      box(ctx, 4, 6, 40, 38, BLOCK_H, '#FFFFFF', '#E8ECF2', 6);
      rr(ctx, 12, 44 - BLOCK_H + 4, 24, 10, 3); ctx.fillStyle = '#5AA9F0'; ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A4', 24, 44 - BLOCK_H + 9.5);
    },
    parcel: function (ctx) { // 고정: 택배 상자
      box(ctx, 4, 6, 40, 38, BLOCK_H, '#E6B97E', '#D19E5E', 6);
      ctx.fillStyle = 'rgba(255,240,200,0.6)'; ctx.fillRect(21, 6 - BLOCK_H, 6, 38); ctx.fillRect(21, 44 - BLOCK_H, 6, BLOCK_H);
      rr(ctx, 8, 44 - BLOCK_H + 5, 10, 7, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    },
    cabinet1: function (ctx) { // 고정: 서류 캐비닛
      box(ctx, 6, 6, 36, 36, BLOCK_H + 8, '#DCE6F2', '#B7C7DB', 6);
      for (var i = 0; i < 2; i++) { var y = 42 - BLOCK_H - 8 + 4 + i * 12; rr(ctx, 10, y, 28, 10, 2.5); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(); rr(ctx, 20, y + 4, 8, 2, 1); ctx.fillStyle = '#7F8EA6'; ctx.fill(); }
      rr(ctx, 12, 6 - BLOCK_H - 8 + 6, 24, 8, 2); ctx.fillStyle = '#FFE873'; ctx.fill();
    },
    copier: function (ctx) { // 고정: 복합기
      box(ctx, 4, 6, 40, 36, BLOCK_H + 4, '#F2F4F7', '#D3D9E2', 7);
      rr(ctx, 8, 6 - BLOCK_H - 4 + 4, 32, 14, 3); ctx.fillStyle = '#5D6B80'; ctx.fill();
      rr(ctx, 10, 6 - BLOCK_H - 4 + 6, 18, 4, 1.5); ctx.fillStyle = '#9DF0D0'; ctx.fill();
      rr(ctx, 10, 42 - BLOCK_H - 4 + 6, 28, 5, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, 35, 6 - BLOCK_H - 4 + 8, 1.6, 1.6); ctx.fillStyle = '#6CF28F'; ctx.fill();
    },
    drawer: function (ctx) { // 이동: 바퀴 서랍
      [12, 36].forEach(function (x) { wheel(ctx, x, 44, 2.6); });
      box(ctx, 8, 8, 32, 32, BLOCK_H + 6, '#E4ECF5', '#B9C8DA', 6);
      for (var i = 0; i < 3; i++) { var y = 40 - BLOCK_H - 6 + 3 + i * 7.6; rr(ctx, 11, y, 26, 6.2, 2); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(); rr(ctx, 20, y + 2.4, 8, 1.6, 0.8); ctx.fillStyle = '#7F8EA6'; ctx.fill(); }
    },
    monstera: function (ctx) { pot(ctx); [[-8, -14, -0.6], [7, -16, 0.5], [0, -22, 0], [-4, -8, -0.3], [9, -8, 0.4]].forEach(function (l) { leafMonstera(ctx, 24 + l[0], 22 + l[1], l[2]); }); },
    papers: function (ctx) { // 이동: 서류 더미
      for (var i = 0; i < 6; i++) {
        var y = 40 - i * 4.2, o = (i % 3 - 1) * 1.6;
        rr(ctx, 6 + o, y - 26, 36, 26, 3); ctx.fillStyle = i % 2 ? '#F6F7FA' : '#FFFFFF'; ctx.fill();
        ctx.fillStyle = 'rgba(120,130,150,0.18)'; ctx.fillRect(6 + o, y - 1.6, 36, 1.6);
      }
      rr(ctx, 9, -8, 30, 24, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.fillStyle = '#CDD5E0'; for (var j = 0; j < 4; j++) ctx.fillRect(13, -3 + j * 4.2, j === 3 ? 12 : 22, 1.3);
      rr(ctx, 30, -10, 4, 8, 1.5); ctx.fillStyle = '#4C8DF6'; ctx.fill();
    },
    storagebox: function (ctx) { // 이동: 수납상자
      crate(ctx, '#BFEFE2', '#8FD6C3', 'rgba(40,110,95,0.55)');
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; rr(ctx, 12, 12 - BLOCK_H + 6, 10, 14, 2); ctx.fill();
      ctx.fillStyle = '#FFD45C'; rr(ctx, 24, 13 - BLOCK_H + 6, 11, 12, 2); ctx.fill();
    },
    officechair: function (ctx) { // 이동: 사무 의자 (PC 의자)
      ell(ctx, 24, 43, 13, 3.4); ctx.fillStyle = '#9AA3B5'; ctx.fill();
      [12, 36, 18, 30].forEach(function (x, i) { wheel(ctx, x, 43 + (i > 1 ? 2 : 0), 2); });
      ctx.fillStyle = '#B8C0CE'; ctx.fillRect(22.6, 30, 2.8, 12);
      rr(ctx, 9, 22, 30, 11, 5); fillWith(ctx, lin(ctx, 0, 22, 0, 33, [[0, '#86A3E6'], [1, '#5C7BC4']]));
      rr(ctx, 12, -2, 24, 24, 8); fillWith(ctx, lin(ctx, 0, -2, 0, 22, [[0, '#9DB6F0'], [1, '#5C7BC4']]));
      ell(ctx, 18, 4, 4, 2, -0.4); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
    },
    // ===== 마트 =====
    tissuepile: function (ctx) { // 고정: 휴지 묶음
      for (var r = 0; r < 2; r++) for (var c = 0; c < 3; c++) {
        var x = 11 + c * 13 - r * 0, y = 36 - r * 14;
        ell(ctx, x, y, 6.5, 3); ctx.fillStyle = '#E3E8EF'; ctx.fill();
        rr(ctx, x - 6.5, y - 13, 13, 13, 0); fillWith(ctx, lin(ctx, x - 6.5, 0, x + 6.5, 0, [[0, '#FFFFFF'], [1, '#E3E8EF']]));
        ell(ctx, x, y - 13, 6.5, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ell(ctx, x, y - 13, 2, 1); ctx.fillStyle = '#C9D2DE'; ctx.fill();
      }
      rr(ctx, 4, 14, 40, 8, 3); ctx.fillStyle = 'rgba(130,200,255,0.45)'; ctx.fill();
    },
    eggcrate: function (ctx) { // 고정: 달걀판 상자
      box(ctx, 4, 8, 40, 36, BLOCK_H - 4, '#FFF1D6', '#E9C99A', 6);
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) { ell(ctx, 10 + c * 9.5, 8 - BLOCK_H + 4 + 8 + r * 10, 4, 4.6); fillWith(ctx, rad(ctx, 10 + c * 9.5, 8 - BLOCK_H + 12 + r * 10, 5, [[0, '#FFFFFF'], [1, '#F4DDBE']], 9 + c * 9.5, 8 - BLOCK_H + 10 + r * 10)); }
    },
    fruitstand: function (ctx) { // 이동: 과일 진열대
      box(ctx, 4, 12, 40, 30, BLOCK_H - 4, '#E6B97E', '#C99559', 5);
      var fr = [['#FF6B6B', 5], ['#FFB347', 5], ['#9BE07A', 4.6], ['#FF6B6B', 5], ['#FFE066', 4.6], ['#FFB347', 5]];
      fr.forEach(function (f, i) { var x = 12 + (i % 3) * 12, y = 12 - BLOCK_H + 10 + Math.floor(i / 3) * 9; ballOrn(ctx, x, y, f[1], f[0]); if (f[0] === '#FF6B6B') { ctx.fillStyle = '#4FBF73'; ell(ctx, x + 1, y - f[1], 1.6, 0.9, 0.5); ctx.fill(); } });
    },
    milkcrate: function (ctx) { // 이동: 우유 상자
      crate(ctx, '#BFE3FF', '#7FBDF0');
      for (var i = 0; i < 3; i++) { var x = 11 + i * 10; rr(ctx, x, 8 - BLOCK_H - 6, 8, 12, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.beginPath(); ctx.moveTo(x, 8 - BLOCK_H - 6); ctx.lineTo(x + 4, 8 - BLOCK_H - 10); ctx.lineTo(x + 8, 8 - BLOCK_H - 6); ctx.fillStyle = '#FFFFFF'; ctx.fill(); rr(ctx, x + 1, 8 - BLOCK_H - 2, 6, 3, 1); ctx.fillStyle = '#5AA9F0'; ctx.fill(); }
    },
    snackrack: function (ctx) { // 이동: 과자 진열대 (작은 선반)
      box(ctx, 7, 10, 34, 30, BLOCK_H + 8, '#FFF4F6', '#FFC2CF', 6);
      var cols = ['#FFD45C', '#FF8FA3', '#8EC5FF', '#7ED7C1'];
      for (var r = 0; r < 2; r++) for (var c = 0; c < 3; c++) { rr(ctx, 10 + c * 10, 40 - BLOCK_H - 8 + 3 + r * 11, 8, 9, 2.5); ctx.fillStyle = cols[(r + c) % 4]; ctx.fill(); }
      for (var j = 0; j < 3; j++) { rr(ctx, 10 + j * 10, 10 - BLOCK_H - 8 + 4, 8, 10, 3); ctx.fillStyle = cols[(j + 2) % 4]; ctx.fill(); }
    },
    grocerybox: function (ctx) { // 이동: 장바구니 상자
      crate(ctx, '#FFD9A8', '#F2A65A');
      ballOrn(ctx, 15, 6 - BLOCK_H + 4, 5, '#FF6B6B');
      rr(ctx, 22, 2 - BLOCK_H, 8, 14, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill(); rr(ctx, 22, 6 - BLOCK_H, 8, 4, 1); ctx.fillStyle = '#7ED7C1'; ctx.fill();
      ell(ctx, 34, 8 - BLOCK_H + 3, 5, 3.4, -0.5); ctx.fillStyle = '#FFE066'; ctx.fill();
    },
    // ===== 카페·베이커리 =====
    floursack: function (ctx) { // 고정: 밀가루 포대
      ctx.beginPath(); ctx.moveTo(8, 42); ctx.quadraticCurveTo(4, 20, 10, 0); ctx.quadraticCurveTo(24, -6, 38, 0); ctx.quadraticCurveTo(44, 20, 40, 42); ctx.quadraticCurveTo(24, 46, 8, 42); ctx.closePath();
      fillWith(ctx, rad(ctx, 24, 18, 30, [[0, '#FFFDF8'], [0.7, '#F3EADB'], [1, '#D9C9AE']], 18, 10));
      ctx.strokeStyle = '#C9B48F'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(12, 2); ctx.quadraticCurveTo(24, 6, 36, 2); ctx.stroke();
      ell(ctx, 24, 24, 8, 6); ctx.fillStyle = '#FFC2CF'; ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('밀', 24, 24.5);
    },
    beanbox: function (ctx) { // 고정: 원두 상자
      box(ctx, 4, 8, 40, 36, BLOCK_H, '#C9966A', '#A8744A', 6);
      ctx.fillStyle = 'rgba(255,240,210,0.35)'; for (var i = 0; i < 3; i++) ctx.fillRect(4, 44 - BLOCK_H + 3 + i * 5, 40, 1.2);
      for (var j = 0; j < 7; j++) { ell(ctx, 10 + (j % 4) * 9 + (j > 3 ? 4 : 0), 8 - BLOCK_H + 10 + (j > 3 ? 10 : 0), 3.4, 2.4, 0.5); ctx.fillStyle = '#6E4732'; ctx.fill(); }
    },
    breadstand: function (ctx) { // 이동: 빵 진열대
      box(ctx, 5, 12, 38, 30, BLOCK_H - 3, '#F6E3C8', '#D7A97C', 6);
      bread(ctx, 15, 12 - BLOCK_H + 10, 7, 5, '#E6A55E'); bread(ctx, 33, 12 - BLOCK_H + 10, 7, 5, '#D98C46');
      ell(ctx, 24, 12 - BLOCK_H + 20, 8, 5); fillWith(ctx, rad(ctx, 24, 12 - BLOCK_H + 20, 8, [[0, '#FFE2A8'], [1, '#D9953F']], 22, 12 - BLOCK_H + 17));
    },
    cakestand: function (ctx) { // 이동: 케이크 진열대 (유리 돔)
      box(ctx, 7, 14, 34, 28, BLOCK_H - 6, '#FFFFFF', '#F2D4DC', 6);
      cake(ctx, 24, 14 - BLOCK_H + 6 + 12, 1.7, '#FFB3C7');
      ctx.beginPath(); ctx.moveTo(9, 14 - BLOCK_H + 6 + 14); ctx.quadraticCurveTo(9, -10, 24, -10); ctx.quadraticCurveTo(39, -10, 39, 14 - BLOCK_H + 6 + 14); ctx.closePath();
      ctx.fillStyle = 'rgba(210,240,255,0.32)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2; ctx.stroke();
      ell(ctx, 16, -2, 2.4, 5, 0.3); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
    },
    cookiebox: function (ctx) { // 이동: 쿠키 상자
      box(ctx, 6, 10, 36, 32, BLOCK_H - 3, '#BFE8D9', '#86CDB3', 8);
      for (var i = 0; i < 4; i++) { var x = 14 + (i % 2) * 20, y = 10 - BLOCK_H + 3 + 9 + Math.floor(i / 2) * 11; ell(ctx, x, y, 6, 4.5); ctx.fillStyle = '#E8B070'; ctx.fill(); ctx.fillStyle = '#6E4732'; ell(ctx, x - 2, y - 1, 1, 0.8); ctx.fill(); ell(ctx, x + 2, y + 1, 1, 0.8); ctx.fill(); }
      bow(ctx, 24, 10 - BLOCK_H + 3 + 4, '#FF8FA3');
    },
    cafetable: function (ctx) { // 이동: 카페 테이블 + 의자
      ell(ctx, 24, 42, 8, 2.6); ctx.fillStyle = '#B39478'; ctx.fill();
      ctx.fillStyle = '#C9A989'; ctx.fillRect(22.5, 22, 3, 20);
      ell(ctx, 24, 20, 17, 7); ctx.fillStyle = '#C49470'; ctx.fill();
      ell(ctx, 24, 18, 17, 7); fillWith(ctx, rad(ctx, 24, 18, 18, [[0, '#FFF4E6'], [1, '#EBD3B8']], 18, 15));
      mug(ctx, 19, 20, '#FFFFFF'); bread(ctx, 30, 17, 4.5, 3, '#E6A55E');
    },
    // ===== 크리스마스 =====
    giftbox: function (ctx) { // 고정: 큰 선물 상자
      box(ctx, 5, 6, 38, 38, BLOCK_H + 2, '#FF8A8A', '#E85D63', 6);
      ctx.fillStyle = '#FFE066'; ctx.fillRect(21, 6 - BLOCK_H - 2, 6, 38); ctx.fillRect(21, 44 - BLOCK_H - 2, 6, BLOCK_H + 2); ctx.fillRect(5, 24 - BLOCK_H - 2, 38, 5);
      bow(ctx, 24, 6 - BLOCK_H - 2 + 2, '#FFE066');
    },
    decobox: function (ctx) { // 고정: 장식 보관함
      box(ctx, 4, 8, 40, 36, BLOCK_H, '#C5E8FF', '#8DC6EE', 6);
      for (var i = 0; i < 4; i++) ballOrn(ctx, 11 + i * 9, 8 - BLOCK_H + 14, 3.6, ['#FF6B6B', '#FFD45C', '#7FD3A0', '#FF9FD0'][i]);
      rr(ctx, 10, 44 - BLOCK_H + 4, 28, 7, 3); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      star(ctx, 24, 44 - BLOCK_H + 7.5, 3, 1.3, 5); ctx.fillStyle = '#FFD45C'; ctx.fill();
    },
    snowman: function (ctx) { // 이동: 눈사람
      ell(ctx, 24, 32, 13, 11); fillWith(ctx, rad(ctx, 24, 32, 14, [[0, '#FFFFFF'], [1, '#D5E6F4']], 19, 26));
      ell(ctx, 24, 12, 9.5, 9); fillWith(ctx, rad(ctx, 24, 12, 10, [[0, '#FFFFFF'], [1, '#D5E6F4']], 20, 8));
      ell(ctx, 20.5, 11, 1.2, 1.6); ctx.fillStyle = '#3B2A22'; ctx.fill(); ell(ctx, 27.5, 11, 1.2, 1.6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(24, 13); ctx.lineTo(30, 14.5); ctx.lineTo(24, 15.5); ctx.closePath(); ctx.fillStyle = '#FF9F45'; ctx.fill();
      rr(ctx, 14, 19, 20, 4, 2); ctx.fillStyle = '#FF6B6B'; ctx.fill(); rr(ctx, 28, 20, 4, 9, 2); ctx.fill();
      rr(ctx, 16, 0, 16, 4, 2); ctx.fillStyle = '#5A6476'; ctx.fill(); rr(ctx, 19, -8, 10, 9, 2); ctx.fill();
    },
    candycane: function (ctx) { // 이동: 사탕지팡이 화분
      box(ctx, 10, 26, 28, 16, 8, '#FFFFFF', '#E3E8EF', 5);
      [[18, -0.15], [30, 0.15]].forEach(function (cc) {
        ctx.save(); ctx.translate(cc[0], 26); ctx.rotate(cc[1]);
        ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#FFFFFF';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -24); ctx.arc(-5, -24, 5, 0, Math.PI, true); ctx.stroke();
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#F2484D'; ctx.lineWidth = 5; ctx.stroke(); ctx.setLineDash([]);
        ctx.restore();
      });
    },
    wintergift: function (ctx) { // 이동: 작은 선물 꾸러미
      box(ctx, 8, 14, 32, 28, BLOCK_H - 3, '#9EDFC8', '#68C2A4', 6);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(21.5, 14 - BLOCK_H + 3, 5, 28); ctx.fillRect(21.5, 42 - BLOCK_H + 3, 5, BLOCK_H - 3);
      box(ctx, 14, 4, 20, 14, 8, '#FFB3C7', '#F28BA6', 4);
      bow(ctx, 24, 4 - 8 + 1, '#FF6B6B');
    },
    ornamentbox: function (ctx) { // 이동: 오너먼트 상자
      crate(ctx, '#E7DDFF', '#B9A6EE');
      [[14, '#FF6B6B'], [24, '#FFD45C'], [34, '#7FB8FF']].forEach(function (o) { ballOrn(ctx, o[0], 8 - BLOCK_H + 2, 5, o[1]); rr(ctx, o[0] - 1.5, 8 - BLOCK_H - 4.5, 3, 2, 0.8); ctx.fillStyle = '#E9B949'; ctx.fill(); });
    }
  };

  function blockCanvas(type) {
    var k = canvas(T + 10, EXTRA + BLOCK_H + T + 8), ctx = k.ctx;
    ctx.translate(3, EXTRA + BLOCK_H);
    softShadow(ctx, 4, 6, 40, 38, 10, 0.18);
    (BLOCKS[type] || BLOCKS.parcel)(ctx);
    k.c.footX = 3; k.c.footY = EXTRA + BLOCK_H + T;
    return k.c;
  }

  // ======================================================================
  // 바닥 / 무대 배경 (맵 4종: 파스텔 톤, 맵마다 색·바닥·장식이 다름)
  // ======================================================================
  var MAP_THEME = {
    office: { frame: '#B9D9CF', frameD: '#8DBBAE', bg1: '#EEF6F2', bg2: '#D9EBE4', wall: '#D9E2EC', scratch: '#7D8DA3', peel: '#F4F7FA' },
    mart: { frame: '#FFD08A', frameD: '#E9A95A', bg1: '#FFF9E8', bg2: '#FFEFC9', wall: '#F4E3C2', scratch: '#A88A5C', peel: '#FFF8EA' },
    cafe: { frame: '#E9B99A', frameD: '#C98F6B', bg1: '#FFF3EA', bg2: '#F8DECD', wall: '#EBCDB4', scratch: '#8A5A3C', peel: '#FFF4EA' },
    xmas: { frame: '#A9D3F0', frameD: '#7DB1DA', bg1: '#EAF5FF', bg2: '#CFE6FA', wall: '#DDEBF7', scratch: '#6E8CB0', peel: '#FFFFFF' }
  };

  function floorCanvas(mapId, W, H) {
    var k = canvas(W * T, H * T, 1), ctx = k.ctx;
    var x, y, rnd = seeded(mapId.length * 31 + 7);
    if (mapId === 'office') { // 회청색 카펫 타일 + 민트 통로선
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#D9E1E8' : '#D0D9E2';
        ctx.fillRect(x * T, y * T, T, T);
        ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(x * T, y * T, T, 1.5); ctx.fillRect(x * T, y * T, 1.5, T);
      }
      for (var i = 0; i < 900; i++) { ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(90,100,120,0.07)'; ctx.fillRect(rnd() * W * T, rnd() * H * T, 1.4, 1.4); }
      ctx.fillStyle = 'rgba(120,210,190,0.22)'; ctx.fillRect(Math.floor(W / 2) * T + 18, 0, 12, H * T); ctx.fillRect(0, Math.floor(H / 2) * T + 18, W * T, 12);
    } else if (mapId === 'mart') { // 크림·연노랑 체크 타일
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#FFFDF5' : '#FFF1CC';
        ctx.fillRect(x * T, y * T, T, T);
        ctx.fillStyle = 'rgba(230,190,120,0.25)'; ctx.fillRect(x * T, y * T + T - 1.5, T, 1.5); ctx.fillRect(x * T + T - 1.5, y * T, 1.5, T);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x * T + 4, y * T + 4, T - 14, 2);
      }
      ctx.fillStyle = 'rgba(255,120,140,0.16)'; [2.5, H - 3.5].forEach(function (r) { ctx.fillRect(0, r * T + 20, W * T, 8); });
    } else if (mapId === 'cafe') { // 따뜻한 원목 헤링본
      for (y = 0; y < H * 2; y++) for (x = 0; x < W * 2; x++) {
        var tone = 0.93 + rnd() * 0.08, v = (x + y) % 2;
        ctx.fillStyle = 'rgb(' + Math.round(232 * tone) + ',' + Math.round((v ? 196 : 186) * tone) + ',' + Math.round((v ? 156 : 144) * tone) + ')';
        ctx.fillRect(x * 24, y * 24, 24, 24);
        ctx.fillStyle = 'rgba(150,95,55,0.16)';
        if (v) ctx.fillRect(x * 24, y * 24 + 11.5, 24, 1); else ctx.fillRect(x * 24 + 11.5, y * 24, 1, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x * 24, y * 24, 24, 1);
      }
      ctx.save(); rr(ctx, (W / 2 - 4.5) * T, (H / 2 - 2.5) * T, 9 * T, 5 * T, 60); ctx.fillStyle = 'rgba(255,214,222,0.35)'; ctx.fill(); ctx.restore();
    } else { // 크리스마스: 눈 덮인 바닥 (하늘빛 흰색 + 눈 결정)
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#F7FBFF' : '#EAF3FC';
        ctx.fillRect(x * T, y * T, T, T);
      }
      for (var s = 0; s < 220; s++) { ell(ctx, rnd() * W * T, rnd() * H * T, 1 + rnd() * 2.4, 0.8 + rnd() * 1.6); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill(); }
      for (var f = 0; f < 26; f++) {
        var fx = rnd() * W * T, fy = rnd() * H * T;
        ctx.strokeStyle = 'rgba(150,190,230,0.35)'; ctx.lineWidth = 1;
        for (var a = 0; a < 3; a++) { ctx.beginPath(); ctx.moveTo(fx + Math.cos(a * 1.05) * 5, fy + Math.sin(a * 1.05) * 5); ctx.lineTo(fx - Math.cos(a * 1.05) * 5, fy - Math.sin(a * 1.05) * 5); ctx.stroke(); }
      }
    }
    sprinkles(ctx, W, H, false);
    return k.c;
  }

  var MX = 22, MY = 22, MW = 17 * T, MH = 13 * T; // 맵(17x13). 화면에서는 카메라 확대로 크게 표시
  function windowFrame(ctx, x, y, w, h, sky) {
    rr(ctx, x, y, w, h, 16); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    rr(ctx, x + 10, y + 10, w - 20, h - 20, 10); ctx.fillStyle = lin(ctx, 0, y, 0, y + h, sky); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x + w / 2 - 2, y + 10, 4, h - 20);
  }
  function stageCanvas(mapId) {
    var k = canvas(1280, 800, 1), ctx = k.ctx;
    var th = MAP_THEME[mapId], i, rnd = seeded(41);
    ctx.fillStyle = lin(ctx, 0, 0, 0, 800, [[0, th.bg1], [1, th.bg2]]); ctx.fillRect(0, 0, 1280, 800);
    // 화면 대부분은 맵과 우측 패널이 덮으므로 배경은 맵별 은은한 무늬만 (가벼운 정적 이미지 1장)
    var pat = { office: 'rgba(255,255,255,0.35)', mart: 'rgba(255,160,180,0.18)', cafe: 'rgba(255,255,255,0.3)', xmas: 'rgba(255,255,255,0.8)' }[mapId];
    for (i = 0; i < 140; i++) { ell(ctx, rnd() * 1280, rnd() * 800, 2 + rnd() * 3, 2 + rnd() * 3); ctx.fillStyle = pat; ctx.fill(); }
    // 디오라마 받침대 (가장자리를 말랑한 마시멜로처럼 몽글몽글하게)
    ctx.save();
    ctx.shadowColor = 'rgba(30,20,50,0.3)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    rr(ctx, MX - 8, MY - 8, MW + 16, MH + 16, 18); ctx.fillStyle = th.frame; ctx.fill();
    ctx.restore();
    var puffs = [], pz;
    for (pz = MX + 4; pz <= MX + MW - 4; pz += 26) { puffs.push([pz, MY - 8]); puffs.push([pz, MY + MH + 8]); }
    for (pz = MY + 10; pz <= MY + MH - 6; pz += 26) { puffs.push([MX - 8, pz]); puffs.push([MX + MW + 8, pz]); }
    puffs.forEach(function (q) { ell(ctx, q[0], q[1], 8, 8); ctx.fillStyle = th.frame; ctx.fill(); });
    puffs.forEach(function (q) { ell(ctx, q[0] - 3, q[1] - 4, 4, 2.4, -0.5); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(); });
    rr(ctx, MX - 8, MY + MH - 2, MW + 16, 14, 8); ctx.fillStyle = th.frameD; ctx.fill();
    rr(ctx, MX - 8, MY - 8, MW + 16, MH + 12, 18); ctx.fillStyle = th.frame; ctx.fill();
    rr(ctx, MX - 7, MY - 7, MW + 14, MH + 10, 17); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(MX - 2, MY - 2, MW + 4, MH + 4);
    return k.c;
  }
  // 맵 테두리만 따로 (배경은 CSS로 처리해 매 프레임 그리는 큰 이미지를 줄임). 왼쪽 위 (FRAME_PAD, FRAME_PAD)가 맵 왼쪽 위
  var FRAME_PAD = 20;
  function frameCanvas(mapId) {
    var th = MAP_THEME[mapId], O = FRAME_PAD;
    var k = canvas(MW + O * 2, MH + O * 2 + 8, 1), ctx = k.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(30,20,50,0.25)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
    rr(ctx, O - 8, O - 8, MW + 16, MH + 16, 18); ctx.fillStyle = th.frame; ctx.fill();
    ctx.restore();
    var puffs = [], pz;
    for (pz = O + 4; pz <= O + MW - 4; pz += 26) { puffs.push([pz, O - 8]); puffs.push([pz, O + MH + 8]); }
    for (pz = O + 10; pz <= O + MH - 6; pz += 26) { puffs.push([O - 8, pz]); puffs.push([O + MW + 8, pz]); }
    puffs.forEach(function (q) { ell(ctx, q[0], q[1], 8, 8); ctx.fillStyle = th.frame; ctx.fill(); });
    puffs.forEach(function (q) { ell(ctx, q[0] - 3, q[1] - 4, 4, 2.4, -0.5); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(); });
    rr(ctx, O - 8, O + MH - 2, MW + 16, 14, 8); ctx.fillStyle = th.frameD; ctx.fill();
    rr(ctx, O - 8, O - 8, MW + 16, MH + 12, 18); ctx.fillStyle = th.frame; ctx.fill();
    rr(ctx, O - 7, O - 7, MW + 14, MH + 10, 17); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.clearRect(O, O, MW, MH); // 안쪽은 바닥이 채움
    return k.c;
  }
  // 바닥 위 아주 옅은 스프링클 무늬 (이동 판단을 방해하지 않도록 낮은 불투명도)
  function sprinkles(ctx, W, H, dark) {
    var rnd = seeded(77), cols = ['255,150,180', '120,200,190', '255,200,110', '170,150,230'];
    for (var i = 0; i < W * H * 0.6; i++) {
      var x = rnd() * W * T, y = rnd() * H * T, a = rnd() * Math.PI;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      rr(ctx, -2.6, -1, 5.2, 2, 1); ctx.fillStyle = 'rgba(' + cols[i % cols.length] + ',0.22)'; ctx.fill();
      ctx.restore();
    }
  }

  // ---------- 기믹 연출 텍스처 ----------
  function snowballCanvas() { // 크리스마스 거대 눈덩이
    var k = canvas(60, 60), ctx = k.ctx;
    ell(ctx, 30, 52, 22, 6); ctx.fillStyle = 'rgba(80,110,150,0.22)'; ctx.fill();
    ell(ctx, 30, 30, 24, 24); fillWith(ctx, rad(ctx, 30, 30, 26, [[0, '#FFFFFF'], [0.7, '#EAF3FC'], [1, '#A9C6E6']], 22, 20));
    ctx.lineWidth = 2; ctx.strokeStyle = '#8FB0D4'; ctx.stroke();
    var r = seeded(6); for (var i = 0; i < 10; i++) { ell(ctx, 12 + r() * 36, 12 + r() * 36, 2 + r() * 3, 1.5 + r() * 2); ctx.fillStyle = 'rgba(180,205,230,0.5)'; ctx.fill(); }
    ell(ctx, 21, 19, 7, 4, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    return k.c;
  }
  function cartRunCanvas() { // 마트 폭주 쇼핑카트 (빈 카트, 크게)
    var k = canvas(60, 56), ctx = k.ctx;
    ctx.save(); ctx.translate(30 - CX * 1.4, 56 - 62 * 1.4 + 6); ctx.scale(1.4, 1.4);
    drawRide(ctx, 'cart', 'down', 'back'); drawRide(ctx, 'cart', 'down', 'front');
    ctx.restore();
    ballOrn(ctx, 24, 24, 4, '#FF6B6B'); ballOrn(ctx, 33, 25, 4, '#FFD45C');
    return k.c;
  }
  function steamCanvas() { // 커피머신 과열 증기
    var k = canvas(32, 32), ctx = k.ctx;
    [[16, 20, 9], [10, 13, 6], [21, 10, 7]].forEach(function (p) { ell(ctx, p[0], p[1], p[2], p[2]); fillWith(ctx, rad(ctx, p[0], p[1], p[2], [[0, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']])); });
    return k.c;
  }
  function coffeeCanvas() { // 뜨거운 커피 분출 칸 (물줄기 위에 덧그림)
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 3, 3, T - 6, T - 6, 14); fillWith(ctx, rad(ctx, 24, 24, 28, [[0, 'rgba(255,230,200,0.85)'], [0.5, 'rgba(196,128,80,0.65)'], [1, 'rgba(150,90,50,0)']]));
    var r = seeded(9); for (var i = 0; i < 6; i++) { ell(ctx, 8 + r() * 32, 8 + r() * 32, 2 + r() * 2, 2 + r() * 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill(); }
    return k.c;
  }
  function sodaCanvas() { // 탄산 물줄기 칸 (연한 갈색 + 거품, 일반 물줄기 위에 덧그림)
    var k = canvas(T, T), ctx = k.ctx, r = seeded(13);
    rr(ctx, 2, 6, T - 4, T - 12, 14); fillWith(ctx, lin(ctx, 0, 6, 0, T - 6, [[0, 'rgba(214,160,110,0.5)'], [0.5, 'rgba(240,205,160,0.85)'], [1, 'rgba(200,140,90,0.5)']]));
    for (var i = 0; i < 10; i++) { ell(ctx, 6 + r() * 36, 10 + r() * 28, 1.6 + r() * 3, 1.6 + r() * 3); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
    return k.c;
  }
  function heatCanvas2() { // 오븐 열기 칸
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 2, 8, T - 4, T - 16, 14); fillWith(ctx, lin(ctx, 0, 8, 0, T - 8, [[0, 'rgba(255,170,90,0)'], [0.5, 'rgba(255,150,80,0.6)'], [1, 'rgba(255,120,60,0)']]));
    ctx.strokeStyle = 'rgba(255,230,180,0.85)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(8 + i * 14, 34); ctx.quadraticCurveTo(4 + i * 14, 26, 8 + i * 14, 20); ctx.quadraticCurveTo(12 + i * 14, 14, 8 + i * 14, 10); ctx.stroke(); }
    return k.c;
  }
  function iceCanvas() { // 동결: 마시멜로를 감싸는 투명한 얼음
    var k = canvas(60, 62), ctx = k.ctx;
    rr(ctx, 4, 8, 52, 52, 10); fillWith(ctx, lin(ctx, 4, 8, 56, 60, [[0, 'rgba(225,245,255,0.55)'], [1, 'rgba(150,205,240,0.45)']]));
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 16); ctx.lineTo(20, 14); ctx.moveTo(10, 22); ctx.lineTo(12, 30); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, 46); ctx.lineTo(50, 40); ctx.strokeStyle = 'rgba(180,220,245,0.9)'; ctx.stroke();
    return k.c;
  }
  function warnCanvas(color) { // 기믹 경고 칸 (점선 테두리 + 옅은 채움)
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 4, 4, T - 8, T - 8, 10); ctx.fillStyle = rgba(color, 0.22); ctx.fill();
    ctx.setLineDash([5, 4]); ctx.lineWidth = 2.4; ctx.strokeStyle = rgba(color, 0.85); ctx.stroke(); ctx.setLineDash([]);
    return k.c;
  }

  // ---------- 점진적 흔적 (데칼) : 맵 재질별 색, 단계 1~3 ----------
  // kind: 'wall' 긁힘→금→벗겨짐 / 'floor' 바닥 긁힘 / 'scuff' 밀린 자국
  function decalCanvas(mapId, kind, stage, seed) {
    var th = MAP_THEME[mapId] || MAP_THEME.office;
    var k = canvas(T, T), ctx = k.ctx, r = seeded(seed || 1);
    ctx.lineCap = 'round';
    if (kind === 'scuff') {
      ctx.strokeStyle = rgba(th.scratch, 0.22); ctx.lineWidth = 3;
      for (var i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(6, 18 + i * 12); ctx.lineTo(42, 16 + i * 12 + r() * 4); ctx.stroke(); }
      return k.c;
    }
    var n = kind === 'floor' ? 2 + stage : 1 + stage * 2;
    ctx.strokeStyle = rgba(th.scratch, 0.25 + stage * 0.12); ctx.lineWidth = 1.2;
    for (var j = 0; j < n; j++) { var x = 8 + r() * 30, y = 8 + r() * 30, a = r() * Math.PI; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (6 + r() * 6), y + Math.sin(a) * (6 + r() * 6)); ctx.stroke(); }
    if (stage >= 2) { // 금
      ctx.strokeStyle = rgba(th.scratch, 0.5); ctx.lineWidth = 1.4;
      ctx.beginPath(); var cx = 14 + r() * 20, cy = 14 + r() * 20; ctx.moveTo(cx, cy);
      for (var q = 0; q < 4; q++) { cx += (r() - 0.5) * 12; cy += 3 + r() * 5; ctx.lineTo(cx, cy); } ctx.stroke();
    }
    if (stage >= 3 && kind === 'wall') { // 벗겨짐
      ctx.beginPath(); var px = 12 + r() * 18, py = 12 + r() * 16;
      ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 14, py - 4, px + 16, py + 8); ctx.quadraticCurveTo(px + 6, py + 16, px - 2, py + 9); ctx.closePath();
      ctx.fillStyle = rgba(th.peel, 0.85); ctx.fill(); ctx.strokeStyle = rgba(th.scratch, 0.45); ctx.lineWidth = 1; ctx.stroke();
    }
    return k.c;
  }

  // ---------- 효과 텍스처 ----------
  function fxCanvas(type, color) {
    var k = canvas(16, 16), ctx = k.ctx;
    if (color && (type === 'star' || type === 'confetti' || type === 'food' || type === 'bean')) {
      if (type === 'star') star(ctx, 8, 8, 7, 3, 5); else if (type === 'food') ell(ctx, 8, 8, 4, 3.4); else if (type === 'bean') ell(ctx, 8, 8, 3.6, 2.6, 0.5); else rr(ctx, 3, 5, 10, 6, 1.5);
      ctx.fillStyle = color; ctx.fill();
      return k.c;
    }
    if (type === 'paper') { ctx.save(); ctx.translate(8, 8); ctx.rotate(0.3); rr(ctx, -5, -6.5, 10, 13, 1); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#C8D0DC'; ctx.fillRect(-3, -3, 6, 1); ctx.fillRect(-3, 0, 6, 1); ctx.restore(); }
    else if (type === 'feather') { ell(ctx, 8, 8, 6, 5); fillWith(ctx, rad(ctx, 8, 8, 6, [[0, '#FFFFFF'], [1, 'rgba(255,240,245,0.4)']])); }
    else if (type === 'star') { star(ctx, 8, 8, 7, 3, 5); ctx.fillStyle = '#FFE66B'; ctx.fill(); }
    else if (type === 'confetti') { rr(ctx, 3, 5, 10, 6, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
    else if (type === 'drop') { ell(ctx, 8, 8, 5, 5); fillWith(ctx, rad(ctx, 8, 8, 5, [[0, '#FFFFFF'], [0.5, '#BFEFFF'], [1, 'rgba(80,190,250,0.6)']], 6.5, 6.5)); }
    else if (type === 'leaf') { ctx.save(); ctx.translate(8, 8); ctx.rotate(0.6); ell(ctx, 0, 0, 6, 3.4); ctx.fillStyle = '#5DBB63'; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(-5, -0.3, 10, 0.6); ctx.restore(); }
    else if (type === 'soil') { ell(ctx, 8, 8, 3.5, 3); ctx.fillStyle = '#8A5A3A'; ctx.fill(); }
    else if (type === 'shard') { ctx.beginPath(); ctx.moveTo(3, 4); ctx.lineTo(13, 6); ctx.lineTo(7, 13); ctx.closePath(); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.strokeStyle = 'rgba(150,160,180,0.5)'; ctx.lineWidth = 0.6; ctx.stroke(); }
    else if (type === 'puff') { ell(ctx, 8, 8, 7, 7); fillWith(ctx, rad(ctx, 8, 8, 7, [[0, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']])); }
    else if (type === 'key') { rr(ctx, 4, 4, 8, 8, 2); ctx.fillStyle = '#E3E8EF'; ctx.fill(); ctx.strokeStyle = '#9AA6B8'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.fillStyle = '#5D6B80'; ctx.fillRect(7, 7, 2, 2); }
    else if (type === 'carrot') { ctx.beginPath(); ctx.moveTo(3, 7); ctx.lineTo(13, 9); ctx.lineTo(3, 11); ctx.closePath(); ctx.fillStyle = '#FF9F45'; ctx.fill(); }
    else if (type === 'ribbon') { ctx.strokeStyle = '#FF6F91'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(3, 10); ctx.quadraticCurveTo(6, 2, 9, 8); ctx.quadraticCurveTo(12, 14, 14, 5); ctx.stroke(); }
    else if (type === 'cream') { ell(ctx, 8, 9, 5, 3.6); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ell(ctx, 8, 6.5, 3, 2.4); ctx.fill(); ell(ctx, 6.5, 8, 1.2, 0.8); ctx.fillStyle = 'rgba(255,190,200,0.8)'; ctx.fill(); }
    else if (type === 'snow') { ell(ctx, 8, 8, 4.5, 4.5); fillWith(ctx, rad(ctx, 8, 8, 5, [[0, '#FFFFFF'], [1, 'rgba(210,230,250,0.8)']], 6.5, 6.5)); }
    else if (type === 'candy') { ctx.save(); ctx.translate(8, 8); ctx.rotate(0.6); rr(ctx, -6, -1.8, 12, 3.6, 1.8); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#F2484D'; ctx.fillRect(-3.5, -1.8, 2, 3.6); ctx.fillRect(1.5, -1.8, 2, 3.6); ctx.restore(); }
    else if (type === 'egg') { ell(ctx, 8, 8, 4, 5); fillWith(ctx, rad(ctx, 8, 8, 5, [[0, '#FFFFFF'], [1, '#F4DDBE']], 7, 6)); }
    else if (type === 'spark') { ell(ctx, 8, 8, 7, 7); fillWith(ctx, rad(ctx, 8, 8, 7, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']])); }
    return k.c;
  }
  function shadowCanvas() {
    var k = canvas(40, 14), ctx = k.ctx;
    ell(ctx, 20, 7, 18, 6); fillWith(ctx, rad(ctx, 20, 7, 18, [[0, 'rgba(30,20,50,0.38)'], [1, 'rgba(30,20,50,0)']]));
    return k.c;
  }
  function ringCanvas(color) {
    color = color || '#FFFFFF';
    var k = canvas(48, 20), ctx = k.ctx;
    ell(ctx, 24, 10, 20, 7.5); ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ell(ctx, 24, 10, 20, 7.5); ctx.lineWidth = 2.6; ctx.strokeStyle = color; ctx.stroke();
    ell(ctx, 24, 10, 20, 7.5); ctx.fillStyle = rgba(color, 0.28); ctx.fill();
    return k.c;
  }
  function arrowCanvas() {
    var k = canvas(18, 16), ctx = k.ctx;
    ctx.beginPath(); ctx.moveTo(2, 3); ctx.lineTo(16, 3); ctx.lineTo(9, 13); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
    ctx.fillStyle = lin(ctx, 0, 3, 0, 13, [[0, '#FFE45C'], [1, '#FF9F1C']]); ctx.fill();
    return k.c;
  }
  function litCanvas(color) {
    color = color || '#FFFFFF';
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 3, 3, T - 6, T - 6, 7); fillWith(ctx, rad(ctx, 24, 24, 30, [[0, 'rgba(255,255,255,0.95)'], [0.45, rgba(color, 0.85)], [1, rgba(color, 0.45)]]));
    rr(ctx, 3, 3, T - 6, T - 6, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
    return k.c;
  }
  // ---------- 맵 썸네일 (실제 맵을 축소) ----------
  function mapPreview(mapId, width) {
    var maps = root.CJ_MAPS;
    var m = maps.parse(mapId);
    var full = document.createElement('canvas');
    full.width = m.W * T + 24; full.height = m.H * T + 24 + EXTRA;
    var ctx = full.getContext('2d');
    var th = MAP_THEME[mapId];
    ctx.fillStyle = th.frame; rr(ctx, 0, EXTRA - 12, full.width, full.height - EXTRA + 12, 18); ctx.fill();
    ctx.drawImage(floorCanvas(mapId, m.W, m.H), 12, EXTRA);
    var rnd = seeded(mapId.length * 13);
    var items = [];
    var movs = root.CJ_CONST.MOVABLES[mapId];
    m.candidates.forEach(function (c, n) {
      var safe = false;
      root.CJ_CONST.START_POSITIONS.forEach(function (s) { maps.safeCells(s[0], s[1], m.W, m.H).forEach(function (q) { if (q[0] === c[0] && q[1] === c[1]) safe = true; }); });
      if (safe || rnd() > 0.42 * (c[2] || 1)) return;
      var t = rnd() < 0.22 ? m.blockTypes[Math.floor(rnd() * m.blockTypes.length)] : movs[Math.floor(rnd() * movs.length)];
      items.push({ y: c[1] + 1, draw: function () { var b = cachedBlock(t); ctx.drawImage(b, 12 + c[0] * T - b.footX, EXTRA + (c[1] + 1) * T - b.footY, b.logicalW, b.logicalH); } });
    });
    m.furniture.forEach(function (f, i) {
      items.push({ y: f.y + f.h, draw: function () { var fc = furnitureCanvas(f.type, f.w, f.h, i); ctx.drawImage(fc, 12 + f.x * T - fc.footX, EXTRA + (f.y + f.h) * T - fc.footY, fc.logicalW, fc.logicalH); } });
    });
    items.sort(function (a, b) { return a.y - b.y; }).forEach(function (it) { it.draw(); });
    var out = document.createElement('canvas');
    var h = Math.round(width * full.height / full.width);
    out.width = width * 2; out.height = h * 2;
    var o = out.getContext('2d');
    o.imageSmoothingQuality = 'high';
    o.drawImage(full, 0, 0, out.width, out.height);
    return out;
  }
  var blockCache = {};
  function cachedBlock(t) { return blockCache[t] || (blockCache[t] = blockCanvas(t)); }

  root.CJ_ART = {
    R: R, T: T, MX: MX, MY: MY, MW: MW, MH: MH, CH_W: CH_W, CH_H: CH_H, EXTRA: EXTRA,
    FURN_H: FURN_H, BLOCK_H: BLOCK_H, MAP_THEME: MAP_THEME, BLOCK_TYPES: Object.keys(BLOCKS),
    marshmallowBodyCanvas: marshmallowBodyCanvas, marshmallowEyesCanvas: marshmallowEyesCanvas, marshmallowCanvas: marshmallowCanvas, dizzyStarCanvas: dizzyStarCanvas, MM_EXPRS: MM_EXPRS, MM_TOP: MM_TOP,
    rideCanvas: rideCanvas, RIDE_LIFT: RIDE_LIFT, umbrellaCanvas: umbrellaCanvas, gloveCanvas: gloveCanvas,
    splashBigCanvas: splashBigCanvas, jetCanvas: jetCanvas, sprayCanvas: sprayCanvas, glowCanvas: glowCanvas,
    snowballCanvas: snowballCanvas, sodaCanvas: sodaCanvas, heatCanvas2: heatCanvas2, iceCanvas: iceCanvas, cartRunCanvas: cartRunCanvas, steamCanvas: steamCanvas, coffeeCanvas: coffeeCanvas, warnCanvas: warnCanvas, decalCanvas: decalCanvas,
    balloonCanvas: balloonCanvas, flameCanvas: flameCanvas, bubbleCanvas: bubbleCanvas,
    itemCanvas: itemCanvas, furnitureCanvas: furnitureCanvas, blockCanvas: cachedBlock,
    floorCanvas: floorCanvas, stageCanvas: stageCanvas, frameCanvas: frameCanvas, FRAME_PAD: FRAME_PAD,
    fxCanvas: fxCanvas, shadowCanvas: shadowCanvas, ringCanvas: ringCanvas, arrowCanvas: arrowCanvas, litCanvas: litCanvas,
    mapPreview: mapPreview
  };
})(typeof self !== 'undefined' ? self : this);
