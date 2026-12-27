/* ============================================================
 * 夺桃像素版 · 功能模块：TRTC 实时语音
 * 文件：js/voice-trtc.js
 * 最后修改：v349（BUILD 349 / 1.9.159，2026-12-22）
 * 本版本改动：v349 首屏加载优化并优先起播音乐：脚本defer并行加载、战斗素材按需加载与空闲预热、MQTT/TRTC按需加载、首页BGM启动即播
 * 说明：语音房锚点、远端音频容器、签名请求与复用、自动播放恢复、断线重连
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ v240 腾讯云 TRTC 实时语音（服务端签发 UserSig，SecretKey 不进前端） ============ */
var TRTC_CFG = {
  sdkAppId: 1600180088,
  signUrl: 'https://1569359193-hlqwu71hfb.ap-guangzhou.tencentscf.com/',
  appToken: '4bb38b623c85f6d1f81be45b5be364133ff6494883ab44dd'
};
var LIVE = {
  on: false, busy: false, wantStop: false, want: false, op: 0,
  client: null, local: null, roomId: 0, userId: '', key: '',
  sig: '', sigExp: 0, sigFor: '', remotes: {}, nodes: {}, streams: {}, domUser: {},
  timer: null, joinAt: 0, retry: 0, retryTimer: null, error: ''
};
function trtcHash32(s) {
  var h = 2166136261 >>> 0;
  s = String(s || '');
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
/* v292 语音房锚点：同局/同房的两个人必须算出同一个语音房号，否则各进各的房、互相听不到。
   旧版按「房主 pid」算房号，主机一迁移、或者两端选主结果不一致、或者一方还在房间一方已进对局，
   两边算出的房号就不同——这就是「有时能通、有时完全没声」的根因。
   现在改成：① 对局内用主机开局广播的 lockId（所有参战者拿到的同一个值，主机迁移也不变）；
           ② 房间等待期用中转 topic（能互相看见的玩家必然在同一个 topic 上）；
           ③ 都拿不到才回落到房主 pid。 */
function trtcVoiceKey() {
  try {
    var lock = '';
    if (typeof G !== 'undefined' && G && G.net && G.net.lockId) lock = String(G.net.lockId);
    if (!lock && typeof ROOM !== 'undefined' && ROOM && ROOM.lock && ROOM.lock.id) lock = String(ROOM.lock.id);
    if (lock) return 'lock:' + lock;
    if (typeof NET !== 'undefined' && NET && NET.conn && NET.topic) return 'lobby:' + String(NET.topic);
    var hp = '';
    if (typeof G !== 'undefined' && G && G.net && G.net.hostPid) hp = String(G.net.hostPid);
    if (!hp && typeof ROOM !== 'undefined' && ROOM && ROOM.lock && ROOM.lock.host) hp = String(ROOM.lock.host);
    if (!hp && typeof NET !== 'undefined' && NET.battle && NET.battle.hostPid) hp = String(NET.battle.hostPid);
    if (!hp && typeof netHostPid === 'function') hp = String(netHostPid() || '');
    if (!hp && typeof netOwnerPid === 'function') hp = String(netOwnerPid() || '');
    if (hp) return 'room:' + hp;
  } catch (e) {}
  return 'solo:' + ((typeof NET !== 'undefined' && NET.pid) || 'guest');
}
function trtcRoomId() {
  var key = trtcVoiceKey();
  LIVE.key = key;
  LIVE.roomId = (trtcHash32(key) % 2147483647) + 1;
  return LIVE.roomId;
}
function trtcUserId() {
  var u = String((typeof NET !== 'undefined' && NET.pid) || ('g' + Date.now())).replace(/[^A-Za-z0-9_-]/g, '_');
  if (!u) u = 'guest';
  if (u.length > 32) u = u.slice(0, 24) + trtcHash32(u).toString(16).slice(-8);
  LIVE.userId = u;
  return u;
}
/* 远端音频容器：不能放在屏幕外或 display:none，部分手机浏览器对离屏/隐藏的 audio 不出声 */
function trtcAudioBox() {
  var box = document.getElementById('trtcAudioBox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'trtcAudioBox';
    box.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;overflow:hidden;pointer-events:none;z-index:1;';
    document.body.appendChild(box);
  }
  return box;
}
function vLiveReceiving() {
  if (!LIVE || !LIVE.remotes) return false;
  var now = Date.now();
  for (var k in LIVE.remotes) if (now - LIVE.remotes[k] < 1200) return true;
  return false;
}
/* 签名：带超时和重试；同一个 userId 的签名在有效期内直接复用，不再每次开语音都去请求签名服务 */
function trtcFetchSig(force) {
  var nowSec = Math.floor(Date.now() / 1000);
  if (!force && LIVE.sig && LIVE.sigFor === LIVE.userId && LIVE.sigExp - nowSec > 300) {
    return Promise.resolve({ sdkAppId: TRTC_CFG.sdkAppId, userId: LIVE.userId, userSig: LIVE.sig, expireAt: LIVE.sigExp });
  }
  var tries = 0;
  function attempt() {
    tries++;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 9000);
    var opt = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appToken: TRTC_CFG.appToken, userId: LIVE.userId })
    };
    if (ctl) opt.signal = ctl.signal;
    return fetch(TRTC_CFG.signUrl, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j || !j.userSig) throw new Error((j && j.message) || ('签名服务返回 ' + r.status));
        LIVE.sig = j.userSig;
        LIVE.sigFor = LIVE.userId;
        LIVE.sigExp = j.expireAt || (nowSec + 7200);
        if (j.sdkAppId) TRTC_CFG.sdkAppId = j.sdkAppId;
        return j;
      });
    }).then(function (j) {
      clearTimeout(to);
      return j;
    }, function (err) {
      clearTimeout(to);
      if (tries < 3) {
        return new Promise(function (res) { setTimeout(res, 800 * tries); }).then(attempt);
      }
      throw err;
    });
  }
  return attempt();
}
function trtcRemoveRemote(uid) {
  if (!uid) return;
  delete LIVE.remotes[uid];
  delete LIVE.streams[uid];
  var id = LIVE.nodes[uid];
  if (id) {
    var el = document.getElementById(id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    delete LIVE.nodes[uid];
    delete LIVE.domUser[id];
  }
  if (typeof vBtnState === 'function') vBtnState();
}
/* 远端音频兜底恢复：被自动播放策略拦住的音频，在下一次触摸/点击时全部恢复播放 */
function vLiveResumeAudio() {
  try {
    var cv = chatOnNow() ? chatVolF() : 0;
    for (var k in LIVE.streams) { try { LIVE.streams[k].resume(); if (LIVE.streams[k].setAudioVolume) LIVE.streams[k].setAudioVolume(Math.round(cv * 100)); } catch (e) {} }
    var box = document.getElementById('trtcAudioBox');
    if (!box) return;
    var as = box.querySelectorAll('audio');
    for (var i = 0; i < as.length; i++) {
      var a = as[i];
      try { a.muted = (cv <= 0); a.volume = cv; } catch (e) {}
      if (a.paused) { try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    }
  } catch (e) {}
}
function vLiveSubscribe(remote, n) {
  n = n || 0;
  if (!LIVE.client || !remote) return;
  try {
    LIVE.client.subscribe(remote, { audio: true, video: false }).catch(function () {
      if (n < 5) setTimeout(function () { vLiveSubscribe(remote, n + 1); }, 800);
    });
  } catch (e) {}
}
function vLiveJoin(client, roomId, ms) {
  return new Promise(function (res, rej) {
    var done = false;
    var t = setTimeout(function () { if (!done) { done = true; rej(new Error('timeout')); } }, ms);
    try {
      client.join({ roomId: roomId }).then(function () { if (!done) { done = true; clearTimeout(t); res(); } },
        function (e) { if (!done) { done = true; clearTimeout(t); rej(e); } });
    } catch (e) { if (!done) { done = true; clearTimeout(t); rej(e); } }
  });
}
var _trtcLoadP = null;
/* 实时语音 SDK 改为按需加载：只有第一次开启语音时才拉 trtc.js，不进首屏加载 */
function vLoadTrtc() {
  if (typeof TRTC !== 'undefined' && TRTC && TRTC.createClient) return Promise.resolve(true);
  if (_trtcLoadP) return _trtcLoadP;
  _trtcLoadP = new Promise(function (resolve) {
    try {
      if (typeof document === 'undefined' || !document.head) { resolve(false); return; }
      var sc = document.createElement('script');
      sc.src = './trtc.js';
      sc.async = true;
      sc.onload = function () { resolve(typeof TRTC !== 'undefined' && TRTC && TRTC.createClient); };
      sc.onerror = function () { try { sc.remove(); } catch (e) {} _trtcLoadP = null; resolve(false); };
      document.head.appendChild(sc);
    } catch (e) { _trtcLoadP = null; resolve(false); }
  });
  return _trtcLoadP;
}
function vLiveStart(opts) {
  opts = opts || {};
  if (LIVE.on || LIVE.busy) return;
  if (typeof TRTC === 'undefined' || !TRTC || !TRTC.createClient) {
    if (LIVE.trtcLoading) return;
    LIVE.trtcLoading = true;
    try { toast('语音组件加载中…'); } catch (e) {}
    vLoadTrtc().then(function (ok) {
      LIVE.trtcLoading = false;
      if (!ok) { try { toast('语音组件加载失败，请检查网络后重试'); } catch (e) {} return; }
      vLiveStart(opts);
    });
    return;
  }
  if (typeof NET === 'undefined' || !NET.pid) { toast('账号还没准备好，稍后再试'); return; }
  if (!NET.conn) { toast('还没连上服务器，稍后再试'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('这台设备不支持实时语音'); return; }

  LIVE.busy = true;
  LIVE.wantStop = false;
  LIVE.want = true;
  LIVE.error = '';
  var op = ++LIVE.op;
  var uid = trtcUserId();
  var roomId = trtcRoomId();
  var client = null;
  var local = null;

  function stale() { return LIVE.wantStop || op !== LIVE.op; }

  trtcFetchSig(false).then(function (auth) {
    if (stale()) return null;
    client = TRTC.createClient({
      mode: 'rtc',
      sdkAppId: auth.sdkAppId || TRTC_CFG.sdkAppId,
      userId: uid,
      userSig: auth.userSig
    });
    LIVE.client = client;

    client.on('error', function (err) {
      if (stale()) return;
      LIVE.error = (err && (err.message || err.code)) || 'TRTC_ERROR';
      try { MSLOG.log('voice', '实时语音异常，自动重连', { code: (err && err.code) || '', msg: String(LIVE.error).slice(0, 80), room: roomId }); } catch (e) {}
      /* v292：网络抖动/闪断不再直接断线，自动重连（用户想通话的意图保留） */
      vLiveRestart('error', false);
    });
    client.on('client-banned', function () { LIVE.want = false; vLiveStop(true); toast('语音房间已被关闭'); });
    client.on('stream-added', function (e) {
      var remote = e && e.stream;
      if (!remote || remote.getUserId() === uid) return;
      var ru = remote.getUserId();
      LIVE.remotes[ru] = Date.now();
      vLiveSubscribe(remote, 0);
    });
    client.on('stream-subscribed', function (e) {
      var stream = e && e.stream;
      if (!stream) return;
      var su = stream.getUserId();
      LIVE.remotes[su] = Date.now();
      LIVE.streams[su] = stream;
      try { if (stream.setAudioVolume) stream.setAudioVolume(Math.round((chatOnNow() ? chatVolF() : 0) * 100)); } catch (x) {}
      var box = trtcAudioBox();
      var domId = 'trtc-audio-' + trtcHash32(su + ':' + stream.getId());
      var old = document.getElementById(domId);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var holder = document.createElement('div');
      holder.id = domId;
      box.appendChild(holder);
      LIVE.nodes[su] = domId;
      LIVE.domUser[domId] = su;
      try { stream.play(domId, { audio: true }); } catch (playErr) {}
      try {
        stream.on('error', function () {
          /* 不只 0x4043（自动播放被拦），任何播放错误都重试恢复 */
          setTimeout(function () { try { stream.resume(); } catch (x) {} vLiveResumeAudio(); }, 300);
        });
      } catch (x) {}
      setTimeout(vLiveResumeAudio, 400);
      if (typeof vBtnState === 'function') vBtnState();
    });
    client.on('stream-removed', function (e) {
      trtcRemoveRemote(e && e.stream && e.stream.getUserId());
    });
    client.on('peer-leave', function (e) {
      trtcRemoveRemote(e && e.userId);
    });
    client.on('audio-volume', function (e) {
      var list = e && e.result;
      if (!list || !list.length) return;
      var now = Date.now();
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].userId !== uid && (+list[i].volume || 0) > 2) LIVE.remotes[list[i].userId] = now;
      }
    });
    try { client.enableAudioVolumeEvaluation(300); } catch (volErr) {}

    return vLiveJoin(client, roomId, 12000).then(function () {
      if (stale()) {
        var jc = client;
        client = null;
        try { jc.leave().then(function () { try { jc.destroy(); } catch (x) {} }).catch(function () {}); } catch (x) {}
        return null;
      }
      local = TRTC.createStream({ userId: uid, audio: true, video: false });
      LIVE.local = local;
      local.on('error', function () { if (!stale()) vLiveRestart('mic', false); });
      return local.initialize().then(function () {
        if (stale()) return null;
        return client.publish(local);
      }).then(function () {
        if (stale()) return null;
        LIVE.busy = false;
        LIVE.on = true;
        LIVE.joinAt = Date.now();
        if (LIVE.timer) clearInterval(LIVE.timer);
        LIVE.timer = setInterval(function () {
          if (!LIVE.on) return;
          var now = Date.now();
          for (var k in LIVE.remotes) if (now - LIVE.remotes[k] > 1200) delete LIVE.remotes[k];
          if (now - LIVE.joinAt > 6000) LIVE.retry = 0;
          /* 语音房锚点变了（刚开局/换局）就自动换房，别让两个人停在不同的语音房 */
          if (trtcVoiceKey() !== LIVE.key) { vLiveRestart('rekey', true); return; }
          /* 音频元素在播就说明对方在出声，状态灯按这个亮 */
          try {
            var box = document.getElementById('trtcAudioBox');
            var as = box ? box.querySelectorAll('audio') : [];
            for (var i = 0; i < as.length; i++) {
              if (!as[i].paused && as[i].currentTime > 0) {
                var pid = as[i].parentNode && LIVE.domUser[as[i].parentNode.id];
                if (pid) LIVE.remotes[pid] = now;
              }
            }
          } catch (e) {}
          vLiveResumeAudio();
          if (typeof vBtnState === 'function') vBtnState();
        }, 500);
        if (typeof vBtnState === 'function') vBtnState();
        try { MSLOG.log('voice', '实时语音已开启', { room: roomId, key: LIVE.key, uid: uid, auto: !!opts.auto }); } catch (e) {}
        if (!opts.auto) toast('实时语音已开启');
      });
    });
  }).catch(function (err) {
    if (op !== LIVE.op) return;
    var msg = err && err.message ? String(err.message) : '';
    var fatal = /permission|denied|NotAllowed|NotFound|麦克风/i.test(msg);
    if (fatal) msg = '没拿到麦克风权限';
    else if (/timeout|network|网络/i.test(msg)) msg = '语音网络连接失败';
    else msg = '实时语音启动失败';
    try { MSLOG.log('voice', '实时语音启动失败', { msg: msg, raw: msg.slice(0, 80), room: roomId }); } catch (e) {}
    if (fatal) { LIVE.want = false; vLiveStop(true); toast(msg); return; }
    /* 签名/进房/推流失败都自动重试几次，全失败才提示 */
    vLiveRestart('start', false);
  });
}
/* 断线/换房自动重连：保留用户「想通话」的意图，退避重试；重试用尽才提示 */
function vLiveRestart(reason, noCount) {
  if (!LIVE.want) return;
  if (!noCount) {
    if (LIVE.retry >= 5) {
      LIVE.want = false;
      vLiveStop(true);
      toast('实时语音连接中断，请再点一次电话键');
      return;
    }
    LIVE.retry++;
  }
  vLiveStop(true, true);
  var wait = noCount ? 400 : Math.min(6000, 1000 * LIVE.retry);
  if (LIVE.retryTimer) clearTimeout(LIVE.retryTimer);
  LIVE.retryTimer = setTimeout(function () {
    LIVE.retryTimer = null;
    if (LIVE.want && !LIVE.on && !LIVE.busy) vLiveStart({ auto: true });
  }, wait);
}
function vLiveStop(silent, keepWant) {
  var wasActive = !!(LIVE.on || LIVE.busy || LIVE.client || LIVE.local);
  LIVE.wantStop = true;
  if (!keepWant) { LIVE.want = false; LIVE.retry = 0; }
  if (LIVE.retryTimer) { clearTimeout(LIVE.retryTimer); LIVE.retryTimer = null; }
  LIVE.op++;
  LIVE.on = false;
  LIVE.busy = false;
  if (LIVE.timer) { clearInterval(LIVE.timer); LIVE.timer = null; }
  var client = LIVE.client;
  var local = LIVE.local;
  LIVE.client = null;
  LIVE.local = null;
  LIVE.remotes = {};
  LIVE.nodes = {};
  LIVE.streams = {};
  LIVE.domUser = {};
  var box = document.getElementById('trtcAudioBox');
  if (box) box.innerHTML = '';
  if (client) {
    var done = function () {
      try { client.destroy(); } catch (e) {}
    };
    try {
      var p = (local && client.unpublish) ? client.unpublish(local).catch(function () {}) : Promise.resolve();
      p.then(function () {
        if (local) { try { local.close(); } catch (e) {} }
        try { return client.leave(); } catch (e) { return Promise.resolve(); }
      }).then(done, done);
    } catch (e) {
      if (local) { try { local.close(); } catch (x) {} }
      done();
    }
  } else if (local) {
    try { local.close(); } catch (e) {}
  }
  if (typeof vBtnState === 'function') vBtnState();
  if (wasActive && !silent) toast('实时语音已关闭');
}
function vLiveToggle() {
  if (LIVE.on || LIVE.busy || LIVE.want) vLiveStop();
  else vLiveStart();
}
function vLivePeerGone(pid) {
  if (typeof LIVE === 'undefined' || !LIVE) return;
  trtcRemoveRemote(pid);
}
/* 旧 WebRTC 语音通道保留消息分支，但 v240 不再通过它传输音频 */
function vLiveWire() {}
/* 任何一次触摸/点击都尝试恢复被自动播放策略拦住的远端音频 */
(function () {
  var evs = ['pointerdown', 'touchend', 'click', 'keydown'];
  for (var i = 0; i < evs.length; i++) {
    try {
      window.addEventListener(evs[i], function () {
        if (typeof LIVE !== 'undefined' && LIVE && LIVE.on) vLiveResumeAudio();
      }, { passive: true, capture: true });
    } catch (e) {}
  }
})();

(function () {
  var ids = ['roomCall', 'battleCall'];
  for (var i = 0; i < ids.length; i++) {
    (function (id) {
      var el = document.getElementById(id);
      if (!el || !el.addEventListener) return;
      el.addEventListener('click', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        if (e && e.stopPropagation) e.stopPropagation();
        vLiveToggle();
      });
    })(ids[i]);
  }
  try { window.addEventListener('pagehide', function () { try { vLiveStop(true); } catch (e) {} }); } catch (e) {}
})();

(function () {
  var nm = document.getElementById('netMode');
  if (nm) nm.onclick = function () { SFX.skill(); enterRoom(); };
  var bk = document.getElementById('roomBack');
  if (bk) bk.onclick = function () { roomExit(); };
  var rb = document.getElementById('roomReady');
  if (rb) rb.onclick = function () { SFX.skill(); netReady(); };
  var sd = document.getElementById('roomSend');
  if (sd) sd.onclick = function () { roomSend(); };
  var ip = document.getElementById('roomInput');
  if (ip) ip.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); roomSend(); } });
})();

