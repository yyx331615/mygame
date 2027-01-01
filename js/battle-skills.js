/* ============================================================
 * 夺桃像素版 · 功能模块：技能框架与拖拽施法输入
 * 文件：js/battle-skills.js
 * 最后修改：v392（BUILD 392 / 1.9.392，2026-12-26）
 * 本版本改动：v392 新增普攻距离白圈 drawBasicAtkRangeHint/atkRangeHintPing（按住常亮、轻点保留 0.38s 余辉）；v357 及以前原样保留
 * 说明：技能等级倍率、充能型技能、目标类型/施法距离、拖拽施法、取消按钮、全局拖动接管、施法指示、技能键入口
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 技能 ---------- */
/* 屏幕震动已按要求全局取消：shakeCam 保留为空函数，仅为了不改动各处调用点 */
function shakeCam(v, x, y) { /* 已取消 */ }
function skillShake(s) {
  if (!s) return 3;
  if (s.type === 'ult' || s.type === 'moonult' || s.type === 'big') return 7;
  if (s.type === 'stealth' || s.type === 'buff' || s.type === 'lifesteal' || s.type === 'atkspd') return 1.5;
  return (s.radius || 0) >= 120 ? 5 : 3.2;
}
function skillLv(h, i) { return (h.sklv && h.sklv[i]) || 0; }
/* 技能等级倍率：0 级 = 1.0（无加成），1~4 级 = 1.2 / 1.4 / 1.6 / 1.8（技能伤害加 20/40/60/80%） */
function skillLvMul(lv) {
  lv = Math.max(0, lv | 0);
  return lv <= 0 ? 1 : 1 + (SK_LV_BONUS[Math.min(SK_LVMAX, lv) - 1] || 0);
}
/* 特殊技能加点倍率：以参数表技能加点为准（如怨骨念珠 1/2/3 级 40%/40%/60%，4 级保留 60% 并增加念珠数量） */
function skillLvMulFor(s, lv) {
  lv = Math.max(0, lv | 0);
  if (s && s.lvPower === false) return 1;
  if (s && Array.isArray(s.lvMul) && lv > 0) return s.lvMul[Math.min(lv, s.lvMul.length) - 1] || 1;
  return skillLvMul(lv);
}
function skillCd(h, i) {
  const s = h.def.skills[i];
  let cd = s.cd;
  if (s && s.cdByLv && s.cdByLv.length) {
    const lv = skillLv(h, i);
    cd = lv > 0 ? s.cdByLv[Math.min(lv, s.cdByLv.length) - 1] : s.cd;
  }
  if (h.def && h.def.id === 'liushadawang') {
    if (i === 0 && liushaTalent(h) >= 2) cd = 5;      // 天赋2级·冲锋暴击：跃击冷却 6→5 秒
    if (i === 2 && liushaTalent(h) >= 5) cd = 20;     // 天赋5级·流沙刷新：流沙河冷却 24→20 秒
  }
  /* 小白龙·龙威：天赋4级 26→18 秒（原版 HasTalentID(352)） */
  if (h.def && h.def.id === 'xiaobailong' && i === 2 && xblTalent(h) >= 4) cd = s.cdTalent || 18;
  return cd * (h.cdMul || 1);   // 默认冷却不随等级变化；带 cdByLv 的技能按等级取冷却
}
/* ---------- 充能型技能（二郎神·三连斩：可蓄 3 次，每 6 秒回一层） ---------- */
function skMaxChg(s) { return (s && s.charges) || 0; }
function canCast(h, i) {
  const s = h && h.def && h.def.skills[i];
  if (!s) return false;
  if (s.charges) return !!(h.skChg && (h.skChg[i] | 0) > 0);
  /* 白象王·旋枪：落地后只要旋枪还在场（state=2），无视冷却允许点击收回 */
  if (h.def && h.def.id === 'baixiangwang' && i === 2 && h.bxSpear) return h.bxSpear.state === 2;
  return !(h.cds && h.cds[i] > 0);
}
/* v284：二郎神天眼追魂飞行中允许释放另外两个英雄技能；技能实际出手时再中断追魂。 */
function huntBlocksSkillCast(h, i) {
  if (!(h && h.huntT > 0)) return false;
  return !(h.def && h.def.id === 'yangjian' && (i === 0 || i === 1));
}
function interruptHuntBySkill(h, i) {
  if (h && h.huntT > 0 && h.def && h.def.id === 'yangjian' && (i === 0 || i === 1)) {
    h.huntT = 0;
    h.hunt = null;
  }
}
function spendSkill(h, i) {
  const s = h.def.skills[i];
  if (!s) return;
  /* 白象王·旋枪收回：不重置冷却（落地期间冷却照常走） */
  if (h.def && h.def.id === 'baixiangwang' && i === 2 && h.bxSpear && h.bxSpear.state === 2) return;
  if (s.charges) {
    h.skChg[i] = Math.max(0, (h.skChg[i] | 0) - 1);
    if (h.skChg[i] < skMaxChg(s) && !(h.skChgT[i] > 0)) h.skChgT[i] = 0.0001;
  } else h.cds[i] = skillCd(h, i);
}
function tickCharges(h, dt) {
  if (!h || !h.skChg) return;
  const sk = h.def.skills;
  for (let i = 0; i < sk.length; i++) {
    const mx = skMaxChg(sk[i]); if (!mx) continue;
    if ((h.skChg[i] | 0) >= mx) { h.skChgT[i] = 0; continue; }
    h.skChgT[i] = (h.skChgT[i] || 0) + dt;
    if (h.skChgT[i] >= skillCd(h, i)) { h.skChgT[i] = 0; h.skChg[i] = (h.skChg[i] | 0) + 1; }
  }
}
function aimPoint(h) {
  if (P.on && performance.now() / 1000 - P.at < 3) return { x: P.x, y: P.y };
  const t = nearestFoe(h, h.range + du(200));
  if (t) return { x: t.x, y: t.y };
  return { x: h.x + h.face * du(240), y: h.y };
}
/* ---------- 位移技能的拖拽施法（技能键按住拖方向 → 松手朝该方向位移；轻点朝面朝方向） ---------- */
let AIM = null;   // {mode:'skill'|'rune', i, x0,y0,lx,ly, ux,uy, moved, id}
/* v392 普攻距离范围：按下/点击普攻时显示白色攻击距离圈；按住常亮，轻点后保留短暂余辉 */
let ATK_RANGE_HINT_UNTIL = 0;
function atkRangeHintPing(ms){ ATK_RANGE_HINT_UNTIL = Date.now() + (ms == null ? 380 : ms); }
/* 统一规则：所有「指定方向 / 指定落点」的技能都走「按住技能键拖出一个坐标 → 松手释放」，
   轻点则朝英雄面朝方向释放。拖动得到的是**一个世界坐标**，技能再按自身设定解释它：
   · aim:'dir'   → 朝这个坐标的「方向」释放（喷火、月光冲击波、七星剑、散射/追踪箭、突进）
   · aim:'point' → 在这个坐标处「落点」释放（真火灵弹、毒液、发球、画圈、奔月瞬移） */
function isAimSkill(i) {
  const me = G && G.heroes[0];
  const s = me && me.def.skills[i];
  if (!s) return false;
  // aim 来自原版 TbSkill.TargetType：3=指定落点 / 5=指定方向 / 12=扇形散射 / 8=火球
  // 6=单位目标、0=无目标、9=锁定追击 → 保持点按，交给自动索敌
  // 位移类（dash/charm/combo）一律拖拽，这是本作额外的手感要求
  return !!s.aim || s.type === 'dash' || s.type === 'charm' || s.type === 'combo';
}
/* 技能的目标类型：'dir' 朝方向 / 'point' 朝落点。没写 aim 的按技能机制自动归类 */
function aimModeOf(s) {
  if (!s) return 'dir';
  if (s.aim === 'dir' || s.aim === 'point') return s.aim;
  if (s.self) return 'dir';                        // 以自身为中心，没有落点可指
  if (s.type === 'aoe' || s.type === 'zone') return 'point';
  if (s.type === 'charm') return 'point';          // 瞬移类：跳到指定坐标
  return 'dir';                                    // 直线/喷火/弹道/散射/突进都吃方向
}
/* 落点类技能的最大施法距离（拖出射程外按射程截断，不会甩到天边）
   v357：小白龙·龙突的终式（xblFinaleReady(h, 1)）落点射程读另一档配置 strongRange（s.range 是普通式射程）。
   以前只读 s.range，终式虽然按 strongRange 算了层数/速度，实际被截到普通式射程；这里只决定读哪一档，不改任何数值 */
function aimRangeOf(s, h) {
  if (s && s.type === 'xblDash' && s.strongRange && h && typeof xblFinaleReady === 'function' && xblFinaleReady(h, 1)) return s.strongRange;
  return (s && (s.range || s.dist || s.length)) || du(260);
}
/* 方向类技能的拖动射程圈半径：严格取技能自身长度（突进取 dist，直线/喷火/飞剑取 length，三连突取总位移） */
function dirRangeOf(s) {
  if (!s) return du(260);
  if (s.type === 'combo') return (s.dist || du(110)) * (s.steps || 3);
  return s.dist || s.length || s.range || du(260);
}
/* 当前拖拽对应的世界落点：point 类保留拖出来的距离，dir 类只取方向、距离用技能自身射程 */
function aimTarget(a) {
  const me = G && G.heroes[0];
  if (!me) return { x: 0, y: 0, ux: 1, uy: 0, d: 0, dm: 'dir', maxR: 260 };
  const isXblAtk = a.mode === 'xblAtk';
  const s = (a.mode === 'rune' || isXblAtk) ? null : me.def.skills[a.i];
  const dm = isXblAtk ? 'dir' : ((a.mode === 'rune') ? 'dir' : aimModeOf(s));
  let dx = a.dx || 0, dy = a.dy || 0, L = Math.hypot(dx, dy);
  if (L < 0.5) { dx = (me.face >= 0 ? 1 : -1); dy = 0; L = 1; }   // 没拖动 → 朝面向方向
  const ux = dx / L, uy = dy / L;
  let maxR;
  if (isXblAtk) maxR = du(267);                      // 龙斩矩形长 8 格（267 距离）
  else if (a.mode === 'rune') maxR = (a.rn === '土') ? du(480) : du(280);
  else if (dm === 'point') maxR = aimRangeOf(s, me);
  else maxR = dirRangeOf(s);
  // v398：水符与土符都只吃「方向」（水符位移固定 280）：落点不按地图边界截断，免得贴着边缘拖时方向被拉歪
  const noClip = (a.mode === 'rune');
  // 轻点（没拖动）：没有起始目标时，落点类自动索敌到最近目标；方向类/五行符朝面向走满射程
  if (!a.dragged && !(a.bx || a.by)) {
    if (dm === 'point' && a.mode !== 'rune') {
      const p = aimPoint(me);
      const px = p.x - me.x, py = p.y - me.y, pl = Math.hypot(px, py) || 1;
      const pd = Math.min(pl, maxR);
      return { x: clamp(me.x + px / pl * pd, 30, WORLD - 30), y: clamp(me.y + py / pl * pd, PY0 + 30, PY1 - 30),
               ux: px / pl, uy: py / pl, d: pd, dm: dm, maxR: maxR };
    }
    const qx = me.x + ux * maxR, qy = me.y + uy * maxR;
    return { x: noClip ? qx : clamp(qx, 30, WORLD - 30), y: noClip ? qy : clamp(qy, PY0 + 30, PY1 - 30),
             ux: ux, uy: uy, d: maxR, dm: dm, maxR: maxR };
  }
  const d = (dm === 'point') ? Math.min(L, maxR) : maxR;
  const qx2 = me.x + ux * d, qy2 = me.y + uy * d;
  return { x: noClip ? qx2 : clamp(qx2, 30, WORLD - 30), y: noClip ? qy2 : clamp(qy2, PY0 + 30, PY1 - 30),
           ux: ux, uy: uy, d: d, dm: dm, maxR: maxR };
}
function aimReady(me) {
  return !!(me && me.alive && G && G.on && !G.over && !G.paused);
}
/* 拖动施法的「起始拖动点」：最近的敌方英雄 → 最近的怪物 → 都没有就退回英雄自身（返回 null） */
const AIM_ANCHOR_R = 1200;
function aimAnchor(me) {
  const h = nearestEnemyHero(me, AIM_ANCHOR_R);
  if (h) return { x: h.x, y: h.y };
  const c = nearestCreep(me, AIM_ANCHOR_R);
  if (c) return { x: c.x, y: c.y };
  return null;
}
/* ---------- 拖动施法的「取消」按钮（右上角）：拖进圈里松手 = 不放 ---------- */
function cancelBtnEl() { return document.getElementById('aimCancel'); }
function cancelShow(on) {
  const c = cancelBtnEl(); if (!c) return;
  c.classList.toggle('on', !!on);
  if (!on) c.classList.remove('hot');
}
function cancelHit(cx, cy) {
  const c = cancelBtnEl();
  if (!c) return false;
  if (!c.classList.contains('on')) return false;
  const r = c.getBoundingClientRect();
  if (!r || !r.width) return false;
  const pad = 8;                                   // 稍微放宽一点，手指够得着
  return cx >= r.left - pad && cx <= r.right + pad && cy >= r.top - pad && cy <= r.bottom + pad;
}
function aimStart(i, ev, el, mode) {
  const me = G && G.heroes[0];
  if (!aimReady(me)) return;
  if (mode === 'xblAtk') {
    /* 小白龙：普攻键其实是原版槽位0「龙斩」——6 秒冷却的方向矩形技能，同样按住拖方向→松手释放 */
    if (!xblIs(me) || (me.xblAtkCd || 0) > 0) return;
    if (me.buffs.immT > 0 || me.buffs.stunT > 0 || me.buffs.rootT > 0 || me.castT > 0 || me.dashT > 0) return;
  } else if (mode === 'rune') { if (me.rune !== '水' && me.rune !== '土') return; }
  else if (!canCast(me, i) || me.craneT > 0) return;
  if (mode !== 'xblAtk' && (me.buffs.immT > 0 || me.castT > 0 || me.dashT > 0)) return;
  if (mode !== 'xblAtk' && huntBlocksSkillCast(me, i)) return;
  // 起始拖动点默认落在最近目标身上（方向/落点都从它开始拖）
  const an = aimAnchor(me);
  let bx = 0, by = 0;
  if (an) {
    bx = an.x - me.x; by = an.y - me.y;
    if (Math.hypot(bx, by) < 6) { bx = 0; by = 0; }      // 目标贴脸：直接按面朝走
  }
  if (bx || by) me.face = bx >= 0 ? 1 : -1;
  AIM = { mode: mode || 'skill', i: i,
          rn: (mode === 'rune') ? me.rune : null,   // v398 符文类型：水＝方向固定距离位移，土＝方向走廊（不带瞬移感）
          x0: ev.clientX, y0: ev.clientY, lx: ev.clientX, ly: ev.clientY,
          ux: me.face >= 0 ? 1 : -1, uy: 0,
          bx: bx, by: by,                       // 起始向量的世界坐标（目标位 → 英雄的原点）
          auto: !!(bx || by),                   // true=还没真正拖动，落点一直贴在目标身上
          dx: bx || (me.face >= 0 ? 1 : -1), dy: by,   // 当前世界向量（含长度）：落点类靠它定位
          dragged: false, moved: false, id: ev.pointerId, tid: null, ptr: false };
  try { if (el && el.setPointerCapture) el.setPointerCapture(ev.pointerId); } catch (e) {}
  if (me.isPlayer) SFX.pick();
  cancelShow(true);                                // 拖起来才出现取消按钮
}
/* 屏幕拖拽向量 → 世界向量（英雄静止或移动时算法完全一致，不依赖面朝/朝向）
   v361：屏幕 1px 对应的世界距离 = (VW / ZOOM) / APPW（VW/VH 是画布逻辑像素，不是世界像素；VIEW_W≠VW 时必须除以 ZOOM，
   否则视野放大后拖拽会按 ZOOM 倍过快，落点对不上手指）。等价于按 VIEW_W / APPW 换算。
   AIM_GAIN：指示器/落点的移动速度 = 手指速度 × 2 × 灵敏度（拖一小段就能甩到远处） */
const AIM_GAIN = 2;
function aimVec(cx, cy) {
  const p0 = toApp(AIM.x0, AIM.y0), p1 = toApp(cx, cy);
  /* v309：控制面板「基础设置 · 灵敏度」50%~200%，默认 100% 与原来完全一致 */
  const sens = (typeof SAVE !== 'undefined' && typeof SAVE.sens === 'number') ? Math.max(50, Math.min(200, SAVE.sens)) / 100 : 1;
  const g = AIM_GAIN * sens;
  const dx = (p1[0] - p0[0]) / APPW * (VW / ZOOM) * g;
  const dy = (p1[1] - p0[1]) / APPH * (VH / ZOOM) * g;
  return [dx, dy];
}
function aimMove(ev) {
  if (!AIM) return;
  if (ev.pointerId !== undefined && ev.pointerId !== null && ev.pointerId !== AIM.id) return;
  if (!ev._t) AIM.ptr = true;   // 指针事件已正常送达，触摸兜底不再插手（防止摇杆那根手指串味）
  const cx = ev.clientX || AIM.lx, cy = ev.clientY || AIM.ly;
  AIM.lx = cx; AIM.ly = cy;
  /* 取消：指针压到右上角的取消圈上（松手就不放这个技能） */
  const wasCancel = !!AIM.cancel;
  AIM.cancel = cancelHit(cx, cy);
  const cb = cancelBtnEl();
  if (cb) cb.classList.toggle('hot', AIM.cancel);
  if (AIM.cancel && !wasCancel && G && G.heroes[0] && G.heroes[0].isPlayer) SFX.pick();
  const sd = Math.hypot(cx - AIM.x0, cy - AIM.y0);
  if (sd < 6) return;
  // 手指还没真正动起来时，落点继续贴着自动锁定的目标；一旦拖开 12px 就完全交给手指
  if (AIM.auto && sd < 12) return;
  const v = aimVec(cx, cy), L = Math.hypot(v[0], v[1]);
  if (L < 0.5) return;
  AIM.auto = false;
  AIM.dx = v[0]; AIM.dy = v[1];                 // 原始世界向量：落点类技能按它换算坐标
  AIM.ux = v[0] / L; AIM.uy = v[1] / L;
  AIM.dragged = AIM.moved = true;
  const me = G && G.heroes[0];
  if (me && me.alive) me.face = AIM.ux >= 0 ? 1 : -1;
  if (ev.cancelable && ev.preventDefault) ev.preventDefault();
}
function aimEnd(ev) {
  if (!AIM) return;
  if (ev && ev.pointerId !== undefined && ev.pointerId !== null && ev.pointerId !== AIM.id) return;
  if (ev && (ev.clientX || ev.clientY)) aimMove(ev);
  const a = AIM; AIM = null;
  cancelShow(false);
  if (a.cancel) {                                // 拖进取消圈：不放了，冷却/充能都不动
    if (G && G.heroes[0] && G.heroes[0].isPlayer) SFX.pick();
    return;
  }
  const me = G && G.heroes[0];
  if (!aimReady(me)) return;
  const t = aimTarget(a);                       // 拖动得到的世界坐标（已经按技能射程截断）
  const isGuest = !!(G.net && G.net.role === 'guest');
  if (a.mode === 'rune') {
    if (!me.rune) return;
    /* 副机：五行符也只发指令，主机结算；本地不自己放（否则会抢在主机前面分叉） */
    if (isGuest) { netToHost({ t: 'cast', i: 3, ax: Math.round(t.x), ay: Math.round(t.y) }); SFX.pick(); return; }
    useRune(me, t.x, t.y);
    return;
  }
  if (a.mode === 'xblAtk') {
    /* 小白龙·龙斩：方向由松开时的拖动向量决定，轻点朝面朝方向/自动索敌方向 */
    if (!xblIs(me) || (me.xblAtkCd || 0) > 0 || me.buffs.immT > 0 || me.buffs.stunT > 0 || me.buffs.rootT > 0) return;
    me.face = t.x >= me.x ? 1 : -1;
    if (isGuest) {
      me.xblAtkCd = 6 * (me.cdMul || 1);
      me.atkAnim = ATK_ANIM; startAct(me, 'atk');
      SFX.atk(me); xblVoice(me, 1);
      guestSendCast(5, t.x, t.y);
      return;
    }
    xblCastSlash(me, t.ux, t.uy, false);
    return;
  }
  const s2 = me.def.skills[a.i];
  if (!s2) return;
  if (!canCast(me, a.i) || me.craneT > 0 || me.buffs.immT > 0) return;
  /* 副机：拖拽施法也必须走「发指令给主机」，绝不能本地 castSkill——
     本地跑 castSkill 会把自己的 castT 顶住不归零（副机不跑 tickCast），之后所有技能都被拒 */
  if (isGuest) {
    guestSendCast(a.i, t.x, t.y);
    me.face = (t.x >= me.x) ? 1 : -1;
    const w = s2.wind || 0;
    /* 本地预演冷却：松手就转，主机慢包来了再校准（主机若拒绝会把它拉回 0） */
    if (s2.charges) me.skChg[a.i] = Math.max(0, (me.skChg[a.i] | 0) - 1);
    else if (!(me.def.id === 'baixiangwang' && a.i === 2 && me.bxSpear && me.bxSpear.state === 2)) me.cds[a.i] = skillCd(me, a.i) + w;
    /* 三连斩：位移是确定性的，副机本地先用同样的速度冲一遍（不掉血，伤害由主机结算） */
    if (s2.type === 'triDash') {
      const gdx = t.x - me.x, gdy = t.y - me.y, gd = Math.hypot(gdx, gdy) || 1;
      startDash(me, gdx / gd, gdy / gd, Math.min(gd, s2.dist || du(330)),
        { speed: s2.speed || du(1000), dmg: 0, col: s2.color, radius: s2.radius || du(52) });
    }
    if (w > 0.02) { me.castT = w; me.castMax = w; me.castIdx = a.i; SFX.charge(me, a.i); }
    else SFX.pick();
    return;
  }
  castSkill(me, a.i, t.x, t.y);
}
function aimCancel() { AIM = null; cancelShow(false); }

/* ---------- 二郎神三技能：敌方英雄头像选择器 ----------
   点一下技能键 → 技能圈正上方横排弹出所有敌方英雄头像；再点头像就直接飞过去；
   点头像以外的地方 / 再点一次技能键 = 收起，不浪费冷却 */
let HUNT = null;
function huntPickOpen(ev, btnEl) {
  const me = G && G.heroes[0];
  if (!me || !aimReady(me)) return;
  if (!canCast(me, 2) || me.craneT > 0 || me.buffs.immT > 0 || me.castT > 0) return;
  if (HUNT) { huntPickClose(); return; }              // 再点一次收起
  const foes = G.heroes.filter(o => o !== me && o.team !== me.team && o.alive && !(typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, me)));   /* v422：隐身敌人不进追魂头像列表 */
  if (!foes.length) {
    G.fx.push({ x: me.x, y: me.y - 46, txt: '无目标', t: 0.8, col: '#ffb0b0' });
    return;
  }
  const box = document.getElementById('huntPick'), stage = document.getElementById('stage');
  if (!box || !stage) return;
  box.innerHTML = '';
  const sr = stage.getBoundingClientRect();
  const br = (btnEl || (me.skillEls && me.skillEls[2])).getBoundingClientRect();
  const cx = br.left + br.width / 2 - sr.left, cy = br.top + br.height / 2 - sr.top;
  /* 头像比技能圈小一圈（约 0.62 倍），4 个并排也排得开；整行按组居中并夹在屏幕内，避免逐个夹边互相压住 */
  const btnSz = Math.max(46, Math.round(Math.min(br.width || 80, br.height || 80)));
  const sz = Math.max(34, Math.round(btnSz * 0.62));
  const gap = sz + 4;
  const items = [], n = foes.length, totW = (n - 1) * gap;
  const py = cy - br.height / 2 - sz / 2 - 6;         // 技能圈正上方一行，紧贴按钮上沿
  const x0 = clamp(cx - totW / 2, sz / 2 + 4, Math.max(sz / 2 + 4, APPW - sz / 2 - 4 - totW));
  foes.forEach((o, k) => {
    const el = document.createElement('div');
    el.className = 'hp-hero';
    el.style.width = sz + 'px'; el.style.height = sz + 'px';
    el.innerHTML = '<img src="' + (HERO_SPR[o.def.id] || '') + '" alt="">' +
      '<u style="font:' + Math.max(8, Math.round(sz * 0.18)) + 'px/1.25 system-ui">' + o.def.name + '</u>';
    el.style.left = (x0 + k * gap) + 'px';
    el.style.top = clamp(py, sz / 2 + 4, APPH - sz / 2 - 4) + 'px';
    /* 点头像 = 直接锁定它飞过去（按下即选，不等松手，手感更快） */
    el.addEventListener('pointerdown', function (ev2) {
      ev2.preventDefault(); ev2.stopPropagation();
      huntPickChoose(k);
    });
    box.appendChild(el);
    items.push({ el: el, foe: o });
  });
  box.classList.add('on');
  HUNT = { items: items, sel: -1, box: box };
  if (me.isPlayer) SFX.pick();
}
function huntPickClose() {
  const st = HUNT; HUNT = null;
  if (st && st.box) { st.box.classList.remove('on'); st.box.innerHTML = ''; }
  return st;
}
function huntPickChoose(k) {
  if (!HUNT) return;
  const it = HUNT.items[k];
  huntPickClose();
  const me = G && G.heroes[0];
  if (!it || !me || !aimReady(me)) return;
  const foe = it.foe;
  if (!foe || !foe.alive) return;
  if (G.net && G.net.role === 'guest') {
    guestSendCast(2, foe.x, foe.y);
    me.face = foe.x >= me.x ? 1 : -1;
    // 本地立刻按 spendSkill 的规则记账，别等主机快照回来才进冷却（否则能连点狂发）
    const s2 = me.def.skills[2] || {};
    if (s2.charges) {
      if (me.skChg) me.skChg[2] = Math.max(0, (me.skChg[2] | 0) - 1);
      if (me.skChgT && (me.skChg[2] | 0) < (s2.charges | 0) && !(me.skChgT[2] > 0)) me.skChgT[2] = 0.0001;
    } else me.cds[2] = skillCd(me, 2);
    return;
  }
  castSkill(me, 2, foe.x, foe.y);
}
/* 点空白处收起（点在技能簇上交给按钮自己处理，避免刚弹出就被关掉） */
(function () {
  if (typeof addEventListener !== 'function') return;
  addEventListener('pointerdown', function (ev) {
    if (!HUNT) return;
    const t = ev.target;
    if (t && t.closest && (t.closest('.hp-hero') || t.closest('#skills'))) return;
    huntPickClose();
  }, true);
})();
/* 全局接管拖动：手指/鼠标滑出按钮也能松手施放；pointercancel 一律按“松手”处理，不会再吞技能 */
(function () {
  if (typeof addEventListener !== 'function') return;
  addEventListener('pointermove', function (ev) { if (AIM) aimMove(ev); }, { capture: true, passive: false });
  addEventListener('pointerup', function (ev) { if (AIM) aimEnd(ev); }, true);
  addEventListener('pointercancel', function (ev) { if (AIM) aimEnd(ev); }, true);
  // 离开技能键按下点后紧跟的 touchstart，就是施法那根手指
  addEventListener('touchstart', function (ev) {
    if (!AIM || AIM.tid != null) return;
    const cs = ev.changedTouches || []; let best = null, bd = 1e9;
    for (let k = 0; k < cs.length; k++) {
      const t = cs[k], d = Math.hypot(t.clientX - AIM.x0, t.clientY - AIM.y0);
      if (d < bd) { bd = d; best = t; }
    }
    AIM.tid = best ? best.identifier : null;
  }, { capture: true, passive: true });
  addEventListener('touchmove', function (ev) {
    if (!AIM || AIM.ptr) return;                    // 指针事件正常时不用兜底
    const ts = ev.touches || []; if (!ts.length) return;
    let t = null;
    for (let k = 0; k < ts.length; k++) if (ts[k].identifier === AIM.tid) { t = ts[k]; break; }
    if (!t) t = ts[ts.length - 1];                   // 认不出时取最新按下的手指
    if (!t) return;
    aimMove({ clientX: t.clientX, clientY: t.clientY, pointerId: AIM.id, cancelable: true, _t: 1,
              preventDefault: function () { ev.preventDefault(); } });
  }, { capture: true, passive: false });
  addEventListener('touchend', function (ev) {
    if (!AIM) return;
    const cs = ev.changedTouches || []; let hit = null;
    for (let k = 0; k < cs.length; k++) if (cs[k].identifier === AIM.tid) { hit = cs[k]; break; }
    if (!hit) return;                                // 摇杆那根手指抬起 → 不影响施法
    aimEnd({ clientX: hit.clientX, clientY: hit.clientY, pointerId: AIM.id });
  }, true);
  addEventListener('touchcancel', function (ev) {
    if (!AIM) return;
    const cs = ev.changedTouches || [];
    if (cs.length && AIM.tid != null) {
      let hit = null;
      for (let k = 0; k < cs.length; k++) if (cs[k].identifier === AIM.tid) { hit = cs[k]; break; }
      if (!hit) return;
    }
    aimEnd(null);
  }, true);
})();
/* 拖拽施法指示：方向型统一画「固定宽度的走廊光带 + 箭头」（不随技能实际效果宽度变化），落点型画「到落点的虚线 + 落点范围圈」 */
/* v392 普攻白圈：以自身为圆心、实际普攻距离 atkRangeOf(me) 为半径；小白龙普攻槽为龙斩方向技能，沿用其蓝色拖拽指示 */
function drawBasicAtkRangeHint() {
  const me = G && G.heroes[0];
  if (!me || !me.alive || !G.on || G.over) return;
  if (typeof xblIs === 'function' && xblIs(me)) return;
  const holding = (typeof atkHold !== 'undefined' && atkHold);
  const tapLeft = ATK_RANGE_HINT_UNTIL - Date.now();
  if (!holding && tapLeft <= 0) return;
  const rad = atkRangeOf(me);
  if (!(rad > 0)) return;
  const fade = holding ? 1 : clamp(tapLeft / 380, 0, 1);
  X.save();
  X.globalCompositeOperation = 'lighter';
  /* v393：白圈整体略微淡化（光晕/填充/主圈/外虚线 alpha 约降到原来的 70%~78%，线宽同步收细一档） */
  X.strokeStyle = 'rgba(255,255,255,' + (0.14 * fade).toFixed(3) + ')';
  X.lineWidth = 8;
  X.beginPath(); X.arc(me.x, me.y, rad, 0, 6.2832); X.stroke();
  X.globalCompositeOperation = 'source-over';
  X.fillStyle = 'rgba(255,255,255,' + (0.038 * fade).toFixed(3) + ')';
  X.beginPath(); X.arc(me.x, me.y, rad, 0, 6.2832); X.fill();
  X.strokeStyle = 'rgba(255,255,255,' + (0.78 * fade).toFixed(3) + ')';
  X.lineWidth = 2.3;
  X.beginPath(); X.arc(me.x, me.y, rad, 0, 6.2832); X.stroke();
  X.strokeStyle = 'rgba(255,255,255,' + (0.36 * fade).toFixed(3) + ')';
  X.lineWidth = 1.2;
  X.setLineDash([6, 9]); X.lineDashOffset = -(G.t || 0) * 36;
  X.beginPath(); X.arc(me.x, me.y, rad + 5, 0, 6.2832); X.stroke();
  X.setLineDash([]);
  X.restore();
}
function drawAimHint() {
  drawBasicAtkRangeHint();
  if (!AIM) return;
  const me = G && G.heroes[0]; if (!me || !me.alive) return;
  const isRune = AIM.mode === 'rune';
  const s2 = isRune ? null : (AIM.mode === 'xblAtk' ? { aim: 'dir', color: '#8fdcff' } : me.def.skills[AIM.i]);
  if (!isRune && !s2) return;
  const t = aimTarget(AIM);
  const col = isRune ? (AIM.rn === '土' ? '#c9a06a' : '#7fdfff') : (s2.color || '#cfe4ff');
  const ang = Math.atan2(t.y - me.y, t.x - me.x);
  const ox = me.x, oy = me.y - 10;                     // 光带/虚线起点抬高一点，从胸口出去
  const tx = t.x, ty = t.y;                            // 落点/方向尽头：已按射程与地图边界截断
  X.save();
  // 射程圈：拖动后才出现（先铺辉光再压实线，天空那种亮底上也不会糊掉）
  if (AIM.dragged) {
    X.globalCompositeOperation = 'lighter';
    X.strokeStyle = hexA(col, 0.15); X.lineWidth = 7;
    X.beginPath(); X.arc(me.x, me.y, t.maxR, 0, 6.2832); X.stroke();
    X.globalCompositeOperation = 'source-over';
    X.strokeStyle = hexA(col, 0.45); X.lineWidth = 1.8;
    X.setLineDash([6, 10]); X.lineDashOffset = -G.t * 40;
    X.beginPath(); X.arc(me.x, me.y, t.maxR, 0, 6.2832); X.stroke();
    X.setLineDash([]);
  }
  if (!isRune && s2.self && s2.type === 'blade') {
    // 以自身为中心的刀阵：脚下画一个等于实际伤害范围的圈，点一下即放
    const rad0 = s2.radius || du(120);
    X.globalCompositeOperation = 'source-over';
    X.fillStyle = hexA(col, 0.16);
    X.beginPath(); X.arc(me.x, me.y, rad0, 0, 6.2832); X.fill();
    X.globalCompositeOperation = 'lighter';
    X.strokeStyle = hexA(col, 0.22); X.lineWidth = 9;
    X.beginPath(); X.arc(me.x, me.y, rad0, 0, 6.2832); X.stroke();
    X.globalCompositeOperation = 'source-over';
    X.strokeStyle = hexA(col, 0.95); X.lineWidth = 2.6;
    X.beginPath(); X.arc(me.x, me.y, rad0, 0, 6.2832); X.stroke();
    X.strokeStyle = hexA(col, 0.5); X.lineWidth = 1.6;
    X.beginPath(); X.arc(me.x, me.y, rad0 * (0.97 + Math.sin(G.t * 7) * 0.03), 0, 6.2832); X.stroke();
    X.restore();
    return;
  }
  if (t.dm === 'dir') {
    // ① 指定方向：所有技能共用同一条固定宽度走廊，不跟随技能实际效果宽度（效果宽度只作用于释放后的光带/剑气）
    const wid = 22;
    /* v374：去掉整条走廊的 lighter 大宽描边（改为同色半透明普通描边，视觉差异极小），后续描边合并路径 */
    X.strokeStyle = hexA(col, 0.10); X.lineWidth = wid + 16; X.lineCap = 'butt';
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    const bg = X.createLinearGradient(ox, oy, tx, ty);
    bg.addColorStop(0, hexA(col, 0.14)); bg.addColorStop(0.7, hexA(col, 0.34)); bg.addColorStop(1, hexA(col, 0.55));
    X.strokeStyle = bg; X.lineWidth = wid; X.lineCap = 'butt';
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    // 走廊两条边线：先压一道暗底再上本色，浅色技能在亮天空上也看得清
    const nx = -Math.sin(ang), ny = Math.cos(ang), hwx = wid / 2;
    /* v374：两侧边线各并成 1 条路径 1 次 stroke（原来是每边各 1 次，共 4 次） */
    X.strokeStyle = 'rgba(6,12,22,.30)'; X.lineWidth = 4.5;
    X.beginPath();
    X.moveTo(ox - nx * hwx, oy - ny * hwx); X.lineTo(tx - nx * hwx, ty - ny * hwx);
    X.moveTo(ox + nx * hwx, oy + ny * hwx); X.lineTo(tx + nx * hwx, ty + ny * hwx);
    X.stroke();
    X.strokeStyle = hexA(col, 0.95); X.lineWidth = 2.2;
    X.beginPath();
    X.moveTo(ox - nx * hwx, oy - ny * hwx); X.lineTo(tx - nx * hwx, ty - ny * hwx);
    X.moveTo(ox + nx * hwx, oy + ny * hwx); X.lineTo(tx + nx * hwx, ty + ny * hwx);
    X.stroke();
    // 中轴亮线（暗底 + 本色）+ 流动虚线
    X.strokeStyle = 'rgba(6,12,22,.28)'; X.lineWidth = 6;
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    X.strokeStyle = hexA(col, 0.95); X.lineWidth = 3.4;
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    X.strokeStyle = 'rgba(255,255,255,.92)'; X.lineWidth = 2;
    X.setLineDash([7, 13]); X.lineDashOffset = -G.t * 90;
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    X.setLineDash([]);
    // 方向箭头
    const ah = Math.min(28, Math.max(15, wid * 0.5));
    X.strokeStyle = 'rgba(6,12,22,.30)'; X.lineWidth = 7; X.lineCap = 'round';
    X.beginPath();
    X.moveTo(tx - Math.cos(ang - 0.5) * ah, ty - Math.sin(ang - 0.5) * ah);
    X.lineTo(tx, ty);
    X.lineTo(tx - Math.cos(ang + 0.5) * ah, ty - Math.sin(ang + 0.5) * ah);
    X.stroke();
    X.strokeStyle = hexA(col, 1); X.lineWidth = 4;
    X.beginPath();
    X.moveTo(tx - Math.cos(ang - 0.5) * ah, ty - Math.sin(ang - 0.5) * ah);
    X.lineTo(tx, ty);
    X.lineTo(tx - Math.cos(ang + 0.5) * ah, ty - Math.sin(ang + 0.5) * ah);
    X.stroke();
    // 英雄脚下的小环，标出“从这里出发”
    X.strokeStyle = hexA(col, 0.55); X.lineWidth = 2;
    X.beginPath(); X.ellipse(me.x, me.y, 31, 13, 0, 0, 6.2832); X.stroke();
  } else {
    // ② 指定落点：英雄 → 落点虚线，落点处画出技能真实范围（圈多大就打多大）
    const rad = isRune ? 44 : (s2.radius || du(40));
    X.globalCompositeOperation = 'source-over';
    X.strokeStyle = hexA(col, 0.7); X.lineWidth = 2;
    X.setLineDash([8, 12]); X.lineDashOffset = -G.t * 70;
    X.beginPath(); X.moveTo(ox, oy); X.lineTo(tx, ty); X.stroke();
    X.setLineDash([]);
    X.fillStyle = hexA(col, 0.18);
    X.beginPath(); X.arc(tx, ty, rad, 0, 6.2832); X.fill();
    X.globalCompositeOperation = 'lighter';
    X.strokeStyle = hexA(col, 0.22); X.lineWidth = 9;
    X.beginPath(); X.arc(tx, ty, rad, 0, 6.2832); X.stroke();
    X.globalCompositeOperation = 'source-over';
    X.strokeStyle = 'rgba(6,12,22,.32)'; X.lineWidth = 5.5;
    X.beginPath(); X.arc(tx, ty, rad, 0, 6.2832); X.stroke();
    X.strokeStyle = hexA(col, 0.98); X.lineWidth = 2.6;
    X.beginPath(); X.arc(tx, ty, rad, 0, 6.2832); X.stroke();
    X.strokeStyle = hexA(col, 0.5); X.lineWidth = 1.6;
    X.beginPath(); X.arc(tx, ty, rad * (0.97 + Math.sin(G.t * 7) * 0.03), 0, 6.2832); X.stroke();
    // 落点圆心十字 + 亮点
    X.strokeStyle = hexA(col, 1); X.lineWidth = 2;
    X.beginPath();
    X.moveTo(tx - 11, ty); X.lineTo(tx + 11, ty);
    X.moveTo(tx, ty - 11); X.lineTo(tx, ty + 11); X.stroke();
    X.fillStyle = 'rgba(255,255,255,.95)';
    X.beginPath(); X.arc(tx, ty, 3.4, 0, 6.2832); X.fill();
    // 瞬移类：起点画双重圆当起跳台，落点加虚影
    if (!isRune && s2.type === 'charm') {
      X.strokeStyle = hexA(col, 0.6); X.lineWidth = 2;
      X.beginPath(); X.arc(me.x, me.y, 30, 0, 6.2832); X.stroke();
      X.beginPath(); X.arc(me.x, me.y, 17, 0, 6.2832); X.stroke();
      X.fillStyle = hexA(col, 0.22);
      X.beginPath(); X.arc(tx, ty, 15, 0, 6.2832); X.fill();
    }
  }
  X.restore();
}
function tryCast(i) {
  const me = G && G.heroes[0]; if (!me || !me.alive || G.over) return;
  if (me.buffs.immT > 0) return;
  if ((me.bxPullT || 0) > 0) return;
  /* 羊力大仙三技能：锁最近的敌方英雄；700 内没有敌方英雄就只提示，不吃冷却 */
  if (me.def.id === 'anglidaxian' && i === 2 && me.craneT <= 0) {
    const tg0 = nearestEnemyHero(me, 700);
    if (!tg0) {
      G.fx.push({ x: me.x, y: me.y - 46, txt: '无合适的目标', t: 0.9, col: '#ffb0b0' });
      if (me.isPlayer) toast('无合适的目标');
      return;
    }
  }
  /* 流沙大王·流沙跃击：自动锁定 267 距离内生命最低的敌人，无目标时不进冷却 */
  if (me.def.id === 'liushadawang' && i === 0 && me.craneT <= 0) {
    const tg0 = liushaLeapTarget(me);
    if (!tg0) {
      G.fx.push({ x: me.x, y: me.y - 46, txt: '无合适的目标', t: 0.9, col: '#ffb0b0' });
      if (me.isPlayer) toast('无合适的目标');
      return;
    }
  }
  /* 副机：技能只发指令，主机验证并结算；本地先演前摇。
     注意 3=五行符、4=仙鹤，def.skills 只有 0~2，所以只能对 0~2 做 canCast */
  if (G.net && G.net.role === 'guest') {
    if (i < 3 && !canCast(me, i)) return;
    if (i === 3 && !me.rune) return;
    if (i < 3 && me.craneT > 0) return;
    const p = aimPoint(me);
    guestSendCast(i, p.x, p.y);
    if (i < 3) {
      const s = me.def.skills[i];
      if (s) {
        me.face = (p.x >= me.x) ? 1 : -1;
        const w = s.wind || 0;
        if (s.charges) me.skChg[i] = Math.max(0, (me.skChg[i] | 0) - 1);
        else if (!(me.def.id === 'baixiangwang' && i === 2 && me.bxSpear && me.bxSpear.state === 2)) me.cds[i] = skillCd(me, i) + w;  // 本地预演冷却，慢包校准（旋枪收回不重置）
        if (w > 0.02) { me.castT = w; me.castMax = w; me.castIdx = i; SFX.charge(me, i); }
        startAct(me, 's' + i);
      }
    } else SFX.pick();
    return;
  }
  if (i === 3) { const p = aimPoint(me); useRune(me, p.x, p.y); return; }
  if (i === 4) { const p = aimPoint(me); useCrane(me, p.x, p.y); return; }
  if (me.craneT > 0) return;            // 仙鹤形态下不能放技能
  if (!canCast(me, i)) return;
  // 后羿大招（射日）：第一次点 = 锁定最近的敌方英雄（大圆圈标记）；第二次点 = 放出神鸟直线穿透
  if (me.def.id === 'ouyi' && i === 2) {
    const m = G.ouyiMark;
    if (m && m.target && m.target.alive && !m.target.dead) {
      const tg = m.target; G.ouyiMark = null;
      castSkill(me, 2, tg.x, tg.y);
    } else {
      const tg = nearestEnemyHero(me) || nearestFoe(me, 900);
      if (!tg) { G.fx.push({ x: me.x, y: me.y - 46, txt: '无目标', t: 0.8, col: '#ffb0b0' }); return; }
      G.ouyiMark = { target: tg, t: 0 };
      G.fx.push({ x: tg.x, y: tg.y - 62, txt: '锁定', t: 0.9, col: '#ffdf8a' });
      if (me.isPlayer) SFX.pick();
    }
    return;
  }
  /* 二郎神三技能：键盘/自动路径没走头像选择时，直接锁最近的敌方英雄 */
  if (me.def.id === 'yangjian' && i === 2) {
    const tg = nearestEnemyHero(me);
    if (!tg) { G.fx.push({ x: me.x, y: me.y - 46, txt: '无目标', t: 0.8, col: '#ffb0b0' }); return; }
    castSkill(me, 2, tg.x, tg.y);
    return;
  }
  const p = aimPoint(me); castSkill(me, i, p.x, p.y);
}
