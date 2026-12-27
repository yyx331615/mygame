/* ============================================================
 * 夺桃像素版 · 功能模块：房间按住说话语音消息
 * 文件：js/voice-msg.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 7315–7616 行）
 * 说明：按住说话、录音权限、切片发送、同房间自动播放
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 语音：按住说话（松手发送，同房间自动播放）· 照搬飞天象棋 ============ */
var REC_MAX = 10, REC_CH = 6000;
var VOICE = { rec: null, chunks: [], stream: null, ctx: null, recing: false, want: false,
  inbox: {}, lastAt: 0, tick: null, left: 0, sending: false, q: [], playing: false,
  cancel: false, dropping: false, startY: 0, muted: false,
  pid: null, tid: null, x0: 0 };   /* pid/tid/x0：只认按下麦克风的那根手指（战斗中另一根手指在搓摇杆，不能串） */
function vCtx() {
  if (!VOICE.ctx) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try { VOICE.ctx = new AC(); } catch (e) { VOICE.ctx = null; } }
  }
  if (VOICE.ctx && VOICE.ctx.state === 'suspended') { try { VOICE.ctx.resume(); } catch (e) {} }
  return VOICE.ctx;
}
function vMuteOn() {
  if (VOICE.muted) return;
  VOICE.muted = true;
  try { bgmSetVol(0); } catch (e) {}
}
function vMuteOff() {
  if (!VOICE.muted) return;
  VOICE.muted = false;
  try { bgmSetVol(1); } catch (e) {}
}
function vBtnState() {
  /* 房间里的 #roomMic 和战斗里左下角的 #battleMic 一起亮状态（录音红 / 收到对方语音蓝）
     v239：#roomCall / #battleCall 是实时语音电话键（绿色通话中 / 收到实时语音变蓝） */
  var recv = !!(VOICE.inbox && Object.keys(VOICE.inbox).length) || (typeof vLiveReceiving === 'function' && vLiveReceiving());
  var ids = ['roomMic', 'battleMic', 'roomCall', 'battleCall'];
  for (var i = 0; i < ids.length; i++) {
    var b = document.getElementById(ids[i]);
    if (!b) continue;
    if (ids[i] === 'roomCall' || ids[i] === 'battleCall') {
      var callOn = !!(typeof LIVE !== 'undefined' && LIVE && LIVE.on);
      b.classList.toggle('live', callOn);
      b.classList.toggle('off', !callOn);
      b.classList.toggle('peer', callOn && recv);
      b.title = callOn ? '关闭实时语音' : '开启实时语音';
    } else {
      b.classList.toggle('rec', VOICE.recing);
      b.classList.toggle('peer', recv);
    }
  }
}
/* 战斗里只有联机对局才显示语音键（单机/木桩没有对象可发） */
function battleMicSync() {
  var bm = document.getElementById('battleMic');
  var bc = document.getElementById('battleCall');
  var on = !!(typeof G !== 'undefined' && G && G.on && G.net);
  if (bm && on !== bm.classList.contains('show')) bm.classList.toggle('show', on);
  if (bc && on !== bc.classList.contains('show')) bc.classList.toggle('show', on);
}
function vPickMime() {
  if (!window.MediaRecorder) return '';
  var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (var i = 0; i < list.length; i++) { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; }
  return '';
}
function vHud(show, left, cancel) {
  var el = document.getElementById('recHud');
  if (!el) return;
  el.classList.toggle('show', !!show);
  if (!show) { el.classList.remove('cancel'); return; }
  el.classList.toggle('cancel', !!cancel);
  var cd = document.getElementById('recCd');
  if (cd) cd.textContent = cancel ? '松开取消' : (left + 's');
  var tx = document.getElementById('recTip');
  if (tx) tx.textContent = cancel ? '' : '上滑取消 · 松手发送';
}
function vStartRec() {
  if (VOICE.recing) return;
  if (!NET.conn) { toast('还没连上服务器'); vMuteOff(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    toast('这台设备不支持录音'); vMuteOff(); return;
  }
  VOICE.cancel = false;
  vCtx();
  VOICE.want = true;
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
    .then(function (st) {
      if (!VOICE.want) { try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} vMuteOff(); vDrain(); return; }
      VOICE.stream = st;
      var mime = vPickMime(), rec, opt = { audioBitsPerSecond: 24000 };
      if (mime) opt.mimeType = mime;
      try { rec = new MediaRecorder(st, opt); } catch (e) { try { rec = new MediaRecorder(st); } catch (e2) { rec = null; } }
      if (!rec) { try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (x) {} toast('录音启动失败'); vMuteOff(); vDrain(); return; }
      VOICE.rec = rec; VOICE.chunks = []; VOICE.recing = true; vBtnState();
      rec.ondataavailable = function (e) { if (e.data && e.data.size) VOICE.chunks.push(e.data); };
      rec.onstop = function () { vSendRec(); };
      rec.start(1000);
      VOICE.left = REC_MAX;
      vHud(true, REC_MAX, false);
      if (VOICE.tick) clearInterval(VOICE.tick);
      VOICE.tick = setInterval(function () {
        VOICE.left--;
        if (VOICE.left <= 0) { vStopRec(); return; }
        vHud(true, VOICE.left, VOICE.cancel);
      }, 1000);
    })
    .catch(function () { VOICE.want = false; toast('没拿到麦克风权限'); vMuteOff(); vDrain(); });
}
function vStopRec() {
  VOICE.want = false;
  VOICE.dropping = !!VOICE.cancel;
  VOICE.cancel = false;
  VOICE.pid = null; VOICE.tid = null;
  vHud(false);
  if (VOICE.tick) { clearInterval(VOICE.tick); VOICE.tick = null; }
  if (!VOICE.recing) return;
  VOICE.recing = false; vBtnState();
  /* 从松手这一刻起就算「正在发送」：要等这一条真正发完（切片全交给服务器）才轮到播对方的语音。
     以前这里没置位，松手后 260ms 就会把排队的对方语音放出来，而自己的语音还在一片片往外发 */
  VOICE.sending = true;
  try { if (VOICE.rec && VOICE.rec.state === 'recording') VOICE.rec.stop(); else vSendRec(); } catch (e) { vSendRec(); }
  setTimeout(vDrain, 260);
}
/* 还没等到麦克风权限就松手了（快速点一下）：放弃这次录音，别等权限回来后又莫名录满 10 秒 */
function vAbortWant() {
  if (!VOICE.want || VOICE.recing) return;
  VOICE.want = false;
  VOICE.pid = null; VOICE.tid = null;
  vHud(false);
  vMuteOff();
  vDrain();
}
/* 「正在发送语音」= 按住还没松手 / 正在等麦克风权限 / 录音中 / 松手后切片还在往外发 —— 这期间一律不播对方的语音 */
function vBusy() { return !!(VOICE.recing || VOICE.want || VOICE.sending); }
function vSendRec() {
  vMuteOff();
  VOICE.sending = true;
  function finish() { VOICE.sending = false; vDrain(); }
  var parts = VOICE.chunks || [];
  var mime = (VOICE.rec && VOICE.rec.mimeType) || 'audio/webm';
  try { if (VOICE.stream) VOICE.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  VOICE.stream = null; VOICE.rec = null; VOICE.chunks = [];
  vHud(false);
  var blob = new Blob(parts, { type: mime });
  if (VOICE.dropping) { VOICE.dropping = false; toast('已取消发送'); finish(); return; }
  if (blob.size < 1200) { finish(); return; }
  if (blob.size > 260000) { toast('这条语音太长了'); finish(); return; }
  var fr = new FileReader();
  fr.onload = function () {
    var b64 = String(fr.result || ''), cut = b64.indexOf(',');
    b64 = cut >= 0 ? b64.slice(cut + 1) : '';
    if (!b64) { finish(); return; }
    if (!NET.conn) { toast('发送失败：未连接服务器'); finish(); return; }
    var id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var n = Math.ceil(b64.length / REC_CH);
    if (n > 48) { toast('这条语音太长了'); finish(); return; }
    for (var i = 0; i < n; i++) {
      (function (i) {
        setTimeout(function () { voicePub({ t: 'voice', id: id, i: i, n: n, mime: mime, d: b64.substr(i * REC_CH, REC_CH) }); }, i * 35);
      })(i);
    }
    toast('语音已发送');
    /* 等最后一包交出去（+ 一点余量）再放开播放队列 */
    setTimeout(finish, (n - 1) * 35 + 80);
  };
  fr.onerror = finish;
  fr.readAsDataURL(blob);
}
function vRecv(m) {
  if (m.pid === NET.pid) return;
  if (!m.id || typeof m.i !== 'number' || !m.n) return;
  var box = VOICE.inbox[m.id] || (VOICE.inbox[m.id] = { parts: [], n: m.n, mime: m.mime || 'audio/webm', at: Date.now() });
  box.parts[m.i] = m.d;
  var got = 0, k;
  for (k = 0; k < box.n; k++) { if (box.parts[k] != null) got++; }
  if (got >= box.n) {
    delete VOICE.inbox[m.id];
    vPlay(box.parts.join(''), box.mime);
  }
  vBtnState();
  var now = Date.now();
  for (var id in VOICE.inbox) { if (now - VOICE.inbox[id].at > 20000) delete VOICE.inbox[id]; }
}
function vPlay(b64, mime) { VOICE.q.push([b64, mime]); vDrain(); }
function vDrain() {
  /* v309：语音聊天关闭后不再播放对方语音，队列直接清空 */
  if (!chatOnNow()) { VOICE.q.length = 0; return; }
  /* 自己在发语音（按住/等待权限/录音中/切片还在往外发）时，对方的语音只在队列里等，发完再播 */
  if (vBusy() || VOICE.playing || !VOICE.q.length) return;
  var it = VOICE.q.shift();
  VOICE.playing = true;
  vPlayOne(it[0], it[1], function () { VOICE.playing = false; setTimeout(vDrain, 80); });
}
function vPlayOne(b64, mime, done) {
  if (!chatOnNow()) { if (done) done(); return; }
  var arr, i, fin = false;
  function end() { if (fin) return; fin = true; try { bgmSetVol(1); } catch (e) {} if (done) done(); }
  try {
    var bin = atob(b64);
    arr = new Uint8Array(bin.length);
    for (i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  } catch (e) { end(); return; }
  try { bgmSetVol(0.375); } catch (e) {}
  var ctx = vCtx();
  if (ctx && ctx.decodeAudioData) {
    var buf = arr.buffer.slice(0);
    ctx.decodeAudioData(buf, function (abuf) {
      try {
        var src = ctx.createBufferSource();
        src.buffer = abuf;
        var g = ctx.createGain(); g.gain.value = 2.4 * chatVolF();
        var cp = ctx.createDynamicsCompressor();
        cp.threshold.value = -8; cp.ratio.value = 5; cp.attack.value = 0.002; cp.release.value = 0.2;
        src.connect(g); g.connect(cp); cp.connect(ctx.destination);
        src.onended = end;
        src.start(0);
      } catch (e) { end(); }
    }, function () { vPlayBlob(arr, mime, end); });
    return;
  }
  vPlayBlob(arr, mime, end);
}
function vPlayBlob(arr, mime, end) {
  if (!chatOnNow()) { if (end) end(); return; }
  try {
    var url = URL.createObjectURL(new Blob([arr], { type: mime || 'audio/webm' }));
    var a = new Audio(url);
    try { a.volume = chatVolF(); } catch (e) {}
    a.onended = function () { try { URL.revokeObjectURL(url); } catch (e) {} end(); };
    var p = a.play();
    if (p && p.catch) p.catch(function () { toast('对方语音播不出来（格式不兼容）'); end(); });
  } catch (e) { end(); }
}
var V_CANCEL_DY = 52;
function vPress(e) {
  if (e && e.preventDefault) e.preventDefault();
  vCtx(); vMuteOn(); vStartRec();
}
function vMove(e) {
  if (!VOICE.recing) return;
  var y = (e && e.clientY != null) ? e.clientY : null;
  if (y == null) return;
  var cancel = (VOICE.startY - y) > V_CANCEL_DY;
  if (cancel === VOICE.cancel) return;
  VOICE.cancel = cancel;
  vHud(true, VOICE.left, cancel);
}
(function () {
  /* 房间里的 #roomMic 和战斗里左下角血量右边的 #battleMic 共用这一套：按住录音、上滑取消、松手发送 */
  function bindMic(el) {
    if (!el || !el.addEventListener) return;
    el.addEventListener('pointerdown', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      if (e && e.stopPropagation) e.stopPropagation();
      if (typeof LIVE !== 'undefined' && LIVE.on) { toast('正在实时语音通话，点击电话键可关闭'); return; }
      if (VOICE.recing || VOICE.want) return;          // 已经在录 / 在等权限：无视第二根手指
      VOICE.startY = (e && e.clientY) || 0;
      VOICE.x0 = (e && e.clientX) || 0;
      VOICE.pid = (e && e.pointerId != null) ? e.pointerId : null;
      VOICE.tid = null;
      try { if (VOICE.pid != null && el.setPointerCapture) el.setPointerCapture(VOICE.pid); } catch (x) {}
      vPress(e);
    });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  bindMic(document.getElementById('roomMic'));
  bindMic(document.getElementById('battleMic'));
  /* 只认按下麦克风的那根手指：战斗中另一根手指在搓摇杆，它抬起 / 上滑都不能把录音停掉或取消 */
  function samePtr(e) {
    if (VOICE.pid == null) return true;
    if (!e || e.pointerId == null) return true;
    return e.pointerId === VOICE.pid;
  }
  document.addEventListener('pointermove', function (e) {
    if (!(VOICE.recing || VOICE.want) || !samePtr(e)) return;
    vMove(e);
  }, true);
  document.addEventListener('pointerup', function (e) {
    if (!samePtr(e)) return;
    if (!VOICE.recing) { vAbortWant(); return; }
    if (e && e.cancelable) { try { e.preventDefault(); } catch (x) {} }
    vStopRec();
  }, true);
  document.addEventListener('pointercancel', function (e) {
    if (!samePtr(e)) return;
    if (!VOICE.recing) { vAbortWant(); return; }
    VOICE.cancel = true;
    vStopRec();
  }, true);
  /* 没有 Pointer Events 的老 WebView 走 touch 兜底：同样只认那根手指的 identifier */
  document.addEventListener('touchstart', function (ev) {
    if (!(VOICE.recing || VOICE.want) || VOICE.tid != null) return;
    var cs = ev.changedTouches || [], best = null, bd = 1e9;
    for (var k = 0; k < cs.length; k++) {
      var t = cs[k], d = Math.hypot(t.clientX - VOICE.x0, t.clientY - VOICE.startY);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) VOICE.tid = best.identifier;
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!VOICE.recing && !VOICE.want) return;
    if (e.cancelable) e.preventDefault();
    var ts = e.touches || [], t = null;
    if (VOICE.tid == null) t = ts[0];
    else { for (var k = 0; k < ts.length; k++) if (ts[k].identifier === VOICE.tid) { t = ts[k]; break; } }
    if (t) vMove({ clientY: t.clientY });
  }, { passive: false, capture: true });
})();

