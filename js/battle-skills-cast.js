/* ============================================================
 * 夺桃像素版 · 功能模块：施法结算与英雄技能实现
 * 文件：js/battle-skills-cast.js
 * 最后修改：v384（BUILD 384 / 1.9.384，2026-12-25）
 * 本版本改动：v384 二郎神三连斩 1/2/3 段视觉递进（起手定段/5 方向/冰红刀配色/拖影强度）；前摇、冷却、充能、伤害判定 0 改动；v357 动作链原样保留
 * 说明：前摇/施法入口、位移/天眼追魂、喷火、金角幻影、火球/后羿射日等弹道与路径走廊判定
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* 施法入口：先进入前摇（蓄力），前摇结束再由 tickCast 调 resolveSkill 出手 */
function castSkill(h, i, ax, ay) {
  const s = h.def.skills[i];
  if (!s || !canCast(h, i) || !h.alive || h.buffs.immT > 0) return false;
  if (h.castT > 0) return false;            // 正在前摇，不吃第二次输入
  if (huntBlocksSkillCast(h, i)) return false;  // 追魂期间仅放行二郎神另外两个技能
  if (h.dashT > 0) return false;            // 冲刺途中同样不吃输入
  /* 流沙跃击无合适目标：不进入前摇、不吃冷却、不打断流沙河 */
  if (h.def && h.def.id === 'liushadawang' && i === 0 && !liushaLeapTarget(h)) {
    if (h.isPlayer) toast('无合适的目标');
    return false;
  }
  h.face = (ax >= h.x) ? 1 : -1;
  const w = s.wind || 0;
  /* v384：二郎神三连斩起手就定下第 1/2/3 段与 5 方向（纯视觉，3 秒窗口连放递进） */
  let avis = null;
  if (h.def && h.def.id === 'yangjian' && s.type === 'triDash' && typeof yjDashVisualStart === 'function') avis = yjDashVisualStart(h, ax, ay);
  if (w > 0.02) {
    h.castT = w; h.castMax = w; h.castIdx = i; h.castA = ax; h.castB = ay;
    const dl = Math.hypot(ax - h.x, ay - h.y) || 1;
    h.castUx = (ax - h.x) / dl; h.castUy = (ay - h.y) / dl; h.castD = dl;
    h.castAbs = (aimModeOf(s) === 'point');   // 落点类锁的是世界坐标，前摇中走位不带走它
    startAct(h, 's' + i, w + 0.22, avis);     // v357：动作盖住整段前摇再收招，出手时接着播（以前长前摇会把动作播完、出手时又从第 0 帧重播）
    SFX.charge(h, i);
    if (h.isPlayer && typeof updateHUD === 'function') updateHUD();   // v357：蓄力指针 / 冷却指针当帧就位（不等 10Hz 的 HUD 刷新）
    return true;
  }
  startAct(h, 's' + i, undefined, avis);
  resolveSkill(h, i, ax, ay);
  if (h.isPlayer && typeof updateHUD === 'function') updateHUD();
  return true;
}
/* 每帧推进前摇；归零即出手（按到死/被控则打断） */
function tickCast(h, dt) {
  if (!(h.castT > 0)) return;
  if (!h.alive || h.buffs.stunT > 0 || h.buffs.immT > 0) { h.castT = 0; h.castIdx = -1; if (h.isPlayer && typeof updateHUD === 'function') updateHUD(); return; }
  h.castT -= dt;
  if (h.castT > 0) return;
  const i = h.castIdx;
  let ax = h.castA, ay = h.castB;
  if (h.castUx !== undefined) {          // 方向类：前摇中被走位带走 → 按原方向与距离重新落点
    if (!h.castAbs) { ax = h.x + h.castUx * h.castD; ay = h.y + h.castUy * h.castD; }
    h.castUx = undefined; h.castAbs = false;   // 落点类锁的是世界坐标，人走开也不挪落点
  }
  h.castT = 0; h.castIdx = -1;
  if (i >= 0 && h.alive) resolveSkill(h, i, ax, ay);
  if (h.isPlayer && typeof updateHUD === 'function') updateHUD();   // v357：出手当帧把「蓄力指针」换成「冷却指针」
}
/* 二郎神·三连斩（以及所有「冲过去」类位移）：以固定速度逐帧推进，不是瞬移
   q = { ux,uy,left,speed,dmg,col,radius,hit[] }；hit 保证一次冲刺里同一个敌人只吃一次 */
function startDash(h, ux, uy, dist, o) {
  o = o || {};
  const sp = o.speed || du(1000);
  h.dash = { ux: ux, uy: uy, left: Math.max(0, dist), speed: sp, fly: !!o.fly,
    dmg: o.dmg || 0, col: o.col || '#c9d6ff', radius: o.radius || du(52), hit: [], trail: 0,
    tg: o.tg || null, root: o.root || 0, boneChance: (o.boneFishChance != null ? o.boneFishChance : null), buffSrc: o.buffSrc || null,
    /* v356：嫦娥·奔月沿途魅惑（=眩晕）参数：charmStun 秒数 / charmIdx 技能下标（被魅惑者让该技能冷却 +charmAdd 秒）/ charmSrc 控制来源 */
    charmStun: o.charmStun || 0, charmIdx: (o.charmIdx != null ? o.charmIdx : -1), charmAdd: o.charmAdd || 0, charmSrc: o.charmSrc || null,
    /* v384：只给二郎神三连斩带的纯视觉段数（拖影强度），不进快照，不影响位移判定 */
    stage: o.stage || 0 };
  h.dashT = Math.max(0.06, dist / sp + 0.06);
  h.face = ux >= 0 ? 1 : -1;
  /* v356：记下「这一步开了冲刺」——极快的冲刺（一步就走完，比如 speed 拉到 21000）在 interpSavePrev 时 dash 还是空的，
     靠这个步号让 interpBlend 仍把它当合法位移插值，而不是当瞬移跳过（见 battle-state.js interpBlend） */
  h._nsStep = (typeof G !== 'undefined' && G) ? G._liN : undefined;
}
function tickDash(h, dt) {
  const q = h.dash;
  if (!q) { if (h.dashT > 0) h.dashT = 0; return; }
  h.dashT = Math.max(0, (h.dashT || 0) - dt);
  if (q.tg) {
    const tg = q.tg;
    if (!tg || tg.dead || (tg.isHero && !tg.alive) || (tg.hp !== undefined && tg.hp <= 0)) { q.tg = null; q.left = 0; }
    else {
      const tdx = tg.x - h.x, tdy = tg.y - h.y, tdd = Math.hypot(tdx, tdy) || 1;
      q.ux = tdx / tdd; q.uy = tdy / tdd; h.face = tdx >= 0 ? 1 : -1;
      const gap = Math.max(0, tdd - hitRadius(tg) - q.radius * 0.45);
      if (q.left > gap + 0.5) q.left = gap + 0.5;
    }
  }
  const step = Math.min(q.left, q.speed * dt);
  const sx = h.x, sy = h.y;
  const nx = clamp(h.x + q.ux * step, 30, WORLD - 30);
  const ny = clamp(h.y + q.uy * step, PY0 + 30, PY1 - 30);
  const mv = Math.hypot(nx - sx, ny - sy);
  h.x = nx; h.y = ny;
  h.moved = true;
  q.left -= step;
  if (q.dmg > 0 || q.charmStun > 0) {
    pathHit(h, sx, sy, nx, ny, q.radius, o => {
      if (q.hit.indexOf(o) >= 0) return;
      q.hit.push(o);
      if (q.dmg > 0) {
        hurt(h, o, q.dmg, q.boneChance != null ? { skill: true, boneFishChance: q.boneChance, fbAoe: true } : { skill: true, fbAoe: true });
        if (q.root && o.buffs && !controlImmune(o)) {
          o.buffs.rootT = Math.max(o.buffs.rootT || 0, q.root);
          o.buffs.rootSrc = q.buffSrc || { hero: 'liushadawang', idx: 0 };
          G.fx.push({ x: o.x, y: o.y - 52, txt: '定身 ' + q.root.toFixed(1) + 's', t: 0.9, col: '#ffe0a3' });
        }
      }
      /* v356：奔月沿途魅惑（沿用原瞬移版 pathHit 回调的同一套语义：路径上碰到就算「魅惑」→ 该技能冷却 +5 秒；
         对方有 buffs 且不免疫控制时再挂 0.48s 眩晕与来源；v394 原 0.8s -40%） */
      if (q.charmStun > 0) {
        if (q.charmIdx >= 0 && q.charmAdd) h.cds[q.charmIdx] += q.charmAdd;
        if (o.buffs && !controlImmune(o)) {
          o.buffs.stun = Math.max(o.buffs.stun || 0, q.charmStun); o.buffs.stunT = q.charmStun;
          o.buffs.stunSrc = q.charmSrc || skillBuffSrc(h, q.charmIdx);
        }
      }
      if (q.tg && o === q.tg) q.left = 0;
    });
  }
  q.trail += dt;
  if (q.trail > 0.03) {                        // 残影读感：速度越快拖尾越密
    q.trail = 0;
    if (q.stage) {                             // v384：二郎神三连斩 1/2/3 段拖影递进（次数/间隔不变，只加粗加长）
      const qst = q.stage | 0;
      G.fx.push({ x: sx, y: sy - 10, r: 13 + qst * 3, ring: true, t: 0.14 + qst * 0.02, col: q.col });
    } else {
      G.fx.push({ x: sx, y: sy - 10, r: 16, ring: true, t: 0.16, col: q.col });
    }
  }
  if (q.left <= 0.5 || mv < 0.4) { h.dash = null; h.dashT = 0; }
}
/* 二郎神·天眼追魂：本体直线追着目标英雄飞，贴身就结算 300% + 眩晕 0.9 秒（v394 原 1.5s -40%） */
function tickHunt(h, dt) {
  if (!(h.huntT > 0)) return;
  const q = h.hunt;
  h.huntT -= dt;
  if (!q) { h.huntT = 0; return; }
  const tg = q.tg;
  if (!tg || tg.dead || (tg.isHero && !tg.alive) || (tg.hp !== undefined && tg.hp <= 0)) {
    h.huntT = 0; h.hunt = null; return;
  }
  const dx = tg.x - h.x, dy = tg.y - h.y, dd = Math.hypot(dx, dy) || 1;
  h.face = dx >= 0 ? 1 : -1;
  h.moved = true;
  const step = q.speed * dt;
  const LAND_GAP = 20;                    // 落点：贴在目标身前 20px
  const gap = dd - LAND_GAP;              // 到落点的剩余距离
  /* v357：收尾不再一步瞬移贴到落点。旧版只要 dd <= step + 双方半径 就直接把 h.x/h.y 改写成「目标身前 20px」，
     碰撞半径大的时候一步能跳 ~30px（高刷/降速帧下像闪一下）。现在全程都以 q.speed 匀速逼近落点：
     距离落点不足一步时，这一步只走「到落点为止」的剩余距离（≤ step，约 5.2px），终点还会按世界边界夹住；
     到达落点的同一步结算伤害 + 眩晕 + 特效 + 音效（与改前一样是贴身即中），不回弹、不越过。 */
  if (gap <= step) {
    const mv = Math.max(0, gap);
    if (mv > 0) {
      h.x = clamp(h.x + dx / dd * mv, 30, WORLD - 30);
      h.y = clamp(h.y + dy / dd * mv, PY0 + 30, PY1 - 30);
    }
    h.huntT = 0; h.hunt = null;
    hurt(h, tg, q.dmg, { skill: true });
    if (tg.buffs && !controlImmune(tg)) {
      tg.buffs.stun = Math.max(tg.buffs.stun || 0, q.stun);
      tg.buffs.stunT = Math.max(tg.buffs.stunT || 0, q.stun);
      if (q.buffSrc) tg.buffs.stunSrc = q.buffSrc;
    }
    G.fx.push({ x: tg.x, y: tg.y, r: 78, ring: true, t: 0.42, col: q.col });
    if (!controlImmune(tg)) G.fx.push({ x: tg.x, y: tg.y - 56, txt: '眩晕 ' + q.stun.toFixed(1) + 's', t: 1.0, col: '#cfe0ff' });
    if (h.isPlayer) sweep(420, 130, 0.2, 'sawtooth', 0.06);
    return;
  }
  h.x = clamp(h.x + dx / dd * step, 30, WORLD - 30);
  h.y = clamp(h.y + dy / dd * step, PY0 + 30, PY1 - 30);
  h.huntTrail = (h.huntTrail || 0) + dt;
  if (h.huntTrail > 0.045) {
    h.huntTrail = 0;
    G.fx.push({ x: h.x + rnd(-6, 6), y: h.y - 16 + rnd(-6, 6), r: 20, ring: true, t: 0.2, col: q.col });
  }
}
/* 喷火：喷出「一口」火焰——损伤走廊（长 len / 宽 wid）结算一次 + 火舌特效，这一口喷完就消失 */
function breathOnce(b) {
  const h = b.owner;
  if (!h) { b.left = 0; return; }
  const ox = h.x + b.ux * 14, oy = h.y - 12 + b.uy * 12;   // 火从嘴边出来
  foesOf(h).forEach(o => {
    const dx = o.x - h.x, dy = o.y - h.y;
    const proj = dx * b.ux + dy * b.uy;
    const rr = hitRadius(o);                // 目标碰撞体半径：模型边缘碰到火焰尽头也算命中
    if (proj < -14 - rr || proj - rr > b.len) return;
    if (Math.abs(dx * b.uy - dy * b.ux) > b.wid / 2 + rr) return;
    hurt(h, o, b.dmg, { skill: true, sanmeiChance: 0.5, fbAoe: true });
  });
  G.fx.push({ x: ox, y: oy, breath: 1, x0: ox, y0: oy, ux: b.ux, uy: b.uy,
    len: b.len, wid: b.wid, t: 0.22, col: b.col, seed: Math.random() * 6.2832 });
  if (h.isPlayer) sweep(320, 110, 0.15, 'sawtooth', 0.05);
  b.left--; b.t = b.iv;
}
/* 金角·幻影：在英雄当前位置留一道虚影，锁定最近的敌人扑过去 */
function shadeOnce(sh) {
  const h = sh.owner;
  if (!h) { sh.left = 0; return; }
  let best = null, bd = 1e9;
  foesOf(h).forEach(o => { if (o.isHero && typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, h)) return; const d = D2(h, o) - hitRadius(o); if (d < bd) { bd = d; best = o; } });
  const ang = best ? Math.atan2(best.y - h.y, best.x - h.x) : (h.face > 0 ? 0 : Math.PI);
  const sp = sh.speed || du(620);
  G.projs.push({
    x: h.x, y: h.y - 10, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
    r: 28, dmg: sh.dmg, owner: h, team: h.team,
    life: (sh.maxD || du(250)) / sp + 0.35, color: '#ffcf6b',
    pierce: true, hit: [],
    maxD: sh.maxD || du(250), trav: 0, shade: 1, skill: 1, hid: sh.hid, hskin: h.skin || 'default'
  });
  G.fx.push({ x: h.x, y: h.y - 12, r: 18, boom: 1, t: 0.16, col: '#ffcf6b' });
  if (h.isPlayer) sweep(240, 60, 0.12, 'triangle', 0.04);
  sh.left--; sh.t = sh.iv || 0.6;
}
function resolveSkill(h, i, ax, ay) {
  const s = h.def.skills[i];
  if (!s) return;
  /* v384：副机回放时也在本机推进三连斩段数/5 方向（只写纯视觉字段，不随快照传） */
  let dvis = null;
  if (G.visCast && h.def && h.def.id === 'yangjian' && s.type === 'triDash' && typeof yjDashVisualStart === 'function') dvis = yjDashVisualStart(h, ax, ay);
  /* 副机回放（G.visCast）：不校验冷却与存活、不吃冷却，只把表现放出来 */
  if (!G.visCast && (!canCast(h, i) || !h.alive || h.buffs.immT > 0)) return;
  if (!G.visCast) interruptHuntBySkill(h, i);
  if (!G.visCast) spendSkill(h, i);
  netVcast(h, i, ax, ay, 'sk');          // 主机：把「谁放了什么」发给从机一起看
  if (!G.visCast) fabaoOnCast(h);        // v257 芭蕉扇：实际出手后叠加施法增益
  h.face = (ax >= h.x) ? 1 : -1;
  // 出手冲击：法阵炸开 + 镜头轻震
  G.fx.push({ x: h.x, y: h.y, r: 30 + (s.radius || du(40)) * 0.35, boom: 1, t: 0.30, col: s.color || h.color });
  h.castPop = 0.26;                        // 出手瞬间的身形弹一下
  if (!(h.actKey === 's' + i && h.actT > 0)) startAct(h, 's' + i, undefined, dvis);   // 技能动作帧（前摇已开播就接着播）
  shakeCam(skillShake(s), h.x, h.y);
  // 后羿射日：放出神鸟（直线飞行 1500 距离，沿途穿透）
  if (h.def.id === 'ouyi' && i === 2) { fireOuyiBird(h, ax, ay); return; }
  h.face = (ax >= h.x) ? 1 : -1;
  let dx = ax - h.x, dy = ay - h.y, d = Math.hypot(dx, dy) || 1;
  let ux = dx / d, uy = dy / d;
  // 落点类按技能自身的施法距离截断；方向类只认方向，不再被普攻射程带偏
  if (aimModeOf(s) === 'point') {
    const mr = aimRangeOf(s, h);   // v357：小白龙·龙突终式读 strongRange（141.875px），普通式仍读 range（104.375px）
    if (d > mr) { ax = h.x + ux * mr; ay = h.y + uy * mr; d = mr; }
  }
  const lv = skillLv(h, i);
  /* 旧的「效果量随等级成长」已删除：护盾/增益/控制/范围一律用技能原始数值 */
  const em = 1;
  /* 技能等级加成：只作用于本技能，独立乘区
     最终掉血 = 基础攻击 × 技能伤害(ratio) × 技能等级加成 × 攻击加成 × 最终伤害加成 */
  const lvMul = skillLvMulFor(s, lv);   // 以参数表技能加点为准；lvPower:false 的技能伤害固定
  const power = h.atk * heroAttackMul(h) * lvMul * heroSkillDmgMul(h, i) * fDmg(h);
  SFX.cast(h, i);
  const bk = (s.type === 'aoe' || s.type === 'zone') && (s.radius || 0) >= 90;

  /* ---------- 流沙大王 · 流沙跃击（TbSkill 2261） ---------- */
  if (s.type === 'liushaLeap') {
    const tg = liushaLeapTarget(h);
    if (!tg) {
      h.cds[i] = 0;
      G.fx.push({ x: h.x, y: h.y - 44, txt: '无合适的目标', t: 0.9, col: '#ffb0b0' });
      if (h.isPlayer) toast('无合适的目标');
      return;
    }
    const tl = liushaTalent(h);
    const dmg = power * s.ratio * (tl >= 2 ? 1.5 : 1);
    const dx = tg.x - h.x, dy = tg.y - h.y, dd = Math.hypot(dx, dy) || 1;
    h.face = dx >= 0 ? 1 : -1;
    startDash(h, dx / dd, dy / dd, dd, { speed: s.speed || du(1000), dmg: dmg, col: s.color, radius: s.radius || du(45),
      tg: tg, root: s.stun || 1.5, boneFishChance: 1, buffSrc: skillBuffSrc(h, 0) });
    G.fx.push({ x: h.x, y: h.y, r: 24, boom: 1, t: 0.2, col: s.color });
    return;
  }
  /* ---------- 流沙大王 · 怨骨念珠（TbSkill 2263） ---------- */
  if (s.type === 'liushaPearl') {
    const tl = liushaTalent(h);
    const cnt = 3 + ((tl >= 4 || lv >= 4) ? 1 : 0);
    const dmg = power * s.ratio * (tl >= 3 ? 1.2 : 1);
    const dotDmg = power * 0.25;
    const rad = du(75), spd = 2.5, base = (G.t || 0) * 0.8;
    G.liushaPearls = G.liushaPearls || [];
    for (let k = 0; k < cnt; k++) {
      const ang = base + k * 6.2831853 / cnt;
      G.liushaPearls.push({
        owner: h, idx: k, ang: ang, rad: rad, spd: spd, life: s.dur || 5, maxLife: s.dur || 5, delay: 0.2,
        r: s.radius || du(33), dmg: dmg, dotTalent: tl >= 3, dotDmg: dotDmg, dotR: du(33), dotT: 0,
        hit: [], spent: false, stuck: false, boneChance: 0.2, col: s.color || '#e8c26b',
        x: h.x + Math.cos(ang) * rad, y: h.y - 8 + Math.sin(ang) * rad * 0.72
      });
    }
    G.fx.push({ x: h.x, y: h.y, r: 34, ring: 1, t: 0.3, col: s.color || '#e8c26b' });
    G.fx.push({ x: h.x, y: h.y - 44, txt: '怨骨念珠', t: 0.8, col: s.color || '#e8c26b' });
    return;
  }
  /* ---------- 流沙大王 · 流沙河（TbSkill 2256 / 2257~2259） ---------- */
  if (s.type === 'liushaRiver') {
    if (h.lsRiver) liushaRiverExit(h);
    const r0 = du(s.r0 || 200), r1 = du(s.r1 || 317);
    const z = {
      x: h.x, y: h.y, r: r0, r0: r0, r1: r1, tickDmg: power * (s.ratio || 0.32), owner: h,
      life: s.dur || 4, maxLife: s.dur || 4, color: s.color || '#d9a441',
      tick: 0, iv: s.tick || 0.5, liusha: 1, buffSrc: skillBuffSrc(h, 2), healT: 0.5
    };
    G.zones.push(z);
    h.lsRiver = z; h.lsRiverIn = liushaInRiver(h);
    G.fx.push({ x: h.x, y: h.y, r: r0 * 0.45, boom: 1, t: 0.32, col: z.color });
    G.fx.push({ x: h.x, y: h.y - 48, txt: '流沙河', t: 0.9, col: z.color });
    return;
  }

  /* ---------- 白象王 · 三主动（原版 TbSkill 2537 / 2536 / 2502~2505） ---------- */
  if (s.type === 'bxNose') {
    baixiangFireNose(h, ax, ay, s, power, !!G.visCast);
    return;
  }
  if (s.type === 'bxRoar') {
    baixiangRoar(h, s, !!G.visCast);
    return;
  }
  if (s.type === 'bxSpear') {
    if (G.visCast) return;               // 副机：真实状态由快照 bxSpear 字段同步并绘制
    if (h.bxSpear) { bxSpearRetrieve(h); return; }
    bxSpearCast(h, ax, ay, s, power);
    return;
  }

  /* ---------- 小白龙 · 三主动（原版 TbSkill 2274/2276/2278 与终式 2275/2277） ---------- */
  if (s.type === 'xblDash') { xblCastDash(h, ax, ay, s, power, !!G.visCast); return; }
  if (s.type === 'xblDance') { xblCastDance(h, s, power, !!G.visCast); return; }
  if (s.type === 'xblWei') { xblCastWei(h, s, !!G.visCast); return; }

  if (s.type === 'proj') {
    fireProj(h, ux, uy, power * s.ratio, { speed: s.speed || du(760), pierce: s.pierce, color: s.color, slow: s.slow, skill: true });
  } else if (s.type === 'multi') {
    for (let k = 0; k < s.count; k++) {
      const a = Math.atan2(uy, ux) + (k - (s.count - 1) / 2) * 0.10;
      fireProj(h, Math.cos(a), Math.sin(a), power * s.ratio, { speed: s.speed || du(760), color: s.color, skill: true });
    }
  } else if (s.type === 'homing') {
    // 追踪箭 / 恶羊吞虎：追踪弹，命中后自动改追下一个目标（最多 hits 次；后羿追踪箭每段弹射距离 100）
    let tgh = null;
    if (s.heroLock) {
      /* 羊力大仙·恶羊吞虎：只打「最近的敌方英雄」，范围内没有就直接提示，并把冷却退回去 */
      const rr = s.range || du(700);
      let bd3 = rr;
      G.heroes.forEach(o => {
        if (o === h || o.team === h.team || !o.alive || o.dead) return;
        if (typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, h)) return;   // v422：隐身目标不可锁定
        const q = D2(h, o) - hitRadius(o);
        if (q < bd3) { bd3 = q; tgh = o; }
      });
      if (!tgh) {
        h.cds[i] = 0;
        G.fx.push({ x: h.x, y: h.y - 44, txt: '无合适的目标', t: 0.9, col: '#ffb0b0' });
        if (h.isPlayer) toast('无合适的目标');
        return;
      }
      h.face = tgh.x >= h.x ? 1 : -1;
      ux = (tgh.x - h.x) / (D2(h, tgh) || 1); uy = (tgh.y - h.y) / (D2(h, tgh) || 1);
    }
    G.projs.push({ x: h.x, y: h.y - 14, vx: ux * (s.speed || du(760)), vy: uy * (s.speed || du(760)),
      r: s.sheep ? 16 : 9, dmg: power * s.ratio, owner: h, team: h.team, life: 3.2, color: s.color,
      pierce: true, hit: [], homing: true, hits: s.hits || 1, bounceR: s.bounce ? du(s.bounce) : 0, last: null, done: 0, tg: tgh,
      sheep: s.sheep ? 1 : 0, boom: s.sheep ? 1 : 0, skill: 1, ang: Math.atan2(uy, ux) });
    if (s.sheep) {
      G.fx.push({ x: h.x, y: h.y - 40, txt: '恶羊吞虎', t: 0.8, col: s.color });
      if (h.isPlayer) sweep(320, 100, 0.14, 'triangle', 0.05);
    }
  } else if (s.type === 'ring') {
    // 羊力大仙·发球：丢出一个能量圆环飞到落点，停 wait 秒后只炸一次
    if (!G.casts) G.casts = [];
    const rsp = s.speed || du(900), rtt = Math.max(0.08, d / rsp);
    G.casts.push({ kind: 'ring', owner: h, sx: h.x, sy: h.y - 10, ex: ax, ey: ay, total: rtt, t: rtt,
      data: { r: s.radius || du(100), dmg: power * s.ratio, wait: s.wait !== undefined ? s.wait : 1, stun: s.stun || 0, color: s.color } });
  } else if (s.type === 'fireball') {
    // 羊力大仙·火球：朝方向推出一个大火球，贴着它的单位每 iv 秒吃一次伤害，飞完时间后爆炸
    if (!G.balls) G.balls = [];
    const fsp = s.speed || du(200);
    G.balls.push({ x: h.x + ux * 18, y: h.y - 10 + uy * 18, vx: ux * fsp, vy: uy * fsp,
      r: s.radius || du(16), boomR: s.boomR || du(75), owner: h, team: h.team, dmg: power * s.ratio,
      life: s.flyT || 1.2, iv: s.iv || 0.2, acc: 0, col: s.color || '#ff8a3d', ang: Math.atan2(uy, ux),
      tr: [], trT: 0, spT: 0 });   // tr：火球掠过地面留下的余火（纯表现）
    G.fx.push({ x: h.x + ux * 18, y: h.y - 10 + uy * 18, r: 26, boom: 1, t: 0.16, col: s.color });
    if (h.isPlayer) sweep(300, 90, 0.14, 'sawtooth', 0.05);
  } else if (s.type === 'shade') {
    // 金角·幻影：不位移 —— 3 秒内加速 30%，每 0.6 秒在脚下留一道虚影追击最近的敌人（共 5 道）
    h.buffs.spdUp = Math.max(h.buffs.spdUp || 0, (s.spdUp || 0.3) * em);
    h.buffs.spdT = s.dur || 3;
    setBuffSrc(h, 'spd', skillBuffSrc(h, i));
    if (!G.shades) G.shades = [];
    G.shades.push({ owner: h, left: s.count || 5, t: 0, iv: s.iv || 0.6,
      dmg: power * s.ratio, maxD: s.travel || du(250), speed: s.speed || du(620), hid: h.def.id });
    G.fx.push({ x: h.x, y: h.y - 34, txt: '幻影', t: 0.9, col: s.color });
    if (h.isPlayer) sweep(300, 90, 0.16, 'triangle', 0.04);
  } else if (s.type === 'sword') {
    // 金角·七星剑：朝指定方向掷出一把飞剑，贯穿路径上的敌人
    const ssp = s.speed || du(1050);
    G.projs.push({ x: h.x, y: h.y - 14, vx: ux * ssp, vy: uy * ssp, r: (s.width || du(70)) / 2,
      dmg: power * s.ratio, owner: h, team: h.team,
      life: (s.flyLen || s.length || du(520)) / ssp + 0.02, color: s.color || '#ffb84d',
      pierce: true, hit: [], sword: 1, skill: 1, creepMul: 0.4 });
    if (h.isPlayer) sweep(420, 130, 0.16, 'sawtooth', 0.05);
  } else if (s.type === 'line') {
    // 月光：直线范围伤害。技能表里的 length / width 已按「1 像素 = 1.6 距离」换算成世界像素（rescaleDistances）
    // 500 距离 = 250 世界像素，100 距离 = 50 世界像素
    const len = s.length || du(420), wid = s.width || du(50);
    foesOf(h).forEach(o => {
      const ox = o.x - h.x, oy = o.y - h.y;
      const proj = ox * ux + oy * uy;
      const rr = hitRadius(o);              // 目标碰撞体半径：模型边缘碰到光带尽头也算命中，避免实际命中比射程圈短一圈
      if (proj < -30 - rr || proj - rr > len) return;
      const perp = Math.abs(ox * uy - oy * ux);
      if (perp > wid / 2 + rr) return;
      let d = power * s.ratio;
      // 距离增伤（独立机制）：越远越痛，最远端 +rampUp（嫦娥月光 +50%）
      if (s.rampUp) d *= 1 + s.rampUp * Math.min(1, Math.max(0, proj / len));
      hurt(h, o, d, { skill: true, fbAoe: true });
    });
    // v226：嫦娥1月光改用解包素材（月牙冲击波/流光/扩散环），纯表现，伤害与判定不变
    G.fx.push({ x0: h.x, y0: h.y - 10, x: h.x + ux * len * 0.5, y: h.y - 10 + uy * len * 0.5,
      x2: h.x + ux * len, y2: h.y - 10 + uy * len,
      line: true, t: 0.42, dur: 0.42, col: s.color, wide: wid, cb: 'change1' });
  } else if (s.type === 'aoe') {
    let aoeRadius = s.radius;
    if (h.buffs.bigT > 0) aoeRadius *= s.bigRadiusMul || h.buffs.skillRangeMul || 1;
    if (s.bomb) {
      /* 红孩儿·真火灵弹（v299 对齐原版）：子弹预制体生成后固定 0.5 秒触发爆炸层，不存在“落地后的额外引信”。
         原版子弹：最大施法距离 8 单位=192 距离；TbTrack 71 移动速度 22 单位/秒=528 距离/秒。
         远处落点飞 192/528≈0.364 秒后原地燃烧约 0.136 秒，到施放后 0.5 秒整爆炸；近处落点提前飞到并原地燃烧到 0.5 秒。 */
      if (!G.casts) G.casts = [];
      const bDur = s.bombDur != null ? s.bombDur : 0.5;
      const flyT = Math.min(bDur, Math.max(0.06, d / du(s.bombSpeed || 528)));
      G.casts.push({ kind: 'bomb', owner: h, sx: h.x, sy: h.y - 10, ex: ax, ey: ay,
        dur: bDur, t: bDur, flyT: flyT, seed: Math.random(),
        data: { r: aoeRadius, dmg: power * s.ratio, color: s.color || '#ff4d1a', s: s,
          src: skillBuffSrc(h, i), arc: s.arc != null ? s.arc : 46 } });
      if (h.isPlayer) sweep(300, 90, 0.14, 'sawtooth', 0.05);
    } else {
      aoeAt(h, s.self ? h.x : ax, s.self ? h.y : ay, aoeRadius, power * s.ratio, s, skillBuffSrc(h, i));
    }
  } else if (s.type === 'zone') {
    G.zones.push({ x: s.self ? h.x : ax, y: s.self ? h.y : ay, r: s.radius, dps: power * s.ratio,
      owner: h, life: s.dur, color: s.color, tick: 0, iv: s.tick || 0.5, slow: s.slow,
      buffSrc: skillBuffSrc(h, i) });
  } else if (s.type === 'snake') {
    // 小青·毒液：抛出一条毒蛇飞向落点，蛇落地炸开成一滩毒水
    if (!G.casts) G.casts = [];
    const ssp = s.speed || du(780), tt = Math.max(0.08, d / ssp);
    G.casts.push({ kind: 'snake', owner: h, sx: h.x, sy: h.y - 10, ex: ax, ey: ay, total: tt, t: tt,
      data: { r: s.radius, dps: power * s.ratio, life: s.dur, iv: s.tick || 0.5, color: s.color, slow: s.slow,
        buffSrc: skillBuffSrc(h, i) } });
  } else if (s.type === 'blade') {
    // 小青·青蛇剑舞 / 千蛇刀阵：在落点召出圆形刀阵，凝聚一下再结算（waves 次）
    if (!G.casts) G.casts = [];
    /* 次数：基础 waves；带 waveLv 的技能每级 +waveLv 次（小青大招：2/3/4/5/6 次） */
    const wv = Math.max(1, (s.waves || 1) + (s.waveLv ? skillLv(h, i) * s.waveLv : 0));
    const spn = s.span || 0.34, dly = (s.head || 0) + (s.delay !== undefined ? s.delay : 0.2);
    /* 起手：英雄头顶先悬一把剑（和刀阵里召唤的剑同款），到时它自己淡出，刀阵才开始落 */
    if (s.head) {
      if (!G.qHead) G.qHead = [];
      G.qHead.push({ x: h.x, y: h.y, owner: h, t: s.head, total: s.head,
        col: s.color || h.color, len: s.headLen || 78 });
      /* 悬剑期间定身 + 无敌：immT 同时挡住 moveHero 与 hurt（金圈提示），期间放不出别的技能 */
      if (h.buffs) {
        h.buffs.immT = Math.max(h.buffs.immT || 0, s.head);
        setBuffSrc(h, 'imm', skillBuffSrc(h, i));
      }
      h.castT = 0; h.castIdx = -1;
    }
    for (let k = 0; k < wv; k++) {
      const wt = dly + k * spn;
      G.casts.push({ kind: 'blade', owner: h, ex: s.self ? h.x : ax, ey: s.self ? h.y : ay, total: wt, t: wt, wave: k,
        data: { r: s.radius || du(120), dmg: power * s.ratio, color: s.color, s } });
    }
  } else if (s.type === 'breath') {
    // 红孩儿·喷火：以角色为中心朝前方喷火，长 length / 宽 width，连喷 bursts 次，喷完即散
    const n = s.bursts || 8, iv2 = (s.dur || 2) / n;
    if (!G.breaths) G.breaths = [];
    const br = { owner: h, ux, uy, left: n, t: 0, iv: iv2,
      len: s.length || du(300), wid: s.width || du(75), col: s.color || '#ff5a2a',
      dmg: power * s.ratio * iv2 };         // 每段的伤害 = ratio × 间隔（保持 140%）
    G.breaths.push(br);
    breathOnce(br);                         // 第一口立刻喷出
  } else if (s.type === 'dash') {
    const sx = h.x, sy = h.y;
    const nx = clamp(h.x + ux * s.dist, 30, WORLD - 30), ny = clamp(h.y + uy * s.dist, PY0 + 30, PY1 - 30);
    fxLine(sx, sy, nx, ny, s.color, 0.25);
    h.x = nx; h.y = ny;
    // 冲撞按「路径走廊」判定，避免冲过头刚好错过目标
    pathHit(h, sx, sy, nx, ny, s.radius || du(64), o => {
      hurt(h, o, power * s.ratio, { skill: true, fbAoe: true });
      if (s.knock) knock(o, h, s.knock);
      if (s.stun && o.buffs && !controlImmune(o)) {
        o.buffs.stun = s.stun; o.buffs.stunT = s.stun;
        o.buffs.stunSrc = skillBuffSrc(h, i);
      }
    });
  } else if (s.type === 'combo') {
    // 二郎神三连突：连续三段突进，每段各自结算
    const steps = s.steps || 3, seg = s.dist || du(110);
    for (let k = 0; k < steps; k++) {
      const sx = h.x, sy = h.y;
      h.x = clamp(h.x + ux * seg, 30, WORLD - 30);
      h.y = clamp(h.y + uy * seg, PY0 + 30, PY1 - 30);
      fxLine(sx, sy, h.x, h.y, s.color, 0.18);
      pathHit(h, sx, sy, h.x, h.y, s.radius || du(56), o => hurt(h, o, power * s.ratio, { skill: true, fbAoe: true }));
    }
  } else if (s.type === 'charm') {
    // 嫦娥奔月：冲到指定坐标（超过 dist 就截断），并魅惑路上碰到的目标；每魅惑一个单位冷却 +5 秒
    /* v356：旧实现是一步瞬移（175px 一帧跨过去）——位移距离超过 LOOP_SNAP(140)，渲染插值会把它当「瞬移」直接跳过，
       画面上就是英雄原地一闪出现在终点。现在改走 startDash 固定步推进（du(1000)/秒，与三连斩同速 ≈0.28 秒走完），
       逐逻辑步推进 + 渲染插值全程平滑；总距离 / 眩晕时长 / 冷却惩罚与旧版完全一致，命中判定改为逐步走廊（与整段走廊等价）。 */
    const cx0 = h.x, cy0 = h.y;
    const dd = Math.min(d, s.dist || du(280));
    fxLine(cx0, cy0, cx0 + ux * dd, cy0 + uy * dd, s.color, 0.3);
    /* v295 联机：900ms 内主机不拿从机旧坐标回拉（覆盖 MQTT 中转一个来回的延迟） */
    h.netMoveGraceUntil = Date.now() + 900;
    startDash(h, ux, uy, dd, { speed: s.speed || du(1000), dmg: 0, col: s.color, radius: s.radius || du(80),
      charmStun: (s.stun || 0.48) * em, charmIdx: i, charmAdd: 5, charmSrc: skillBuffSrc(h, i) });
  } else if (s.type === 'moonult') {
    // 嫦娥大招：护盾 + 3 秒内 10 道月光随机打周围敌人；护盾持续时间按技能介绍的 3 秒窗口
    h.buffs.shield += h.maxHp * 0.5 * em; h.buffs.shieldT = (s.shieldDur != null ? s.shieldDur : (s.dur || 3));
    h.buffs.defUp = Math.max(h.buffs.defUp, 0.1 * em); h.buffs.defT = 3;
    setBuffSrc(h, 'shield', skillBuffSrc(h, i)); setBuffSrc(h, 'def', skillBuffSrc(h, i));
    G.waves = G.waves || [];
    for (let k = 0; k < (s.ticks || 10); k++) {
      G.waves.push({ t: k * ((s.dur || 3) / (s.ticks || 10)), owner: h, ratio: s.ratio * lvMul * heroSkillDmgMul(h, i) * fDmg(h), r: du(430), color: s.color, txt: '月光' });
    }
    G.fx.push({ x: h.x, y: h.y - 38, txt: '月光祝福', t: 1.0, col: s.color });
  } else if (s.type === 'atkspd') {
    h.buffs.atkUp = Math.max(h.buffs.atkUp, (s.atkUp || 0.2) * em); h.buffs.atkT = s.dur;
    h.buffs.atkSpdMul = (s.atkSpd || 0.75) * em; h.buffs.atkSpdT = s.dur;
    setBuffSrc(h, 'atk', skillBuffSrc(h, i)); setBuffSrc(h, 'atkSpd', skillBuffSrc(h, i));
    G.fx.push({ x: h.x, y: h.y - 38, txt: '攻速 +' + Math.round((s.atkSpd || 0.75) * em * 100) + '%', t: 0.9, col: s.color });
  } else if (s.type === 'lifesteal') {
    h.buffs.ls = (s.ls || 0.3) * em; h.buffs.lsT = s.dur || 4;
    setBuffSrc(h, 'ls', skillBuffSrc(h, i));
    G.fx.push({ x: h.x, y: h.y - 38, txt: '吸血 ' + Math.round((s.ls || 0.3) * em * 100) + '%', t: 0.9, col: s.color });
  } else if (s.type === 'atkFast') {
    /* 巨灵神·巨灵狂击：攻速 ×4，持续 6 次普攻，技能每级 +1 次（1~4 级为 7/8/9/10 次，打完自动结束） */
    h.asMul = s.atkSpd || 3;
    h.asShots = Math.round(s.shots || 6) + (s.shotsLv ? lv * s.shotsLv : 0);
    G.fx.push({ x: h.x, y: h.y - 46, txt: '攻速 ×4', t: 0.9, col: s.color });
    G.fx.push({ x: h.x, y: h.y - 20, r: 40, ring: true, t: 0.3, col: s.color });
  } else if (s.type === 'big') {
    h.buffs.atkUp = Math.max(h.buffs.atkUp, (s.atkUp || 0.25) * em); h.buffs.atkT = s.dur;
    h.buffs.defUp = Math.max(h.buffs.defUp, (s.defUp || 0.25) * em); h.buffs.defT = s.dur;
    h.buffs.shield += h.maxHp * (s.shield || 0.25) * em; h.buffs.shieldT = s.dur;   // 护盾与法天象地同为介绍中的 8 秒
    h.buffs.size = 1.55; h.buffs.bigT = s.dur; h.buffs.rangeMul = s.rangeMul || 2;
    h.buffs.skillRangeMul = s.skillRangeMul || 1;
    setBuffSrc(h, 'atk', skillBuffSrc(h, i)); setBuffSrc(h, 'def', skillBuffSrc(h, i));
    setBuffSrc(h, 'shield', skillBuffSrc(h, i)); setBuffSrc(h, 'big', skillBuffSrc(h, i));
    h.buffs.bigVisT = s.visDur || 1; h.buffs.bigScale = s.visScale || 3;
    h.buffs.bigVisDur = s.visDur || 1;                                    // 供渲染做渐变
    h.cds[1] = 0;                        // 变身刷新双锤互击
    G.fx.push({ x: h.x, y: h.y - 46, txt: '法天象地', t: 1.1, col: s.color });
  } else if (s.type === 'stealth') {
    h.buffs.spdUp = Math.max(h.buffs.spdUp, (s.spdUp || 0.35) * em); h.buffs.spdT = s.dur || 3;
    setBuffSrc(h, 'spd', skillBuffSrc(h, i));
    h.hp = Math.min(h.maxHp, h.hp + h.maxHp * (s.heal || 0) * em);
    G.fx.push({ x: h.x, y: h.y - 38, txt: '蛰伏', t: 0.9, col: s.color });
    G.fx.push({ x: h.x, y: h.y - 20, r: 34, ring: true, t: 0.35, col: s.color });
  } else if (s.type === 'triDash') {
    // 二郎神·三连斩：以 1000 距离/秒 冲到手指位置，沿途敌人各吃一次 150%（可蓄 3 次，每 6 秒回一层）
    const dd2 = Math.min(d, s.dist || du(330));
    const sx0 = h.x, sy0 = h.y;
    /* v384：起手刀光/拖影按 1/2/3 段递进，冰/红刀沿用 h.wep 配色；位移/伤害/速度/半径不变 */
    const stage = h.yjDashStage || 1;
    const bcol = (h.wep ? '#9fe4ff' : '#ff7a2a');
    fxLine(sx0, sy0, sx0 + ux * dd2, sy0 + uy * dd2, bcol, 0.26 + (stage - 1) * 0.04);
    if (typeof fxArc === 'function') fxArc(sx0, sy0 - 8, bcol, h.face, 0.18 + (stage - 1) * 0.03, 26 + stage * 7, 2, 1, Math.atan2(uy, ux));
    startDash(h, ux, uy, dd2, { speed: s.speed || du(1000), dmg: power * s.ratio, col: bcol, radius: s.radius || du(52), stage: stage });
    if (h.isPlayer) sweep(360, 120, 0.14, 'sawtooth', 0.05);
  } else if (s.type === 'weapon') {
    // 二郎神·换兵器：冰刀 ⇄ 红刀；切换后直接获得对应一次性状态，首次普攻立即消耗
    h.wep = h.wep ? 0 : 1;
    if (h.wep) {
      h.buffs.yjIceT = 3; h.buffs.yjRedT = 0; h.buffs.yjPower = 0;
    } else {
      h.buffs.yjRedT = 3; h.buffs.yjIceT = 0; h.buffs.yjPower = 1;
    }
    G.fx.push({ x: h.x, y: h.y - 40, txt: h.wep ? '冰霜之力' : '神力', t: 0.7, col: h.wep ? '#9fe4ff' : '#ff7a3d' });
    G.fx.push({ x: h.x, y: h.y - 18, txt: h.wep ? '首次普攻冻结' : '首次普攻 2 倍伤害', t: 0.9, col: h.wep ? '#d8f6ff' : '#ffd08a' });
    G.fx.push({ x: h.x, y: h.y - 16, r: 26, ring: true, t: 0.28, col: h.wep ? '#9fe4ff' : '#ff6a2a' });
    if (h.isPlayer) SFX.pick();
  } else if (s.type === 'hunt') {
    // 二郎神·天眼追魂：锁住选中的敌方英雄（ax,ay 是它当时的坐标），本体以 500 距离/秒追过去
    let tg = null, bd2 = du(240);
    G.heroes.forEach(o => {
      if (o === h || o.team === h.team || !o.alive) return;
      if (typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, h)) return;   // v422：隐身目标不可被追魂锁定
      const q = Math.hypot(o.x - ax, o.y - ay) - hitRadius(o);
      if (q < bd2) { bd2 = q; tg = o; }
    });
    if (!tg) tg = nearestEnemyHero(h);
    if (!tg) {
      h.cds[i] = 0;                        // 没锁到人就把冷却退回，不白吃 20 秒
      G.fx.push({ x: h.x, y: h.y - 44, txt: '无目标', t: 0.8, col: '#ffb0b0' });
      return;
    }
    h.hunt = { tg: tg, speed: s.speed || du(500), dmg: power * s.ratio, stun: (s.stun || 0.9) * em, col: s.color,
      fly: s.fly !== false, buffSrc: skillBuffSrc(h, i) };
    h.huntT = 9;                          // 追击不设短时限制：一路飞到人身上才停（9s 足够横穿全图）
    h.face = tg.x >= h.x ? 1 : -1;
    G.fx.push({ x: tg.x, y: tg.y - 74, txt: '追魂', t: 0.8, col: s.color });
    if (h.isPlayer) sweep(300, 90, 0.14, 'triangle', 0.05);
  } else if (s.type === 'heal') {
    const v = h.maxHp * s.ratio * em;
    h.hp = Math.min(h.maxHp, h.hp + v);
    if (s.shield) {
      h.buffs.shield += h.maxHp * s.shield * em; h.buffs.shieldT = 6;
      setBuffSrc(h, 'shield', skillBuffSrc(h, i));
    }
    G.fx.push({ x: h.x, y: h.y - 34, txt: '+' + Math.round(v), t: 0.9, col: '#8ddf8d' });
  } else if (s.type === 'buff') {
    if (s.atkUp) { h.buffs.atkUp = s.atkUp * em; h.buffs.atkT = s.dur; setBuffSrc(h, 'atk', skillBuffSrc(h, i)); }
    if (s.spdUp) { h.buffs.spdUp = s.spdUp * em; h.buffs.spdT = s.dur; setBuffSrc(h, 'spd', skillBuffSrc(h, i)); }
    if (s.defUp) { h.buffs.defUp = s.defUp * em; h.buffs.defT = s.dur; setBuffSrc(h, 'def', skillBuffSrc(h, i)); }
    if (s.heal) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * s.heal * em);
    G.fx.push({ x: h.x, y: h.y - 38, txt: s.name, t: 0.9, col: s.color });
  } else if (s.type === 'pull') {
    foesOf(h).forEach(o => {
      if (D2(o, h) < s.radius + hitRadius(o)) {
        const a = Math.atan2(h.y - o.y, h.x - o.x);
        if (!o.isCreep) { o.x += Math.cos(a) * 90; o.y += Math.sin(a) * 90; }   // v391：固定野怪只吃伤害、不被拉拽位移
        hurt(h, o, power * s.ratio, { skill: true, fbAoe: true });
      }
    });
    G.fx.push({ x: h.x, y: h.y, r: s.radius, ring: true, t: 0.4, col: s.color });
  } else if (s.type === 'summon') {
    for (let k = 0; k < s.count; k++) {
      G.pets.push({ x: h.x + rnd(-20, 20), y: h.y + rnd(-20, 20), r: 11, hp: 180, maxHp: 180,
        atk: Math.round(h.atk * 0.5), atkTimer: 0, atkCd: 1.0, range: du(130), speed: du(205),
        owner: h, life: 24, dead: false, color: s.color,
        name: h.def.id === 'yangjian' ? '哮天犬' : '小羊', buffs: {} });
    }
  }
  if (bk) breakCloud(ax, ay, s.radius * 1.5);
}
function knock(o, src, force) {
  if (o.isCreep) return;                        // v391：固定野怪不吃击退位移
  if (controlImmune(o)) return;                // 霸体/技能免疫/控制免疫免疫击退
  const a = Math.atan2(o.y - src.y, o.x - src.x);
  o.x = clamp(o.x + Math.cos(a) * force * 0.35, 20, WORLD - 20);
  o.y = clamp(o.y + Math.sin(a) * force * 0.35, PY0 + 20, PY1 - 20);
}
/* 火球燃烧粒子（纯表现，不结算伤害）：ember 火星上扬 / smoke 烟团扩散 / patch 地上残火 */
function firePart(x, y, vx, vy, kind, r) {
  if (!G) return;
  if (!G.fireP) G.fireP = [];
  if (G.fireP.length > 160) return;
  const smoke = kind === 'smoke';
  const t0 = smoke ? rnd(0.5, 0.9) : (kind === 'patch' ? rnd(0.95, 1.5) : rnd(0.26, 0.55));
  G.fireP.push({ x, y, vx, vy, kind, t: t0, t0,
    r: r || (smoke ? rnd(7, 12) : rnd(2.0, 4.2)),
    seed: Math.random() * 100 });
}
function fireProj(h, ux, uy, dmg, o) {
  o = o || {};
  /* 从机回放技能时不要自己造弹道：主机的 pj 通道本来就会把每条弹道同步过来，
     回放再造一份只会多出一支不动的死箭（从机没有 update 在推进弹道） */
  if (G && G.visCast) return;
  G.projs.push({ x: h.x, y: h.y - 10, vx: ux * (o.speed || du(760)), vy: uy * (o.speed || du(760)),
    r: o.r || (o.pierce ? 8 : 6), dmg, owner: h, team: h.team, life: 1.4, color: o.color || h.color,
    pierce: !!o.pierce, hit: [], slow: o.slow, stun: o.stun, isRune: !!o.stun, basic: !!o.basic, skill: !!o.skill,
    buffSrc: o.buffSrc || null,
    maxD: o.maxD || 0, trav: 0, poop: o.poop ? 1 : 0,   // v401：可选最远飞行距离（到点消失）与土符💩表现标记
    tg: o.tg || null });   // tg：锁定目标，飞行中每帧修正方向（普攻专用，绝不空放）
}
/* 距离换算：screenUnits 与 du 等价（固定 1 像素 = 1.6 距离，定义见英雄表上方） */
function screenUnits(d) { return du(d); }
/* 后羿·射日：神鸟沿直线飞出 1500 距离（750 世界像素），沿途穿透命中 */
function fireOuyiBird(h, tx, ty) {
  let dx = tx - h.x, dy = ty - h.y; const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d, speed = du(1250), dist = du(1500);
  h.face = ux >= 0 ? 1 : -1;
  G.projs.push({
    x: h.x + ux * 26, y: h.y - 12 + uy * 26, vx: ux * speed, vy: uy * speed,
    r: 26, dmg: h.atk * heroAttackMul(h) * skillLvMul((h.sklv && h.sklv[2]) || 0) * heroSkillDmgMul(h, 2) * fDmg(h) * 4.5, owner: h, team: h.team,
    life: dist / speed, color: '#ffd166', pierce: true, hit: [], bird: true,
    maxD: dist, trav: 0, stun: OUYI_SUN_STUN, skill: 1
  });
  G.fx.push({ x: h.x, y: h.y - 10, r: 48, ring: true, t: 0.35, col: '#ffdf8a' });
  if (h.isPlayer) SFX.skill();
}
/* 路径走廊判定：位移/突进技能沿轨迹命中的所有敌人 */
function pathHit(h, sx, sy, nx, ny, rad, cb) {
  foesOf(h).forEach(o => {
    if (segHits(sx, sy, nx, ny, o, rad)) cb(o);
  });
}
function aoeAt(h, x, y, r, dmg, s, srcRef) {  foesOf(h).forEach(o => {
    if (D2(o, { x, y }) <= r + hitRadius(o)) {
      const smOpt = (h.def && h.def.id === 'honghaier' && s && s.type === 'aoe') ? { skill: true, sanmeiChance: 1, fbAoe: true } : { skill: true, fbAoe: true };
      hurt(h, o, dmg, smOpt);
      if (s.stun && o.buffs && !controlImmune(o)) {
        o.buffs.stun = Math.max(o.buffs.stun || 0, s.stun); o.buffs.stunT = s.stun;
        if (srcRef) o.buffs.stunSrc = srcRef;
      }
      if (s.slow && o.buffs && !controlImmune(o)) {
        o.buffs.slow = s.slow; o.buffs.slowT = 3;
        if (srcRef) o.buffs.slowSrc = srcRef;
      }
      if (s.mark && o.buffs) { o.buffs.markT = s.mark; if (srcRef) o.buffs.markSrc = srcRef; }
    }
  });
  G.fx.push({ x, y, r, ring: true, t: 0.3, col: s.color });
}

