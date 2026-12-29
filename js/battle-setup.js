/* ============================================================
 * 夺桃像素版 · 功能模块：对局准备：舞台/地图/法宝效果
 * 文件：js/battle-setup.js
 * 最后修改：v392（BUILD 392 / 1.9.392，2026-12-26）
 * 本版本改动：v392 新增共鸣法宝（无常琴/银龙双刃/白牙象戟/两刃三尖刀）局内结算、增益图标数据与状态同步字段
 * 说明：世界常量、舞台适配与坐标换算、摇杆/画布事件、地图/墙体/云团配置、法宝局内效果定义
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ==================================================================
   对局引擎 · 休闲「四人夺桃」
   ================================================================== */
const WORLD = 2400;                 // 世界宽
const PY0 = 500, PY1 = 1848;        // 原版战场底图在世界中的纵向范围（2400x1348）
/* v361（第1步·视野对齐原版）：整屏可见世界宽度 800 → 625。
   地标反算：原版同比例帧（1080×486）一屏整砖 11~12 块 + 两侧半砖 ≈ 12.2~12.9 砖宽 → 原版砖宽 ≈ 1080/12.5 ≈ 86.4px；
   复刻 BR_W=50 世界像素 ↔ 原版 86.4px → 世界/原版像素比 ≈ 0.579 → 原版一屏世界宽 ≈ 1080×0.579 ≈ 625。
   v363（第2次校准）：2400×1080 成对截图实测绿砖横缝 原版 249px vs 复刻 260px（偏大 4.4%），625 → 650
   （ZOOM=VW/VIEW_W 自动跟随，aimVec 已按 VW/ZOOM 换算无需改）；整砖 floor(650/50)-1 = 12（原版 11~12）。 */
const VIEW_W = 650;
/* v403：以 16:9（960×540）为基准同时固定「纵向世界视野」VIEW_H = VIEW_W * 540 / 960 = 365.625。
   此前固定世界宽度 VIEW_W，20:9 全面屏（2400×1080）纵向只露出 292.5 世界像素、人物/砖块比 16:9 放大 25%，
   与浏览器测试站视野不一致；改为固定纵向高度后，所有长宽比人物/场景屏幕大小一致，超宽屏只在左右多露出世界。
   ZOOM 只影响镜头与屏幕→世界换算（VW/ZOOM、VH/ZOOM 已全链路使用），不改碰撞/移速/技能数值。 */
const VIEW_H = VIEW_W * 540 / 960;
let ZOOM = 540 / VIEW_H;   /* 相机缩放：横屏 fitCanvas 中按当前画布高 VH 重算 ZOOM = VH / VIEW_H */
let VW = 960, VH = 540;
const CFG = {
  duration: 600, teamTarget: 1000, finalLen: 60,
  treeOpen: 0, treeYield: 120, treePool: 100, pickRate: 24, pointGold: 70, goldHold: 3,
  /* v391：野怪改为定点刷新。桃妖初始/补缺后 42 只、每 25 秒补缺；桃精 14 只、每 120 秒补缺。
     creepInitial/eliteWaveN 为定点表长度（固定站位表见 CREEP_SMALL_SPOTS / CREEP_ELITE_SPOTS）。 */
  creepInitial: 42, creepRespawn: 25, eliteWave: 120, eliteWaveN: 14, respawn: 8, dropRatio: 0.5,
  runeCycle: 30, cloudClear: 140, ringStart: 420, captTime: 2.2, captRate: 1
};
/* v391：野怪固定站位（取自原版小地图标点，已换算世界坐标并做墙体避让）。
   桃妖 = 42 个小白/灰圆点；桃精 = 14 个黄色大圆点。两类野怪在各自刷新点原地站桩。 */
const CREEP_SMALL_SPOTS = [
  [371, 582], [427, 582], [482, 582],
  [334, 879], [399, 879], [464, 879],
  [899, 895], [953, 895], [1000, 895],
  [1909, 549], [1964, 549], [2029, 549],
  [1740, 821], [1798, 820],
  [1725, 878], [1788, 878], [1834, 878],
  [1399, 937], [1455, 937], [2056, 910],
  [232, 1463], [278, 1463], [334, 1463],
  [556, 1501], [602, 1501], [667, 1501],
  [592, 1550], [648, 1550],
  [362, 1839], [427, 1838], [482, 1838],
  [935, 1432], [990, 1432],
  [1390, 1476], [1436, 1476], [1492, 1476],
  [1926, 1496], [1991, 1496], [2056, 1496],
  [1909, 1793], [1964, 1793], [2019, 1793]
];
const CREEP_ELITE_SPOTS = [
  [584, 1805], [1807, 592], [1631, 1188], [1566, 1792], [1510, 644], [1094, 1188], [760, 1208],
  [1297, 1208], [408, 1669], [1983, 734], [1955, 1662], [881, 1753], [825, 611], [436, 734]
];
/* v379：主画布改成不透明（alpha:false）。游戏每帧先用不透明底图盖满整屏，
   不需要透明通道；不透明画布让 WebView 合成时省掉整屏 alpha 混合（2400x1080 物理像素），
   Skia 也能用无 alpha 的 RGBX 表面。*/
const CV = document.getElementById('cv'), X = CV.getContext('2d', { alpha: false });
/* v368：渲染分辨率系数 RS（画布像素 = VW/VH × RS）。手机 GPU 光栅/合成是主要瓶颈，
   动态分辨率控制器会在长帧偏多时自动降 RS（见 battle-state 主循环），平稳时再缓升。 */
let RS = 1;
/* v412：?rs= 本次会话临时改渲染尺度（clamp 0.75~2.0，不写 SAVE）；?mapsmooth=1 仅调试底图插值，默认关。
   v413：无 ?rs 时——触屏设备按物理像素 1:1 出画布：RS = clamp((CV.clientWidth*devicePixelRatio)/VW, 1.0, 2.0)；
   800x360 CSS×DPR3 → 2400/1200=2.0（DPR2→1.33，低分屏按上限 cắt）；非触屏桌面仍恒 1.0（与 412 逐像素一致）。
   每次 fitCanvas 重新计算触屏 RS（尺寸/方向变化跟随）；?rs 覆盖值解析一次后缓存。 */
var __RS_OVR = undefined, __MAPSMOOTH_Q = null, __UI_LEGACY_Q = null;
function _urlParam(k) {
  try {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search || '');
    return m ? decodeURIComponent(m[1]) : null;
  } catch (e) { return null; }
}
/* v417（Round40）：信息层轻量化新皮肤默认开启；URL 带 ?ui=0 完整回退 416 旧样式（不写 SAVE） */
function uiLegacyOn() {
  if (__UI_LEGACY_Q === null) {
    var raw = null;
    try { raw = _urlParam('ui'); } catch (e) {}
    __UI_LEGACY_Q = (raw === '0');
  }
  return __UI_LEGACY_Q;
}
function uiSkinOn() { return !uiLegacyOn(); }
/* v415/v418/v419：全屏调色档位。v419 起 默认（同 ?grade=2）=综合暖调（介于 417 原色与 418 轻档之间）；
   ?grade=1=418 轻档原样；?grade=3=418 冷档原样；?grade=0=417 原色（saturate(1.06) contrast(1.04) brightness(1.02)）。不写 SAVE。 */
var __GRADE_MODE_Q = null;
function gradeMode() {
  if (__GRADE_MODE_Q === null) {
    var raw = null;
    try { raw = _urlParam('grade'); } catch (e) {}
    __GRADE_MODE_Q = (raw === '0') ? 0 : ((raw === '1') ? 1 : ((raw === '3') ? 3 : 2));
  }
  return __GRADE_MODE_Q;
}
function gradeFilterCss() {
  var g = gradeMode();
  if (g === 0) return 'saturate(1.06) contrast(1.04) brightness(1.02)';
  if (g === 1) return 'url(#grade418Lite) saturate(1.10) contrast(0.892) brightness(1.05)';
  if (g === 3) return 'url(#grade418) saturate(1.2) contrast(0.783) brightness(1.10)';
  return 'url(#grade419) saturate(1.45) contrast(0.77) brightness(1.085)';
}
(function () {
  try { if (typeof CV !== 'undefined' && CV) CV.style.filter = gradeFilterCss(); } catch (e) {}
})();
function renderScaleBase() {
  if (__RS_OVR === undefined) {
    var raw = _urlParam('rs');
    if (raw === null || raw === '') __RS_OVR = null;
    else {
      var n = parseFloat(raw);
      __RS_OVR = isFinite(n) ? Math.max(0.75, Math.min(2.0, n)) : 1.0;
    }
  }
  if (__RS_OVR !== null) return __RS_OVR;
  var touch = false;
  try { touch = (typeof IS_TOUCH !== 'undefined' && !!IS_TOUCH); } catch (e) {}
  if (!touch) return 1.0;
  var cw = 0, dpr = 1;
  try { cw = (typeof CV !== 'undefined' && CV && CV.clientWidth) ? CV.clientWidth : 0; } catch (e1) {}
  /* 页面隐藏（例如首页点开始瞬间 #cv 尚未显示/布局）时 clientWidth 为 0：用已布局的舞台 CSS 宽 APPW 兜底（与显示后 clientWidth 相等） */
  if (!(cw > 0)) { try { cw = (typeof APPW === 'number' && APPW > 0) ? APPW : 0; } catch (e3) {} }
  try { dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio > 0) ? devicePixelRatio : 1; } catch (e2) {}
  if (!(cw > 0) || !(VW > 0)) return 1.0;
  var rs = (cw * dpr) / VW;
  if (rs < 1.0) rs = 1.0;
  if (rs > 2.0) rs = 2.0;
  return rs;
}
function mapSmoothOn() {
  if (__MAPSMOOTH_Q === null) {
    var raw = _urlParam('mapsmooth');
    __MAPSMOOTH_Q = (raw !== null && raw !== '' && parseFloat(raw) > 0) ? 1 : 0;
  }
  return __MAPSMOOTH_Q === 1;
}
function resizeCanvasForRS() {
  const w = Math.max(1, Math.round(VW * RS)), h = Math.max(1, Math.round(VH * RS));
  if (CV.width !== w || CV.height !== h) { CV.width = w; CV.height = h; }
}
let G = null, keys = {}, P = { x: 0, y: 0, on: false, at: -99 };
let atkHold = false;   // 普攻键长按状态

/* 舞台布局：手机竖握时把整块内容转 90°，玩家把手机横过来就是完整横屏画面 */
const APP = document.getElementById('app');
let rotOn = false, rotFlip = false, stickReady = false;
let APPW = 960, APPH = 540;   // 舞台（横屏坐标系）的像素尺寸，由 layoutApp 更新
/* 真实可用尺寸：部分手机浏览器 / 内置壳不认 viewport 元信息，会把页面按 980 宽排版后整体缩小，
   表现就是「画面缩在中间一小块、字很小」。这里按实测缩放比反补 CSS zoom，让 1 CSS px ≈ 1 屏幕像素 */
function viewSize() {
  const vv = window.visualViewport || null;
  let sc = (vv && vv.scale) ? vv.scale : 1;
  const iw = innerWidth || 960, ih = innerHeight || 540;
  /* 老 WebView（Android 8 及更早，没有 visualViewport）拿不到 scale：
     用「屏幕尺寸 / 页面排版尺寸」反推缩放比，安卓上一旦页面按 980 宽排版，这里就能算出 ~0.37 */
  if (!(sc > 0.05 && sc < 0.96)) {
    const scr = (typeof screen !== 'undefined' && screen) ? screen : null;
    const sw = (scr && scr.width) || 0, sh = (scr && scr.height) || 0;
    if (sw > 200 && sh > 200) {
      /* 屏幕在「当前朝向」下的宽度（screen.width/height 在部分机器上不随旋转交换，这里按 innerWidth 自己判） */
      const scrW = iw >= ih ? Math.max(sw, sh) : Math.min(sw, sh);
      const r = scrW / iw;
      if (r > 0.05 && r < 0.96) sc = r;
    }
  }
  /* 被整体缩小时（浏览器没认 viewport，按 980 宽排版再缩小）：按「物理像素」重新定义舞台尺寸，
     然后由 layoutApp 把整块按 1/sc 放大回去，触摸坐标在 toApp 里同步反补 */
  if (sc > 0.05 && sc < 0.96) {
    const K = 1 / sc;
    if (K < 4.5) return [Math.round(iw * sc), Math.round(ih * sc), K];
  }
  return [iw, ih, 1];
}
let KSTAGE = 1;    /* 舞台整体缩放（正常情况恒为 1） */
function layoutApp() {
  const sz = viewSize();
  const w = sz[0], h = sz[1];
  KSTAGE = sz[2];
  const portrait = h > w * 1.02;
  rotOn = portrait && (IS_TOUCH || w < 620);   // 竖握的触屏设备：整块旋转
  const aw = rotOn ? h : w, ah = rotOn ? w : h;
  APPW = aw; APPH = ah;
  APP.style.width = aw + 'px';
  APP.style.height = ah + 'px';
  if (KSTAGE === 1) {
    APP.style.transform = '';
    APP.style.transformOrigin = '';
  } else if (!rotOn) {
    /* 不旋转的放大场景：原点必须锁左上角，否则以中心放大后左边会被裁掉一截 */
    APP.style.transformOrigin = '0 0';
    APP.style.transform = 'scale(' + KSTAGE.toFixed(4) + ')';
  } else if (rotFlip) {
    APP.style.transformOrigin = '0 0';
    APP.style.transform = 'rotate(-90deg) translateX(-' + Math.round(APPW * KSTAGE) + 'px) scale(' + KSTAGE.toFixed(4) + ')';
  } else {
    APP.style.transformOrigin = '0 0';
    APP.style.transform = 'rotate(90deg) translateY(-' + Math.round(APPH * KSTAGE) + 'px) scale(' + KSTAGE.toFixed(4) + ')';
  }
  document.body.classList.toggle('rot', rotOn);
  document.body.classList.toggle('flip', rotOn && rotFlip);
  document.body.classList.toggle('h560', ah <= 560);
  document.body.classList.toggle('h520', ah <= 520);
  document.body.classList.toggle('h470', ah <= 470);
  document.body.classList.toggle('h430', ah <= 430);
  fitCanvas(aw, ah);
  // 技能树紧贴小地图下沿：小地图坐标是画布逻辑像素，要先按 APPW/VW 换算成 CSS 像素，
  // 否则画布被缩放后两者对不上（手机上会出现几十像素的空档或压住小地图）
  const skw = document.getElementById('skWrap');
  if (skw) {
    const k2 = APPW / VW;                    // 画布逻辑像素 → CSS 像素
    const mb = miniBox();
    skw.style.left = Math.round(mb.mx * k2) + 'px';
    skw.style.top = Math.round((mb.my + mb.MS) * k2 + 3) + 'px';
  }
  /* v319 拆分说明：layoutHUD 位于后面的 hud-skilltree.js；全部脚本加载完成前先判存在，加载后行为与原版一致 */
  if (typeof layoutHUD === 'function') layoutHUD();
  if (stickReady) parkStick();
  if (typeof placeHeroSkInfo === 'function') placeHeroSkInfo();
}
function fitCanvas(aw, ah) {
  const w = aw || (APP.clientWidth || 960), h = ah || (APP.clientHeight || 540);
  const asp = w / h;
  if (asp >= 1) {
    VH = 540; VW = Math.round(540 * clamp(asp, 1.15, 2.7));
    /* v403：横屏固定纵向世界视野（15.9 版固定宽度会导致全面屏更“近”、与浏览器测试站不一致） */
    ZOOM = VH / VIEW_H;
  } else {
    VW = 540; VH = Math.round(540 / clamp(asp, 0.42, 0.99));
    ZOOM = VW / VIEW_W;
  }
  /* 距离标准：固定 1 像素 = 1.6 距离；技能距离按 du() 换算（见 du / rescaleDistances） */
  rescaleDistances();
  RS = renderScaleBase();
  resizeCanvasForRS();
}
function reconfigureCamera() {}   // 相机每帧按 VW/VH 计算，无需重算
/* 小地图尺寸/位置：贴左上角，高度沿用旧版放大 20%；宽度与下方技能树等宽对齐（换算成画布逻辑像素） */
function miniBox() {
  const MS = VH < 430 ? 74 : (VH < 500 ? 94 : 110);
  const kHud = Math.min(APPW / 1188, APPH / 540);
  const cssScale = (APPW / VW) || 1;
  const treeW = 152 * Math.min(kHud, 0.95) / cssScale;
  const MW = Math.max(MS, Math.round(treeW));
  return { MS: MS, MW: MW, mx: 3, my: 3 };
}
/* 全屏 / 装到桌面：已改为 APK 桌面壳负责，网页内不再保留相关按钮与逻辑 */
addEventListener('resize', () => setTimeout(layoutApp, 60));
addEventListener('orientationchange', () => setTimeout(layoutApp, 150));
addEventListener('load', layoutApp);
if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(layoutApp, 80));
if (window.visualViewport) visualViewport.addEventListener('scroll', () => setTimeout(layoutApp, 80));
layoutApp();
[60, 200, 500, 1000, 1800].forEach(t => setTimeout(layoutApp, t));

/* 虚拟摇杆：左半屏任意位置按下即出现，拖动方向即移动方向（含 90° 旋转校正） */
const stick = { on: false, id: null, ax: 0, ay: 0, vx: 0, vy: 0, el: null, knob: null, zone: null, R: 42 };
/* 屏幕坐标 -> 舞台坐标（舞台被旋转 90° 时两者相差一个旋转） */
function toApp(cx, cy) {
  if (KSTAGE !== 1) { cx = cx / KSTAGE; cy = cy / KSTAGE; }   /* 舞台被整体放大过，先把屏幕坐标换算回舞台坐标 */
  if (!rotOn) return [cx, cy];
  return rotFlip ? [APPW - cy, cx] : [cy, APPH - cx];
}
/* 元素在舞台坐标系（#app）里的外框；技能介绍浮层定位统一用它 */
function stageBoxOf(node) {
  var q = node.getBoundingClientRect();
  var p1 = toApp(q.left, q.top), p2 = toApp(q.right, q.bottom);
  return { l: Math.min(p1[0], p2[0]), t: Math.min(p1[1], p2[1]),
           r: Math.max(p1[0], p2[0]), b: Math.max(p1[1], p2[1]) };
}
function parkStick() {
  const el = stick.el; if (!el) return;
  if (IS_TOUCH) el.classList.add('on');   // 平时停在左下角做提示，按下时跳到手指位置
  el.style.left = (96 - el.offsetWidth / 2) + 'px';
  el.style.top = (APPH - 126 - el.offsetHeight / 2) + 'px';
  if (stick.knob) stick.knob.style.transform = 'translate(0,0)';
}
function stickFromPoint(e) {
  const p = toApp(e.clientX, e.clientY);
  let dx = p[0] - stick.ax, dy = p[1] - stick.ay;
  const d = Math.hypot(dx, dy) || 1;
  if (d > stick.R) { dx = dx / d * stick.R; dy = dy / d * stick.R; }
  stick.knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  let vx = dx / stick.R, vy = dy / stick.R;
  if (Math.hypot(vx, vy) < 0.18) { vx = 0; vy = 0; }   // 死区，防手抖乱走
  stick.vx = vx; stick.vy = vy;
}
function initStick() {
  const el = document.getElementById('stick'), knob = document.getElementById('knob'),
        zone = document.getElementById('moveZone');
  if (!el || !zone) return;
  stick.el = el; stick.knob = knob; stick.zone = zone;
  const down = (e) => {
    if (stick.on) return;                    // 已有一根手指在操控，忽略第二根
    if (!G || !G.on || G.over) return;
    stick.on = true; stick.id = e.pointerId;
    const p = toApp(e.clientX, e.clientY);
    stick.ax = p[0]; stick.ay = p[1];
    el.style.left = (stick.ax - el.offsetWidth / 2) + 'px';
    el.style.top = (stick.ay - el.offsetHeight / 2) + 'px';
    el.classList.add('on');
    knob.style.transform = 'translate(0,0)';
    stick.vx = stick.vy = 0;
    try { zone.setPointerCapture(e.pointerId); } catch (err) {}
    stickFromPoint(e);
    e.preventDefault();
  };
  const move = (e) => {
    if (!stick.on || e.pointerId !== stick.id) return;
    stickFromPoint(e); e.preventDefault();
  };
  const up = (e) => {
    if (!stick.on) return;
    if (e && e.pointerId !== undefined && e.pointerId !== stick.id) return;
    stick.on = false; stick.id = null; stick.vx = 0; stick.vy = 0;
    parkStick();
  };
  zone.addEventListener('pointerdown', down);
  zone.addEventListener('pointermove', move);
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', up);
  addEventListener('blur', () => up());
  if (IS_TOUCH) document.body.classList.add('touch');
  stickReady = true;
  parkStick();
}
initStick();

addEventListener('keydown', e => {
  if (e.key === 'Escape' || e.key === 'Esc') {
    var rEsc = document.getElementById('renameBox');
    if (rEsc && rEsc.classList.contains('on')) { closeRenameDialog(); return; }
    var sEsc = document.getElementById('setScr');
    if (sEsc && sEsc.classList.contains('on')) { closeSettings(); return; }
  }
  const k = e.key.toLowerCase();
  keys[k] = true;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (!G || !G.on) return;
  if (k === 'r' && G.over) startBattle();
  if (!G.over && !G.paused) {
    if (k === '1') tryCast(0);
    if (k === '2') tryCast(1);
    if (k === '3') tryCast(2);
  }
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
function aimAt(e) {
  const p = toApp(e.clientX, e.clientY);
  P.x = p[0] / APPW * (VW / ZOOM) + (G ? G.camx : 0);
  P.y = p[1] / APPH * (VH / ZOOM) + (G ? G.camy : 0);
  P.on = true; P.at = performance.now() / 1000;
}
CV.addEventListener('mousemove', aimAt);
CV.addEventListener('pointerdown', e => {
  aimAt(e);
  if (G && G.on && G.paused && !G.over) G.paused = false;
});

/* ==================================================================
   对局引擎 · 休闲「四人夺桃」4V4（复刻原版核心机制）
   仙桃总数 1000 → 决胜时刻 → 保持领先 60 秒
   ================================================================== */
const TCOL = ['#5ad2ff', '#ff7d6b'];
const TNAME = ['蓝队', '红队'];
/* 地图仿原版天宫：横版对称竞技场 —— 满场砖石平台障碍、四个盘天古树据点（上/下/左/右）、
   中央巨型桃树环围着一汪天池、四周白色云团、四段逆时针风道 */
/* 四个据点：就是地图上下左右那四个圆形台基 —— 左/右是蓝红两队的出生点，
   上/下是中立据点，双方都能抢；英雄阵亡后在离倒地位置最近的己方据点复活，
   一个己方据点都没有时改在地图中央（盘桃树天池）复活。
   坐标与半径按底图上那四个圆形光台实测（r=光圈半径），保证画上去的圈正好压在原画的光圈上 */
const POINT_DEF = [
  { x: 304, y: 1157, r: 118, home: 0 },     // 左 · 蓝队
  { x: 2091, y: 1157, r: 120, home: 1 },    // 右 · 红队
  { x: 1192, y: 618, r: 118 },              // 上 · 中立
  { x: 1192, y: 1711, r: 121 }              // 下 · 中立
];
const POINT_R = 118;
/* 五行符出生点：全部落在底图上原版「五行符底座」的位置（底图像素坐标 = 世界 x，世界 y = 底图 y + 500），共 12 处 */
const RUNE_DEF = [
  { x: 184, y: 942 },    // 左下云台
  { x: 622, y: 601 },    // 上方蓝砖平台
  { x: 745, y: 874 },    // 蓝砖中段
  { x: 1183, y: 908 },   // 中路偏上
  { x: 814, y: 1298 },   // 蓝区腹地
  { x: 1580, y: 1052 },  // 红区腹地
  { x: 211, y: 1762 },   // 左下角
  { x: 745, y: 1721 },   // 蓝区下方
  { x: 1210, y: 1441 },  // 下路偏中
  { x: 1648, y: 1475 },  // 右下红区
  { x: 1772, y: 1748 },  // 右下角
  { x: 2210, y: 1407 },  // 右上红区
  { x: 2167, y: 577, rot: -20, pad: 1 }  // 右上倾斜底座（原版底图这里盖了块斜置金砖，用石座把它盖回来）
];
const PORTAL_DEF = [{ x: 500, y: 1091, tx: 2060, ty: 1155 }, { x: 2060, y: 1155, tx: 500, ty: 1091 }];
const CAMP_DEF = [
  { x: 900, y: 700 }, { x: 1550, y: 900 }, { x: 780, y: 1500 }, { x: 1750, y: 1450 },
  { x: 700, y: 660 }, { x: 1700, y: 1740 }, { x: 960, y: 1150 }, { x: 1440, y: 1250 },
  { x: 1200, y: 900, elite: true }, { x: 1200, y: 1500, elite: true }
];
/* 逆时针风道（顺着流动方向移动加速，逆行减速） */
const WIND = [
  { x1: 1200, y1: 720, x2: 760, y2: 1200 },
  { x1: 760, y1: 1200, x2: 1200, y2: 1680 },
  { x1: 1200, y1: 1680, x2: 1640, y2: 1200 },
  { x1: 1640, y1: 1200, x2: 1200, y2: 720 }
];
/* 风道总开关：当前全局关闭（不加减速、不显示风道）；后续需要恢复时改为 true 即可，测试场仍始终不生效 */
let WIND_ON = false;
/* 白色云团（视觉遮挡物，仿原版飘在场地上的云） */
const HCLOUD = [
  { x: 820, y: 380, r: 120 }, { x: 1580, y: 380, r: 130 }, { x: 820, y: 2020, r: 128 },
  { x: 1580, y: 2020, r: 122 }, { x: 380, y: 760, r: 110 }, { x: 2020, y: 1640, r: 118 },
  { x: 620, y: 1560, r: 96 }, { x: 1780, y: 840, r: 100 }
];
const BR_W = 50, BR_H = 58;
/* 砖石平台：仿原版天宫 —— 一条条竖着堆起来的青灰砖柱，柱间留出走廊（不再是横铺长条） */
const PLAT = (function () {
  const out = [];
  const ok = (cx, cy) => {
    if (Math.hypot(cx - 1200, cy - 1200) < 378) return false;
    if (POINT_DEF.some(p => Math.hypot(cx - p.x, cy - p.y) < 214)) return false;
    return true;
  };
  for (let ci = 0, x = 96; x < WORLD - 90; ci++, x += 146) {
    let y = 176, seg = 0;
    while (y < WORLD - 150) {
      const n = 2 + ((ci * 7 + seg * 5) % 3);      // 每段 2~4 块砖
      const w = BR_W, h = n * BR_H + (n - 1) * 5;
      if (ok(x + w / 2, y + h / 2)) out.push({ x, y, w, h, n, ri: ci * 3 + seg });
      y += h + 104 + ((ci * 11 + seg * 13) % 54);
      seg++;
    }
  }
  return out;
})();
const CAP = { ouyi: 500, honghaier: 1000, qingshe: 1000, change: 1000, anglidaxian: 800, jinjiao: 1000, yangjian: 700, julingshen: 600, liushadawang: 1000, baixiangwang: 1000, xiaobailong: 800 };
const CRANE = { ouyi: 20, honghaier: 20, qingshe: 20, change: 20, anglidaxian: 20, jinjiao: 20, yangjian: 20, julingshen: 20, liushadawang: 20, baixiangwang: 20, xiaobailong: 20 };
const RUNE_T = ['金', '木', '水', '火', '土'];
const RUNE_INFO = {
  金: { c: '#ffd479', d: '吃符回血20%·开符再回20%·无敌1.5s' }, 木: { c: '#7ce07c', d: '吃符回血20%·3秒后回满血' },
  水: { c: '#6fd3ff', d: '吃符回血20%·向指定方向位移固定280，可穿过障碍' }, 火: { c: '#ff8a3d', d: '吃符回血20%·攻击+50% 6秒' },
  土: { c: '#c9a06a', d: '吃符回血20%·掷出晕0.9s' }
};
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

/* ---------- v257 七件法宝 + v329 原版五件法宝 + v346 无常琴（共 13 件）局内效果 ----------
   只在主机/单机模拟侧调用；从机血量由快照校准。 */
function fabaoIdsNormalize(ids){
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  return ids.filter(id => {
    if (!id || !FABAO_MAP[id] || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
function fabaoStateInit(ids){
  const hasBy = Array.isArray(ids) && ids.indexOf('baiya') >= 0;
  return { next:{}, bajiaoN:0, bajiaoUntil:-1, qkNormal:0, qkElite:0, qkStacks:0, qkHp:false,
    jlHealT:0, zhStacks:0, lianhuaTickT:0, lianhuaDecay:0, lianhuaHealing:0, xyStacks:0, wcProcT:0, fx:{},
    /* v392 共鸣法宝状态（随死亡保留层数/计时，仅清掉尚未结算的旋斩） */
    ylStacks:0, ylCastN:0, ylEliteKills:0, ylSpins:null,
    ldStacks:0, ldKills:0,
    byReady:0, byReadyT: hasBy ? BAIYA_CD : 0 };
}
/* 玉如意·控制免疫：只挡控制/减速，不挡伤害，也不限制移动施法（区别于 immT 技能免疫）。 */
function controlImmune(o){
  return !!(o && o.buffs && ((o.buffs.ccImmT || 0) > 0 || (o.buffs.immT || 0) > 0 || o.buffs.superArmor));
}
function applyControlRoot(src, dst, dur, srcObj, asStun){
  if (!dst || !dst.buffs || dst.dead || (dst.isHero && !dst.alive)) return false;
  if (controlImmune(dst)) return false;
  if (!asStun && (dst.xblRootImmT || 0) > 0) return false;
  if (typeof G !== 'undefined' && G && G.net && G.net.role === 'guest') return false;
  if (!G.fx) G.fx = [];
  if (asStun) {
    const old = dst.buffs.stunT || 0;
    const st = Math.max(old, dur);
    dst.buffs.stun = st; dst.buffs.stunT = st;
    if (srcObj && dur >= old) dst.buffs.stunSrc = srcObj;
    G.fx.push({ x: dst.x, y: dst.y - 10, r: 30, ring: true, t: 0.34, col: '#ffd479' });
    G.fx.push({ x: dst.x, y: dst.y - 46, txt: '晕眩', t: 0.85, col: '#ffe08a' });
  } else {
    const old = dst.buffs.rootT || 0;
    const rt = Math.max(old, dur);
    dst.buffs.rootT = rt; dst.buffs.root = rt;
    if (srcObj && dur >= old) dst.buffs.rootSrc = srcObj;
    G.fx.push({ x: dst.x, y: dst.y - 10, r: 28, ring: true, t: 0.32, col: '#ffd479' });
    G.fx.push({ x: dst.x, y: dst.y - 46, txt: '定身', t: 0.8, col: '#ffe0a3' });
  }
  return true;
}
function fabaoFxStart(h, id, dur){
  if (!h || !h.fbState) return;
  if (!h.fbState.fx) h.fbState.fx = {};
  h.fbState.fx[id] = { t: dur, dur: dur };
}
function fabaoFxTickLocal(h, dt){
  const fx = h && h.fbState && h.fbState.fx;
  if (!fx) return;
  for (const k in fx) {
    if (!fx[k]) continue;
    fx[k].t -= dt;
    if (fx[k].t <= 0) delete fx[k];
  }
}
/* 从机：以快照字段变化驱动原版法宝触发动画（不结算数值） */
function fabaoGuestTick(h, dt){
  if (!h || !h.fbState) return;
  fabaoFxTickLocal(h, dt);
  if (!h.alive) return;
  const st = h.fbState, pv = h._fbPrev || (h._fbPrev = {});
  /* v392 客机：银龙双刃第二段旋斩纯表现（ylspin vcast 入队后由这里倒计时补第二圈） */
  if (fabaoActive(h, 'yinlong') && Array.isArray(st.ylSpins) && st.ylSpins.length) {
    for (let i = st.ylSpins.length - 1; i >= 0; i--) {
      const p = st.ylSpins[i];
      p.t -= dt;
      if (p.t <= 0) { st.ylSpins.splice(i, 1); fabaoYinlongSpinPulse(h, p.radRaw, p.ratio); }
    }
  }
  const nowCrane = (h.craneT || 0) > 0;
  if (nowCrane && !pv.crane && fabaoActive(h, 'ruyi')) fabaoFxStart(h, 'ruyi', 3.333);
  const nowJl = (st.jlHealT || 0) > 0;
  if (nowJl && !pv.jl && fabaoActive(h, 'jiangjunling')) fabaoFxStart(h, 'jiangjunling', 3.333);
  if ((st.xyStacks || 0) !== (pv.xy || 0) && fabaoActive(h, 'baozhang')) fabaoFxStart(h, 'baozhang', 2.0);
  const nowLh = !!(fabaoActive(h, 'lianhua') && h.hp < h.maxHp);
  if (nowLh && !pv.lh) fabaoFxStart(h, 'lianhua', 3.333);
  const nowWc = st.wcProcT || 0;
  if (nowWc > (pv.wc || 0) && fabaoActive(h, 'wuchangqin')) fabaoFxStart(h, 'wuchangqin', 2.0);
  pv.crane = nowCrane; pv.jl = nowJl;
  pv.xy = st.xyStacks || 0; pv.lh = nowLh; pv.wc = nowWc;
}
function fabaoActive(h, id){ return !!(h && h.isHero && Array.isArray(h.fabao) && h.fabao.indexOf(id) >= 0); }
function fabaoBajiaoActive(h){
  const now = (typeof G !== 'undefined' && G && G.t) || 0;
  return fabaoActive(h,'bajiao') && h.fbState && now < (h.fbState.bajiaoUntil || 0);
}
function fabaoAtkBonus(h){
  if (!h || !h.isHero || !h.fbState) return 0;
  let v = 0;
  if (fabaoBajiaoActive(h)) v += 0.02 * Math.max(0, h.fbState.bajiaoN || 0);
  if (fabaoActive(h, 'jiangjunling') && (h.fbState.jlHealT || 0) > 0) v += 0.10;
  /* v392 共鸣法宝攻击加成：均为同名百分比相加 */
  if (fabaoActive(h, 'yinlong')) v += YINLONG_PCT * Math.min(YINLONG_MAX, Math.max(0, h.fbState.ylStacks || 0));
  if (fabaoActive(h, 'liangren')) v += LIANGREN_PCT * Math.min(LIANGREN_MAX, Math.max(0, h.fbState.ldStacks || 0));
  if (fabaoActive(h, 'baiya')) v += BAIYA_NEAR_PCT * fabaoBaiyaNearCount(h);
  return v;
}
function fabaoAtkMul(h){ return 1 + fabaoAtkBonus(h); }
/* v286 伤害加成规律：
   1. 同名百分比加成只按数值相加，例如两个 +20% 合并为 +40%，不做 1.2×1.2。
   2. 技能介绍里的 300% 等 ratio 是基础伤害系数，不参与百分比加成叠加；技能等级系数仍只作用于本技能。
   3. 攻击加成作用于英雄攻击力；技能伤害、普攻/物理伤害是两条独立加成线。
   4. 天赋中“某技能伤害”只进入对应技能的加成池；未点到的技能不享受该专属加成。
   5. 最终伤害加成在目标减伤前作为最后伤害乘区；减伤后才是实际掉血。
   6. 冷却缩减同样按数值相加。 */
function heroAttackMul(h){
  if (!h) return 1;
  let m = 1 + ((h.buffs && h.buffs.atkUp) || 0) + fabaoAtkBonus(h);
  /* 白象王·破胆象吼：攻击力降低 25%（与攻击加成相加后结算，下限 0.1） */
  if (h.buffs && (h.buffs.bxAtkT || 0) > 0) m -= 0.25;
  /* 小白龙·连招增伤（天赋2级）：每层攻击 +3%，最多 6 层，持续 2 秒 */
  if (typeof xblComboStacks === 'function') m += 0.03 * xblComboStacks(h);
  return Math.max(0.1, m);
}
function heroSkillDmgBonus(h, skillIdx){
  if (!h) return 0;
  let v = h.skillDmgBonus || 0;
  /* 预留：技能专属天赋/法宝加成必须按 skillIdx 汇总到这里，不能加到全局技能线。 */
  if (Number.isInteger(skillIdx) && h.skillDmgBonusById && h.skillDmgBonusById[skillIdx]) {
    v += h.skillDmgBonusById[skillIdx];
  }
  return v;
}
function heroSkillDmgMul(h, skillIdx){ return 1 + heroSkillDmgBonus(h, skillIdx); }
function heroPhysicalDmgMul(h){ return 1 + ((h && h.physDmgBonus) || 0); }
function heroCdReduction(h){ return (h && h.cdReduce) || 0; }
function heroCdMul(h){ return Math.max(0, 1 - heroCdReduction(h)); }
/* 法宝固定伤害（如雷公凿震波）与基础攻击伤害一样吃攻击加成和最终伤害加成；
   不自动套用技能伤害/普攻伤害线，除非该法宝效果明确属于对应伤害类型。 */
function fabaoProcPower(h, baseDamage){
  return Math.max(0, baseDamage) * heroAttackMul(h) * fDmg(h);
}
function fabaoMoveMul(h){
  let m = 1;
  if (fabaoActive(h,'fenghuo')) m *= 1.12;
  if (fabaoBajiaoActive(h)) m *= 1 + 0.02 * Math.max(0, h.fbState.bajiaoN || 0);
  return m;
}
function fabaoDefMul(h){
  if (!h || !h.fbState) return 1;
  let m = 1;
  if (fabaoActive(h,'qiankun')) m *= 1 - 0.015 * Math.min(6, h.fbState.qkStacks || 0);
  return m;
}
/* v392 共鸣·无常琴：造成伤害时忽视敌方 8.5% 防御（按最终总减伤率直接扣 8.5 个百分点，可扣成负减伤，不钳制）。 */
function fabaoIgnoreDef(h){
  return (h && h.isHero && h.alive !== false && fabaoActive(h, 'wuchangqin')) ? 0.085 : 0;
}
/* ============ v392 共鸣法宝局内结算 ============ */
/* 银龙双刃：每 6 次技能触发「龙斩·双旋」第一段——两段 360° 旋斩，每段 80% 攻击（对野怪 ×0.8），间隔 0.20s。 */
function fabaoYinlongSpinPulse(h, radRaw, ratio){
  if (!h || !h.isHero || h.dead || h.alive === false || !G) return;
  const rad = du(radRaw);
  G.fx.push({ x:h.x, y:h.y - 8, r:rad, ring:true, t:0.30, col:'#b8f2ff' });
  G.fx.push({ x:h.x, y:h.y - 8, r:rad * 0.66, ring:true, t:0.24, col:'#effcff' });
  const base = Math.max(0, h.atk || 0) * ratio;
  foesOf(h).forEach(o => {
    if (!o || o.dead || (o.isHero && !o.alive)) return;
    if (D2(h, o) <= rad + hitRadius(o)) {
      const dmg = fabaoProcPower(h, base * (o.isHero ? 1 : 0.8));
      if (dmg > 0) hurt(h, o, dmg, { fabaoProc:'yinlong', fbAoe:true });
    }
  });
  try { if (typeof SFX !== 'undefined' && SFX.skill) SFX.skill(); } catch (e) {}
}
function fabaoYinlongSpin(h){
  if (!h || !h.fbState || !G) return;
  const st = h.fbState;
  if (!Array.isArray(st.ylSpins)) st.ylSpins = [];
  /* v392 客机表现：第 6 次施法由主机补发一条 ylspin vcast，从机只回放双旋画面（hurt 在客机直接返回 0，不二次结算） */
  if (typeof netVcast === 'function') netVcast(h, 0, h.x, h.y, 'ylspin');
  G.fx.push({ x:h.x, y:h.y - 50, txt:'银龙双刃·龙斩双旋', t:1.0, col:'#c9f5ff' });
  fabaoYinlongSpinPulse(h, YINLONG_SPIN_RADIUS, YINLONG_SPIN_MUL);
  st.ylSpins.push({ t:0.20, radRaw:YINLONG_SPIN_RADIUS, ratio:YINLONG_SPIN_MUL });
}
/* 白牙象戟：「周围」按原始距离 300（约 187.5px）内的敌方英雄计数，每个 +4% 攻击 */
function fabaoBaiyaNearCount(h){
  if (!h || !h.isHero || !G || !G.heroes || !fabaoActive(h, 'baiya')) return 0;
  const rad = du(BAIYA_NEAR_RADIUS);
  let n = 0;
  for (let i = 0; i < G.heroes.length; i++) {
    const o = G.heroes[i];
    if (o === h || !o.isHero || !o.alive || o.dead || o.team === h.team) continue;
    if (D2(h, o) <= rad) n++;
  }
  return n;
}
function fabaoBaiyaCanTrigger(h){
  return !!(h && h.isHero && !h.dead && h.alive && fabaoActive(h, 'baiya') && h.fbState && h.fbState.byReady);
}
/* 白牙象戟：消耗 8 秒凝势，下一次普攻改为白象王【嗜血连击】80% 伤害版本（吸血 8% = 原 40% 的 20%，v394 减速 15% 2 秒） */
function fabaoBaiyaTryBasic(h, t, ux, uy){
  if (!fabaoBaiyaCanTrigger(h)) return false;
  if ((ux === undefined || uy === undefined || (!ux && !uy)) && t) { ux = t.x - h.x; uy = t.y - h.y; }
  if (ux === undefined || uy === undefined) return false;
  const dd = Math.hypot(ux, uy) || 1; ux /= dd; uy /= dd;
  h.fbState.byReady = 0; h.fbState.byReadyT = BAIYA_CD;
  h.face = ux >= 0 ? 1 : -1;
  if (typeof netVcast === 'function') netVcast(h, 0, h.x + ux * du(326.7), h.y + uy * du(326.7), 'baiya');
  if (typeof fabaoBaiyaCastSlash === 'function') fabaoBaiyaCastSlash(h, ux, uy);
  return true;
}
/* 两刃三尖刀：叠满 2 层攻击加成后，普攻命中以目标为中心半径 du(120) 内其他敌人受 50% 原始伤害（不再连锁溅射） */
function fabaoLiangrenSplash(src, dst, raw){
  if (!src || !src.isHero || !src.fbState || !dst || !(raw > 0) || !fabaoActive(src, 'liangren')) return;
  if ((src.fbState.ldStacks || 0) < 2) return;
  const rad = du(LIANGREN_SPLASH_RADIUS);
  const list = [];
  const add = (o) => {
    if (!o || o === dst || o === src || o.dead || (o.isHero && !o.alive) || o.team === src.team) return;
    if (D2(o, dst) <= rad + hitRadius(o)) list.push(o);
  };
  if (G.heroes) G.heroes.forEach(add);
  if (G.creeps) G.creeps.forEach(add);
  if (G.pets) G.pets.forEach(add);
  if (!list.length) return;
  /* v392 客机表现：主机补发 ldsplash vcast，从机在命中点补一圈橙色溅射环 */
  if (typeof netVcast === 'function') netVcast(src, 0, dst.x, dst.y, 'ldsplash');
  G.fx.push({ x:dst.x, y:dst.y - 6, r:rad, ring:true, t:0.22, col:'#ffbf6e' });
  list.forEach(o => hurt(src, o, raw * LIANGREN_SPLASH_RATIO, { fbAoe:true, splash:true, noSplash:true, noBoneFish:true }));
}
/* 从机：白牙象戟触发时由 vcast 回放直线剑气；伤害仍由主机 hurt 结算 */
function fabaoBaiyaReplayFx(h, ax, ay){
  if (!h || !G) return;
  const dx = ax - h.x, dy = ay - h.y, dd = Math.hypot(dx, dy) || 1;
  if (typeof fabaoBaiyaCastSlash === 'function') fabaoBaiyaCastSlash(h, dx / dd, dy / dd);
}
function fabaoLeigongShock(h){
  if (!h || !h.fbState || !fabaoActive(h,'leigong')) return;
  const radius = du(LEIGONG_SHOCK_RADIUS);
  const dmg = fabaoProcPower(h, LEIGONG_SHOCK_DAMAGE);
  G.fx.push({ x:h.x, y:h.y-12, r:radius, leigong:true, t:0.42, col:'#8fe8ff' });
  G.fx.push({ x:h.x, y:h.y-46, txt:'震波', t:0.65, col:'#c9f1ff' });
  foesOf(h).forEach(o => {
    const rr = radius + hitRadius(o);
    if (D2(h, o) <= rr) hurt(h, o, dmg, { fabaoProc:'leigong', fbAoe:true });
  });
}
function fabaoOnCast(h){
  if (!h || h.isHero === false || !h.fbState) return;
  if (fabaoActive(h,'bajiao')) {
    const st = h.fbState, now = G.t || 0;
    st.bajiaoN = Math.min(5, (now < st.bajiaoUntil ? (st.bajiaoN || 0) : 0) + 1);
    st.bajiaoUntil = now + 6;
    if (h.isPlayer) G.fx.push({ x:h.x, y:h.y-48, txt:'芭蕉扇 ×'+st.bajiaoN, t:0.75, col:'#b9f28d' });
  }
  /* v392 银龙双刃：每实际使用 6 次主动技能，释放一次白龙被动【龙斩】第一段双旋 */
  if (fabaoActive(h, 'yinlong')) {
    const st = h.fbState;
    st.ylCastN = ((st.ylCastN || 0) + 1) % YINLONG_CASTS;
    if (st.ylCastN === 0) fabaoYinlongSpin(h);
  }
  /* v286：雷公凿在主动技能实际出手后触发；震波自身不再调用 resolveSkill，不会递归触发。 */
  fabaoLeigongShock(h);
}
function fabaoOnBasicHit(src, dst, dmg){
  if (!src || !dst || dmg <= 0 || !src.fbState) return;
  /* 赤铜锤：冰霜之力蓄满后，仅由普攻命中敌方英雄消耗；冻结被霸体等效果挡掉时不进入冷却。 */
  if (fabaoActive(src,'chitong') && dst.isHero && dst.team !== src.team &&
      !dst.dead && !(dst.isHero && !dst.alive)) {
    const now = G.t || 0;
    if (now >= (src.fbState.next.chitong || 0)) {
      if (typeof applyFreeze === 'function' && applyFreeze(src, dst, 2.0, { fabao: 'chitong' })) {
        src.fbState.next.chitong = now + 50;
      }
    }
  }
}
function fabaoOnDamage(src, dst, dmg, opt){
  if (!dst || dmg <= 0) return;
  /* v295 青虹剑：只保留 15% 伤害吸血；溢出治疗转护盾机制已按要求删除。目标可以是无法宝单位。 */
  if (src && src.isHero && src !== dst && src.fbState && fabaoActive(src,'qinghong') && src.alive !== false) {
    const heal = dmg * 0.15;
    src.hp = Math.min(src.maxHp, src.hp + Math.min(Math.max(0, src.maxHp - src.hp), heal));
  }
  /* 混元伞：受击后按最大生命回血，3 秒冷却；在死亡结算前回血可保命 */
  if (dst.fbState && fabaoActive(dst,'hunyuan')) {
    const now = G.t || 0;
    if (now >= (dst.fbState.next.hunyuan || 0)) {
      dst.fbState.next.hunyuan = now + 3;
      dst.hp = Math.min(dst.maxHp, dst.hp + dst.maxHp * 0.05);
      G.fx.push({ x:dst.x, y:dst.y-44, txt:'混元伞 +5%', t:0.8, col:'#9fe8c8' });
      G.fx.push({ x:dst.x, y:dst.y-12, r:30, ring:true, t:0.34, col:'#7fd8b0' });
    }
  }
  /* v351 降妖宝杖：携带者造成技能伤害时定身目标 1.5 秒，冷却 20 秒；不再叠层/加速/升级晕眩。
     非技能伤害（普攻、法宝、天赋触发伤害）不触发；霸体/控制免疫/定身免疫挡掉时不进冷却。 */
  if (opt && opt.skill && src && src.isHero && src !== dst && src.fbState && fabaoActive(src,'baozhang') && src.alive !== false &&
      dst.alive !== false && !dst.dead && dst.team !== src.team) {
    const now = G.t || 0;
    if (now >= (src.fbState.next.baozhang || 0)) {
      const ok = applyControlRoot(src, dst, 1.5, { fabao: 'baozhang' }, false);
      if (ok) {
        src.fbState.next.baozhang = now + 20;
        src.fbState.xyStacks = ((src.fbState.xyStacks || 0) % 3) + 1;   // 仅作从机触发动画的脉冲，不再提供任何层数效果
        fabaoFxStart(src, 'baozhang', 2.0);
        if (src.isPlayer) G.fx.push({ x:src.x, y:src.y-48, txt:'降妖宝杖·定身', t:0.85, col:'#ffd479' });
      }
    }
  }
  /* v392 共鸣·无常琴：对生命值低于 20% 的敌人造成伤害时，额外施加减速，持续 3 秒（受霸体/控制免疫阻挡）；v394 减速 10%→5% */
  if (src && src.isHero && src !== dst && src.fbState && fabaoActive(src,'wuchangqin') && src.alive !== false && src.team !== dst.team &&
      dst && !dst.dead && (!dst.isHero || dst.alive) && dst.hp > 0 && dst.maxHp > 0 && dst.hp < dst.maxHp * 0.20 && dst.buffs) {
    if (!controlImmune(dst)) {
      dst.buffs.slow = Math.max(dst.buffs.slow || 0, WUCHANGQIN_SLOW);
      dst.buffs.slowT = Math.max(dst.buffs.slowT || 0, 3.0);
      setBuffSrc(dst, 'slow', { fabao: 'wuchangqin' });
      src.fbState.wcProcT = 2.0;
      fabaoFxStart(src, 'wuchangqin', 2.0);
      if (src.isPlayer) G.fx.push({ x:dst.x, y:dst.y - 44, txt:'无常琴·迟滞', t:0.8, col:'#bde6ff' });
    }
  }
}
/* v329 将军翎 / 莲花宝座：每帧结算（只在主机/单机模拟侧运行，从机只演动画） */
function fabaoTick(h, dt){
  if (!h || !h.isHero || !h.alive || !h.fbState) return;
  const g = (typeof G !== 'undefined' && G) ? G : null;
  if (!g) return;
  fabaoFxTickLocal(h, dt);
  if (g.net && g.net.role === 'guest') { fabaoGuestTick(h, dt); return; }
  const st = h.fbState;
  const now = g.t || 0;
  if ((st.wcProcT || 0) > 0) st.wcProcT = Math.max(0, st.wcProcT - dt);
  /* v392 银龙双刃：推进第 6 次施法后的第二段旋斩 */
  if (fabaoActive(h, 'yinlong') && Array.isArray(st.ylSpins) && st.ylSpins.length) {
    for (let i = st.ylSpins.length - 1; i >= 0; i--) {
      const p = st.ylSpins[i];
      p.t -= dt;
      if (p.t <= 0) { st.ylSpins.splice(i, 1); fabaoYinlongSpinPulse(h, p.radRaw, p.ratio); }
    }
  } else if (!fabaoActive(h, 'yinlong')) st.ylSpins = null;
  /* v392 白牙象戟：每 8 秒凝成一次效果，下次普攻消耗；消耗后重新计时 */
  if (fabaoActive(h, 'baiya')) {
    if (!st.byReady) {
      if (!(st.byReadyT > 0)) st.byReadyT = BAIYA_CD;
      st.byReadyT = Math.max(0, st.byReadyT - dt);
      if (st.byReadyT <= 0) {
        st.byReadyT = 0; st.byReady = 1;
        if (h.isPlayer) g.fx.push({ x:h.x, y:h.y - 52, txt:'白牙象戟·蓄势完成', t:0.95, col:'#ffe6a8' });
        g.fx.push({ x:h.x, y:h.y - 8, r:30, ring:true, t:0.32, col:'#ffe0a3' });
      }
    }
  } else { st.byReady = 0; st.byReadyT = 0; }
  /* 将军翎：生命低于上限 40% 时触发；4 秒内共回复 30% 最大生命，期间攻击 +10%，冷却 25 秒 */
  if (fabaoActive(h, 'jiangjunling')) {
    if ((st.jlHealT || 0) > 0) {
      const left = Math.min(dt, st.jlHealT);
      if (left > 0 && h.hp > 0) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.30 * (left / 4));
      st.jlHealT = Math.max(0, st.jlHealT - dt);
    } else if (h.hp > 0 && h.hp < h.maxHp * 0.40 && now >= (st.next.jiangjunling || 0)) {
      st.next.jiangjunling = now + 25;
      st.jlHealT = 4;
      fabaoFxStart(h, 'jiangjunling', 3.333);
      g.fx.push({ x:h.x, y:h.y-10, r:34, ring:true, t:0.38, col:'#ffd479' });
      g.fx.push({ x:h.x, y:h.y-48, txt:'将军翎·振威', t:0.95, col:'#ffdca0' });
    }
  }
  /* v351 莲花宝座：脱战后每 0.5 秒恢复 4% 最大生命；进入战斗状态后每 0.5 秒恢复 1% 最大生命；不再衰减 */
  if (fabaoActive(h, 'lianhua')) {
    st.lianhuaTickT = (st.lianhuaTickT || 0) + dt;
    if (st.lianhuaTickT >= 0.5) {
      st.lianhuaTickT -= 0.5;
      if (h.hp > 0 && h.hp < h.maxHp) {
        const rate = inCombat(h) ? 0.01 : 0.04;
        const heal = h.maxHp * rate;
        h.hp = Math.min(h.maxHp, h.hp + heal);
        g.fx.push({ x:h.x + rnd(-8, 8), y:h.y - 32, txt:'+' + Math.round(heal), t:0.55, col:'#9be7b0' });
        if (!st.lianhuaHealing) { st.lianhuaHealing = 1; fabaoFxStart(h, 'lianhua', 3.333); }
      } else if (st.lianhuaHealing) st.lianhuaHealing = 0;
    }
  } else st.lianhuaTickT = 0;
}
/* v351 招魂幡：只保留携带者重生时间缩短 3 秒，同伴阵亡不再叠层；保留空函数兼容旧调用 */
function fabaoZhOnAllyDeath(){}
function fabaoOnRespawn(h){
  if (!h || !h.fbState) return;
  if (fabaoActive(h, 'zhaohunfan')) {
    fabaoFxStart(h, 'zhaohunfan', 2.333);
    if (typeof G !== 'undefined' && G && G.fx) {
      G.fx.push({ x:h.x, y:h.y - 10, r:38, ring:true, t:0.4, col:'#d8b4ff' });
      G.fx.push({ x:h.x, y:h.y - 48, txt:'招魂幡·魂归', t:0.95, col:'#e4ccff' });
    }
  }
}
function fabaoOnCreepKill(killer, creep){
  if (!killer || !killer.fbState || !creep || creep.isTestElite) return;
  const st = killer.fbState;
  if (fabaoActive(killer,'qiankun')) {
    if (creep.elite) st.qkElite = (st.qkElite || 0) + 1;
    else {
      st.qkNormal = (st.qkNormal || 0) + 1;
      st.qkStacks = Math.min(6, Math.floor(st.qkNormal / 10));
    }
    if (!st.qkHp && st.qkNormal >= 60 && st.qkElite >= 10) {
      st.qkHp = true;
      killer.fbQkHpUnlocked = true;
      if (typeof recalcHero === 'function') recalcHero(killer);
      G.fx.push({ x:killer.x, y:killer.y-54, txt:'乾坤圆满 +7%生命', t:1.2, col:'#ffd479' });
    }
  }
  /* v392 共鸣·银龙双刃：每击败 3 个精英（不含测试木桩）叠 1 层，最多 5 层，每层 +4.5% 攻击 */
  if (fabaoActive(killer, 'yinlong') && creep.elite && (st.ylStacks || 0) < YINLONG_MAX) {
    st.ylEliteKills = (st.ylEliteKills || 0) + 1;
    if (st.ylEliteKills >= 3) {
      st.ylEliteKills -= 3;
      st.ylStacks = Math.min(YINLONG_MAX, (st.ylStacks || 0) + 1);
      G.fx.push({ x:killer.x, y:killer.y - 54, txt:'银龙双刃 +4.5%攻击', t:1.0, col:'#c9f5ff' });
    }
  }
  /* v392 共鸣·两刃三尖刀：每击败 5 个持桃小怪叠 1 层（最多 13 层，每层 +1.5% 攻击）；2 层后普攻变溅射 */
  if (fabaoActive(killer, 'liangren') && !creep.elite && (st.ldStacks || 0) < LIANGREN_MAX) {
    st.ldKills = (st.ldKills || 0) + 1;
    if (st.ldKills >= LIANGREN_EVERY) {
      st.ldKills -= LIANGREN_EVERY;
      st.ldStacks = Math.min(LIANGREN_MAX, (st.ldStacks || 0) + 1);
      G.fx.push({ x:killer.x, y:killer.y - 54, txt:'两刃三尖刀 +1.5%攻击', t:1.0, col:'#ffd79a' });
      if (st.ldStacks === 2) {
        G.fx.push({ x:killer.x, y:killer.y - 70, txt:'普攻转为溅射伤害', t:1.15, col:'#ffbf6e' });
        G.fx.push({ x:killer.x, y:killer.y - 8, r:du(70), ring:true, t:0.36, col:'#ffbf6e' });
      }
    }
  }
}

