/* ============================================================
 * 夺桃像素版 · 功能模块：英雄/野怪对战贴图与动作帧
 * 文件：js/hero-visuals.js
 * 最后修改：v388（BUILD 388 / 1.9.388，2026-12-26）
 * 本版本改动：v388 嫦娥默认皮肤待机/移动静态本体接入方向帧（104×114 图集 2 张，13 向×8 帧×Ready02/FlyRun01，锚点 (52,96)），与 v387 杨戬同管线；其他英雄/皮肤/动作帧不变
 * 说明：野怪贴图、英雄对战小人、皮肤 3D 蒙皮图、默认/皮肤动作序列帧、贴图烘焙、脚下祥云、paintHero
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* 野怪贴图：小怪（抱桃小妖）、精英（踏云桃神），均取自原游戏素材 */
var CREEP_SPR = {
  small: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UTAGbhv9ao99HmxuXwXcxOkVn7b",
  elite: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OyD2bfbevoHDguxynYDcot9rn5g"
};
var CREEPIMG = {};
function loadCreepArt() {
  if (typeof Image === 'undefined') return;
  for (var k in CREEP_SPR) {
    if (CREEPIMG[k]) continue;
    var im = new Image(); im.crossOrigin = 'anonymous'; im.src = CREEP_SPR[k]; CREEPIMG[k] = im;
  }
}
/* 战斗小人贴图：直接从官方客户端模拟器里截取的原版对战形象（3D 小人截图 → 抠底 → 96px 高） */
var HERO_BODY = {
  ouyi: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VfjxbMai1onxRixhF84cJXurnNe",
  honghaier: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SMhrby3szoR0rJxZjObcT4gJnxd",
  qingshe: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PFOCbx88IoqHlcxSgcpcZ31hnNc",
  change: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Oaohb0k2yoigSwx4AqbcZtTlnGe",
  anglidaxian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Xa2Yb5v7MoTcTixaAoXcVNtonOe",
  jinjiao: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SNEKbbzFtooBlGxiLiucfaVtnyc",
  yangjian: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NhoQbdc3eoSnqAxYFTScoi3bnWg",
  julingshen: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Dy9MbSdwWop8Ttxeq1rcurkynqh",
  liushadawang: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/X1ALbJmiGo6UtOxOF7ScSqDjn29",
  baixiangwang: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZvFTbJzKeo1x0RxSrSQc2sfonkd",
  xiaobailong: "https://aka.doubaocdn.com/s/3acJcDkuGA"
};
/* 原版皮肤局内对战形象：从官方客户端皮肤 3D 模型 + 皮肤专属贴图直接软件蒙皮渲染（默认待机姿势，侧前 3/4 视角），
   键名 skin1..skinN 对应英雄展示页的皮肤按钮；默认皮肤仍用上面 HERO_BODY 的官方对战截图 */
var HERO_SKIN_BODY = {
  ouyi: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ERsnbT7tJopFgFxnxdfc8Mkpnkh'
  },
  honghaier: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OOtobdW3dotqSOxE9UgcyIaDnbf',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OfLJbPYe3oG5IzxNiA2cgkLqncv'
  },
  qingshe: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OnKWbBvfXodS5txxUSpcSc7enrf',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ro7PbiPPwojlI6x8tlKcURfengf',
    skin3: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TQ94bUPYiokOvwxZl2IcY7qxnjg',
    skin4: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TZDfbGd00oKxEUxFuYqcfWDEnbd'
  },
  change: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Q6t1bLxNtod5drxeDKFctCTRngf',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W0T4b4LM9oBZFGxelrwcRvcmnOd',
    skin3: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZKMSb3U2NoTUgcxchttcUUScnxh',
    skin4: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FPeqbyBkdoEVPdxGZM3cGQUqnOb'
  },
  anglidaxian: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/S3AfbLYeeosz5CxC9mIcYv1UnXg',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ps8WbXpojofLRZxi0VmcfxI9nFb'
  },
  jinjiao: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Dw1MbyaNSoB1puxUPqac6yBGnPd',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XzV9bhYFUo9CV3xlHPHcLeTnnrh',
    skin3: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/B2sxbJrfHoosfKx4ESZc04EDnFh'
  },
  yangjian: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/X2ttb2GjyopfnhxN3WzcyprUn0e',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UIejb0d3woqeCcx4VQgco5FRnvX',
    skin3: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HoyCboG1Yom0ARxIk9EcgBnGnBf',
    skin4: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IMhSb8NdfoTYcNxv80ycL2lZnTc',
    skin5: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YASQbnYRJoUM1zx9k6gc6j6Gnmb'
  },
  julingshen: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CSIfbrAP1oNwolxMaHtcFvYjnsf',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LLTTbAdtAoX3CFxnN8CcDxY3nSg',
    skin3: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LbzLbQ7nQo6Pojx6zxdcvP24nZe'
  },
  liushadawang: {
    skin1: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RqpMbgTYFoEqiwxdMlZcKmyKnNf',
    skin2: 'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JIz0bpnvhox9F1xwCM7cKTUynnc'
  },
  baixiangwang: {
    skin1: 'https://aka.doubaocdn.com/s/TU0zBroPdz',
    skin2: 'https://aka.doubaocdn.com/s/08ju7NDhJy',
    skin3: 'https://aka.doubaocdn.com/s/hV34qKAmjY'
  },
  xiaobailong: {
    skin1: 'https://aka.doubaocdn.com/s/god9Qt8Lhy',
    skin2: 'https://aka.doubaocdn.com/s/EOHily0bpc',
    skin3: 'https://aka.doubaocdn.com/s/NLVTUqxywV',
    skin4: 'https://aka.doubaocdn.com/s/dyD3KkHLJK'
  }
};
/* 默认英雄动作序列帧（v236）：每个英雄 普攻 atk + 3 个技能 s0/s1/s2；
   u=托管图 URL（横向 n 帧透明拼图），fw/fh=单元格宽高，d=原版片段时长（局内播放时压缩封顶） */
var HERO_ACTIONS = {
  ouyi: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PbRVbLqyAowigUxwvt8c4VarnDf", fw: 160, fh: 220, n: 10, d: 1.467 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XGhUbcTGNoFw0rxeGq2cpgWZnfc", fw: 164, fh: 220, n: 10, d: 0.767 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/N0MxbZombor5wRx35ZccdHnMnQc", fw: 160, fh: 220, n: 10, d: 1.567 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GYwFbBA4roQWfcx5PplcxGS7nGg", fw: 164, fh: 220, n: 10, d: 1.467 },
  },
  honghaier: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FwdAb6zGYosh6ExWODoc54kMnih", fw: 160, fh: 220, n: 10, d: 0.433 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XvGYb3hReowAMOxeXUucrUpQnph", fw: 160, fh: 220, n: 10, d: 0.333 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BT1EbLT27osKimxxQtlc2h7xnqc", fw: 160, fh: 220, n: 10, d: 0.567 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KRjlbRhvLoNOVvxEozhcdv8knDh", fw: 164, fh: 220, n: 10, d: 1.2 },
  },
  qingshe: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BPDPbLzDsohyVbxzTcrclN6Rnog", fw: 300, fh: 220, n: 10, d: 1.1 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NTTLbfieVou3Sqx5R8ecnhTpn7d", fw: 288, fh: 220, n: 10, d: 1.1 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OCE3bRtLioJErWxo0Hscb0d3nib", fw: 268, fh: 220, n: 10, d: 0.9 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/T2VNbLwmoo7aGkxfFK6cnttDnIh", fw: 416, fh: 220, n: 10, d: 1.4 },
  },
  change: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VTHKbmmSLoOUIgx9b3Oc9KtTntf", fw: 240, fh: 220, n: 10, d: 1.1 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Y8c8b20QZoT4QLxdiXMcJv1ynVg", fw: 208, fh: 220, n: 10, d: 2.0 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KeSYbGgTAo3nb8xROI3cC3AFnlg", fw: 240, fh: 220, n: 10, d: 1.433 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VJ0mbzaFIoti0IxHsATcQ8cwnKd", fw: 212, fh: 220, n: 10, d: 1.6 },
  },
  anglidaxian: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Toz9bP9tForPkTxPnn8cwdscn7c", fw: 160, fh: 220, n: 10, d: 1.2 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YlYSboG8hoa1ggxzddXc9gkFngf", fw: 184, fh: 220, n: 10, d: 1.2 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/I8tRbfkdUoBEoFx77MYccSCMnme", fw: 164, fh: 220, n: 10, d: 1.367 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Jiyab1Y8so92kjxzouAcllPwnHg", fw: 164, fh: 220, n: 10, d: 1.433 },
  },
  jinjiao: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TZlYbVr9FoulUyxgVmFcvUFwnbh", fw: 160, fh: 220, n: 10, d: 1.2 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LMt3b9XitorNThxTZiDcTdOCnRf", fw: 160, fh: 220, n: 10, d: 1.333 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CkFabTUt6onG4bx6c1Uc7xaQn9c", fw: 160, fh: 220, n: 10, d: 1.333 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RRwybCFTCo9EdgxzH2CcyPnxnBf", fw: 160, fh: 220, n: 10, d: 2.167 },
  },
  yangjian: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RQfgb5BjAoq8KYx2iK0cDKbHnXc", fw: 272, fh: 220, n: 10, d: 1.0 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HMoFbo4WFosNxIxfrBdcLhUAnTc", fw: 272, fh: 220, n: 10, d: 1.067 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ErdZbJUGRobTSTx4ZKCcO3hxnBY", fw: 212, fh: 220, n: 10, d: 1.167 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/EsVqbD8iToWHfDxQi14cF8f4ndI", fw: 212, fh: 220, n: 10, d: 1.4 },
  },
  julingshen: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CXf5boQGAoYVSlxDVVFcwTHWnMb", fw: 336, fh: 220, n: 10, d: 1.6 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DnsqbXNrloIrHdxjK7Xc5xl5n5g", fw: 312, fh: 220, n: 10, d: 0.7 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/D8rSbJlfDoPlt1xZfNmcVrdvndf", fw: 300, fh: 220, n: 10, d: 1.233 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/R8g6bM2E0olTHzxNFwgc5IoHnpg", fw: 228, fh: 220, n: 10, d: 2.367 },
  },
  liushadawang: {
    atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IqzmbNnfwosTvAxoFS9cb67bneh", fw: 256, fh: 220, n: 10, d: 1.333 },
    s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/I0dOb9MtMowSRvx8N1xcCvSDnYb", fw: 160, fh: 220, n: 10, d: 0.867 },
    s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UOnHb6GUmoZSE0xtSTDcHXWKn5b", fw: 236, fh: 220, n: 10, d: 1.533 },
    s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/A4RebAbSmoHlM5xxze3cESSZnqh", fw: 172, fh: 220, n: 10, d: 1.333 },
  },
  baixiangwang: {
    atk: { u: "https://aka.doubaocdn.com/s/Uqzuj5Fs3l", fw: 208, fh: 220, n: 10, d: 1.333 },
    s0: { u: "https://aka.doubaocdn.com/s/8m8ZBae503", fw: 284, fh: 220, n: 10, d: 1.333 },
    s1: { u: "https://aka.doubaocdn.com/s/RO4SGgYT0r", fw: 160, fh: 220, n: 10, d: 1.5 },
    s2: { u: "https://aka.doubaocdn.com/s/UGQrHvrT01", fw: 160, fh: 220, n: 10, d: 1.5 },
  },
  /* 小白龙默认皮肤：原版无 Attack01，按原版技能图标映射 atk(龙斩)=Skill01、s0(龙突)=Skill02、s1(龙舞)=Skill03、s2(龙威)=Skill04 */
  xiaobailong: {
    atk: { u: "https://aka.doubaocdn.com/s/7Qljze7u45", fw: 280, fh: 220, n: 10, d: 1.667 },
    s0: { u: "https://aka.doubaocdn.com/s/quEosl3ebj", fw: 224, fh: 220, n: 10, d: 1.267 },
    s1: { u: "https://aka.doubaocdn.com/s/S9CvDceo94", fw: 316, fh: 220, n: 10, d: 1.533 },
    s2: { u: "https://aka.doubaocdn.com/s/UawQZKoyfr", fw: 228, fh: 220, n: 10, d: 1.4 },
  },
};
/* 原版皮肤动作序列帧（v237）：结构 HERO_SKIN_ACTIONS[英雄id][skinN][动作]，字段同 HERO_ACTIONS */
var HERO_SKIN_ACTIONS = {
  ouyi: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LNu9bCIp8ooDaAxSkxNcirX9nvh", fw: 160, fh: 220, n: 10, d: 1.467 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZZf2b4pAkoDSGPxqrfVc2EE5nwh", fw: 164, fh: 220, n: 10, d: 0.767 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Y4K4bVtIWoVdjfxKsp4csSOnnMg", fw: 160, fh: 220, n: 10, d: 1.567 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Gl0WbG8CWov3VOxJrqgcNtRrn4d", fw: 164, fh: 220, n: 10, d: 1.467 },
    },
  },
  honghaier: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UtgQbp9PiodWO2xTQe9cP5DGnpe", fw: 160, fh: 220, n: 10, d: 0.433 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FAzVbCkcnozQRIxEwkgc2MPknNg", fw: 160, fh: 220, n: 10, d: 0.333 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YK87bTnSMoLsY8xzWMmcAboZnyh", fw: 160, fh: 220, n: 10, d: 0.567 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WvdobBfEronhcexDazBcmkPnn5b", fw: 164, fh: 220, n: 10, d: 1.2 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JUfFb7BqbotFz2xRlIYczolInag", fw: 160, fh: 220, n: 10, d: 0.433 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Dm9WbnqF5owMZ6xNdNIcaGcunSd", fw: 160, fh: 220, n: 10, d: 0.333 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SPpTbNwzPoZpfSx0AFIcl6W9ndT", fw: 160, fh: 220, n: 10, d: 0.567 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/D7MlbrxP7oE0OyxttzNcPZc0nIg", fw: 160, fh: 220, n: 10, d: 1.2 },
    },
  },
  qingshe: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BIafbHl1RooYh6xHKMkcqeTnnEb", fw: 280, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IDk2bq1Kcoa4gQxxHX1cNhtincg", fw: 272, fh: 220, n: 10, d: 1.1 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CLXLb02J7oVyBlxX5AdcvlGQnzb", fw: 252, fh: 220, n: 10, d: 0.9 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VM4fboYweopXexxi4l3clyyHnOb", fw: 388, fh: 220, n: 10, d: 1.4 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RnzvbK7rTotdS8xKdz1cV3rinoe", fw: 300, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BfCRb1InlopYiIxUxtlcGtnwnDh", fw: 288, fh: 220, n: 10, d: 1.1 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Qrs6buYhGoCyAbxJAFsczKrDnJ6", fw: 268, fh: 220, n: 10, d: 0.9 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/EIfSbjeUmojeYlxbwYzcGwaHnzd", fw: 416, fh: 220, n: 10, d: 1.4 },
    },
    skin3: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XUiubEQe6oQ5XUxGkPlcXdSYnog", fw: 268, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SJ0wbXjYPo37f0xe69kcTfp5nue", fw: 256, fh: 220, n: 10, d: 1.1 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XIyabnS0WozwZcxz5qwc1NMRnrc", fw: 236, fh: 220, n: 10, d: 0.9 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RmV8bcnmUopFnUxVCUWczIlznFh", fw: 360, fh: 220, n: 10, d: 1.4 },
    },
    skin4: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IZq8btPyMoFJMsxNI76cQielnMe", fw: 280, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DeC0bYRr5ozx6fxtLWJc5Z3rnhx", fw: 260, fh: 220, n: 10, d: 1.1 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TctzbvlxnosQjZxJStccqwfSnCf", fw: 236, fh: 220, n: 10, d: 0.9 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FpXbbobq9osu48xJzoQchhS6ntg", fw: 380, fh: 220, n: 10, d: 1.4 },
    },
  },
  change: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Faytb2pLOo3UTaxp9s7cXXNAnbc", fw: 240, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DJeXbgF5bohStzxOJt4cvVGbnje", fw: 216, fh: 220, n: 10, d: 2.0 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ImdobNMKjoatvnxc5CocJxTUnHf", fw: 236, fh: 220, n: 10, d: 1.433 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Aj4LbsJHmomQZNxlhSkc1QVLndf", fw: 216, fh: 220, n: 10, d: 1.6 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TTwUbQIX4o6Iypx2WyXckbXmnPc", fw: 264, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AwLXbjGGkoEEptx4aNZckCIWnEb", fw: 184, fh: 220, n: 10, d: 2.0 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Bn17brlTwopkWqxTqVQcykCCngr", fw: 224, fh: 220, n: 10, d: 1.433 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Lku2biPrnoZM3pxmvMscOOF9n9c", fw: 232, fh: 220, n: 10, d: 1.6 },
    },
    skin3: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PXBqbySdLoXLHXxeXyFcJNNKn2g", fw: 232, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UhcxbelctoudZUx4xrfcjs2anTc", fw: 240, fh: 220, n: 10, d: 2.0 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UJytbQWMxo6t2OxEtKwckHPgn0f", fw: 224, fh: 220, n: 10, d: 1.433 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WXXxbeSVQog61txV0JaczGJandP", fw: 220, fh: 220, n: 10, d: 1.6 },
    },
    skin4: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IJlVbHyltopmzdxoDTlc15gSnYd", fw: 256, fh: 220, n: 10, d: 1.1 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NnRcbcogPoRsKExaoVAcCERnnT1", fw: 208, fh: 220, n: 10, d: 2.0 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RkQlbmRhcobYUox9hOYcONJjnDf", fw: 220, fh: 220, n: 10, d: 1.433 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UYeab8jAboPauWxLpdKcyZHLnrc", fw: 228, fh: 220, n: 10, d: 1.6 },
    },
  },
  anglidaxian: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SduAbSu9Noh9DQxEGcfckgV6nQg", fw: 160, fh: 220, n: 10, d: 1.2 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OszkbVo3VoCOG0x3ExucLzcPnVc", fw: 184, fh: 220, n: 10, d: 1.2 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W2yhbXfk0okAsPxPWcKcmNF8n4g", fw: 164, fh: 220, n: 10, d: 1.367 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZaBIbArkpoIH6YxfeyicZ96ynhd", fw: 164, fh: 220, n: 10, d: 1.433 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LGrtbTaJeohaxkx0ViHccjlRnwg", fw: 164, fh: 220, n: 10, d: 1.2 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/D3FKbGbwMoD89txAZGVcxWNEnsd", fw: 184, fh: 220, n: 10, d: 1.2 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LaxRbhTQuoLxrCxkVxVcWjcvnBh", fw: 164, fh: 220, n: 10, d: 1.367 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PEORbxUC5oBAD7xhJtqcxvO9nmd", fw: 168, fh: 220, n: 10, d: 1.433 },
    },
  },
  jinjiao: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/I8YVbYoOAoLleHxFPclc9wdmnag", fw: 160, fh: 220, n: 10, d: 1.2 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JBQ1bvVadoyZotxtldfc3XI1n8U", fw: 160, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OafHbTOGZoOygixx3n7cYy7WnEh", fw: 160, fh: 220, n: 10, d: 1.333 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CfykbgEV8ojMYaxHE99cmn9ynqb", fw: 160, fh: 220, n: 10, d: 2.167 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IH5TbAQYComIWcxnwt0coZCInod", fw: 160, fh: 220, n: 10, d: 1.2 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PFeWb2XXromgWXx3i8zcHxYhnOh", fw: 160, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LGpXbeXLmo8PjsxdNRscZmc6nAY", fw: 160, fh: 220, n: 10, d: 1.333 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Q45tbJbJvoLYj9x06OqcxioSnqe", fw: 160, fh: 220, n: 10, d: 2.167 },
    },
    skin3: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SxL4bkVyZoh5LrxqPtYchl97nwf", fw: 164, fh: 220, n: 10, d: 1.2 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WZP9bYrRNoeWfFxktV5cpF7pnaf", fw: 160, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/D5G0badtQoLnp8xLVbyc2n6GnQf", fw: 160, fh: 220, n: 10, d: 1.333 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WjwIbo4YLo0q26xU2rocBrLbnXe", fw: 168, fh: 220, n: 10, d: 2.167 },
    },
  },
  yangjian: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZsjjbJsDqoY5IKxf8DmcQSb3nOe", fw: 272, fh: 220, n: 10, d: 1.0 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/I6K3bZJyFouNtsxN4rMcxeKYn0c", fw: 272, fh: 220, n: 10, d: 1.067 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PWF1bEaMhomYchx7zvYcAe45nFh", fw: 212, fh: 220, n: 10, d: 1.167 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DwECbpMz4o1SFBxjVM8cClLknTb", fw: 212, fh: 220, n: 10, d: 1.4 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RRvUb7UFLomtIcxHbbScDDRinod", fw: 264, fh: 220, n: 10, d: 1.0 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XAmBblarIooVC9xnoPWcxLyBnGf", fw: 272, fh: 220, n: 10, d: 1.067 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JWGXbkrVSoZzhZxuVdEcL7lBnDz", fw: 212, fh: 220, n: 10, d: 1.167 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Wqx3bEsKio4O80xGJgPcb9lJnLd", fw: 208, fh: 220, n: 10, d: 1.4 },
    },
    skin3: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KAkwbIDPLoZVt5xAuxDcUG7Inpg", fw: 264, fh: 220, n: 10, d: 1.0 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HJJEb8gIDoN3wfxrQJ7cqqQHnud", fw: 248, fh: 220, n: 10, d: 1.067 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BH8Rb4RAWoqvpexU56Kcj2eVnEb", fw: 204, fh: 220, n: 10, d: 1.167 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Grzpbsu7koCFWFxw6C3ce6ZNn5c", fw: 168, fh: 220, n: 10, d: 1.4 },
    },
    skin4: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/J59CbpcpPotahZx4bd2cO3H6nzf", fw: 188, fh: 220, n: 10, d: 1.0 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CaanbKRiCoxXoFxt8QCcCd9Qnne", fw: 176, fh: 220, n: 10, d: 1.067 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RjrsbEaTKoO7z4x3llvcpsLMnFf", fw: 160, fh: 220, n: 10, d: 1.167 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Py5RbTRa8oNrVExyGwlcprhonQh", fw: 160, fh: 220, n: 10, d: 1.4 },
    },
    skin5: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IT4Cbs5t3oU7O9xh9rqcVXqynAg", fw: 264, fh: 220, n: 10, d: 1.0 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SCNMbvldsoRCW7xAPwSc1p8Enlg", fw: 268, fh: 220, n: 10, d: 1.067 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/OfsjbQWPjo9Mfcx9ErOcGkfVn2g", fw: 204, fh: 220, n: 10, d: 1.167 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UzqcbgNtaoT5p8xnRQocRvEMn2e", fw: 212, fh: 220, n: 10, d: 1.4 },
    },
  },
  julingshen: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FSl8bFYrXoXKrSx09YXcdjXMn5g", fw: 396, fh: 220, n: 10, d: 1.6 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GMNBbMDTmo3eHtxPzXrc8ORHn9c", fw: 352, fh: 220, n: 10, d: 0.7 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VFlnbBSktoM8FrxuMBecjhzOnEc", fw: 352, fh: 220, n: 10, d: 1.233 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/N5NFb4cRrobxtcxHLEAcWA0SnYf", fw: 264, fh: 220, n: 10, d: 2.367 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GLk2bTFEpoNYA6xzGepc0sxGnvf", fw: 336, fh: 220, n: 10, d: 1.6 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TQHnb41p3oovkox46zUcDAGwnPg", fw: 312, fh: 220, n: 10, d: 0.7 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HtrpbDGoCoiUV7xDDukchmsInQc", fw: 300, fh: 220, n: 10, d: 1.233 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Kp6AbE358ozzvvxmdpscbTlvn7g", fw: 228, fh: 220, n: 10, d: 2.367 },
    },
    skin3: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HGWcbnzbOosOhZxvxP7cV030nch", fw: 284, fh: 220, n: 10, d: 1.6 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/EShQbnFtEoSH0QxaqICcLH26n4g", fw: 304, fh: 220, n: 10, d: 0.7 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SEv4b3nHYoYdQwxKBbLct6F4nKf", fw: 232, fh: 220, n: 10, d: 1.233 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/U42SbyQGQoZ4MhxRtqKcJAAMn4c", fw: 188, fh: 220, n: 10, d: 2.367 },
    },
  },
  liushadawang: {
    skin1: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DriCbHe0AodE07xizwqciVUXnOc", fw: 256, fh: 220, n: 10, d: 1.333 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/MQE9bnoYSobHn2xAjNxclnmBnvb", fw: 160, fh: 220, n: 10, d: 0.867 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ukm9bwXbAoTUI8xvgkQcb5RZnJg", fw: 236, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TV1YbyoWwoQ6m9xKHUWcDDEhnmc", fw: 172, fh: 220, n: 10, d: 1.333 },
    },
    skin2: {
      atk: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KDUAbyFBeohkOFxAbRlc3tRanEd", fw: 260, fh: 220, n: 10, d: 1.333 },
      s0: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W5cabAVP9o5ffrxXJD9c4vbYnyg", fw: 160, fh: 220, n: 10, d: 0.867 },
      s1: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BVAqbQAPmohFXGxCGkwcCBNAnsf", fw: 216, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ig6HbsqyOoWGy3xGJmgcbsYFnGc", fw: 168, fh: 220, n: 10, d: 1.333 },
    },
  },
  baixiangwang: {
    skin1: {
      atk: { u: "https://aka.doubaocdn.com/s/IINtifI5hH", fw: 208, fh: 220, n: 10, d: 1.333 },
      s0: { u: "https://aka.doubaocdn.com/s/j0IVevaXq2", fw: 284, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://aka.doubaocdn.com/s/1AG8V0Y5hj", fw: 160, fh: 220, n: 10, d: 1.5 },
      s2: { u: "https://aka.doubaocdn.com/s/VshRDTU0QV", fw: 160, fh: 220, n: 10, d: 1.5 },
    },
    skin2: {
      atk: { u: "https://aka.doubaocdn.com/s/PNZcD47FJN", fw: 216, fh: 220, n: 10, d: 1.333 },
      s0: { u: "https://aka.doubaocdn.com/s/wGd4DMWHiW", fw: 284, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://aka.doubaocdn.com/s/C2NawwIY3Q", fw: 160, fh: 220, n: 10, d: 1.5 },
      s2: { u: "https://aka.doubaocdn.com/s/KjxpnifjgY", fw: 160, fh: 220, n: 10, d: 1.5 },
    },
    skin3: {
      atk: { u: "https://aka.doubaocdn.com/s/JdFgSAhXZP", fw: 204, fh: 220, n: 10, d: 1.333 },
      s0: { u: "https://aka.doubaocdn.com/s/DvaUEpsNyw", fw: 320, fh: 220, n: 10, d: 1.333 },
      s1: { u: "https://aka.doubaocdn.com/s/UwBZSOKUpS", fw: 164, fh: 220, n: 10, d: 1.5 },
      s2: { u: "https://aka.doubaocdn.com/s/yILYoC4crt", fw: 160, fh: 220, n: 10, d: 1.5 },
    },
  },
  xiaobailong: {
    skin1: {
      atk: { u: "https://aka.doubaocdn.com/s/nxmSJKPXDk", fw: 276, fh: 220, n: 10, d: 1.667 },
      s0: { u: "https://aka.doubaocdn.com/s/Wwxq8s6arv", fw: 212, fh: 220, n: 10, d: 1.267 },
      s1: { u: "https://aka.doubaocdn.com/s/zzK0BTwq0Q", fw: 324, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://aka.doubaocdn.com/s/8Q5V3NUExo", fw: 232, fh: 220, n: 10, d: 1.4 },
    },
    skin2: {
      atk: { u: "https://aka.doubaocdn.com/s/4TbosOXuz6", fw: 280, fh: 220, n: 10, d: 1.667 },
      s0: { u: "https://aka.doubaocdn.com/s/ml782SAH8j", fw: 224, fh: 220, n: 10, d: 1.267 },
      s1: { u: "https://aka.doubaocdn.com/s/CJjVzRV9fV", fw: 316, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://aka.doubaocdn.com/s/Ofu8gNGgGH", fw: 228, fh: 220, n: 10, d: 1.4 },
    },
    skin3: {
      atk: { u: "https://aka.doubaocdn.com/s/HGDCdvZPLk", fw: 196, fh: 220, n: 10, d: 1.667 },
      s0: { u: "https://aka.doubaocdn.com/s/EgFVVMHRJc", fw: 224, fh: 220, n: 10, d: 1.133 },
      s1: { u: "https://aka.doubaocdn.com/s/Uwb5T8fU3z", fw: 192, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://aka.doubaocdn.com/s/5UEKDUHI60", fw: 184, fh: 220, n: 10, d: 1.4 },
    },
    skin4: {
      atk: { u: "https://aka.doubaocdn.com/s/fQMVAKbVXv", fw: 280, fh: 220, n: 10, d: 1.667 },
      s0: { u: "https://aka.doubaocdn.com/s/aXIkvKRm7D", fw: 260, fh: 220, n: 10, d: 1.267 },
      s1: { u: "https://aka.doubaocdn.com/s/U80mQWLtPS", fw: 316, fh: 220, n: 10, d: 1.533 },
      s2: { u: "https://aka.doubaocdn.com/s/hfUyl9VY3F", fw: 240, fh: 220, n: 10, d: 1.4 },
    },
  },
};
var CLOUD_URL = "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Pnf9buWg0oimC4x5jkrcUuY6nad";
var CLOUDIMG = null;
function loadCloudArt() {
  if (typeof Image === 'undefined' || CLOUDIMG) return;
  CLOUDIMG = new Image(); CLOUDIMG.crossOrigin = 'anonymous'; CLOUDIMG.src = CLOUD_URL;
}
/* 仙鹤形态：原版 npc/xianhe_01 飞行动画 Fly02 序列帧（12 帧，v336 原版复刻） */
var CRANE_SPR_URL = "https://aka.doubaocdn.com/s/rFuGUyUcVQ";
var CRANEIMG = null;
var CRANE_SHEET = { fw: 212, fh: 152, n: 12, d: 1.067 };
function loadCraneArt() {
  if (typeof Image === 'undefined' || CRANEIMG) return;
  CRANEIMG = new Image(); CRANEIMG.crossOrigin = 'anonymous'; CRANEIMG.src = CRANE_SPR_URL;
}
/* 战斗小人 / 皮肤贴图：改为按需加载（首页预览只拉当前出战英雄，进入战斗再拉本局用到的英雄） */
var BODYIMG = {}, BODYBAKE = {};
function heroBodyKey(k, skin) {
  if (skin && skin !== 'default' && typeof HERO_SKIN_BODY !== 'undefined' && HERO_SKIN_BODY[k] && HERO_SKIN_BODY[k][skin]) return k + '|' + skin;
  return k;
}
function heroBodySrc(key) {
  var p = String(key || '').split('|');
  if (p.length > 1) {
    var m = HERO_SKIN_BODY[p[0]];
    if (m && m[p[1]]) return m[p[1]];
  }
  return HERO_BODY[key] || '';
}
function ensureBodyImg(k, skin) {
  if (typeof Image === 'undefined') return null;
  var key = heroBodyKey(k, skin);
  if (BODYIMG[key]) return BODYIMG[key];
  var src = heroBodySrc(key);
  if (!src) return null;
  var im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = function () { BODYBAKE[key] = null; try { bakeBody(key, 'default'); } catch (e) {} };
  im.src = src; BODYIMG[key] = im;
  return im;
}
/* 战斗素材总预加载：进入战斗前按本局英雄加载，或在首页空闲时后台预热 */
function preloadBattleArt(pairs) {
  if (typeof Image === 'undefined') return;
  try { loadCreepArt(); loadCloudArt(); loadCraneArt(); } catch (e) {}
  /* v387/v388：本局有杨戬/嫦娥（或全量预加载）时提前加载对应两张方向帧图集；都没有的对局不拉这 ~2.5MB */
  var _yjWant = !pairs || !pairs.length;
  var _ceWant = !pairs || !pairs.length;
  if (pairs && pairs.length) {
    for (var yi = 0; yi < pairs.length; yi++) {
      var yp = pairs[yi];
      var yid = yp && (yp[0] || yp.id);
      if (yid === 'yangjian') _yjWant = true;
      else if (yid === 'change') _ceWant = true;
    }
  }
  if (_yjWant) { try { r2Preload('yangjian'); } catch (e) {} }
  if (_ceWant) { try { r2Preload('change'); } catch (e) {} }
  if (pairs && pairs.length) {
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i]; if (!p) continue;
      var id = p[0] || p.id; var skin = p[1] || p.skin || 'default';
      if (!id) continue;
      ensureBodyImg(id, 'default');
      ensureBodyImg(id, skin);
    }
  } else {
    for (var k in HERO_BODY) ensureBodyImg(k, 'default');
  }
  try { if (typeof spritesLoadBattleArt === 'function') spritesLoadBattleArt(); } catch (e) {}
  try { if (typeof liushaLoadBattleArt === 'function') liushaLoadBattleArt(); } catch (e) {}
  try { if (typeof hhPreloadArt === 'function') hhPreloadArt(); } catch (e) {}
}
/* 通用烘焙：把"描边 + 本体 + 闪白版"烘成小图，战斗里每个单位只需 1~2 次 drawImage */
function bakeSprite(im, ink, pad) {
  pad = pad || 2;
  var W = im.naturalWidth, H = im.naturalHeight;
  var sil = document.createElement('canvas');
  sil.width = W; sil.height = H;
  var sx = sil.getContext('2d');
  sx.drawImage(im, 0, 0);
  sx.globalCompositeOperation = 'source-in';
  sx.fillStyle = ink; sx.fillRect(0, 0, W, H);
  var cv = document.createElement('canvas');
  cv.width = W + pad * 2; cv.height = H + pad * 2;
  var x = cv.getContext('2d');
  x.imageSmoothingEnabled = false;
  for (var dx = -pad; dx <= pad; dx += pad) for (var dy = -pad; dy <= pad; dy += pad) x.drawImage(sil, pad + dx, pad + dy);
  x.drawImage(sil, pad, pad);
  x.drawImage(im, pad, pad);
  var fl = document.createElement('canvas');
  fl.width = W; fl.height = H;
  var fx2 = fl.getContext('2d');
  fx2.drawImage(sil, 0, 0);
  fx2.globalCompositeOperation = 'source-in';
  fx2.fillStyle = '#fff6e2'; fx2.fillRect(0, 0, W, H);
  return { cv: cv, flash: fl, w: W + pad * 2, h: H + pad * 2, ow: W, oh: H, pad: pad };
}
/* 画布是否全空（图片还没解码完就 bake 会得到空图，不能缓存） */
function cvBlank(cv){
  try {
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (var i = 3; i < d.length; i += 4 * 5) { if (d[i] > 10) return false; }
    return true;
  } catch (e) { return false; }
}
/* v386：按倍率烘一张亮度缓存（RGB 精确乘 mul、alpha 原样保留）：0.90 朝上/背向压暗、1.03 朝下略亮。
   只在 bakeBody 里按英雄/皮肤烘一次（预烘期内完成），绘制每帧只选缓存，不跑 filter、不逐帧改像素 */
function bakeBodyShade(src, mul) {
  var cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  var x = cv.getContext('2d');
  x.drawImage(src, 0, 0);
  var im = x.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (var i = 0; i < d.length; i += 4) {
    var r = d[i] * mul, g = d[i + 1] * mul, b = d[i + 2] * mul;
    d[i] = r > 255 ? 255 : (r + 0.5) | 0;
    d[i + 1] = g > 255 ? 255 : (g + 0.5) | 0;
    d[i + 2] = b > 255 ? 255 : (b + 0.5) | 0;
  }
  x.putImageData(im, 0, 0);
  return cv;
}
/* 把"描边 + 立绘"烘到一张小图里：战斗里每个英雄只需一次 drawImage（原来要十来次） */
function bakeBody(k, skin){
  var key = heroBodyKey(k, skin);
  var im = ensureBodyImg(k, skin);
  if (!im || !im.naturalWidth) return null;
  if (BODYBAKE[key]) return BODYBAKE[key];
  var b = bakeSprite(im, '#241318', 3);
  if (cvBlank(b.cv)) return null;          // 图还没解码好，下一帧再烘
  /* v386：朝向亮度缓存——在 bakeBody 里一次性烘好（按英雄/皮肤懒烘，战斗中不再建 canvas）：
     dark = 0.90 亮度（朝上/背向），lit = 约 1.03 亮度（朝下/面向镜头）；绘制时只选缓存，不用每帧 filter */
  b.dark = bakeBodyShade(b.cv, 0.90);
  b.lit = bakeBodyShade(b.cv, 1.03);
  BODYBAKE[key] = b;
  try { if (typeof MSLOG !== 'undefined' && MSLOG.pfBake) MSLOG.pfBake(); } catch (e0) {}
  return BODYBAKE[key];
}
/* 贴图加载完成后的预烘由 ensureBodyImg 的 onload 处理（仅针对实际用到的英雄/皮肤） */
/* 英雄脚下的祥云：单路径并集填充，先灰蓝轮廓再填白色，无内部接缝
   —— 祥云是纯静态图形，预烘焙成 3 倍超采样精灵，每帧只 drawImage 一次
   （原来每朵云每帧要建 14 个圆 + 2 次并集填充，一屏 4~8 个单位就是上百次 arc） */
var CLOUD_SPR = [null, null], CLOUD_SPR_GM = [null, null], CLOUD_SPR_R = 12, CLOUD_SPR_W = 2.6, CLOUD_SPR_H = 1.7;
function drawCloudShape(c, cx, cy, r, fr) {
  const lobes = [
    [-0.78, 0.10, 0.34], [-0.38, 0.18, 0.40], [0.06, 0.20, 0.42], [0.50, 0.14, 0.36],
    [-0.44, -0.06, 0.34], [0.00, -0.14, 0.38], [0.42, -0.04, 0.32]
  ];
  /* v402：2 帧缓慢流动——第 2 帧各云瓣横向轻移+大小微变，预烘成独立帧，不逐帧建 canvas */
  const shx = [0.10, -0.07, 0.08, -0.06, -0.08, 0.07, -0.05], shr = [1.05, 0.94, 1.04, 0.95, 0.96, 1.05, 0.93];
  function lobesPath(k) {
    c.beginPath();
    for (var i = 0; i < lobes.length; i++) {
      var dx = lobes[i][0] + (fr ? shx[i] : 0), dy = lobes[i][1], rr = lobes[i][2] * (fr ? shr[i] : 1);
      var x = cx + dx * r, y = cy + dy * r, rad = rr * r * k;
      c.moveTo(x + rad, y);
      c.arc(x, y, rad, 0, 6.283);
    }
    c.fill();
  }
  c.save();
  c.globalAlpha = 0.10; c.fillStyle = '#3a4658';
  c.beginPath(); c.ellipse(cx, cy + r * 0.70, r * 0.84, r * 0.13, 0, 0, 6.283); c.fill();
  c.globalAlpha = 1;
  /* v418（Round41）：压白——脚下祥云/场上云团整体降亮约 9%（默认/轻档）；?grade=0 回退 417 原色。
     不改云形/半径/位置/2 帧动画/判定，不用 alpha 变透明。 */
  var _gm = (typeof gradeMode === 'function') ? gradeMode() : 0;
  var _cRim = '#b8c7dc', _cBody = '#fdfeff', _cIn = '#e7eff9';
  if (_gm === 2 || _gm === 3) { _cRim = '#a6b7ce'; _cBody = '#e4e8ee'; _cIn = '#d1dae6'; }
  else if (_gm === 1) { _cRim = '#afbfd5'; _cBody = '#f0f3f6'; _cIn = '#dce4ef'; }
  c.fillStyle = _cRim; lobesPath(1.14);
  c.fillStyle = _cBody; lobesPath(1.0);
  c.globalAlpha = 0.5; c.fillStyle = _cIn;
  c.beginPath(); c.ellipse(cx, cy + r * 0.34, r * 0.70, r * 0.18, 0, 0, 6.283); c.fill();
  c.restore();
}
function cloudHeroSpriteAt(fr) {
  fr = fr ? 1 : 0;
  /* v419：祥云精灵缓存按当前调色档位分键。首页预览可能早于 gradeMode 定义先烘过第 0 档底色，
     进战斗后若档位不同必须重烘，否则轻档/冷档偶发拿到 417 白云（R 通道偏高、逐像素比对不稳）。 */
  var _cgm = (typeof gradeMode === 'function') ? gradeMode() : 0;
  if (CLOUD_SPR[fr] && CLOUD_SPR_GM[fr] === _cgm) return CLOUD_SPR[fr];
  const r = CLOUD_SPR_R, SS = 3;
  const W = CLOUD_SPR_W * r, H = CLOUD_SPR_H * r;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(W * SS); cv.height = Math.ceil(H * SS);
  const g = cv.getContext('2d');
  g.scale(SS, SS);
  g.translate(W / 2 + 0.13 * r, H / 2 - 0.13 * r);
  drawCloudShape(g, 0, 0, r, fr);
  CLOUD_SPR[fr] = cv;
  CLOUD_SPR_GM[fr] = _cgm;
  return cv;
}
function cloudHeroSprite() { return cloudHeroSpriteAt(0); }
function paintCloud(c, cx, cy, r) {
  r = r || 10;
  const spr = cloudHeroSprite();
  const W = CLOUD_SPR_W * r, H = CLOUD_SPR_H * r;
  c.drawImage(spr, cx - W / 2 - 0.13 * r, cy - H / 2 + 0.13 * r, W, H);
}
function AHW(body) { return 24 * body.w / body.h; }
/* 脚没露出来（坐在坐骑里）的英雄不画祥云：红孩儿坐火轮小车 */
var FEET_HIDDEN = { honghaier: 1 };
/* v375：英雄脚下椭圆影子预烘焙成小精灵（0.30 黑椭圆，3x），每帧 1 次 drawImage 取代 改 alpha + fillStyle + beginPath + ellipse + fill */
var HSHADOW_SPR = null;
function heroShadowSprite() {
  if (HSHADOW_SPR) return HSHADOW_SPR;
  var W = 11.6, H = 4.4, SS = 4;
  var cv = document.createElement('canvas');
  cv.width = Math.ceil(W * SS); cv.height = Math.ceil(H * SS);
  var g = cv.getContext('2d'); g.scale(SS, SS);
  g.fillStyle = 'rgba(0,0,0,0.30)';
  g.beginPath(); g.ellipse(W / 2, H / 2, 5.4, 1.8, 0, 0, 6.283); g.fill();
  HSHADOW_SPR = cv; return cv;
}

/* v377：英雄脚下「影子 + 祥云」合成为一张底盘精灵（两者相对身体坐标固定，只依赖祥云半径与开关）。
   v402：同一张精灵改为上下两帧（祥云 2 帧缓慢流动；影子若启用两帧相同），每帧仍只 drawImage 1 次。 */
var HERO_BASE_CV = {};
function heroBaseSprite(cloudR, shadow) {
  var _bgm = (typeof gradeMode === 'function') ? gradeMode() : 0;
  const key = (cloudR ? cloudR.toFixed(2) : '0') + '|' + (shadow ? 1 : 0) + '|' + _bgm;
  let sp = HERO_BASE_CV[key];
  if (sp) return sp;
  const SS = 3, W = 40, H = 26, ox = 21, oy = 5;
  const cv = document.createElement('canvas');
  cv.width = W * SS; cv.height = H * 2 * SS;
  const g = cv.getContext('2d'); g.scale(SS, SS);
  for (var fr = 0; fr < 2; fr++) {
    g.save(); g.translate(0, fr * H);
    if (shadow) g.drawImage(heroShadowSprite(), -5.8 + ox, 6 - 2.2 + oy, 11.6, 4.4);
    if (cloudR) {
      const cw = CLOUD_SPR_W * cloudR, ch = CLOUD_SPR_H * cloudR;
      g.drawImage(cloudHeroSpriteAt(fr), -cw / 2 - 0.13 * cloudR + ox, 6.5 - ch / 2 + 0.13 * cloudR + oy, cw, ch);
    }
    g.restore();
  }
  sp = { cv: cv, ox: ox, oy: oy, W: W, H: H, pxW: Math.ceil(W * SS), pxH: Math.ceil(H * SS) };
  HERO_BASE_CV[key] = sp;
  return sp;
}
/* ============ v387：杨戬默认皮肤方向帧（用户 r2 成品包，只替换待机/移动静态本体）；v388 起同管线接入嫦娥 ============
   素材原样来自各自 r2 包（2px 描边已烘进帧内），不重烘/不调色/不裁切/不加帧减帧：
   - 杨戬：96×114，2 张图集 1248×912 = 13 列（β=-90°..+90°，每 15° 一档）× 8 行（帧 0..7）；待机 Ready02 1.5s、移动 FlyRun01 2.0s；整帧 33.6 世界单位高、28.295 宽，锚点 (56,100) 对齐 (0,2.5)；
   - 嫦娥：104×114，2 张图集 1352×912 = 13 列 × 8 行；待机 Ready02 2.0s、移动 FlyRun01 2.0s；整帧 33.6 世界单位高、30.652 宽，锚点 (52,96) 对齐 (0,2.5)；
   - 选档：β=屏幕朝向方位角（0=右，90=朝下/面向镜头，180=左，-90=朝上/背向），按 manifest.mirror_rule：
     β∈[-90,90] 取 d((β+90)/15) 不镜像；其余 β'=180-β 回卷后取档并水平镜像（ctx.scale(-1,1)，镜像不另存文件）。
   只读本地视觉字段（yaw 朝向角 / moved / 位置位移）；不改网络字段、不改任何数值判定。 */
var YJ_R2 = {
  fw: 96, fh: 114, frames: 8,
  frameH: 33.6, frameW: 33.6 * 96 / 114,               // 28.2947368 世界单位宽
  x0: -56 * (33.6 / 114), y0: -100 * (33.6 / 114),     // 以锚点为原点后，整帧左上角的局部偏移
  idle: { src: 'assets/yangjian_r2/ready02_atlas.png', dur: 1.5 },
  run: { src: 'assets/yangjian_r2/flyrun01_atlas.png', dur: 2.0 }
};
var CE_R2 = {
  fw: 104, fh: 114, frames: 8,
  frameH: 33.6, frameW: 33.6 * 104 / 114,              // 30.6526316 世界单位宽
  x0: -52 * (33.6 / 114), y0: -96 * (33.6 / 114),      // 锚点像素 (52,96)
  idle: { src: 'assets/change_r2/ready02_atlas.png', dur: 2.0 },
  run: { src: 'assets/change_r2/flyrun01_atlas.png', dur: 2.0 }
};
var YJ_R2_IMG = {};
var CE_R2_IMG = {};
function r2DefOf(id) { return id === 'change' ? CE_R2 : YJ_R2; }
function r2ImgsOf(id) { return id === 'change' ? CE_R2_IMG : YJ_R2_IMG; }
/* 同源本地素材：不设 crossOrigin（避免壳兜底 file:// 路径被 CORS 拦），也不读像素，仅 drawImage */
function r2Img(id, clip) {
  var R2 = r2DefOf(id), IMGS = r2ImgsOf(id);
  var def = clip === 'run' ? R2.run : R2.idle;
  var im = IMGS[clip];
  if (!im) {
    if (typeof Image === 'undefined') return null;
    im = new Image();
    im.src = def.src;
    IMGS[clip] = im;
    return null;
  }
  if (im.complete && im.naturalWidth >= R2.fw && im.naturalHeight >= R2.fh) return im;
  return null;
}
function r2Preload(id) { r2Img(id, 'idle'); r2Img(id, 'run'); }
function yjR2Img(clip) { return r2Img('yangjian', clip); }
function yjR2Preload() { r2Preload('yangjian'); }
/* β 选档（输入为角度）：严格按 manifest.mirror_rule：
   β∈[-90,90] → col=round((β+90)/15) 不镜像；其余 β'=180-β 回卷 [-180,180] 后取档并镜像。
   返回 列号 | (镜像<<4)，纯数字不分配对象。 */
function yjR2DirCode(beta) {
  var b = ((beta + 180) % 360 + 360) % 360 - 180;      // [-180, 180)
  /* 正上/正下边界（±90°）的浮点误差吸附：0.001° 内贴到 ±90，避免平滑收敛到 269.99999999° 时多翻一次镜像 */
  if (b < -90 && b > -90.001) b = -90; else if (b > 90 && b < 90.001) b = 90;
  var col, mir = 0;
  if (b >= -90 && b <= 90) {
    col = Math.round((b + 90) / 15);
  } else {
    var b2 = ((180 - b + 180) % 360 + 360) % 360 - 180; // β'=180-β 回卷到 [-90, 90]
    col = Math.round((b2 + 90) / 15);
    mir = 1;
  }
  if (col < 0) col = 0; else if (col > 12) col = 12;
  return col | (mir << 4);
}
/* ============ v384：小青 / 二郎神 / 白象王 方向性动作表现（纯视觉，不进快照） ============
   原版 TbSkill 方向选帧规则只落到本机表现：
   - 普攻：6 方向（水平/朝下/朝上 × 左右手 AtkSign 1/2），坐标 y 向下为正，|dx|>|dy| 判水平，否则 dy>0 朝下、dy<0 朝上；
     小青/二郎神 原版 action 0~5，白象王 0,1 / 3,4 / 6,7；二郎神无 GetBuff(1005) 时整体 +24（第二套兵器动作，仅记索引，条图仍复用 atk）
   - 二郎神三连斩：5 方向（tan = dirY/|dirX|，dirY 取原版 y 向上口径 = -dy），1/2/3 段分别取 s0 条图 0~5 / 2~7 / 4~9 帧窗，3 秒内连放递进
   硬边界：只在现有条图上做绘制变换/帧窗/现有 FX 方向弧；不新增贴图、画布，战斗帧内不创建对象。 */
var DIR_ATK_IDS = { qingshe: 1, yangjian: 1, baixiangwang: 1 };
var DIR_ATK_ACT = {
  qingshe: [[0, 1], [2, 3], [4, 5]],
  yangjian: [[0, 1], [2, 3], [4, 5]],
  baixiangwang: [[0, 1], [3, 4], [6, 7]]
};
var YJ_DASH_WINDOW = 3.0;
function atkDirOf(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return 0;   // 水平
  return dy > 0 ? 1 : 2;                       // 1 朝下 / 2 朝上
}
/* 原版三突 5 方向：Lua 的 dirY 是 y 向上口径，复刻坐标 y 向下，这里用 -dy 换算，避免正上/正下颠倒 */
function yjDashDirOf(dx, dy) {
  var ty = -dy;
  var tan = ty / (Math.abs(dx) || 1e-6);
  if (tan > 2.414) return 0;                   // 正上
  if (tan > 0.414) return 1;                   // 斜上
  if (tan > -0.414) return 2;                  // 水平
  if (tan > -2.414) return 3;                  // 斜下
  return 4;                                    // 正下
}
/* 普攻起手前调用：AtkSign 1/2 交替 + 6 方向（只对三英雄生效；其他英雄不调用=与 383 完全一致） */
function prepAtkVisual(h, t) {
  if (!h || !h.def || !DIR_ATK_IDS[h.def.id] || !t) return null;
  var dx = t.x - h.x, dy = t.y - h.y;
  h.atkSign = (h.atkSign === 1) ? 2 : 1;
  h.actDir = atkDirOf(dx, dy);
  var idx = DIR_ATK_ACT[h.def.id][h.actDir][h.atkSign - 1];
  if (h.def.id === 'yangjian') idx += 24;
  h.actIdx = idx;
  return { dir: h.actDir, sign: h.atkSign, idx: idx };
}
/* 二郎神三连斩起手：3 秒窗口内连放 1→2→3 段，超过 3 秒回第 1 段；同时记 5 方向 */
function yjDashVisualStart(h, ax, ay) {
  if (!h || !h.def || h.def.id !== 'yangjian') return null;
  var prev = h.yjDashStage | 0;
  var st = ((h.yjDashT || 0) > 0 && prev >= 1 && prev < 3) ? prev + 1 : 1;
  h.yjDashStage = st;
  h.yjDashT = YJ_DASH_WINDOW;
  h.yjDashDir = yjDashDirOf(ax - h.x, ay - h.y);
  return { stage: st };
}
function yjBladeColor(h) { return (h && h.wep) ? '#9fe4ff' : '#ff7a2a'; }
function atkArcColor(h) {
  if (!h || !h.def) return '#fff6d8';
  if (h.def.id === 'yangjian') {
    if (h.wep) return '#9fe4ff';
    if (h.buffs && h.buffs.yjPower > 0) return '#ff7a2a';
    return '#e8a06a';
  }
  if (h.def.id === 'baixiangwang') return '#ffd28a';
  return '#fff6d8';
}
/* ============ v386：待机/移动微动作 + 轮盘朝向跟随（纯视觉，不进快照） ============
   原版依据：陆地 Ready01（1.67~3.33s）、飞行/骑乘 FlyIdle01（0.93~3.33s）；本实现取陆地 1.7~3.0s、
   飞行/骑乘 1.0~2.0s（嫦娥飘浮、红孩儿坐火轮小车），按「英雄 id + 皮肤」哈希错开周期与相位。
   硬边界：不新增 drawImage/素材、不每帧 new 对象/数组、不改任何数值/逻辑/同步字段。 */
var HERO_MOTION = {};
var HERO_BREATH_FLY_IDS = { change: 1, honghaier: 1 };
function heroMotionHash(str) {
  var h = 2166136261 >>> 0;
  for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function heroMotionOf(id, skin) {
  var key = id + '|' + (skin || 'default');
  var m = HERO_MOTION[key];
  if (m) return m;
  var seed = heroMotionHash(key);
  function fr(off) {
    var x = (seed + Math.imul(off, 0x9e3779b1)) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
    return (x >>> 0) / 4294967296;
  }
  var fly = HERO_BREATH_FLY_IDS[id] ? 1 : 0;
  m = {
    seed: seed, fly: fly,
    period: fly ? (1.0 + fr(1)) : (1.7 + fr(1) * 1.3),        // 陆地 1.7~3.0s；飞行/骑乘 1.0~2.0s
    lift: 0.4 + fr(2) * 0.4,                                   // 上下 0.4~0.8 世界单位
    scaleA: 0.012 + fr(3) * 0.008,                             // scaleY ±1.2%~2.0%
    sideMul: 1.5 + fr(4) * 0.5,                                // 横摆周期 = 呼吸周期 × 1.5~2.0
    rotAmp: (1 + fr(5)) * 0.017453292519943295,                // 重心左右 ±1°~2°
    phase: fr(6) * 6.283185307179586,
    sidePhase: fr(7) * 6.283185307179586,
    interval: 3 + fr(8) * 4,                                   // 偶发小动作间隔 3~7s
    off: fr(9) * 7,                                            // 与呼吸错开的初相位
    microDur: 0.18 + fr(10) * 0.10,                            // 小动作 0.18~0.28s
    microLean: (2 + fr(11)) * 0.017453292519943295             // 小动作侧倾 2°~3°
  };
  HERO_MOTION[key] = m;
  return m;
}
/* 动作帧绘制（条图本体 + 受击闪白剪影）；v384 抽成顶层函数，供方向变换分支复用且不产生闭包分配 */
function paintActFrame(c, actIm, actA, fi, xa, ya, AWa, AHa, fa) {
  c.drawImage(actIm, fi * actA.fw, 0, actA.fw, actA.fh, xa, ya, AWa, AHa);
  if (fa > 0) {
    const fl = actFlashOf(actIm);
    if (fl) c.drawImage(fl, fi * actA.fw, 0, actA.fw, actA.fh, xa, ya, AWa, AHa);
  }
}
function paintHeroArt(c, hero, cx, cy, sc, face, t, flash, noCloud, noShadow){
  /* v402：英雄视觉 1.15×（仅绘制缩放，heroRadius/碰撞/命中/移速完全不变）；低档 heroArt=0 回退 1.0× */
  if (typeof heroArtOn === 'function' && heroArtOn()) sc = sc * 1.15;
  const body = bakeBody(hero.id, hero.skin || 'default');
  /* 默认皮肤的动作动画帧（普攻 / 技能）：有可用序列帧时优先按动作帧画，否则照旧画静态小人 */
  const actKey = (hero.act && hero.act.key) || null;
  const actSkin = hero.skin || 'default';
  const actA = actKey ? actDefOf(hero.id, actSkin, actKey) : null;
  const actIm = actA ? actImg(hero.id, actSkin, actKey) : null;
  if (!body && !actIm) { try { if (typeof MSLOG !== 'undefined' && MSLOG.pfNotReady) MSLOG.pfNotReady(); } catch (e0) {} return false; }   // 贴图没就绪就不画，不再退回旧版程序化像素小人
  /* v358：flash 可以是 0..1 的强度（受击闪白随 hurtT 衰减：render.js 传 hurtT/0.12），也可以是 true/false（残血闪烁）。
     与 sprites.js 里 creep 的闪白分支同一套：烘好的 #fff6e2 剪影按 0.62×强度 叠一次 */
  const fa = typeof flash === 'number' ? Math.max(0, Math.min(1, flash || 0)) : (flash ? 1 : 0);
  const bob = Math.sin((t||0)*6)*0.9;
  // v395：移除英雄脚下椭圆影子（不在角色下方画黑影，祥云/本体不变）
  var _sh = false;
  // 没有坐骑的英雄脚下踩一朵祥云（红孩儿有自己的小车，不踩云）；noCloud=true 时由调用方另外画不随身体旋转的云
  var _cr = (body && !noCloud && !FEET_HIDDEN[hero.id]) ? Math.max(9, Math.min(13.5, AHW(body) * 0.85)) : 0;
  var _qp = (typeof QUALITY === 'undefined' || !QUALITY.param) ? null : QUALITY.param;
  var _wantSm = !(_qp && _qp.smooth === 0);
  var _idleW = (!actIm && body && hero.idle > 0) ? +hero.idle : 0;
  /* v402：祥云 2 帧缓慢流动（约 0.9Hz；低档固定第 0 帧） */
  var _clFr = (typeof heroArtOn === 'function' && heroArtOn() && (Math.floor((t || 0) * 0.9 + ((hero.id ? hero.id.length : 0) * 0.17)) & 1)) ? 1 : 0;
  /* v386：待机/移动静态本体分支——身体脚底锚点做呼吸/朝向，影子与祥云留在原地；
     动作帧（actIm 可用）、施法/冲刺/滚动/被控/死亡/仙鹤/流沙隐身等 hero.idle=0，走下方 385 原路径保持原样 */
  if (_idleW) {
    var _fyRaw = +hero.fy || 0;
    var _fy = _fyRaw > 1 ? 1 : (_fyRaw < -1 ? -1 : _fyRaw);
    var _fs = hero.fs ? (hero.fs > 0 ? 1 : -1) : 0;
    var _mo = hero.mo || heroMotionOf(hero.id, hero.skin || 'default');
    var _tt = t || 0;
    var _br = Math.sin(_tt / _mo.period * 6.283185307179586 + _mo.phase);
    var _sw = Math.sin(_tt / (_mo.period * _mo.sideMul) * 6.283185307179586 + _mo.sidePhase);
    // 偶发小动作：确定性伪随机（id+皮肤 hash + floor((t+off)/interval)），木桩不触发
    var _microEnv = 0, _microType = 0, _microSide = 1;
    if (_idleW >= 0.99) {
      var _tw = _tt + _mo.off;
      var _cyc = Math.floor(_tw / _mo.interval);
      var _local = _tw - _cyc * _mo.interval;
      if (_local < _mo.microDur) {
        _microEnv = Math.sin(Math.PI * (_local / _mo.microDur));
        var _ch = (_mo.seed ^ Math.imul(_cyc | 0, 0x9e3779b1)) >>> 0;
        _ch ^= _ch >>> 15; _ch = Math.imul(_ch, 0x2c1b3c6d); _ch ^= _ch >>> 13;
        _microType = _ch & 1;                 // 0 下沉+侧倾 / 1 短促拉长
        _microSide = (_ch & 2) ? 1 : -1;
      }
    }
    c.save(); c.translate(cx, cy); c.scale(sc, sc);
    // 底盘：影子/祥云不随身体呼吸或朝向形变，只跟随 face 镜像 + 轻微缩放（朝向 ±0.04fy、影子呼吸 ≤1px）
    if (_sh || _cr) {
      var _bs = heroBaseSprite(_cr, _sh);
      var _bsk = 1 + 0.04 * _fy + 0.015 * _br * _idleW;
      c.save();
      c.scale(face < 0 ? -1 : 1, 1);
      c.translate(0, 6.25); c.scale(_bsk, _bsk); c.translate(0, -6.25);
      c.drawImage(_bs.cv, 0, _clFr * _bs.pxH, _bs.pxW, _bs.pxH, -_bs.ox, -_bs.oy, _bs.W, _bs.H);
      c.restore();
    }
    if (c.imageSmoothingEnabled !== _wantSm) c.imageSmoothingEnabled = _wantSm;
    /* v387/v388：杨戬 / 嫦娥 默认皮肤方向帧静态本体（仅待机/移动）。
       门槛沿用 v386 idle 分支（_idleW>=0.99 普通地面可操作状态，已排除施法/冲刺/滚动/仙鹤/被控/隐身等）；
       另排除受击/残血闪烁（hero.old2d → 走下方原 2D 路径含闪白）、木桩（idle=0.3）、非默认皮肤与非杨戬/嫦娥；
       动作帧 actIm 在函数开头已优先走动作分支。图集未就绪时不进入，继续走下方 v386 2D 路径，绝不画空。 */
    if (_idleW >= 0.99 && (hero.id === 'yangjian' || hero.id === 'change') && (hero.skin || 'default') === 'default' && !hero.old2d) {
      var _r2 = r2DefOf(hero.id);
      var _r2Clip = hero.mv ? 'run' : 'idle';
      var _r2Im = r2Img(hero.id, _r2Clip);
      if (_r2Im) {
        var _r2Code = yjR2DirCode((+hero.yaw || 0) * 57.29577951308232);   // yaw=本地视觉朝向角 β（弧度）；两者镜像规则相同
        var _r2Col = _r2Code & 15, _r2Mir = _r2Code >> 4;
        var _r2Dur = _r2Clip === 'run' ? _r2.run.dur : _r2.idle.dur;
        var _r2Ph = ((_tt % _r2Dur) + _r2Dur) % _r2Dur / _r2Dur;
        var _r2Row = Math.floor(_r2Ph * _r2.frames);
        if (_r2Row < 0) _r2Row = 0; else if (_r2Row >= _r2.frames) _r2Row = _r2.frames - 1;
        c.save();
        c.translate(0, 2.5);                         // 锚点像素（杨戬 56,100 / 嫦娥 52,96）对齐脚底 (0,2.5)
        if (_r2Mir) c.scale(-1, 1);                  // 左半 11 向 = 右半 13 向绕锚点运行时水平镜像
        c.drawImage(_r2Im, _r2Col * _r2.fw, _r2Row * _r2.fh, _r2.fw, _r2.fh, _r2.x0, _r2.y0, _r2.frameW, _r2.frameH);
        c.restore();
        c.restore();
        return true;
      }
    }
    // 身体：以脚底 (0, 2.5) 为轴，先朝向变换（横向/纵向/位移/偏航），后呼吸+横摆+偶发小动作
    var _AH = 26.5, _AW = _AH * body.w / body.h, _x0 = -_AW / 2;
    c.save();
    c.scale(face < 0 ? -1 : 1, 1);
    c.translate(0, 2.5);
    if (_fy) {
      c.translate(0, -0.9 * _fy);                     // 朝上略上移，朝下略下沉
      if (_fs) c.rotate(-_fy * _fs * 0.06);           // 偏航暗示（纯上下移动 _fs=0 不倾）
      c.scale(1 - 0.12 * _fy, 1 + 0.035 * _fy);       // 朝上变窄、朝下变宽变高
    }
    /* v402：移动时切轻跑/倾斜 1~2 帧（仅普通待机分支且 heroArt=1；纯视觉，不改移速/位移） */
    var _runK = (hero.mv && _idleW >= 0.99 && typeof heroArtOn === 'function' && heroArtOn()) ? 1 : 0;
    var _runPh = _tt * 11.5 + (hero.id ? (hero.id.length * 0.73) : 0);
    var _runS = Math.sin(_runPh), _runC = Math.abs(_runS);
    if (_runK) {
      c.translate(0.15 * _runS, -1.15 * _runC);
      c.rotate(0.075 + 0.035 * _runS);   /* 已由 scale(face,1) 镜像，正角即朝行进方向前倾 */
    } else {
      c.translate(0.4 * _sw * _idleW, -_mo.lift * _br * _idleW);
      c.rotate((_mo.rotAmp * _sw + (_microType === 0 ? _microSide * _mo.microLean * _microEnv : 0)) * _idleW);
      if (_microType === 0) c.translate(0, 0.5 * _microEnv * _idleW);
    }
    var _syB = (1 + _mo.scaleA * _br * _idleW) * (1 + (_microType === 1 ? 0.03 * _microEnv : 0) * _idleW);
    if (_runK) { c.scale(1 + 0.025 * _runS, _syB * (1 - 0.035 * _runC)); } else c.scale(1, _syB);
    var _bcv = body.cv;
    if (_fy > 0.04 && body.dark) _bcv = body.dark;          // 朝上 0.90 亮度缓存
    else if (_fy < -0.04 && body.lit) _bcv = body.lit;      // 朝下 1.03 亮度缓存
    c.drawImage(_bcv, _x0, -_AH, _AW, _AH);
    if (fa > 0) {
      var _fx0 = _x0 + _AW * body.pad / body.w, _fy0 = -_AH + _AH * body.pad / body.h;
      c.globalAlpha = 0.62 * fa;
      c.drawImage(body.flash, _fx0, _fy0, _AW * body.ow / body.w, _AH * body.oh / body.h);
      c.globalAlpha = 1;
    }
    c.restore();
    c.restore();
    return true;
  }
  // v385 及以前路径：动作帧 / 施法 / 冲刺 / 滚动 / 被控 / 死亡 / 仙鹤 / 流沙隐身等保持原样
  c.save(); c.translate(cx, cy + (actIm ? bob * 0.2 : bob * 0.5)); c.scale(sc*(face<0?-1:1), sc);
  // v395：移除英雄脚下椭圆影子（不在角色下方画黑影，祥云/本体不变）
  var _sh = false;
  // 没有坐骑的英雄脚下踩一朵祥云（红孩儿有自己的小车，不踩云）；noCloud=true 时由调用方另外画不随身体旋转的云
  var _cr = (body && !noCloud && !FEET_HIDDEN[hero.id]) ? Math.max(9, Math.min(13.5, AHW(body) * 0.85)) : 0;
  if (_sh || _cr) { const _bs = heroBaseSprite(_cr, _sh); c.drawImage(_bs.cv, 0, _clFr * _bs.pxH, _bs.pxW, _bs.pxH, -_bs.ox, -_bs.oy, _bs.W, _bs.H); }
  var _qp = (typeof QUALITY === 'undefined' || !QUALITY.param) ? null : QUALITY.param;
  var _wantSm = !(_qp && _qp.smooth === 0);
  if (c.imageSmoothingEnabled !== _wantSm) c.imageSmoothingEnabled = _wantSm;   // v374：同值不重复设状态
  if (actIm) {
    /* 序列帧单元格高 220px：站立角色约占 0.74 格高，换算成和静态小人同高的 26.5 世界单位；脚底基线对齐在 2.5 */
    const AHa = 26.5 / 0.74, AWa = AHa * actA.fw / actA.fh;
    const xa = -AWa / 2, ya = 2.5 + 6 * AHa / actA.fh - AHa;
    const _ap = Math.max(0, Math.min(1, hero.act.p || 0));
    /* v384：方向性动作表现只在三英雄普攻 / 二郎神三连斩 s0 上启用；字段缺省走 383 原路径 */
    let _vdir = -1, _vsign = 0, _vstage = 0, _vdir5 = 2;
    if (hero.act.key === 'atk' && hero.act.sign && (hero.id === 'qingshe' || hero.id === 'yangjian' || hero.id === 'baixiangwang')) {
      _vdir = hero.act.dir | 0; _vsign = hero.act.sign | 0;
    } else if (hero.act.key === 's0' && hero.id === 'yangjian' && hero.act.stage) {
      _vstage = hero.act.stage | 0; _vdir5 = hero.act.dir5 | 0; _vsign = 1;
    }
    let fi = Math.max(0, Math.min(actA.n - 1, Math.floor(_ap * actA.n)));
    if (_vsign) {
      if (_vstage) {
        /* 三连斩 1/2/3 段：s0 条图 0~5 / 2~7 / 4~9 帧窗 */
        const st0 = _vstage === 1 ? 0 : (_vstage === 2 ? 2 : 4);
        fi = Math.max(0, Math.min(actA.n - 1, st0 + Math.min(5, Math.floor(_ap * 6))));
      } else {
        /* AtkSign 1/2：起播帧窗错开 1 帧（0~8 / 1~9），不改动作长度 */
        const span = Math.max(1, actA.n - 1);
        fi = Math.max(0, Math.min(actA.n - 1, Math.floor(_ap * span) + (_vsign === 2 ? 1 : 0)));
      }
    }
    if (_vsign) {
      let _lean = 0, _sx = 1, _sy = 1, _tx = 0, _ty = 0;
      const _lg = Math.sin(Math.PI * _ap);
      if (_vstage) {
        const st = _vstage;
        const baseLean = _vdir5 === 0 ? -0.28 : (_vdir5 === 1 ? -0.14 : (_vdir5 === 2 ? 0.10 : (_vdir5 === 3 ? 0.22 : 0.30)));
        _lean = baseLean * (0.85 + 0.12 * st);
        const lunge = (1.4 + st * 0.9) * _lg;
        _tx = lunge;
        _ty = _vdir5 === 0 ? -2.2 : (_vdir5 === 1 ? -1.2 : (_vdir5 === 2 ? 0 : (_vdir5 === 3 ? 1.2 : 2.0)));
        if (_vdir5 <= 1) _ty -= 0.6 * lunge; else if (_vdir5 >= 3) _ty += 0.6 * lunge;
        if (_vdir5 >= 3) { _sx = 1.02 + 0.02 * st; _sy = 0.92 - 0.02 * st; }
        else if (_vdir5 <= 1) { _sy = 1.03; }
      } else {
        const sg2 = _vsign === 2 ? 2 : 1;
        if (_vdir === 1) {
          /* 朝下：前倾 + 压扁 + 下沉，朝目标方向小幅前冲（不镜像人物，始终朝向目标） */
          _lean = sg2 === 2 ? 0.17 : 0.24; _sx = sg2 === 2 ? 1.06 : 1.03; _sy = 0.86;
          _tx = (sg2 === 2 ? 0.9 : -0.7) + 1.4 * _lg; _ty = 1.4 + 1.0 * _lg;
        } else if (_vdir === 2) {
          /* 朝上：后仰 + 纵向拉长 + 上提，刀光弧线朝上 */
          _lean = sg2 === 2 ? -0.09 : -0.16; _sx = 0.95; _sy = 1.06;
          _tx = (sg2 === 2 ? 0.8 : -0.6) + 1.4 * _lg; _ty = -1.6 - 0.8 * _lg;
        } else {
          /* 水平：小前倾 + 轻微左右/前后偏移，左右手帧窗不同 */
          _lean = sg2 === 2 ? 0.035 : 0.11;
          _tx = (sg2 === 2 ? 0.8 : -0.7) + 2.0 * _lg; _ty = 0;
        }
      }
      c.save();
      c.translate(_tx, _ty + 2.5);
      c.rotate(_lean);
      c.scale(_sx, _sy);
      c.translate(0, -2.5);
      paintActFrame(c, actIm, actA, fi, xa, ya, AWa, AHa, fa);
      c.restore();
    } else {
      paintActFrame(c, actIm, actA, fi, xa, ya, AWa, AHa, fa);
    }
  } else if (body) {
    // 战斗小人贴图（描边已烘进贴图），脚底踩在云上；v363 高度 24→26.5（碰撞仍按 HERO_ART_H=24 不变）
    const AH = 26.5, AW = AH * body.w / body.h;
    const x0 = -AW / 2, y0 = 2.5 - AH;
    c.drawImage(body.cv, x0, y0, AW, AH);
    if (fa > 0) {
      const fx0 = x0 + AW * body.pad / body.w, fy0 = y0 + AH * body.pad / body.h;
      c.globalAlpha = 0.62 * fa;
      c.drawImage(body.flash, fx0, fy0, AW * body.ow / body.w, AH * body.oh / body.h);
      c.globalAlpha = 1;
    }
  }
  c.restore();
  return true;
}
function paintHero(c, hero, cx, cy, sc, face, t, flash, noCloud, noShadow){
  paintHeroArt(c, hero, cx, cy, sc, face, t, flash, noCloud, noShadow);
}
/* v402：冲刺/位移 1 帧残影（复用 bakeBody 缓存，不新建 canvas；heroArt=0 回退不画） */
function paintHeroAfterimage(c, h, cx, cy, sc, face) {
  if (!h || !h.dash || !(h.dashT > 0) || !h.def) return;
  if (typeof heroArtOn === 'function' && !heroArtOn()) return;
  var body = null;
  try { body = bakeBody(h.def.id, h.skin || 'default'); } catch (e) {}
  if (!body) return;
  var ux = h.dash.ux || 0, uy = h.dash.uy || 0;
  var off = 15.0 * Math.max(0.45, Math.min(1, (h.dashT || 0) / 0.22));
  c.save();
  c.globalAlpha = 0.32;
  c.translate(cx - ux * off, cy - uy * off);
  c.scale(sc * 1.15 * (face < 0 ? -1 : 1), sc * 1.15);
  var AH = 26.5, AW = AH * body.w / body.h;
  c.drawImage(body.cv, -AW / 2, 2.5 - AH, AW, AH);
  c.restore();
}
/* 动作序列帧：默认皮肤在 HERO_ACTIONS，24 个原版皮肤在 HERO_SKIN_ACTIONS[hero][skin]；按需懒加载 PNG 条图 */
var ACTIMG = {};
var ACT_CODE = ['', 'atk', 's0', 's1', 's2'];
function actDefOf(id, skin, key){
  if (typeof HERO_ACTIONS === 'undefined') return null;
  if (skin && skin !== 'default') {
    const sd = (typeof HERO_SKIN_ACTIONS !== 'undefined') && HERO_SKIN_ACTIONS[id];
    const ss = sd && sd[skin];
    return (ss && ss[key]) || null;
  }
  const defs = HERO_ACTIONS[id];
  return (defs && defs[key]) || null;
}
function actImg(id, skin, key){
  const a = actDefOf(id, skin || 'default', key);
  if (!a || !a.u) return null;
  if (typeof Image === 'undefined') return null;
  const k = id + '|' + (skin || 'default') + '|' + key;
  let im = ACTIMG[k];
  if (!im) {
    im = new Image(); im.crossOrigin = 'anonymous';
    /* v359：剪影在图片加载完成时就烘好（actPreload 预热 atk/s0/s1/s2 时一并完成），受击当帧只读缓存，不再同步建 canvas */
    im.onload = function(){ bakeActFlash(im); };
    im.src = a.u; ACTIMG[k] = im;
    if (im.complete && im.naturalWidth > 2) bakeActFlash(im);
    return null;
  }
  /* v385：透明占位小图（如壳内 68B 2×2 PNG）或空图都视为不可用，返回 null 让调用方回退静态本体 */
  if (im.complete && im.naturalWidth > 2) { if (!ACTFLASH.get(im)) bakeActFlash(im); return im; }
  if (!(im.complete && im.naturalWidth > 0)) { try { if (typeof MSLOG !== 'undefined' && MSLOG.pfNotReady) MSLOG.pfNotReady(); } catch (e0) {} }   // v360（收尾B）：序列帧图还没就绪（本帧画不出动作帧）
  return null;
}
/* v358：动作序列帧的闪白剪影（受击闪白用）——每张动作条图只烘一次，弱引用缓存，不占额外常驻内存
   v359：烘焙只在图片 onload / actPreload 时做；actFlashOf 只查缓存（受击帧只允许一次 drawImage） */
var ACTFLASH = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
/* v359：剪影直接烘成「带透明度」的 canvas（fillStyle rgba(...,0.62) → 像素 alpha 自带 0.62），
   叠画时不再改 globalAlpha（省掉每次切 alpha 的状态切换），受击帧只多一次 drawImage。
   与 sprites.js 里 creep 的闪白同一套语义：hurtT>0 期间整段为定强度闪白，hurtT 随 dt 衰减到 0 即结束、不叠加时长 */
function bakeActFlash(im){
  if (!im || !ACTFLASH) return null;
  var cv = ACTFLASH.get(im);
  if (cv) return cv;
  var W = im.naturalWidth, H = im.naturalHeight;
  if (!W || !H || W <= 2 || H <= 2) return null;   // v385：透明小图占位不烘闪白剪影
  cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  var x = cv.getContext('2d');
  x.drawImage(im, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = 'rgba(255,246,226,0.62)'; x.fillRect(0, 0, W, H);
  try { if (typeof MSLOG !== 'undefined' && MSLOG.pfBake) MSLOG.pfBake(); } catch (e0) {}   // v360（收尾B）：战斗中烘焙应恒 0，预烘发生在加载期
  ACTFLASH.set(im, cv);
  return cv;
}
function actFlashOf(im){
  if (!im || !ACTFLASH) return null;
  return ACTFLASH.get(im) || null;
}
function actPreload(id, skin){
  skin = skin || 'default';
  ['atk', 's0', 's1', 's2'].forEach(function(k){
    var a = actDefOf(id, skin, k);
    if (!a || !a.u) return;
    var im = actImg(id, skin, k);           // 未加载：onload 里烘；已加载：这里立刻烘
    if (im) bakeActFlash(im);
  });
}
/* v365：开局预热（进战斗前完成，解决每局前 40s 固定 5 帧 >70ms / run70=2）。
   对本次对局会出现的全部英雄：默认皮肤本体 + 实际皮肤本体 bakeBody、atk/s0/s1/s2 动作帧烘焙、
   spritesLoadBattleArt() 等地形/野怪/特效贴图 decode() 完成；只烘焙/解码，不改任何逻辑或数值。 */
function prewarmImgReady(im, timeoutMs) {
  return new Promise(function (resolve) {
    if (!im) return resolve(false);
    var done = false;
    function fin(ok) { if (done) return; done = true; clearTimeout(timer); resolve(!!ok); }
    var timer = setTimeout(function () { fin(!!(im.complete && im.naturalWidth)); }, timeoutMs || 3200);
    function afterLoad() {
      if (done) return;
      if (typeof im.decode === 'function') {
        try {
          im.decode().then(function () { fin(!!im.naturalWidth || !!im.complete); },
            function () { fin(!!(im.complete && im.naturalWidth)); });
          return;
        } catch (e) {}
      }
      fin(!!(im.complete && im.naturalWidth));
    }
    if (im.complete) { afterLoad(); return; }
    im.addEventListener('load', afterLoad, { once: true });
    im.addEventListener('error', function () { fin(false); }, { once: true });
  });
}
var PREWARM_LAST_MS = 0;
function prewarmBattleArt(pairs) {
  if (typeof Image === 'undefined' || typeof Promise === 'undefined') return Promise.resolve(null);
  var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  var bStart0 = 0;
  /* P0：HUD 本地素材/字体一并等 decode 完成后再启动主循环，避免首帧空图闪烁（失败不阻塞） */
  var uiP = (typeof preloadUIArt === 'function') ? preloadUIArt() : Promise.resolve(null);
  /* 第2步：环境氛围素材同样在首帧前预载（失败返回 null，不阻塞开战） */
  var envP = (typeof preloadEnvArt === 'function') ? preloadEnvArt() : Promise.resolve(null);
  /* 第3步：手绘化技能特效素材同样首帧前预载（缺张静默回落旧几何，不阻塞开战） */
  var fxP = (typeof preloadFxArt === 'function') ? preloadFxArt() : Promise.resolve(null);
  /* 第4步：弹道手绘化预烘图同样首帧前预载（缺张静默回落旧几何） */
  var projP = (typeof preloadProjArt === 'function') ? preloadProjArt() : Promise.resolve(null);
  /* build408：战斗字体延后到预暖阶段确认（按开局档锁定），与上述素材一起等 decode 后启动主循环 */
  var qfP = (typeof qualityFontPrewarmPromise === 'function') ? qualityFontPrewarmPromise() : Promise.resolve();
  try { if (typeof MSLOG !== 'undefined' && MSLOG.pf) bStart0 = MSLOG.pf.bakePre | 0; } catch (e) {}
  var list = [], seenPair = {};
  if (pairs && pairs.length) {
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i]; if (!p) continue;
      var id = p[0] || p.id; var skin = p[1] || p.skin || 'default';
      if (!id) continue;
      var pk = id + '|' + skin;
      if (seenPair[pk]) continue;
      seenPair[pk] = 1; list.push([id, skin]);
    }
  }
  if (!list.length) { for (var hid in HERO_BODY) list.push([hid, 'default']); }
  /* 每个本局英雄都先保证默认皮肤（bakeBody(id,'default')），有非默认皮肤时再补该皮肤 */
  var allPairs = [], seenAll = {};
  list.forEach(function (p) {
    var kd = p[0] + '|default';
    if (!seenAll[kd]) { seenAll[kd] = 1; allPairs.push([p[0], 'default']); }
    if (p[1] && p[1] !== 'default') {
      var ks = p[0] + '|' + p[1];
      if (!seenAll[ks]) { seenAll[ks] = 1; allPairs.push([p[0], p[1]]); }
    }
  });
  try { preloadBattleArt(list); } catch (e) {}          // 含 spritesLoadBattleArt()/liusha/hh/野怪/云/鹤
  /* v383：本局有二郎神时，提前把哮天犬静态部件精灵烘好（进战斗前完成，避免首帧建 canvas） */
  try {
    if (list.some(function (p) { return p[0] === 'yangjian'; }) && typeof dogSprites === 'function') dogSprites();
  } catch (e) {}
  allPairs.forEach(function (p) {
    try { ensureBodyImg(p[0], p[1]); } catch (e) {}
    try { actPreload(p[0], p[1]); } catch (e) {}
  });
  var imgs = [], seenImgs = [];
  function addIm(im) { if (im && typeof im === 'object' && seenImgs.indexOf(im) < 0) { seenImgs.push(im); imgs.push(im); } }
  function addMap(obj) { if (!obj) return; for (var k in obj) { try { addIm(obj[k]); } catch (e) {} } }
  allPairs.forEach(function (p) {
    try { addIm(BODYIMG[heroBodyKey(p[0], p[1])]); } catch (e) {}
    ['atk', 's0', 's1', 's2'].forEach(function (k) {
      var im = ACTIMG[p[0] + '|' + (p[1] || 'default') + '|' + k];
      if (im) addIm(im);
    });
  });
  try { addIm(MAPIMG); addIm(MAPSMALL); } catch (e) {}
  try { if (typeof RUNE_IMGS !== 'undefined') addMap(RUNE_IMGS); } catch (e) {}
  try { if (typeof CREEPIMG !== 'undefined') addMap(CREEPIMG); } catch (e) {}
  try { if (typeof LIUSHA_IMG !== 'undefined') addMap(LIUSHA_IMG); } catch (e) {}
  try { if (typeof BAIXIANG_FX_IMG !== 'undefined') addMap(BAIXIANG_FX_IMG); } catch (e) {}
  try { if (typeof _hhImg !== 'undefined') addMap(_hhImg); } catch (e) {}
  try { if (typeof CLOUDIMG !== 'undefined') addIm(CLOUDIMG); } catch (e) {}
  try { if (typeof CRANEIMG !== 'undefined') addIm(CRANEIMG); } catch (e) {}
  /* v387/v388：本局有杨戬/嫦娥时把对应两张方向帧图集一并 decode，进战斗前就绪（无该英雄不增加开销） */
  try {
    if (list.some(function (p) { return p[0] === 'yangjian'; })) { addIm(YJ_R2_IMG.idle); addIm(YJ_R2_IMG.run); }
    if (list.some(function (p) { return p[0] === 'change'; })) { addIm(CE_R2_IMG.idle); addIm(CE_R2_IMG.run); }
  } catch (e) {}
  var waitList = imgs.map(function (im) { return prewarmImgReady(im, 5000); });
  waitList.push(uiP);
  waitList.push(envP);
  waitList.push(fxP);
  waitList.push(projP);
  waitList.push(qfP);
  return Promise.all(waitList).then(function () {
    /* v402：祥云 2 帧都在预热阶段烘好，避免首帧临时建 canvas */
    try { if (typeof cloudHeroSpriteAt === 'function') { cloudHeroSpriteAt(0); cloudHeroSpriteAt(1); } } catch (eC) {}
    var b0 = bStart0;
    allPairs.forEach(function (p) {
      try { bakeBody(p[0], p[1]); } catch (e) {}
      try { actPreload(p[0], p[1]); } catch (e) {}
      ['atk', 's0', 's1', 's2'].forEach(function (k) {
        var im = ACTIMG[p[0] + '|' + (p[1] || 'default') + '|' + k];
        if (im && im.naturalWidth > 2) { try { bakeActFlash(im); } catch (e) {} }
      });
    });
    /* build408：开战预暖阶段一次性完成字体锁定/dt-font-sys class、#envVignette 创建、碎屑合图、fx/proj 精灵预热；
       切档时不再做任何一次性重活（仅改 QUALITY.param 与显示开关）。 */
    var qpw = null;
    try { if (typeof qualityPrewarmBattle === 'function') qpw = qualityPrewarmBattle(); } catch (eQ) {}
    var b1 = 0;
    try { if (typeof MSLOG !== 'undefined' && MSLOG.pf) b1 = MSLOG.pf.bakePre | 0; } catch (e) {}
    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    PREWARM_LAST_MS = Math.round(t1 - t0);
    try {
      if (typeof MSLOG !== 'undefined') {
        if (!MSLOG.prewarm) MSLOG.prewarm = { runs: 0, imgs: 0, bakes: 0, lastMs: 0, lastAt: 0, bakePre: 0 };
        MSLOG.prewarm.runs++;
        MSLOG.prewarm.imgs += imgs.length;
        MSLOG.prewarm.bakes += Math.max(0, b1 - b0);
        MSLOG.prewarm.lastMs = PREWARM_LAST_MS;
        MSLOG.prewarm.lastAt = Date.now();
        MSLOG.prewarm.bakePre = b1;
        MSLOG.prewarm.lastBakes = Math.max(0, b1 - b0);
        if (qpw) MSLOG.prewarm.quality = qpw;
      }
    } catch (e) {}
    return { ms: PREWARM_LAST_MS, imgs: imgs.length, bakes: Math.max(0, b1 - b0), quality: qpw };
  });
}
function actDurFor(id, skin, key){
  const a = actDefOf(id, skin || 'default', key);
  if (!a) return 0;
  /* 原版动作片段较长（1~2.4 秒），压缩到符合对战节奏：普攻 ≤0.45s，技能 ≤0.8s */
  return Math.max(0.12, Math.min(a.d || 0.6, key === 'atk' ? 0.45 : 0.8));
}
function actCodeOf(k){ return k === 'atk' ? 1 : k === 's0' ? 2 : k === 's1' ? 3 : k === 's2' ? 4 : 0; }
function startAct(h, key, hold, vis){
  if (!h || !h.def) return;
  const skin = (h.skin && h.skin !== 'default') ? h.skin : 'default';
  if (!actDefOf(h.def.id, skin, key)) return;
  actPreload(h.def.id, skin);
  let dur = actDurFor(h.def.id, skin, key);
  /* v357：动作时长自适应（只影响表现，不影响任何判定）
     ① hold：技能前摇比动作片段长（嫦娥·月光 1.0s、小白龙·龙舞 0.9s 都超过 0.8s 的压缩上限）时，把这段动作拉长到盖住整个前摇 + 一小段收招，
        出手（前摇结束）那一刻动作还在播 → 接着播完，不再「前摇播完先回站立、出手又从第 0 帧重播一次」；
     ② 普攻：攻速加成把普攻间隔压到比动作片段还短时（巨灵狂击 ×4 攻速 0.225s < 0.45s），把动作压进一个间隔里播完，不被下一刀中途打断回起手。 */
  if (hold && hold > dur) dur = hold;
  if (key === 'atk' && h.atkCd > 0 && typeof atkInterval === 'function') {
    const iv = atkInterval(h) * 0.96;
    if (iv > 0.1 && iv < dur) dur = iv;
  }
  h.actKey = key; h.actT = dur; h.actDurD = dur;
  /* v384：可选纯视觉参数（方向/AtkSign/三连斩段数），缺省不动 = 与 383 一致 */
  if (vis) {
    if (vis.dir !== undefined) h.actDir = vis.dir | 0;
    if (vis.sign !== undefined) h.atkSign = vis.sign | 0;
    if (vis.stage !== undefined) h.yjDashStage = vis.stage | 0;
  }
}
/* 战斗渲染：把英雄实例上的皮肤选择与当前动作带给 paintHero（预览/头像仍传英雄定义，画默认外观） */
function heroArtRef(h){
  if (!h || !h.def) return h;
  const skin = (h.skin && h.skin !== 'default') ? h.skin : 'default';
  if (h.alive !== false && h.actT > 0 && h.actKey) {
    const a = actDefOf(h.def.id, skin, h.actKey);
    if (a) {
      const dur = h.actDurD || actDurFor(h.def.id, skin, h.actKey);   // v357：按起手时定下的实际时长算进度
      const act = { key: h.actKey, p: 1 - Math.max(0, h.actT) / dur };
      /* v384：纯视觉字段只在有值时附加（其他英雄保持 383 的 {key,p} 结构） */
      if (h.actDir !== undefined) act.dir = h.actDir | 0;
      if (h.atkSign) act.sign = h.atkSign | 0;
      if (h.actIdx !== undefined) act.idx = h.actIdx | 0;
      if (h.yjDashStage) {
        act.stage = h.yjDashStage | 0;
        if (h.yjDashDir !== undefined) act.dir5 = h.yjDashDir | 0;
      }
      return { id: h.def.id, skin: skin, act: act };
    }
  }
  /* v386：待机/移动静态本体返回独立引用（绝不往共享 h.def 写字段）；只有普通地面状态才启用微动作与朝向：
     施法/冲刺/滚动/仙鹤/被控/流沙隐身/传送读条/动作进行中 → idle=0，走旧路径保持原样；木桩只保留 0.3 倍呼吸且 faceY=0 */
  if (h.isHero) {
    var _idle = 0;
    if (h.alive !== false && !(h.craneT > 0) && !h.roll && !(h.castT > 0) && !(h.dashT > 0) && !h.dash && !(h.huntT > 0) &&
        !(h.bxPullT > 0) && !(h.daoLock > 0) && !(h.xblDanceT > 0) && !(h.portChan > 0) &&
        !(h.buffs && (h.buffs.stunT > 0 || h.buffs.freezeT > 0 || h.buffs.rootT > 0)) &&
        !(typeof liushaInRiver === 'function' && liushaInRiver(h))) {
      _idle = h.isDummy ? 0.3 : 1;
    }
    if (!h._mo || h._moSkin !== skin) { h._mo = heroMotionOf(h.def.id, skin); h._moSkin = skin; }
    /* v387：移动标志（只决定 Ready02 / FlyRun01，纯本地视觉不入快照）：本机玩家用 h.moved（顶墙仍有移动意图）；
       其他人机/远端真人用相邻两次渲染的位置位移判定（客机 h.moved 可能不重置，不能直接依赖）。
       客机远端真人没有本地输入、快照也不带朝向角：按渲染位移估计 yawT（纯本地视觉，不改快照任何字段）。 */
    var _yjDx = 0, _yjDy = 0, _yjHasPrev = h._yjLx != null;
    if (_yjHasPrev) { _yjDx = h.x - h._yjLx; _yjDy = h.y - h._yjLy; }
    var _yjMv = !!h.moved;
    if (!h.isPlayer && _yjHasPrev) _yjMv = (_yjDx * _yjDx + _yjDy * _yjDy) > 0.01;
    if (_yjHasPrev && !h.isPlayer && h.netPid && typeof G !== 'undefined' && G && G.net && G.net.role === 'guest' && h.alive !== false &&
        (_yjDx * _yjDx + _yjDy * _yjDy) > 0.04) h.yawT = Math.atan2(_yjDy, _yjDx);
    h._yjLx = h.x; h._yjLy = h.y;
    /* v387：受击 / 残血闪烁期间保持原 2D 路径（含闪白剪影），不给方向帧接管 */
    var _yjOld2d = ((h.hurtT || 0) > 0 || (h.maxHp > 0 && h.hp / h.maxHp < 0.3)) ? 1 : 0;
    var _yjYaw = (h.yaw == null) ? (h.face < 0 ? Math.PI : 0) : h.yaw;
    return { id: h.def.id, skin: skin, fy: (_idle && !h.isDummy) ? (h.faceY || 0) : 0, fs: (_idle && !h.isDummy) ? (h.faceS || 0) : 0, idle: _idle, mo: h._mo,
      yaw: (_idle && !h.isDummy) ? _yjYaw : 0, mv: (_idle >= 0.99) ? (_yjMv ? 1 : 0) : 0, old2d: _yjOld2d };
  }
  if (skin !== 'default') return { id: h.def.id, skin: skin };
  return h.def;
}

