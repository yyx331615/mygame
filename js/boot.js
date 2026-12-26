/* ============================================================
 * 夺桃像素版 · 功能模块：启动与更新闸门（含两段原版视觉层）
 * 文件：js/boot.js
 * 最后修改：v390（BUILD 390 / 1.9.390，2026-12-26）
 * 本版本改动：v390 BUILD 常量同步为 390（战绩栏触控修复：轮盘拖动中第二指可点开、点面板外不关闭；诊断条/更新闸门沿用 v367）
 * 说明：显示诊断条、BUILD 版本常量、嫦娥「月光冲击波」/红孩儿「真火灵弹」原版素材表现层、强制版本更新闸门、通用小工具（含 cleanPlayerName）
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 显示诊断条（带 &diag=1 打开时出现，点一下可关掉） ============
   用来远程确认设备的真实视口数值：安卓老 WebView / 各家 App 内置浏览器会把页面按 980 宽排版，
   现场只有这些数字能说明到底是被缩小了、还是布局没跑起来 */
(function () {
  if (typeof location === 'undefined' || typeof document === 'undefined') return;   // node 测试环境直接跳过
  if (!/[?&]diag=1/.test(location.search || '')) return;
  function mk() {
    var d = document.createElement('div');
    d.id = 'diagBox';
    d.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;font:11px/1.3 monospace;color:#7dff7d;' +
      'background:rgba(0,0,0,.72);padding:3px 5px;white-space:pre-wrap;pointer-events:auto;';
    d.onclick = function () { d.style.display = 'none'; };
    document.body.appendChild(d);
    return d;
  }
  function upd() {
    var d = document.getElementById('diagBox') || mk();
    var vv = window.visualViewport, a = document.getElementById('app');
    var ua = navigator.userAgent || '';
    var and = (ua.match(/Android [\d.]+/) || [''])[0];
    var ch = (ua.match(/Chrome\/[\d.]+/) || [''])[0];
    var wv = / wv\)/.test(ua) ? 'wv' : (/Version\/[\d.]+/.test(ua) ? (ua.match(/Version\/[\d.]+/) || [''])[0] : '');
    d.textContent = 'iw' + innerWidth + ' ih' + innerHeight + ' dpr' + (window.devicePixelRatio || 1) +
      ' scr' + screen.width + 'x' + screen.height +
      ' vv' + (vv ? (Math.round(vv.scale * 1000) / 1000) + ' ' + Math.round(vv.width) + 'x' + Math.round(vv.height) : 'none') +
      ' app' + (a ? Math.round(a.offsetWidth) + 'x' + Math.round(a.offsetHeight) : '-') + '\n' +
      and + ' ' + ch + ' ' + wv;
  }
  if (document.body) upd(); else addEventListener('DOMContentLoaded', upd);
  setInterval(upd, 800);
})();
/* ============ 版本号 + 强制更新检查 ============
   BUILD 必须和 <head> 里的 build-marker 一致（发布时一起改）。
   大厅/房间定时拉取 manifest.json；对局中不检测、不打断，结算或退出后再弹强制更新框。 */
const BUILD = 394;

/* ===== v226 嫦娥1「月光冲击波」原版素材表现层（纯视觉，不参与任何数值/判定） =====
   素材解包自 effect/pref/ep_change_skill02_*：
   ellipse=月牙冲击波 2x2 序列帧；band=横向流光遮罩；glow=柔光圆点；ring=扩散环。
   et_m_* 为黑底亮度遮罩（alpha 恒 255），首次使用时按亮度转 alpha 并染成月蓝色。 */
var CB_ART = {
  ellipse: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KnxkbHcuToi0rVxYDk1cnxd3ndb",
  band: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SgDnbrCrioffjgxNW4nccmEXngc",
  glow: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AafbbswFnoNiBzx7YYrcnSa6nxc",
  ring: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OZhabp1rpo5u2sxVGRQcX5jUned"
};
var _cbImg = {}, _cbTint = {};
function _cbImgGet(k) {
  if (_cbImg[k] === undefined) {
    var im = new Image();
    im.src = CB_ART[k] || "";
    _cbImg[k] = im;
  }
  return _cbImg[k];
}
function _cbTinted(k, rgb) {
  var key = k + "|" + rgb[0] + "," + rgb[1] + "," + rgb[2];
  if (_cbTint[key] !== undefined) return _cbTint[key];
  var im = _cbImgGet(k);
  if (!im || !im.complete || !im.naturalWidth) return null;
  var c = document.createElement("canvas");
  c.width = im.naturalWidth; c.height = im.naturalHeight;
  var g = c.getContext("2d");
  g.drawImage(im, 0, 0);
  try {
    var d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    for (var i = 0; i < px.length; i += 4) {
      var lum = Math.max(px[i], px[i + 1], px[i + 2]) / 255;
      var al = px[i + 3] < 250 ? (px[i + 3] / 255) * lum : lum;
      px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2];
      px[i + 3] = Math.round(al * 255);
    }
    g.putImageData(d, 0, 0);
  } catch (e) {}
  _cbTint[key] = c;
  return c;
}
function cbWaveDraw(X, fx, L, hw) {
  if (typeof Image === "undefined" || typeof document === "undefined") return;
  var dur = fx.dur || 0.42;
  var e = clamp(1 - fx.t / dur, 0, 1);                 // 播放进度 0→1
  var fadeIn = clamp(e / 0.10, 0, 1);
  var fadeOut = 1 - clamp((e - 0.62) / 0.38, 0, 1);
  var AL = fadeIn * fadeOut;
  if (AL <= 0.01) return;
  var travel = clamp(e / 0.62, 0, 1);
  var ease = 1 - Math.pow(1 - travel, 3);
  var head = L * ease;                                // 波头位置（缓出推进）
  var CYAN = [126, 220, 255], WHITE = [238, 250, 255];
  var VW = hw * 2;                                  // 技能判定带宽（= s.width），素材不再按数倍外扩
  X.save();
  X.globalCompositeOperation = "lighter";
  // ① 流光拖尾：从起手铺到波头，亮芯压一层白；高度严格收在技能宽度内
  if (head > 4) {
    var bh = VW;
    var band = _cbTinted("band", CYAN);
    if (band) {
      X.globalAlpha = 0.72 * AL;
      X.drawImage(band, 0, -bh / 2, head, bh);
    }
    var core = _cbTinted("band", WHITE);
    if (core) {
      X.globalAlpha = 0.40 * AL;
      X.drawImage(core, 0, -bh * 0.18, head, bh * 0.36);
    }
  }
  // ② 起手柔光（不超过技能宽度）
  var glow = _cbTinted("glow", CYAN);
  if (glow) {
    var gs = VW * (0.82 + e * 0.18);
    X.globalAlpha = 0.42 * AL;
    X.drawImage(glow, -gs / 2, -gs / 2, gs, gs);
  }
  // ③ 月牙波头：2x2 序列帧；按帧内实际不透明边界把右缘对齐波头，避免素材透明留白把特效拉长拉宽
  var el = _cbImgGet("ellipse");
  if (el && el.complete && el.naturalWidth) {
    var fw = el.naturalWidth / 2, fh = el.naturalHeight / 2;
    var fi = Math.min(3, Math.floor(clamp(e / 0.70, 0, 1) * 4));
    var size = VW * 1.06;
    X.globalAlpha = AL;
    X.drawImage(el, (fi % 2) * fw, Math.floor(fi / 2) * fh, fw, fh,
                head - size * 0.94, -size / 2, size, size);
  }
  // ④ 波头到远端后的小扩散环：只在末端技能宽度内扩散，不额外拉长射程
  var rk = clamp((e - 0.62) / 0.38, 0, 1);
  if (rk > 0) {
    var ring = _cbTinted("ring", CYAN);
    if (ring) {
      var rs = VW * (0.72 + rk * 0.42);
      X.globalAlpha = (1 - rk) * 0.70 * AL;
      X.drawImage(ring, head - rs / 2, -rs / 2, rs, rs);
    }
  }
  X.restore();
}
/* ===== v226 月光素材结束 ===== */

/* ===== v299 红孩儿「真火灵弹」原版素材表现层（纯视觉，不参与数值/判定） =====
   以下 6 张贴图解包自原版 bullet/ep_honghaier_bullet_skill03_01 预制体：
   fire05 彩色火焰4×4序列（弹体与爆燃主体）；fire07 白焰4×4序列（受击火舌）；
   impact 冲击闪焰2×4；ring 横向气环；glow 柔光；grad 渐变冲击波。 */
var HH_ART = {
  fire05: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Je8Wb7bogov6UtxBAjPcG2Jwnye",
  fire07: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/T3uWbYTpDoTjYxxlu2XcxUS7nsg",
  impact: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/L3BmbkpWkovRF9x0uIUcNvapn3P",
  ring: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FVxFbi7iJogXWjxj7zocBdo7nXR",
  glow: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IeXHbjlEVo0G7kxul3NchxeQnCf",
  grad: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Bnn9b2kIjo8QYwx80y0cHsO5nrg"
};
var _hhImg = {}, _hhTint = {};
function hhImgGet(k) {
  if (_hhImg[k] === undefined) {
    var im = new Image();
    im.src = HH_ART[k] || "";
    _hhImg[k] = im;
  }
  return _hhImg[k];
}
function hhTint(k, r, g, b) {
  var key = k + "|" + r + "," + g + "," + b;
  if (_hhTint[key] !== undefined) return _hhTint[key];
  var im = hhImgGet(k);
  if (!im || !im.complete || !im.naturalWidth) return null;
  var c = document.createElement("canvas");
  c.width = im.naturalWidth; c.height = im.naturalHeight;
  var x = c.getContext("2d");
  x.drawImage(im, 0, 0);
  try {
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
    x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = "destination-in";
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = "source-over";
  } catch (e) {}
  _hhTint[key] = c;
  return c;
}
/* v299 真火灵弹贴图只在战斗绘制时按需加载，不再首页启动就预下载 */
function hhPreloadArt() {
  try { if (typeof Image !== "undefined" && typeof _hhImg !== "undefined") ["fire05","fire07","impact","ring","glow","grad"].forEach(hhImgGet); } catch (e) {}
}
function hhHash(i, s) { var v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }
function hhSheet(X, img, cols, rows, fi, x, y, w, h, rot) {
  if (!img) return;
  var iw = img.naturalWidth || img.width || 0, ih = img.naturalHeight || img.height || 0;
  if (!iw || !ih || (typeof img.complete === "boolean" && !img.complete)) return;
  var fw = iw / cols, fh = ih / rows;
  fi = ((Math.floor(fi) % (cols * rows)) + cols * rows) % (cols * rows);
  var sx = (fi % cols) * fw, sy = Math.floor(fi / cols) * fh;
  X.save();
  if (rot) { X.translate(x, y); X.rotate(rot); X.drawImage(img, sx, sy, fw, fh, -w / 2, -h / 2, w, h); }
  else { X.drawImage(img, sx, sy, fw, fh, x - w / 2, y - h / 2, w, h); }
  X.restore();
}
function hhBombDraw(X, c) {
  const bd = c.data || {};
  const dur = c.dur || 0.5, el = clamp(dur - c.t, 0, dur);
  const flyT = Math.max(0.05, c.flyT || dur);
  const prog = clamp(el / flyT, 0, 1), landed = el >= flyT;
  const arc = bd.arc != null ? bd.arc : 46;
  let bx, by, gy;
  if (!landed) {
    bx = c.sx + (c.ex - c.sx) * prog;
    by = c.sy + (c.ey - c.sy) * prog - Math.sin(prog * Math.PI) * arc;
    gy = c.sy + (c.ey - c.sy) * prog;
  } else {
    bx = c.ex; by = c.ey - 18 + Math.sin(G.t * 18) * 1.2; gy = c.ey;
  }
  if (G.inView && !G.inView(bx, by - 10)) return;
  const seed = c.seed || 0;
  let ux = c.ex - c.sx, uy = c.ey - c.sy; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
  /* 地面投影 */
  X.save(); X.globalAlpha = landed ? 0.26 : 0.16 * (1 - prog * 0.5); X.fillStyle = "#2a0a06";
  X.beginPath(); X.ellipse(bx, gy + 2, landed ? 15 : 10 - 3 * prog, 4, 0, 0, 6.283); X.fill(); X.restore();
  const fi = Math.floor((G.t * 24 + seed * 7) % 16);
  /* 暖色光晕（原版 glow 柔光） */
  const glow = hhTint("glow", 255, 86, 20);
  if (glow) {
    X.save(); X.globalCompositeOperation = "lighter";
    X.globalAlpha = landed ? 0.60 + 0.14 * Math.sin(G.t * 28) : 0.48;
    X.drawImage(glow, bx - 35, by - 35, 70, 70); X.restore();
  }
  /* 弹体：原版彩色火焰4×4序列，两层错帧叠加出翻滚火球 */
  const f5 = hhImgGet("fire05");
  X.save(); X.globalCompositeOperation = "source-over"; X.globalAlpha = 0.96;
  hhSheet(X, f5, 4, 4, fi, bx, by, 50, 50, (G.t * 0.7 + seed) % 6.283);
  X.globalAlpha = 0.78;
  hhSheet(X, f5, 4, 4, fi + 3, bx - ux * 6, by - uy * 6 - 1, 34, 34, -(G.t * 1.1 + seed) % 6.283);
  X.restore();
  /* 拖尾与落地燃烧：原版白焰序列着橙/金色 */
  const f7 = hhTint("fire07", 255, 118, 36), f7g = hhTint("fire07", 255, 214, 120);
  if (f7) {
    X.save(); X.globalCompositeOperation = "lighter";
    for (let i = 0; i < 5; i++) {
      const wob = Math.sin(G.t * 21 + i * 1.7 + seed) * 3;
      let tx, ty;
      if (landed) { tx = bx + Math.sin(i * 1.9 + G.t * 7 + seed) * (4 + i * 1.6); ty = by - 6 - i * 5 - Math.abs(Math.sin(G.t * 9 + i)) * 3; }
      else { tx = bx - ux * (7 + i * 6) + wob * (i > 2 ? 1 : 0); ty = by - uy * (7 + i * 6) - 3 - i * 1.4 + wob; }
      const sz = (18 - i * 2.3) * (landed ? 1.05 : 1);
      X.globalAlpha = (0.48 - i * 0.075) * (landed ? 0.9 + 0.1 * Math.sin(G.t * 18 + i) : 1);
      hhSheet(X, i % 2 ? f7 : f7g, 4, 4, fi + i * 2, tx, ty, sz, sz, G.t * (i % 2 ? -1.2 : 1.5) + i);
    }
    X.restore();
  }
  if (f7g) {
    X.save(); X.globalCompositeOperation = "lighter";
    X.globalAlpha = 0.72 + 0.18 * Math.sin(G.t * 30 + seed);
    hhSheet(X, f7g, 4, 4, fi + 1, bx, by - 1, 15, 15, G.t * 1.8);
    X.restore();
  }
}
function hhBoomDraw(X, b) {
  if (G.inView && !G.inView(b.x, b.y)) return;
  const dur = b.dur || 0.52, age = clamp(dur - b.t, 0, dur), k = age / dur;
  const R = b.r || 75, seed = b.seed || 0, cx = b.x, cy = b.y;
  const grow = 1 - Math.pow(1 - Math.min(1, age / 0.22), 2);
  const fade = Math.pow(1 - k, 1.15);
  /* 底层暗红烟光（原版 Dark） */
  const gd = hhTint("glow", 126, 32, 16);
  if (gd) {
    X.save(); X.globalCompositeOperation = "source-over"; X.globalAlpha = 0.58 * fade;
    const dd = R * (1.15 + 1.25 * grow);
    X.drawImage(gd, cx - dd, cy - 4 - dd * 0.86, dd * 2, dd * 1.72); X.restore();
  }
  /* 外扩橙色光晕（v299：原版 grad 为线性渐变，直接贴 2D 会有硬边，这里用柔光贴图做无硬边的冲击亮面） */
  const halo = hhTint("glow", 255, 124, 32);
  if (halo) {
    X.save(); X.globalCompositeOperation = "lighter";
    X.globalAlpha = 0.34 * Math.max(0, 1 - age / 0.34);
    const ds = R * (1.2 + 1.7 * grow);
    X.drawImage(halo, cx - ds / 2, cy - 6 - ds / 2, ds, ds); X.restore();
  }
  /* 贴地横掠光带（原版 kuo：et_sm_ring_01 是 1×8 帧横向环纹序列，单帧逐播，不能把 8 帧整张叠上去） */
  const ring = hhTint("ring", 255, 150, 58);
  if (ring) {
    X.save(); X.globalCompositeOperation = "lighter";
    X.globalAlpha = 0.52 * Math.max(0, 1 - age / 0.34);
    const rw = R * (1.1 + 1.3 * grow);
    hhSheet(X, ring, 1, 8, Math.min(7, Math.floor(age / 0.34 * 8)), cx, cy + 4, rw * 1.15, R * 0.30, 0);
    X.restore();
  }
  /* 八向放射冲击条纹（原版 Light：impact 2×4 序列） */
  const imp = hhTint("impact", 255, 174, 66);
  const impFrames = [2, 5, 1, 6, 3, 7, 0, 4];
  if (imp) {
    X.save(); X.globalCompositeOperation = "lighter";
    for (let i = 0; i < 8; i++) {
      const a = seed * 1.3 + i * 0.7854 + (hhHash(i, seed) - 0.5) * 0.35;
      const dist = R * (0.15 + 0.92 * grow) * (0.78 + 0.22 * hhHash(i + 7, seed));
      const sz = R * (0.80 - 0.24 * k) * (0.8 + 0.3 * hhHash(i + 13, seed));
      X.globalAlpha = 0.82 * fade * (0.62 + 0.38 * hhHash(i + 2, seed));
      hhSheet(X, imp, 2, 4, impFrames[i], cx + Math.cos(a) * dist, cy - 6 + Math.sin(a) * dist * 0.64, sz, sz, a + 1.5708);
    }
    X.restore();
  }
  /* 主体火球：原版彩色火焰4×4序列，0.5 秒内 16 帧播完 */
  const f5 = hhImgGet("fire05");
  if (f5 && f5.complete && f5.naturalWidth) {
    const fi = Math.min(15, Math.floor(age / 0.5 * 16));
    const sc = 0.58 + 0.58 * grow;
    const dd = R * 1.95 * sc;
    X.save(); X.globalCompositeOperation = "source-over";
    X.globalAlpha = 0.96 * Math.min(1, age / 0.03) * Math.max(0, 1 - Math.max(0, k - 0.70) * 1.8);
    hhSheet(X, f5, 4, 4, fi, cx, cy, dd, dd, seed * 3 + k * 0.6);
    X.globalAlpha *= 0.80;
    hhSheet(X, f5, 4, 4, fi + 2, cx + Math.cos(seed) * R * 0.10, cy - 4, dd * 0.78, dd * 0.78, -seed - k * 0.9);
    X.restore();
  }
  /* 十道爆裂火舌：原版 Fire 粒子（10 burst，fire07 4×4） */
  const f7 = hhTint("fire07", 255, 126, 38), f7g = hhTint("fire07", 255, 196, 96);
  if (f7) {
    X.save(); X.globalCompositeOperation = "lighter";
    for (let j = 0; j < 10; j++) {
      const a2 = seed + j * 0.6283 + (hhHash(j, seed + 3) - 0.5) * 0.5;
      const rr = R * (0.12 + 0.78 * grow) * (0.55 + 0.45 * hhHash(j + 11, seed));
      const sz2 = R * (0.72 - 0.30 * k) * (0.72 + 0.4 * hhHash(j + 21, seed));
      X.globalAlpha = 0.82 * fade * (0.55 + 0.45 * hhHash(j + 5, seed));
      hhSheet(X, j % 2 ? f7 : f7g, 4, 4, Math.min(15, Math.floor(age / 0.42 * 16 + j * 1.3)),
        cx + Math.cos(a2) * rr, cy - 6 + Math.sin(a2) * rr * 0.72, sz2, sz2, G.t * 0.8 + j);
    }
    X.restore();
  }
  /* 起爆瞬间白热闪光 */
  if (age < 0.15) {
    const fa = 1 - age / 0.15;
    const gW = hhTint("glow", 255, 238, 200);
    if (gW) {
      X.save(); X.globalCompositeOperation = "lighter"; X.globalAlpha = 0.72 * fa;
      const fd = R * (0.85 + 0.6 * grow);
      X.drawImage(gW, cx - fd, cy - 6 - fd, fd * 2, fd * 2); X.restore();
    }
    const fw = hhTint("fire07", 255, 244, 214);
    if (fw) {
      X.save(); X.globalCompositeOperation = "lighter"; X.globalAlpha = 0.80 * fa;
      const fz = R * (1.25 - 0.62 * (age / 0.15));
      hhSheet(X, fw, 4, 4, Math.min(15, Math.floor(age / 0.15 * 10)), cx, cy - 6, fz, fz, seed); X.restore();
    }
  }
  /* 上升火星 */
  if (f7g) {
    X.save(); X.globalCompositeOperation = "lighter";
    for (let m = 0; m < 14; m++) {
      const ea = seed + m * 2.4 + hhHash(m + 31, seed) * 5;
      const er = R * (0.18 + 0.78 * hhHash(m + 41, seed)) * (0.35 + 0.65 * grow);
      const rise = (18 + 58 * hhHash(m + 51, seed)) * k;
      const ex = cx + Math.cos(ea) * er * (1 + k * 0.25), ey = cy - 4 + Math.sin(ea) * er * 0.55 - rise;
      X.globalAlpha = Math.min(1, (1 - k) * 1.3) * (0.55 + 0.45 * hhHash(m + 61, seed));
      const es = R * (0.11 - 0.055 * k) * (0.7 + 0.6 * hhHash(m + 71, seed));
      hhSheet(X, m % 3 === 0 ? f7g : f7, 4, 4, Math.min(15, Math.floor(k * 15 + m)), ex, ey, es, es, k * 2 + m);
    }
    X.restore();
  }
  X.globalAlpha = 1;
}



/* ============ 强制版本更新闸门（v264） ============
   局内不轮询、不弹窗；回到大厅/房间或对局结束后再显示不可关闭的更新框。 */
var _verTimer = 0, _verPromptOpen = false, _verPending = 0, _verLatest = 0, _verReloadAt = 0;
function verInBattle() {
  try { return (typeof G !== 'undefined') && !!G && G.on && !G.over; } catch (e) { return false; }
}
function verApplyUpdate() {
  var now = Date.now();
  if (now - _verReloadAt < 3000) return;
  _verReloadAt = now;
  _verLatest = _verLatest || BUILD;
  try { sessionStorage.setItem('verForceReload', BUILD + ':' + _verLatest); } catch (e) {}
  var u = location.href.replace(/([?&])launch=\d+/, '$1launch=' + Date.now());
  if (u === location.href) u = location.href + (location.href.indexOf('?') < 0 ? '?' : '&') + 'launch=' + Date.now();
  location.replace(u);
}
function verShowPrompt(latest) {
  if (verInBattle()) { _verPending = latest || _verPending; return false; }
  latest = latest || _verLatest;
  if (!latest || latest <= BUILD) return false;
  _verLatest = latest;
  _verPending = 0;
  _verPromptOpen = true;
  var box = document.getElementById('updBox');
  if (!box) { verApplyUpdate(); return true; }
  var txt = document.getElementById('updTxt');
  if (txt) txt.innerHTML = '新版本 <b>v' + latest + '</b> 已发布，更新后才能继续游戏。';
  var note = document.getElementById('updNote');
  if (note) note.textContent = '更新会刷新页面，英雄、法宝、元宝和设置都会保留。';
  var yes = document.getElementById('updYes');
  if (yes) {
    yes.disabled = false;
    yes.textContent = '更新并重启';
    yes.onclick = verApplyUpdate;
  }
  box.classList.add('on');
  return true;
}
function verCheckOnce() {
  if (typeof XMLHttpRequest === 'undefined' || typeof location === 'undefined') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (_verPromptOpen || verInBattle()) return;
  var x = new XMLHttpRequest();
  x.open('GET', 'manifest.json?t=' + Date.now(), true);
  x.timeout = 8000;
  x.onreadystatechange = function () {
    if (x.readyState !== 4 || x.status !== 200) return;
    var latest = 0;
    try { latest = (JSON.parse(x.responseText).build | 0); } catch (e) { return; }
    if (!latest) return;
    if (latest <= BUILD) {
      _verPending = 0;
      try { sessionStorage.removeItem('verForceReload'); } catch (e) {}
      return;
    }
    _verPending = latest;
    verShowPrompt(latest);
  };
  try { x.send(); } catch (e) {}
}
function verMaybePrompt() {
  if (_verPromptOpen) return;
  if (verInBattle()) return;
  if (_verPending > BUILD) verShowPrompt(_verPending);
  else verCheckOnce();
}
function verDeferForBattle() {
  if (!_verPromptOpen) return;
  _verPromptOpen = false;
  if (_verLatest > BUILD) _verPending = _verLatest;
  var box = document.getElementById('updBox');
  if (box) box.classList.remove('on');
}
function verAutoUpdate() {
  if (typeof XMLHttpRequest === 'undefined' || typeof location === 'undefined') return;
  verCheckOnce();
  if (!_verTimer) _verTimer = setInterval(verCheckOnce, 15000);
  try {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) verMaybePrompt();
    });
    window.addEventListener('focus', verMaybePrompt);
  } catch (e) {}
}

function cleanPlayerName(n) {
    return Array.from(String(n || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 12).join('');
}
const $ = s => document.querySelector(s);
const rnd = (a,b) => a + Math.random()*(b-a);
const rint = (a,b) => Math.floor(rnd(a,b+1));
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
const D2 = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
function srand(seed){ let s = seed||1; return function(){ s = (s*1103515245 + 12345) & 0x7fffffff; return s/0x7fffffff; }; }
function toast(t, ms){ const el=$('#toast'); el.textContent=t; el.classList.add('on');
  clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('on'), ms||1400); }

