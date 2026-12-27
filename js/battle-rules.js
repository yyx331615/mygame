/* ============================================================
 * 夺桃像素版 · 功能模块：对局通用规则
 * 文件：js/battle-rules.js
 * 最后修改：v389（BUILD 389 / 1.9.389，2026-12-26）
 * 本版本改动：v358 受击反馈与打击感——hurt() 收口里统一做：英雄受击闪白 hurtT（封顶 0.12s，不叠加）、
 *               微击退（沿受击方向 ≤4px，token bucket 合并上限，dt 驱动由主循环写入坐标）、
 *               命中顿帧（只对英雄参战 / 击杀，2~3 步：hitstopPush 只置 hold 计数，由主循环「跳过逻辑步」消费，不做时间缩放）、
 *               伤害飘字合并/错位/数量上限（pushDmgTxt）、受击音效节流（hurtSoundTry：同步一步一次、同目标 60ms）
 * 说明：队伍与数值、攻速/射程/碰撞体、测试模式伤害表、红孩儿三昧真火、掉落/桃/击杀/复活、五行符/变化术/破云
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 队伍与数值 ---------- */
function teamPeach(tm) { let s = 0; G.heroes.forEach(h => { if (h.team === tm) s += h.peaches; }); return s; }
/* 实际普攻间隔：原版 atkCd 基础上叠加攻速加成（金角·加攻速 +75%） */
function atkInterval(h) {
  let sp = (h.buffs && h.buffs.atkSpdMul) || 0;
  if (h.asShots > 0) sp += (h.asMul || 0);        // 巨灵狂击：8 次普攻内攻速 ×4
  return h.atkCd / (1 + sp);
}
/* 实际攻击射程：法天象地期间翻倍（只扩索敌距离，近战/远程的出手方式不变） */
function atkRangeOf(h) {
  const b = h && h.buffs;
  if (!b || !(b.bigT > 0)) return h.range;
  return h.range * (b.rangeMul || 1);
}
/* 法天象地：体型倍率按时间渐变，不是瞬间跳成 4 倍 */
function bigVisScale(h) {
  const b = h && h.buffs;
  if (!b || !(b.bigVisT > 0) || !(b.bigScale > 1)) return 1;
  const dur = b.bigVisDur || 1;
  const el = Math.max(0, dur - b.bigVisT);        // 已经过去多久
  const up = Math.min(1, el / 0.25);              // 0.25 秒长到最大
  const down = Math.min(1, b.bigVisT / 0.2);      // 最后 0.2 秒缩回
  const k = Math.min(up, down);
  const e2 = k * k * (3 - 2 * k);                 // smoothstep，起落都不生硬
  return 1 + (b.bigScale - 1) * e2;
}
/* 英雄碰撞体积：圆形碰撞体，半径锚定「角色外观直径」——和渲染用同一套缩放
   （战斗贴图局部绘制高度 24 × 渲染缩放 1.62 × 法天象地体型倍率 bigVisScale），
   技能让角色变大时（法天象地 / 巨灵滚滚等走 bigVisScale 的），碰撞半径同步变大。 */
const HERO_ART_H = 24;        // paintHeroArt 里战斗贴图在局部坐标下的绘制高度
const HERO_ART_BASE = 1.62;   // 基础渲染缩放
function heroVisScale(h) { return HERO_ART_BASE * bigVisScale(h); }
function heroRadius(h) { return HERO_ART_H * heroVisScale(h) / 2; }   // 直径 = 外观高度，圆半径 = 一半
/* 全局命中口径：所有攻击/技能/区域/交互判定都按「目标碰撞体」计算。
   英雄走 heroRadius（随外观/法天象地变化），野怪/召唤兽走各自 r。 */
function hitRadius(o) {
  if (!o) return 0;
  return o.isHero ? heroRadius(o) : (o.r || 10);
}
/* 线段 AB 是否碰到目标碰撞体（用于弹道/冲刺路径，避免高速目标/弹道擦身或穿透） */
function segHits(ax, ay, bx, by, o, rad) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = 0;
  if (L2 > 1e-9) t = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / L2, 0, 1);
  const px = ax + dx * t, py = ay + dy * t;
  return Math.hypot(o.x - px, o.y - py) < rad + hitRadius(o);
}
/* 仙桃碰撞体积：渲染时精灵边长 = 16 × u（小桃 u=2.2 / 大桃 u=4.0 / 金桃 u=5.0），半径 = 边长一半 */
function peachUnit(t) { const tier = (t && t.tier) || 0; return tier >= 2 ? 5.0 : tier === 1 ? 4.0 : 2.2; }
function peachRadius(t) { return 8 * peachUnit(t); }
/* 英雄碰撞体与桃子碰撞体重叠：两圆圆心距 ≤ 双方半径之和 */
function heroTouchesPeach(h, t) { return D2(h, t) <= heroRadius(h) + peachRadius(t) + 1e-6; }   // +1e-6 吸收浮点误差，恰好相等也算重叠
/* 五行符拾取半径：普通体型 19.44 + 14.5 ≈ 34（与原固定阈值一致）；法天象地等变大后按 heroRadius 同步扩大，碰到就吃 */
const RUNE_PICK_R = 14.5;
function heroTouchesRune(h, r) { return D2(h, r) <= heroRadius(h) + RUNE_PICK_R + 1e-6; }
/* 每次普攻真正打出去就消耗一次「巨灵狂击」的次数 */
function burnFastShot(h) {
  if (!h || !(h.asShots > 0)) return;
  h.asShots = Math.max(0, (h.asShots | 0) - 1);
  if (!h.asShots) {
    h.asMul = 0;
    G.fx.push({ x: h.x, y: h.y - 52, txt: '狂击结束', t: 0.7, col: '#ffcf9a' });
  }
}
function defOf(e) {
  /* 防御减伤：每个防御来源独立计算受伤倍率并相乘。
     例：基础减伤 20%（受伤倍率 0.8）× 法宝减伤 50%（受伤倍率 0.5）= 最终受伤倍率 0.4，即总减伤 60%。
     后续“无视防御/无视减伤”按最终总减伤率直接扣减，不重新拆分各来源；
     例：总减伤 60%，无视 40 个百分点后实际减伤 20%，受伤倍率为 0.8。
     defR 存的是基础受伤倍率（即原版 TbAttrTab 的“防御”系数，实际减伤 = 1 - defR）。 */
  let mul = (e.defR !== undefined && e.defR !== null) ? clamp(e.defR, 0.05, 1) : 0.7;
  if (e.buffs && e.buffs.defUp) mul *= (1 - Math.max(0, Math.min(0.95, e.buffs.defUp)));
  mul *= fabaoDefMul(e);
  /* 白象王·远程防御：每层受伤 ×0.91（即每层提升防御 9 点），独立乘区 */
  if (typeof baixiangDefMul === 'function') mul *= baixiangDefMul(e);
  /* 小白龙·防御来源：天赋5级+10%、龙舞/强舞+20/+30 防御，各来源独立相乘 */
  if (typeof xblDefMul === 'function') mul *= xblDefMul(e);
  /* 流沙大王·低血高抗（天赋5级）：生命低于50%时按已损失生命提高防御，最多 +50% */
  const ldb = (typeof liushaDefBonus === 'function') ? liushaDefBonus(e) : 0;
  if (ldb > 0) {
    const red = 1 - mul;
    mul = 1 - red * (1 + ldb);
  }
  return clamp(mul, 0.05, 1);
}
/* 测试模式：记录每次打到金角木桩的伤害（最近 10 次）+ 累计总伤害，并即时刷新右侧输出表 */
function testDmgSync() {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('dmgMeter');
  if (!box || !box.classList) return;
  const on = !!(G && G.testMode);
  box.classList.toggle('on', on);
  if (!on) return;
  const list = document.getElementById('dmList');
  if (list) {
    const log = G.testDmgLog || [];
    if (!log.length) list.innerHTML = '<div class="dmEmpty">暂无伤害</div>';
    else {
      let h = '';
      for (let i = log.length - 1; i >= 0; i--) h += '<div class="dmRow"><span>#' + log[i].n + '</span> <b>-' + log[i].v + '</b></div>';
      list.innerHTML = h;
    }
  }
  const tot = document.getElementById('dmTot');
  if (tot) tot.textContent = String(G.testDmgTotal || 0);
}
function testDmgClear() {
  if (!G || !G.testMode) return;
  G.testDmgLog = []; G.testDmgTotal = 0; G.testDmgCount = 0; G.testDmgLastT = null;
  testDmgSync();
}
/* 测试模式：10 秒内没有对木桩造成任何伤害，自动清空右侧输出表（记录、总伤害、编号一起重置） */
function testDmgTick(dt) {
  if (!G || !G.testMode) return;
  if (!(G.testDmgCount > 0)) return;
  if (G.testDmgLastT == null) { G.testDmgLastT = (G.t || 0) - (dt || 0); return; }
  if ((G.t || 0) - G.testDmgLastT >= 10) testDmgClear();
}
function testDmgRecord(dmg) {
  if (!G || !G.testMode) return;
  const v = Math.max(1, Math.round(dmg));
  G.testDmgCount = (G.testDmgCount || 0) + 1;
  G.testDmgLog.push({ n: G.testDmgCount, v });
  if (G.testDmgLog.length > 10) G.testDmgLog.shift();
  G.testDmgTotal = (G.testDmgTotal || 0) + v;
  G.testDmgLastT = G.t || 0;
  testDmgSync();
}
/* v301：木桩输出表左上角收起按钮 + 拖动标题移动整张表。
   坐标走 toApp()，竖屏旋转舞台 / 整体缩放时拖动距离也与手指一致；按钮点击不触发拖动。 */
(function initDmgMeterUI(){
  const box = document.getElementById('dmgMeter');
  if (!box || !box.querySelector) return;
  const head = box.querySelector('.dmT');
  const btn = document.getElementById('dmToggle');
  if (!head) return;
  let drag = null;
  function clampMeter(){
    if (!box.style.left) return;
    const par = box.parentElement;
    const maxL = Math.max(0, (par ? par.clientWidth : APPW) - box.offsetWidth);
    const maxT = Math.max(0, (par ? par.clientHeight : APPH) - box.offsetHeight);
    const l = clamp(parseFloat(box.style.left) || 0, 0, maxL);
    const t = clamp(parseFloat(box.style.top) || 0, 0, maxT);
    box.style.left = l + 'px'; box.style.top = t + 'px';
  }
  function setCollapsed(c){
    box.classList.toggle('collapsed', !!c);
    if (btn) {
      btn.textContent = c ? '+' : '−';
      btn.setAttribute('aria-label', c ? '展开输出' : '收起输出');
      btn.title = btn.getAttribute('aria-label');
    }
    clampMeter();
  }
  if (btn) {
    btn.addEventListener('pointerdown', e => { e.stopPropagation(); });
    btn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      setCollapsed(!box.classList.contains('collapsed'));
    });
  }
  head.addEventListener('pointerdown', e => {
    if (e.target && e.target.closest && e.target.closest('#dmToggle')) return;
    if (e.button !== undefined && e.button !== 0) return;
    const p = toApp(e.clientX, e.clientY);
    drag = { id: e.pointerId, ox: p[0] - box.offsetLeft, oy: p[1] - box.offsetTop };
    box.style.right = 'auto';
    box.style.left = box.offsetLeft + 'px';
    box.style.top = box.offsetTop + 'px';
    box.classList.add('dragging');
    try { head.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  head.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = toApp(e.clientX, e.clientY);
    const par = box.parentElement;
    const maxL = Math.max(0, (par ? par.clientWidth : APPW) - box.offsetWidth);
    const maxT = Math.max(0, (par ? par.clientHeight : APPH) - box.offsetHeight);
    box.style.left = clamp(p[0] - drag.ox, 0, maxL) + 'px';
    box.style.top = clamp(p[1] - drag.oy, 0, maxT) + 'px';
    e.preventDefault();
  });
  function endDrag(e){
    if (!drag || (e && e.pointerId !== drag.id)) return;
    drag = null;
    box.classList.remove('dragging');
  }
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
  head.addEventListener('lostpointercapture', endDrag);
  addEventListener('resize', () => setTimeout(clampMeter, 100));
})();
/* 红孩儿·三昧真火（v301 按 参数.txt 同步）：
   0 级即生效；自身普攻或技能对敌人造成伤害后有 50% 概率附加真火印记，真火灵弹必定施加（100%）。
   印记为负面状态，持续 6 秒，叠满 3 层立即爆炸：对半径 120 距离内敌人造成
   0/1/2/3/4/5 级 = 50%/100%/150%/200%/250%/300% 攻击力伤害；眩晕 0/0/0/0/0.15/0.3 秒（v394 原 0.25/0.5s -40%），随后清空印记。 */
function sanmeiTryMark(src, dst, chance) {
  if (!src || !dst || !src.isHero || !src.def || src.def.id !== 'honghaier') return;
  const P = src.def.pas;
  if (!P || P.k !== 'sanmei') return;
  if (dst.team === src.team || dst.dead || (dst.isHero && !dst.alive) || dst.hp <= 0 || !dst.buffs) return;
  if (Math.random() >= chance) return;
  const b = dst.buffs;
  if (!(b.sanmeiT > 0)) b.sanmeiN = 0;
  b.sanmeiN = Math.min(P.maxStack || 3, (b.sanmeiN || 0) + 1);
  b.sanmeiT = P.dur || 6;
  G.fx.push({ x: dst.x, y: dst.y - 42, txt: '印记 ' + b.sanmeiN + '/' + (P.maxStack || 3), t: 0.55, col: '#ffb066' });
  if (b.sanmeiN >= (P.maxStack || 3)) {
    b.sanmeiN = 0; b.sanmeiT = 0;
    sanmeiExplode(src, dst, P);
  }
}
function sanmeiExplode(src, dst, P) {
  const rs = P.ratios || [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
  const lv = Math.min(Math.max((src.pasLv || 0) | 0, 0), rs.length - 1);
  const ratio = rs[lv] != null ? rs[lv] : 0.5;
  const rr = du(P.radius || 120);
  const ex = dst.x, ey = dst.y;
  const dmg = src.atk * heroAttackMul(src) * fDmg(src) * ratio;
  const stuns = P.stuns || [0, 0, 0, 0, 0.15, 0.3];
  const stunT = stuns[Math.min(lv, stuns.length - 1)] || 0;
  const stunSrc = { hero: 'honghaier', idx: 2 };
  G.fx.push({ x: ex, y: ey - 8, r: rr, boom: 1, t: 0.3, col: '#ff6b3d', s4: 1 });
  G.fx.push({ x: ex, y: ey - 8, r: rr, ring: true, t: 0.38, col: '#ffb066' });
  hhPlayAt('honghaier_s4', ex, ey, !!(src && src.isPlayer), 0.6, 220, 'hh_s4', false);
  foesOf(src).slice().forEach(o => {
    if (o && !o.dead && (!o.isHero || o.alive) && o.hp > 0 && D2(o, { x: ex, y: ey }) <= rr + hitRadius(o)) {
      hurt(src, o, dmg, { sanmeiExplode: true, fbAoe: true });
      /* 印记爆炸眩晕按天赋等级：0~3级 0秒，4级 0.15秒，5级 0.3秒（v394 -40%）；技能免疫与霸体不进入眩晕 */
      if (stunT > 0 && !o.dead && o.buffs && !controlImmune(o)) {
        const oldStun = o.buffs.stunT || 0;
        const st = Math.max(oldStun, stunT);
        o.buffs.stun = st; o.buffs.stunT = st;
        if (stunT >= oldStun) o.buffs.stunSrc = stunSrc;
      }
    }
  });
}
/* ---------- v358：受击反馈（顿帧 / 闪白 / 微击退 / 飘字合并 / 受击音效节流） ----------
   顿帧只置 G.holdN（逻辑步计数），由 battle-state.js 主循环「跳过固定 1/60 逻辑步」消费——不恢复 G.hs 时间缩放、不震屏。
   所有反馈都在 hurt() 内同步发生：与「命中判定所在逻辑步」严格同一步。 */
const HITSTOP_LIGHT = 2;         // 轻击：2 个逻辑步 = 0.0333s
const HITSTOP_HEAVY = 3;         // 击杀 / 重击（伤害 ≥ 目标 maxHp 的 15%）：3 个逻辑步 = 0.05s
const HITSTOP_GAP = 0.25;        // v359：相邻两次顿帧至少间隔 0.25s（逻辑时间 G.t；同一步两次申请也由此直接拦掉）
const HITSTOP_WIN = 1.0;         // 预算窗口：1 秒
const HITSTOP_BUDGET = 3;        // 1 秒滑动窗内累计顿帧步数上限（0.05s）。
                                 // 说明：验收同时要求「1s 滑窗 ≤5 步（0.083s）」与「混战逻辑频率 ≥57Hz（≤5% 损失）」。
                                 // 冻结步直接吃掉帧，逻辑频率 = 60×60/(60+每秒顿帧步数)；滑窗放到 4~5 步时稳态正好 4 步/s
                                 // （实测 v359 用 5 步：holdRatio 6.6%、混战 56.1Hz，低于 57Hz 硬指标）。
                                 // 取 3 步：轻度 2 步/秒 → 58.06Hz；重击 3 步/秒 → 57.14Hz，两条硬指标同时满足（且仍 ≤5 步上限）。
const HITSTOP_HEAVY_RATIO = 0.15; // v359：重击判定的伤害门槛 = 目标最大生命的 15%
const HERO_HURT_FLASH = 0.12;    // 英雄受击闪白时长（秒），与 render.js 的 /0.12 归一化同量纲
const HERO_KB_DIST = 4;          // 单次受击微击退上限（px，沿受击方向）
const HERO_KB_SPEED = 50;        // 击退速度 px/s：4px 走 0.08s = 5 步，0.8px/步（远小于 LOOP_SNAP，走正常插值）
const HERO_KB_REFILL = 8;        // 击退预算回充 px/s：单次打满 4px，连续挨打合计 ≤ 4px + 8px/s（不会线性累加）
const DMG_TXT_WIN = 0.25;        // 同目标伤害飘字合并窗口（秒，逻辑时间）
const DMG_TXT_MAX = 16;          // 同屏伤害飘字数量上限
const HURT_SND_GAP = 0.06;       // 同目标受击音效最短间隔（秒，逻辑时间）
/* 顿帧清零：暂停 / 结算 / 切后台 / 失焦时调用（主循环在 paused/over 分支里也会清） */
function hitstopClear() {
  try { if (typeof G !== 'undefined' && G) { G.holdN = 0; if (G.holdLog) G.holdLog.length = 0; } } catch (e) {}
}
/* 申请一次顿帧：不排队、不叠加；同一逻辑步只能 arm 一次；间隔 ≥0.25s；每秒累计 ≤5 步（0.0833s） */
function hitstopPush(steps) {
  if (typeof G === 'undefined' || !G || G.over || G.paused) return 0;
  if ((G.holdN || 0) > 0) return 0;                                       // 正在顿帧：不插队不累计不排队
  const t = G.t || 0;
  if (G.holdLastT !== undefined) {
    const d = t - G.holdLastT;
    if (d < 1e-6) return 0;                                               // v359：同一逻辑步（同一 G.t）不得 arm 两次（hurt 同一步嵌套也拦）
    if (d < HITSTOP_GAP - 1e-6) return 0;                                 // 相邻两次间隔 ≥0.25s
  }
  const log = G.holdLog || (G.holdLog = []);
  while (log.length && (t - log[0].t) >= HITSTOP_WIN - 1e-6) log.shift();
  let used = 0; for (let i = 0; i < log.length; i++) used += log[i].n;
  if (used + steps > HITSTOP_BUDGET) return 0;
  G.holdLastT = t; G.holdN = steps; log.push({ t: t, n: steps });
  return steps;
}
/* 微击退：只推英雄（木桩钉死不推）；持续伤害每跳（dot）/ 环境伤害（silent）不推；token bucket 合并上限 */
function hurtKnockback(dst, src, opt) {
  if (!dst || !dst.isHero || dst.isDummy) return 0;
  if (!src || src === dst) return 0;
  if (opt && (opt.silent || opt.dot)) return 0;
  const dx = dst.x - src.x, dy = dst.y - src.y, L = Math.hypot(dx, dy);
  if (!(L > 0.01)) return 0;
  const t = (typeof G !== 'undefined' && G) ? (G.t || 0) : 0;
  const tok0 = (dst.kbTok === undefined) ? HERO_KB_DIST : dst.kbTok;
  const lastT = (dst.kbTokT === undefined) ? t : dst.kbTokT;
  const tok = Math.min(HERO_KB_DIST, tok0 + Math.max(0, t - lastT) * HERO_KB_REFILL);
  dst.kbTokT = t; dst.kbTok = tok;
  if (tok < 0.5) return 0;                                                  // 预算不足：并入当前这次受击，不再叠加位移
  dst.kbUx = dx / L; dst.kbUy = dy / L;
  dst.kbLeft = Math.min(HERO_KB_DIST, Math.max(dst.kbLeft || 0, tok));      // 合计封顶 4px
  dst.kbTok = 0;
  return tok;
}
/* 伤害飘字：同一目标 0.25s 内合并成一条累加数字；超窗新开的按序水平错开 + 抬高；同屏数量上限 16，超了提前收掉最老一条 */
function pushDmgTxt(dst, dmg) {
  if (typeof G === 'undefined' || !G || !dst || !(dmg > 0)) return;
  const t = G.t || 0;
  const cur = dst._dmgTxt;
  if (cur && cur.t > 0 && cur.dmg && (t - (dst._dmgTxtT || 0)) < DMG_TXT_WIN - 1e-6) {
    cur.dmgVal = (cur.dmgVal || 0) + dmg;
    cur.txt = '-' + Math.round(cur.dmgVal);
    cur.n = (cur.n || 1) + 1;
    if (cur.t < 0.30) cur.t = 0.30;        // 累加后的数字至少还能看清 0.3s（总寿命仍封顶 0.6s，到点照常清）
    return;
  }
  const seq = (dst._dmgSeq || 0) + 1; dst._dmgSeq = seq;
  const k = (seq - 1) % 3;         // 第 1 条居中，之后依次 +15 / -15 水平错开并抬高，避免同一目标连跳叠成一坨
  /* v360：伤害飘字进对象池（cat 'dmg'，上限 16）——同类型到上限时回收最旧那条的对象来复用，不再每次命中 new 一个字面量 */
  const fx = fxPoolEmit('dmg', G.fx);
  fx.x = dst.x + [0, 15, -15][k]; fx.y = dst.y - 24 - k * 5; fx.txt = '-' + Math.round(dmg); fx.t = 0.6; fx.col = '#ffb3a7';
  fx.dmg = 1; fx.dmgVal = dmg; fx.n = 1; fx.own = dst;
  G.fx.push(fx);
  dst._dmgTxt = fx; dst._dmgTxtT = t;
  let cnt = 0, oldest = null;
  for (let i = 0; i < G.fx.length; i++) { const f = G.fx[i]; if (f && f.dmg && f.t > 0) { cnt++; if (!oldest || f.t < oldest.t) oldest = f; } }   // 只数还活着的（已被收掉的 t<=0 不算）
  if (cnt > DMG_TXT_MAX && oldest) oldest.t = 0;   // 下一逻辑步 compact 即回收；本帧 alpha=0 也不可见
}
/* 受击音效节流：同一个逻辑步里多次命中只播一次；同一目标 60ms 内不重复播 */
function hurtSoundTry(dst) {
  if (typeof G === 'undefined' || !G) { SFX.hurtSound(dst); return; }
  const t = G.t || 0;
  if (G._hSndStep === t) return;
  if (dst && dst._hSndT !== undefined && (t - dst._hSndT) < HURT_SND_GAP - 1e-6) return;
  G._hSndStep = t;
  if (dst) dst._hSndT = t;
  SFX.hurtSound(dst);
}
function hurt(src, dst, raw, opt) {
  opt = opt || {};
  /* 副机是纯表现端：伤害与治疗一律由主机结算（血量靠快照校准），
     本地再扣一次只会和快照对打、还会盖掉主机的受击数字 */
  if (G && G.net && G.net.role === 'guest') return 0;
  if (!dst || dst.dead || (dst.isHero && !dst.alive)) return 0;
  if (dst.buffs && dst.buffs.immT > 0) return 0;
  const mult = (dst.buffs && dst.buffs.markT > 0) ? 1.25 : 1;
  /* v392 共鸣·无常琴：携带者对敌方造成伤害时忽视 8.5% 防御——按最终总减伤率直接扣 8.5 个百分点，可扣成负减伤，不钳制。 */
  let defMul = opt.noDef ? 1 : defOf(dst);
  if (!opt.noDef && src && src !== dst && src.team !== dst.team && typeof fabaoIgnoreDef === 'function') {
    defMul += fabaoIgnoreDef(src);
  }
  let dmg = raw * mult * defMul;
  if (dst.buffs && dst.buffs.shield > 0) { const s = Math.min(dst.buffs.shield, dmg); dst.buffs.shield -= s; dmg -= s; }
  if (dmg <= 0) return 0;
  if (G && G.testMode && dst && dst.isDummy) testDmgRecord(dmg);
  dst.hp -= dmg;
  assistRecord(src, dst);   // v389：对敌方英雄打出有效伤害即记录助攻候选（同队/自身/木桩在函数内过滤）
  /* 红孩儿·三昧真火：本次伤害命中后按来源概率施加印记（普攻 50% / 喷火 50% / 真火灵弹 100%） */
  let smCh = opt.sanmeiChance;
  if (smCh == null && opt.basic) smCh = 0.5;
  if (smCh != null && dst.hp > 0) sanmeiTryMark(src, dst, smCh);
  /* 战斗状态：主动攻击敌方单位（英雄 / 小怪 / 召唤物）或受到敌方英雄伤害 → 进入战斗；
     被小怪（非英雄）打不进入战斗。脱战 COMBAT_HOLD 秒后自动解除。
     战斗状态下移速 -30%（见 moveHero）；只能靠脱战倒计时解除，任何技能都清不掉 */
  if (src && src !== dst && src.team !== dst.team) {
    /* 哮天犬的普攻仍以主人为伤害来源（法宝/击杀归属不变），但不会让二郎神本体进入战斗状态 */
    if (src.isHero && !opt.dogAttack) src.combatT = COMBAT_HOLD;
    if (dst.isHero && src.isHero) dst.combatT = COMBAT_HOLD;   // 挨打方只有被「敌方英雄」打到才算进入战斗，小怪/野怪/无来源伤害不算
  }
  // 技能/法宝提供的吸血（哮天犬自身被动吸血已删除）
  if (src && src.isHero && src.buffs && src.buffs.ls > 0 && dst !== src) {
    src.hp = Math.min(src.maxHp, src.hp + dmg * src.buffs.ls);
  }
  /* v257 法宝受击/吸血/普攻命中效果；混元伞回血可能把血量拉回正数，必须在死亡判定前执行 */
  fabaoOnDamage(src, dst, dmg, opt);
  if (opt.basic) fabaoOnBasicHit(src, dst, dmg);
  /* 白象王·嗜血连击计数：每次普攻命中计数 +1，累计第 4 次后下一次普攻替换为嗜血连击并清零 */
  if (src && src.isHero && src.def && src.def.id === 'baixiangwang' && opt.basic && !opt.bxSlash && dst) baixiangBasicCount(src, dst);
  /* ---------- v358 受击反馈收口：飘字 / 火花 / 音效 / 闪白 / 微击退 / 顿帧（全部与本次命中同一逻辑步） ---------- */
  const heavy = dmg >= (dst.maxHp || 800) * HITSTOP_HEAVY_RATIO;   // v359：重击只看「伤害 ≥ 目标 maxHp 的 15%」；击杀另算（都在 hitstopPush 那行）
  if (!opt.silent) pushDmgTxt(dst, dmg);
  if (dmg >= 6) {
    // 打击火花（大伤害更重）；shakeCam 保持空函数（不震屏）
    fxSpark(dst.x + rnd(-3, 3), dst.y - 14, '#fff6d8', 0.16);   // v360：火花走对象池（cat 'spark'，上限 48）
    if (heavy) shakeCam(3.4, dst.x, dst.y);
  }
  if (!opt.silent) hurtSoundTry(dst);
  if (dst.isCreep) dst.hurtT = 0.12;
  if (dst.isHero) dst.hurtT = Math.max(dst.hurtT || 0, HERO_HURT_FLASH);   // 英雄受击闪白：取 max 不叠加，封顶 0.12s
  const heroHit = !!(src && src !== dst && (src.isHero || dst.isHero));     // 小怪互殴 / 无来源（环境）不算
  if (!opt.silent && !opt.dot && heroHit) {                               // DoT 每跳（dot）/ 无来源环境伤害（silent）不触发
    hurtKnockback(dst, src, opt);
    hitstopPush((dst.hp <= 0 || heavy) ? HITSTOP_HEAVY : HITSTOP_LIGHT);  // 击杀 / 重击 3 步，轻击 2 步
  }
  if (dst.hp <= 0) killEntity(dst, src);
  /* v392 共鸣·两刃三尖刀：叠满 2 层攻击加成后，普攻命中触发一次 50% 原始伤害溅射（不再连锁溅射） */
  if (src && src.isHero && opt.basic && !opt.noSplash && typeof fabaoLiangrenSplash === 'function') fabaoLiangrenSplash(src, dst, raw);
  /* 流沙大王·骨鱼之灵：普攻 30% / 技能按各自概率，在目标位置造成额外范围伤害并吸血 */
  if (src && src.isHero && src.def && src.def.id === 'liushadawang' && !opt.noBoneFish) liushaBoneFishTry(src, dst, opt);
  return dmg;
}
function dropBulk(x, y, amount, n) {
  amount = Math.floor(amount); if (amount <= 0) return;
  n = Math.min(n || 8, Math.max(1, amount));
  const each = Math.max(1, Math.round(amount / n));
  for (let i = 0; i < n; i++) dropToken(x, y, each);
}
/* 统一掉落规则：金色大桃 +70 / 大桃 +5 / 小桃 +1
   n 颗桃子 = floor(n/70) 颗金桃 + 余数按 5 拆大桃、余额给小桃
   例：小怪掉 2 → 2 个小桃；精英掉 10 → 2 个大桃；102 → 金×1（70）+ 大×6（30）+ 小×2（2） */
function dropPeaches(x, y, n) {
  n = Math.max(0, Math.floor(n));
  const gold = Math.floor(n / 70), rest = n % 70;
  const big = Math.floor(rest / 5), small = rest % 5;
  const gap = 26;
  const place = (i, cnt, rad) => {
    const a = (i / Math.max(1, cnt)) * 6.283 + rnd(-0.35, 0.35);
    return [Math.cos(a) * rad, Math.sin(a) * rad * 0.62];
  };
  for (let i = 0; i < gold; i++) {
    const [dx, dy] = place(i, gold, gap * 1.5);
    dropToken(x + dx, y + dy, 70, 2);
  }
  for (let i = 0; i < big; i++) {
    const [dx, dy] = place(i, big, gap);
    dropToken(x + dx, y + dy, 5, 1);
  }
  for (let i = 0; i < small; i++) {
    const [dx, dy] = place(i, small, gap * 0.85);
    dropToken(x + dx, y + dy, 1, 0);
  }
}
function dropToken(x, y, v, tier) {
  if (tier === undefined) tier = v >= 70 ? 2 : v >= 5 ? 1 : 0;
  /* 掉在砖台里/墙缝里的桃子谁也走不到，落地时先把它挪到旁边的空地 */
  const bx = clamp(x + rnd(-12, 12), 24, WORLD - 24), by = clamp(y + rnd(-10, 10), PY0 + 24, PY1 - 24);
  let px = bx, py = by;
  for (let k = 0; k < 26; k++) {
    if (wallAt(px, py, 20) < 0) break;
    const a = k * 2.4, rr = 16 + k * 9;
    px = clamp(bx + Math.cos(a) * rr, 24, WORLD - 24);
    py = clamp(by + Math.sin(a) * rr, PY0 + 24, PY1 - 24);
  }
  const tk = {
    x: px, y: py,
    v, tier, big: tier > 0, t: 20, born: 0, id: G.tokenId++
  };
  G.tokens.push(tk);
  return tk;
}
/* 据点产出的金色大桃子：不消失，只给占领方捡 */
function dropPointGold(p) {
  const tk = {
    x: p.x, y: p.y + 8, v: CFG.pointGold, tier: 2, big: true, team: p.owner,
    t: 9999, born: 0, id: G.tokenId++, point: p
  };
  G.tokens.push(tk);
  p.gold = tk;
  return tk;
}
/* 桃满溢出：平均分给同队还有空位的队友（不再白白消失） */
function shareOverflow(h, over) {
  if (over <= 0.5) return 0;
  const mates = [];
  for (let i = 0; i < G.heroes.length; i++) {
    const o = G.heroes[i];
    if (o === h || !o.alive || o.team !== h.team || o.peaches >= o.cap) continue;
    mates.push(o);
  }
  if (!mates.length) return 0;
  const each = over / mates.length;
  for (let i = 0; i < mates.length; i++) {
    const o = mates[i];
    const g = Math.min(Math.max(0, o.cap - o.peaches), each);
    if (g <= 0) continue;
    o.peaches += g;
    if (g >= 1) G.fx.push({ x: o.x, y: o.y - 52, txt: '+' + Math.round(g) + ' 桃', t: 0.8, col: '#9be7a0' });
  }
  return 1;
}
function gainPeach(h, n, noDrop) {
  let v = n;
  const room = Math.max(0, h.cap - h.peaches);
  const got = Math.min(room, v);
  h.peaches += got;
  const over = v - got;
  // 自己满了：先给队友平分，队友也满才按老规矩处理
  if (over > 0.5 && !shareOverflow(h, over) && !noDrop && over > 1) dropToken(h.x, h.y, Math.round(over));
  return got;
}
/* 击杀归属：英雄本人，或其召唤物（宠物）算主人的 */
function killCredit(src) {
  if (!src) return null;
  if (src.isHero) return src;
  const o = src.owner;
  return (o && o.isHero) ? o : null;
}
/* v389 战绩栏助攻：对敌方英雄造成过有效伤害的敌方英雄，在阵亡前 HERO_ASSIST_WINDOW 秒内记一次助攻；
   击杀者本人不算助攻，同队/木桩/环境伤害不算。记录挂在受击目标 _assistBy（按 seat 去重保留最近一次时间）。 */
const HERO_ASSIST_WINDOW = 10;
function assistRecord(src, dst) {
  if (!G || !dst || !dst.isHero || dst.isDummy) return;
  const cr = killCredit(src);
  if (!cr || !cr.isHero || cr.isDummy || cr === dst || cr.team === dst.team) return;
  if (!dst._assistBy) dst._assistBy = {};
  dst._assistBy[cr.seat] = { h: cr, t: G.t || 0 };
}
function assistAward(dst, src) {
  if (!dst || !dst._assistBy) return;
  const rec = dst._assistBy; dst._assistBy = null;
  const cr = killCredit(src);
  if (!cr || !cr.isHero || cr.isDummy) return;
  const now = (G && G.t) || 0;
  for (const k in rec) {
    const e = rec[k]; if (!e || !e.h) continue;
    const ah = e.h;
    if (ah === cr || ah === dst || ah.isDummy || !ah.isHero || ah.team === dst.team) continue;
    if (now - (e.t || 0) > HERO_ASSIST_WINDOW + 1e-6) continue;
    ah.assists = (ah.assists || 0) + 1;
  }
}
/* 吃桃回血：小桃 2%、大桃 5%、金桃 20% 最大生命 */
function peachHeal(h, t) {
  const pct = t.tier >= 2 ? 0.20 : (t.big ? 0.05 : 0.02);
  if (!h.alive || h.hp >= h.maxHp) return 0;
  const before = h.hp;
  h.hp = Math.min(h.maxHp, h.hp + h.maxHp * pct);
  const d = Math.round(h.hp - before);
  if (d > 0) {
    G.fx.push({ x: h.x, y: h.y - 46, txt: '+' + d, t: 0.9, col: '#8ef29a' });
    if (h.isPlayer) G.fx.push({ x: h.x, y: h.y - 20, r: 22, ring: true, t: 0.35, col: '#8ef29a' });
  }
  return d;
}
function addXp(h, n) {
  if (!h || !h.isHero) return;
  h.xp += n;
  while (h.level < 16 && h.xp >= 70 + 45 * (h.level - 1)) {
    h.xp -= 70 + 45 * (h.level - 1); h.level++;
    h.gHp += h.def.hpGrow; h.gAtk += h.def.atkGrow;
    h.pts = (h.pts || 0) + 1;            // 升级得 1 点技能点
    recalcHero(h);
    h.hp = Math.min(h.maxHp, h.hp + h.def.hpGrow);
    G.fx.push({ x: h.x, y: h.y - 44, txt: 'Lv.' + h.level, t: 1.0, col: '#ffe08a' });
    /* 联机时从机的英雄在主机这边 isPlayer=false，以前被当成 AI 把点数自动分掉，
      从机看到的就是「点数自己没了、手动点不动」。真人操控的英雄一律不替他加 */
    if (!h.isPlayer && !h.netPid && !h.wasHuman) aiSpendPts(h);      // 仅原生 AI 自动加点；被托管的真人英雄不自动加点
  }
}
/* 通用英雄死亡表现：后仰 → 倒地（脚底为轴）→ 落地轻弹 → 躺尸渐隐
   dieT 为阵亡后经过的秒数；deathFallDir=+1 向右倒，-1 向左倒 */
const DEATH_RECOIL_T = 0.10, DEATH_FALL_T = 0.42, DEATH_TOTAL_T = 0.58;
const DEATH_FADE_START = 1.35, DEATH_FADE_END = 2.15, DEATH_LIE_ANG = 1.47;
function heroDeathPose(h) {
  const t = Math.max(0, h.dieT || 0), dir = h.deathFallDir || 1;
  let rot = 0, hop = 0;
  if (t < DEATH_RECOIL_T) {
    /* 受击后仰：身子猛地往后一仰，脚略离地 */
    const k = t / DEATH_RECOIL_T;
    rot = dir * 0.18 * k;
    hop = -Math.sin(k * Math.PI) * 2.6;
  } else if (t < DEATH_FALL_T) {
    /* 倒下：越倒越快（ease-in），像失去支撑直接砸下去 */
    const k = (t - DEATH_RECOIL_T) / (DEATH_FALL_T - DEATH_RECOIL_T);
    const e = k * k;
    rot = dir * (0.18 + (DEATH_LIE_ANG - 0.18) * e);
    hop = -Math.sin(k * Math.PI) * 1.8 * (1 - e * 0.5);
  } else if (t < DEATH_TOTAL_T) {
    /* 落地轻弹一下再稳住 */
    const k = (t - DEATH_FALL_T) / (DEATH_TOTAL_T - DEATH_FALL_T);
    rot = dir * (DEATH_LIE_ANG + 0.07 * Math.sin(k * Math.PI));
    hop = 0;
  } else {
    rot = dir * DEATH_LIE_ANG;
  }
  const alpha = t < DEATH_FADE_START ? 1 : clamp(1 - (t - DEATH_FADE_START) / (DEATH_FADE_END - DEATH_FADE_START), 0, 1);
  return { rot, hop, alpha };
}
function killEntity(dst, src) {
  if (dst.dead) return;
  if (dst.owner) { dst.dead = true; return; }
  dst.dead = true;
  if (dst.isHero) {
    dst.alive = false; dst.hp = 0;
    clearHeroState(dst);            // 倒地即清增益/变身/控制，复活后不继承
    if (!dst.isDummy) {             // v389：真实英雄计死亡数；阵亡时结算助攻（击杀者/过期/同队不计）
      dst.deaths = (dst.deaths || 0) + 1;
      assistAward(dst, src);
    }
    /* v351 招魂幡：携带者重生时间缩短 3 秒（测试木桩仍固定 1 秒） */
    const zhShort = (!dst.isDummy && fabaoActive(dst, 'zhaohunfan') && dst.fbState) ? 3 : 0;
    dst.respawnT = dst.isDummy ? 1 : Math.max(0.5, CFG.respawn - zhShort);
    dst.deathX = dst.x; dst.deathY = dst.y;
    dst.dieT = 0; dst._dieDust = 0;
    dst.deathFace = dst.face || 1;
    /* 往远离击杀者的方向倒；没有方向来源（毒圈/自杀）就顺着面朝方向往后倒 */
    dst.deathFallDir = (src && typeof src.x === 'number' && Math.abs(src.x - dst.x) > 4)
      ? (dst.x >= src.x ? 1 : -1) : -(dst.face || 1);
    const give = dst.isDummy ? 0 : Math.floor(dst.peaches * CFG.dropRatio);   // 身上 50% 的桃子
    dst.peaches -= give;
    if (src && src.isHero && src.team !== dst.team && !dst.isDummy) { addXp(src, 320); src.kills = (src.kills || 0) + 1; }
    // 击杀掉落不再洒地上，直接进击杀者口袋（谁补刀谁拿，倒地一片谁也捡不走的时代结束了）
    const cr = killCredit(src);
    if (give > 0 && cr) {
      const got = Math.round(gainPeach(cr, give, true));
      if (got > 0) G.fx.push({ x: cr.x, y: cr.y - 58, txt: '+' + got + ' 桃', t: 1.2, col: cr.isPlayer ? '#ffe27a' : '#ffd75e' });
    }
    G.fx.push({ x: dst.x, y: dst.y - 34, txt: dst.isDummy ? '木桩倒下 · 1秒后原地复活' : (dst.name + ' 被击败'), t: 1.4, col: '#ff8a7a' });
    /* v351 招魂幡不再因同伴阵亡叠层（仅保留重生时间缩短效果） */
    if (dst.isPlayer) SFX.die(dst);
    else if (hhRedHero(dst)) SFX.die(dst);
    else if (src && src.isPlayer) SFX.pick();
    try {
      MSLOG.log('battle', dst.isPlayer ? '我方英雄阵亡' : '英雄阵亡', { who: dst.name, pid: dst.netPid || '', team: dst.team,
        by: src ? (src.name || (src.owner && src.owner.name) || '') : '', byMe: (src && src.isPlayer) ? 1 : 0,
        t: Math.round((G.t || 0) * 10) / 10, x: Math.round(dst.x), y: Math.round(dst.y),
        q: G.net ? (G.net.role === 'host' ? (G.net.qSeq | 0) : (G.net.q | 0)) : 0 });
    } catch (e) {}
  } else {
    /* 测试地图的精英木桩：击杀正常给经验和 10 颗仙桃，1 秒后原地满血复活 */
    if (dst.isTestElite) {
      const cr0 = killCredit(src), dn0 = Math.max(0, Math.floor(dst.dropN || 10));
      if (cr0 && dn0 > 0) {
        const got0 = Math.round(gainPeach(cr0, dn0, true));
        if (got0 > 0 && cr0.isPlayer) G.fx.push({ x: cr0.x, y: cr0.y - 52, txt: '+' + got0 + ' 桃', t: 0.8, col: '#ffe27a' });
      }
      if (src && src.isHero) addXp(src, dst.xp);
      dst.respawnT = 1;
      G.fx.push({ x: dst.x, y: dst.y - 62, txt: '桃精倒下 · 1秒后原地复活', t: 1.2, col: '#d9b6ff' });
      if (src && src.isPlayer) SFX.pick();
      return;
    }
    // 小怪掉 2 颗（2 个小桃）、精英掉 10 颗（2 个大桃）：改成击杀后直接入袋，不落地
    const cr2 = killCredit(src), dn = Math.max(0, Math.floor(dst.dropN || 1));
    if (cr2 && dn > 0) {
      const got2 = Math.round(gainPeach(cr2, dn, true));
      if (got2 > 0 && cr2.isPlayer) G.fx.push({ x: cr2.x, y: cr2.y - 52, txt: '+' + got2 + ' 桃', t: 0.8, col: '#ffe27a' });
    }
    if (src && src.isHero) addXp(src, dst.xp);
    fabaoOnCreepKill(cr2, dst);
    /* v394：桃妖逐只独立计时——该只死亡时登记 25 秒后仅复活同一槽位；桃精仍走全局每 120 秒固定补缺 */
    if (!dst.elite && dst.isCreep && !dst.summoned && typeof dst.slot === 'number' && dst.slot >= 0) {
      if (!Array.isArray(G.creepRespawns)) G.creepRespawns = [];
      G.creepRespawns.push({ slot: dst.slot, t: CFG.creepRespawn });
    }
  }
}

/* ---------- 五行符 / 变化术 / 破云 ---------- */
function useRune(h, ax, ay) {
  if (!G.visCast && (!h.rune || !h.alive)) return;
  if (G.visCast && !h.alive) return;
  netVcast(h, 3, ax, ay, 'rune', h.rune);
  const t = h.rune; h.rune = null;
  let ux = ax - h.x, uy = ay - h.y; const d = Math.hypot(ux, uy) || 1; ux /= d; uy /= d;
  if (t === '金') { h.buffs.immT = 1.5; h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.2); setBuffSrc(h, 'imm', { rune: '金', name: '金符' }); }
  else if (t === '木') { h.buffs.woodT = 3; setBuffSrc(h, 'wood', { rune: '木', name: '木符' }); }
  else if (t === '水') {
    // v398：水符·踏浪飞翔：朝指定方向位移固定距离 280（speed 1000，可穿砖石障碍）；落点受地图边界钳制
    const dd = du(280);
    const ex = clamp(h.x + ux * dd, 30, WORLD - 30), ey = clamp(h.y + uy * dd, PY0 + 30, PY1 - 30);
    fxLine(h.x, h.y, ex, ey, '#6fd3ff', 0.26);
    startDash(h, ux, uy, dd, { speed: du(1000), dmg: 0, col: '#6fd3ff', radius: du(40), fly: true });
    G.fx.push({ x: ex, y: ey, r: 28, ring: true, t: 0.32, col: '#6fd3ff' });
  }
  else if (t === '火') { h.buffs.atkUp = Math.max(h.buffs.atkUp, 0.5); h.buffs.atkT = 6; setBuffSrc(h, 'atk', { rune: '火', name: '火符' }); }
  // v401：土符扔出💩，最多飞 480 距离（与方向走廊提示一致），超过后消失；伤害/眩晕/弹速不变
  else if (t === '土') { fireProj(h, ux, uy, h.atk * 3.4, { speed: du(640), color: '#c9a06a', stun: RUNE_TU_STUN, r: 24, maxD: du(480), poop: 1, buffSrc: { rune: '土', name: '土符' } }); }
  /* v400：五行符外在表现只在“使用后有效期间”显示——记一次性爆发与有效时长（纯视觉，不改判定/同步字段） */
  if (typeof runeUseFx === 'function') runeUseFx(h, t);
  G.fx.push({ x: h.x, y: h.y - 46, txt: t + '符', t: 0.9, col: RUNE_INFO[t].c });
  if (h.isPlayer) SFX.skill();
}
/* 变化术·仙鹤：化身为仙鹤 2 秒 —— 飞行形态，移速 +40%，无视砖石平台（可穿墙），驱散身下雷云 */
const CRANE_LEN = 2;
function useCrane(h, ax, ay) {
  if (!h.alive || (!G.visCast && h.craneCd > 0)) return;
  if (h.def && h.def.id === 'liushadawang' && liushaInRiver(h)) {
    if (h.isPlayer) toast('流沙中无法变身');
    return;
  }
  /* v329 玉如意：仙鹤持续 +1 秒（2→3 秒）、速度 +50%（1.4→1.5 倍）、冷却降低 40%；结束后再给 2 秒控制免疫 */
  const ruyi = fabaoActive(h, 'ruyi');
  const craneDur = CRANE_LEN + (ruyi ? 1 : 0);
  if (!G.visCast) h.craneCd = h.craneMax * (ruyi ? 0.60 : 1);
  netVcast(h, 4, ax, ay, 'crane');
  h.craneT = craneDur;
  h.buffs.cloudImm = Math.max(h.buffs.cloudImm, craneDur + 0.8);
  if (ruyi && typeof fabaoFxStart === 'function') fabaoFxStart(h, 'ruyi', 3.333);
  breakCloud(h.x, h.y, 240);
  /* v343 按参数表删除起手金光表现，仅保留原版起手音效 BattleAudio_Crane */
  const cgv = distGain(h.x, h.y);
  if (cgv > 0.02) play('crane', 0.60 * cgv, 400);
}
/* v343 按参数表删除落地金光表现，仅保留原版落地音效 BattleAudio_Crane */
function craneEndFx(h) {
  if (!h || !h.alive) return;
  const cgv = distGain(h.x, h.y);
  if (cgv > 0.02) play('crane', 0.46 * cgv, 400, 'craneDown');
}
function breakCloud() { /* 雷云已删除，保留空函数供技能调用 */ }
function cloudAt(x, y) {
  /* 雷云已删除：这里只剩“缩圈外”判定，圈外继续掉血压迫 */
  if (G.ringR > 0 && Math.hypot(x - 1200, y - 1200) > G.ringR) return true;
  return null;
}

