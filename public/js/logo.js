/*
 * 마시멜로 아케이드 (부제: 크레이지 집현동) - 게임 로고 (SVG)
 * 최초 접속 화면과 대기실에서 동일한 로고를 사용한다.
 * 구성: 마시멜로 마스코트(왼쪽, 물풍선을 든 모습) + 마시멜로(크림) + 아케이드(딸기 핑크) + 반짝이·물방울 + 부제 리본(하단: 크레이지 집현동)
 * 글꼴: 둥근 손글씨 느낌의 'Jua'(SIL OFL, @fontsource/jua 로 함께 배포). textLength로 폭을 고정해 글꼴이 달라도 겹치지 않는다.
 */
(function (root) {
  'use strict';
  var C = {
    cocoa: '#6B4433', deep: '#5A3828', cream: '#FFF7EA', cream2: '#FFE9CC', pink: '#FF9DB4', coral: '#FF7489',
    caramel: '#E9A15A', caramel2: '#D9853F', mint: '#8FD8C8', blue: '#7FD0F5', white: '#FFFFFF'
  };
  var FONT = "'Jua','BM JUA','Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  var seq = 0;

  function svg() {
    var id = 'mmlogo' + (++seq);
    var t1 = '마시멜로', t2 = '아케이드', SUB = '크레이지 집현동'; // 제목 + 부제
    // 말랑한 두께감: 코코아색을 아래로 겹쳐 쌓아 입체감을 만든다
    function layered(text, x, y, size, fill, len) {
      var extra = ' textLength="' + len + '" lengthAdjust="spacingAndGlyphs"';
      var out = '';
      for (var d = 8; d >= 2; d -= 2) out += '<text x="' + x + '" y="' + (y + d) + '" font-size="' + size + '" fill="' + C.deep + '" stroke="' + C.deep + '" stroke-width="15" stroke-linejoin="round"' + extra + '>' + text + '</text>';
      out += '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill + '" stroke="' + C.cocoa + '" stroke-width="12" stroke-linejoin="round" paint-order="stroke"' + extra + '>' + text + '</text>';
      // 위쪽 하이라이트(말랑한 광택)
      out += '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="#FFFFFF" opacity="0.45" clip-path="url(#' + id + 'top)"' + extra + '>' + text + '</text>';
      return out;
    }
    var common = ' font-family="' + FONT + '" font-weight="400" text-anchor="middle"';
    return '' +
      '<svg class="cj-logo-svg" viewBox="0 0 800 250" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="마시멜로 아케이드 - 크레이지 집현동">' +
      '<defs>' +
      '<linearGradient id="' + id + 'm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.6" stop-color="' + C.cream + '"/><stop offset="1" stop-color="' + C.cream2 + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC4D2"/><stop offset="0.5" stop-color="' + C.pink + '"/><stop offset="1" stop-color="' + C.coral + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3B675"/><stop offset="1" stop-color="' + C.caramel2 + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.7" stop-color="#FFF4E6"/><stop offset="1" stop-color="#FCE0D6"/></linearGradient>' +
      '<radialGradient id="' + id + 'w" cx="0.38" cy="0.35" r="0.75"><stop offset="0" stop-color="#E9F8FF"/><stop offset="0.5" stop-color="' + C.blue + '"/><stop offset="1" stop-color="#3FA9DF"/></radialGradient>' +
      '<clipPath id="' + id + 'top"><rect x="0" y="0" width="800" height="78"/></clipPath>' +
      '<filter id="' + id + 's" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#6B4433" flood-opacity="0.25"/></filter>' +
      '</defs>' +
      '<g filter="url(#' + id + 's)">' +
      // 마시멜로 마스코트 (물풍선을 들고 통통)
      '<g transform="translate(78 118) rotate(-7)">' +
      '<ellipse cx="-13" cy="52" rx="10" ry="6" fill="#F4E6D6" stroke="' + C.cocoa + '" stroke-width="4"/><ellipse cx="13" cy="52" rx="10" ry="6" fill="#F4E6D6" stroke="' + C.cocoa + '" stroke-width="4"/>' +
      '<path d="M-36 -40 Q 0 -46 36 -40 Q 46 -38 46 -26 L 46 30 Q 46 48 30 49 L -30 49 Q -46 48 -46 30 L -46 -26 Q -46 -38 -36 -40 Z" fill="url(#' + id + 'b)" stroke="' + C.cocoa + '" stroke-width="5" stroke-linejoin="round"/>' +
      '<ellipse cx="-26" cy="-26" rx="9" ry="4.5" fill="#FFFFFF" opacity="0.9" transform="rotate(-25 -26 -26)"/>' +
      '<path d="M-36 -40 Q 0 -46 36 -40 Q 44 -38 45 -30 Q 0 -36 -45 -30 Q -44 -38 -36 -40 Z" fill="' + C.caramel + '" opacity="0.35"/>' +
      '<ellipse cx="-14" cy="2" rx="4.4" ry="6.6" fill="#3B2A22"/><ellipse cx="14" cy="2" rx="4.4" ry="6.6" fill="#3B2A22"/>' +
      '<circle cx="-15.5" cy="-0.5" r="1.6" fill="#fff"/><circle cx="12.5" cy="-0.5" r="1.6" fill="#fff"/>' +
      '<ellipse cx="-28" cy="18" rx="8" ry="4.6" fill="' + C.pink + '" opacity="0.55"/><ellipse cx="28" cy="18" rx="8" ry="4.6" fill="' + C.pink + '" opacity="0.55"/>' +
      // 머리 위 물풍선
      '<g transform="translate(30 -64) rotate(14)"><circle r="19" fill="url(#' + id + 'w)" stroke="' + C.cocoa + '" stroke-width="4.5"/><ellipse cx="-7" cy="-7" rx="5" ry="7" fill="#fff" opacity="0.8" transform="rotate(30 -7 -7)"/><path d="M-4 18 L 0 24 L 4 18 Z" fill="#3FA9DF" stroke="' + C.cocoa + '" stroke-width="3" stroke-linejoin="round"/></g>' +
      '</g>' +
      // 마시멜로
      '<g' + common + '>' + layered(t1, 318, 112, 96, 'url(#' + id + 'm)', 300) + '</g>' +
      // 아케이드
      '<g' + common + '>' + layered(t2, 612, 112, 96, 'url(#' + id + 'p)', 270) + '</g>' +
      // 반짝이 · 하트 · 물방울
      '<g fill="#FFD95A" stroke="' + C.cocoa + '" stroke-width="3" stroke-linejoin="round">' +
      '<path d="M762 30 L 768 44 L 782 50 L 768 56 L 762 70 L 756 56 L 742 50 L 756 44 Z"/>' +
      '<path d="M178 20 L 182 29 L 191 33 L 182 37 L 178 46 L 174 37 L 165 33 L 174 29 Z"/>' +
      '</g>' +
      '<path d="M770 92 C 762 84 750 88 752 98 C 754 108 770 114 770 114 C 770 114 786 108 788 98 C 790 88 778 84 770 92 Z" fill="' + C.pink + '" stroke="' + C.cocoa + '" stroke-width="3.5" stroke-linejoin="round"/>' +
      // 부제 리본: 크레이지 집현동
      '<path d="M240 170 L 220 182 L 240 194 L 226 210 L 270 204 Z" fill="' + C.caramel2 + '" stroke="' + C.cocoa + '" stroke-width="3.5" stroke-linejoin="round"/>' +
      '<path d="M640 170 L 660 182 L 640 194 L 654 210 L 610 204 Z" fill="' + C.caramel2 + '" stroke="' + C.cocoa + '" stroke-width="3.5" stroke-linejoin="round"/>' +
      '<path d="M252 158 Q 440 178 628 158 L 628 200 Q 440 220 252 200 Z" fill="url(#' + id + 'r)" stroke="' + C.cocoa + '" stroke-width="4" stroke-linejoin="round"/>' +
      '<text x="440" y="195" font-family="' + FONT + '" font-size="30" fill="#FFFFFF" stroke="' + C.deep + '" stroke-width="5" paint-order="stroke" stroke-linejoin="round" text-anchor="middle" letter-spacing="6">' + SUB + '</text>' +
      '</g></svg>';
  }

  function mount(el) { if (el) el.innerHTML = svg(); }

  root.CJ_LOGO = { svg: svg, mount: mount, colors: C };
})(typeof self !== 'undefined' ? self : this);
