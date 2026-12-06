'use strict';
// 물풍선 설치, 폭발, 연쇄 폭발 처리
const CONFIG = require('../shared/config');
const C = require('./collision');

const DIRS4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function placeBalloon(g, p) {
  if (p.state !== 'alive' || g.phase !== 'playing') return false;
  if (p.air || p.rideOn || g.now < p.stunUntil || g.now < p.flatUntil || g.now < (p.frozenUntil || 0)) return false; // 던져지는 중·기절·업힘·납작·동결 중에는 설치 불가
  const x = Math.round(p.x), y = Math.round(p.y);
  if (C.isSolid(g, x, y)) return false;
  const k = C.key(g, x, y);
  if (g.balloonAt.has(k)) return false;
  let count = 0;
  for (const b of g.balloonAt.values()) if (b.owner === p.id) count++;
  if (count >= p.maxBalloons) return false;
  const b = {
    id: ++g.seq,
    x, y,
    owner: p.id,
    power: p.power, // 설치 당시 능력치 기준
    explodeAt: g.now + CONFIG.FUSE_MS,
    passers: C.overlappingPlayers(g, x, y)
  };
  g.balloonAt.set(k, b);
  g.emit({ e: 'place', id: b.id, x, y, owner: p.id });
  return true;
}

// 물풍선 이동 (권투장갑·기믹). 폭발 예정 시간은 유지한다.
function moveBalloon(g, b, nx, ny) {
  g.balloonAt.delete(C.key(g, b.x, b.y));
  b.x = nx; b.y = ny;
  b.passers = C.overlappingPlayers(g, nx, ny);
  g.balloonAt.set(C.key(g, nx, ny), b);
}

/*
 * 폭발 처리: 같은 틱의 모든 폭발은 틱 시작 시점의 장애물 상태를 기준으로 계산한다.
 * 장애물 제거는 큐 처리가 모두 끝난 뒤 일괄 적용하므로 처리 순서와 무관하게 결과가 같다.
 */
function processExplosions(g) {
  const queue = [];
  for (const b of g.balloonAt.values()) {
    if (b.explodeAt <= g.now || g.flames.has(C.key(g, b.x, b.y))) queue.push(b);
  }
  if (!queue.length) return;
  queue.sort((a, b) => a.id - b.id);
  const exploded = new Set();
  const breakBlocks = new Map();
  const breakMovables = new Map();
  const until = g.now + CONFIG.FLAME_MS;

  while (queue.length) {
    const b = queue.shift();
    if (exploded.has(b.id)) continue;
    exploded.add(b.id);
    const cells = [[b.x, b.y]];
    for (const [dx, dy] of DIRS4) {
      for (let i = 1; i <= b.power; i++) {
        const x = b.x + dx * i, y = b.y + dy * i;
        if (!C.inBounds(g, x, y) || g.walls[y][x]) break;
        const mv = C.movableAt(g, x, y);
        if (mv) { // 이동형 구조물: 물줄기 차단 + 파괴 (배정된 아이템 등장)
          breakMovables.set(mv.id, mv); cells.push([x, y]);
          break;
        }
        const k = C.key(g, x, y);
        if (g.blocks[y][x] !== null) {
          breakBlocks.set(k, [x, y]);
          cells.push([x, y]);
          break;
        }
        cells.push([x, y]);
        const other = g.balloonAt.get(k);
        if (other && !exploded.has(other.id)) {
          queue.push(other); // 연쇄 폭발
          break;
        }
      }
    }
    g.balloonAt.delete(C.key(g, b.x, b.y));
    for (const [x, y] of cells) {
      const k = C.key(g, x, y);
      const f = g.flames.get(k);
      if (!f || f.until <= until) g.flames.set(k, { until, owner: b.owner });
      // 기존 필드 아이템 파괴
      const it = g.items.get(k);
      if (it) { g.items.delete(k); g.emit({ e: 'itemGone', id: it.id, x, y }); }
    }
    g.emit({ e: 'boom', id: b.id, owner: b.owner, x: b.x, y: b.y, cells, ms: CONFIG.FLAME_MS });
  }

  breakMovablesNow(g, breakMovables.values());
  for (const [k, [x, y]] of breakBlocks) {
    const type = g.blocks[y][x];
    g.blocks[y][x] = null;
    g.emit({ e: 'block', x, y, type });
    g.structureBroken(x, y, g.blockItems.get(k));
    g.blockItems.delete(k);
  }
}

function breakMovablesNow(g, list) {
  for (const m of list) {
    const k = C.key(g, m.x, m.y);
    if (g.movables.get(k) !== m) continue;
    g.movables.delete(k);
    g.emit({ e: 'mbreak', id: m.id, x: m.x, y: m.y, type: m.type });
    g.structureBroken(m.x, m.y, m.items);
  }
}

function updateFlames(g) {
  for (const [k, f] of g.flames) if (f.until <= g.now) g.flames.delete(k);
}

module.exports = { placeBalloon, moveBalloon, processExplosions, updateFlames, DIRS4 };
