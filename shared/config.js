/*
 * 크레이지 집현동 - 공통 설정 파일
 * 능력치, 아이템 확률, 경기 시간, 기믹 주기 등 모든 밸런스 수치를 이곳에서 변경합니다.
 * 서버(Node.js)와 브라우저 양쪽에서 동일하게 사용됩니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_CONFIG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    // ---- 서버/네트워크 ----
    MAX_MEMBERS: 6,            // 참가자 + 관전자 + 재접속 예약 슬롯 합계 상한
    MAX_PARTICIPANTS: 6,       // 경기 참가 캐릭터 상한 (AI 포함)
    TICK_RATE: 30,             // 서버 시뮬레이션 초당 횟수
    SNAPSHOT_RATE: 20,         // 서버 상태 전송 초당 횟수
    RECONNECT_GRACE_MS: 30000, // 재접속 허용 시간
    INTERP_DELAY_MS: 100,      // 다른 캐릭터 위치 보간 지연

    // ---- 맵 ----
    // 외곽 벽을 제외한 구조물 비율: 이동 불가·파괴 불가 / 이동 불가·파괴 가능 / 이동 가능·파괴 가능
    STRUCTURE_RATIO: { fixed: 0.10, block: 0.20, movable: 0.70 },

    // ---- 기본 능력치 ----
    BALLOONS_START: 1,
    BALLOONS_MAX: 5,
    POWER_START: 1,
    POWER_MAX: 5,
    SPEED_START: 3.0,          // 칸/초
    SPEED_MAX: 5.0,
    SPEED_STEP: 0.5,

    // ---- 물풍선 ----
    FUSE_MS: 3000,
    FLAME_MS: 500,
    TRAP_MS: 6000,
    TRAP_SPEED_RATIO: 0.2,
    RESCUE_INVINCIBLE_MS: 1500,
    UMBRELLA_GRACE_MS: 600,    // 우산 방어 직후 같은 물줄기에 재피격되지 않도록 하는 짧은 보호시간
    HITBOX: 0.6,               // 캐릭터 실제 충돌 범위 (타일 단위)
    CONTACT_DIST: 0.6,         // 구출/탈락 접촉 판정 거리

    // ---- 경기 ----
    COUNTDOWN_MS: 3000,
    MATCH_MS: 180000,
    HURRY_MS: 30000,           // 종료 임박 안내 시점 (남은 시간)
    RESULT_MS: 5000,

    // ---- 아이템: 한 판의 신규 아이템 총량을 미리 정하고, 파괴 가능한 구조물에 무작위 배정 ----
    ITEM_POOL_6: {      // 6인 기준 종류별 수량 (기본 63 + 쿠폰 27 = 90)
      balloon: 15, water: 11, coffee: 14, needle: 5, umbrella: 6, glove: 6, ride: 6,
      coupon_throw: 8, coupon_piggy: 6, coupon_roast: 7, coupon_flat: 6
    },
    ITEM_TOTALS: { 2: 40, 3: 55, 4: 70, 5: 80, 6: 90 }, // 참가 인원(AI 포함)별 신규 아이템 총량
    DROP_COUNT_WEIGHTS: [20, 40, 30, 10], // 구조물 하나에서 나오는 개수 0/1/2/3개 기준 확률(%)
    LATE_SPAWN_MS: 60000, // 종료 60초 전부터 아직 나오지 않은 아이템을 빈 바닥에 순차 생성
    ITEM_FIELD_MS: 30000,
    NEEDLE_MAX: 2,      // 압정 최대 보유
    COUPON_MAX: { coupon_throw: 3, coupon_piggy: 3, coupon_roast: 3, coupon_flat: 1 },
    COUPON_CD_MS: 1000,       // 쿠폰 공통 쿨타임
    COUPON_SAME_CD_MS: 3000,  // 같은 쿠폰 재사용 쿨타임
    DEATH_SCATTER_HALF: 5,    // 탈락 시 흩뿌리기: 탈락 위치 중심 가로·세로 ±5칸(약 10x10) 안의 빈 칸에 무작위
    DEATH_SCATTER_LAND_MS: 450, // 흩뿌린 아이템이 착지해 획득 가능해지기까지
    RIDE_BOOST: 2.0,    // 탈것 이동속도 배율 (현재 이동속도의 2배, 아메리카노 반영, 중첩 없음)
    RIDE_SPEED_MAX: 10, // 탈것 탑승 시 최대 이동속도 (칸/초)
    MOVE_SUBSTEP: 0.2,  // 빠른 이동 시 한 번에 판정하는 최대 이동 거리(칸) — 벽·물풍선·아이템 건너뛰기 방지
    RIDE_BREAK_INV_MS: 1500,
    KICK_REACH: 0.85,   // 물풍선/구조물에 '닿았다'고 보는 진행축 거리
    ALIGN_TOL: 0.3,     // 진행 방향 정렬 허용 오차

    // ---- 마시멜로끼리 충돌 (말랑한 튕김) ----
    BUMP: {
      DIST: 0.62,          // 두 마시멜로 중심 사이가 이보다 가까우면 충돌 (칸)
      BASE: 2.6,           // 기본 반동 속도 (칸/초)
      SPEED_K: 0.55,       // 접근 속도 1칸/초당 추가 반동
      MAX: 7,              // 반동 속도 상한
      FRICTION: 9,         // 반동 감속 (클수록 빨리 멈춤, 1/초)
      STOP: 0.35,          // 이 속도 아래면 반동 종료
      PAIR_COOLDOWN_MS: 320, // 같은 두 캐릭터의 반동·효과음 재발생 최소 간격 (떨림·무한 반동·중복 재생 방지)
      RIDE_MULT: 1.5,      // 탈것 탑승자가 끼면 반동 배율
      CONTROL_LOCK_MS: 160   // 튕겨난 직후 조작이 반동을 덮어쓰지 않는 시간
    },

    // ---- 1 냅다 던지기 쿠폰 ----
    THROW: {
      RANGE: 2,            // 대상 탐색 범위 (칸)
      DIST: 3.5,           // 던지는 거리 (칸)
      GRAB_MS: 260,        // 붙잡아 들어 올리는 시간
      FLY_MS: 520,         // 첫 비행(가장 높은 포물선)
      BOUNCES: 3,          // 바닥 반동 횟수 (2~3)
      BOUNCE_MS: 240,      // 첫 반동 길이 (이후 반동은 점점 짧아짐)
      ROLL_MS: 300,        // 마지막에 데굴데굴 구르는 시간
      WALL_LOSS: 0.5,      // 벽에 부딪혀 튕길 때 남은 이동 거리 배율
      STUN_MS: 2000,       // 착지 후 어지러움(스턴) 시간: 이동·물풍선 설치 불가
      PROTECT_MS: 2000,    // 기절이 끝난 뒤 다시 던져지지 않는 보호 시간
      HIT_PUSH: 4.5        // 던져진 마시멜로에 부딪힌 마시멜로가 밀려나는 속도 (칸/초)
    },

    // ---- 2 어부바 쿠폰 ----
    PIGGY: {
      RANGE: 2,            // 올라탈 대상 탐색 범위 (칸)
      MS: 10000,           // 머리 위에 얹혀 있는 시간
      DISMOUNT_INV_MS: 1500 // 아래 마시멜로가 물줄기에 맞아 내려올 때 위 마시멜로의 무적 시간
    },

    // ---- 3 노릇노릇 쿠폰 ----
    ROAST: {
      RANGE: 2,            // 토치질 대상 탐색 범위 (칸)
      MAX_LEVEL: 3,        // 탄 정도 단계 (맞을 때마다 +1, 경기 끝까지 색 유지)
      SLOW_MS: 5000,       // 맞은 뒤 이동속도 감소 시간 (추가로 맞으면 갱신)
      SLOW_BY_LEVEL: [0.85, 0.70, 0.55] // 굽기 단계별 이동속도 배율 (곱셈 중첩 없음)
    },

    // ---- 4 납작해지기 쿠폰 ----
    FLAT: {
      MS: 3000,            // 지속시간
      SPEED: 1.2           // 현재 정상 이동속도의 배율
    },

    // ---- 이동형 구조물 ----
    PUSH_DELAY_MS: 80,      // 접촉 후 첫 밀기까지 (스치기만 해도 밀리는 오작동 방지용 짧은 지연)
    PUSH_INTERVAL_MS: 250,  // 연속 밀기 간격

    // ---- 후반전 특수 기믹 (종료 60초 전부터) ----
    GIMMICK_START_MS: 60000,
    GIMMICK_RETRY_MS: 500,  // 유효 대상이 없을 때 재탐색 간격
    // 점진적 흔적(클라이언트 전용) 상한: 칸 단위 흔적 스프라이트 수 / 정적 레이어에 그려 넣는 횟수
  DECAL_MAX: 140,
  STATIC_DRAW_MAX: 600,

  // ---- 맵별 후반 기믹 (종료 60초 전부터, 각 기믹 독립 작동) ----
  // every: 발동 간격 범위(ms, 범위 안에서 무작위) / windup: 장치가 흔들리는 예고 시간(경고선·문구 없음)
  // 범위 수치는 17x13 맵에 맞춰 요청서 기준값(23x19)의 약 75%로 조정
  GIMMICK_MIN_GAP_MS: 3000,     // 같은 맵의 두 기믹 발동 시작 최소 간격
  GIMMICK_FIRST_MS: 1500,       // 활성화 후 첫 발동까지
  GIMMICKS: {
    office: [
      { id: 'copier', device: 'copier', every: [12000, 16000], windup: 1500, radius: 6 },          // 복합기 오작동: 반경 안 물풍선 즉시 폭발 (요청 8칸)
      { id: 'dispenser', device: 'dispenser', every: [16000, 20000], windup: 1500, radius: 5 }     // 정수기 폭발: 8방향 물줄기 + 반경 안 물풍선 폭발 (요청 6칸)
    ],
    mart: [
      { id: 'fridge', device: 'fridge', every: [22000, 26000], windup: 1500, radius: 7, freezeMs: 2000, immuneMs: 1000 }, // 냉장고 고장: 동결 2초 (요청 10칸)
      { id: 'soda', device: 'soda', every: [12000, 16000], windup: 1500, range: 6 }               // 탄산음료 폭발: 십자 각 6칸 (요청 8칸)
    ],
    cafe: [
      { id: 'mixer', device: 'mixer', every: [16000, 20000], windup: 1000, radius: 3, spinMs: 1000, dist: 3, stunMs: 2000 }, // 폭주 반죽기 (요청 4칸)
      { id: 'oven', device: 'oven', every: [10000, 14000], windup: 1000, range: 5 }                // 오븐 과열: 전방 5칸 굽기 +1 (요청 6칸)
    ],
    xmas: [
      { id: 'snowball', every: [8000, 12000], windup: 0, size: 3, cellsPerSec: 5, push: 6, stunMs: 2000, immuneMs: 1000 } // 거대 눈덩이: 지름 3칸, 초당 5칸
    ]
  },

    // ---- 경기 시작 연출 ----
    REVEAL_MS: 1600,           // 선정된 맵 표시 최소 시간
    LOAD_TIMEOUT_MS: 8000,     // 클라이언트 로딩 완료 대기 상한 (무한 대기 방지)

    // ---- AI ----
    BOT_THINK_MS: 150,         // AI 경로 탐색 주기
    MAX_BOTS: 5,
    DEFAULT_BOTS: 3,           // 1인 플레이 기본 AI 상대 수

    // ---- 빈도 제한 ----
    RATE: {
      input: { capacity: 40, perSec: 40 },
      action: { capacity: 12, perSec: 8 },
      chat: { capacity: 4, perSec: 1 },
      lobby: { capacity: 15, perSec: 6 }
    },
    CHAT_MAX: 100,
    BUBBLE_CHARS: 20,          // 머리 위 말풍선 최대 글자 수 (채팅창은 CHAT_MAX까지)
    BUBBLE_MS: 3000            // 말풍선 표시 시간
  };
});
