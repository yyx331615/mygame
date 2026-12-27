/* ============================================================
 * 夺桃像素版 · P0 战斗 HUD 换皮：本地素材清单 / 预加载 decode / 字体预载
 * 文件：js/ui-assets.js
 * 说明：所有 HUD 新素材均在 assets/ui/ 本地目录；不依赖外链。
 *       进入战斗前（prewarmBattleArt）等待 preloadUIArt() 全部 decode 完成，
 *       避免首帧空图闪烁；单张加载失败时由 CSS 叠加渐变/旧 pxIcon 自动回退。
 * ============================================================ */
var UI_ART = {};
var UI_ASSET_LIST = (function () {
  var list = [], seen = {};
  function add(p) { if (p && !seen[p]) { seen[p] = 1; list.push(p); } }
  try { if (typeof SKILL_ICONS !== 'undefined') for (var id in SKILL_ICONS) (SKILL_ICONS[id] || []).forEach(add); } catch (e) {}
  try { if (typeof XBL_ART !== 'undefined') for (var k in XBL_ART) add(XBL_ART[k]); } catch (e) {}
  try { if (typeof ATK_ICONS !== 'undefined') for (var a in ATK_ICONS) add(ATK_ICONS[a]); } catch (e) {}
  try { if (typeof RUNE_HUD_PIC !== 'undefined') for (var r in RUNE_HUD_PIC) add(RUNE_HUD_PIC[r]); } catch (e) {}
  try { if (typeof ATK_ICON !== 'undefined') add(ATK_ICON); } catch (e) {}
  try { if (typeof CRANE_ICON !== 'undefined') add(CRANE_ICON); } catch (e) {}
  try { if (typeof ROLL_ICON !== 'undefined') add(ROLL_ICON); } catch (e) {}
  try { if (typeof BAIXIANG_ATK_ICON !== 'undefined') add(BAIXIANG_ATK_ICON); } catch (e) {}
  [
    'assets/ui/sk_frame_normal.png', 'assets/ui/sk_frame_cool.png', 'assets/ui/sk_frame_ready.png',
    'assets/ui/joy_base.png', 'assets/ui/joy_knob.png',
    'assets/ui/topbar.png', 'assets/ui/hpbar.png', 'assets/ui/expbar.png', 'assets/ui/nameplate.png',
    'assets/ui/minimap_frame.png', 'assets/ui/icon_rune_empty.png'
  ].forEach(add);
  return list;
})();
var UI_PRELOAD_P = null;
function uiPreloadImg(path) {
  return new Promise(function (resolve) {
    if (typeof Image === 'undefined') return resolve(false);
    var im = new Image();
    var done = false;
    function fin(ok) {
      if (done) return;
      done = true;
      if (ok) UI_ART[path] = im;
      resolve(!!ok);
    }
    function afterLoad() {
      if (done) return;
      var nw = im.naturalWidth || 0;
      if (!nw) return fin(false);
      if (typeof im.decode === 'function') {
        try {
          im.decode().then(function () { fin(true); }, function () { fin(nw > 0); });
          return;
        } catch (e) {}
      }
      fin(true);
    }
    im.addEventListener('load', afterLoad, { once: true });
    im.addEventListener('error', function () { fin(false); }, { once: true });
    im.decoding = 'async';
    im.src = path;
    if (im.complete && im.naturalWidth) afterLoad();
  });
}
function preloadUIFonts() {
  try {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
    /* v402：低档 font=0 不加载中文字体（回退系统字体），但数字仍确保加载 DT UI Num；预载失败静默不阻塞 */
    if (typeof QUALITY !== 'undefined' && QUALITY.param && QUALITY.param.font === 0) {
      return Promise.resolve(document.fonts.load('700 15px "DT UI Num"', '0123456789:')).catch(function () {});
    }
    var ps = [];
    try { ps.push(Promise.resolve(document.fonts.load('700 12px "DT UI CN"', '技能树战绩普攻仙鹤夺桃冷却复位五行符')).catch(function () {})); } catch (e1) {}
    try { ps.push(Promise.resolve(document.fonts.load('700 15px "DT UI Num"', '0123456789:')).catch(function () {})); } catch (e2) {}
    return Promise.all(ps).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}
function preloadUIArt() {
  if (UI_PRELOAD_P) return UI_PRELOAD_P;
  var paths = UI_ASSET_LIST.slice();
  var fontP = preloadUIFonts();
  UI_PRELOAD_P = Promise.all(paths.map(function (p) { return uiPreloadImg(p); }).concat([fontP])).then(function (res) {
    var ok = 0, fail = [];
    for (var i = 0; i < paths.length; i++) {
      if (res[i]) ok++; else fail.push(paths[i]);
    }
    try {
      if (typeof MSLOG !== 'undefined') MSLOG.uiArt = { total: paths.length, ok: ok, fail: fail, fonts: (typeof QUALITY !== 'undefined' && QUALITY.param && QUALITY.param.font === 0) ? 'system' : !!(document.fonts && document.fonts.check('700 12px "DT UI CN"')) };
      if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.add('ui-art-ready');
    } catch (e) {}
    return { total: paths.length, ok: ok, fail: fail };
  });
  return UI_PRELOAD_P;
}
try { preloadUIArt(); } catch (e) {}