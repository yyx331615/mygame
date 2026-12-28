/* ============================================================
 * 夺桃像素版 · 功能模块：联机对局日志 MSLOG
 * 文件：js/log.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 5093–5501 行）
 * 说明：联机日志档案、采样、打包、上报/补发、单局终稿
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 对局日志 MSLOG（复盘用；导出文件默认放到 梦三国\log\ 目录） ============
   记录：① 事件时间线 —— 启动环境 / 进房 / 入座 / 准备 / 开局（座位·英雄·主从机）/ 结算 /
           联机（中转节点、连接断开重连、直连、对端进出、版本不一致、快照跳号、主机掉线、从机接管、退出对局）/
           英雄阵亡；
         ② 异常 —— sim error / render error / frame error / window.error / unhandledrejection / 切后台锁屏；
         ③ 周期采样 —— 每 4 秒一条：fps、对局时间、主从角色、快照序号与速率、延迟、小怪/弹道/特效数量、内存。
   存哪：内存环形缓冲（最多 3500 条）+ localStorage 自动落盘（刷新/闪退不丢，下次打开一并导出到 prevSession）。
   去哪（v256）：只在联机对局时，每个玩家一条日志文件，文件名按「开局时间_联机_角色_机器码」固定：
           梦三国日志_YYYYMMDD-HHmmss_联机_主机_xxxx.json / …_联机_从机_xxxx.json
           单机、测试模式不建立日志档案，也不发送到本地日志接收器。
         对局中：每 10 秒往文件里的 updates[] 记一条精简运行采样（fps/延迟/快照 q·dq·snapAge/存活小怪/弹道/我方英雄），
           每 30 秒把整份文件（updates 时间序列 + 本局事件 + 当前 state）经中转发给「本地日志接收器」，
           接收器用同名文件覆盖 —— 所以整局下来磁盘上始终只有这一份，内容随对局推进不断刷新到最新；
           发送挑延迟低的时候：联机中转往返 > 350ms 就跳过本拍，等延迟降下来再发（不抢对战带宽）。
         开局立即发一次（start），正常结算发终稿（end），没打完点返回主页/退出也发终稿（quit）。
         接收器（梦三国\log\日志接收器.js）订阅 LOG_TOPIC 并写进 梦三国\log\ 文件夹。游戏内没有手动导出按钮。
         需要手导时开发者工具可调 window.MSLOG.download()（仅调试用，无界面入口）。 */
var MSLOG = { v: 1, MAX: 3500, KEY: 'mengsanguo_log_v1', ev: [], t0: Date.now(), sid: '', fault: 0,
  dirty: 0, lastSave: 0, lastPerf: 0, lastQ: 0, lastFaultToast: 0, prev: null, echo: false, mm: null, autoTx: true };
(function () {
  function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; }
  MSLOG.clock = function (ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3); };
  MSLOG.stamp = function (ms) { var d = new Date(ms); return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); };
  MSLOG.errInfo = function (e) {
    if (e == null) return { msg: String(e) };
    if (typeof e === 'string') return { msg: e.slice(0, 300) };
    var st = ''; try { st = String(e.stack || ''); } catch (x) {}
    return { msg: String(e.message || e.name || e).slice(0, 300), stack: st.split('\n').slice(0, 5).join(' | ').slice(0, 700) };
  };
  /* v362（第2步前置）：单机 perf 落盘开关 —— URL 加 ?perf=1 或置 G.perfLog=true 时，
     日志不再受 onlineEnabled() 门控，并同步把每条记录 push 进 window.__PERF_LOG、console.log 输出；
     其余门控/采样字段/面板不变。手机端可用 __PERF_DUMP() 取回 JSON 字符串。 */
  MSLOG.perfUrlOn = (function () { try { var s = '&' + String(location.search || '') + '&' + String(location.hash || ''); return /[?&#]perf=1(?:&|$)/.test(s); } catch (e) { return false; } })();
  /* v367：设置页「性能诊断」开关持久化在 localStorage.DT_PERF=1；打开后等同 ?perf=1，仅记录/显示诊断数据，不改玩法 */
  MSLOG.diagOn = function () {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem('DT_PERF') === '1'; } catch (e) { return false; }
  };
  MSLOG.diagSet = function (on) {
    try { if (typeof localStorage !== 'undefined') { if (on) localStorage.setItem('DT_PERF', '1'); else localStorage.removeItem('DT_PERF'); } } catch (e) {}
    try { if (typeof G !== 'undefined' && G) G.perfLog = !!on; } catch (e) {}
    try {
      if (on) { MSLOG.hudInit(); }
      else { var h = MSLOG.hud && MSLOG.hud.el; if (h) h.style.display = 'none'; }
    } catch (e) {}
  };
  MSLOG.perfOn = function () {
    try {
      if (MSLOG.perfUrlOn) return true;
      if (MSLOG.diagOn()) return true;
      if (typeof G !== 'undefined' && G && G.perfLog) return true;
    } catch (e) {}
    return false;
  };
  /* v256：日志落盘/发送只服务联机房间与联机对局；单机、测试模式不保存对局日志。 */
  MSLOG.onlineEnabled = function () {
    try {
      if (MSLOG.mm) return true;
      if (typeof G !== 'undefined' && G && G.net) return true;
      if (typeof NET !== 'undefined' && NET &&
          (NET.conn || NET.connecting || NET.battle || (NET.seat != null && NET.seat >= 0))) return true;
    } catch (e) {}
    return false;
  };
  MSLOG.log = function (k, m, d) {
    try {
      var _pf = MSLOG.perfOn();
      if (!MSLOG.onlineEnabled() && !_pf) return null;
      var now = Date.now();
      var e = { tm: MSLOG.clock(now), ms: now, el: Math.round((now - MSLOG.t0) / 10) / 100, k: k, m: String(m == null ? '' : m).slice(0, 200) };
      if (d !== undefined && d !== null) e.d = d;
      MSLOG.ev.push(e);
      if (MSLOG.ev.length > MSLOG.MAX) MSLOG.ev.splice(0, MSLOG.ev.length - MSLOG.MAX + 300);
      MSLOG.dirty = 1;
      if (k === 'err') { MSLOG.fault++; MSLOG.faultToast(); }
      if (_pf) {
        try {
          var _pl = (typeof window !== 'undefined') ? (window.__PERF_LOG = window.__PERF_LOG || []) : null;
          if (_pl) { _pl.push(e); if (_pl.length > 6000) _pl.splice(0, _pl.length - 5000); }
          console.log('[perf][' + e.tm + '] ' + k + ' ' + e.m, (d === undefined ? '' : d));
        } catch (e3) {}
      } else if (MSLOG.echo) { try { console.log('[mslog ' + e.tm + '] ' + k + ' ' + e.m, d === undefined ? '' : d); } catch (e2) {} }
    } catch (x) {}
    return null;
  };
  MSLOG.faultToast = function () {
    try {
      var now = Date.now();
      if (now - MSLOG.lastFaultToast < 15000) return;
      MSLOG.lastFaultToast = now;
      if (typeof toast === 'function' && typeof document !== 'undefined' && document.getElementById && document.getElementById('toast')) toast('检测到异常，已记入对局日志', 2200);
    } catch (e) {}
  };
  /* 导出/周期采样时的当前状态快照（都包 try/catch：日志本身不许把游戏弄崩） */
  MSLOG.state = function () {
    var o = {};
    try { if (typeof navigator !== 'undefined' && navigator && 'onLine' in navigator) o.online = !!navigator.onLine; } catch (e) {}
    try { if (typeof document !== 'undefined' && document.visibilityState) o.vis = document.visibilityState; } catch (e) {}
    try {
      if (typeof NET !== 'undefined' && NET) {
        o.net = { conn: !!NET.conn, bk: NET.bk || '', topic: NET.topic || '', pid: NET.pid || '', seat: NET.seat, rtt: NET.rtt | 0,
          rtcRtt: (typeof RTC !== 'undefined' && RTC) ? (RTC.rtt | 0) : 0 };
        var ps = [], k;
        for (k in NET.peers) {
          var p = NET.peers[k];
          if (p && typeof netAlive === 'function' && netAlive(p)) ps.push([String(k).slice(-4), p.v | 0, p.seat, p.ready ? 1 : 0, p.g ? 1 : 0, p.away ? 1 : 0, p.rtt | 0]);
        }
        o.peers = ps;
      }
    } catch (e) {}
    try {
      if (typeof G !== 'undefined' && G) {
        var g = G, gg = { mode: g.net ? '联机' : '单机', t: Math.round((g.t || 0) * 10) / 10, over: !!g.over, paused: !!g.paused, fps: Math.round(g.fps || 0),
          heroes: (g.heroes || []).length, creeps: (g.creeps || []).length, projs: (g.projs || []).length,
          fx: (g.fx || []).length, tokens: (g.tokens || []).length, simErr: g.simErr | 0, renErr: g.renErr | 0 };
        if (g.net) { gg.role = g.net.role; gg.hostPid = g.net.hostPid || ''; gg.q = g.net.role === 'host' ? (g.net.qSeq | 0) : (g.net.q | 0); gg.snapAge = g.net.snapAt ? (Date.now() - g.net.snapAt) : -1; }
        var me = (g.heroes || [])[0];
        if (me) gg.me = [(me.def && me.def.id) || '', me.alive ? 1 : 0, Math.round(me.hp || 0), Math.round(me.x || 0), Math.round(me.y || 0), Math.round(me.peaches || 0), me.kills | 0];
        o.game = gg;
      }
    } catch (e) {}
    try { if (typeof performance !== 'undefined' && performance && performance.memory) o.memMB = Math.round(performance.memory.usedJSHeapSize / 1048576); } catch (e) {}
    return o;
  };
  /* 帧循环里每 6 帧调一次：每 4 秒真正采样一条；顺便做 localStorage 节流落盘 */
  MSLOG.perfTick = function () {
    try {
      var now = Date.now();
      if (now - MSLOG.lastPerf < 4000) { MSLOG.autoSave(); return; }
      MSLOG.lastPerf = now;
      if (!(typeof G !== 'undefined' && G && G.on && !G.over)) { MSLOG.autoSave(); return; }
      var g = G, net = g.net, me = (g.heroes || [])[0];
      var q = net ? (net.role === 'host' ? (net.qSeq | 0) : (net.q | 0)) : 0;
      var d = { mode: net ? '联机' : '单机', role: net ? net.role : '-', fps: Math.round(g.fps || 0), t: Math.round((g.t || 0) * 10) / 10,
        creeps: (g.creeps || []).length, live: 0, projs: (g.projs || []).length, fx: (g.fx || []).length, tok: (g.tokens || []).length,
        err: [(g.simErr | 0), (g.renErr | 0)] };
      try { if (typeof QUALITY !== 'undefined' && QUALITY && QUALITY.param) { d.q = QUALITY.mode + '/' + QUALITY.param.name; d.qsw = QUALITY.switches | 0; } } catch (e) {}
      try { var cs = g.creeps || []; for (var i = 0; i < cs.length; i++) if (!cs[i].dead) d.live++; } catch (e) {}
      if (me) d.me = [me.alive ? 1 : 0, Math.round(me.hp || 0), Math.round(me.x || 0), Math.round(me.y || 0), Math.round(me.peaches || 0), me.kills | 0];
      if (net) {
        d.q = q; d.dq = q - (MSLOG.lastQ || q);
        d.dir = (typeof RTC !== 'undefined' && RTC.rtt) ? 1 : 0;
        d.rtt = d.dir ? (RTC.rtt | 0) : ((typeof NET !== 'undefined' && NET.rtt) ? NET.rtt | 0 : 0);
        if (net.role === 'guest') d.snapAge = net.snapAt ? (now - net.snapAt) : -1;
      }
      MSLOG.lastQ = q;
      try { if (typeof performance !== 'undefined' && performance && performance.memory) d.mem = Math.round(performance.memory.usedJSHeapSize / 1048576); } catch (e) {}
      /* v360（收尾B）：真机卡顿归因——长帧数（>25/34/50ms）、update/render p50·p95、战斗中 actFlash 烘焙次数（应恒 0）、本窗未就绪贴图计数 */
      try {
        var pf = MSLOG.pf;
        d.fr = pf.n; d.lf = [pf.lf25, pf.lf34, pf.lf50];
        d.up = [MSLOG.pfPct(pf.up, 0.5), MSLOG.pfPct(pf.up, 0.95)]; d.rn = [MSLOG.pfPct(pf.rn, 0.5), MSLOG.pfPct(pf.rn, 0.95)];
        d.fb = pf.bake; d.fbPre = pf.bakePre; d.nr = pf.notReady;
        d.mg = Math.round((pf.maxGap || 0) * 10) / 10;
        d.js = [MSLOG.pfPct(pf.js, 0.5), MSLOG.pfPct(pf.js, 0.95)];
        d.gap = [MSLOG.pfPct(pf.gap, 0.5), MSLOG.pfPct(pf.gap, 0.95)];
        d.lfj = pf.lfJs | 0; d.lfs = pf.lfSys | 0;
        try {
          if (typeof RSEC !== 'undefined' && RSEC.n > (MSLOG._rsecN || 0)) {
            var dn = RSEC.n - (MSLOG._rsecN || 0), pr = MSLOG._rsec || {};
            var _keys = ['A1', 'A2', 'A3', 'B1', 'B2', 'C', 'D1', 'D2', 'E', 'F', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'env', 'fx'];
            d.sec = [];
            for (var _k = 0; _k < _keys.length; _k++) {
              var kk = _keys[_k];
              var dv = (RSEC[kk] - (pr[kk] || 0)) / dn;
              d.sec.push(Math.round(dv * 100) / 100);
              pr[kk] = RSEC[kk];
            }
            MSLOG._rsec = pr;
            MSLOG._rsecN = RSEC.n;
          }
        } catch (e6) {}
        pf.n = 0; pf.lf25 = 0; pf.lf34 = 0; pf.lf50 = 0; pf.up.length = 0; pf.rn.length = 0; pf.js.length = 0; pf.gap.length = 0; pf.lfJs = 0; pf.lfSys = 0; pf.bake = 0; pf.bakePre = 0; pf.notReady = 0; pf.maxGap = 0;
      } catch (e) {}
      if (d.sec) MSLOG._lastSec = d.sec;
      MSLOG.log('perf', '采样', d);
      MSLOG.autoSave();
    } catch (e) {}
  };
  /* v360（收尾B）：帧耗时/Ticker 埋点累加器——只供 MSLOG.perfTick 采样进 'perf' 日志，不渲染任何面板 */
  MSLOG.pf = { n: 0, lf25: 0, lf34: 0, lf50: 0, up: [], rn: [], js: [], gap: [], lfJs: 0, lfSys: 0, bake: 0, bakePre: 0, notReady: 0, maxGap: 0 };
  MSLOG.pfFrame = function (ms) {
    var p = MSLOG.pf; if (!(ms > 0)) return;
    p.n++;
    if (ms > (p.maxGap || 0)) p.maxGap = ms;
    if (ms > 25) p.lf25++;
    if (ms > 34) p.lf34++;
    if (ms > 50) p.lf50++;
    if (MSLOG.perfOn()) { try { MSLOG.hudFrame(ms); } catch (e) {} }
  };
  MSLOG.pfUp = function (ms) { if (ms >= 0) { MSLOG.pf.up.push(Math.round(ms * 100) / 100); if (MSLOG.perfOn()) { try { MSLOG.hudUp(ms); } catch (e) {} } } };
  MSLOG.pfRender = function (ms) { if (ms >= 0) { MSLOG.pf.rn.push(Math.round(ms * 100) / 100); if (MSLOG.perfOn()) { try { MSLOG.hudRn(ms); } catch (e) {} } } };
  /* v369：整帧 rAF 回调 JS 总耗时、帧间空档 gap（上帧结束→下一帧 rAF 开始）、长帧归因 */
  MSLOG.pfJs = function (ms) { if (ms >= 0) { MSLOG.pf.js.push(Math.round(ms * 100) / 100); } };
  MSLOG.pfGap = function (ms) { if (ms >= 0 && ms < 500) { MSLOG.pf.gap.push(Math.round(ms * 100) / 100); } };
  MSLOG.pfAttr = function (dtMs, lastJs) {
    var p = MSLOG.pf;
    if (!(dtMs > 25) || lastJs == null) return;
    if (lastJs > 12) p.lfJs++; else p.lfSys++;
  };
  /* v365：开局预热计数可查（持久累计，不受 4s 采样窗清零影响；bakePre 仍按既有字段累计到首窗） */
  MSLOG.prewarm = { runs: 0, imgs: 0, bakes: 0, lastMs: 0, lastAt: 0, bakePre: 0 };
  MSLOG.pfBake = function () {
    try {
      if (typeof G !== 'undefined' && G && G.on && !G.over && !G._prewarm) MSLOG.pf.bake++;
      else MSLOG.pf.bakePre++;
    } catch (e) {}
  };
  MSLOG.pfNotReady = function () {
    try { if (typeof G !== 'undefined' && G && G.on && !G.over) MSLOG.pf.notReady++; } catch (e) {}
  };
  MSLOG.pfPct = function (arr, q) {
    if (!arr || !arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var i = Math.min(a.length - 1, Math.max(0, Math.ceil(q * a.length) - 1));
    return a[i];
  };
  /* v364：?perf=1 屏显摘要（APK 壳无控制台）——本局累计统计，与 4s perf 采样窗分开；
     仅在 perfOn 时累积/创建 DOM 元素，未加 ?perf=1 完全不出现；结算后冻结保留在顶层 (#result 之上)。 */
  MSLOG.hud = { g: null, frames: 0, dur: 0, winN: 0, winDur: 0, fpsMin: 0,
    lf25: 0, lf50: 0, lf70: 0, run70: 0, maxRun70: 0,
    upH: new Uint32Array(512), rnH: new Uint32Array(512), upN: 0, rnN: 0,
    el: null, timer: 0 };
  MSLOG.hudReset = function (g) {
    var H = MSLOG.hud;
    H.g = g; H.frames = 0; H.dur = 0; H.winN = 0; H.winDur = 0; H.fpsMin = 0;
    H.lf25 = 0; H.lf50 = 0; H.lf70 = 0; H.run70 = 0; H.maxRun70 = 0;
    H.upH.fill(0); H.rnH.fill(0); H.upN = 0; H.rnN = 0;
  };
  MSLOG.hudActive = function () {
    var H = MSLOG.hud, g = (typeof G !== 'undefined') ? G : null;
    return !!(g && H.g === g && g.on && !g.over);
  };
  MSLOG.hudFrame = function (ms) {
    try {
      if (!MSLOG.perfOn()) return;
      var H = MSLOG.hud, g = (typeof G !== 'undefined') ? G : null;
      if (!(g && g.on && !g.over)) return;
      if (!H.timer) MSLOG.hudInit();
      if (H.g !== g) MSLOG.hudReset(g);
      H.frames++; var sec = ms / 1000; H.dur += sec;
      if (ms > 25) H.lf25++;
      if (ms > 50) H.lf50++;
      if (ms > 70) { H.lf70++; H.run70++; if (H.run70 > H.maxRun70) H.maxRun70 = H.run70; }
      else if (H.run70) H.run70 = 0;
      H.winN++; H.winDur += sec;
      if (H.winDur >= 1) {
        var wf = H.winN / H.winDur;
        if (!H.fpsMin || wf < H.fpsMin) H.fpsMin = wf;
        H.winN = 0; H.winDur = 0;
      }
    } catch (e) {}
  };
  MSLOG.hudUp = function (ms) {
    try { if (!MSLOG.perfOn() || !MSLOG.hudActive()) return; var H = MSLOG.hud; H.upH[Math.min(511, Math.max(0, Math.round(ms * 2)))]++; H.upN++; } catch (e) {}
  };
  MSLOG.hudRn = function (ms) {
    try { if (!MSLOG.perfOn() || !MSLOG.hudActive()) return; var H = MSLOG.hud; H.rnH[Math.min(511, Math.max(0, Math.round(ms * 2)))]++; H.rnN++; } catch (e) {}
  };
  MSLOG.hudP50 = function (hist, n) {
    if (!n) return 0;
    var t = Math.ceil(n * 0.5), c = 0;
    for (var i = 0; i < hist.length; i++) { c += hist[i]; if (c >= t) return i / 2; }
    return 0;
  };
  MSLOG.hudInit = function () {
    try {
      if (!MSLOG.perfOn()) return;
      var H = MSLOG.hud;
      if (!H.el) {
        var app = document.getElementById('app') || document.body;
        if (!app) return;
        var d = document.createElement('div');
        d.id = 'perfHud';
        d.style.cssText = 'position:absolute;left:0;top:0;z-index:30;display:none;pointer-events:none;' +
          'font:bold 11px/1.35 monospace;color:#eaf6ff;white-space:pre;text-align:left;' +
          '-webkit-text-stroke:2px rgba(0,0,0,.82);paint-order:stroke fill;text-shadow:0 1px 2px rgba(0,0,0,.85);';
        app.appendChild(d);
        H.el = d;
      }
      if (!H.timer) H.timer = setInterval(function () { try { MSLOG.hudDraw(); } catch (e) {} }, 1000);
      MSLOG.hudDraw();
    } catch (e) {}
  };
  MSLOG.hudDraw = function () {
    try {
      var H = MSLOG.hud, el = H.el; if (!el) return;
      var g = (typeof G !== 'undefined') ? G : null;
      var resOn = false;
      try { var r = document.getElementById('result'); resOn = !!(r && r.classList.contains('on')); } catch (e) {}
      var show = !!(g && H.g === g && ((g.on && !g.over) || resOn));
      if (!show) { el.style.display = 'none'; return; }
      var avg = H.dur > 0 ? H.frames / H.dur : 0;
      var minF = H.fpsMin || 0;
      if (H.winDur > 0.2) { var wf = H.winN / H.winDur; if (!minF || wf < minF) minF = wf; }
      if (!minF && avg) minF = avg;
      var qm = (typeof QUALITY !== 'undefined' && QUALITY) ? QUALITY.mode : 'auto';
      var qt = (typeof QUALITY !== 'undefined' && QUALITY && QUALITY.param) ? QUALITY.param.name : 'high';
      var up50 = MSLOG.hudP50(H.upH, H.upN), rn50 = MSLOG.hudP50(H.rnH, H.rnN);
      var l1 = 'Q:' + qm + '/' + qt + ' fps:' + Math.round(avg) + '/' + Math.round(minF) +
        ' lf25:' + H.lf25 + ' lf50:' + H.lf50 + ' lf70:' + H.lf70 + ' run70:' + H.maxRun70;
      var rsv = (typeof RS === 'number' && isFinite(RS)) ? RS : 1;
      var l2 = 'up:' + up50.toFixed(1) + ' rn:' + rn50.toFixed(1) + ' err:' + (g.simErr | 0) + '/' + (g.renErr | 0) + ' rs:' + rsv.toFixed(2);
      el.textContent = l1 + '\n' + l2;
      el.style.display = 'block';
      var cv = document.getElementById('cv');
      if (cv) {
        var vw = (typeof VW !== 'undefined' && VW) ? VW : (cv.width || 1);
        var vh = (typeof VH !== 'undefined' && VH) ? VH : (cv.height || 1);
        var sx = (cv.clientWidth || cv.width || vw) / vw;
        var sy = (cv.clientHeight || cv.height || vh) / vh;
        var MG = (typeof miniBox === 'function') ? miniBox() : { mx: 3, my: 3, MS: 110, MW: 152 };
        el.style.left = ((MG.mx + MG.MW + 8) * sx).toFixed(1) + 'px';
        el.style.top = ((MG.my + 21) * sy).toFixed(1) + 'px';
        el.style.fontSize = '11px';
        el.style.transformOrigin = '0 0';
        el.style.transform = 'scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
      }
    } catch (e) {}
  };
  MSLOG.autoSave = function (force) {
    try {
      if (!MSLOG.dirty && !force) return;
      var now = Date.now();
      if (!force && now - MSLOG.lastSave < 2500) return;
      MSLOG.persist();
    } catch (e) {}
  };
  MSLOG.persist = function () {
    try {
      if (!MSLOG.onlineEnabled()) return;
      if (typeof localStorage === 'undefined') return;
      MSLOG.lastSave = Date.now();
      var pack = { v: MSLOG.v, sid: MSLOG.sid, build: (typeof BUILD !== 'undefined' ? BUILD : 0),
        savedAt: new Date(MSLOG.lastSave).toISOString(), fault: MSLOG.fault, ev: MSLOG.ev.slice(-1500) };
      localStorage.setItem(MSLOG.KEY, JSON.stringify(pack));
      MSLOG.dirty = 0;
    } catch (e) {}
  };
  MSLOG.pack = function (tag) {
    var now = Date.now(), cat = {}, i;
    for (i = 0; i < MSLOG.ev.length; i++) { var k = MSLOG.ev[i].k; cat[k] = (cat[k] || 0) + 1; }
    var env = { ua: '', lang: '', screen: '', view: '' };
    try { if (typeof navigator !== 'undefined') { env.ua = String(navigator.userAgent || '').slice(0, 200); env.lang = navigator.language || ''; } } catch (e) {}
    try { if (typeof window !== 'undefined' && typeof screen !== 'undefined') { env.screen = screen.width + 'x' + screen.height + '@' + (window.devicePixelRatio || 1); env.view = window.innerWidth + 'x' + window.innerHeight; } } catch (e) {}
    var url = ''; try { url = location.host + location.pathname; } catch (e) {}
    return { app: '梦三国·夺桃像素版', build: (typeof BUILD !== 'undefined' ? BUILD : 0), tag: tag || '对局',
      exportedAt: new Date(now).toISOString(), sessionId: MSLOG.sid, sessionStart: new Date(MSLOG.t0).toISOString(),
      url: url, env: env,
      summary: { durationSec: Math.round((now - MSLOG.t0) / 1000), events: MSLOG.ev.length, faults: MSLOG.fault, byCat: cat },
      state: MSLOG.state(), events: MSLOG.ev, prevSession: MSLOG.prev };
  };
  MSLOG.download = function (tag) {
    var fname = '', size = 0, ok = 0;
    try {
      var now = Date.now();
      fname = '梦三国日志_' + MSLOG.stamp(now) + '_' + String(tag || '对局').replace(/[\\/:*?"<>|\s]+/g, '') + (MSLOG.fault ? '_含故障' : '') + '.json';
      var json = JSON.stringify(MSLOG.pack(tag), null, 1);
      size = json.length;
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fname; a.style.display = 'none';
      (document.body || document.documentElement).appendChild(a); a.click();
      setTimeout(function () { try { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 2000);
      ok = 1;
    } catch (e) {}
    if (ok) { MSLOG.log('act', '导出日志', { file: fname, bytes: size, events: MSLOG.ev.length, faults: MSLOG.fault }); MSLOG.autoSave(true); }
    else MSLOG.log('err', '导出日志失败', {});
    return ok ? fname : '';
  };
  MSLOG.dump = function () { try { return JSON.stringify(MSLOG.pack('dump')); } catch (e) { return ''; } };
  MSLOG.clear = function () { MSLOG.ev = []; MSLOG.fault = 0; MSLOG.prev = null; MSLOG.dirty = 1; try { if (typeof localStorage !== 'undefined') localStorage.removeItem(MSLOG.KEY); } catch (e) {} };
  MSLOG.boot = function () {
    try { MSLOG.sid = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } catch (e) {}
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(MSLOG.KEY);
        if (raw) {
          var p = JSON.parse(raw);
          if (p && Array.isArray(p.ev) && p.ev.length) MSLOG.prev = { sid: p.sid, build: p.build, savedAt: p.savedAt, fault: p.fault | 0, events: p.ev.slice(-300) };
        }
        /* 不在这里删旧记录：本次会话第一次 persist() 时自然覆盖它；万一用户秒刷新，旧记录还在能被下次 boot 再读成 prev */
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('error', function (ev) { try { MSLOG.log('err', 'window.error', MSLOG.errInfo(ev && (ev.error || ev.message))); } catch (x) {} });
        window.addEventListener('unhandledrejection', function (ev) { try { MSLOG.log('err', 'unhandledrejection', MSLOG.errInfo(ev && ev.reason)); } catch (x) {} });
        window.addEventListener('pagehide', function () { try { MSLOG.persist(); } catch (x) {} });
        window.addEventListener('offline', function () { try { MSLOG.log('net', '系统网络断开 offline'); } catch (x) {} });
        window.addEventListener('online', function () { try { MSLOG.log('net', '系统网络恢复 online'); } catch (x) {} });
      }
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', function () {
          try { MSLOG.log('sys', document.visibilityState === 'hidden' ? '切到后台/锁屏' : '回到前台'); MSLOG.autoSave(true); } catch (x) {}
        });
      }
    } catch (e) {}
    var st = {};
    try {
      st.build = (typeof BUILD !== 'undefined') ? BUILD : 0;
      st.screen = screen.width + 'x' + screen.height + '@' + (window.devicePixelRatio || 1);
      st.lang = navigator.language || '';
      st.touch = (typeof IS_TOUCH !== 'undefined') ? !!IS_TOUCH : false;
      st.offline = (navigator.onLine === false) ? 1 : 0;
      st.href = String(location.href || '').replace(/[?#].*$/, '').slice(0, 120);
    } catch (e) {}
    MSLOG.log('sys', '页面启动', st);
    if (MSLOG.prev && MSLOG.prev.fault) {
      try {
        setTimeout(function () {
          try { if (typeof toast === 'function') toast('上次对局有 ' + MSLOG.prev.fault + ' 条故障记录（已留在上次会话日志里）', 2600); } catch (e) {}
        }, 2500);
      } catch (e) {}
    }
  };
})();
/* v256：仅联机对局发送日志。联机时每 10s 记采样、每 30s 发整份文件；
   单机/测试模式 mslogMatchBegin 直接返回空档案，不会建立 dzlog_ 日志连接。 */
var LOG_TOPIC = 'daztao/v3/log';
var LOG_WS = { client: null, conn: false, connecting: false };
/* 单机/未连中转时的独立日志连接：只用来 publish 日志，不收任何房间消息，不参与联机层 */
function mslogEnsureConn() {
  try {
    if (typeof window === 'undefined' || !window.mqtt) return;
    if (typeof NET !== 'undefined' && NET && NET.conn && NET.client) return;
    if (LOG_WS.client) return;                 /* 已建过：mqtt.js 自己会按 reconnectPeriod 重连 */
    if (!LOG_WS.connecting) LOG_WS.connecting = true;
    var b = NET_BROKERS[0];
    var url = (typeof b === 'string') ? b : b.url;
    var cf = { clientId: 'dzlog_' + ((typeof NET !== 'undefined' && NET && NET.pid) || 'x') + '_' + Math.random().toString(36).slice(2, 5), clean: true, reconnectPeriod: 3000, connectTimeout: 9000, keepalive: 30 };
    if (b && b.user) { cf.username = b.user; cf.password = b.pass || ''; }
    var c;
    try { c = mqtt.connect(url, cf); } catch (e) { LOG_WS.connecting = false; return; }
    LOG_WS.client = c;
    c.on('connect', function () {
      LOG_WS.connecting = false; LOG_WS.conn = true;
      try { MSLOG.log('net', '日志通道已连接中转（单机日志发送用）', { bk: (b && b.name) || String(url).slice(0, 60) }); } catch (e) {}
      try { mslogFlushPending(); } catch (e) {}
    });
    c.on('close', function () { LOG_WS.conn = false; });
    c.on('error', function () { LOG_WS.connecting = false; });
  } catch (e) { LOG_WS.connecting = false; }
}
function mslogPublishRaw(topic, payload) {
  try {
    if (typeof NET !== 'undefined' && NET && NET.conn && NET.client) { NET.client.publish(topic, payload, { qos: 0 }); return true; }
    if (LOG_WS.conn && LOG_WS.client) { LOG_WS.client.publish(topic, payload, { qos: 0 }); return true; }
  } catch (e) {}
  return false;
}
/* 当前延迟：直连看 RTC.rtt，中转看 NET.rtt（ms）；都没测出来给 0 */
function mslogPickRtt() {
  try {
    if (typeof RTC !== 'undefined' && RTC && RTC.rtt) return { rtt: RTC.rtt | 0, dir: 1 };
    if (typeof NET !== 'undefined' && NET && NET.rtt) return { rtt: NET.rtt | 0, dir: 0 };
  } catch (e) {}
  return { rtt: 0, dir: 0 };
}
/* 一条精简运行采样（updates 数组里的一项）—— 后期对比双方延迟/卡顿/怪物存活就看这个时间序列 */
function mslogMatchSample() {
  try {
    var mm = MSLOG.mm, g = (typeof G !== 'undefined') ? G : null, net = g && g.net, now = Date.now();
    var q = net ? (net.role === 'host' ? (net.qSeq | 0) : (net.q | 0)) : 0;
    var r = mslogPickRtt();
    var o = { el: mm ? Math.round((now - mm.startMs) / 100) / 10 : 0, t: g ? Math.round((g.t || 0) * 10) / 10 : 0, fps: g ? Math.round(g.fps || 0) : 0,
      q: q, dq: 0, rtt: r.rtt, dir: r.dir, cr: g ? (g.creeps || []).length : 0, live: 0,
      pj: g ? (g.projs || []).length : 0, fx: g ? (g.fx || []).length : 0,
      se: g ? (g.simErr | 0) : 0, re: g ? (g.renErr | 0) : 0, fe: g ? (g._fe | 0) : 0 };
    if (mm) { o.dq = q - (mm._lq == null ? q : mm._lq); mm._lq = q; }
    try { var cs = (g && g.creeps) || []; for (var i = 0; i < cs.length; i++) if (!cs[i].dead) o.live++; } catch (e) {}
    if (net) { o.role = net.role; if (net.role === 'guest') o.age = net.snapAt ? (now - net.snapAt) : -1; }
    var me = (g && g.heroes || [])[0];
    if (me) o.me = [me.alive ? 1 : 0, Math.round(me.hp || 0), Math.round(me.x || 0), Math.round(me.y || 0), Math.round(me.peaches || 0), me.kills | 0];
    try { if (typeof performance !== 'undefined' && performance && performance.memory) o.mem = Math.round(performance.memory.usedJSHeapSize / 1048576); } catch (e) {}
    return o;
  } catch (e) { return { el: 0 }; }
}
/* 开局时建本局的日志档案（开始/重置一份新的 mm） */
function mslogMatchBegin(netOpt, meDef, mySeat) {
  /* v256：只有联机对局生成日志档案；单机/测试不连独立日志通道、不写日志文件。 */
  if (!netOpt) { MSLOG.mm = null; return null; }
  var now = Date.now();
  var mode = '联机';
  var role = netOpt.role === 'host' ? '主机' : '从机';
  var t0 = (netOpt && (netOpt.logT0 || netOpt.t0)) ? (netOpt.logT0 || netOpt.t0) : now;   /* 联机用开局锚点：主机/从机拿到的是房主广播的同一个绝对开局时刻 → 两份文件同名时间戳，按时间对齐 */
  var d = new Date(t0), p = function (n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; };
  var stamp = '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  var pid = (typeof NET !== 'undefined' && NET && NET.pid) || 'x';
  var mm = { name: '梦三国日志_' + stamp + '_' + mode + '_' + role + '_' + String(pid).slice(-4) + '.json',
    mode: mode, role: role, hero: (meDef && meDef.id) || '', seat: (mySeat == null ? -1 : mySeat), pid: pid,
    hostPid: (netOpt && netOpt.hostPid) || '', lockId: (netOpt && netOpt.lockId) || '', startMs: now, startIso: new Date(now).toISOString(), anchorMs: t0,
    evStart: 0, updates: [], maxUpd: 360, lastUpd: 0, lastSend: 0, sends: 0, _lq: null,
    ended: false, endKind: '', endReason: '', endMs: 0, pending: '', retryT: 0, failN: 0, skipped: 0 };
  /* 本局事件从「对局开始」那条起算（往前找它；找不到就取最近 3 条） */
  var i, idx = -1;
  for (i = MSLOG.ev.length - 1; i >= 0; i--) { if (MSLOG.ev[i].k === 'battle' && MSLOG.ev[i].m === '对局开始') { idx = i; break; } }
  mm.evStart = idx >= 0 ? idx : Math.max(0, MSLOG.ev.length - 3);
  MSLOG.mm = mm;
  mm.updates.push(mslogMatchSample());
  mm.lastUpd = now;
  mm.lastSend = now;        /* 开局这拍算在周期里：下次周期发送从 30 秒后起算，避免补发 start 后立刻又发一条 periodic */
  mslogMatchSend('start');
  return mm;
}
/* 打包：一份文件 = match 元信息 + summary + state + updates 时间序列 + 本局事件（不含 perf，perf 已由 updates 代替） */
function mslogMatchPack(kind) {
  var mm = MSLOG.mm, now = Date.now();
  var evs = [], i, byCat = {};
  for (i = mm.evStart; i < MSLOG.ev.length; i++) {
    var e = MSLOG.ev[i];
    if (e.k === 'perf') continue;
    evs.push(e);
  }
  if (evs.length > 600) evs = evs.slice(-600);
  for (i = 0; i < evs.length; i++) { var k = evs[i].k; byCat[k] = (byCat[k] || 0) + 1; }
  var ups = mm.updates.slice(-mm.maxUpd);
  var ended = mm.ended || kind === 'end' || kind === 'surrender' || kind === 'quit';
  return {
    app: '梦三国·夺桃像素版', build: BUILD, tag: ended ? '对局终了' : '对局实时', kind: kind,
    exportedAt: new Date(now).toISOString(), sessionId: MSLOG.sid,
    match: { fileName: mm.name, mode: mm.mode, role: mm.role, meRole: (typeof G !== 'undefined' && G && G.net) ? G.net.role : (mm.mode === '单机' ? 'solo' : ''),
      hero: mm.hero, seat: mm.seat, pid: mm.pid, hostPid: mm.hostPid, lockId: mm.lockId || '', anchorMs: mm.anchorMs, startIso: mm.startIso,
      sentAt: new Date(now).toISOString(), elapsedMs: now - mm.startMs, sends: (mm.sends | 0) + 1, skipped: mm.skipped,
      ended: ended, endReason: mm.endReason || '',
      endKind: kind === 'end' ? '正常结算'
        : (kind === 'surrender' ? '投降结算'
        : (kind === 'quit' ? '中途结束（返回主页/退出）' : (mm.endKind || ''))) },
    summary: { updates: ups.length, events: evs.length, faults: MSLOG.fault, byCat: byCat },
    state: MSLOG.state(),
    updates: ups, events: evs
  };
}
/* 发一次整份文件（同名覆盖）。发不出去（未连接）就挂 pending，连接好了/定时重试补发。返回是否已发出 */
function mslogMatchSend(kind) {
  try {
    if (MSLOG.autoTx === false) return false;
    var mm = MSLOG.mm; if (!mm) return false;
    var pack = mslogMatchPack(kind), js = JSON.stringify(pack);
    /* 包体上限 160KB：先折半裁事件，再折半裁时间序列 */
    var guard = 0;
    while (js.length > 160000 && guard < 8) {
      guard++;
      if (pack.events.length > 100) pack.events = pack.events.slice(-Math.max(60, Math.floor(pack.events.length / 2)));
      else if (pack.updates.length > 60) pack.updates = pack.updates.slice(-Math.max(30, Math.floor(pack.updates.length / 2)));
      else break;
      pack.summary.events = pack.events.length; pack.summary.updates = pack.updates.length; pack.summary.trimmed = 1;
      js = JSON.stringify(pack);
    }
    var msg = JSON.stringify({ t: 'log', name: mm.name, build: BUILD, pid: mm.pid, kind: kind, data: pack });
    if (mm.failN > 80) { mm.pending = ''; return false; }   /* 长时间连不上就停补发（约 2.5 分钟内每 2.5 秒试一次） */
    if (!mslogPublishRaw(LOG_TOPIC, msg)) {
      /* 非浏览器环境（回归脚本的 Node mock，没有 window.mqtt / 没连中转）不挂 pending、不排重试定时器，
         免得定时器链把 Node 事件循环挂住导致脚本退不出去 */
      if (typeof window === 'undefined' || !window.mqtt) return false;
      mm.pending = kind; mm.failN = (mm.failN | 0) + 1;
      try { mslogEnsureConn(); } catch (e) {}
      if (!mm.retryT) {
        mm.retryT = setTimeout(function () {
          mm.retryT = 0;
          try { if (MSLOG.mm === mm && mm.pending) mslogMatchSend(mm.pending); } catch (e) {}
        }, 2500);
        try { if (mm.retryT && mm.retryT.unref) mm.retryT.unref(); } catch (e) {}
      }
      return false;
    }
    mm.pending = ''; mm.failN = 0;
    mm.sends = (mm.sends | 0) + 1;
    MSLOG.log('act', '对局日志已发送（' + kind + '）', { file: mm.name, bytes: js.length, updates: pack.updates.length, events: pack.events.length });
    MSLOG.autoSave(true);
    return true;
  } catch (e) { return false; }
}
function mslogFlushPending() {
  try { var mm = MSLOG.mm; if (mm && mm.pending) { mm.failN = 0; mslogMatchSend(mm.pending); } } catch (e) {}
}
/* 帧循环里每 6 帧调一次（≈100ms 一次，内部自己节流，几乎零开销） */
function mslogMatchTick() {
  try {
    var mm = MSLOG.mm; if (!mm || mm.ended) return;
    if (!(typeof G !== 'undefined' && G && G.on && !G.over) || G.paused) return;
    var now = Date.now();
    if (now - mm.lastUpd >= 10000) {
      mm.lastUpd = now;
      mm.updates.push(mslogMatchSample());
      if (mm.updates.length > mm.maxUpd) mm.updates.splice(0, mm.updates.length - mm.maxUpd);
    }
    if (now - mm.lastSend >= 30000) {
      mm.lastSend = now;
      /* 挑延迟低的时机发：联机下中转往返 > 350ms 就跳过本拍，等下一拍（每 ~0.1s 检查一次）延迟降下来再发 */
      var r = mslogPickRtt();
      if (mm.mode === '联机' && r.rtt > 350) { mm.skipped = (mm.skipped | 0) + 1; return; }
      mslogMatchSend('periodic');
    }
  } catch (e) {}
}
/* 一局结束（end=正常结算 / quit=没打完点返回主页·退出）：补最后一条采样 + 发终稿。每局只会走一次 */
function mslogMatchEnd(kind, reason) {
  try {
    var mm = MSLOG.mm; if (!mm || mm.ended) return;
    mm.ended = true; mm.endKind = kind || 'end'; mm.endReason = reason || ''; mm.endMs = Date.now();
    try { mm.updates.push(mslogMatchSample()); if (mm.updates.length > mm.maxUpd) mm.updates.splice(0, mm.updates.length - mm.maxUpd); } catch (e) {}
    mm.failN = 0;
    mslogMatchSend(mm.endKind);
    var endTxt = mm.endKind === 'quit' ? '中途退出' : (mm.endKind === 'surrender' ? '投降结算' : '正常结算');
    try { MSLOG.log('act', '对局日志终稿（' + endTxt + '）', { file: mm.name, sends: mm.sends, reason: mm.endReason || '' }); MSLOG.autoSave(true); } catch (e) {}
  } catch (e) {}
}
try { MSLOG.boot(); } catch (e) {}
/* v364：?perf=1 屏显摘要初始化（仅 perfOn 时创建 DOM；未开 perf 不创建、不显示） */
try { if (MSLOG.perfOn()) MSLOG.hudInit(); } catch (e) {}
/* ============ v367：真机性能诊断（只读采样 + 一键复制） ============ */
/* 空载时用 rAF 间隔估计屏幕/WebView 实际刷新节奏：120Hz≈8.3ms、90Hz≈11.1ms、60Hz≈16.7ms。
   只在页面可见且非对局时测，避免把掉帧当成刷新率。 */
MSLOG.refresh = { hz: 0, med: 0, n: 0, at: 0 };
try {
  if (typeof window !== 'undefined' && typeof requestAnimationFrame === 'function') {
    window.setTimeout(function () {
      try {
        if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') return;
        if (typeof G !== 'undefined' && G && G.on) return;
        var ds = [], last = 0;
        function step(ts) {
          if (last > 0) ds.push(ts - last);
          last = ts;
          if (ds.length < 24) { requestAnimationFrame(step); return; }
          ds.sort(function (a, b) { return a - b; });
          var med = ds[ds.length >> 1] || 0;
          MSLOG.refresh.med = Math.round(med * 100) / 100;
          MSLOG.refresh.n = ds.length;
          MSLOG.refresh.hz = med > 0 ? Math.round(1000 / med) : 0;
          MSLOG.refresh.at = Date.now();
        }
        requestAnimationFrame(step);
      } catch (e) {}
    }, 2200);
  }
} catch (e) {}

MSLOG.diagText = function () {
  var L = [], i, now = new Date();
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function f1(x) { x = +x || 0; return Math.round(x * 10) / 10; }
  L.push('=== 夺桃性能诊断 build=' + (typeof BUILD !== 'undefined' ? BUILD : '?') + ' ' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ' ===');
  try { L.push('设备: ' + String(navigator.userAgent || '').slice(0, 180)); } catch (e) {}
  try { L.push('屏幕: ' + screen.width + 'x' + screen.height + ' DPR=' + (window.devicePixelRatio || 1) + ' 视口=' + innerWidth + 'x' + innerHeight); } catch (e) {}
  var rf = MSLOG.refresh || {};
  L.push('空载rAF: ' + (rf.hz || '?') + 'Hz (中位 ' + (rf.med || '?') + 'ms, n=' + (rf.n || 0) + ')');
  try {
    var cv = document.getElementById('cv');
    L.push('画布: ' + (cv ? cv.width + 'x' + cv.height : '?') + '（逻辑 ' +
      (typeof VW !== 'undefined' ? VW : '?') + 'x' + (typeof VH !== 'undefined' ? VH : '?') +
      ' RS=' + (typeof RS !== 'undefined' ? f1(RS) : '?') + '） CSS=' +
      (cv ? Math.round(cv.clientWidth) + 'x' + Math.round(cv.clientHeight) : '?') +
      ' 缩放=' + (typeof ZOOM !== 'undefined' ? f1(ZOOM) : '?'));
  } catch (e) {}
  try {
    if (typeof QUALITY !== 'undefined' && QUALITY) {
      L.push('画质: mode=' + QUALITY.mode + ' tier=' + (QUALITY.param ? QUALITY.param.name : '?') + '(' + QUALITY.tier + ')' +
        ' switches=' + (QUALITY.switches | 0) + ' fpsAvg=' + f1(QUALITY.fpsAvg));
    }
  } catch (e) {}
  try {
    var H = MSLOG.hud;
    if (H && H.frames > 0) {
      var avg = H.dur > 0 ? H.frames / H.dur : 0;
      var minF = H.fpsMin || avg;
      if (H.winDur > 0.2) { var wf = H.winN / H.winDur; if (!minF || wf < minF) minF = wf; }
      L.push('本局累计: fps均=' + f1(avg) + ' 最低=' + f1(minF) + ' 帧数=' + H.frames + ' lf25/50/70=' + H.lf25 + '/' + H.lf50 + '/' + H.lf70 +
        ' run70=' + H.maxRun70 + ' up50=' + f1(MSLOG.hudP50(H.upH, H.upN)) + ' rn50=' + f1(MSLOG.hudP50(H.rnH, H.rnN)));
    } else L.push('本局累计: 暂无（先在诊断开启状态下打一局）');
  } catch (e) {}
  try {
    if (typeof G !== 'undefined' && G) L.push('错误计数: sim=' + (G.simErr | 0) + ' ren=' + (G.renErr | 0) + ' 高刷节流跳过=' + (G._gateSkip | 0) + (G.net ? (' 联机=' + (G.net.role || '?')) : ' 单机'));
  } catch (e) {}
  try {
    if (MSLOG._lastSec) {
      var sc = MSLOG._lastSec;
      L.push('渲染分段ms/帧: 底图边饰=' + sc[0] + ' 瞄准提示=' + sc[1] + ' 装饰传送=' + sc[2] + ' 据点=' + sc[3] + ' 符文=' + sc[4] + ' 野怪桃=' + sc[5] + ' 英雄=' + sc[6] + ' 弹道技能=' + sc[7] + ' 特效=' + sc[8] + ' 界面=' + sc[9] + ' 环境=' + (sc.length > 23 ? sc[23] : 0) + ' 特效新=' + (sc.length > 24 ? sc[24] : 0));
      L.push('英雄细分ms/帧: 哮天犬阵亡=' + sc[10] + ' 光环刀意=' + sc[11] + ' 本体=' + sc[12] + ' 状态特效=' + sc[13] + ' 血条=' + sc[14] + ' 名字符=' + sc[15] + ' 法宝待机=' + sc[16]);
      L.push('特效细分ms/帧: 尘土爆炸=' + sc[17] + ' 火花挥砍=' + sc[18] + ' 三昧真火=' + sc[19] + ' 宽光束=' + sc[20] + ' 飘字=' + sc[21] + ' 其余=' + sc[22]);
    }
  } catch (e7) {}
  var samples = [];
  try {
    for (i = MSLOG.ev.length - 1; i >= 0 && samples.length < 18; i--) {
      var e = MSLOG.ev[i];
      if (e && e.k === 'perf' && e.d) samples.unshift(e);
    }
  } catch (e) {}
  L.push('4秒采样(最近' + samples.length + '条): t秒 fps | 长帧25-34-50 帧数 | up p50-p95 | rn p50-p95 | js p50-p95 | gap p50-p95 | 长帧JS/系统 | mg | fx 野怪 内存 | 质量/切换');
  for (i = 0; i < samples.length; i++) {
    var s0 = samples[i], d = s0.d || {};
    var lf = d.lf || [0, 0, 0], up = d.up || [0, 0], rn = d.rn || [0, 0], js = d.js || [0, 0], gp = d.gap || [0, 0];
    L.push(' t=' + s0.el + 's fps=' + (d.fps == null ? '?' : d.fps) + ' | ' + lf.join('-') + ' n=' + (d.fr == null ? '?' : d.fr) +
      ' | ' + f1(up[0]) + '-' + f1(up[1]) + ' | ' + f1(rn[0]) + '-' + f1(rn[1]) +
      ' | ' + f1(js[0]) + '-' + f1(js[1]) + ' | ' + f1(gp[0]) + '-' + f1(gp[1]) +
      ' | ' + (d.lfj == null ? '?' : d.lfj) + '/' + (d.lfs == null ? '?' : d.lfs) +
      ' | mg=' + (d.mg == null ? '?' : d.mg) + ' | fx=' + (d.fx == null ? '?' : d.fx) + ' 怪=' + (d.creeps == null ? '?' : d.creeps) +
      ' 存=' + (d.mem == null ? '?' : d.mem) + 'MB | ' + (d.q || '') + '/' + (d.qsw == null ? '?' : d.qsw));
  }
  if (!samples.length) L.push(' （无：开启诊断后进入一局战斗才会采样）');
  return L.join('\n');
};

MSLOG.diagShow = function (txt, copied) {
  try {
    var old = document.getElementById('dtDiagModal');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var m = document.createElement('div');
    m.id = 'dtDiagModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(8,6,12,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;';
    var tip = document.createElement('div');
    tip.style.cssText = 'color:#ffe9a8;font:bold 14px/1.5 sans-serif;margin-bottom:8px;text-align:center;';
    tip.textContent = copied ? '已尝试复制到剪贴板；若粘贴为空，请长按下面文本框全选复制，或截图发回' : '请长按下面文本框全选复制（或截图发回）';
    var ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.value = txt;
    ta.style.cssText = 'width:92%;height:68%;background:#15121c;color:#d9f7e2;border:1px solid #5c4a78;border-radius:6px;padding:10px;font:12px/1.45 monospace;box-sizing:border-box;white-space:pre;';
    ta.addEventListener('click', function () { try { ta.focus(); ta.select(); } catch (e) {} });
    var bar = document.createElement('div'); bar.style.cssText = 'margin-top:10px;display:flex;gap:12px;';
    var b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'setCodeBtn'; b1.textContent = '全选';
    b1.onclick = function () { try { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); } catch (e) {} };
    var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'setCodeBtn'; b2.textContent = '关闭';
    b2.onclick = function () { try { m.parentNode.removeChild(m); } catch (e) {} };
    bar.appendChild(b1); bar.appendChild(b2);
    m.appendChild(tip); m.appendChild(ta); m.appendChild(bar);
    (document.body || document.documentElement).appendChild(m);
  } catch (e) {}
};
MSLOG.diagCopy = function () {
  var txt = '';
  try { txt = MSLOG.diagText(); } catch (e) { txt = '诊断生成失败: ' + (e && e.message); }
  var ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { try { if (typeof toast === 'function') toast('诊断数据已复制', 1200); } catch (e) {} }, function () {});
      ok = true;
    }
  } catch (e) {}
  if (!ok) {
    try {
      var t = document.createElement('textarea');
      t.value = txt; t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(t); t.focus(); t.select();
      ok = document.execCommand('copy');
      document.body.removeChild(t);
    } catch (e) {}
  }
  MSLOG.diagShow(txt, ok);
  try { MSLOG.log('act', '复制性能诊断', { bytes: txt.length, copied: ok ? 1 : 0 }); } catch (e) {}
  return ok;
};

/* v362：单机 perf 模式下的导出入口（手机端 console 里执行 __PERF_DUMP() 复制整段 JSON） */
try {
  if (typeof window !== 'undefined') {
    window.__PERF_LOG = window.__PERF_LOG || [];
    window.__PERF_DUMP = function () {
      try { return JSON.stringify(window.__PERF_LOG || []); } catch (e) { return '[]'; }
    };
  }
} catch (e) {}

