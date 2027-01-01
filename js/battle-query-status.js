/* ============================================================
 * 夺桃像素版 · 功能模块：目标查询与角色状态
 * 文件：js/battle-query-status.js
 * 最后修改：v352（BUILD 352 / 1.9.162，2026-12-22）
 * 本版本改动：v352 按参数表同步英雄/法宝与流沙河机制；新增蓄力技能转圈冷却指针
 * 说明：敌人列表/索敌/复活点、巨灵滚滚、英雄增益减益图标栏与绘制、控制与增益表现、战斗状态推进
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 查询 ---------- */
/* ---------- v422：原版战斗地图隐藏云（隐形云团 + 同云互见） ----------
   点位按用户提供的 6 张原版实机截图换算到本作世界坐标（底图像素 x、世界 y=底图像素 y+500），
   以地图中心 (1200,1174) 做 180° 中心对称补齐，共 6 对 12 朵；每朵与底图上原版云团视觉大小一致
   （约 150×115 世界像素，判定椭圆半轴 82×62）。原版 yincangyun 云团的碰撞体为静态 BoxCollider2D，
   所以这里不做漂移；?cloud=0 关闭云层同时关闭云中隐身（与 421 关云对照口径一致）。 */
const HIDE_CLOUD_DEF = [
  [665, 1663], [1735, 685],
  [420, 1519], [1980, 829],
  [583, 841], [1817, 1507],
  [510, 1080], [1890, 1268],
  [1000, 1345], [1400, 1003],
  [1103, 1058], [1297, 1290]
];
const HIDE_CLOUD_RX = 82, HIDE_CLOUD_RY = 62;
function hideCloudsOn() {
  try {
    if (typeof _urlParam === 'function' && _urlParam('cloud') === '0') return false;
  } catch (e) {}
  return true;
}
/* 返回点所在隐藏云下标；不在任何云里返回 -1 */
function hideCloudIndexAt(x, y) {
  if (!hideCloudsOn()) return -1;
  for (let i = 0; i < HIDE_CLOUD_DEF.length; i++) {
    const c = HIDE_CLOUD_DEF[i];
    const dx = (x - c[0]) / HIDE_CLOUD_RX, dy = (y - c[1]) / HIDE_CLOUD_RY;
    if (dx * dx + dy * dy <= 1) return i;
  }
  return -1;
}
function heroInHideCloud(h) { return !!(h && h.alive && hideCloudIndexAt(h.x, h.y) >= 0); }
/* 原版规则：非战斗状态（脱战 2 秒，combatT<=0）进入云中 → 对敌方隐身；
   敌我同时处在同一朵云里 → 双方互相可见（不隐身）。对己方始终可见。 */
function heroHiddenFrom(target, viewer) {
  if (!target || !viewer || target === viewer) return false;
  if (target.team === viewer.team) return false;
  if (!target.alive || target.dead) return false;
  if ((target.combatT || 0) > 0) return false;
  const ci = hideCloudIndexAt(target.x, target.y);
  if (ci < 0) return false;
  if (hideCloudIndexAt(viewer.x, viewer.y) === ci) return false;
  return true;
}
/* 敌人列表用 5 个轮转缓冲区复用（每帧每个子弹都新建一次数组是 GC 的大头；5 层嵌套足够用） */
var _LSB = [[], [], [], [], []], _LSI = 0;
function _listSlot() { _LSI = (_LSI + 1) % _LSB.length; const a = _LSB[_LSI]; a.length = 0; return a; }
function foesOf(h) {
  const out = _listSlot(), hs = G.heroes, cr = G.creeps, pe = G.pets, tm = h.team;
  let i, o;
  for (i = 0; i < hs.length; i++) { o = hs[i]; if (o !== h && o.team !== tm && o.alive) out.push(o); }
  for (i = 0; i < cr.length; i++) { o = cr[i]; if (!o.dead) out.push(o); }
  for (i = 0; i < pe.length; i++) { o = pe[i]; if (!o.dead && o.owner.team !== tm) out.push(o); }
  return out;
}
function liveHeroes() {
  const out = _listSlot(), hs = G.heroes;
  for (let i = 0; i < hs.length; i++) if (hs[i].alive) out.push(hs[i]);
  return out;
}
/* 索敌/射程统一按「到目标碰撞体边缘的距离」算：目标碰撞体一碰到射程圈就算进入范围。 */
function nearestFoe(h, r) {
  let best = null, bd = r === undefined ? 1e9 : r;
  foesOf(h).forEach(o => { if (o.isHero && heroHiddenFrom(o, h)) return; const d = D2(h, o) - hitRadius(o); if (d < bd) { bd = d; best = o; } });
  return best;
}
function nearestEnemyHero(h, r) {
  let best = null, bd = r === undefined ? 1e9 : r;
  G.heroes.forEach(o => { if (o === h || o.team === h.team || !o.alive || heroHiddenFrom(o, h)) return; const d = D2(h, o) - hitRadius(o); if (d < bd) { bd = d; best = o; } });
  return best;
}
/* v393：带迟滞的最近敌方英雄（普攻选目标 / 人机索敌共用）。
   旧逻辑每帧/每发都严格取最近，两个敌人一左一右距离只差几像素时目标来回跳、英雄跟着左右翻面抽搐；
   这里若上一目标仍活着、仍在范围内且不比最近目标远超过 margin，就继续打原目标。 */
function nearestEnemyHeroSticky(h, r, slot, margin) {
  let best = null, bd = r === undefined ? 1e9 : r;
  G.heroes.forEach(o => {
    if (o === h || o.team === h.team || !o.alive || heroHiddenFrom(o, h)) return;
    const d = D2(h, o) - hitRadius(o);
    if (d < bd) { bd = d; best = o; }
  });
  const sk = slot || '_atkTg';
  if (!best) { if (h) h[sk] = null; return null; }
  const prev = h ? h[sk] : null;
  if (prev && prev !== best && prev.alive && !prev.dead && prev.team !== h.team && !heroHiddenFrom(prev, h)) {
    const pd = D2(h, prev) - hitRadius(prev);
    const lim = r === undefined ? 1e9 : r;
    const mg = margin == null ? 16 : margin;
    if (pd < lim && pd <= bd + mg) best = prev;
  }
  if (h) h[sk] = best;
  return best;
}
/* 普攻选目标：射程内最近的敌方英雄优先，没英雄才打最近的小怪/召唤物 */
function atkTarget(h, r) {
  /* 测试模式：金角木桩、中央 4 精英木桩与上方 4 攻击精英都在场，普攻选射程内最近的一个 */
  if (G && G.testMode) {
    let best = null, bd = r === undefined ? 1e9 : r;
    foesOf(h).forEach(o => { if (o === h) return; const d = D2(h, o) - hitRadius(o); if (d < bd) { bd = d; best = o; } });
    return best;
  }
  const eh = (typeof nearestEnemyHeroSticky === 'function')
    ? nearestEnemyHeroSticky(h, r, '_atkTg', 16)
    : nearestEnemyHero(h, r);
  if (eh) return eh;
  return nearestFoe(h, r);
}
function nearestCreep(h, r) {
  let best = null, bd = r === undefined ? 1e9 : r;
  G.creeps.forEach(c => { if (c.dead) return; const d = D2(h, c) - hitRadius(c); if (d < bd) { bd = d; best = c; } });
  return best;
}
/* 找没人占的野怪（队友已经在那儿打/正赶过去的跳过），避免几个人机挤一堆 */
function nearestFreeCreep(h, r) {
  let best = null, bd = r === undefined ? 1e9 : r;
  G.creeps.forEach(c => {
    if (c.dead) return;
    const d = D2(h, c) - hitRadius(c);
    if (d >= bd) return;
    if (teamCrowd(h, c.x, c.y, 230)) return;
    bd = d; best = c;
  });
  return best;
}
/* 复活点：离倒地位置最近的己方据点；一个己方据点都没有时，在地图中央（盘桃树天池 1200,1200）复活。
   中央没有砖台遮挡、始终在缩圈安全半径内（最小 560），落地不会被卡墙也不会被毒圈烧 */
const RESPAWN_MID = { x: 1200, y: 1200 };
function respawnPoint(team, fromX, fromY) {
  const fx = fromX || RESPAWN_MID.x, fy = fromY || RESPAWN_MID.y;
  let best = null, bd = 1e9;
  G.points.forEach(p => {
    if (p.owner !== team) return;
    const d = Math.hypot(p.x - fx, p.y - fy);
    if (d < bd) { bd = d; best = p; }
  });
  if (best) return { x: best.x, y: best.y, pt: best };
  return { x: RESPAWN_MID.x, y: RESPAWN_MID.y, pt: null };
}

/* ---------- 巨灵神 · 隐藏技能「巨灵滚滚」 ----------
   处于非战斗状态满 2 秒（不需要移动，站着不动也算）→ 原地高速旋转（每秒 5 圈）进入滚动状态，
   转速在起步 1 秒内从 0 线性加速到每秒 5 圈，移速在 3 秒内线性加速到 +30%；
   滚动状态自带霸体（免疫眩晕/减速/停滞等负面状态，战斗状态不属于负面不受影响）；
   滚动中撞到敌方英雄 / 小怪：造成 200% 攻击伤害并眩晕 0.9 秒（v394 原 1.5s -40%），立即结束滚动状态与霸体；
   被其他情况打断（变仙鹤等）走 1 秒减速期（转速渐降到 0）才彻底结束滚动。 */
const ROLL = {
  run: 2,        // 起滚条件：非战斗状态持续满 2 秒（不需要移动）
  ramp: 3,       // 滚动加速爬升时间：3 秒内从 +0% 加到 +30%
  spd: 0.30,     // 滚动满额移速加成 +30%
  rev: 5,        // 满额旋转速度：每秒 5 圈
  spinRamp: 1,   // 起步加速期：进入滚动前 1 秒转速从 0 线性加到每秒 5 圈
  endRamp: 1,    // 收尾减速期：滚动被破坏后 1 秒内转速从当前线性降到 0，再彻底结束滚动
  ratio: 2.0,    // 撞击伤害 = 攻击力的 200%
  stun: ROLL_STUN_DUR,   // v394 撞击眩晕 0.9 秒（原 1.5s -40%）
  touch: 5       // 撞人判定的接触余量（像素）
};
/* 战斗状态（全英雄通用）：主动攻击敌人 / 被敌方英雄伤害 → 进入；被小怪打不进入。
   之后 COMBAT_HOLD 秒内既没打到任何单位、也没被敌方英雄打到 → 解除。
   战斗中移速 -30%。只能按上面两条进出，任何技能（清增益 / 变身 / 复活清状态）都清不掉它 */
const COMBAT_HOLD = 2, COMBAT_SLOW = 0.30;
function inCombat(h) { return !!(h && (h.combatT || 0) > 0); }

/* ---------- 英雄增益/减益图标栏 ----------
   只收集真正改变英雄状态的计时、层数和护盾；combatT（战斗保持/脱战倒计时）、
   runT、rollT、施法前摇、位移飞行等动作计时不属于增益或减益，不在此显示。
   图标优先使用造成该状态的技能/法宝原图；没有原图的五行符等状态保留文字徽标。 */
function runeHudPic(k) {
  if (typeof RUNE_HUD_PIC !== 'undefined' && RUNE_HUD_PIC[k]) return RUNE_HUD_PIC[k];
  return (typeof RUNE_PIC !== 'undefined' && RUNE_PIC[k]) || '';
}
function buffSourceIcon(src) {
  if (!src) return '';
  if (typeof src === 'string') {
    if (/^https?:\/\//.test(src)) return src;
    if (src.indexOf('fabao:') === 0) return (FABAO_MAP[src.slice(6)] || {}).img || '';
    if (src.indexOf('rune:') === 0) return runeHudPic(src.slice(5));
    if (src.indexOf('skill:') === 0) {
      const p = src.split(':');
      return ((typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[p[1]]) || [])[Number(p[2])] || '';
    }
    if (src === 'roll') return (typeof ROLL_ICON !== 'undefined' && ROLL_ICON) || '';
    if (src === 'crane') return (typeof CRANE_ICON !== 'undefined' && CRANE_ICON) || '';
    return '';
  }
  if (src.url) return src.url;
  if (src.fabao) return (FABAO_MAP[src.fabao] || {}).img || '';
  if (src.rune) return runeHudPic(src.rune);
  if (src.glyph) return runeHudPic(src.glyph);
  if (src.hero) return ((typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[src.hero]) || [])[src.idx | 0] || '';
  return '';
}
function skillBuffSrc(h, idx) { return h && h.def ? { hero: h.def.id, idx: idx } : null; }
function setBuffSrc(h, key, src) {
  if (!h || !h.buffs || !key || !src) return;
  if (!h.buffs.src) h.buffs.src = {};
  h.buffs.src[key] = src;
}
function heroBuffGroups(h) {
  const up = [], down = [];
  if (!h || !h.alive || !h.buffs) {
    if (h && h._buffOrder) { h._buffOrder.up = []; h._buffOrder.down = []; }
    return { up, down };
  }
  const b = h.buffs;
  const savedSrc = b.src || {};
  /* 控制技能来源直接挂在 freezeSrc/stunSrc 等计时字段旁；setBuffSrc 写入统一 src 表，两处都读。 */
  const src = new Proxy(savedSrc, {
    get(t, key) {
      if (typeof key !== 'string') return Reflect.get(t, key);
      return b[key + 'Src'] || t[key];
    }
  });
  const now = (typeof G !== 'undefined' && G && G.t) || 0;
  const push = (arr, id, name, glyph, time, desc, opt) => {
    opt = opt || {};
    if (!(time > 0) && !opt.persist) return;
    arr.push({
      id: id, key: opt.orderKey || id, name: name, glyph: glyph, desc: desc,
      time: Math.max(0, time || 0), stack: opt.stack || 0,
      icon: opt.icon || buffSourceIcon(opt.src),
      color: opt.color || (arr === up ? '#ffd76a' : '#ff6b78'),
      bg: opt.bg || (arr === up ? '#6b4a1e' : '#64202c')
    });
  };

  /* 控制类负面：冻结与眩晕共用 stunT，冻结期间只显示更具体的“冻结”，避免一控两图标。 */
  if ((b.freezeT || 0) > 0) {
    push(down, 'freeze', '冻结', '冰', b.freezeT, '被冻结，暂时无法行动',
      { orderKey: 'control', color: '#bdefff', bg: '#24506b', src: src.freeze });
  } else if ((b.bxFearT || 0) > 0) {
    const fSrc = b.bxFearSrc ? buffSrcFromKey(b.bxFearSrc) : { hero: 'baixiangwang', idx: 1 };
    push(down, 'bxFear', '恐惧', '惧', b.bxFearT, '被白象王震慑，恐惧并远离施法者，暂时无法行动',
      { orderKey: 'control', color: '#ffd0a0', bg: '#6b3d24', src: fSrc });
  } else if ((b.stunT || 0) > 0) {
    const stunSrc = src.stun;
    push(down, 'stun', '眩晕', (stunSrc && stunSrc.dog) ? '犬' : '晕', b.stunT, '被眩晕，暂时无法行动',
      { orderKey: 'control', color: '#ffe08a', bg: '#6b5520', src: stunSrc });
  }
  if ((b.rootT || 0) > 0) {
    const rootDesc = (src.root && src.root.fabao === 'baozhang') ? '被降妖宝杖定身，暂时无法移动（仍可攻击和施法）'
      : (src.root && src.root.hero === 'baixiangwang') ? '被象鼻缠住，暂时无法移动（仍可攻击和施法）'
      : (src.root && src.root.hero === 'xiaobailong') ? '被强突龙威震慑，暂时无法移动（仍可攻击和施法）'
      : '被流沙束缚，暂时无法移动（仍可攻击和施法）';
    push(down, 'root', '定身', '定', b.rootT, rootDesc,
      { orderKey: 'control', color: '#ffe0a3', bg: '#6b4a1e', src: src.root });
  }
  if ((b.bxAtkT || 0) > 0) {
    const adSrc = b.bxAtkSrc ? buffSrcFromKey(b.bxAtkSrc) : { hero: 'baixiangwang', idx: 1 };
    push(down, 'bxAtkDown', '攻击降低', '弱', b.bxAtkT, '攻击力降低 25%（破胆象吼）',
      { color: '#ffb08a', bg: '#632f1e', src: adSrc });
  }
  if ((b.slowT || 0) > 0 && (b.slow || 0) > 0) {
    push(down, 'slow', '减速', '缓', b.slowT, '移动速度降低 ' + Math.round(b.slow * 100) + '%',
      { color: '#9fd8ff', bg: '#274b66', src: src.slow });
  }
  if ((b.liushaSlowT || 0) > 0) {
    push(down, 'liushaSlow', '流沙减速', '沙', b.liushaSlowT,
      '流沙减速，移动速度降低 ' + Math.round(LIUSHA_SLOW * 100) + '%',
      { color: '#f0d08a', bg: '#6b4f1e', src: src.liushaSlow });
  }
  if ((b.markT || 0) > 0) {
    push(down, 'mark', '易伤', '伤', b.markT, '受到的伤害提高 25%', { color: '#ff8fa3', bg: '#6b2438' });
  }
  if ((b.sanmeiT || 0) > 0 && (b.sanmeiN || 0) > 0) {
    push(down, 'sanmei', '三昧真火印记', '火', b.sanmeiT,
      '三昧真火印记 ' + b.sanmeiN + '/3 层，叠满 3 层后爆炸造成范围伤害（天赋4级起附带眩晕）', { stack: b.sanmeiN, color: '#ffb066', bg: '#6b3518' });
  }

  /* 同一帧首次收集到的状态先用下面的收集顺序作为兜底；跨帧实际出现顺序由 _buffOrder 保留。 */
  if ((b.bigT || 0) > 0) {
    push(up, 'big', '法天象地', '巨', b.bigT, '攻击、防御、攻击范围和护盾均获得强化',
      { color: '#ffc46b', bg: '#7a3d16', src: src.big || { hero: 'julingshen', idx: 2 } });
  }
  if ((b.atkSpdT || 0) > 0 && (b.atkSpdMul || 0) > 0) {
    push(up, 'atkSpd', '攻速强化', '速', b.atkSpdT, '攻击速度提高 ' + Math.round(b.atkSpdMul * 100) + '%',
      { color: '#ffd166', bg: '#6b4d18', src: src.atkSpd || { hero: 'jinjiao', idx: 1 } });
  }
  if ((b.atkT || 0) > 0 && (b.atkUp || 0) > 0) {
    push(up, 'atk', '攻击强化', '攻', b.atkT, '攻击力提高 ' + Math.round(b.atkUp * 100) + '%',
      { color: '#ff9a6b', bg: '#6b3518', src: src.atk });
  }
  if ((b.spdT || 0) > 0 && (b.spdUp || 0) > 0) {
    push(up, 'spd', '移速强化', '行', b.spdT, '移动速度提高 ' + Math.round(b.spdUp * 100) + '%',
      { color: '#8fe3ff', bg: '#1f526b', src: src.spd });
  }
  if ((b.defT || 0) > 0 && (b.defUp || 0) > 0) {
    push(up, 'def', '防御强化', '防', b.defT, '受到的伤害降低 ' + Math.round(b.defUp * 100) + '%',
      { color: '#c8b6ff', bg: '#44306b', src: src.def });
  }
  if ((b.shieldT || 0) > 0 && (b.shield || 0) > 0) {
    push(up, 'shield', '技能护盾', '盾', b.shieldT, '护盾可吸收 ' + Math.round(b.shield) + ' 点伤害',
      { color: '#9fd8ff', bg: '#23445f', src: src.shield });
  }
  if ((b.lsT || 0) > 0 && (b.ls || 0) > 0) {
    push(up, 'lifesteal', '吸血', '吸', b.lsT, '造成伤害时回复生命，吸血比例 ' + Math.round(b.ls * 100) + '%',
      { color: '#8df0a8', bg: '#1f5b35', src: src.ls });
  }
  if ((b.immT || 0) > 0) {
    push(up, 'imm', '技能免疫', '免', b.immT, '免疫伤害和控制效果',
      { color: '#ffe69a', bg: '#6b541d', src: src.imm });
  }
  if ((b.woodT || 0) > 0) {
    push(up, 'wood', '木符回春', '木', b.woodT, '持续恢复，状态结束时回满生命',
      { color: '#86e889', bg: '#245c2e', src: src.wood });
  }
  if ((b.cloudImm || 0) > 0) {
    push(up, 'cloudImm', '破云护体', '鹤', b.cloudImm, '免疫雷云持续伤害',
      { color: '#d8f4ff', bg: '#31566b', src: { url: CRANE_ICON } });
  }
  if (b.superArmor) {
    push(up, 'superArmor', '霸体', '霸', 0, '免疫眩晕、减速和击退',
      { persist: true, color: '#ffb066', bg: '#6b3d16', src: { url: ROLL_ICON } });
  }
  if (liushaInRiver(h)) {
    const riverDesc = '身处流沙河：隐身，移速提高 50%' + (liushaTalent(h) >= 5 ? '，每 0.5 秒回复 2% 最大生命' : '');
    push(up, 'liushaRiver', '流沙隐行', '隐', 0, riverDesc,
      { persist: true, orderKey: 'liushaLow', color: '#ffe2a0', bg: '#6b4a1e', src: { hero: 'liushadawang', idx: 2 } });
  }
  if (liushaDefBonus(h) > 0) {
    push(up, 'liushaDef', '低血高抗', '抗', 0,
      '生命低于 50%，防御提高 ' + Math.round(liushaDefBonus(h) * 100) + '%',
      { persist: true, orderKey: 'liushaDef', color: '#d8c2ff', bg: '#44306b', src: { url: LIUSHA_PASSIVE_ICON } });
  }
  if ((b.yjIceT || 0) > 0) {
    push(up, 'yjIce', '冰霜之力', '冰', b.yjIceT, '下次普攻命中时冻结目标',
      { color: '#bdefff', bg: '#24506b', src: { hero: 'yangjian', idx: 1 } });
  }
  if ((b.yjRedT || 0) > 0) {
    push(up, 'yjRed', '神力', '力', b.yjRedT, '下次普攻造成双倍伤害',
      { color: '#ff8a5c', bg: '#6b2b18', src: { hero: 'yangjian', idx: 1 } });
  }
  if ((h.asShots || 0) > 0) {
    push(up, 'fastShots', '巨灵狂击', '狂', 0, '剩余 ' + h.asShots + ' 次高速普攻',
      { persist: true, stack: h.asShots, color: '#ffb066', bg: '#6b3d16', src: { hero: 'julingshen', idx: 0 } });
  }

  if (h.def && h.def.id === 'baixiangwang') {
    const mxL = 2;
    const dl = Math.max(0, Math.min(mxL, h.bxDef || 0));
    push(up, 'bxDef', '远程防御', '御', 0,
      '远程防御 ' + dl + '/' + mxL + ' 层：每层提升防御 9 点',
      { persist: true, stack: dl, orderKey: 'bxDef', color: '#d8c2ff', bg: '#44306b', src: { url: BAIXIANG_PASSIVE_ICON } });
    const hitN = Math.max(0, Math.min(4, h.bxHitN || 0));
    push(up, 'bxHit', '勇猛战将', '战', 0,
      '普攻计数 ' + hitN + '/4：每次普攻计数加 1，计数在 0~4 之间循环，计数到第 4 次后，下次普攻触发嗜血连击',
      { persist: true, stack: hitN, orderKey: 'bxHit', color: '#ffd28a', bg: '#6b3d18', src: { url: BAIXIANG_PASSIVE_ICON } });
    if (h.bxNextSlash) {
      const pct = Math.round((1 + 0.5 * Math.max(0, Math.min(5, h.pasLv || 0))) * 100);
      push(up, 'bxNextSlash', '嗜血连击', '斩', 0, '下一次普攻将变为嗜血连击（1 段 ' + pct + '% 直线伤害、减速 15% 2 秒并吸血 40%）',
        { persist: true, orderKey: 'bxSlash', color: '#ffcf8a', bg: '#6b3d18', src: { url: BAIXIANG_PASSIVE_ICON } });
    }
  }
  if (xblIs(h)) {
    if (xblWeiActive(h)) {
      push(up, 'xblWei', '龙威', '威', h.xblWeiT,
        '神威剩余 ' + (h.xblWeiLayers | 0) + ' 层：接下来 ' + (h.xblWeiLayers | 0) + ' 次龙斩/龙突/龙舞直接变为终式，每次消耗 1 层',
        { stack: h.xblWeiLayers | 0, icon: XBL_ART.s2, color: '#9de6ff', bg: '#1f4d66' });
    } else if (h.xblReady && h.xblUsed) {
      const xr = [
        [0, '龙斩·终式', '龙斩', XBL_ART.atk1],
        [1, '龙突·终式', '龙突', XBL_ART.s0_1],
        [2, '龙舞·终式', '龙舞', XBL_ART.s1_1]
      ];
      xr.forEach(q => {
        if (!h.xblReady[q[0]]) return;
        const rem = Math.max(h.xblUsed[0] || 0, h.xblUsed[1] || 0, h.xblUsed[2] || 0, 1.5);
        push(up, 'xblReady' + q[0], q[1], '终', rem,
          q[2] + '已变为终式，6 秒连招窗口内使用；不同终式连续释放可触发终式真伤',
          { orderKey: 'xblReady' + q[0], icon: q[3], color: '#9de6ff', bg: '#1f4d66' });
      });
    }
    if (xblTalent(h) >= 2 && (h.xblComboT || 0) > 0 && (h.xblComboN | 0) > 0) {
      push(up, 'xblCombo', '连招增伤', '连', h.xblComboT,
        '连招增伤 ' + (h.xblComboN | 0) + '/6 层：每层攻击力 +3%（当前 +' + (3 * (h.xblComboN | 0)) + '%）',
        { stack: h.xblComboN | 0, orderKey: 'xblCombo', icon: XBL_ART.atk, color: '#9de6ff', bg: '#1f4d66' });
    }
    if ((h.xblDanceT || 0) > 0) {
      const df = h.xblDanceDef | 0;
      push(up, 'xblDance', h.xblDanceStrong ? '强舞' : '龙舞', '舞', h.xblDanceT,
        '旋舞中：防御 +' + df + '（独立减伤来源），自身移动速度 -50%',
        { orderKey: 'xblDance', icon: h.xblDanceStrong ? XBL_ART.s1_1 : XBL_ART.s1, color: '#9de6ff', bg: '#1f4d66' });
    }
  }
  if (h.fbState) {
    const st = h.fbState;
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'chitong')) {
      const ctNext = (st.next && st.next.chitong) || 0;
      const ctCd = Math.max(0, ctNext - now);
      if (ctCd > 0) {
        push(up, 'fbChitongCd', '赤铜锤蓄力', '锤', ctCd,
          '冰霜之力蓄力中，蓄满后下一次普攻可冰冻敌方英雄',
          { orderKey: 'fbChitong', color: '#9fd8ff', bg: '#24465f', src: { fabao: 'chitong' } });
      } else {
        push(up, 'fbChitongReady', '冰霜之力', '锤', 0,
          '下一次普攻命中敌方英雄时将其冰冻 2 秒',
          { orderKey: 'fbChitong', persist: true, color: '#bdefff', bg: '#24506b', src: { fabao: 'chitong' } });
      }
    }
    if (typeof fabaoBajiaoActive === 'function' && fabaoBajiaoActive(h)) {
      push(up, 'fbBajiao', '芭蕉连击', '扇', Math.max(0, (st.bajiaoUntil || 0) - now),
        '每次释放技能叠加 2% 攻击和 2% 移速，持续 6 秒，最多 5 层，当前 ' + Math.max(0, st.bajiaoN || 0) + ' 层',
        { stack: st.bajiaoN || 0, color: '#b9f28d', bg: '#385f24', src: { fabao: 'bajiao' } });
    }
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'qiankun') && (st.qkStacks || 0) > 0) {
      push(up, 'fbQiankun', '乾坤威势', '坤', 0, '击杀持续提升防御，当前 ' + st.qkStacks + ' 层',
        { persist: true, stack: st.qkStacks, color: '#e8c27a', bg: '#5f4520', src: { fabao: 'qiankun' } });
    }
    /* v329 原版五件法宝状态 */
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'jiangjunling') && (st.jlHealT || 0) > 0) {
      push(up, 'fbJiangjunling', '将军翎·振威', '翎', st.jlHealT,
        '4秒内恢复30%最大生命，期间攻击提高10%',
        { orderKey: 'fbJiangjunling', color: '#ffd9a0', bg: '#6b3a20', src: { fabao: 'jiangjunling' } });
    }
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'lianhua') && h.hp < h.maxHp) {
      push(up, 'fbLianhua', '莲花回春', '莲', 0,
        '脱战后每0.5秒恢复4%最大生命；进入战斗状态后每0.5秒恢复1%最大生命',
        { persist: true, orderKey: 'fbLianhua', color: '#9be7b0', bg: '#245c2e', src: { fabao: 'lianhua' } });
    }
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'wuchangqin')) {
      push(up, 'fbWuchangqin', '无常琴·穿甲', '琴', 0,
        '造成伤害忽视敌方 8.5% 防御；对生命值低于 20% 的敌人造成伤害时，额外施加 5% 减速，持续 3 秒',
        { persist: true, orderKey: 'fbWuchangqin', color: '#bde6ff', bg: '#25456b', src: { fabao: 'wuchangqin' } });
    }
    /* v392 共鸣法宝：银龙双刃 / 两刃三尖刀 / 白牙象戟（条件达成与凝势就绪均有 buff 图标提示） */
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'yinlong')) {
      const ys = Math.min(YINLONG_MAX, Math.max(0, st.ylStacks || 0));
      push(up, 'fbYinlong', '银龙双刃', '刃', 0,
        '攻击 +' + (ys * 4.5) + '%（' + ys + '/' + YINLONG_MAX + ' 层，每击败 3 个精英 +4.5%）；已用技能 ' + Math.max(0, st.ylCastN || 0) + '/' + YINLONG_CASTS + '，第 6 次释放龙斩·双旋',
        { persist: true, orderKey: 'fbYinlong', stack: ys, color: '#b8f2ff', bg: '#1f465c', src: { fabao: 'yinlong' } });
    }
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'liangren')) {
      const ls = Math.min(LIANGREN_MAX, Math.max(0, st.ldStacks || 0));
      push(up, 'fbLiangren', '两刃三尖刀', '刀', 0,
        '攻击 +' + (ls * 1.5).toFixed(1) + '%（' + ls + '/' + LIANGREN_MAX + ' 层，每击败 5 个持桃小怪 +1.5%）；' + (ls >= 2 ? '普攻已变为溅射伤害' : '再获得 ' + Math.max(0, 2 - ls) + ' 层后普攻变为溅射伤害'),
        { persist: true, orderKey: 'fbLiangren', stack: ls, color: '#ffd79a', bg: '#5c3d1f', src: { fabao: 'liangren' } });
    }
    if (typeof fabaoActive === 'function' && fabaoActive(h, 'baiya')) {
      const nearN = (typeof fabaoBaiyaNearCount === 'function') ? fabaoBaiyaNearCount(h) : 0;
      if (nearN > 0) {
        push(up, 'fbBaiyaNear', '白牙象戟·威慑', '戟', 0,
          '周围有 ' + nearN + ' 名敌方英雄，攻击提高 ' + (nearN * 4) + '%',
          { persist: true, orderKey: 'fbBaiyaNear', stack: nearN, color: '#ffd9a0', bg: '#6b3a1f', src: { fabao: 'baiya' } });
      }
      if (st.byReady) {
        push(up, 'fbBaiyaReady', '白牙象戟·蓄势', '戟', 0,
          '下一次普攻触发 80% 伤害的白象王【嗜血连击】（吸血为原技能 20%，即 8%；减速 15% 持续 2 秒）',
          { persist: true, orderKey: 'fbBaiyaReady', color: '#ffe0a3', bg: '#6b4a1e', src: { fabao: 'baiya' } });
      } else {
        const byT = Math.max(0, st.byReadyT || 0);
        push(up, 'fbBaiyaCd', '白牙象戟·凝势', '戟', byT,
          '每 8 秒获得一次嗜血连击效果，当前凝势剩余 ' + byT.toFixed(1) + ' 秒',
          { orderKey: 'fbBaiyaReady', color: '#d9c9a3', bg: '#4d3a1f', src: { fabao: 'baiya' } });
      }
    }
  }
  orderBuffIconsByFirstSeen(h, 'up', up);
  orderBuffIconsByFirstSeen(h, 'down', down);
  return { up: up, down: down };
}
/* 每排按状态首次出现的顺序从左到右排列；某个 key 消失后从顺序表删除，后续状态自动前移。
   同源状态切换图标（如眩晕/冻结、赤铜锤蓄力/蓄满）使用同一个 orderKey，避免切换瞬间跳到队尾。 */
function orderBuffIconsByFirstSeen(h, row, items) {
  if (!h || !row || !items) return;
  if (!h._buffOrder) h._buffOrder = { up: [], down: [] };
  if (!Array.isArray(h._buffOrder.up)) h._buffOrder.up = [];
  if (!Array.isArray(h._buffOrder.down)) h._buffOrder.down = [];
  const oldOrder = h._buffOrder[row];
  const currentKeys = [];
  items.forEach(v => {
    if (currentKeys.indexOf(v.key) < 0) currentKeys.push(v.key);
  });
  const alive = new Set(currentKeys);
  const nextOrder = oldOrder.filter(k => alive.has(k));
  currentKeys.forEach(k => {
    if (nextOrder.indexOf(k) < 0) nextOrder.push(k);
  });
  h._buffOrder[row] = nextOrder;
  const rank = new Map(nextOrder.map((k, i) => [k, i]));
  items.sort((a, b) => {
    const ra = rank.has(a.key) ? rank.get(a.key) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b.key) ? rank.get(b.key) : Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}
function buffIconHTML(item, group) {
  const time = item.time > 0
    ? '<i>' + (item.time >= 10 ? Math.ceil(item.time) : item.time.toFixed(1)) + '</i>'
    : '';
  const stack = item.stack ? '<em>' + item.stack + '</em>' : '';
  const face = item.icon
    ? '<img src="' + item.icon + '" alt="" draggable="false">'
    : '<span>' + item.glyph + '</span>';
  return '<div class="buffIco ' + group + '" style="--bc:' + item.color + ';--bg:' + item.bg +
    '" title="' + item.name + '：' + item.desc + '">' + face + stack + time + '</div>';
}
/* v393：状态栏按 id 增量复用 DOM（不再每 0.1 秒整段重建 innerHTML）。
   释放技能后银龙/白牙/芭蕉等图标会持续改秒数或描述，旧实现每次重建 <img> 与节点、并重启 debuff 动画，
   视觉上就是左下角图标疯狂闪烁；现在图标节点与 <img> 常驻，只改 <i>/<em> 文本、title 和 CSS 变量。 */
function buffRowSync(el, items, group) {
  if (!el || !el.appendChild) return;
  if (!el._buffRecs) { el._buffRecs = {}; el.innerHTML = ''; }
  const recs = el._buffRecs;
  const nTxt = String(Math.max(1, items.length));
  if (el._bv !== nTxt) { el._bv = nTxt; if (el.style.setProperty) el.style.setProperty('--n', nTxt); }
  const seen = {}, nodes = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const id = item.id || item.key || ('bi' + i);
    let rec = recs[id], node;
    if (!rec) {
      node = document.createElement('div');
      rec = { el: node, imgEl: null, iconUrl: null, glyphEl: null, glyphTxt: null,
        stackEl: null, stackTxt: null, timeEl: null, timeTxt: '', title: null, bc: null, bg: null };
      recs[id] = rec;
    } else node = rec.el;
    const cls = 'buffIco ' + group;
    if (node.className !== cls) node.className = cls;
    if (rec.bc !== item.color) { rec.bc = item.color; node.style.setProperty('--bc', item.color); }
    if (rec.bg !== item.bg) { rec.bg = item.bg; node.style.setProperty('--bg', item.bg); }
    const title = item.name + '：' + item.desc;
    if (rec.title !== title) { rec.title = title; node.title = title; }
    const iconUrl = item.icon || '';
    if (iconUrl) {
      if (!rec.imgEl) {
        if (rec.glyphEl && rec.glyphEl.parentNode === node) node.removeChild(rec.glyphEl);
        rec.glyphEl = null; rec.glyphTxt = null;
        rec.imgEl = document.createElement('img');
        rec.imgEl.alt = ''; rec.imgEl.draggable = false;
        node.appendChild(rec.imgEl);
        rec.iconUrl = null;
      }
      if (rec.iconUrl !== iconUrl) { rec.iconUrl = iconUrl; rec.imgEl.src = iconUrl; }
    } else {
      if (!rec.glyphEl) {
        if (rec.imgEl && rec.imgEl.parentNode === node) node.removeChild(rec.imgEl);
        rec.imgEl = null; rec.iconUrl = null;
        rec.glyphEl = document.createElement('span');
        node.appendChild(rec.glyphEl);
        rec.glyphTxt = null;
      }
      if (rec.glyphTxt !== item.glyph) { rec.glyphTxt = item.glyph; rec.glyphEl.textContent = item.glyph; }
    }
    const stackTxt = item.stack ? String(item.stack) : '';
    if (stackTxt) {
      if (!rec.stackEl) { rec.stackEl = document.createElement('em'); node.appendChild(rec.stackEl); rec.stackTxt = null; }
      if (rec.stackTxt !== stackTxt) { rec.stackTxt = stackTxt; rec.stackEl.textContent = stackTxt; }
    } else if (rec.stackEl) {
      if (rec.stackEl.parentNode === node) node.removeChild(rec.stackEl);
      rec.stackEl = null; rec.stackTxt = null;
    }
    const timeTxt = item.time > 0 ? (item.time >= 10 ? String(Math.ceil(item.time)) : item.time.toFixed(1)) : '';
    if (timeTxt) {
      if (!rec.timeEl) { rec.timeEl = document.createElement('i'); node.appendChild(rec.timeEl); rec.timeTxt = null; }
      if (rec.timeTxt !== timeTxt) { rec.timeTxt = timeTxt; rec.timeEl.textContent = timeTxt; }
    } else if (rec.timeEl) {
      if (rec.timeEl.parentNode === node) node.removeChild(rec.timeEl);
      rec.timeEl = null; rec.timeTxt = '';
    }
    seen[id] = 1; nodes.push(node);
  }
  /* 先删掉已不存在的状态节点，再按顺序复用/插入；常驻节点不会被移动或重建 */
  for (const k in recs) {
    if (!seen[k]) {
      const r = recs[k];
      if (r && r.el && r.el.parentNode === el) el.removeChild(r.el);
      delete recs[k];
    }
  }
  for (let j = 0; j < nodes.length; j++) {
    if (el.children[j] !== nodes[j]) el.insertBefore(nodes[j], el.children[j] || null);
  }
}
function renderHeroBuffs(h) {
  const upEl = document.getElementById('buffUp');
  const downEl = document.getElementById('buffDown');
  if (!upEl || !downEl) return;
  const groups = heroBuffGroups(h);
  const structSig = JSON.stringify({
    u: groups.up.map(v => [v.id, v.stack]),
    d: groups.down.map(v => [v.id, v.stack])
  });
  const now = (typeof G !== 'undefined' && G && G.t) || 0;
  const force = !h || h._buffStruct !== structSig;
  if (!force && h._buffUiAt != null && now - h._buffUiAt < 0.1) return;
  if (h) { h._buffStruct = structSig; h._buffUiAt = now; }
  buffRowSync(upEl, groups.up, 'up');
  buffRowSync(downEl, groups.down, 'down');
}

/* v300：测试模式·金角木桩头顶状态栏。
   与英雄左下角状态栏使用同一份 heroBuffGroups(h) 数据与排布规则：
   负面状态固定上排、增益固定下排，空行保留槽位；每排按首次出现顺序从左到右；层数在右上、剩余秒数在底部。 */
var _bhIconCache = {};
function bhIconImg(url) {
  if (!url || typeof Image === 'undefined') return null;
  var im = _bhIconCache[url];
  if (im === undefined) {
    im = new Image();
    im.src = url;
    _bhIconCache[url] = im;
  }
  return (im && im.complete && im.naturalWidth) ? im : null;
}
function bhRoundRect(X, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  X.beginPath();
  X.moveTo(x + r, y); X.lineTo(x + w - r, y); X.quadraticCurveTo(x + w, y, x + w, y + r);
  X.lineTo(x + w, y + h - r); X.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  X.lineTo(x + r, y + h); X.quadraticCurveTo(x, y + h, x, y + h - r);
  X.lineTo(x, y + r); X.quadraticCurveTo(x, y, x + r, y);
  X.closePath();
}
function dummyBuffBarGeom(h, upN, downN) {
  const nMax = Math.max(upN || 0, downN || 0, 1);
  const gap = 2, maxW = 112;
  let size = 17;
  if (nMax > 5) size = Math.max(11, Math.floor((maxW - (nMax - 1) * gap) / nMax));
  const bottom = h.y - 61;          // 名字文字上沿再留 1px
  const yUp = bottom - size;        // 下排：增益
  const yDown = yUp - gap - size;   // 上排：负面
  return { size: size, gap: gap, yUp: yUp, yDown: yDown };
}
function drawBuffIconCanvas(X, item, x, y, s, row) {
  const bc = item.color || (row === 'up' ? '#ffd76a' : '#ff6b78');
  const bg = item.bg || (row === 'up' ? '#6b4a1e' : '#64202c');
  X.save();
  bhRoundRect(X, x, y, s, s, 4); X.fillStyle = 'rgba(0,0,0,.82)'; X.fill();
  const pad = 1.2, ix = x + pad, iy = y + pad, is = Math.max(4, s - pad * 2);
  bhRoundRect(X, ix, iy, is, is, 3.2);
  const g = X.createRadialGradient(x + s * 0.42, y + s * 0.30, 1, x + s * 0.5, y + s * 0.5, s * 0.75);
  g.addColorStop(0, bg); g.addColorStop(1, '#171018');
  X.fillStyle = g; X.fill();
  X.save(); X.clip();
  const im = bhIconImg(item.icon);
  if (im) {
    const iw = im.naturalWidth || im.width || 1, ih = im.naturalHeight || im.height || 1;
    const side = Math.min(iw, ih), sx = (iw - side) / 2, sy = (ih - side) / 2;
    X.drawImage(im, sx, sy, side, side, ix, iy, is, is);
  } else {
    X.fillStyle = '#fff'; X.font = '900 ' + (s * 0.56).toFixed(1) + 'px sans-serif';
    X.textAlign = 'center'; X.textBaseline = 'middle';
    X.shadowColor = 'rgba(0,0,0,.9)'; X.shadowBlur = 2;
    X.fillText(item.glyph || '?', x + s / 2, y + s / 2 + 0.5);
    X.shadowBlur = 0;
  }
  X.restore();
  if (item.time > 0) {
    X.save(); bhRoundRect(X, ix, iy, is, is, 3.2); X.clip();
    const bh = Math.max(5, s * 0.38);
    const grd = X.createLinearGradient(0, y + s - bh, 0, y + s);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.86)');
    X.fillStyle = grd; X.fillRect(x, y + s - bh, s, bh); X.restore();
    const ts = item.time >= 10 ? String(Math.ceil(item.time)) : item.time.toFixed(1);
    X.font = 'bold ' + Math.max(6, s * 0.34).toFixed(1) + 'px monospace';
    X.textAlign = 'center'; X.textBaseline = 'alphabetic';
    X.lineWidth = 2; X.strokeStyle = 'rgba(0,0,0,.92)'; X.strokeText(ts, x + s / 2, y + s - 1.2);
    X.fillStyle = '#fff'; X.fillText(ts, x + s / 2, y + s - 1.2);
  }
  if (item.stack) {
    X.font = '900 ' + Math.max(7, s * 0.44).toFixed(1) + 'px sans-serif';
    X.textAlign = 'right'; X.textBaseline = 'top';
    X.lineWidth = 2.2; X.strokeStyle = 'rgba(0,0,0,.95)'; X.strokeText(item.stack, x + s - 1.5, y + 0.5);
    X.fillStyle = '#ffe68a'; X.fillText(item.stack, x + s - 1.5, y + 0.5);
  }
  bhRoundRect(X, ix, iy, is, is, 3.2);
  X.strokeStyle = bc; X.lineWidth = 1.25;
  X.globalAlpha = row === 'down' ? (0.78 + 0.22 * Math.sin((G.t || 0) * 5.6)) : 1;
  X.stroke(); X.restore();
}
function drawDummyBuffBar(X, h) {
  if (!h || !h.alive || !h.buffs) return;
  const groups = heroBuffGroups(h);
  const up = groups.up || [], down = groups.down || [];
  if (!up.length && !down.length) return;
  const gm = dummyBuffBarGeom(h, up.length, down.length);
  const rowW = arr => arr.length * gm.size + Math.max(0, arr.length - 1) * gm.gap;
  const drawRow = (arr, y, row) => {
    if (!arr.length) return;
    let x = h.x - rowW(arr) / 2;
    arr.forEach(it => { drawBuffIconCanvas(X, it, x, y, gm.size, row); x += gm.size + gm.gap; });
  };
  drawRow(down, gm.yDown, 'down');
  drawRow(up, gm.yUp, 'up');
}

/* 眩晕标志：绕着英雄头顶转圈的星星（深描边 + 亮黄星体 + 白芯，亮背景上也看得清）。
   只在 h.buffs.stunT > 0 时由 render 调用；前两圈的星画在脑后（偏小偏暗），后两圈画在脑前，带出转圈的立体感 */
function paintStun(X, h, sc) {
  const k = (sc || 1.62) / 1.62;
  const cx = h.x, cy = h.y - 15 * (sc || 1.62);     // 轨道中心：头顶偏上
  const rx = 17 * k, ry = 6 * k;
  const t = G.t || 0;
  X.save();
  /* 轨道：一圈虚线的椭圆环，跟着星星方向转 */
  X.strokeStyle = 'rgba(255,226,130,0.55)'; X.lineWidth = Math.max(1.4, 1.5 * k);
  if (X.setLineDash) X.setLineDash([5 * k, 4 * k]);
  X.lineDashOffset = -t * 30;
  X.beginPath(); X.ellipse(cx, cy, rx, ry, 0, 0, 6.283); X.stroke();
  if (X.setLineDash) X.setLineDash([]);
  const N = 4, stars = [];
  for (let i = 0; i < N; i++) {
    const a = t * 5.6 + i * 6.2831853 / N;          // 约 0.9 圈/秒
    stars.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, d: Math.sin(a), a: a });
  }
  stars.sort(function (p, q) { return p.d - q.d; });  // 先画脑后的，再画脑前的
  for (let i = 0; i < N; i++) {
    const s = stars[i];
    const front = (s.d + 1) / 2;                    // 0=最后面 1=最前面
    const R = (6.2 + 2.2 * front) * k;
    X.save();
    X.translate(s.x, s.y); X.rotate(s.a * 1.6 + t * 1.5);   // 星星自己也跟着转
    /* 五角星 */
    X.beginPath();
    for (let j = 0; j < 10; j++) {
      const rr = (j % 2 === 0) ? R : R * 0.46;
      const an = -Math.PI / 2 + j * Math.PI / 5;
      const px = Math.cos(an) * rr, py = Math.sin(an) * rr;
      if (j === 0) X.moveTo(px, py); else X.lineTo(px, py);
    }
    X.closePath();
    X.lineJoin = 'round';
    X.lineWidth = Math.max(2, R * 0.42);
    X.strokeStyle = '#5a2b00';
    X.stroke();
    X.fillStyle = front < 0.35 ? '#e0a92e' : '#ffe14d';
    X.fill();
    /* 高光白芯 */
    X.beginPath(); X.arc(-R * 0.10, -R * 0.14, R * 0.24, 0, 6.283);
    X.fillStyle = front < 0.35 ? '#fff0b8' : '#fffdf0'; X.fill();
    X.restore();
  }
  X.restore();
}

/* 二郎神·红刀神力：参考巨灵神愤怒之力的包裹式火焰，用多层跳动火舌 + 上升火星表现 */
function paintYjPowerFire(X, h, sc) {
  if (!h || !h.buffs || !(h.buffs.yjPower > 0)) return;
  const k = (sc || 1.62) / 1.62, t = G.t || 0;
  const cx = h.x, baseY = h.y + 9 * sc;
  X.save();
  X.globalCompositeOperation = 'lighter';
  const glowR = 34 * k * (1 + 0.08 * Math.sin(t * 13));
  X.drawImage(yjGlowSprite(), cx - glowR, h.y - 7 * sc - glowR, glowR * 2, glowR * 2);
  for (let i = 0; i < 10; i++) {
    const seed = Math.sin(h.x * 0.071 + i * 12.989) * 43758.5453;
    const rnd = seed - Math.floor(seed);
    const ph = (t * (1.25 + rnd * 0.75) + rnd) % 1;
    const side = i % 2 ? 1 : -1;
    const x0 = cx + (rnd - 0.5) * 25 * k + side * ph * 5 * k;
    const y0 = baseY - ph * 31 * k;
    const fw = (4.2 + rnd * 4.2) * k * (1 - ph * 0.35);
    const fh = (10 + rnd * 12) * k * (1 - ph * 0.25);
    const alpha = (1 - ph) * (0.50 + 0.22 * Math.sin(t * 18 + i));
    X.beginPath();
    X.moveTo(x0 - fw, y0);
    X.quadraticCurveTo(x0 - fw * 0.7, y0 - fh * 0.55, x0 + Math.sin(t * 15 + i) * 3 * k, y0 - fh);
    X.quadraticCurveTo(x0 + fw * 0.8, y0 - fh * 0.45, x0 + fw, y0);
    X.quadraticCurveTo(x0, y0 + fh * 0.28, x0 - fw, y0);
    X.closePath();
    X.fillStyle = ph < 0.38 ? 'rgba(255,224,112,' + alpha.toFixed(3) + ')'
      : (ph < 0.72 ? 'rgba(255,126,32,' + alpha.toFixed(3) + ')' : 'rgba(214,48,12,' + (alpha * 0.8).toFixed(3) + ')');
    X.fill();
  }
  for (let i = 0; i < 7; i++) {
    const seed = Math.sin(h.y * 0.053 + i * 78.233) * 24634.6345;
    const rnd = seed - Math.floor(seed);
    const ph = (t * (0.75 + rnd * 0.55) + rnd * 1.7) % 1;
    const ex = cx + (rnd - 0.5) * 28 * k + Math.sin(t * 5 + i) * 3 * k;
    const ey = baseY - ph * 38 * k;
    X.fillStyle = 'rgba(255,' + Math.round(170 + 60 * (1 - ph)) + ',70,' + ((1 - ph) * 0.75).toFixed(3) + ')';
    X.beginPath(); X.arc(ex, ey, (1.2 + rnd * 1.4) * k * (1 - ph * 0.4), 0, 6.283); X.fill();
  }
  X.restore();
}

/* 二郎神·冻结：控制时长内给敌人套一层半透明冰块虚影；控制逻辑与眩晕共用 stunT */
function paintFreezeBlock(X, h, sc) {
  if (!h || !h.buffs || (h.buffs.freezeT || 0) <= 0) return;
  const k = (sc || 1.62) / 1.62, t = G.t || 0;
  const cx = h.x, top = h.y - 32 * sc, bottom = h.y + 12 * sc;
  const w = 23 * k, pulse = 0.86 + 0.14 * Math.sin(t * 8);
  X.save();
  X.globalAlpha = pulse;
  const gg = X.createLinearGradient(cx - w, top, cx + w, bottom);
  gg.addColorStop(0, 'rgba(232,252,255,.42)');
  gg.addColorStop(0.48, 'rgba(126,218,255,.24)');
  gg.addColorStop(1, 'rgba(72,158,230,.38)');
  X.fillStyle = gg;
  X.strokeStyle = 'rgba(224,248,255,.82)';
  X.lineWidth = Math.max(1.4, 1.8 * k);
  X.lineJoin = 'round';
  X.beginPath();
  X.moveTo(cx - w * 0.72, bottom);
  X.lineTo(cx - w, top + 11 * k);
  X.lineTo(cx - w * 0.28, top - 3 * k);
  X.lineTo(cx + w * 0.52, top);
  X.lineTo(cx + w, top + 13 * k);
  X.lineTo(cx + w * 0.68, bottom);
  X.closePath();
  X.fill(); X.stroke();
  X.strokeStyle = 'rgba(255,255,255,.48)';
  X.lineWidth = Math.max(1, 1.1 * k);
  X.beginPath();
  X.moveTo(cx - w * 0.28, top - 2 * k); X.lineTo(cx - w * 0.08, bottom - 2 * k);
  X.moveTo(cx + w * 0.48, top + 2 * k); X.lineTo(cx + w * 0.12, bottom - 5 * k);
  X.moveTo(cx - w * 0.82, top + 15 * k); X.lineTo(cx + w * 0.72, top + 10 * k);
  X.stroke();
  X.globalAlpha = 0.75;
  X.fillStyle = '#e8fbff';
  const shards = [[-w * 0.95, top + 12 * k, 4 * k], [w * 0.92, top + 16 * k, 3.4 * k], [-w * 0.55, bottom, 3 * k]];
  shards.forEach(q => {
    X.beginPath(); X.moveTo(q[0], q[1] - q[2]); X.lineTo(q[0] + q[2] * 0.55, q[1]); X.lineTo(q[0], q[1] + q[2]); X.lineTo(q[0] - q[2] * 0.55, q[1]); X.closePath(); X.fill();
  });
  X.restore();
}

function isRoller(h) { return !!(h && h.isHero && h.def && h.def.id === 'julingshen'); }
/* 霸体：独立的增益状态（buffs.superArmor）。免疫眩晕/减速/停滞/击退等负面状态；
   战斗状态（combatT）不属于负面状态，不受霸体影响，也清不掉。
   目前由巨灵滚滚在进入滚动状态时自动附加、滚动彻底结束时自动取消（含被破坏后的 1 秒减速期） */
function hasSuperArmor(h) { return !!(h && h.buffs && h.buffs.superArmor); }
function endRoll(h) {
  if (!h || !h.roll) return;
  h.roll = 0; h.rollT = 0; h.rollSpin = 0; h.rollDir = 0; h.rollBreakT = 0; h.rollDustT = 0; h.runT = 0;
  if (h.buffs) h.buffs.superArmor = 0;          // 结束滚动：自动取消霸体增益
  h._rlx = h.x; h._rly = h.y;
}
/* 滚动被破坏：不立刻停下，先进入 1 秒减速期（roll 仍为 1：保持霸体与旋转渲染，转速渐降，不再撞人） */
function breakRoll(h) {
  if (!h || !h.roll || h.rollBreakT > 0) return;
  h.rollBreakT = ROLL.endRamp;
}
/* 当前转速系数：正常滚动前 1 秒 0→1 线性加速；减速期 1→0 线性降速 */
function rollSpinFactor(h) {
  if (!h || !h.roll) return 0;
  if (h.rollBreakT > 0) return Math.max(0, Math.min(1, h.rollBreakT / ROLL.endRamp));
  return Math.max(0, Math.min(1, (h.rollT || 0) / ROLL.spinRamp));
}
function startRoll(h) {
  h.roll = 1; h.rollT = 0; h.rollSpin = 0; h.rollDir = h.face < 0 ? -1 : 1; h.rollBreakT = 0; h.rollDustT = 0; h.runT = 0;
  if (h.buffs) h.buffs.superArmor = 1;          // 进入滚动：自动附加霸体增益
  h._rlx = h.x; h._rly = h.y;
  G.fx.push({ x: h.x, y: h.y - 54, txt: '巨灵滚滚', t: 1.0, col: '#ffb066' });
  G.fx.push({ x: h.x, y: h.y - 6, r: 30, ring: true, t: 0.32, col: '#ffb066' });
  try { if (G.heroes[0] === h) SFX.pick(); } catch (e) {}
}
/* 撞人：200% 攻击 + 眩晕 0.9 秒（v394 原 1.5s -40%）→ 立即结束滚动状态（霸体增益随 endRoll 一并取消） */
function rollSlam(h, o) {
  const dmg = h.atk * heroAttackMul(h) * fDmg(h) * ROLL.ratio;
  const got = hurt(h, o, dmg, { skill: true });
  const stunHit = !!(o.buffs && !o.dead && !controlImmune(o));
  if (stunHit) {
    o.buffs.stun = Math.max(o.buffs.stun || 0, ROLL.stun);
    o.buffs.stunT = Math.max(o.buffs.stunT || 0, ROLL.stun);
    o.buffs.stunSrc = { url: ROLL_ICON, name: '巨灵滚滚' };
  }
  G.fx.push({ x: o.x, y: o.y - 6, r: 38, ring: true, t: 0.28, col: '#ffb066' });
  G.fx.push({ x: o.x, y: o.y - 8, r: 28, boom: 1, t: 0.22, col: '#ffe0a3' });
  if (stunHit) G.fx.push({ x: o.x, y: o.y - 48, txt: '晕', t: 0.8, col: '#ffe08a' });
  shakeCam(3.2, o.x, o.y);
  h.combatT = COMBAT_HOLD;
  endRoll(h);
  return got;
}
/* 每帧：战斗状态衰减 + 巨灵神的蓄力 / 滚动推进（放在移动与 AI 走完之后调用） */
function tickRoll(h, dt) {
  if (h.combatT > 0) h.combatT = Math.max(0, h.combatT - dt);
  if (!isRoller(h)) return;
  const px = h._rlx, py = h._rly;
  h._rlx = h.x; h._rly = h.y;
  if (h.roll) {
    /* 霸体（增益状态）兜底：持有霸体期间任何外来眩晕/减速都不生效，每帧强制清干净 */
    if (hasSuperArmor(h)) { h.buffs.stunT = 0; h.buffs.stun = 0; h.buffs.slow = 0; h.buffs.slowT = 0; }
    if (h.rollBreakT > 0) {
      /* 被破坏后的减速期：1 秒内转速从当前值线性降到 0，不再撞人；降完后才彻底结束滚动 */
      const k0 = Math.max(0, Math.min(1, h.rollBreakT / ROLL.endRamp));
      h.rollSpin = (h.rollSpin || 0) + dt * ROLL.rev * 6.2831853 * k0;
      h.rollBreakT -= dt;
      if (h.rollBreakT <= 0) { endRoll(h); return; }
      h.rollDustT = (h.rollDustT || 0) + dt * k0;
      if (h.rollDustT >= 0.07) {
        h.rollDustT -= 0.07;
        G.fx.push({ x: h.x + rnd(-8, 8), y: h.y + 8 + rnd(-2, 2), r: 11, ring: true, t: 0.22, col: '#e8d3ae' });
      }
      return;
    }
    h.rollT += dt;
    /* 起步前 1 秒转速从 0 线性加速到每秒 5 圈 */
    const k = Math.max(0, Math.min(1, h.rollT / ROLL.spinRamp));
    h.rollSpin = (h.rollSpin || 0) + dt * ROLL.rev * 6.2831853 * k;
    /* 停步不再解除滚动；变仙鹤 / 倒地 / 被破控（眩晕等）会打断 → 进入 1 秒减速期 */
    if ((h.buffs.stunT || 0) > 0 || h.craneT > 0) { breakRoll(h); return; }
    /* 滚动带起的尘土（每 0.07 秒一小圈） */
    h.rollDustT = (h.rollDustT || 0) + dt;
    if (h.rollDustT >= 0.07) {
      h.rollDustT -= 0.07;
      G.fx.push({ x: h.x + rnd(-8, 8), y: h.y + 8 + rnd(-2, 2), r: 11, ring: true, t: 0.22, col: '#e8d3ae' });
    }
    /* 撞人判定：活着的敌方英雄 + 小怪 / 精英（命中后由 rollSlam 转入减速期，减速期内不再重复撞） */
    const sum = heroRadius(h) + ROLL.touch;
    for (let i = 0; i < G.heroes.length; i++) {
      const o = G.heroes[i];
      if (o === h || o.team === h.team || !o.alive || o.dead) continue;
      if (D2(h, o) < hitRadius(o) + sum) { rollSlam(h, o); return; }
    }
    for (let i = 0; i < G.creeps.length; i++) {
      const c = G.creeps[i];
      if (c.dead) continue;
      if (D2(h, c) < hitRadius(c) + sum) { rollSlam(h, c); return; }
    }
    return;
  }
  /* 起滚条件只有一个：非战斗状态满 2 秒（不需要移动，施法/站桩都算）。
     被硬控（眩晕）或变仙鹤期间不真正起滚，蓄力保留，状态一解除立刻起滚 */
  if ((h.combatT || 0) > 0) { h.runT = 0; return; }
  h.runT = (h.runT || 0) + dt;
  if (h.runT >= ROLL.run && (h.buffs.stunT || 0) <= 0 && h.craneT <= 0) startRoll(h);
}

