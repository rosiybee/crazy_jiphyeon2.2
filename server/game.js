'use strict';
// 한 경기의 서버 권위 시뮬레이션 (마시멜로 아케이드)
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const MAPS = require('../shared/maps');
const MOVE = require('../shared/movement');
const C = require('./collision');
const Balloon = require('./balloon');
const Items = require('./items');
const Gimmicks = require('./gimmicks');
const Physics = require('./physics');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/*
 * 시작 위치: 매 경기 무작위.
 * 인원별로 서로 멀리 떨어진 배치 후보 중 하나를 고르고, 맵 대칭(좌우·상하·180도 회전)을 무작위로 적용한다.
 * 모든 맵이 180도 회전 대칭이므로 어느 시작 위치도 유불리가 없다.
 */
const START_SETS = {
  1: [[0], [1], [2], [3], [4], [5]],
  2: [[0, 1], [2, 3], [4, 5]],
  3: [[0, 1, 4], [2, 3, 5], [0, 2, 5], [1, 3, 4]],
  4: [[0, 1, 2, 3]],
  5: [[0, 1, 2, 3, 4], [0, 1, 2, 3, 5]],
  6: [[0, 1, 2, 3, 4, 5]]
};
function pickStarts(n, rng) {
  rng = rng || Math.random;
  const sets = START_SETS[n] || START_SETS[6];
  const set = sets[Math.floor(rng() * sets.length) % sets.length];
  const fx = rng() < 0.5, fy = rng() < 0.5;
  const W = Math.max(...CONST.START_POSITIONS.map(s => s[0])), H = Math.max(...CONST.START_POSITIONS.map(s => s[1])); // 맵 크기 - 1
  return set.map(i => { const [x, y] = CONST.START_POSITIONS[i]; return [fx ? W - x : x, fy ? H - y : y]; });
}

// 팀전 시작 위치: 같은 팀이 한쪽에 모이지 않도록 교차 배치 (팀 안의 순서는 무작위)
function assignStarts(participants, mode, rng) {
  rng = rng || Math.random;
  const n = participants.length;
  const starts = pickStarts(n, rng);
  const modeDef = CONST.MODES[mode];
  if (!modeDef || !modeDef.teams) {
    const order = participants.map((p, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const res = new Array(n);
    order.forEach((pi, si) => { res[pi] = starts[si]; });
    return res;
  }
  // 팀별로 번갈아 꺼내기
  const byTeam = {};
  participants.forEach((p, i) => { (byTeam[p.team] = byTeam[p.team] || []).push(i); });
  for (const t in byTeam) { const a = byTeam[t]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
  const teams = Object.keys(byTeam).sort();
  if (rng() < 0.5) teams.reverse();
  const order = [];
  let added = true;
  while (added) {
    added = false;
    for (const t of teams) { const i = byTeam[t].shift(); if (i !== undefined) { order.push(i); added = true; } }
  }
  const res = new Array(n);
  order.forEach((pi, si) => { res[pi] = starts[si]; });
  return res;
}

class Game {
  constructor(opts) {
    this.mapId = opts.mapId;
    this.mode = opts.mode;
    this.teamMode = !!(CONST.MODES[this.mode] && CONST.MODES[this.mode].teams);
    this.seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31);
    this.rng = mulberry32(this.seed);
    this.map = MAPS.parse(this.mapId);
    this.W = this.map.W; this.H = this.map.H;
    this.walls = this.map.walls;
    this.dt = 1000 / CONFIG.TICK_RATE;
    this.now = 0;
    this.seq = 0;
    this.events = [];
    this.balloonAt = new Map();
    this.flames = new Map();
    this.items = new Map();
    this.pendingItems = [];
    // 'loading': 클라이언트 로딩 완료를 기다리는 단계 (시간이 흐르지 않음)
    this.phase = opts.startPhase === 'loading' ? 'loading' : 'countdown';
    this.countdownLen = opts.countdownMs != null ? opts.countdownMs : CONFIG.COUNTDOWN_MS;
    this.countdownEnd = this.countdownLen;
    this.matchEnd = this.countdownEnd + (opts.matchMs != null ? opts.matchMs : CONFIG.MATCH_MS);
    this.hurrySent = false;
    this.result = null;

    this.rideType = CONST.RIDES[this.mapId];
    this.deathDrops = [];
    this.bumpPairs = new Map(); // 캐릭터 쌍별 마지막 튕김 시각 (반복 충돌 떨림·효과음 중복 방지)

    const starts = assignStarts(opts.participants, this.mode, this.rng);
    this.players = opts.participants.map((pp, i) => this.makePlayer(pp, starts[i]));
    this.byId = new Map(this.players.map(p => [p.id, p]));
    // blockDensity: 0이면 구조물 없이(테스트용), 그 외에는 구조물 비율 규칙으로 배치
    this.generateStructures(opts.blockDensity === 0 ? 0 : 1);
    Items.assignItems(this);
    this.gimmick = Gimmicks.createGimmick(this);
  }

  makePlayer(pp, start) {
    return {
      id: pp.id, nick: pp.nick, team: pp.team || null, isBot: !!pp.isBot,
      x: start[0], y: start[1], sx: start[0], sy: start[1],
      dir: 0, facing: 2, state: 'alive', connected: true,
      maxBalloons: CONFIG.BALLOONS_START, power: CONFIG.POWER_START, speed: CONFIG.SPEED_START,
      umbrella: false, needles: 0, glove: false, ride: false,
      coupons: Object.fromEntries(CONST.COUPON_SLOTS.map(t => [t, 0])), // 숫자 1~4 쿠폰 보유 수량
      cpAt: -1e9, cpLast: {},                                          // 쿠폰 공통·종류별 쿨타임 기준 시각
      rideOn: null, rideUntil: 0, carrying: null,   // 어부바: 올라탄 대상 / 끝나는 시각 / 업고 있는 마시멜로
      roast: 0, slowUntil: 0,       // 노릇노릇: 굽기 단계(경기 끝까지 색 유지) / 감속 종료 시각
      flatUntil: 0,                 // 납작해지기 종료 시각
      kbx: 0, kby: 0, ctrlLockUntil: 0, mvx: 0, mvy: 0, // 충돌 반동 속도(칸/초) / 이번 틱 조작 이동량
      air: null, stunUntil: 0, protectUntil: 0,        // 냅다 던지기: 공중 상태 / 기절 종료 / 재던짐 보호 종료
      frozenUntil: 0, freezeImmuneUntil: 0, gStunImmuneUntil: 0, // 냉장고 동결 / 동결·기믹 기절 재적용 방지
      pushKey: null, pushSince: 0, pushNext: 0, bumped: false,
      trapEnd: 0, trapBy: null, invUntil: 0, graceUntil: 0,
      kills: 0, rescues: 0, elimAt: null, actions: []
    };
  }

  /*
   * 구조물 배치 (경기마다 무작위). 외곽 벽을 제외한 전체 구조물 비율:
   *   이동 불가·파괴 불가(레이아웃의 고정 가구) 10% / 이동 불가·파괴 가능 20% / 이동 가능·파괴 가능 70%
   * 고정 가구 칸 수를 기준으로 나머지 수를 정하고, 시작 안전 공간을 피해 후보 칸에 가중치(통로 칸은 낮게)로 배치한다.
   */
  generateStructures(scale) {
    this.movables = new Map();
    this.blocks = [];
    for (let y = 0; y < this.H; y++) this.blocks.push(new Array(this.W).fill(null));
    if (!scale) return;
    const RT = CONFIG.STRUCTURE_RATIO;
    const total = Math.round(this.map.fixedCells / RT.fixed);
    const nBlock = Math.round(total * RT.block);
    const nMov = total - this.map.fixedCells - nBlock;
    const safe = new Set();
    for (const [sx, sy] of CONST.START_POSITIONS) for (const [x, y] of MAPS.safeCells(sx, sy, this.W, this.H)) safe.add(y * this.W + x);
    // 가중치 무작위 순서 (Efraimidis–Spirakis): 통로 칸은 뒤로 밀려 긴 직선 통로가 유지된다
    const cand = this.map.candidates.filter(([x, y]) => !safe.has(y * this.W + x))
      .map(([x, y, w]) => ({ x, y, key: Math.pow(this.rng(), 1 / w) }))
      .sort((a, b) => b.key - a.key);
    const pick = cand.slice(0, nBlock + nMov);
    for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; }
    const types = CONST.MOVABLES[this.mapId];
    let bag = [];
    pick.forEach((c, i) => {
      if (i < nBlock) { this.blocks[c.y][c.x] = Math.floor(this.rng() * this.map.blockTypes.length); return; }
      if (!bag.length) { bag = types.slice(); for (let k = bag.length - 1; k > 0; k--) { const j = Math.floor(this.rng() * (k + 1)); [bag[k], bag[j]] = [bag[j], bag[k]]; } }
      this.movables.set(c.y * this.W + c.x, { id: ++this.seq, x: c.x, y: c.y, type: bag.pop(), breakable: true, lastMove: -1, items: null });
    });
  }

  // 구조물 파괴 시 배정된 아이템 등장 (balloon.js·기믹에서 호출)
  structureBroken(x, y, list) { Items.onStructureBroken(this, x, y, list); }

  // 로딩 완료 후 3초 카운트다운 시작
  beginCountdown() {
    if (this.phase !== 'loading') return;
    const matchLen = this.matchEnd - this.countdownEnd;
    this.countdownEnd = this.now + this.countdownLen;
    this.matchEnd = this.countdownEnd + matchLen;
    this.phase = 'countdown';
  }

  emit(ev) { this.events.push(ev); }
  takeEvents() { const e = this.events; this.events = []; return e; }



  isAlly(a, b) { return this.teamMode && a.team && a.team === b.team; }

  timeLeft() {
    if (this.phase === 'countdown' || this.phase === 'loading') return this.matchEnd - this.countdownEnd;
    return Math.max(0, this.matchEnd - this.now);
  }

  // ---------- 입력 ----------
  // dir: 가장 최근 방향키, dir2: 함께 누르고 있는 이전 방향키 (선입력용, 없으면 0)
  setInput(id, dir, dir2) {
    const p = this.byId.get(id);
    if (!p) return;
    dir = dir | 0; dir2 = dir2 | 0;
    if (dir < 0 || dir > 4) dir = 0;
    if (dir2 < 0 || dir2 > 4 || !dir) dir2 = 0;
    p.dir = dir; p.dir2 = dir2;
  }

  queueAction(id, action) {
    const p = this.byId.get(id);
    if (!p || p.actions.length > 8) return;
    p.actions.push(action);
  }

  setConnected(id, on) {
    const p = this.byId.get(id);
    if (!p) return;
    p.connected = on;
    if (!on) { p.dir = 0; p.actions.length = 0; }
  }

  // 30초 초과 미접속 → 탈락
  forfeit(id) {
    const p = this.byId.get(id);
    if (p && p.state !== 'dead' && this.phase !== 'ended') {
      this.eliminate(p, null, 'leave');
      this.checkEnd();
      this.flushDeathDrops();
    }
  }

  // ---------- 메인 틱 ----------
  tick() {
    if (this.phase === 'ended' || this.phase === 'loading') return;
    this.now += this.dt;

    if (this.phase === 'countdown') {
      if (this.now >= this.countdownEnd) {
        this.phase = 'playing';
        Gimmicks.startGimmick(this);
        this.emit({ e: 'start' });
      }
      for (const p of this.players) p.actions.length = 0;
      return;
    }

    // 1. 행동 처리 (설치/아이템)
    for (const p of this.players) {
      if (p.state === 'dead') { p.actions.length = 0; continue; }
      for (const a of p.actions) {
        if (a.type === 'place') Balloon.placeBalloon(this, p);
        else if (a.type === 'use') Items.useItem(this, p); // Shift: 압정
        else if (a.type === 'skill') Items.useCoupon(this, p, a.slot); // 숫자 1~4: 쿠폰
      }
      p.actions.length = 0;
    }

    // 2. 이동 (조작) → 잡아던지기 진행 → 충돌 반동 → 캐릭터끼리 충돌
    for (const p of this.players) this.movePlayer(p);
    Physics.updateThrows(this);
    Physics.updateKnockback(this);
    Physics.resolveBumps(this);
    Physics.updatePiggy(this); // 위 마시멜로는 아래 마시멜로 위치를 따라감
    Physics.updateFlat(this);   // 납작해지기 종료 시 안전한 칸으로 복원

    // 3. 물풍선 통과 권한 갱신 (한 번 빠져나오면 재진입 불가)
    for (const b of this.balloonAt.values()) {
      for (const id of b.passers) {
        const p = this.byId.get(id);
        if (!p || p.state === 'dead' || !MOVE.overlapsCell(p.x, p.y, C.HALF, b.x, b.y)) b.passers.delete(id);
      }
    }

    // 4. 기믹
    Gimmicks.updateGimmick(this);

    // 5. 폭발 / 물줄기 / 아이템
    Balloon.updateFlames(this);
    Balloon.processExplosions(this);
    Items.updatePendingItems(this);
    Items.updateLateSpawn(this);
    Items.updateItemExpiry(this);
    for (const p of this.players) if (p.state === 'alive') Items.tryPickup(this, p);

    // 6. 피격
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      const f = this.flames.get(C.key(this, Math.round(p.x), Math.round(p.y)));
      if (f) this.hit(p, f.owner);
    }

    // 8. 접촉 판정 (구출 우선) 및 감금 시간 경과
    this.resolveContacts();

    // 9. 종료 임박 안내
    if (!this.hurrySent && this.timeLeft() <= CONFIG.HURRY_MS) {
      this.hurrySent = true;
      this.emit({ e: 'hurry' });
    }

    // 10. 승패 판정 (같은 틱의 모든 판정 이후)
    this.checkEnd();

    // 11. 탈락자 아이템 흩뿌리기 (경기가 끝났으면 생략)
    this.flushDeathDrops();
  }

  flushDeathDrops() {
    if (!this.deathDrops.length) return;
    const list = this.deathDrops; this.deathDrops = [];
    if (this.phase === 'ended') return;
    for (const d of list) Items.scatterOnDeath(this, d);
  }

  // 이동속도: 기본(아메리카노 반영, 상한 5) → 탈것 2배(상한 10) → 노릇노릇 감속(단계별 고정 배율) → 납작해지기 1.2배
  speedOf(p) {
    if (p.state === 'trapped') return p.speed * CONFIG.TRAP_SPEED_RATIO;
    let v = p.ride ? Math.min(CONFIG.RIDE_SPEED_MAX, p.speed * CONFIG.RIDE_BOOST) : p.speed;
    v *= Physics.roastSlow(this, p);
    if (Physics.isFlat(this, p)) v *= CONFIG.FLAT.SPEED;
    return v;
  }

  movePlayer(p) {
    p.mvx = p.mvy = 0;
    if (p.state === 'dead' || !p.connected || !p.dir) { p.pushKey = null; return; }
    // 던져지는 중·기절 중에는 이동 불가, 튕겨난 직후 잠깐은 반동이 조작보다 우선
    if (p.air || p.rideOn || Physics.isStunned(this, p) || Physics.isFrozen(this, p) || this.now < p.ctrlLockUntil) { p.pushKey = null; return; }
    p.facing = p.dir;
    const ox = p.x, oy = p.y;
    const dist = this.speedOf(p) * this.dt / 1000;
    // 빠른 이동(탈것 최대 초당 8칸)에서도 벽·물풍선을 통과하거나 아이템·구조물을 건너뛰지 않도록 잘게 나눠 판정
    const n = Math.max(1, Math.ceil(dist / CONFIG.MOVE_SUBSTEP));
    const blocked = C.blockedFor(this, p);
    for (let i = 0; i < n; i++) {
      const np = MOVE.step2(p, p.dir, p.dir2 || 0, dist / n, C.HALF, blocked);
      p.x = Math.round(np.x * 1000) / 1000;
      p.y = Math.round(np.y * 1000) / 1000;
      p.facing = np.dir;
      if (p.state === 'alive') { Items.tryPickup(this, p); this.contact(p); }
    }
    p.mvx = p.x - ox; p.mvy = p.y - oy;
  }

  // 진행 방향 바로 앞 칸과의 접촉: 실내화 자동 걷어차기 / 이동형 구조물 밀기
  contact(p) {
    const d = CONST.DIRS[p.dir];
    const horiz = d[0] !== 0;
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const tx = cx + d[0], ty = cy + d[1];
    const along = horiz ? (tx - p.x) * d[0] : (ty - p.y) * d[1];
    const perp = horiz ? Math.abs(p.y - cy) : Math.abs(p.x - cx);
    if (along > CONFIG.KICK_REACH || perp > CONFIG.ALIGN_TOL || !C.inBounds(this, tx, ty)) { p.pushKey = null; return; }
    const k = C.key(this, tx, ty);
    if (Physics.isFlat(this, p)) { p.pushKey = null; return; } // 납작해진 동안은 통과만 (밀기·권투장갑 없음)
    // 권투장갑: 막혀 있는 물풍선(설치 직후 자기 물풍선 위에서는 통과 권한이 있어 발동하지 않음). 소모되지 않는 패시브
    const b = this.balloonAt.get(k);
    if (b && !b.passers.has(p.id) && p.glove && b.lastKick !== this.now) {
      if (Items.kickBalloon(this, b, d)) this.emit({ e: 'use', pid: p.id, type: 'glove', x: tx, y: ty });
      return;
    }
    const m = this.movables.get(k);
    if (!m) { p.pushKey = null; return; }
    if (p.pushKey !== k) { p.pushKey = k; p.pushSince = this.now; p.bumped = false; if (!(p.pushChainDir === p.dir && this.now < p.pushChainUntil)) return; }
    const chained = p.pushChainDir === p.dir && this.now < p.pushChainUntil;
    if ((!chained && this.now - p.pushSince < CONFIG.PUSH_DELAY_MS) || this.now < p.pushNext) return;
    if (m.lastMove === this.now) return; // 같은 틱에 먼저 승인된 이동만 적용
    const nx = tx + d[0], ny = ty + d[1];
    if (this.canPushTo(nx, ny)) {
      this.movables.delete(k);
      m.x = nx; m.y = ny; m.lastMove = this.now;
      this.movables.set(C.key(this, nx, ny), m);
      p.pushNext = this.now + CONFIG.PUSH_INTERVAL_MS;
      p.pushKey = null;
      // 같은 방향으로 계속 누르면 첫 접촉 지연 없이 0.25초 간격으로 이어서 민다
      p.pushChainDir = p.dir; p.pushChainUntil = this.now + 700;
      this.emit({ e: 'mmove', id: m.id, from: [tx, ty], to: [nx, ny], by: p.id });
    } else if (!p.bumped) {
      p.bumped = true;
      this.emit({ e: 'mbump', id: m.id });
    }
  }

  // 구조물을 밀어 넣을 수 있는 칸 (연쇄 밀기 불가, 캐릭터/물풍선/아이템 불가)
  canPushTo(x, y) {
    if (C.isSolid(this, x, y)) return false;
    const k = C.key(this, x, y);
    if (this.balloonAt.has(k) || this.items.has(k)) return false;
    if (C.overlappingPlayers(this, x, y).size) return false;
    return true;
  }

  hit(p, owner) {
    if (p.state !== 'alive') return; // 감금 중 재피격 시 시간 초기화 금지
    if (Physics.immuneInAir(this, p)) return; // 붙잡혀 들려 있거나 날아가는 중 · 머리 위 · 납작
    if (this.now < p.invUntil || this.now < p.graceUntil) return; // 무적이면 탈것/안전모 미소모
    if (p.ride) { // 탈것 방어 우선 → 파괴 후 1.5초 무적 (같은 폭발에서 우산 동시 소모 방지)
      p.ride = false;
      p.invUntil = this.now + CONFIG.RIDE_BREAK_INV_MS;
      this.emit({ e: 'rideBreak', pid: p.id, x: p.x, y: p.y });
      return;
    }
    if (p.umbrella) { // 우산: 1회 방어 후 날아가 소멸, 0.6초 재피격 방지
      p.umbrella = false;
      p.graceUntil = this.now + CONFIG.UMBRELLA_GRACE_MS;
      this.emit({ e: 'umbrella', pid: p.id });
      return;
    }
    p.state = 'trapped';
    p.air = null; p.stunUntil = 0; p.frozenUntil = 0; p.kbx = p.kby = 0; // 반동·구르기·기절·동결 중 피격 → 기존 감금으로 전환
    p.trapEnd = this.now + CONFIG.TRAP_MS;
    p.trapBy = owner;
    this.emit({ e: 'trap', pid: p.id });
  }

  eliminate(p, killer, reason) {
    if (p.state === 'dead') return;
    p.state = 'dead';
    p.elimAt = this.now;
    this.deathDrops.push(Items.collectDeathItems(this, p)); // 최종 탈락 순간에 한 번만 수집 (감금만으로는 드롭 없음)
    if (killer && killer !== p && !this.isAlly(killer, p)) killer.kills++;
    this.emit({ e: 'elim', pid: p.id, by: killer ? killer.id : null, reason, x: p.x, y: p.y });
  }

  resolveContacts() {
    const trapped = this.players.filter(p => p.state === 'trapped');
    if (!trapped.length) return;
    const actives = this.players.filter(p => p.state === 'alive' && !p.air && !p.rideOn); // 공중·머리 위에 있는 동안은 접촉 판정 없음
    const decisions = [];
    for (const t of trapped) {
      let rescuer = null, killer = null;
      for (const a of actives) {
        if (Math.abs(a.x - t.x) >= CONFIG.CONTACT_DIST || Math.abs(a.y - t.y) >= CONFIG.CONTACT_DIST) continue;
        if (this.isAlly(a, t)) { rescuer = rescuer || a; } else { killer = killer || a; }
      }
      if (rescuer) decisions.push(['rescue', t, rescuer]);      // 아군 구출 우선
      else if (killer) decisions.push(['kill', t, killer]);
      else if (this.now >= t.trapEnd) decisions.push(['timeout', t, null]);
    }
    for (const [kind, t, other] of decisions) {
      if (kind === 'rescue') {
        t.state = 'alive';
        t.invUntil = Math.max(t.invUntil, this.now + CONFIG.RESCUE_INVINCIBLE_MS);
        other.rescues++;
        this.emit({ e: 'rescue', pid: t.id, by: other.id });
      } else if (kind === 'kill') {
        this.eliminate(t, other, 'pop');
      } else {
        const owner = this.byId.get(t.trapBy);
        this.eliminate(t, owner && owner !== t && !this.isAlly(owner, t) ? owner : null, 'timeout');
      }
    }
  }

  checkEnd() {
    if (this.phase === 'ended') return;
    const alive = this.players.filter(p => p.state !== 'dead'); // 감금 상태도 생존자
    const timeUp = this.phase === 'playing' && this.now >= this.matchEnd;

    if (this.teamMode) {
      const teams = [...new Set(alive.map(p => p.team))];
      if (teams.length === 0) return this.finish('draw', [], null);
      if (teams.length === 1) return this.finish('win', alive.map(p => p.id), teams[0]);
      if (timeUp) {
        const counts = {};
        for (const p of alive) counts[p.team] = (counts[p.team] || 0) + 1;
        const max = Math.max(...Object.values(counts));
        const top = Object.keys(counts).filter(t => counts[t] === max);
        if (top.length === 1) return this.finish('win', alive.filter(p => p.team === top[0]).map(p => p.id), top[0]);
        return this.finish('draw', [], null);
      }
    } else {
      if (alive.length === 0) return this.finish('draw', [], null);
      if (alive.length === 1 && this.players.length > 1) return this.finish('win', [alive[0].id], null);
      if (timeUp) {
        if (alive.length === 1) return this.finish('win', [alive[0].id], null);
        return this.finish('draw', [], null);
      }
    }
  }

  finish(outcome, winnerIds, winnerTeam) {
    this.phase = 'ended';
    Gimmicks.stopGimmick(this); // 승패 확정 즉시 기믹·타이머 중단
    const ranks = this.computeRanks(outcome, winnerIds);
    this.result = {
      outcome, winnerIds, winnerTeam, mapId: this.mapId, mode: this.mode,
      players: this.players.map(p => ({
        id: p.id, nick: p.nick, team: p.team, isBot: p.isBot,
        rank: ranks.get(p.id), kills: p.kills, rescues: p.rescues, alive: p.state !== 'dead'
      })).sort((a, b) => a.rank - b.rank)
    };
    this.emit({ e: 'end' });
  }

  computeRanks(outcome, winnerIds) {
    const ranks = new Map();
    const win = new Set(winnerIds);
    const score = p => win.has(p.id) ? Infinity : (p.state !== 'dead' ? this.now + 1 : p.elimAt);
    if (this.teamMode) {
      // 팀 단위 순위: 승리팀 → 생존자 수 → 마지막 탈락 시각
      const teams = {};
      for (const p of this.players) {
        const t = teams[p.team] = teams[p.team] || { alive: 0, last: -1, win: false };
        if (p.state !== 'dead') t.alive++;
        t.last = Math.max(t.last, score(p));
        if (win.has(p.id)) t.win = true;
      }
      const key = t => (t.win ? 1e15 : 0) + t.alive * 1e9 + t.last;
      for (const p of this.players) {
        const mine = key(teams[p.team]);
        let r = 1;
        for (const k in teams) if (key(teams[k]) > mine) r++;
        ranks.set(p.id, r);
      }
      return ranks;
    }
    for (const p of this.players) {
      const s = score(p);
      let r = 1;
      for (const q of this.players) if (score(q) > s) r++; // 동시 탈락은 공동 순위
      ranks.set(p.id, r);
    }
    return ranks;
  }

  // ---------- 직렬화 ----------
  playerState(p) {
    return {
      id: p.id,
      x: p.x, y: p.y, f: p.facing, s: p.state,
      tl: p.state === 'trapped' ? Math.max(0, p.trapEnd - this.now) : 0,
      inv: this.now < p.invUntil ? 1 : 0,
      um: p.umbrella ? 1 : 0, gl: p.glove ? 1 : 0,
      rd: p.ride ? 1 : 0, nd: p.needles, cp: CONST.COUPON_SLOTS.map(t => p.coupons[t]),
      fl: Math.max(0, p.flatUntil - this.now),
      pg: p.rideOn || 0, pt: p.rideOn ? Math.max(0, p.rideUntil - this.now) : 0,
      rs: p.roast, sw: this.now < p.slowUntil ? 1 : 0, // sw = 구워져 느려진 상태 ('sl'은 삭제된 슬롯 선택 기능 키라 사용하지 않음)
      kb: p.kbx || p.kby ? 1 : 0,
      air: p.air ? p.air.phase : 0,
      st: Math.max(0, p.stunUntil - this.now),
      fz: Math.max(0, (p.frozenUntil || 0) - this.now),
      mb: p.maxBalloons, pw: p.power, sp: p.speed, ms: Math.round(this.speedOf(p) * 100) / 100,
      cn: p.connected ? 1 : 0
    };
  }

  snapshot() {
    const balloons = [];
    for (const b of this.balloonAt.values()) balloons.push([b.id, b.x, b.y, Math.max(0, b.explodeAt - this.now), b.owner]);
    const items = [];
    for (const it of this.items.values()) items.push(it.n > 1 ? [it.id, it.x, it.y, it.type, it.n] : [it.id, it.x, it.y, it.type]);
    return {
      t: this.now,
      ph: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.countdownEnd - this.now) : 0,
      tl: this.timeLeft(),
      p: this.players.map(p => this.playerState(p)),
      b: balloons,
      it: items,
      g: Gimmicks.gimmickSnapshot(this),
      mv: [...this.movables.values()].map(m => [m.id, m.x, m.y]),
      ih: Items.stillHidden(this) // 아직 등장하지 않은 신규 아이템 수
    };
  }

  // 경기 시작/재동기화용 전체 상태 (고정 맵 정보 포함)
  fullState() {
    const flames = [];
    for (const [k, f] of this.flames) flames.push([k % this.W, Math.floor(k / this.W), Math.max(0, f.until - this.now)]);
    return {
      mapId: this.mapId, mode: this.mode, seed: this.seed, rideType: this.rideType,
      // 이동형 구조물 종류는 경기 중 바뀌지 않으므로 시작 시 한 번만 보낸다 (스냅샷에는 위치만)
      movTypes: Object.fromEntries([...this.movables.values()].map(m => [m.id, m.type])),
      W: this.W, H: this.H,
      blocks: this.blocks,
      players: this.players.map(p => ({ id: p.id, nick: p.nick, team: p.team, isBot: p.isBot, kills: p.kills })),
      flames,
      snap: this.snapshot()
    };
  }
}

module.exports = { Game, mulberry32, pickStarts, assignStarts };
