/* ============================================================
 * 夺桃像素版 · 功能模块：对局建立与角色成长
 * 文件：js/battle-state.js
 * 最后修改：v389（BUILD 389 / 1.9.389，2026-12-26）
 * 本版本改动：v386 makeHero 新增纯本地视觉字段 faceY/faceYT/faceS（朝向跟随轮盘，不进快照），clearHeroState 随死亡清零；v384 方向性字段保留
 * 说明：建立对局、座位英雄映射、死亡状态清理、属性重算、自动加点、野怪创建、主循环调度
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 主循环节拍（固定逻辑步长 + 渲染插值） ---------- */
const LOOP_STEP = 1 / 60;        // 固定逻辑步长（秒）：逻辑推进与屏幕刷新率解耦
const LOOP_MAX_FRAME = 0.05;     // 单帧最多模拟 50ms（3 步）；超出的时间直接丢弃（慢放，不攒帧、不跳跃）
const LOOP_MAX_STEPS = 3;        // 一帧内最多跑几步逻辑，追不上就丢余量，绝不螺旋下坠
const LOOP_SNAP = 140;           // 单个逻辑步内位移超过这个值（复活/传送/闪现）不做插值，直接画新位置，避免拉丝
/* v357：xblWaves（小白龙·强斩斗气波）是唯一一个「逐帧自己改坐标、却不在名单里」的技能位移动体：937px/s → 15.6px/步，
   60Hz 屏看不出，高刷屏每步要停两帧；它的 x/y 是真实存储坐标（drawXblWorld 直接用 w.x/w.y 画），加进来零改动。
   casts（抛蛇/炸弹/刀阵/发球：只有 sx/ex 与计时器，飞行进度由 c.t 解析计算，无 x/y）、blades（落点固定，只有旋转）、
   breaths（固定起点+方向）、waves（定时选目标，无坐标）都是原地/解析表现，shades 的实体弹道本来就在 projs 里 —— 均不进名单 */
const INTERP_LISTS = ['heroes', 'creeps', 'projs', 'pets', 'zones', 'liushaExits', 'bxNoses', 'fx', 'xblWaves'];
const INTERP_TOUCHED = [];       // 本帧被临时改过坐标的对象，画完立刻还原（复用同一个数组，不产生垃圾）
/* 每个逻辑步「开始之前」记下可动物体的当前位置到 _px/_py 与相机 _pcamx/_pcamy。
   render() 读的仍然是 x/y，所以绘制代码一行都不用改：渲染前按 alpha 临时把 x/y 写成
   「上一步 → 这一步」的中间值，画完立刻还原成逻辑真实坐标 */
function interpSavePrev(g) {
  g._pcamx = g.camx; g._pcamy = g.camy;
  g._liN = (g._liN || 0) + 1;      // v356：逻辑步号（startDash 记下的 _nsStep 与它比对，见 interpBlend）
  for (let L = 0; L < INTERP_LISTS.length; L++) {
    const arr = g[INTERP_LISTS[L]];
    if (!arr || !arr.length) continue;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e && typeof e.x === 'number' && typeof e.y === 'number') { e._px = e.x; e._py = e.y; }
    }
  }
  const hs = g.heroes;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i]; if (!h) continue;
    const d = h.dog; if (d && typeof d.x === 'number') { d._px = d.x; d._py = d.y; }
    /* v356：位移技能激活期间豁免 LOOP_SNAP 瞬移判定（本步开始前的状态，由 interpBlend 读取）
       ——三连斩/奔月/跃击/龙突/水符/象鼻拉拽/追魂/仙鹤飞行这些「合法位移」永远不会被当成瞬移跳过插值 */
    h._ns = (h.dash || (h.huntT || 0) > 0 || (h.bxPullT || 0) > 0 || (h.craneT || 0) > 0) ? 1 : 0;
  }
}
function interpBlend(e, a) {
  const px = e._px, py = e._py;
  if (px === undefined || py === undefined) return;
  const dx = e.x - px, dy = e.y - py;
  if (dx === 0 && dy === 0) return;
  if (!e._ns && !(e._nsStep !== undefined && G && e._nsStep === G._liN) && (dx > LOOP_SNAP || dx < -LOOP_SNAP || dy > LOOP_SNAP || dy < -LOOP_SNAP)) return;   // 瞬移类位移：不插值（位移技能激活中的英雄豁免，见 interpSavePrev；本步刚开的冲刺比步号豁免）
  e._rx = e.x; e._ry = e.y;
  e.x = px + dx * a; e.y = py + dy * a;
  INTERP_TOUCHED.push(e);
}
function interpApply(a) {
  if (!(a > 0 && a < 0.999)) return;
  const g = G; if (!g) return;
  INTERP_TOUCHED.length = 0;
  for (let L = 0; L < INTERP_LISTS.length; L++) {
    const arr = g[INTERP_LISTS[L]];
    if (!arr || !arr.length) continue;
    for (let i = 0; i < arr.length; i++) { const e = arr[i]; if (e && typeof e.x === 'number' && typeof e.y === 'number') interpBlend(e, a); }
  }
  if (g.heroes) for (let i = 0; i < g.heroes.length; i++) { const d = g.heroes[i] && g.heroes[i].dog; if (d) interpBlend(d, a); }
  /* 相机用同一 alpha 插值：镜头按英雄真实坐标算出，跟英雄同相位插值后英雄仍严格居中，不会左右抖 */
  const pcx = g._pcamx, pcy = g._pcamy;
  if (pcx !== undefined) {
    const cdx = g.camx - pcx, cdy = g.camy - pcy;
    if (cdx <= LOOP_SNAP && cdx >= -LOOP_SNAP && cdy <= LOOP_SNAP && cdy >= -LOOP_SNAP) {
      g._rcamx = g.camx; g._rcamy = g.camy; g._rcam = 1;
      g.camx = pcx + cdx * a; g.camy = pcy + cdy * a;
    }
  }
}
function interpRestore() {
  for (let i = 0; i < INTERP_TOUCHED.length; i++) { const e = INTERP_TOUCHED[i]; e.x = e._rx; e.y = e._ry; }
  INTERP_TOUCHED.length = 0;
  const g = G;
  if (g && g._rcam) { g.camx = g._rcamx; g.camy = g._rcamy; g._rcam = 0; }
}
/* 切后台 / 窗口失焦：清掉残留按键与摇杆（blur 时收不到 keyup，不复位会一直朝一个方向走）；
   回前台把时钟归零，下一帧 dt 从 0 起算——不补后台时间、不批量结算、不瞬移 */
function _clearHeldInput() {
  try { for (const k in keys) keys[k] = false; } catch (e) {}
  try { atkHold = false; } catch (e) {}
  try {
    if (typeof stick !== 'undefined' && stick.on) {
      stick.on = false; stick.id = null; stick.vx = 0; stick.vy = 0;
      if (typeof parkStick === 'function') parkStick();
    }
  } catch (e) {}
  /* v358：切后台 / 失焦时顿帧（hold 计数与预算记录）立刻清零，回来不会继续冻结 */
  try { if (typeof G !== 'undefined' && G) { G.holdN = 0; if (G.holdLog) G.holdLog.length = 0; } } catch (e) {}
}
document.addEventListener('visibilitychange', function () {
  try {
    if (!G || !G.on || G.over) return;
    if (document.hidden) _clearHeldInput();
    else { G.ts = 0; G.acc = 0; G.alpha = 1; G.holdN = 0; if (G.holdLog) G.holdLog.length = 0; }
  } catch (e) {}
});
try { addEventListener('blur', function () { if (G && G.on && !G.over) _clearHeldInput(); }); } catch (e) {}
/* ---------- 建立对局 ---------- */
function resolveBattleSeat(seats, preferred) {
  if (Array.isArray(seats) && preferred >= 0 && preferred < 8 && seats[preferred]) return preferred | 0;
  if (!Array.isArray(seats)) return 0;
  const pid = (typeof NET !== 'undefined' && NET && NET.pid) || '';
  const uid = (typeof NET !== 'undefined' && NET && NET.uid) || '';
  const name = (typeof NET !== 'undefined' && NET && NET.name) || '';
  let i = -1;
  if (pid) i = seats.findIndex(s => s && s.pid && s.pid === pid);
  if (i < 0 && uid) i = seats.findIndex(s => s && s.uid && s.uid === uid);
  if (i < 0 && name) i = seats.findIndex(s => s && s.name && s.name === name);
  if (i < 0) i = seats.findIndex(Boolean);
  return i >= 0 ? i : 0;
}
/* 战斗 BGM 优先：等战斗音乐开始播放后再预热大量打击音效，避免开场就把音频连接/带宽抢光 */
function warmSFXAfterMusic() {
  try {
    if (typeof location !== 'undefined' && /^https?:/i.test(location.href || '') && typeof window !== 'undefined' && window.setTimeout) {
      const go = function () { try { warmSFX(); } catch (e) {} };
      if (_bgm && typeof _bgm.addEventListener === 'function' && _bgmTrack === 'battle') {
        let done = false;
        const onPlay = function () {
          if (done) return; done = true;
          try { _bgm.removeEventListener('playing', onPlay); } catch (e) {}
          try { window.setTimeout(go, 700); } catch (e) { go(); }
        };
        try { _bgm.addEventListener('playing', onPlay); } catch (e) {}
        window.setTimeout(function () {
          if (done) return; done = true;
          try { _bgm.removeEventListener('playing', onPlay); } catch (e) {}
          go();
        }, 1400);
        return;
      }
      window.setTimeout(go, 500);
      return;
    }
  } catch (e) {}
  warmSFX();
}
function startBattle(opt) {
  /* v360：新开一局先清空高频特效对象池（free 栈 + 统计）；上一局的对象随旧 G.fx 一起丢弃，不残留、不泄漏引用 */
  try { if (typeof fxPoolReset === 'function') fxPoolReset(); } catch (e0) {}
  try { if (typeof qualityBattleStart === 'function') qualityBattleStart(); } catch (e0) {}
  bgmStart('battle'); warmSFXAfterMusic();
  /* 语音键：新开一局先收起来，进帧后由 netTagTick→battleMicSync 按「是否联机局」决定显不显示 */
  (function () { var bm = document.getElementById('battleMic'); if (bm) bm.classList.remove('show'); var bc = document.getElementById('battleCall'); if (bc) bc.classList.remove('show'); })();
  const testOpt = !!(opt && opt.test);
  const seatPlan = (opt && opt.seats && opt.seats.length === 8) ? opt.seats : null;
  let mySeat = (opt && opt.mySeat != null) ? (opt.mySeat | 0) : 0;
  const netOpt = (opt && opt.net) || null;
  if (seatPlan) {
    mySeat = resolveBattleSeat(seatPlan, mySeat);
    if (netOpt && typeof NET !== 'undefined' && NET) NET.seat = mySeat;
  }
  const meDef = HERO_MAP[SAVE.main] || HEROES[0];
  const TEST_ARENA = { px: 850, py: 1020, dx: 1030, dy: 1020 };   // 空旷擂台：左玩家、右木桩
  let testDummy = null;
  const off = [[-80, -60], [40, -110], [120, 10], [-10, 120]];
  const heroes = [];
  const put = (def, team, isPlayer, name, i, pid, seat, skin, fabaoIds) => {
    const h = makeHero(def, team, isPlayer, name, fabaoIds);
    /* 局内皮肤：只有原版有对应皮肤模型的 skinN 才生效，其余一律默认皮肤 */
    h.skin = (skin && skin !== 'default' && typeof HERO_SKIN_BODY !== 'undefined' && HERO_SKIN_BODY[def.id] && HERO_SKIN_BODY[def.id][skin]) ? skin : 'default';
    /* 开局就在己方据点里出生：蓝队＝左据点，红队＝右据点 */
    const b = POINT_DEF[team], sg = team ? -1 : 1;
    const offIdx = ((i | 0) % 4 + 4) % 4;
    h.x = clamp(b.x + off[offIdx][0] * sg * 0.55, 40, WORLD - 40);
    h.y = clamp(b.y + off[offIdx][1] * 0.55, PLAY_Y0 + 16, PLAY_Y1 - 16);
    h.seat = (seat == null ? heroes.length : seat);
    h.netPid = pid || null;              // 联机：这个英雄由哪台机器操控
    /* 远端真人英雄的「最后收到输入时间」必须从开局算起：
       初值 0 会让主机第一帧就判他掉线，直接把英雄交给人机（从此输入包全部找不到人） */
    if (pid) h.inAt = Date.now();
    h.stillAt = Date.now();              // 远端英雄：最后一次「真的在走」的时间（静止 20 秒就托管）
    h.actAt = Date.now();                // 本地玩家：最后一次操作时间
    h.afk = 0;                           // 本地玩家是否已被交给人机托管
    h.wasHuman = pid ? 1 : 0;            // 曾经是真人：掉线后可以被原主人重连接管
    /* 行为模式与随机数都按座位号派生：本地/联机、主机/从机算出来的“性格”与随机序列完全一致 */
    h.aiP = null;
    h.aiR = srand(7717 + ((h.seat | 0) * 7919) + (team ? 131 : 7));
    h.engT = 0; h.runeT = 0;
    if (def.id === 'yangjian') h.dog = makeDog(h);   // 二郎神自带哮天犬
    heroes.push(h); return h;
  };
  if (testOpt) {
    /* 测试模式：只有玩家 + 一个 3000 血金角木桩，没有人机 / 野怪 */
    const meH = put(meDef, 0, true, '你', 0, null, 0, (SAVE.skin && SAVE.skin[meDef.id]) || 'default');
    meH.x = TEST_ARENA.px; meH.y = TEST_ARENA.py;
    testDummy = put(HERO_MAP['jinjiao'] || HEROES[0], 1, false, '木桩·金角', 0, null, 4);
    testDummy.isDummy = true;
    testDummy.maxHp = 3000; testDummy.hp = 3000; testDummy.baseHp = 3000;
    testDummy.homeX = TEST_ARENA.dx; testDummy.homeY = TEST_ARENA.dy;
    testDummy.x = TEST_ARENA.dx; testDummy.y = TEST_ARENA.dy;
    testDummy.face = -1;
  } else if (seatPlan) {
    /* 房间模式：按座位表建 8 个英雄，座位 0-3 = 蓝队（地图左），4-7 = 红队（地图右） */
    const myTeam = mySeat < 4 ? 0 : 1;
    const myIdx = myTeam === 0 ? mySeat : mySeat - 4;
    const mySt = seatPlan[mySeat];
    put(meDef, myTeam, true, '你', myIdx, netOpt ? NET.pid : null, mySeat, (mySt && mySt.skin) || (SAVE.skin && SAVE.skin[meDef.id]) || 'default');   /* 玩家必须是 heroes[0] */
    const taken = { [meDef.id]: 1 };
    for (let i = 0; i < 8; i++) {
      if (i === mySeat) continue;
      const st = seatPlan[i];
      const team = i < 4 ? 0 : 1;
      const idx = team === 0 ? i : i - 4;
      if (st && st.hero) {
        const d = HERO_MAP[st.hero] || HEROES[0];
        taken[d.id] = (taken[d.id] || 0) + 1;
        /* v293：主机自己的座位在开局名单里是 kind:'me'（不是 'p'），旧版只认 'p'，
           从机就认不出主机玩家这个英雄是「远端真人」：netPid/wasHuman 都是空，
           按 pid 找人的逻辑（离开、认领、投降计数）在从机一侧全部落空。两种 kind 都认。 */
        const pid = (st.pid && st.pid !== NET.pid && (st.kind === 'p' || st.kind === 'me')) ? st.pid : null;
        put(d, team, false, st.name || ('玩家' + (100 + i)), idx, pid, i, st.skin || '', st.fabao || []);
      }
      /* 空座位就是空的：不加电脑顶替，双方加几个人机就打几个人 */
    }
  } else {
    const rest = shuffle(HEROES.filter(h => h.id !== meDef.id));
    const allyDefs = rest.slice(0, 3);
    const foeDefs = shuffle(HEROES.filter(h => h.id !== meDef.id)).slice(0, 4);
    put(meDef, 0, true, '你', 0, null, 0, (SAVE.skin && SAVE.skin[meDef.id]) || 'default');
    /* v316：单机人机也使用生成的“人机+数字”名字（如 人机784），头顶不再出现“队友·/敌·”前缀 */
    const botUsed = {};
    const nextBotName = () => { const n = roomBotName(botUsed); botUsed[n] = 1; return n; };
    allyDefs.forEach((d, i) => put(d, 0, false, nextBotName(), i + 1, null, i + 1));
    foeDefs.forEach((d, i) => put(d, 1, false, nextBotName(), i, null, i + 4));
  }

  /* 战斗素材按本局英雄按需预加载：地图 / 野怪 / 符文 / 流沙白象特效 / 本局用到的英雄小人（不拉无用皮肤） */
  try {
    if (typeof preloadBattleArt === 'function') preloadBattleArt(heroes.map(function (h) { return [h.def.id, h.skin || 'default']; }));
  } catch (e) {}
  const rng = srand(7712), decor = [];
  for (let i = 0; i < 520; i++) {
    const dx = rng() * WORLD, dy = PY0 + rng() * (PY1 - PY0);
    if (Math.hypot(dx - 1200, dy - 1200) < 340) continue;   // 中央天池
    if (PLAT.some(p => dx > p.x - 10 && dx < p.x + p.w + 10 && dy > p.y - 10 && dy < p.y + p.h + 10)) continue;
    decor.push({ x: dx, y: dy, k: Math.floor(rng() * 4), s: 0.7 + rng() * 0.9 });
  }

  G = {
    on: true, over: false, paused: false, t: 0, camx: 0, camy: 0,
    heroes, projs: [], balls: [], zones: [], breaths: [], shades: [], casts: [], blades: [], tokens: [], pets: [], creeps: [], fx: [], hhBooms: [], decor, ouyiMark: null,
    liushaPearls: [], liushaExits: [], bxNoses: [], bxSlashes: [], bxHits: [],
    clouds: [],                       // 雷云已删除（只保留缩圈外的压迫伤害）
    ringR: 0,
    points: POINT_DEF.map((p, i) => ({ x: p.x, y: p.y, r: p.r || POINT_R, idx: i, home: p.home,
      owner: p.home === undefined ? -1 : p.home, prog: [0, 0],
      tree: { pool: 0, timer: 0 }, gold: null, pulse: 0 })),
    runePts: RUNE_DEF.map((s, i) => ({ x: s.x, y: s.y, rot: s.rot, pad: s.pad, i, type: RUNE_T[i % 5], cool: 0, taken: false })),
    portals: PORTAL_DEF.map(p => ({ x: p.x, y: p.y, tx: p.tx, ty: p.ty, r: 48 })),
    final: { team: -1, t: 0, fired: false },
    camps: CAMP_DEF.map(c => ({ x: c.x, y: c.y, elite: !!c.elite })),
    nextRune: 0, lastHud: 0, king: null, shk: 0, hs: 0,
    creepRespawns: [], eliteT: CFG.eliteWave,   // v394：桃妖逐只死亡计时队列 / 桃精 120s 固定补缺计时
    /* 测试模式：无对局结算 / 无缩圈 / 右侧输出表数据 */
    testMode: testOpt, testDummy: testOpt ? testDummy : null, testElites: [],
    testDmgLog: [], testDmgTotal: 0, testDmgCount: 0, testDmgLastT: null,
    deathDim: 0                        // 己方英雄阵亡时的全屏压暗程度（0~1，平滑淡入淡出）
  };
  try { verDeferForBattle(); } catch (e) {}
  G.tokenId = 1;
  G.cidSeq = 0;
  if (!testOpt) {
    /* v391：正常对局开局所有固定刷新点全部出怪：桃妖 42 只 + 桃精 14 只（均原地站桩、不攻击） */
    spawnCreepWave(false, true);
    spawnEliteWave(true);
  }
  /* 动作帧预加载：对局里出现的英雄，进局就把普攻/3 技能序列帧全拉下来，避免第一次出手卡一下 */
  heroes.forEach(h => { if (h.def) actPreload(h.def.id, (h.skin && h.skin !== 'default') ? h.skin : 'default'); });
  if (testOpt) {
    /* 测试地图：正中央保留 4 个不攻击、不移动的精英木桩 */
    const midSpots = [[1200, 1134], [1290, 1200], [1200, 1266], [1110, 1200]];
    midSpots.forEach(p => {
      const c = makeCreep(p[0], p[1], true);
      c.isTestElite = true;
      c.testRanged = false;
      c.home = { x: p[0], y: p[1] };
      c.speed = 0; c.atk = 0; c.atkTimer = 999; c.range = 0; c.wander = null; c.face = -1;
      G.creeps.push(c); G.testElites.push(c);
    });
    /* 上方中立据点下方新增 4 个站桩攻击精英：不移动，但会主动投桃；死了 1 秒原地复活 */
    const topPoint = POINT_DEF[2];
    const topSpots = [-180, -60, 60, 180].map(dx => [topPoint.x + dx, topPoint.y + 150]);
    topSpots.forEach((p, i) => {
      const c = makeCreep(p[0], p[1], true);
      c.isTestElite = true;
      c.testRanged = true;
      c.home = { x: p[0], y: p[1] };
      c.speed = 0; c.wander = null; c.atkTimer = 0.45 + i * 0.18; c.face = 1;
      G.creeps.push(c); G.testElites.push(c);
    });
  }
  /* 联机：主机跑完整模拟并推快照；副机只画 + 上报输入 */
  G.net = netOpt ? {
    role: netOpt.role || 'host', hostPid: netOpt.hostPid || '', t0: netOpt.t0 || 0,
    lastSnap: 0, lastIn: 0, snapAt: Date.now(), g: 0, lag: 0
  } : null;
  $('#result').classList.remove('on');
  try { if (typeof scorePanelClose === 'function') scorePanelClose(); } catch (e0) {}   // v389：新开一局先收起战绩栏
  fitCanvas();
  if (stickReady) parkStick();
  buildHUD();
  testDmgSync();
  go('battle');
  updateHUD(true);
  if (testOpt) toast('测试模式 · 金角木桩 3000 血 · 中央 4 精英木桩 + 上方据点下 4 攻击精英 · 击败 1 秒原地复活');
  else toast('4V4 夺桃开始 · 队伍仙桃满 1000 进决胜时刻');
  try {
    MSLOG.lastQ = 0; MSLOG.lastPerf = 0;
    MSLOG.tag = netOpt ? '联机对局' : (testOpt ? '测试' : '单机对局');
    MSLOG.log('battle', '对局开始', { test: testOpt ? 1 : 0, mode: netOpt ? '联机' : '单机', seat: mySeat,
      role: netOpt ? netOpt.role : '', hostPid: netOpt ? (netOpt.hostPid || '') : '', myPid: netOpt ? NET.pid : '',
      myHero: meDef.id,
      heroes: heroes.map(function (h) { return [(h.def && h.def.id) || '', h.team, h.isPlayer ? 'me' : (h.netPid ? 'p:' + String(h.netPid).slice(-4) : 'ai'), h.seat]; }),
      creeps: G.creeps.length, cidSeq: G.cidSeq | 0 });
    MSLOG.autoSave(true);
  } catch (e) {}
  try { mslogMatchBegin(netOpt, meDef, mySeat); } catch (e) {}
  const g = G;
  g.acc = 0; g.alpha = 1;
  /* v365：进战斗前先在载入/倒计时阶段预热本局全部英雄本体/动作帧与战斗贴图 decode；
     预热期间 g._prewarm=1，烘焙统一计 bakePre，不进入战斗后的 bake 计数。预热完成后再启动主循环。 */
  var startFrameLoop = function () {
    if (G !== g || !g.on || g._loopOn) return;
    g._loopOn = 1; g._prewarm = 0;
    requestAnimationFrame(function frame(ts) {
    if (G !== g || !g.on) return;
    /* v367：100~130Hz 高刷屏（实测空载 rAF ≈8.3ms）把渲染节流到约 60Hz：每两个 vsync 画一帧，
       避免每秒 120 次整屏重绘把帧耗时推过 8.3ms 预算导致节奏抖动；60Hz 屏或已掉帧（间隔≥13ms）时此闸门不生效。 */
    try {
      var _rf = (typeof MSLOG !== 'undefined' && MSLOG.refresh && MSLOG.refresh.hz) || 0;
      if (_rf >= 100 && _rf <= 130) {
        if (g._paintTs && ts - g._paintTs < 13) { g._gateSkip = (g._gateSkip | 0) + 1; requestAnimationFrame(frame); return; }
        g._paintTs = ts;
      }
    } catch (e0) {}
    var __fT0 = 0;
    try { __fT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0; } catch (eT0) {}
    /* 任何一帧里的异常（坏包、对端突然消失、数组被改坏）都不许跳过下一帧的 requestAnimationFrame，
       否则整局画面就定在那里，看着像"卡死" */
    try {
    /* v355 主循环帧时间：
       · 间隔 >500ms（系统挂起/切后台回来且没走 visibilitychange）这一帧直接算 0，不补帧、不批量结算；
       · dt 上限 LOOP_MAX_FRAME(50ms)：掉帧时一帧最多补 3 个固定步，宁可靠慢放追，也不让逻辑一帧跳 50ms+；
       · 逻辑按固定步长 LOOP_STEP(1/60) 推进，一帧最多 LOOP_MAX_STEPS 步，追不上就丢余量（不攒帧、不螺旋）；
       · 渲染用 alpha = 剩余时间 / 步长 在「上一步 → 这一步」之间插值，高刷屏也顺滑。 */
    if (!g.ts) g.ts = ts;
    let dt = (ts - g.ts) / 1000;
    g.ts = ts;
    try { if (typeof MSLOG !== 'undefined' && MSLOG.pfFrame && dt > 0 && dt <= 0.5) MSLOG.pfFrame(dt * 1000); } catch (e0) {}
    /* v369：368 的动态降分辨率实测无效（降到 0.62 仍 3.0% 长帧），已停用并恢复画质；
       改为长帧归因：dt>25ms 时看上一帧的 JS 总耗时（>12ms=JS 侧；≤12ms=浏览器合成/系统侧） */
    try {
      if (dt > 0 && dt <= 0.5 && typeof MSLOG !== 'undefined' && MSLOG.pfAttr) MSLOG.pfAttr(dt * 1000, (g._jsLast == null ? null : g._jsLast));
    } catch (eRS) {}
    try { if (typeof qualityTick === 'function' && dt > 0 && dt <= 0.5) qualityTick(dt * 1000); } catch (e0) {}
    if (!(dt > 0) || dt > 0.5) dt = 0;
    if (dt > LOOP_MAX_FRAME) dt = LOOP_MAX_FRAME;
    // 帧率统计：每 0.5 秒结算一次（右上角数字）
    g.fpsN = (g.fpsN || 0) + 1;
    if (!g.fpsT) { g.fpsT = ts; }
    else if (ts - g.fpsT >= 500) { g.fps = g.fpsN * 1000 / (ts - g.fpsT); g.fpsN = 0; g.fpsT = ts; }
    const netb = g.net;
    const netWait = !!(netb && netb.t0 && Date.now() < netb.t0);
    let needInterp = false;
    if (!g.paused && !g.over && !netWait) {
      /* v221：模拟与渲染分开兜底。以前共用外层 try —— update 一旦抛错，后面的 render() 就不执行，
         画面停在上一帧、rAF 还在转，看起来就是「彻底卡死」。现在模拟出错只丢这一帧逻辑，照样画 */
      if (netb && netb.role === 'guest') {
        /* 从机只做快照回放（sync-snapshot 内部自己平滑），不跑本地模拟，沿用单步可变 dt */
        g.acc = 0; g.alpha = 1;
        try { netGuestTick(dt); } catch (e) {
          g.simErr = (g.simErr || 0) + 1;
          if (g.simErr <= 3) { try { console.warn('sim error', e); } catch (e2) {} }
          if (g.simErr <= 5 || g.simErr % 100 === 0) { try { MSLOG.log('err', 'sim error ×' + g.simErr, MSLOG.errInfo(e)); } catch (e3) {} }
        }
      } else {
        const __pfU = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;   // v360（收尾B）：只量耗时
        g.acc += dt;
        let steps = 0, holdFroze = false;
        while (g.acc >= LOOP_STEP && steps < LOOP_MAX_STEPS && !g.over) {
          g.acc -= LOOP_STEP;
          /* v358：命中顿帧——holdN>0 的这一步不推进逻辑（只把计数减 1），这一步的时间直接丢弃：不攒帧、不插队、不排队；
             渲染照常，alpha 钉在 1（画面停在「刚命中」那个逻辑点），不来回抖。不是时间缩放，不碰 LOOP_STEP / G.hs */
          if ((g.holdN || 0) > 0) { g.holdN--; holdFroze = true; break; }
          interpSavePrev(g);
          needInterp = true;
          try { update(LOOP_STEP); } catch (e) {
            g.acc = 0;
            g.simErr = (g.simErr || 0) + 1;
            if (g.simErr <= 3) { try { console.warn('sim error', e); } catch (e2) {} }
            if (g.simErr <= 5 || g.simErr % 100 === 0) { try { MSLOG.log('err', 'sim error ×' + g.simErr, MSLOG.errInfo(e)); } catch (e3) {} }
            break;
          }
          steps++;
          /* v360（收尾A）：本步刚 arm 顿帧时不再提前 break、也不再清零 acc —— 把本帧剩余 acc 留给下一次循环去消费 hold 步；
             只有真正消费到 hold 步（上面的 holdN-- 分支）才 acc=0 / alpha=1。避免 arm 帧把最多 1 步的余量白丢 */
        }
        if (holdFroze) { g.acc = 0; g.alpha = 1; }
        else {
          /* 还欠 1 步以上 = 这一帧追不上（掉帧/低端机）：余量直接丢弃（宁可整局慢放，不攒帧、不瞬移） */
          if (g.acc >= LOOP_STEP) g.acc = g.acc % LOOP_STEP;
          g.alpha = g.acc / LOOP_STEP;
        }
        if (netb && !g.over) { try { netSnapSend(); } catch (e4) { try { MSLOG.log('err', 'snap send error', MSLOG.errInfo(e4)); } catch (e5) {} } }
        if (__pfU) { try { MSLOG.pfUp(performance.now() - __pfU); } catch (e6) {} }
      }
    } else { g.acc = 0; g.alpha = 1; g.holdN = 0; if (g.holdLog) g.holdLog.length = 0; }   // v358：暂停 / 结算 / 等开局：顿帧计数立刻清零
    if (needInterp) interpApply(g.alpha);
    const __pfR = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;   // v360（收尾B）
    try { render(); } catch (e) {
      g.renErr = (g.renErr || 0) + 1;
      if (g.renErr <= 3) { try { console.warn('render error', e); } catch (e2) {} }
      if (g.renErr <= 5 || g.renErr % 100 === 0) { try { MSLOG.log('err', 'render error ×' + g.renErr, MSLOG.errInfo(e)); } catch (e3) {} }
    } finally { if (needInterp) interpRestore(); }
    if (__pfR) { try { MSLOG.pfRender(performance.now() - __pfR); } catch (e6) {} }
    // DOM 同步每 6 帧做一次即可（每帧写 DOM 会造成布局抖动、掉帧）
    g.domTick = (g.domTick || 0) + 1;
    if (g.domTick % 6 === 0) {
      syncPauseUI();
      netTagTick();
      if (G && G.heroes[0] && G.heroes[0].runeEl && G.heroes[0].runeEl.__sync) G.heroes[0].runeEl.__sync();
      try { if (typeof MSLOG !== 'undefined') MSLOG.perfTick(); } catch (e) {}
      try { if (typeof mslogMatchTick === 'function') mslogMatchTick(); } catch (e) {}
    }
    } catch (e) {
      try { console.warn('frame error', e); } catch (e2) {}
      try {
        g._fe = (g._fe || 0) + 1;
        if (g._fe <= 5 || g._fe % 100 === 0) MSLOG.log('err', 'frame error ×' + g._fe, MSLOG.errInfo(e));
      } catch (e3) {}
    }
    try {
      if (__fT0 && typeof performance !== 'undefined' && performance.now) {
        var __fEnd = performance.now(), __fJs = __fEnd - __fT0;
        g._jsLast = __fJs;
        if (typeof MSLOG !== 'undefined') {
          if (MSLOG.pfJs) MSLOG.pfJs(__fJs);
          if (MSLOG.pfGap && g._fEndTs != null) MSLOG.pfGap(ts - g._fEndTs);
        }
        g._fEndTs = __fEnd;
      }
    } catch (eJs) {}
    if (!g.over && G === g) requestAnimationFrame(frame);
    });
  };
  try {
    if (typeof prewarmBattleArt === 'function') {
      g._prewarm = 1;
      var pwPairs = heroes.map(function (h) { return [(h.def && h.def.id) || h.id, (h.skin && h.skin !== 'default') ? h.skin : 'default']; });
      var pw = prewarmBattleArt(pwPairs);
      if (pw && typeof pw.then === 'function') pw.then(startFrameLoop, startFrameLoop);
      else startFrameLoop();
    } else startFrameLoop();
  } catch (e) { startFrameLoop(); }
}

function makeHero(def, team, isPlayer, name, fabaoIds) {
  const fbIds = fabaoIdsNormalize(fabaoIds || (isPlayer ? activeFabaoIds() : []));
  const hp = Math.round(def.hp);
  const h = {
    isHero: true, def, hero: def, team, isPlayer, name, color: def.color,
    x: 0, y: 0, r: 15, face: team ? -1 : 1,
    faceY: 0, faceYT: 0, faceS: 0, faceHoldT: 0,   // v386 纯本地视觉：朝向纵向档位（+1 朝上/0 水平/-1 朝下）、目标档位、行进水平符号（纯上下=0）；v393 出手后朝向锁定时长
    yaw: team ? Math.PI : 0, yawT: team ? Math.PI : 0,   // v387 纯本地视觉：真实轮盘朝向角 β（弧度；0右/π/2下/π左/-π/2上），仅供方向帧选档，不进快照
    maxHp: hp, hp, atk: Math.round(def.atk), def_: 0, defR: def.defR || 0.7,
    speed: Math.round(du(def.speed)), range: du(def.atkRange) * HERO_ATK_RANGE_MUL, atkCd: (def.atkCd || 0.8) * heroAtkCdBaseMul(def),
    atkTimer: 0, peaches: 0, cap: def.cap || CAP[def.id] || 600, kills: 0, deaths: 0, assists: 0,   // v389：战绩栏 K/D/A（deaths/assists 缺省 0，随快照尾部同步）
    level: 1, xp: 0, alive: true, dead: false, respawnT: 0, deathX: 0, deathY: 0,
    dieT: 0, deathFallDir: 1, deathFace: 1, _dieDust: 0,
    cds: def.skills.map(() => 0), cdMul: 1,
    skChg: def.skills.map(s0 => s0.charges || 0), skChgT: def.skills.map(() => 0),
    wep: 0, hunt: null, huntT: 0, dash: null, dashT: 0,
    asShots: 0, asMul: 0,                     // 巨灵神·巨灵狂击：剩几次普攻吃 4 倍攻速
    runT: 0, roll: 0, rollT: 0, rollSpin: 0, rollDir: 0, rollBreakT: 0, combatT: 0,   // 巨灵神·巨灵滚滚（隐藏）：脱战计时 / 滚动中 / 滚动已持续 / 旋转角 / 本次滚动锁定旋向 / 被破坏后的减速期剩余秒 / 战斗状态
    dog: null, daoCd: 0, daoGlow: 0, daoLock: 0,
    lsRiver: null, lsRiverIn: false,
    bxDef: def.id === 'baixiangwang' ? 2 : 0, bxNextSlash: 0, bxHitRef: null, bxHitN: 0, bxSpear: null, bxPull: null, bxPullT: 0,
    xblAtkCd: 0, xblWeiT: 0, xblWeiLayers: 0, xblUsed: [0, 0, 0], xblReady: [0, 0, 0],
    xblComboN: 0, xblComboT: 0, xblLastFinale: 0, xblDanceT: 0, xblDanceTotal: 0.8, xblDanceNext: 0, xblDanceDef: 0, xblDanceStrong: 0, xblDancePower: 0, xblDanceS: null,
    xblPulse: null, xblOutT: 0, xblRootImmT: 0, xblMoveVoiceT: 4,
    craneCd: 0, craneMax: CRANE[def.id] || 30, craneT: 0,
    rune: null, cloudT: 0, moved: false, think: 0, brew: 0, portChan: 0, pick: 0,
    buffs: { atkUp: 0, spdUp: 0, defUp: 0, slow: 0, stun: 0, markT: 0, shield: 0,
      atkT: 0, spdT: 0, defT: 0, slowT: 0, stunT: 0, shieldT: 0, immT: 0, cloudImm: 0, bigT: 0, woodT: 0,
      ls: 0, lsT: 0, superArmor: 0, atkSpdMul: 0, atkSpdT: 0, size: 1, bigVisT: 0, bigScale: 1, bigVisDur: 1, rangeMul: 1,
      freezeT: 0, yjIceT: 0, yjRedT: 0, yjPower: 0, sanmeiN: 0, sanmeiT: 0, ccImmT: 0,
      rootT: 0, rootSrc: null, liushaSlowT: 0, liushaSlowN: 0, liushaSlowSrc: null,
      bxFearT: 0, bxFearSrc: null, bxFearAx: 0, bxFearAy: 0, bxAtkT: 0, bxAtkSrc: null, bxShieldN: 0, src: {} },
    home: null, wander: null,
    // —— 技能树（英雄升级给 1 点，可加点提升技能等级 / 天赋） ——
    sklv: def.skills.map(() => 0), pasLv: 0, pts: 0,
    // —— 施法表现：前摇、蓄力、收招 ——
    castT: 0, castMax: 0, castIdx: -1, castA: 0, castB: 0, atkAnim: 0, castPop: 0, actKey: null, actT: 0,
    actDir: undefined, atkSign: 0, actIdx: undefined, yjDashStage: 0, yjDashT: 0, yjDashDir: undefined,   // v384 纯视觉动作字段（不进快照）
    baseAtk: Math.round(def.atk), baseHp: hp, baseSpd: Math.round(def.speed),
    baseCdMul: 1, gAtk: 0, gHp: 0, skillDmgBonus: 0, physDmgBonus: 0, cdReduce: 0,
    pasDmg: 1, pasCd: 1, pasAtkDmg: 1, finalDmg: 1,
    fabao: fbIds, fbState: fabaoStateInit(fbIds), fbShield: 0, fbQkHpUnlocked: false
  };
  recalcHero(h);
  return h;
}
/* v357：清空「动作表现」状态 —— 被打断（眩晕/冻结/魅惑=眩晕）时在 1 步（≤1 帧）内全部归零：
   前摇读条（castT/castIdx/castMax/castA/castB 与方向锁 castUx/castUy/castD/castAbs）、普攻收招弧 atkAnim、
   动作序列帧 actKey/actT/actDurD、小青刀意的抬手定身 daoLock。
   以前被打断后 actT / atkAnim 还会接着播完（晕着还在挥刀 / 蓄力），castUx、castAbs 等锁定字段也留在身上 */
function clearActState(h) {
  if (!h) return;
  h.castT = 0; h.castMax = 0; h.castIdx = -1; h.castA = 0; h.castB = 0;
  h.castUx = undefined; h.castUy = undefined; h.castD = 0; h.castAbs = false;
  h.atkAnim = 0; h.actKey = null; h.actT = 0; h.actDurD = 0; h.daoLock = 0;
  /* v384：方向性动作表现字段一并清掉（眩晕/受击恢复后不残留方向、AtkSign、三连斩段数计时） */
  h.actDir = undefined; h.atkSign = 0; h.actIdx = undefined;
  h.yjDashStage = 0; h.yjDashT = 0; h.yjDashDir = undefined;
}
/* 死亡即清状态：增益 / 控制 / 变身 / 位移 / 前摇全部归零，复活后不继承（等级、技能等级、冷却、桃子、符文、武器形态不动） */
function clearHeroState(h) {
  if (!h || !h.isHero) return;
  const b = h.buffs;
  if (b) {
    b.atkUp = 0; b.spdUp = 0; b.defUp = 0; b.slow = 0; b.stun = 0; b.markT = 0; b.shield = 0;
    b.atkT = 0; b.spdT = 0; b.defT = 0; b.slowT = 0; b.stunT = 0; b.shieldT = 0;
    b.immT = 0; b.cloudImm = 0; b.bigT = 0; b.woodT = 0; b.ls = 0; b.lsT = 0; b.superArmor = 0;
    b.atkSpdMul = 0; b.atkSpdT = 0; b.size = 1; b.bigVisT = 0; b.bigScale = 1; b.bigVisDur = 1; b.rangeMul = 1;
    b.freezeT = 0; b.yjIceT = 0; b.yjRedT = 0; b.yjPower = 0; b.sanmeiN = 0; b.sanmeiT = 0;
    b.ccImmT = 0;
    b.rootT = 0; b.rootSrc = null; b.liushaSlowT = 0; b.liushaSlowN = 0; b.liushaSlowSrc = null;
    b.bxFearT = 0; b.bxFearSrc = null; b.bxAtkT = 0; b.bxAtkSrc = null; b.bxShieldN = 0;
    b.src = {};
  }
  if (h.lsRiver && h.lsRiver.life > 0) h.lsRiver.life = 0;
  h.lsRiver = null; h.lsRiverIn = false;
  if (h.def && h.def.id === 'baixiangwang') {
    h.bxNextSlash = 0; h.bxHitRef = null; h.bxHitN = 0; h.bxSpear = null; h.bxPull = null; h.bxPullT = 0;
    h.bxDef = 2;
  }
  clearActState(h);   // v357：动作表现状态（含 castUx/castD/castAbs/actDurD）一并清掉
  h.castPop = 0;
  h.hurtT = 0; h.kbLeft = 0; h.kbTok = undefined; h.kbTokT = undefined;   // v358：受击闪白 / 未走完的微击退随死亡清掉（复活不继承）
  /* 小白龙：死亡清掉连招窗口/神威/龙舞防御与脉冲（龙斩与技能冷却保留） */
  h.xblWeiT = 0; h.xblWeiLayers = 0; h.xblUsed = [0, 0, 0]; h.xblReady = [0, 0, 0]; h.xblComboN = 0; h.xblComboT = 0;
  h.xblDanceT = 0; h.xblDanceNext = 0; h.xblDanceDef = 0; h.xblDanceStrong = 0; h.xblPulse = null; h.xblOutT = 0; h.xblLastFinale = 0;
  h.hunt = null; h.huntT = 0; h.dash = null; h.dashT = 0;
  h.asShots = 0; h.asMul = 0;                  // 巨灵神·巨灵狂击的剩余次数一并清掉
  h.runT = 0; h.roll = 0; h.rollT = 0; h.rollSpin = 0; h.rollDir = 0; h.rollBreakT = 0; h.rollDustT = 0; h._rlx = undefined; h._rly = undefined;   // 巨灵滚滚：蓄力/滚动/旋转随死亡清零（战斗状态 combatT 不在这里清：只能靠脱战倒计时自己解除）
  h.daoCd = 0; h.daoGlow = 0; h.daoLock = 0;   // 小青·刀意：冷却/绿光/定身随死亡重置（已触发的落刀仍会结算）
  h.craneT = 0; h.brew = 0; h.atkTimer = 0; h.moved = false;
  h.faceY = 0; h.faceYT = 0; h.faceS = 0; h.faceHoldT = 0;   // v386/v393：朝向视觉与出手朝向锁随死亡归零，复活不继承
  h.yaw = (h.team ? Math.PI : 0); h.yawT = h.yaw;   // v387：轮盘朝向角随死亡回到队伍默认左右（纯本地视觉，复活不继承旧朝向）
  h.cloudT = 0; h.wander = null; h.home = null;
  /* v329 新法宝瞬时状态随死亡清空；v351 起招魂幡不再叠层（zhStacks 仅留作旧快照占位） */
  if (h.fbState) {
    h.fbState.jlHealT = 0;
    h.fbState.xyStacks = 0;
    h.fbState.lianhuaTickT = 0; h.fbState.lianhuaDecay = 0; h.fbState.lianhuaHealing = 0;
    h.fbState.fx = {};
    /* v392：死亡只取消尚未打完的银龙双旋与无常琴表现；共鸣法宝的叠层/施法计数/8秒凝势保留 */
    h.fbState.ylSpins = null; h.fbState.wcProcT = 0;
  }
}
/* 依据英雄等级成长 + 天赋加点，重算攻击/生命/移速/防御/冷却 */
function recalcHero(h) {
  if (!h || !h.isHero) return;
  const d = h.def, P = d.pas || { k: 'none', p: 0 }, n = h.pasLv || 0;
  let am = 1, hm = 1, sm = 1, asMul = 1, dr = 1, asBonus = 0;
  h.skillDmgBonus = 0; h.physDmgBonus = 0; h.cdReduce = 0;
  h.pasDmg = 1; h.pasCd = 1; h.pasAtkDmg = 1; h.pasBs = 0;
  if (P.k === 'atk') am += n > 0 ? ((P.base || 0) + P.p * n) : 0;   // 嫦娥月光祝福：1级=base 5%+5%=10%，此后每级+5%
  else if (P.k === 'hp') hm += P.p * n;
  else if (P.k === 'spd') sm += P.p * n;
  else if (P.k === 'as') asBonus = (P.base || 0) + P.p * n;
  else if (P.k === 'dmg') h.skillDmgBonus = P.p * n;
  else if (P.k === 'bs') h.pasBs = P.p * n;    // 背水一战：血量低于一半时按当前血量实时结算，见 fDmg()
  else if (P.k === 'cd') h.cdReduce = n > 0 ? ((P.base || 0) + P.p * n) : 0;
  else if (P.k === 'def') dr = 1 - P.p * n;
  else if (P.k === 'xbl') { am += xblAtkPct(h); hm += xblHpPct(h); }
  if (h.fbQkHpUnlocked) hm *= 1.07;   // 乾坤圈满层挑战奖励：+7% 最大生命
  /* pdmg：天生带 base，之后每级再叠 p（Lv1=base，Lv5=base+4p）；同名百分比按数值相加。 */
  if (P.k === 'pdmg') h.physDmgBonus = n > 0 ? ((P.base || 0) + P.p * (n - 1)) : 0;
  h.pasDmg = 1 + (h.skillDmgBonus || 0);
  h.pasAtkDmg = 1 + (h.physDmgBonus || 0);
  /* v286：冷却缩减为同名数值相加；当前只有一个天赋来源，多来源时统一汇总到 cdReduce。 */
  h.pasCd = heroCdMul(h);
  h.atk = Math.round((h.baseAtk + h.gAtk) * am);
  const oldMax = h.maxHp;
  h.maxHp = Math.round((h.baseHp + h.gHp) * hm);
  if (oldMax) h.hp = Math.min(h.maxHp, h.hp + Math.max(0, h.maxHp - oldMax));
  else h.hp = h.maxHp;
  h.speed = Math.round(du(h.baseSpd) * sm);   /* baseSpd 是「距离/秒」，按固定 1 像素 = 1.6 距离换算成世界像素/秒 */
  h.atkCd = (d.atkCd || 0.8) * heroAtkCdBaseMul(d) / (1 + asBonus);
  h.defR = clamp((d.defR || 0.7) * dr, 0.2, 1);
  const oldCdMul = h.cdMul || 1;
  h.cdMul = (h.baseCdMul || 1) * h.pasCd;
  // 天赋改了冷却系数：正在倒计时的技能也按同一比例缩短，加点立刻见效（对所有技能）
  if (h.cds && oldCdMul > 0 && Math.abs(h.cdMul - oldCdMul) > 1e-6) {
    const kk = h.cdMul / oldCdMul;
    for (let ci = 0; ci < h.cds.length; ci++) if (h.cds[ci] > 0) h.cds[ci] *= kk;
    if (h.skChgT) for (let ci2 = 0; ci2 < h.skChgT.length; ci2++) if (h.skChgT[ci2] > 0) h.skChgT[ci2] *= kk;
    if (h.craneCd > 0) h.craneCd *= kk;
    if (h.daoCd > 0) h.daoCd *= kk;            // 刀意冷却同样随冷却缩减当场缩短
  }
  if (h.buffs) h.buffs.pasLs = 0;   // 二郎神旧版吸血被动已删除，避免旧存档/旧状态残留继续吸血
}
/* 原生 AI 自动加点：优先抬最低的主动技能，再点天赋（被交给人机托管的真人英雄不自动加点） */
function aiSpendPts(h) {
  if (!h || !h.pts) return;
  const pd = h.def || {};
  let guard = 20;
  while (h.pts > 0 && guard-- > 0) {
    let best = -1, bl = 99;
    for (let i = 0; i < h.sklv.length; i++) if (h.sklv[i] < SK_LVMAX && h.sklv[i] < bl) { bl = h.sklv[i]; best = i; }
    if (best >= 0) h.sklv[best]++;
    else if ((h.pasLv || 0) < pasMax(pd)) h.pasLv = (h.pasLv || 0) + 1;
    else break;
    h.pts--;
  }
  recalcHero(h);
}
function makeCreep(x, y, elite) {
  const e = !!elite;
  return {
    isCreep: true, elite: e, x, y, r: e ? 20 : 14,
    cid: (typeof G !== 'undefined' && G) ? (G.cidSeq = (G.cidSeq || 0) + 1) : 0,
    slot: -1,   // v391：固定刷新点槽位（仅主机模拟使用；联机协议不下发）
    hp: e ? 500 : 200, maxHp: e ? 500 : 200, def_: 0, defR: 1,
    atk: e ? 100 : 50, atkCd: 1, atkTimer: rnd(0, 0.7), range: e ? du(250) : du(100),
    speed: e ? du(58) : du(74), dead: false, color: e ? '#b98fd0' : '#b57a52',
    name: e ? '桃精' : '桃妖', dropN: e ? 10 : 2, xp: e ? 200 : 40,
    face: -1, throwT: 0, hurtT: 0, bob: 0,
    buffs: {}, home: { x, y }, wander: null
  };
}
/* 全图随机安全落点：避开墙体、盘桃树/天池中心与四方据点核心，尽量不和现有野怪重叠。
   找不到满足全部条件的点就退一步只避开墙体；保证每次投放都有可落脚的坐标。 */
function randomCreepSpawnPos(rad) {
  const pad = rad + 4;
  for (let k = 0; k < 240; k++) {
    const x = rnd(50, WORLD - 50), y = rnd(PLAY_Y0 + 26, PLAY_Y1 - 26);
    if (Math.hypot(x - 1200, y - 1200) < 378) continue;
    if (wallPen(x, y, pad) > 0) continue;
    let ok = true;
    for (const p of G.points) {
      if (Math.hypot(x - p.x, y - p.y) < (p.r || 126) + 40) { ok = false; break; }
    }
    if (!ok) continue;
    for (const c of G.creeps) {
      if (!c.dead && Math.hypot(x - c.x, y - c.y) < rad + (c.r || 14) + 14) { ok = false; break; }
    }
    if (ok) return { x, y };
  }
  for (let k = 0; k < 200; k++) {
    const x = rnd(50, WORLD - 50), y = rnd(PLAY_Y0 + 26, PLAY_Y1 - 26);
    if (wallPen(x, y, rad + 2) <= 0 && Math.hypot(x - 1200, y - 1200) >= 340) return { x, y };
  }
  return { x: clamp(1200 + rnd(-500, 500), 60, WORLD - 60),
    y: clamp(1100 + rnd(-350, 350), PLAY_Y0 + 36, PLAY_Y1 - 36) };
}
function spawnRandomCreeps(n, elite) {
  const out = [];
  const rad = elite ? 20 : 14;
  for (let i = 0; i < n; i++) {
    const pos = randomCreepSpawnPos(rad);
    const c = makeCreep(pos.x, pos.y, !!elite);
    c.summoned = true;
    G.creeps.push(c);
    out.push(c);
  }
  return out;
}

