/* ============================================================
 * 夺桃像素版 · 功能模块：对局渲染
 * 文件：js/render.js
 * 最后修改：v385（BUILD 385 / 1.9.385，2026-12-25）
 * 本版本改动：v385 仙鹤形态素材不可用时回退 paintHero 本体（避免透明占位导致模型消失）；v384 方向性挥砍弧与 v383 哮天犬预烘原样保留
 * （v346 起 原版法宝无常琴 / v357 动作链等渲染路径原样保留）
 * 说明：云海/场景与镜头、施法前摇、哮天犬/英雄/弹道/特效绘制、暂停遮罩
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* v371：渲染分段计时（性能诊断用）——只做 6 次 performance.now()，不改任何绘制 */
var RSEC = { n: 0, A1: 0, A2: 0, A3: 0, B1: 0, B2: 0, C: 0, D1: 0, D2: 0, E: 0, F: 0, H1: 0, H2: 0, H3: 0, H4: 0, H5: 0, H6: 0, H7: 0, X1: 0, X2: 0, X3: 0, X4: 0, X5: 0, X6: 0, env: 0, fx: 0 };
/* v380：特效段渐变缓存（三昧真火 / 宽光束）。CanvasGradient 坐标在绘制时按当前变换解释，
   所以同一个渐变对象可以按「量化后的长度 / 颜色」缓存后重复使用，不必每帧 createLinearGradient + 拼 rgba 字符串。 */
var FXG_CACHE = {}, FXG_N = 0;
var _rnow = (typeof performance !== 'undefined' && performance.now) ? function () { return performance.now(); } : function () { return Date.now(); };
function _rsec(k, t) { var now = _rnow(); RSEC[k] += now - t; return now; }
/* ---------- 渲染 ---------- */
// 云海层（固定种子，镜头移动时位置稳定）
const CLOUDBANDS = (function () {
  const out = []; let sd = 9301;
  const rr = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
  for (let i = 0; i < 40; i++) {
    out.push({ x: rr() * 2600 - 100, y: rr() * 2600 - 100, r: 80 + rr() * 200, a: 0.10 + rr() * 0.24, sq: 0.42 + rr() * 0.3 });
  }
  return out;
})();
/* v329 原版五件法宝：待机(Free01)/触发(Ready01) 组合动画 sheet 缓存与绘制（2行×8列） */
const FABAO_ART_CACHE = {};
const FABAO_ART_ORDER = ['lianhua', 'jiangjunling', 'zhaohunfan', 'ruyi', 'baozhang', 'wuchangqin'];
const FABAO_ART_LAYOUT = {
  lianhua:      { x: 0,   y: 3,   h: 28 },
  jiangjunling: { x: -19, y: -28, h: 34 },
  zhaohunfan:   { x: 19,  y: -27, h: 36 },
  ruyi:         { x: -21, y: -8,  h: 29 },
  baozhang:     { x: 21,  y: -10, h: 35 },
  wuchangqin:   { x: 0,   y: -34, h: 34 }
};
const FABAO_ART_GLOW = {
  lianhua: '#ffd9a0', jiangjunling: '#ffd479', zhaohunfan: '#d8b4ff', ruyi: '#cfe8ff', baozhang: '#ffe08a', wuchangqin: '#b9dcff'
};
function fabaoArtImg(url){
  if (!url) return null;
  let im = FABAO_ART_CACHE[url];
  if (!im) { im = new Image(); im.src = url; FABAO_ART_CACHE[url] = im; }
  return im;
}
function paintFabaoIdle(X, h, sc, t){
  if (!h || !h.fabao || typeof FABAO_VIS === 'undefined') return;
  const k = sc / 1.62;
  let saved = false;
  for (let i = 0; i < FABAO_ART_ORDER.length; i++) {
    const id = FABAO_ART_ORDER[i];
    if (typeof fabaoActive === 'function' ? !fabaoActive(h, id) : h.fabao.indexOf(id) < 0) continue;
    if (id === 'lianhua' && (h.craneT || 0) > 0) continue;
    const vis = FABAO_VIS[id], lay = FABAO_ART_LAYOUT[id];
    if (!vis || !lay) continue;
    const img = fabaoArtImg(vis.art);
    if (!img || !img.complete || !img.naturalWidth) { try { if (typeof MSLOG !== 'undefined' && MSLOG.pfNotReady) MSLOG.pfNotReady(); } catch (e0) {} continue; }   // v360: 法宝贴图未就绪计数
    const n = vis.n || 8;
    const frame = Math.floor((t || 0) / (vis.freeDur || 1) * n) % n;
    const bob = Math.sin((t || 0) * (id === 'ruyi' ? 2.6 : 2.1) + i * 1.7) * 1.3 * k;
    const dh = lay.h * k, dw = dh * vis.fw / vis.fh;
    const cx = h.x + lay.x * k, cy = h.y + lay.y * k + bob;
    if (!saved) { X.save(); saved = true; }   // v374：多个法宝共用一次 save/restore
    X.globalAlpha = id === 'lianhua' ? 0.78 : 0.94;
    X.drawImage(img, frame * vis.fw, 0, vis.fw, vis.fh, cx - dw / 2, cy - dh / 2, dw, dh);
  }
  if (saved) X.restore();
}
function paintFabaoReady(X, h, sc, t){
  const fx = h && h.fbState && h.fbState.fx;
  if (!fx || typeof FABAO_VIS === 'undefined') return;
  const k = sc / 1.62;
  for (let i = 0; i < FABAO_ART_ORDER.length; i++) {
    const id = FABAO_ART_ORDER[i];
    const q = fx[id];
    if (!q || !(q.t > 0)) continue;
    const vis = FABAO_VIS[id], lay = FABAO_ART_LAYOUT[id];
    if (!vis || !lay) continue;
    const img = fabaoArtImg(vis.art);
    if (!img || !img.complete || !img.naturalWidth) { try { if (typeof MSLOG !== 'undefined' && MSLOG.pfNotReady) MSLOG.pfNotReady(); } catch (e0) {} continue; }   // v360: 法宝贴图未就绪计数
    const n = vis.n || 8;
    const dur = q.dur || vis.readyDur || 2;
    const prog = Math.max(0, Math.min(0.999, 1 - q.t / dur));
    const frame = Math.floor(prog * n);
    const dh = (lay.h + 6) * k, dw = dh * vis.fw / vis.fh;
    const bob = Math.sin((t || 0) * 6 + i) * 1.6 * k;
    const cx = h.x + lay.x * k, cy = h.y + lay.y * k - 2 * k + bob;
    const col = FABAO_ART_GLOW[id] || '#ffe6a8';
    const fade = q.t < 0.35 ? Math.max(0, q.t / 0.35) : 1;
    X.save();
    X.globalAlpha = fade * 0.95;
    X.drawImage(img, frame * vis.fw, vis.fh, vis.fw, vis.fh, cx - dw / 2, cy - dh / 2, dw, dh);
    X.globalAlpha = fade * (0.55 + 0.25 * Math.sin((t || 0) * 12));
    X.strokeStyle = col; X.lineWidth = 2;
    X.beginPath(); X.ellipse(h.x, h.y + 10 * k, 24 * k, 9 * k, 0, 0, 6.283); X.stroke();
    X.restore();
  }
}
/* ============================================================
 * v400：五行符外在表现（纯视觉，按原版录屏改到“使用后有效期间”显示）
 * - 拾到符(h.rune)不再有任何特效；useRune() 末尾调用 runeUseFx(h,t) 记录一次性爆发与有效时长。
 * - 金(immT 无敌)：有效期内身周金色弧月/金菱环绕；木(woodT 回血)：绿色光柱 + 莲瓣底环 + 上升木叶；
 *   火(atkT 增伤)：身侧手持红色发光小球（贴近角色，不再拉长红飘带）。
 * - 水/土瞬时：仅在释放瞬间播放元素色光柱+莲瓣爆发；水符位移逻辑/数值/落点完全未动。
 * - 客机同效：netVcastApply 重放 useRune 时 runeUseFx 同步记下纯视觉计时（不写入任何协议字段），
 *   且重放结束只还原 buffs，不覆盖 _runeImmUntil/_runeWoodUntil/_runeAtkUntil。
 * 仅 Canvas 几何 + 现有 fxGlowSprite 缓存；无 filter/blur/shadowBlur/逐帧 canvas；档位挂 QUALITY.fxArt。
 * ============================================================ */
const RUNE_FX_STYLE = {
  金: { a: '#ffd479', b: '#fff4c2', c: '#ffb23a' },
  木: { a: '#7ce07c', b: '#dcffd2', c: '#37b85c' },
  水: { a: '#6fd3ff', b: '#e4fbff', c: '#2f8fff' },
  火: { a: '#ff3b2a', b: '#ffe0c6', c: '#ff7a28' },
  土: { a: '#c9a06a', b: '#ffe8b8', c: '#8f6a3a' }
};
function runeFxDetail() {
  var Q = (typeof QUALITY !== 'undefined' && QUALITY.param) ? QUALITY.param : null;
  if (!Q) return 2;
  if (typeof Q.fxArt === 'number') return Math.max(0, Math.min(2, Q.fxArt));
  return Q.glow ? 2 : 1;
}
/* v401：土符扔出的“一坨屎💩”弹体识别（主机带 poop/isRune；客机影子弹道按与土符一致的颜色+半径兜底） */
function isPoopProj(p) {
  return !!(p && (p.poop || p.isRune || (p.r === 24 && p.color === '#c9a06a')));
}
/* useRune() 末尾调用（主机/客机重放都走这里）：只记视觉计时，不改任何数值/网络 */
function runeUseFx(h, type) {
  if (!h || !type) return;
  var now = (typeof G !== 'undefined' && G && typeof G.t === 'number') ? G.t : 0;
  h._runeFxAt = now;
  h._runeFxType = type;
  var b = h.buffs || {};
  if (type === '金' && b.immT > 0) h._runeImmUntil = now + b.immT;
  else if (type === '木' && b.woodT > 0) h._runeWoodUntil = now + b.woodT;
  else if (type === '火' && b.atkT > 0) h._runeAtkUntil = now + b.atkT;
}
/* 使用瞬间的元素华光：光晕 + 竖向光柱 + 莲瓣底环 + 扩散华环（0.72s 淡出） */
function paintRunePickBurst(X, h, sc, t, type, age) {
  var sty = RUNE_FX_STYLE[type]; if (!sty) return;
  var u = clamp(age / 0.72, 0, 1), fade = 1 - u, k = sc / 1.62;
  if (fade <= 0.01) return;
  var detail = runeFxDetail();
  var cx = h.x, ly = h.y + 5 * k;
  X.save();
  var gs = (62 + 38 * u) * k;
  X.globalAlpha = 0.56 * fade;
  X.drawImage(fxGlowSprite(sty.a), cx - gs / 2, ly - 12 * k - gs / 2, gs, gs);
  /* 莲瓣底环：先铺半透明花瓣，再描亮边 */
  var rr = (20 + 20 * u) * k;
  var PN = detail >= 2 ? 8 : (detail === 1 ? 6 : 4);
  X.globalAlpha = 0.34 * fade;
  X.fillStyle = sty.a;
  for (var j = 0; j < PN; j++) {
    var an2 = j * 6.2832 / PN + 0.3 + u * 0.35;
    X.beginPath();
    X.ellipse(cx + Math.cos(an2) * rr * 0.64, ly + Math.sin(an2) * rr * 0.25,
              (11.5 + 5.5 * u) * k, (3.9 + 1.7 * u) * k, an2, 0, 6.2832); X.fill();
  }
  /* 竖向元素光柱（叠加发光；复刻原版符台泛光） */
  X.globalCompositeOperation = 'lighter';
  var bw = (15 * (1 - 0.5 * u)) * k;
  X.globalAlpha = 0.22 * fade;
  X.fillStyle = sty.a;
  X.fillRect(cx - bw * 0.85, ly - 72 * k, bw * 1.7, 72 * k);
  X.globalAlpha = 0.44 * fade;
  X.fillStyle = sty.a;
  X.fillRect(cx - bw / 2, ly - 88 * k, bw, 88 * k);
  X.globalAlpha = 0.68 * fade;
  X.fillStyle = sty.b;
  X.fillRect(cx - bw * 0.18, ly - 94 * k, bw * 0.36, 94 * k);
  /* 莲瓣亮边与扩散华环 */
  X.globalAlpha = 0.80 * fade;
  X.strokeStyle = sty.a; X.lineWidth = 2.1 * k;
  for (var i = 0; i < PN; i++) {
    var an = i * 6.2832 / PN + 0.3 + u * 0.35;
    X.beginPath();
    X.ellipse(cx + Math.cos(an) * rr * 0.64, ly + Math.sin(an) * rr * 0.25,
              (11.5 + 5.5 * u) * k, (3.9 + 1.7 * u) * k, an, 0, 6.2832); X.stroke();
  }
  X.globalAlpha = 0.82 * fade;
  X.strokeStyle = sty.b; X.lineWidth = 2.1 * k;
  X.beginPath(); X.ellipse(cx, ly, (16 + 30 * u) * k, (5.8 + 10.5 * u) * k, 0, 0, 6.2832); X.stroke();
  X.restore();
}
/* 木符有效期间：绿色竖光柱 + 莲瓣底环 + 本体绿光（按原版绿色符柱/莲瓣） */
function paintRuneWoodActive(X, h, k, t, detail) {
  var pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + (h.seat || 0));
  var cx = h.x, ly = h.y + 4 * k;
  X.save();
  X.globalAlpha = 0.20 + 0.05 * pulse;
  var gs = (54 + 5 * pulse) * k;
  X.drawImage(fxGlowSprite('#7ce07c'), cx - gs / 2, h.y - 10 * k - gs / 2, gs, gs);
  X.globalCompositeOperation = 'lighter';
  var pw = (1 + 0.08 * Math.sin(t * 7)) * k;
  X.fillStyle = '#7ce07c';
  X.globalAlpha = 0.22 + 0.05 * pulse;
  X.fillRect(cx - 7 * k * pw, ly - 24 * k, 14 * k * pw, 24 * k);
  X.globalAlpha = 0.16 + 0.04 * pulse;
  X.fillRect(cx - 5.2 * k * pw, ly - 74 * k, 10.4 * k * pw, 50 * k);
  X.fillStyle = '#dcffd2';
  X.globalAlpha = 0.46 + 0.08 * pulse;
  X.fillRect(cx - 1.5 * k * pw, ly - 80 * k, 3 * k * pw, 80 * k);
  X.globalAlpha = 0.32;
  X.fillRect(cx - 1.0 * k * pw, ly - 88 * k, 2 * k * pw, 26 * k);
  /* 莲瓣底环（缓慢旋转，高档 8 瓣 / 中 6 / 低 4） */
  var PN = detail >= 2 ? 8 : (detail === 1 ? 6 : 4);
  var rot = t * 0.9 + (h.seat || 0);
  X.fillStyle = '#7ce07c';
  X.globalAlpha = 0.40 + 0.10 * pulse;
  for (var j = 0; j < PN; j++) {
    var an2 = j * 6.2832 / PN + rot;
    X.beginPath();
    X.ellipse(cx + Math.cos(an2) * 19 * k, ly + Math.sin(an2) * 6.2 * k, 11.5 * k, 4.0 * k, an2, 0, 6.2832); X.fill();
  }
  X.globalAlpha = 0.82;
  X.strokeStyle = '#dcffd2'; X.lineWidth = 1.7 * k;
  for (var i = 0; i < PN; i++) {
    var an = i * 6.2832 / PN + rot;
    X.beginPath();
    X.ellipse(cx + Math.cos(an) * 19 * k, ly + Math.sin(an) * 6.2 * k, 11.5 * k, 4.0 * k, an, 0, 6.2832); X.stroke();
  }
  X.globalAlpha = 0.55 + 0.12 * pulse;
  X.strokeStyle = '#b9f5a8'; X.lineWidth = 1.5 * k;
  X.beginPath(); X.ellipse(cx, ly, 20.5 * k, 6.6 * k, 0, 0, 6.2832); X.stroke();
  X.restore();
}
/* 木符有效期间前景：绕身缓缓上升的绿色木叶（低档 2 / 中 3 / 高 4） */
function paintRuneWoodFront(X, h, k, t, detail) {
  var PN = detail >= 2 ? 4 : (detail === 1 ? 3 : 2);
  var ph0 = (h.seat || 0);
  X.save();
  for (var i = 0; i < PN; i++) {
    var prog = (t * 0.52 + i * 0.27 + ph0 * 0.13) % 1;
    var a = t * 1.8 + i * 1.7 + ph0;
    var px = h.x + Math.sin(a) * (15 + 6 * prog) * k;
    var py = h.y - 2 * k - prog * 36 * k;
    X.globalAlpha = (1 - prog) * 0.80;
    X.fillStyle = (i & 1) ? '#b9f5a8' : '#7ce07c';
    X.beginPath(); X.ellipse(px, py, 3.3 * k, 1.6 * k, a * 0.8, 0, 6.2832); X.fill();
  }
  X.restore();
}
/* 金符有效期间：身周金色弧月环绕 + 近身金菱 + 脚底金环（对照原版 0~4.5s / 11~13s 金弧） */
function paintRuneGoldActive(X, h, k, t, detail) {
  var cx = h.x, cy = h.y - 10 * k;
  var seat = (h.seat || 0);
  var pulse = 0.5 + 0.5 * Math.sin(t * 4.5 + seat);
  X.save();
  X.lineCap = 'round'; X.lineJoin = 'round';
  var N = detail >= 2 ? 3 : (detail === 1 ? 2 : 1);
  for (var i = 0; i < N; i++) {
    var baseA = t * 4.4 + i * 2.094 + seat;
    var rad = (19 + (i % 2) * 4.5) * k;
    var span = (detail >= 1 ? 0.95 : 0.78) + 0.12 * Math.sin(t * 5 + i * 1.3);
    if (detail >= 1) {
      X.globalAlpha = 0.28;
      X.strokeStyle = '#ffd479'; X.lineWidth = 4.0 * k;
      X.beginPath(); X.arc(cx, cy, rad, baseA, baseA + span); X.stroke();
    }
    X.globalAlpha = 0.95;
    X.strokeStyle = '#ffd479'; X.lineWidth = 2.2 * k;
    X.beginPath(); X.arc(cx, cy, rad, baseA, baseA + span); X.stroke();
    if (detail >= 2) {
      X.globalAlpha = 0.88;
      X.strokeStyle = '#fff4c2'; X.lineWidth = 0.9 * k;
      X.beginPath(); X.arc(cx, cy, rad, baseA + 0.07, baseA + span - 0.07); X.stroke();
    }
  }
  var PN = detail >= 2 ? 4 : (detail === 1 ? 3 : 2);
  for (var j = 0; j < PN; j++) {
    var a = t * 5.6 + j * 1.571 + seat;
    var px = cx + Math.cos(a) * 22 * k;
    var py = cy + Math.sin(a * 1.27) * 14 * k;
    var sz = (2.1 + 0.35 * Math.sin(t * 7 + j)) * k;
    X.globalAlpha = 0.62 + 0.30 * Math.sin(t * 6 + j * 2.1);
    X.fillStyle = (j & 1) ? '#fff4c2' : '#ffd479';
    X.beginPath(); X.moveTo(px, py - sz); X.lineTo(px + sz * 0.72, py); X.lineTo(px, py + sz); X.lineTo(px - sz * 0.72, py); X.closePath(); X.fill();
  }
  X.globalAlpha = 0.42 + 0.14 * pulse;
  X.strokeStyle = '#ffd479'; X.lineWidth = 1.5 * k;
  X.beginPath(); X.ellipse(h.x, h.y + 4 * k, 19 * k, 6.2 * k, 0, 0, 6.2832); X.stroke();
  X.restore();
}
/* 火符有效期间：角色手持红色发光小球，贴近身体（不再拉长红飘带） */
function paintRuneFireOrb(X, h, k, t, detail) {
  var seat = (h.seat || 0);
  var bob = Math.sin(t * 4.6 + seat) * 1.1 * k;
  var ox = h.x + h.face * 8.6 * k, oy = h.y - 11 * k + bob;
  var pulse = 0.5 + 0.5 * Math.sin(t * 5.2 + seat);
  X.save();
  /* 角色周身淡红火光 */
  X.globalAlpha = 0.16 + 0.05 * pulse;
  var gs = (46 + 4 * pulse) * k;
  X.drawImage(fxGlowSprite('#ff3b2a'), h.x - gs / 2, h.y - 10 * k - gs / 2, gs, gs);
  /* 小红球光晕 */
  var osz = (22 + 3 * pulse) * k;
  X.globalAlpha = 0.56 + 0.10 * pulse;
  X.drawImage(fxGlowSprite('#ff3b2a'), ox - osz / 2, oy - osz / 2, osz, osz);
  /* 红球本体：红底 + 橙芯 + 白亮高光 */
  var r = (3.15 + 0.22 * Math.sin(t * 7 + seat)) * k;
  X.globalAlpha = 0.97; X.fillStyle = '#ff3b2a';
  X.beginPath(); X.arc(ox, oy, r, 0, 6.2832); X.fill();
  X.globalAlpha = 0.96; X.fillStyle = '#ff8a45';
  X.beginPath(); X.arc(ox - r * 0.16, oy - r * 0.16, r * 0.62, 0, 6.2832); X.fill();
  X.globalAlpha = 0.96; X.fillStyle = '#ffe6c8';
  X.beginPath(); X.arc(ox - r * 0.34, oy - r * 0.36, r * 0.27, 0, 6.2832); X.fill();
  /* 球顶小火舌（贴近球体的小火苗） */
  if (detail >= 1) {
    var sway = Math.sin(t * 9 + seat) * 1.0 * k;
    X.globalAlpha = 0.86; X.fillStyle = '#ff6a35';
    X.beginPath();
    X.moveTo(ox + sway, oy - r * 2.15);
    X.quadraticCurveTo(ox + r * 1.1, oy - r * 0.7, ox, oy - r * 0.9);
    X.quadraticCurveTo(ox - r * 1.1, oy - r * 0.7, ox + sway, oy - r * 2.15); X.fill();
    X.globalAlpha = 0.80; X.fillStyle = '#ffd27a';
    X.beginPath();
    X.moveTo(ox + sway * 0.6, oy - r * 1.55);
    X.quadraticCurveTo(ox + r * 0.48, oy - r * 0.65, ox, oy - r * 0.8);
    X.quadraticCurveTo(ox - r * 0.48, oy - r * 0.65, ox + sway * 0.6, oy - r * 1.55); X.fill();
  }
  /* 紧贴红球的火星（低档 1 / 中 2 / 高 3，不形成长拖尾） */
  var PN = detail >= 2 ? 3 : (detail === 1 ? 2 : 1);
  for (var i = 0; i < PN; i++) {
    var a = t * 5.4 + i * 2.094 + seat;
    var px = ox + Math.cos(a) * 7.2 * k;
    var py = oy + Math.sin(a) * 5.2 * k;
    X.globalAlpha = 0.55 + 0.38 * Math.sin(t * 7 + i * 1.9);
    X.fillStyle = '#ffb27a';
    X.beginPath(); X.arc(px, py, 1.15 * k, 0, 6.2832); X.fill();
  }
  X.restore();
}
function paintRuneAuraBack(X, h, sc, t) {
  if (!h) return;
  if (h._runeFxAt !== undefined) {
    var age = t - h._runeFxAt;
    if (age >= 0 && age < 0.72 && h._runeFxType) paintRunePickBurst(X, h, sc, t, h._runeFxType, age);
  }
  if (G.inView && !G.inView(h.x, h.y)) return;
  var k = sc / 1.62, detail = runeFxDetail();
  if (h._runeWoodUntil > t) paintRuneWoodActive(X, h, k, t, detail);
  if (h._runeImmUntil > t) {
    /* 金符脚底细环垫底（弧月在 front 绘制以免被本体遮住） */
    var pulse = 0.5 + 0.5 * Math.sin(t * 4.5 + (h.seat || 0));
    X.save();
    X.globalAlpha = 0.32 + 0.12 * pulse;
    X.strokeStyle = '#ffd479'; X.lineWidth = 1.6 * k;
    X.beginPath(); X.ellipse(h.x, h.y + 4 * k, 19 * k, 6.2 * k, 0, 0, 6.2832); X.stroke();
    X.restore();
  }
}
function paintRuneAuraFront(X, h, sc, t) {
  if (!h) return;
  if (G.inView && !G.inView(h.x, h.y)) return;
  var k = sc / 1.62, detail = runeFxDetail();
  if (h._runeWoodUntil > t) paintRuneWoodFront(X, h, k, t, detail);
  if (h._runeImmUntil > t) paintRuneGoldActive(X, h, k, t, detail);
  if (h._runeAtkUntil > t) paintRuneFireOrb(X, h, k, t, detail);
}
/* 施法前摇表现：地面法阵 + 白色进度弧 + 上升气流 */
function paintCast(X, h, t) {
  const i = h.castIdx >= 0 ? h.castIdx : 0;
  const s = (h.def.skills || [])[i] || {};
  const col = s.color || h.color;
  const p = 1 - clamp(h.castT / (h.castMax || 0.3), 0, 1);
  const R = 26 + 7 * Math.sin(t * 10);
  X.save();
  X.globalAlpha = 0.5 + 0.4 * p;
  X.strokeStyle = col; X.lineWidth = 2;
  X.beginPath(); X.ellipse(h.x, h.y + 12, R, R * 0.42, 0, 0, 6.283); X.stroke();
  X.setLineDash([6, 7]); X.lineDashOffset = -t * 46;
  X.beginPath(); X.ellipse(h.x, h.y + 12, R * 0.68, R * 0.28, 0, 0, 6.283); X.stroke();
  X.setLineDash([]);
  X.globalAlpha = 0.95;
  X.strokeStyle = '#ffffff'; X.lineWidth = 3; X.lineCap = 'round';
  X.beginPath(); X.arc(h.x, h.y - 8, 29, -1.5708, -1.5708 + 6.283 * p); X.stroke();
  X.globalAlpha = 0.75; X.strokeStyle = col; X.lineWidth = 1.6;
  for (let k = 0; k < 3; k++) {
    const px = h.x + Math.cos(t * 5 + k * 2.1) * (13 + k * 6);
    const py = h.y + 12 - ((t * 62 + k * 17) % 42);
    X.beginPath(); X.moveTo(px, py); X.lineTo(px, py - 8); X.stroke();
  }
  X.restore();
}
var SKYGRAD = null, SKYGRAD_H = 0, CLOUDCV = null;
var DECOR_PATHS = null, DECOR_SRC = null;
/* 地表碎屑按颜色合并成 Path2D（世界坐标，画一次就够，镜头平移靠裁剪） */
function decorPaths() {
  if (DECOR_PATHS && DECOR_SRC === G.decor) return DECOR_PATHS;
  const grp = {}, order = [];
  const add = function (col, x, y, w, h) {
    let p = grp[col];
    if (!p) { p = grp[col] = new Path2D(); order.push(col); }
    if (w <= 0 || h <= 0) return;
    p.rect(x, y, w, h);
  };
  (G.decor || []).forEach(function (d) {
    const s = d.s;
    if (d.k === 0) {
      add('#2f5334', d.x, d.y, 8 * s, 3 * s);
      add('#2f5334', d.x + 3 * s, d.y - 3 * s, 3 * s, 3 * s);
      add('#2f5334', d.x - 3 * s, d.y - 2 * s, 3 * s, 2 * s);
    } else if (d.k === 1) {
      add('#4a5a52', d.x, d.y, 10 * s, 7 * s);
      add('#5d6f66', d.x, d.y, 10 * s, 3 * s);
    } else if (d.k === 2) {
      add('#3a6b46', d.x, d.y, 1.5, 5 * s);
      add(d.s > 1.1 ? '#ffd479' : '#ff9ec4', d.x - 1.5, d.y - 2, 4.5, 4);
    } else {
      add('#39603f', d.x, d.y - 14 * s, 3 * s, 16 * s);
      add('#4f8a4a', d.x - 4 * s, d.y - 12 * s, 5 * s, 3 * s);
      add('#4f8a4a', d.x + 3 * s, d.y - 15 * s, 5 * s, 3 * s);
    }
  });
  DECOR_PATHS = order.map(function (col) { return { col: col, path: grp[col] }; });
  DECOR_SRC = G.decor;
  return DECOR_PATHS;
}

var EW_READY = 0, EW_GV = null, EW_GH = null, EW_G = {};
var MINI_CV = null, MINI_CV_MS = 0, MINI_CV_MW = 0;
function skyGrad() {
  if (SKYGRAD && SKYGRAD_H === VH) return SKYGRAD;
  const g = X.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, '#93bccc');
  g.addColorStop(0.42, '#b3d5e2');
  g.addColorStop(0.78, '#d5ebf1');
  g.addColorStop(1, '#e8f6f9');
  SKYGRAD = g; SKYGRAD_H = VH;
  return g;
}
function cloudSprite() {
  if (CLOUDCV) return CLOUDCV;
  const S = 128, cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(232,238,255,0.42)');
  rg.addColorStop(0.7, 'rgba(206,216,248,0.26)');
  rg.addColorStop(1, 'rgba(186,196,240,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  CLOUDCV = cv;
  return cv;
}
/* 小青的剑：剑尖朝上（-y），长 L、宽 0.17L；刀阵里的剑和头顶悬剑都用这一套画法 */
function paintQingSword(c, L, col) {
  const W = L * 0.17;
  const g = c.createLinearGradient(0, -L * 0.55, 0, L * 0.45);
  g.addColorStop(0, '#f6ffff'); g.addColorStop(0.45, col); g.addColorStop(1, '#123a30');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, -L * 0.55);                        // 剑尖
  c.lineTo(W * 0.55, -L * 0.12);
  c.lineTo(W * 0.44, L * 0.30);
  c.lineTo(-W * 0.44, L * 0.30);
  c.lineTo(-W * 0.55, -L * 0.12);
  c.closePath(); c.fill();
  c.fillStyle = '#eafff6';
  c.fillRect(-W * 1.3, L * 0.27, W * 2.6, L * 0.06);   // 护手
  c.fillStyle = '#0d2a22';
  c.fillRect(-W * 0.3, L * 0.33, W * 0.6, L * 0.16);   // 剑柄
}
/* v372：小青的剑（刀阵里的剑 + 头顶悬剑）预烘焙成 3x 精灵：原来每把剑每帧 createLinearGradient + 5 条矢量命令，
   刀阵一次 6 把 = 6 个渐变 + 30+ 次调用；现在每把 1 次 drawImage。L 取整、颜色分组缓存。 */
var QSWORD_SPR = {}, QSWORD_N = 0;
function qingSwordSprite(L, col) {
  var key = Math.round(L) + '|' + col;
  var sp = QSWORD_SPR[key];
  if (sp) return sp;
  var W = L * 0.17, pad = 5;
  var bw = Math.max(W * 2.6, L * 0.2) + pad * 2;
  var bh = L * 1.05 + pad * 2;
  var SS = 3;
  var cv = document.createElement('canvas');
  cv.width = Math.ceil(bw * SS); cv.height = Math.ceil(bh * SS);
  var g = cv.getContext('2d');
  g.scale(SS, SS);
  g.translate(bw / 2, bh / 2 + L * 0.005);
  paintQingSword(g, L, col);
  sp = QSWORD_SPR[key] = { cv: cv, w: bw, h: bh };
  if (++QSWORD_N > 60) { QSWORD_SPR = {}; QSWORD_N = 1; QSWORD_SPR[key] = sp; }
  return sp;
}
function drawQingSword(c, L, col) {
  var sp = qingSwordSprite(L, col);
  c.drawImage(sp.cv, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
}
/* v383：哮天犬静态部件预烘成 2x 精灵（影子/尾巴/身体+头/耳眼项圈），每帧只保留
   走步腿、张口口鼻与舌牙的矢量绘制；原版每帧 8 个路径+1 次描边在 WebView 上偏贵
   （build 382 真机「哮天犬阵亡」桶 0.42ms）。外形、层级顺序、动画参数均不变，
   预烘在 prewarmBattleArt 里完成，战斗内不新建 canvas。 */
let __DOG_SPR = null;
function dogSprites() {
  if (__DOG_SPR) return __DOG_SPR;
  const SS = 2;
  function bake(x0, y0, w, h, paint) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * SS); cv.height = Math.ceil(h * SS);
    const g = cv.getContext('2d');
    g.scale(SS, SS); g.translate(-x0, -y0);
    paint(g);
    return { cv: cv, x: x0, y: y0, w: w, h: h };
  }
  const shadow = bake(-17, 4, 34, 14, g => {
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(0, 11, 15, 5, 0, 0, 6.283); g.fill();
  });
  const tail = bake(-15, -11, 17, 15, g => {
    g.fillStyle = '#cfc6b4';
    g.beginPath(); g.moveTo(0, 2); g.quadraticCurveTo(-10, 0, -13, -9);
    g.quadraticCurveTo(-7, -2, 0, -3); g.closePath(); g.fill();
  });
  const base = bake(-17, -29, 40, 32, g => {
    g.fillStyle = '#eae3d4';
    g.beginPath(); g.ellipse(-2, -7, 13, 8, 0, 0, 6.283); g.fill();
    g.fillStyle = '#f2ecdf';
    g.beginPath(); g.ellipse(12, -13, 8.5, 7.5, 0, 0, 6.283); g.fill();
    g.fillStyle = '#bdb09a';
    g.beginPath(); g.moveTo(8.5, -19); g.lineTo(6, -26); g.lineTo(13, -21.5); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(15, -19); g.lineTo(17.5, -26.5); g.lineTo(20, -18.5); g.closePath(); g.fill();
    g.fillStyle = '#2b2230'; g.fillRect(13.5, -16, 3, 3);
    g.fillStyle = '#fff'; g.fillRect(13.5, -16, 1.2, 1.2);
    g.strokeStyle = '#d94b4b'; g.lineWidth = 2.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(6.5, -11.5); g.lineTo(10, -5.5); g.stroke();
  });
  __DOG_SPR = { shadow: shadow, tail: tail, base: base };
  try { if (typeof MSLOG !== 'undefined' && MSLOG.pfBake) MSLOG.pfBake(); } catch (e0) {}
  return __DOG_SPR;
}
/* ---------- 哮天犬：像素小狗（跟随、咬人抬头、尾巴摇摆） ---------- */
function paintDog(h) {
  const d = h.dog; if (!d) return;
  const t = G.t, f = d.face || 1;
  const bite = d.bite > 0 ? Math.sin((1 - d.bite / 0.22) * Math.PI) : 0;   // 0→1→0 的扑咬
  const lunge = bite * 9 * f;
  const mv = d.moving || 0;
  const bob = Math.sin(t * 5.5 + (h.seat || 0) * 1.7) * (0.25 + mv * 0.9);   // 只有走动时才明显起伏
  const sp = dogSprites();
  X.save();
  X.drawImage(sp.shadow.cv, d.x + sp.shadow.x, d.y + sp.shadow.y, sp.shadow.w, sp.shadow.h);
  X.translate(d.x + lunge, d.y + bob); X.scale(f, 1);
  /* 尾巴 */
  const wag = Math.sin(t * 6 + (h.seat || 0)) * 0.3;
  X.save(); X.translate(-13, -7); X.rotate(wag - 0.7);
  X.drawImage(sp.tail.cv, sp.tail.x, sp.tail.y, sp.tail.w, sp.tail.h);
  X.restore();
  /* 身体 + 头（静态烘焙） */
  X.drawImage(sp.base.cv, sp.base.x, sp.base.y, sp.base.w, sp.base.h);
  /* 四条腿（跑动时小碎步） */
  const g1 = Math.sin(d.phase || 0) * 2 * mv, g2 = -g1;
  X.fillStyle = '#cfc6b4';
  X.fillRect(-12, -1, 4, 8 + g1); X.fillRect(-4, 0, 4, 8 + g2);
  X.fillRect(3, -1, 4, 8 + g2); X.fillRect(9, 0, 4, 8 + g1);
  /* 口鼻（咬人时张开） */
  X.fillStyle = '#f2ecdf';
  X.beginPath(); X.moveTo(12, -11); X.lineTo(23, -9 + bite * 4); X.lineTo(22, -4 + bite * 7); X.lineTo(11, -6); X.closePath(); X.fill();
  X.fillStyle = '#2b2230';
  X.beginPath(); X.arc(22.5, -7.5 + bite * 4, 1.9, 0, 6.283); X.fill();
  /* 张口的牙 + 舌 */
  if (bite > 0.05) {
    X.fillStyle = '#c4566a';
    X.beginPath(); X.moveTo(14, -6); X.lineTo(21, -5 + bite * 6); X.lineTo(16, -2 + bite * 4); X.closePath(); X.fill();
    X.fillStyle = '#fffdf5';
    X.beginPath(); X.moveTo(14, -9); X.lineTo(20, -8.5); X.lineTo(17, -4.5); X.closePath(); X.fill();
  }
  X.restore();
}
/* v359：伤害飘字描边替代——原 v358 每帧每字 strokeText（实测 +0.12ms 左右）；现在改成
   「深色偏移一遍 + 本色一遍」两遍 fillText：全程不建 canvas、不用 strokeText。
   （v359 也试过按字符串预烘离屏 canvas：数字每次被合并改写、字符串几乎不重复，缓存命中≈0，
     且每条新数字都要在 render 里建 2 张 canvas —— 挂起绘制被强制冲刷，混战 p95 出现 4~7ms 尖峰，故弃用。） */
var NAME_W_CACHE = {};
/* v368：文字精灵缓存 —— 把「描边+填充」的两遍文字预渲染成小画布，每帧只 drawImage。
   原来英雄名/据点名/FPS 每帧各一次 strokeText+fillText，文字描边是 Skia 光栅里最贵的操作之一。 */
let __TXT_SPR = {}, __TXT_N = 0, __TXT_KEYS = [];
let __MEAS_CTX = null;
function txtSprite(text, font, fill, stroke, lw) {
  const key = font + '|' + text + '|' + fill + '|' + (stroke || '') + '|' + (lw || 0);
  let sp = __TXT_SPR[key];
  if (sp) return sp;
  try {
    if (!__MEAS_CTX) __MEAS_CTX = document.createElement('canvas').getContext('2d');
    const m = __MEAS_CTX;
    if (m.__f !== font) { m.font = font; m.__f = font; }
    const tw = Math.ceil(m.measureText(text).width);
    const fm = /(\d+(?:\.\d+)?)px/.exec(font);
    const fs = fm ? parseFloat(fm[1]) : 10;
    const pad = Math.ceil((lw || 0) / 2) + 2;
    const SS = 2;
    const W = tw + pad * 2, H = Math.ceil(fs * 1.5) + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W * SS); cv.height = Math.ceil(H * SS);
    const g = cv.getContext('2d');
    g.scale(SS, SS);
    g.font = font; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    const by = pad + Math.ceil(fs * 1.08);
    if (stroke && lw > 0) { g.lineWidth = lw; g.strokeStyle = stroke; g.strokeText(text, pad, by); }
    g.fillStyle = fill; g.fillText(text, pad, by);
    sp = { cv: cv, w: W, h: H, pad: pad, tw: tw, by: by };
    /* v381：缓存满时不再整池清空（会把英雄名/据点名等固定精灵一起打掉，下一帧集中重建）；
       只按插入顺序淘汰最老的 120 条，保留常用名牌常驻。 */
    if (__TXT_N >= 600) {
      for (let i = 0; i < 120 && __TXT_KEYS.length; i++) {
        const oldK = __TXT_KEYS.shift();
        if (__TXT_SPR[oldK] !== undefined) { delete __TXT_SPR[oldK]; __TXT_N--; }
      }
    }
    __TXT_SPR[key] = sp; __TXT_KEYS.push(key); __TXT_N++;
  } catch (e) { sp = null; }
  return sp;
}
/* v377：英雄头顶「名字 + 桃图标 + 符文徽章」预烘成固定名牌精灵（不含桃子数字）。
   原来每英雄每帧 4 次 drawImage + 2 次 measureText + 字符串拼接；
   数字单独走已有短缓存 txtSprite（0~99 稳定复用），名牌按 (名字,数字位数,符文,是否玩家,描边) 缓存，
   每位数字等宽，桃子数字位数变化才会重建，一局内每英雄最多 2~3 张，不会出现频繁重建/清空抖动。 */
let __HEAD_LABEL = {}, __HEAD_LABEL_N = 0, __CHW = 0;
/* P0：头顶名字牌底条（assets/ui/nameplate.png，256×40 透明玻璃金边，9 切片拉伸；仅缓存精灵生成时 drawImage 3 次） */
function drawNamePlate9(g, im, x, y, w, h) {
  if (!im || !im.naturalWidth || w <= 0 || h <= 0) return;
  const sw = im.naturalWidth, sh = im.naturalHeight;
  const capS = Math.min(44, Math.floor(sw / 3));
  const s = h / sh, capW = capS * s;
  if (w >= capW * 2 + 1) {
    g.drawImage(im, 0, 0, capS, sh, x, y, capW, h);
    g.drawImage(im, capS, 0, sw - capS * 2, sh, x + capW, y, w - capW * 2, h);
    g.drawImage(im, sw - capS, 0, capS, sh, x + w - capW, y, capW, h);
  } else {
    g.drawImage(im, 0, 0, sw, sh, x, y, w, h);
  }
}
function headLabelSprite(nm, digits, rune, isPlayer, stroke, enemy) {
  /* v417（Round40）：默认轻量半透明名牌；?ui=0 走下面 416 原逻辑（逐像素不变） */
  if (typeof uiSkinOn === 'function' && uiSkinOn()) return headLabelSprite417(nm, digits, rune, isPlayer, stroke, enemy);
  const _ff = (typeof qualityFontKey === 'function') ? qualityFontKey() : ((typeof QUALITY !== 'undefined' && QUALITY.param && QUALITY.param.font === 0) ? 0 : 1);
  /* v412：RS>1 调试时名牌离屏精灵按 2× 备份，避免被 _rs 放大变虚；RS=1 默认路径与 411 完全一致（_hss=1） */
  const _hss = (typeof RS === 'number' && RS > 1) ? 2 : 1;
  const key = nm + '|' + digits + '|' + (rune || '') + '|' + (isPlayer ? 1 : 0) + '|' + (stroke ? 1 : 0) + '|f' + _ff + (_hss > 1 ? '|s' + _hss : '');
  let sp = __HEAD_LABEL[key];
  if (sp) return sp;
  try {
    /* 验收反馈④：名字牌改为单行——桃图标+桃数+名字+符文徽章全部排在同一行，不再向下悬挂压住血条。 */
    const nameFont = cnCanvasFont(13, 'bold');
    const numFont = cnNumCanvasFont(13, 'bold');
    if (!__CHW) { const m0 = document.createElement('canvas').getContext('2d'); m0.font = numFont; __CHW = m0.measureText('0').width || 8; }
    const nameSp = txtSprite(nm, nameFont, isPlayer ? '#fff3d6' : '#ffffff', stroke ? 'rgba(0,0,0,.8)' : '', stroke ? 2.5 : 0);
    if (!nameSp) return null;
    const nmW = nameSp.tw;
    const numW = __CHW * digits;
    const peachS = 12, runeS = 15;
    const gapA = 2, gapB = 4, gapR = 4;
    const contentW = peachS + gapA + numW + gapB + nmW + (rune ? gapR + runeS : 0);
    const left = -contentW / 2;
    const peachX = left, peachY = -12;
    const numX = peachX + peachS + gapA;
    const nameX = numX + numW + gapB;
    const runeX = nameX + nmW + gapR;
    const plateX0 = left - 6, plateX1 = left + contentW + 6;
    const plateY0 = -19, plateY1 = 5;
    const minX = plateX0, maxX = plateX1;
    const minY = plateY0, maxY = plateY1;
    const ox = -minX, oy = -minY;
    const W = Math.ceil(maxX - minX), H = Math.ceil(maxY - minY);
    const cv = document.createElement('canvas'); cv.width = Math.ceil(W * _hss); cv.height = Math.ceil(H * _hss);
    const g = cv.getContext('2d'); if (_hss > 1) g.scale(_hss, _hss);
    try {
      const plate = (typeof UI_ART !== 'undefined') ? UI_ART['assets/ui/nameplate.png'] : null;
      if (plate && plate.naturalWidth) drawNamePlate9(g, plate, ox + plateX0, oy + plateY0, plateX1 - plateX0, plateY1 - plateY0);
    } catch (e0) {}
    g.drawImage(nameSp.cv, ox + nameX - nameSp.pad, oy - nameSp.by, nameSp.w, nameSp.h);
    g.drawImage(peachSprite(peachS / PEACH_N, false), ox + peachX, oy + peachY, peachS, peachS);
    if (rune) {
      const rsp = runeBadgeSprite(rune, runeS);
      g.drawImage(rsp.cv, ox + runeX + runeS / 2 - rsp.S / 2, oy + (plateY0 + plateY1) / 2 - rsp.S / 2, rsp.S, rsp.S);
    }
    sp = { cv: cv, ox: ox, oy: oy, W: W, H: H, numX: numX, crownX: plateX1 + 5 };
    if (++__HEAD_LABEL_N > 300) { __HEAD_LABEL = {}; __HEAD_LABEL_N = 1; }
    __HEAD_LABEL[key] = sp;
  } catch (e) { return null; }
  return sp;
}
/* v417（Round40）：轻量名牌精灵——半透明深色圆角底（alpha 0.58）+ 1px 细边（己方淡青白 / 敌方淡红），
   字号 13→12（−8%）、整牌 24→21 高（−12.5%）、桃图标/符文/间距同步微缩；内容（桃图标+桃数+名字+符文）完整保留。 */
let __HEAD_LABEL417 = {}, __HEAD_LABEL417_N = 0, __CHW417 = 0, __CHW417_F = '';
function headLabelSprite417(nm, digits, rune, isPlayer, stroke, enemy) {
  const _ff = (typeof qualityFontKey === 'function') ? qualityFontKey() : ((typeof QUALITY !== 'undefined' && QUALITY.param && QUALITY.param.font === 0) ? 0 : 1);
  const _hss = (typeof RS === 'number' && RS > 1) ? 2 : 1;
  const key = 'u417|' + nm + '|' + digits + '|' + (rune || '') + '|' + (isPlayer ? 1 : 0) + '|' + (enemy ? 1 : 0) + '|' + (stroke ? 1 : 0) + '|f' + _ff + (_hss > 1 ? '|s' + _hss : '');
  let sp = __HEAD_LABEL417[key];
  if (sp) return sp;
  try {
    const nameFont = cnCanvasFont(12, 'bold');
    const numFont = cnNumCanvasFont(12, 'bold');
    if (!__CHW417 || __CHW417_F !== numFont) {
      const m0 = document.createElement('canvas').getContext('2d');
      m0.font = numFont; __CHW417 = m0.measureText('0').width || 7.5; __CHW417_F = numFont;
    }
    const nameSp = txtSprite(nm, nameFont, isPlayer ? '#fff3d6' : '#ffffff', stroke ? 'rgba(0,0,0,.55)' : '', stroke ? 1.4 : 0);
    if (!nameSp) return null;
    const nmW = nameSp.tw;
    const numW = __CHW417 * digits;
    const peachS = 11, runeS = 14;
    const gapA = 1.5, gapB = 3, gapR = 3.5;
    const contentW = peachS + gapA + numW + gapB + nmW + (rune ? gapR + runeS : 0);
    const left = -contentW / 2;
    const peachX = left, peachY = -11;
    const numX = peachX + peachS + gapA;
    const nameX = numX + numW + gapB;
    const runeX = nameX + nmW + gapR;
    const plateX0 = left - 4.5, plateX1 = left + contentW + 4.5;
    const plateY0 = -16, plateY1 = 5;
    const ox = -plateX0, oy = -plateY0;
    const W = Math.ceil(plateX1 - plateX0), H = Math.ceil(plateY1 - plateY0);
    const cv = document.createElement('canvas'); cv.width = Math.ceil(W * _hss); cv.height = Math.ceil(H * _hss);
    const g = cv.getContext('2d'); if (_hss > 1) g.scale(_hss, _hss);
    const px = ox + plateX0, py = oy + plateY0, pw = plateX1 - plateX0, ph = plateY1 - plateY0;
    const bx = px + 0.5, by = py + 0.5, bw = pw - 1, bh = ph - 1, br = 5.5;
    g.beginPath();
    g.moveTo(bx + br, by); g.lineTo(bx + bw - br, by); g.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
    g.lineTo(bx + bw, by + bh - br); g.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
    g.lineTo(bx + br, by + bh); g.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
    g.lineTo(bx, by + br); g.quadraticCurveTo(bx, by, bx + br, by); g.closePath();
    g.fillStyle = 'rgba(20,16,30,0.58)'; g.fill();
    g.strokeStyle = enemy ? 'rgba(255,163,153,0.48)' : 'rgba(196,234,255,0.50)';
    g.lineWidth = 1; g.stroke();
    g.drawImage(nameSp.cv, ox + nameX - nameSp.pad, oy - nameSp.by, nameSp.w, nameSp.h);
    g.drawImage(peachSprite(peachS / PEACH_N, false), ox + peachX, oy + peachY, peachS, peachS);
    if (rune) {
      const rsp = runeBadgeSprite(rune, runeS);
      g.drawImage(rsp.cv, ox + runeX + runeS / 2 - rsp.S / 2, oy + (plateY0 + plateY1) / 2 - rsp.S / 2, rsp.S, rsp.S);
    }
    sp = { cv: cv, ox: ox, oy: oy, W: W, H: H, numX: numX, crownX: plateX1 + 5 };
    if (++__HEAD_LABEL417_N > 300) { __HEAD_LABEL417 = {}; __HEAD_LABEL417_N = 1; }
    __HEAD_LABEL417[key] = sp;
  } catch (e) { return null; }
  return sp;
}
/* v402：国风宋体（DT UI CN）canvas 字体串；低档 font=0 回退系统宋体/衬线，数字仍用 DT UI Num */
function cnCanvasFont(px, weight) {
  var fam = (typeof cnFontFamily === 'function') ? cnFontFamily() : '"DT UI CN","Noto Serif SC","Songti SC","STSong","SimSun",serif';
  return (weight || 'bold') + ' ' + px + 'px ' + fam;
}
function cnNumCanvasFont(px, weight) {
  /* 数字固定走 DejaVu Mono 子集（DT UI Num）；低档只把中文回退系统字体，数字仍用等宽数字字体 */
  var fb = '"Noto Serif SC","Songti SC","STSong","SimSun",serif';
  return (weight || 'bold') + ' ' + px + 'px "DT UI Num",' + fb;
}
function drawTxt(text, x, y, font, fill, stroke, lw, align) {
  const sp = txtSprite(text, font, fill, stroke, lw);
  if (!sp) {
    X.font = font; X.textAlign = align === 'left' ? 'left' : 'center'; X.textBaseline = 'alphabetic';
    if (stroke && lw > 0) { X.lineWidth = lw; X.strokeStyle = stroke; X.strokeText(text, x, y); }
    X.fillStyle = fill; X.fillText(text, x, y);
    return;
  }
  if (align === 'left') X.drawImage(sp.cv, x - sp.pad, y - sp.by, sp.w, sp.h);
  else X.drawImage(sp.cv, x - sp.tw / 2 - sp.pad, y - sp.by, sp.w, sp.h);
}

/* v382：伤害飘字回到整串精灵（真机 build381 实测逐字图元把「飘字」从 0.04 抬到 0.23ms），
   但改用独立 LRU 缓存：每串只烘 1 张「阴影+本色」合成精灵、只 drawImage 1 次；
   缓存上限 200 条、满时只淘汰最老 1 条，不整池清空，也不挤占 txtSprite 里的英雄名/据点名。 */
let __DMG_SPR = {}, __DMG_KEYS = [], __DMG_N = 0, __DMG_CHW = 0;
function dmgSprite(text, col) {
  const key = text + '|' + col;
  let sp = __DMG_SPR[key];
  if (sp) return sp;
  try {
    if (!__MEAS_CTX) __MEAS_CTX = document.createElement('canvas').getContext('2d');
    const m = __MEAS_CTX, font = cnNumCanvasFont(12, 'bold');
    if (m.__f !== font) { m.font = font; m.__f = font; }
    const tw = Math.ceil(m.measureText(text).width);
    const fs = 12, pad = 2, SS = 2, by = pad + Math.ceil(fs * 1.08);
    const W = tw + pad * 2, H = Math.ceil(fs * 1.5) + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W * SS); cv.height = Math.ceil(H * SS);
    const g = cv.getContext('2d'); g.scale(SS, SS);
    g.font = font; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(12,8,14,.80)'; g.fillText(text, pad + 1, by + 1);
    g.fillStyle = col || '#ffb3a7'; g.fillText(text, pad, by);
    sp = { cv: cv, w: W, h: H, tw: tw, pad: pad, by: by };
    if (__DMG_N >= 200) {
      const oldK = __DMG_KEYS.shift();
      if (oldK !== undefined && __DMG_SPR[oldK]) { delete __DMG_SPR[oldK]; __DMG_N--; }
    }
    __DMG_SPR[key] = sp; __DMG_KEYS.push(key); __DMG_N++;
  } catch (e) { sp = null; }
  return sp;
}
function drawDmgText(text, x, y, col) {
  if (!text) return;
  const sp = dmgSprite(text, col || '#ffb3a7');
  if (sp) {
    X.drawImage(sp.cv, x - sp.tw / 2 - sp.pad, y - sp.by, sp.w, sp.h);
    return;
  }
  X.save(); X.font = cnNumCanvasFont(12, 'bold'); X.textAlign = 'center'; X.textBaseline = 'alphabetic';
  X.fillStyle = 'rgba(12,8,14,.80)'; X.fillText(text, x + 1, y + 1);
  X.fillStyle = col || '#ffb3a7'; X.fillText(text, x, y);
  X.restore();
}

/* v372：五行符光盘原图 192px 缩到世界 60px（放大 1.5 后约 90 屏幕像素），原来每帧 5 次带
   imageSmoothingQuality='high' 的高质量重采样（Skia 里走慢路径）。改成首帧预缩到 128px 小图，每帧只做近似 1:1 的 drawImage。 */
var RUNE_DISC_CV = {};
function runeDiscSprite(type, ri) {
  var k = type;
  var cv = RUNE_DISC_CV[k];
  if (cv && cv.__ri === ri) return cv;
  try {
    cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    var g = cv.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(ri, 0, 0, 128, 128);
    cv.__ri = ri;
    RUNE_DISC_CV[k] = cv;
    return cv;
  } catch (e) { return null; }
}
/* v374：传送门（外环 + ⇢ 图标）与据点底座（色片+外发光+主环）预烘焙成精灵，每帧各 1 次 drawImage */
var PORTAL_SPR = {};
function portalSprite(r, bright, deco) {
  var key = Math.round(r) + '|' + (bright ? 1 : 0) + '|' + (deco ? 1 : 0);
  var sp = PORTAL_SPR[key];
  if (sp) return sp;
  var S = (Math.round(r) + 10) * 2, SS = 2;
  var cv = document.createElement('canvas'); cv.width = S * SS; cv.height = S * SS;
  var g = cv.getContext('2d'); g.scale(SS, SS);
  var cx = S / 2, cy = S / 2;
  g.strokeStyle = bright ? '#c9a6ffcc' : '#c9a6ff88'; g.lineWidth = 4;
  g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke();
  if (deco) {
    g.fillStyle = '#c9a6ff'; g.font = '10px monospace'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText('⇢', cx, cy + 3);
  }
  sp = PORTAL_SPR[key] = { cv: cv, S: S };
  return sp;
}
var PT_SPR = {}, PT_SPR_N = 0;
function pointSpr(owned, owner, r, glow) {
  var oc = owned ? TCOL[owner] : '#d9c9a2';
  var key = (owned ? 1 : 0) + '|' + owner + '|' + Math.round(r) + '|' + (glow ? 1 : 0);
  var s = PT_SPR[key]; if (s) return s;
  var pad = 18, S = Math.ceil((r + pad) * 2), SS = 3;
  var cv = document.createElement('canvas'); cv.width = S * SS; cv.height = S * SS;
  var g = cv.getContext('2d'); g.scale(SS, SS);
  var cx = S / 2, cy = S / 2;
  g.beginPath(); g.arc(cx, cy, r, 0, 6.283);
  g.fillStyle = owned ? TCOL[owner] + '24' : 'rgba(255,248,224,.10)'; g.fill();
  if (glow) { g.strokeStyle = oc + '33'; g.lineWidth = 14; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke(); }
  g.strokeStyle = oc; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke();
  s = PT_SPR[key] = { cv: cv, S: S };
  if (++PT_SPR_N > 24) { PT_SPR = {}; PT_SPR_N = 1; PT_SPR[key] = s; }
  return s;
}
/* v375：脚环 / 小青刀意光晕 / 出手光团 / 三昧真火火球 预烘焙精灵
   这些原来每帧 createGradient 或 beginPath+ellipse/stroke，现在都只做 1 次 drawImage */
var HALO_SPR = {};
function haloRingSprite(team) {
  var s = HALO_SPR[team]; if (s) return s;
  var W = 52, H = 24, SS = 3;
  var cv = document.createElement('canvas'); cv.width = W * SS; cv.height = H * SS;
  var g = cv.getContext('2d'); g.scale(SS, SS);
  g.strokeStyle = hexA(TCOL[team], 0.32); g.lineWidth = 2;
  g.beginPath(); g.ellipse(W / 2, H / 2, 22, 8, 0, 0, 6.283); g.stroke();
  s = HALO_SPR[team] = { cv: cv, W: W, H: H };
  return s;
}
var DAO_GLOW_CV = null;
function daoGlowSprite() {
  if (DAO_GLOW_CV) return DAO_GLOW_CV;
  var S = 128, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  var g = cv.getContext('2d');
  var rg = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(140,255,200,1)');
  rg.addColorStop(0.55, 'rgba(60,220,150,0.5)');
  rg.addColorStop(1, 'rgba(36,190,120,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  DAO_GLOW_CV = cv; return cv;
}
var FX_GLOW_CV = {};
function fxGlowSprite(col) {
  var cv = FX_GLOW_CV[col]; if (cv) return cv;
  var S = 64; cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  var g = cv.getContext('2d');
  var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.4, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  FX_GLOW_CV[col] = cv; return cv;
}
var YJ_GLOW_CV = null;
function yjGlowSprite() {
  if (YJ_GLOW_CV) return YJ_GLOW_CV;
  var S = 96, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  var g = cv.getContext('2d');
  var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(255,226,120,0.34)');
  rg.addColorStop(0.42, 'rgba(255,116,32,0.22)');
  rg.addColorStop(1, 'rgba(255,70,10,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  YJ_GLOW_CV = cv; return cv;
}
var BIGFIRE_CV = null;
function bigFireSprite() {
  if (BIGFIRE_CV) return BIGFIRE_CV;
  var S = 128, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  var g = cv.getContext('2d');
  var rg = g.createRadialGradient(S * 0.55, S * 0.45, S * 0.02, S / 2, S / 2, S * 0.495);
  rg.addColorStop(0, '#fffdf4'); rg.addColorStop(0.22, '#fff4bd');
  rg.addColorStop(0.46, '#ffdf74'); rg.addColorStop(0.70, '#ffbc3c');
  rg.addColorStop(0.88, '#ff8f1e'); rg.addColorStop(1, '#ec6210');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S * 0.495, 0, 6.283); g.fill();
  BIGFIRE_CV = cv; return cv;
}
var FIREBALL_SPR = {};
function fireballSprite(outer) {
  var k = outer ? 'o' : 'i';
  var cv = FIREBALL_SPR[k]; if (cv) return cv;
  var S = 64; cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  var g = cv.getContext('2d');
  var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (outer) {
    rg.addColorStop(0, 'rgba(255,240,168,0.55)');
    rg.addColorStop(0.6, 'rgba(255,152,34,0.34)');
    rg.addColorStop(1, 'rgba(230,70,6,0)');
  } else {
    rg.addColorStop(0, 'rgba(255,255,252,0.96)');
    rg.addColorStop(0.52, 'rgba(255,246,186,0.80)');
    rg.addColorStop(1, 'rgba(255,186,66,0)');
  }
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 6.283); g.fill();
  FIREBALL_SPR[k] = cv; return cv;
}
/* v392：小地图野怪存活标点数据（黄色=精英桃精，灰色=小怪桃妖）；死亡项立即不出现在结果里。
   稳态复用同一批对象，每帧零分配（最多 56 个标点）。 */
const _MINI_DOT_CACHE = [];
function miniCreepDots(){
  const out = _MINI_DOT_CACHE; out.length = 0;
  if (!G || !G.creeps) return out;
  let n = 0;
  for (let i = 0; i < G.creeps.length; i++) {
    const c = G.creeps[i];
    if (!c || c.dead || c.isTestElite) continue;   /* 测试模式木桩不是野怪，不画小地图标点 */
    let d = out[n];
    if (!d) { d = {}; out.push(d); }
    n++;
    d.x = c.x; d.y = c.y; d.elite = !!c.elite; d.col = c.elite ? '#ffd84a' : '#b6bcc6';
  }
  return out;
}
/* ============================================================
 * 第2步：环境动态氛围层（drawAmbient，只在 render() 的 E 段后调用一处；不动玩法/底图/旧绘制函数）
 * 挂 QUALITY.param.env：high=2 全开 / mid=1 只留云带+暗角 / low=0 全关（不调用 drawImage）
 * 所有素材为 assets/env 本地预烘 PNG（首帧前 preloadEnvArt 预载）；无外链、无运行时生成、无 filter/blur/pattern
 * ============================================================ */
/* 花瓣固定种子（10 个 ≤12；每局按同一套种子/周期 6~9s 斜落+sin 横摆，越界回顶重生不跳变） */
const ENV_PETALS = (function () {
  var a = [], sd = 271828;
  function rr() { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; }
  for (var i = 0; i < 10; i++) {
    a.push({
      x0: 0.02 + rr() * 0.62, dx: 0.11 + rr() * 0.17,
      per: 6.0 + rr() * 3.0, ph: rr(),
      swa: 14 + rr() * 22, swf: 1.3 + rr() * 1.2, sp: rr() * 6.283,
      sz: 19 + rr() * 12, al: 0.46 + rr() * 0.34
    });
  }
  return a;
})();
/* 天池固定世界坐标范围与 3 条水面细弧（仅在此范围叠 ripple；预烘 sprite 小幅位移+alpha 呼吸） */
/* 天池：底图上方中央圆形水面（world 约 x1070..1330, y510..690）；涟漪固定在这片水面上 */
const ENV_POND = { x0: 1060, x1: 1340, y0: 505, y1: 690 };
const ENV_RIPPLES = [
  { wx: 1140, wy: 612, w: 96,  per: 4.4, ph: 0.0, a0: 0.21, a1: 0.23 },
  { wx: 1238, wy: 638, w: 118, per: 5.2, ph: 1.9, a0: 0.21, a1: 0.23 },
  { wx: 1178, wy: 662, w: 82,  per: 4.0, ph: 3.4, a0: 0.21, a1: 0.23 }
];
/* v422（Round44）：按原版实机截图重做战斗地图隐藏云层（默认开启；?cloud=0 关闭云层并同时关闭云中隐身）。
   点位来自用户 6 张原版截图配准换算到世界坐标、并以地图中心 (1200,1174) 180° 中心对称补齐：6 对共 12 朵，
   每朵由 8 片原版 cloud_s.png（256×128 yincangyun-01 原样拷贝）叠成约 160×110 的大云团；
   云团静态（对应原版静态 BoxCollider2D，不做漂移），与 battle-query-status.js 的 HIDE_CLOUD_DEF 判定椭圆同点。
   颜色只用原版贴图本身，不加任何滤镜/叠色；low（env=0）不画。 */
var __CLOUD_Q = null;
function cloudLayerMode() {
  if (__CLOUD_Q === null) {
    try {
      var v = (typeof _urlParam === 'function') ? _urlParam('cloud') : null;
      __CLOUD_Q = (v === '0') ? 0 : 1;
    } catch (e) { __CLOUD_Q = 1; }
  }
  return __CLOUD_Q;
}
function cloudLayerOn() { return cloudLayerMode() !== 0; }
/* 每朵云的 8 片叠层：[dx,dy,w,h,alpha]，后排先画、前排后画，叠出截图里带云纹的大团云 */
var HIDE_CLOUD_PUFFS = [
  [-32, -35, 104, 52, 0.43], [23, -38, 108, 54, 0.45],
  [-38, -5, 104, 52, 0.49], [-4, 0, 112, 56, 0.52], [36, -2, 100, 50, 0.45],
  [-32, 31, 106, 53, 0.49], [4, 33, 114, 57, 0.52], [38, 26, 100, 50, 0.43]
];
/* 云层只画在底图之后、地面提示/阴影/英雄/特效之前；low（env=0）或 ?cloud=0 直接返回 0 次 drawImage */
function drawSceneClouds() {
  if (cloudLayerMode() === 0) return;
  var Q = (typeof QUALITY !== 'undefined' && QUALITY.param) ? QUALITY.param : null;
  var env = Q ? (typeof Q.env === 'number' ? Q.env : (Q.deco ? (Q.glow ? 2 : 1) : 0)) : 2;
  if (env <= 0) return;
  if (typeof G === 'undefined' || !G || typeof VW === 'undefined') return;
  if (typeof HIDE_CLOUD_DEF === 'undefined') return;
  var A = (typeof ENV_ART !== 'undefined') ? ENV_ART : null;
  var im = A ? A.cloudS : null;
  if (!envImgOk(im)) return;
  var camx = G.camx || 0, camy = G.camy || 0, vw = VW / ZOOM, vh = VH / ZOOM;
  var mx = 100, my = 76;
  X.save();
  X.imageSmoothingEnabled = true;
  for (var i = 0; i < HIDE_CLOUD_DEF.length; i++) {
    var c = HIDE_CLOUD_DEF[i], cx = c[0], cy = c[1];
    if (cx + mx < camx || cx - mx > camx + vw || cy + my < camy || cy - my > camy + vh) continue;
    for (var k = 0; k < HIDE_CLOUD_PUFFS.length; k++) {
      var q = HIDE_CLOUD_PUFFS[k];
      X.globalAlpha = q[4];
      X.drawImage(im, cx + q[0] - q[2] / 2, cy + q[1] - q[3] / 2, q[2], q[3]);
    }
  }
  X.restore();
}
function envImgOk(im) { return !!(im && (im.naturalWidth > 0 || im.width > 0)); }
function drawAmbient() {
  var Q = (typeof QUALITY !== 'undefined' && QUALITY.param) ? QUALITY.param : null;
  var env = Q ? (typeof Q.env === 'number' ? Q.env : (Q.deco ? (Q.glow ? 2 : 1) : 0)) : 2;
  if (typeof envSetVignette === 'function') envSetVignette(env >= 1);
  if (env <= 0) return;                       /* low：整层关闭，0 次 drawImage，整帧回基线 */
  if (typeof G === 'undefined' || !G || typeof VW === 'undefined') return;
  var t = G.t || 0, vw = VW, vh = VH, zm = ZOOM || 1, camx = G.camx || 0, camy = G.camy || 0;
  var A = (typeof ENV_ART !== 'undefined') ? ENV_ART : null;
  if (!A) return;
  var sm0 = X.imageSmoothingEnabled;
  X.imageSmoothingEnabled = true;

  /* v404：移除 cloud_band 两条白色半透明雾带与 light_patch 中央白雾光斑。
     实机高画质下这两层在 20:9 屏表现为「两条半透明白雾」，用户明确要求去掉；
     环境层仅保留天池涟漪 + 花瓣（仍有暗角），无任何全屏/条状白色叠层。 */
  if (env >= 2) {
    /* 3) 水面细弧高光：仅天池固定世界坐标范围叠 3 条，alpha 呼吸 0.20~0.44（图内≤0.76→屏上约 0.15~0.35） */
    var rp = A.ripple;
    if (envImgOk(rp)) {
      var wL = camx, wR = camx + vw / zm, wT = camy, wB = camy + vh / zm;
      if (wR > ENV_POND.x0 && wL < ENV_POND.x1 && wB > ENV_POND.y0 && wT < ENV_POND.y1) {
        for (var i = 0; i < ENV_RIPPLES.length; i++) {
          var r = ENV_RIPPLES[i];
          var sx = (r.wx - camx) * zm, sy = (r.wy - camy) * zm;
          var dw = r.w * zm, dh = dw / 4;
          var wob = Math.sin(t * 2 * Math.PI / r.per + r.ph);
          X.globalAlpha = r.a0 + r.a1 * (0.5 + 0.5 * wob);
          var ddx = Math.sin(t * 0.55 + r.ph) * 2.5, ddy = Math.cos(t * 0.42 + r.ph) * 1.2;
          X.drawImage(rp, sx - dw / 2 + ddx, sy - dh / 2 + ddy, dw, dh);
        }
      }
    }
    /* 4) 花瓣：屏幕空间固定 10 个（上限 12），每帧 ≤12 次 drawImage；6~9s 斜落 + sin 横摆，越界回顶重生 */
    var pt = A.petal;
    if (envImgOk(pt)) {
      for (var j = 0; j < ENV_PETALS.length; j++) {
        var p = ENV_PETALS[j];
        var u = (t / p.per + p.ph) % 1; if (u < 0) u += 1;
        var px = (p.x0 + p.dx * u) * vw + Math.sin(u * 6.2831853 * p.swf + p.sp) * p.swa;
        var py = -18 + (vh + 36) * u;
        X.globalAlpha = p.al;
        X.drawImage(pt, px, py, p.sz, p.sz);
      }
    }
    /* v403：移除最下方 fg_tuft 前景草叶剪影（v397 已按用户红圈去掉；v402 按清单恢复后 APK high 档又出现，
       用户再次指认为「最下方的阴影」——所有画质档位均不再绘制，避免遮挡底边视野与观感不一致）。 */
  }

  X.globalAlpha = 1;
  X.imageSmoothingEnabled = sm0;
}


/* ============================================================
 * 第3步：主力技能特效手绘化（assets/fx 本地预烘精灵）
 * 只在 fx 原分支把几何绘制换成 drawImage；状态机/计时/ttl/命中/范围/半径/冷却一律不动。
 * fxArt 档位：high=2 / mid=1（去光束外晕与一半碎片）/ low=0（回退旧几何表现，0 drawImage）。
 * 禁止 filter/blur/shadowBlur；不逐帧 new Image/Canvas；lighter 只在 draw 内用 save/restore 复位。
 * ============================================================ */
function fxSprOk(k) { return (typeof fxArtImg === 'function') ? fxArtImg(k) : null; }
function fxSprLevel() { return (typeof fxArtLevel === 'function') ? fxArtLevel() : 0; }
/* 三昧真火（v402）：外焰 / 内焰 / 火星 3 层（各 4 帧预烘，每层 1 次 drawImage）+ 落地火环
   - 体量较 Round18 缩 ~17%、整体 alpha 0.55~0.70，名字牌可透出；边缘火舌分叉烘在素材里 */
function fxSpriteBreath(X, fx) {
  if (fxSprLevel() < 1) return false;
  var outer = fxSprOk('fireOuter'), inner = fxSprOk('fireInner'), ring = fxSprOk('fireRing');
  var sparks = fxSprOk('fireSparks');
  if (!outer || !inner || !ring) return false;
  var q = clamp(fx.t / 0.22, 0, 1), kk = 1 - q;
  var hw = (fx.wid || 75) / 2;
  var FL = (fx.len || 300) * (0.60 + 0.40 * Math.min(1, kk * 5)) * (0.50 + 0.50 * Math.min(1, q * 2.8)) * 0.84;
  var AL = (0.55 + 0.11 * Math.min(1, q * 2.2)) * (0.62 + 0.38 * Math.min(1, kk * 5 + 0.18));
  var fr = (Math.floor(kk * 8 + (fx.seed || 0)) % 4 + 4) % 4;
  var sx = fr * 128;
  X.save();
  X.translate(fx.x0, fx.y0 + 10);
  X.scale(1, 0.52);
  X.globalAlpha = Math.min(0.55, AL * 0.72);
  var RS = hw * 2.7;
  X.drawImage(ring, -RS / 2, -RS / 2, RS, RS);
  X.restore();
  X.save();
  X.translate(fx.x0, fx.y0);
  X.rotate(Math.atan2(fx.uy, fx.ux));
  var DH = hw * 4.35;   /* v402：整体高度比 Round18 旧火焰缩约 16%（火舌分叉烘在精灵里） */
  var x0 = -FL * 0.05, w0 = FL * 0.96;
  /* 外焰（深红→橙，半透明 0.55~0.66） */
  X.globalAlpha = Math.min(0.67, AL);
  X.drawImage(outer, sx, 0, 128, 128, x0, -DH * 0.5, w0, DH);
  /* 内焰（亮黄白芯，略短略窄；与底层叠加后中段仍保持半透明可透字） */
  X.globalAlpha = Math.min(0.67, AL * 1.03);
  X.drawImage(inner, sx, 0, 128, 128, x0 + w0 * 0.05, -DH * 0.43, w0 * 0.88, DH * 0.86);
  /* 火星（沿边缘飞散） */
  if (sparks) {
    X.globalAlpha = Math.min(0.80, AL * 1.16);
    X.drawImage(sparks, sx, 0, 128, 128, x0 - w0 * 0.04, -DH * 0.62, w0 * 1.06, DH * 1.24);
  }
  X.restore();
  return true;
}
/* 宽光束：外晕（仅 high）+ 内核，共 1~2 次 drawImage；资产纵向，转到局部 +Y 沿光束方向 */
function fxSpriteBeam(X, fx, L, hw, a) {
  var lvl = fxSprLevel();
  if (lvl < 1) return false;
  var core = fxSprOk('beamCore');
  if (!core) return false;
  var halo = null;
  if (lvl >= 2) { halo = fxSprOk('beamHalo'); if (!halo) return false; }
  var dur = fx.dur || 0.42;
  var age = 1 - clamp(fx.t / dur, 0, 1);
  var grow = clamp(age / 0.35, 0, 1);
  var ease = 1 - (1 - grow) * (1 - grow) * (1 - grow);
  var curL = Math.max(12, L * (0.18 + 0.82 * ease));
  var fade = age < 0.68 ? 1 : clamp((1 - age) / 0.32, 0, 1);
  var al = clamp(a * (0.55 + 0.45 * fade), 0, 1);
  X.save();
  X.rotate(-Math.PI / 2);
  if (halo) {
    var hwH = hw * 4.2;
    X.save();
    X.globalCompositeOperation = 'lighter';
    X.globalAlpha = clamp(al * 0.62, 0, 1);
    X.drawImage(halo, 0, 0, 128, 256, -hwH / 2, 0, hwH, curL);
    X.restore();
  }
  var cw = hw * 2.15;
  X.globalAlpha = al;
  X.drawImage(core, 0, 0, 64, 256, -cw / 2, 0, cw, curL);
  X.restore();
  return true;
}
/* 爆炸 / 尘土（v405）：v404 的厚重实心太阳盘反馈"挡视野"，改回半透明轻量线稿：
   fx.t 是剩余时间（秒）。淡出用 rem/0.15 归一（短 ttl 也立即有清晰透明度），外扩用 1-rem/0.26；
   爆点尺寸按 fx.r 等比（不再 Math.max(66) 放大所有普攻），大爆炸封顶 180；alpha 峰值 ≤0.95，
   素材中心全透明，只保留细亮环 + 少量细星芒；source-over 不再用 lighter 洗白。 */
function fxRem(fx) { return Math.max(0, fx.t || 0); }
function fxSpriteBoomDust(X, fx, a, QP, isDust, lvl) {
  if (lvl < 1) return false;
  var R0 = fx.r || (isDust ? 24 : 20);
  if (isDust) {
    var k = 1 - a;
    var smoke = fxSprOk('smoke');
    if (!smoke) return false;
    var fr = Math.min(7, Math.max(0, Math.floor(k * 8)));
    var sx = (fr % 4) * 128, sy = Math.floor(fr / 4) * 128;
    var sz = R0 * (2.10 + 2.0 * k);
    X.save();
    X.globalAlpha = clamp(a * 1.15 + 0.06, 0.12, 0.56);
    X.drawImage(smoke, sx, sy, 128, 128, fx.x - sz / 2, fx.y - sz / 2, sz, sz);
    X.restore();
    var n = lvl >= 2 ? 2 : 1;
    var base = ((fx.x || 0) * 0.013 + (fx.y || 0) * 0.009) % 0.7;
    for (var i = 0; i < n; i++) {
      var dim = fxSprOk(i === 0 ? 'debris1' : 'debris2'); if (!dim) continue;
      var an = base + (i === 0 ? 2.35 : 0.78) + k * (i === 0 ? -0.35 : 0.35);
      var dist = R0 * (0.35 + 0.85 * k) * (i === 0 ? 1.0 : 1.18);
      var px = fx.x + Math.cos(an) * dist, py = fx.y + Math.sin(an) * dist * 0.42;
      var ds = R0 * (0.34 + 0.16 * k) * (1 - i * 0.08);
      X.save();
      X.translate(px, py); X.rotate(an * 0.7 + k * (2.2 + i * 0.8));
      X.globalAlpha = clamp(a * 1.25, 0, 1);
      X.drawImage(dim, -ds / 2, -ds / 2, ds, ds);
      X.restore();
    }
    return true;
  }
  var ring = fxSprOk('ring'), star = fxSprOk('spark');
  if (!ring) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.15, 0, 1);
  var kk = clamp(1 - rem / 0.26, 0, 1);
  var fr2 = kk < 0.42 ? 0 : 1;
  var S = Math.min(228, R0 * (1.85 + 1.35 * kk));
  X.save();
  X.globalAlpha = life * 0.62;
  X.drawImage(ring, fr2 * 256, 0, 256, 256, fx.x - S / 2, fx.y - S / 2, S, S);
  X.restore();
  if (star && S >= 24) {
    X.save();
    X.translate(fx.x, fx.y);
    X.rotate((((fx.x || 0) * 0.021 + (fx.y || 0) * 0.017) % 6.283) + kk * 0.55);
    X.globalAlpha = life * 0.58;
    var SS = Math.min(118, S * 0.52);
    X.drawImage(star, -SS / 2, -SS / 2, SS, SS);
    X.restore();
  }
  return true;
}
/* 弧光：1 次 drawImage（带方向/朝向旋转），按原 dv/face 规则对齐，不改半径与命中；v405 半透明细弧 */
function fxSpriteArc(X, fx, a) {
  if (fxSprLevel() < 1) return false;
  var im = fxSprOk('arc'); if (!im) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.13, 0, 1), k = clamp(1 - rem / 0.22, 0, 1), f = fx.face || 1;
  var R = (fx.r || 32) * (0.80 + 0.32 * k);
  var ca;
  if (fx.dv) {
    var sgn = fx.sg === 2 ? 2 : 1;
    if (fx.ang !== null && fx.ang !== undefined) ca = fx.ang;
    else if (fx.dir === 1) ca = Math.PI / 2;
    else if (fx.dir === 2) ca = -Math.PI / 2;
    else ca = f > 0 ? 0 : Math.PI;
    if (!(fx.ang !== null && fx.ang !== undefined)) ca += (sgn === 2 ? 0.20 : -0.14) * (fx.dir === 0 ? f : 1);
  } else {
    ca = f > 0 ? 0 : Math.PI;
    ca += (f > 0 ? 1 : -1) * (k - 0.5) * 0.45;
  }
  var S = R * 3.35;
  var fr = k < 0.35 ? 0 : 1;
  X.save();
  X.translate(fx.x, fx.y); X.rotate(ca);
  X.globalAlpha = life * 0.66;
  X.drawImage(im, fr * 256, 0, 256, 256, -S * 0.5, -S * 0.5, S, S);
  X.restore();
  return true;
}
function fxSpriteRing(X, fx, a) {
  if (fxSprLevel() < 1) return false;
  var im = fxSprOk('ring'); if (!im) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.18, 0, 1), k = clamp(1 - rem / 0.30, 0, 1), R = fx.r || 20;
  var fr = k < 0.45 ? 0 : 1;
  var S = R * (2.65 + 0.75 * k);
  X.save();
  X.globalAlpha = life * 0.58;
  X.drawImage(im, fr * 256, 0, 256, 256, fx.x - S / 2, fx.y - S / 2, S, S);
  X.restore();
  return true;
}
function fxSpriteBolt(X, fx, a) {
  if (fxSprLevel() < 1) return false;
  var im = fxSprOk('bolt'); if (!im) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.13, 0, 1);
  X.save();
  X.globalAlpha = life * 0.70;
  var fr = rem < 0.07 ? 0 : 1;
  X.drawImage(im, fr * 128, 0, 128, 256, fx.x - 18, fx.y - 50, 36, 62);
  X.restore();
  return true;
}
/* v410 雷公凿专属：青色雷电波纹（原版 APK 提取的细电弧 + 软环素材；仅法宝携带者主动技能触发，1 次 drawImage，中心镂空） */
function fxSpriteLeigong(X, fx, a) {
  if (fxSprLevel() < 1) return false;
  var im = fxSprOk('leigong'); if (!im) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.16, 0, 1), k = clamp(1 - rem / 0.34, 0, 1), R = fx.r || 100;
  var S = R * (2.28 + 0.50 * k);
  X.save();
  X.globalAlpha = life * 0.84;
  X.drawImage(im, fx.x - S / 2, fx.y - S / 2, S, S);
  X.restore();
  return true;
}
function fxSpriteSpark(X, fx, a) {
  if (fxSprLevel() < 1) return false;
  var im = fxSprOk('spark'); if (!im) return false;
  var rem = fxRem(fx);
  var life = clamp(rem / 0.12, 0, 1), k = clamp(1 - rem / 0.18, 0, 1);
  var sc = fx.r ? Math.max(0.8, Math.min(1.3, fx.r / 14)) : 1;
  var S = (32 + 22 * k) * sc;
  var rot = ((fx.x || 0) * 0.37 + (fx.y || 0) * 0.19) % 6.283;
  X.save();
  X.translate(fx.x, fx.y); X.rotate(rot + k * 0.4);
  X.globalAlpha = life * 0.60;
  X.drawImage(im, -S * 0.5, -S * 0.5, S, S);
  X.restore();
  return true;
}
/* v423（Round45）：地图四周外延层（最上/最下/左/右）。仅当视野越出旧底图矩形时绘制；
   四张 RGBA 贴图自带内侧 28 世界px alpha 羽化，叠在底图之后、云层之前，与旧底图无缝衔接。
   视野完全在当前地图内（mapFull）时整段跳过，中圈帧零额外开销。 */
function drawMapExtension(camx, camy, vw, vh) {
  if (typeof mapExtOn === 'function' && !mapExtOn()) return;
  if (typeof MAPEXT_IMGS === 'undefined' || !MAPEXT_IMGS) return;
  var vx0 = camx, vx1 = camx + vw, vy0 = camy, vy1 = camy + vh;
  X.save();
  for (var k in MAPEXT_RECTS) {
    if (!MAPEXT_RECTS.hasOwnProperty(k)) continue;
    var im = MAPEXT_IMGS[k];
    if (!im || !im.complete || !im.naturalWidth) continue;
    var r = MAPEXT_RECTS[k];
    if (r[0] + r[2] <= vx0 || r[0] >= vx1 || r[1] + r[3] <= vy0 || r[1] >= vy1) continue;
    X.drawImage(im, r[0], r[1], r[2], r[3]);
  }
  X.restore();
}
function render() {
  var __rt = _rnow();
  const camx = G.camx, camy = G.camy;  const _rs = (typeof RS === 'number' && RS > 0) ? RS : 1;  X.setTransform(_rs, 0, 0, _rs, 0, 0);
  /* v362（第2步）：当前画质档参数（高档 = 原绘制不变；中/低档只少画粒子/描边/装饰层） */
  const QP = (typeof QUALITY !== 'undefined' && QUALITY.param) ? QUALITY.param : null;
  // 底图（不透明）整个盖住视野时，天幕那两整屏填充是白费的（手机满屏填充很吃带宽）
  const MI = mapBest();
  const _vw0 = VW / ZOOM, _vh0 = VH / ZOOM;
  const mapFull = !!MI && camx >= 0 && camx + _vw0 <= WORLD && camy >= PY0 && camy + _vh0 <= PY1;
  if (!mapFull) {
    // 镜头以英雄为中心后可能越出地图：地图外一律纯黑，不再铺云海/天幕
    X.fillStyle = '#000'; X.fillRect(0, 0, VW, VH);
  }
  X.save(); X.scale(ZOOM, ZOOM);
  // 镜头位移（震动已全局取消，镜头恒定位）
  X.translate(-camx, -camy);
  const vw = VW / ZOOM, vh = VH / ZOOM, T = 120;
  // 视口裁剪范围（屏幕外的单位一律跳过绘制）
  const vx0 = camx - 80, vx1 = camx + vw + 80, vy0 = camy - 80, vy1 = camy + vh + 80;
  const inView = (x, y) => x > vx0 && x < vx1 && y > vy0 && y < vy1;
  G.inView = inView;
  // 原版夺桃战场底图（3:2，铺在 y = PY0..PY1）
  if (MI) {
    /* v412 调试：默认保持现状（MAPSMALL 才平滑，MAPIMG/合图硬像素）；
       ?mapsmooth=1 时仅本次底图绘制临时开启 high 插值，画完恢复默认，不影响其他元素。 */
    const _msOn = (typeof mapSmoothOn === 'function') && mapSmoothOn();
    const _defSm = !!(MAPSMALL && MI === MAPSMALL);
    const _mq0 = X.imageSmoothingQuality;
    if (_msOn) { X.imageSmoothingEnabled = true; X.imageSmoothingQuality = 'high'; }
    else X.imageSmoothingEnabled = _defSm;
    const mh = PY1 - PY0;
    /* v373 修复：build 372 的底图+碎屑合成结果是 <canvas>，它没有 naturalWidth/naturalHeight，
       372 里读出来是 undefined → drawImage 源矩形 NaN 被浏览器静默忽略 → 整张底图不画，
       画布又依赖底图铺满来"清屏"，于是每帧内容叠在旧画面上形成大片拖影重影。
       这里改用 naturalWidth||width 兜底，并加 0 尺寸保护。 */
    const mw = MI.naturalWidth || MI.width || 0, mhPx = MI.naturalHeight || MI.height || 0;
    const sy0 = clamp(camy - PY0, 0, mh), sy1 = clamp(camy + vh - PY0, 0, mh);
    if (mw > 0 && mhPx > 0 && sy1 > sy0) X.drawImage(MI, 0, sy0 / mh * mhPx, mw, (sy1 - sy0) / mh * mhPx,
      0, PY0 + sy0, WORLD, sy1 - sy0);
    else { X.fillStyle = '#8ea99a'; X.fillRect(camx - 80, PY0, vw + 160, PY1 - PY0); }
    if (_msOn) { X.imageSmoothingEnabled = _defSm; X.imageSmoothingQuality = _mq0; }
  } else {
    // 底图还在路上：先铺一层地图主色调，别让战场空成白板
    X.fillStyle = '#8ea99a'; X.fillRect(camx - 80, PY0, vw + 160, PY1 - PY0);
  }
  // v423：视野越出旧底图时先铺原版 Level10 外延层（带内侧羽化），再画云层/风道/角色
  if (!mapFull && MI) drawMapExtension(camx, camy, vw, vh);
  // v421：原版小白云层默认开启（插在底图之后、地面提示/阴影/英雄/特效之前；?cloud=0 关闭，?cloud=2 浓档）
  drawSceneClouds();
  // 云海层（底图自带云海，关闭程序化云以免糊住画面）
  if (0) CLOUDBANDS.forEach(c => {
    if (c.x + c.r * 1.6 < camx || c.x - c.r * 1.6 > camx + vw || c.y + c.r < camy || c.y - c.r > camy + vh) return;
    X.fillStyle = 'rgba(255,255,255,' + c.a + ')';
    X.beginPath(); X.ellipse(c.x, c.y, c.r, c.r * c.sq, 0, 0, 6.283); X.fill();
    X.beginPath(); X.ellipse(c.x - c.r * 0.6, c.y + c.r * c.sq * 0.3, c.r * 0.62, c.r * c.sq * 0.7, 0, 0, 6.283); X.fill();
    X.beginPath(); X.ellipse(c.x + c.r * 0.62, c.y + c.r * c.sq * 0.22, c.r * 0.55, c.r * c.sq * 0.62, 0, 0, 6.283); X.fill();
  });
  // 风道（逆时针气流：顺风加速、逆行减速；受全局开关 WIND_ON 控制，测试场也不画风道提示）
  if (WIND_ON && !G.testMode) WIND.forEach(s => {
    // 整条风道都不在视野里就跳过（每条风道要 1 次粗描边 + 1 次虚线 + 3 次箭头描边）
    if (Math.max(s.x1, s.x2) + 40 < vx0 || Math.min(s.x1, s.x2) - 40 > vx1 ||
        Math.max(s.y1, s.y2) + 40 < vy0 || Math.min(s.y1, s.y2) - 40 > vy1) return;
    const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    X.strokeStyle = 'rgba(120,190,220,.05)'; X.lineWidth = 78; X.lineCap = 'round';
    X.beginPath(); X.moveTo(s.x1, s.y1); X.lineTo(s.x2, s.y2); X.stroke();
    X.strokeStyle = 'rgba(86,166,202,.40)'; X.lineWidth = 3;
    X.setLineDash([26, 42]); X.lineDashOffset = -G.t * 80;
    X.beginPath(); X.moveTo(s.x1, s.y1); X.lineTo(s.x2, s.y2); X.stroke();
    X.setLineDash([]);
    for (let k = 0.3; k < 1; k += 0.34) {
      const ax = s.x1 + (s.x2 - s.x1) * k, ay = s.y1 + (s.y2 - s.y1) * k;
      X.strokeStyle = 'rgba(64,146,186,.55)'; X.lineWidth = 3;
      X.beginPath();
      X.moveTo(ax - Math.cos(ang - 0.55) * 18, ay - Math.sin(ang - 0.55) * 18);
      X.lineTo(ax, ay);
      X.lineTo(ax - Math.cos(ang + 0.55) * 18, ay - Math.sin(ang + 0.55) * 18);
      X.stroke();
    }
  });
  // 盘桃树环（底图已有实体，这里只留可读的取桃范围提示）
  if (!QP || QP.glow) { X.strokeStyle = 'rgba(255,222,150,.20)'; X.lineWidth = 10;
  X.beginPath(); X.arc(1200, 1200, 332, 0, 6.283); X.stroke(); }
  X.strokeStyle = 'rgba(255,222,150,.42)'; X.lineWidth = 2;
  X.setLineDash([10, 14]); X.lineDashOffset = -G.t * 26;
  X.beginPath(); X.arc(1200, 1200, 332, 0, 6.283); X.stroke();
  X.setLineDash([]);
  // 四周最边缘的环场风道（沿边界逆时针流动的立式光柱带）；低档不再画这层纯装饰光柱
  if (!QP || QP.deco) (function edgeWind(){
    // v423：启用原版外延层后，旧裁切边界不再是地图边缘，跳过旧边界高亮环带/描边，避免在新外延上露出旧矩形框
    if (typeof mapExtOn === 'function' && mapExtOn()) return;
    const BW = 96, LW = PY1 - PY0, t = G.t;
    // 镜头离边界还很远（正常对局大部分时间都在中圈）就整段跳过：省掉 4 条大色带 + 44 根光柱
    const nearL = vx0 < BW + 140, nearR = vx1 > WORLD - BW - 140;
    const nearT = vy0 < PY0 + BW + 140, nearB = vy1 > PY1 - BW - 140;
    if (!nearL && !nearR && !nearT && !nearB) return;
    /* 光柱径向渐变只做一次（颜色固定、透明度用 globalAlpha 乘），每帧省掉 40+ 次 createRadialGradient */
    if (!EW_READY) {
      EW_READY = 1;
      const gv0 = X.createLinearGradient(0, 0, BW, 0);
      gv0.addColorStop(0, 'rgba(170,238,255,.30)'); gv0.addColorStop(.5, 'rgba(150,226,255,.10)'); gv0.addColorStop(1, 'rgba(150,226,255,0)');
      EW_GV = gv0;
      const gh0 = X.createLinearGradient(0, 0, 0, BW);
      gh0.addColorStop(0, 'rgba(170,238,255,.30)'); gh0.addColorStop(.5, 'rgba(150,226,255,.10)'); gh0.addColorStop(1, 'rgba(150,226,255,0)');
      EW_GH = gh0;
    }
    function shaftG(hl) {
      let g = EW_G[hl];
      if (!g) {
        g = X.createRadialGradient(0, 0, 0, 0, 0, hl);
        g.addColorStop(0, 'rgba(240,253,255,1)');
        g.addColorStop(0.32, 'rgba(176,240,255,0.4565)');
        g.addColorStop(1, 'rgba(140,220,255,0)');
        EW_G[hl] = g;
      }
      return g;
    }
    function shaft(cx, cy, hw, hl, a, horiz) {
      // 屏幕外的光柱直接跳过（原来 44 根每帧全画，光柱还带 lighter 混合）
      const bw2 = horiz ? hl : hw, bh2 = horiz ? hw : hl;
      if (cx + bw2 < vx0 || cx - bw2 > vx1 || cy + bh2 < vy0 || cy - bh2 > vy1) return;
      X.save(); X.translate(cx, cy);
      if (horiz) X.rotate(1.5708);
      X.scale(hw / hl, 1);
      X.globalAlpha = Math.min(1, a * 2.3);
      X.fillStyle = shaftG(hl);
      X.beginPath(); X.arc(0, 0, hl, 0, 6.2832); X.fill();
      X.restore();
    }
    X.save();
    // 静态风带底色（从边界向内快速衰减）：只画挨着镜头的那几条边
    if (nearL) { X.fillStyle = EW_GV; X.fillRect(0, PY0, BW, LW); }
    if (nearR) { X.save(); X.translate(WORLD, 0); X.scale(-1, 1); X.fillStyle = EW_GV; X.fillRect(0, PY0, BW, LW); X.restore(); }
    if (nearT) { X.fillStyle = EW_GH; X.fillRect(0, PY0, WORLD, BW); }
    if (nearB) { X.save(); X.translate(0, PY1); X.scale(1, -1); X.fillStyle = EW_GH; X.fillRect(0, 0, WORLD, BW); X.restore(); }
    // 流动光柱
    X.globalCompositeOperation = 'lighter';
    const spd = 132;
    for (let i = 0; i < 9; i++) {
      const ph = (i * LW / 9 + t * spd) % LW;
      const a = 0.14 + 0.07 * Math.sin(t * 2.1 + i * 1.7);
      shaft(11 + (i % 2) * 13, PY0 + ph, 14, 112, a);
      shaft(WORLD - 11 - (i % 2) * 13, PY1 - ph, 14, 112, a);
    }
    for (let i = 0; i < 13; i++) {
      const ph = (i * WORLD / 13 + t * spd) % WORLD;
      const a = 0.12 + 0.06 * Math.sin(t * 1.9 + i * 2.3);
      shaft(WORLD - ph, PY0 + 10, 12, 100, a, true);
      shaft(ph, PY1 - 10, 12, 100, a, true);
    }    X.globalCompositeOperation = 'source-over';
    // 边界一线亮边
    X.strokeStyle = 'rgba(214,248,255,.30)'; X.lineWidth = 2;
    X.strokeRect(1, PY0 + 1, WORLD - 2, LW - 2);
    X.restore();
  })();
  __rt = _rsec('A1', __rt);
  drawAimHint();
  __rt = _rsec('A2', __rt);
  // 装饰：358 个地表碎屑全是静态的，按颜色合并成 Path2D 预生成一次，每帧 8 次 fill 画完
  // （原来是每帧 86~150 个可见装饰各 2~3 次 fillRect，一帧两三百次调用）；低档跳过纯装饰碎屑
  if ((!QP || QP.deco) && !(MAP_DECOR_CV && MI === MAP_DECOR_CV)) {
    const dps = decorPaths();
    for (var di = 0; di < dps.length; di++) { X.fillStyle = dps[di].col; X.fill(dps[di].path); }
  }

  // 传送门（v374：外环+⇢ 预烘焙精灵，每帧 1 次 drawImage；只有内圈旋转弧仍是 1 次描边）
  var _smPv = X.imageSmoothingEnabled;
  if (!_smPv) X.imageSmoothingEnabled = true;
  G.portals.forEach(p => {
    const ph = Math.sin(G.t * 2 + p.x) * 0.5 + 0.5;
    const psp = portalSprite(p.r, ph > 0.5, !QP || !!QP.deco);
    if (psp) X.drawImage(psp.cv, p.x - psp.S / 2, p.y - psp.S / 2, psp.S, psp.S);
    if (!QP || QP.glow) { X.strokeStyle = '#8a6ad0'; X.lineWidth = 2;
    X.beginPath(); X.arc(p.x, p.y, p.r * 0.62, G.t, G.t + 4.2); X.stroke(); }
  });
  if (!_smPv) X.imageSmoothingEnabled = false;

  __rt = _rsec('A3', __rt);
  // 据点（上下左右四个圆形台基）：占地光圈 + 归属旗 + 占领进度 + 产桃
  G.points.forEach(p => {
    const owned = p.owner >= 0;
    const oc = owned ? TCOL[p.owner] : '#d9c9a2';
    // 半透明色串缓存（原来每帧拼 3 次字符串，白给 GC 添垃圾）
    if (!p._c || p._c.oc !== oc) p._c = { oc: oc, fill: owned ? TCOL[p.owner] + '24' : 'rgba(255,248,224,.10)', a33: oc + '33', a8: oc + 'a8' };
    const myTeam = G.heroes[0].team;
    // v374：地面色片 + 外发光 + 主环 = 预烘焙精灵（归属/档位变化才重建），每帧 1 次 drawImage 替代 5 次矢量调用
    const _ps = pointSpr(owned, p.owner, p.r, (!QP || QP.glow));
    X.drawImage(_ps.cv, p.x - _ps.S / 2, p.y - _ps.S / 2, _ps.S, _ps.S);
    if (!QP || QP.glow) {
      X.setLineDash([9, 13]); X.lineDashOffset = -G.t * 20;
      X.strokeStyle = p._c.a8; X.lineWidth = 2;
      X.beginPath(); X.arc(p.x, p.y, p.r - 22, 0, 6.283); X.stroke();
      X.setLineDash([]);
    }
    if (p.pulse > 0) {
      X.strokeStyle = oc; X.globalAlpha = p.pulse; X.lineWidth = 6;
      X.beginPath(); X.arc(p.x, p.y, p.r + 4 + (1 - p.pulse) * 22, 0, 6.283); X.stroke();
      X.globalAlpha = 1;
    }
    // 占领进度环（内圈顺时针长出来）
    for (const tm of [0, 1]) {
      if (p.owner === tm || p.prog[tm] <= 0.02) continue;
      X.beginPath(); X.arc(p.x, p.y, p.r - 14, -1.57, -1.57 + 6.283 * (p.prog[tm] / CFG.captTime));
      X.strokeStyle = TCOL[tm]; X.lineWidth = 8; X.stroke();
    }
    // 归属旗（白杆 + 阵色布条）；低档省掉旗面装饰（归属仍由台基颜色/主环/文字标出）
    if (!QP || QP.deco) {
      X.fillStyle = '#f3ead2'; X.fillRect(p.x - 2, p.y - 116, 4, 84);
      X.fillStyle = oc; X.beginPath();
      X.moveTo(p.x + 2, p.y - 116); X.lineTo(p.x + 30, p.y - 108); X.lineTo(p.x + 2, p.y - 98);
      X.closePath(); X.fill();
    }
    // 名称
    const label = owned ? (p.owner === myTeam ? '我方据点' : TNAME[p.owner] + '据点') : '中立据点';
    drawTxt(label, p.x, p.y + p.r + 10, 'bold 13px monospace', owned ? TCOL[p.owner] : '#ffeec8', 'rgba(0,0,0,.72)', 2.4);
    // 产桃：只显示倒计时，不再在据点上方画几颗像地上能捡的桃子（那是纯装饰，玩家会去捡）
    if (G.t >= CFG.treeOpen && owned) {
      const ready = !!(p.gold && !p.gold.picked);
      if (!ready) {
        const left = Math.max(0, Math.ceil(CFG.treeYield - p.tree.timer));
        X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(p.x - 30, p.y - 12, 60, 14);
        drawTxt('金桃 ' + left + 's', p.x, p.y, 'bold 10px monospace', '#ffd75e', '', 0, 'center');
      }
    }
  });

  // 符文光盘相对石座的居中微调：石座珠环圆心实测比锚点低约 4.5 世界像素、右约 0.5
  const RUNE_OX = 1.1, RUNE_OY = -1.4;
/* 贴图球心修正（世界px）：贴图内部「球心」相对贴图中心的偏移 × (60/192)。
   火符原抠图有两个问题：火焰盘整体偏左 17/192、右侧还把底座的紫色珠点环一起扣进来了，
   这两处已在贴图里修掉（rune_fire_v4：火焰盘重新居中 + 珠点换同图棕壳），因此火符不再需要额外位移。 */
const RUNE_FIX = {
  '火': [0, 0],
  '金': [0, 0], '木': [0, 0], '水': [0, 0], '土': [0, 0],
  _0: [0, 0]
};
  __rt = _rsec('B1', __rt);
  // 五行符点：地图上原版五行符底座的中央（底图自带底座贴图），符文就长在底座中心，30 秒一轮
  G.runePts.forEach(r => {
    if (r.x < vx0 - 90 || r.x > vx1 + 90 || r.y < vy0 - 90 || r.y > vy1 + 90) return;   // 屏幕外的符文点不画
    const info = RUNE_INFO[r.type];
    const bob = Math.sin(G.t * 3 + r.x * 0.05) * 1.4;
    if (r.pad) {
      // 原版底图在右上这个底座上盖了一块斜置金砖，这里补一块同风格石座把金砖盖掉，恢复成五行符底座
      const px = r.x + RUNE_OX, py = r.y + RUNE_OY, pw = 98, ph = 62;
      X.save();
      X.globalAlpha = 1; X.globalCompositeOperation = 'source-over';
      X.fillStyle = 'rgba(4,8,14,.30)';
      X.beginPath(); X.ellipse(px + 3, py + ph * 0.40, pw * 0.48, ph * 0.26, 0, 0, 6.2832); X.fill();
      // 石座两块渐变每帧重建很贵，按符文点缓存一次（坐标固定，渐变不变）
      let pg = r._pg;
      if (!pg) {
        pg = r._pg = X.createLinearGradient(0, py - ph / 2, 0, py + ph / 2);
        pg.addColorStop(0, '#23384a'); pg.addColorStop(.42, '#182633'); pg.addColorStop(1, '#0d1620');
      }
      X.fillStyle = pg;
      X.beginPath();
      X.moveTo(px - pw / 2 + 14, py - ph / 2);
      X.lineTo(px + pw / 2 - 14, py - ph / 2); X.quadraticCurveTo(px + pw / 2, py - ph / 2, px + pw / 2, py - ph / 2 + 14);
      X.lineTo(px + pw / 2, py + ph / 2 - 14); X.quadraticCurveTo(px + pw / 2, py + ph / 2, px + pw / 2 - 14, py + ph / 2);
      X.lineTo(px - pw / 2 + 14, py + ph / 2); X.quadraticCurveTo(px - pw / 2, py + ph / 2, px - pw / 2, py + ph / 2 - 14);
      X.lineTo(px - pw / 2, py - ph / 2 + 14); X.quadraticCurveTo(px - pw / 2, py - ph / 2, px - pw / 2 + 14, py - ph / 2);
      X.closePath(); X.fill();
      X.strokeStyle = 'rgba(212,166,86,.92)'; X.lineWidth = 2.5; X.stroke();
      let ig = r._ig;
      if (!ig) {
        ig = r._ig = X.createRadialGradient(px, py, 2, px, py, pw * 0.31);
        ig.addColorStop(0, '#111e29'); ig.addColorStop(1, '#060c12');
      }
      X.fillStyle = ig;
      X.beginPath(); X.ellipse(px, py + 2, pw * 0.30, ph * 0.26, 0, 0, 6.2832); X.fill();
      X.strokeStyle = 'rgba(212,166,86,.38)'; X.lineWidth = 1.5; X.stroke();
      X.fillStyle = 'rgba(228,188,106,.9)';
      for (const s of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        X.beginPath(); X.arc(px + s[0] * (pw / 2 - 10), py + s[1] * (ph / 2 - 8), 2.4, 0, 6.2832); X.fill();
      }
      X.restore();
    }
    X.save();
    X.globalCompositeOperation = 'lighter';
    // 符文地面光晕渐变也缓存（颜色只跟是否被取走有关，两种状态各一张）
    let gg = r.taken ? r._gg1 : r._gg0;
    if (!gg) {
      gg = X.createRadialGradient(r.x + RUNE_OX, r.y + 2, 2, r.x + RUNE_OX, r.y + 2, 30);
      gg.addColorStop(0, hexA(info.c, r.taken ? 0.08 : 0.40));
      gg.addColorStop(0.55, hexA(info.c, r.taken ? 0.02 : 0.14));
      gg.addColorStop(1, hexA(info.c, 0));
      if (r.taken) r._gg1 = gg; else r._gg0 = gg;
    }
    X.fillStyle = gg;
    X.beginPath(); X.ellipse(r.x + RUNE_OX, r.y + 2, 30, 15, 0, 0, 6.2832); X.fill();
    X.restore();
    if (r.taken) { return; }
    // 底图那块五行符石座（珠环）的圆心比 RUNE_DEF 的锚点略低一点点，
    // 直接按锚点画会显得符文歪在底座上沿，这里给光盘一个固定微调量（世界像素）
    const by = r.y + RUNE_OY + bob;
    // 贴图内部的球心并不在贴图正中：火符的红球偏左 8.5/192（≈2.66 世界px），
    // 其余四张偏差 <1px。这里按类型给一份画图位移，让「球心」而不是「贴图中心」压在底座凹槽心上。
    const RF = RUNE_FIX[r.type] || RUNE_FIX._0;
    // 原版符文光盘（从原图底座抠出，按五行染色），悬在底座正中央
    const ri = RUNE_IMGS[r.type];
    const RS = 60;   // 含外发光的总尺寸：核心≈16 世界px，正好坐在底座金属环内
    if (ri && ri.complete && ri.naturalWidth) {
      const rd = runeDiscSprite(r.type, ri) || ri;
      X.save();
      X.imageSmoothingEnabled = true; X.imageSmoothingQuality = 'low';
      X.translate(r.x + RUNE_OX + RF[0], by + RF[1]);
      if (r.rot) X.rotate(r.rot * Math.PI / 180);
      X.drawImage(rd, -RS / 2, -RS / 2, RS, RS);
      X.restore();
    } else {
      X.save(); X.translate(r.x + RUNE_OX + RF[0], by + RF[1]); X.rotate(Math.sin(G.t * 1.7 + r.x * 0.03) * 0.14);
      X.beginPath(); X.moveTo(0, -12); X.lineTo(9.5, 0); X.lineTo(0, 12); X.lineTo(-9.5, 0); X.closePath();
      X.fillStyle = 'rgba(12,9,20,.88)'; X.fill();
      X.strokeStyle = info.c; X.lineWidth = 2; X.stroke();
      X.restore();
    }
  });

  __rt = _rsec('B2', __rt);
  // 雷云已删除，这里只留缩圈
  X.save();
  if (G.ringR > 0) {
    X.beginPath(); X.rect(0, 0, WORLD, WORLD);
    X.arc(1200, 1200, G.ringR, 0, 6.283, true);
    X.fillStyle = 'rgba(70,50,110,0.30)'; X.fill('evenodd');
    X.beginPath(); X.arc(1200, 1200, G.ringR, 0, 6.283);
    X.strokeStyle = 'rgba(190,170,255,0.55)'; X.lineWidth = 8; X.stroke();
  }
  X.restore();

  // 野怪
  G.creeps.forEach(c => {
    if (c.dead) return;
    if (!inView(c.x, c.y)) return;
    const R = c.r;
    if (!QP || QP.shadows) { X.fillStyle = '#00000055';
    X.beginPath(); X.ellipse(c.x, c.y + R * 0.8, R * 0.8, R * 0.3, 0, 0, 6.283); X.fill(); }
    paintCreep(c, G.t);
    bar(c.x, c.y - (c.elite ? 62 : 34), c.elite ? 46 : 28, c.hp / c.maxHp, c.elite ? '#ffd479' : '#a7d86a');
    /* 被眩晕的野怪：头顶转小黄星，能看出它定住了 */
    if (c.buffs && c.buffs.stunT > 0) {
      const yy = c.y - (c.elite ? 72 : 44);
      X.fillStyle = '#ffe08a';
      for (let i = 0; i < 3; i++) {
        const a3 = G.t * 6 + i * 2.094;
        X.fillRect(c.x + Math.cos(a3) * 10 - 1.5, yy + Math.sin(a3) * 3.5 - 1.5, 3, 3);
      }
    }
  });

  // 地上的仙桃：小桃 +1 / 大桃 +5（直径是小桃 2 倍）/ 金桃 +70（据点产出，最大最亮）
  G.tokens.forEach(t => {
    if (!inView(t.x, t.y)) return;
    const tier = t.tier || 0;
    const u = peachUnit(t);   // 与碰撞半径 peachRadius 同源
    const bob = Math.sin(G.t * (tier >= 2 ? 2.4 : 4) + t.id) * (tier >= 2 ? 3 : 2);
    const fading = t.t < 3 && t.t > 0;
    X.globalAlpha = fading && Math.sin(G.t * 14) > 0 ? 0.35 : 1;
    if (!QP || QP.shadows) { X.fillStyle = 'rgba(0,0,0,.30)';
    X.beginPath(); X.ellipse(t.x, t.y + 2, u * 5.6, u * 2.1, 0, 0, 6.283); X.fill(); }
    if (tier >= 2) {
      const pr = 1 + Math.sin(G.t * 3 + t.id) * 0.06;
      X.strokeStyle = 'rgba(255,214,90,.55)'; X.lineWidth = 2;
      X.beginPath(); X.ellipse(t.x, t.y + 2, u * 6.2 * pr, u * 2.4 * pr, 0, 0, 6.283); X.stroke();
      // 蓄力进度：环上显示当前攒得最快的那位（各英雄自己计时）
      const hold = clamp((t.hold || 0) / CFG.goldHold, 0, 1);
      if (hold > 0.001) {
        X.strokeStyle = 'rgba(20,14,8,.55)'; X.lineWidth = 6;
        X.beginPath(); X.arc(t.x, t.y - 16, 26, 0, 6.283); X.stroke();
        X.strokeStyle = '#ffe27a'; X.lineWidth = 4;
        X.beginPath(); X.arc(t.x, t.y - 16, 26, -1.5708, -1.5708 + 6.283 * hold); X.stroke();
        drawTxt((CFG.goldHold * (1 - hold)).toFixed(1) + 's', t.x, t.y - 34, 'bold 10px monospace', '#fff7d6', '', 0, 'center');
      }
    }
    paintPeach(X, t.x, t.y - 2 + bob, u, tier >= 2 ? 'rgba(255,205,70,.75)' : tier === 1 ? 'rgba(255,120,150,.45)' : 'rgba(255,150,180,.28)', tier >= 2 ? PEACH_PAL_GOLD : null);
    X.globalAlpha = 1;
  });

  // 召唤物
  G.pets.forEach(p => {
    X.fillStyle = p.color; X.fillRect(p.x - 8, p.y - 8, 16, 16);
    X.fillStyle = '#20161a'; X.fillRect(p.x - 4, p.y - 4, 3, 3); X.fillRect(p.x + 2, p.y - 4, 3, 3);
    bar(p.x, p.y - 16, 18, p.hp / p.maxHp, p.color);
  });

  __rt = _rsec('C', __rt);
  let __ht = _rnow();   // v376：英雄段细分计时
  // 哮天犬（画在英雄之前：贴身跟随时不会被英雄挡住）
  G.heroes.forEach(h => { if (h.alive && h.dog && !(typeof heroHiddenFrom === 'function' && heroHiddenFrom(h, G.heroes[0]))) paintDog(h); });
  __ht = _rsec('H1', __ht);

  // 英雄（名字牌重叠淡出检测表：仅本帧已画、在视口内的名字牌）
  const __HL_RECTS = [];
  G.heroes.forEach(h => {
    /* v422：对本地玩家隐身的敌方英雄（非战斗躲进云里且不在同一朵云）整段不画：模型/血条/名牌/读条/狗 */
    if (typeof heroHiddenFrom === 'function' && heroHiddenFrom(h, G.heroes[0])) return;
    if (!h.alive) {
      h._runeImmUntil = 0; h._runeWoodUntil = 0; h._runeAtkUntil = 0; h._runeFxAt = -99;
      const sp = respawnPoint(h.team, h.deathX, h.deathY);
      if (inView(sp.x, sp.y)) {
        const pl = 0.5 + 0.5 * Math.sin(G.t * 5 + (h.seat || 0));
        X.save();
        X.globalAlpha = 0.35 + 0.25 * pl;
        X.fillStyle = TCOL[h.team];
        X.fillRect(sp.x - 10, sp.y - 10, 20, 20);
        X.globalAlpha = 0.55; X.strokeStyle = TCOL[h.team]; X.lineWidth = 2;
        X.strokeRect(sp.x - 14 - pl * 3, sp.y - 14 - pl * 3, 28 + pl * 6, 28 + pl * 6);
        X.restore();
        if (h.isPlayer) {
          drawTxt(Math.ceil(Math.max(0, h.respawnT)) + 's', sp.x, sp.y - 18, 'bold 11px monospace', '#ffe0a3', 'rgba(0,0,0,.72)', 3, 'center');
        }
      }
      /* 通用倒下动画：在阵亡地点以后仰→砸地→轻弹的方式躺倒，躺一会儿后渐隐；祥云不跟着倒 */
      const dx = (h.deathX !== undefined && h.deathX !== null) ? h.deathX : h.x;
      const dy = (h.deathY !== undefined && h.deathY !== null) ? h.deathY : h.y;
      const pose = heroDeathPose(h);
      if (pose.alpha > 0.01 && inView(dx, dy)) {
        const sc = heroVisScale(h), face = h.deathFace || h.face || 1, dir = h.deathFallDir || 1;
        const fallK = clamp((h.dieT || 0) / DEATH_FALL_T, 0, 1);
        const pivX = dx, pivY = dy + 2.5 * sc + pose.hop;
        // v395：移除英雄倒下时的地面影子
        X.save();
        X.globalAlpha = pose.alpha;
        X.translate(pivX, pivY);
        X.rotate(pose.rot);
        paintHero(X, heroArtRef(h), 0, -2.5 * sc, sc, face, 0, false, true, true);
        X.restore();
      }
      __ht = _rsec('H1', __ht);
      return;
    }
    const pop = Math.max(0, h.castPop || 0) / 0.26;
    const sc = heroVisScale(h) * (1 + 0.13 * pop);   // 外观缩放（碰撞半径 heroRadius 同源）
    if (!QP || QP.glow) { const _hl = haloRingSprite(h.team), _hk = sc / 1.62;
      X.drawImage(_hl.cv, h.x - _hl.W / 2 * _hk, h.y + 13 - _hl.H / 2 * _hk, _hl.W * _hk, _hl.H * _hk); }
    /* 小青·刀意：待发时身上泛着一层绿光，刚出刀时绿光骤亮 */
    if ((!QP || QP.glow) && h.def && h.def.id === 'qingshe' && h.def.pas && h.def.pas.k === 'dao') {
      const ready = (h.daoCd || 0) <= 0;
      const burst = Math.max(0, h.daoGlow || 0) / 0.55;
      const pu = 0.5 + 0.5 * Math.sin(G.t * (ready ? 3.4 : 6.2));
      const rad = 30 * (sc / 1.62) * (1 + 0.35 * burst);
      X.globalAlpha = 0.10 + 0.10 * pu + 0.32 * burst;
      X.drawImage(daoGlowSprite(), h.x - rad, h.y - 6 - rad, rad * 2, rad * 2);
      X.globalAlpha = 1;
    }
    if (h.buffs.immT > 0 && !(h._runeImmUntil > G.t)) {   // v400：金符有效期间改由金色弧月表现，不叠旧金圈
      X.strokeStyle = '#ffd479'; X.lineWidth = 3; X.globalAlpha = 0.8;
      X.beginPath(); X.arc(h.x, h.y - 8, 34, 0, 6.283); X.stroke(); X.globalAlpha = 1;
    }
    paintRuneAuraBack(X, h, sc, G.t);
    __ht = _rsec('H2', __ht);
    const flash = (h.hurtT > 0) ? Math.min(1, h.hurtT / 0.12) : (h.hp / h.maxHp < 0.3 && Math.sin(G.t * 20) > 0);   // v358：受击闪白（hurtT/0.12 强度）优先，其次残血闪烁
    paintFabaoIdle(X, h, sc, G.t);
    __ht = _rsec('H7', __ht);   // v379：法宝待机单独计时（原来和英雄本体混在「本体法宝」一项里）
    /* v385：仙鹤条图是 2×2 透明占位/未就绪时 craneBake() 返回 null，回退到下方本体绘制，避免模型消失 */
    if (h.craneT > 0 && craneBake()) paintCrane(X, h.x, h.y - 16 - Math.sin(G.t * 7) * 3, h.face, TCOL[h.team], G.t);
    else if (h.roll) {
      /* 巨灵滚滚：以身体中心为轴原地高速旋转（每秒 5 圈），外圈带三道旋转气流
         v393：本次滚动开始时锁定旋向/朝向 rollDir，滚动中左右转向不再让旋转方向与镜像来回翻转 */
      const rdir = h.rollDir || (h.face < 0 ? -1 : 1);
      const ang = (h.rollSpin || 0) * rdir;
      const pvx = h.x, pvy = h.y - 9.5 * sc;
      /* 脚下祥云不跟身体旋转：滚动状态（含减速期）直接不画祥云；v395 已移除英雄脚下影子 */
      X.save();
      X.translate(pvx, pvy); X.rotate(ang); X.translate(-pvx, -pvy);
      paintHero(X, heroArtRef(h), h.x, h.y, sc, rdir, G.t, flash, true, true);
      X.restore();
      X.save();
      X.lineCap = 'round';
      const rr0 = 13.5 * sc + 2;
      for (let k = 0; k < 4; k++) {
        const a0 = ang * 2.2 + k * 1.5708;
        X.strokeStyle = 'rgba(255,204,138,' + (0.88 - k * 0.18).toFixed(2) + ')';
        X.lineWidth = 3.4 - k * 0.65;
        X.beginPath(); X.arc(pvx, pvy, rr0 + (k % 3) * 3.4, a0, a0 + 1.35); X.stroke();
      }
      X.restore();
    }
    else {
      X.save();
      if (liushaInRiver(h)) X.globalAlpha = 0.46;   // 流沙河隐身：半透明身形
      if (typeof paintHeroAfterimage === 'function') paintHeroAfterimage(X, h, h.x, h.y, sc, h.face);
      paintHero(X, heroArtRef(h), h.x, h.y, sc, h.face, G.t, flash);
      X.restore();
    }
    paintRuneAuraFront(X, h, sc, G.t);
    __ht = _rsec('H3', __ht);
    paintYjPowerFire(X, h, sc);
    paintFabaoReady(X, h, sc, G.t);
    if (h.castT > 0) paintCast(X, h, G.t);
    // 普攻收招：出手瞬间的白色出招弧
    if (h.atkAnim > 0) {
      const k = 1 - h.atkAnim / ATK_ANIM;
      /* v384：三英雄普攻白弧按方向/左右手偏转；其他英雄或字段缺省走原水平弧 */
      let _sdir = -1;
      if (h.def && DIR_ATK_IDS[h.def.id] && h.actKey === 'atk' && h.actDir !== undefined) _sdir = h.actDir | 0;
      X.save(); X.globalAlpha = 0.55 * (1 - k);
      X.strokeStyle = '#fff8e0'; X.lineWidth = 3; X.lineCap = 'round';
      if (_sdir >= 0) {
        const _ssg = h.atkSign === 2 ? 2 : 1;
        let _ca = _sdir === 1 ? Math.PI / 2 : (_sdir === 2 ? -Math.PI / 2 : (h.face > 0 ? 0 : Math.PI));
        _ca += (_ssg === 2 ? 0.20 : -0.14) * (_sdir === 0 ? (h.face > 0 ? 1 : -1) : 1);
        const _half = 0.9 + k * 0.5;
        X.beginPath();
        X.arc(h.x + (_sdir === 0 ? h.face * 10 : 0), h.y - 8, 20 + k * 12, _ca - _half, _ca + _half);
        X.stroke();
      } else {
        X.beginPath();
        X.arc(h.x + h.face * 10, h.y - 8, 20 + k * 12,
          h.face > 0 ? -0.9 + k * 0.5 : 3.9 - k * 0.5,
          h.face > 0 ? 0.9 + k * 0.5 : 5.9 - k * 0.5);
        X.stroke();
      }
      X.restore();
    }
    paintFreezeBlock(X, h, sc);
    if ((h.buffs.stunT || 0) > 0 && (h.buffs.freezeT || 0) <= 0) paintStun(X, h, sc);      // 普通眩晕画星星；冻结由冰块虚影表现
    __ht = _rsec('H4', __ht);
    heroBar(h.x, h.y - 50, 54, h, h.team !== G.heroes[0].team);
    __ht = _rsec('H5', __ht);
    /* v377：名字 + 桃图标 + 符文徽章固定名牌精灵（1 次 drawImage），桃子数字走 txtSprite 短缓存 */
    const nm = heroHeadName(h);
    const numTxt = String(Math.floor(h.peaches));
    const _ns = (!QP || QP.nameStroke);
    const _u417 = (typeof uiSkinOn === 'function' && uiSkinOn());
    const _hl = headLabelSprite(nm, numTxt.length, h.rune, h.isPlayer, _ns, h.team !== G.heroes[0].team);
    let _hlA = 1;
    if (_hl) {
      const _lx = h.x - _hl.ox, _ly = h.y - 66 - _hl.oy;
      if (inView(h.x, h.y)) {
        const _la = _hl.W * _hl.H; let _ov = 0;
        for (let _ri = 0; _ri < __HL_RECTS.length; _ri++) {
          const _ro = __HL_RECTS[_ri];
          const _ix = Math.min(_lx + _hl.W, _ro.x1) - Math.max(_lx, _ro.x0);
          const _iy = Math.min(_ly + _hl.H, _ro.y1) - Math.max(_ly, _ro.y0);
          if (_ix > 2 && _iy > 2) { const _orr = (_ix * _iy) / Math.min(_la, _ro.area); if (_orr > _ov) _ov = _orr; }
        }
        /* Round17 尾巴：名字牌互相压住时，后画的那张按重叠面积淡出（玩家自己的始终不淡） */
        if (_ov > 0.08 && !h.isPlayer) _hlA = Math.max(0.20, 1 - _ov * 0.95);
        __HL_RECTS.push({ x0: _lx, y0: _ly, x1: _lx + _hl.W, y1: _ly + _hl.H, area: _la });
      }
      X.globalAlpha = _hlA;
      X.drawImage(_hl.cv, _lx, _ly, _hl.W, _hl.H);
      if (_u417) drawTxt(numTxt, h.x + _hl.numX, h.y - 66, cnNumCanvasFont(12, 'bold'), '#fff3d6', _ns ? 'rgba(0,0,0,.55)' : '', _ns ? 1.4 : 0, 'left');
      else drawTxt(numTxt, h.x + _hl.numX, h.y - 66, cnNumCanvasFont(13, 'bold'), '#fff3d6', _ns ? 'rgba(0,0,0,.8)' : '', _ns ? 2.5 : 0, 'left');
      X.globalAlpha = 1;
    } else {
      const _fs = _u417 ? 12 : 13;
      const _nf = cnCanvasFont(_fs, 'bold');
      const _nkey = nm + '|f' + ((typeof qualityFontKey === 'function') ? qualityFontKey() : ((typeof QUALITY !== 'undefined' && QUALITY.param && QUALITY.param.font === 0) ? 0 : 1)) + (_u417 ? '|u417' : '');
      let nmW = NAME_W_CACHE[_nkey];
      if (nmW === undefined) { X.font = _nf; nmW = NAME_W_CACHE[_nkey] = X.measureText(nm).width; }
      drawTxt(nm, h.x, h.y - 66, cnCanvasFont(_fs, 'bold'), h.isPlayer ? '#fff3d6' : '#ffffff',
        _ns ? (_u417 ? 'rgba(0,0,0,.55)' : 'rgba(0,0,0,.8)') : '', _ns ? (_u417 ? 1.4 : 3) : 0);
      const nameL = h.x - nmW / 2;
      let numW = NAME_W_CACHE['n:' + numTxt + (_u417 ? '|u417' : '')];
      if (numW === undefined) { X.font = cnNumCanvasFont(_fs, 'bold'); numW = NAME_W_CACHE['n:' + numTxt + (_u417 ? '|u417' : '')] = X.measureText(numTxt).width; }
      const numX = nameL - 3 - numW;
      drawTxt(numTxt, numX, h.y - 66, cnNumCanvasFont(_fs, 'bold'), '#fff3d6', _ns ? (_u417 ? 'rgba(0,0,0,.55)' : 'rgba(0,0,0,.8)') : '', _ns ? (_u417 ? 1.4 : 2.5) : 0, 'left');
      paintPeach(X, numX - 3 - (_u417 ? 5.5 : 6), h.y - 66, (_u417 ? 11 : 12) / PEACH_N, null);
      if (h.rune) paintRuneBadge(X, h.rune, h.x + nmW / 2 + 1 + (_u417 ? 7 : 7.5), h.y - 66 - (_u417 ? 5 : 5), _u417 ? 14 : 15);
    }
    // 金桃争夺：每人一条自己的进度（走动不清零），先满的拿走
    if (h.goldHold > 0.001 && h.goldTarget) {
      const gp = clamp(h.goldHold / CFG.goldHold, 0, 1);
      X.fillStyle = 'rgba(0,0,0,.62)'; X.fillRect(h.x - 21, h.y - 96, 42, 6);
      X.fillStyle = '#ffd75e'; X.fillRect(h.x - 20, h.y - 95, 40 * gp, 4);
      drawTxt((CFG.goldHold * (1 - gp)).toFixed(1), h.x, h.y - 99, 'bold 9px "DT UI Num",monospace', '#fff7d6', '', 0, 'center');
    }
    // 桃王
    if (G.king === h) {
      X.globalAlpha = _hlA;
      drawTxt('♛', h.x + ((_hl && _hl.crownX) ? _hl.crownX : 38), h.y - 68, '12px ' + ((typeof cnFontFamily === 'function') ? cnFontFamily() : '"DT UI CN",monospace'), '#ffd479', '', 0, 'center');
      X.globalAlpha = 1;
    }
    // 持符图标已统一画在名字右下方（见上），这里不再额外在英雄身上重复标注
    // 读条
    const ch = h.pick > 0 ? { p: 0.55, c: '#ffb0d0' } : (h.brew > 0 ? { p: h.brew / 1.6, c: '#ffd479' } : (h.portChan > 0 ? { p: h.portChan / 1.2, c: '#c9a6ff' } : null));
    if (ch) {
      X.fillStyle = 'rgba(0,0,0,.6)'; X.fillRect(h.x - 22, h.y - 64, 44, 6);
      X.fillStyle = ch.c; X.fillRect(h.x - 21, h.y - 113, 42 * clamp(ch.p, 0, 1), 4);
    }
    if ((h.buffs.bigT || 0) > 0) { X.fillStyle = '#ffd479'; X.fillRect(h.x + 26, h.y - 26, 5, 5); }
    if ((h.buffs.atkUp || 0) > 0) { X.fillStyle = '#ff9f1a'; X.fillRect(h.x + 26, h.y - 32, 5, 5); }
    if ((h.buffs.spdUp || 0) > 0) { X.fillStyle = '#6fd3ff'; X.fillRect(h.x + 26, h.y - 38, 5, 5); }
    if (h.isDummy) drawDummyBuffBar(X, h);   // v300 测试模式·金角木桩头顶状态栏（与左下角同排布）
    __ht = _rsec('H6', __ht);
  });

  __rt = _rsec('D1', __rt);
  // 后羿射日的锁定大圆圈
  if (G.ouyiMark && G.ouyiMark.target && G.ouyiMark.target.alive && !(typeof heroHiddenFrom === 'function' && heroHiddenFrom(G.ouyiMark.target, G.heroes[0]))) {
    const tg = G.ouyiMark.target, ph = (G.t * 1.5) % 1;
    X.save();
    X.strokeStyle = 'rgba(255,214,102,0.95)'; X.lineWidth = 4;
    X.beginPath(); X.arc(tg.x, tg.y, 54, 0, 6.283); X.stroke();
    X.strokeStyle = 'rgba(255,233,168,0.55)'; X.lineWidth = 2;
    X.beginPath(); X.arc(tg.x, tg.y, 54 + ph * 30, 0, 6.283); X.stroke();
    X.setLineDash([9, 11]); X.lineDashOffset = -G.t * 46;
    X.strokeStyle = '#ffe9a8'; X.lineWidth = 3;
    X.beginPath(); X.arc(tg.x, tg.y, 68, 0, 6.283); X.stroke();
    X.setLineDash([]);
    X.fillStyle = '#ffdf8a';
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + G.t * 0.8;
      const px = tg.x + Math.cos(a) * 54, py = tg.y + Math.sin(a) * 54;
      X.fillRect(px - 6, py - 1.5, 12, 3); X.fillRect(px - 1.5, py - 6, 3, 12);
    }
    drawTxt('锁定', tg.x, tg.y - 78, 'bold 11px monospace', '#ffe9a8', '', 0, 'center');
    X.restore();
  }

  // 子弹
  G.projs.forEach(p => {
    if (!inView(p.x, p.y)) return;
    if (p.shade) {
      // 金角·幻影：半透明的自身残影，拖着金光扑向最近的敌人
      const b = bakeBody(p.hid, p.hskin || 'default');
      const f = p.vx < 0 ? -1 : 1;
      X.save(); X.translate(p.x, p.y);
      X.globalAlpha = 0.24; X.fillStyle = '#ffcf6b';
      X.beginPath(); X.ellipse(0, 5, 25, 8, 0, 0, 6.283); X.fill();
      X.globalAlpha = 0.30;
      X.beginPath(); X.ellipse(0, -20, 20, 28, 0, 0, 6.283); X.fill();
      X.globalAlpha = 0.58; X.scale(f, 1);
      if (b) { const AH = 46, AW = AH * b.w / b.h; X.drawImage(b.cv, -AW / 2, 4 - AH, AW, AH); }
      X.restore();
      return;
    }
    if (p.sword) {
      // 金角·七星剑：一把飞剑，剑尖朝飞行方向（外观整体放大 1.45 倍，与加宽后的碰撞体积同步）
      const a = p.ang != null ? p.ang : Math.atan2(p.vy, p.vx);
      /* v402：飞剑 → 手绘 4 帧序列（high 2 / mid 1 / low 回退下面旧几何） */
      const _spl = (typeof projArtLevel === 'function') ? projArtLevel() : 0;
      const _spa = _spl >= 1 ? ((typeof projArtImg === 'function') ? projArtImg('sword') : null) : null;
      if (_spa) {
        const _S = 104, _fr = (Math.floor((G.t * 18 + p.x * 0.013)) & 3);
        X.save(); X.translate(p.x, p.y); X.rotate(a);
        if (_spl >= 2) {
          X.globalAlpha = 0.24;
          X.drawImage(_spa, ((_fr + 3) & 3) * 128, 0, 128, 128, -_S * 0.74, -_S * 0.46, _S * 0.88, _S * 0.88);
          X.globalAlpha = 1;
        }
        X.drawImage(_spa, _fr * 128, 0, 128, 128, -_S * 0.5, -_S * 0.5, _S, _S);
        X.restore();
        return;
      }
      X.save(); X.translate(p.x, p.y); X.rotate(a); X.scale(1.45, 1.45);
      X.globalAlpha = 0.20; X.fillStyle = p.color;
      X.beginPath(); X.ellipse(-30, 0, 44, 9, 0, 0, 6.283); X.fill();
      X.globalAlpha = 1;
      X.fillStyle = '#eaf4ff';
      X.beginPath(); X.moveTo(30, 0); X.lineTo(8, -4.5); X.lineTo(-18, -3); X.lineTo(-18, 3); X.lineTo(8, 4.5); X.closePath(); X.fill();
      X.fillStyle = p.color; X.fillRect(-23, -9, 4, 18); X.fillRect(-36, -2, 13, 4);
      X.fillStyle = '#fff6cc'; X.fillRect(-36, -2, 13, 1.6);
      X.globalAlpha = 0.5; X.fillStyle = '#bfe4ff';
      X.beginPath(); X.moveTo(30, 0); X.lineTo(6, -1.6); X.lineTo(6, 1.6); X.closePath(); X.fill();
      X.restore();
      return;
    }
    if (p.halb) {
      // 二郎神普攻：平刺出去的战戟 / 长剑（长 80、宽 60，沿朝向直着捅，不转）
      const ha = p.ang != null ? p.ang : Math.atan2(p.vy, p.vx);
      const frost = p.halb === 2, fire = p.halb === 3;
      const hl = (p.len || 80) / 2;                  // 武器半长（世界单位）
      X.save(); X.translate(p.x, p.y); X.rotate(ha);
      X.globalAlpha = fire ? 0.22 : 0.13; X.fillStyle = frost ? '#9fe4ff' : (fire ? '#ff6a2a' : '#ffdf9a');
      X.beginPath(); X.ellipse(-4, 0, hl * 0.8, hl * 0.5, 0, 0, 6.283); X.fill();
      /* 枪尾拖出两道平行余光，读感是“捅”，不是“扔” */
      X.globalAlpha = 0.35; X.strokeStyle = frost ? '#bfe9ff' : (fire ? '#ffb066' : '#ffe6ad'); X.lineWidth = 2;
      X.beginPath(); X.moveTo(-hl - 4, -10); X.lineTo(-hl * 0.3, -10); X.moveTo(-hl - 4, 10); X.lineTo(-hl * 0.3, 10); X.stroke();
      X.globalAlpha = 1;
      X.fillStyle = frost ? '#8fc6e0' : (fire ? '#7a2f16' : '#8a6a3c');
      X.fillRect(-hl, -2.6, hl * 2, 5.2);
      X.fillStyle = frost ? '#eaf7ff' : (fire ? '#ff8a3d' : '#c9a86a');
      X.fillRect(-hl, -2.6, hl * 2, 1.9);
      X.fillStyle = frost ? '#eaffff' : (fire ? '#ffe2a3' : '#f6ebcd');
      X.beginPath(); X.moveTo(hl, 0); X.lineTo(hl * 0.62, -13); X.lineTo(hl * 0.46, 0); X.lineTo(hl * 0.62, 13); X.closePath(); X.fill();
      X.fillStyle = frost ? '#9fe4ff' : (fire ? '#ff7a2a' : '#d9b877');
      X.beginPath(); X.moveTo(-hl + 3, -3.4); X.lineTo(-hl - 4, 0); X.lineTo(-hl + 3, 3.4); X.closePath(); X.fill();
      if (frost || fire) {
        X.globalAlpha = 0.55; X.strokeStyle = frost ? '#dff6ff' : '#ffd08a'; X.lineWidth = 1.8;
        X.beginPath(); X.arc(0, 0, 26 + Math.sin(G.t * 12) * 3, 0, 6.283); X.stroke();
        X.globalAlpha = 1;
      }
      X.restore();
      return;
    }
    if (p.peach) {
      // 野怪丢出的桃子：小桃/大桃，边飞边转
      const u = p.peach === 2 ? 2.4 : 1.7;   // 精英大桃体积降 30%（3.4 → 2.4）
      const spin = Math.sin(G.t * 12 + p.x * 0.01) * 0.25;
      X.save(); X.translate(p.x, p.y); X.rotate(spin);
      X.globalAlpha = 0.28; X.fillStyle = p.color;
      X.beginPath(); X.ellipse(0, u * 1.4, u * 3.4, u * 1.1, 0, 0, 6.283); X.fill();
      X.globalAlpha = 1;
      paintPeach(X, 0, 0, u, p.peach === 2 ? 'rgba(255,120,150,.5)' : 'rgba(255,160,190,.35)');
      X.restore();
      return;
    }
    if (p.bird) {
      const ang = Math.atan2(p.vy, p.vx);
      X.save(); X.translate(p.x, p.y); X.rotate(ang);
      X.globalAlpha = 0.30; X.fillStyle = '#ffd166';
      X.beginPath(); X.ellipse(-32, 0, 40, 11, 0, 0, 6.283); X.fill();
      X.globalAlpha = 1;
      X.fillStyle = '#ffb84d';
      X.beginPath(); X.moveTo(2, 0); X.lineTo(-22, -22); X.lineTo(10, -5); X.closePath(); X.fill();
      X.beginPath(); X.moveTo(2, 0); X.lineTo(-22, 22); X.lineTo(10, 5); X.closePath(); X.fill();
      X.fillStyle = '#ffe9a8'; X.beginPath(); X.ellipse(0, 0, 20, 9, 0, 0, 6.283); X.fill();
      X.fillStyle = '#ff7a3d';
      X.beginPath(); X.moveTo(16, -3); X.lineTo(30, 0); X.lineTo(16, 3); X.closePath(); X.fill();
      X.fillStyle = '#ffd166'; X.fillRect(-30, -2, 12, 4);
      X.restore();
      return;
    }
    if (p.sheep) {
      /* 羊力大仙·恶羊吞虎：一颗追踪的羊头（卷角 + 白毛 + 竖瞳），头朝飞行方向 */
      const ang = Math.atan2(p.vy, p.vx);
      X.save(); X.translate(p.x, p.y); X.rotate(ang);
      X.globalAlpha = 0.26; X.fillStyle = p.color;
      X.beginPath(); X.ellipse(-22, 0, 34, 11, 0, 0, 6.283); X.fill();
      X.globalAlpha = 1;
      // 卷角（左右各一只，像羊角盘起来）
      for (const sy of [-1, 1]) {
        X.save(); X.translate(-2, sy * 12);
        X.strokeStyle = '#d9b877'; X.lineWidth = 5; X.lineCap = 'round';
        X.beginPath(); X.arc(0, sy * 2, 7, sy > 0 ? -0.4 : 0.4, sy > 0 ? 3.6 : 2.7); X.stroke();
        X.strokeStyle = '#f6ebcd'; X.lineWidth = 2; X.stroke();
        X.restore();
      }
      // 白毛脸
      X.fillStyle = '#f4f1ea';
      X.beginPath(); X.ellipse(0, 0, 15, 12, 0, 0, 6.283); X.fill();
      X.fillStyle = '#e2dccf';
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256 + 0.3;
        X.beginPath(); X.arc(Math.cos(a) * 9 - 2, Math.sin(a) * 8, 4.6, 0, 6.283); X.fill();
      }
      // 长脸 + 竖瞳
      X.fillStyle = '#fbf8f2';
      X.beginPath(); X.ellipse(7, 0, 11, 9, 0, 0, 6.283); X.fill();
      X.fillStyle = '#2a2320';
      X.beginPath(); X.ellipse(9.5, -4.2, 2.4, 3.4, 0, 0, 6.283); X.fill();
      X.beginPath(); X.ellipse(9.5, 4.2, 2.4, 3.4, 0, 0, 6.283); X.fill();
      X.fillStyle = '#ffe9a8';
      X.fillRect(9, -5, 1, 1.6); X.fillRect(9, 3.4, 1, 1.6);
      // 鼻头
      X.fillStyle = '#c98b8b';
      X.beginPath(); X.ellipse(16.5, 0, 3.2, 2.4, 0, 0, 6.283); X.fill();
      X.restore();
      X.globalAlpha = 1;
      return;
    }
    /* v402：普攻箭弹道 → 手绘 4 帧序列（high 2 drawImage / mid 1 / low 0 回退几何） */
    if (p.basic && !p.poop && !p.isRune && !p.peach && !p.bird && !p.sheep && !p.sword && !p.halb && !isPoopProj(p)) {
      const _pl = (typeof projArtLevel === 'function') ? projArtLevel() : 0;
      const _pa = _pl >= 1 ? ((typeof projArtImg === 'function') ? projArtImg('arrow') : null) : null;
      if (_pa) {
        const _ang = Math.atan2(p.vy || 0, p.vx || 0);
        const _S = Math.max(34, (p.r || 6) * 4.6);
        const _fr = (Math.floor((G.t * 16 + p.x * 0.028 + p.y * 0.011)) & 3);
        X.save(); X.translate(p.x, p.y); X.rotate(_ang);
        if (_pl >= 2) {
          /* high：拖后 7px 的淡余像，强化飞行速度感（第 2 次 drawImage） */
          X.globalAlpha = 0.22;
          X.drawImage(_pa, ((_fr + 3) & 3) * 128, 0, 128, 128, -_S * 0.86, -_S * 0.5, _S * 0.92, _S * 0.92);
          X.globalAlpha = 1;
        }
        X.drawImage(_pa, _fr * 128, 0, 128, 128, -_S * 0.5, -_S * 0.5, _S, _S);
        X.restore();
        return;
      }
    }
    // 弹道拖尾（低档只画弹体本体，省两次描边）
    const sp = Math.hypot(p.vx || 0, p.vy || 0);
    if (sp > 1 && (!QP || QP.trail)) {
      const ux = p.vx / sp, uy = p.vy / sp, L = 22 + p.r * 2.6;
      X.save(); X.lineCap = 'round';
      X.strokeStyle = p.color; X.globalAlpha = 0.22; X.lineWidth = p.r * 1.5;
      X.beginPath(); X.moveTo(p.x - ux * L, p.y - uy * L); X.lineTo(p.x, p.y); X.stroke();
      X.globalAlpha = 0.55; X.lineWidth = Math.max(1.5, p.r * 0.55);
      X.beginPath(); X.moveTo(p.x - ux * L * 0.5, p.y - uy * L * 0.5); X.lineTo(p.x, p.y); X.stroke();
      X.restore();
    }
    if (isPoopProj(p)) {
      /* 土符：一坨💩（表情字形；略微左右晃动，保持抛物的活感；颜色/高光由表情自带） */
      const wob = Math.sin(G.t * 9 + p.x * 0.045) * 0.22;
      X.save();
      X.translate(p.x, p.y);
      X.rotate(wob);
      X.globalAlpha = 0.30; X.fillStyle = '#4a2c12';
      X.beginPath(); X.ellipse(0, 12, 15, 4.2, 0, 0, 6.2832); X.fill();
      X.globalAlpha = 1;
      X.font = '32px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji","EmojiOne Color",sans-serif';
      X.textAlign = 'center'; X.textBaseline = 'middle';
      X.fillStyle = '#5a3418';
      X.fillText('💩', 0, -2);
      X.restore();
      return;
    }
    X.fillStyle = p.color;
    X.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r);
    X.globalAlpha = 0.4; X.fillRect(p.x - p.r, p.y - 1.5, p.r * 2, 3); X.globalAlpha = 1;
    // 弹头高光，弹速快了也能看清
    X.fillStyle = 'rgba(255,255,255,.75)';
    X.fillRect(p.x - p.r / 4, p.y - p.r / 4, Math.max(1.5, p.r / 3), Math.max(1.5, p.r / 3));
  });

        // 羊力大仙·火球：明亮火球带头，三条错开的火团链拖出蓬松火尾（互相叠住，没有硬边）
  if (G.balls && G.balls.length) G.balls.forEach(b => {
    const rr = b.r, tt = G.t;
    // 地面光晕：不跟着转，始终横躺在地上
    X.globalAlpha = 0.18; X.fillStyle = '#ff7a1e';
    X.beginPath(); X.ellipse(b.x, b.y + rr * 0.7, rr * 1.9, rr * 0.5, 0, 0, 6.283); X.fill();
    X.globalAlpha = 1;
    /* v402：火球 → 手绘 4 帧序列（high 2 / mid 1 / low 回退下面的旧火团链几何） */
    const _bl = (typeof projArtLevel === 'function') ? projArtLevel() : 0;
    const _bfb = _bl >= 1 ? ((typeof projArtImg === 'function') ? projArtImg('fireball') : null) : null;
    if (_bfb) {
      const _S = rr * 4.9, _fr = (Math.floor(tt * 14 + b.x * 0.02)) & 3;
      X.save(); X.translate(b.x, b.y); X.rotate(Math.atan2(b.vy, b.vx));
      if (_bl >= 2) {
        X.save(); X.globalAlpha = 0.30; X.drawImage(_bfb, ((_fr + 3) & 3) * 128, 0, 128, 128, -_S * 0.88, -_S * 0.5, _S, _S); X.restore();
      }
      X.drawImage(_bfb, _fr * 128, 0, 128, 128, -_S * 0.594, -_S * 0.5, _S, _S);
      X.restore();
      return;
    }
    // 尾迹：球碾过的地方留一串还在烧的火，越老越矮越淡（三层叠加出蓬松感，纯色避免低端机吃渐变）
    if (b.tr && b.tr.length) {
      for (let i = 0; i < b.tr.length; i++) {
        const g = b.tr[i], k = clamp(g.t / (g.t0 || 0.5), 0, 1);
        const flick = 0.84 + 0.16 * Math.sin(tt * 24 + g.x * 0.13 + i);
        const hh = g.r * (1.5 + 0.7 * k) * flick;
        const wob = Math.sin(tt * 9 + i * 1.7) * g.r * 0.16;
        X.globalAlpha = 0.34 * k; X.fillStyle = '#e8541a';
        X.beginPath(); X.ellipse(g.x, g.y - hh * 0.16, g.r * 1.0, hh * 0.36, 0, 0, 6.283); X.fill();
        X.globalAlpha = 0.52 * k; X.fillStyle = '#ff8f2a';
        X.beginPath(); X.ellipse(g.x + wob * 0.5, g.y - hh * 0.34, g.r * 0.66, hh * 0.42, 0, 0, 6.283); X.fill();
        X.globalAlpha = 0.68 * k; X.fillStyle = '#ffd35f';
        X.beginPath(); X.ellipse(g.x + wob, g.y - hh * 0.5, g.r * 0.32, hh * 0.3, 0, 0, 6.283); X.fill();
      }
      X.globalAlpha = 1;
    }
    X.save();
    X.translate(b.x, b.y);
    X.rotate(Math.atan2(b.vy, b.vx));             // 让「+x」永远是前进方向
    const mix = (c1, c2, k) => 'rgb(' + Math.round(c1[0] + (c2[0] - c1[0]) * k) + ','
      + Math.round(c1[1] + (c2[1] - c1[1]) * k) + ',' + Math.round(c1[2] + (c2[2] - c1[2]) * k) + ')';
    // 一条火团链：从头部往后一串紧密重叠的圆团，越往后越小越淡，还带一点上下摆动
    const chain = (lenMul, baseR, off, ph, al, c1, c2, c3) => {
      const CN = QP ? QP.chainN : 12;
      for (let i = CN; i >= 1; i--) {
        const u = i / CN;
        const px = -rr * (0.22 + u * lenMul);
        const py = off * rr * Math.sin(u * 2.6 + ph) + Math.sin(tt * 8 + u * 5.2 + ph) * rr * 0.20 * u;
        const rad = rr * (baseR * Math.pow(1 - u, 0.72) + 0.04);
        X.globalAlpha = al * Math.pow(1 - u, 0.5);
        X.fillStyle = u < 0.4 ? mix(c1, c2, u / 0.4) : mix(c2, c3, (u - 0.4) / 0.6);
        X.beginPath(); X.ellipse(px, py, rad, rad * 0.9, 0, 0, 6.283); X.fill();
      }
      X.globalAlpha = 1;
    };
    // 1) 外圈暗红火尾（最长最淡）
    chain(3.9, 0.95, 0.30, 0.0, 0.42, [255, 150, 40], [214, 74, 14], [150, 28, 4]);
    // 2) 中层橙红火尾
    chain(3.3, 0.80, -0.26, 2.2, 0.80, [255, 196, 82], [255, 118, 22], [196, 52, 8]);
    // 3) 内层亮黄火尾（最短最亮）
    chain(2.4, 0.62, 0.10, 4.1, 0.95, [255, 246, 176], [255, 198, 74], [255, 142, 30]);
    // 4) 贴轴的亮芯：一条细而亮的火线
    chain(1.5, 0.26, 0.0, 1.1, 0.9, [255, 254, 232], [255, 236, 160], [255, 190, 70]);
    // 4.5) 外圈跳动的火舌：贴球边缘一圈，长短各自抖，像真火在往外卷
    const base0 = rr * 0.86;
    const FN = QP ? QP.flameN : 16;
    for (let k = 0; k < FN; k++) {
      const a0 = k / FN * 6.283 + tt * 1.1;
      const wob = 0.5 + 0.5 * Math.sin(tt * 21 + k * 2.31);
      const len = rr * (0.24 + 0.62 * wob);
      const sway = Math.sin(tt * 15 + k * 1.7) * 0.22;
      const bx1 = Math.cos(a0 - 0.24), by1 = Math.sin(a0 - 0.24);
      const bx2 = Math.cos(a0 + 0.24), by2 = Math.sin(a0 + 0.24);
      const tx = Math.cos(a0 + sway) * (base0 + len), ty = Math.sin(a0 + sway) * (base0 + len);
      X.globalAlpha = 0.22 + 0.36 * wob;
      X.fillStyle = k % 2 ? '#ff9a2e' : '#ffc451';
      X.beginPath();
      X.moveTo(bx1 * base0, by1 * base0);
      X.quadraticCurveTo(Math.cos(a0 - 0.1) * (base0 + len * 0.75), Math.sin(a0 - 0.1) * (base0 + len * 0.75), tx, ty);
      X.quadraticCurveTo(Math.cos(a0 + 0.13) * (base0 + len * 0.55), Math.sin(a0 + 0.13) * (base0 + len * 0.55), bx2 * base0, by2 * base0);
      X.closePath(); X.fill();
    }
    X.globalAlpha = 1;
    // 5) 火球本体：暖白核 → 明黄 → 橙，外缘留一道亮橙收边
    const br2 = 1 + Math.sin(tt * 19) * 0.03;
    const _fr = rr * 0.98 * br2;
    X.drawImage(bigFireSprite(), -_fr, -_fr, _fr * 2, _fr * 2);
    // 6) 火星：沿尾巴往后飘
    X.fillStyle = '#ffe6a6';
    const SPKN = QP ? Math.max(2, Math.round(QP.sparkN)) : 6;
    for (let k = 0; k < SPKN; k++) {
      const u = (tt * 1.7 + k * 0.17) % 1;
      X.globalAlpha = (1 - u) * 0.7;
      const ex = -rr * (0.9 + u * 3.3), ey = Math.sin(tt * 7 + k * 2.3) * rr * (0.5 + u * 1.0);
      X.beginPath(); X.arc(ex, ey, Math.max(1.3, rr * 0.11 * (1 - u * 0.4)), 0, 6.283); X.fill();
    }
    X.globalAlpha = 1;
    X.restore();
    X.globalCompositeOperation = 'source-over';
  });

  /* 火球的火星 / 烟 / 地上残火（纯表现） */
  if (G.fireP && G.fireP.length) {
    X.save();
    for (let i = 0; i < G.fireP.length; i++) {
      const p = G.fireP[i], k = clamp(p.t / p.t0, 0, 1);
      if (p.kind === 'smoke') {
        X.globalAlpha = 0.15 * k;
        X.fillStyle = '#6d5b52';
        X.beginPath(); X.arc(p.x, p.y, p.r * (1.35 - k * 0.35), 0, 6.283); X.fill();
      } else if (p.kind === 'patch') {
        // 残火：一簇跳动的小火团（圆形叠出来，没有硬边），越老越小越淡
        const hh = p.r * (1.05 + 0.3 * Math.sin(G.t * 13 + p.seed));
        for (let j = 0; j < 6; j++) {
          const a = p.seed + j * 1.93;
          const ox = Math.cos(a + G.t * 2.1) * p.r * 0.55;
          const oy = -Math.abs(Math.sin(a * 1.3 + G.t * 3.1)) * hh * 0.6;
          const rad = p.r * (0.3 + 0.2 * Math.abs(Math.sin(a * 2.1 + G.t * 4.3)));
          X.globalAlpha = (0.46 + 0.26 * Math.sin(a + G.t * 6)) * k;
          X.fillStyle = j % 2 ? '#ffb43c' : '#ff7a22';
          X.beginPath(); X.arc(p.x + ox, p.y + oy - p.r * 0.22, rad, 0, 6.283); X.fill();
        }
        X.globalAlpha = 0.85 * k;
        X.fillStyle = '#ffe28a';
        X.beginPath(); X.arc(p.x, p.y - p.r * 0.22, p.r * 0.28, 0, 6.283); X.fill();
      } else {
        X.globalAlpha = 0.9 * k;
        X.fillStyle = k > 0.55 ? '#fff3b8' : (k > 0.25 ? '#ffab34' : '#e8541a');
        X.beginPath(); X.arc(p.x, p.y, p.r * (0.45 + k * 0.75), 0, 6.283); X.fill();
      }
    }
    X.globalAlpha = 1;
    X.restore();
  }

// 区域：双层反向旋转符文环 + 中心脉动
  G.zones.forEach(z => {
    if (z.liusha) {
      /* 流沙大王·流沙河：原版沙流贴图双层旋卷 + 金色边环 + 内旋沙粒 */
      const lifeA = clamp(z.life / 0.8, 0, 1);
      const growA = clamp((z.maxLife - z.life) / 0.35, 0, 1);
      X.save();
      X.globalAlpha = lifeA;
      X.beginPath(); X.arc(z.x, z.y, z.r, 0, 6.283); X.clip();
      const gs = X.createRadialGradient(z.x, z.y, 6, z.x, z.y, z.r);
      gs.addColorStop(0, 'rgba(70,44,12,0.88)');
      gs.addColorStop(0.55, 'rgba(155,106,36,0.78)');
      gs.addColorStop(0.86, 'rgba(214,166,74,0.62)');
      gs.addColorStop(1, 'rgba(242,206,124,0.30)');
      X.fillStyle = gs; X.beginPath(); X.arc(z.x, z.y, z.r, 0, 6.283); X.fill();
      const s1 = LIUSHA_IMG.sand1, s2 = LIUSHA_IMG.sand2;
      if (s1 && s1.complete && s1.naturalWidth) {
        X.save(); X.translate(z.x, z.y); X.rotate(G.t * 0.55);
        X.globalAlpha = lifeA * 0.72;
        const S1 = z.r * 2.25; X.drawImage(s1, -S1 / 2, -S1 / 2, S1, S1);
        X.restore();
      }
      if (s2 && s2.complete && s2.naturalWidth) {
        X.save(); X.translate(z.x, z.y); X.rotate(-G.t * 0.34);
        X.globalAlpha = lifeA * 0.58;
        const S2 = z.r * 1.75; X.drawImage(s2, -S2 / 2, -S2 / 2, S2, S2);
        X.restore();
      }
      /* 内旋流沙线 */
      X.globalAlpha = lifeA * 0.55; X.strokeStyle = '#ffe6a8'; X.lineWidth = 1.6; X.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        X.beginPath();
        for (let j = 0; j <= 18; j++) {
          const u = j / 18, ang = G.t * 1.5 + arm * 2.094 + u * 2.5, rr = z.r * (0.12 + u * 0.82);
          const px = z.x + Math.cos(ang) * rr, py = z.y + Math.sin(ang) * rr * 0.92;
          j ? X.lineTo(px, py) : X.moveTo(px, py);
        }
        X.stroke();
      }
      /* 飞卷沙粒 */
      for (let i = 0; i < 16; i++) {
        const sd = i * 2.399963, ph = (G.t * (0.45 + (i % 4) * 0.08) + i * 0.173) % 1;
        const ang = G.t * 0.9 + sd + ph * 2.1, rr = z.r * (0.14 + ph * 0.78);
        X.globalAlpha = lifeA * (1 - ph) * 0.85; X.fillStyle = i % 2 ? '#ffe7ae' : '#c8933e';
        X.beginPath(); X.arc(z.x + Math.cos(ang) * rr, z.y + Math.sin(ang) * rr * 0.92, 1.3 + (i % 3) * 0.7, 0, 6.283); X.fill();
      }
      X.restore();
      /* 外环 */
      X.save();
      X.globalAlpha = lifeA * 0.92; X.strokeStyle = '#f7d98c'; X.lineWidth = 3.2;
      X.beginPath(); X.arc(z.x, z.y, z.r, 0, 6.283); X.stroke();
      X.globalAlpha = lifeA * 0.55; X.strokeStyle = '#c78d32'; X.lineWidth = 2;
      X.setLineDash([10, 12]); X.lineDashOffset = -G.t * 40;
      X.beginPath(); X.arc(z.x, z.y, z.r * 0.92, 0, 6.283); X.stroke();
      X.setLineDash([]);
      X.globalAlpha = lifeA * growA * 0.65;
      X.strokeStyle = '#fff1c4'; X.lineWidth = 2;
      X.beginPath(); X.arc(z.x, z.y, z.r * 0.78, 0, 6.283); X.stroke();
      X.restore();
      return;
    }
    X.globalAlpha = clamp(z.life / 1.5, 0, 0.5);
    X.fillStyle = z.color;
    X.beginPath(); X.arc(z.x, z.y, z.r, 0, 6.283); X.fill();
    X.globalAlpha = 0.18 + 0.12 * Math.sin(G.t * 8);
    X.beginPath(); X.arc(z.x, z.y, z.r * 0.45, 0, 6.283); X.fill();
    X.globalAlpha = 1;
    X.strokeStyle = z.color; X.lineWidth = 2;
    X.beginPath(); X.arc(z.x, z.y, z.r * (0.7 + Math.sin(G.t * 6) * 0.06), 0, 6.283); X.stroke();
    X.setLineDash([9, 11]); X.lineDashOffset = -G.t * 34;
    X.globalAlpha = 0.8;
    X.beginPath(); X.arc(z.x, z.y, z.r * (0.94 + Math.sin(G.t * 5) * 0.03), 0, 6.283); X.stroke();
    X.setLineDash([]); X.lineDashOffset = 0;
    X.globalAlpha = 1;
  });

  /* 流沙大王·怨骨念珠：环绕 3~4 颗；命中非英雄后钉在目标处持续绞杀 */
  if (G.liushaPearls && G.liushaPearls.length) G.liushaPearls.forEach(p => {
    const pulse = 1 + 0.08 * Math.sin(G.t * 12 + (p.idx || 0));
    if (p.stuck) {
      X.save(); X.globalAlpha = 0.24 + 0.08 * Math.sin(G.t * 16);
      X.fillStyle = '#c89438'; X.beginPath(); X.arc(p.x, p.y, p.dotR || 22, 0, 6.283); X.fill();
      X.globalAlpha = 0.8; X.strokeStyle = '#ffe6a8'; X.lineWidth = 2;
      X.setLineDash([6, 7]); X.lineDashOffset = -G.t * 50;
      X.beginPath(); X.arc(p.x, p.y, (p.dotR || 22) * 0.86, 0, 6.283); X.stroke();
      X.setLineDash([]); X.restore();
    }
    X.save();
    X.translate(p.x, p.y); X.rotate(G.t * 3.2 + (p.idx || 0));
    const R = (p.r || 20) * 0.62 * pulse;
    const gr = X.createRadialGradient(-R * 0.25, -R * 0.3, 1, 0, 0, R * 1.55);
    gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.45, '#f1ddb0'); gr.addColorStop(1, 'rgba(200,148,56,0)');
    X.globalAlpha = 0.9; X.fillStyle = gr;
    X.beginPath(); X.arc(0, 0, R * 1.55, 0, 6.283); X.fill();
    X.globalAlpha = 0.96; X.fillStyle = '#ead7ae';
    X.beginPath(); X.arc(0, 0, R, 0, 6.283); X.fill();
    X.strokeStyle = '#9b6b24'; X.lineWidth = 1.8; X.stroke();
    X.fillStyle = '#4b3415';
    X.beginPath(); X.arc(-R * 0.32, -R * 0.18, R * 0.18, 0, 6.283); X.arc(R * 0.32, -R * 0.18, R * 0.18, 0, 6.283); X.fill();
    X.beginPath(); X.moveTo(-R * 0.36, R * 0.42); X.lineTo(0, R * 0.14); X.lineTo(R * 0.36, R * 0.42); X.strokeStyle = '#6a4a1c'; X.lineWidth = 1.5; X.stroke();
    X.restore();
  });

  // 白象王：象鼻光束、旋枪、连击残影
  if (typeof drawBaixiangWorld === 'function') drawBaixiangWorld(X);
  if (typeof drawXblWorld === 'function') drawXblWorld(X);

  // v299 红孩儿·真火灵弹：原版素材的火球飞行/落地燃烧 + 爆炸时间线（不再手绘黑球）
  if (G.casts && G.casts.length) G.casts.forEach(c => {
    if (c.kind === 'bomb' && !c.done) hhBombDraw(X, c);
  });
  if (G.hhBooms && G.hhBooms.length) G.hhBooms.forEach(b => hhBoomDraw(X, b));

  // 羊力大仙·发球：飞向落点的能量圆环
  if (G.casts && G.casts.length) G.casts.forEach(c => {
    if (c.kind !== 'ring' || c.done) return;
    const u = 1 - clamp(c.t / c.total, 0, 1);
    const px = c.sx + (c.ex - c.sx) * u, py = c.sy + (c.ey - c.sy) * u;
    X.save(); X.translate(px, py); X.rotate(G.t * 7);
    X.globalAlpha = 0.9; X.strokeStyle = c.data.color; X.lineWidth = 3.2;
    X.beginPath(); X.arc(0, 0, 15, 0, 6.283); X.stroke();
    X.globalAlpha = 0.42; X.setLineDash([6, 8]); X.lineDashOffset = -G.t * 44;
    X.beginPath(); X.arc(0, 0, 22, 0, 6.283); X.stroke();
    X.setLineDash([]);
    X.globalAlpha = 0.55; X.fillStyle = c.data.color;
    X.beginPath(); X.arc(0, 0, 6, 0, 6.283); X.fill();
    X.restore();
    X.globalAlpha = 1;
  });

  // 小青：飞行中的毒蛇（起点 → 落点插值，身体波浪摆动）
  if (G.casts && G.casts.length) G.casts.forEach(c => {
    if (c.kind !== 'snake' || c.done) return;
    const p = 1 - clamp(c.t / c.total, 0, 1);
    const px = c.sx + (c.ex - c.sx) * p, py = c.sy + (c.ey - c.sy) * p;
    const ang = Math.atan2(c.ey - c.sy, c.ex - c.sx);
    X.save();
    X.translate(px, py); X.rotate(ang);
    X.lineCap = 'round';
    for (let lay = 0; lay < 2; lay++) {
      X.globalAlpha = lay ? 0.5 : 0.92;
      X.strokeStyle = lay ? '#eafff6' : c.data.color;
      X.lineWidth = lay ? 2.2 : 5.2;
      X.beginPath();
      for (let i = 0; i <= 9; i++) {
        const u = i / 9, bx = -u * 62, by = Math.sin(u * 8.2 + G.t * 20) * 7 * (0.3 + u * 0.7);
        i ? X.lineTo(bx, by) : X.moveTo(bx, by);
      }
      X.stroke();
    }
    X.globalAlpha = 0.95; X.fillStyle = '#eafff6';
    X.beginPath(); X.ellipse(1, 0, 9, 6, 0, 0, 6.283); X.fill();
    X.fillStyle = '#0d2a22';
    X.beginPath(); X.arc(5.5, -2.6, 1.7, 0, 6.283); X.arc(5.5, 2.6, 1.7, 0, 6.283); X.fill();
    X.globalAlpha = 0.35; X.strokeStyle = c.data.color; X.lineWidth = 2;
    X.beginPath(); X.ellipse(-6, 0, 16, 10, 0, 0, 6.283); X.stroke();
    X.restore();
    X.globalAlpha = 1;
  });

  // 小青：刀阵凝聚（落刀前的收束提示）
  if (G.casts && G.casts.length) G.casts.forEach(c => {
    if (c.kind !== 'blade' || c.done) return;
    const q = 1 - clamp(c.t / c.total, 0, 1), R = c.data.r;
    X.save();
    X.globalAlpha = 0.6;
    X.strokeStyle = c.data.color; X.lineWidth = 2;
    X.setLineDash([8, 10]); X.lineDashOffset = -G.t * 46;
    X.beginPath(); X.arc(c.ex, c.ey, R * (1.18 - 0.18 * q), 0, 6.283); X.stroke();
    X.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const a = G.t * 5 + i * 1.047, rr = R * (1.08 - 0.6 * q);
      X.save();
      X.translate(c.ex + Math.cos(a) * rr, c.ey + Math.sin(a) * rr); X.rotate(a + 1.5708);
      X.globalAlpha = 0.75 * (0.4 + 0.6 * q); X.fillStyle = c.data.color;
      X.beginPath(); X.moveTo(0, -10); X.lineTo(4, 7); X.lineTo(-4, 7); X.closePath(); X.fill();
      X.restore();
    }
    X.restore();
    X.globalAlpha = 1;
  });

  // 小青大招起手：英雄头顶悬一把剑（与刀阵里的剑同款），0.5 秒后自行隐去
  if (G.qHead && G.qHead.length) G.qHead.forEach(q => {
    const o = q.owner, bx = (o && o.alive) ? o.x : q.x, by = (o && o.alive) ? o.y : q.y;
    if (!inView(bx, by)) return;
    const born = q.total - q.t;                          // 已悬了多久
    const al = Math.min(1, born * 16) * Math.min(1, q.t / 0.10);   // 弹出 + 末段 0.1 秒快速隐去
    if (al <= 0.01) return;
    const L = (q.len || 78) * (0.72 + 0.28 * Math.min(1, born * 12));
    X.save();
    X.globalAlpha = 0.26 * al; X.fillStyle = q.col;
    X.beginPath(); X.ellipse(bx, by + 6, 15, 5, 0, 0, 6.283); X.fill();
    X.globalAlpha = 0.97 * al;
    X.translate(bx, by - 82 - born * 8);                 // 悬在头顶，轻轻上浮
    X.rotate(Math.sin((G.t || 0) * 2.6) * 0.06);
    drawQingSword(X, L, q.col);
    X.restore();
    X.globalAlpha = 1;
  });

  // 小青：刀阵（圈里随机变出 6 把剑，圈与剑一起逐渐隐去）
  if (G.blades && G.blades.length) G.blades.forEach(b => {
    const born = b.total - b.t;                       // 已存在时长
    const fade = Math.pow(clamp(b.t / b.total, 0, 1), 1.5);   // 快速淡出（前段满亮、后段急降）
    const al = Math.min(1, born * 16) * fade;
    X.save();
    // 圆：亮一下再淡
    X.globalAlpha = 0.20 * al; X.fillStyle = b.col;
    X.beginPath(); X.arc(b.x, b.y, b.r, 0, 6.283); X.fill();
    X.globalAlpha = 0.9 * al;
    X.strokeStyle = b.col; X.lineWidth = 2.6;
    X.beginPath(); X.arc(b.x, b.y, b.r, 0, 6.283); X.stroke();
    X.globalAlpha = 0.42 * al;
    X.setLineDash([7, 9]); X.lineDashOffset = -G.t * 28;
    X.beginPath(); X.arc(b.x, b.y, b.r * 0.9, 0, 6.283); X.stroke();
    X.setLineDash([]);
    // 3 把剑：随机落点、随机朝向，出现瞬间弹出，随后与圈一起隐去
    (b.swords || []).forEach(sw => {
      const pop = Math.min(1, born * 22);             // 0.05 秒内弹到位
      const L = (sw.len || 60) * (0.55 + 0.45 * pop), W = L * 0.17;
      X.save();
      X.translate(b.x + sw.ox, b.y + sw.oy);
      X.rotate(sw.ang);
      X.globalAlpha = 0.96 * al * pop;
      drawQingSword(X, L, b.col);
      X.restore();
    });
    X.restore();
    X.globalAlpha = 1;
  });

  __rt = _rsec('D2', __rt);
  // 特效（只画视口内、且非文字特效不超过当前画质档的同屏上限；伤害飘字/文字不裁，语义不变）
  let fx0 = 0;
  {
    const QMAX = (QP && QP.fxMax) || 140;
    let cnt = 0;
    for (let j = G.fx.length - 1; j >= 0; j--) {
      const fj = G.fx[j]; if (!fj) continue;
      if (fj.txt && !fj.bolt) continue;
      cnt++;
      if (cnt > QMAX) { fx0 = j + 1; break; }
    }
  }
  for (let fi = fx0; fi < G.fx.length; fi++) {
    const fx = G.fx[fi];
    if (!inView(fx.x, fx.y)) continue;
    const __xt = _rnow();   // v380：特效细分计时
    const a = clamp(fx.t / 0.5, 0, 1);
    X.globalAlpha = a;
    if (fx.dust) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteBoomDust(X, fx, a, QP, true, fxSprLevel()); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      // 英雄倒地砸出的尘土：左右散开的小烟团，越飘越淡（fxArt=0 / 素材缺失回退）
      const k = 1 - a, R0 = fx.r || 24;
      X.fillStyle = fx.col || '#e8dfcf';
      const DN = QP ? QP.dustN : 6;
      for (let i = 0; i < DN; i++) {
        const an = Math.PI + (i - (DN - 1) / 2) * (2.1 / DN) * (DN > 1 ? 1 : 0.42);
        const dist = 5 + k * R0 * (0.8 + 0.25 * (i % 2));
        const rr = (3.2 + k * 5.5) * (0.85 + 0.15 * (i % 3));
        X.globalAlpha = a * (0.44 - 0.05 * Math.abs(i - (DN - 1) / 2));
        X.beginPath(); X.arc(fx.x + Math.cos(an) * dist, fx.y + Math.sin(an) * dist * 0.38, rr, 0, 6.283); X.fill();
      }
      }
    } else if (fx.boom) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteBoomDust(X, fx, a, QP, false, fxSprLevel()); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      // 出手冲击：中心光团 + 外扩白环 + 十字放射（fxArt=0 / 素材缺失回退）
      const k = 1 - a, R0 = fx.r || 20;
      const RR = R0 * (0.5 + k * 0.75);
      X.globalAlpha = 0.62 * a;
      X.drawImage(fxGlowSprite(fx.col || '#fff'), fx.x - RR, fx.y - RR, RR * 2, RR * 2);
      X.globalAlpha = a;
      X.strokeStyle = '#ffffff'; X.lineWidth = 3 * a + 1;
      X.beginPath(); X.arc(fx.x, fx.y, R0 * (0.35 + k * 1.5), 0, 6.283); X.stroke();
      X.strokeStyle = fx.col; X.lineWidth = 2.4 * a + 0.8;
      X.beginPath(); X.arc(fx.x, fx.y, R0 * (0.2 + k * 1.05), 0, 6.283); X.stroke();
      X.globalAlpha = a * 0.9; X.strokeStyle = fx.col; X.lineWidth = 2;
      const BR = QP ? QP.boomRays : 4;
      for (let i = 0; i < BR; i++) {
        const an = i * (6.283 / BR) + 0.7854, r0 = R0 * (0.3 + k), r1 = r0 + R0 * 0.55 * a;
        X.beginPath(); X.moveTo(fx.x + Math.cos(an) * r0, fx.y + Math.sin(an) * r0);
        X.lineTo(fx.x + Math.cos(an) * r1, fx.y + Math.sin(an) * r1); X.stroke();
      }
      }
    } else if (fx.spark) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteSpark(X, fx, a); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      // 命中火花：放射短线 + 白核（fxArt=0 / 素材缺失回退）
      const k = 1 - a;
      X.strokeStyle = fx.col; X.lineWidth = 2 * a + 0.5; X.lineCap = 'round';
      const SKN = QP ? QP.sparkN : 6;
      for (let i = 0; i < SKN; i++) {
        const an = i * (6.283 / SKN) + 0.4, r0 = 3 + k * 9, r1 = r0 + 9 * a + 2;
        X.beginPath(); X.moveTo(fx.x + Math.cos(an) * r0, fx.y + Math.sin(an) * r0);
        X.lineTo(fx.x + Math.cos(an) * r1, fx.y + Math.sin(an) * r1); X.stroke();
      }
      X.globalAlpha = a * 0.85; X.fillStyle = '#ffffff';
      X.beginPath(); X.arc(fx.x, fx.y, 3.2 * a, 0, 6.283); X.fill();
      }
    } else if (fx.arc) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteArc(X, fx, a); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      // 近战挥砍：粗弧 + 内层亮边（fxArt=0 / 素材缺失回退）
      const k = 1 - a, f = fx.face || 1;
      X.lineCap = 'round';
      if (fx.dv) {
        /* v384：方向弧。dir 0 水平 / 1 朝下 / 2 朝上；sg 1/2 左右起弧；ang 显式中心角（三连斩沿实际冲刺方向） */
        const R = (fx.r || 32) * (0.8 + k * 0.5);
        const sgn = fx.sg === 2 ? 2 : 1;
        let ca;
        if (fx.ang !== null && fx.ang !== undefined) ca = fx.ang;
        else if (fx.dir === 1) ca = Math.PI / 2;
        else if (fx.dir === 2) ca = -Math.PI / 2;
        else ca = f > 0 ? 0 : Math.PI;
        if (!(fx.ang !== null && fx.ang !== undefined)) ca += (sgn === 2 ? 0.20 : -0.14) * (fx.dir === 0 ? f : 1);
        const half = 1.05 + k * 0.36;
        X.strokeStyle = fx.col; X.lineWidth = 5 * a + 1;
        X.beginPath(); X.arc(fx.x, fx.y, R, ca - half, ca + half); X.stroke();
        X.globalAlpha = a * 0.6; X.strokeStyle = '#ffffff'; X.lineWidth = 2;
        X.beginPath(); X.arc(fx.x, fx.y, R + 3, ca - half + 0.22, ca + half - 0.22); X.stroke();
      } else {
        X.strokeStyle = fx.col; X.lineWidth = 5 * a + 1;
        X.beginPath();
        X.arc(fx.x, fx.y, (fx.r || 32) * (0.8 + k * 0.5),
          f > 0 ? -1.15 + k * 0.9 : 3.15 - k * 0.9,
          f > 0 ? 1.15 + k * 0.9 : 5.45 - k * 0.9);
        X.stroke();
        X.globalAlpha = a * 0.6; X.strokeStyle = '#ffffff'; X.lineWidth = 2;
        X.beginPath();
        X.arc(fx.x, fx.y, (fx.r || 32) * (0.8 + k * 0.5) + 3,
          f > 0 ? -0.9 + k * 0.9 : 3.4 - k * 0.9,
          f > 0 ? 0.9 + k * 0.9 : 5.2 - k * 0.9);
        X.stroke();
      }
      }
    } else if (fx.bolt) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteBolt(X, fx, a); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      X.strokeStyle = fx.col; X.lineWidth = 2;
      X.beginPath(); X.moveTo(fx.x, fx.y - 26); X.lineTo(fx.x + 3, fx.y - 12); X.lineTo(fx.x - 2, fx.y); X.stroke();
      }
    } else if (fx.liushaBone) {
      /* 骨鱼之灵：原版巨兽骨图由小放大 + 金环 */
      const k = 1 - a, R0 = fx.r || 30, im = LIUSHA_IMG.beast;
      if (im && im.complete && im.naturalWidth) {
        X.save(); X.translate(fx.x, fx.y); X.rotate(k * 0.45);
        X.globalAlpha = a * 0.95;
        const S = R0 * 2.15 * (0.62 + 0.38 * Math.min(1, k * 3.2));
        X.drawImage(im, -S / 2, -S / 2, S, S);
        X.restore();
      }
      X.globalAlpha = a * 0.8; X.strokeStyle = '#ffe6a0'; X.lineWidth = 2.4;
      X.beginPath(); X.arc(fx.x, fx.y, R0 * (0.48 + k * 0.55), 0, 6.283); X.stroke();
    } else if (fx.liushaExit) {
      /* 流沙钻出：沙环外扩 + 金色尖刺 + 沙粒 */
      const k = 1 - a, R0 = fx.r || 60;
      X.globalAlpha = a * 0.34; X.fillStyle = '#e6c16d';
      X.beginPath(); X.arc(fx.x, fx.y, R0 * (0.28 + k * 0.7), 0, 6.283); X.fill();
      X.globalAlpha = a * 0.92; X.strokeStyle = fx.col || '#d9a441'; X.lineWidth = 4 * a + 1;
      X.beginPath(); X.arc(fx.x, fx.y, R0 * (0.42 + k * 0.58), 0, 6.283); X.stroke();
      X.globalAlpha = a * 0.72; X.fillStyle = '#ffe4a0';
      const LXN = QP ? Math.max(6, Math.round(12 * QP.capMul)) : 12;
      for (let i = 0; i < LXN; i++) {
        const an = i * (6.283 / LXN) + k * 0.25, r0 = R0 * (0.34 + k * 0.36), r1 = r0 + R0 * 0.26 * a;
        X.beginPath();
        X.moveTo(fx.x + Math.cos(an - 0.10) * r0, fx.y + Math.sin(an - 0.10) * r0);
        X.lineTo(fx.x + Math.cos(an) * r1, fx.y + Math.sin(an) * r1);
        X.lineTo(fx.x + Math.cos(an + 0.10) * r0, fx.y + Math.sin(an + 0.10) * r0);
        X.closePath(); X.fill();
      }
    } else if (fx.leigong) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteLeigong(X, fx, a); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      X.strokeStyle = '#6fe6ff'; X.lineWidth = 2;
      X.beginPath(); X.arc(fx.x, fx.y, fx.r * (1 - a * 0.35), 0, 6.283); X.stroke();
      }
    } else if (fx.ring) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteRing(X, fx, a); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      X.strokeStyle = fx.col; X.lineWidth = 3;
      X.beginPath(); X.arc(fx.x, fx.y, fx.r * (1 - a * 0.35), 0, 6.283); X.stroke();
      }
    } else if (fx.breath) {
      let __spr = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __spr = fxSpriteBreath(X, fx); if (__spr) RSEC.fx += _rnow() - __st; }
      if (!__spr) {
      // 三昧真火：贴着嘴边喷出的一股火舌（长 len / 宽 wid），喷完 0.22 秒就散尽（fxArt=0 / 素材缺失回退）
      const q = clamp(fx.t / 0.22, 0, 1), kk = 1 - q;
      const hw = (fx.wid || 75) / 2;
      // 一口气：前 2 帧喷到全长，末段边淡边收
      const FL = (fx.len || 300) * (0.60 + 0.40 * Math.min(1, kk * 5)) * (0.50 + 0.50 * Math.min(1, q * 2.8));
      const ph = kk * 13 + (fx.seed || 0);
      const AL = 0.38 + 0.62 * q;                       // 整体浓度：喷出瞬间最实，向消散衰减
      X.save();
      X.translate(fx.x0, fx.y0);
      X.rotate(Math.atan2(fx.uy, fx.ux));
      X.globalAlpha = 1;
      X.globalCompositeOperation = 'source-over';
      // ① 火舌主体：口部窄 → 中段最宽（≈技能宽度 75）→ 尖端收口，边缘参差
      const N = 16;
      const halfW = (u, sd) => {
        const prof = Math.sin(Math.PI * Math.pow(u, 0.68));
        const wob = 1 + 0.18 * Math.sin(ph * 1.5 + u * 5.2 + sd * 1.9)
                      + 0.11 * Math.sin(ph * 2.7 - u * 13.0 + sd * 3.1)
                      + 0.07 * Math.sin(u * 41.0 + ph * 3.3 + sd);
        return hw * (0.10 + 0.80 * prof) * (1 - 0.45 * u) * wob;
      };
      const bodyPath = (k) => {
        X.beginPath();
        X.moveTo(0, -halfW(0, 1) * k);
        for (let i = 1; i <= N; i++) X.lineTo(FL * i / N, -halfW(i / N, 1) * k);
        for (let i = N; i >= 0; i--) X.lineTo(FL * i / N, halfW(i / N, 2) * k);
        X.closePath();
      };
      /* v380：渐变按长度（量化到 8px）缓存，透明度统一交给 globalAlpha；原来每帧新建 2 个渐变并拼 8 个 rgba 字符串 */
      const _fk = (Math.round(FL / 8) * 8) || 8;
      let gb = FXG_CACHE['b' + _fk];
      if (!gb) {
        gb = X.createLinearGradient(0, 0, _fk, 0);
        gb.addColorStop(0, 'rgba(255,208,110,0.96)');
        gb.addColorStop(0.30, 'rgba(255,146,30,0.95)');
        gb.addColorStop(0.66, 'rgba(240,86,12,0.88)');
        gb.addColorStop(0.88, 'rgba(196,46,4,0.55)');
        gb.addColorStop(1, 'rgba(160,32,0,0)');
        FXG_CACHE['b' + _fk] = gb;
        if (++FXG_N > 240) { FXG_CACHE = { ['b' + _fk]: gb }; FXG_N = 1; }
      }
      X.globalAlpha = AL;
      X.fillStyle = gb; bodyPath(1); X.fill();
      // 外缘一道暗红，别让整股看起来像一块平涂的叶子
      X.strokeStyle = 'rgba(176,30,0,0.55)';
      X.lineWidth = 2; X.stroke();
      // ② 内焰：亮黄，越长越细
      let gi = FXG_CACHE['i' + _fk];
      if (!gi) {
        gi = X.createLinearGradient(0, 0, _fk * 0.95, 0);
        gi.addColorStop(0, 'rgba(255,252,224,0.94)');
        gi.addColorStop(0.42, 'rgba(255,220,112,0.84)');
        gi.addColorStop(1, 'rgba(255,150,32,0)');
        FXG_CACHE['i' + _fk] = gi;
        if (++FXG_N > 240) { FXG_CACHE = { ['i' + _fk]: gi }; FXG_N = 1; }
      }
      X.fillStyle = gi; bodyPath(0.46); X.fill();
      // ③ 白热芯 + 几团明暗不一的火球，打散平滑感（v375：火球改用预烘焙径向精灵，不再每团新建渐变）
      const NC = 5;
      X.globalAlpha = AL;
      const fbi = fireballSprite(false);
      for (let i = 0; i < NC; i++) {
        const u = 0.03 + i * 0.072;
        const rw = Math.max(2.5, hw * (0.42 - 0.07 * i) * (0.9 + 0.2 * Math.sin(ph * 3 + i)));
        const cx = FL * u, cy = Math.sin(ph * 2 + i * 1.4) * hw * 0.10;
        X.drawImage(fbi, cx - rw, cy - rw, rw * 2, rw * 2);
      }
      const fbo = fireballSprite(true);
      for (let i = 0; i < 6; i++) {
        const u = 0.28 + i * 0.115 + 0.03 * Math.sin(ph * 2 + i * 2.2);
        if (u > 0.98) break;
        const rw = hw * (0.34 - 0.06 * i) * (0.85 + 0.35 * Math.sin(ph * 2.3 + i));
        const cx = FL * u, cy = Math.sin(ph * 1.7 + i * 2.6) * hw * 0.42;
        const rr2 = Math.max(2, rw);
        X.drawImage(fbo, cx - rr2, cy - rr2, rr2 * 2, rr2 * 2);
      }
      // ④ 一层暖光晕（别冲白）+ 飞散火星
      X.globalCompositeOperation = 'lighter';
      let g0 = FXG_CACHE['g' + _fk];
      if (!g0) {
        g0 = X.createRadialGradient(_fk * 0.32, 0, 2, _fk * 0.32, 0, _fk * 0.55);
        g0.addColorStop(0, 'rgba(255,140,36,0.18)');
        g0.addColorStop(1, 'rgba(255,70,10,0)');
        FXG_CACHE['g' + _fk] = g0;
        if (++FXG_N > 240) { FXG_CACHE = { ['g' + _fk]: g0 }; FXG_N = 1; }
      }
      X.globalAlpha = AL;
      X.fillStyle = g0;
      X.beginPath(); X.ellipse(FL * 0.32, 0, FL * 0.55, hw * 1.18, 0, 0, 6.283); X.fill();
      for (let i = 0; i < 9; i++) {
        const u = (i * 0.121 + ph * 0.011) % 1;
        const px2 = FL * (0.22 + u * 0.85), py2 = Math.sin(ph * 1.9 + i * 2.1) * hw * 1.05;
        X.fillStyle = i % 3 === 0 ? '#fff3c0' : (i % 3 === 1 ? '#ffc247' : '#ff7a1e');
        X.globalAlpha = Math.min(1, AL * (0.40 + 0.60 * Math.sin(ph + i)) * 0.75);
        X.beginPath(); X.arc(px2, py2, 1.4 + 1.6 * (1 - u) * q, 0, 6.283); X.fill();
      }
      X.restore();
      }
    } else if (fx.line && fx.wide) {
      // 宽光束（月光 / 剑芒）：严格按技能真实长度与宽度画一条等宽光带，宽度不随距离衰减
      const bx0 = (fx.x0 !== undefined) ? fx.x0 : (fx.x * 2 - fx.x2);
      const by0 = (fx.y0 !== undefined) ? fx.y0 : (fx.y * 2 - fx.y2);
      const bdx = fx.x2 - bx0, bdy = fx.y2 - by0;
      const L = Math.hypot(bdx, bdy) || 1;
      const hw = (fx.wide || 50) / 2;        // 半宽 = 技能宽度 / 2，整束宽度即技能宽度
      const band = h => {                    // 等宽光带路径：端头半圆收口
        const hh = h, r = Math.min(hh, L / 2);
        X.beginPath();
        X.moveTo(r, -hh); X.lineTo(L - r, -hh);
        X.quadraticCurveTo(L, -hh, L, 0); X.quadraticCurveTo(L, hh, L - r, hh);
        X.lineTo(r, hh);
        X.quadraticCurveTo(0, hh, 0, 0); X.quadraticCurveTo(0, -hh, r, -hh);
        X.closePath();
      };
      X.save();
      X.translate(bx0, by0); X.rotate(Math.atan2(bdy, bdx));
      let __sBm = false;
      if (fxSprLevel() >= 1) { const __st = _rnow(); __sBm = fxSpriteBeam(X, fx, L, hw, a); if (__sBm) RSEC.fx += _rnow() - __st; }
      if (!__sBm) {
      if (fx.cb === 'change1') {
        // v226：嫦娥1月光——原版月牙冲击波素材（纯表现）
        cbWaveDraw(X, fx, L, hw);
      } else {
      // 外层柔光：用两层加宽的半透明带代替 shadowBlur（移动端 shadowBlur 极耗，一帧多条光束会掉帧）；中低档省掉这层柔光
      if (!QP || QP.beamGlow) {
        X.fillStyle = fx.col;
        X.globalAlpha = a * 0.09; band(hw * 1.6); X.fill();
        X.globalAlpha = a * 0.17; band(hw * 1.26); X.fill();
      }
      // 主光带：整束宽度 = 技能宽度
      /* v380：光束横向渐变按 (宽, 色) 缓存，不再每帧新建 */
      const _bk = 'w' + (fx.wide || 50) + '|' + (fx.col || '');
      let bg = FXG_CACHE[_bk];
      if (!bg) {
        bg = X.createLinearGradient(0, -hw, 0, hw);
        bg.addColorStop(0, 'rgba(255,255,255,0)');
        bg.addColorStop(0.18, fx.col); bg.addColorStop(0.5, '#ffffff');
        bg.addColorStop(0.82, fx.col); bg.addColorStop(1, 'rgba(255,255,255,0)');
        FXG_CACHE[_bk] = bg;
        if (++FXG_N > 240) { FXG_CACHE = { [_bk]: bg }; FXG_N = 1; }
      }
      X.fillStyle = bg; X.globalAlpha = a * 0.92;
      band(hw); X.fill();
      // 中央白芯
      X.fillStyle = '#ffffff'; X.globalAlpha = a * 0.55;
      band(hw * 0.34); X.fill();
      X.globalAlpha = a * 0.85; X.strokeStyle = '#ffffff'; X.lineWidth = 2; X.lineCap = 'round';
      X.beginPath(); X.moveTo(hw, 0); X.lineTo(L - hw, 0); X.stroke();
      // 末端爆闪
      X.globalAlpha = a * 0.85; X.fillStyle = '#ffffff';
      X.beginPath(); X.arc(L, 0, 5 + (1 - a) * 7, 0, 6.283); X.fill();
      }
      }
      X.restore();
    } else if (fx.line) {
    } else if (fx.line) {
      X.strokeStyle = fx.col; X.lineWidth = 4;
      X.beginPath(); X.moveTo(fx.x, fx.y); X.lineTo(fx.x2, fx.y2); X.stroke();
    } else if (fx.txt) {
      const ty = fx.y - (1 - a) * 18;
      if (fx.dmg) {
        /* v382：伤害飘字走独立 LRU 整串合成精灵（1 次 drawImage，上限 200 条）；其余静态/低频文字仍走 v375 文字精灵。 */
        const k = fx.n > 1 ? Math.min(1.3, 1 + 0.1 * Math.min(3, fx.n - 1)) : 1;
        if (k !== 1) {
          X.save();
          X.translate(fx.x, ty); X.scale(k, k);
          drawDmgText(fx.txt, 0, 0, fx.col);
          X.restore();
        } else {
          drawDmgText(fx.txt, fx.x, ty, fx.col);
        }
      } else {
        drawTxt(fx.txt, fx.x, ty, cnCanvasFont(12, 'bold'), fx.col, '', 0, 'center');
      }
    }
    X.globalAlpha = 1;
    const __xd = _rnow() - __xt;
    if (fx.breath) RSEC.X3 += __xd;
    else if (fx.line && fx.wide) RSEC.X4 += __xd;
    else if (fx.txt) RSEC.X5 += __xd;
    else if (fx.boom || fx.dust) RSEC.X1 += __xd;
    else if (fx.spark || fx.arc || fx.bolt || fx.ring || fx.leigong) RSEC.X2 += __xd;
    else RSEC.X6 += __xd;
  }

  X.restore();

  __rt = _rsec('E', __rt);
  /* 第2步：环境动态氛围层（新增唯一一处调用，单独计入 RSEC.env；不改变 E 及之前任何旧分段） */
  var __envT = _rnow();
  try { drawAmbient(); } catch (eEnv) {}
  RSEC.env += _rnow() - __envT;
  __rt = _rnow();   /* 第3步收尾：env 已单独计时，F 段从此刻起测，修掉 Round17 F 重复计入 env 的 +0.056ms */
  /* 自己英雄阵亡：战场整体压暗 + 四周暗角，随倒地淡入、复活淡出；小地图和 HUD 在之后绘制保持明亮 */
  if (G.deathDim > 0.002) {
    const dd = clamp(G.deathDim, 0, 1);
    X.fillStyle = 'rgba(5,7,16,' + (0.44 * dd).toFixed(3) + ')';
    X.fillRect(0, 0, VW, VH);
    if (!G._dimGrad || G._dimGradW !== VW || G._dimGradH !== VH) {
      const vg = X.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.24, VW / 2, VH / 2, Math.max(VW, VH) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.72, 'rgba(0,0,0,0.22)'); vg.addColorStop(1, 'rgba(0,0,0,0.62)');
      G._dimGrad = vg; G._dimGradW = VW; G._dimGradH = VH;
    }
    X.globalAlpha = dd;
    X.fillStyle = G._dimGrad;
    X.fillRect(0, 0, VW, VH);
    X.globalAlpha = 1;
  }

  // 小地图（左上角贴边，宽度与技能树对齐）
  const MG = miniBox(), MS = MG.MS, MW = MG.MW, mx = MG.mx, my = MG.my;
  const mX = v => mx + v / WORLD * MW, mY = v => my + (v - PY0) / (PY1 - PY0) * MS;
  /* v424：可活动范围扩到 PLAY_Y0..PLAY_Y1 后，超出旧底图上下沿的标点不能画到小地图框外：贴框边显示 */
  const mYc = v => clamp(mY(v), my + 3, my + MS - 3);
  X.fillStyle = '#1b3b44'; X.fillRect(mx, my, MW, MS);
  const MMI = (MAPIMG && MAPIMG.complete && MAPIMG.naturalWidth) ? MAPIMG : mapBest();
  if (MMI) {
    /* 小地图底图只缩一次并缓存（原来每帧把 2400×1348 压到 110px，重采样很吃帧） */
    /* v412：RS>1 调试时缓存按 2× 分辨率生成再缩回逻辑尺寸，避免小地图整块变虚；RS=1 默认路径不变 */
    const _mrs = (typeof RS === 'number' && RS > 1) ? 2 : 1;
    if (!MINI_CV || MINI_CV_MS !== MS || MINI_CV_MW !== MW || MINI_CV.__src !== MMI || (MINI_CV.__rs || 1) !== _mrs) {
      const mcv = MINI_CV || document.createElement('canvas');
      mcv.width = Math.ceil(MW * _mrs); mcv.height = Math.ceil(MS * _mrs);
      const mc = mcv.getContext('2d');
      mc.clearRect(0, 0, mcv.width, mcv.height);
      mc.imageSmoothingEnabled = true;
      if (_mrs !== 1) mc.scale(_mrs, _mrs);
      mc.drawImage(MMI, 0, 0, WORLD, PY1 - PY0, 0, 0, MW, MS);
      mcv.__src = MMI; mcv.__rs = _mrs;
      MINI_CV = mcv; MINI_CV_MS = MS; MINI_CV_MW = MW;
    }
    if (_mrs !== 1) {
      const _ms0 = X.imageSmoothingEnabled;
      if (!_ms0) X.imageSmoothingEnabled = true;
      X.drawImage(MINI_CV, mx, my, MW, MS);
      if (!_ms0) X.imageSmoothingEnabled = false;
    } else X.drawImage(MINI_CV, mx, my);
  }
  else { X.fillStyle = '#2c5566'; X.fillRect(mx, my, MW, MS); }
  // 风道（受全局开关 WIND_ON 控制，测试场不画）
  if (WIND_ON && !G.testMode) {
    X.strokeStyle = 'rgba(196,238,255,.45)'; X.lineWidth = 1;
    WIND.forEach(s => {
      X.beginPath(); X.moveTo(mX(s.x1), mY(s.y1)); X.lineTo(mX(s.x2), mY(s.y2)); X.stroke();
    });
  }
  X.fillStyle = '#ffd479'; X.fillRect(mX(1200) - 2, mY(1200) - 2, 4, 4);
  X.strokeStyle = '#6b4a1f'; X.lineWidth = 1; X.strokeRect(mx, my, MW, MS);
  // 帧率数字：贴着小地图右侧（旋转后正在屏幕右上角）；≥55 绿 / ≥35 黄 / 更低红，一眼看出卡不卡
  if (G.fps && typeof MSLOG !== 'undefined' && MSLOG.perfOn && MSLOG.perfOn()) {
    const ftxt = Math.round(G.fps) + ' FPS';
    const fcol = G.fps >= 55 ? '#8ef29a' : (G.fps >= 35 ? '#ffd479' : '#ff7a6a');
    drawTxt(ftxt, mx + MW + 8, my + 15, 'bold 13px monospace', fcol, 'rgba(0,0,0,.78)', 3, 'left');
  }
  // 据点（小地图上画成本方/敌方/中立三色的圆点）
  G.points.forEach(p => {
    const oc = p.owner < 0 ? '#8a8a6a' : TCOL[p.owner];
    X.fillStyle = oc; X.beginPath(); X.arc(mX(p.x), mY(p.y), 3.2, 0, 6.283); X.fill();
    X.strokeStyle = '#00000066'; X.lineWidth = 1; X.stroke();
  });
  /* v392 小地图野怪存活标点：黄色=精英（桃精），灰色=小怪（桃妖）；死亡后标记消失，下一次刷新补回后重新出现 */
  const mdots = miniCreepDots();
  for (let di = 0; di < mdots.length; di++) {
    const d = mdots[di];
    const px = mX(d.x), py = mYc(d.y);
    if (d.elite) {
      X.fillStyle = d.col;
      X.beginPath(); X.arc(px, py, 2.5, 0, 6.283); X.fill();
      X.strokeStyle = 'rgba(24,16,4,.75)'; X.lineWidth = 0.8; X.stroke();
    } else {
      X.fillStyle = d.col;
      X.beginPath(); X.arc(px, py, 1.8, 0, 6.283); X.fill();
      X.strokeStyle = 'rgba(18,20,26,.62)'; X.lineWidth = 0.6; X.stroke();
    }
  }
  G.heroes.forEach(h => {
    if (!h.alive) return;
    if (typeof heroHiddenFrom === 'function' && heroHiddenFrom(h, G.heroes[0])) return;   // v422：隐身敌人不在小地图暴露
    X.fillStyle = h.isPlayer ? '#fff' : TCOL[h.team];
    const s = h.isPlayer ? 5 : 4;
    X.fillRect(mX(h.x) - s / 2, mYc(h.y) - s / 2, s, s);
  });
  if (G.ringR > 0) {
    X.strokeStyle = '#b496ff88'; X.lineWidth = 1;
    X.beginPath(); X.ellipse(mX(1200), mY(1200), MW * 0.5 * G.ringR / 1700, MS * 0.5 * G.ringR / 1700, 0, 0, 6.283); X.stroke();
  }

  // 决胜时刻横幅
  if (G.final.team >= 0) {
    X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(VW / 2 - 96, 30, 192, 22);
    drawTxt('决胜时刻 ' + Math.ceil(G.final.t) + 's', VW / 2, 45, cnCanvasFont(12, 'bold'), TCOL[G.final.team], '', 0, 'center');
  }
  // 复活提示
  const me = G.heroes[0];
  if (!me.alive && !G.over) {
    X.fillStyle = 'rgba(0,0,0,.45)'; X.fillRect(0, VH / 2 - 26, VW, 40);
    drawTxt('复活中 ' + Math.ceil(me.respawnT) + 's', VW / 2, VH / 2, cnCanvasFont(16, 'bold'), '#ffe0a3', '', 0, 'center');
  }
  if (G.paused && !G.over) {
    X.fillStyle = 'rgba(4,2,8,.55)'; X.fillRect(0, 0, VW, VH);
  }
  _rsec('F', __rt);
  RSEC.n++;
}
