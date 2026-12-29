/* ============================================================
 * 夺桃像素版 · 功能模块：头顶 HUD
 * 文件：js/hud-overhead.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 16522–16666 行）
 * 说明：头顶玩家昵称（人机用生成名）、绿色分格血条、等级徽章与 HUD 绘制
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* v316：头顶只写玩家昵称——本地玩家取改名后的名字，远端真人取各自昵称，人机取生成的“人机+数字”名字。
   没有昵称时本地显示“你”，其余退回英雄名，保证任何模式下头顶都有名字。 */
function heroHeadName(h) {
  if (!h) return '';
  if (h.isPlayer) {
    var pn = (typeof SAVE !== 'undefined' && SAVE && typeof SAVE.playerName === 'string') ? cleanPlayerName(SAVE.playerName) : '';
    if (!pn && typeof NET !== 'undefined' && NET && NET.name) pn = cleanPlayerName(NET.name);
    if (!pn) { try { pn = cleanPlayerName(currentPlayerName()); } catch (e) { pn = ''; } }
    return pn || '你';
  }
  var n = cleanPlayerName(h.name || '');
  if (!n) n = (h.def && h.def.name) || (h.hero && h.hero.name) || '';
  return n;
}
/* v316：左下角蓝色经验条读数。与 addXp 的升级公式保持一致：升到下一级需要 70 + 45 × (当前等级 - 1) 经验；
   16 级为满级，经验条显示满格。 */
function heroXpNeed(h) {
  var lv = Math.max(1, ((h && h.level) | 0) || 1);
  return 70 + 45 * (Math.min(16, lv) - 1);
}
function heroXpRatio(h) {
  var lv = Math.max(1, ((h && h.level) | 0) || 1);
  if (lv >= 16) return 1;
  return clamp(((h && h.xp) || 0) / heroXpNeed(h), 0, 1);
}
function bar(x, y, w, p, col) {
  X.fillStyle = '#00000090'; X.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
  X.fillStyle = col; X.fillRect(x - w / 2, y, w * clamp(p, 0, 1), 4);
}

/* 原版风格血条：黑框 + 一格一格的绿格（每格 500 血）+ 左侧圆形等级徽章。
   规则：一格 = 500 血；血条总长度恒等于满血宽度 w，每 500 血占一格；
   生命上限不是 500 整数倍的英雄，末端那一格按比例只占一段（如 2200 血的末格只有 200 血 → 只画 0.4 格宽），
   当前血量同一算法：剩 200 血就只亮 0.4 格。满血时整条正好从第一格铺到末端，不会露出空格底 */
var BAR_CELL = 500;
/* 血条的"框 + 每格底色 + 格间竖线 + 等级徽章 + 等级数字"全是静态的，
   按 (生命上限, 宽度, 敌我) 预烘焙成 3 倍超采样精灵，每帧只 drawImage 两次；
   真正在变的血量仍用 fillRect 画，像素边界和原来完全一致 */
var BAR_SPR = {}, BAR_SPR_N = 0;
function barSprites(maxHp, w, en) {
  const MHP = Math.max(1, Math.round(maxHp || 1));
  const _u417 = (typeof uiSkinOn === 'function' && uiSkinOn());
  const key = MHP + '|' + Math.round(w) + '|' + (en ? 1 : 0) + (_u417 ? '|u417' : '');
  let b = BAR_SPR[key];
  if (b) return b;
  const cells = Math.max(1, Math.ceil(MHP / BAR_CELL));                     // 共几格（末格可能不足 500）
  const unit = w / (MHP / BAR_CELL);                                        // 一整格（500 血）的像素宽：满血正好铺满 w
  const tail = (MHP % BAR_CELL) ? unit * (MHP % BAR_CELL) / BAR_CELL : unit; // 末格实际宽度：不足 500 按比例
  const SS = 3, W = w + 22, H = 22, ox = 19, oy = 9;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(W * SS); cv.height = Math.ceil(H * SS);
  const g = cv.getContext('2d'); g.scale(SS, SS);
  if (_u417) {
    /* v417（Round40）：头顶血条去粗金框——1px 深色圆角描边 + 更暗底槽 + 细边等级圆标（尺寸 −11%；位置/尺寸不变） */
    const rrb = (x, y, ww, hh, r) => {
      g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + ww - r, y); g.quadraticCurveTo(x + ww, y, x + ww, y + r);
      g.lineTo(x + ww, y + hh - r); g.quadraticCurveTo(x + ww, y + hh, x + ww - r, y + hh);
      g.lineTo(x + r, y + hh); g.quadraticCurveTo(x, y + hh, x, y + hh - r);
      g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
    };
    g.fillStyle = 'rgba(0,0,0,0.55)'; rrb(ox - 1, oy - 1, w + 2, 7, 2); g.fill();
    g.fillStyle = en ? '#190908' : '#0a100c'; g.fillRect(ox, oy, w, 5);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (var j = 1; j * BAR_CELL < MHP; j++) g.fillRect(ox + j * unit - 1, oy, 1, 5);
    g.fillStyle = 'rgba(18,13,28,0.86)'; g.beginPath(); g.arc(ox - 9, oy + 2.5, 6.4, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(245,211,138,0.66)'; g.lineWidth = 1; g.beginPath();
    g.arc(ox - 9, oy + 2.5, 6.4, 0, 6.283); g.stroke();
    b = BAR_SPR[key] = { cv: cv, cells: cells, unit: unit, tail: tail, maxHp: MHP, ox: ox, oy: oy, W: W, H: H, lv: {}, u417: 1 };
  } else {
  const cBg = en ? '#33120f' : '#173015';
  /* P0：头顶血条外框并入深紫+描金玻璃风（同样只预烘一次，每帧仍只 drawImage） */
  g.fillStyle = '#1a0e2b'; g.fillRect(ox - 2, oy - 2, w + 4, 9);
  g.fillStyle = '#f5d38a'; g.fillRect(ox - 2, oy - 2, w + 4, 1);
  g.fillStyle = cBg; g.fillRect(ox, oy, w, 5);
  g.fillStyle = '#0d0918';
  for (var j = 1; j * BAR_CELL < MHP; j++) g.fillRect(ox + j * unit - 1, oy, 1, 5);   // 只在满格之间画竖线，末端残格不切
  g.fillStyle = '#1b0d2d'; g.beginPath(); g.arc(ox - 9, oy + 2.5, 7.2, 0, 6.283); g.fill();
  g.strokeStyle = '#f5d38a'; g.lineWidth = 1.3; g.beginPath();
  g.arc(ox - 9, oy + 2.5, 7.2, 0, 6.283); g.stroke();
  g.strokeStyle = '#8fe6ff'; g.lineWidth = 0.8; g.beginPath();
  g.arc(ox - 9, oy + 2.5, 5.6, 0, 6.283); g.stroke();
  b = BAR_SPR[key] = { cv: cv, cells: cells, unit: unit, tail: tail, maxHp: MHP, ox: ox, oy: oy, W: W, H: H, lv: {} };
  }
  /* 升级 / 加天赋会改生命上限，精灵按上限缓存；条目太多整体清一次，防止老机型内存越吃越多 */
  if (++BAR_SPR_N > 160) { BAR_SPR = {}; BAR_SPR_N = 1; BAR_SPR[key] = b; }
  return b;
}
function barLevelSprite(b, lv) {
  let lc = b.lv[lv];
  if (lc) return lc;
  const SS = 3, S = 20;
  lc = document.createElement('canvas'); lc.width = S * SS; lc.height = S * SS;
  const g = lc.getContext('2d'); g.scale(SS, SS);
  g.fillStyle = '#fff6df'; g.font = 'bold 9px "DT UI Num",monospace'; g.textAlign = 'center';
  g.fillText(lv, S / 2, S / 2 + 3.5);
  b.lv[lv] = lc;
  return lc;
}
function heroBar(x, y, w, h, en) {
  const MHP = Math.max(1, Math.round(h.maxHp || 1));
  const b = barSprites(MHP, w, en);
  const cells = b.cells, unit = b.unit, left = x - w / 2;
  X.drawImage(b.cv, left - b.ox, y - b.oy, b.W, b.H);
  const cMain = en ? '#c0261f' : '#2f9e28';
  const cHi = en ? '#ff7a5e' : '#63e04f';
  /* 一格固定 500 血：整格宽 unit，末格不足 500 时只占按比例的一小段 tail；
     当前血量 hp 也按 500 一格换算 —— hp=200 就只亮 0.4 格 */
  const hp = clamp(h.hp || 0, 0, MHP);
  /* v374：先一色画完所有格的主体，再换高光色画顶部 2px（原来每格切换 2 次 fillStyle，满血 5 格 = 10 次状态切换）
     v375：同一遍的所有格合并成一条路径，一次 fill（满血 5 格 = 10 次 fillRect → 2 次 fill） */
  X.fillStyle = cMain;
  X.beginPath();
  for (var i = 0; i < cells; i++) {
    const capI = Math.min(BAR_CELL, MHP - i * BAR_CELL);     // 这一格的容量：整格 500，末格 1~500
    const fill = clamp((hp - i * BAR_CELL) / capI, 0, 1);
    if (fill <= 0) break;
    const cwI = capI >= BAR_CELL ? unit : b.tail;            // 末格不足 500：只占按比例的那段宽，不再留空格底
    /* 只有后面还跟着下一格的，才留 1px 给格间竖线；最后一格直接顶到血条右端 */
    const fw = (i < cells - 1 ? cwI - 1 : cwI) * fill;
    X.rect(left + i * unit, y, fw, 5);
  }
  X.fill();
  X.fillStyle = cHi;
  X.beginPath();
  for (var i2 = 0; i2 < cells; i2++) {
    const capI2 = Math.min(BAR_CELL, MHP - i2 * BAR_CELL);
    const fill2 = clamp((hp - i2 * BAR_CELL) / capI2, 0, 1);
    if (fill2 <= 0) break;
    const cwI2 = capI2 >= BAR_CELL ? unit : b.tail;
    const fw2 = (i2 < cells - 1 ? cwI2 - 1 : cwI2) * fill2;
    X.rect(left + i2 * unit, y, fw2, 2);
  }
  X.fill();
  /* 护盾白格：500 护盾 = 1 格，紧贴当前血量右侧绘制。
     血量没满时先铺在血条空格上；护盾超过已损失血量的部分，在血条右端向右追加同宽白格。
     v295 起仅显示技能护盾（buffs.shield）；青虹剑溢出治疗转护盾已删除。 */
  const shieldAll = Math.max(0, (h.buffs && h.buffs.shield) || 0);
  if (shieldAll > 0.5) {
    const hpC = clamp(hp, 0, MHP);
    const s1 = hpC + shieldAll;
    const scaleHp = w / MHP;                          // 每点血对应的像素（末格残血也连续）
    const segs = [];
    for (let si = 0; si < cells; si++) {
      const cs = si * BAR_CELL;
      segs.push({ s: cs, e: Math.min(MHP, cs + BAR_CELL), x: left + si * unit, dw: (si < cells - 1 ? unit - 1 : b.tail) });
    }
    let extW = 0;
    if (s1 > MHP) {
      extW = (s1 - MHP) * scaleHp;
      /* 追加段的黑框 + 顶部高光，风格与预烘焙血条外框一致 */
      if (b.u417) {
        X.fillStyle = 'rgba(0,0,0,0.55)'; X.fillRect(left + w - 1, y - 1, extW + 2, 7);
      } else {
        X.fillStyle = '#1a0e2b'; X.fillRect(left + w - 1, y - 2, extW + 3, 9);
        X.fillStyle = '#f5d38a'; X.fillRect(left + w - 1, y - 2, extW + 3, 1);
      }
      const extN = Math.ceil((s1 - MHP) / BAR_CELL);
      for (let k = 0; k < extN; k++) {
        segs.push({ s: MHP + k * BAR_CELL, e: MHP + (k + 1) * BAR_CELL, x: left + w + k * unit, dw: unit - 1 });
      }
    }
    segs.forEach(g => {
      const o0 = Math.max(hpC, g.s), o1 = Math.min(s1, g.e);
      if (o1 <= o0) return;
      const gw = g.e - g.s;
      const px0 = g.x + (o0 - g.s) / gw * g.dw;
      const fw = (o1 - o0) / gw * g.dw;
      if (fw <= 0) return;
      X.fillStyle = '#e9f0fb'; X.fillRect(px0, y, fw, 5);
      X.fillStyle = '#ffffff'; X.fillRect(px0, y, fw, 2);
    });
    /* 追加白格之间的 1px 竖分隔线（与原有血格一致） */
    if (extW > 0) {
      X.fillStyle = '#0d0918';
      for (let k = 1; MHP + k * BAR_CELL < s1 - 0.5; k++) {
        X.fillRect(left + w + k * unit - 1, y, 1, 5);
      }
    }
  }
  /* v316：头顶还原原版界面（名字 + 绿色血条 + 圆形等级数字）；HP 前缀与蓝色经验条改到屏幕左下角状态栏 */
  X.drawImage(barLevelSprite(b, String(h.level || 1)), left - 19, y - 7.5, 20, 20);
  if (X.textAlign !== 'left') X.textAlign = 'left';
}

