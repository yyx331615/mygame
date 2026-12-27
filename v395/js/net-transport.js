/* ============================================================
 * 夺桃像素版 · 功能模块：联网层：发送通道与房主选举
 * 文件：js/net-transport.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 5949–6474 行）
 * 说明：消息发送/中转回退、P2P 遗留通道选择、broker 轮换重试、房间在线名单合成、房主/战斗主机选举
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* —— 发送：优先直连，失败回 MQTT 中转 —— */
function netSendTo(o, pid) {
  o.pid = NET.pid;
  var c = rtcOpenDc(pid);
  if (c) { try { c.send(JSON.stringify(o)); return true; } catch (e) {} }
  return false;
}
function netToHost(o) {
  var hp = (G && G.net && G.net.hostPid) || netHostPid();
  if (hp && netSendTo(o, hp)) return true;
  netPub(o);
  return false;
}
/* 施法是一次性关键指令：弱网下不可靠数据通道/QoS0 中转都可能丢包。
   从机给每条施法分配 cid 并短时补发，主机按 pid+cid 幂等去重，再回 castAck。 */
function netCastCid() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function netCastBrief(h, i) {
  try {
    if (!h) return { i: i | 0 };
    return {
      i: i | 0,
      chg: h.skChg ? (h.skChg[i] | 0) : 0,
      cd: h.cds ? Math.round((h.cds[i] || 0) * 100) / 100 : 0,
      cast: Math.round((h.castT || 0) * 100) / 100,
      dash: Math.round((h.dashT || 0) * 100) / 100,
      hunt: Math.round((h.huntT || 0) * 100) / 100,
      alive: h.alive ? 1 : 0
    };
  } catch (e) { return { i: i | 0 }; }
}
function netHostCastAckSupported() {
  try {
    const hp = (G && G.net && G.net.hostPid) || netHostPid();
    const p = hp && NET.peers && NET.peers[hp];
    /* 旧主机没有 cid 幂等表：补发同一施法包可能被当成两次施法，因此只对支持 ack 的新主机补发。 */
    return !!p && (p.v | 0) >= 280;
  } catch (e) { return false; }
}
function guestSendCast(i, ax, ay) {
  if (!G || !G.net || G.net.role !== 'guest') return '';
  const cid = netCastCid();
  const msg = { t: 'cast', i: i | 0, ax: Math.round(ax), ay: Math.round(ay), cid: cid };
  netToHost(msg);
  const reliable = netHostCastAckSupported();
  if (reliable) {
    const now = Date.now();
    if (!Array.isArray(G.net.castPending)) G.net.castPending = [];
    G.net.castPending.push({ cid: cid, msg: msg, at: now, next: now + 80, n: 1, deadline: now + 900 });
    if (G.net.castPending.length > 20) G.net.castPending.splice(0, G.net.castPending.length - 20);
  }
  try { MSLOG.log('net', '从机施法发送', Object.assign({ cid: cid, ack: reliable ? 1 : 0 }, netCastBrief(G.heroes && G.heroes[0], i))); } catch (e) {}
  return cid;
}
function netCastPendingTick() {
  if (!G || !G.net || G.net.role !== 'guest' || !Array.isArray(G.net.castPending)) return;
  const net = G.net, now = Date.now();
  const delays = [80, 100, 170, 300];
  net.castPending = net.castPending.filter(function (p) {
    if (!p || p.acked) return false;
    if (now >= p.deadline) {
      try { MSLOG.log('net', '施法指令未收到主机应答', { cid: p.cid, n: p.n, i: p.msg && p.msg.i }); } catch (e) {}
      return false;
    }
    if (now >= p.next && p.n <= 4) {
      netToHost(p.msg);
      p.n++;
      p.next = now + (delays[Math.min(p.n - 2, delays.length - 1)] || 300);
    }
    return true;
  });
}
function netCastAckTake(m) {
  if (!G || !G.net || G.net.role !== 'guest' || !m || !m.cid) return;
  const list = G.net.castPending;
  if (Array.isArray(list)) {
    const idx = list.findIndex(p => p && p.cid === m.cid);
    if (idx >= 0) list.splice(idx, 1);
  }
  try { MSLOG.log('net', m.ok ? '主机接受施法' : '主机拒绝施法', { cid: m.cid, i: m.i | 0, reason: m.reason || '' }); } catch (e) {}
}
function netHostCast(m) {
  if (!G || !G.net || G.net.role !== 'host' || !m) return false;
  const pid = m.pid, cid = m.cid ? String(m.cid) : '';
  const key = String(pid) + '|' + cid;
  if (cid) {
    if (!NET.castSeen) NET.castSeen = new Map();
    const seen = NET.castSeen.get(key);
    if (seen) {
      const ack0 = { t: 'castAck', to: pid, cid: cid, i: m.i | 0, ok: seen.ok, reason: seen.reason || '', dup: 1 };
      if (!netSendTo(ack0, pid)) netPub(ack0);
      try { MSLOG.log('net', '主机收到重复施法', { cid: cid, i: m.i | 0, ok: seen.ok ? 1 : 0 }); } catch (e) {}
      return true;
    }
  }
  const h = netHeroByPid(pid) || netReclaim(pid);
  const i = m.i | 0, ax = +m.ax || (h ? h.x : 0), ay = +m.ay || (h ? h.y : 0);
  let ok = false, reason = '';
  if (!h) reason = '没有对应英雄';
  else if (!h.alive) reason = '英雄已阵亡';
  else if (G.over) reason = '对局已结束';
  else {
    try {
      if (i === 3) { useRune(h, ax, ay); ok = true; }
      else if (i === 4) { useCrane(h, ax, ay); ok = true; }
      else if (i === 5) {
        /* 小白龙：普攻槽（龙斩）由副机走施法指令上报，主机校验 6 秒冷却与指向后统一结算 */
        if (!xblIs(h)) reason = '该英雄没有龙斩';
        else if ((h.xblAtkCd || 0) > 0) reason = '龙斩冷却中';
        else if (!h.alive || h.buffs.stunT > 0 || h.buffs.rootT > 0 || h.buffs.immT > 0) reason = '控制状态';
        else {
          const gdx = ax - h.x, gdy = ay - h.y, gdd = Math.hypot(gdx, gdy) || 1;
          xblCastSlash(h, gdx / gdd, gdy / gdd, false);
          ok = true;
        }
      }
      else if (i >= 0 && i < 3) {
        ok = !!castSkill(h, i, ax, ay);
        if (!ok) reason = 'CD/充能/前摇/位移/控制状态拒绝';
      } else reason = '技能序号非法';
      netSnapSend(true);
    } catch (e) {
      ok = false; reason = '施法异常:' + ((e && e.message) || e);
      netSnapSend(true);
    }
  }
  const rec = { ok: ok, reason: reason, at: Date.now(), i: i };
  if (cid && NET.castSeen) {
    NET.castSeen.set(key, rec);
    if (NET.castSeen.size > 500) NET.castSeen.delete(NET.castSeen.keys().next().value);
  }
  const ack = { t: 'castAck', to: pid, cid: cid, i: i, ok: ok, reason: reason };
  if (!netSendTo(ack, pid)) netPub(ack);
  try { MSLOG.log('net', ok ? '主机接受施法' : '主机拒绝施法', Object.assign({ cid: cid, pid: pid, reason: reason }, netCastBrief(h, i))); } catch (e) {}
  return true;
}
function netToGuests(o) {
  var miss = false, sent = 0, live = 0, s = null, k, c;
  o.pid = NET.pid;
  for (k in NET.peers) {
    if (!netAlive(NET.peers[k])) continue;
    live++;
    c = rtcOpenDc(k);
    if (c && c.readyState === 'open') {
      if (s == null) s = JSON.stringify(o);      // 只序列化一次，多人都能复用同一个字符串
      try { c.send(s); sent++; } catch (e) { miss = true; }
    } else miss = true;
  }
  /* 关键：一个活人都没有时绝不能回退到 MQTT 群发。
     以前没有直连就 netPub，从机退出后主机还在 18Hz 往公共 broker 灌几百字节的快照，
     发送队列越堆越多，几秒后整页卡死。
     有直连的从机走直连，没直连的从机靠 MQTT 中转；中转快照单独限速到 ~6Hz，
     否则高延迟公网下公共 broker 会把快照积压到几秒后才到，从机误判主机掉线各自开局 */
  if (live && (miss || !sent)) {
    var nowR = Date.now();
    /* v293：快照节拍只由 netSnapSend 自己按档位控制（位置包密、野怪中速、属性慢速）。
       这里绝不能再按 RTT 拦快照 —— 包已经打好、序号已经递增，拦下来等于凭空制造丢包，
       从机缓冲会断档、远端英雄卡住。快照只留一个防连发的硬下限。 */
    var minRelay = 18;
    if (o.t !== 'snap' || o.force || nowR - (NET.relaySnapAt || 0) >= minRelay) {
      /* v219：只有真的发出去了才记节拍；没连上/发布失败时让下一拍立刻重试，不吃掉这一拍的增量 */
      if (netPub(o) && o.t === 'snap') NET.relaySnapAt = nowR;
    }
  }
  return sent > 0;
}
/* v293 位置包节拍：按实测中转 RTT 自适应（33~90ms）。
   旧版是 70~160ms 且位置/野怪/属性绑在同一拍上，RTT 一高位置包就掉到 10Hz，
   从机只能拿 100ms 间隔的点做线性插值，远端英雄走折线 —— 这就是「一顿一顿」的主要来源。 */
function netPaceMs() {
  var r = (typeof NET !== 'undefined' && NET.rtt) ? NET.rtt : 0, k, p;
  if (typeof NET !== 'undefined') {
    for (k in NET.peers) { p = NET.peers[k]; if (netAlive(p) && p.rtt > r) r = p.rtt; }
  }
  if (!r) return 66;
  return Math.max(33, Math.min(90, Math.round(r * 0.12 + 30)));
}
/* 中转链路背压：底层 WebSocket 发送缓冲里还压着多少字节。
   压得太多说明链路吃不下当前发送速率，这一拍就别再灌了（比事后丢包更省事） */
function netBacklogBytes() {
  try {
    var c = NET.client;
    if (!c) return 0;
    var s = c.stream || (c.conn && c.conn.stream);
    if (s && typeof s.bufferedAmount === 'number') return s.bufferedAmount;
  } catch (e) {}
  return 0;
}
/* 中转快照间隔：按本机 + 房内玩家上报的中转 RTT 自适应（70~160ms）。
   没有 RTT 数据时沿用旧的 160ms，保持兼容 */
function netRelayFastMs() {
  var r = (typeof NET !== 'undefined' && NET.rtt) ? NET.rtt : 0, k, p;
  if (typeof NET !== 'undefined') {
    for (k in NET.peers) { p = NET.peers[k]; if (netAlive(p) && p.rtt > r) r = p.rtt; }
  }
  if (!r) return 160;
  return Math.max(70, Math.min(160, Math.round(r * 0.22 + 40)));
}
/* 有没有「活的从机 + 直连通道」：没有就走 MQTT 时把快照压到 ~11Hz，别挤爆公共 broker */
function netDcAnyGuest() {
  for (var k in NET.peers) {
    if (netAlive(NET.peers[k]) && rtcOpenDc(k)) return true;
  }
  return false;
}
/* v219：房里有没有「只能走中转」的活从机（没有直连通道）。
   中转快照有最小发送间隔（netToGuests 里的 minRelay），主机打包前必须先问这一下：
   发不出去就整帧不发、账本不动，别“增量记了、包被限流扔了” */
function netNeedRelay() {
  for (var k in NET.peers) {
    if (!netAlive(NET.peers[k])) continue;
    var c = rtcOpenDc(k);
    if (!c || c.readyState !== 'open') return true;
  }
  return false;
}
/* 语音：有直连就全走直连（可靠通道，不抢游戏包），否则 MQTT */
function voicePub(o) {
  o.pid = NET.pid;
  var sent = 0, need = 0, k, c;
  for (k in RTC.vdc) {
    c = RTC.vdc[k];
    if (c && c.readyState === 'open') { try { c.send(JSON.stringify(o)); sent++; } catch (e) {} }
  }
  for (k in NET.peers) {
    if (!netAlive(NET.peers[k])) continue;
    c = RTC.vdc[k];
    if (!(c && c.readyState === 'open')) need = 1;
  }
  if (need || !sent) netPub(o);
}

/* 公共 broker 轮换 + 整轮重试（和象棋一样的退避策略） */
function netConnect() {
  if (NET.conn || NET.connecting || !NET.name) return;
  if (typeof document === 'undefined' || !document.head) return;   // 非浏览器环境
  NET.connecting = true;
  if (!window.mqtt) { netLoadMqtt(function () { NET.connecting = false; netConnect(); }); return; }
  var i = Math.min(NET.bi || 0, NET_BROKERS.length - 1), c = null, okd = false;
  (function tryOne() {
    if (i >= NET_BROKERS.length) {
      NET.connecting = false;
      NET.retry = (NET.retry || 0) + 1;
      if (NET.retry <= 5) {
        NET.note = '连接中断，正在重试（第 ' + NET.retry + ' 次）…'; netNote();
        setTimeout(function () { if (!NET.conn) { NET.bi = 0; netConnect(); } }, 4000);
      } else { NET.note = '连不上服务器，检查网络后再试'; netNote(); try { MSLOG.log('net', '重试 5 次仍连不上中转服务器'); } catch (e) {} }
      return;
    }
    var b = NET_BROKERS[i]; i++;
    var url = (typeof b === 'string') ? b : b.url;
    var bTopic = (b && b.topic) || NET_TOPIC;
    try {
      var cf = { clientId: (b && b.cid) || ('dzt_' + NET.pid), clean: true, reconnectPeriod: 3000, connectTimeout: 9000, keepalive: 30 };
      if (b && b.user) { cf.username = b.user; cf.password = b.pass || ''; }
      c = mqtt.connect(url, cf);
    } catch (e) { tryOne(); return; }
    var failed = false;
    c.on('connect', function () {
      okd = true; failed = false;
      NET.connecting = false; NET.retry = 0; NET.bi = i - 1;
      NET.client = c; NET.conn = true; NET.note = '';
      NET.bk = (b && b.name) || url; NET.topic = bTopic;      // 记住当前落在哪个中转节点上
      try { c.subscribe(bTopic, { qos: 0 }); } catch (e) {}
      netHello();
      NET.lastBeat = Date.now();
      if (NET.beatTimer) clearInterval(NET.beatTimer);
      NET.beatTimer = setInterval(function () {
        if (Date.now() - NET.lastBeat > 16000) netPrune();
        netBeat(); netPing(); netNote();
        if (ROOM) { rejoinCheck(); renderRoom(); }
      }, 2000);
      netNote();
      if (ROOM) { renderRoom(); roomLog('sys', '已连上联机服务器'); }
      try { MSLOG.log('net', '已连上中转服务器', { bk: NET.bk, url: String(url).slice(0, 90), topic: bTopic, pid: NET.pid, build: BUILD }); } catch (e) {}
      try { if (typeof mslogFlushPending === 'function') mslogFlushPending(); } catch (e) {}
    });
    c.on('message', netOnMsg);
    c.on('close', function () {
      if (okd) { try { MSLOG.log('net', '中转连接断开', { bk: NET.bk || String(url).slice(0, 90) }); } catch (e) {} }
      NET.conn = false; NET.note = '连接断开，正在重连…'; netNote();
      if (!okd) { try { c.end(true); } catch (e) {} tryOne(); }
    });
    c.on('error', function (er) {
      if (!okd) {
        if (!failed) { try { MSLOG.log('net', '中转节点连接失败', { url: String(url).slice(0, 90), err: String((er && er.message) || er || '').slice(0, 80) }); } catch (e) {} }
        failed = true; try { c.end(true); } catch (e) {} tryOne();
      }
    });
    setTimeout(function () { if (!okd && !failed) { try { c.end(true); } catch (e) {} tryOne(); } }, 10000);
  })();
}
function netPub(o) {
  if (!NET.client || !NET.conn) return false;
  o.pid = NET.pid;
  try { NET.client.publish(NET.topic || NET_TOPIC, JSON.stringify(o)); } catch (e) { return false; }
  return true;
}
function netHello() {
  NET.helloAt = Date.now();
  var o = { t: 'me', hi: 1, v: BUILD, name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [], seat: NET.seat, ready: NET.ready, rtt: NET.rtt | 0, g: NET.battle ? 1 : 0, aw: NET.away ? 1 : 0, uid: NET.uid,
    mh: (ROOM && ROOM.hostPid && netManualHostAlive(ROOM.hostPid)) ? ROOM.hostPid : '',
    he: (ROOM && ROOM.hostEpoch) || 0, rp: NET.rolePref || 'auto' };
  if (ROOM && ROOM.lock && !NET.away) o.lk = ROOM.lock;
  netPub(o);
  if (NET.bots && NET.bots.length) netBotsPub();
  setTimeout(rtcEnsure, 600);
}
function netBeat() {
  var o = { t: 'me', v: BUILD, name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [], seat: NET.seat, ready: NET.ready, rtt: NET.rtt | 0, g: NET.battle ? 1 : 0, aw: NET.away ? 1 : 0, uid: NET.uid,
    mh: (ROOM && ROOM.hostPid && netManualHostAlive(ROOM.hostPid)) ? ROOM.hostPid : '',
    he: (ROOM && ROOM.hostEpoch) || 0, rp: NET.rolePref || 'auto' };
  /* 锁定房间的座次表：每两拍带一次兜底，新进房的人也会立刻定向收到一份 */
  NET.beatN = (NET.beatN || 0) + 1;
  if (ROOM && ROOM.lock && !NET.away && (NET.beatN % 2 === 0)) o.lk = ROOM.lock;
  /* 主机在打的时候顺手广播「哪个真人英雄现在是 AI 托管」：
     掉线的人回到房间，靠这条就能看到「要不要重连」的提示 */
  if (NET.battle && G && G.net && G.net.role === 'host' && !G.over) {
    var open = [];
    G.heroes.forEach(function (h) {
      if (!h || h.isPlayer || !h.def || !h.wasHuman || h.netPid) return;
      open.push([h.seat | 0, h.name || '', h.def.id]);
    });
    if (open.length) o.bs = { o: open, gt: Math.round(G.t), hp: NET.pid };
  }
  netPub(o);
}
function netPing() {
  if (!NET.conn) return;
  NET.pingN = (NET.pingN + 1) & 0xffff;
  NET.pingAt = Date.now();
  netPub({ t: 'ping', n: NET.pingN });
}
function netPrune() {
  var now = Date.now(), k;
  for (k in NET.peers) { if (now - (NET.peers[k].at || 0) > 16000) delete NET.peers[k]; }
  for (k in NET.lockDone) { if (now - (NET.lockDone[k] || 0) > 120000) delete NET.lockDone[k]; }
}
/* 座位合成：自己 + 在线真人（一个座位只认一个 pid，先到先得） */
function netHumans() {
  var out = {};
  if (NET.seat >= 0) out[NET.seat] = { kind: 'me', me: true, pid: NET.pid, uid: NET.uid || '', name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [], ready: !!NET.ready };
  for (var k in NET.peers) {
    var p = NET.peers[k];
    if (!netAlive(p)) continue;
    if (p.away) continue;                      // 退回主页＝离开房间，座位让出来给别人开局
    if (!netVerOk(p)) continue;                // 版本不同（旧客户端/未刷新页面）请勿入座，避免快照协议对不上
    if (typeof p.seat !== 'number' || p.seat < 0 || p.seat > 7) continue;
    if (out[p.seat]) continue;
    out[p.seat] = { kind: 'p', me: false, pid: k, uid: p.uid || '', name: p.name || ('玩家' + k.slice(-3)), hero: p.hero || 'ouyi', skin: p.skin || '', fabao: Array.isArray(p.fabao) ? p.fabao : [], ready: !!p.ready };
  }
  return out;
}
function netSeatList() {
  /* 对局锁定期间返回「固定座次 + 空位上等待下一局的玩家」的合成座位表 */
  if (typeof ROOM !== 'undefined' && ROOM && ROOM.lock) return roomLockSeatList();
  var out = [null, null, null, null, null, null, null, null], hum = netHumans(), i;
  for (i in hum) out[+i] = hum[i];
  (NET.bots || []).forEach(function (b) {
    if (!b || typeof b.i !== 'number' || b.i < 0 || b.i > 7) return;
    if (out[b.i]) return;
    out[b.i] = { kind: 'm', me: false, name: b.name, hero: b.hero, skin: '', ready: true };
  });
  return out;
}
/* 房主：默认取房间内 pid 字典序最小的人；手动选择“从机”的玩家不参与主机候选。
   若所有真人都选择从机（例如单人带人机），仍回落到最小 pid，保证对局能由主机模拟。 */
function netPeerSeated(p) {
  return !!p && netAlive(p) && !p.away && netVerOk(p) && typeof p.seat === 'number' && p.seat >= 0;
}
function netElectPid(includeGuests) {
  var best = '', k, p;
  function consider(pid, pref) {
    if (!pid) return;
    if (!includeGuests && pref === 'guest') return;
    if (!best || pid < best) best = pid;
  }
  consider(NET.pid, NET.rolePref);
  for (k in NET.peers) {
    p = NET.peers[k];
    if (!netPeerSeated(p)) continue;
    consider(k, p.rolePref);
  }
  if (!best && !includeGuests) return netElectPid(true);
  return best || NET.pid;
}
function netOwnerPid() { return netElectPid(false); }
function netIsOwner() { return netHostPid() === NET.pid; }
/* 指定主机只在对方仍在线、同版本、已入座且没有主动切到从机时保持；掉线/退出后回落选主。 */
function netManualHostAlive(pid) {
  if (!pid) return false;
  if (pid === NET.pid) return NET.seat >= 0 && NET.rolePref !== 'guest';
  var p = NET.peers[pid];
  return netPeerSeated(p) && p.rolePref !== 'guest';
}
function netRoomHostPid() {
  if (ROOM && ROOM.hostPid && netManualHostAlive(ROOM.hostPid)) return ROOM.hostPid;
  return netOwnerPid();
}
function netHostEpochPrefer(inHe, inPid, curHe, curPid) {
  if (!curPid || inPid === curPid) return true;
  if ((inHe | 0) !== (curHe | 0)) return (inHe | 0) > (curHe | 0);
  return String(inPid) < String(curPid);
}
/* 战斗主机：默认用房主；玩家点“申主”后由 ROOM.hostPid 锁定，掉线等强制迁移仍可在战斗内核切换。
   直连之后延迟由 P2P 决定，主机只负责跑真模拟，不再靠 RTT 选主（网络抖动会让两端选出不同主机而分叉） */
function netRttOf(v) { return (typeof v === 'number' && v > 0) ? v : 9999; }
function netHostPid() { return netRoomHostPid(); }
function netHostName(pid, fallback) {
  if (pid === NET.pid) return NET.name || '你';
  var p = pid && NET.peers && NET.peers[pid];
  return (p && p.name) || fallback || '玩家';
}
function netManualHostSync(m) {
  if (!ROOM || NET.battle || !m || !m.mh) return;
  if (!netManualHostAlive(m.mh)) return;
  var he = m.he | 0;
  if (ROOM.hostPid === m.mh) {
    if (he > (ROOM.hostEpoch | 0)) ROOM.hostEpoch = he;
    return;
  }
  /* 高 epoch 才能覆盖更新的申主结果；同 epoch 冲突按 pid 固定排序，避免心跳来回抢主。 */
  if (ROOM.hostPid && netManualHostAlive(ROOM.hostPid) &&
      !netHostEpochPrefer(he, m.mh, ROOM.hostEpoch | 0, ROOM.hostPid)) return;
  ROOM.hostPid = m.mh;
  ROOM.hostEpoch = Math.max(he, ROOM.hostEpoch | 0);
}
function netHostClaimTake(m) {
  if (!ROOM || NET.battle || !m) return;
  var pid = String(m.hp || m.pid || '');
  if (!pid || pid !== m.pid || !netManualHostAlive(pid)) return;
  if (ROOM.hostPid === pid) {
    ROOM.hostEpoch = Math.max(ROOM.hostEpoch | 0, m.he | 0);
    return;
  }
  if (ROOM.hostPid && netManualHostAlive(ROOM.hostPid) &&
      !netHostEpochPrefer(m.he | 0, pid, ROOM.hostEpoch | 0, ROOM.hostPid)) return;
  var he = Math.max(m.he | 0, (ROOM.hostEpoch | 0) + 1);
  var oldPid = ROOM.hostPid || '';
  var oldName = oldPid ? netHostName(oldPid, '原主机') : '';
  ROOM.hostPid = pid;
  ROOM.hostEpoch = he;
  if (pid === NET.pid) {
    roomLog('sys', '你已成为主机；掉线、退出或触发主机迁移前将保持主机身份');
  } else {
    roomLog('sys', netHostName(pid, m.nm) + ' 已申请成为主机' + (oldName ? ('（原主机：' + oldName + '）') : ''));
  }
  try { MSLOG.log('room', '玩家申主', { pid: pid, he: he, oldHost: oldPid }); } catch (e) {}
  if (typeof renderRoom === 'function') renderRoom();
  if (typeof netNote === 'function') netNote();
  if (typeof roomReadyCheck === 'function') roomReadyCheck();
}
var NET_ROLE_ORDER = ['auto', 'guest', 'host'];
var NET_ROLE_TEXT = { auto: '自动', guest: '从机', host: '主机' };
function netRolePrefTake(m) {
  if (!m || !m.pid) return;
  var pref = (m.pref === 'guest' || m.pref === 'host' || m.pref === 'auto') ? m.pref : 'auto';
  var p = NET.peers[m.pid];
  if (p) p.rolePref = pref;
  if (!ROOM || NET.battle) return;
  if (pref === 'host' && m.hp) {
    netHostClaimTake({ pid: m.pid, hp: m.hp, he: m.he, nm: m.nm });
  } else if (pref === 'guest' && ROOM.hostPid === m.pid) {
    ROOM.hostPid = '';
    ROOM.hostEpoch = 0;
    roomLog('sys', netHostName(m.pid, m.nm) + ' 切换为从机，主机按座位顺序重新选出');
  }
  if (typeof renderRoom === 'function') renderRoom();
  if (typeof netNote === 'function') netNote();
  if (typeof roomReadyCheck === 'function') roomReadyCheck();
}
function netSetRolePref(pref, userAction) {
  if (!ROOM) return false;
  if (NET.battle || (typeof G !== 'undefined' && G && G.on && !G.over)) {
    if (userAction) toast('对局中不能更换主机身份');
    return false;
  }
  if (userAction) {
    if (!NET.conn) { toast('还没有连上联机服务器，请稍后再试'); return false; }
    if (NET.seat < 0) { toast('请先入座再切换主机身份'); return false; }
  }
  NET.rolePref = pref;
  var msg = { t: 'rolePref', pref: pref, nm: NET.name, seat: NET.seat };
  if (pref === 'host') {
    ROOM.hostEpoch = (ROOM.hostEpoch | 0) + 1;
    ROOM.hostPid = NET.pid;
    msg.hp = NET.pid;
    msg.he = ROOM.hostEpoch;
    netPub(msg);
    roomLog('sys', '你已申请成为主机；掉线、退出或触发主机迁移前保持主机身份');
    try { MSLOG.log('room', '循环切换为主机', { pid: NET.pid, he: ROOM.hostEpoch }); } catch (e) {}
  } else {
    if (ROOM.hostPid === NET.pid) {
      ROOM.hostPid = '';
      ROOM.hostEpoch = 0;
    }
    netPub(msg);
    if (pref === 'guest') {
      roomLog('sys', '你已切换为从机偏好，本机不承担房间主机');
      try { MSLOG.log('room', '循环切换为从机', { pid: NET.pid }); } catch (e) {}
    } else {
      roomLog('sys', '主机身份恢复为自动选择');
      try { MSLOG.log('room', '主机身份恢复自动', { pid: NET.pid }); } catch (e) {}
    }
  }
  renderRoom(); netNote(); roomReadyCheck();
  return true;
}
function netCycleRole() {
  var i = NET_ROLE_ORDER.indexOf(NET.rolePref);
  if (i < 0) i = 0;
  return netSetRolePref(NET_ROLE_ORDER[(i + 1) % NET_ROLE_ORDER.length], true);
}
function netClaimHost() { return netSetRolePref('host', true); }
function roomRoleButtonSync() {
  var b = document.getElementById('roomDirect');
  if (!b) return;
  var pref = NET.rolePref || 'auto';
  b.textContent = NET_ROLE_TEXT[pref] || '自动';
  b.classList.toggle('hot', pref === 'host');
  b.classList.toggle('guest', pref === 'guest');
  if (pref === 'host') b.title = '当前申请为主机；点击切换为自动选择';
  else if (pref === 'guest') b.title = '当前申请为从机；点击切换为主机';
  else b.title = '自动选择主机；点击切换为从机，再点击切换为主机';
}
