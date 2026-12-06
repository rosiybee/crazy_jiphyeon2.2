'use strict';
// 격자 충돌/점유 판정 도우미
const CONFIG = require('../shared/config');
const MOVE = require('../shared/movement');

const HALF = CONFIG.HITBOX / 2;

function inBounds(g, x, y) {
  return x >= 0 && y >= 0 && x < g.W && y < g.H;
}

function key(g, x, y) { return y * g.W + x; }

// 이동형 구조물 (서버 확정 격자 위치)
function movableAt(g, x, y) { return g.movables ? g.movables.get(y * g.W + x) || null : null; }

// 고정 장애물 / 파괴형 장애물 / 이동형 구조물 = 이동·설치·물풍선 이동 불가
function isSolid(g, x, y) {
  return !inBounds(g, x, y) || g.walls[y][x] || g.blocks[y][x] !== null || !!movableAt(g, x, y);
}

// 이동 불가·파괴 불가 구조물과 외곽 경계 (납작해지기로도 통과 불가)
function isWall(g, x, y) { return !inBounds(g, x, y) || g.walls[y][x]; }

// 캐릭터 이동 판정용 (납작해진 마시멜로는 고정 벽·경계만 막힘)
function blockedFor(g, p) {
  if (p && g.now < (p.flatUntil || 0)) return function (x, y) { return isWall(g, x, y); };
  return function (x, y) {
    if (isSolid(g, x, y)) return true;
    const b = g.balloonAt.get(key(g, x, y));
    if (b && !b.passers.has(p.id)) return true;
    return false;
  };
}

// 칸 중심 기준으로 살아있는(감금 포함) 캐릭터가 있는지
function playerOnCell(g, x, y) {
  for (const p of g.players) {
    if (p.state === 'dead') continue;
    if (Math.round(p.x) === x && Math.round(p.y) === y) return true;
  }
  return false;
}

// 물풍선이 이동해 들어갈 수 있는 칸 (밀기/걷어차기/던지기)
function balloonCanEnter(g, x, y) {
  if (isSolid(g, x, y)) return false;
  if (g.balloonAt.has(key(g, x, y))) return false;
  if (playerOnCell(g, x, y)) return false;
  return true;
}

function overlappingPlayers(g, x, y) {
  const s = new Set();
  for (const p of g.players) {
    if (p.state === 'dead') continue;
    if (MOVE.overlapsCell(p.x, p.y, HALF, x, y)) s.add(p.id);
  }
  return s;
}

// 두 위치 사이에 벽·구조물이 없는지 (쿠폰 대상 지정: 관통 불가). 양 끝 칸은 제외
function losClear(g, ax, ay, bx, by) {
  const sa = Math.round(ax) + ',' + Math.round(ay), sb = Math.round(bx) + ',' + Math.round(by);
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2));
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n);
    const s = x + ',' + y;
    if (s === sa || s === sb) continue;
    if (isSolid(g, x, y)) return false;
  }
  return true;
}

module.exports = { isWall, losClear, HALF, inBounds, key, isSolid, movableAt, blockedFor, playerOnCell, balloonCanEnter, overlappingPlayers };
