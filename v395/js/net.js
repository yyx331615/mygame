/* ============================================================
 * 夺桃像素版 · 功能模块：联网层：MQTT 配置与连接
 * 文件：js/net.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 5502–5948 行）
 * 说明：MQTT over WSS 配置与连接、协议版本闸门、旧 WebRTC 信令/兼容通道辅助
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 联网层（MQTT over WSS · 唯一常驻房 · 架构仿飞天象棋 v1513） ============ */
var NET = {
  pid: 'dz' + Math.random().toString(36).slice(2, 9),
  uid: '', beatN: 0, lockDone: {},
  name: '', hero: '',
  conn: false, connecting: false, client: null, bi: 0, retry: 0, note: '',
  peers: {}, seat: -1, seatAt: 0, ready: false, rolePref: 'auto', bots: [], rtt: 0,
  lastBeat: 0, beatTimer: 0, pingN: 0, pingAt: 0,
  helloAt: 0, cdAt: 0, battle: null, seq: 0, away: false,
  bk: '', topic: ''            // 当前落在哪个中转节点 / 该节点的 topic（连上后写）
};
/* v221：protocol 大改（自包含快照）后公共 topic 升到 v3 —— 旧版页面（v219 及更早）留在 v2 上，
   彻底隔离：混版本同房时旧主机发旧格式快照，新从机读不懂 → 野怪原地卡死、状态错乱，最终掉线卡死 */
var NET_TOPIC = 'daztao/v3/main';
/* 中转节点（国内自建 Serverless，实测本机往返 ~45ms，旧公共节点是 900ms 量级）：
   1) EMQX Cloud Serverless·杭州（阿里云）：每月 100 万连接分钟 + 1GB 免费额度，够两人天天打
   2) 巴法云（国内，往返 ~38ms）：ClientID 必须就是账号私钥本身，一个私钥只能一条连接，
      所以两人对局不能共用同一账号（会互相踢下线）—— 只有各自注册巴法云、把 cid 换成自己私钥才能用，
      默认注释掉，留作单人调试/应急
   注意：所有人必须落在同一个节点上才能互相看见，所以这里按顺序尝试、连上即锁定，不要随意加同一房间的不同节点 */
var NET_BROKERS = [
  { name: '杭州', url: 'wss://c74fcecc.ala.cn-hangzhou.emqxsl.cn:8084/mqtt',
    user: 'daztao', pass: 'Daztao#2026game', topic: NET_TOPIC },
  /* { name: '巴法云', url: 'wss://mqtt.bemfa.com:9504/wss', cid: '自己的32位私钥', topic: 'mengsanguo2026' }, */
  'wss://broker.emqx.io:8084/mqtt'
];
var NET_SRCS = ['./mqtt.min.js',
  'https://cdn.bootcdn.net/ajax/libs/mqtt/5.10.1/mqtt.min.js',
  'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js',
  'https://cdn.staticfile.org/mqtt/5.10.1/mqtt.min.js',
  'https://fastly.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js'];
var netSrcAt = 0;

function netAlive(p) { return !!p && Date.now() - (p.at || 0) < 16000; }
/* 协议版本闸门：新旧版本快照格式互不兼容，不同版本的客户端不能同桌（旧版页刷新到新版就一致了）。
   p.v 是对方 hello/心跳里带的 BUILD；缺 v 字段的远古/测试端按通用来放行（真正隔离旧版靠 v3 topic + 这里的 v 判定） */
function netVerOk(p) { return !!p && (!p.v || (p.v | 0) === BUILD); }
function netOldPeers() {
  var out = [], k;
  for (k in NET.peers) { var p = NET.peers[k]; if (netAlive(p) && !p.away && p.v && (p.v | 0) !== BUILD) out.push(p); }
  return out;
}
function netNote() {
  var el = document.getElementById('roomNet');
  if (!el) return;
  if (NET.conn) {
    var n = 1, k;
    for (k in NET.peers) { if (netAlive(NET.peers[k])) n++; }
    var lag = NET.rtt ? (NET.rtt + 'ms中转' + (NET.bk ? '·' + NET.bk : '')) : '测延迟';
    var olds = netOldPeers();
    el.textContent = '在线 ' + n + ' 人 · ' + lag + (ROOM && ROOM.lock ? ' · 对局锁定' : '') + (netIsOwner() ? ' · 房主' : '')
      + (olds.length ? (' · ⚠ 有旧版本客户端(v' + ((olds[0].v | 0) || '?') + ')，请对方刷新页面到 v' + BUILD) : '');
    el.classList.add('on');
  } else {
    el.textContent = NET.note || '连接中…';
    el.classList.remove('on');
  }
  try { if (typeof MSLOG !== 'undefined') MSLOG.autoSave(); } catch (e) {}
}
function netLoadMqtt(cb) {
  if (window.mqtt) return cb();
  if (typeof document === 'undefined' || !document.head) return;   // 非浏览器环境（回归脚本）
  if (netSrcAt >= NET_SRCS.length) { NET.note = '联网组件加载失败，检查网络后重试'; netNote(); return; }
  var sc = document.createElement('script');
  sc.src = NET_SRCS[netSrcAt++];
  sc.onload = function () { window.mqtt ? cb() : netLoadMqtt(cb); };
  sc.onerror = function () { try { sc.remove(); } catch (e) {} netLoadMqtt(cb); };
  document.head.appendChild(sc);
}
/* ============ WebRTC 星型 P2P（主机 <-> 每个从机；MQTT 只做信令与兜底） ============ */
var RTC = {
  pc: {}, dc: {}, vdc: {}, st: {}, stAt: {}, sid: {}, seq: 0, pendIn: {}, pendOut: {},
  /* 只用国内 STUN：国外节点在国内容易超时，拖慢甚至拖死候选收集 */
  ice: [
    { urls: 'stun:stun.miwifi.com:3478' },
    { urls: 'stun:stun.qq.com:3478' },
    { urls: 'stun:stun.chat.bilibili.com:3478' }
  ],
  openN: 0, lastTry: 0, triedHost: '', rtt: 0, pingAt: 0, pingN: 0,
  stat: {}, man: {}
};
function rtcOk() { return false; }
/* v289：玩家之间的 WebRTC 数据直连已删除，房间/对战消息统一走服务器中转。 */
function rtcOpenDc() { return null; }
function rtcAnyOpen() { for (var k in RTC.dc) { if (rtcOpenDc(k)) return true; } return false; }
function rtcCount() { var n = 0; for (var k in RTC.dc) { if (rtcOpenDc(k)) n++; } RTC.openN = n; }
function rtcDiagLine(txt) {
  if (typeof ROOM !== 'undefined' && ROOM) roomLog('diag', txt);
  else if (typeof toast === 'function') toast(txt);
}
function rtcStatReset(pid) {
  RTC.stat[pid] = { lh: 0, ls: 0, lr: 0, rh: 0, rs: 0, rr: 0, gath: 0, ans: 0, offer: 0, sid: 0 };
}
function rtcCandType(c) {
  if (!c) return '';
  var t = c.type;
  if (!t && c.candidate) { var m = / typ ([a-z0-9]+)/i.exec(String(c.candidate)); if (m) t = m[1]; }
  return String(t || '').toLowerCase();
}
function rtcCountCand(pid, c, local) {
  var s = RTC.stat[pid]; if (!s || !c) return;
  var t = rtcCandType(c), k = local ? 'l' : 'r';
  if (t === 'srflx') s[k + 's']++;
  else if (t === 'relay') s[k + 'r']++;
  else s[k + 'h']++;
}
/* 把失败情况翻译成人话：点了右上角「直连」后如果没连上，信息栏就显示这里给出的原因 */
function rtcFailReason(pid, stage) {
  var s = RTC.stat[pid] || {};
  var lh = s.lh || 0, ls = s.ls || 0, lr = s.lr || 0, rh = s.rh || 0, rs = s.rs || 0, rr = s.rr || 0;
  var ln = lh + ls + lr, rn = rh + rs + rr;
  if (stage === 'unsupported') return '当前浏览器或内置浏览器不支持 WebRTC 点对点直连';
  if (stage === 'sdp') return '直连协商失败（浏览器 WebRTC 不兼容或应答数据无效）';
  if (stage === 'host-no-offer') return '对方没有响应直连申请（对方可能版本过旧，或直连信令被网络拦截）';
  if (stage === 'no-answer') {
    if (!ln) return '对方没有响应，本机也没有收集到任何直连地址（浏览器或网络可能禁用了 UDP）';
    if (!ls && !lr) return '对方没有响应直连请求，本机也只收集到局域网地址（双方可能不在同一 Wi-Fi）';
    return '对方没有响应直连请求（对方可能已离线、版本过旧，或直连信令被网络拦截）';
  }
  if (!ln) return '本机没有收集到任何直连地址（当前浏览器或网络禁用了 UDP/WebRTC）';
  if (!rn) return '没有收到对方发来的直连地址（对方网络或浏览器可能禁用了 UDP/WebRTC）';
  if (!ls && !lr && !rs && !rr) return '双方都只拿到局域网地址，公网 STUN 没有返回结果（不在同一 Wi-Fi 时无法直连）';
  if (!ls && !lr) return '本机只拿到局域网地址，公网 STUN 没有返回结果（本机可能处于对称 NAT 或移动网络）';
  if (!rs && !rr) return '对方只拿到局域网地址，公网 STUN 没有返回结果（对方可能处于对称 NAT 或移动网络）';
  if (!ls && !rs && (lr || rr)) return '只拿到中继地址但仍未连通（UDP 可能被防火墙拦截）';
  return '双方已拿到公网地址但无法互通（通常是一方或双方为对称 NAT / 运营商级 NAT，或 UDP 被拦截）';
}
function rtcClearMan(pid) {
  var m = RTC.man[pid];
  if (m && m.timer) { try { clearTimeout(m.timer); } catch (e) {} }
  delete RTC.man[pid];
  return m;
}
function rtcSendErr(pid, reason, sid) {
  if (!NET.conn || !pid || pid === NET.pid) return;
  netPub({ t: 'rtc', to: pid, k: 'err', id: sid || 0, r: String(reason || '未知原因').slice(0, 120) });
}
/* 清理某条 P2P 连接（重连/失败时调用）：先摘掉回调再 close，旧连接的 close 事件不会覆盖新状态 */
function rtcCleanup(pid) {
  var pc = RTC.pc[pid];
  if (pc) {
    try { pc.onicecandidate = null; pc.onconnectionstatechange = null; pc.oniceconnectionstatechange = null; pc.ondatachannel = null; } catch (e) {}
    try { pc.close(); } catch (e) {}
    delete RTC.pc[pid];
  }
  var d = RTC.dc[pid];
  if (d) {
    try { d.onopen = null; d.onmessage = null; d.onclose = null; d.onerror = null; } catch (e) {}
    try { d.close(); } catch (e) {}
    delete RTC.dc[pid];
  }
  var v = RTC.vdc[pid];
  if (v) {
    try { v.onmessage = null; v.onclose = null; v.onerror = null; } catch (e) {}
    try { v.close(); } catch (e) {}
    delete RTC.vdc[pid];
  }
  try { if (typeof vLivePeerGone === 'function') vLivePeerGone(pid); } catch (e) {}
  RTC.pendIn[pid] = []; RTC.pendOut[pid] = [];
  rtcCount();
}
function rtcFail(pid, pc, stage) {
  if (pc && RTC.pc[pid] && RTC.pc[pid] !== pc) return;
  var man = RTC.man[pid];
  var reason = '';
  if (man) {
    var stg = stage || ((man.role === 'host' && !(RTC.stat[pid] && RTC.stat[pid].offer)) ? 'host-no-offer' : 'ice');
    reason = rtcFailReason(pid, stg);
  }
  var sid = (RTC.stat[pid] && RTC.stat[pid].sid) || (man && man.sid) || RTC.sid[pid] || 0;
  rtcClearMan(pid);
  RTC.st[pid] = 'failed';
  RTC.rtt = 0;
  rtcCleanup(pid);
  if (man) {
    rtcDiagLine('直连失败：' + reason);
    rtcSendErr(pid, reason, sid);
  }
}
/* 远端候选先于 answer/offer 到达时不能直接 addIceCandidate（会报错丢弃），先排队、设完远端描述再补加 */
function rtcFlushIn(pid, pc) {
  if (!pc || RTC.pc[pid] !== pc) return;
  var q = RTC.pendIn[pid];
  if (!q || !q.length) return;
  RTC.pendIn[pid] = [];
  for (var i = 0; i < q.length; i++) {
    try { pc.addIceCandidate(q[i]).catch(function () {}); } catch (e) {}
  }
}
function rtcBindGame(pid, ch) {
  RTC.dc[pid] = ch;
  ch.onopen = function () {
    if (RTC.dc[pid] !== ch) return;
    RTC.st[pid] = 'open'; RTC.stAt[pid] = Date.now(); rtcCount(); netNote();
    RTC.lastErrTxt = '';
    if (RTC.man[pid]) { rtcClearMan(pid); rtcDiagLine('直连成功（P2P），延迟改走直连通道'); }
    if (ROOM) roomLog('sys', '已建立直连通道（P2P），对局延迟大幅下降');
    rtcPing();
  };
  ch.onmessage = function (e) { rtcOnData(pid, e.data); };
  ch.onclose = function () {
    if (RTC.dc[pid] !== ch) return;
    delete RTC.dc[pid];
    RTC.st[pid] = 'closed'; RTC.rtt = 0; RTC.lastTry = 0;
    rtcCount(); netNote();
  };
  ch.onerror = function () {};
}
function rtcBindVoice(pid, ch) {
  RTC.vdc[pid] = ch;
  ch.onmessage = function (e) {
    var d = e.data;
    /* v239 实时语音流：走独立分支，不进 netOnMsg，也不落 MQTT 中转（免得公共 broker 被音频灌爆） */
    if (typeof d === 'string' && d.indexOf('"lv"') >= 0) {
      var lm = null; try { lm = JSON.parse(d); } catch (x) {}
      if (lm && lm.t === 'lv') { vLiveWire(pid, lm, d); return; }
    }
    rtcOnData(pid, d);
  };
  ch.onclose = function () {
    if (RTC.vdc[pid] === ch) {
      delete RTC.vdc[pid];
      if (typeof vLivePeerGone === 'function') vLivePeerGone(pid);
    }
  };
  ch.onerror = function () {};
}
function rtcOnData(pid, txt) {
  var m; try { m = JSON.parse(txt); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  m.pid = pid; m._p2p = 1;
  netOnMsg('p2p', txt, m);
}
function rtcPing() {
  RTC.pingN = (RTC.pingN + 1) & 0xffff; RTC.pingAt = Date.now();
  for (var k in RTC.dc) {
    var c = rtcOpenDc(k);
    if (c) { try { c.send(JSON.stringify({ t: 'pp', n: RTC.pingN, pid: NET.pid })); } catch (e) {} }
  }
}
function rtcGuestOpen(hostPid, force) {
  if (!rtcOk() || !hostPid || hostPid === NET.pid) return null;
  var st = RTC.st[hostPid];
  if (!force && (st === 'open' || st === 'connecting')) return null;
  var sid = ++RTC.seq;
  rtcCleanup(hostPid);
  RTC.sid[hostPid] = sid;
  rtcStatReset(hostPid); RTC.stat[hostPid].sid = sid;
  RTC.st[hostPid] = 'connecting'; RTC.stAt[hostPid] = Date.now();
  var pc;
  try { pc = new RTCPeerConnection({ iceServers: RTC.ice, iceCandidatePoolSize: 2 }); }
  catch (e) {
    RTC.st[hostPid] = 'failed';
    if (force) rtcDiagLine('直连失败：' + rtcFailReason(hostPid, 'unsupported'));
    return null;
  }
  RTC.pc[hostPid] = pc;
  var sentOffer = false;
  function pubCand(c) { netPub({ t: 'rtc', to: hostPid, k: 'cand', id: sid, c: c }); }
  pc.onicecandidate = function (e) {
    var s = RTC.stat[hostPid];
    if (!e || !e.candidate) { if (s) s.gath = 1; return; }
    rtcCountCand(hostPid, e.candidate, true);
    if (sentOffer) pubCand(e.candidate);
    else (RTC.pendOut[hostPid] = RTC.pendOut[hostPid] || []).push(e.candidate);
  };
  pc.onconnectionstatechange = function () {
    if (RTC.pc[hostPid] !== pc) return;
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') rtcFail(hostPid, pc, 'ice');
  };
  pc.oniceconnectionstatechange = function () {
    if (RTC.pc[hostPid] !== pc) return;
    if (pc.iceConnectionState === 'failed') rtcFail(hostPid, pc, 'ice');
  };
  try {
    rtcBindGame(hostPid, pc.createDataChannel('g', { ordered: false, maxRetransmits: 0 }));
    rtcBindVoice(hostPid, pc.createDataChannel('v', { ordered: true }));
  } catch (e) {}
  pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () {
    if (RTC.pc[hostPid] !== pc) return;
    sentOffer = true;
    netPub({ t: 'rtc', to: hostPid, k: 'offer', id: sid, s: pc.localDescription.sdp });
    /* 候选必须排在 offer 之后发：以前先发 cand，主机还没建好 pc / 还没远端描述，直接丢弃，直连永远建不起来 */
    var q = RTC.pendOut[hostPid] || []; RTC.pendOut[hostPid] = [];
    for (var i = 0; i < q.length; i++) pubCand(q[i]);
  }).catch(function () { if (RTC.pc[hostPid] === pc) rtcFail(hostPid, pc, 'sdp'); });
  return pc;
}
function rtcHostAnswer(m) {
  var pid = m.pid, sid = m.id || 1;
  if (!rtcOk() || !pid) return;
  rtcCleanup(pid);
  RTC.sid[pid] = sid;
  rtcStatReset(pid); RTC.stat[pid].sid = sid; RTC.stat[pid].offer = 1;
  RTC.st[pid] = 'connecting'; RTC.stAt[pid] = Date.now();
  var pc;
  try { pc = RTC.pc[pid] = new RTCPeerConnection({ iceServers: RTC.ice }); }
  catch (e) {
    RTC.st[pid] = 'failed';
    var ur = rtcFailReason(pid, 'unsupported');
    if (RTC.man[pid]) rtcFail(pid, null, 'unsupported'); else rtcSendErr(pid, ur, sid);
    return;
  }
  var sentAns = false;
  function pubCand(c) { netPub({ t: 'rtc', to: pid, k: 'cand', id: sid, c: c }); }
  pc.onicecandidate = function (e) {
    var s = RTC.stat[pid];
    if (!e || !e.candidate) { if (s) s.gath = 1; return; }
    rtcCountCand(pid, e.candidate, true);
    if (sentAns) pubCand(e.candidate);
    else (RTC.pendOut[pid] = RTC.pendOut[pid] || []).push(e.candidate);
  };
  pc.ondatachannel = function (ev) {
    if (RTC.pc[pid] !== pc) return;
    var ch = ev.channel;
    if (ch.label === 'v') rtcBindVoice(pid, ch); else rtcBindGame(pid, ch);
  };
  pc.onconnectionstatechange = function () {
    if (RTC.pc[pid] !== pc) return;
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') rtcFail(pid, pc, 'ice');
  };
  pc.oniceconnectionstatechange = function () {
    if (RTC.pc[pid] !== pc) return;
    if (pc.iceConnectionState === 'failed') rtcFail(pid, pc, 'ice');
  };
  pc.setRemoteDescription({ type: 'offer', sdp: m.s }).then(function () {
    if (RTC.pc[pid] !== pc) return;
    rtcFlushIn(pid, pc);          // 从机候选如果比 offer 晚到但比 answer 早到，在这里补加
    return pc.createAnswer();
  }).then(function (a) { return pc.setLocalDescription(a); }).then(function () {
    if (RTC.pc[pid] !== pc) return;
    sentAns = true;
    netPub({ t: 'rtc', to: pid, k: 'answer', id: sid, s: pc.localDescription.sdp });
    /* 同样：主机的 ICE 候选必须排在 answer 后面，否则从机收到 cand 时还没有远端描述，addIceCandidate 报错被吞掉 */
    var q = RTC.pendOut[pid] || []; RTC.pendOut[pid] = [];
    for (var i = 0; i < q.length; i++) pubCand(q[i]);
  }).catch(function () {
    if (RTC.pc[pid] !== pc) return;
    var hadMan = !!RTC.man[pid];
    rtcFail(pid, pc, 'sdp');
    if (!hadMan) rtcSendErr(pid, rtcFailReason(pid, 'sdp'), sid);
  });
}
function rtcManualGuest(hostPid) {
  if (!rtcOk()) { rtcDiagLine('直连失败：' + rtcFailReason(hostPid, 'unsupported')); return; }
  if (!hostPid || hostPid === NET.pid) { rtcDiagLine('直连失败：找不到房主，无法申请直连'); return; }
  if (rtcOpenDc(hostPid)) { rtcDiagLine('当前已是直连状态，无需重新申请'); return; }
  rtcClearMan(hostPid);
  RTC.lastErrTxt = '';
  rtcDiagLine('正在申请直连…');
  RTC.lastTry = Date.now(); RTC.triedHost = hostPid;
  var pc = rtcGuestOpen(hostPid, true);
  if (!pc || RTC.pc[hostPid] !== pc) return;   // 构造失败已在 rtcGuestOpen 里提示
  var sid = RTC.sid[hostPid];
  RTC.man[hostPid] = { role: 'guest', sid: sid, at: Date.now(), timer: 0 };
  RTC.man[hostPid].timer = setTimeout(function () { rtcManualTimeout(hostPid, sid); }, 9000);
}
function rtcManualHostStart() {
  var pids = [], k, p;
  for (k in NET.peers) {
    p = NET.peers[k];
    if (!netAlive(p) || k === NET.pid) continue;
    if (typeof p.seat !== 'number' || p.seat < 0) continue;
    pids.push(k);
  }
  if (!pids.length) { rtcDiagLine('直连失败：房间里没有其他玩家'); return; }
  var todo = [];
  for (k = 0; k < pids.length; k++) if (!rtcOpenDc(pids[k])) todo.push(pids[k]);
  if (!todo.length) { rtcDiagLine('当前已是直连状态，无需重新申请'); return; }
  RTC.lastErrTxt = '';
  rtcDiagLine('正在申请直连…');
  todo.forEach(function (pid) {
    rtcClearMan(pid);
    RTC.stat[pid] = null;
    RTC.man[pid] = { role: 'host', sid: 0, at: Date.now(), timer: 0 };
    RTC.man[pid].timer = setTimeout(function () { rtcManualTimeout(pid, 0); }, 10000);
    netPub({ t: 'rtc', to: pid, k: 'req' });
  });
}
function rtcManualTimeout(pid, sid) {
  var man = RTC.man[pid];
  if (!man) return;
  if (sid && man.sid && sid !== man.sid) return;
  if (rtcOpenDc(pid)) { rtcClearMan(pid); rtcDiagLine('直连成功（P2P），延迟改走直连通道'); return; }
  var s = RTC.stat[pid] || {};
  var stage = 'ice';
  if (man.role === 'host' && !s.offer) stage = 'host-no-offer';
  else if (man.role === 'guest' && !s.ans) stage = 'no-answer';
  rtcFail(pid, RTC.pc[pid], stage);
}
function rtcManualClick() {
  /* 玩家直连已删除；保留空函数避免旧入口报错。 */
}
function rtcSignal() {
  /* 忽略旧版本发来的 WebRTC 协商信令，不再建立玩家直连。 */
  return;
}
function _rtcSignalLegacy(m) {
  if (!m || (m.to && m.to !== NET.pid)) return;
  if (m.k === 'req') {
    if (rtcOpenDc(m.pid)) { netPub({ t: 'rtc', to: m.pid, k: 'ok' }); return; }
    rtcManualGuest(m.pid);
    return;
  }
  if (m.k === 'ok') {
    if (RTC.man[m.pid]) { rtcClearMan(m.pid); rtcDiagLine('直连成功（P2P），延迟改走直连通道'); }
    return;
  }
  if (m.k === 'err') {
    if (RTC.man[m.pid]) {
      rtcClearMan(m.pid);
      RTC.st[m.pid] = 'failed'; RTC.rtt = 0;
      rtcCleanup(m.pid);
      rtcDiagLine('直连失败：' + String(m.r || '未知原因').slice(0, 120));
    } else if (!rtcAnyOpen()) {
      /* 对方（主机）在协商阶段直接报错：只有本机正没有直连时提示一次，避免自动重试刷屏 */
      if (RTC.lastErrTxt !== m.r) {
        RTC.lastErrTxt = m.r;
        rtcDiagLine('直连失败：' + String(m.r || '未知原因').slice(0, 120));
      }
    }
    return;
  }
  if (m.k === 'offer') { rtcHostAnswer(m); return; }
  if (m.k === 'answer') {
    var pc = RTC.pc[m.pid];
    if (!pc || pc.signalingState !== 'have-local-offer') return;
    if (m.id != null && RTC.sid[m.pid] != null && m.id !== RTC.sid[m.pid]) return;   // 上一轮迟到的 answer 直接丢
    pc.setRemoteDescription({ type: 'answer', sdp: m.s }).then(function () {
      if (RTC.pc[m.pid] === pc) { if (RTC.stat[m.pid]) RTC.stat[m.pid].ans = 1; rtcFlushIn(m.pid, pc); }
    }).catch(function () { if (RTC.pc[m.pid] === pc) rtcFail(m.pid, pc, 'sdp'); });
    return;
  }
  if (m.k === 'cand') {
    var p2 = RTC.pc[m.pid];
    if (!p2 || !m.c) return;
    if (m.id != null && RTC.sid[m.pid] != null && m.id !== RTC.sid[m.pid]) return;   // 上一轮迟到的候选直接丢
    rtcCountCand(m.pid, m.c, false);
    if (p2.remoteDescription && p2.remoteDescription.type) {
      try { p2.addIceCandidate(m.c).catch(function () {}); } catch (e) {}
    } else {
      (RTC.pendIn[m.pid] = RTC.pendIn[m.pid] || []).push(m.c);
    }
  }
}
/* v289：不再自动建立玩家 P2P 直连，联机心跳只维护中转连接。 */
function rtcEnsure() { return; }
