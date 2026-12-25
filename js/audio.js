/* ============================================================
 * 夺桃像素版 · 功能模块：音效与背景音乐
 * 文件：js/audio.js
 * 最后修改：v349（BUILD 349 / 1.9.159，2026-12-22）
 * 本版本改动：v349 首屏加载优化并优先起播音乐：脚本defer并行加载、战斗素材按需加载与空闲预热、MQTT/TRTC按需加载、首页BGM启动即播
 * 说明：原版音频素材池、BGM 切换、音量/开关辅助、技能/打击音效、红孩儿音频表、预热
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 音效（原版素材：背景音乐 / 英雄技能 / 打击） ============ */
const AUDIO_URLS = {
  bgm_battle: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BjQpbPxSpofL91xGIC3cvx7vnxf",
  change_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/V8qzbyP9uoUefGxFsWicPV1qnSh",
  change_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/D4ZKbgy6rofUI8x5L6YcEC3JnIf",
  change_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TRLPb35wSosNuzxUd3ccIUYOnRd",
  change_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LYiabSvBzorBmYxemdCcq70EnSt",
  change_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RbwYbY7DRojHrhx257pcKrr5nQb",
  honghaier_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Xr1fbHXVToAjL4xDyUCcS1X3nNg",
  honghaier_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DYuFbqIcno8rZHxPWaKcvBW3nih",
  honghaier_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Vp1gbzWLSoh8JLxaY6ncXDMXnKe",
  honghaier_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/KImobwO4iomDpexPaJYcoOEvn2c",
  honghaier_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SFzfb9zt0o6jiexdoPNcWbRHnle",
  honghaier_dead1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/QMZjbGjSVoYnVJxA1cccSvjgnrh",
  honghaier_dead2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Azj8b6pz8ot8kexjxaYc5s2Cnod",
  honghaier_hit2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/X4JQbpyHsoAR9oxsxbDczS4tngf",
  honghaier_hit3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AX1xbDCz3oLpMoxTBYIcjaHunwd",
  honghaier_l1_1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/K6pkbUx9uoRRtJxZbH2ceQbnnLd",
  honghaier_l1_2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GbLKbqLF3o789xxeWR0cswzKnwg",
  honghaier_l1_3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BBO4b7IxMoKvcUx9G7gcB9Vindf",
  honghaier_l1_4: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JcXebV7m0oqboOxHj1pc8E8unmf",
  honghaier_l1_5: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/T2oibZCXYoNmMoxW96zcQwqenFb",
  honghaier_l2_1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/GJjEb69RQocNfpxEyKlcngRVn1c",
  honghaier_l2_2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RccsbDalnodev2xBzK7cWCOKnqg",
  honghaier_l2_3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DdGVbWBAEoFtXPx4Ho6cHth4n1e",
  honghaier_l3_1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Cs9QbzXjuoRmkcxgtSTcolFan9b",
  honghaier_l3_2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YZNBbdBFdo99ccxOsi1co0dxnYf",
  honghaier_l3_3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TJ3ebXSJfoAceyxZDOFcHQk5nhh",
  honghaier_l3_4: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RipmbK0n4oppfHx9ao4csHZenpe",
  honghaier_l3_5: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/E78hbyrbeoTmUvxcKwucPyDtnac",
  honghaier_l3_6: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/O6VVbR2MCoAmCyxl5GYcq7k2nJf",
  honghaier_m1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BHOUbt6epo2Mp5xRd3CcRkYMntC",
  honghaier_m10: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/AQ4xbDDWEoWuUzxcB6ucUhHcnke",
  honghaier_m2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YzJWb0pHfoJEgHx6DY0cd7junvh",
  honghaier_m3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/UInnbZjupop83MxkyM6cvKqdnsb",
  honghaier_m4: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PFH9beKH1olO96xSWhAcKxusnKh",
  honghaier_m5: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/J2vvbzdNwoEZO4xURGocW1JYn9c",
  honghaier_m6: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Qr0abkfRYoqoSzxYTSBcsTbXnMb",
  honghaier_m7: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NukJbxI8VoDXSkxevjucDegpnSe",
  honghaier_m8: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/SfFqbjU1BoZbRixRTevcVIfMn0e",
  honghaier_m9: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WNCob0NI0ootWBxc3gIc1PYmnme",
  honghaier_pg1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Vf72bYhEuoyk70x7UM5ck0cvnug",
  honghaier_pg2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZtIlbXJmXojsjhxvw79cqXNenIb",
  honghaier_pg3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XsI3b8AzDoFbegxfNubcPL9ZnRg",
  honghaier_pg4: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WoVYb984vozkUUxVQ0PcPBHGnAg",
  honghaier_pg5: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JMWcbCJOEoRKTqx0LJbcOGf8ned",
  honghaier_s1hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HyCVbZso1oI0aOxbMAuctJSwnUg",
  honghaier_s3b: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W6kTb3IOroM9GXxgXLScQpzEn7d",
  honghaier_s4: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Uvikbf6npoiQvAxmpSTcByYXnCf",
  houyi_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CLw2b42kaocKlvxiBlGcLZyDn5g",
  houyi_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NWlCb86A7oxj26xNZCOcbsgJnXg",
  houyi_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Wso1b8A4OoxDBOxWFjocd3lhnUb",
  houyi_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZNtSbB2JYofRqfxuzupclkb4nYJ",
  houyi_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/IXCgbfik3oSHCdxnIiNcpoKYnpb",
  jinjiao_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/NmtObwsNooGAuhxicRNcqcuFnff",
  jinjiao_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DAdCbNCOxolLVpxNDmnc3XIeneb",
  jinjiao_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ucw4buM5xopsezxVraRccNncnpb",
  jinjiao_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/C8urbAJRwoePJ5x3heccxr0VnGc",
  jinjiao_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/TYBDbkHTgorMQ9xrv58cnqNtn9f",
  julingshen_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/W1nNbUUDqogzMQxpVIccNgoAnth",
  julingshen_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/N4mNbT0Dyovp1cxxsVGctFUinPg",
  julingshen_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/K9SFbTsIVoyx1Ix6Ly7cqfaynRX",
  julingshen_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/PDg1b3Zuoo5MV2x3qnWcCxHAnud",
  julingshen_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LVSMbYSUaoFyqLxaVddcNRVgnMd",
  qingshe_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YgJfbF81Jo978uxdI1bcXWzVnyc",
  qingshe_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/YxK5bCikVoWVUxxPW3NclPUvnpb",
  qingshe_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/BbwQbgRkEoYJ6mxLJ8pcT2KAneg",
  qingshe_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/QcdSbHIXcoYPlQx4KSCc5y4ynnf",
  qingshe_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Szh6bA7TrozVHvxvvfmcppChnHd",
  yangjian_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WfGUbTRfOosjqSxPvJJcmS5vnkb",
  yangjian_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Mcuvbf6NQoUCQpxxFENcJZJenUe",
  yangjian_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/VVZDbMPT4ontctxk4bPcq91Anff",
  yangjian_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Eav1bm3g3okQbwxrcF9coa1Cnpu",
  yangjian_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ORZWbIsLhoUgVSx3lzDcnHotnSC",
  yanglidaxian_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Bji5bwGtHofdTJxiv0icImpmnFf",
  yanglidaxian_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Tm73bLdOGo4YHAxcRQwcM78snkc",
  yanglidaxian_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/XfC3bzMizoAP49x80gwcOG0Snqe",
  yanglidaxian_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ZcB4bmT9CoFZfRx4CoDcT9DwnSd",
  yanglidaxian_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/WmQ4by76goafrKx9P0ccZQTvnXd",
  liushadawang_pg: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/JmIEb3uSroTvT9x7y6PcHJIyn4n",
  liushadawang_s1: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Vn2CbIkLGovkLfxK4PEc4tfhnZd",
  liushadawang_s2: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/J71LbeIqHoCIHCxtunbcPZzGnrg",
  liushadawang_s3: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/RnHTbk2csoBdX2xUIaec5C5AnFB",
  liushadawang_hit: "https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/ARxsbzpKsoeFqux8x9pcgNl2nfb",
  bgm_home: "https://aka.doubaocdn.com/s/KqlAjY8EAI",
  ui_click: "https://aka.doubaocdn.com/s/weGcPGlebU", ui_back: "https://aka.doubaocdn.com/s/BpJEUFTA09", ui_switch: "https://aka.doubaocdn.com/s/eUdoSkwE8j", ui_close: "https://aka.doubaocdn.com/s/TTNV2vPkcp",
  baixiangwang_pg: "https://aka.doubaocdn.com/s/8J9BFHGLoa", baixiangwang_pg2: "https://aka.doubaocdn.com/s/JgWOrVgenA",
  baixiangwang_s1: "https://aka.doubaocdn.com/s/h3hqYTfz9F", baixiangwang_s1hit: "https://aka.doubaocdn.com/s/JZ1T8hLayw",
  baixiangwang_s2: "https://aka.doubaocdn.com/s/6NfMd3JDOM", baixiangwang_s2hit: "https://aka.doubaocdn.com/s/sUW5zymxdP",
  baixiangwang_s3: "https://aka.doubaocdn.com/s/CjGg85VgLx", baixiangwang_s3hit1: "https://aka.doubaocdn.com/s/wu19bU3GDn",
  baixiangwang_s3hit2: "https://aka.doubaocdn.com/s/7UXKjZv1Vg", baixiangwang_s3loop: "https://aka.doubaocdn.com/s/VObURBMSmV",
  baixiangwang_hit: "https://aka.doubaocdn.com/s/WZ6Bf73KU9", baixiangwang_hit1: "https://aka.doubaocdn.com/s/Yh2Q2Qto38",
  baixiangwang_hit2: "https://aka.doubaocdn.com/s/h0hUbsKysq", baixiangwang_hit3: "https://aka.doubaocdn.com/s/uhmJ3Nmdl2",
  /* v328 嗜血连击单独触发音效：原版 TbSkill 2539 SkillLineRef 8226/8227 → Baixiangwang_Line_Pg05/Pg06（[台词]普攻-蓄力） */
  baixiangwang_slash1: "https://aka.doubaocdn.com/s/meajNa0Eyt", baixiangwang_slash2: "https://aka.doubaocdn.com/s/Uad7SCh1Xb",
  /* v311 小白龙：原版 Xiaobailong_Audio_* 战斗音效 + Line/Skill 语音（御猫皮肤另有一套 Xiaobailong04 音频） */
  xiaobailong_pg: "https://aka.doubaocdn.com/s/vb7bpbEcci", xiaobailong_slash_hit: "https://aka.doubaocdn.com/s/LBVNaNJ0vO",
  xiaobailong_hit: "https://aka.doubaocdn.com/s/xncjXwHmgg", xiaobailong_hit1: "https://aka.doubaocdn.com/s/Iu4ALUO6Gu",
  xiaobailong_hit2: "https://aka.doubaocdn.com/s/0ABdNNc641", xiaobailong_hit3: "https://aka.doubaocdn.com/s/rxUYlIexwl",
  xiaobailong_s1: "https://aka.doubaocdn.com/s/mdkAuVzoCf", xiaobailong_s1hit: "https://aka.doubaocdn.com/s/4ncRLV2tjg",
  xiaobailong_s2: "https://aka.doubaocdn.com/s/0QGxoTNt74", xiaobailong_s2hit: "https://aka.doubaocdn.com/s/fiu0UHGeBz",
  xiaobailong_s3: "https://aka.doubaocdn.com/s/TpN7d3w3TT", xiaobailong_s3b: "https://aka.doubaocdn.com/s/f7zt8PVjD0",
  xiaobailong_skin3_pg: "https://aka.doubaocdn.com/s/pLlqdOCqqI", xiaobailong_skin3_s1: "https://aka.doubaocdn.com/s/XIwFslXp0V",
  xiaobailong_skin3_s2: "https://aka.doubaocdn.com/s/CwmM2ZAsGF", xiaobailong_skin3_s3: "https://aka.doubaocdn.com/s/tXx1WDrBUo",
  xiaobailong_v1_1: "https://aka.doubaocdn.com/s/J2j9AgVtVZ", xiaobailong_v1_2: "https://aka.doubaocdn.com/s/qTPbx0W9Ha",
  xiaobailong_v2_1: "https://aka.doubaocdn.com/s/SCJKvt6VaG", xiaobailong_v2_2: "https://aka.doubaocdn.com/s/Bs12eVj7Mn",
  xiaobailong_v3_1: "https://aka.doubaocdn.com/s/36IDhgvFcQ", xiaobailong_v3_2: "https://aka.doubaocdn.com/s/kvSSUcWuVS",
  xiaobailong_v3_3: "https://aka.doubaocdn.com/s/ldB38ndzI4", xiaobailong_v3_4: "https://aka.doubaocdn.com/s/JVvaSqBJkb",
  xiaobailong_v4_1: "https://aka.doubaocdn.com/s/oycORVH9HI", xiaobailong_v4_2: "https://aka.doubaocdn.com/s/XNUIEOCt9s",
  xiaobailong_vdead1: "https://aka.doubaocdn.com/s/p9m5H7EUBu", xiaobailong_vdead2: "https://aka.doubaocdn.com/s/r3Xduf4lq1",
  xiaobailong_vmove1: "https://aka.doubaocdn.com/s/lbVV2YGfXw", xiaobailong_vmove2: "https://aka.doubaocdn.com/s/SshHyUB3o9",
  xiaobailong_vmove3: "https://aka.doubaocdn.com/s/etVG8Rneus", xiaobailong_vmove4: "https://aka.doubaocdn.com/s/fTMFJwr1xV",
  xiaobailong_vmove5: "https://aka.doubaocdn.com/s/OkKAdkdDPx",
  xiaobailong_skin3_v1_1: "https://aka.doubaocdn.com/s/XVDnmxcgrB", xiaobailong_skin3_v1_2: "https://aka.doubaocdn.com/s/8941FgrQnE",
  xiaobailong_skin3_v2_1: "https://aka.doubaocdn.com/s/0OAFLRurV3", xiaobailong_skin3_v2_2: "https://aka.doubaocdn.com/s/uGBntdFCo1",
  xiaobailong_skin3_v3_1: "https://aka.doubaocdn.com/s/4RiojJtLpW", xiaobailong_skin3_v3_2: "https://aka.doubaocdn.com/s/xUMvmMUbL2",
  xiaobailong_skin3_v4_1: "https://aka.doubaocdn.com/s/BkP7cUrW2w", xiaobailong_skin3_v4_2: "https://aka.doubaocdn.com/s/nI4OIZ04Ep",
  /* v336 原版仙鹤音效：BattleAudio_Crane（ep_public_crane_01/02 AudioSource） */
  crane: "https://aka.doubaocdn.com/s/UoGspFS1yI"
};

let sndOn = true, bgmOn = true;
/* v345 后台静音状态：应用隐藏/失焦时暂停全部音频，回到前台恢复 BGM */
let _audioHidden = false, _bgmWasPlaying = false;
/* v309：控制面板音量 / 开关辅助（SAVE 尚未初始化时按默认值工作） */
function pctVol(v, def) { v = (typeof v === 'number' && isFinite(v)) ? v : def; return Math.max(0, Math.min(100, v)) / 100; }
function sfxVolF() { return (typeof SAVE !== 'undefined' && typeof SAVE.sfxV === 'number') ? pctVol(SAVE.sfxV, 100) : 1; }
function lineVolF() { return (typeof SAVE !== 'undefined' && typeof SAVE.lineV === 'number') ? pctVol(SAVE.lineV, 100) : 1; }
function bgmVolF() { return (typeof SAVE !== 'undefined' && typeof SAVE.bgmV === 'number') ? pctVol(SAVE.bgmV, 100) : 1; }
function chatVolF() { return (typeof SAVE !== 'undefined' && typeof SAVE.chatV === 'number') ? pctVol(SAVE.chatV, 100) : 1; }
function chatOnNow() { return !(typeof SAVE !== 'undefined' && SAVE.chat === false); }
function lineOnNow() { return !(typeof SAVE !== 'undefined' && SAVE.line === false); }
function bgmSetVol(mul) { try { if (_bgm) _bgm.volume = 0.32 * (mul == null ? 1 : mul) * bgmVolF(); } catch (e) {} }
const _pool = {}, _last = {};
let AC = null;
function beep(f, d, type, vol) {
  if (!sndOn || audioIsHidden()) return;
  if (typeof VOICE !== 'undefined' && VOICE.muted) return;   // 录音中：音效全静音
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'square'; o.frequency.value = f;
    g.gain.value = (vol || 0.03) * sfxVolF();
    o.connect(g); g.connect(AC.destination);
    const t = AC.currentTime; g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.start(t); o.stop(t + d);
  } catch (e) {}
}
function play(name, vol, gap, key, force, cat) {
  if (audioIsHidden()) return;
  if (cat === 'line') { if (!lineOnNow()) return; }   // v309：台词音乐独立开关
  else if (!sndOn) return;
  if (typeof VOICE !== 'undefined' && VOICE.muted) return;   // 录音中：语音包也静音
  const vf = (cat === 'line') ? lineVolF() : sfxVolF();
  if (vf <= 0) return;
  const u = AUDIO_URLS[name]; if (!u) return;
  if (typeof Audio === 'undefined') return;
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /* 全局闸门：任何两个音效至少间隔 45ms，否则手机上大量 Audio 元素抢解码会卡顿 */
  if (!force && _last.__all && now - _last.__all < 45) return;
  const k = key || name;
  if (_last[k] && now - _last[k] < (gap || 55)) return;
  _last[k] = now; _last.__all = now;
  try {
    let arr = _pool[name];
    if (!arr) { arr = _pool[name] = [new Audio(u), new Audio(u)]; arr.forEach(a => { a.preload = 'auto'; }); }
    const a = arr.find(x => x.paused || x.ended) || arr[0];
    a.currentTime = 0; a.volume = Math.max(0, Math.min(1, (vol == null ? 0.5 : vol) * vf));
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
/* 频率滑音：技能蓄力/前摇的"起手"声 */
function sweep(f1, f2, d, type, vol) {
  if (!sndOn || audioIsHidden()) return;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || 'sawtooth';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + d);
    g.gain.setValueAtTime((vol || 0.04) * sfxVolF(), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(AC.destination);
    o.start(t); o.stop(t + d + 0.02);
  } catch (e) {}
}
/* 声源可见度：屏幕内满音量；出屏后按"离屏幕边缘的距离"线性衰减（300px 归零），300 以外不播 */
function distGain(x, y) {
  const me = G && G.heroes && G.heroes[0];
  if (!me || x == null) return 1;
  const vw = VW / ZOOM, vh = VH / ZOOM;
  const camL = (G.camy > 0) ? G.camx : (me.x - vw / 2);
  const camT = (G.camy > 0) ? G.camy : (me.y - vh / 2);
  const lx = Math.max(camL - x, 0, x - (camL + vw));
  const ly = Math.max(camT - y, 0, y - (camT + vh));
  if (lx <= 0 && ly <= 0) return 1;                 // 屏幕内：正常音量
  const d = Math.hypot(lx, ly);
  return d >= 300 ? 0 : 1 - d / 300;                // 出屏渐变，300 外静音
}
/* 英雄音色：游戏内 id → 原版素材前缀 */
const HVOICE = { ouyi: 'houyi', honghaier: 'honghaier', qingshe: 'qingshe', change: 'change',
  anglidaxian: 'yanglidaxian', jinjiao: 'jinjiao', yangjian: 'yangjian', julingshen: 'julingshen', liushadawang: 'liushadawang', baixiangwang: 'baixiangwang', xiaobailong: 'xiaobailong' };
function xblIs(h) { return !!(h && h.def && h.def.id === 'xiaobailong'); }
function xblSkin3(h) { return !!(h && h.skin === 'skin3'); }
function xblVoice(h, kind) {
  if (!xblIs(h)) return;
  const gv = h.isPlayer ? 1 : distGain(h.x, h.y);
  if (gv <= 0.02) return;
  const pre = xblSkin3(h) ? 'xiaobailong_skin3_v' : 'xiaobailong_v';
  const cnt = { 1: 2, 2: 2, 3: 4, 4: 2 }[kind] || 2;
  const n = 1 + Math.floor(Math.random() * cnt);
  play(pre + kind + '_' + n, (h.isPlayer ? 0.42 : 0.22) * gv, 2600, 'xblv_' + kind, true, 'line');
}
function xblPlay(h, name, vol, gap, key, force) {
  if (!AUDIO_URLS[name]) return;
  const gv = h && h.isPlayer ? 1 : (h ? distGain(h.x, h.y) : 1);
  if (gv <= 0.02) return;
  play(name, (vol == null ? 0.5 : vol) * gv, gap == null ? 100 : gap, key || null, !!force);
}
function hvoice(h, slot, vol, gap, force) {
  if (!h || !h.isHero) return;
  const p = HVOICE[h.id] || HVOICE[h.def && h.def.id];   // 英雄实例没挂 id，取 def.id 才不会漏掉语音
  const gv = distGain(h.x, h.y);
  if (gv <= 0.02) return;                  // 屏外 300 以上：整条不再播放
  play(p + '_' + slot, (vol == null ? 0.5 : vol) * gv, gap, null, force, /^l\d/.test(slot) ? 'line' : 'sfx');
}
/* 红孩儿原版音频（v301）：战斗音效 10 条 + 英雄语音 31 条，全部来自原版 Honghaier_Audio_* / Honghaier_Line_*。
   出手/受伤/技能音效按原版事件触发；语音按类别随机取一条，带独立间隔防止叠音；屏幕外用 distGain 衰减。 */
function hhRedHero(h) { return !!(h && ((h.def && h.def.id === 'honghaier') || h.id === 'honghaier')); }
function hhPlayAt(name, x, y, isPlayer, vol, gap, key, force) {
  if (!AUDIO_URLS[name]) return;
  const gv = isPlayer ? 1 : distGain(x, y);
  if (gv <= 0.02) return;
  play(name, (vol == null ? 0.5 : vol) * gv, gap == null ? 120 : gap, key, !!force);
}
function hhHeroSayAt(h, kind, prefix, count, vol, gap, chance, force) {
  if (!h) return;
  const gv = h.isPlayer ? 1 : distGain(h.x, h.y);
  if (gv <= 0.02) return;
  if (chance != null && Math.random() >= chance) return;
  const n = 1 + Math.floor(Math.random() * count);
  play(prefix + n, (vol == null ? 0.4 : vol) * gv, gap == null ? 2200 : gap, 'hhv_' + kind, force !== false, 'line');
}
function hhQueueSfx(name, x, y, isPlayer, vol, gap, key, delay) {
  if (!G) return;
  (G.hhAuQ || (G.hhAuQ = [])).push({ name: name, x: x, y: y, isPlayer: !!isPlayer, vol: vol, gap: gap, key: key, delay: delay || 0 });
}
function hhMoveTick(h, dt) {
  if (!hhRedHero(h)) return;
  h.hhMoveAcc = (h.hhMoveAcc || 0) + dt;
  const need = h.hhMoveGap || 3.2;
  if (h.hhMoveAcc < need) return;
  h.hhMoveAcc = 0; h.hhMoveGap = rnd(8, 14);
  hhHeroSayAt(h, 'move', 'honghaier_m', 10, 0.34, 1800, 1, true);
}
/* 开战预热：常用打击音先把元素建好（每个只建 1 个，第 2 个在 play() 里按需补），
   避免第一次触发时现拉网络 + 解码，连锁触发时就不会一顿一顿 */
function warmSFX() {
  if (!sndOn || typeof Audio === 'undefined') return;
  const names = FOE_HITS.slice();
  Object.keys(HVOICE).forEach(id => names.push(HVOICE[id] + '_pg'));
  names.push('qingshe_s1');   // 刀意落刀/突袭声，第一次触发就要立刻响
  ['liushadawang_pg','liushadawang_s1','liushadawang_s2','liushadawang_s3','liushadawang_hit'].forEach(n => names.push(n));
  ['baixiangwang_pg','baixiangwang_pg2','baixiangwang_s1','baixiangwang_s1hit','baixiangwang_s2','baixiangwang_s2hit','baixiangwang_s3','baixiangwang_s3hit1','baixiangwang_s3hit2','baixiangwang_s3loop','baixiangwang_hit','baixiangwang_hit1','baixiangwang_hit2','baixiangwang_hit3','baixiangwang_slash1','baixiangwang_slash2'].forEach(n => names.push(n));
  ['xiaobailong_pg','xiaobailong_slash_hit','xiaobailong_hit','xiaobailong_hit1','xiaobailong_hit2','xiaobailong_hit3','xiaobailong_s1','xiaobailong_s1hit','xiaobailong_s2','xiaobailong_s2hit','xiaobailong_s3','xiaobailong_s3b','xiaobailong_skin3_pg','xiaobailong_skin3_s1','xiaobailong_skin3_s2','xiaobailong_skin3_s3'].forEach(n => names.push(n));
  /* 红孩儿 10 条原版战斗音效（语音 31 条按需首次触发时再建元素，避免开战一次性发太多音频请求） */
  ['honghaier_pg','honghaier_hit','honghaier_hit2','honghaier_hit3','honghaier_s1',
   'honghaier_s1hit','honghaier_s2','honghaier_s3','honghaier_s3b','honghaier_s4'].forEach(n => names.push(n));
  names.forEach(n => {
    if (!AUDIO_URLS[n] || _pool[n]) return;
    try { const a = new Audio(AUDIO_URLS[n]); a.preload = 'auto'; _pool[n] = [a]; } catch (e) {}
  });
}
/* 背景音乐：原版首页 BGM（Mainscene，非战斗页面循环）与战斗 BGM 循环切换 */
let _bgm = null, _bgmTrack = '';
/* 首页 BGM 启动元素：index.html 里提前放好的 <audio id="bgmBoot">，首屏解析时就开始预加载；
   首页曲目直接复用它，切到战斗曲目时再新建 Audio，切回首页仍复用该元素 */
function bgmBootEl() {
  try {
    var el = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('bgmBoot') : null;
    if (el && typeof el.play === 'function' && typeof el.pause === 'function') return el;
  } catch (e) {}
  return null;
}
function bgmStart(track) {
  if (!bgmOn || audioIsHidden() || typeof Audio === 'undefined') return;
  track = track || ((typeof G !== 'undefined' && G && G.on && !G.over) ? 'battle' : 'home');
  const url = track === 'battle' ? AUDIO_URLS.bgm_battle : AUDIO_URLS.bgm_home;
  if (!url) return;
  try {
    const boot = track === 'home' ? bgmBootEl() : null;
    if (boot) {
      if (_bgm && _bgm !== boot) { try { _bgm.pause(); } catch (e) {} }
      _bgm = boot; _bgmTrack = 'home';
      try {
        if (!_bgm.loop) _bgm.loop = true;
        if (_bgm.getAttribute && !_bgm.getAttribute('src')) _bgm.src = url;
      } catch (e) {}
    } else if (!_bgm || _bgmTrack !== track) {
      if (_bgm) { try { _bgm.pause(); } catch (e) {} }
      _bgm = new Audio(url); _bgm.loop = true; _bgmTrack = track;
    }
    var volMul = 1;
    try { volMul = bgmVolF(); } catch (e) {}   // 首屏音乐优先：SAVE 尚未初始化时按默认音量先播，存档读入后 settings 再校准
    _bgm.volume = 0.32 * volMul;
    const p = _bgm.play(); if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
function bgmStop() { _bgmWasPlaying = false; if (_bgm) { try { _bgm.pause(); } catch (e) {} } }
/* v345 后台静音：最小化/退到后台/失焦时暂停背景音乐、音效池和提示音上下文；回到前台只恢复原本在播的 BGM。
   浏览器用 visibilitychange/pagehide/blur；APK 壳在 Activity onPause/onResume 里直接调用 window.__duotaoAppPause/__duotaoAppResume。 */
function audioIsHidden() {
  if (_audioHidden) return true;
  try { return (typeof document !== 'undefined' && !!document.hidden); } catch (e) { return false; }
}
function audioPauseAll() {
  if (!_audioHidden) {
    try { _bgmWasPlaying = !!(_bgm && !_bgm.paused && !_bgm.ended); } catch (e) { _bgmWasPlaying = false; }
  }
  _audioHidden = true;
  try { if (_bgm && !_bgm.paused) _bgm.pause(); } catch (e) {}
  try {
    for (var k in _pool) {
      var arr = _pool[k]; if (!arr) continue;
      for (var i = 0; i < arr.length; i++) { var a = arr[i]; if (a && !a.paused) a.pause(); }
    }
  } catch (e) {}
  try {
    if (AC && AC.state === 'running' && AC.suspend) { var p = AC.suspend(); if (p && p.catch) p.catch(function () {}); }
  } catch (e) {}
}
function audioResumeAll() {
  _audioHidden = false;
  try { if (typeof document !== 'undefined' && document.hidden) return; } catch (e) {}
  try {
    if (AC && AC.state === 'suspended' && AC.resume) { var p = AC.resume(); if (p && p.catch) p.catch(function () {}); }
  } catch (e) {}
  if (_bgmWasPlaying) {
    _bgmWasPlaying = false;
    if (bgmOn) { try { bgmStart(_bgmTrack || undefined); } catch (e) {} }
  }
}
try { window.__duotaoAppPause = audioPauseAll; window.__duotaoAppResume = audioResumeAll; } catch (e) {}
(function () {
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) audioPauseAll(); else audioResumeAll();
    });
    document.addEventListener('freeze', audioPauseAll);
    window.addEventListener('pagehide', audioPauseAll);
    window.addEventListener('blur', audioPauseAll);
    window.addEventListener('focus', audioResumeAll);
  } catch (e) {}
})();
const SFX = {
  atk: (h) => {
    if (xblIs(h)) {
      xblPlay(h, xblSkin3(h) ? 'xiaobailong_skin3_pg' : 'xiaobailong_pg', h.isPlayer ? 0.5 : 0.24, 95, 'xbl_pg');
      return;
    }
    if (h && h.def && h.def.id === 'baixiangwang') {
      /* v328：嗜血连击（原版 TbSkill 2539）触发时播专用触发音效（原版 SkillLineRef 8226/8227：Line_Pg05/Pg06「普攻-蓄力」），
         不再用普通普攻 pg/pg2 顶替；命中音效 hit3 仍由 baixiangSlashHit 在命中段播放 */
      if (h.bxNextSlash) {
        play(Math.random() < 0.5 ? 'baixiangwang_slash1' : 'baixiangwang_slash2', h.isPlayer ? 0.62 : 0.30, 130, 'bx_slash');
        return;
      }
      play(Math.random() < 0.5 ? 'baixiangwang_pg' : 'baixiangwang_pg2', h.isPlayer ? 0.5 : 0.22, 95, 'bx_pg');
      return;
    }
    if (hhRedHero(h)) {
      hhPlayAt('honghaier_pg', h.x, h.y, !!h.isPlayer, h.isPlayer ? 0.5 : 0.22, 95, 'honghaier_pg', false);
      hhHeroSayAt(h, 'pg', 'honghaier_pg', 5, 0.24, 6200, 0.16, true);
      return;
    }
    hvoice(h, 'pg', h && h.isPlayer ? 0.5 : 0.22, 95);
  },
  cast: (h, i) => {
    if (xblIs(h)) {
      const sk = xblSkin3(h) ? 'xiaobailong_skin3_s' : 'xiaobailong_s';
      xblPlay(h, sk + (i + 1), h.isPlayer ? 0.8 : 0.36, 130, null, false);
      /* 原版台词按技能分轨：0=龙突→Skill02，1=龙舞→Skill03，2=龙威→Skill04 */
      xblVoice(h, i === 0 ? 2 : (i === 1 ? 3 : 4));
      return;
    }
    if (h && h.def && h.def.id === 'baixiangwang') {
      play('baixiangwang_s' + (i + 1), h.isPlayer ? 0.8 : 0.34, 130, null, false);
      return;
    }
    if (hhRedHero(h)) {
      const base = h.isPlayer ? 0.8 : 0.34;
      hhPlayAt('honghaier_s' + (i + 1), h.x, h.y, !!h.isPlayer, base, 130, null, false);
      /* 技能1·加速：0.1 秒后补原版 Skill01_hit；技能2/3的命中层见喷火/真火灵弹 */
      if (i === 0) hhQueueSfx('honghaier_s1hit', h.x, h.y, !!h.isPlayer, h.isPlayer ? 0.56 : 0.26, 80, 'honghaier_s1hit', 0.10);
      if (i === 0) hhHeroSayAt(h, 'l1', 'honghaier_l1_', 5, 0.40, 2600, 1, true);
      else if (i === 1) hhHeroSayAt(h, 'l2', 'honghaier_l2_', 3, 0.40, 2600, 1, true);
      else if (i === 2) hhHeroSayAt(h, 'l3', 'honghaier_l3_', 6, 0.40, 2600, 1, true);
      return;
    }
    hvoice(h, 's' + (i + 1), h && h.isPlayer ? 0.8 : 0.34, 130);
  },
  /* 前摇起手声：短促上滑，长度跟着技能前摇走 */
  charge: (h, i) => {
    const s = h && h.def && h.def.skills[i]; if (!s) return;
    const gv = h.isPlayer ? 1 : distGain(h.x, h.y);
    if (gv <= 0.02) return;
    const w = Math.max(0.1, s.wind || 0.15);
    sweep(170, 150 + w * 900, Math.min(0.55, w), 'sawtooth', (h.isPlayer ? 0.045 : 0.018) * gv);
  },
  hurtSound: (dst) => {
    if (dst && dst.isHero) {
      if (xblIs(dst)) {
        const names = ['xiaobailong_hit', 'xiaobailong_hit1', 'xiaobailong_hit2', 'xiaobailong_hit3'];
        xblPlay(dst, names[Math.floor(Math.random() * names.length)], 0.38, 110, 'xbl_hit');
      } else if (dst.def && dst.def.id === 'baixiangwang') {
        const names = ['baixiangwang_hit', 'baixiangwang_hit1', 'baixiangwang_hit2', 'baixiangwang_hit3'];
        play(names[Math.floor(Math.random() * names.length)], dst.isPlayer ? 0.4 : 0.26, 110, 'bx_hit');
      } else if (hhRedHero(dst)) {
        const hitNames = ['honghaier_hit', 'honghaier_hit2', 'honghaier_hit3'];
        hhPlayAt(hitNames[Math.floor(Math.random() * hitNames.length)], dst.x, dst.y, !!dst.isPlayer, 0.34, 130, 'hh_hit', false);
      } else hvoice(dst, 'hit', 0.34, 130);
    } else if (dst) {
      const gv = distGain(dst.x, dst.y);
      if (gv > 0.02) play(FOE_HITS[Math.floor(Math.random() * FOE_HITS.length)], 0.10 * gv, 130, 'foehit');
    }
  },
  hit: () => play(FOE_HITS[Math.floor(Math.random() * FOE_HITS.length)], 0.12, 130, 'foehit'),
  skill: () => beep(520, 0.09, 'triangle', 0.022),
  pick: () => { if (AUDIO_URLS.ui_click) play('ui_click', 0.28, 110, 'uiclick'); else beep(880, 0.045, 'sine', 0.02); },
  back: () => { if (AUDIO_URLS.ui_back) play('ui_back', 0.30, 110, 'uiback'); else SFX.pick(); },
  switch: () => { if (AUDIO_URLS.ui_switch) play('ui_switch', 0.28, 110, 'uiswitch'); else SFX.pick(); },
  close: () => { if (AUDIO_URLS.ui_close) play('ui_close', 0.30, 110, 'uiclose'); else SFX.pick(); },
  die: (h) => {
    if (xblIs(h)) {
      xblPlay(h, Math.random() < 0.5 ? 'xiaobailong_vdead1' : 'xiaobailong_vdead2', h.isPlayer ? 0.55 : 0.32, 700, 'xbl_dead', true);
      return;
    }
    if (hhRedHero(h)) {
      hhPlayAt('honghaier_dead' + (Math.random() < 0.5 ? 1 : 2), h.x, h.y, !!h.isPlayer, 0.55, 700, 'hh_dead', true);
      return;
    }
    play('teleport', 0.28, 250);
  },
  win: () => play('crane', 0.5, 200)
};
/* 打小怪/精英时随机取一条原版打击音，避免每次都同一个 */
const FOE_HITS = ['houyi_hit', 'honghaier_hit', 'jinjiao_hit', 'yangjian_hit', 'julingshen_hit',
  'qingshe_hit', 'change_hit', 'yanglidaxian_hit', 'liushadawang_hit', 'baixiangwang_hit'];
/* 首屏音乐优先：脚本一加载就按本地存档里的音乐开关/音量启动首页 BGM，
   不必等用户第一次点击；APK 壳已关闭“需用户手势才可播放”限制，网页端若被拦截仍由 router.js 首次点击补起 */
function bgmBootPref() {
  var on = true, vol = 100;
  try {
    if (typeof localStorage !== 'undefined') {
      var raw = localStorage.getItem('nntg_px_v2');
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.owned) {
          if (s.bgm === false || (s.bgm === undefined && s.snd === false)) on = false;
          if (typeof s.bgmV === 'number' && isFinite(s.bgmV)) vol = s.bgmV;
        }
      }
    }
  } catch (e) {}
  vol = Math.max(0, Math.min(100, vol)) / 100;
  return { on: on, vol: vol };
}
(function bgmBootStart() {
  if (typeof document === 'undefined' || typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  var pref = bgmBootPref();
  if (!pref.on) return;
  try {
    bgmStart('home');
    if (_bgm) _bgm.volume = 0.32 * pref.vol;
  } catch (e) {}
})();

