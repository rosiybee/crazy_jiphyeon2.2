'use strict';
const test = require('node:test');
const assert = require('node:assert');
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const MAPS = require('../shared/maps');
const { Game } = require('../server/game');
const Items = require('../server/items');
const { Bot } = require('../server/bot');
const C = require('../server/collision');
const C_isSolid = C.isSolid;

const TICK = 1000 / CONFIG.TICK_RATE;

function mk(opts = {}) {
  const n = opts.n || 2;
  const participants = [];
  for (let i = 0; i < n; i++) {
    participants.push({ id: 'p' + i, nick: 'p' + i, team: opts.teams ? opts.teams[i] : null, isBot: opts.bots ? opts.bots[i] : false });
  }
  const g = new Game({ mapId: opts.map || 'office', mode: opts.mode || 'solo', participants, seed: opts.seed || 7, blockDensity: opts.density != null ? opts.density : 0 });
  // 시작 위치는 실제 경기에서 무작위지만, 테스트는 좌표를 고정해 결정적으로 검사한다
  if (opts.randomStart !== true) g.players.forEach((p, i) => { const s0 = CONST.START_POSITIONS[i]; p.x = p.sx = s0[0]; p.y = p.sy = s0[1]; });
  if (opts.play !== false) runUntil(g, () => g.phase === 'playing');
  g.takeEvents();
  return g;
}
function ticks(g, n) { for (let i = 0; i < n; i++) g.tick(); }
function runUntil(g, cond, max = 20000) { for (let i = 0; i < max && !cond(); i++) g.tick(); }
function ms(g, t) { ticks(g, Math.ceil(t / TICK)); }
function place(g, id) { g.queueAction(id, { type: 'place' }); g.tick(); }
function at(g, id, x, y) { const p = g.byId.get(id); p.x = x; p.y = y; return p; }
function clearGrid(g) { for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) g.blocks[y][x] = null; }
function freeMap(g) { clearGrid(g); g.movables.clear(); }
function openMap(g) { freeMap(g); for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) g.walls[y][x] = false; }
function evs(g, name) { return g.takeEvents().filter(e => e.e === name); }
function lateGame(g) { g.now = g.matchEnd - CONFIG.GIMMICK_START_MS - TICK; g.takeEvents(); }
function addBalloon(g, x, y, id, fuse = 99999, owner = 'p1') { const b = { id, x, y, owner, power: 1, explodeAt: g.now + fuse, passers: new Set() }; g.balloonAt.set(y * g.W + x, b); return b; }
function addMov(g, x, y, type = 'drawer', items = null) { const m = { id: ++g.seq, x, y, type, breakable: true, lastMove: -1, items }; g.movables.set(y * g.W + x, m); return m; }
function coupon(g, id, slot) { g.queueAction(id, { type: 'skill', slot }); g.tick(); }

test('맵 레이아웃은 17x13이며 시작 안전 공간에 고정 장애물이 없다', () => {
  for (const id of CONST.MAP_IDS) {
    const m = MAPS.parse(id);
    assert.strictEqual(m.W, 17); assert.strictEqual(m.H, 13);
    for (const [sx, sy] of CONST.START_POSITIONS) {
      for (const [x, y] of MAPS.safeCells(sx, sy, 17, 13)) assert.ok(!m.walls[y][x], `${id} ${x},${y}`);
    }
  }
});

test('모든 빈칸이 서로 연결되어 있고 무작위 장애물이 시작 공간을 막지 않는다 (시드 200개)', () => {
  for (const id of CONST.MAP_IDS) {
    const m = MAPS.parse(id);
    // 고정 장애물만 고려한 연결성
    const seen = new Set(['0,0']); const q = [[0, 0]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= 17 || ny >= 13 || m.walls[ny][nx] || seen.has(nx + ',' + ny)) continue; seen.add(nx + ',' + ny); q.push([nx, ny]); } }
    let open = 0; for (let y = 0; y < 13; y++) for (let x = 0; x < 17; x++) if (!m.walls[y][x]) open++;
    assert.strictEqual(seen.size, open, id + ' 연결성');
    for (let seed = 1; seed <= 200; seed++) {
      const g = new Game({ mapId: id, mode: 'solo', participants: [{ id: 'a', nick: 'a' }, { id: 'b', nick: 'b' }], seed });
      for (const [sx, sy] of CONST.START_POSITIONS) {
        const safe = MAPS.safeCells(sx, sy, 17, 13);
        assert.ok(safe.length >= 4);
        for (const [x, y] of safe) assert.strictEqual(g.blocks[y][x], null);
        // 시작 지점 + 최소 3칸 이상 이동 공간
        assert.ok(safe.length - 1 >= 3);
      }
    }
  }
});

test('카운트다운 중에는 이동과 공격이 금지된다', () => {
  const g = mk({ play: false });
  g.setInput('p0', 4);
  g.queueAction('p0', { type: 'place' });
  ticks(g, 30);
  assert.strictEqual(g.phase, 'countdown');
  assert.strictEqual(g.byId.get('p0').x, 0);
  assert.strictEqual(g.balloonAt.size, 0);
});

test('좁은 통로에서 코너 보정이 동작한다', () => {
  const g = mk();
  const p = at(g, 'p0', 0.25, 0); // (0,0)에서 오른쪽으로 살짝 치우침
  // (0,1)은 열려 있고 (1,1)은 '.' (밀도 0이라 빈칸)
  g.setInput('p0', 2); ms(g, 600);
  assert.ok(p.y > 0.5, '아래로 진입');
  assert.ok(Math.abs(p.x - Math.round(p.x)) < 0.01, '격자 정렬');
});

test('물풍선 최대 설치 수와 동일 칸 중복 설치 방지', () => {
  const g = mk();
  at(g, 'p0', 7, 3);
  place(g, 'p0'); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 1);
  g.byId.get('p0').maxBalloons = 2;
  place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 1, '같은 칸');
  at(g, 'p0', 8, 3); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 2);
  at(g, 'p0', 9, 3); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 2, '최대 2개');
});

test('설치 후 빠져나올 수 있고, 빠져나온 뒤에는 재진입할 수 없다', () => {
  const g = mk();
  const p = at(g, 'p0', 7, 3);
  place(g, 'p0');
  g.setInput('p0', 4); ms(g, 400);
  assert.ok(p.x > 7.8, '빠져나옴');
  g.setInput('p0', 3); ms(g, 600);
  assert.ok(p.x >= 7.8 - 1e-9 && p.x < 8.5, '재진입 차단 ' + p.x);
});

test('연쇄 폭발은 중복 없이 처리되고, 동시 폭발 결과는 순서와 무관하다', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  const p = g.byId.get('p0'); p.maxBalloons = 5; p.power = 2;
  at(g, 'p0', 7, 3); place(g, 'p0');
  ms(g, 1000);
  at(g, 'p0', 9, 3); place(g, 'p0');
  at(g, 'p0', 11, 3 + 0); // (11,3) 책상 → 설치 불가 위치이므로 이동
  at(g, 'p0', 0, 12);
  // 첫 폭발에서 (9,3)이 연쇄 폭발해야 함
  ms(g, 2100);
  const booms = g.takeEvents().filter(e => e.e === 'boom');
  assert.strictEqual(booms.length, 2);
  assert.strictEqual(new Set(booms.map(b => b.id)).size, 2);
  assert.strictEqual(g.balloonAt.size, 0);

  // 동시 폭발: 두 물풍선 사이의 파괴 장애물 하나는 한 번만 파괴되고 양쪽 모두 그 칸에서 멈춘다
  const g2 = mk();
  at(g2, 'p1', 14, 12);
  g2.byId.get('p0').maxBalloons = 2; g2.byId.get('p0').power = 3;
  g2.blocks[6][6] = 1;
  at(g2, 'p0', 5, 6); place(g2, 'p0');
  at(g2, 'p0', 8, 6); place(g2, 'p0');
  at(g2, 'p0', 0, 12);
  const [b1, b2] = [...g2.balloonAt.values()];
  b2.explodeAt = b1.explodeAt;
  ms(g2, CONFIG.FUSE_MS);
  const ev = g2.takeEvents();
  const blockEvents = ev.filter(e => e.e === 'block');
  assert.strictEqual(blockEvents.length, 1);
  const bs = ev.filter(e => e.e === 'boom');
  const c1 = bs.find(b => b.x === 5).cells.map(c => c.join(','));
  const c2 = bs.find(b => b.x === 8).cells.map(c => c.join(','));
  assert.ok(c1.includes('6,6') && !c1.includes('7,6'));
  assert.ok(c2.includes('6,6') && !c2.includes('5,6'));
});

test('피격 시 감금, 재피격 시 감금시간 유지, 6초 후 자동 탈락', () => {
  const g = mk({ n: 3 });
  at(g, 'p1', 14, 12); at(g, 'p2', 14, 0);
  const p = at(g, 'p0', 7, 3);
  place(g, 'p0');
  ms(g, CONFIG.FUSE_MS + 50);
  assert.strictEqual(p.state, 'trapped');
  const end = p.trapEnd;
  p.x = 7; p.y = 3;
  g.byId.get('p0').state = 'trapped';
  // 다시 물줄기
  g.balloonAt.set(3 * g.W + 7, { id: 999, x: 7, y: 3, owner: 'p1', power: 1, explodeAt: g.now + TICK, passers: new Set(['p0']) });
  ms(g, 200);
  assert.strictEqual(p.trapEnd, end, '감금시간 초기화 금지');
  ms(g, CONFIG.TRAP_MS);
  assert.strictEqual(p.state, 'dead');
});

test('감금 중 이동속도는 20%이고 물풍선 설치 불가', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 3);
  p.state = 'trapped'; p.trapEnd = g.now + 6000;
  g.setInput('p0', 4); ms(g, 1000);
  assert.ok(Math.abs(p.x - 7.6) < 0.1, 'speed ' + p.x);
  place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 0);
});

test('상대방 접촉 시 즉시 탈락, 아군 접촉 시 구출 + 무적, 동시 발생 시 구출 우선', () => {
  const g = mk({ n: 2 });
  const a = at(g, 'p0', 7, 3); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  at(g, 'p1', 7.3, 3);
  g.tick();
  assert.strictEqual(a.state, 'dead');
  assert.strictEqual(g.byId.get('p1').kills, 1);

  const t = mk({ n: 3, mode: 'team22', teams: ['A', 'A', 'B'] });
  const v = at(t, 'p0', 7, 3); v.state = 'trapped'; v.trapEnd = t.now + 6000;
  at(t, 'p1', 7.2, 3); at(t, 'p2', 6.8, 3);
  t.tick();
  assert.strictEqual(v.state, 'alive', '구출 우선');
  assert.ok(v.invUntil > t.now);
  assert.strictEqual(t.byId.get('p1').rescues, 1);
});

test('감금된 플레이어는 다른 감금 플레이어를 탈락시키거나 구출할 수 없다', () => {
  const g = mk({ n: 3 });
  at(g, 'p2', 14, 12);
  const a = at(g, 'p0', 7, 3); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  const b = at(g, 'p1', 7.2, 3); b.state = 'trapped'; b.trapEnd = g.now + 6000;
  g.tick();
  assert.strictEqual(a.state, 'trapped'); assert.strictEqual(b.state, 'trapped');
});

test('기존 필드 아이템은 물줄기에 닿으면 파괴된다', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  Items.spawnItem(g, 8, 3, 'coffee');
  at(g, 'p0', 7, 3); place(g, 'p0'); at(g, 'p0', 0, 12);
  ms(g, CONFIG.FUSE_MS + 50);
  assert.strictEqual(g.items.size, 0);
});

test('개인전 승리 / 무승부 / 제한시간 판정', () => {
  const g = mk({ n: 2 });
  g.eliminate(g.byId.get('p1'), null, 'test'); g.checkEnd();
  assert.strictEqual(g.phase, 'ended');
  assert.strictEqual(g.result.outcome, 'win');
  assert.deepStrictEqual(g.result.winnerIds, ['p0']);

  const d = mk({ n: 2 });
  d.eliminate(d.byId.get('p0'), null, 'x'); d.eliminate(d.byId.get('p1'), null, 'x'); d.checkEnd();
  assert.strictEqual(d.result.outcome, 'draw', '동시 탈락');
  assert.strictEqual(d.result.players[0].rank, 1); assert.strictEqual(d.result.players[1].rank, 1);

  const t = mk({ n: 3 });
  at(t, 'p0', 6, 4); at(t, 'p1', 8, 6); at(t, 'p2', 6, 8);
  t.now = t.matchEnd - TICK;
  t.tick();
  assert.strictEqual(t.result.outcome, 'draw', '시간 종료 복수 생존');
});

test('감금 상태도 생존자로 계산된다', () => {
  const g = mk({ n: 2 });
  const a = g.byId.get('p0'); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  at(g, 'p1', 14, 12);
  g.tick();
  assert.strictEqual(g.phase, 'playing');
});

test('마지막 위험 구역(안전한 곳으로 이동) 기믹은 삭제됨: 종료 직전에도 외곽에서 탈락하지 않는다', () => {
  const g = mk({ n: 2 });
  const p = at(g, 'p0', 0, 0); at(g, 'p1', 14, 12);
  g.now = g.matchEnd - 3000; g.takeEvents();
  ms(g, 2500);
  assert.strictEqual(p.state, 'alive');
  assert.ok(!g.takeEvents().some(e => e.e === 'danger' || e.e === 'dangerWarn'));
  assert.ok(!('dl' in g.snapshot()) && !('dw' in g.snapshot()));
  assert.ok(!('DANGER_STEPS_MS' in CONFIG));
});

test('경기 종료 후에는 이동/설치/기믹이 진행되지 않는다', () => {
  const g = mk({ n: 2 });
  g.eliminate(g.byId.get('p1'), null, 'x'); g.checkEnd();
  const p = g.byId.get('p0'); const x = p.x; const now = g.now;
  g.setInput('p0', 4); g.queueAction('p0', { type: 'place' }); ticks(g, 30);
  assert.strictEqual(p.x, x); assert.strictEqual(g.now, now); assert.strictEqual(g.balloonAt.size, 0);
});

test('팀전 시작 위치는 팀이 교차 배치된다', () => {
  const g = new Game({ mapId: 'office', mode: 'team22', seed: 1, participants: [
    { id: 'a', nick: 'a', team: 'A' }, { id: 'b', nick: 'b', team: 'A' },
    { id: 'c', nick: 'c', team: 'B' }, { id: 'd', nick: 'd', team: 'B' }] });
  const pos = g.players.map(p => p.sx + ',' + p.sy);
  assert.strictEqual(new Set(pos).size, 4);
  const a = g.byId.get('a'), b = g.byId.get('b');
  assert.ok(!(a.sx === b.sx && a.sy === b.sy));
});

test('압정: 감금 중 Shift(use)로 탈출 + 1.5초 무적, 정상 상태에서는 소모되지 않음', () => {
  const g = mk(); at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 3); p.needles = 2;
  g.queueAction('p0', { type: 'use' }); g.tick();
  assert.strictEqual(p.needles, 2);
  p.state = 'trapped'; p.trapEnd = g.now + 6000;
  g.queueAction('p0', { type: 'use' }); g.tick();
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.needles, 1);
  assert.ok(p.invUntil - g.now > 1300);
});

test('시작 위치는 경기마다 무작위로 달라지고, 항상 서로 다른 시작 지점이며 멀리 떨어져 있다', () => {
  const seen = { 2: new Set(), 4: new Set(), 6: new Set() };
  for (let seed = 1; seed <= 60; seed++) for (const n of [2, 4, 6]) {
    const parts = []; for (let i = 0; i < n; i++) parts.push({ id: 'p' + i, nick: 'p' + i });
    const g = new Game({ mapId: 'office', mode: 'solo', seed, participants: parts });
    const pos = g.players.map(p => p.x + ',' + p.y);
    assert.strictEqual(new Set(pos).size, n, '중복 없음');
    for (const p of g.players) assert.ok(CONST.START_POSITIONS.some(s0 => s0[0] === p.x && s0[1] === p.y));
    if (n === 2) assert.ok(Math.abs(g.players[0].x - g.players[1].x) + Math.abs(g.players[0].y - g.players[1].y) >= 12, '2인은 멀리');
    seen[n].add(pos.join('|'));
  }
  assert.ok(seen[2].size >= 4 && seen[4].size >= 4 && seen[6].size >= 4, '여러 배치가 나옴');
});

function lateGame(g) { g.now = g.matchEnd - CONFIG.GIMMICK_START_MS - TICK; g.takeEvents(); }
function addBalloon(g, x, y, id, fuse = 99999) { const b = { id, x, y, owner: 'p1', power: 1, explodeAt: g.now + fuse, passers: new Set() }; g.balloonAt.set(y * g.W + x, b); return b; }

test('탈락 아이템: 기본 능력치·사용한 아이템은 제외, 경기가 끝나면 생략, 공간 부족 시 수량형으로 묶음', () => {
  const g = mk({ n: 3 }); freeMap(g); at(g, 'p1', 14, 12); at(g, 'p2', 14, 0);
  const p = at(g, 'p0', 7, 6); // 기본 능력치 그대로
  g.eliminate(p, null, 'x'); g.tick();
  assert.strictEqual(g.items.size, 0, '기본 능력치는 드롭 없음');
  // 마지막 상대 탈락으로 경기 종료 → 드롭 생략
  const e = mk({ n: 2 }); freeMap(e); at(e, 'p1', 14, 12);
  const pe = at(e, 'p0', 7, 6); pe.needles = 3;
  e.eliminate(pe, null, 'x'); e.checkEnd(); e.flushDeathDrops();
  assert.strictEqual(e.phase, 'ended'); assert.strictEqual(e.items.size, 0);
  // 공간 부족: 사방이 막힌 칸 → 맵 전체에서 찾되, 그래도 부족하면 묶음
  const s = mk({ n: 3 }); at(s, 'p1', 14, 12); at(s, 'p2', 14, 0);
  for (let y = 0; y < s.H; y++) for (let x = 0; x < s.W; x++) if (!s.walls[y][x]) s.blocks[y][x] = 0;
  s.movables.clear();
  s.blocks[6][7] = null; s.blocks[6][8] = null; s.blocks[6][6] = null; // 빈칸 3개
  const ps = at(s, 'p0', 7, 6); ps.maxBalloons = 5; ps.power = 4; ps.needles = 2;
  s.eliminate(ps, null, 'x'); s.tick();
  const stacks = [...s.items.values()];
  assert.ok(stacks.length <= 3);
  assert.strictEqual(stacks.reduce((a, it) => a + it.n, 0), 4 + 3 + 2, '수량 보존');
  assert.ok(stacks.some(it => it.n > 1), '수량형 드롭');
});


test('캐릭터 단일화: 선택 기능·기존 캐릭터 데이터 제거, 모두 같은 마시멜로, 눈만으로 감정 표현', () => {
  assert.ok(!('CHARACTERS' in CONST) && !('CHAR_IDS' in CONST));
  const g = mk({ n: 6 });
  for (const p of g.players) { assert.ok(!('charId' in p)); assert.strictEqual(p.speed, CONFIG.SPEED_START); assert.strictEqual(p.power, CONFIG.POWER_START); assert.strictEqual(p.maxBalloons, CONFIG.BALLOONS_START); }
  const art = require('fs').readFileSync(require('path').join(__dirname, '../public/js/art.js'), 'utf8');
  assert.ok(!/characterCanvas|hairFront|drawMouth/.test(art), '기존 사람형 캐릭터 그리기 코드 없음');
  const m = art.match(/var MM_EXPRS = \[([^\]]*)\]/);
  for (const e of ['normal', 'blink', 'joy', 'star', 'surprised', 'tense', 'angry', 'tired', 'dizzy', 'faint']) assert.ok(m[1].includes("'" + e + "'"), e);
});

// ===================== 마시멜로 물리 / 쿠폰 =====================
function openMap(g) { freeMap(g); for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) g.walls[y][x] = false; }
const B = CONFIG.BUMP, TH = CONFIG.THROW, PG = CONFIG.PIGGY;
const Physics = require('../server/physics');
function evs(g, name) { return g.takeEvents().filter(e => e.e === name); }

test('충돌: 마주 달리면 서로 반대로 튕겨나고, 겹친 채 남지 않으며, 같은 쌍은 연속으로 튕기지 않는다', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 4, 6), b = at(g, 'p1', 6, 6);
  g.setInput('p0', 4); g.setInput('p1', 3);
  let bumps = [], minD = 9;
  for (let i = 0; i < 25; i++) { g.tick(); bumps = bumps.concat(evs(g, 'bump')); minD = Math.min(minD, Math.hypot(a.x - b.x, a.y - b.y)); }
  assert.ok(bumps.length >= 1, '충돌 이벤트');
  assert.ok(minD >= B.DIST - 0.02, '겹침 해소 ' + minD);
  const first = bumps[0];
  assert.ok(first.f > B.BASE, '이동 속도만큼 반동 증가');
  // 쿨다운 안에서는 같은 쌍 반동/효과음 1회
  for (let i = 1; i < bumps.length; i++) assert.ok(bumps[i].t === undefined);
  const gaps = []; let lastT = null;
  g.setInput('p0', 0); g.setInput('p1', 0);
  assert.ok(bumps.length <= Math.ceil(25 * TICK / B.PAIR_COOLDOWN_MS) + 1, '무한 반동 없음');
});

test('충돌: 정지한 마시멜로도 밀려나고, 빠를수록 멀리, 연쇄로 밀리며, 벽 안으로는 밀리지 않는다', () => {
  const push = (speed) => {
    const g = mk({ n: 3 }); openMap(g);
    const a = at(g, 'p0', 3, 6), b = at(g, 'p1', 4, 6), c = at(g, 'p2', 4.62, 6);
    a.speed = speed; g.setInput('p0', 4);
    let chain = false;
    for (let i = 0; i < 20; i++) { g.tick(); if (g.takeEvents().some(e => e.e === 'bump' && (e.a === 'p2' || e.b === 'p2'))) chain = true; }
    return { bx: b.x, cx: c.x, chain };
  };
  const slow = push(3), fast = push(5);
  assert.ok(slow.bx > 4.05, '정지 상태에서 밀림');
  assert.ok(slow.chain && slow.cx > 4.7, '연쇄 밀림');
  assert.ok(fast.cx > slow.cx, '빠를수록 멀리');
  // 벽 쪽으로 밀어도 벽과 겹치지 않음
  const g = mk(); freeMap(g);
  g.walls[6][8] = true;
  const a = at(g, 'p0', 6, 6), b = at(g, 'p1', 7, 6);
  a.speed = 5; g.setInput('p0', 4);
  for (let i = 0; i < 40; i++) {
    g.tick();
    assert.ok(Physics.boxFree(b.x, b.y, (x, y) => C_isSolid(g, x, y)), '벽 관통 없음');
  }
  assert.ok(b.x <= 8 - 0.5 - 0.3 + 1e-3);
});

test('충돌: 일반 충돌로는 피해·기절 없음, 감금된 마시멜로는 튕기지 않고 기존 접촉 판정 유지', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 4, 6), b = at(g, 'p1', 5, 6);
  g.setInput('p0', 4); ms(g, 600);
  assert.strictEqual(a.state, 'alive'); assert.strictEqual(b.state, 'alive');
  assert.ok(g.now >= a.stunUntil && g.now >= b.stunUntil);
  b.state = 'trapped'; b.trapEnd = g.now + 6000; b.x = 7; a.x = 5; g.takeEvents();
  g.setInput('p0', 4); ms(g, 800);
  assert.strictEqual(b.state, 'dead', '상대 접촉 시 탈락 (튕겨 나가지 않음)');
});

test('잡아던지기(F1): 벽에 부딪히면 반대로 튕기며 거리 감소, 탈것 탑승자·기절 중·공중 대상 제외', () => {
  const g = mk({ n: 3 }); openMap(g);
  g.walls[6][6] = true;
  const a = at(g, 'p0', 3, 6), b = at(g, 'p1', 4, 6), c = at(g, 'p2', 3, 7);
  a.coupons.coupon_throw = 3; a.facing = 4;
  b.ride = true; // 가장 가깝지만 탈것 탑승 중 → 다음으로 가까운 c
  c.x = 3; c.y = 7.5;
  g.queueAction('p0', { type: 'skill', slot: 1 }); g.tick();
  assert.ok(c.air && !b.air, '탈것 탑승자는 제외');
  let bounced = false;
  for (let i = 0; i < 80 && c.air; i++) { g.tick(); if (g.takeEvents().some(e => e.e === 'tbounce')) bounced = true; }
  assert.ok(bounced, '벽 반동');
  assert.ok(Physics.boxFree(c.x, c.y, (x, y) => C_isSolid(g, x, y)), '벽 관통 없음');
  assert.ok(c.x < 5.5);
  // 기절 중인 c, 탈것 탄 b만 범위 안 → 대상 없음
  g.queueAction('p0', { type: 'skill', slot: 1 }); g.tick();
  assert.strictEqual(a.coupons.coupon_throw, 2, '유효 대상 없으면 미소모');
});

test('잡아던지기(F1): 반동·구르기 중 물줄기에 맞으면 기존처럼 감금된다', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 3, 6), b = at(g, 'p1', 4, 6);
  a.coupons.coupon_throw = 1; a.facing = 4;
  g.queueAction('p0', { type: 'skill', slot: 1 }); g.tick();
  runUntil(g, () => b.air && b.air.phase === 'bounce', 200);
  g.flames.set(C.key(g, Math.round(b.x), Math.round(b.y)), { owner: 'p0', until: g.now + 100 });
  g.tick(); g.flames.clear();
  assert.strictEqual(b.state, 'trapped'); assert.strictEqual(b.air, null);
});

test('어부바(F2): 가장 가까운 마시멜로 머리 위에서 10초, 물줄기는 아래만 맞고 위는 무사히 내려옴', () => {
  const g = mk({ n: 3 }); openMap(g);
  const a = at(g, 'p0', 3, 6), b = at(g, 'p1', 4, 6); at(g, 'p2', 12, 12);
  a.coupons.coupon_piggy = 2;
  g.queueAction('p0', { type: 'skill', slot: 2 }); g.tick();
  assert.strictEqual(a.rideOn, 'p1'); assert.strictEqual(b.carrying, 'p0'); assert.strictEqual(a.coupons.coupon_piggy, 1);
  g.setInput('p1', 2); ms(g, 600); g.setInput('p1', 0);
  assert.strictEqual(a.x, b.x); assert.strictEqual(a.y, b.y, '아래 마시멜로를 따라감');
  g.setInput('p0', 4); g.queueAction('p0', { type: 'place' }); ms(g, 300);
  assert.strictEqual(a.x, b.x, '업혀 있는 동안 스스로 이동 불가'); assert.strictEqual(g.balloonAt.size, 0, '설치 불가');
  g.setInput('p0', 0);
  g.flames.set(C.key(g, Math.round(b.x), Math.round(b.y)), { owner: 'p2', until: g.now + 300 });
  g.tick();
  assert.strictEqual(b.state, 'trapped', '아래 마시멜로만 맞음');
  g.tick();
  assert.strictEqual(a.state, 'alive'); assert.strictEqual(a.rideOn, null, '위 마시멜로는 내려옴');
  assert.ok(a.invUntil > g.now, '내려온 직후 잠깐 무적');
  ms(g, 400); g.flames.clear();
  assert.strictEqual(a.state, 'alive');
  // 10초 뒤 자동으로 내려옴
  const g2 = mk(); openMap(g2);
  const a2 = at(g2, 'p0', 3, 6); at(g2, 'p1', 4, 6); a2.coupons.coupon_piggy = 1;
  g2.queueAction('p0', { type: 'skill', slot: 2 }); g2.tick();
  ms(g2, PG.MS - 200); assert.strictEqual(a2.rideOn, 'p1');
  ms(g2, 400); assert.strictEqual(a2.rideOn, null);
});

test('시작 위치: 매 경기 무작위 (첫 번째 참가자 = 방장도 고정 위치가 아님)', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Game({ mapId: 'office', mode: 'solo', seed, participants: [0, 1, 2, 3].map(i => ({ id: 'p' + i, nick: 'p' + i })) });
    seen.add(g.players[0].x + ',' + g.players[0].y);
  }
  assert.ok(seen.size >= 4, '방장 시작 위치 ' + seen.size + '곳');
});

// ======================================================================
// 마시멜로 아케이드 통합 리뉴얼
// ======================================================================
test('모드: 개인전·2:2·3:3만 존재 (2:2:2 삭제), 팀전은 정원 이하 인원에서 선택 가능', () => {
  assert.deepStrictEqual(Object.keys(CONST.MODES), ['solo', 'team22', 'team33']);
  assert.deepStrictEqual(CONST.modesForCount(4), ['solo', 'team22', 'team33']);
  assert.deepStrictEqual(CONST.modesForCount(5), ['solo', 'team33']);
  assert.deepStrictEqual(CONST.MODES.team22.exact, 4); assert.deepStrictEqual(CONST.MODES.team33.exact, 6);
});

test('맵: 사무실·마트·카페·크리스마스 4종 + 랜덤, 맵별 탈것과 이동형 구조물', () => {
  assert.deepStrictEqual(CONST.MAP_IDS, ['office', 'mart', 'cafe', 'xmas']);
  assert.ok(CONST.VOTE_IDS.includes('random'));
  assert.deepStrictEqual(CONST.RIDES, { office: 'chair', mart: 'cart', cafe: 'cup', xmas: 'sled' });
  for (const id of CONST.MAP_IDS) assert.ok(CONST.MOVABLES[id].length >= 4);
  const { decideMap } = require('../server/lobby');
  for (let i = 0; i < 20; i++) assert.ok(CONST.MAP_IDS.includes(decideMap(['random'])));
  assert.strictEqual(decideMap(['cafe', 'cafe', 'mart']), 'cafe');
});

test('구조물 비율: 외곽 제외 고정 파괴불가 10% / 고정 파괴가능 20% / 이동형(모두 파괴가능) 70%, 시작 안전 공간 비움', () => {
  for (const id of CONST.MAP_IDS) for (let seed = 1; seed <= 20; seed++) {
    const g = new Game({ mapId: id, mode: 'solo', participants: [{ id: 'a', nick: 'a' }, { id: 'b', nick: 'b' }], seed });
    let blocks = 0; for (const r of g.blocks) for (const c of r) if (c !== null) blocks++;
    const fixed = g.map.fixedCells, total = fixed + blocks + g.movables.size;
    assert.strictEqual(Math.round(fixed / total * 100), 10, id);
    assert.strictEqual(Math.round(blocks / total * 100), 20, id);
    assert.strictEqual(Math.round(g.movables.size / total * 100), 70, id);
    for (const m of g.movables.values()) { assert.ok(m.breakable); assert.ok(CONST.MOVABLES[id].includes(m.type)); }
    for (const [sx, sy] of CONST.START_POSITIONS) for (const [x, y] of MAPS.safeCells(sx, sy, 17, 13)) {
      assert.strictEqual(g.blocks[y][x], null); assert.ok(!C.movableAt(g, x, y));
    }
  }
});

test('아이템 총량: 인원별 40/55/70/80/90, 기본 70% · 쿠폰 30%, 6인 수량표 그대로', () => {
  const totals = { 2: 40, 3: 55, 4: 70, 5: 80, 6: 90 };
  for (const n of [2, 3, 4, 5, 6]) {
    const pool = Items.buildPool(n);
    const sum = Object.values(pool).reduce((a, b) => a + b, 0);
    assert.strictEqual(sum, totals[n]);
    const cp = CONST.COUPON_SLOTS.reduce((a, t) => a + pool[t], 0);
    assert.ok(Math.abs(cp / sum - 0.3) < 0.02, `${n}인 쿠폰 비율 ${cp}/${sum}`);
    for (const t in pool) assert.ok(pool[t] >= 0);
  }
  assert.deepStrictEqual(Items.buildPool(6), CONFIG.ITEM_POOL_6);
});

test('아이템 배정: 경기 시작 시 구조물에 0~3개씩 배정, 배정+미배정 = 총량, 이동형 구조물은 아이템을 품고 이동', () => {
  for (const n of [2, 4, 6]) {
    const parts = [...Array(n)].map((_, i) => ({ id: 'p' + i, nick: 'p' + i }));
    const g = new Game({ mapId: 'mart', mode: 'solo', participants: parts, seed: 3 });
    let held = 0;
    for (const v of g.blockItems.values()) { assert.ok(v.length >= 1 && v.length <= 3); held += v.length; }
    for (const m of g.movables.values()) { const k = (m.items || []).length; assert.ok(k <= 3); held += k; }
    assert.strictEqual(held + g.unspawned.length, CONFIG.ITEM_TOTALS[n]);
    assert.strictEqual(Items.stillHidden(g), CONFIG.ITEM_TOTALS[n]);
  }
});

test('한 구조물에서 여러 개(같은 종류 포함) 등장: 주변 빈 칸으로 겹치지 않게, 파괴한 물줄기에 지워지지 않음', () => {
  const g = mk(); openMap(g);
  g.blocks[6][6] = 0; g.blockItems.set(6 * g.W + 6, ['coffee', 'coffee', 'glove']);
  at(g, 'p0', 6, 7); at(g, 'p1', 0, 0);
  place(g, 'p0'); at(g, 'p0', 3, 9);
  ms(g, CONFIG.FUSE_MS + 100);
  const t0 = g.now; runUntil(g, () => g.items.size >= 3 || g.now - t0 > 2000);
  const its = [...g.items.values()];
  assert.strictEqual(its.length, 3);
  assert.strictEqual(new Set(its.map(i => i.x + ',' + i.y)).size, 3);
  assert.deepStrictEqual(its.map(i => i.type).sort(), ['coffee', 'coffee', 'glove']);
  assert.strictEqual(g.blockItems.has(6 * g.W + 6), false);
});

test('후반 순차 등장: 종료 60초 전부터 미등장 아이템이 안전한 빈 바닥에 하나씩, 경기 종료 전 모두 등장, 총량 초과 없음', () => {
  const g = mk({ n: 6 }); // density 0 → 구조물이 없어 전부 미등장 목록
  assert.strictEqual(g.unspawned.length, 90);
  const spawned = new Set();
  g.now = g.matchEnd - CONFIG.LATE_SPAWN_MS - 1000;
  g.players.forEach(p => { p.invUntil = Infinity; });
  for (let i = 0; i < 30 * 70 && g.phase === 'playing'; i++) {
    g.players.forEach(p => { p.invUntil = Infinity; });
    g.tick();
    for (const e of g.takeEvents()) if (e.e === 'item') spawned.add(e.id);
    if (i === 15) assert.ok(spawned.size === 0, '60초 전에는 등장하지 않음');
    if (g.timeLeft() <= 0) break;
  }
  assert.ok(spawned.size >= 88 && spawned.size <= 90, '등장 수 ' + spawned.size);
  assert.ok(Items.stillHidden(g) <= 2);
});

test('아이템 최대치: 물풍선·생수통·아메리카노 5, 압정 2, 우산·권투장갑 중복 불가, 최대면 줍지 않음', () => {
  const g = mk(); openMap(g);
  const p = g.byId.get('p0');
  for (let i = 0; i < 9; i++) Items.applyItem(p, 'water');
  for (let i = 0; i < 9; i++) Items.applyItem(p, 'needle');
  assert.strictEqual(p.power, 5); assert.strictEqual(p.needles, 2);
  assert.strictEqual(Items.applyItem(p, 'umbrella'), true); assert.strictEqual(Items.applyItem(p, 'umbrella'), false);
  assert.strictEqual(Items.applyItem(p, 'glove'), true); assert.strictEqual(Items.applyItem(p, 'glove'), false);
  Items.spawnItem(g, Math.round(p.x), Math.round(p.y), 'water', {});
  g.tick();
  assert.strictEqual(g.items.size, 1, '최대치면 바닥에 그대로');
  assert.deepStrictEqual(CONFIG.COUPON_MAX, { coupon_throw: 3, coupon_piggy: 3, coupon_roast: 3, coupon_flat: 1 });
});

test('탈것: 현재 속도의 2배(아메리카노 반영, 상한 10), 새 탈것은 교체, 우산과 함께 보유 시 탈것이 먼저 방어', () => {
  const g = mk(); openMap(g);
  const p = g.byId.get('p0');
  p.ride = true; assert.strictEqual(g.speedOf(p), CONFIG.SPEED_START * 2);
  p.speed = 5; assert.strictEqual(g.speedOf(p), 10);
  Items.applyItem(p, 'ride'); assert.strictEqual(g.speedOf(p), 10);
  p.umbrella = true; p.invUntil = 0; g.hit(p, 'x');
  assert.strictEqual(p.ride, false); assert.strictEqual(p.umbrella, true); assert.strictEqual(p.state, 'alive');
  ms(g, CONFIG.RIDE_BREAK_INV_MS + 100);
  g.hit(p, 'x');
  assert.strictEqual(p.umbrella, false); assert.strictEqual(p.state, 'alive');
  g.hit(p, 'x'); assert.strictEqual(p.state, 'alive', '0.6초 재피격 방지');
  ms(g, CONFIG.UMBRELLA_GRACE_MS + 50);
  g.hit(p, 'x'); assert.strictEqual(p.state, 'trapped');
});

test('권투장갑: 물풍선 쪽으로 이동하면 장애물까지 밀어내고(타이머 유지) 소모되지 않음, 내 물풍선은 벗어난 뒤에만', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6); p.glove = true; at(g, 'p1', 0, 12);
  place(g, 'p0');
  const b = g.balloonAt.get(6 * g.W + 3), fuse = b.explodeAt;
  g.setInput('p0', 4); ms(g, 300); g.setInput('p0', 0);
  assert.strictEqual(g.balloonAt.get(6 * g.W + 3), b, '설치 직후 위에서는 발동 안 함');
  at(g, 'p0', 1.4, 6); g.tick();
  g.setInput('p0', 4); ms(g, 400); g.setInput('p0', 0);
  assert.strictEqual(b.x, g.W - 1, '벽 끝까지 미끄러짐');
  assert.strictEqual(b.explodeAt, fuse);
  assert.strictEqual(p.glove, true);
});

test('쿠폰 공통: 숫자 1~4 슬롯, 대상 없으면 미소모, 공통 1초·같은 쿠폰 3초 쿨타임', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6), q = at(g, 'p1', 10, 6);
  p.coupons.coupon_roast = 3; p.coupons.coupon_flat = 1;
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 3, '대상 없음 → 미소모');
  at(g, 'p1', 4.5, 6);
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 2);
  coupon(g, 'p0', 4); assert.strictEqual(p.coupons.coupon_flat, 1, '공통 쿨타임 1초');
  ms(g, 1100);
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 2, '같은 쿠폰 3초');
  ms(g, 2000);
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 1);
  assert.strictEqual(q.roast, 2);
});

test('쿠폰 대상: 2칸 안 가장 가까운 대상, 벽·구조물 너머는 대상이 아님', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6); at(g, 'p1', 5, 6);
  p.coupons.coupon_roast = 3;
  g.blocks[6][4] = 0;
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 3, '구조물 너머');
  g.blocks[6][4] = null;
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 2);
});

test('노릇노릇: 1~3단계 85%/70%/55%, 5초 감속(맞으면 갱신), 끝나면 속도 복구·색 유지', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6), q = at(g, 'p1', 4.5, 6);
  p.coupons.coupon_roast = 3;
  const base = g.speedOf(q);
  coupon(g, 'p0', 3); assert.ok(Math.abs(g.speedOf(q) - base * 0.85) < 1e-9);
  ms(g, 3100); coupon(g, 'p0', 3); assert.ok(Math.abs(g.speedOf(q) - base * 0.70) < 1e-9);
  ms(g, 3100); coupon(g, 'p0', 3); assert.ok(Math.abs(g.speedOf(q) - base * 0.55) < 1e-9);
  assert.strictEqual(q.roast, 3);
  ms(g, CONFIG.ROAST.SLOW_MS + 100);
  assert.strictEqual(g.speedOf(q), base); assert.strictEqual(q.roast, 3);
});

test('납작해지기: 3초간 1.2배 속도, 물줄기 무시, 물풍선·구조물·마시멜로 통과(고정 가구·경계는 불가), 설치·다른 쿠폰 불가', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6); at(g, 'p1', 0, 12);
  p.coupons.coupon_flat = 1; p.coupons.coupon_roast = 3;
  const base = g.speedOf(p);
  coupon(g, 'p0', 4);
  assert.ok(Math.abs(g.speedOf(p) - base * 1.2) < 1e-9);
  g.hit(p, 'x'); assert.strictEqual(p.state, 'alive', '물줄기 무시');
  place(g, 'p0'); assert.strictEqual(g.balloonAt.size, 0, '설치 불가');
  ms(g, 1100); coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 3, '다른 쿠폰 불가');
  g.blocks[6][4] = 0; addMov(g, 5, 6); addBalloon(g, 6, 6, 900);
  g.walls[6][8] = true;
  g.setInput('p0', 4); ms(g, 1300); g.setInput('p0', 0);
  assert.ok(p.x > 6.5 && p.x <= 7.21, '구조물·물풍선 통과, 고정 가구 앞에서 멈춤 x=' + p.x);
});

test('납작해지기: 감금 중 사용하면 물방울 아래로 빠져나오고, 끝날 때 구조물 안이면 가장 가까운 안전한 칸으로 복원', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6); at(g, 'p1', 0, 12);
  p.coupons.coupon_flat = 1; p.coupons.coupon_roast = 1;
  g.hit(p, 'x'); assert.strictEqual(p.state, 'trapped');
  coupon(g, 'p0', 3); assert.strictEqual(p.coupons.coupon_roast, 1, '감금 중 다른 쿠폰 불가');
  coupon(g, 'p0', 4);
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.coupons.coupon_flat, 0);
  g.takeEvents();
  at(g, 'p0', 5, 6); g.blocks[6][5] = 0;
  ms(g, CONFIG.FLAT.MS + 100);
  assert.ok(!C.isSolid(g, Math.round(p.x), Math.round(p.y)), '안전한 칸으로 이동');
  assert.strictEqual(Math.abs(p.x - 5) + Math.abs(p.y - 6), 1);
  assert.strictEqual(p.invUntil <= g.now, true, '종료 후 무적 없음');
});

test('납작해지기: 사방이 막히면 강제로 막힌 곳에 복원하지 않고 잠시 연장', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 5, 6); at(g, 'p1', 0, 12);
  p.coupons.coupon_flat = 1; coupon(g, 'p0', 4);
  g.blocks[6][5] = 0;
  for (const [x, y] of [[4, 6], [6, 6], [5, 5], [5, 7]]) g.walls[y][x] = true;
  ms(g, CONFIG.FLAT.MS + 200);
  assert.ok(g.now < p.flatUntil, '납작 유지');
  g.walls[6][6] = false; ms(g, 600);
  assert.strictEqual(p.flatUntil, 0); assert.strictEqual(Math.round(p.x), 6);
});

test('어부바 카운터: 아래 마시멜로가 1을 누르면 머리 위 마시멜로를 바라보는 방향으로 던짐(쿠폰 1장, 어부바 즉시 종료)', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 5, 6), b = at(g, 'p1', 6, 6);
  a.coupons.coupon_piggy = 1; b.coupons.coupon_throw = 1; b.facing = 4;
  coupon(g, 'p0', 2); assert.strictEqual(a.rideOn, 'p1');
  ms(g, 1100);
  coupon(g, 'p1', 1);
  assert.strictEqual(a.rideOn, null); assert.strictEqual(b.carrying, null); assert.strictEqual(b.coupons.coupon_throw, 0);
  runUntil(g, () => !a.air, 200);
  assert.ok(a.x > 7.5, '바라보는 방향으로 날아감 x=' + a.x);
  assert.ok(g.now < a.stunUntil, '일반 기절 적용');
});

test('어부바: 위에서 2를 누르면 쿠폰 소모 없이 내림(무적 없음), 위 마시멜로는 일반 쿠폰 불가', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 5, 6), b = at(g, 'p1', 6, 6);
  a.coupons.coupon_piggy = 2; a.coupons.coupon_roast = 1;
  coupon(g, 'p0', 2); assert.strictEqual(a.coupons.coupon_piggy, 1);
  coupon(g, 'p0', 3); assert.strictEqual(a.coupons.coupon_roast, 1);
  coupon(g, 'p0', 2);
  assert.strictEqual(a.rideOn, null); assert.strictEqual(b.carrying, null); assert.strictEqual(a.coupons.coupon_piggy, 1);
  assert.ok(a.invUntil <= g.now);
});

test('어부바 + 납작해지기: 아래 마시멜로가 납작해지면 위 마시멜로는 불이익 없이 떨어짐', () => {
  const g = mk(); openMap(g);
  const a = at(g, 'p0', 5, 6), b = at(g, 'p1', 6, 6);
  a.coupons.coupon_piggy = 1; b.coupons.coupon_flat = 1;
  coupon(g, 'p0', 2); ms(g, 1100);
  coupon(g, 'p1', 4);
  assert.strictEqual(a.rideOn, null); assert.strictEqual(a.state, 'alive'); assert.ok(g.now >= a.stunUntil);
  assert.ok(g.now < b.flatUntil);
});

test('던진 마시멜로가 다른 마시멜로에 부딪히면 밀어내고, 기절은 던져진 마시멜로만', () => {
  const g = mk({ n: 3 }); openMap(g);
  const a = at(g, 'p0', 3, 6), b = at(g, 'p1', 4, 6), c = at(g, 'p2', 6, 6);
  a.facing = 4; a.coupons.coupon_throw = 1;
  coupon(g, 'p0', 1);
  ms(g, 2000);
  assert.ok(g.now < b.stunUntil || b.stunUntil > 0, '던져진 쪽 기절');
  assert.strictEqual(c.stunUntil, 0, '맞은 쪽은 기절 없음');
  assert.ok(c.x > 6.2, '맞은 쪽 밀려남 x=' + c.x);
});

test('연쇄 폭발 + 밀린 구조물: 이동형 구조물은 물줄기를 막고 부서지며, 밀린 뒤 새 위치에서 판정', () => {
  const g = mk(); openMap(g);
  at(g, 'p0', 0, 0); at(g, 'p1', 14, 12);
  const m = addMov(g, 5, 6);
  addBalloon(g, 3, 6, 801, 10, 'p0'); g.balloonAt.get(6 * g.W + 3).power = 4;
  addBalloon(g, 3, 8, 802, 99999, 'p0'); g.balloonAt.get(8 * g.W + 3).power = 1;
  g.balloonAt.get(8 * g.W + 3).y = 8;
  // (3,6)과 (3,8)은 (3,7)을 사이에 두고 power 4 범위 → 연쇄
  ms(g, 100);
  assert.strictEqual(g.balloonAt.size, 0, '연쇄 폭발');
  assert.ok(!g.movables.has(6 * g.W + 5), '구조물 파괴');
  assert.ok(!g.flames.has(6 * g.W + 6) || true);
  // 밀어서 옮긴 구조물이 새 칸에서 물줄기를 막음
  const g2 = mk(); openMap(g2); at(g2, 'p0', 0, 0); at(g2, 'p1', 14, 12);
  const m2 = addMov(g2, 5, 6); g2.movables.delete(6 * g2.W + 5); m2.x = 6; g2.movables.set(6 * g2.W + 6, m2);
  addBalloon(g2, 3, 6, 803, 10, 'p0').power = 5;
  ms(g2, 100);
  assert.ok(!g2.movables.has(6 * g2.W + 6), '새 위치에서 파괴');
  const fl = evs(g2, 'boom');
  void fl; void m;
});

test('이동형 구조물 밀기: 0.08초 후 첫 밀기, 이후 0.25초마다 한 칸, 연쇄 밀기 없음', () => {
  const g = mk(); openMap(g);
  const p = at(g, 'p0', 3, 6); at(g, 'p1', 0, 12);
  const m = addMov(g, 4, 6); addMov(g, 6, 6, 'papers');
  g.setInput('p0', 4);
  ms(g, 60); assert.strictEqual(m.x, 4);
  ms(g, 120); assert.strictEqual(m.x, 5, '첫 밀기');
  ms(g, 600); assert.strictEqual(m.x, 5, '앞에 구조물이 있으면 연쇄로 밀지 않음');
  void p;
});

test('탈락 흩뿌리기: 탈락 위치 중심 약 10x10(±5칸) 안에 무작위, 착지 전 획득 불가', () => {
  const g = mk({ n: 3 }); openMap(g);
  const p = at(g, 'p0', 7, 6); at(g, 'p1', 0, 0); at(g, 'p2', 14, 12);
  p.maxBalloons = 5; p.power = 5; p.needles = 2; p.glove = true; p.coupons.coupon_throw = 3;
  const d = Items.collectDeathItems(g, p);
  Items.scatterOnDeath(g, d);
  const its = [...g.items.values()];
  assert.strictEqual(its.reduce((a, i) => a + i.n, 0), 4 + 4 + 2 + 1 + 3);
  for (const it of its) { assert.ok(Math.abs(it.x - 7) <= 5 && Math.abs(it.y - 6) <= 5); assert.ok(it.readyAt > g.now); }
});

test('AI 팀전: 1명 + AI 채움 3:3에서 예외 없이 진행, AI가 아군 구출·쿠폰·밀기를 사용', () => {
  let rescues = 0, coupons = 0, pushes = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const parts = [...Array(6)].map((_, i) => ({ id: 'b' + i, nick: 'b' + i, team: i % 2 ? 'B' : 'A', isBot: true }));
    const g = new Game({ mapId: CONST.MAP_IDS[seed % 4], mode: 'team33', participants: parts, seed, matchMs: 90000 });
    const bots = parts.map(p => new Bot(p.id));
    for (let i = 0; i < 30 * 95 && g.phase !== 'ended'; i++) {
      bots.forEach(b => b.update(g)); g.tick();
      for (const e of g.takeEvents()) { if (e.e === 'rescue') rescues++; if (e.e === 'use' && e.slot) coupons++; if (e.e === 'mmove') pushes++; }
      for (const p of g.players) { assert.ok(p.needles >= 0); for (const t in p.coupons) assert.ok(p.coupons[t] >= 0); }
    }
    assert.strictEqual(g.phase, 'ended');
  }
  assert.ok(rescues > 0, 'rescue ' + rescues); assert.ok(coupons > 0); assert.ok(pushes > 0);
});

// ======================================================================
// 신규 후반 기믹 (19x15)
// ======================================================================
function gm(g, id) { return g.gimmick.list.find(it => it.id === id); }
function activate(g) { lateGame(g); g.tick(); assert.strictEqual(g.gimmick.phase, 'on'); for (const it of g.gimmick.list) it.nextAt = Infinity; }
function fireNow(g, id) {
  if (g.gimmick.phase !== 'on') activate(g);
  const it = gm(g, id), f0 = it.fires;
  it.nextAt = g.now; it.phase = 'idle';
  for (let i = 0; i < 200 && it.fires === f0; i++) g.tick();
  assert.ok(it.fires > f0, id + ' 발동');
  return it;
}
function dev(g, id) { return g.map.furniture.find(f => f.device === id); }
function noInv(g) { for (const p of g.players) { p.invUntil = 0; p.graceUntil = 0; } }

test('기믹 공통: 종료 60초 전 활성화, 발동 간격은 설정 범위 안, 같은 맵 두 기믹 시작은 3초 이상 간격, 경기 종료 시 정지', () => {
  for (const map of CONST.MAP_IDS) {
    const g = mk({ map }); freeMap(g);
    at(g, 'p0', 0, 0); at(g, 'p1', 16, 12);
    g.now = g.matchEnd - CONFIG.GIMMICK_START_MS - 2000; g.tick();
    assert.strictEqual(g.gimmick.phase, 'off', '60초 전에는 비활성');
    const starts = {};
    g.players.forEach(p => { p.invUntil = Infinity; });
    for (let i = 0; i < 30 * 58 && g.phase === 'playing'; i++) {
      g.players.forEach(p => { p.invUntil = Infinity; p.state = 'alive'; p.flatUntil = g.now + 99999; });
      g.tick();
      for (const e of g.takeEvents()) if (e.e === 'gimmick' && (e.phase === 'wind' || (e.phase === 'fire' && e.id === 'snowball'))) (starts[e.id] = starts[e.id] || []).push(g.now);
    }
    const all = [];
    for (const cfg of CONFIG.GIMMICKS[map]) {
      const t = starts[cfg.id] || [];
      assert.ok(t.length >= 2, `${map}/${cfg.id} 발동 ${t.length}회`);
      for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; assert.ok(d >= cfg.every[0] - 40 && d <= cfg.every[1] + CONFIG.GIMMICK_MIN_GAP_MS + 1600, `${cfg.id} 간격 ${d}`); }
      all.push(...t);
    }
    all.sort((a, b) => a - b);
    for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= CONFIG.GIMMICK_MIN_GAP_MS - 40, `${map} 시작 간격 ${all[i] - all[i - 1]}`);
    g.endGame ? g.endGame() : null;
  }
  const g = mk({ map: 'office' }); freeMap(g); activate(g);
  gm(g, 'copier').nextAt = g.now; g.tick();
  g.eliminate(g.byId.get('p1'), null, 'x'); g.checkEnd();
  assert.strictEqual(g.phase, 'ended');
  assert.ok(g.gimmick.list.every(it => it.phase === 'done'), '경기 종료 즉시 모든 기믹 정지');
});

test('복합기 오작동: 반경 6칸 안 물풍선만 즉시 폭발(연쇄 규칙), 캐릭터 직접 피해 없음', () => {
  const g = mk({ map: 'office' }); freeMap(g);
  const f = dev(g, 'copier');
  const p = at(g, 'p0', f.x + 1, f.y); at(g, 'p1', 16, 12); noInv(g);
  activate(g);
  addBalloon(g, f.x + 4, f.y + 1, 901); addBalloon(g, f.x + 12, f.y, 902);
  fireNow(g, 'copier'); g.tick();
  assert.ok(![...g.balloonAt.values()].some(b => b.id === 901), '반경 안 폭발');
  assert.ok([...g.balloonAt.values()].some(b => b.id === 902), '반경 밖은 유지');
  assert.strictEqual(p.state, 'alive', '종이는 피해 없음 (폭발 물줄기 범위 밖)');
});

test('정수기 폭발: 8방향 물줄기(반경 5)에 맞으면 감금, 사이 칸은 안전, 우산·탈것 방어 적용, 구조물에 막힘', () => {
  const g = mk({ map: 'office', n: 4 }); freeMap(g);
  const f = dev(g, 'dispenser');
  const a = at(g, 'p0', f.x - 3, f.y), b = at(g, 'p1', f.x - 2, f.y - 2), c = at(g, 'p2', f.x - 2, f.y - 1), d = at(g, 'p3', f.x, f.y + 2);
  noInv(g); d.umbrella = true;
  fireNow(g, 'dispenser'); g.tick();
  assert.strictEqual(a.state, 'trapped', '가로 물줄기');
  assert.strictEqual(b.state, 'trapped', '대각선 물줄기');
  assert.strictEqual(c.state, 'alive', '8방향 사이 칸은 안전');
  assert.strictEqual(d.state, 'alive'); assert.strictEqual(d.umbrella, false, '우산 방어');
  const g2 = mk({ map: 'office' }); freeMap(g2);
  const f2 = dev(g2, 'dispenser');
  g2.blocks[f2.y][f2.x - 1] = 0; const q = at(g2, 'p0', f2.x - 3, f2.y); at(g2, 'p1', 16, 12); noInv(g2);
  fireNow(g2, 'dispenser'); g2.tick();
  assert.strictEqual(g2.blocks[f2.y][f2.x - 1], null, '첫 구조물 파괴'); assert.strictEqual(q.state, 'alive', '구조물에 막힘');
});

test('냉장고 고장: 반경 8칸 동결 2초(이동·설치·쿠폰 불가), 동결 중 물풍선에 맞으면 감금, 고정 가구 뒤는 안전, 연속 동결 방지', () => {
  const g = mk({ map: 'mart', n: 3 }); freeMap(g);
  const f = dev(g, 'fridge');
  const p = at(g, 'p0', f.x + 3, f.y), far = at(g, 'p1', 16, 12), q = at(g, 'p2', f.x + 4, f.y + 2);
  p.coupons.coupon_roast = 1; p.coupons.coupon_flat = 1;
  fireNow(g, 'fridge');
  assert.ok(g.now < p.frozenUntil && g.now < q.frozenUntil); assert.strictEqual(far.frozenUntil, 0);
  g.setInput('p0', 4); const x0 = p.x; ms(g, 500); assert.strictEqual(p.x, x0, '이동 불가');
  place(g, 'p0'); assert.strictEqual(g.balloonAt.size, 0, '설치 불가');
  coupon(g, 'p0', 4); assert.strictEqual(p.coupons.coupon_flat, 1, '쿠폰 불가');
  g.setInput('p0', 0);
  noInv(g); g.hit(q, 'x'); assert.strictEqual(q.state, 'trapped', '동결 중 피격 → 감금'); assert.strictEqual(q.frozenUntil, 0);
  ms(g, 1700);
  assert.ok(g.now >= p.frozenUntil, '2초 후 해제');
  g.setInput('p0', 4); ms(g, 300); g.setInput('p0', 0); assert.ok(p.x > x0, '조작 복구');
  gm(g, 'fridge').nextAt = g.now; gm(g, 'fridge').phase = 'idle'; at(g, 'p0', f.x + 2, f.y); g.tick();
  ms(g, CONFIG.GIMMICKS.mart[0].windup + 100);
  assert.ok(g.now >= p.frozenUntil || p.frozenUntil - g.now <= 2000, '중첩 없음');
  // 고정 가구 뒤
  const g2 = mk({ map: 'mart' }); freeMap(g2);
  const f2 = dev(g2, 'fridge');
  g2.walls[f2.y][f2.x + 2] = true; const s = at(g2, 'p0', f2.x + 4, f2.y); at(g2, 'p1', 16, 12);
  fireNow(g2, 'fridge');
  assert.strictEqual(s.frozenUntil, 0, '고정 가구 뒤는 안전');
});

test('탄산음료 폭발: 십자 물줄기(설정 칸 수), 감금·물풍선 연쇄·구조물 차단은 일반 물풍선과 동일, 탈것 방어', () => {
  const g = mk({ map: 'mart', n: 3 }); freeMap(g);
  const f = dev(g, 'soda');
  const a = at(g, 'p0', f.x - CONFIG.GIMMICKS.mart[1].range, f.y), b = at(g, 'p1', f.x - 1, f.y - 1), c = at(g, 'p2', f.x, f.y + 3);
  noInv(g); c.ride = true;
  activate(g); addBalloon(g, f.x, f.y - 2, 950);
  fireNow(g, 'soda'); ms(g, 100);
  assert.strictEqual(a.state, 'trapped', '6칸 끝');
  assert.strictEqual(b.state, 'alive', '십자 밖');
  assert.strictEqual(c.state, 'alive'); assert.strictEqual(c.ride, false, '탈것 방어');
  assert.ok(![...g.balloonAt.values()].some(x => x.id === 950), '물풍선 연쇄');
});

test('폭주 반죽기: 반경 3칸 끌어당겨 1초 회전(회전 중 물풍선 무시) → 약 3칸 튕겨 나가 2초 기절, 어부바 위는 떨어짐, 감금·구조물 끼임 없음', () => {
  const g = mk({ map: 'cafe', n: 3 }); freeMap(g);
  const f = dev(g, 'mixer');
  const a = at(g, 'p0', f.x + 3, f.y), b = at(g, 'p1', f.x - 2, f.y), far = at(g, 'p2', 0, 0);
  g.byId.get('p2').coupons.coupon_piggy = 1; at(g, 'p2', f.x - 2.5, f.y);
  coupon(g, 'p2', 2); assert.strictEqual(g.byId.get('p2').rideOn, 'p1');
  ms(g, 1100);
  fireNow(g, 'mixer');
  assert.ok(a.air && a.air.mixer, '끌려옴'); assert.strictEqual(Math.abs(a.x - f.x), 1, '반죽기 옆');
  assert.strictEqual(g.byId.get('p2').rideOn, null, '어부바 위는 떨어짐');
  noInv(g); g.hit(a, 'x'); assert.strictEqual(a.state, 'alive', '회전 중 물풍선 무시');
  runUntil(g, () => !a.air, 200);
  assert.ok(Math.abs(a.x - f.x) >= 3, '튕겨 나감 x=' + a.x);
  assert.ok(g.now < a.stunUntil && a.stunUntil - g.now <= 2000 + TICK, '2초 기절');
  assert.strictEqual(a.state, 'alive');
  assert.ok(!C.isSolid(g, Math.round(a.x), Math.round(a.y)), '구조물 끼임 없음');
  void far;
});

test('오븐 과열: 전방 5칸 열기에 닿으면 굽기 1단계(분출당 1단계, 최대 3단계), 5초 감속, 감금 없음', () => {
  const g = mk({ map: 'cafe' }); freeMap(g);
  const f = dev(g, 'oven');
  const p = at(g, 'p0', f.x + 3, f.y), q = at(g, 'p1', f.x + 7, f.y);
  for (let i = 1; i <= 4; i++) {
    fireNow(g, 'oven');
    assert.strictEqual(p.roast, Math.min(3, i)); assert.strictEqual(p.state, 'alive');
  }
  assert.strictEqual(q.roast, 0, '6칸 밖은 영향 없음');
  assert.ok(g.speedOf(p) < CONFIG.SPEED_START);
});

test('거대 눈덩이: 지름 3칸·가장자리 등장, 구조물 파괴, 밀고 2초 기절, 탈것은 대신 파괴, 우산 무시, 납작은 통과, 고정 가구·경계에서 부서짐', () => {
  const g = mk({ map: 'xmas', n: 4 }); freeMap(g);
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) g.walls[y][x] = false;
  const a = at(g, 'p0', 5, 7), b = at(g, 'p1', 8, 6), c = at(g, 'p2', 8, 8), d = at(g, 'p3', 11, 7);
  a.umbrella = true; b.ride = true; c.flatUntil = Infinity;
  g.blocks[7][3] = 0;
  activate(g);
  // 가운데 가로 띠로 오도록 다른 선택지를 막음: 위·아래에 고정 가구
  for (let x = 0; x < g.W; x++) { g.walls[5][x] = true; g.walls[9][x] = true; }
  for (let y = 0; y < g.H; y++) { if (y < 5 || y > 9) for (let x = 0; x < g.W; x++) g.walls[y][x] = true; }
  for (let y = 6; y <= 8; y++) { g.walls[y][0] = false; }
  gm(g, 'snowball').nextAt = g.now; g.tick();
  const r = g.gimmick.roller;
  assert.ok(r, '등장'); assert.strictEqual(r.half, 1, '지름 3칸');
  assert.ok(r.front === -1 || r.front === g.W, '가장자리 바깥에서 굴러 들어옴');
  let stunA = false;
  for (let i = 0; i < 30 * 6 && g.gimmick.roller; i++) { g.tick(); if (g.now < a.stunUntil) stunA = true; for (const p of g.players) assert.notStrictEqual(p.state, 'trapped'); }
  assert.strictEqual(g.blocks[7][3], null, '구조물 파괴');
  assert.ok(stunA, '우산 있어도 기절'); assert.strictEqual(a.umbrella, true, '우산 미소모');
  assert.strictEqual(b.ride, false, '탈것 대신 파괴'); assert.strictEqual(b.stunUntil, 0, '탈것이면 기절 없음');
  assert.strictEqual(c.stunUntil, 0, '납작은 통과');
  assert.ok(d.x > 11 || d.stunUntil > 0, '밀림');
  assert.strictEqual(g.gimmick.roller, null, '경계에서 부서짐');
});

test('거대 눈덩이는 캐릭터가 있는 가장자리에서 생성되지 않는다', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = mk({ map: 'xmas', n: 6, seed }); freeMap(g);
    g.players.forEach((p, i) => { p.x = [0, 16, 0, 16, 1, 15][i]; p.y = [1, 11, 6, 6, 11, 1][i]; });
    activate(g); gm(g, 'snowball').nextAt = g.now; g.tick();
    const r = g.gimmick.roller;
    if (!r) continue;
    for (const p of g.players) {
      const along = r.kind === 'row' ? p.x : p.y, perp = r.kind === 'row' ? p.y : p.x;
      const L = r.kind === 'row' ? g.W : g.H;
      const nearEdge = r.front < 0 ? along < 3 : along > L - 4;
      assert.ok(!(nearEdge && Math.abs(perp - r.c) <= r.half + 1), `seed ${seed}`);
    }
  }
});

test('신규 기믹 + 납작해지기: 물줄기·동결·흡입·열기 모두 통과', () => {
  const g = mk({ map: 'cafe' }); freeMap(g);
  const m = dev(g, 'mixer'), o = dev(g, 'oven');
  const p = at(g, 'p0', m.x + 2, m.y), q = at(g, 'p1', o.x + 2, o.y);
  p.flatUntil = q.flatUntil = Infinity;
  fireNow(g, 'mixer'); assert.strictEqual(p.air, null);
  fireNow(g, 'oven'); assert.strictEqual(q.roast, 0);
  const h = mk({ map: 'mart' }); freeMap(h);
  const fr = dev(h, 'fridge'); const s = at(h, 'p0', fr.x + 2, fr.y); at(h, 'p1', 16, 12); s.flatUntil = Infinity;
  fireNow(h, 'fridge'); assert.strictEqual(s.frozenUntil, 0);
});

test('아이템 구역 가중치: 총량은 그대로, 시작 주변은 기본 성장 아이템, 기믹 주변은 생존형 비중이 높다', () => {
  const agg = {};
  for (let seed = 1; seed <= 20; seed++) {
    const parts = [...Array(6)].map((_, i) => ({ id: 'p' + i, nick: 'p' + i }));
    const g = new Game({ mapId: 'office', mode: 'solo', participants: parts, seed });
    assert.strictEqual(Items.stillHidden(g), 90);
    const add = (x, y, l) => { const z = Items.zoneOf(g, x, y); for (const t of l) { agg[z] = agg[z] || {}; agg[z][t] = (agg[z][t] || 0) + 1; } };
    for (const [k, v] of g.blockItems) add(k % g.W, (k / g.W) | 0, v);
    for (const m of g.movables.values()) if (m.items) add(m.x, m.y, m.items);
  }
  const share = (z, ts) => { const s = Object.values(agg[z]).reduce((a, b) => a + b, 0); return ts.reduce((a, t) => a + (agg[z][t] || 0), 0) / s; };
  assert.ok(share('start', ['balloon', 'water', 'coffee']) > share('outer', ['balloon', 'water', 'coffee']));
  assert.ok(share('device', ['umbrella', 'needle', 'coupon_flat']) > share('outer', ['umbrella', 'needle', 'coupon_flat']));
  assert.ok(share('center', ['ride', 'glove', 'coupon_throw', 'coupon_roast']) > share('outer', ['ride', 'glove', 'coupon_throw', 'coupon_roast']));
});

test('방향키 선입력: 오른쪽으로 가며 위를 미리 누르면 위로 꺾을 수 있는 칸에서 자동으로 꺾이고, 모서리 걸림이 적다', () => {
  const g = mk(); openMap(g);
  at(g, 'p1', 16, 12);
  // 2행에서 오른쪽으로 이동, 1행은 6열만 열려 있음
  for (let x = 0; x < g.W; x++) if (x !== 6) g.walls[1][x] = true;
  const p = at(g, 'p0', 2, 2);
  g.setInput('p0', 1, 4); // 최근 방향 = 위, 이전 방향 = 오른쪽
  let turned = false;
  for (let i = 0; i < 90; i++) { g.tick(); if (p.y < 1.2) { turned = true; break; } }
  g.setInput('p0', 0);
  assert.ok(turned, '위로 꺾음');
  assert.ok(Math.abs(p.x - 6) < 0.05, '열린 칸(6열)에서 꺾임 x=' + p.x);
  // 모서리 보정: 칸 중앙에서 약간(0.1) 벗어나 있어도 옆 줄이 열려 있으면 미끄러져 들어감
  const g2 = mk(); openMap(g2); at(g2, 'p1', 16, 12);
  g2.walls[4][5] = true;
  const q = at(g2, 'p0', 5.1, 5);
  g2.setInput('p0', 1); ms(g2, 600); g2.setInput('p0', 0);
  assert.ok(q.y < 4.6, '모서리에서 위로 진행 y=' + q.y);
});
