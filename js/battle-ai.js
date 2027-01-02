/* ============================================================
 * 夺桃像素版 · 功能模块：AI 与战场单位
 * 文件：js/battle-ai.js
 * 最后修改：v352（BUILD 352 / 1.9.162，2026-12-22）
 * 本版本改动：v352 按参数表同步英雄/法宝与流沙河机制；新增蓄力技能转圈冷却指针
 * 说明：人机行为模式库、AI 决策、哮天犬单位、据点/桃树/决胜时刻
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- AI ---------- */
/* ============ 人机行为模式库 ============
   一个座位一份"性格"，开局按座位号固定分配（不看随机数），所以全端、整局都是同一套行为：
   没有敌人时按 patrolR / pickW 决定去哪、捡什么；遇到敌人要等 skillDelay 秒才出手，出手间隔按 skillGap。 */
const AI_PROFILE = [
  { id: 'vanguard', name: '先锋', fightR: 1.15, chaseHp: 0.35, retreatHp: 0.16, keep: 0.85, orbit: 0,
    skillDelay: 0.12, skillGap: [0.45, 0.80], runeGap: 0.50, pickW: 0.75, patrolR: 1.15, preyHp: 0 },
  { id: 'hunter', name: '游侠', fightR: 1.00, chaseHp: 0.50, retreatHp: 0.26, keep: 0.80, orbit: 0.55,
    skillDelay: 0.30, skillGap: [0.60, 1.10], runeGap: 0.50, pickW: 1.00, patrolR: 1.10, preyHp: 0 },
  { id: 'guard', name: '守将', fightR: 0.90, chaseHp: 0.60, retreatHp: 0.34, keep: 0.75, orbit: 0,
    skillDelay: 0.20, skillGap: [0.70, 1.20], runeGap: 0.60, pickW: 0.90, patrolR: 0.62, preyHp: 0 },
  { id: 'farmer', name: '采桃人', fightR: 0.70, chaseHp: 0.85, retreatHp: 0.45, keep: 1.05, orbit: 0,
    skillDelay: 0.55, skillGap: [1.00, 1.60], runeGap: 0.90, pickW: 1.50, patrolR: 0.90, preyHp: 0 },
  { id: 'caster', name: '术士', fightR: 1.05, chaseHp: 0.55, retreatHp: 0.30, keep: 1.15, orbit: 0.30,
    skillDelay: 0.18, skillGap: [0.55, 0.95], runeGap: 0.45, pickW: 1.00, patrolR: 0.95, preyHp: 0 },
  { id: 'assassin', name: '刺客', fightR: 0.95, chaseHp: 0.80, retreatHp: 0.40, keep: 0.62, orbit: 1.00,
    skillDelay: 0.10, skillGap: [0.40, 0.75], runeGap: 0.45, pickW: 0.80, patrolR: 1.25, preyHp: 0.45 },
  { id: 'ranger', name: '猎手', fightR: 0.85, chaseHp: 0.65, retreatHp: 0.33, keep: 0.95, orbit: 0.20,
    skillDelay: 0.25, skillGap: [0.70, 1.20], runeGap: 0.35, pickW: 1.15, patrolR: 1.05, preyHp: 0 },
  { id: 'warlord', name: '督军', fightR: 1.20, chaseHp: 0.40, retreatHp: 0.20, keep: 0.90, orbit: 0,
    skillDelay: 0.22, skillGap: [0.50, 0.90], runeGap: 0.50, pickW: 1.25, patrolR: 1.00, preyHp: 0 }
];
function aiProfileOf(h) {
  if (h && h.aiP) return h.aiP;
  const n = AI_PROFILE.length;
  /* 两队各取一半性格：蓝 = 0/2/4/6，红 = 1/3/5/7，同一队四个人不重复，两队强度大致对称 */
  const i = h ? ((((h.seat | 0) & 3) * 2 + ((h.team | 0) ? 1 : 0)) % n) : 0;
  h.aiP = AI_PROFILE[i];
  return h.aiP;
}
function aiRnd(h) { return (h && h.aiR) ? h.aiR() : 0.5; }
/* 每个座位一个固定"推进方位"：蓝队往右、红队往左，队内 4 个人分 4 个角度。
   没有目标时各自朝自己那片走，8 个人机不会挤成一团。 */
function aiSectorOf(h) {
  if (h && h.aiSec != null) return h.aiSec;
  const base = (h && h.team) ? Math.PI : 0;
  const i = (h ? (h.seat | 0) : 0) & 3;
  h.aiSec = base + (i - 1.5) * 0.55;
  return h.aiSec;
}
/* 血最少的敌人（刺客的猎物）：只在感知范围内找 */
function weakestEnemyHero(h, r) {
  let best = null, bl = 1e9;
  for (let i = 0; i < G.heroes.length; i++) {
    const o = G.heroes[i];
    if (!o.alive || o.team === h.team) continue;
    if (typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, h)) continue;   // v422：云中隐身目标不可被 AI 索敌
    const d = D2(h, o) - hitRadius(o);
    if (d > r) continue;
    if (o.hp < bl) { bl = o.hp; best = o; }
  }
  return best;
}
/* 候选目标打分：距离 + 与自身扇区方向偏离的惩罚 + 队友已经盯上该点的惩罚 - 价值
   人机靠这个四散开：4 个座位扇区方向不同，抢同一个目标会被 heavy 惩罚，自然各去一头 */
function aiPickBest(h, arr, valFn) {
  const sec = aiSectorOf(h);
  let best = null, bs = 1e9;
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    const d = D2(h, p);
    const a = Math.atan2(p.y - h.y, p.x - h.x);
    const da = Math.abs(((a - sec + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.PI; // 0 正对扇区 / 1 背对
    let busy = 0;
    for (let j = 0; j < G.heroes.length; j++) {
      const o = G.heroes[j];
      if (o === h || !o.alive || o.team !== h.team || o.isPlayer) continue;
      if (o.tgtX != null && Math.hypot(o.tgtX - p.x, o.tgtY - p.y) < 150) busy++;
    }
    const sc = d + da * 420 + busy * 900 - (valFn ? valFn(p) : 0);
    if (sc < bs) { bs = sc; best = p; }
  }
  return best;
}
function aiTick(h, dt) {
  if (!h.alive) return;
  const P = aiProfileOf(h);
  h.moved = false;
  h.think -= dt;
  const seeR = 620 * (0.85 + P.fightR * 0.25);
  let foe = P.preyHp > 0 ? (weakestEnemyHero(h, seeR) || nearestEnemyHero(h, seeR)) : nearestEnemyHero(h, seeR);
  /* v393：人机索敌带 28px 迟滞，避免左右两个敌人距离只差几像素时逐帧换目标、跟着左右翻面 */
  if (foe) {
    const prevFoe = h._aiFoe;
    if (prevFoe && prevFoe !== foe && prevFoe.alive && !prevFoe.dead && prevFoe.team !== h.team && !(typeof heroHiddenFrom === 'function' && heroHiddenFrom(prevFoe, h))) {
      const pd = D2(h, prevFoe) - hitRadius(prevFoe);
      const fd = D2(h, foe) - hitRadius(foe);
      if (pd < seeR && pd <= fd + 28) foe = prevFoe;
    }
    if (h._aiFoe !== foe) h.aiBack = 0;
    h._aiFoe = foe;
  } else { h.aiBack = 0; h._aiFoe = null; }
  const low = h.hp / h.maxHp < P.retreatHp;
  const inCloud = cloudAt(h.x, h.y);
  const fightR = Math.max(250, h.range + 190) * P.fightR;   // 见到敌人就开打的交战半径
  let tx = null, ty = null, mode = 'farm';
  if (h.spreadA === undefined) h.spreadA = aiRnd(h) * 6.2832;

  // 雷云里待久了 → 仙鹤破云位移
  if (inCloud && h.craneCd <= 0 && h.cloudT > 1.2) {
    const p = respawnPoint(h.team, h.x, h.y);
    useCrane(h, p.x, p.y);
  }
  if (low && foe && D2(h, foe) < 400) {
    const p = respawnPoint(h.team, h.x, h.y);
    tx = p.x; ty = p.y; mode = 'flee';
    if (h.craneCd <= 0) useCrane(h, tx, ty);
    if (h.rune === '木' || h.rune === '金') useRune(h, h.x, h.y);
    h.engT = 0;
  } else if (foe && D2(h, foe) < fightR) {
    /* 贴脸就打：走到普攻射程内，观察满 skillDelay 秒再放技能 */
    mode = 'fight';
    const d = D2(h, foe), want = Math.max(60, h.range * P.keep);
    /* 包围站位：同队 4 个人机按座位分 4 个方位绕目标站，不再全叠在目标同一侧 */
    const ringA = (((h.seat | 0) & 3) * 1.5708) + 0.45 +
      (P.orbit > 0 ? Math.sin(G.t * 0.9 + (h.spreadA || 0)) * 0.5 * P.orbit : 0);
    const ringX = foe.x + Math.cos(ringA) * want, ringY = foe.y + Math.sin(ringA) * want;
    /* v393：极坐标环绕走位替代「过近直接 1.6 倍反向弹开 / 回到固定环点」二选一。
       旧逻辑在 d≈0.58*want 阈值两侧逐帧切换目标点（左右两点相距一两百像素），人机每帧左右翻转抽搐；
       新逻辑：过近用 0.58/0.68 迟滞进入后退态并沿圆周朝席位方位平滑退开，正常时沿半径 want 的圆弧绕向席位，
       orbit 性格到射程边缘后沿圆弧持续切侧身（不再在「切侧身」和「回固定环点」之间来回拉）。 */
    if (d < want * 0.58) h.aiBack = 1;
    else if (d >= want * 0.68) h.aiBack = 0;
    if (h.aiBack) {
      const dx0 = h.x - foe.x, dy0 = h.y - foe.y;
      const curA = (Math.abs(dx0) + Math.abs(dy0) > 1e-4) ? Math.atan2(dy0, dx0) : ringA + Math.PI;
      let da = ((ringA - curA + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
      const ang = curA + Math.max(-0.5, Math.min(0.5, da));
      const rr = want * 0.86;
      tx = foe.x + Math.cos(ang) * rr; ty = foe.y + Math.sin(ang) * rr;
    } else if (P.orbit > 0 && Math.abs(d - want) <= 24) {
      const dx0 = h.x - foe.x, dy0 = h.y - foe.y;
      const curA = (Math.abs(dx0) + Math.abs(dy0) > 1e-4) ? Math.atan2(dy0, dx0) : ringA + Math.PI;
      const sg = (h.spreadA > 3.14 ? 1 : -1);
      const ang = curA + sg * 0.42;
      tx = foe.x + Math.cos(ang) * want; ty = foe.y + Math.sin(ang) * want;
    } else if (Math.hypot(ringX - h.x, ringY - h.y) <= 26) {
      /* 非 orbit 性格已站到席位环点：保持原地（tx 维持 null 即停步） */
    } else {
      const dx0 = h.x - foe.x, dy0 = h.y - foe.y;
      const curA = (Math.abs(dx0) + Math.abs(dy0) > 1e-4) ? Math.atan2(dy0, dx0) : ringA + Math.PI;
      const da = ((ringA - curA + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
      const ang = curA + Math.max(-0.5, Math.min(0.5, da));
      tx = foe.x + Math.cos(ang) * want; ty = foe.y + Math.sin(ang) * want;
    }
    /* 技能：敌人进入这个技能射程的持续时间够了才放（不同性格出手快慢不同） */
    let reachBest = 0;
    for (let i = 0; i < 3; i++) {
      const s = h.def.skills[i];
      if (!s) continue;
      const reach = aimModeOf(s) === 'point' ? aimRangeOf(s, h) : (s.dist || s.radius || (h.range + du(160)));
      if (canCast(h, i) && d < reach + 120) reachBest = Math.max(reachBest, reach);
    }
    if (reachBest > 0) h.engT = (h.engT || 0) + dt; else h.engT = 0;
    if (h.engT >= P.skillDelay && h.think <= 0) {
      for (let i = 0; i < 3; i++) {
        const s = h.def.skills[i];
        if (!s || s.type === 'weapon') continue;
        const reach = aimModeOf(s) === 'point' ? aimRangeOf(s, h) : (s.dist || s.radius || (h.range + du(160)));
        if (canCast(h, i) && d < reach + 120) {
          castSkill(h, i, foe.x, foe.y);
          h.think = P.skillGap[0] + aiRnd(h) * (P.skillGap[1] - P.skillGap[0]);
          h.engT = 0;
          break;
        }
      }
    }
    if (h.rune && d < 320) {
      h.runeT = (h.runeT || 0) + dt;
      if (h.runeT > P.runeGap) { h.runeT = 0; useRune(h, foe.x, foe.y); }
    }
  } else if (foe && h.hp / h.maxHp > P.chaseHp && D2(h, foe) < 900) {
    /* 视野里有敌人：主动压上去，而不是回去采桃（同样按座位方位分头包抄） */
    mode = 'chase';
    const chA = (((h.seat | 0) & 3) * 1.5708) + 0.45;
    tx = foe.x + Math.cos(chA) * 90; ty = foe.y + Math.sin(chA) * 90;
    h.engT = 0;
  } else {
    h.engT = 0;
    const rp = (!h.rune) ? aiPickBest(h, G.runePts.filter(r => !r.taken)) : null;
    // 己方据点落下的金桃
    const own = aiPickBest(h, G.points.filter(p => p.owner === h.team && p.gold && !p.gold.picked));
    // 附近洒在地上的桃子（谁死了掉的、野怪掉的），优先捡贵的
    const loose = aiPickBest(h, G.tokens.filter(t => !t.picked && (t.team == null || t.team === h.team) && D2(h, t) < 420 * P.pickW), t => t.v * 60);
    const capR = 1250 * P.pickW;
    const cap = aiPickBest(h, G.points.filter(p => p.owner !== h.team && D2(h, p) < capR && !teamCrowd(h, p.x, p.y, 190))) || null;
    if (loose && D2(h, loose) < 300 * P.pickW) { tx = loose.x; ty = loose.y; mode = 'pick'; }
    else if (rp && D2(h, rp) < 520 * P.pickW) { tx = rp.x; ty = rp.y; mode = 'rune'; }
    else if (own && D2(h, own) < 900) { tx = own.x; ty = own.y; mode = 'pick'; }
    else if (cap && D2(h, cap) < capR) { tx = cap.x; ty = cap.y; mode = 'capt'; }
    else {
      const c = aiPickBest(h, G.creeps.filter(o => !o.dead && D2(h, o) < 760 && !teamCrowd(h, o.x, o.y, 230)));
      if (c) { tx = c.x; ty = c.y; mode = 'farm'; }
      else if (foe && h.hp / h.maxHp > 0.5) { tx = foe.x; ty = foe.y; }
      else {
        if (!h.wander || D2(h, h.wander) < 80) h.wander = roamPoint(h);
        tx = h.wander.x; ty = h.wander.y;
      }
    }
    /* 没有敌人时四散：占点目标按座位绕开站，避免几个人机贴在一起。
       注意：符文/掉桃/金桃都是「碰撞圆重叠才拾取」，目标点必须就是物品本身（偏移 64px 会站在拾取半径外永远捡不到，原地抖动） */
    if (mode === 'capt') {
      const sa = (((h.seat | 0) & 3) * 1.5708) + 0.6;
      tx += Math.cos(sa) * 64; ty += Math.sin(sa) * 64;
    }
  }
  if (tx === null) { h.moved = false; return; }
  h.tgtX = tx; h.tgtY = ty;
  let dd = Math.hypot(tx - h.x, ty - h.y);
  /* 想走却走不动（顶在砖台角上滑不出来/被围死）超过 1.2 秒就换个散开的方向走，
     只有“离目标还远”才算卡住，站在野怪/资源点旁正常停住不动不算 */
  /* v393：lastPX/lastPY 必须记录「上一帧移动前」的起点，否则在 moveHero 之后记录会让下一帧比较值恒为 0，
     所有人机 dd>90 时每 1.2 秒都会误触发一次「卡住换漫游点」，目标瞬间跳到反方向 → 周期性左右抽搐。
     另外被眩晕/定身/冲刺/击飞拉拽期间不算卡住。 */
  const immob = (h.buffs.stunT > 0) || (h.buffs.rootT > 0) || (h.buffs.immT > 0) || (h.dashT > 0) || (h.huntT > 0) || ((h.bxPullT || 0) > 0);
  if (!immob && dd > 90 && h.lastPX !== undefined && Math.hypot(h.x - h.lastPX, h.y - h.lastPY) < 0.6) {
    h.stuckT = (h.stuckT || 0) + dt;
  } else h.stuckT = 0;
  if (h.stuckT > 1.2) {
    h.stuckT = 0;
    h.pfPath = null;                    // 卡住了：作废寻路缓存，换个方向重新规划
    const wp = roamPoint(h);
    tx = wp.x; ty = wp.y; mode = 'roam';
    dd = Math.hypot(tx - h.x, ty - h.y);
    h.tgtX = tx; h.tgtY = ty;
  }
  if ((mode === 'pick' || mode === 'capt') && dd < 46) {
    // 在黑桃点/掉落物旁站桩超过 1.2 秒就随机漫游一段，避免人机定住不动
    h.waitT = (h.waitT || 0) + dt;
    if (h.waitT < 1.2) { h.moved = false; return; }
    h.waitT = 0; h.wander = roamPoint(h);
    tx = h.wander.x; ty = h.wander.y; mode = 'roam';
    dd = Math.hypot(tx - h.x, ty - h.y);
  } else if (mode !== 'fight') h.waitT = 0;
  /* 寻路：直线被砖台挡住时，沿 A* 规划出的绕行路线走；直线走得通就直奔目标 */
  const px0 = h.x, py0 = h.y;
  const stp = aiSteer(h, tx, ty);
  moveHero(h, stp.x - h.x, stp.y - h.y, dt);
  h.lastPX = px0; h.lastPY = py0;
}
/* 队友是否已经有人占了这个点（没敌人时别几个人机挤同一个野怪/资源） */
function teamCrowd(h, x, y, r) {
  for (let i = 0; i < G.heroes.length; i++) {
    const o = G.heroes[i];
    if (o === h || !o.alive || o.team !== h.team) continue;
    if (Math.hypot(o.x - x, o.y - y) < r) return true;
    if (o.tgtX !== undefined && Math.hypot(o.tgtX - x, o.tgtY - y) < r * 0.8) return true;
  }
  return false;
}
/* 人机随机漫游点：离当前位置 340~940，只在自己扇区方向里选（没敌人时四散开），避开雷云与砖台 */
function roamPoint(h) {
  const P = aiProfileOf(h);
  const sec = aiSectorOf(h);
  for (let k = 0; k < 18; k++) {
    /* 只在“自己那一扇形”里挑点（±0.85rad），并避开队友位置和目标点 */
    const a = sec + (aiRnd(h) - 0.5) * 1.7;
    const r = (340 + aiRnd(h) * 600) * P.patrolR;
    const x = clamp(h.x + Math.cos(a) * r, 100, WORLD - 100);
    const y = clamp(h.y + Math.sin(a) * r, PLAY_Y0 + 76, PLAY_Y1 - 76);
    if (cloudAt(x, y) || wallAt(x, y, 26) >= 0) continue;
    if (teamCrowd(h, x, y, 300)) continue;
    return { x, y };
  }
  for (let k = 0; k < 8; k++) {
    const a = sec + (aiRnd(h) - 0.5) * 1.2, r = 420 * P.patrolR;
    const x = clamp(h.x + Math.cos(a) * r, 100, WORLD - 100);
    const y = clamp(h.y + Math.sin(a) * r, PLAY_Y0 + 76, PLAY_Y1 - 76);
    if (!cloudAt(x, y) && wallAt(x, y, 26) < 0) return { x, y };
  }
  return { x: clamp(h.x + Math.cos(sec) * 360, 100, WORLD - 100), y: clamp(h.y + Math.sin(sec) * 220, PLAY_Y0 + 76, PLAY_Y1 - 76) };
}
/* 测试地图精英：永久钉在出生点，不巡逻、不后撤；玩家进入射程后按普通精英节奏投桃 */
function testEliteTick(c, dt) {
  if (c.dead) return;
  c.x = c.home.x; c.y = c.home.y; c.speed = 0;
  if (c.throwT > 0) c.throwT = Math.max(0, c.throwT - dt);
  if (c.hurtT > 0) c.hurtT = Math.max(0, c.hurtT - dt);
  if (c.buffs && c.buffs.stunT > 0) {
    c.buffs.stunT = Math.max(0, c.buffs.stunT - dt);
    if (c.buffs.freezeT > 0) c.buffs.freezeT = Math.max(0, c.buffs.freezeT - dt);
    if (c.buffs.stunT <= 0) { c.buffs.stunT = 0; c.buffs.stun = 0; c.buffs.freezeT = 0; }
    return;
  }
  let tgt = null, td = c.range;
  G.heroes.forEach(h => {
    if (!h.alive || !h.isPlayer) return;
    const d = D2(c, h) - hitRadius(h);
    if (d < td) { td = d; tgt = h; }
  });
  if (!tgt) return;
  c.face = tgt.x >= c.x ? 1 : -1;
  c.atkTimer -= dt;
  if (c.atkTimer <= 0) {
    c.atkTimer = c.atkCd;
    throwPeach(c, tgt);
  }
}
/* v391：定点野怪（桃妖/桃精）——永久固定在出生点，不移动、不索敌、不投桃，只推进受击/眩晕等表现计时 */
function neutralTick(c, dt) {
  if (c.dead) return;
  c.x = c.home.x; c.y = c.home.y; c.speed = 0; c.wander = null;
  if (c.throwT > 0) c.throwT = Math.max(0, c.throwT - dt);
  if (c.hurtT > 0) c.hurtT = Math.max(0, c.hurtT - dt);
  if (c.buffs && c.buffs.stunT > 0) {
    c.buffs.stunT = Math.max(0, c.buffs.stunT - dt);
    if (c.buffs.freezeT > 0) c.buffs.freezeT = Math.max(0, c.buffs.freezeT - dt);
    if (c.buffs.stunT <= 0) { c.buffs.stunT = 0; c.buffs.stun = 0; c.buffs.freezeT = 0; }
  }
}
/* 野怪攻击：从怀里掏出桃子砸过去（小怪小桃 / 精英大桃），命中直接扣血（不吃护甲减伤） */
function throwPeach(c, tg) {
  const big = c.elite;
  const sp = du(400);                      // 桃妖 / 桃精投桃弹道速度统一为 400 距离/秒
  const sy = c.y - (big ? 30 : 16), sx = c.x + c.face * (big ? 12 : 7);
  const dx = tg.x - sx, dy = (tg.y - 8) - sy;
  const d = Math.hypot(dx, dy) || 1;
  const maxD = big ? du(400) : (c.range + du(80));   // 桃精的桃子最多飞 400 就消失
  G.projs.push({
    x: sx, y: sy, vx: dx / d * sp, vy: dy / d * sp,
    r: big ? 7.7 : 7, dmg: c.atk, owner: c, team: -1,
    life: Math.max(0.3, maxD / sp), color: big ? '#ff7f96' : '#ffb0be',
    pierce: false, hit: [], peach: big ? 2 : 1, creepShot: true, noDef: true
  });
  c.throwT = 0.26;
  G.fx.push({ x: sx, y: sy, r: big ? 15 : 9, ring: true, t: 0.14, col: big ? '#ff8fa3' : '#ffc4d0' });
  const tgv = distGain(c.x, c.y);
  if (tgv > 0.02) sweep(big ? 520 : 700, big ? 240 : 360, 0.16, 'triangle', 0.02 * tgv);
}
/* v391 固定点位刷新工具：开局全量、桃精每 120 秒按固定刷新点补缺（原位存活则跳过）。
   v394 起桃妖不再按固定波次补满 42 只：每只桃妖死亡时登记独立 25 秒计时，到点仅复活该槽位（见 respawnSmallCreep）。 */
function spawnCreepWave(elite, silent) {
  const e = !!elite;
  const spots = e ? CREEP_ELITE_SPOTS : CREEP_SMALL_SPOTS;
  const occupied = new Array(spots.length).fill(false);
  for (const c of G.creeps) {
    if (c.dead || !!c.elite !== e) continue;
    if (typeof c.slot === 'number' && c.slot >= 0 && c.slot < spots.length) occupied[c.slot] = true;
  }
  const arr = [];
  for (let i = 0; i < spots.length; i++) {
    if (occupied[i]) continue;
    const p = spots[i];
    const c = makeCreep(p[0], p[1], e);
    c.slot = i; c.x = p[0]; c.y = p[1]; c.home = { x: p[0], y: p[1] };
    c.speed = 0; c.wander = null; c.atk = 0; c.range = 0; c.atkTimer = 999; c.face = -1;
    G.creeps.push(c); arr.push(c);
    if (!silent) G.fx.push({ x: p[0], y: p[1], r: e ? 40 : 18, ring: true, t: e ? 0.6 : 0.3, col: e ? '#c79ae0' : '#e7b86a' });
  }
  if (e && !silent && arr.length) {
    let cx = 0, cy = 0;
    for (const c of arr) { cx += c.x; cy += c.y; }
    cx /= arr.length; cy /= arr.length;
    G.fx.push({ x: cx, y: cy - 90, txt: '桃精现世！', t: 2.0, col: '#d9b6ff' });
    const wgv = distGain(cx, cy);
    if (wgv > 0.02) sweep(300, 1200, 0.5, 'sawtooth', 0.25 * wgv);
    shakeCam(5, cx, cy);
  }
  return arr;
}
function spawnEliteWave(silent) { return spawnCreepWave(true, silent); }
/* v394：桃妖单只独立刷新——仅复活指定固定槽位的一只小怪；原槽位若已存活则不重复生成（双保险）。 */
function respawnSmallCreep(slot) {
  const spots = CREEP_SMALL_SPOTS;
  if (!(slot >= 0 && slot < spots.length)) return null;
  if (G.creeps.some(c => !c.dead && !c.elite && c.slot === slot)) return null;
  const p = spots[slot];
  const c = makeCreep(p[0], p[1], false);
  c.slot = slot; c.x = p[0]; c.y = p[1]; c.home = { x: p[0], y: p[1] };
  c.speed = 0; c.wander = null; c.atk = 0; c.range = 0; c.atkTimer = 999; c.face = -1;
  G.creeps.push(c);
  G.fx.push({ x: p[0], y: p[1], r: 18, ring: true, t: 0.3, col: '#e7b86a' });
  return c;
}
/* ---------- 二郎神·哮天犬：一个会走路的普通单位；主人出手才下一次进攻指令 ---------- */
function makeDog(h) {
  return { x: h.x - h.face * 30, y: h.y + 14, r: 14, face: h.face,
    atkT: 0, bite: 0, order: null, moving: 0, phase: 0, speed: du(380),
    followPt: null, followT: 0, forceFollow: false };   // 跟随走「0.5 秒下一次指令」，不是逐帧拖拽
}
function dogGone(u) {
  if (!u) return true;
  if (u.dead) return true;
  if (u.isHero && !u.alive) return true;
  return u.hp !== undefined && u.hp <= 0;
}
function tickDog(h, dt) {
  const d = h.dog;
  if (!d) return;
  if (!h.alive) {                                   // 主人倒地：狗守在原地，不再自己行动
    d.x = h.x; d.y = h.y; d.order = null; d.bite = 0; d.atkT = 0; d.moving = 0;
    d.followPt = null; d.followT = 0; d.forceFollow = false;
    return;
  }
  if (d.bite > 0) d.bite = Math.max(0, d.bite - dt);
  d.atkT -= dt;
  /* 超出英雄 300 距离：放弃当前目标，先跟上英雄；贴回身边后再恢复自由索敌 */
  if (D2(d, h) > du(300)) { d.order = null; d.forceFollow = true; }
  else if (d.forceFollow && D2(d, h) <= 100) d.forceFollow = false;
  /* 指令目标死了 / 逃太远就作废，回到自由状态 */
  if (d.order && (dogGone(d.order) || D2(d, d.order) > 620)) d.order = null;
  /* 自由状态：只咬身边的怪，不主动追英雄；被 300 距离牵引时优先回主人身边 */
  if (!d.order && !d.forceFollow) { const c = nearestCreep(d, 240); if (c) d.order = c; }
  const tg = d.order;
  /* 跟随：主人离狗超过 100 时，每 0.5 秒只下发一次「去主人当时所在位置」的指令，
     狗再按自己的移速走过去；走到那个点就停住等下一条指令——不逐帧拽着狗跑 */
  d.followT = Math.max(0, (d.followT || 0) - dt);
  if (tg) { d.followPt = null; d.followT = 0; }
  else if (d.forceFollow || D2(d, h) > 100) {
    if (d.followT <= 0) {
      d.followPt = { x: h.x - h.face * 30, y: h.y + 14 };
      d.followT = 0.5;
    }
  } else { d.followPt = null; d.followT = 0; }
  /* 走动条件只有两种：①有目标且没贴到身 ②手上有一条还没走到的跟随点；都不满足就站着不动 */
  let gx = null, gy = null;
  if (tg) {
    if (D2(d, tg) > hitRadius(tg) + 24) { gx = tg.x; gy = tg.y; }
  } else if (d.followPt) {
    if (Math.hypot(d.followPt.x - d.x, d.followPt.y - d.y) > 6) { gx = d.followPt.x; gy = d.followPt.y; }
    else d.followPt = null;                          // 走到了就停下，等 0.5 秒后的下一条指令
  }
  if (gx !== null) {
    /* 直线被砖台挡住时自动按寻路绕过去（复用 aiSteer），走得通就直接走 */
    const sp2 = aiSteer(d, gx, gy);
    const dx = sp2.x - d.x, dy = sp2.y - d.y, dl = Math.hypot(dx, dy);
    if (dl > 0.5) {
      const st = Math.min(dl, d.speed * dt);
      const nx = d.x + dx / dl * st, ny = d.y + dy / dl * st;
      /* 狗也吃砖台碰撞：能走就走，挡住就沿墙滑一步；万一已经嵌进砖里，允许往穿透更浅的方向挪出来，别穿墙也别钉死 */
      const p0 = wallPen(d.x, d.y, 12), p1 = wallPen(nx, ny, 12);
      if (p1 <= 0) { d.x = nx; d.y = ny; }
      else if (p0 > 0 && p1 < p0 - 1e-4) { d.x = nx; d.y = ny; }
      else if (wallPen(nx, d.y, 12) <= 0) d.x = nx;
      else if (wallPen(d.x, ny, 12) <= 0) d.y = ny;
      d.phase += dt * 10;
      d.moving = Math.min(1, d.moving + dt * 8);
      if (Math.abs(dx) > 1.5) d.face = dx > 0 ? 1 : -1;
    }
  } else {
    d.moving = Math.max(0, d.moving - dt * 8);      // 停下立刻收腿，不再原地微调
  }
  if (D2(d, h) > 520) {                           // 真掉队了才瞬回来（落点若压在砖上就贴到主人身边）
    const tx2 = h.x - h.face * 30, ty2 = h.y + 14;
    if (wallPen(tx2, ty2, 12) <= 0) { d.x = tx2; d.y = ty2; } else { d.x = h.x; d.y = h.y; }
  }
  if (!tg) return;
  /* 咬：基础造成主人 50% 攻击力伤害，哮天犬每升 1 级再 +50%；概率眩晕，攻速同主人 */
  if (D2(d, tg) > hitRadius(tg) + 26 || d.atkT > 0) return;
  d.atkT = atkInterval(h);
  d.bite = 0.22;
  d.face = tg.x >= d.x ? 1 : -1;
  const dogPas = (h.def && h.def.pas) || {};
  const dogRatio = (dogPas.baseRatio || 0.5) + (dogPas.growRatio || 0.5) * (h.pasLv || 0);
  const dogPower = h.atk * heroAttackMul(h) * heroSkillDmgMul(h) * fDmg(h) * dogRatio;
  const dmg = hurt(h, tg, dogPower, { dogAttack: true });
  if (dmg > 0 && tg.buffs && !controlImmune(tg) && Math.random() < (dogPas.stunChance || 0.15)) {
    const st = Math.max(tg.buffs.stunT || 0, dogPas.stunT || 1);
    tg.buffs.stun = st; tg.buffs.stunT = st;
    tg.buffs.stunSrc = { dog: true, name: '哮天犬' };
    G.fx.push({ x: tg.x, y: tg.y - 46, txt: '晕', t: 0.75, col: '#ffe08a' });
  }
}
function petTick(p, dt) {
  if (p.dead) return;
  p.life -= dt; if (p.life <= 0 || p.hp <= 0) { p.dead = true; return; }
  const foe = nearestFoe(p.owner, 460);
  if (foe) {
    const d = D2(p, foe);
    if (d > 24) moveHero(p, foe.x - p.x, foe.y - p.y, dt);
    p.atkTimer -= dt;
    if (d < hitRadius(foe) + 24 && p.atkTimer <= 0) { p.atkTimer = p.atkCd; hurt(p, foe, p.atk); }
  } else {
    const o = p.owner;
    if (D2(p, o) > 70) moveHero(p, o.x - p.x, o.y - p.y, dt);
  }
}

/* ---------- 据点 / 桃树 ---------- */
function pointTick(p, dt) {
  const cnt = [0, 0];
  G.heroes.forEach(h => { if (h.alive && D2(h, p) <= p.r + hitRadius(h)) cnt[h.team]++; });
  if (cnt[0] !== cnt[1]) {
    const tm = cnt[0] > cnt[1] ? 0 : 1;
    if (p.owner !== tm) {
      p.prog[tm] += dt * (1 + 0.7 * (cnt[tm] - 1));
      p.prog[1 - tm] = Math.max(0, p.prog[1 - tm] - dt * 0.5);
      if (p.prog[tm] >= CFG.captTime) {
        p.owner = tm; p.prog = [0, 0]; p.pulse = 1;   // 不重置产桃倒计时：换了旗也照原节律出桃
        if (p.gold) p.gold.team = tm;       // 据点易手，地上的金桃跟着换归属
        G.fx.push({ x: p.x, y: p.y - 50, txt: TNAME[tm] + '占领', t: 1.5, col: TCOL[tm] });
        if (tm === 0) toast('我方占领了据点'); else toast(TNAME[1] + '抢占了据点，快去夺回');
      }
    }
  } else { p.prog[0] = Math.max(0, p.prog[0] - dt * 0.4); p.prog[1] = Math.max(0, p.prog[1] - dt * 0.4); }
  // 据点产出：每 120 秒落一颗金色大桃子（+70），摆在地上等占领方来捡；被捡走才重新计时
  if (G.t >= CFG.treeOpen && p.owner >= 0) {
    if (p.gold && p.gold.picked) p.gold = null;
    if (!p.gold) {
      p.tree.timer += dt;
      if (p.tree.timer >= CFG.treeYield) {
        p.tree.timer = 0;
        dropPointGold(p);
        p.pulse = 1;
        G.fx.push({ x: p.x, y: p.y - 46, r: 26, ring: true, t: 0.5, col: '#ffd75e' });
        if (p.owner === 0) toast('我方据点落下一颗金色大仙桃');
      }
    }
  } else { p.tree.timer = 0; }
  if (p.pulse > 0) p.pulse -= dt * 1.6;
}

/* ---------- 决胜时刻 ---------- */
function finalTick(dt) {
  const f = G.final, a = teamPeach(0), b = teamPeach(1);
  if (f.team < 0) {
    for (const tm of [0, 1]) {
      const mine = tm ? b : a, other = tm ? a : b;
      if (mine >= CFG.teamTarget && mine > other) {
        f.team = tm; f.t = CFG.finalLen;
        G.fx.push({ x: 1200, y: 1200, txt: (tm === 0 ? '我方' : TNAME[1]) + '进入决胜时刻', t: 2.4, col: TCOL[tm] });
        toast(tm === 0 ? '我方仙桃破千 · 决胜时刻！' : TNAME[1] + '仙桃破千，快追！');
        break;
      }
    }
  } else {
    const mine = f.team ? b : a, other = f.team ? a : b;
    if (mine < CFG.teamTarget || mine < other) {
      f.team = -1; toast('决胜时刻被打断');
    } else {
      f.t -= dt;
      if (f.t <= 0) endBattle(f.team);
    }
  }
}

