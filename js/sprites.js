/* ============================================================
 * 夺桃像素版 · 功能模块：通用贴图与绘制工具
 * 文件：js/sprites.js
 * 最后修改：v385（BUILD 385 / 1.9.385，2026-12-25）
 * 本版本改动：v385 仙鹤条图可用性防御加固（naturalWidth > 2 才烘焙，透明占位返回 null，由 render.js 回退本体）；v384 fxArc 方向弧保留
 * 说明：角色基础贴图、仙鹤/野怪/皮肤/技能图标等素材引用、数组压缩/色值缓存、五行符底座、底图预览
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 角色贴图与变形绘制 ============ */
/* 仙鹤形态：v336 原版复刻 —— 用原版 npc/xianhe_01 模型 Fly02 拍翅序列帧；v343 按参数表移除起手/落地金光特效 */
var CRANESPR = null;
function craneBake(){
  if (CRANESPR) return CRANESPR;
  if (!CRANEIMG && typeof loadCraneArt === 'function') { try { loadCraneArt(); } catch (e) {} }
  var im = CRANEIMG;
  if (!im || !(im.naturalWidth > 2) || typeof CRANE_SHEET === 'undefined') return null;   // v385：透明占位小图不烘焙
  var H = 64, W = Math.round(H * CRANE_SHEET.fw / CRANE_SHEET.fh);
  CRANESPR = { img: im, fw: CRANE_SHEET.fw, fh: CRANE_SHEET.fh, n: CRANE_SHEET.n, d: CRANE_SHEET.d, w: W, h: H };
  return CRANESPR;
}
function paintCrane(c, cx, cy, face, tc, t){
  const f = face >= 0 ? 1 : -1;
  c.save(); c.translate(cx, cy); c.scale(f, 1);
  c.globalAlpha = 0.24; c.fillStyle = '#dff4ff';
  c.beginPath(); c.ellipse(0, 22, 26, 7, 0, 0, 6.283); c.fill(); c.globalAlpha = 1;
  const b = craneBake();
  if (b){
    const fr = Math.floor((((t || 0) % b.d) / b.d) * b.n) % b.n;
    c.drawImage(b.img, fr * b.fw, 0, b.fw, b.fh, -b.w * 0.50, -b.h * 0.62, b.w, b.h);
  }
  c.restore();
}
/* 野怪立绘：小怪抱桃、精英踏云（原游戏形象），带描边和出手弹动 */
const CREEPBAKE = {};
function bakeCreep(k) {
  if (!CREEPIMG[k] && typeof loadCreepArt === 'function') { try { loadCreepArt(); } catch (e) {} }
  const im = CREEPIMG[k];
  if (!im || !im.naturalWidth) return null;
  if (CREEPBAKE[k]) return CREEPBAKE[k];
  CREEPBAKE[k] = bakeSprite(im, '#1b1410', 2);
  return CREEPBAKE[k];
}
function paintCreepSprite(X, c, t){
  const k = c.elite ? 'elite' : 'small';
  const b = bakeCreep(k);
  if (!b) { try { if (typeof MSLOG !== 'undefined' && MSLOG.pfNotReady) MSLOG.pfNotReady(); } catch (e0) {} return false; }   // v360: 野怪贴图未就绪计数
  const H = c.elite ? 66 : 36;
  const W = H * b.w / b.h;
  const bob = Math.sin((t || 0) * 5 + c.x * 0.013) * (c.elite ? 1.6 : 1.0);
  const pop = c.throwT > 0 ? 1 + 0.11 * (c.throwT / 0.26) : 1;
  const baseY = c.y + (c.elite ? 10 : 12);
  X.save();
  X.translate(c.x, baseY + bob);
  X.scale(c.face < 0 ? -1 : 1, 1);
  X.imageSmoothingEnabled = false;
  const w = W * pop, h = H * pop;
  X.drawImage(b.cv, -w / 2, -h, w, h);
  if (c.hurtT > 0) {
    const fx0 = -w / 2 + w * b.pad / b.w, fy0 = -h + h * b.pad / b.h;
    X.globalAlpha = 0.62 * (c.hurtT / 0.12);
    X.drawImage(b.flash, fx0, fy0, w * b.ow / b.w, h * b.oh / b.h);
    X.globalAlpha = 1;
  }
  X.restore();
  return true;
}
function paintCreep(c, t){ paintCreepSprite(X, c, t); }
var HERO_ART = {
  ouyi: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GxCjb3OxAoa0F2xb7GCcoGj8nTb",
  honghaier: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JbNkbYc14oYoGaxjPKFcBNthn82",
  qingshe: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/C8HSbkPRRoDt0pxYsxaci0LFnCc",
  change: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YiB7bwm6moWUccxa65kcMpRYnOe",
  anglidaxian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Fe2nb5voSod1q5xvQWKcCSdRn9f",
  jinjiao: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LwSObVBYAoXLPQxoY6RcWwvJnSd",
  yangjian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NByHbXCAAo0EmxxZXpGcldirnpg",
  julingshen: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AjYgbLsxLo1T17xiiqfcjLfBnQh",
  liushadawang: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FhqTbGxMSo1wBdxy29EcHWf7nRf",
  baixiangwang: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SCzWbcm34o0038xn7lvcIMKWnJe",
  xiaobailong: "https://aka.doubaocdn.com/s/9pmb2ojken"
};
var HERO_SPR = {
  ouyi: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/X1UKbkcjQoGa9Tx4wflcOdtZn4f",
  honghaier: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WToKbXEjzo0TVUxkYXlcWUYQnbh",
  qingshe: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AVzobOPd9oXUZOxZOXicWrNbnL4",
  change: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Y8kobczbwoKUEbxpXxHcFqYYnwe",
  anglidaxian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ilbubyb6no9vfdxP0LocR9dkn8b",
  jinjiao: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Vt5xbFooqoUwnExca8WcBaOQnbb",
  yangjian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HvuubCP3Vo2HGGxoj9NcHIN8nEc",
  julingshen: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LN5vbg5EQoEJywxefRqc4GpTnTb",
  liushadawang: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/F9twbhJVboOuloxHh5hcrfSsnzA",
  baixiangwang: "https://aka.doubaocdn.com/s/zBlAZV4CBO",
  xiaobailong: "https://aka.doubaocdn.com/s/rhMFOTVln1"
};
/* 原版英雄展示皮肤立绘（从 APK ui/icon/heroviewicon 解包，176x280 透明底原画；对应 TbSkin 表 皮肤2..N） */
var HERO_SKINS = {
  ouyi: [ {name:"烈阳战神",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Tt5Eb1ZeRo5d6BxHM7mcs02Sn3f"} ],
  honghaier: [ {name:"超级玩具车",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/C0K7bX2Qso7387xxF87cYqHpnZf"}, {name:"赤熊山大王",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Iahyb4lhCoonN3x2np5c0v1lnid"} ],
  qingshe: [ {name:"小青依",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RdnqbXjZ8obuOmxO7zMc0x9zn8c"}, {name:"小藏青",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/MQRbbgs9Xo7YuHxlKAXcAKMnneA"}, {name:"红殇",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XtDobRAYfoL2bcx8JW3c5AoinCb"}, {name:"素衣剑客",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ShxCbGLnFoxOamx8ZHScMwyznwd"} ],
  change: [ {name:"玉环",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZyJWbISE5otivvxi3Ktc5UC5nMf"}, {name:"晚安安",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SRLBbAEVboAZRMxt2mdch4sinhc"}, {name:"蚕蛾",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W8KYbbQS8o5K2CxMG6Hck0IQn3e"}, {name:"婵娟",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KLQmb5nEQoCDs0xditgc6YGenog"} ],
  anglidaxian: [ {name:"七月半",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/MDa4bRfF0opNucxmeE7cNbvfnyf"}, {name:"师爷",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XQVPbVDN2olO3gxmzpGce8vwnRg"} ],
  jinjiao: [ {name:"橙色道长",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FC5Rb1z7kokYWHx6SuacRZonnfg"}, {name:"金丹丹",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NsuobD2zPoEICoxgo4hcg0Vqnqc"}, {name:"秦琼观阵",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SE80bRUGCoOiaOxXeKicPooxnCf"} ],
  yangjian: [ {name:"七月半",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FepRbMPSdonBPZxOt4QcnG4EnHb"}, {name:"林冲",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ME1tbLlqdoOQI2xYwTic5Dwqnoc"}, {name:"猎户莫日根",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RU70bSMfsocqIcxFjN1cyswlnqS"}, {name:"天陨",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/V5qVblxzSoDuI4xXpEacmoc4nFg"}, {name:"吕布",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CmQabBpTIoC2YLxiEyNcDBALnLb"} ],
  julingshen: [ {name:"年年有鱼",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZTwmb4ej0oZc2SxnhYwcL8Bdn7e"}, {name:"敦煌守卫",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IaiIb8iiroAf1dxdxoxczQQPnfd"}, {name:"一锤定音",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XtqybvlO7oRlLFxNRldcNNEOn9b"} ],
  liushadawang: [ {name:"荒野沙王",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NhEHbByrnoWUGUxtT7xcHzbHnJb"}, {name:"沙悟净",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/R50CbOVAOozDVNxlS2ecRhytnAh"} ],
  baixiangwang: [ {name:"小可汗",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DLhHbcndtohOxfxmzjOcXvkLnrd"}, {name:"白老板",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UYaabTKNKoYIc9xgq3accEUDnHd"}, {name:"伽内什之子",art:"https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Bn1UboZQ5oPJ1oxGKIEc6bl1nW8"} ],
  xiaobailong: [ {name:"任堂惠",art:"https://aka.doubaocdn.com/s/v3WssMx2wh"}, {name:"鬼吏",art:"https://aka.doubaocdn.com/s/hehEfn5VRZ"}, {name:"御猫",art:"https://aka.doubaocdn.com/s/yhxspydYpk"}, {name:"春游",art:"https://aka.doubaocdn.com/s/plO6qVOIAk"} ]
};
/* 原版技能图标：破云·逃生（仙鹤变身键） */
var CRANE_ICON = "assets/ui/icon_crane.png";   // P0：本地白金色线描仙鹤（原外链仅历史来源）
var ROLL_ICON = "assets/ui/status_roll.png";   // P0：巨灵神·巨灵滚滚状态图标（本地）
var ATK_ICON = "assets/ui/icon_ouyi_atk.png";   // P0：普攻图标本地兜底（各英雄另有本地普攻图标，见 hud-icons.js ATK_ICONS）
/* 原地压缩数组：每帧那些 list = list.filter(...) 会不停新建数组喂给 GC，改成原地挪更省 */
function compact(arr, keep) {
  var n = 0;
  for (var i = 0; i < arr.length; i++) { var v = arr[i]; if (keep(v)) arr[n++] = v; }
  arr.length = n;
  return arr;
}
/* 十六进制色 + 透明度（结果缓存：每帧多次调用会不停新建字符串，是 GC 的主要来源之一） */
var HEXA_MEM = {};
function hexA(c, a) {
  if (!c || c[0] !== '#') return c;
  var k = c + a;
  var m = HEXA_MEM[k];
  if (m !== undefined) return m;
  var h = c.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  m = 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  HEXA_MEM[k] = m;
  return m;
}
/* 原版五行符底座（地图上已有贴图，用于符文浮现位置标记） */
var RUNE_BASE_IMG = "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/C8Z4b7DB6oIZeax1mbQcfDR4nDg";
var MAPBG = "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WnY0bopR5oEAXUxObsMczN8pnOd";
/* v415（Round38）：本地 2× 超分+烘焙光影底图 mapbg2（?wall=0 回退 415 用）；?mapv=1 回退旧线上 MAPBG（与 414 对照/回滚用） */
var MAPBG2 = "assets/env/mapbg2.webp";
/* v416（Round39）：默认底图 mapbg3，在 mapbg2 基础上只精修全部墙体细节（青苔崖壁/深蓝符文砖/紫红砖墙/紫苔石墙），背景/光束/构型不变 */
var MAPBG3 = "assets/env/mapbg3.webp";
/* v423（Round45）：原版 Level10 场景四周外延层（最上暗云岩穹顶+蓝星金边平台排 / 最下紫苔平台排+暗紫云纹岩层 / 左右崖壁与红墙）
   四张 RGBA WebP，按 mapbg 配准、沿用 mapbg3 同配方调色，并在当前地图内侧 28 世界px 做 alpha 羽化；?mapext=0 回退 422 旧黑边。 */
var MAPEXT_URLS = {
  top: "assets/env/mapext_top.webp",
  bottom: "assets/env/mapext_bottom.webp",
  left: "assets/env/mapext_left.webp",
  right: "assets/env/mapext_right.webp"
};
var MAPEXT_RECTS = {
  top: [-246.0, 133.0, 2892.1875, 394.9219],
  bottom: [-246.0, 1819.9141, 2892.1875, 380.8594],
  left: [-246.0, 527.9219, 274.2188, 1291.9922],
  right: [2371.9688, 527.9219, 274.2188, 1291.9922]
};
var MAPEXT_IMGS = null;
var __MAPEXT_Q = null;
function mapExtOn() {
  if (__MAPEXT_Q === null) {
    var raw = null;
    try { raw = (typeof _urlParam === 'function') ? _urlParam('mapext') : null; } catch (e) {}
    __MAPEXT_Q = (raw !== '0');
  }
  return __MAPEXT_Q;
}
function spritesLoadMapExt() {
  if (typeof Image === 'undefined' || MAPEXT_IMGS) return;
  MAPEXT_IMGS = {};
  for (var k in MAPEXT_URLS) {
    if (!MAPEXT_URLS.hasOwnProperty(k)) continue;
    var im = new Image();
    im.src = MAPEXT_URLS[k];
    MAPEXT_IMGS[k] = im;
  }
}
var __MAPV_Q = null;
var __WALL_Q = null;
function mapLegacyOn() {
  if (__MAPV_Q === null) {
    var raw = null;
    try { raw = (typeof _urlParam === 'function') ? _urlParam('mapv') : null; } catch (e) {}
    __MAPV_Q = (raw === '1');
  }
  return __MAPV_Q;
}
function wallLegacyOn() {
  if (__WALL_Q === null) {
    var raw = null;
    try { raw = (typeof _urlParam === 'function') ? _urlParam('wall') : null; } catch (e) {}
    __WALL_Q = (raw === '0');
  }
  return __WALL_Q;
}
/* 底图 / 五行符只在战斗里用：改为进入战斗或战斗渲染需要时再加载，避免首页启动就抢带宽 */
var MAPIMG = null;
var MAPBG_SMALL = "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JMMlb3t0aoeTN5xC4MzcwsFinLf";
var MAPSMALL = null;
var _MAP_ART_LOADED = false;
/* v372：地表碎屑（358 个静态小装饰，按颜色合成 8 条全图大路径）以前每帧 8 次 fill，
   每条路径的包围盒都近乎整张地图 → GPU 每帧要做 8 次整屏抗锯齿掩码。现在在底图加载完后
   把底图 + 碎屑一次性烘成一张同尺寸离屏图，每帧只剩 1 次底图 drawImage。低/中档（不画碎屑）不烘。 */
var MAP_DECOR_CV = null, MAP_DECOR_SRC = null, MAP_DECOR_IMG = null;
function mapDecorComposite() {
  var MI = MAPIMG;
  if (!MI || !MI.complete || !MI.naturalWidth) return null;
  if (typeof G === 'undefined' || !G || !G.decor) return null;
  if (MAP_DECOR_CV && MAP_DECOR_IMG === MI && MAP_DECOR_SRC === G.decor) return MAP_DECOR_CV;
  try {
    var W = MI.naturalWidth, H = MI.naturalHeight, mh = PY1 - PY0;
    var cv = (MAP_DECOR_CV && MAP_DECOR_IMG === MI) ? MAP_DECOR_CV : document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.drawImage(MI, 0, 0, W, H);
    g.save();
    g.scale(W / WORLD, H / mh);
    g.translate(0, -PY0);
    var dps = decorPaths();
    for (var i = 0; i < dps.length; i++) { g.fillStyle = dps[i].col; g.fill(dps[i].path); }
    g.restore();
    cv.naturalWidth = W; cv.naturalHeight = H;   // v373：补上 <canvas> 缺失的 naturalWidth/Height，调用方无需区分 Image/Canvas
    MAP_DECOR_CV = cv; MAP_DECOR_IMG = MI; MAP_DECOR_SRC = G.decor;
    return cv;
  } catch (e) { MAP_DECOR_CV = null; return null; }
}
function mapBest() {
  if (!MAPIMG && !MAPSMALL && typeof spritesLoadBattleArt === 'function') { try { spritesLoadBattleArt(); } catch (e) {} }
  if (MAPIMG && MAPIMG.complete && MAPIMG.naturalWidth) {
    var qdeco = true;
    try { if (typeof QUALITY !== 'undefined' && QUALITY && QUALITY.param) qdeco = !!QUALITY.param.deco; } catch (e0) {}
    if (qdeco) { var cp = mapDecorComposite(); if (cp) return cp; }
    return MAPIMG;
  }
  if (MAPSMALL && MAPSMALL.complete && MAPSMALL.naturalWidth) return MAPSMALL;
  return null;
}
/* 五行符：从原版底图「已点亮的底座」里抠出的真实符文光盘，按五行染色，游戏内原样贴回底座中央 */
var RUNE_PIC = {
  金: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HI0ibYsM1okrnWxTHTwcjTIWn1e",
  木: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/B1kAb8wGYoKgtWx9ouCc41e9nRc",
  水: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/EaJHb6Vc0oMLw2x6kfDcz5WRnn3",
  火: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OjSxbFdtXoax6uxX7ruc0DB7n0v",
  土: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SYz2b7xFNooIhixvP1KcCODfncb"
};
/* P0：HUD 五行符图标本地版（世界内 RUNE_PIC/RUNE_IMGS 仍走原图，不改玩法贴图） */
var RUNE_HUD_PIC = {
  金: "assets/ui/rune_jin.png",
  木: "assets/ui/rune_mu.png",
  水: "assets/ui/rune_shui.png",
  火: "assets/ui/rune_huo.png",
  土: "assets/ui/rune_tu.png"
};
var RUNE_IMGS = {};
var _RUNE_ART_LOADED = false;
function spritesLoadBattleArt() {
  if (typeof Image === 'undefined') return;
  if (!_MAP_ART_LOADED) {
    _MAP_ART_LOADED = true;
    MAPIMG = new Image(); MAPIMG.crossOrigin = 'anonymous'; MAPIMG.src = mapLegacyOn() ? MAPBG : (wallLegacyOn() ? MAPBG2 : MAPBG3);
    MAPSMALL = new Image(); MAPSMALL.crossOrigin = 'anonymous'; MAPSMALL.src = MAPBG_SMALL;
    spritesLoadMapExt();
  }
  if (!_RUNE_ART_LOADED) {
    _RUNE_ART_LOADED = true;
    Object.keys(RUNE_PIC).forEach(function (k) {
      var m = new Image(); m.crossOrigin = 'anonymous'; m.src = RUNE_PIC[k]; RUNE_IMGS[k] = m;
    });
  }
}
/* ============ v360（第 5 项）：高频特效对象池 + 同屏按类型上限 ============
   只用于「每帧/每次命中都新建」的高频特效：命中火花 spark、伤害/文字飘字 txt/dmg、拖尾/光线 line、粒子 bolt 等。
   低频实体（G.projs / casts / waves / breaths / balls / liushaPearls / shades / blades）每次施法才建 1 个，数量本来就被技能冷却限死，保持 new、不进池。
   视觉参数（字段名、时长 t、颜色、半径）与原来 G.fx.push({...}) 逐字段一致，render.js 一处未改。
   回收：battle-loop 到点（t<=0）→ fxPoolRelease(对象) 放回同类 free 栈；同类型达到 FX_CAP 时 fxPoolEmit 直接回收最旧那条的对象来复用（不是无限 push）。 */
var FX_POOL_STAT = { made: 0, reuse: 0, evict: 0, sweep: 0 };
var FX_POOL_ON = true;   // 对照验证开关：置 false 即退化为「每次 new 字面量 + 不限量」（池化前行为），正常战斗恒为 true
var FX_POOLS = {};
var FX_CAP = { dmg: 16, spark: 48, ring: 64, boom: 40, arc: 24, line: 24, txt: 48, dust: 8, bolt: 24, breath: 16, other: 64 };
/* ============ v362（第 2 步）：移动端画质档 ============
   只调「数量 / 层数」：同屏特效上限与各类粒子数、地面阴影、描边/外发光层、非必要装饰；
   不改逻辑步长与 LOOP_STEP，不改顿帧/闪白/飘字/击退语义与预算，不改任何数值与视觉参数定义
   （低档只是少画/合并，高档 = 与 v361 完全一致的原绘制）。 */
var QUALITY_P = [
  /* 第2步：新增 env 档位（环境氛围层）挂到同一套画质参数——high=2 全开 / mid=1 只留云带+暗角 / low=0 全关。
     已有装饰开关：deco 地表碎屑+传送门+环场风柱；shadows 地面阴影；glow 发光描边/光柱；trail 拖尾；
     beamGlow 光束发光；nameStroke 名字描边；runeSmooth 符文平滑；capMul/fxMax/各粒子数量 仅改数量/层数。 */
  { name: 'high', deco: 1, shadows: 1, glow: 1, env: 2, fxArt: 2, heroArt: 1, font: 1, projArt: 2, fxMax: 140, capMul: 1, sparkN: 6, dustN: 6, boomRays: 4, chainN: 12, flameN: 16, trail: 1, beamGlow: 1, nameStroke: 1, runeSmooth: 1, smooth: 1 },
  { name: 'mid',  deco: 1, shadows: 1, glow: 0, env: 1, fxArt: 1, heroArt: 1, font: 1, projArt: 1, fxMax: 88,  capMul: 0.70, sparkN: 5, dustN: 4, boomRays: 3, chainN: 8,  flameN: 9,  trail: 1, beamGlow: 0, nameStroke: 1, runeSmooth: 0, smooth: 1 },
  { name: 'low',  deco: 0, shadows: 0, glow: 0, env: 0, fxArt: 1, heroArt: 0, font: 0, projArt: 1, fxMax: 48,  capMul: 0.45, sparkN: 3, dustN: 2, boomRays: 2, chainN: 5,  flameN: 6,  trail: 0, beamGlow: 0, nameStroke: 0, runeSmooth: 0, smooth: 0 }
];
var QUALITY = {
  modes: ['auto', 'high', 'mid', 'low'], mode: 'auto', tier: 0, param: QUALITY_P[0],
  fpsAvg: 0, _inst: 0, _lastFps: 0, lowN: 0, highN: 0, switches: 0, lastSwitch: 0, upBlockUntil: 0,
  _fontLock: null, _prepFontPending: false
};
function qualityNowMs() { try { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); } catch (e) { return Date.now(); } }
function qualityModeTier(m) { return m === 'mid' ? 1 : (m === 'low' ? 2 : 0); }
function qualityFontSys() {
  if (typeof QUALITY !== 'undefined' && QUALITY) {
    if (QUALITY._fontLock != null) return !!QUALITY._fontLock;
    return !!(QUALITY.param && QUALITY.param.font === 0);
  }
  return false;
}
function qualityFontKey() { return qualityFontSys() ? 0 : 1; }
function qualityDomSync() {
  try {
    if (typeof document === 'undefined' || !document.documentElement) return;
    if (QUALITY && QUALITY._prepFontPending) return;
    var off = qualityFontSys();
    if (off) document.documentElement.classList.add('dt-font-sys');
    else document.documentElement.classList.remove('dt-font-sys');
  } catch (e) {}
}
function cnFontFamily() {
  if (qualityFontSys()) return '"Noto Serif CJK SC","Songti SC","STSong","SimSun",serif';
  return '"DT UI CN","Noto Serif SC","Songti SC","STSong","SimSun",serif';
}
function qualityLoad() {
  var m = 'auto';
  try { if (typeof SAVE !== 'undefined' && SAVE && (SAVE.quality === 'auto' || SAVE.quality === 'high' || SAVE.quality === 'mid' || SAVE.quality === 'low')) m = SAVE.quality; } catch (e) {}
  QUALITY.mode = m; QUALITY.tier = qualityModeTier(m); QUALITY.param = QUALITY_P[QUALITY.tier] || QUALITY_P[0];
  QUALITY._fontLock = null; QUALITY._prepFontPending = false;
  qualityDomSync();
}
function qualitySetTier(t) {
  t = Math.max(0, Math.min(2, t | 0));
  QUALITY.tier = t; QUALITY.param = QUALITY_P[t];
  /* build408：切档只改 QUALITY.param；战斗字体在开战预暖阶段锁定，切档不再触 DOM/字体切换。
     非战斗（设置页）或未锁定时仍即时同步字体 class。 */
  if (QUALITY._fontLock == null && !QUALITY._prepFontPending) qualityDomSync();
}
/* 手动模式：auto / high / mid / low；auto 时按当前实测帧率先落到合适档，再继续自动跟随 */
function qualitySetMode(m) {
  if (QUALITY.modes.indexOf(m) < 0) return;
  /* 战斗外改画质：解除上一局锁定的战斗字体；战斗中改档保持字体锁定（不触发字体切换） */
  var inBattle = false;
  try { inBattle = !!(typeof G !== 'undefined' && G && G.on && !G.over); } catch (e) {}
  if (!inBattle) { QUALITY._fontLock = null; QUALITY._prepFontPending = false; }
  QUALITY.mode = m; QUALITY.lowN = 0; QUALITY.highN = 0; QUALITY.switches = 0;
  QUALITY.lastSwitch = qualityNowMs(); QUALITY.upBlockUntil = QUALITY.lastSwitch + 2500;
  if (m === 'auto') { var f = QUALITY._lastFps || 0; qualitySetTier(f && f < 48 ? 2 : (f && f < 56 ? 1 : 0)); }
  else qualitySetTier(qualityModeTier(m));
  try { if (typeof SAVE !== 'undefined' && SAVE) SAVE.quality = m; } catch (e) {}
}
/* 新开一局：重置自动切档的计数与计时（build408：触屏 auto 开局中档 tier=1，升档上限 high；low 保留为掉帧保底档）；
   手动模式不动档；字体 class 与所有一次性重活延迟到开战预暖阶段 qualityPrewarmBattle()。 */
function qualityBattleStart() {
  QUALITY.lowN = 0; QUALITY.highN = 0; QUALITY.fpsAvg = 0; QUALITY._inst = 0; QUALITY._lastFps = 0;
  QUALITY.lastSwitch = qualityNowMs(); QUALITY.upBlockUntil = QUALITY.lastSwitch + 2500;
  QUALITY.switches = 0;
  QUALITY._fontLock = null; QUALITY._prepFontPending = true;
  if (QUALITY.mode !== 'auto') qualitySetTier(qualityModeTier(QUALITY.mode));
  else {
    var isTouch = false;
    try {
      isTouch = ((typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) ||
                 (typeof navigator !== 'undefined' && navigator && (navigator.maxTouchPoints || 0) > 0));
    } catch (e) {}
    qualitySetTier(isTouch ? 1 : 0);
  }
}
/* 每帧调用：连续 30 帧（约 0.4~0.9s）EMA 帧率 < 48fps → 立即降一档（不等待冷却，热机/开局尽快落到低档）；
   连续 240 帧（约 4s）EMA > 58fps 且距上次切档 ≥ 2.5s / 距上次降档 ≥ 8s → 升一档（滞回，避免来回抖） */
function qualityTick(dtMs) {
  if (!(dtMs > 0)) return;
  var fps = 1000 / dtMs; if (fps > 240) fps = 240; if (fps < 5) fps = 5;
  if (!QUALITY._inst) QUALITY._inst = fps;
  QUALITY._inst += (fps - QUALITY._inst) * 0.12;
  QUALITY.fpsAvg = QUALITY._inst; QUALITY._lastFps = fps;
  if (QUALITY.mode !== 'auto') return;
  var now = qualityNowMs();
  /* v367：真机录像 50~56fps 属常见区间，原阈值 <48 永远不降、>58 又会在空档 4 秒升档后卡住；
     改为 <52 持续约 1.2 秒降档；升档需持续 8 秒 >58fps，降档后 20 秒冷却。
     build408：触屏 auto 开局 mid，升档上限由 mid 提到 high（low 保留为掉帧保命档，降档阈值不变）。 */
  var maxUp = 0;   // 触屏与桌面 auto 升档上限均为 high(0)
  if (QUALITY.fpsAvg < 52) {
    QUALITY.highN = 0; QUALITY.lowN++;
    if (QUALITY.lowN >= 72 && QUALITY.tier < 2) {
      qualitySetTier(QUALITY.tier + 1); QUALITY.switches++; QUALITY.lastSwitch = now; QUALITY.upBlockUntil = now + 20000;
      QUALITY.lowN = 0; QUALITY._inst = Math.max(QUALITY.fpsAvg, 50);
    }
  } else if (QUALITY.fpsAvg > 58) {
    QUALITY.lowN = 0; QUALITY.highN++;
    if (QUALITY.highN >= 480 && QUALITY.tier > maxUp && now - QUALITY.lastSwitch >= 8000 && now > QUALITY.upBlockUntil) {
      qualitySetTier(QUALITY.tier - 1); QUALITY.switches++; QUALITY.lastSwitch = now; QUALITY.highN = 0; QUALITY._inst = QUALITY.fpsAvg;
    }
  } else { QUALITY.lowN = 0; QUALITY.highN = 0; }
}

/* ============ build408：开战预暖阶段一次性完成的重活（切档时零重活） ============
   - 战斗字体锁定并统一切一次 dt-font-sys；
   - 创建 #envVignette 并预热一次 CSS 背景；
   - mapDecorComposite() 碎屑合图烘焙一次；
   - fx/proj 精灵与懒建缓存预热（在真实主画布上各画 1 次，触发贴图上传/decode）。
   切档时 qualitySetTier 只改 QUALITY.param，显示开关由既有 drawAmbient/envSetVignette 处理。 */
function qualityFontPrewarmPromise() {
  try {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
    if (QUALITY && QUALITY.param && QUALITY.param.font === 0) return Promise.resolve();
    var ps = [];
    try { ps.push(Promise.resolve(document.fonts.load('700 12px "DT UI CN"', '技能树战绩普攻仙鹤夺桃冷却复位五行符')).catch(function () {})); } catch (e1) {}
    try { ps.push(Promise.resolve(document.fonts.load('700 15px "DT UI Num"', '0123456789:')).catch(function () {})); } catch (e2) {}
    return Promise.all(ps).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}
function fxProjSpritePrewarm() {
  var info = { fx: 0, proj: 0, lazy: 0 };
  var cv = (typeof X !== 'undefined' && X) ? X : null;
  function warmIm(spr) {
    /* build408 修复：haloRingSprite/portalSprite 返回 {cv,...}，这里统一取 .cv；
       save/restore 改为 try/finally，任何异常都不会把主画布 globalAlpha 留在 0.01（低档 env=0 不重置 alpha，曾致底图透明拖影）。 */
    var im = (spr && spr.cv) ? spr.cv : spr;
    if (!im) return 0;
    if (cv) {
      cv.save();
      try { cv.globalAlpha = 0.01; cv.drawImage(im, 0, 0, 2, 2); return 1; }
      catch (e) { return 0; }
      finally { cv.restore(); }
    }
    try {
      var c = document.createElement('canvas'); c.width = 4; c.height = 4;
      c.getContext('2d').drawImage(im, 0, 0, 2, 2);
      return 1;
    } catch (e) { return 0; }
  }
  try { for (var k in FX_ART) info.fx += warmIm(FX_ART[k]); } catch (e0) {}
  try { for (var pk in PROJ_ART) info.proj += warmIm(PROJ_ART[pk]); } catch (e1) {}
  try {
    if (typeof fxGlowSprite === 'function') {
      var cols = ['#fff', '#ffb3a7', '#ffcf6b', '#ff3b2a', '#7ce07c', '#ff7a2a'];
      for (var i = 0; i < cols.length; i++) info.lazy += warmIm(fxGlowSprite(cols[i]));
    }
    if (typeof bigFireSprite === 'function') info.lazy += warmIm(bigFireSprite());
    if (typeof fireballSprite === 'function') { info.lazy += warmIm(fireballSprite(false)); info.lazy += warmIm(fireballSprite(true)); }
    if (typeof haloRingSprite === 'function') { info.lazy += warmIm(haloRingSprite(0)); info.lazy += warmIm(haloRingSprite(1)); }
    if (typeof daoGlowSprite === 'function') info.lazy += warmIm(daoGlowSprite());
    if (typeof yjGlowSprite === 'function') info.lazy += warmIm(yjGlowSprite());
    if (typeof portalSprite === 'function') { info.lazy += warmIm(portalSprite(48, false, true)); info.lazy += warmIm(portalSprite(48, true, true)); }
    /* build409 附加：high 专属层的首次绘制对象/缓存并入开战预暖，auto mid→high 切档只切参数：
       - env=2 花瓣与水面涟漪（ENV_ART 已预载，首次在高档绘制会触发贴图上传/解码）；
       - glow=1 的据点预烘精灵（mid 档只建过 glow=0 版本，首次升 high 会现建 canvas+径向渐变）。 */
    try {
      if (typeof ENV_ART !== 'undefined' && ENV_ART) {
        info.lazy += warmIm(ENV_ART.petal);
        info.lazy += warmIm(ENV_ART.ripple);
      }
    } catch (eP) {}
    try {
      if (typeof pointSpr === 'function' && typeof G !== 'undefined' && G && G.points) {
        var seenR = {};
        for (var pi = 0; pi < G.points.length; pi++) {
          var pr = G.points[pi] && G.points[pi].r;
          if (!(pr > 0) || seenR[pr]) continue;
          seenR[pr] = 1;
          info.lazy += warmIm(pointSpr(true, 0, pr, true));
          info.lazy += warmIm(pointSpr(true, 1, pr, true));
          info.lazy += warmIm(pointSpr(false, -1, pr, true));
        }
      }
    } catch (eG) {}
  } catch (e2) {}
  try { if (cv) cv.globalAlpha = 1; } catch (e3) {}   // 预暖只做贴图上传，主画布透明度必须还原
  return info;
}
function qualityPrewarmBattle() {
  var g = (typeof G !== 'undefined') ? G : null;
  if (!(g && g._prewarm)) return { skipped: 1 };
  var t0 = qualityNowMs();
  var info = { fontSys: false, vignette: false, decor: false, sprite: null, ms: 0 };
  try {
    QUALITY._fontLock = !!(QUALITY.param && QUALITY.param.font === 0);
    QUALITY._prepFontPending = false;
    qualityDomSync();
    info.fontSys = !!QUALITY._fontLock;
  } catch (e0) {}
  try {
    var wantVig = !!(QUALITY.param && QUALITY.param.env >= 1);
    envSetVignette(true);
    var ve = document.getElementById('envVignette');
    if (ve) { try { ve.getBoundingClientRect(); } catch (ev) {} }
    envSetVignette(wantVig);
    info.vignette = !!ve;
  } catch (e1) {}
  try {
    var cp = mapDecorComposite();
    info.decor = !!cp;
  } catch (e2) {}
  try { info.sprite = fxProjSpritePrewarm(); } catch (e3) {}
  info.ms = Math.round((qualityNowMs() - t0) * 10) / 10;
  try { if (typeof MSLOG !== 'undefined') MSLOG.qualityPrewarm = info; } catch (e4) {}
  return info;
}

/* ============ 第2步：环境动态氛围层本地素材预载（assets/env，首帧前 decode，失败静默跳过） ============ */
var ENV_ART = {};
var ENV_PRELOAD_P = null;
var ENV_VIG_ON = null;
var ENV_ASSET_LIST = [
  { k: 'petal', p: 'assets/env/petal.png' },
  { k: 'ripple', p: 'assets/env/ripple.png' },
  { k: 'vignette', p: 'assets/env/vignette.png' },
  { k: 'cloudS', p: 'assets/env/cloud_s.png' }
];
function envPreloadImg(path) {
  return new Promise(function (resolve) {
    if (typeof Image === 'undefined') return resolve(null);
    var im = new Image(), done = false;
    function fin(ok) {
      if (done) return; done = true;
      resolve(ok ? im : null);
    }
    function afterLoad() {
      if (done) return;
      var nw = im.naturalWidth || 0;
      if (!nw) return fin(false);
      if (typeof im.decode === 'function') {
        try { im.decode().then(function () { fin(true); }, function () { fin(nw > 0); }); return; } catch (e) {}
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
function preloadEnvArt() {
  if (ENV_PRELOAD_P) return ENV_PRELOAD_P;
  var jobs = ENV_ASSET_LIST.map(function (it) { return envPreloadImg(it.p); });
  ENV_PRELOAD_P = Promise.all(jobs).then(function (res) {
    var ok = 0, fail = [];
    for (var i = 0; i < ENV_ASSET_LIST.length; i++) {
      if (res[i]) { ENV_ART[ENV_ASSET_LIST[i].k] = res[i]; ok++; }
      else fail.push(ENV_ASSET_LIST[i].p);
    }
    try { if (typeof MSLOG !== 'undefined') MSLOG.envArt = { total: ENV_ASSET_LIST.length, ok: ok, fail: fail }; } catch (e) {}
    return { total: ENV_ASSET_LIST.length, ok: ok, fail: fail };
  });
  return ENV_PRELOAD_P;
}
/* CSS 暗角暖调覆盖层（canvas 零成本）：插在 #cv 与 #hud 之间，pointer-events:none，低档 display:none */
function envSetVignette(on) {
  try {
    var el = document.getElementById('envVignette');
    if (!el) {
      var holder = document.getElementById('holder');
      if (!holder) return;
      el = document.createElement('div');
      el.id = 'envVignette'; el.setAttribute('aria-hidden', 'true');
      var hud = document.getElementById('hud');
      if (hud && hud.parentNode === holder) holder.insertBefore(el, hud); else holder.appendChild(el);
    }
    on = !!on;
    if (ENV_VIG_ON !== on) { ENV_VIG_ON = on; el.style.display = on ? 'block' : 'none'; }
  } catch (e) {}
}
/* ============ 第3步：主力技能特效手绘化素材预载（assets/fx，首帧前 decode，缺张静默回落旧几何） ============ */
var FX_ART = {};
var FX_PRELOAD_P = null;
var FX_ASSET_LIST = [
  { k: 'fireOuter', p: 'assets/fx/fire_breath_outer_4f.png' },
  { k: 'fireInner', p: 'assets/fx/fire_breath_inner_4f.png' },
  { k: 'fireSparks', p: 'assets/fx/fire_breath_sparks_4f.png' },
  { k: 'fireRing', p: 'assets/fx/fire_land_ring.png' },
  { k: 'beamCore', p: 'assets/fx/beam_core.png' },
  { k: 'beamHalo', p: 'assets/fx/beam_halo.png' },
  { k: 'smoke', p: 'assets/fx/smoke_8f.png' },
  { k: 'debris0', p: 'assets/fx/debris_0.png' },
  { k: 'debris1', p: 'assets/fx/debris_1.png' },
  { k: 'debris2', p: 'assets/fx/debris_2.png' },
  { k: 'arc', p: 'assets/fx/arc.png' },
  { k: 'bolt', p: 'assets/fx/bolt.png' },
  { k: 'ring', p: 'assets/fx/ring_2f.png' },
  { k: 'spark', p: 'assets/fx/spark.png' },
  { k: 'leigong', p: 'assets/fx/leigong.png' }
];
function preloadFxArt() {
  if (FX_PRELOAD_P) return FX_PRELOAD_P;
  var jobs = FX_ASSET_LIST.map(function (it) {
    return (typeof envPreloadImg === 'function') ? envPreloadImg(it.p) : Promise.resolve(null);
  });
  FX_PRELOAD_P = Promise.all(jobs).then(function (res) {
    var ok = 0, fail = [];
    for (var i = 0; i < FX_ASSET_LIST.length; i++) {
      if (res[i]) { FX_ART[FX_ASSET_LIST[i].k] = res[i]; ok++; }
      else fail.push(FX_ASSET_LIST[i].p);
    }
    try { if (typeof MSLOG !== 'undefined') MSLOG.fxArt = { total: FX_ASSET_LIST.length, ok: ok, fail: fail }; } catch (e) {}
    return { total: FX_ASSET_LIST.length, ok: ok, fail: fail };
  });
  return FX_PRELOAD_P;
}
function fxArtImg(k) {
  var im = FX_ART[k];
  return (im && (im.naturalWidth > 0 || im.width > 0)) ? im : null;
}
function fxArtLevel() {
  try {
    var q = QUALITY && QUALITY.param;
    if (!q) return 0;
    return (typeof q.fxArt === 'number') ? q.fxArt : (q.glow ? 2 : 0);
  } catch (e) { return 0; }
}
/* ============ v402（第4步）：弹道手绘化预烘序列（assets/proj，4 帧×128；high 2 drawImage / mid 1 / low 0 回退几何） ============ */
var PROJ_ART = {};
var PROJ_PRELOAD_P = null;
var PROJ_ASSET_LIST = [
  { k: 'arrow', p: 'assets/proj/proj_arrow_4f.png' },
  { k: 'fireball', p: 'assets/proj/proj_fireball_4f.png' },
  { k: 'sword', p: 'assets/proj/proj_sword_4f.png' }
];
function preloadProjArt() {
  if (PROJ_PRELOAD_P) return PROJ_PRELOAD_P;
  var jobs = PROJ_ASSET_LIST.map(function (it) {
    return (typeof envPreloadImg === 'function') ? envPreloadImg(it.p) : Promise.resolve(null);
  });
  PROJ_PRELOAD_P = Promise.all(jobs).then(function (res) {
    var ok = 0, fail = [];
    for (var i = 0; i < PROJ_ASSET_LIST.length; i++) {
      if (res[i]) { PROJ_ART[PROJ_ASSET_LIST[i].k] = res[i]; ok++; }
      else fail.push(PROJ_ASSET_LIST[i].p);
    }
    try { if (typeof MSLOG !== 'undefined') MSLOG.projArt = { total: PROJ_ASSET_LIST.length, ok: ok, fail: fail }; } catch (e) {}
    return { total: PROJ_ASSET_LIST.length, ok: ok, fail: fail };
  });
  return PROJ_PRELOAD_P;
}
function projArtImg(k) {
  var im = PROJ_ART[k];
  return (im && (im.naturalWidth > 0 || im.width > 0)) ? im : null;
}
function projArtLevel() {
  try {
    var q = QUALITY && QUALITY.param;
    if (!q) return 0;
    if (typeof q.projArt === 'number') return q.projArt;
    return fxArtLevel();
  } catch (e) { return 0; }
}
function heroArtOn() {
  try {
    var q = QUALITY && QUALITY.param;
    return !q || q.heroArt !== 0;
  } catch (e) { return true; }
}
qualityLoad();
/* 当前档位下某类特效的同屏上限（伤害飘字 dmg / 普通文字 txt 不缩，保证飘字语义不变） */
function fxCapNow(cat) {
  var base = FX_CAP[cat] || 64;
  if (cat === 'dmg' || cat === 'txt') return base;
  var q = QUALITY && QUALITY.param;
  if (!q || !(q.capMul < 1)) return base;
  return Math.max(4, Math.round(base * q.capMul));
}
function fxPoolBucket(cat) {
  var p = FX_POOLS[cat];
  if (!p) p = FX_POOLS[cat] = { free: [], cap: FX_CAP[cat] || 64 };
  return p;
}
function fxPoolRelease(o) {
  if (!FX_POOL_ON) return;
  if (!o || !o.__pc) return;
  if (o.own && o.own._dmgTxt === o) o.own._dmgTxt = null;   // 归还时断开目标引用，防止对象复用后串号
  o.own = null;
  var p = fxPoolBucket(o.__pc);
  if (p.free.length < (p.cap || 64)) p.free.push(o);
  delete o.__pc;
}
function fxPoolEmit(cat, arr) {
  if (!arr) return null;
  if (!FX_POOL_ON) return {};
  var cap = fxCapNow(cat), cnt = 0, oldest = -1, i, f;
  for (i = 0; i < arr.length; i++) { f = arr[i]; if (f && f.__pc === cat) { cnt++; if (oldest < 0) oldest = i; } }
  if (cnt >= cap && oldest >= 0) {
    var o0 = arr[oldest];
    arr.splice(oldest, 1);
    if (o0.own && o0.own._dmgTxt === o0) o0.own._dmgTxt = null;
    o0.own = null;
    FX_POOL_STAT.evict++;
    return o0;
  }
  var p = fxPoolBucket(cat), o;
  if (p.free.length) { o = p.free.pop(); FX_POOL_STAT.reuse++; }
  else { o = {}; FX_POOL_STAT.made++; }
  o.__pc = cat;
  return o;
}
function fxSpark(x, y, col, t) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('spark', G.fx); o.x = x; o.y = y; o.spark = 1; o.t = (t === undefined ? 0.16 : t); o.col = col || '#fff6d8'; G.fx.push(o); return o;
}
function fxRing(x, y, r, col, t) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('ring', G.fx); o.x = x; o.y = y; o.r = r; o.ring = true; o.t = t; o.col = col; G.fx.push(o); return o;
}
function fxBoom(x, y, r, col, t) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('boom', G.fx); o.x = x; o.y = y; o.r = r; o.boom = 1; o.t = t; o.col = col; G.fx.push(o); return o;
}
function fxArc(x, y, col, face, t, r, dir, sg, ang) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('arc', G.fx); o.x = x; o.y = y; o.arc = 1; o.face = face; o.t = t; o.col = col; o.r = r; G.fx.push(o);
  /* v384：方向弧可选参数；每次发射都显式写回，避免对象池复用残留上一发的方向 */
  o.dv = (dir !== undefined || sg !== undefined || ang !== undefined) ? 1 : 0;
  o.dir = dir === undefined ? 0 : (dir | 0);
  o.sg = sg === undefined ? 1 : (sg | 0);
  o.ang = (typeof ang === 'number') ? ang : null;
  return o;
}
function fxTxt(x, y, txt, t, col) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('txt', G.fx); o.x = x; o.y = y; o.txt = txt; o.t = t; o.col = col; G.fx.push(o); return o;
}
function fxLine(x, y, x2, y2, col, t) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('line', G.fx); o.x = x; o.y = y; o.x2 = x2; o.y2 = y2; o.line = true; o.t = t; o.col = col; G.fx.push(o); return o;
}
function fxBolt(x, y, col, t) {
  if (typeof G === 'undefined' || !G || !G.fx) return null;
  var o = fxPoolEmit('bolt', G.fx); o.x = x; o.y = y; o.txt = ''; o.bolt = true; o.t = t; o.col = col; G.fx.push(o); return o;
}
/* 非池化的字面量 fx（ring/boom/arc/txt…）也可能被别处继续 push：每个 fx 逻辑步末尾统一按类型上限剪掉最旧的（从数组尾往头数，超过上限的都是更早的） */
function fxCapSweep(arr) {
  if (!FX_POOL_ON) return;
  if (!arr || !arr.length) return;
  var cnt = {}, i, f, c, cap;
  for (i = arr.length - 1; i >= 0; i--) {
    f = arr[i]; if (!f) continue;
    c = f.dmg ? 'dmg' : f.spark ? 'spark' : f.ring ? 'ring' : f.boom ? 'boom' : f.arc ? 'arc' : f.line ? 'line' : f.txt ? 'txt' : f.dust ? 'dust' : f.bolt ? 'bolt' : f.breath ? 'breath' : 'other';
    cap = fxCapNow(c);
    cnt[c] = (cnt[c] || 0) + 1;
    if (cnt[c] > cap) { fxPoolRelease(f); arr.splice(i, 1); FX_POOL_STAT.sweep++; }
  }
}
/* 新开一局：清空 free 栈与统计（对象本身是纯数据，不持有上一局的任何引用） */
function fxPoolReset() {
  for (var k in FX_POOLS) FX_POOLS[k].free.length = 0;
  FX_POOL_STAT.made = 0; FX_POOL_STAT.reuse = 0; FX_POOL_STAT.evict = 0; FX_POOL_STAT.sweep = 0;
}
/* 本局已过期 fx 统一归还（暂停/结算不推进逻辑步，对象原样留在 G.fx，新开局整体丢弃） */
