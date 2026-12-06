'use strict';
/*
 * 마시멜로 물리와 쿠폰 효과 (모두 서버 판정 → 스냅샷/이벤트로 모든 화면에 동일하게 동기화)
 *  - 캐릭터끼리 충돌: 접촉 방향의 반대로 서로 튕겨남 (속도 비례, 연쇄, 탈것은 더 강하게, 벽·장애물 관통 없음)
 *  - 1 냅다 던지기: 붙잡기 → 회전 비행 → 3회 반동 → 구르기 → 2초 기절 (기절 후 2초 재던짐 보호)
 *  - 2 어부바: 가장 가까운 마시멜로 머리 위에 최대 10초 (물줄기는 아래만 맞음, 2를 다시 누르면 하차)
 *  - 3 노릇노릇: 굽기 단계 1~3 (색은 경기 끝까지), 단계별 5초 감속 85% / 70% / 55%
 *  - 4 납작해지기: 3초 동안 물줄기 무시, 파괴 가능한 구조물·물풍선·다른 마시멜로 통과, 이동속도 120%
 * 시각적 변형(찌그러짐·회전·높이)은 클라이언트에서만 그리며, 판정 위치와 충돌 범위는 그대로다.
 */
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const MOVE = require('../shared/movement');
const C = require('./collision');

const B = CONFIG.BUMP, TH = CONFIG.THROW, PG = CONFIG.PIGGY, RS = CONFIG.ROAST, FL = CONFIG.FLAT;
const EPS = 1e-6;

// 충돌 상자(반경 HALF)가 막힌 칸과 겹치지 않는 위치인지
function boxFree(x, y, blocked) {
  const h = C.HALF;
  for (let cy = Math.round(y - h); cy <= Math.round(y + h); cy++) {
    for (let cx = Math.round(x - h); cx <= Math.round(x + h); cx++) {
      if (MOVE.overlapsCell(x, y, h, cx, cy) && blocked(cx, cy)) return false;
    }
  }
  return true;
}

// 축별로 나눠 이동 (한 번에 최대 0.2칸): 막히면 그 축은 멈춘다. 반환: 각 축이 막혔는지
function moveBox(p, dx, dy, blocked) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / CONFIG.MOVE_SUBSTEP));
  let hitX = false, hitY = false;
  for (let i = 0; i < n; i++) {
    if (!hitX && dx) { const nx = p.x + dx / n; if (boxFree(nx, p.y, blocked)) p.x = nx; else hitX = true; }
    if (!hitY && dy) { const ny = p.y + dy / n; if (boxFree(p.x, ny, blocked)) p.y = ny; else hitY = true; }
  }
  p.x = Math.round(p.x * 1000) / 1000; p.y = Math.round(p.y * 1000) / 1000;
  return { hitX, hitY };
}

const isStunned = (g, p) => g.now < p.stunUntil;
const isFlat = (g, p) => g.now < p.flatUntil;
const isFrozen = (g, p) => g.now < (p.frozenUntil || 0);
// 튕김 대상: 살아 있고, 공중·머리 위·납작 상태가 아닌 마시멜로 (감금된 캐릭터는 기존 구출/터뜨리기 접촉 판정을 쓰도록 제외)
const bumpable = (g, p) => p.state === 'alive' && !p.air && !p.rideOn && !isFlat(g, p);
const pairKey = (a, b) => (a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id);

// ---------- 캐릭터끼리 충돌 ----------
function resolveBumps(g) {
  const list = g.players.filter(p => bumpable(g, p));
  const dtS = g.dt / 1000;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= B.DIST) continue;
      let nx, ny;
      if (d < EPS) { nx = a.id < b.id ? 1 : -1; ny = 0; } else { nx = dx / d; ny = dy / d; }
      // 겹친 만큼 양쪽으로 떼어 놓기 (벽 안으로는 밀지 않음)
      const push = (B.DIST - d) / 2 + 0.001;
      moveBox(a, -nx * push, -ny * push, C.blockedFor(g, a));
      moveBox(b, nx * push, ny * push, C.blockedFor(g, b));
      // 반동: 접근 속도(조작 이동 + 기존 반동)가 클수록 크게. 같은 쌍은 잠깐 쉬었다가만 다시 튕김
      const key = pairKey(a, b);
      const last = g.bumpPairs.get(key);
      if (last != null && g.now - last < B.PAIR_COOLDOWN_MS) continue;
      const vax = (a.mvx || 0) / dtS + a.kbx, vay = (a.mvy || 0) / dtS + a.kby;
      const vbx = (b.mvx || 0) / dtS + b.kbx, vby = (b.mvy || 0) / dtS + b.kby;
      const approach = (vax - vbx) * nx + (vay - vby) * ny; // 양수 = 서로 다가가는 중
      if (approach <= 0.05 && last != null) continue;
      const ride = !!(a.ride || b.ride);
      const J = Math.min(B.MAX * (ride ? B.RIDE_MULT : 1), (B.BASE + B.SPEED_K * Math.max(0, approach)) * (ride ? B.RIDE_MULT : 1));
      a.kbx = -nx * J; a.kby = -ny * J;
      b.kbx = nx * J; b.kby = ny * J;
      a.ctrlLockUntil = b.ctrlLockUntil = g.now + B.CONTROL_LOCK_MS;
      g.bumpPairs.set(key, g.now);
      g.emit({ e: 'bump', a: a.id, b: b.id, nx: Math.round(nx * 100) / 100, ny: Math.round(ny * 100) / 100, f: Math.round(J * 10) / 10, ride: ride ? 1 : 0 });
    }
  }
  if (g.bumpPairs.size > 64) for (const [k, t] of g.bumpPairs) if (g.now - t > 2000) g.bumpPairs.delete(k);
}

// 반동 이동 (감속하며 미끄러짐, 막히면 그 축 반동 제거)
function updateKnockback(g) {
  const dtS = g.dt / 1000, decay = Math.exp(-B.FRICTION * dtS);
  for (const p of g.players) {
    if (!p.kbx && !p.kby) continue;
    if (p.state !== 'alive' || p.air || p.rideOn) { p.kbx = p.kby = 0; continue; }
    const hit = moveBox(p, p.kbx * dtS, p.kby * dtS, C.blockedFor(g, p));
    if ((hit.hitX || hit.hitY) && p.ride && Math.hypot(p.kbx, p.kby) > 3 && g.now - (p.wallHitAt || -1e9) > 400) {
      p.wallHitAt = g.now; // 탈것 벽 충돌: 배경 흠집 연출용 (부딪힌 방향 포함)
      g.emit({ e: 'wallhit', pid: p.id, x: Math.round(p.x), y: Math.round(p.y), dx: hit.hitX ? Math.sign(p.kbx) : 0, dy: hit.hitX ? 0 : Math.sign(p.kby) });
    }
    if (hit.hitX) p.kbx = 0;
    if (hit.hitY) p.kby = 0;
    p.kbx *= decay; p.kby *= decay;
    if (Math.hypot(p.kbx, p.kby) < B.STOP) p.kbx = p.kby = 0;
  }
}

// ---------- 대상 지정 공통: 2칸 이내, 벽·구조물 관통 불가, 가장 가까운 유효 대상 ----------
function nearest(g, p, range, ok) {
  let best = null, bd = Infinity;
  for (const q of g.players) {
    if (q === p || !ok(q)) continue;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= range + EPS && d < bd && C.losClear(g, p.x, p.y, q.x, q.y)) { bd = d; best = q; }
  }
  return best;
}

// ---------- 1 냅다 던지기 ----------
function throwMotionMs() {
  let ms = TH.FLY_MS + TH.ROLL_MS;
  for (let i = 0; i < TH.BOUNCES; i++) ms += TH.BOUNCE_MS * Math.pow(0.62, i);
  return ms;
}
// 던질 수 있는 대상: 살아 있음, 던져지는 중/기절 중/던짐 보호 중/탈것 탑승/어부바/납작 상태가 아님
function findThrowTarget(g, p) {
  return nearest(g, p, TH.RANGE, q => q.state === 'alive' && !q.air && !isStunned(g, q) && g.now >= q.protectUntil && !q.ride && !q.rideOn && !q.carrying && !isFlat(g, q));
}
function grab(g, p, q) {
  const d = CONST.DIRS[p.facing] || CONST.DIRS[2];
  q.air = { by: p.id, phase: 'grab', t0: g.now, dx: d[0], dy: d[1], scale: 1, prog: 0, mStart: 0 };
  q.dir = 0; q.kbx = q.kby = 0; q.pushKey = null;
  g.emit({ e: 'grab', pid: q.id, by: p.id, f: p.facing, ms: TH.GRAB_MS, fly: TH.FLY_MS, bounce: TH.BOUNCE_MS, n: TH.BOUNCES, roll: TH.ROLL_MS });
}
function startThrow(g, p) {
  const q = findThrowTarget(g, p);
  if (!q) return false;
  grab(g, p, q);
  return true;
}
// 어부바 반격: 아래 마시멜로가 머리 위 마시멜로를 우선 던짐 (어부바 즉시 해제, 별도 무적 없음)
function throwRider(g, p) {
  const q = g.byId.get(p.carrying);
  if (!q || q.rideOn !== p.id) return false;
  endPiggy(g, q, 'thrown', 0);
  q.x = p.x; q.y = p.y;
  grab(g, p, q);
  return true;
}

// 던져진 마시멜로는 벽·고정 장애물·구조물에만 막힌다 (물풍선 위로는 날아/굴러 넘어감)
function airBlocked(g) { return (x, y) => C.isSolid(g, x, y); }

function updateThrows(g) {
  const total = throwMotionMs();
  for (const q of g.players) {
    const a = q.air;
    if (!a) continue;
    if (q.state !== 'alive') { q.air = null; continue; }
    const t = g.now - a.t0;
    if (a.phase === 'grab') {
      if (a.mixer) { // 폭주 반죽기: 반죽기 옆에 붙잡혀 회전 → 바깥쪽으로 튕겨 나감
        if (t >= a.grabMs) { a.phase = 'fly'; a.mStart = g.now; g.emit({ e: 'throw', pid: q.id, x: q.x, y: q.y, dx: a.dx, dy: a.dy, ms: total, by: 'mixer' }); }
        continue;
      }
      const by = g.byId.get(a.by);
      if (!by || by.state !== 'alive') { q.air = null; continue; } // 던지는 사람이 갇히거나 탈락하면 즉시 해제
      if (boxFree(by.x, by.y, airBlocked(g))) { q.x = by.x; q.y = by.y; }
      if (t >= TH.GRAB_MS) { a.phase = 'fly'; a.mStart = g.now; g.emit({ e: 'throw', pid: q.id, x: q.x, y: q.y, dx: a.dx, dy: a.dy, ms: total }); }
      continue;
    }
    const tm = Math.min(total, g.now - a.mStart);
    const prog = 1 - (1 - tm / total) * (1 - tm / total); // 처음엔 빠르게, 점점 느리게
    const step = (a.dist || TH.DIST) * (prog - a.prog) * a.scale;
    a.prog = prog;
    if (step > 0) {
      const hit = moveBox(q, a.dx * step, a.dy * step, airBlocked(g));
      if (hit.hitX || hit.hitY) { // 벽에 부딪히면 반대로 튕기며 남은 거리 감소
        g.emit({ e: 'tbounce', pid: q.id, x: q.x, y: q.y, wall: 1, dx: a.dx, dy: a.dy });
        a.dx = -a.dx; a.dy = -a.dy; a.scale *= TH.WALL_LOSS;
      }
    }
    // 던져진 마시멜로에 부딪힌 다른 마시멜로는 밀려남 (기절은 던져진 마시멜로만)
    for (const o of g.players) {
      if (o === q || !bumpable(g, o) || o.id === a.by) continue;
      if (Math.hypot(o.x - q.x, o.y - q.y) >= B.DIST) continue;
      const key = pairKey(o, q), last = g.bumpPairs.get(key);
      if (last != null && g.now - last < B.PAIR_COOLDOWN_MS) continue;
      g.bumpPairs.set(key, g.now);
      o.kbx = a.dx * TH.HIT_PUSH; o.kby = a.dy * TH.HIT_PUSH; o.ctrlLockUntil = g.now + B.CONTROL_LOCK_MS;
      g.emit({ e: 'bump', a: q.id, b: o.id, nx: a.dx, ny: a.dy, f: TH.HIT_PUSH, ride: 0 });
    }
    a.phase = tm < TH.FLY_MS ? 'fly' : tm < total - TH.ROLL_MS ? 'bounce' : 'roll';
    if (tm >= total) {
      q.air = null;
      const stunMs = a.stunMs || TH.STUN_MS;
      q.stunUntil = g.now + stunMs;
      q.protectUntil = q.stunUntil + TH.PROTECT_MS; // 기절이 끝난 뒤 2초간 다시 던져지지 않음
      q.gStunImmuneUntil = q.stunUntil + 1000;      // 기믹 기절이 곧바로 다시 걸리지 않게
      const b = g.balloonAt.get(C.key(g, Math.round(q.x), Math.round(q.y)));
      if (b) b.passers.add(q.id); // 물풍선 위에서 멈췄다면 빠져나갈 수 있게
      g.emit({ e: 'stun', pid: q.id, x: q.x, y: q.y, ms: stunMs });
    }
  }
}

// 붙잡혀 들려 있거나 첫 비행 중, 어부바로 머리 위에 있을 때, 납작해진 동안은 물줄기에 맞지 않음
function immuneInAir(g, p) { return !!p.rideOn || isFlat(g, p) || (!!p.air && (p.air.phase === 'grab' || p.air.phase === 'fly')); }

// ---------- 2 어부바 ----------
function findPiggyTarget(g, p) {
  return nearest(g, p, PG.RANGE, q => q.state === 'alive' && !q.air && !isStunned(g, q) && !q.ride && !q.rideOn && !q.carrying && !isFlat(g, q));
}
function startPiggy(g, p) {
  if (p.carrying || p.rideOn || p.ride) return false;
  const q = findPiggyTarget(g, p);
  if (!q) return false;
  p.rideOn = q.id; p.rideUntil = g.now + PG.MS; q.carrying = p.id;
  p.dir = 0; p.kbx = p.kby = 0; p.pushKey = null;
  p.x = q.x; p.y = q.y;
  g.emit({ e: 'piggy', pid: p.id, on: q.id, ms: PG.MS });
  return true;
}
// 내려오기: 아래 마시멜로 발밑으로. reason: time | self(2키 하차) | hit(아래가 감금) | fall(아래가 납작해짐) | thrown | gone
function endPiggy(g, p, reason, inv) {
  const q = g.byId.get(p.rideOn);
  if (q && q.carrying === p.id) q.carrying = null;
  p.rideOn = null;
  if (inv) p.invUntil = Math.max(p.invUntil, g.now + inv);
  const b = g.balloonAt.get(C.key(g, Math.round(p.x), Math.round(p.y)));
  if (b) b.passers.add(p.id);
  g.emit({ e: 'piggyEnd', pid: p.id, on: q ? q.id : null, reason });
}
function updatePiggy(g) {
  for (const p of g.players) {
    if (!p.rideOn) continue;
    const q = g.byId.get(p.rideOn);
    if (p.state !== 'alive') { endPiggy(g, p, 'gone', 0); continue; }
    if (!q || q.state !== 'alive') { endPiggy(g, p, 'hit', PG.DISMOUNT_INV_MS); continue; } // 아래 마시멜로가 감금 → 위는 1.5초 무적
    p.x = q.x; p.y = q.y; p.facing = q.facing;
    if (g.now >= p.rideUntil) endPiggy(g, p, 'time', 0);
  }
}

// ---------- 3 노릇노릇 ----------
// 대상: 살아 있고 던져지는 중·머리 위가 아닌 마시멜로 (탈것 탑승자·기절 중인 마시멜로에게도 사용 가능)
function findRoastTarget(g, p) {
  return nearest(g, p, RS.RANGE, q => q.state === 'alive' && !q.air && !q.rideOn);
}
function startRoast(g, p) {
  const q = findRoastTarget(g, p);
  if (!q) return false;
  q.roast = Math.min(RS.MAX_LEVEL, q.roast + 1); // 3단계에서는 지속시간만 갱신
  q.slowUntil = g.now + RS.SLOW_MS;
  g.emit({ e: 'roast', pid: q.id, by: p.id, lv: q.roast, ms: RS.SLOW_MS });
  return true;
}
// 굽기 감속 배율 (단계별 고정값, 곱셈 중첩 없음)
function roastSlow(g, p) { return g.now < p.slowUntil && p.roast > 0 ? RS.SLOW_BY_LEVEL[Math.min(RS.MAX_LEVEL, p.roast) - 1] : 1; }

// ---------- 4 납작해지기 ----------
function startFlat(g, p) {
  if (p.air || isStunned(g, p) || p.rideOn || isFrozen(g, p)) return false;
  const escaped = p.state === 'trapped';
  if (escaped) { p.state = 'alive'; g.emit({ e: 'escape', pid: p.id, flat: 1 }); } // 물방울 아래로 빠져나옴
  if (p.carrying) { const r = g.byId.get(p.carrying); if (r) endPiggy(g, r, 'fall', 0); } // 위 마시멜로는 균형을 잃고 떨어짐
  p.flatUntil = g.now + FL.MS; p.kbx = p.kby = 0;
  g.emit({ e: 'flat', pid: p.id, ms: FL.MS, escaped: escaped ? 1 : 0 });
  return true;
}
// 종료: 구조물·물풍선과 겹쳐 있으면 가장 가까운 안전한 빈 칸으로 옮긴 뒤 복원. 안전한 칸이 없으면 납작한 채로 잠시 연장
function updateFlat(g) {
  for (const p of g.players) {
    if (!p.flatUntil || g.now < p.flatUntil || p.flatUntil < 0) continue;
    if (p.state === 'dead') { p.flatUntil = 0; continue; }
    const normal = (x, y) => { if (C.isSolid(g, x, y)) return true; const b = g.balloonAt.get(C.key(g, x, y)); return !!b && !b.passers.has(p.id); };
    let moved = null;
    if (!boxFree(p.x, p.y, normal)) {
      const start = [Math.round(p.x), Math.round(p.y)], seen = new Set([start.join(',')]), q = [start];
      while (q.length && !moved) {
        const [x, y] = q.shift();
        if (!normal(x, y) && !g.players.some(o => o !== p && o.state !== 'dead' && Math.round(o.x) === x && Math.round(o.y) === y)) { moved = [x, y]; break; }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
          if (seen.has(k) || C.isWall(g, nx, ny)) continue;
          seen.add(k); q.push([nx, ny]);
        }
      }
      if (!moved) { p.flatUntil = g.now + 500; continue; } // 예외: 강제로 막힌 곳에 복원하지 않음
      p.x = moved[0]; p.y = moved[1];
    }
    p.flatUntil = 0;
    g.emit({ e: 'flatEnd', pid: p.id, x: p.x, y: p.y, moved: moved ? 1 : 0 });
  }
}

module.exports = {
  boxFree, moveBox, resolveBumps, updateKnockback, isStunned, isFlat, isFrozen, roastSlow,
  findThrowTarget, startThrow, throwRider, updateThrows, throwMotionMs, immuneInAir,
  findPiggyTarget, startPiggy, endPiggy, updatePiggy, airBlocked,
  findRoastTarget, startRoast, startFlat, updateFlat
};
