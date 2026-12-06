/*
 * 마시멜로 아케이드 - Phaser 게임 화면
 * 서버 권위 상태를 렌더링하고, 본인 캐릭터는 클라이언트 예측 / 다른 캐릭터는 위치 보간을 사용한다.
 */
(function (root) {
  'use strict';
  var A = root.CJ_ART, CFG = root.CJ_CONFIG, CONST = root.CJ_CONST, MOVE = root.CJ_MOVE, MAPS = root.CJ_MAPS, MSG = root.CJ_MSG;
  var T = 48, MX = A.MX, MY = A.MY, R = A.R;
  var HALF = CFG.HITBOX / 2;
  // 맵 확대: 그래픽은 한 칸 48px 기준으로 그리고, 카메라로 1.14배 확대해 화면에서는 한 칸 약 55px로 보이게 한다 (17x13 맵이 화면에 꼭 맞음).
  // 화면 왼쪽 위 (SCREEN_X, SCREEN_Y)에 맵 왼쪽 위가 오도록 기본 스크롤을 맞춘다.
  var ZOOM = 1.14, SCREEN_X = 22, SCREEN_Y = 22;
  var BASE_SX = MX - SCREEN_X / ZOOM, BASE_SY = MY - SCREEN_Y / ZOOM;
  var CHAR_SCALE = 0.93 / R; // 캐릭터 높이 약 1.2타일 (충돌 범위는 설정값 그대로)
  var DIRNAME = { 1: 'up', 2: 'down', 3: 'side', 4: 'side' };
  // 파괴 효과 (구조물 종류별 파편). fx 종류 + 색(파편 tint 텍스처 이름)
  var BLOCK_FX = {
    // 사무실
    paperbox: ['paper', 'paper'], parcel: ['paper', 'confetti'], cabinet1: ['paper', 'key'], copier: ['paper', 'key'],
    drawer: ['paper', 'shard'], monstera: ['leaf', 'soil'], papers: ['paper', 'paper'], storagebox: ['shard', 'paper'], officechair: ['spark', 'shard'],
    // 마트
    tissuepile: ['feather', 'paper'], eggcrate: ['egg', 'shard'], fruitstand: ['food', 'leaf'], milkcrate: ['drop', 'shard'],
    snackrack: ['confetti', 'food'], grocerybox: ['food', 'paper'],
    // 카페·베이커리
    floursack: ['puff', 'puff'], beanbox: ['bean', 'paper'], breadstand: ['crumb', 'paper'], cakestand: ['cream', 'food'],
    cookiebox: ['crumb', 'confetti'], cafetable: ['crumb', 'drop'],
    // 크리스마스
    giftbox: ['ribbon', 'confetti'], decobox: ['star', 'shard'], snowman: ['snow', 'carrot'], candycane: ['candy', 'star'],
    wintergift: ['ribbon', 'confetti'], ornamentbox: ['shard', 'star']
  };
  // 남는 파편(바닥에 잠깐 머물다 정적 흔적으로 전환되는 조각) 종류
  var DEBRIS = { paper: 1, leaf: 1, soil: 1, shard: 1, confetti: 1, food: 1, crumb: 1, bean: 1, snow: 1, candy: 1, egg: 1, feather: 1, key: 1, carrot: 1, ribbon: 1, cream: 1 };
  var FOOD = ['#FF6B6B', '#FFA52E', '#8ED16A', '#F2725B', '#FFD45C'];
  var CRUMB = ['#E6A55E', '#F2C98A', '#D98C46', '#FFE2A8', '#C27A3A'];
  var BEAN = ['#6E4732', '#8A5A3C', '#5A3A2A', '#7A4E36', '#6E4732'];
  var PARTY = ['#FF6FB5', '#5FD3FF', '#FFE66B', '#9DFF7A', '#B794FF'];

  // GPU 가속이 없는 사무실 PC에서는 소프트웨어 WebGL(SwiftShader 등)이 Canvas보다 훨씬 느리다.
  function pickRenderer() {
    var q = location.search;
    if (/renderer=canvas/.test(q)) return Phaser.CANVAS;
    if (/renderer=webgl/.test(q)) return Phaser.WEBGL;
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return Phaser.CANVAS;
      var info = gl.getExtension('WEBGL_debug_renderer_info');
      var name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(name)) return Phaser.CANVAS;
      return Phaser.AUTO;
    } catch (e) { return Phaser.CANVAS; }
  }

  function px(x) { return MX + x * T + T / 2; }
  function py(y) { return MY + y * T + T / 2; }

  var G = {
    scene: null, ready: false, pendingInit: null, gfx: 'normal',
    hooks: {}, // main.js 콜백: input(), canControl(), send(ev, data), onLocal(...)
    boot: function (parent, hooks) {
      G.hooks = hooks;
      var config = {
        type: pickRenderer(), // WebGL 불가 또는 소프트웨어 WebGL이면 Canvas로 대체
        parent: parent, width: 976, height: 758, // 맵 영역만 캔버스로 (우측 패널·하단 줄은 HTML) → 매 프레임 지우고 그리는 픽셀 수 감소
        backgroundColor: '#FFF7EA',
        scale: { mode: Phaser.Scale.NONE },
        render: { antialias: true, powerPreference: 'default', transparent: false }, // 불투명 캔버스가 합성 비용이 낮음
        fps: { target: 60, smoothStep: true },
        input: { keyboard: false, mouse: false, touch: false, gamepad: false },
        audio: { noAudio: true },
        banner: false,
        scene: [GameScene]
      };
      G.game = new Phaser.Game(config);
    },
    setup: function (init, myId, onLoaded) {
      if (!G.ready) { G.pendingInit = [init, myId, onLoaded]; return; }
      G.scene.setupWorld(init, myId);
      if (onLoaded) onLoaded(); // 맵 텍스처/객체 생성 완료 → 서버에 로딩 완료 알림
    },
    snap: function (s) { if (G.scene && G.scene.world) G.scene.onSnap(s); },
    events: function (evs) { if (G.scene && G.scene.world) G.scene.onEvents(evs); },
    end: function (result) { if (G.scene && G.scene.world) G.scene.onEnd(result); },
    clear: function () { if (G.scene) G.scene.clearWorld(); },
    setGfx: function (m) { G.gfx = m; },
    bubble: function (id, text, team) { if (G.scene && G.scene.world) G.scene.bubble(id, text, team); },
    // 게임 화면이 아닐 때는 렌더링 루프를 멈춰 저사양 PC 부하를 줄인다
    wantSleep: false,
    sleep: function () { G.wantSleep = true; if (G.ready && G.game.loop.running) G.game.loop.sleep(); },
    wake: function () { G.wantSleep = false; if (G.ready && !G.game.loop.running) G.game.loop.wake(); },
    charCanvas: null
  };

  class GameScene extends Phaser.Scene {
    constructor() { super('game'); }

    create() {
      this.objs = [];
      this.world = null;
      this.pool = { flame: [], fx: [] };
      this.shakeX = 0; this.shakeY = 0;
      this.cameras.main.setOrigin(0, 0).setZoom(ZOOM).setScroll(BASE_SX, BASE_SY);
      this.makeCommonTextures();
      G.scene = this; G.ready = true;
      if (G.pendingInit) { var p = G.pendingInit; G.pendingInit = null; this.setupWorld(p[0], p[1]); if (p[2]) p[2](); }
      if (G.wantSleep) setTimeout(function () { if (G.wantSleep) G.game.loop.sleep(); }, 0);
    }

    tex(key, c) { if (!this.textures.exists(key)) this.textures.addCanvas(key, c); return key; }

    makeCommonTextures() {
      var self = this;
      // 공통 마시멜로: 굽기 단계(0~3) × 발 프레임 + 감정별 눈 (모든 플레이어가 같은 텍스처를 공유)
      [0, 1, 2, 3].forEach(function (lv) { ['idle', 'w1', 'w2'].forEach(function (fr) { self.tex('mm_b' + lv + '_' + fr, A.marshmallowBodyCanvas(fr, null, lv)); }); });
      A.MM_EXPRS.forEach(function (e) { self.tex('mme_' + e, A.marshmallowEyesCanvas(e)); });
      this.tex('dzstar', A.dizzyStarCanvas());
      this.tex('balloon', A.balloonCanvas());
      this.tex('bubble', A.bubbleCanvas());
      ['center', 'arm', 'tip'].forEach(function (k) { self.tex('fl_' + k, A.flameCanvas(k)); });
      Object.keys(CONST.ITEMS).forEach(function (t) { if (t !== 'ride') self.tex('it_' + t, A.itemCanvas(t)); });
      Object.keys(CONST.RIDES).forEach(function (m) { var r = CONST.RIDES[m]; self.tex('it_ride_' + r, A.itemCanvas('ride_' + r)); });
      this.tex('spray', A.sprayCanvas());
      this.tex('glow_blue', A.glowCanvas('#4FC3F7')); this.tex('glow_red', A.glowCanvas('#FF8A5B')); this.tex('glow_white', A.glowCanvas('#FFFFFF'));
      this.tex('um_closed', A.umbrellaCanvas(false)); this.tex('um_open', A.umbrellaCanvas(true)); this.tex('glove', A.gloveCanvas());
      this.tex('snowball', A.snowballCanvas()); this.tex('soda_fx', A.sodaCanvas()); this.tex('heat_fx', A.heatCanvas2()); this.tex('ice', A.iceCanvas()); this.tex('cartrun', A.cartRunCanvas()); this.tex('steam', A.steamCanvas()); this.tex('coffee_fx', A.coffeeCanvas());
      this.tex('warn_blue', A.warnCanvas('#4FA8E8')); this.tex('warn_brown', A.warnCanvas('#B9774A')); this.tex('warn_yellow', A.warnCanvas('#F2A53A')); this.tex('warn_ice', A.warnCanvas('#6E9FD6'));
      ['paper', 'feather', 'star', 'confetti', 'drop', 'spark', 'leaf', 'soil', 'shard', 'puff', 'snow', 'candy', 'egg', 'key', 'carrot', 'ribbon', 'cream'].forEach(function (t) { self.tex('fx_' + t, A.fxCanvas(t)); });
      FOOD.forEach(function (c, i) { self.tex('fx_food_' + i, A.fxCanvas('food', c)); });
      CRUMB.forEach(function (c, i) { self.tex('fx_crumb_' + i, A.fxCanvas('food', c)); });
      BEAN.forEach(function (c, i) { self.tex('fx_bean_' + i, A.fxCanvas('bean', c)); });
      this.tex('shadow', A.shadowCanvas());
      this.tex('ring', A.ringCanvas('#FFD84D'));
      Object.keys(CONST.TEAM_COLORS).forEach(function (t) { self.tex('ring_' + t, A.ringCanvas(CONST.TEAM_COLORS[t])); });
      PARTY.forEach(function (c, i) { self.tex('lit_' + i, A.litCanvas(c)); self.tex('fx_star_' + i, A.fxCanvas('star', c)); self.tex('fx_confetti_' + i, A.fxCanvas('confetti', c)); });
      this.tex('arrow', A.arrowCanvas());
      this.tex('splash_big', A.splashBigCanvas()); this.tex('jet', A.jetCanvas());
    }

    makeMapTextures(mapId, parsed) {
      var self = this;
      this.tex('frame_' + mapId, A.frameCanvas(mapId));
      this.tex('floor_' + mapId, A.floorCanvas(mapId, parsed.W, parsed.H));
      parsed.blockTypes.forEach(function (b) { self.tex('b_' + b, A.blockCanvas(b)); });
      // 현재 맵의 탈것/이동형 구조물만 생성
      var ride = CONST.RIDES[mapId];
      ['down', 'side', 'up'].forEach(function (d) { ['back', 'front'].forEach(function (l) { self.tex('ride_' + ride + '_' + d + '_' + l, A.rideCanvas(ride, d, l)); }); });
      CONST.MOVABLES[mapId].forEach(function (t) { self.tex('mv_' + t, A.blockCanvas(t)); });
      // 점진적 흔적 텍스처 (맵 재질 색, 단계별 몇 가지 변형)
      ['wall', 'floor'].forEach(function (kind) { [1, 2, 3].forEach(function (st) { [0, 1, 2].forEach(function (v) { self.tex('dc_' + mapId + '_' + kind + st + '_' + v, A.decalCanvas(mapId, kind, st, v * 17 + st * 5 + 3)); }); }); });
      this.tex('dc_' + mapId + '_scuff', A.decalCanvas(mapId, 'scuff', 1, 9));
    }

    keep(o) { this.objs.push(o); return o; }

    clearWorld() {
      // 기믹 오브젝트(바닥 효과·경고·청소기)는 별도 목록이라 함께 정리해야 다음 경기/다른 맵에 남지 않는다
      var w = this.world;
      if (w && w.gimmick) { this.gimmickObjs(w.gimmick); if (w.gimmick.roller) w.gimmick.roller.img.destroy(); w.gimmick = null; }
      if (this.cameras && this.cameras.main) this.cameras.main.setScroll(BASE_SX, BASE_SY);
      this.shakeUntil = 0;
      this.tweens.killAll();
      this.time.removeAllEvents();
      this.objs.forEach(function (o) { if (o && o.destroy) o.destroy(); });
      this.objs = [];
      this.pool = { flame: [], fx: [] };
      this.world = null;
    }

    // ------------------------------------------------------------------
    setupWorld(init, myId) {
      this.clearWorld();
      var self = this;
      var parsed = MAPS.parse(init.mapId);
      this.makeMapTextures(init.mapId, parsed);
      var w = this.world = {
        mapId: init.mapId, mode: init.mode, parsed: parsed, W: parsed.W, H: parsed.H,
        walls: parsed.walls, blocks: init.blocks.map(function (r) { return r.slice(); }),
        myId: myId, info: {}, players: {}, balloons: {}, items: {}, blockSprites: [],
        snaps: [], latest: null, me: null, sentDir: -1,
        furn: [], furnByPos: {}, gimmick: null, lastCount: null, ended: false,
        rideType: CONST.RIDES[init.mapId], movables: {}, movTypes: init.movTypes || {}, floats: {},
        // 점진적 흔적: 칸별 단계(최대 3) + 스프라이트(단계 올라가면 텍스처만 교체) / 정적 레이어(밀린 자국·파편)
        dWall: {}, dFloor: {}, dCount: 0, breakNear: {}, staticN: 0
      };
      init.players.forEach(function (p) { w.info[p.id] = p; });

      // 저사양 최적화: 배경은 CSS, 바닥·테두리·구조물·바닥 흔적은 한 장의 정적 레이어(RenderTexture)에 모아 그린다.
      // 매 프레임 그리는 이미지 수가 구조물 수(약 100개)에서 1장으로 줄고, 구조물이 부서지거나 밀릴 때만 다시 그린다.
      var sg = document.getElementById('screen-game'); if (sg) sg.setAttribute('data-map', init.mapId);
      this.cameras.main.setBackgroundColor(A.MAP_THEME[init.mapId].bg1); // 단색 배경 (무늬 없이 가볍게)
      w.LX = MX - A.FRAME_PAD; w.LY = MY - A.FRAME_PAD - 50; // 맨 윗줄 구조물이 위로 솟는 높이만큼 여유
      w.layer = this.keep(this.add.renderTexture(w.LX, w.LY, A.MW + A.FRAME_PAD * 2, A.MH + A.FRAME_PAD * 2 + 58).setOrigin(0, 0).setDepth(-900));
      w.marks = this.make.renderTexture({ x: 0, y: 0, width: A.MW, height: A.MH }, false); // 밀린 자국·파편 누적 (화면에는 레이어를 통해서만 표시)
      this.objs.push(w.marks);
      if (!this.stamp) this.stamp = this.make.image({ x: 0, y: 0, key: 'balloon', add: false });
      w.layerDirty = true; w.layerAt = 0;

      // 고정 가구 (바닥 접촉 Y 기준 깊이 정렬)
      parsed.furniture.forEach(function (f, i) {
        var key = 'f_' + f.type + '_' + f.w + 'x' + f.h + '_' + (i % 2);
        var c = self.textures.exists(key) ? null : A.furnitureCanvas(f.type, f.w, f.h, i % 2);
        if (c) self.tex(key, c);
        var src = self.textures.get(key).getSourceImage();
        // 기울어짐 연출을 위해 기준점을 바닥 중앙에 둠 (화면 위치는 이전과 동일)
        var img = self.keep(self.add_image(MX + f.x * T - src.footX + src.logicalW / 2, MY + (f.y + f.h) * T, key)
          .setOrigin(0.5, src.footY / src.logicalH).setScale(1 / R).setDepth(-850 + (f.y + f.h) * 0.01)); // 구조물은 항상 캐릭터 아래 (이동 중 앞뒤가 바뀌며 끊겨 보이는 현상 방지)
        var fo = { img: img, f: f, x0: img.x, tilt: 0, breaks: 0 };
        for (var fy = f.y; fy < f.y + f.h; fy++) for (var fx = f.x; fx < f.x + f.w; fx++) w.furnByPos[fx + ',' + fy] = fo;
        w.furn.push(fo);
      });

      // 파괴 가능 구조물(고정) 텍스처 준비 — 화면에는 정적 레이어로 그림
      parsed.blockTypes.forEach(function (b) { if (!self.textures.exists('b_' + b)) self.tex('b_' + b, A.blockCanvas(b)); });
      w.staticRT = w.marks;

      // 환경 효과: 카페 커피머신의 김 / 크리스마스 벽난로 불빛 (캐릭터·이동 공간을 가리지 않도록 낮은 투명도)
      var srcType = { cafe: ['coffeemachine'], xmas: ['fireplace'] }[init.mapId];
      if (srcType) {
        var sources = parsed.furniture.filter(function (f) { return srcType.indexOf(f.type) >= 0; });
        this.time.addEvent({ delay: 900, loop: true, callback: function () {
          if (G.gfx === 'low' || !self.world || !sources.length) return;
          var f = sources[Math.floor(Math.random() * sources.length)];
          var sx = MX + (f.x + f.w / 2) * T + (Math.random() - 0.5) * f.w * 16;
          var sy = MY + f.y * T - (A.FURN_H[f.type] || 16) + 8;
          var puff = self.add.image(sx, sy, init.mapId === 'cafe' ? 'fx_puff' : 'fx_spark').setScale(0.6 / R).setAlpha(0).setDepth(MY + (f.y + f.h) * T + 1);
          self.tweens.add({ targets: puff, y: sy - 18, alpha: { from: 0.4, to: 0 }, scale: 1.2 / R, duration: 1400, ease: 'Sine.out', onComplete: function () { puff.destroy(); } });
        } });
      }

      // 이동형 구조물
      (init.snap.mv || []).forEach(function (m) { self.makeMovable(m[0], m[1], m[2]); });

      // 플레이어
      init.players.forEach(function (p) { self.makePlayer(p); });
      // 화염 (재동기화)
      (init.flames || []).forEach(function (f) { self.spawnFlame(f[0], f[1], 'center', 0, f[2]); });
      this.onSnap(init.snap);
      var mine = init.snap.p.find(function (p) { return p.id === myId; });
      w.me = mine ? { x: mine.x, y: mine.y } : null;
    }

    add_image(x, y, key) { return this.add.image(x, y, key); }

    makeBlock(x, y, type) {
      var w = this.world;
      var key = 'b_' + w.parsed.blockTypes[type];
      var src = this.textures.get(key).getSourceImage();
      var img = this.add.image(MX + x * T - src.footX, MY + (y + 1) * T - src.footY, key).setOrigin(0, 0).setScale(1 / R).setDepth(-845 + y * 0.01);
      this.objs.push(img);
      return img;
    }

    makeMovable(id, x, y) {
      var w = this.world, type = w.movTypes[id] || CONST.MOVABLES[w.mapId][0], key = 'mv_' + type;
      if (!this.textures.exists(key)) this.tex(key, A.blockCanvas(type));
      var src = this.textures.get(key).getSourceImage();
      w.movables[id] = { id: id, x: x, y: y, type: type, key: key, fx: src.footX, fy: src.footY, moving: false };
      w.layerDirty = true;
    }
    // 잠깐 쓰는 구조물 스프라이트 (밀리는 중·부서지는 중에만 존재)
    tempStructure(key, x, y) {
      var src = this.textures.get(key).getSourceImage();
      var img = this.add.image(MX + x * T - src.footX, MY + (y + 1) * T - src.footY, key).setOrigin(0, 0).setScale(1 / R).setDepth(MY + (y + 1) * T);
      this.objs.push(img);
      return img;
    }
    dropTemp(img) { var i = this.objs.indexOf(img); if (i >= 0) this.objs.splice(i, 1); img.destroy(); }
    placeMovable(m, x, y, tween) {
      var self = this, w = this.world, ox = m.x, oy = m.y;
      m.x = x; m.y = y;
      if (!tween) { w.layerDirty = true; return; }
      if (m.tmp) { this.tweens.killTweensOf(m.tmp); this.dropTemp(m.tmp); }
      m.moving = true; w.layerDirty = true; // 레이어에서 빼고 임시 스프라이트로 미끄러지는 모습
      var img = m.tmp = this.tempStructure(m.key, ox, oy);
      this.tweens.add({ targets: img, x: MX + x * T - m.fx, y: MY + (y + 1) * T - m.fy, duration: 170, ease: 'Quad.out', onUpdate: function () { img.setDepth(-845 + (img.y + m.fy) * 0.0001); },
        onComplete: function () { if (m.tmp === img) m.tmp = null; self.dropTemp(img); m.moving = false; if (self.world === w) w.layerDirty = true; } });
    }
    // 정적 레이어 다시 그리기: 테두리 → 바닥 → 바닥 흔적 → 자국·파편 → 구조물(아래 줄일수록 나중에)
    redrawLayer() {
      var w = this.world, L = w.layer, st = this.stamp, LX = w.LX, LY = w.LY;
      L.clear();
      L.drawFrame('frame_' + w.mapId, undefined, MX - A.FRAME_PAD - LX, MY - A.FRAME_PAD - LY);
      L.drawFrame('floor_' + w.mapId, undefined, MX - LX, MY - LY);
      for (var k in w.dFloor) {
        var d = w.dFloor[k];
        st.setTexture(d.key).setOrigin(0.5, 0.5).setScale(1 / R).setAlpha(0.85);
        L.draw(st, px(d.x) - LX, py(d.y) - LY);
      }
      st.setAlpha(1);
      L.draw(w.marks, MX - LX, MY - LY);
      var list = [], x, y;
      for (y = 0; y < w.H; y++) for (x = 0; x < w.W; x++) if (w.blocks[y][x] !== null && !(w.breaking && w.breaking[y * w.W + x])) list.push({ key: 'b_' + w.parsed.blockTypes[w.blocks[y][x]], x: x, y: y });
      for (var id in w.movables) { var m = w.movables[id]; if (!m.moving) list.push({ key: m.key, x: m.x, y: m.y }); }
      list.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
      st.setOrigin(0, 0).setScale(1 / R);
      for (var i = 0; i < list.length; i++) {
        var it = list[i], src = this.textures.get(it.key).getSourceImage();
        st.setTexture(it.key);
        L.draw(st, MX + it.x * T - src.footX - LX, MY + (it.y + 1) * T - src.footY - LY);
      }
      w.layerDirty = false; w.layerAt = performance.now();
    }

    makePlayer(p) {
      var w = this.world;
      var cont = this.add.container(0, 0);
      var shadow = this.add.image(0, 2, 'shadow').setScale(1 / R);
      // 팀 마커는 미리 색칠한 텍스처 사용 (Canvas 렌더러는 틴트를 지원하지 않음)
      var ring = this.add.image(0, 2, p.team ? 'ring_' + p.team : 'ring').setScale(1 / R).setVisible(!!p.team); // 팀전에서만 팀 색 링
      var bodyImg = this.add.image(0, 1, 'mm_b0_idle').setOrigin(0.5, 60.8 / A.CH_H).setScale(CHAR_SCALE);
      var eyesImg = this.add.image(0, 1, 'mme_normal').setOrigin(0.5, 60.8 / A.CH_H).setScale(CHAR_SCALE);
      var umbrella = this.add.image(23, -34, 'um_closed').setScale(0.72 / R).setVisible(false); // 몸 뒤에 접힌 우산
      var bubble = this.add.image(0, -24, 'bubble').setScale(1 / R).setVisible(false);
      var ice = this.add.image(0, 1, 'ice').setOrigin(0.5, 60.8 / A.CH_H).setScale(CHAR_SCALE).setVisible(false); // 동결 얼음
      var stars = [0, 1, 2].map(function () { return this.add.image(0, 0, 'dzstar').setScale(1 / R).setVisible(false); }, this);
      var rk = 'ride_' + w.rideType + '_down_';
      var rideBack = this.add.image(0, 1, rk + 'back').setOrigin(0.5, 60.8 / A.CH_H).setScale(CHAR_SCALE).setVisible(false);
      var rideFront = this.add.image(0, 1, rk + 'front').setOrigin(0.5, 60.8 / A.CH_H).setScale(CHAR_SCALE).setVisible(false);
      cont.add([shadow, ring, umbrella, rideBack, bodyImg, eyesImg, rideFront, ice, bubble].concat(stars));
      var label = this.add.text(0, 0, p.nick, {
        fontFamily: 'Jua, Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fontSize: '13px', resolution: 2,
        color: '#FFFFFF', backgroundColor: p.id === w.myId ? 'rgba(255,125,154,0.9)' : 'rgba(60,45,90,0.7)', padding: { x: 6, y: 2 }
      }).setOrigin(0.5, 1).setDepth(9000);
      var timer = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#1E7FD0', stroke: '#FFFFFF', strokeThickness: 4, resolution: 2 }).setOrigin(0.5, 1).setDepth(9002).setVisible(false);
      var arrow = null;
      if (p.id === w.myId) {
        arrow = this.add.image(0, 0, 'arrow').setScale(1 / R).setDepth(9001);
      }
      [cont, label, timer].forEach(this.keep.bind(this));
      if (arrow) this.objs.push(arrow);
      w.players[p.id] = {
        id: p.id, info: p, cont: cont, body: bodyImg, eyes: eyesImg, stars: stars, sq: { x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0 }, hop: 0, rideBack: rideBack, rideFront: rideFront, shadow: shadow, ring: ring, umbrella: umbrella, bubble: bubble, ice: ice, label: label, timer: timer, arrow: arrow,
        rx: null, ry: null, lastX: 0, lastY: 0, facing: 2, state: 'alive', walkT: 0, moving: false,
        blinkAt: 2000 + Math.random() * 3000, deadAt: 0, winner: false, trapLeft: 0, inv: 0
      };
    }

    // ------------------------------------------------------------------
    onSnap(s) {
      var w = this.world, self = this;
      w.snaps.push({ t: performance.now(), s: s });
      if (w.snaps.length > 30) w.snaps.shift();
      w.latest = s;
      // 플레이어 상태
      s.p.forEach(function (ps) {
        var pv = w.players[ps.id];
        if (!pv) return;
        if (ps.s === 'dead' && pv.state !== 'dead') { pv.deadAt = performance.now(); }
        if (ps.s === 'trapped' && pv.state !== 'trapped') pv.trapAt0 = performance.now();
        if (ps.s === 'alive' && pv.state === 'trapped') pv.reliefUntil = performance.now() + 900; // 구출/탈출: 안도하는 표정
        if (pv.wasStun && !ps.st && ps.s === 'alive') self.setFace(pv, 'angry', 900); // 기절에서 깨어나면 잠깐 화난 눈
        pv.wasStun = ps.st > 0;
        pv.state = ps.s; pv.trapLeft = ps.tl; pv.trapAt = performance.now(); pv.inv = ps.inv; pv.serverFacing = ps.f;
        pv.hasUmbrella = !!ps.um && ps.s !== 'dead';
        pv.riding = !!ps.rd && ps.s !== 'dead';
      });
      // 물풍선 동기화
      var seen = {};
      s.b.forEach(function (b) {
        seen[b[0]] = 1;
        var bs = w.balloons[b[0]];
        if (!bs) bs = self.makeBalloon(b[0], b[1], b[2]);
        bs.explodeAt = performance.now() + b[3];
        if (!bs.moving && (bs.cx !== b[1] || bs.cy !== b[2])) { bs.cx = b[1]; bs.cy = b[2]; bs.img.setPosition(px(b[1]), py(b[2])); }
      });
      Object.keys(w.balloons).forEach(function (id) { if (!seen[id]) self.removeBalloon(id); });
      // 아이템 동기화
      var seenI = {};
      s.it.forEach(function (it) { seenI[it[0]] = 1; var o = w.items[it[0]]; if (!o) self.makeItem(it[0], it[1], it[2], it[3], false, it[4] || 1); else if ((it[4] || 1) !== o.n) self.setItemCount(o, it[4] || 1); });
      Object.keys(w.items).forEach(function (id) { if (!seenI[id]) self.removeItem(id, false); });
      // 이동형 구조물 (서버 확정 위치)
      if (s.mv) {
        var seenM = {};
        s.mv.forEach(function (m) { seenM[m[0]] = 1; var o = w.movables[m[0]]; if (!o) self.makeMovable(m[0], m[1], m[2]); else if (!o.moving && (o.x !== m[1] || o.y !== m[2])) self.placeMovable(o, m[1], m[2], true); });
        Object.keys(w.movables).forEach(function (id) { if (!seenM[id]) { delete w.movables[id]; w.layerDirty = true; } });
      }
      // 기믹
      this.updateGimmick(s.g);
      // 카운트다운
      if (s.ph === 'countdown') {
        var n = Math.ceil(s.cd / 1000);
        if (n !== w.lastCount && n >= 1 && n <= 3) { w.lastCount = n; G.hooks.announce(String(n), null, 'big'); root.CJ_AUDIO.sfx('count'); }
      }
    }

    makeBalloon(id, x, y) {
      var w = this.world;
      var img = this.add.image(px(x), py(y), 'balloon').setOrigin(0.5, 0.82).setScale(0.95 / R).setDepth(py(y) - 1);
      this.objs.push(img);
      var b = w.balloons[id] = { id: id, img: img, cx: x, cy: y, explodeAt: performance.now() + CFG.FUSE_MS, moving: false, born: performance.now() };
      return b;
    }
    removeBalloon(id) {
      var b = this.world.balloons[id];
      if (!b) return;
      this.tweens.killTweensOf(b.img);
      b.img.destroy();
      delete this.world.balloons[id];
    }

    // from/ms: 탈락자 주변으로 흩뿌려지는 아이템 (포물선으로 날아가 착지)
    makeItem(id, x, y, type, pop, n, from, ms) {
      var w = this.world, self = this;
      var img = this.add.image(px(x), py(y) + 4, type === 'ride' ? 'it_ride_' + w.rideType : 'it_' + type).setOrigin(0.5, 0.86).setScale(0.95 / R).setDepth(py(y) - 2);
      this.objs.push(img);
      var it = w.items[id] = { img: img, x: x, y: y, type: type, phase: Math.random() * 6, n: 1, badge: null, flying: false };
      if (n > 1) this.setItemCount(it, n);
      if (from) {
        it.flying = true;
        var sx = px(from[0]), sy = py(from[1]) - 20, tx = px(x), ty = py(y) + 4, o = { t: 0 };
        var h = 46 + Math.random() * 22, dur = Math.max(250, ms || 450);
        img.setPosition(sx, sy).setDepth(9100).setScale(0.6 / R);
        this.tweens.add({ targets: o, t: 1, duration: dur, ease: 'Sine.inOut', onUpdate: function () {
          img.setPosition(sx + (tx - sx) * o.t, sy + (ty - sy) * o.t - Math.sin(o.t * Math.PI) * h).setScale((0.6 + 0.35 * o.t) / R);
        }, onComplete: function () {
          it.flying = false; img.setDepth(py(y) - 2);
          self.tweens.add({ targets: img, scaleY: 0.75 / R, duration: 80, yoyo: true }); // 통통 착지
        } });
        return;
      }
      if (pop) { img.setScale(0.2 / R); this.tweens.add({ targets: img, scale: 0.95 / R, duration: 260, ease: 'Back.out' }); }
    }
    setItemCount(it, n) {
      it.n = n;
      if (n <= 1) { if (it.badge) { it.badge.destroy(); it.badge = null; } return; }
      if (!it.badge) {
        it.badge = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#FFFFFF', backgroundColor: 'rgba(255,111,145,0.95)', padding: { x: 4, y: 1 } }).setOrigin(0.5).setDepth(9060);
        this.objs.push(it.badge);
      }
      it.badge.setText('×' + n);
    }
    removeItem(id, sparkle) {
      var it = this.world.items[id];
      if (!it) return;
      if (sparkle) this.burst(px(it.x), py(it.y) - 10, 'spark', 5, 0xFFFFFF);
      this.tweens.killTweensOf(it.img);
      it.img.destroy();
      if (it.badge) it.badge.destroy();
      delete this.world.items[id];
    }

    // ------------------------------------------------------------------
    onEvents(evs) {
      var w = this.world, self = this, me = w.myId, AU = root.CJ_AUDIO, M = MSG.maps[w.mapId];
      evs.forEach(function (e) {
        switch (e.e) {
          case 'start':
            G.hooks.announce(MSG.countdown[3], M.start, 'big', 'info');
            AU.sfx('go');
            break;
          case 'place': {
            var b = w.balloons[e.id] || self.makeBalloon(e.id, e.x, e.y);
            b.img.setScale(0.5 / R);
            self.tweens.add({ targets: b.img, scale: 0.95 / R, duration: 280, ease: 'Back.out' });
            var pv = w.players[e.owner]; if (pv) { pv.hop = 220; self.squash(pv, 0, 1, 1.4); } // 물풍선 설치: 몸이 순간적으로 들썩
            AU.sfx('place');
            break;
          }
          case 'boom':
            self.removeBalloon(e.id);
            self.explode(e);
            self.boomMarks(e);
            AU.sfx('boom');
            break;
          case 'block': {
            var bt = w.blocks[e.y][e.x];
            w.blocks[e.y][e.x] = null; w.layerDirty = true;
            if (bt !== null && G.gfx !== 'low') { // 부서지는 순간만 임시 스프라이트로 납작해지며 사라짐
              var s = self.tempStructure('b_' + w.parsed.blockTypes[bt], e.x, e.y);
              self.tweens.add({ targets: s, alpha: 0, scaleY: 0.4 / R, y: s.y + 14, duration: 180, onComplete: function () { self.dropTemp(s); } });
            }
            self.breakFx(e.x, e.y, w.parsed.blockTypes[e.type]);
            AU.sfx('block');
            break;
          }
          case 'item': if (!w.items[e.id]) self.makeItem(e.id, e.x, e.y, e.type, true, e.n || 1, e.from, e.ms); break;
          case 'itemN': { var iN = w.items[e.id]; if (iN) self.setItemCount(iN, e.n); break; }
          case 'scatter': if (e.n) { self.burst(px(e.x), py(e.y) - 20, 'star', 6, null); AU.sfx('pickup'); } break;
          case 'itemGone': self.removeItem(e.id, false); break;
          case 'pickup': {
            self.removeItem(e.id, true);
            var nm = e.type === 'ride' ? MSG.rides[e.ride || w.rideType] : MSG.items[e.type].name;
            self.playerText(e.pid, MSG.format(MSG.pickup, { name: nm }), e.type === 'ride' ? '#9B5CF0' : '#FF6F91');
            if (e.type === 'ride' && w.players[e.pid]) w.players[e.pid].hopUntil = performance.now() + 500; // 통통 뛰며 탑승
            if (e.pid === me) AU.sfx('pickup');
            if (w.players[e.pid]) self.setFace(w.players[e.pid], 'star', 700); // 기대: 별 눈
            break;
          }
          case 'rideBreak':
            self.playerText(e.pid, MSG.rideBreak, '#5B6B8A');
            self.burstAtPlayer(e.pid, 'spark', 8);
            if (w.players[e.pid]) w.players[e.pid].riding = false;
            AU.sfx('helmet');
            if (e.pid === me) self.shake(3.5, 170);
            break;
          case 'mmove': { var mo = w.movables[e.id]; if (mo) self.placeMovable(mo, e.to[0], e.to[1], true); self.scuff(e.from, e.to); AU.sfx('push'); break; }
          case 'mbump': break; // (저사양 최적화) 막힌 구조물 흔들림 연출 생략
          case 'mbreak': { // 가벼운 소품이 물줄기에 부서짐
            var mbk = w.movables[e.id];
            if (mbk) {
              delete w.movables[e.id]; w.layerDirty = true;
              if (mbk.tmp) { self.tweens.killTweensOf(mbk.tmp); self.dropTemp(mbk.tmp); }
              if (G.gfx !== 'low') { var mi = self.tempStructure(mbk.key, mbk.x, mbk.y); self.tweens.add({ targets: mi, alpha: 0, scaleY: 0.4 / R, y: mi.y + 14, duration: 180, onComplete: function () { self.dropTemp(mi); } }); }
            }
            self.breakFx(e.x, e.y, e.type);
            AU.sfx('block');
            break;
          }
          case 'mgone': { if (w.movables[e.id]) { delete w.movables[e.id]; w.layerDirty = true; } break; }
          case 'trap':
            if (e.pid === me) { G.hooks.announce(null, MSG.trapped, 'mid', 'info'); }
            AU.sfx('trap');
            break;
          case 'rescue':
            if (e.by === me) G.hooks.announce(null, MSG.rescued, 'mid', 'good');
            AU.sfx('rescue');
            self.burstAtPlayer(e.pid, 'drop', 10);
            break;
          case 'escape':
            if (e.pid === me) G.hooks.announce(null, MSG.escaped, 'mid', 'good');
            AU.sfx(e.flat ? 'flat' : 'escape');
            self.burstAtPlayer(e.pid, 'drop', 10);
            break;
          case 'flat': { var fv = w.players[e.pid]; if (fv) { self.squash(fv, 0, 1, 3); self.setFace(fv, 'joy', 500); } if (!e.escape) AU.sfx('flat'); if (e.pid === me) G.hooks.announce(null, MSG.flatOn, 'mid', 'info'); break; }
          case 'flatEnd': { var fe = w.players[e.pid]; if (fe) { fe.hop = 220; self.stretch(fe, 0, 1, 3.2); self.setFace(fe, 'surprised', 500); } self.playerText(e.pid, MSG.flatEnd, '#4FA8E8'); AU.sfx('unflat'); break; }
          case 'wallhit': { self.wallMark(e.x, e.y, e.dx, e.dy, 1); if (e.pid === me) self.shake(3, 160); break; }
          case 'rpush': { var rp = w.players[e.pid]; if (rp) { self.squash(rp, e.dx, e.dy, 3); self.setFace(rp, 'surprised', 500); } if (e.pid === me) self.shake(2, 110); break; }
          case 'elim':
            self.burst(px(e.x), py(e.y) - 22, 'drop', 14, null);
            if (e.pid === me) { G.hooks.announce(null, MSG.eliminated, 'mid', 'warn'); G.hooks.onSpectate(); }
            AU.sfx('elim');
            break;
          case 'umbrella': self.umbrellaPop(e.pid); AU.sfx('umbrella'); break;
          case 'use': {
            var uv = w.players[e.pid];
            if (e.slot) { AU.sfx('coupon'); if (uv) self.setFace(uv, 'joy', 600); self.playerText(e.pid, MSG.items[e.type].short + '!', '#FF6F91'); }
            else if (e.type === 'glove') { self.glovePunch(e.pid, e.x, e.y); AU.sfx('poing'); }
            else AU.sfx('use');
            break;
          }
          case 'bump': { // 말랑한 마시멜로끼리 충돌: 접촉 방향으로 눌렸다 복원 + '따요옹!'
            var ba = w.players[e.a], bb = w.players[e.b], sf = Math.min(4.2, 1.2 + e.f * 0.38);
            if (ba) { self.squash(ba, e.nx, e.ny, sf); self.setFace(ba, 'tense', 380); ba.sq.vr -= e.nx * 90; }
            if (bb) { self.squash(bb, e.nx, e.ny, sf); self.setFace(bb, 'tense', 380); bb.sq.vr += e.nx * 90; }
            var nowB = performance.now();
            if (nowB - (w.lastBoing || 0) > 90) { w.lastBoing = nowB; AU.sfx('boing', Math.min(1, 0.55 + e.f / 10)); } // 효과음 중복 재생 방지
            if (e.ride) { [ba, bb].forEach(function (v) { if (v) self.squash(v, e.nx, e.ny, 1.4); }); self.burst(px((ba || bb || { rx: 0 }).rx || 0), py((ba || bb || { ry: 0 }).ry || 0) - 20, 'star', 4, null); }
            if (e.a === me || e.b === me) { if (e.ride) self.shake(3 + Math.random(), 150 + Math.random() * 50); else self.shake(1 + Math.random(), 80 + Math.random() * 40); } // 직접 부딪힌 본인 화면만
            break;
          }
          case 'grab': {
            var gv = w.players[e.pid];
            if (gv) { gv.throwT0 = null; gv.lastArc = null; gv.spin = 0; gv.mixer = e.by === 'mixer'; self.squash(gv, 0, 1, -2.4); }
            AU.sfx('grab');
            if (e.pid === me) G.hooks.announce(null, MSG.grabbed, 'mid', 'warn');
            break;
          }
          case 'throw': {
            var tv = w.players[e.pid];
            if (tv) { tv.throwT0 = performance.now() + CFG.INTERP_DELAY_MS; tv.throwDir = (e.dx || e.dy) < 0 ? -1 : 1; tv.lastArc = 0; }
            AU.sfx('throw');
            break;
          }
          case 'tbounce': { var bv = w.players[e.pid]; if (bv) { self.squash(bv, 1, 0, 3); bv.throwDir = -(bv.throwDir || 1); } AU.sfx('boing', 0.7); self.burst(px(e.x), py(e.y) - 18, 'star', 4, null); if (e.wall) self.wallMark(Math.round(e.x), Math.round(e.y), e.dx || 0, e.dy || 0, 1); break; }
          case 'stun': { var sv = w.players[e.pid]; if (sv) { sv.stunAt = performance.now() + CFG.INTERP_DELAY_MS; sv.spin = 0; self.squash(sv, 0, 1, 3.5); } AU.sfx('dizzy'); if (e.pid === me) self.shake(4 + Math.random(), 150 + Math.random() * 50); break; }
          case 'piggy': {
            var pa = w.players[e.pid], pb = w.players[e.on];
            if (pb) { self.squash(pb, 0, 1, 2.6); self.setFace(pb, 'surprised', 700); }
            if (pa) pa.hop = 220;
            AU.sfx('piggy');
            break;
          }
          case 'piggyEnd': { var pe = w.players[e.pid]; if (pe) { pe.hop = 220; if (e.reason === 'hit' || e.reason === 'fall') self.setFace(pe, 'surprised', 600); if (e.reason === 'self') self.setFace(pe, 'joy', 500); } break; }
          case 'roast': {
            var rv = w.players[e.pid];
            if (rv) { self.setFace(rv, 'angry', 1400); self.squash(rv, 0, 1, 2.2); }
            self.burstAtPlayer(e.pid, 'spark', 7); self.burstAtPlayer(e.pid, 'puff', 4);
            AU.sfx('torch');
            if (e.pid === me) G.hooks.announce(null, MSG.roasted, 'mid', 'warn');
            break;
          }
          case 'bmove': self.moveBalloon(e); break;
          case 'gimmick':
            if (e.phase === 'wind') self.deviceWind(e.id, e.ms || 1000);
            if (e.phase === 'fire') { self.gimmickFire(e); if (MSG.gimmicks[e.id]) G.hooks.announceTop(MSG.gimmicks[e.id]); } // 안내는 우측 채팅 패널에만
            break;
          case 'freeze': { var fz = w.players[e.pid]; if (fz) { self.squash(fz, 0, 1, 1.5); } if (e.pid === me) G.hooks.announce(null, MSG.frozen, 'mid', 'info'); break; }
          case 'hurry': G.hooks.announce(null, M.hurry, 'mid', 'warn'); AU.setHurry(true); G.hooks.onHurry(); break;
        }
      });
    }

    explode(e) {
      var self = this;
      var cx = e.x, cy = e.y;
      var maxIn = {};
      e.cells.forEach(function (c) {
        var dx = Math.sign(c[0] - cx), dy = Math.sign(c[1] - cy), d = Math.abs(c[0] - cx) + Math.abs(c[1] - cy);
        var k = dx + ',' + dy;
        if (d > 0 && (!maxIn[k] || maxIn[k] < d)) maxIn[k] = d;
      });
      e.cells.forEach(function (c) {
        var dx = Math.sign(c[0] - cx), dy = Math.sign(c[1] - cy), d = Math.abs(c[0] - cx) + Math.abs(c[1] - cy);
        if (d === 0) { self.spawnFlame(c[0], c[1], 'center', 0, e.ms); return; }
        var ang = dx > 0 ? 0 : dx < 0 ? 180 : dy > 0 ? 90 : -90;
        self.spawnFlame(c[0], c[1], d === maxIn[dx + ',' + dy] ? 'tip' : 'arm', ang, e.ms);
      });
      this.burst(px(cx), py(cy) - 8, 'drop', G.gfx === 'low' ? 3 : 8, null);
    }

    spawnFlame(x, y, kind, ang, ms) {
      var img = this.pool.flame.pop();
      if (!img || !img.scene) { img = this.add.image(0, 0, 'fl_' + kind); this.objs.push(img); }
      img.setTexture('fl_' + kind).setPosition(px(x), py(y)).setAngle(ang).setScale(0.6 / R).setAlpha(1).setVisible(true).setDepth(py(y) - 3);
      var self = this;
      this.tweens.add({ targets: img, scale: 1.02 / R, duration: 90, ease: 'Quad.out' });
      this.tweens.add({ targets: img, alpha: 0, delay: Math.max(0, ms - 170), duration: 170, onComplete: function () { img.setVisible(false); self.pool.flame.push(img); } });
    }

    moveBalloon(e) {
      var b = this.world.balloons[e.id];
      if (!b) return;
      b.moving = true; b.cx = e.to[0]; b.cy = e.to[1];
      this.tweens.killTweensOf(b.img);
      b.img.setScale(0.95 / R);
      var dist = Math.abs(e.to[0] - e.from[0]) + Math.abs(e.to[1] - e.from[1]);
      var dur = e.kind === 'push' ? 200 : 70 * dist + 60;
      var self = this;
      if (e.kind === 'throw') {
        var sx = px(e.from[0]), sy = py(e.from[1]), tx = px(e.to[0]), ty = py(e.to[1]);
        var o = { t: 0 };
        this.tweens.add({ targets: o, t: 1, duration: dur, ease: 'Sine.inOut', onUpdate: function () {
          b.img.setPosition(sx + (tx - sx) * o.t, sy + (ty - sy) * o.t - Math.sin(o.t * Math.PI) * 46);
          b.img.setDepth(9100);
        }, onComplete: function () { b.moving = false; b.img.setDepth(py(b.cy) - 1); self.tweens.add({ targets: b.img, scaleY: 0.75 / R, duration: 70, yoyo: true }); } });
      } else {
        this.tweens.add({ targets: b.img, x: px(e.to[0]), y: py(e.to[1]), duration: dur, ease: e.kind === 'kick' ? 'Quad.out' : 'Sine.inOut',
          onUpdate: function () { b.img.setDepth(b.img.y - 1); }, onComplete: function () { b.moving = false; } });
      }
    }

    burst(x, y, kind, n, tint) {
      if (G.gfx === 'low') n = Math.min(n, 3);
      for (var i = 0; i < n; i++) {
        var img = this.pool.fx.pop();
        if (!img || !img.scene) { img = this.add.image(0, 0, 'fx_' + kind); this.objs.push(img); }
        var tk = kind === 'food' ? 'fx_food_' + (i % FOOD.length) : kind === 'crumb' ? 'fx_crumb_' + (i % CRUMB.length) : kind === 'bean' ? 'fx_bean_' + (i % BEAN.length) : (kind === 'confetti' || (kind === 'star' && !tint)) ? 'fx_' + kind + '_' + (i % PARTY.length) : 'fx_' + kind;
        img.setTexture(tk).setPosition(x, y).setScale((0.6 + Math.random() * 0.5) / R).setAlpha(1).setAngle(Math.random() * 360).setVisible(true).setDepth(9050);
        var a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 26;
        var self = this;
        this.tweens.add({ targets: img, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7 - 10, angle: img.angle + 180, alpha: 0,
          duration: 420 + Math.random() * 260, ease: 'Quad.out', onComplete: function (tw, targets) { targets[0].setVisible(false); self.pool.fx.push(targets[0]); } });
      }
    }
    burstAtPlayer(id, kind, n) {
      var pv = this.world.players[id];
      if (pv && pv.rx != null) this.burst(px(pv.rx), py(pv.ry) - 24, kind, n, null);
    }
    playerText(id, text, color) {
      var w = this.world, pv = w.players[id];
      if (!pv || pv.rx == null) return;
      var n = w.floats[id] = (w.floats[id] || 0) + 1;
      var lift = pv.riding ? (A.RIDE_LIFT[w.rideType] || 0) : 0;
      var t = this.add.text(px(pv.rx), py(pv.ry) - 78 - lift - (n - 1) * 17, text, {
        fontFamily: '"Jua","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif', fontSize: '15px', fontStyle: 'bold',
        color: color, stroke: '#FFFFFF', strokeThickness: 5, resolution: 2 }).setOrigin(0.5).setDepth(9200);
      this.objs.push(t);
      this.burst(px(pv.rx), py(pv.ry) - 40, 'spark', 3, null);
      this.tweens.add({ targets: t, y: t.y - 22, alpha: { from: 1, to: 0 }, duration: 1500, ease: 'Quad.out', onComplete: function () { t.destroy(); w.floats[id] = Math.max(0, (w.floats[id] || 1) - 1); } });
    }
    floatText(x, y, text, color) {
      var t = this.add.text(px(x), py(y) - 40, text, { fontFamily: 'sans-serif', fontSize: '15px', fontStyle: 'bold', color: color, stroke: '#FFFFFF', strokeThickness: 4 }).setOrigin(0.5).setDepth(9200);
      this.objs.push(t);
      this.tweens.add({ targets: t, y: t.y - 26, alpha: 0, duration: 900, ease: 'Quad.out', onComplete: function () { t.destroy(); } });
    }

    // ---------- 점진적 흔적 (클라이언트 전용, 서버 이벤트로만 결정) ----------
    // 벽(맵 경계·고정 가구) 근처 폭발: 긁힘→금→벗겨짐 / 구조물 파괴: 파편 + 바닥 긁힘 / 밀기: 밀린 자국 / 탈것 벽 충돌: 작은 흠집
    isWallCell(x, y) { var w = this.world; return x < 0 || y < 0 || x >= w.W || y >= w.H || !!w.walls[y][x]; }
    wallMark(x, y, dx, dy, inc) {
      var w = this.world;
      if (!dx && !dy) return;
      var wx = x + dx, wy = y + dy;
      if (!this.isWallCell(wx, wy)) return;
      var k = wx + ',' + wy + ',' + dx + ',' + dy, d = w.dWall[k];
      if (!d) {
        if (w.dCount >= CFG.DECAL_MAX) return; // 흔적 개수 상한 (저사양 보호)
        w.dCount++;
        // 경계 밖이면 테두리에 걸쳐서, 고정 가구면 그 칸 앞면에 표시
        var ox = MX + x * T + T / 2 + dx * T * 0.62, oy = MY + y * T + T / 2 + dy * T * 0.62 - (dy < 0 ? 6 : 0);
        var outside = wx < 0 || wy < 0 || wx >= w.W || wy >= w.H;
        var fo = outside ? null : w.furnByPos[wx + ',' + wy];
        var depth = outside ? -870 : (fo ? fo.img.depth + 0.005 : -849);
        d = w.dWall[k] = { lv: 0, img: this.keep(this.add.image(ox, oy, 'dc_' + w.mapId + '_wall1_0').setScale(0.7 / R).setAngle(dx ? 90 : 0).setDepth(depth).setAlpha(0.9)) };
      }
      if (d.lv >= 3) return;
      d.lv = Math.min(3, d.lv + (inc || 1));
      d.img.setTexture('dc_' + w.mapId + '_wall' + d.lv + '_' + ((((wx * 7 + wy * 3) % 3) + 3) % 3));
    }
    floorMark(x, y) {
      var w = this.world, k = x + ',' + y, d = w.dFloor[k];
      if (!d) {
        if (w.dCount >= CFG.DECAL_MAX) return;
        w.dCount++;
        d = w.dFloor[k] = { lv: 0, x: x, y: y, key: '' };
      }
      if (d.lv >= 3) return;
      d.lv++;
      d.key = 'dc_' + w.mapId + '_floor' + d.lv + '_' + ((x * 5 + y) % 3);
      w.layerDirty = true;
    }
    boomMarks(e) {
      var self = this;
      e.cells.forEach(function (c) { for (var i = 0; i < 4; i++) { var d = [[1, 0], [-1, 0], [0, 1], [0, -1]][i]; self.wallMark(c[0], c[1], d[0], d[1], 1); } });
    }
    scuff(from, to) {
      var w = this.world;
      if (!w.staticRT || w.staticN > CFG.STATIC_DRAW_MAX) return;
      w.staticN++;
      var ang = from[0] !== to[0] ? 0 : 90;
      var img = this.make.image({ x: (from[0] + to[0]) / 2 * T + T / 2, y: (from[1] + to[1]) / 2 * T + T / 2, key: 'dc_' + w.mapId + '_scuff', add: false }).setScale(1 / R).setAngle(ang);
      w.staticRT.draw(img); img.destroy(); w.layerDirty = true;
    }
    // 구조물 파괴: 튀는 파편 + 바닥 긁힘 + 근처 고정 가구 흔들림/기울어짐 (반복되면 더 기울어짐)
    breakFx(x, y, type) {
      var w = this.world, self = this;
      var kinds = BLOCK_FX[type] || ['spark'];
      kinds.forEach(function (k, i) { self.burst(px(x), py(y) - 10, k, i ? 4 : 7, k === 'star' ? 1 : null); });
      this.floorMark(x, y);
      if (G.gfx !== 'low') this.debris(x, y, kinds[0]);
      w.furn.forEach(function (fo) {
        var f = fo.f;
        var dx = Math.max(f.x - x, 0, x - (f.x + f.w - 1)), dy = Math.max(f.y - y, 0, y - (f.y + f.h - 1));
        if (dx + dy > 2) return;
        fo.breaks++;
        var target = fo.breaks >= 6 ? 7 : fo.breaks >= 3 ? 3.5 : 0;
        var sign = ((f.x + f.y) % 2 ? 1 : -1);
        self.tweens.add({ targets: fo.img, angle: sign * (target + 2), duration: 70, yoyo: false, onComplete: function () { self.tweens.add({ targets: fo.img, angle: sign * target, duration: 180, ease: 'Back.out' }); } });
      });
    }
    // 바닥에 남는 파편: 잠깐 튀었다가 1.5초 뒤 정적 레이어에 그려 넣고 스프라이트는 반납 (충돌 없음)
    debris(x, y, kind) {
      var w = this.world, self = this;
      if (!DEBRIS[kind] || !w.staticRT || w.staticN > CFG.STATIC_DRAW_MAX) return;
      for (var i = 0; i < 3; i++) {
        var tk = kind === 'food' ? 'fx_food_' + i : kind === 'crumb' ? 'fx_crumb_' + i : kind === 'bean' ? 'fx_bean_' + i : kind === 'confetti' ? 'fx_confetti_' + i : 'fx_' + kind;
        var a = Math.random() * Math.PI * 2, d = 6 + Math.random() * 16;
        var tx = x * T + T / 2 + Math.cos(a) * d, ty = y * T + T / 2 + Math.sin(a) * d * 0.7 + 8;
        var img = this.add.image(px(x), py(y) - 8, tk).setScale(0.55 / R).setDepth(-860).setAngle(Math.random() * 360);
        (function (img, tx, ty) {
          self.tweens.add({ targets: img, x: MX + tx, y: MY + ty, duration: 300, ease: 'Quad.out', onComplete: function () {
            self.time.delayedCall(1500, function () {
              if (!self.world || self.world !== w || !img.scene) return;
              w.staticN++;
              img.setPosition(tx, ty).setAlpha(0.75);
              w.staticRT.draw(img); img.destroy(); w.layerDirty = true;
            });
          } });
        })(img, tx, ty);
      }
    }
    // 화면 흔들림: 직접 관련된 본인에게만, 닉네임·타이머 라벨은 반대로 보정해 고정
    shake(px2, ms) {
      if (G.gfx === 'low') px2 *= 0.6;
      var now = performance.now();
      if (now < (this.shakeUntil || 0) && px2 <= (this.shakeAmp || 0)) return; // 더 약한 흔들림은 무시 (누적 방지)
      this.shakeAmp = px2; this.shakeUntil = now + ms; this.shakeMs = ms;
    }
    // 우산 방어: 펼쳐짐 → 물방울 → 뒤집혀 날아가 사라짐
    umbrellaPop(id) {
      var pv = this.world.players[id], self = this;
      if (!pv || pv.rx == null) return;
      pv.hasUmbrella = false; pv.umbrella.setVisible(false);
      var x = px(pv.rx), y = py(pv.ry) - 52;
      var u = this.add.image(x, y, 'um_open').setScale(0.4 / R).setDepth(9150);
      this.objs.push(u);
      this.tweens.add({ targets: u, scale: 1 / R, duration: 120, ease: 'Back.out', onComplete: function () {
        self.burst(x, y + 6, 'drop', 8, null);
        self.tweens.add({ targets: u, y: y - 50, x: x + 30, angle: 200, alpha: 0, scaleY: -0.8 / R, duration: 520, ease: 'Quad.in', onComplete: function () { u.destroy(); } });
      } });
      this.setFace(pv, 'surprised', 500);
    }
    // 권투장갑: 마시멜로 쪽에서 빨간 장갑이 튀어나와 물풍선을 밀어냄 (캐릭터에는 판정 없음)
    glovePunch(id, bx, by) {
      var pv = this.world.players[id], self = this;
      if (!pv || pv.rx == null || bx == null) return;
      var dx = Math.sign(bx - Math.round(pv.rx)), dy = Math.sign(by - Math.round(pv.ry));
      var sx = px(pv.rx) + dx * 10, sy = py(pv.ry) - 20 + dy * 6;
      var gl = this.add.image(sx, sy, 'glove').setScale(0.5 / R).setAngle(dx < 0 ? 180 : dy < 0 ? -90 : dy > 0 ? 90 : 0).setDepth(9120);
      this.objs.push(gl);
      this.tweens.add({ targets: gl, x: sx + dx * 26, y: sy + dy * 22, scale: 1 / R, duration: 90, ease: 'Back.out', yoyo: true, hold: 80, onComplete: function () { gl.destroy(); } });
      this.squash(pv, dx, dy, 1.6);
      this.playerText(id, '뽀잉!', '#F2484D');
    }

    // ---------- 후반전 맵별 기믹 연출 (서버 상태·이벤트 기반, 경고선·경고 문구 없음) ----------
    gimmickObjs(st) { var self = this; st.objs.forEach(function (o) { self.tweens.killTweensOf(o); o.destroy(); }); st.objs = []; if (st.shook) { st.shook.forEach(function (f) { self.tweens.killTweensOf(f.img); f.img.x = f.x0; f.img.setAngle(f.ang0 || 0); }); st.shook = null; } }
    deviceOf(id) { var w = this.world; return w.furn.find(function (fo) { return fo.f.device === id; }); }
    // 예고(windup): 장치만 덜덜 흔들림 + 장치별 작은 연출
    deviceWind(id, ms) {
      var fo = this.deviceOf(id), self = this, st = this.world.gimmick || (this.world.gimmick = { objs: [], key: '' });
      if (!fo) return;
      st.shook = st.shook || [];
      if (!st.shook.some(function (o) { return o.img === fo.img; })) st.shook.push({ img: fo.img, x0: fo.x0, ang0: fo.img.angle });
      var reps = Math.max(2, Math.round(ms / 90));
      this.tweens.add({ targets: fo.img, x: fo.x0 + 2.5, duration: 45, yoyo: true, repeat: reps, onComplete: function () { fo.img.x = fo.x0; } });
      var cx = MX + (fo.f.x + fo.f.w / 2) * T, cy = MY + fo.f.y * T - 6;
      if (G.gfx === 'low') return;
      var kind = { copier: 'paper', dispenser: 'drop', fridge: 'snow', soda: 'drop', mixer: 'puff', oven: 'puff' }[id];
      var t = this.time.addEvent({ delay: 220, repeat: Math.floor(ms / 220) - 1, callback: function () { if (self.world) self.burst(cx, cy, kind, 2, kind === 'snow' ? 1 : null); } });
      void t;
    }
    updateGimmick(g) {
      var w = this.world, self = this;
      if (!g) return;
      var st = w.gimmick || (w.gimmick = { objs: [], key: '' });
      // 거대 눈덩이: 지름 3칸, 서버 위치를 부드럽게 따라감
      if (g.roller) {
        var ro = st.roller;
        if (!ro || !ro.img.scene) {
          var sc = g.roller[4] * T / 60 / R * 1.05; // 지름 size칸
          ro = st.roller = { img: this.add.image(px(g.roller[0]), py(g.roller[1]), 'snowball').setOrigin(0.5, 0.6).setScale(sc), x: g.roller[0], y: g.roller[1], spin: 0 };
          this.objs.push(ro.img);
          root.CJ_AUDIO.sfx('snowball');
        }
        ro.tx = g.roller[0]; ro.ty = g.roller[1]; ro.dx = g.roller[2]; ro.dy = g.roller[3];
      } else if (st.roller) {
        var old = st.roller.img; st.roller = null;
        this.burst(old.x, old.y - 10, 'snow', G.gfx === 'low' ? 5 : 16, 1);
        this.tweens.add({ targets: old, alpha: 0, scaleX: old.scaleX * 1.3, scaleY: old.scaleY * 0.4, duration: 260, onComplete: function () { old.destroy(); } });
      }
      st.g = g;
    }
    // 장치 위치 기준 주변 칸에 효과 타일을 잠깐 표시
    flashTiles(cells, key, ms) {
      var self = this;
      cells.forEach(function (c, i) {
        var t = self.add.image(px(c[0]), py(c[1]), key).setScale(0.5 / R).setDepth(py(c[1]) - 2).setAlpha(0.95);
        self.objs.push(t);
        self.tweens.add({ targets: t, scale: 1 / R, duration: 120, delay: i * 8, ease: 'Back.out' });
        self.tweens.add({ targets: t, alpha: 0, delay: ms - 160, duration: 200, onComplete: function () { t.destroy(); } });
      });
    }
    // 원형으로 퍼지는 파동 (냉기·종이 바람)
    ringWave(cx, cy, r, color, ms) {
      var g = this.add.graphics().setDepth(9300), o = { r: 6 };
      this.objs.push(g);
      this.tweens.add({ targets: o, r: r, duration: ms, ease: 'Quad.out', onUpdate: function () {
        var k = 1 - o.r / (r + 1);
        g.clear(); g.lineStyle(10 * k + 2, color, 0.55 * k + 0.1); g.strokeCircle(cx, cy, o.r);
        g.fillStyle(color, 0.08 * k); g.fillCircle(cx, cy, o.r);
      }, onComplete: function () { g.destroy(); } });
    }
    gimmickFire(e) {
      var w = this.world, self = this, AU = root.CJ_AUDIO, low = G.gfx === 'low';
      var f = e.at ? { x: e.at[0], y: e.at[1], w: e.at[2], h: e.at[3] } : null;
      var cx = f ? MX + (f.x + f.w / 2) * T : 0, cy = f ? MY + (f.y + f.h / 2) * T : 0;
      var cfg = (CFG.GIMMICKS[w.mapId] || []).find(function (c) { return c.id === e.id; }) || {};
      if (e.id === 'copier') { // 복사용지가 사방으로 분출 → 바닥에 종이 잔해(정적)
        this.ringWave(cx, cy, (cfg.radius + 0.5) * T, 0xFFFFFF, 420);
        for (var i = 0; i < (low ? 6 : 18); i++) {
          var a = Math.random() * Math.PI * 2, d = (1 + Math.random() * cfg.radius) * T;
          var gx = Math.round((cx - MX) / T - 0.5 + Math.cos(a) * d / T), gy = Math.round((cy - MY) / T - 0.5 + Math.sin(a) * d / T);
          if (gx >= 0 && gy >= 0 && gx < w.W && gy < w.H) this.debris(gx, gy, 'paper');
        }
        this.burst(cx, cy - 20, 'paper', low ? 4 : 12, null);
        AU.sfx('spray');
      } else if (e.id === 'dispenser') { // 물통이 터지며 8방향 물줄기 (실제 판정 칸과 같음)
        var sp = this.add.image(cx, cy - 18, 'splash_big').setOrigin(0.5, 0.75).setScale(0.4 / R).setDepth(9300);
        this.objs.push(sp);
        this.tweens.add({ targets: sp, scale: 1.1 / R, duration: 240, ease: 'Back.out' });
        this.tweens.add({ targets: sp, alpha: 0, delay: 380, duration: 300, onComplete: function () { sp.destroy(); } });
        (e.cells || []).forEach(function (c) {
          var dx = c[0] - f.x, dy = c[1] - f.y, diag = dx && dy;
          var ang = Math.atan2(dy, dx) * 180 / Math.PI;
          var beam = self.add.image(px(c[0]), py(c[1]), 'jet').setScale((diag ? 1.42 : 1.02) / R, 0.9 / R).setAngle(ang).setDepth(9250).setAlpha(0);
          self.objs.push(beam);
          var dd = Math.max(Math.abs(dx), Math.abs(dy));
          self.tweens.add({ targets: beam, alpha: 1, delay: dd * 25, duration: 80 });
          self.tweens.add({ targets: beam, alpha: 0, delay: dd * 25 + CFG.FLAME_MS - 120, duration: 200, onComplete: function () { beam.destroy(); } });
        });
        this.burst(cx, cy - 30, 'drop', low ? 4 : 12, null);
        AU.sfx('geyser');
      } else if (e.id === 'soda') { // 부풀었다 펑: 연한 갈색 거품 물줄기
        this.flashTiles(e.cells || [], 'soda_fx', CFG.FLAME_MS);
        this.burst(cx, cy - 24, 'drop', low ? 4 : 10, null);
        AU.sfx('geyser');
      } else if (e.id === 'fridge') { // 냉기 파동 + 눈송이
        this.ringWave(cx, cy, (cfg.radius + 0.5) * T, 0xA9DCFF, 520);
        this.burst(cx, cy - 20, 'snow', low ? 5 : 14, 1);
        AU.sfx('freeze');
      } else if (e.id === 'mixer') { // 밀가루·반죽이 튀는 효과
        this.burst(cx, cy - 16, 'puff', low ? 4 : 12, null);
        this.burst(cx, cy - 16, 'cream', low ? 2 : 6, null);
        AU.sfx('mixer');
      } else if (e.id === 'oven') { // 문이 열리며 전방 열기
        this.flashTiles(e.cells || [], 'heat_fx', 650);
        this.burst(cx, cy - 10, 'puff', low ? 3 : 8, null);
        AU.sfx('oven');
      }
    }

    // 머리 위 채팅 말풍선: 캐릭터당 1개(새 채팅이면 교체), 최대 20자, 3초 뒤 서서히 사라짐, 맵 밖으로 나가지 않게 보정
    bubble(id, text, team) {
      var pv = this.world.players[id];
      if (!pv || pv.state === 'dead') return;
      var chars = Array.from(String(text));
      var t = chars.length > CFG.BUBBLE_CHARS ? chars.slice(0, CFG.BUBBLE_CHARS).join('') + '…' : chars.join('');
      if (pv.bub) { this.tweens.killTweensOf(pv.bub.cont); pv.bub.cont.destroy(); pv.bub = null; }
      var txt = this.add.text(0, 0, t, { fontFamily: 'Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', fontSize: '12px', color: team ? '#1F6B4A' : '#3E3157', resolution: 2, wordWrap: { width: 150, useAdvancedWrap: true } }).setOrigin(0.5, 1);
      var bw = Math.min(160, txt.width + 14), bh = txt.height + 8;
      var g = this.add.graphics();
      g.fillStyle(team ? 0xE6F8EE : 0xFFFFFF, 0.96); g.fillRoundedRect(-bw / 2, -bh - 6, bw, bh, 9);
      g.lineStyle(1.5, team ? 0x7FCBA4 : 0xD8CCEA, 1); g.strokeRoundedRect(-bw / 2, -bh - 6, bw, bh, 9);
      g.fillStyle(team ? 0xE6F8EE : 0xFFFFFF, 0.96); g.fillTriangle(-5, -7, 5, -7, 0, 0);
      txt.setPosition(0, -10);
      var cont = this.add.container(0, 0, [g, txt]).setDepth(9150);
      this.objs.push(cont);
      pv.bub = { cont: cont, w: bw, h: bh + 6, until: performance.now() + CFG.BUBBLE_MS };
    }
    updateBubble(pv, x, top, kx, ky) {
      var b = pv.bub;
      if (!b) return;
      var now = performance.now();
      if (now > b.until || pv.state === 'dead') {
        if (!b.fading) { b.fading = true; var c = b.cont, self = this; this.tweens.add({ targets: c, alpha: 0, duration: 300, onComplete: function () { c.destroy(); if (pv.bub === b) pv.bub = null; } }); }
      }
      var bx = Math.max(MX + b.w / 2 + 2, Math.min(MX + A.MW - b.w / 2 - 2, x));
      var by = top - 18;
      if (by - b.h < MY) by = top + 70 + b.h; // 맵 위쪽 끝에서는 캐릭터 아래로
      b.cont.setPosition(bx + kx, by + ky);
    }

    onEnd(result) {
      var w = this.world;
      w.ended = true;
      (result.winnerIds || []).forEach(function (id) { if (w.players[id]) w.players[id].winner = true; });
    }

    // ------------------------------------------------------------------
    blockedLocal(x, y) {
      var w = this.world;
      if (x < 0 || y < 0 || x >= w.W || y >= w.H) return true;
      if (w.walls[y][x]) return true;
      if (w.meFlat) return false; // 납작해진 동안: 고정 가구·경계만 막힘 (서버와 동일)
      if (w.blocks[y][x] !== null) return true;
      for (var mid in w.movables) { var mm = w.movables[mid]; if (mm.x === x && mm.y === y) return true; }
      for (var id in w.balloons) {
        var b = w.balloons[id];
        if (b.cx === x && b.cy === y) return !(w.me && MOVE.overlapsCell(w.me.x, w.me.y, HALF, x, y));
      }
      return false;
    }

    interpPos(id, renderT) {
      var snaps = this.world.snaps;
      var a = null, b = null;
      for (var i = snaps.length - 1; i >= 0; i--) {
        if (snaps[i].t <= renderT) { a = snaps[i]; b = snaps[i + 1] || null; break; }
      }
      if (!a) a = snaps[0];
      var pa = a && a.s.p.find(function (p) { return p.id === id; });
      if (!pa) return null;
      if (!b) return { x: pa.x, y: pa.y };
      var pb = b.s.p.find(function (p) { return p.id === id; });
      if (!pb) return { x: pa.x, y: pa.y };
      var k = Math.max(0, Math.min(1, (renderT - a.t) / Math.max(1, b.t - a.t)));
      return { x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k };
    }

    update(time, delta) {
      var w = this.world;
      if (!w || !w.latest) return;
      var dt = Math.min(delta, 50);
      var now = performance.now();
      var s = w.latest;
      var myState = s.p.find(function (p) { return p.id === w.myId; });
      if (w.layerDirty && now - w.layerAt > (G.gfx === 'low' ? 150 : 60)) this.redrawLayer(); // 바뀐 뒤 한 번에 모아서 다시 그림
      // 프레임 저하 감지: 3초 평균이 약 35fps 아래면 장식 효과부터 줄이는 저사양 모드로 자동 전환 (판정·조작에는 영향 없음)
      if (G.gfx !== 'low' && !G.autoLowDone) {
        this.fpsAcc = (this.fpsAcc || 0) + delta; this.fpsN = (this.fpsN || 0) + 1;
        if (this.fpsAcc > 3000) {
          if (this.fpsAcc / this.fpsN > 28) { G.autoLowDone = true; G.gfx = 'low'; if (G.hooks.onAutoLow) G.hooks.onAutoLow(); }
          this.fpsAcc = 0; this.fpsN = 0;
        }
      }
      // ---- 화면 흔들림 (세계만 흔들고 라벨은 drawPlayer에서 보정) ----
      var cam = this.cameras.main;
      if (this.shakeUntil && now < this.shakeUntil) {
        var amp = this.shakeAmp * ((this.shakeUntil - now) / this.shakeMs);
        this.shakeX = Math.round((Math.random() * 2 - 1) * amp); this.shakeY = Math.round((Math.random() * 2 - 1) * amp);
      } else { this.shakeX = 0; this.shakeY = 0; }
      if (cam.scrollX !== BASE_SX + this.shakeX / ZOOM || cam.scrollY !== BASE_SY + this.shakeY / ZOOM) cam.setScroll(BASE_SX + this.shakeX / ZOOM, BASE_SY + this.shakeY / ZOOM);

      // ---- 본인 캐릭터: 클라이언트 예측 ----
      var myDir = 0;
      if (myState && w.me) {
        var forced = myState.kb || myState.air || myState.st > 0 || myState.pg; // 튕겨나는 중·던져지는 중·기절·어부바: 서버 위치를 그대로 따름
        w.meFlat = myState.fl > 0;
        var canMove = s.ph === 'playing' && myState.s !== 'dead' && myState.cn && !w.ended && G.hooks.canControl();
        myDir = canMove ? G.hooks.inputDir() : 0;
        var myDir2 = canMove ? G.hooks.inputDir2() : 0;
        if (myDir !== w.sentDir || myDir2 !== w.sentDir2) { w.sentDir = myDir; w.sentDir2 = myDir2; G.hooks.send('input', myDir2 ? { d: myDir, d2: myDir2 } : { d: myDir }); }
        if (myDir && !forced) {
          var np = MOVE.step2(w.me, myDir, myDir2, myState.ms * dt / 1000, HALF, this.blockedLocal.bind(this));
          w.me.x = np.x; w.me.y = np.y; w.myFacing = np.dir;
        }
        var ex = myState.x - w.me.x, ey = myState.y - w.me.y, err = Math.sqrt(ex * ex + ey * ey);
        if (forced) { var sp = this.interpPos(w.myId, now - CFG.INTERP_DELAY_MS) || myState; var kf = Math.min(1, dt / 1000 * 18); w.me.x += (sp.x - w.me.x) * kf; w.me.y += (sp.y - w.me.y) * kf; }
        else if (err > 1.2 || myState.s === 'dead' || s.ph !== 'playing') { w.me.x = myState.x; w.me.y = myState.y; }
        else if (!myDir) { var k1 = Math.min(1, dt / 1000 * 9); w.me.x += ex * k1; w.me.y += ey * k1; }
        else if (err > 0.55) { var k2 = Math.min(1, dt / 1000 * 5); w.me.x += ex * k2; w.me.y += ey * k2; }
      }

      // ---- 모든 캐릭터 렌더링 ----
      var renderT = now - CFG.INTERP_DELAY_MS;
      for (var id in w.players) {
        var pv = w.players[id];
        var ps = null;
        for (var j = 0; j < s.p.length; j++) if (s.p[j].id === id) { ps = s.p[j]; break; }
        if (!ps) continue;
        var pos, facing;
        if (id === w.myId && w.me && ps.s !== 'dead') { pos = w.me; facing = myDir ? (w.myFacing || myDir) : (w.myFacing || ps.f); }
        else { pos = this.interpPos(id, renderT) || ps; facing = ps.f; }
        if (pv.rx == null) { pv.rx = pos.x; pv.ry = pos.y; }
        var mdx = pos.x - pv.rx, mdy = pos.y - pv.ry;
        pv.moving = Math.abs(mdx) + Math.abs(mdy) > 0.0015 * dt / 16;
        pv.rx = pos.x; pv.ry = pos.y;
        if (facing) pv.facing = facing;
        this.drawPlayer(pv, ps, dt, now);
      }

      // ---- 물풍선 / 아이템 애니메이션 ----
      for (var bid in w.balloons) {
        var b = w.balloons[bid];
        if (b.moving) continue;
        var left = Math.max(0, b.explodeAt - now);
        var speed = left < 800 ? 0.028 : left < 1600 ? 0.016 : 0.008; // 폭발 직전 점점 빨라짐
        var amp = left < 800 ? 0.09 : 0.05;
        var age = now - b.born;
        if (age > 300) {
          var ph = now * speed;
          b.img.setScale((0.95 + Math.sin(ph) * amp) / R, (0.95 - Math.sin(ph) * amp * 0.8) / R);
        }
      }
      for (var iid in w.items) {
        var it = w.items[iid];
        if (it.flying) continue;
        it.img.y = py(it.y) + 4 - 3 - Math.sin(now / 320 + it.phase) * 3;
        if (it.badge) it.badge.setPosition(px(it.x) + 15, py(it.y) - 30);
      }
      // ---- 마트 카트 / 크리스마스 눈덩이 (칸 사이 보간) ----
      var gs = w.gimmick;
      if (gs && gs.roller) {
        var o = gs.roller, kk = Math.min(1, dt / 1000 * 16);
        o.x += (o.tx - o.x) * kk; o.y += (o.ty - o.y) * kk;
        o.img.setPosition(px(o.x), py(o.y) + 8).setDepth(py(o.y) + 3);
        if (w.mapId === 'xmas') { o.spin += dt * 0.5 * ((o.dx || o.dy) < 0 ? -1 : 1); o.img.setAngle(o.spin); }
        else o.img.setAngle(Math.sin(now / 50) * 2);
      }
    }

    // 마시멜로 그리기: 몸 텍스처(굽기 단계·발 프레임) + 눈 텍스처(감정)를 겹치고,
    // 몸 변형(Squash & Stretch)은 스프링으로 계산한 배율만 바꾼다. 판정 위치·충돌 범위는 그대로.
    // ------------------------------------------------------------------
    springStep(pv, dt) {
      var s = pv.sq, k = 260, c = 15, h = dt / 1000;
      s.vx += (-k * s.x - c * s.vx) * h; s.vy += (-k * s.y - c * s.vy) * h;
      s.x += s.vx * h; s.y += s.vy * h;
      s.vr += (-200 * s.r - 11 * s.vr) * h; s.r += s.vr * h; // 관성 흔들림(도)
      s.x = Math.max(-0.45, Math.min(0.45, s.x)); s.y = Math.max(-0.45, Math.min(0.45, s.y));
    }
    // 접촉·정지 방향으로 찌그러뜨리는 충격 (ax, ay: 화면 기준 방향, f: 세기)
    squash(pv, ax, ay, f) {
      var horiz = Math.abs(ax) >= Math.abs(ay);
      if (horiz) { pv.sq.vx -= f; pv.sq.vy += f * 0.8; } else { pv.sq.vy -= f; pv.sq.vx += f * 0.8; }
    }
    stretch(pv, ax, ay, f) { this.squash(pv, ax, ay, -f); }
    setFace(pv, expr, ms) { pv.face = expr; pv.faceUntil = performance.now() + ms; }

    drawPlayer(pv, ps, dt, now) {
      var w = this.world;
      var x = px(pv.rx), y = py(pv.ry);
      var dead = ps.s === 'dead', trapped = ps.s === 'trapped';
      var expr = 'normal', frame = 'idle';
      var offY = 0, rot = 0, sx = 1, sy = 1;
      this.springStep(pv, dt);
      var air = ps.air, stunned = ps.st > 0, onHead = !!ps.pg, flat = ps.fl > 0 && !dead, frozen = ps.fz > 0 && !dead && !trapped;

      if (dead) {
        var t = now - pv.deadAt;
        if (t > 1400) { pv.cont.setVisible(false); pv.label.setVisible(false); pv.timer.setVisible(false); if (pv.arrow) pv.arrow.setVisible(false); pv.stars.forEach(function (s) { s.setVisible(false); }); return; }
        expr = 'faint';
        sy = 1 - Math.min(1, t / 900) * 0.35; sx = 1 + Math.min(1, t / 900) * 0.2; // 납작하게 기절
        pv.cont.setAlpha(1 - Math.max(0, (t - 600) / 800));
        pv.bubble.setVisible(false);
      } else {
        pv.cont.setVisible(true).setAlpha(ps.cn ? 1 : 0.55);
        pv.label.setVisible(true);
        if (pv.winner) {
          expr = 'joy';
          var ph = (now / 420) % 1; offY = -Math.sin(ph * Math.PI) * 14; // 제자리에서 통통
          if (ph < 0.12) { sy = 1 - (0.12 - ph) * 1.6; sx = 1 + (0.12 - ph) * 1.3; }
        } else if (trapped) {
          expr = 'tense';
          rot = Math.sin(now / 90) * 8; // 버둥거림
          offY = -6 + Math.sin(now / 300) * 2;
          sx = 1 + Math.sin(now / 110) * 0.05; sy = 1 - Math.sin(now / 110) * 0.05;
        } else if (frozen) { // 동결: 몸은 멈추고 얼음 안에서 눈만 두리번
          expr = 'surprised'; pv.frozenEyes = Math.sin(now / 160) * 2.2;
        } else if (air) {
          // 잡아던지기: 들어 올림 → 회전 비행 → 반동 → 데굴데굴 (반죽기는 제자리 회전)
          var tl = pv.throwT0 ? now - pv.throwT0 : 0, TH = CFG.THROW;
          if (air === 'grab' && pv.mixer) { expr = 'dizzy'; offY = -6 - Math.abs(Math.sin(now / 90)) * 4; pv.spin = (pv.spin || 0) + dt * 1.1; rot = pv.spin; }
          else if (air === 'grab' || !pv.throwT0) { expr = 'surprised'; offY = -44; rot = Math.sin(now / 60) * 10; sx = 0.92; sy = 1.08; }
          else {
            expr = 'dizzy';
            var arcs = [[TH.FLY_MS, 52]], tt = 0, hh = 0;
            for (var i = 0; i < TH.BOUNCES; i++) arcs.push([TH.BOUNCE_MS * Math.pow(0.62, i), 52 * Math.pow(0.36, i + 1)]);
            var acc = 0, landing = 0;
            for (var a = 0; a < arcs.length; a++) {
              if (tl < acc + arcs[a][0]) { tt = (tl - acc) / arcs[a][0]; hh = arcs[a][1]; landing = a; break; }
              acc += arcs[a][0]; tt = -1;
            }
            if (tt >= 0) {
              offY = -Math.sin(tt * Math.PI) * hh;
              if (landing !== pv.lastArc) { pv.lastArc = landing; if (landing > 0) { this.squash(pv, 0, 1, 3.2 - landing * 0.6); root.CJ_AUDIO.sfx('land'); } }
            } else if (pv.lastArc !== 'roll') { pv.lastArc = 'roll'; this.squash(pv, 0, 1, 1.6); }
            pv.spin = (pv.spin || 0) + dt * (tt >= 0 ? 0.9 : 0.55) * (pv.throwDir || 1);
            rot = pv.spin; // 공중 회전 + 바닥에서 구르기
          }
        } else if (flat) { // 납작해지기: 바닥에 붙은 납작한 마시멜로 (반투명, 이동 시 살짝 꿈틀)
          expr = 'joy'; sy = 0.36 + (pv.moving ? Math.abs(Math.sin(now / 90)) * 0.05 : 0); sx = 1.42;
          if (pv.moving) { pv.walkT += dt; rot = Math.sin(pv.walkT / 120) * 3; }
        } else if (onHead) {
          expr = 'joy'; offY = -40 + Math.sin(now / 260) * 1.5; rot = Math.sin(now / 340) * 4; // 머리 위에서 즐기기
        } else if (stunned) {
          expr = 'dizzy';
          var since = now - (pv.stunAt || now);
          sy = since < 300 ? 0.72 + since / 300 * 0.1 : 0.82 + Math.sin(now / 180) * 0.02; sx = 2 - sy; // 착지 직후 납작
          rot = Math.sin(now / 240) * 6;
        } else if (pv.reliefUntil && now < pv.reliefUntil) {
          expr = 'joy'; offY = -Math.abs(Math.sin(now / 120)) * 4;
        } else if (pv.moving) {
          pv.walkT += dt; pv.idleT = 0;
          var run = ps.ms >= 4.4 && !pv.riding;
          frame = Math.floor(pv.walkT / (run ? 85 : 115)) % 2 ? 'w1' : 'w2';
          if (run) { // 달리기: 진행 방향으로 기울어지며 통통 튐
            offY = -Math.abs(Math.sin(pv.walkT / 85 * Math.PI / 2)) * 5;
            rot = (pv.facing === 3 ? -9 : pv.facing === 4 ? 9 : 0) + Math.sin(pv.walkT / 170 * Math.PI) * 2;
            var hopPh = Math.abs(Math.sin(pv.walkT / 85 * Math.PI / 2)); sy = 0.95 + hopPh * 0.08; sx = 2 - sy;
          } else { // 걷기: 좌우로 가볍게 흔들림
            offY = -Math.abs(Math.sin(pv.walkT / 115 * Math.PI / 2)) * 2.2;
            rot = Math.sin(pv.walkT / 230 * Math.PI) * 4;
          }
          if (pv.lastFacing && pv.lastFacing !== pv.facing) pv.sq.vr += 140 * (pv.facing === 3 ? -1 : 1); // 방향 전환 관성
          pv.wasMoving = true; pv.moveDirX = pv.facing === 3 ? -1 : pv.facing === 4 ? 1 : 0; pv.moveDirY = pv.facing === 1 ? -1 : pv.facing === 2 ? 1 : 0;
        } else {
          if (pv.wasMoving) { pv.wasMoving = false; this.stretch(pv, pv.moveDirX, pv.moveDirY, 2.6); } // 급정지: 진행 방향으로 늘어났다 복원
          pv.walkT = 0; pv.idleT = (pv.idleT || 0) + dt;
          sy = 1 + Math.sin(now / 520) * 0.022; sx = 1 - Math.sin(now / 520) * 0.018; // 미세한 수축·팽창
          pv.blinkAt -= dt;
          if (pv.idleT > 7000) expr = 'tired'; // 오래 가만히 있으면 피곤
          if (pv.blinkAt < 0) { expr = 'blink'; if (pv.blinkAt < -130) pv.blinkAt = 2200 + Math.random() * 3000; }
        }
        pv.lastFacing = pv.facing;
        if (pv.face && now < pv.faceUntil && !trapped && !air && !stunned && !pv.winner) expr = pv.face; // 상황별 잠깐 표정
        if (pv.hop > 0) { pv.hop -= dt; offY -= Math.sin((1 - pv.hop / 220) * Math.PI) * 5; } // 물풍선 설치: 살짝 들썩
      }
      if (pv.riding && !dead && !trapped) frame = 'idle';
      sx *= 1 + pv.sq.x; sy *= 1 + pv.sq.y; rot += pv.sq.r;
      var lv = Math.max(0, Math.min(3, ps.rs | 0));
      var bkey = 'mm_b' + lv + '_' + frame;
      if (pv.body.texture.key !== bkey) pv.body.setTexture(bkey);
      var ekey = 'mme_' + expr;
      if (pv.eyes.texture.key !== ekey) pv.eyes.setTexture(ekey);
      // 바라보는 방향으로 눈을 살짝 옮김 (뒤를 볼 때는 눈을 숨김)
      var back = pv.facing === 1 && !dead && !trapped && !air && !stunned && !pv.winner && expr === 'normal';
      var ex = frozen ? (pv.frozenEyes || 0) : pv.facing === 3 ? -2 : pv.facing === 4 ? 2 : 0;
      pv.ice.setVisible(frozen);
      var riding = pv.riding && !dead && !trapped;
      var lift = riding ? (A.RIDE_LIFT[w.rideType] || 0) * CHAR_SCALE * R : 0;
      if (frozen) pv.ice.setPosition(0, 1 - lift);
      var rideY = 1, rideRot = 0, dirName = DIRNAME[pv.facing] || 'down';
      if (riding) {
        var rk = 'ride_' + w.rideType + '_' + dirName + '_';
        if (pv.rideBack.texture.key !== rk + 'back') { pv.rideBack.setTexture(rk + 'back'); pv.rideFront.setTexture(rk + 'front'); }
        if (pv.moving) {
          offY = 0; rot = pv.sq.r;
          if (w.rideType === 'sojubox') rideY = 1 - Math.abs(Math.sin(now / 110)) * 3;
          else if (w.rideType === 'cart') rideY = 1 - Math.abs(Math.sin(now / 80)) * 0.8;
          else if (w.rideType === 'chair') { rideRot = Math.sin(now / 140) * 3; rot += rideRot; }
          else if (w.rideType === 'cup') { rideRot = Math.sin(now / 160) * 4; rot += rideRot; rideY = 1 - Math.abs(Math.sin(now / 160)) * 1.2; }
          else if (w.rideType === 'sled') rideY = 1 - Math.abs(Math.sin(now / 200)) * 0.6;
          offY = rideY - 1;
        }
        if (pv.hopUntil && now < pv.hopUntil) { var hp = -Math.abs(Math.sin((pv.hopUntil - now) / 500 * Math.PI)) * 8; rideY += hp; offY += hp; }
      }
      pv.rideBack.setVisible(riding).setFlipX(pv.facing === 3).setPosition(0, rideY).setAngle(rideRot);
      pv.rideFront.setVisible(riding).setFlipX(pv.facing === 3).setPosition(0, rideY).setAngle(rideRot);
      // 그림자: 공중에 뜰수록 작고 옅게
      var hgt = Math.max(0, -offY);
      pv.shadow.setScale((riding ? 1.25 : 1) * (1 - Math.min(0.45, hgt / 120)) / R, (1 - Math.min(0.45, hgt / 120)) / R).setAlpha(onHead ? 0 : 1);
      pv.body.setPosition(0, 1 + offY - lift).setAngle(rot).setScale(CHAR_SCALE * sx, CHAR_SCALE * sy);
      pv.eyes.setPosition(ex * sx, 1 + offY - lift).setAngle(rot).setScale(CHAR_SCALE * sx, CHAR_SCALE * sy).setVisible(!back);
      // 우산: 몸 뒤에 접혀 있음 (바라보는 반대쪽으로 살짝 비켜서 보이게)
      var showUm = pv.hasUmbrella && !dead && !flat;
      pv.umbrella.setVisible(showUm);
      if (showUm) pv.umbrella.setPosition(pv.facing === 4 ? -23 : 23, -34 * sy + offY - lift).setFlipX(pv.facing === 4).setAngle((pv.facing === 4 ? -20 : 20) + rot * 0.6);
      pv.cont.setPosition(x, y).setDepth(onHead ? y + 2 : y);
      // 어지러움: 머리 위를 도는 별
      var showStars = (stunned || (air && air !== 'grab')) && !dead && !trapped;
      pv.stars.forEach(function (s, i) {
        s.setVisible(showStars);
        if (showStars) { var a2 = now / 260 + i * Math.PI * 2 / 3; s.setPosition(Math.cos(a2) * 15, -49 * sy + offY - lift + Math.sin(a2) * 4).setDepth(1); }
      });
      // 감금 물방울
      pv.bubble.setVisible(trapped);
      if (trapped) {
        var bs = 1 + Math.sin(now / 200) * 0.03;
        pv.bubble.setPosition(0, -24 + offY * 0.5).setScale(bs / R, (2 - bs) / R);
      }
      // 무적 표시 (부드러운 깜빡임)
      var al = ps.inv && !dead ? 0.65 + 0.35 * Math.abs(Math.sin(now / 160)) : 1;
      if (flat) al = Math.min(al, 0.78);
      pv.body.setAlpha(al); pv.eyes.setAlpha(al);
      // 구워져 느려진 동안 김이 모락모락
      if (ps.sw && !dead && now - (pv.smokeAt || 0) > 420) { pv.smokeAt = now; this.burst(x + (Math.random() - 0.5) * 16, y - 40 + offY, 'puff', 1, null); }
      // 닉네임 라벨 (맨 윗줄에서는 상단 HUD와 겹치지 않도록 발밑에 표시)
      // 누군가를 업고 있으면 라벨을 위 마시멜로 위로 올림
      var carrying = false;
      for (var q = 0; q < w.latest.p.length; q++) if (w.latest.p[q].pg === pv.id) { carrying = true; break; }
      var top = y - 54 - lift + Math.min(0, offY) - (carrying ? 40 : 0) - (onHead ? 20 : 0); // 업힌 쪽 라벨은 업은 쪽 라벨 위에
      var below = top < 56;
      var kx = (this.shakeX || 0) / ZOOM, ky = (this.shakeY || 0) / ZOOM; // 화면 흔들림 보정: 닉네임·타이머·화살표는 고정
      pv.label.setOrigin(0.5, below ? 0 : 1).setPosition(x + kx, (below ? y + 10 : top) + ky);
      this.updateBubble(pv, x, top, kx, ky);
      if (pv.arrow) pv.arrow.setVisible(!dead).setFlipY(below).setPosition(x + kx, (below ? y + 34 + Math.abs(Math.sin(now / 260)) * 4 : top - 22 - Math.abs(Math.sin(now / 260)) * 4) + ky);
      if (trapped) {
        var left = Math.max(0, pv.trapLeft - (now - pv.trapAt));
        pv.timer.setText((left / 1000).toFixed(1)).setPosition(x + 24 + kx, y - 36 + ky).setVisible(true);
      } else pv.timer.setVisible(false);
    }
  }

  root.CJ_GAME = G;
})(typeof self !== 'undefined' ? self : this);
