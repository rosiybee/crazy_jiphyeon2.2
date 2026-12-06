'use strict';
/*
 * 아이템 생성, 획득, 사용 처리 (모두 서버 판정)
 * 기본 7종: 물풍선·생수통·아메리카노(즉시 적용) / 압정(감금 중 Shift) / 우산(물줄기 1회 자동 방어)
 *          / 권투장갑(물풍선 쪽으로 이동하면 자동으로 밀어냄, 경기 끝까지) / 맵별 탈것(자동 탑승)
 * 쿠폰 4종: 숫자 1~4 슬롯 고정 (1 냅다 던지기 · 2 어부바 · 3 노릇노릇 · 4 납작해지기)
 *
 * 등장 방식: 한 판의 신규 아이템 총량(참가 인원별)을 미리 정해 파괴 가능한 구조물에 무작위 배정한다.
 * 구조물이 부서지면 배정된 0~3개가 주변으로 튀어나오고, 종료 60초 전부터 아직 나오지 않은 아이템을 빈 바닥에 순차 생성한다.
 * 탈락자가 떨어뜨리는 아이템은 재분배이므로 신규 총량과 별개다.
 */
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const C = require('./collision');
const { moveBalloon } = require('./balloon');
const Physics = require('./physics');

const COUPONS = CONST.COUPON_SLOTS;

// ---------- 한 판의 아이템 목록 ----------
// 6인 기준 수량을 인원별 총량에 비례 환산 (기본·쿠폰 그룹별 최대 나머지 방식: 합계가 정확히 총량이 되도록 보정)
function buildPool(n) {
  const total = CONFIG.ITEM_TOTALS[Math.max(2, Math.min(6, n))];
  const base = CONFIG.ITEM_POOL_6, out = {};
  const coupons = Object.keys(base).filter(t => CONST.COUPON_SLOTS.includes(t)), basics = Object.keys(base).filter(t => !coupons.includes(t));
  const sumOf = ks => ks.reduce((a, t) => a + base[t], 0);
  const all = sumOf(basics) + sumOf(coupons);
  const basicTotal = Math.round(total * sumOf(basics) / all); // 기본:쿠폰 = 70:30 유지
  // 그룹 안에서 비례 배분 + 최대 나머지 보정 (합계가 정확히 그룹 총량)
  const split = (ks, tot) => {
    const sum = sumOf(ks);
    const rows = ks.map(t => { const v = base[t] * tot / sum; return { t, n: Math.floor(v), r: v - Math.floor(v) }; });
    let left = tot - rows.reduce((a, r) => a + r.n, 0);
    rows.slice().sort((a, b) => b.r - a.r).forEach(r => { if (left > 0) { r.n++; left--; } });
    rows.forEach(r => { out[r.t] = r.n; });
  };
  split(basics, basicTotal); split(coupons, total - basicTotal);
  return out;
}
function poolList(counts, rng) {
  const list = [];
  for (const t in counts) for (let i = 0; i < counts[t]; i++) list.push(t);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
function dropCount(rng) {
  const w = CONFIG.DROP_COUNT_WEIGHTS, tot = w.reduce((a, b) => a + b, 0);
  let r = rng() * tot;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; }
  return 0;
}
/*
 * 파괴 가능한 구조물(고정 + 이동형)에 무작위 배정. 종류별 전체 수량은 고정이고, 구역별로 등장 '가중치'만 다르다.
 *  시작 위치 주변: 기본 성장 아이템(물풍선·생수통·아메리카노) ×3
 *  중앙 경쟁 구역: 탈것·권투장갑·냅다 던지기·노릇노릇 ×3
 *  기믹 장치 주변: 우산·압정·납작해지기 ×3
 *  외곽: 모두 같은 가중치
 * 특정 구역에서만 나오도록 제한하지는 않는다. 남은 아이템은 미등장 목록(후반 순차 생성)으로 관리.
 */
const ZONE_BOOST = {
  start: ['balloon', 'water', 'coffee'],
  center: ['ride', 'glove', 'coupon_throw', 'coupon_roast'],
  device: ['umbrella', 'needle', 'coupon_flat']
};
function zoneOf(g, x, y) {
  for (const f of g.map.furniture) {
    if (!f.device) continue;
    const dx = Math.max(f.x - x, 0, x - (f.x + f.w - 1)), dy = Math.max(f.y - y, 0, y - (f.y + f.h - 1));
    if (dx + dy <= 2) return 'device';
  }
  for (const [sx, sy] of CONST.START_POSITIONS) if (Math.abs(sx - x) + Math.abs(sy - y) <= 3) return 'start';
  const cx = (g.W - 1) / 2, cy = (g.H - 1) / 2;
  if (Math.abs(x - cx) <= 4 && Math.abs(y - cy) <= 3) return 'center';
  return 'outer';
}
function assignItems(g) {
  const counts = buildPool(g.players.length);
  let left = Object.values(counts).reduce((a, b) => a + b, 0);
  g.itemPoolTotal = left;
  g.blockItems = new Map();
  const holders = [];
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) if (g.blocks[y][x] !== null) holders.push({ kind: 'block', k: C.key(g, x, y), x, y });
  for (const m of g.movables.values()) holders.push({ kind: 'mov', m, x: m.x, y: m.y });
  for (let i = holders.length - 1; i > 0; i--) { const j = Math.floor(g.rng() * (i + 1)); [holders[i], holders[j]] = [holders[j], holders[i]]; }
  const draw = (zone) => {
    const boost = ZONE_BOOST[zone] || [];
    let tot = 0;
    for (const t in counts) tot += counts[t] * (boost.includes(t) ? 3 : 1);
    let r = g.rng() * tot;
    for (const t in counts) { r -= counts[t] * (boost.includes(t) ? 3 : 1); if (r < 0 && counts[t] > 0) { counts[t]--; left--; return t; } }
    for (const t in counts) if (counts[t] > 0) { counts[t]--; left--; return t; }
    return null;
  };
  for (const h of holders) {
    if (!left) break;
    const n = Math.min(dropCount(g.rng), left);
    if (!n) continue;
    const zone = zoneOf(g, h.x, h.y), items = [];
    for (let i = 0; i < n; i++) items.push(draw(zone));
    if (h.kind === 'block') g.blockItems.set(h.k, items); else h.m.items = items;
  }
  g.unspawned = poolList(counts, g.rng); // 구조물이 부족해 배정하지 못한 아이템
  g.lateNext = 0;
}
function stillHidden(g) {
  let n = g.unspawned.length;
  for (const v of g.blockItems.values()) n += v.length;
  for (const m of g.movables.values()) n += (m.items || []).length;
  for (const p of g.pendingItems) n += p.list.length;
  return n;
}

function spawnItem(g, x, y, type, extra) {
  const k = C.key(g, x, y);
  if (g.items.has(k)) return null;
  extra = extra || {};
  const it = { id: ++g.seq, x, y, type, n: extra.n || 1, readyAt: extra.readyAt || 0, expireAt: g.now + CONFIG.ITEM_FIELD_MS };
  g.items.set(k, it);
  const ev = { e: 'item', id: it.id, x, y, type };
  if (it.n > 1) ev.n = it.n;
  if (extra.from) { ev.from = extra.from; ev.ms = Math.max(0, it.readyAt - g.now); }
  g.emit(ev);
  return it;
}
// 아이템이 놓일 수 있는 빈 칸
function freeFloor(g, x, y) {
  if (C.isSolid(g, x, y)) return false;
  const k = C.key(g, x, y);
  return !g.items.has(k) && !g.balloonAt.has(k) && !g.flames.has(k);
}
// 구조물 파괴: 배정된 아이템을 그 칸과 주변 빈 칸으로 통통 튀어나오게 (겹치지 않게 한 칸에 하나)
function dropFrom(g, x, y, list) {
  const cells = [[x, y]], seen = new Set([x + ',' + y]);
  for (let i = 0; i < cells.length && cells.length < 40; i++) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cells[i][0] + dx, ny = cells[i][1] + dy, s = nx + ',' + ny;
      if (seen.has(s) || !C.inBounds(g, nx, ny) || C.isSolid(g, nx, ny)) continue;
      seen.add(s); cells.push([nx, ny]);
    }
  }
  let ci = 0;
  for (const type of list) {
    while (ci < cells.length && !freeFloor(g, cells[ci][0], cells[ci][1])) ci++;
    if (ci >= cells.length) { g.unspawned.push(type); continue; } // 놓을 곳이 없으면 후반 생성 목록으로
    const [cx, cy] = cells[ci++];
    const hop = cx !== x || cy !== y;
    spawnItem(g, cx, cy, type, hop ? { from: [x, y], readyAt: g.now + 380 } : {});
  }
}
// 물줄기가 사라진 뒤 대기 중인 아이템 등장 (구조물을 파괴한 물줄기에 바로 지워지지 않도록 보호)
function updatePendingItems(g) {
  if (!g.pendingItems.length) return;
  const rest = [];
  for (const p of g.pendingItems) {
    if (g.flames.has(p.k)) { rest.push(p); continue; }
    dropFrom(g, p.x, p.y, p.list);
  }
  g.pendingItems = rest;
}
// 구조물이 부서질 때 호출: 배정된 아이템을 대기열에 올림
function onStructureBroken(g, x, y, list) {
  if (list && list.length) g.pendingItems.push({ x, y, k: C.key(g, x, y), list: list.slice() });
}

// 종료 60초 전부터 아직 나오지 않은 아이템을 안전한 빈 바닥에 순차 생성 (경기 종료 전에 모두 나오도록 간격 조정)
function updateLateSpawn(g) {
  if (g.phase !== 'playing' || g.timeLeft() > CONFIG.LATE_SPAWN_MS || g.now < g.lateNext) return;
  let type = g.unspawned.shift();
  if (!type) { // 구조물 안에 남은 아이템을 하나씩 꺼냄
    for (const [k, v] of g.blockItems) if (v.length) { type = v.shift(); if (!v.length) g.blockItems.delete(k); break; }
    if (!type) for (const m of g.movables.values()) if (m.items && m.items.length) { type = m.items.shift(); break; }
  }
  if (!type) { g.lateNext = g.now + 1000; return; }
  const cells = [];
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
    if (!freeFloor(g, x, y)) continue;
    if (g.players.some(p => p.state !== 'dead' && Math.round(p.x) === x && Math.round(p.y) === y)) continue;
    cells.push([x, y]);
  }
  if (!cells.length) { g.unspawned.unshift(type); g.lateNext = g.now + 500; return; }
  const [x, y] = cells[Math.floor(g.rng() * cells.length)];
  spawnItem(g, x, y, type, {});
  const left = stillHidden(g);
  g.lateNext = g.now + (left ? Math.max(250, Math.min(3000, (g.timeLeft() - 4000) / left)) : 1000);
}

function updateItemExpiry(g) {
  for (const [k, it] of g.items) {
    if (it.expireAt <= g.now) { g.items.delete(k); g.emit({ e: 'itemGone', id: it.id, x: it.x, y: it.y }); }
  }
}

function tryPickup(g, p) {
  if (p.rideOn) return false; // 머리 위에 있는 동안은 줍지 않음
  const x = Math.round(p.x), y = Math.round(p.y);
  const k = C.key(g, x, y);
  const it = g.items.get(k);
  if (!it || g.now < it.readyAt) return false;
  let used = 0;
  while (used < it.n && applyItem(p, it.type)) used++;
  if (!used) return false;
  it.n -= used;
  if (it.n <= 0) g.items.delete(k);
  else g.emit({ e: 'itemN', id: it.id, n: it.n });
  g.emit({ e: 'pickup', id: it.id, pid: p.id, type: it.type, ride: it.type === 'ride' ? g.rideType : undefined, x, y, left: it.n > 0 ? it.n : undefined });
  return true;
}

// 아이템 1개 효과 적용. 최대 보유량·능력치 상한이면 false (줍지 않음)
function applyItem(p, type) {
  switch (type) {
    case 'balloon': if (p.maxBalloons < CONFIG.BALLOONS_MAX) { p.maxBalloons++; return true; } return false;
    case 'water': if (p.power < CONFIG.POWER_MAX) { p.power++; return true; } return false;
    case 'coffee':
      if (p.speed < CONFIG.SPEED_MAX - 1e-9) { p.speed = Math.min(CONFIG.SPEED_MAX, p.speed + CONFIG.SPEED_STEP); return true; }
      return false;
    case 'umbrella': if (!p.umbrella) { p.umbrella = true; return true; } return false;
    case 'needle': if (p.needles < CONFIG.NEEDLE_MAX) { p.needles++; return true; } return false;
    case 'glove': if (!p.glove) { p.glove = true; return true; } return false; // 중복 획득 불가
    case 'ride': p.ride = true; return true; // 탑승 중 새 탈것 = 교체 (속도 중첩 없음)
  }
  if (CONFIG.COUPON_MAX[type] != null) {
    if (p.coupons[type] < CONFIG.COUPON_MAX[type]) { p.coupons[type]++; return true; }
    return false;
  }
  return false;
}

// 권투장갑: dir 방향으로 물풍선을 장애물에 닿을 때까지 미끄러뜨린다. 이동 공간이 없으면 실패
function kickBalloon(g, b, d) {
  let tx = b.x, ty = b.y;
  while (C.balloonCanEnter(g, tx + d[0], ty + d[1])) { tx += d[0]; ty += d[1]; }
  if (tx === b.x && ty === b.y) return false;
  const from = [b.x, b.y];
  moveBalloon(g, b, tx, ty); // 폭발 예정 시간 유지
  b.lastKick = g.now;
  g.emit({ e: 'bmove', id: b.id, from, to: [tx, ty], kind: 'kick' });
  return true;
}

function failToast(g, p, key) {
  if (g.now - (p.lastFailMsg || -1e9) > 1500) { p.lastFailMsg = g.now; g.emit({ e: 'toast', toPid: p.id, key }); }
}

// Shift: 압정 (감금 상태에서만, 실패 시 미소모). 즉시 탈출 + 1.5초 무적
function useItem(g, p) {
  if (g.phase !== 'playing' || p.state === 'dead') return false;
  if (p.state === 'trapped' && p.needles > 0 && !Physics.isFrozen(g, p)) {
    p.needles--;
    p.state = 'alive';
    p.invUntil = Math.max(p.invUntil, g.now + CONFIG.RESCUE_INVINCIBLE_MS);
    g.emit({ e: 'escape', pid: p.id });
    g.emit({ e: 'use', pid: p.id, type: 'needle' });
    return true;
  }
  failToast(g, p, 'itemUnusable');
  return false;
}

/*
 * 숫자 1~4: 슬롯에 고정된 쿠폰 사용
 *  공통 쿨타임 1초, 같은 쿠폰 3초. 대상이 없거나 쓸 수 없는 상태면 소모하지 않음.
 *  상태별 제한: 감금 중에는 납작해지기만 / 던져지는 중·기절 중 불가 / 납작해진 동안 다른 쿠폰 불가
 *  어부바: 위 마시멜로는 2(하차)만, 아래 마시멜로는 1이 머리 위 마시멜로를 우선 던지고 2는 불가
 */
function useCoupon(g, p, slot) {
  if (g.phase !== 'playing' || p.state === 'dead') return false;
  const type = COUPONS[(slot | 0) - 1];
  if (!type) return false;
  // 위 마시멜로의 자발적 하차: 쿠폰 소모·쿨타임 없음, 별도 무적 없음
  if (p.rideOn) {
    if (type === 'coupon_piggy') { Physics.endPiggy(g, p, 'self', 0); return true; }
    failToast(g, p, 'itemUnusable'); return false;
  }
  if (!(p.coupons[type] > 0)) { failToast(g, p, 'couponEmpty'); return false; }
  if (p.air || Physics.isStunned(g, p) || Physics.isFlat(g, p) || Physics.isFrozen(g, p)) { failToast(g, p, 'itemUnusable'); return false; }
  if (p.state === 'trapped' && type !== 'coupon_flat') { failToast(g, p, 'itemUnusable'); return false; }
  if (g.now < p.cpAt + CONFIG.COUPON_CD_MS || g.now < (p.cpLast[type] == null ? -1e9 : p.cpLast[type]) + CONFIG.COUPON_SAME_CD_MS) { failToast(g, p, 'couponCooldown'); return false; }
  let ok = false;
  if (type === 'coupon_throw') ok = p.carrying ? Physics.throwRider(g, p) : Physics.startThrow(g, p);
  else if (type === 'coupon_piggy') ok = !p.carrying && Physics.startPiggy(g, p);
  else if (type === 'coupon_roast') ok = Physics.startRoast(g, p);
  else if (type === 'coupon_flat') ok = Physics.startFlat(g, p);
  if (!ok) { failToast(g, p, p.carrying && type === 'coupon_piggy' ? 'itemUnusable' : 'noTarget'); return false; }
  p.coupons[type]--;
  p.cpAt = g.now; p.cpLast[type] = g.now;
  g.emit({ e: 'use', pid: p.id, type, slot: slot | 0 });
  return true;
}

/*
 * 최종 탈락 시 반환할 아이템 목록 (기본 능력치는 제외, 실제로 증가한 만큼만)
 *  물풍선/생수통/아메리카노: 기본값 대비 증가량 / 압정·쿠폰: 남은 수량 / 우산·권투장갑·탈것: 보유 중일 때
 */
function collectDeathItems(g, p) {
  const list = [];
  const add = (type, n) => { for (let i = 0; i < n; i++) list.push(type); };
  add('balloon', Math.max(0, p.maxBalloons - CONFIG.BALLOONS_START));
  add('water', Math.max(0, p.power - CONFIG.POWER_START));
  add('coffee', Math.max(0, Math.round((p.speed - CONFIG.SPEED_START) / CONFIG.SPEED_STEP)));
  add('needle', p.needles);
  for (const t of COUPONS) add(t, p.coupons[t] || 0);
  if (p.umbrella) list.push('umbrella');
  if (p.glove) list.push('glove');
  if (p.ride) list.push('ride');
  p.needles = 0; p.umbrella = false; p.glove = false; p.ride = false;
  for (const t of COUPONS) p.coupons[t] = 0;
  return { pid: p.id, x: Math.round(p.x), y: Math.round(p.y), list };
}

// 흩뿌릴 수 있는 칸: 탈락 위치 중심 가로·세로 ±half칸(약 10x10) 안의 빈 칸을 무작위 순서로 (물풍선·물줄기 칸은 뒤로)
function scatterCells(g, cx, cy, half) {
  const out = [];
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
    if (half != null && (Math.abs(x - cx) > half || Math.abs(y - cy) > half)) continue;
    if (C.isSolid(g, x, y)) continue;
    const k = C.key(g, x, y);
    if (g.items.has(k)) continue;
    const avoid = g.balloonAt.has(k) || g.flames.has(k) ? 100 : 0;
    out.push({ x, y, s: avoid + g.rng() });
  }
  return out.sort((a, b) => a.s - b.s);
}

function scatterOnDeath(g, d) {
  if (!d.list.length) return;
  let cells = scatterCells(g, d.x, d.y, CONFIG.DEATH_SCATTER_HALF);
  if (cells.length < d.list.length) { // 주변 공간이 부족하면 맵 전체에서
    const seen = new Set(cells.map(c => c.y * g.W + c.x));
    for (const c of scatterCells(g, d.x, d.y, null)) if (!seen.has(c.y * g.W + c.x)) cells.push(c);
  }
  let stacks = d.list.map(t => ({ type: t, n: 1 }));
  if (stacks.length > cells.length) { // 그래도 부족하면 같은 종류끼리 수량형 드롭으로 묶음
    const byType = {};
    for (const t of d.list) byType[t] = (byType[t] || 0) + 1;
    stacks = Object.keys(byType).map(t => ({ type: t, n: byType[t] }));
    while (stacks.length > cells.length && stacks.length > 1) { stacks.sort((a, b) => b.n - a.n); stacks.pop(); }
  }
  for (let i = stacks.length - 1; i > 0; i--) { const j = Math.floor(g.rng() * (i + 1)); [stacks[i], stacks[j]] = [stacks[j], stacks[i]]; }
  const readyAt = g.now + CONFIG.DEATH_SCATTER_LAND_MS;
  const placed = [];
  for (let i = 0; i < stacks.length && i < cells.length; i++) {
    const it = spawnItem(g, cells[i].x, cells[i].y, stacks[i].type, { n: stacks[i].n, from: [d.x, d.y], readyAt });
    if (it) placed.push(it.id);
  }
  g.emit({ e: 'scatter', pid: d.pid, x: d.x, y: d.y, n: placed.length });
}

module.exports = { buildPool, assignItems, zoneOf, stillHidden, spawnItem, onStructureBroken, updatePendingItems, updateLateSpawn, updateItemExpiry, tryPickup, applyItem, useItem, useCoupon, collectDeathItems, scatterOnDeath, scatterCells, kickBalloon };
