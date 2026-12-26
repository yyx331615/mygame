/* ============================================================
 * 夺桃像素版 · 功能模块：普攻与英雄特殊攻击
 * 文件：js/battle-attack.js
 * 最后修改：v384（BUILD 384 / 1.9.384，2026-12-25）
 * 本版本改动：v384 小青/二郎神/白象王普攻起手写入纯视觉方向/AtkSign，刀光弧带方向；伤害/判定/射程/CD/前摇 0 改动
 * 说明：二郎神冰刀/红刀与冻结、手动普攻、攻击面板与最终伤害乘区、小青刀意
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 二郎神普攻：冰刀/红刀；冰刀一次性窗口给冻结，红刀神力强化下一击 ---------- */
const YJ_HALB_LEN = 80, YJ_HALB_WID = 60;
function applyFreeze(src, o, dur, iconSrc) {
  if (!o || !o.buffs || o.dead || (o.isHero && !o.alive) || controlImmune(o)) return false;
  const oldStun = o.buffs.stunT || 0;
  const t = Math.max(oldStun, dur);
  const freezeSrc = iconSrc || (src && src.fbState && fabaoActive(src, 'chitong') ? { fabao: 'chitong' } : null);
  o.buffs.stun = t;
  o.buffs.stunT = t;
  o.buffs.freezeT = dur;
  o.buffs.freezeSrc = freezeSrc || o.buffs.freezeSrc || null;
  if (freezeSrc && dur >= oldStun) o.buffs.stunSrc = freezeSrc;
  G.fx.push({ x: o.x, y: o.y - 10, r: 30, ring: true, t: 0.34, col: '#bdefff' });
  G.fx.push({ x: o.x, y: o.y - 46, txt: '冻结', t: 0.85, col: '#d8f6ff' });
  return true;
}
function yangjianBasic(h, t, power) {
  const a = Math.atan2(t.y - h.y, t.x - h.x);
  const frost = h.wep ? 1 : 0;
  let freezeHit = 0, empowered = 0, dmgMul = 1;
  if (h.buffs) {
    if (frost && (h.buffs.yjIceT || 0) > 0) {
      // 冰霜之力：切刀后已直接附体，首次普攻命中即消耗并冻结
      h.buffs.yjIceT = 0;
      freezeHit = 1;
      G.fx.push({ x: h.x, y: h.y - 46, txt: '冰霜之力', t: 0.75, col: '#bdefff' });
    } else if (!frost && h.buffs.yjPower > 0) {
      // 神力：切刀后已直接附体，首次普攻立即造成 2 倍伤害并消耗
      h.buffs.yjPower = 0;
      h.buffs.yjRedT = 0;
      empowered = 1;
      dmgMul = 2;
      G.fx.push({ x: h.x, y: h.y - 46, txt: '神力 2 倍', t: 0.85, col: '#ffd08a' });
      G.fx.push({ x: h.x, y: h.y - 16, r: 30, ring: true, t: 0.34, col: '#ff7a2a' });
    }
  }
  if (h.dog) h.dog.order = t;                    // 进攻指令只发一次，狗自己去咬
  const sp = du(860);
  /* 两段伤害：第一段是普攻本体（攻击力×加成，走护甲），第二段是最大生命 4% 的附加伤害；神力强化时两段一起 ×2 */
  const base = ((power != null ? power : h.atk * heroAttackMul(h)) * dmgMul);
  G.projs.push({
    x: h.x + Math.cos(a) * 14, y: h.y - 10 + Math.sin(a) * 14,
    vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
    r: YJ_HALB_WID / 2, dmg: base, bonus: h.maxHp * 0.04 * dmgMul, owner: h, team: h.team,
    /* 平刺：武器沿朝向直着捅出去，飞满射程就收 */
    life: h.range / sp, color: frost ? '#9fe4ff' : (empowered ? '#ff7a2a' : '#e8a06a'),
    pierce: true, hit: [], halb: frost ? 2 : (empowered ? 3 : 1), len: YJ_HALB_LEN, wid: YJ_HALB_WID,
    slow: frost ? YANGJIAN_FROST_SLOW : 0, freeze: freezeHit, ang: a, flat: 1, basic: 1,
    buffSrc: frost ? { hero: 'yangjian', idx: 1 } : null
  });
  G.fx.push({ x: h.x + Math.cos(a) * 22, y: h.y - 8 + Math.sin(a) * 22, r: empowered ? 15 : 10, boom: 1, t: 0.12,
    col: frost ? '#9fe4ff' : (empowered ? '#ffb066' : '#e8a06a') });
}
/* ---------- 手动普攻（右下大键） ---------- */
/* 指定英雄出手：AI / 联机远端真人都走这里，主机统一结算 */
/* 普攻面板伤害：攻击力 ×(1+技能攻击加成) ×被动普攻加成（只作用于普攻，不影响技能） */
function basicPower(h) {
  return h.atk * heroAttackMul(h) * heroPhysicalDmgMul(h) * fDmg(h);
}
/* 最终伤害乘区：除了常驻加成，还含「打起来才生效」的天赋（羊力·背水一战：血量低于 50% 时实时加伤） */
function fDmg(h) {
  let m = h.finalDmg || 1;
  if (h.pasBs && h.maxHp > 0 && h.hp < h.maxHp * 0.5) m *= 1 + h.pasBs;
  return m;
}
/* ---------- 小青·刀意（被动）：普攻化作刀意，闪身到目标身前一刀 ---------- */
function daoStrike(h, t, power) {
  if (!h || !t || !h.isHero || !h.alive) return false;
  if ((h.def && h.def.id) !== 'qingshe') return false;
  if ((h.daoCd || 0) > 0) return false;
  const dx = t.x - h.x, dy = t.y - h.y, dd = Math.hypot(dx, dy) || 1;
  const ux = dx / dd, uy = dy / dd;
  const sx = h.x, sy = h.y;
  /* 落点：贴到目标身前 20 像素（几乎贴上）；贴墙就一步步往回退，绝不把英雄塞进墙里 */
  const DAO_GAP = 20;
  let nx = t.x - ux * DAO_GAP, ny = t.y - uy * DAO_GAP;
  for (let k = 1; k <= 6 && wallAt(nx, ny, 18) >= 0; k++) {
    nx = t.x - ux * (DAO_GAP + k * 5); ny = t.y - uy * (DAO_GAP + k * 5);
  }
  if (wallAt(nx, ny, 18) >= 0) { nx = sx; ny = sy; }        // 实在没地方站：原地出刀
  nx = clamp(nx, 30, WORLD - 30); ny = clamp(ny, PY0 + 30, PY1 - 30);
  h.face = ux >= 0 ? 1 : -1;
  h.x = nx; h.y = ny;
  h.daoCd = (h.def.pas.cd || 3) * (h.cdMul || 1);   // 3 秒基础冷却，跟技能一样吃冷却缩减（法宝/加点即时生效）
  h.daoGlow = 0.55;
  h.daoLock = 0.2;                   // 突到身前先定住 0.2 秒：抬手蓄力，人和目标都不许挪
  /* 突袭瞬间就出声：原版小青 1 技能音效（Qingshe_Audio_skill01），force 绕过 45ms 全局闸门，
     否则同帧的普攻/受击音效会把这条吃掉，听起来就像"没声音" */
  hvoice(h, 's1', h.isPlayer ? 0.8 : 0.4, 60, true);
  /* 突袭拖影 + 落脚刀光 + 目标锁定环（0.2 秒蓄力期的读条提示） */
  /* v360：拖影/刀光/锁定环走对象池（line / arc / ring 各自的 free 栈，同类型上限见 FX_CAP）—— 字段与时长不变 */
  fxLine(sx, sy - 8, nx, ny - 8, '#4de0a5', 0.2);
  fxArc(sx, sy - 8, '#8ff0c0', h.face, 0.16, 28, h.actDir, h.atkSign);
  fxArc(nx, ny - 8, '#d8ffe8', h.face, 0.2, 40, h.actDir, h.atkSign);
  fxRing(t.x, t.y - 10, 26, '#a8ffd8', 0.2);
  fxRing(t.x, t.y - 10, 40, '#4de0a5', 0.2);
  /* 0.2 秒后落刀：伤害与回血由 tickDaoHits 统一结算（触发后主人死了也放完） */
  G.daoHits = G.daoHits || [];
  G.daoHits.push({ owner: h, tg: t, power: power * (h.def.pas.ratio || 2) * skillLvMul(h.pasLv || 0), t: 0.2, dir: h.actDir, sign: h.atkSign });
  return true;
}
/* 刀意·警戒一击：蓄力 0.2 秒结束后落刀（200% 伤害全额回血 + 原版警戒一击音效） */
function tickDaoHits(dt) {
  const L = G.daoHits;
  if (!L || !L.length) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const q = L[i];
    q.t -= dt;
    if (q.t > 0) continue;
    L.splice(i, 1);
    const h = q.owner, tg = q.tg;
    const dmg = hurt(h, tg, q.power);
    if (h && h.isHero && h.alive && dmg > 0) {
      h.hp = Math.min(h.maxHp, h.hp + dmg);
      h.daoGlow = 0.55;
      fxTxt(h.x, h.y - 46, '+' + Math.round(dmg), 0.85, '#7ce0c0');
      fxRing(h.x, h.y - 8, 34, '#7ce0c0', 0.28);
    }
    if (tg && tg.x !== undefined) {
      fxRing(tg.x, tg.y - 10, 30, '#4de0a5', 0.22);
      fxBoom(tg.x, tg.y - 10, undefined, '#a8ffd8', 0.18);
    }
    if (h) {
      fxArc(h.x, h.y - 8, '#d8ffe8', h.face, 0.2, 44, q.dir, q.sign);
    }
  }
}
function manualAttackFor(h) {
  if (!h || !h.alive || h.buffs.stunT > 0 || h.craneT > 0 || h.castT > 0 || h.huntT > 0 || h.dashT > 0 || (h.bxPullT || 0) > 0) return;
  if (xblIs(h)) {
    if ((h.xblAtkCd || 0) > 0 || h.buffs.rootT > 0) return;
    const tx = atkTarget(h, du(267));
    let ux = h.face >= 0 ? 1 : -1, uy = 0;
    if (tx) { const dx = tx.x - h.x, dy = tx.y - h.y, dd = Math.hypot(dx, dy) || 1; ux = dx / dd; uy = dy / dd; }
    xblCastSlash(h, ux, uy, false);
    return;
  }
  if (h.atkTimer > 0) return;   // 严格按普攻间隔（0.6s）出手，连点不能加速
  const t = atkTarget(h, h.def.id === 'yangjian' ? atkRangeOf(h) : atkRangeOf(h) * 1.15);
  if (!t) {
    /* 没目标也要走间隔，否则按住普攻会每帧刷一个空挥圈（fx 爆量 → 快照膨胀 → 从机卡） */
    h.atkTimer = Math.max(0.22, atkInterval(h) * 0.5);
    fxRing(h.x + h.face * 24, h.y - 4, 12, '#ffe0a3', 0.12);
    return;
  }
  h.face = t.x >= h.x ? 1 : -1;
  h.faceHoldT = atkInterval(h) + 0.06;   // v393：出手后朝向锁定到下一发普攻（避免移动输入下一帧把朝向翻回去）
  SFX.atk(h);
  h.atkAnim = ATK_ANIM;
  if (typeof prepAtkVisual === 'function') prepAtkVisual(h, t);   // v384：三英雄普攻方向/AtkSign（纯视觉）
  startAct(h, 'atk');
  const power = basicPower(h);
  /* v392 共鸣·白牙象戟：凝势就绪时下一次普攻替换为 80% 伤害的嗜血连击 */
  if (typeof fabaoBaiyaTryBasic === 'function' && fabaoBaiyaTryBasic(h, t)) { burnFastShot(h); h.atkTimer = atkInterval(h); return; }
  if (daoStrike(h, t, power)) { burnFastShot(h); h.atkTimer = atkInterval(h); return; }
  if (h.def.id === 'baixiangwang' && h.bxNextSlash) { baixiangCastSlash(h, t, power); burnFastShot(h); h.atkTimer = atkInterval(h); return; }
  if (h.def.id === 'yangjian') {
    if (typeof fxArc === 'function') fxArc(h.x, h.y - 8, atkArcColor(h), h.face, 0.16, 34, h.actDir, h.atkSign);
    yangjianBasic(h, t, power);
  }
  else if (h.def.atkRange > 200 || h.def.id === 'baixiangwang') {
    const a = Math.atan2(t.y - h.y, t.x - h.x);
    if (h.def.id === 'baixiangwang' && typeof fxArc === 'function') fxArc(h.x, h.y - 8, atkArcColor(h), h.face, 0.16, 36, h.actDir, h.atkSign);
    fireProj(h, Math.cos(a), Math.sin(a), power, { speed: du(900), color: h.color, tg: t, basic:true });
    fxBoom(h.x + Math.cos(a) * 22, h.y - 8 + Math.sin(a) * 22, 10, h.color, 0.12);
  } else {
    hurt(h, t, power, { basic:true });
    fxRing(t.x, t.y, 16, '#fff', 0.12);
    fxArc(h.x, h.y - 8, '#fff6d8', h.face, 0.16, 34, h.actDir, h.atkSign);
  }
  burnFastShot(h);
  h.atkTimer = atkInterval(h);
}
function manualAttack() {
  const h = G && G.heroes[0];
  if (!h) return;
  if (xblIs(h)) {
    if (G.net && G.net.role === 'guest') {
      if (G.over || !h.alive || (h.xblAtkCd || 0) > 0 || h.buffs.stunT > 0 || h.buffs.rootT > 0) return;
      const tx = atkTarget(h, du(267));
      let ux = h.face >= 0 ? 1 : -1, uy = 0;
      if (tx) { const dx = tx.x - h.x, dy = tx.y - h.y, dd = Math.hypot(dx, dy) || 1; ux = dx / dd; uy = dy / dd; }
      h.face = ux >= 0 ? 1 : -1; h.xblAtkCd = 6 * (h.cdMul || 1);
      h.atkAnim = ATK_ANIM; startAct(h, 'atk'); SFX.atk(h); xblVoice(h, 1);
      guestSendCast(5, h.x + ux * du(267), h.y + uy * du(267));
      /* v392 白牙象戟：宿主会在龙斩后追加直线连击，本地先消耗凝势图标，等宿主快照/vcast 校准 */
      if (typeof fabaoActive === 'function' && fabaoActive(h, 'baiya') && h.fbState && h.fbState.byReady) {
        h.fbState.byReady = 0; h.fbState.byReadyT = BAIYA_CD;
      }
      return;
    }
    manualAttackFor(h);
    return;
  }
  if (G.net && G.net.role === 'guest') {
    if (G.over || !h.alive || h.buffs.stunT > 0 || h.craneT > 0) return;
    if (h.atkTimer > 0) return;
    /* 本地先判有没有目标：有才上报，避免空挥时每帧发一条 atk */
    const t = atkTarget(h, h.def.id === 'yangjian' ? atkRangeOf(h) : atkRangeOf(h) * 1.15);
    if (!t) { h.atkTimer = 0.22; return; }
    netToHost({ t: 'atk' });
    /* 本地只演动作，伤害由主机结算 */
    h.face = t.x >= h.x ? 1 : -1;
    h.faceHoldT = atkInterval(h) + 0.06;
    SFX.atk(h);
    h.atkAnim = ATK_ANIM;
    if (typeof prepAtkVisual === 'function') prepAtkVisual(h, t);   // v384：客机本地预演也带方向/AtkSign
    startAct(h, 'atk');
    h.atkTimer = atkInterval(h);
    /* v392 白牙象戟：凝势就绪时由主机把这一发普攻结算为直线连击；客机不再飞影子箭，等主机 vcast 回放 */
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'baiya') && h.fbState && h.fbState.byReady) {
      h.fbState.byReady = 0; h.fbState.byReadyT = BAIYA_CD;
      return;
    }
    if (h.def.atkRange <= 200 && h.def.id !== 'baixiangwang') fxArc(h.x, h.y - 8, '#fff6d8', h.face, 0.16, 34, h.actDir, h.atkSign);
    else {
      /* 远程英雄：本地先飞一支影子箭，手感不用等主机那 100ms；主机包到了会把它“认领”成同一条
         白象王下一发是嗜血连击时不放影子箭（真实直线特效由主机 FX 同步） */
      if (h.def.id === 'baixiangwang' && h.bxNextSlash) return;
      const a = Math.atan2(t.y - h.y, t.x - h.x);
      const yj = h.def.id === 'yangjian';
      const sp = yj ? du(860) : du(900);
      G.projs.push({
        x: h.x, y: h.y - 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        r: yj ? 30 : 6, life: yj ? h.range / sp : 1.4, color: yj ? (h.wep ? '#9fe4ff' : '#e8d6a8') : h.color,
        team: h.team, dmg: 0, hit: [], _g: 1, _mine: 1,
        halb: yj ? (h.wep ? 2 : 1) : 0, ang: a
      });
      fxBoom(h.x + Math.cos(a) * 22, h.y - 8 + Math.sin(a) * 22, 10, h.color, 0.12);
      if ((h.def.id === 'yangjian' || h.def.id === 'baixiangwang') && typeof fxArc === 'function') {
        fxArc(h.x, h.y - 8, atkArcColor(h), h.face, 0.16, h.def.id === 'yangjian' ? 34 : 36, h.actDir, h.atkSign);
      }
    }
    return;
  }
  manualAttackFor(h);
}

