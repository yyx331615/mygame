/* ============================================================
 * 夺桃像素版 · 功能模块：战斗同步：快照内核
 * 文件：js/sync-snapshot.js
 * 最后修改：v392（BUILD 392 / 1.9.392，2026-12-26）
 * 本版本改动：v392 英雄快包尾部追加 [64]~[70] 共鸣法宝状态（[0]~[63] 顺序/含义、Hermite 插值与同步内核原样不变）
 * 说明：无状态自包含快照协议、插值缓冲、弹道同步、副机应用快照、副机上报输入与表现层
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- v220 联机同步内核 v2：无状态自包含快照 ----------
   竞技网游（Source / 守望先锋 / 王者荣耀 一类）权威快照的思路，落到本作：
     · 主机每拍打的快照都是「自包含」的：拿到任何一包，都能把对应部分完整还原成真相；
     · 主机不再维护「等对方确认收到」的跨包账本（cPrev 小怪增量 / cx 消失名单 / _fsig 状态签名 /
       _pjSent 已发标记 / fxq 待发队列 全部废除）——这些账本一旦被限流或 QoS0 丢一包，
       就永远对不上（v218 死怪不消失就是这个：死怪那拍的 cx 一丢，永远不再发）；
     · 快照带单调序号 q，从机只吃更新的；
     · 低频/一次性事件（飘字特效、弹道出生与存活表、技能出手）用「环形窗口重发 + 从机按 id 去重」，
       丢一包下一拍自动补，重复收到幂等。 */
/* 视觉事件：主机把新特效记进 fxRing（保留 320ms）；每拍快包重发窗口内全部事件（带 id）。
   从机按 id 递增去重（G.net.fxMax），同一事件到达多次只播一次 */
function netFxPack(o, now) {
  const ring = G.net.fxRing || (G.net.fxRing = { seq: 0, q: [] });
  G.fx.forEach(f => {
    if (f._id) return;
    f._id = ++ring.seq;
    let ty = 0;
    if (f.line) ty = 3; else if (f.boom) ty = 2; else if (f.ring) ty = 1; else if (f.bolt) ty = 5; else if (f.spark) ty = 4; else if (f.txt) ty = 0; else ty = 6;
    const a = [f._id, ty, Math.round(f.x), Math.round(f.y), f.col || '#fff',
      Math.round((f.t || 0.4) * 100) / 100, Math.round(f.r || 0), f.txt || '',
      f.x2 == null ? 0 : Math.round(f.x2), f.y2 == null ? 0 : Math.round(f.y2)];
    // v226：宽光束/定制技能表现追加尾部字段（仅这类事件带，普通特效不增流量）：
    // [10]宽 [11]起点x [12]起点y [13]定制表现标记（1=嫦娥月光）
    if (f.line && (f.wide || f.cb)) {
      a.push(Math.round(f.wide || 0),
        Math.round(f.x0 != null ? f.x0 : f.x * 2 - (f.x2 || f.x)),
        Math.round(f.y0 != null ? f.y0 : f.y * 2 - (f.y2 || f.y)),
        f.cb === 'change1' ? 1 : 0);
    }
    if (f.s4) { while (a.length < 14) a.push(0); a.push(1); }   // [14] 红孩儿三昧真火爆炸音效标记（仅该事件携带）
    ring.q.push({ id: f._id, at: now, a: a });
    if (ring.q.length > 140) ring.q.shift();
  });
  while (ring.q.length && now - ring.q[0].at >= 320) ring.q.shift();
  if (ring.q.length) o.E = ring.q.map(e => e.a);
}
function netFxApply(E) {
  E.forEach(a => {
    const id = a[0] | 0;
    if (id && id <= (G.net.fxMax || 0)) return;       // 重发窗口里的旧事件：播过了
    if (id) G.net.fxMax = id;
    const o = { x: a[2], y: a[3], col: a[4], t: a[5] || 0.4 };
    if (a[6]) o.r = a[6];
    if (a[7]) o.txt = a[7];
    if (a[1] === 1) o.ring = true;
    else if (a[1] === 2) o.boom = 1;
    else if (a[1] === 3) {
      o.line = true; o.x2 = a[8]; o.y2 = a[9];
      if (a[10]) o.wide = a[10];
      if (a[11] != null) { o.x0 = a[11]; o.y0 = a[12]; }
      if (a[13] === 1) { o.cb = 'change1'; o.dur = 0.42; }
    }
    else if (a[1] === 4) o.spark = 1;
    else if (a[1] === 5) o.bolt = true;
    if (a[14] === 1 && typeof hhPlayAt === 'function') {
      hhPlayAt('honghaier_s4', o.x, o.y, false, 0.6, 220, 'hh_s4', false);
    }
    /* v365：客机受击音效（仅表现）。只在本包去重后的新事件上，按 HURT_SND_GAP 全局节流；
       复用现行 hurtSoundTry → SFX.hurtSound 路径；不扣血、不加顿帧/击退。 */
    if (G.net && G.net.role === 'guest' && (a[1] === 4 || a[1] === 2 || a[1] === 0)) {
      const gt = G.t || 0;
      const gapS = (typeof HURT_SND_GAP === 'number') ? HURT_SND_GAP : 0.06;
      if (G.net._fxSndT == null || gt - G.net._fxSndT >= gapS - 1e-6) {
        let dst = null, bd = 1e9;
        if (G.heroes) {
          for (let hi = 0; hi < G.heroes.length; hi++) {
            const hh = G.heroes[hi];
            if (!hh || !hh.def) continue;
            const dd = Math.hypot((hh.x || 0) - o.x, (hh.y || 0) - o.y);
            if (dd < bd) { bd = dd; dst = hh; }
          }
        }
        G.net._fxSndT = gt;
        G.net.sndRx = (G.net.sndRx || 0) + 1;
        try {
          if (typeof hurtSoundTry === 'function') hurtSoundTry(dst);
          else if (typeof SFX !== 'undefined' && SFX && typeof SFX.hurtSound === 'function') SFX.hurtSound(dst);
        } catch (e0) {}
      }
    }
    G.fx.push(o);
  });
  if (G.fx.length > 220) G.fx.splice(0, G.fx.length - 220);
}
/* 控制状态来源压缩成短字符串：f:法宝 / s:英雄:技能位 / rune:五行符 / roll:巨灵滚滚。
   只同步会在从机快照里出现的眩晕、冻结；自己施法产生的增益来源由本地预测直接记录。 */
function buffSrcKey(src) {
  if (!src) return '';
  if (typeof src === 'string') return src;
  if (src.fabao) return 'f:' + src.fabao;
  if (src.rune) return 'rune:' + src.rune;
  if (src.dog) return 'dog';
  if (src.hero) return 's:' + src.hero + ':' + (src.idx | 0);
  if (src.url === ROLL_ICON) return 'roll';
  if (src.glyph) return 'rune:' + src.glyph;
  return '';
}
function buffSrcFromKey(key) {
  if (!key || typeof key !== 'string') return null;
  if (key === 'roll') return { url: ROLL_ICON, name: '巨灵滚滚' };
  if (key === 'dog') return { dog: true, name: '哮天犬' };
  if (key.indexOf('f:') === 0) return { fabao: key.slice(2) };
  if (key.indexOf('s:') === 0) {
    const p = key.slice(2).split(':');
    return { hero: p[0], idx: Number(p[1]) || 0 };
  }
  if (key.indexOf('rune:') === 0) { const rune = key.slice(5); return { rune: rune, glyph: rune, name: rune + '符' }; }
  return null;
}
/* 英雄快包格式（每拍自包含，尾部默认 0/空串可裁——缺省一律按空值读，绝不沿用上一包）：
   [0]x [1]y [2]face [3]hp [4]alive [5]atkAnim×100 [6]castT×100 [7]castIdx
   [8]tgtX [9]tgtY（只有人机才有，真人裁掉）
   [10]stunT×10 [11]respawnT×10 [12]asShots [13]bigVisT×10 [14]roll 码 [15]combatT×10
   [16]actT×100 [17]act 码（0 无 / 1 普攻 / 2 技能0 / 3 技能1 / 4 技能2）
   [18]freezeT×10 [19]二郎神神力附身标记 [20]神力剩余时间×10
   [21]冻结来源 [22]眩晕来源
   [23]技能护盾量 [24]护盾时间×10 [25]已废弃（原青虹护盾，恒 0，保留位防止 [26] 移位） [26]护盾来源
   [27]三昧真火印记层数 [28]三昧真火印记剩余时间×10
   v365：既有 [29]~[62]（白象王/小白龙/法宝/减速等）保持原义不动；受击闪白 hurtT×10 追加在 [63]。
   v392：既有 [0]~[63] 顺序与含义全部不变，共鸣法宝状态追加在尾部 [64]~[70]（尾部 0 可裁）：
     [64]银龙双刃层数 [65]银龙双刃施法计数 [66]银龙双刃精英击杀计数 [67]两刃三尖刀层数 [68]两刃三尖刀小怪击杀计数
     [69]白牙象戟凝势就绪 [70]白牙象戟凝势剩余秒×10。 */
function netHeroesPack() {
  const H = [];
  for (let s = 0; s < 8; s++) {
    const h = netSeatHero(s);
    if (!h) { H.push(null); continue; }
    const bot = !h.isPlayer && !h.netPid;
    /* 目标点只有人机用得上：真人/从机英雄不带，尾部裁剪时能一路裁到 minLen（省流量） */
    const tgtX = bot ? ((h.moved || h.tgtX == null) ? Math.round(h.x) : Math.round(h.tgtX)) : 0;
    const tgtY = bot ? ((h.moved || h.tgtY == null) ? Math.round(h.y) : Math.round(h.tgtY)) : 0;
    const hs = [
      Math.round(h.x), Math.round(h.y), h.face || 1, Math.round(h.hp),
      h.alive ? 1 : 0,
      h.atkAnim > 0 ? Math.round(h.atkAnim * 100) : 0,
      Math.round((h.castT || 0) * 100), h.castIdx | 0,
      tgtX, tgtY,
      Math.round((h.buffs.stunT || 0) * 10), Math.round((h.respawnT || 0) * 10),
      h.asShots | 0, Math.round((h.buffs.bigVisT || 0) * 10),
      h.roll ? (h.rollBreakT > 0 ? -(Math.round((h.rollBreakT || 0) * 10) + 1) : Math.round((h.rollT || 0) * 10) + 1) : 0,
      Math.round((h.combatT || 0) * 10),
      h.actT > 0 ? Math.round(h.actT * 100) : 0, actCodeOf(h.actKey),
      Math.round((h.buffs.freezeT || 0) * 10), h.buffs.yjPower ? 1 : 0,
      Math.round((h.buffs.yjRedT || 0) * 10),
      (h.buffs.freezeT || 0) > 0 ? buffSrcKey(h.buffs.freezeSrc) : '',
      (h.buffs.stunT || 0) > 0 ? buffSrcKey(h.buffs.stunSrc) : '',
      Math.round(h.buffs.shield || 0),                                  // [23] 技能护盾剩余吸收量
      Math.round((h.buffs.shieldT || 0) * 10),                         // [24] 技能护盾剩余时间×10
      0,                                                                // [25] 已废弃：原青虹转化护盾（v295 删除），保留字段位
      (h.buffs.shieldT || 0) > 0 ? buffSrcKey(h.buffs.src && h.buffs.src.shield) : '',  // [26] 护盾来源技能
      Math.round(h.buffs.sanmeiN || 0),                                  // [27] 三昧真火印记层数
      Math.round((h.buffs.sanmeiT || 0) * 10),                          // [28] 三昧真火印记剩余时间×10
      h.def && h.def.id === 'baixiangwang' ? (h.bxDef | 0) : 0,          // [29] 白象王远程防御层数
      h.bxNextSlash ? 1 : 0,                                             // [30] 下次普攻变嗜血连击
      h.bxSpear ? (h.bxSpear.state | 0) : 0,                             // [31] 旋枪状态 1去程/2落地/3回程
      h.bxSpear ? Math.round(h.bxSpear.x) : 0,                           // [32] 旋枪 x
      h.bxSpear ? Math.round(h.bxSpear.y) : 0,                           // [33] 旋枪 y
      Math.round((h.buffs.rootT || 0) * 10),                             // [34] 定身时间×10
      (h.buffs.rootT || 0) > 0 ? buffSrcKey(h.buffs.rootSrc) : '',       // [35] 定身来源
      Math.round((h.buffs.bxFearT || 0) * 10),                           // [36] 恐惧时间×10
      (h.buffs.bxFearT || 0) > 0 ? h.buffs.bxFearSrc : '',               // [37] 恐惧来源（兼容旧 buffSrcKey 字符串）
      Math.round((h.buffs.bxAtkT || 0) * 10),                            // [38] 降攻时间×10
      (h.buffs.bxAtkT || 0) > 0 ? h.buffs.bxAtkSrc : '',                 // [39] 降攻来源
      h.def && h.def.id === 'xiaobailong' ? Math.round((h.xblAtkCd || 0) * 10) : 0,  // [40] 龙斩冷却×10
      h.def && h.def.id === 'xiaobailong' ? (h.xblWeiLayers | 0) : 0,                 // [41] 神威剩余层数
      h.def && h.def.id === 'xiaobailong' ? Math.round((h.xblWeiT || 0) * 10) : 0,    // [42] 神威剩余时间×10
      h.def && h.def.id === 'xiaobailong' ? Math.round(((h.xblUsed && h.xblUsed[0]) || 0) * 10) : 0,  // [43] 龙斩已用窗口
      h.def && h.def.id === 'xiaobailong' ? Math.round(((h.xblUsed && h.xblUsed[1]) || 0) * 10) : 0,  // [44] 龙突已用窗口
      h.def && h.def.id === 'xiaobailong' ? Math.round(((h.xblUsed && h.xblUsed[2]) || 0) * 10) : 0,  // [45] 龙舞已用窗口
      h.def && h.def.id === 'xiaobailong'
        ? ((h.xblReady && h.xblReady[0] ? 1 : 0) | (h.xblReady && h.xblReady[1] ? 2 : 0) | (h.xblReady && h.xblReady[2] ? 4 : 0)) : 0,  // [46] 终式就绪位
      h.def && h.def.id === 'xiaobailong' ? (h.xblComboN | 0) : 0,                    // [47] 连招增伤层数
      h.def && h.def.id === 'xiaobailong' ? Math.round((h.xblComboT || 0) * 10) : 0,  // [48] 连招增伤剩余时间×10
      h.def && h.def.id === 'xiaobailong' ? Math.round((h.xblDanceT || 0) * 10) : 0,  // [49] 龙舞/强舞剩余时间×10
      h.def && h.def.id === 'xiaobailong' ? (h.xblDanceDef | 0) : 0,                  // [50] 龙舞防御 +20/+30
      h.def && h.def.id === 'xiaobailong' ? (h.xblLastFinale | 0) : 0,                // [51] 上次终式 1斩/2突/3舞
      h.def && h.def.id === 'baixiangwang' ? (h.bxHitN | 0) : 0                      // [52] 白象王普攻计数 0~4
    ];
    /* v329 尾部槽位保持不动以兼容旧快照；v351 起部分字段仅作协议占位（玉如意控制免疫/招魂幡层数/莲花衰减已停用） */
    hs.push(
      Math.round((h.buffs.ccImmT || 0) * 10),                                            // [53] 兼容占位（v351 起玉如意不再给予控制免疫）
      h.fbState ? Math.min(50, h.fbState.zhStacks | 0) : 0,                              // [54] 兼容占位（v351 起招魂幡不再叠层，恒 0）
      h.fbState ? Math.min(5, h.fbState.xyStacks | 0) : 0,                               // [55] 降妖宝杖触发脉冲 1~3（仅从机播放动画）
      h.fbState ? Math.round((h.fbState.jlHealT || 0) * 10) : 0,                         // [56] 将军翎回血剩余时间×10
      h.fbState ? Math.round(Math.max(0, ((h.fbState.next && h.fbState.next.jiangjunling) || 0) - (G.t || 0)) * 10) : 0, // [57] 将军翎冷却剩余×10
      h.fbState ? Math.min(10, Math.max(0, h.fbState.lianhuaDecay | 0)) : 0,              // [58] 兼容占位（v351 起莲花不再衰减，恒 0）
      h.fbState ? Math.round((h.fbState.wcProcT || 0) * 10) : 0,                          // [59] 无常琴触发表现剩余×10
      Math.round((h.buffs.slowT || 0) * 10),                                              // [60] 减速剩余时间×10
      Math.round((h.buffs.slow || 0) * 100),                                              // [61] 减速比例×100（10% = 10）
      (h.buffs.slowT || 0) > 0 ? buffSrcKey(h.buffs.slowSrc) : '',                         // [62] 减速来源
      Math.round((h.hurtT || 0) * 10),                                                     // [63] v365 受击闪白剩余秒×10（[29] 已是白象王 bxDef，不能覆盖）
      h.fbState ? Math.min(YINLONG_MAX, Math.max(0, h.fbState.ylStacks | 0)) : 0,           // [64] v392 银龙双刃攻击层数 0~5
      h.fbState ? Math.min(YINLONG_CASTS - 1, Math.max(0, h.fbState.ylCastN | 0)) : 0,     // [65] 银龙双刃已用技能计数 0~5
      h.fbState ? Math.min(2, Math.max(0, h.fbState.ylEliteKills | 0)) : 0,                // [66] 银龙双刃精英击杀进度 0~2
      h.fbState ? Math.min(LIANGREN_MAX, Math.max(0, h.fbState.ldStacks | 0)) : 0,         // [67] 两刃三尖刀攻击层数 0~13
      h.fbState ? Math.min(LIANGREN_EVERY - 1, Math.max(0, h.fbState.ldKills | 0)) : 0,    // [68] 两刃三尖刀小怪击杀进度 0~4
      h.fbState && h.fbState.byReady ? 1 : 0,                                              // [69] 白牙象戟凝势就绪（下次普攻强化）
      h.fbState ? Math.round((h.fbState.byReadyT || 0) * 10) : 0                           // [70] 白牙象戟凝势剩余秒×10
    );
    const minLen = bot ? 10 : 5;
    while (hs.length > minLen && !hs[hs.length - 1]) hs.pop();
    H.push(hs);
  }
  return H;
}
/* 野怪：每拍慢包发「全量存活列表」[cid,x,y,hp,maxHp,elite]。
   从机的真相 = 这张表：表里没有的 cid 一律删掉。不发增量、不发消失名单 —— 丢多少包都不会残留尸体 */
function netCreepsPack() {
  const out = [];
  G.creeps.forEach(c => { if (!c.dead) out.push([c.cid | 0, Math.round(c.x), Math.round(c.y), Math.round(c.hp), Math.round(c.maxHp), c.elite ? 1 : 0]); });
  return out;
}
/* 慢包英雄属性（自包含，每拍全量） */
function netSeatSlowPack() {
  const S = [];
  for (let s = 0; s < 8; s++) {
    const h = netSeatHero(s);
    if (!h) { S.push(null); continue; }
    S.push([
      Math.round(h.maxHp), h.level, Math.round(h.peaches), h.kills || 0,
      Math.round((h.cds[0] || 0) * 20) / 20, Math.round((h.cds[1] || 0) * 20) / 20,
      Math.round((h.cds[2] || 0) * 20) / 20, Math.round((h.craneCd || 0) * 10) / 10,
      h.rune ? (RUNE_T.indexOf(h.rune) + 1) : 0,
      h.sklv[0] | 0, h.sklv[1] | 0, h.sklv[2] | 0, h.pasLv | 0, h.pts | 0,
      h.craneT > 0 ? 1 : 0,
      h.skChg[0] | 0, h.skChg[1] | 0, h.skChg[2] | 0, h.wep | 0, Math.round((h.buffs.bigT || 0) * 10),
      Math.round((h.daoCd || 0) * 20) / 20,
      h.def && h.def.id === 'xiaobailong' ? Math.round((h.xblAtkCd || 0) * 10) / 10 : 0,   // [21] 小白龙龙斩冷却
      h.deaths | 0,                                                                         // [22] v389 战绩栏死亡数（尾部追加，不重排 0~21）
      h.assists | 0                                                                         // [23] v389 战绩栏助攻数（尾部追加）
    ]);
  }
  return S;
}
/* v220：精简包/状态签名（netGuestsLean / netGuestsShort / netHeroSig）已随「无状态自包含快照」整体废除 */
function netSnapSend(force) {
  if (!G || !G.net || G.net.role !== 'host') return;
  const now = Date.now();
  const dc = netDcAnyGuest();
  /* v293：三档节拍（位置 / 野怪 / 属性+时钟），各自按自己的间隔走。
     旧版三档绑在同一拍（按 RTT 算的 70~160ms），RTT 一高位置包就掉到 10Hz；
     现在位置包按 netPaceMs()（33~90ms）发，野怪中速，属性和时钟继续慢速，
     从机拿到的位置点更密、回放延迟更低，远端英雄不再走折线。 */
  const pace = netPaceMs();
  const fastMs = dc ? 33 : pace;
  const midMs = dc ? 90 : Math.max(110, Math.round(pace * 2.2));
  const slowMs = dc ? 140 : Math.max(230, Math.round(pace * 3.6));
  const fast = !!force || now - (G.net.lastSnap || 0) >= fastMs;
  const mid = !!force || now - (G.net.lastMid || 0) >= midMs;
  const slow = !!force || now - (G.net.lastSlow || 0) >= slowMs;
  if (!fast && !mid && !slow) return;
  /* 只要房里有一个从机走中转，这一拍就得过中转限速（发不出去就这帧不打，下一帧再打）。
     v220 起快照自包含：就算这里放过去后被 broker 丢了，下一拍也会把世界状态完整纠回来，没有账本会对不上 */
  if (!force && netNeedRelay()) {
    /* 背压：底层发送缓冲里还压着 24KB 以上就这一拍不发，别把链路灌出积压 */
    if (netBacklogBytes() > 24576) return;
    const minRelay = Math.max(28, fastMs - 8);
    if (now - (NET.relaySnapAt || 0) < minRelay) return;
  }
  /* q = 快照序号（单调递增）：从机只吃更新的包，重复/乱序的旧包直接丢 */
  const o = { t: 'snap', q: G.net.qSeq = (G.net.qSeq || 0) + 1 };
  if (force) o.force = 1;
  /* 游戏时钟只在慢包里带：从机本地走表 + 按锚点外推 + 缓纠 */
  if (slow) { G.net.lastSlow = now; o.g = Math.round(G.t * 10) / 10; }
  /* 五行符底座：哪几个被取走了（位掩码）+ 当前轮次（每包自包含，重复收到幂等） */
  if (G.runePts) {
    let rb = 0;
    for (let ri = 0; ri < G.runePts.length; ri++) if (G.runePts[ri].taken) rb |= (1 << ri);
    o.rc = Math.floor(G.t / CFG.runeCycle);
    o.rb = rb;
  }
  if (fast) {
    G.net.lastSnap = now;
    o.H = netHeroesPack();         // 英雄：每拍自包含（状态字段直接带，不再有 HX 缓存）
    netFxPack(o, now);             // 特效：320ms 环形窗口重发，从机按 id 去重
    netProjPack(o, now);           // 弹道：出生事件环形重发 + 当前存活 id 表 pa
    netVcPack(o, now);             // 技能出手：500ms 环形窗口重发，从机按 id 去重
  }
  if (mid) {
    G.net.lastMid = now;
    o.CR = netCreepsPack();        // 野怪全量存活列表（唯一真相：不在表里的从机一律删）
  }
  if (slow) {
    o.S = netSeatSlowPack();       // 英雄属性全量
    const T = [];
    (G.tokens || []).forEach(t => { T.push([Math.round(t.x), Math.round(t.y), t.v | 0, t.tier | 0]); });
    o.T = T;
    o.P = G.points.map(p => [p.owner, Math.round(p.prog[0] * 10) / 10, Math.round(p.prog[1] * 10) / 10]);
    o.F = [G.final.team, Math.round(G.final.t * 10) / 10];
    o.ov = G.over ? 1 : 0; o.w = (G.winTeam === undefined ? -2 : G.winTeam);
  }
  netToGuests(o);
}
/* ---------- 快照插值缓冲 ----------
   从机不再“先按速度外推、再来新包被拽回来”（那正是玩家说的同步回溯），
   改成把收到的位置按到达时间排队，画面固定回放 110~150ms 之前的位置：
   两点之间线性插值 → 全程连续，永远不会倒退。 */
function snapPush(o, x, y, tpJump, nowMs) {
  if (!o._buf) o._buf = [];
  const b = o._buf, t = nowMs || Date.now();
  const gapTooLong = b.length && t - b[b.length - 1].t > 520;
  const jumpTooFar = b.length && Math.hypot(x - b[b.length - 1].x, y - b[b.length - 1].y) > (tpJump || 220);
  if (gapTooLong || jumpTooFar) {
    b.length = 0;                       // 位移/复活/长断流：清旧缓冲，避免跨大时间缺口线性追赶
    o.x = x; o.y = y;
  }
  b.push({ t: t, x: x, y: y });
  if (b.length > 12) b.shift();
}
function snapPlay(o, rt) {
  const b = o._buf;
  if (!b || !b.length) return null;
  const n = b.length;
  if (n === 1 || rt <= b[0].t) return { x: b[0].x, y: b[0].y };
  if (rt >= b[n - 1].t) {
    const p = b[n - 1], q = b[n - 2];
    const span = Math.max(16, p.t - q.t);
    /* 断流太久或包间隔过大时不硬外推，停在最后位置等下一个包 */
    if (rt - p.t > 600 || span > 520) return { x: p.x, y: p.y };
    /* 死推算外推：最多提前 140ms，按最近两段平均速度走，并给速度封顶（走路不会超过 620px/s），
       方向突变时不会过冲飞出去；新包一到就无缝切回两点插值 */
    const over = Math.min(rt - p.t, 140);
    let vx = (p.x - q.x) / span, vy = (p.y - q.y) / span;
    if (n >= 3) {
      const r = b[n - 3], span2 = Math.max(16, p.t - r.t);
      vx = (vx + (p.x - r.x) / span2) * 0.5;
      vy = (vy + (p.y - r.y) / span2) * 0.5;
    }
    const sp = Math.hypot(vx, vy), MAXSP = 0.62;       // 速度单位是 px/ms：620px/s = 0.62px/ms（超过走路上限）
    if (sp > MAXSP) { vx *= MAXSP / sp; vy *= MAXSP / sp; }
    return { x: p.x + vx * over, y: p.y + vy * over };
  }
  for (let i = n - 1; i > 0; i--) {
    if (rt >= b[i - 1].t && rt <= b[i].t) {
      const A = b[i - 1], B = b[i];
      const span = Math.max(1, B.t - A.t), k = (rt - A.t) / span;
      /* v293：两点之间不再走直线。直线插值在每个包边界都会突然换速度（折线），
         远端英雄看着就是「一顿一顿」。改用带切线的 Hermite：切线取前后两段的平均速度，
         曲线在包边界处速度连续；为了不外冲，结果夹在本段两点包围盒内，急停/折返时也不会画出多余的弧。 */
      if (i >= 2 && i < n - 1) {
        const P = b[i - 2], N = b[i + 1];
        const segX = B.x - A.x, segY = B.y - A.y;
        const segSp = Math.hypot(segX, segY);
        if (segSp > 0.6) {
          const dA = Math.max(1, B.t - P.t), dB = Math.max(1, N.t - A.t);
          let mAx = (B.x - P.x) / dA, mAy = (B.y - P.y) / dA;
          let mBx = (N.x - A.x) / dB, mBy = (N.y - A.y) / dB;
          /* 折返（前后两段方向相反）时切线不可靠，退回直线，别在原地画个小弯 */
          const prevX = A.x - P.x, prevY = A.y - P.y, nextX = N.x - B.x, nextY = N.y - B.y;
          const okT = (prevX * segX + prevY * segY) > 0 && (nextX * segX + nextY * segY) > 0;
          if (okT) {
            /* 切线速度封顶：最多本段平均速度的 1.6 倍，防止停顿后被前一段带飞 */
            const cap = segSp / span * 1.6;
            const sA = Math.hypot(mAx, mAy), sB = Math.hypot(mBx, mBy);
            if (sA > cap) { mAx *= cap / sA; mAy *= cap / sA; }
            if (sB > cap) { mBx *= cap / sB; mBy *= cap / sB; }
            const k2 = k * k, k3 = k2 * k;
            const h00 = 2 * k3 - 3 * k2 + 1, h10 = k3 - 2 * k2 + k, h01 = -2 * k3 + 3 * k2, h11 = k3 - k2;
            let x = h00 * A.x + h10 * span * mAx + h01 * B.x + h11 * span * mBx;
            let y = h00 * A.y + h10 * span * mAy + h01 * B.y + h11 * span * mBy;
            const loX = Math.min(A.x, B.x) - 1, hiX = Math.max(A.x, B.x) + 1;
            const loY = Math.min(A.y, B.y) - 1, hiY = Math.max(A.y, B.y) + 1;
            if (x < loX) x = loX; else if (x > hiX) x = hiX;
            if (y < loY) y = loY; else if (y > hiY) y = hiY;
            return { x: x, y: y };
          }
        }
      }
      return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k };
    }
  }
  return { x: b[n - 1].x, y: b[n - 1].y };
}
/* v293 回放欠载保护：回放时刻跑到缓冲末尾（只能靠外推硬撑）记一次欠载，
   抬高一点回放延迟；连续 1.5 秒不再欠载就降一档，慢慢把延迟放回去（不会来回抖） */
function netUnderHit() {
  var n = G && G.net;
  if (!n) return;
  n.underAt = Date.now();
  n.underN = Math.min(6, (n.underN || 0) + 1);
  n.underHits = (n.underHits || 0) + 1;   // v365 仅诊断计数，不改欠载公式
}
function netUnderPad() {
  var n = G && G.net;
  if (!n || !n.underAt) return 0;
  var idle = Date.now() - n.underAt;
  if (idle > 9000) { n.underN = 0; n.underAt = 0; return 0; }
  return Math.max(0, (n.underN || 0) - Math.floor(idle / 1500)) * 8;
}
/* v220 弹道同步（无账本）：出生事件进 pjRing 保留 320ms 随快包重发（从机按 id 单调去重）；
   存活用「当前存活 id 表 pa」每拍全量带 —— 从机的影子弹道不在表里就删，不需要 host 记“发过 kill 没有”。
   丢一包只会让影子多飞 ≤1 拍，下一包自动清掉 */
function netProjPack(o, now) {
  const ring = G.net.pjRing || (G.net.pjRing = { seq: 0, q: [] });
  const live = [];
  G.projs.forEach(p => {
    if (!p._pid) {
      p._pid = ++ring.seq;
      ring.q.push({ id: p._pid, at: now, a: [p._pid, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy),
        p.r || 6, Math.round((p.life || 1) * 100) / 100, p.color || '#fff',
        p.peach | 0, p.bird ? 1 : 0, p.pierce ? 1 : 0,
        p.shade ? 1 : 0, p.sword ? 1 : 0, p.shade ? (p.hid || '') : '',
        p.halb | 0, Math.round((p.ang || 0) * 100) / 100, p.shade ? (p.hskin || '') : ''] });
      if (ring.q.length > 60) ring.q.shift();
    }
    live.push(p._pid);
  });
  while (ring.q.length && now - ring.q[0].at >= 320) ring.q.shift();
  if (ring.q.length) o.pj = ring.q.map(e => e.a);
  o.pa = live;                       // 存活弹道 id 表（可能为空数组：从机据此清掉不在表里的影子）
}
/* 从机：出生事件 → 生成本地影子（只做表现，不判命中、不结算伤害）；按 id 单调去重 */
function netProjBorn(J) {
  if (!J || !J.length) return;
  const m = G.net.gpj || (G.net.gpj = {});
  let mx = G.net.pjMax || 0;
  J.forEach(a => {
    if (a[0] <= mx) return;          // 重发窗口里的旧出生事件：处理过了
    mx = a[0];
    /* 自己刚抛出去的影子箭：位置对得上就认领成同一条，避免出现两支箭 */
    if (!a[8] && !a[9]) {
      for (let i = G.projs.length - 1; i >= 0; i--) {
        const q = G.projs[i];
        if (!q._mine || q._pid) continue;
        if (Math.hypot(q.x - a[1], q.y - a[2]) < 200) {
          q._mine = 0; q._pid = a[0]; q.life = Math.max(q.life, a[6]);
          m[a[0]] = q;
          return;
        }
      }
    }
    const p = {
      x: a[1], y: a[2], vx: a[3], vy: a[4], r: a[5], life: a[6], color: a[7],
      peach: a[8] || 0, bird: !!a[9], pierce: !!a[10], team: -1, dmg: 0, hit: [], _g: 1, _pid: a[0],
      shade: a[11] || 0, sword: a[12] || 0, hid: a[13] || '',
      halb: a[14] || 0, ang: a[15] || 0, hskin: a[16] || ''
    };
    m[a[0]] = p;
    G.projs.push(p);
  });
  G.net.pjMax = mx;
}
/* 从机：存活表 → 不在表里的影子弹道（已被主机命中/消失）标 _kill；自己的预测箭（_mine）未认领前不动 */
function netProjAlive(ids) {
  const set = {};
  for (let i = 0; i < ids.length; i++) set[ids[i]] = 1;
  const m = G.net.gpj || (G.net.gpj = {});
  for (const k in m) {
    if (!set[k]) { const p = m[k]; if (p) p._kill = 1; delete m[k]; }
  }
  for (let i = 0; i < G.projs.length; i++) {
    const p = G.projs[i];
    if (p._g && p._pid && !p._mine && !set[p._pid]) p._kill = 1;
  }
}
/* 主机：技能出手事件环形窗口（保留 500ms）随快包重发；从机按 k 单调去重（netVcastOnce） */
function netVcPack(o, now) {
  const ring = G.net.vcRing;
  if (!ring || !ring.length) return;
  while (ring.length && now - ring[0].at >= 500) ring.shift();
  if (ring.length) o.vc = ring.map(e => e.o);
}
/* ---------- 副机应用快照 ---------- */
/* v220 英雄快包读取（完全自包含）：字段定义见 netHeroesPack。
   缺省（被裁掉的尾部 0）= 0，每拍全量重写状态，不存在「上一包缓存」 */
function netHeroFast(h, a, now) {
  if (!h || !a) return;
  const dt = Math.max(0.03, (now - (h._nt || now)) / 1000);
  /* 主机的坐标在 55ms 内跳了一大截 = 位移技能/复活/仙鹤位移，不是走路 */
  const jump = (h._nx != null) ? Math.hypot(a[0] - h._nx, a[1] - h._ny) : 0;
  if (h._nx != null) { h._vx = (a[0] - h._nx) / dt; h._vy = (a[1] - h._ny) / dt; }
  /* 记录主机那份"确实在动"的时间：主机卡住时从机不能再往一个死锚点上纠（那就是拔河） */
  if (h._px2 == null || Math.hypot(a[0] - h._px2, a[1] - h._py2) > 2) { h._px2 = a[0]; h._py2 = a[1]; h._nxMoveAt = now; }
  h._nt = now; h._nx = a[0]; h._ny = a[1];
  /* v295 自己的瞬时位移（嫦娥奔月等）：从机不跑位移结算，坐标只靠主机快包。
     相邻锚点单包跳变超过走路/卡顿补偿上限（70px）即判定为主机位移，立刻吸附，
     否则从机只能按 120px/s 慢追，表现为“自己看不到位移”。普通走路单包只有 10px 上下。 */
  if (h.isPlayer && jump > 70 && (a[4] | 0) === 1) { h.x = a[0]; h.y = a[1]; }
  /* 状态字段：每拍自包含（索引 10..15），缺省按 0 读，不能沿用上一包的值 */
  const fStun = a[10] | 0, fResp = a[11] | 0, fAs = a[12] | 0, fBig = a[13] | 0, fRoll = a[14] | 0, fComb = a[15] | 0;
  if (a.length > 9 && !h.isPlayer) { h._gtx = a[8]; h._gty = a[9]; }   // 人机目标点（8/9）
  h.asShots = fAs; h.asMul = h.asShots > 0 ? 3 : 0;
  h.buffs.bigVisT = fBig / 10; h.buffs.bigScale = h.buffs.bigVisT > 0 ? 3 : 1;
  /* 巨灵滚滚：0 没在滚；>0 是「滚动已持续秒数×10+1」；<0 是减速期「-(剩余秒数×10+1)」 */
  const rv = fRoll | 0;
  if (rv > 0) {
    h.roll = 1; h.rollBreakT = 0; h.rollT = Math.max(h.rollT || 0, (rv - 1) / 10);
    if (h.buffs) h.buffs.superArmor = 1;       // 从机：滚动中同步持有霸体增益
  } else if (rv < 0) {
    h.roll = 1; h.rollBreakT = Math.min(ROLL.endRamp, ((-rv) - 1) / 10);
    if (!(h.rollT > 0)) h.rollT = ROLL.spinRamp;
    if (h.buffs) h.buffs.superArmor = 1;       // 减速期仍属滚动，霸体延续
  } else {
    if (h.buffs) h.buffs.superArmor = 0;
    if (h.roll) { h.roll = 0; h.rollT = 0; h.rollSpin = 0; h.rollDir = 0; h.rollBreakT = 0; h.rollDustT = 0; }
  }
  h.combatT = fComb / 10;                       // 战斗状态剩余秒数：从机给自机预测移速用
  /* 动作帧同步：普攻/技能动画剩余时长 + 动作码（只取更长，本地自然衰减） */
  const fAct = a[16] | 0, fActC = a[17] | 0;
  const actNm = ACT_CODE[fActC] || '';
  if (actNm && fAct / 100 > (h.actT || 0) + 0.02) { h.actT = fAct / 100; h.actKey = actNm; }
  /* 自己以外的人一律进插值缓冲（人机额外用本地行走，锚点也放进来对齐） */
  if (!h.isPlayer) snapPush(h, a[0], a[1], jump > 140 ? 0 : 200);
  h.face = a[2] || h.face;
  /* v393：从机滚动中同样锁定本次滚动朝向/旋向，避免快照左右转向把旋转与镜像来回翻 */
  if (h.roll) { if (!h.rollDir) h.rollDir = h.face < 0 ? -1 : 1; }
  else h.rollDir = 0;
  /* 血量不硬跳：记目标值，由 netGuestTick 缓动逼近（掉血快、回血慢），血条不再 55ms 一抖 */
  h.hpTar = a[3];
  if (typeof h.hp !== 'number') h.hp = a[3];
  const was = h.alive;
  h.alive = !!a[4]; h.dead = !a[4];
  /* 联机从机：看到队友/自己刚阵亡，从 0 开始播倒地动画（尸体留在死亡坐标） */
  if (was && !h.alive) {
    h.dieT = 0; h._dieDust = 0;
    h.deathX = a[0]; h.deathY = a[1];
    h.deathFace = h.face || 1;
    h.deathFallDir = -(h.face || 1);
  }
  /* 自己：前摇/普攻动作按本地预演走，主机快包只做“明显更长”的校正，避免 55ms 一次把动作拉回 */
  if (h.isPlayer) {
    const hc = (a[6] || 0) / 100;
    if (hc > (h.castT || 0) + 0.12) { h.castT = hc; h.castMax = Math.max(h.castMax || 0, hc); h.castIdx = a[7] | 0; }
  } else {
    /* 别人：动作也只取“更长”，本地自然衰减，不再每 55ms 被重置一次（那是动作一顿一顿的来源） */
    const an = (a[5] || 0) / 100;
    if (an > h.atkAnim) h.atkAnim = an;
    const hc2 = (a[6] || 0) / 100;
    if (hc2 > (h.castT || 0) + 0.06) { h.castT = hc2; h.castMax = Math.max(h.castMax || 0, hc2); h.castIdx = a[7] | 0; }
  }
  h.buffs.stunT = hasSuperArmor(h) ? 0 : fStun / 10;
  h.buffs.stun = h.buffs.stunT;
  h.buffs.freezeT = hasSuperArmor(h) ? 0 : ((a[18] || 0) / 10);
  h.buffs.freezeSrc = h.buffs.freezeT > 0 ? buffSrcFromKey(a[21]) : null;
  h.buffs.stunSrc = h.buffs.stunT > 0 ? buffSrcFromKey(a[22]) : null;
  /* v294 护盾量/剩余时间/青虹盾/来源：尾部字段被裁剪时按 0 读，护盾消失的包也能正确清掉白格 */
  h.buffs.shield = a[23] || 0;
  h.buffs.shieldT = (a[24] || 0) / 10;
  if (!(h.buffs.shield > 0)) h.buffs.bxShieldN = 0;
  h.fbShield = 0;   // [25] 青虹转盾已删除；忽略旧版本主机发来的残留值，且不影响 [26] 来源字段
  if (a[26]) setBuffSrc(h, 'shield', buffSrcFromKey(a[26]));
  h.buffs.sanmeiN = a[27] || 0;
  h.buffs.sanmeiT = (a[28] || 0) / 10;
  if (h.def && h.def.id === 'baixiangwang') {
    h.bxDef = a[29] | 0;
    h.bxNextSlash = (a[30] | 0) ? 1 : 0;
    const spSt = a[31] | 0;
    if (spSt > 0) {
      if (!h.bxSpear) h.bxSpear = { state: spSt, x: a[32] || 0, y: a[33] || 0, vis: 1 };
      h.bxSpear.state = spSt; h.bxSpear.x = a[32] || 0; h.bxSpear.y = a[33] || 0;
    } else h.bxSpear = null;
    h.buffs.rootT = hasSuperArmor(h) ? 0 : ((a[34] || 0) / 10);
    h.buffs.rootSrc = h.buffs.rootT > 0 ? buffSrcFromKey(a[35]) : null;
  } else {
    h.buffs.rootT = hasSuperArmor(h) ? 0 : ((a[34] || 0) / 10);
    h.buffs.rootSrc = h.buffs.rootT > 0 ? buffSrcFromKey(a[35]) : null;
  }
  h.buffs.bxFearT = hasSuperArmor(h) ? 0 : ((a[36] || 0) / 10);
  h.buffs.bxFearSrc = h.buffs.bxFearT > 0 ? a[37] : null;
  h.buffs.bxAtkT = (a[38] || 0) / 10;
  h.buffs.bxAtkSrc = h.buffs.bxAtkT > 0 ? a[39] : null;
  /* v311 小白龙：龙斩冷却、神威层数/时间、三招已用窗口、终式就绪位、连招增伤、龙舞状态、上次终式 */
  if (h.def && h.def.id === 'xiaobailong') {
    h.xblAtkCd = (a[40] || 0) / 10;
    h.xblWeiLayers = a[41] | 0;
    h.xblWeiT = (a[42] || 0) / 10;
    h.xblUsed = [(a[43] || 0) / 10, (a[44] || 0) / 10, (a[45] || 0) / 10];
    const bits = a[46] | 0;
    h.xblReady = [bits & 1 ? 1 : 0, bits & 2 ? 1 : 0, bits & 4 ? 1 : 0];
    h.xblComboN = a[47] | 0;
    h.xblComboT = (a[48] || 0) / 10;
    h.xblDanceT = (a[49] || 0) / 10;
    h.xblDanceDef = a[50] | 0;
    h.xblLastFinale = a[51] | 0;
  }
  h.buffs.yjRedT = (a[20] || 0) / 10;
  h.buffs.yjPower = (a[19] | 0) === 1 && h.buffs.yjRedT > 0 ? 1 : 0;
  if (h.def && h.def.id === 'baixiangwang') h.bxHitN = a[52] | 0;
  /* v329 尾部法宝槽位：v351 起 [53]/[54]/[58] 仅作兼容占位，[55] 为降妖宝杖从机动画脉冲 */
  if (h.buffs) h.buffs.ccImmT = (a[53] || 0) / 10;
  if (h.fbState) {
    h.fbState.zhStacks = Math.min(50, a[54] | 0);
    h.fbState.xyStacks = Math.min(5, a[55] | 0);
    h.fbState.jlHealT = (a[56] || 0) / 10;
    if (!h.fbState.next) h.fbState.next = {};
    h.fbState.next.jiangjunling = (G.t || 0) + ((a[57] || 0) / 10);
    h.fbState.lianhuaDecay = Math.min(10, a[58] | 0);
    h.fbState.wcProcT = (a[59] || 0) / 10;
  }
  if (h.buffs) {
    h.buffs.slowT = hasSuperArmor(h) ? 0 : ((a[60] || 0) / 10);
    h.buffs.slow = h.buffs.slowT > 0 ? Math.min(0.85, Math.max(0, (a[61] || 0) / 100)) : 0;
    h.buffs.slowSrc = (h.buffs.slowT > 0 && a[62]) ? buffSrcFromKey(a[62]) : null;
  }
  /* v365 客机受击闪白：只读主流真实尾部 [63] hurtT×10；尾部被裁剪（0）按 0，等本地衰减。
     render.js 仍按现行 hurtT/0.12 归一化画闪白，本处只给 hurtT 赋值。 */
  const hurtV = (a[63] || 0) / 10;
  if (hurtV > 0) {
    h.hurtT = Math.max(h.hurtT || 0, hurtV);
    if (G.net) {
      G.net.hurtRx = (G.net.hurtRx || 0) + 1;
      if (hurtV > (G.net.hurtMax || 0)) G.net.hurtMax = hurtV;
    }
  }
  /* v392 尾部共鸣法宝状态 [64]~[70]：每拍全量重写，缺省（被裁掉）=0 */
  if (h.fbState) {
    h.fbState.ylStacks = Math.min(YINLONG_MAX, Math.max(0, a[64] | 0));
    h.fbState.ylCastN = Math.min(YINLONG_CASTS - 1, Math.max(0, a[65] | 0));
    h.fbState.ylEliteKills = Math.min(2, Math.max(0, a[66] | 0));
    h.fbState.ldStacks = Math.min(LIANGREN_MAX, Math.max(0, a[67] | 0));
    h.fbState.ldKills = Math.min(LIANGREN_EVERY - 1, Math.max(0, a[68] | 0));
    h.fbState.byReady = (a[69] | 0) ? 1 : 0;
    h.fbState.byReadyT = Math.min(BAIYA_CD, Math.max(0, (a[70] || 0) / 10));
  }
  h.respawnT = fResp / 10;
  if (!was && h.alive) {
    h.x = h._nx; h.y = h._ny; if (h._buf) h._buf.length = 0; h.dieT = 0; h._dieDust = 0;
    if (h.fbState && typeof fabaoActive === 'function' && fabaoActive(h, 'zhaohunfan') && typeof fabaoFxStart === 'function') {
      fabaoFxStart(h, 'zhaohunfan', 2.333);
    }
  }
}
function netHeroSlow(h, a) {
  if (!h || !a) return;
  h.maxHp = a[0]; h.level = a[1]; h.peaches = a[2]; h.kills = a[3];
  h.cds[0] = a[4]; h.cds[1] = a[5]; h.cds[2] = a[6]; h.craneCd = a[7];
  h.rune = a[8] ? RUNE_T[a[8] - 1] : null;
  h.sklv[0] = a[9]; h.sklv[1] = a[10]; h.sklv[2] = a[11];
  h.pasLv = a[12]; h.pts = a[13];
  var wasCrane = (h.craneT || 0) > 0;
  h.craneT = a[14] ? Math.max(h.craneT || 0, 0.6) : 0;
  /* v343 远端仙鹤结束：不再补光效，仅补播原版落地音效 */
  if (wasCrane && !a[14] && h.alive && typeof craneEndFx === 'function') craneEndFx(h);
  if (a.length > 15 && h.skChg) {
    h.skChg[0] = a[15] | 0; h.skChg[1] = a[16] | 0; h.skChg[2] = a[17] | 0;
    h.wep = a[18] | 0;
  }
  if (a.length > 19) h.buffs.bigT = (a[19] || 0) / 10;
  if (a.length > 20 && h.daoCd !== undefined) h.daoCd = a[20] || 0;
  if (a.length > 21 && h.def && h.def.id === 'xiaobailong') h.xblAtkCd = a[21] || 0;
  if (a.length > 22) h.deaths = a[22] | 0;      // v389 战绩栏：旧主机不发这两个槽位时保持本地值 0
  if (a.length > 23) h.assists = a[23] | 0;
  /* 同步包只给「被动等级」，不给冷却系数：这里必须按被动等级重算一次 cdMul，
     否则从机 / 联机里点了冷却被动也等于没点（刚收到的权威冷却值保持不动，不再二次缩放） */
  const Pd = (h.def && h.def.pas) || { k: 'none', p: 0 };
  const pLv = h.pasLv || 0;
  const pCd = Pd.k === 'cd' ? (pLv > 0 ? (Pd.base || 0) + Pd.p * pLv : 0) : 0;
  h.pasCd = Pd.k === 'cd' ? Math.max(0.2, 1 - pCd) : 1;
  h.cdMul = (h.baseCdMul || 1) * h.pasCd;
}
/* v220 从机：野怪全量列表 = 唯一真相。每拍慢包带主机当前所有存活野怪 [cid,x,y,hp,maxHp,elite]：
   列表里有的更新/新建，列表里没有的（被打死、消失）一律清掉。
   不发增量、不发“消失名单”——丢包/乱序/重复都不会残留尸体或残留幽灵 */
function netCreepFull(list) {
  const map = {};
  G.creeps.forEach(c => { if (c.cid) map[c.cid] = c; });
  const keep = {};
  (list || []).forEach(a => {
    let c = map[a[0]];
    const fresh = !c;
    if (!c) {
      c = makeCreep(a[1], a[2], !!a[5]);
      c.x = a[1]; c.y = a[2];
      c._buf = [{ t: Date.now(), x: a[1], y: a[2] }];
      c._lastX = a[1];
      c.cid = a[0];
      G.creeps.push(c);
    }
    keep[a[0]] = 1;
    c.cid = a[0];
    c.hp = a[3]; c.maxHp = a[4]; c.elite = !!a[5]; c.dead = false;
    c.r = c.elite ? 20 : 14;
    /* 小怪也只有 4~7Hz 的包：进插值缓冲，从机本地回放，走起来才不一顿一顿 */
    if (!fresh) {
      const px = (c._buf && c._buf.length) ? c._buf[c._buf.length - 1].x : c.x;
      snapPush(c, a[1], a[2], 200);
      if (Math.abs(a[1] - px) > 0.6) c.face = a[1] > px ? 1 : -1;
    }
  });
  compact(G.creeps, c => !c.cid || !!keep[c.cid]);
}
/* 从机：把主机的五行符底座状态搬过来（取走了就抹掉，轮次变了就换色） */
function netRuneSync(cyc, rb) {
  if (!G.runePts) return;
  let recol = false;
  G.runePts.forEach((r, i) => {
    const t = !!(rb & (1 << i));
    if (r.taken !== t) r.taken = t;
    if (cyc != null) {
      const ty = RUNE_T[(cyc + i) % 5];
      if (r.type !== ty) { r.type = ty; recol = true; }
    }
  });
  if (recol) G.runePts.forEach(r => { r._gg0 = null; r._gg1 = null; });   /* 换色：光晕渐变缓存作废 */
}
function netTokenApply(T) {
  const old = G.tokens || [];
  const next = T.map(a => {
    let t = null;
    for (let i = 0; i < old.length; i++) {
      if (old[i]._kx === a[0] && old[i]._ky === a[1] && old[i].v === a[2]) { t = old[i]; break; }
    }
    if (!t) t = { x: a[0], y: a[1], v: a[2], tier: a[3] || 0, t: 8, born: 0 };
    t._kx = a[0]; t._ky = a[1];
    t.x = a[0]; t.y = a[1]; t.v = a[2]; t.tier = a[3] || 0;
    return t;
  });
  G.tokens = next;
}

function netSnapApply(m) {
  if (!G || !G.net || G.net.role !== 'guest') return;
  const now = Date.now();
  /* v220：快照序号 q 单调递增 —— 重复包 / 乱序旧包直接丢，世界状态只往前滚 */
  if (m.q != null) {
    if (G.net.q != null && m.q <= G.net.q) return;
    if (G.net.q != null && m.q - G.net.q > 4) {
      try { MSLOG.log('sync', '快照跳号（丢包）', { from: G.net.q, to: m.q, drop: m.q - G.net.q - 1, gapMs: now - (G.net.snapAt || now) }); } catch (e) {}
    }
    G.net.q = m.q;
  }
  /* 自适应插值延迟：按实测到包间隔算，网络越抖回放得越靠后（宁可慢一点也别一顿一顿） */
  const gapNow = now - (G.net.snapAt || now);
  G.net.snapAt = now;
  if (m.H) {
    G.net.hgap = G.net.hgap ? G.net.hgap * 0.8 + gapNow * 0.2 : gapNow;
    /* 到包间隔抖动：抖动大就多留一点回放缓冲，抖动小就压低延迟 */
    G.net.hjit = G.net.hjit != null ? G.net.hjit * 0.8 + Math.abs(gapNow - G.net.hgap) * 0.2 : 0;
  }
  if (m.CR) {
    const cg = now - (G.net.slowAt || now);
    G.net.slowAt = now;
    G.net.cgap = G.net.cgap ? G.net.cgap * 0.8 + cg * 0.2 : cg;
  }
  if (typeof m.g === 'number') {
    G.net.g = m.g;
    G.net.gAt = now;                     // v219：记下锚点到达时刻，从机按本地流逝外推主机钟（见 netGuestTick）
    if (Math.abs(G.t - m.g) > 2.5) G.t = m.g;
  }
  /* 以下每一块都是自包含的：重复收到同一块、或某一块缺一拍，都不会让状态对不上 */
  if (m.H) m.H.forEach((a, seat) => { if (a) netHeroFast(netSeatHero(seat), a, now); });
  if (m.S) m.S.forEach((a, seat) => { if (a) netHeroSlow(netSeatHero(seat), a); });
  if (m.E) netFxApply(m.E);
  if (m.pj) netProjBorn(m.pj);
  if (m.pa) netProjAlive(m.pa);
  if (m.vc) m.vc.forEach(netVcastOnce);
  if (m.rb != null) netRuneSync(m.rc, m.rb);
  if (m.CR) netCreepFull(m.CR);
  if (m.T) netTokenApply(m.T);
  if (m.P) m.P.forEach((a, i) => {
    const p = G.points[i];
    if (!p) return;
    p.owner = a[0]; p.prog[0] = a[1]; p.prog[1] = a[2];
  });
  if (m.F) { G.final.team = m.F[0]; G.final.t = m.F[1]; }
  if (m.ov && !G.over) endBattle(m.w === -2 ? -1 : m.w);
}

/* ---------- 副机：上报输入（同时把自己的权威坐标发给主机，避免主机端落后拖拽） ---------- */
function netInSend() {
  if (!G || !G.net || G.net.role !== 'guest' || G.over) return;
  const now = Date.now();
  let dx = 0, dy = 0;
  if (keys['a'] || keys['arrowleft']) dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;
  if (keys['w'] || keys['arrowup']) dy -= 1;
  if (keys['s'] || keys['arrowdown']) dy += 1;
  if (stick.on) { dx += stick.vx; dy += stick.vy; }
  /* 方向「档位」一变（起步 / 停步 / 转身）立刻补一包，不等节拍：
     摇杆的模拟量每帧都在微动，按档位判才不会被刷屏 */
  const gx = dx > 0.2 ? 1 : (dx < -0.2 ? -1 : 0), gy = dy > 0.2 ? 1 : (dy < -0.2 ? -1 : 0);
  const gk = gx * 3 + gy, ak = atkHold ? 1 : 0;
  const changed = gk !== G.net._gk || ak !== G.net._ak;
  /* 档位没变时按 45ms 匀速补包（原来是 30ms/33Hz）：上行省掉三分之一流量，
     档位切换仍是立刻发，所以起步/停步/转身的手感不变 */
  if (!changed && now - (G.net.lastIn || 0) < 45) return;
  G.net.lastIn = now; G.net._gk = gk; G.net._ak = ak;
  const me = G.heroes[0];
  netToHost({
    t: 'in', mx: Math.round(dx * 100) / 100, my: Math.round(dy * 100) / 100,
    atk: atkHold ? 1 : 0,
    x: me ? Math.round(me.x * 10) / 10 : 0, y: me ? Math.round(me.y * 10) / 10 : 0, face: me ? (me.face || 1) : 1
  });
}
/* ---------- 副机：每帧只跑表现层 ---------- */
function netGuestTick(dt) {
  netHostWatch();                      /* 主机快照断流 4.5 秒：就地接管，别让画面停住 */
  /* 从机自己的时钟：以前从机根本不推进 G.t，所有 sin(G.t) 做的火焰/光环/缩圈全冻住，
     再被快照里 2.5 秒一次的 G.t 猛拽一下 —— 这就是「看着一顿一顿」的一大来源。
     现在本地走表，再朝主机时间缓纠（同一套曲线，只是不再冻结） */
  G.t += dt;
  if (G.net && typeof G.net.g === 'number' && G.net.g > 0) {
    /* v219：主机时钟要按本地流逝外推。以前直接拿「上一包慢包那一刻的主机时间」当目标：
       两包之间本地钟比锚点快，被持续往回拽 → 钟速变慢；新锚点到又猛推一把 → 钟速变快。
       火焰/光环/缩圈/技能计时全靠 G.t，钟速一抖画面就一顿一顿。
       现在锚点 + (现在 - 锚点到达时刻) 和本地钟同速走，只剩微小的相位差慢纠 */
    const gTgt = G.net.g + (G.net.gAt ? (Date.now() - G.net.gAt) : 0) / 1000;
    const dT = gTgt - G.t;
    if (Math.abs(dT) > 2.5) G.t = gTgt;
    else if (Math.abs(dT) > 0.05) G.t += dT * Math.min(0.45, dt * 6);
  }
  G.ringR = G.t > CFG.ringStart ? Math.max(560, 1800 - (G.t - CFG.ringStart) / 180 * 1250) : 0;
  const me = G.heroes[0];
  if (me && me.alive && !G.over) {
    let dx = 0, dy = 0;
    if (keys['a'] || keys['arrowleft']) dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;
    if (keys['w'] || keys['arrowup']) dy -= 1;
    if (keys['s'] || keys['arrowdown']) dy += 1;
    if (stick.on) { dx += stick.vx; dy += stick.vy; }
    /* 自己静止 20 秒：主机已经把我交给人机了，这时别再本地硬预测，改成跟随主机的真实位置 */
    const gnow = Date.now();
    const gact = (Math.abs(dx) + Math.abs(dy)) > 0.15 || atkHold ||
      (!me.afk && (me.atkAnim > 0 || me.castT > 0 || me.dash || me.hunt));
    if (gact) {
      me.actAt = gnow;
      if (me.afk) {
        me.afk = 0;
        G.fx.push({ x: me.x, y: me.y - 56, txt: '已恢复操作', t: 1.2, col: '#bfe8c0' });
      }
    } else if (!me.afk && gnow - (me.actAt || 0) > 20000) {
      me.afk = 1;
      G.fx.push({ x: me.x, y: me.y - 56, txt: '静止20秒 · 交给人机托管（动一下就回来）', t: 2.0, col: '#ffd9a0' });
    }
    me.moved = false;
    me._inx = me.afk ? 0 : dx; me._iny = me.afk ? 0 : dy;
    if (!me.afk) {
      moveHero(me, dx, dy, dt);
      unstickHero(me, dt, (Math.abs(dx) + Math.abs(dy)) > 0.15);
      /* 普攻间隔本地走表 + 按住连发（副机不跑 update，此前 atkTimer 永不递减，只能打第一下） */
      if (atkHold && me.atkTimer <= 0 && me.buffs.stunT <= 0) manualAttack();
    }
  }
  /* 位置播放：自己 100% 本地预测；人机本地行走（主机位置当缓锚点）；
     其他真人 / 小怪一律按插值缓冲回放（连续、不回溯） */
  const nowMs = Date.now();
  G.heroes.forEach((h, i) => {
    if (h._nx == null) return;
    if (i === 0) {
      /* 自己：本地预测就是准的（主机也以我上报的坐标为准），所以只在"我没按键"时慢慢追平，且限速。
         以前每帧按 9% 硬拽，主机一没跟上就变拔河：前进 3px 被拽回 5px，人钉死原地 —— 这就是卡死。 */
      const dx = h.x - h._nx, dy = h.y - h._ny, dSelf = Math.hypot(dx, dy);
      /* 被托管时自己不再是权威：跟着主机的人机走，追得比 120px/s 快，免得被人机越甩越远 */
      const movingSelf = !h.afk && (Math.abs(h._inx || 0) + Math.abs(h._iny || 0)) > 0.15;
      const predictingDash = h.dashT > 0 || h.huntT > 0;
      const hostLive = !!h._nxMoveAt && (nowMs - h._nxMoveAt < 700);
      const near = h.afk ? 6 : 90, rate = h.afk ? 330 : 120;
      if (dSelf > 420) { h.x = h._nx; h.y = h._ny; }
      else if (dSelf > near && !movingSelf && !predictingDash && hostLive) {
        const k = Math.min(1, rate * dt / dSelf);      /* 每秒最多纠 120px，肉眼无感 */
        h.x -= dx * k; h.y -= dy * k;
      }
      return;
    }
    /* 人机：主机只发“目标点”，从机用同一套 moveHero 自己走 —— 60fps 顺滑，轨迹也和主机一致；
       主机位置只做“慢锚点”（偏得离谱才拉），不再每帧硬纠，避免一拽一放的抖动 */
    if (h.alive && !h.isPlayer && !h.netPid && h._gtx != null) {
      const gdx = h._gtx - h.x, gdy = h._gty - h.y;
      if (Math.hypot(gdx, gdy) > 6) moveHero(h, gdx, gdy, dt);
      const off = Math.hypot(h.x - h._nx, h.y - h._ny);
      if (off > 360) { h.x = h._nx; h.y = h._ny; if (h._buf) h._buf.length = 0; }
      else if (off > 150) {
        const k = Math.min(1, dt * 1.4);          // 每秒最多纠 1.4 倍距离，肉眼看不出来
        h.x += (h._nx - h.x) * k; h.y += (h._ny - h.y) * k;
      }
      return;
    }
    /* 其他真人：按实测包间隔 + 抖动做自适应延迟回放，Hermite 曲线插值 + 轻外推，速度连续不回弹。
       包越快回放越靠前（下限 35ms），抖动大才多留一点缓冲；以前固定 55~180ms 太保守。
       v293：再叠一层「欠载保护」——回放时刻已经跑到缓冲末尾（只能靠外推硬撑）时记一次欠载，
       接下来两秒把回放延迟抬高一点，等缓冲养回来再慢慢放回去，避免「外推→新包一到被拽回」的顿挫。 */
    const dHero = clamp((G.net.hgap || 50) * 0.55 + (G.net.hjit || 0) * 0.8 + 20 + netUnderPad(), 35, 170);
    const s = snapPlay(h, nowMs - dHero);
    if (s) {
      const hb = h._buf;
      if (hb && hb.length && nowMs - dHero > hb[hb.length - 1].t) netUnderHit();
      if (Math.abs(s.x - h.x) > 0.4) h.face = s.x > h.x ? 1 : -1;
      const ex = s.x - h.x, ey = s.y - h.y, ed = Math.hypot(ex, ey);
      /* 新包换方向时外推落点和插值落点可能差十几像素：分几帧收敛，不硬瞬移；正常情况直接就位 */
      if (ed > 24 && ed < 200) {
        const ek = Math.min(1, dt * 30);
        h.x += ex * ek; h.y += ey * ek;
      } else { h.x = s.x; h.y = s.y; }
    }
  });
  (G.creeps || []).forEach(c => {
    if (!c._buf || !c._buf.length) return;
    /* v293：野怪改走中速包（约 110ms 一拍），回放延迟跟着降下来（旧版 130~360ms，小怪明显慢半拍） */
    const dCreep = clamp((G.net.cgap || 110) * 1.2 + 40, 90, 260);
    const s = snapPlay(c, nowMs - dCreep);        // 小怪包更稀，回放得更靠后
    if (!s) return;
    if (Math.abs(s.x - c.x) > 0.4) c.face = s.x > c.x ? 1 : -1;
    c.x = s.x; c.y = s.y;
  });
  /* 从机的影子弹道（英雄普攻箭、技能弹、野怪桃子）：主机生成那一刻给一次初速，此后本地自己飞，
     主机打掉时发 kill 令删除 —— 只是表现，不判命中、不结算伤害 */
  if (G.projs && G.projs.length) {
    const gm = G.net.gpj || {};
    for (let i = G.projs.length - 1; i >= 0; i--) {
      const p = G.projs[i];
      if (!p._g) continue;
      if (p._kill) { G.projs.splice(i, 1); if (gm[p._pid] === p) delete gm[p._pid]; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) { G.projs.splice(i, 1); if (gm[p._pid] === p) delete gm[p._pid]; }
    }
  }
  tickSkillVfx(dt);                    // 回放出来的刀阵/毒水/喷火/月光等，也在副机本地推进
  tickDaoHits(dt);                     // 刀意落刀：画面照出，伤害被 hurt 拦掉
  G.fx.forEach(f => f.t -= dt); compact(G.fx, f => f.t > 0);
  G.tokens.forEach(t => { t.t -= dt; t.born = Math.min(1, (t.born || 0) + dt * 3.5); });
  compact(G.tokens, t => t.t > 0);
  G.heroes.forEach(h => {
    if (h.hurtT > 0) h.hurtT = Math.max(0, h.hurtT - dt);   // v365 客机受击闪白只在快包到达时抬高，本地按 dt 衰减
    if (h.castPop > 0) h.castPop = Math.max(0, h.castPop - dt);
    if (h.atkAnim > 0) h.atkAnim = Math.max(0, h.atkAnim - dt);
    if (h.actT > 0) h.actT = Math.max(0, h.actT - dt);
    if (h.atkTimer > 0) h.atkTimer = Math.max(0, h.atkTimer - dt);
    /* v386：副机本地预测/人机同样平滑朝向（纯视觉；远端真人无 faceYT 保持 0，不入快照） */
    if (h.isDummy) { h.faceY = 0; h.faceYT = 0; h.faceS = 0; }
    else if (h.faceY == null) h.faceY = 0;
    else h.faceY += ((h.faceYT || 0) - h.faceY) * Math.min(1, dt * 10);
    /* v387：副机纯本地视觉朝向角 yaw 同步平滑（最短弧；不改快照字段/协议；远端真人 yawT 由 heroArtRef 按位移本地估计）
       v388 修复：最短弧用完整取模（不再只回卷一次 2π），更新后把 h.yaw 规范到 [-π,π]，防止累计多圈后反向急转 */
    if (h.isDummy) { h.yaw = 0; h.yawT = 0; }
    else if (h.yaw != null) {
      if (h.yawT == null) h.yawT = h.yaw;
      var _yd = ((h.yawT - h.yaw + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
      h.yaw += _yd * Math.min(1, dt * 10);
      h.yaw = ((h.yaw + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
    }
    if (h.hpTar != null && h.hp !== h.hpTar) {
      const dh = h.hpTar - h.hp;
      const kHp = Math.min(1, dt / (dh < 0 ? 0.05 : 0.16));
      h.hp += dh * kHp;
      if (Math.abs(h.hpTar - h.hp) < 1) h.hp = h.hpTar;
    }
    /* 副机不跑 update：增益/减益计时器必须自己走，
       否则回放技能挂上的减速、眩晕、护盾会永远挂在那里 */
    ['atkT', 'spdT', 'defT', 'slowT', 'stunT', 'rootT', 'liushaSlowT', 'shieldT', 'markT', 'immT', 'cloudImm', 'bigT', 'bigVisT', 'woodT', 'lsT', 'atkSpdT', 'freezeT', 'yjIceT', 'yjRedT', 'sanmeiT', 'bxFearT', 'bxAtkT', 'ccImmT'].forEach(k => {
      if (h.buffs[k] > 0) {
        h.buffs[k] = Math.max(0, h.buffs[k] - dt);
        if (h.buffs[k] === 0) {
          if (k === 'atkT') h.buffs.atkUp = 0;
          if (k === 'spdT') h.buffs.spdUp = 0;
          if (k === 'defT') h.buffs.defUp = 0;
          if (k === 'slowT') h.buffs.slow = 0;
          if (k === 'stunT') h.buffs.stun = 0;
          if (k === 'shieldT') { h.buffs.shield = 0; h.buffs.bxShieldN = 0; }
          if (k === 'markT') h.buffs.markT = 0;
          if (k === 'bxFearT') { h.buffs.bxFearSrc = null; }
          if (k === 'bxAtkT') { h.buffs.bxAtkSrc = null; }
          if (k === 'sanmeiT') h.buffs.sanmeiN = 0;
          if (k === 'rootT') h.buffs.rootSrc = null;
          if (k === 'liushaSlowT') { h.buffs.liushaSlowN = 0; h.buffs.liushaSlowSrc = null; }
          if (k === 'lsT') h.buffs.ls = 0;
          if (k === 'atkSpdT') h.buffs.atkSpdMul = 0;
          if (k === 'yjRedT') h.buffs.yjPower = 0;
          if (k === 'bigT') { h.buffs.size = 1; h.buffs.rangeMul = 1; }
        }
      }
    });
    /* v329 新法宝触发动画在从机本地按快照变化推进（不结算数值） */
    if (typeof fabaoGuestTick === 'function') fabaoGuestTick(h, dt);
    /* 巨灵滚滚（从机）：滚动状态由主机快照 a[14] 校准，这里本地续推滚动时长与旋转角，画面才转得连续
       起步 1 秒转速渐增、减速期 1 秒转速渐降到 0 后彻底结束，和主机同一套系数 */
    if (h.roll) {
      if (hasSuperArmor(h)) { h.buffs.stunT = 0; h.buffs.stun = 0; h.buffs.slow = 0; h.buffs.slowT = 0; }
      if (h.rollBreakT > 0) {
        const kd = Math.max(0, Math.min(1, h.rollBreakT / ROLL.endRamp));
        h.rollSpin = (h.rollSpin || 0) + dt * ROLL.rev * 6.2831853 * kd;
        h.rollBreakT -= dt;
        if (h.rollBreakT <= 0) { h.roll = 0; h.rollT = 0; h.rollSpin = 0; h.rollDir = 0; h.rollBreakT = 0; h.rollDustT = 0; if (h.buffs) h.buffs.superArmor = 0; }
      } else {
        h.rollT = (h.rollT || 0) + dt;
        const ks = Math.max(0, Math.min(1, h.rollT / ROLL.spinRamp));
        h.rollSpin = (h.rollSpin || 0) + dt * ROLL.rev * 6.2831853 * ks;
      }
    }
    if (h.combatT > 0) h.combatT = Math.max(0, h.combatT - dt);   // 战斗状态脱战倒计时（快包来了再校准）
    if (h.daoCd > 0) h.daoCd = Math.max(0, h.daoCd - dt);
    if (h.daoGlow > 0) h.daoGlow = Math.max(0, h.daoGlow - dt);
    if (h.daoLock > 0) h.daoLock = Math.max(0, h.daoLock - dt);
    /* 冲刺/追魂计时器在从机上原本没人推进：一旦被回放或异常挂上，就永远挡着 moveHero。
       自己的三连斩已在松手时做无伤害本地预测，这里必须真正推进位移；其他英雄仍只按快照插值。 */
    if (h.dashT > 0) {
      if (h === me && h.dash) tickDash(h, dt);
      else h.dashT = Math.max(0, h.dashT - dt);
    }
    if (h.huntT > 0) h.huntT = Math.max(0, h.huntT - dt);
    if (h.castT > 0) {
      const was = h.castT;
      h.castT = Math.max(0, h.castT - dt);
      /* 自己：前摇走完就地给出「出手」动作与音效（伤害仍由主机结算，这里只做表现） */
      if (was > 0 && h.castT === 0 && h === me) {
        h.castPop = 0.26; h.castIdx = -1;
        if (h.isPlayer) { try { SFX.skill(); } catch (e) {} }
      }
    }
    /* 冷却在本地淡出，慢包来了再校准，避免 4Hz 抖动 */
    for (let ci = 0; ci < 3; ci++) if (h.cds[ci] > 0) h.cds[ci] = Math.max(0, h.cds[ci] - dt);
    tickCharges(h, dt);
    if (h.craneCd > 0) h.craneCd = Math.max(0, h.craneCd - dt);
    if (!h.alive && !h.surrendered && h.respawnT > 0) h.respawnT = Math.max(0, h.respawnT - dt);
  });
  /* 白象王副机表现：象鼻/连击/旋枪由本端 tick 推进（无伤害结算，状态以主机快照为准） */
  try { tickBaixiangState(dt); } catch (e) {}
  try { tickXblState(dt); } catch (e) {}
  /* G.t 已在 netGuestTick 开头按本地帧推进并与主机时钟缓纠，这里不能再加第二次。 */
  const camT = (me && me.alive) ? me : { x: (me && me.deathX) || 1200, y: (me && me.deathY) || 1200 };
  const vw = VW / ZOOM, vh = VH / ZOOM;
  /* 英雄永远放在屏幕正中心：镜头不再被地图边界夹住，走到边缘时地图外显示黑色 */
  G.camx = camT.x - vw / 2;
  G.camy = camT.y - vh / 2;
  if (G.t - G.lastHud > 0.1) { G.lastHud = G.t; updateHUD(); }
  netCastPendingTick();
  netInSend();
}
