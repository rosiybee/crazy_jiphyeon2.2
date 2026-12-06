/*
 * 마시멜로 아케이드 - 맵 정의 (17 x 13)
 *
 * 레이아웃 기호
 *   @ : 시작 지점 (항상 빈칸)
 *   _ : 항상 빈칸 (시작 안전 공간)
 *   . : 구조물 배치 후보
 *   o : 통로 칸 (구조물이 낮은 확률로만 생김 → 긴 직선 통로 유지)
 *   영문자 : 이동 불가·파괴 불가 구조물 (같은 문자가 직사각형으로 붙어 있으면 하나의 큰 가구)
 * 외곽 경계벽을 제외한 구조물 비율은 config.STRUCTURE_RATIO(10% / 20% / 70%)를 따른다.
 * 고정 구조물 칸 수를 기준으로 파괴 가능 구조물(20%)과 이동형 구조물(70%) 수를 정해 경기마다 무작위 배치한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_MAPS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /*
   * 공통 뼈대 (17 x 13, 6인 플레이 기준 여유 공간)
   *  - 주요 통로(3칸): 중앙 가로 5~7행(5~11열) + 중앙 세로 7~9열(3~9행) (십자 광장)
   *  - 일반 통로(2칸): 위 1~2행 / 아래 10~11행 (5~11열)
   *  - 그 사이 '섬'은 구조물 후보. 비워진 후보 칸과 파괴로 생기는 길이 1칸 통로가 된다.
   *  - 시작 위치 6곳(네 모서리 + 위·아래 가운데)과 고정 가구는 180도 회전 대칭. 기믹 장치는 좌우로 나눠 배치
   */
  var MAPS = {
    office: {
      id: 'office',
      layout: [
        '@__...__@__...__@',
        '_....,,,_,,,.M.._',
        '_....,,,_,,,...._',
        '....DD.,,,...P...',
        '.......,,,.......',
        '.....,,,,,,,.....',
        'P..C.,,,,,,,.J..P',
        '.....,,,,,,,.....',
        '.......,,,.......',
        '...P...,,,.DD....',
        '_....,,,_,,,...._',
        '_..M.,,,_,,,...._',
        '@__...__@__...__@'
      ],
      legend: { D: 'desk', M: 'meeting', P: 'plantpot', C: 'copierx', J: 'dispenser' }, // 책상 / 회의 탁자 / 화분 / 복합기(기믹) / 정수기(기믹)
      devices: { C: 'copier', J: 'dispenser' },
      blocks: ['paperbox', 'parcel', 'cabinet1', 'copier'] // 이동 불가·파괴 가능
    },
    mart: {
      id: 'mart',
      layout: [
        '@__...__@__...__@',
        '_....,,,_,,,.K.._',
        '_....,,,_,,,...._',
        '....SS.,,,...L...',
        'Z......,,,.......',
        '.....,,,,,,,.....',
        'R....,,,,,,,..O..',
        '.....,,,,,,,.....',
        '.......,,,......Z',
        '...L...,,,.SS....',
        '_....,,,_,,,...._',
        '_..K.,,,_,,,...._',
        '@__...__@__...__@'
      ],
      legend: { S: 'shelf', K: 'checkout', Z: 'freezer', L: 'milkshelf', R: 'fridge', O: 'sodastand' }, // 진열대 / 계산대 / 우유 진열대 / 냉동고 / 냉장고(기믹) / 탄산음료 진열대(기믹)
      devices: { R: 'fridge', O: 'soda' },
      blocks: ['tissuepile', 'eggcrate']
    },
    cafe: {
      id: 'cafe',
      layout: [
        '@__...__@__...__@',
        '_....,,,_,,,.B.._',
        '_....,,,_,,,...._',
        '....TT.,,,...W...',
        'Q......,,,.......',
        '.....,,,,,,,.....',
        'V....,,,X,,,.....',
        '.....,,,,,,,.....',
        '.......,,,......Q',
        '...W...,,,.TT....',
        '_....,,,_,,,...._',
        '_..B.,,,_,,,...._',
        '@__...__@__...__@'
      ],
      legend: { T: 'cafecounter', B: 'breadcase', Q: 'coffeemachine', W: 'wallshelf', X: 'mixer', V: 'oven' }, // 카운터 / 빵 진열대 / 벽 선반 / 커피머신 / 반죽기(기믹) / 오븐(기믹)
      devices: { X: 'mixer', V: 'oven' },
      blocks: ['floursack', 'beanbox']
    },
    xmas: {
      id: 'xmas',
      layout: [
        '@__...__@__...__@',
        '_....,,,_,,,.F.._',
        '_....,,,_,,,...._',
        '....X..,,,..XI...',
        '.......,,,.......',
        '.....,,,,,,,.....',
        'N....,,,,,,,....N',
        '.....,,,,,,,.....',
        '.......,,,.......',
        '...IX..,,,..X....',
        '_....,,,_,,,...._',
        '_..F.,,,_,,,...._',
        '@__...__@__...__@'
      ],
      legend: { X: 'xmastree', F: 'fireplace', N: 'reindeer', I: 'iceblock' }, // 트리 / 벽난로 / 루돌프 장식 / 얼음 덩어리
      devices: {},
      blocks: ['giftbox', 'decobox']
    }
  };

  // 레이아웃을 해석하여 고정 구조물 격자와 가구 목록을 만든다.
  function parse(mapId) {
    var def = MAPS[mapId];
    var H = def.layout.length, W = def.layout[0].length;
    var walls = [];      // walls[y][x] = true/false (이동 불가·파괴 불가)
    var candidates = []; // 구조물 배치 후보 칸 [x, y, 가중치]
    var seen = [];
    var furniture = [];
    var fixedCells = 0;
    var y, x;
    for (y = 0; y < H; y++) {
      walls.push([]); seen.push([]);
      for (x = 0; x < W; x++) {
        var ch = def.layout[y][x];
        var wall = /[A-Z]/.test(ch);
        walls[y].push(wall);
        if (wall && !(def.devices && def.devices[ch])) fixedCells++; // 기믹 장치는 구조물 비율에서 제외
        seen[y].push(false);
        if (ch === '.') candidates.push([x, y, 1]);
      }
    }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var c = def.layout[y][x];
        if (!/[A-Z]/.test(c) || seen[y][x]) continue;
        var w = 1, h = 1;
        while (x + w < W && def.layout[y][x + w] === c && !seen[y][x + w]) w++;
        var ok = true;
        while (ok && y + h < H) {
          for (var k = 0; k < w; k++) if (def.layout[y + h][x + k] !== c || seen[y + h][x + k]) { ok = false; break; }
          if (ok) h++;
        }
        for (var yy = y; yy < y + h; yy++) for (var xx = x; xx < x + w; xx++) seen[yy][xx] = true;
        furniture.push({ type: def.legend[c], x: x, y: y, w: w, h: h, device: (def.devices && def.devices[c]) || null });
      }
    }
    return { id: mapId, W: W, H: H, walls: walls, candidates: candidates, furniture: furniture, fixedCells: fixedCells, blockTypes: def.blocks, gimmick: mapId };
  }

  // 시작 지점별 안전 공간: 시작칸 + 가로/세로로 2칸씩
  function safeCells(sx, sy, W, H) {
    var cells = [[sx, sy]];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      for (var i = 1; i <= 2; i++) {
        var x = sx + d[0] * i, y = sy + d[1] * i;
        if (x >= 0 && y >= 0 && x < W && y < H) cells.push([x, y]);
      }
    });
    return cells;
  }

  return { MAPS: MAPS, parse: parse, safeCells: safeCells };
});
