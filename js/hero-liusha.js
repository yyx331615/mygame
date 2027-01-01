/* ============================================================
 * 夺桃像素版 · 功能模块：流沙大王专属模块
 * 文件：js/hero-liusha.js
 * 最后修改：v352（BUILD 352 / 1.9.162，2026-12-22）
 * 本版本改动：v352 按参数表同步英雄/法宝与流沙河机制；新增蓄力技能转圈冷却指针
 * 说明：流沙大王原版特效贴图与字段、骨鱼之灵、流沙河/怨骨念珠机制及世界层表现
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* 流沙大王·原版特效贴图 + 骨鱼之灵/流沙河机制 */
var LIUSHA_PASSIVE_ICON = "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/I1K9b8RwooPO15xrU5rcdqvbnXc";
var BAIXIANG_PASSIVE_ICON = "https://aka.doubaocdn.com/s/NPVq29Nk4O";
var BAIXIANG_ATK_ICON = "assets/ui/icon_baixiangwang_atk.png";   // P0：本地白金色线描普攻图标
var LIUSHA_TEX = {
  bone:  "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/hfETWAg4IoAKOMx8NpUcFMKvnng",
  sand1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/C6AybBPRoo6xCx6cuQcMj73nnBh",
  sand2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LJnpb2XcToqhOqxIzbcceVtnnTe",
  beast: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WNXb4b0Cwo6GQ6xcuCc5X3rnnSg"
};
var LIUSHA_IMG = {};
/* v317：白象王·嗜血连击原版特效贴图（取自原 APK：ep_Baixiangwang_Attack_00 / ep_Hit_Baixiangwang_Audio_SpAttack） */
var BAIXIANG_FX_TEX = {
  line: "https://aka.doubaocdn.com/s/HLigUNevPq",   // cartoon_et_a_Line_06（256×256，蓝色尖锥线）
  boom: "https://aka.doubaocdn.com/s/fM0m2fsvDT",   // cartoon_et_sa_Boom_2x4_07（512×512，2列×4行八帧青色爆炸）
  glow: "https://aka.doubaocdn.com/s/peGcx304sU",   // et_a_glow_0002（128×128，星芒柔光）
  dark: "https://aka.doubaocdn.com/s/QR6UH09AYd"    // et_m_glow_03（128×128，圆形柔光）
};
var BAIXIANG_FX_IMG = {};
var _LIUSHA_ART_LOADED = false;
/* 流沙大王 / 白象王特效贴图只在战斗里用，改为进入战斗时再加载，避免首页首屏抢带宽 */
function liushaLoadBattleArt() {
  if (typeof Image === 'undefined' || _LIUSHA_ART_LOADED) return;
  _LIUSHA_ART_LOADED = true;
  Object.keys(LIUSHA_TEX).forEach(function (k) {
    var m = new Image(); m.crossOrigin = 'anonymous'; m.src = LIUSHA_TEX[k]; LIUSHA_IMG[k] = m;
  });
  Object.keys(BAIXIANG_FX_TEX).forEach(function (k) {
    var m = new Image(); m.crossOrigin = 'anonymous'; m.src = BAIXIANG_FX_TEX[k]; BAIXIANG_FX_IMG[k] = m;
  });
}
function liushaTalent(h){ return Math.min(5, Math.max(0, (h && h.pasLv) | 0)); }
function liushaDefBonus(h){
  if (!h || !h.def || h.def.id !== 'liushadawang' || liushaTalent(h) < 5) return 0;
  if (!(h.maxHp > 0) || h.hp >= h.maxHp * 0.5) return 0;
  /* 原版 AttrModifier30011：reduce=(HP-HPMax*0.5)/HPMax（HP<50% 为负）→ 防御提高 = 0.5 - HP% */
  const bonus = 0.5 - clamp(Math.max(0, h.hp) / h.maxHp, 0, 1);
  return Math.min(0.5, Math.max(0, bonus));
}
function liushaInRiver(h){
  return !!(h && h.alive && h.def && h.def.id === 'liushadawang' && h.lsRiver && h.lsRiver.life > 0 && D2(h, h.lsRiver) <= h.lsRiver.r + 14);
}
function liushaLeapTarget(h){
  let best = null, bh = 1e18, bd = 1e18;
  const rr = du(267);
  foesOf(h).forEach(o => {
    if (!o || o.dead || (o.isHero && !o.alive) || o.hp <= 0) return;
    if (o.isHero && typeof heroHiddenFrom === 'function' && heroHiddenFrom(o, h)) return;   // v422：隐身目标不可跃击锁定
    const d = D2(h, o) - hitRadius(o);
    if (d > rr) return;
    if (o.hp < bh - 0.001 || (Math.abs(o.hp - bh) <= 0.001 && d < bd)) { bh = o.hp; bd = d; best = o; }
  });
  return best;
}
/* 骨鱼之灵：命中后在目标位置造成范围伤害并吸血；所有伤害来源通过 opt.boneFishChance 指定触发率 */
function liushaBoneFishTry(src, dst, opt){
  if (!src || !src.isHero || !src.def || src.def.id !== 'liushadawang' || !dst) return;
  if (opt && (opt.noBoneFish || opt.liushaBoneDmg)) return;
  const ch = opt && opt.boneFishChance != null ? opt.boneFishChance : (opt && opt.basic ? 0.3 : 0);
  if (!(ch > 0)) return;
  if (Math.random() >= ch) return;
  liushaBoneFish(src, dst);
}
function liushaBoneFish(src, dst){
  if (!src || !src.alive || !dst) return;
  const tl = liushaTalent(src), big = tl >= 4;
  const rr = du(big ? 100 : 50);
  const hpRatio = dst.maxHp > 0 ? Math.max(0, dst.hp) / dst.maxHp : 1;
  let ratio = 1.0;
  if (tl >= 5 && hpRatio < 0.4) ratio *= 2;      // 斩杀增伤
  if (big) ratio *= 1.2;                          // 大型骨灵（1星倍率）
  const dmg = src.atk * heroAttackMul(src) * fDmg(src) * ratio;
  const ex = dst.x, ey = dst.y;
  G.fx.push({ x: ex, y: ey - 6, r: rr, liushaBone: 1, t: 0.42, col: '#f2e3ad' });
  G.fx.push({ x: ex, y: ey - 6, r: rr, ring: 1, t: 0.36, col: '#e8c26b' });
  let dealt = 0;
  foesOf(src).slice().forEach(o => {
    if (!o || o.dead || (o.isHero && !o.alive) || o.hp <= 0) return;
    if (D2(o, { x: ex, y: ey }) <= rr + hitRadius(o)) {
      dealt += hurt(src, o, dmg, { noBoneFish: true, liushaBoneDmg: true, fbAoe: true });
    }
  });
  let ls = tl >= 1 ? 0.8 : 0.4;
  if (tl >= 5 && hpRatio < 0.5) ls *= 2;
  const heal = dealt * ls;
  if (heal > 0.5 && src.alive) {
    src.hp = Math.min(src.maxHp, src.hp + heal);
    G.fx.push({ x: src.x, y: src.y - 46, txt: '+' + Math.round(heal), t: 0.6, col: '#b9f29b' });
  }
}
function liushaRiverExit(h){
  if (!h || !h.lsRiver) return;
  const z = h.lsRiver;
  h.lsRiver = null; h.lsRiverIn = false;
  if (z.life > 0) z.life = 0;
  if (!h.alive) return;
  const s = h.def.skills[2] || {};
  const lvMul = skillLvMulFor(s, skillLv(h, 2));
  const dmg = h.atk * heroAttackMul(h) * lvMul * heroSkillDmgMul(h, 2) * fDmg(h) * (s.exitRatio || 2.6);
  G.liushaExits = G.liushaExits || [];
  G.liushaExits.push({ owner: h, x: h.x, y: h.y, t: s.exitDelay || 0.6, maxT: s.exitDelay || 0.6, r: du(s.exitRadius || 117), dmg: dmg, col: s.color || '#d9a441', src: skillBuffSrc(h, 2) });
  G.fx.push({ x: h.x, y: h.y, r: 30, ring: 1, t: 0.28, col: s.color || '#d9a441' });
}
/* 每帧推进流沙河/怨骨念珠/钻出爆沙（主机与从机都会跑；从机 hurt 返回 0，只负责画面） */
function tickLiushaState(dt){
  if (!G) return;
  G.liushaExits = G.liushaExits || [];
  G.liushaPearls = G.liushaPearls || [];
  (G.heroes || []).forEach(h => {
    if (!h || !h.def || h.def.id !== 'liushadawang') return;
    const z = h.lsRiver;
    if (!z) { h.lsRiverIn = false; return; }
    if (!h.alive) {
      h.lsRiver = null; h.lsRiverIn = false; if (z.life > 0) z.life = 0;
      return;
    }
    /* 流沙河固定持续 4 秒：离开范围或释放其他技能不再提前钻出/中断；只有持续时间结束才自动钻出结算爆沙 */
    if (z.life <= 0) { liushaRiverExit(h); return; }
    h.lsRiverIn = liushaInRiver(h);
    if (h.lsRiverIn && liushaTalent(h) >= 5) {
      z.healT = (z.healT == null ? 0.5 : z.healT) - dt;
      if (z.healT <= 0) {
        z.healT += 0.5;
        if (h.hp > 0 && h.hp < h.maxHp) {
          const hv = Math.min(h.maxHp - h.hp, h.maxHp * 0.02);
          h.hp += hv;
          G.fx.push({ x: h.x, y: h.y - 46, txt: '+' + Math.round(hv), t: 0.6, col: '#b9f29b' });
        }
      }
    }
  });
  const pearls = G.liushaPearls;
  for (let i = pearls.length - 1; i >= 0; i--) {
    const p = pearls[i];
    p.life -= dt;
    const owner = p.owner;
    if (p.life <= 0 || !owner || !owner.alive || p.spent) { pearls.splice(i, 1); continue; }
    if (p.stuck) {
      p.dotT -= dt;
      while (p.dotT <= 0) {
        p.dotT += 0.1;
        foesOf(owner).forEach(o => {
          if (!o || o.dead || (o.isHero && !o.alive) || o.hp <= 0) return;
          if (D2(o, p) <= p.dotR + hitRadius(o)) hurt(owner, o, p.dotDmg, { skill: true, noBoneFish: true, liushaPearlDot: true, fbAoe: true, dot: true });   // v358：DoT 每跳不触发顿帧
        });
      }
      continue;
    }
    p.ang += p.spd * dt;
    p.x = owner.x + Math.cos(p.ang) * p.rad;
    p.y = owner.y - 8 + Math.sin(p.ang) * p.rad * 0.72;
    if (p.delay > 0) { p.delay -= dt; continue; }
    const foes = foesOf(owner);
    for (let k = 0; k < foes.length; k++) {
      const o = foes[k];
      if (!o || o.dead || (o.isHero && !o.alive) || o.hp <= 0) continue;
      if (p.hit.indexOf(o) >= 0) continue;
      if (D2(o, p) <= p.r + hitRadius(o)) {
        p.hit.push(o);
        hurt(owner, o, p.dmg, { skill: true, boneFishChance: p.boneChance });
        fxSpark(p.x, p.y, p.col, 0.2);
        if (p.dotTalent && !o.isHero) { p.stuck = true; p.x = o.x; p.y = o.y; p.dotT = 0.1; }
        else p.spent = true;
        break;
      }
    }
  }
  const exits = G.liushaExits;
  for (let i = exits.length - 1; i >= 0; i--) {
    const e = exits[i];
    e.t -= dt;
    if (e.t > 0) continue;
    exits.splice(i, 1);
    if (!e.owner || !e.owner.def) continue;
    G.fx.push({ x: e.x, y: e.y, r: e.r, liushaExit: 1, t: 0.55, col: e.col });
    aoeAt(e.owner, e.x, e.y, e.r, e.dmg, { color: e.col, type: 'liushaExit' }, e.src);
  }
}


