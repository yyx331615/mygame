/* ============================================================
 * 夺桃像素版 · 功能模块：HUD 图标与组装
 * 文件：js/hud-icons.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 16882–17233 行）
 * 说明：仙桃像素画、五行符小图标、技能图标（含小白龙终式）、技能树/摇杆/按钮 HUD 组装布局
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 仙桃（照原版造型：红尖顶 + 粉晕 + 奶白桃身，16×16 像素格） ---------- */
const PEACH_ART = [
  '.......rr.......',
  '......rRRr......',
  '.....rRHRRr.....',
  '....rRHRRRRr....',
  '...rRHRRRRRRr...',
  '..rRHRRRRRRRRr..',
  '.rRRRRRRRRRRRRr.',
  '.rRRRRRRRRRRRRr.',
  '.rRRRRRRRRRRRRr.',
  '.rRRRRRRRRRRRRr.',
  '.rPPPPPPPPPPPPR.',
  '.WPPPPPPPPPPPPw.',
  '..wWWWWWWWWWWw..',
  '...wWWWWWWWWw...',
  '....wWWWWWWw....',
  '.....wwwwww.....'
];
const PEACH_N = 16;          // 像素格边长
const PEACH_PAL = { R: '#e8454c', r: '#a51f30', H: '#ff9fa6', P: '#ff9a9e', W: '#fff4e6', w: '#ddc2a0', G: '#5fbf6a' };
const PEACH_PAL_GOLD = { R: '#f2b52a', r: '#9c6a08', H: '#ffeaa3', P: '#ffd35c', W: '#fffaea', w: '#d8ac4e', G: '#ffd75e' };
/* 桃子按 (u, 配色) 预渲染成小图缓存，战斗里只 drawImage：原来每颗桃要画 100+ 个 fillRect */
const PEACH_CV = {}, GLOW_CV = {};
const PEACH_SS_GOLD = 3;     // 金桃精灵超采样倍数：世界要被 ZOOM×DPR 放大，按 1:1 出图会糊
function peachSprite(u, gold) {
  const ss = gold ? PEACH_SS_GOLD : 1;
  const key = (gold ? 'g' : 'r') + '|' + u + '|' + ss;
  let cv = PEACH_CV[key];
  if (cv) return cv;
  const e = u * ss;                                    // 每格实际像素
  const W = Math.max(2, Math.round(PEACH_N * e));
  cv = document.createElement('canvas');
  cv.width = W; cv.height = W;
  const g = cv.getContext('2d');
  const PAL = gold ? PEACH_PAL_GOLD : PEACH_PAL;
  const ox = 0, oy = 0;
  for (let r = 0; r < PEACH_ART.length; r++) {
    const row = PEACH_ART[r];
    const y0 = Math.round(oy + r * e), y1 = Math.round(oy + (r + 1) * e);
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      const col = PAL[ch];
      if (!col) continue;
      const x0 = Math.round(ox + c * e), x1 = Math.round(ox + (c + 1) * e);
      g.fillStyle = col;
      g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
  }
  PEACH_CV[key] = cv;
  return cv;
}
function glowSprite(col) {
  let cv = GLOW_CV[col];
  if (cv) return cv;
  const S = 96;
  cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
  rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(255,120,160,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  GLOW_CV[col] = cv;
  return cv;
}
function paintPeach(X, x, y, u, glow, pal) {
  const gold = pal === PEACH_PAL_GOLD;
  const cv = peachSprite(u, gold);
  const W = Math.max(2, Math.round(PEACH_N * u)), Hh = W;   // 显示尺寸与超采样无关，画布更大只是更清晰
  const ox = Math.round(x - W / 2), oy = Math.round(y - Hh);
  if (glow) {
    const gs = glowSprite(glow), rad = W * 0.85 * 2;
    X.drawImage(gs, x - rad / 2, oy + Hh * 0.5 - rad / 2, rad, rad);
  }
  if (gold) {                       // 金桃用高分辨率源，缩放时开插值才吃得到细节
    const sm = X.imageSmoothingEnabled;
    if (!sm) X.imageSmoothingEnabled = true;
    X.drawImage(cv, ox, oy, W, Hh);
    if (!sm) X.imageSmoothingEnabled = false;
  } else {
    X.drawImage(cv, ox, oy, W, Hh);
  }
}
/* 五行符小图标：给英雄名字右下方用，圆形裁切显示原版符文图，不写五行文字 */
/* v372：符文徽章预烘焙成 3x 精灵（圆形裁切 + 黑底 + 边框 + 符文图），每帧 1 次 drawImage。
   原来每英雄每帧 1 次 clip()（最贵的 Canvas 状态切换之一）+ 3 次 arc + 2 次 fill + 1 次 stroke。
   符文图加载完成后才烘；未加载时仍走原矢量兜底，图一到就重烘。 */
var RUNE_BADGE_CV = {};
function runeBadgeSprite(type, size) {
  const info = RUNE_INFO[type] || { c: '#cfe0ff' };
  const ri = RUNE_IMGS[type];
  const key = type + '|' + Math.round(size);
  let sp = RUNE_BADGE_CV[key];
  if (sp && sp.ri === ri && sp.ok) return sp;
  const S = Math.round(size) + 6;
  const SS = 3, r = size / 2, cx = S / 2, cy = S / 2;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(S * SS); cv.height = Math.ceil(S * SS);
  const g = cv.getContext('2d'); g.scale(SS, SS);
  g.beginPath(); g.arc(cx, cy, r + 1, 0, 6.2832);
  g.fillStyle = 'rgba(8,6,14,.9)'; g.fill();
  const ready = !!(ri && ri.complete && ri.naturalWidth);
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.clip();
  if (ready) {
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(ri, cx - r, cy - r, size, size);
  } else {
    g.fillStyle = info.c;
    g.beginPath(); g.moveTo(cx, cy - r * 0.75); g.lineTo(cx + r * 0.75, cy); g.lineTo(cx, cy + r * 0.75); g.lineTo(cx - r * 0.75, cy); g.closePath(); g.fill();
  }
  g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, 6.2832);
  g.strokeStyle = info.c; g.lineWidth = 1.5; g.stroke();
  sp = { cv: cv, S: S, ri: ri, ok: ready };
  RUNE_BADGE_CV[key] = sp;
  return sp;
}
function paintRuneBadge(c, type, cx, cy, size) {
  const sp = runeBadgeSprite(type, size);
  c.drawImage(sp.cv, cx - sp.S / 2, cy - sp.S / 2, sp.S, sp.S);
}
function peachSpriteFor(u, gold) { return peachSprite(u, gold); }
function peachDataURL(u) {
  try {
    const cv = document.createElement('canvas');
    cv.width = PEACH_N * u; cv.height = PEACH_N * u;
    const g = cv.getContext && cv.getContext('2d');
    if (!g) return '';
    paintPeach(g, PEACH_N * u / 2, PEACH_N * u, u, null);
    return cv.toDataURL();
  } catch (e) { return ''; }
}

/* ---------- 像素技能图标（仿原版紫罗兰圆盘 + 品红光纹，16×16 像素格放大） ---------- */
const GLYPH = {
  proj:   { c: '#ffd0f4', p: [[3,11,3,2],[5,10,3,2],[7,8,3,2],[9,6,3,2],[11,4,4,4],[13,3,2,2],[2,13,2,2]] },
  multi:  { c: '#ffd0f4', p: [[7,11,3,3],[3,8,3,3],[11,8,3,3],[7,4,3,3],[5,2,2,2],[11,2,2,2]] },
  aoe:    { c: '#ffe0f8', p: [[7,2,3,12],[2,7,13,3],[5,5,7,7],[7,7,3,3]] },
  zone:   { c: '#ffd0f4', p: [[5,3,2,2],[9,3,2,2],[12,6,2,2],[12,9,2,2],[9,12,2,2],[5,12,2,2],[2,9,2,2],[2,6,2,2],[7,7,3,3]] },
  dash:   { c: '#ffe0f8', p: [[3,4,2,3],[3,9,2,3],[6,5,2,2],[6,9,2,2],[9,4,2,3],[9,9,2,3],[12,7,3,3]] },
  cone:   { c: '#ffd0f4', p: [[3,7,3,3],[6,6,3,2],[6,9,3,2],[9,4,3,2],[9,10,3,2],[12,2,3,2],[12,12,3,2],[12,6,3,4]] },
  heal:   { c: '#c8ffe8', p: [[6,3,4,10],[3,6,10,4],[7,7,2,2],[1,1,2,2],[13,13,2,2]] },
  buff:   { c: '#ffe8a8', p: [[7,4,3,9],[4,7,9,3],[7,2,3,3],[12,3,2,2],[2,10,2,2]] },
  pull:   { c: '#e6c8ff', p: [[5,3,2,2],[9,3,2,2],[12,6,2,2],[12,10,2,2],[9,12,2,2],[4,11,2,2],[2,7,2,2],[7,7,3,3]] },
  summon: { c: '#ffd0f4', p: [[4,3,2,3],[10,3,2,3],[4,6,9,5],[6,7,2,2],[11,7,2,2],[5,10,2,2],[8,10,2,2],[11,10,2,2],[7,12,3,2]] },
  sword:  { c: '#fff0c0', p: [[2,2,3,3],[11,2,3,3],[4,4,3,3],[9,4,3,3],[6,6,4,4],[3,10,3,3],[10,10,3,3],[2,13,2,2],[12,13,2,2]] },
  rune:   { c: '#ffe6c0', p: [[4,3,2,11],[10,3,2,11],[6,5,5,2],[6,10,5,2],[7,7,3,3]] },
  crane:  { c: '#ffffff', p: [[5,8,7,3],[2,9,3,2],[11,4,2,5],[9,3,3,2],[7,3,2,1],[6,11,1,3],[9,11,1,3],[6,7,4,2]], acc: [[10,2,2,2,'#e0483c']] }
};
/* 原版技能图标（APK UI\Icon\SkillIcon 导出，Skill02/03/04 = 技能1/2/3） */
var SKILL_ICONS = {
  ouyi: ["assets/ui/icon_ouyi_s1.png", "assets/ui/icon_ouyi_s2.png", "assets/ui/icon_ouyi_s3.png"],
  honghaier: ["assets/ui/icon_honghaier_s1.png", "assets/ui/icon_honghaier_s2.png", "assets/ui/icon_honghaier_s3.png"],
  qingshe: ["assets/ui/icon_qingshe_s1.png", "assets/ui/icon_qingshe_s2.png", "assets/ui/icon_qingshe_s3.png"],
  change: ["assets/ui/icon_change_s1.png", "assets/ui/icon_change_s2.png", "assets/ui/icon_change_s3.png"],
  anglidaxian: ["assets/ui/icon_anglidaxian_s1.png", "assets/ui/icon_anglidaxian_s2.png", "assets/ui/icon_anglidaxian_s3.png"],
  jinjiao: ["assets/ui/icon_jinjiao_s1.png", "assets/ui/icon_jinjiao_s2.png", "assets/ui/icon_jinjiao_s3.png"],
  yangjian: ["assets/ui/icon_yangjian_s1.png", "assets/ui/icon_yangjian_s2.png", "assets/ui/icon_yangjian_s3.png"],
  julingshen: ["assets/ui/icon_julingshen_s1.png", "assets/ui/icon_julingshen_s2.png", "assets/ui/icon_julingshen_s3.png"],
  liushadawang: ["assets/ui/icon_liushadawang_s1.png", "assets/ui/icon_liushadawang_s2.png", "assets/ui/icon_liushadawang_s3.png"],
  baixiangwang: ["assets/ui/icon_baixiangwang_s1.png", "assets/ui/icon_baixiangwang_s2.png", "assets/ui/icon_baixiangwang_s3.png"],
  xiaobailong: ["assets/ui/icon_xiaobailong_s1.png", "assets/ui/icon_xiaobailong_s2.png", "assets/ui/icon_xiaobailong_s3.png"]
};
/* 小白龙专属图标：普攻键=龙斩（Skill01），终式态切到 Skill01_1 / Skill02_1 / Skill03_1 */
var XBL_ART = {
  atk: "assets/ui/icon_xiaobailong_atk.png",
  atk1: "assets/ui/icon_xiaobailong_atk_final.png",
  s0: "assets/ui/icon_xiaobailong_s1.png", s0_1: "assets/ui/icon_xiaobailong_s1_final.png",
  s1: "assets/ui/icon_xiaobailong_s2.png", s1_1: "assets/ui/icon_xiaobailong_s2_final.png",
  s2: "assets/ui/icon_xiaobailong_s3.png"
};
/* P0：每英雄普攻图标（3 技能 + 1 普攻 = 4 张 128×128 本地白金色线描图标） */
var ATK_ICONS = {
  ouyi: "assets/ui/icon_ouyi_atk.png",
  honghaier: "assets/ui/icon_honghaier_atk.png",
  qingshe: "assets/ui/icon_qingshe_atk.png",
  change: "assets/ui/icon_change_atk.png",
  anglidaxian: "assets/ui/icon_anglidaxian_atk.png",
  jinjiao: "assets/ui/icon_jinjiao_atk.png",
  yangjian: "assets/ui/icon_yangjian_atk.png",
  julingshen: "assets/ui/icon_julingshen_atk.png",
  liushadawang: "assets/ui/icon_liushadawang_atk.png",
  baixiangwang: "assets/ui/icon_baixiangwang_atk.png",
  xiaobailong: "assets/ui/icon_xiaobailong_atk.png"
};
function pxIcon(kind, hue) {
  const S = 96, cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext && cv.getContext('2d');
  if (!g) return cv;
  g.scale(2, 2);                       // 2× 分辨率绘制，缩小到按钮尺寸时边缘更干净
  const cold = hue === 'crane', gold = hue === 'gold';
  const r1 = cold ? '#d8f2ff' : gold ? '#fff2d2' : '#c07cf0';
  const r2 = cold ? '#7fb6d4' : gold ? '#d99a38' : '#6a2b8c';
  const r3 = cold ? '#162833' : gold ? '#35200a' : '#1b0726';
  // 外发光
  g.save();
  g.shadowColor = cold ? 'rgba(150,220,255,.7)' : gold ? 'rgba(255,200,110,.7)' : 'rgba(220,120,255,.7)';
  g.shadowBlur = 4;
  const grd = g.createRadialGradient(17, 13, 2, 24, 24, 26);
  grd.addColorStop(0, r1); grd.addColorStop(0.52, r2); grd.addColorStop(1, r3);
  g.fillStyle = grd; g.beginPath(); g.arc(24, 24, 23, 0, 6.283); g.fill();
  g.restore();
  // 外圈石纹镶边
  g.strokeStyle = cold ? '#8fc7e0' : gold ? '#e0b062' : '#a45ad8';
  g.lineWidth = 1.6; g.beginPath(); g.arc(24, 24, 22.4, 0, 6.283); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.22)';
  g.lineWidth = 1; g.beginPath(); g.arc(24, 24, 20.6, 0, 6.283); g.stroke();
  // 内圈光环
  g.strokeStyle = cold ? 'rgba(230,250,255,.55)' : gold ? 'rgba(255,224,168,.55)' : 'rgba(255,150,240,.5)';
  g.lineWidth = 1.6; g.beginPath(); g.arc(24, 24, 18, 0, 6.283); g.stroke();
  // 底纹光斑
  g.fillStyle = cold ? 'rgba(255,255,255,.16)' : 'rgba(255,110,230,.18)';
  g.fillRect(9, 9, 5, 2); g.fillRect(33, 31, 7, 2); g.fillRect(14, 34, 4, 2); g.fillRect(29, 12, 3, 2);
  // 字形
  const G = GLYPH[kind] || GLYPH.aoe, u = 3;
  g.fillStyle = 'rgba(16,0,26,.6)';
  G.p.forEach(p => g.fillRect(p[0] * u + 1, p[1] * u + 2, p[2] * u, p[3] * u));
  g.fillStyle = G.c;
  G.p.forEach(p => g.fillRect(p[0] * u, p[1] * u, p[2] * u, p[3] * u));
  // 字形顶部高光（像素立体感）
  g.globalAlpha = 0.5; g.fillStyle = '#ffffff';
  G.p.forEach(p => g.fillRect(p[0] * u, p[1] * u, p[2] * u, Math.max(1, p[3] * u * 0.32)));
  g.globalAlpha = 1;
  if (G.acc) G.acc.forEach(p => { g.fillStyle = p[4]; g.fillRect(p[0] * u, p[1] * u, p[2] * u, p[3] * u); });
  // 四角星芒
  g.fillStyle = cold ? 'rgba(235,250,255,.9)' : gold ? 'rgba(255,240,200,.9)' : 'rgba(255,215,255,.9)';
  [[7, 8], [40, 10], [10, 39], [38, 38]].forEach(p => {
    g.fillRect(p[0], p[1] - 1, 1, 3); g.fillRect(p[0] - 1, p[1], 3, 1);
  });
  // 顶部高光弧
  g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1.8;
  g.beginPath(); g.arc(24, 24, 20, -2.55, -1.15); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.4;
  g.beginPath(); g.arc(24, 24, 20, 0.65, 2.3); g.stroke();
  return cv;
}
function buildHUD() {
  const tb = document.getElementById('topbar'); tb.innerHTML = '';
  const pi = peachDataURL(3);
  if (pi) document.documentElement.style.setProperty('--pi', 'url(' + pi + ')');
  const mkBox = (tm) => {
    const d = document.createElement('div'); d.className = 'tbBox tb' + tm;
    if (G.testMode) {
      d.innerHTML = tm
        ? '<i class="pIco"></i><b class="t1">3000</b><i>/3000</i><i class="ptn" style="font-style:normal;font-size:10px;opacity:.85;margin-left:5px">木桩·金角</i>'
        : '<b class="t0">玩家</b><i class="ptn" style="font-style:normal;font-size:10px;opacity:.85;margin-left:5px">测试模式</i>';
    } else {
      d.innerHTML = '<i class="pIco"></i><b class="t' + tm + '">0</b><i>/1000</i>' +
        '<i class="ptn" style="font-style:normal;font-size:11px;opacity:.92;margin-left:5px">我方据点 0</i><div class="dots"></div>';
    }
    tb.appendChild(d); return d;
  };
  G.tb0 = mkBox(0); G.tb1 = mkBox(1);
  if (!G.testMode) G.heroes.forEach(h => {
    const box = h.team ? G.tb1 : G.tb0;
    const s = document.createElement('s');
    s.className = h.team ? 'e' : 'f';
    box.querySelector('.dots').appendChild(s);
    h.hudDot = s;
  });
  const c = document.createElement('div'); c.className = 'clock';
  c.innerHTML = '10:00<s>夺桃</s>';
  tb.appendChild(c); G.clock = c;
  /* P0：技能树默认折叠，顶栏入口按钮负责展开/收起（不整体重排 HUD，只恢复左侧让出的战场区域） */
  const skEnt = document.createElement('button');
  skEnt.type = 'button'; skEnt.id = 'skEntry'; skEnt.className = 'skEntry';
  skEnt.setAttribute('aria-expanded', 'false'); skEnt.setAttribute('aria-controls', 'sktree');
  skEnt.title = '展开技能树'; skEnt.innerHTML = '<i></i><span>技能树</span>';
  skEnt.addEventListener('pointerdown', ev => { ev.stopPropagation(); });
  skEnt.addEventListener('click', ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (typeof toggleSkillTree === 'function') toggleSkillTree();
  });
  tb.appendChild(skEnt); G.skEntry = skEnt;

  const sk = document.getElementById('skills'); sk.innerHTML = '';
  const me = G.heroes[0];
  me.skillEls = [];
  /* 按钮布局：以 1188×540 为设计基准、锚定屏幕右下角，按 min(W/1188, H/540) 等比缩放，
     任何横竖屏比例下按钮簇相对屏幕的位置与大小都一致 */
  const specs = [];
  const mk = (cls, cx, cy, r, icon, extra) => {
    const d = document.createElement('div');
    d.className = 'sk' + (cls ? ' ' + cls : '');
    /* P0：本地素材加载失败自动回退旧 pxIcon 像素字形 + CSS 渐变圆键，不出现空键 */
    const fallback = () => {
      if (d._fb) return;
      d._fb = 1;
      if (d._img) d._img.style.display = 'none';
      d.classList.add('artFail');
      const fb = pxIcon(icon.kind || 'aoe', icon.hue || 'gold');
      fb.className = 'pxFb';
      d.insertBefore(fb, d.firstChild);
    };
    if (icon.img) {
      const im = document.createElement('img'); im.src = icon.img; im.alt = ''; im.draggable = false;
      im.addEventListener('error', fallback, { once: true });
      d.appendChild(im); d._img = im; d._imgSrc = icon.img;
    } else if (icon.kind === 'rune') {
      /* P0：五行符空槽用本地白金色线描图标替代 pxIcon 占位 canvas */
      const re = document.createElement('img');
      re.className = 'runeEmpty'; re.src = 'assets/ui/icon_rune_empty.png'; re.alt = ''; re.draggable = false;
      re.addEventListener('error', () => { re.style.display = 'none'; d.classList.add('artFail'); }, { once: true });
      d.appendChild(re); d._img = re; d._imgSrc = re.src;
    } else d.appendChild(pxIcon(icon.kind, icon.hue));
    if (extra) {
      const w = document.createElement('div');
      w.style.display = 'contents'; w.innerHTML = extra;
      d.appendChild(w);
    }
    const cd = document.createElement('div');
    cd.className = 'cd'; cd.style.display = 'none';
    const cdNum = document.createElement('span'); cdNum.className = 'cdNum';
    cd.appendChild(cdNum); cd._num = cdNum;
    d.appendChild(cd);
    d._cd = cd;
    d._chg = d.querySelector('.chg');
    d._rn = d.querySelector('.rn');
    sk.appendChild(d);
    specs.push({ el: d, x: cx, y: cy, r: r });
    return d;
  };
  const atkIcon = xblIs(me) ? XBL_ART.atk : ((me.def.id === 'baixiangwang' && typeof BAIXIANG_ATK_ICON !== 'undefined') ? BAIXIANG_ATK_ICON : (ATK_ICONS[me.def.id] || ATK_ICON));
  const atk = mk('', 1044, 453, 58, { img: atkIcon }, '<span class="lb b">' + (xblIs(me) ? '龙斩' : '普攻') + '</span>');   // 半径 48→58（大 20%）
  atk.id = 'atkBtn';
  me.atkEl = atk;
  const press = ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (!(G && G.on && !G.over && !G.paused)) return;
    if (xblIs(me)) {
      /* 小白龙：原版槽位0「龙斩」是带 6 秒冷却的方向矩形技能，按住普攻键拖方向→松手，轻点朝面朝/自动索敌方向 */
      atkHold = false;
      if ((me.xblAtkCd || 0) > 0) return;
      aimStart(-1, ev, atk, 'xblAtk');
      return;
    }
    atkHold = true;
    if (typeof atkRangeHintPing === 'function') atkRangeHintPing();
    manualAttack();
  };
  const release = (ev) => {
    atkHold = false;
    if (AIM && AIM.mode === 'xblAtk') aimEnd(ev);
  };
  atk.addEventListener('pointerdown', press);
  atk.addEventListener('pointermove', aimMove);
  atk.addEventListener('pointerup', release);
  atk.addEventListener('pointercancel', release);
  atk.addEventListener('pointerleave', ev => { if (!(AIM && AIM.mode === 'xblAtk')) atkHold = false; });
  // 技能槽位按原版 SkillBottonID/Skill02~04 的实测坐标摆放：1 技能在中上，2 技能在左下，3 技能在右上
  const spots = [[940, 363], [881, 468], [1043, 307]];
  spots.forEach((p, i) => {
    const s = me.def.skills[i] || {};
    const ic = (SKILL_ICONS[me.def.id] || [])[i];
    const skName = s.name || ('技能' + (i + 1));
    const badge = (s.charges ? '<span class="chg">' + (s.charges | 0) + '</span>' : '') +
      (s.type === 'weapon' ? '<span class="wepTag" id="wepTag">戟</span>' : '') +
      '<span class="lb b">' + skName + '</span>';
    const d = mk('', p[0], p[1], 40, ic ? { img: ic } : { kind: s.type || 'aoe' }, badge);
    d.addEventListener('pointerdown', ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (!(G && G.on && !G.over && !G.paused)) return;
      /* 二郎神三技能：按住弹敌方英雄头像，滑到谁身上松手就打谁 */
      if (me.def.id === 'yangjian' && i === 2) { huntPickOpen(ev, d); return; }
      /* 白象王·旋枪落地态：再次点击直接收回（不再进入落点拖拽） */
      if (me.def.id === 'baixiangwang' && i === 2 && me.bxSpear && me.bxSpear.state === 2) { tryCast(2); return; }
      if (isAimSkill(i)) { aimStart(i, ev, d); return; }
      tryCast(i);
    });
    d.addEventListener('pointermove', aimMove);
    d.addEventListener('pointerup', aimEnd);
    d.addEventListener('pointercancel', aimEnd);
    me.skillEls.push(d);
  });
  // 五行符（对应原版左下的道具小格）
  const rune = mk('runeBtn', 756, 464, 36, { kind: 'rune', hue: 'gold' }, '<span class="lb b">五行符</span>');
  const runePic = document.createElement('img');
  runePic.className = 'rPic'; runePic.alt = ''; runePic.draggable = false;
  runePic.addEventListener('error', () => { rune.classList.remove('has'); rune.classList.add('artFail'); }, { once: true });
  if (rune.insertBefore && rune.firstChild !== undefined) rune.insertBefore(runePic, rune.firstChild);
  else rune.appendChild(runePic);
  rune.dataset.rn = '';
  rune.__sync = function () {
    const m0 = G && G.heroes && G.heroes[0];
    const t = (m0 && m0.rune) || '';
    if (rune.dataset.rn === t) return;
    rune.dataset.rn = t;
    const rp = (typeof RUNE_HUD_PIC !== 'undefined' && RUNE_HUD_PIC[t]) || RUNE_PIC[t];
    if (t && rp) { runePic.src = rp; rune.classList.add('has'); }
    else { if (runePic.removeAttribute) runePic.removeAttribute('src'); else runePic.src = ''; rune.classList.remove('has'); }
  };
  rune.addEventListener('pointerdown', ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (!(G && G.on && !G.over && !G.paused)) return;
    // v398 水符＝方向固定距离位移：按住拖方向再松手（轻点朝面向）；土符仍为方向走廊；其它符文一点即用
    const rn0 = G.heroes[0] && G.heroes[0].rune;
    if (rn0 === '水' || rn0 === '土') { aimStart(3, ev, rune, 'rune'); return; }
    tryCast(3);
  });
  rune.addEventListener('pointermove', aimMove);
  rune.addEventListener('pointerup', aimEnd);
  rune.addEventListener('pointercancel', aimEnd);
  me.skillEls.push(rune);
  // 变化术·仙鹤（对应原版「破云/逃生」键，屏宽 60% 偏下）
  const crane = mk('craneBtn', 670, 464, 36, { img: CRANE_ICON },
    '<span class="lb b">仙鹤</span>');
  crane.addEventListener('pointerdown', ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (G && G.on && !G.over && !G.paused) tryCast(4);
  });
  me.skillEls.push(crane);
  me.runeEl = rune; me.craneEl = crane;
  buildSkillTree(me);
  HUD_SPEC = specs;
  layoutHUD();
}
