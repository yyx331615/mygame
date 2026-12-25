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
    if (d < want * 0.58) { tx = h.x - (foe.x - h.x) * 1.6; ty = h.y - (foe.y - h.y) * 1.6; }
    else if (Math.hypot(ringX - h.x, ringY - h.y) > 26) { tx = ringX; ty = ringY; }
    else if (P.orbit > 0) {                        // 已经站到位：贴着射程边缘切侧身
      const ax = foe.x - h.x, ay = foe.y - h.y, L = Math.hypot(ax, ay) || 1;
      const sg = (h.spreadA > 3.14 ? 1 : -1);
      tx = h.x + (-ay / L) * sg * 90 * P.orbit;
      ty = h.y + (ax / L) * sg * 90 * P.orbit;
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
  if (dd > 90 && h.lastPX !== undefined && Math.hypot(h.x - h.lastPX, h.y - h.lastPY) < 0.6) {
    h.stuckT = (h.stuckT || 0) + dt;
  } else h.stuckT = 0;
  if (h.stuckT > 1.2) {
    h.stuckT = 0;
    h.pfPath = null;                    // 卡住了：作废寻路缓存，换个方向重新规划
    const wp = roamPoint(h);
    tx = wp.x; ty = wp.y; mode = 'roam';
    dd = Math.hypot(tx - h.x, ty - h.y);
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
  const stp = aiSteer(h, tx, ty);
  moveHero(h, stp.x - h.x, stp.y - h.y, dt);
  h.lastPX = h.x; h.lastPY = h.y;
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
    const y = clamp(h.y + Math.sin(a) * r, PY0 + 100, PY1 - 100);
    if (cloudAt(x, y) || wallAt(x, y, 26) >= 0) continue;
    if (teamCrowd(h, x, y, 300)) continue;
    return { x, y };
  }
  for (let k = 0; k < 8; k++) {
    const a = sec + (aiRnd(h) - 0.5) * 1.2, r = 420 * P.patrolR;
    const x = clamp(h.x + Math.cos(a) * r, 100, WORLD - 100);
    const y = clamp(h.y + Math.sin(a) * r, PY0 + 100, PY1 - 100);
    if (!cloudAt(x, y) && wallAt(x, y, 26) < 0) return { x, y };
  }
  return { x: clamp(h.x + Math.cos(sec) * 360, 100, WORLD - 100), y: clamp(h.y + Math.sin(sec) * 220, PY0 + 100, PY1 - 100) };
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
function neutralTick(c, dt) {
  if (c.dead) return;
  if (c.throwT > 0) c.throwT = Math.max(0, c.throwT - dt);
  if (c.hurtT > 0) c.hurtT = Math.max(0, c.hurtT - dt);
  /* 被眩晕（羊力大仙·发球）：原地定住，不打也不走 */
  if (c.buffs && c.buffs.stunT > 0) {
    c.buffs.stunT = Math.max(0, c.buffs.stunT - dt);
    if (c.buffs.freezeT > 0) c.buffs.freezeT = Math.max(0, c.buffs.freezeT - dt);
    if (c.buffs.stunT <= 0) { c.buffs.stunT = 0; c.buffs.stun = 0; c.buffs.freezeT = 0; }
    return;
  }
  // 只认射程内的英雄（小怪 100 / 精英 250），有其他野怪不打
  let tgt = null, td = c.range;
  G.heroes.forEach(h => { if (!h.alive) return; const d = D2(c, h) - hitRadius(h); if (d < td) { td = d; tgt = h; } });
  if (tgt) {
    c.face = tgt.x >= c.x ? 1 : -1;
    c.atkTimer -= dt;
    if (c.atkTimer <= 0) { c.atkTimer = c.atkCd; throwPeach(c, tgt); }
    // 精英是远程投桃怪，目标距离小于 150 距离时后退拉开（参数表固定阈值 150）
    if (c.elite && td < du(150)) moveHero(c, c.x - tgt.x, c.y - tgt.y, dt);
    return;
  }
  /* 巡逻点必须落在砖台外的空地上；顶着墙角走不动超过 1 秒就换一个新的巡逻点 */
  if (!c.wander || D2(c, c.wander) < 40) {
    let wx = c.home.x, wy = c.home.y;
    for (let k = 0; k < 12; k++) {
      const x = clamp(c.home.x + rnd(-180, 180), 60, WORLD - 60), y = clamp(c.home.y + rnd(-180, 180), PY0 + 60, PY1 - 60);
      if (wallPen(x, y, (c.r || 14) + 4) <= 0) { wx = x; wy = y; break; }
    }
    c.wander = { x: wx, y: wy };
    c.wanderT = 0; c.lastWX = c.x; c.lastWY = c.y;
  }
  if (c.lastWX !== undefined && Math.hypot(c.x - c.lastWX, c.y - c.lastWY) < 0.4 && D2(c, c.wander) > 40) {
    c.wanderT = (c.wanderT || 0) + dt;
    if (c.wanderT > 1.0) { c.wander = null; c.wanderT = 0; }
  } else c.wanderT = 0;
  c.lastWX = c.x; c.lastWY = c.y;
  if (!c.wander) return;                    // 卡住作废后，下一帧重新挑巡逻点
  moveHero(c, c.wander.x - c.x, c.wander.y - c.y, dt);
  const wx = c.wander.x - c.x;
  if (Math.abs(wx) > 6) c.face = wx > 0 ? 1 : -1;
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
/* 定时全图投放：桃妖每 15 秒 15 只（存活达到初始 40 只时不再投放）；
   桃精每 60 秒 10 只（存活达到 10 只时不再投放）。投放在整个地图随机安全点。 */
function spawnCreepWave(elite) {
  const e = !!elite;
  const n = e ? (CFG.eliteWaveN || 10) : (CFG.creepWaveN || 15);
  const live = G.creeps.filter(c => !c.dead && !!c.elite === e).length;
  if (e) {
    if (live >= (CFG.eliteWaveN || 10)) return;     // 场上存活桃精 >= 10 不再投放
  } else {
    if (live >= (CFG.creepInitial || 40)) return;   // 存活桃妖达到初始数量 40 不再投放
  }
  const arr = spawnRandomCreeps(n, e);
  if (!arr.length) return;
  let cx = 0, cy = 0;
  for (const c of arr) {
    cx += c.x; cy += c.y;
    G.fx.push({ x: c.x, y: c.y, r: e ? 40 : 18, ring: true, t: e ? 0.6 : 0.3, col: e ? '#c79ae0' : '#e7b86a' });
  }
  cx /= arr.length; cy /= arr.length;
  if (e) {
    G.fx.push({ x: cx, y: cy - 90, txt: '桃精十连现世！', t: 2.0, col: '#d9b6ff' });
    const wgv = distGain(cx, cy);
    if (wgv > 0.02) sweep(300, 1200, 0.5, 'sawtooth', 0.25 * wgv);
    shakeCam(5, cx, cy);
  }
}
function spawnEliteWave() { spawnCreepWave(true); }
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

