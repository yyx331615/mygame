/* ============================================================
 * 夺桃像素版 · 功能模块：联网层：对局座位锁定
 * 文件：js/net-seats.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 6475–6729 行）
 * 说明：开局后 8 个座位表固定、本地座位识别、撞座处理
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 对局锁定：开局后 8 个座位表固定，不随心跳/离线而消失 ---------- */
function netLockBuild(seats, id, hostPid) {
  var s = [null, null, null, null, null, null, null, null], i;
  for (i = 0; i < 8; i++) {
    var x = seats && seats[i];
    if (!x) continue;
    s[i] = { i: i, pid: x.pid || null, uid: x.uid || '', name: String(x.name || ''), hero: x.hero || '', skin: x.skin || '', fabao: Array.isArray(x.fabao) ? x.fabao.slice(0,5) : [], kind: x.kind === 'm' ? 'm' : 'p' };
  }
  return { id: String(id || ((hostPid || '') + ':' + Date.now())), host: hostPid || '', at: Date.now(), s: s };
}
function netLockClean(lk) {
  if (!lk || !Array.isArray(lk.s) || lk.s.length !== 8 || !lk.id) return null;
  var s = [null, null, null, null, null, null, null, null], i;
  for (i = 0; i < 8; i++) {
    var x = lk.s[i];
    if (!x) continue;
    s[i] = { i: i, pid: x.pid || null, uid: x.uid || '', name: String(x.name || ''), hero: x.hero || '', skin: x.skin || '', fabao: Array.isArray(x.fabao) ? x.fabao.slice(0,5) : [], kind: x.kind === 'm' ? 'm' : 'p' };
  }
  return { id: String(lk.id), host: lk.host || '', at: +lk.at || 0, s: s };
}
/* 锁定的座次里，哪一格是「我」：先认设备 uid，再认会话 pid，最后兼容老存档按名字认 */
function roomLockSelfSeat() {
  if (!ROOM || !ROOM.lock || !ROOM.lock.s) return -1;
  var s = ROOM.lock.s, i;
  if (NET.uid) for (i = 0; i < 8; i++) if (s[i] && s[i].kind !== 'm' && s[i].uid && s[i].uid === NET.uid) return i;
  for (i = 0; i < 8; i++) if (s[i] && s[i].kind !== 'm' && s[i].pid && s[i].pid === NET.pid) return i;
  for (i = 0; i < 8; i++) if (s[i] && s[i].kind !== 'm' && s[i].name && s[i].name === NET.name) return i;
  return -1;
}
function roomLockSelfEntry() {
  var i = roomLockSelfSeat();
  return i >= 0 ? ROOM.lock.s[i] : null;
}
function roomLockRebindSelf() {
  if (!ROOM || !ROOM.lock) return;
  var ls = roomLockSelfSeat();
  if (ls >= 0) {
    if (NET.seat !== ls) { NET.seat = ls; NET.seatAt = Date.now(); }
    NET.ready = false;
    if (!NET.battle && !NET.away && ROOM.lockSeatMsg !== ROOM.lock.id) {
      ROOM.lockSeatMsg = ROOM.lock.id;
      roomLog('sys', '对局进行中，你的座位已锁定在原位；点右上角「重连」可回到对局');
    }
  } else {
    /* 不在本局固定座次里的后来玩家：占着空位就保留座位等下一局，撞到本局固定座位才先站边上 */
    var cs = NET.seat;
    if (!(cs >= 0 && cs < 8) || (ROOM.lock.s && ROOM.lock.s[cs])) {
      if (NET.seat !== -1) { NET.seat = -1; NET.ready = false; }
    }
    if (ROOM.lockSpecMsg !== ROOM.lock.id) {
      ROOM.lockSpecMsg = ROOM.lock.id;
      roomLog('sys', '本局对战进行中，空位可以先坐下准备下一局；本局结束后一起开局');
    }
  }
}
function netLockTake(lk) {
  if (!ROOM) return;
  var c = netLockClean(lk);
  if (!c) return;
  if (NET.lockDone && NET.lockDone[c.id]) return;       // 已经结束的局，别再被滞后的心跳锁回去
  if (ROOM.lock && ROOM.lock.id === c.id) return;
  ROOM.lock = c;
  if (c.host) {
    ROOM.hostPid = c.host;
    ROOM.hostEpoch = Math.max(ROOM.hostEpoch | 0, 1);
  }
  ROOM.lockSeatMsg = ''; ROOM.lockSpecMsg = '';
  roomLockRebindSelf();
  renderRoom(); netNote();
}
function netLockEndLocal(id) {
  if (id) NET.lockDone[id] = Date.now();
  if (ROOM && ROOM.lock && (!id || ROOM.lock.id === id)) {
    ROOM.lock = null; ROOM.lockSeatMsg = ''; ROOM.lockSpecMsg = '';
    if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
    ROOM.count = 0;
    renderRoom(); netNote();
    /* 空位上已经准备好的后来玩家保留准备状态：等本局的人回房间后可以直接一起倒计时开局 */
    try { roomReadyCheck(); } catch (e) {}
  }
}
function netLockRelease() {
  if (!ROOM || !ROOM.lock) return;
  var id = ROOM.lock.id;
  netPub({ t: 'lockEnd', id: id });
  netLockEndLocal(id);
}
function netLockEndTake(m) {
  if (!ROOM || !ROOM.lock) return;
  var id = m && m.id;
  if (!id || ROOM.lock.id === id) {
    netLockEndLocal(id || ROOM.lock.id);
    if (ROOM) roomLog('sys', '本局已结束，房间解锁');
  }
}
function netOnMsg(topic, payload, pre) {
  var m = (pre && pre._p2p) ? pre : null;      // MQTT 第三个参数是 packet，不能当消息用
  if (!m) { try { m = JSON.parse(payload.toString()); } catch (e) { return; } }
  if (!m || m.pid === NET.pid) return;
  var now = Date.now();
  /* 踢出名单：被踢玩家的旧心跳/入座消息不再恢复座位；主机对其心跳补发踢人广播，收到 bye 后清除 */
  var kickShadow = (ROOM && NET.kickShadow) ? netKickShadowGet(m.pid, m.uid || '') : null;
  if (kickShadow && m.t !== 'kick') {
    if (m.t === 'bye') {
      netKickShadowClear(m.pid, m.uid || '');
      delete NET.peers[m.pid];
      if (ROOM) { renderRoom(); netNote(); }
      return;
    }
    if (ROOM && netIsOwner() && m.t === 'me' && now - (ROOM.kickResendAt || 0) > 800) {
      ROOM.kickResendAt = now;
      var ko = { t: 'kick', tp: kickShadow.pid || m.pid, tu: kickShadow.uid || m.uid || '', tn: kickShadow.name || '玩家', nm: NET.name };
      if (ROOM.hostPid) { ko.mh = ROOM.hostPid; ko.he = ROOM.hostEpoch | 0; }
      netPub(ko);
    }
    return;
  }
  NET.lastBeat = now;
  if (m.t === 'rtc') { rtcSignal(m); return; }
  /* 定向包：不是发给自己的直接丢掉（重连握手、点名回执都靠这个，免得全房间一起处理） */
  if (m.to && m.to !== NET.pid) return;
  if (m.t === 'lock') { netLockTake(m.lk); return; }
  if (m.t === 'lockEnd') { netLockEndTake(m); return; }
  if (m.t === 'pp') {
    var pp = { t: 'pr', n: m.n, to: m.pid };
    if (!netSendTo(pp, m.pid)) netPub(pp);
    return;
  }
  if (m.t === 'pr') {
    if (m.to === NET.pid && m.n === RTC.pingN) {
      var r = Math.max(0, now - RTC.pingAt);
      RTC.rtt = RTC.rtt ? Math.round(RTC.rtt * 0.5 + r * 0.5) : r;
    }
    return;
  }
  if (m.t === 'ping') { netPub({ t: 'pong', n: m.n, to: m.pid }); return; }
  if (m.t === 'pong') {
    if (m.to === NET.pid && m.n === NET.pingN) {
      var s = Math.max(0, now - NET.pingAt);
      NET.rtt = NET.rtt ? Math.round(NET.rtt * 0.6 + s * 0.4) : s;
      netNote();
    }
    return;
  }
  if (m.t === 'voice') { vRecv(m); return; }
  if (m.t === 'bye') {
    delete NET.peers[m.pid];
    try { MSLOG.log('room', '收到对端 bye（离开）', { pid: m.pid, name: m.name || '' }); } catch (e) {}
    /* 对局中有人退出：他的英雄立刻交回人机，主机继续能打（以前会留一个不动的英雄） */
    if (G && G.net && G.net.role === 'host' && !G.over) {
      const gh = netHeroByPid(m.pid);
      if (gh) {
        gh.netPid = null; gh.in = null; gh.atkReq = 0; gh.inAt = 0;
        G.fx.push({ x: gh.x, y: gh.y - 56, txt: '对手离开 · 交给人机', t: 1.4, col: '#ffb0b0' });
      }
    }
    if (ROOM) { roomLog('sys', (m.name || '有玩家') + ' 离开了房间'); renderRoom(); }
    if (G && G.net && G.net.role === 'guest' && G.net.hostPid === m.pid) netHostGone(m.pid);
    else if (NET.battle && NET.battle.hostPid === m.pid) netPeerOffline();
    if (ROOM && ROOM.hostPid === m.pid && !(G && G.net && G.net.role === 'host')) {
      ROOM.hostPid = '';
      ROOM.hostEpoch = 0;
      roomLog('sys', (m.name || '主机') + ' 已离开，主机按房间在线座位重新选出');
    }
    netNote();
    return;
  }
  var p = NET.peers[m.pid];
  var isNewPeer = !p;
  if (!p) p = NET.peers[m.pid] = { name: '', hero: '', skin: '', seat: -1, ready: false, rtt: 0, at: now };
  if (m.uid) {
    /* 同一设备刷新/重开会换 pid：旧会话的残留记录直接清掉，避免在线人数和状态被旧会话干扰 */
    for (var oldK in NET.peers) {
      if (oldK !== m.pid && NET.peers[oldK] && NET.peers[oldK].uid === m.uid) {
        delete NET.peers[oldK];
        if (RTC.dc && RTC.dc[oldK] && !rtcOpenDc(oldK)) { try { RTC.dc[oldK].close(); } catch (e) {} }
      }
    }
  }
  p.at = now;
  if (m.name) p.name = m.name;
  if (m.hero) p.hero = m.hero;
  if (typeof m.skin === 'string') p.skin = m.skin;
  if (Array.isArray(m.fabao)) p.fabao = m.fabao.slice(0, 5);
  if (typeof m.seat === 'number') p.seat = m.seat;
  if (typeof m.ready === 'boolean') p.ready = m.ready;
  if (typeof m.aw === 'number') p.away = !!m.aw;
  if (typeof m.g === 'number') p.g = m.g ? 1 : 0;
  if (m.uid) p.uid = m.uid;
  if (m.rp === 'auto' || m.rp === 'guest' || m.rp === 'host') p.rolePref = m.rp;
  if (m.rtt) p.rtt = m.rtt | 0;
  if (m.v && (m.v | 0) !== BUILD && p._oldv !== (m.v | 0)) {
    p._oldv = m.v | 0;
    try { MSLOG.log('room', '对端版本不一致', { pid: m.pid, v: m.v | 0, build: BUILD, name: m.name || '' }); } catch (e) {}
  }
  if (m.v) p.v = m.v | 0;      /* 对端版本：新主机据此判断能不能发精简快照 */
  if (m.mh) netManualHostSync(m);
  if (isNewPeer) { try { MSLOG.log('room', '发现对端', { pid: m.pid, v: m.v | 0, seat: m.seat, name: m.name || '', g: m.g ? 1 : 0, build: BUILD }); } catch (e) {} }
  if (m.bs) p.bs = m.bs; else if (m.g === 0) p.bs = null;   /* 托管名单：不在对局里就清掉 */
  if (m.lk) netLockTake(m.lk);
  /* 有人刚进房：把房间里已有的人机名单和锁定座次表单独发给 TA（路上丢了下一次还会补） */
  if (isNewPeer && ROOM && NET.bots && NET.bots.length) {
    var bm = { t: 'bots', list: NET.bots, nm: NET.name, botAt: Date.now(), pid: NET.pid };
    if (!netSendTo(bm, m.pid)) netPub(bm);
  }
  if ((isNewPeer || m.hi) && ROOM && ROOM.lock && !NET.away) {
    netPub({ t: 'lock', lk: ROOM.lock, to: m.pid });
  }

  /* —— 战斗期消息优先交给战斗同步（单条脏包不许把整个循环带崩） —— */
  if (NET.battle) {
    try { if (netBattleMsg(m)) return; } catch (e) {}
  }

  if (m.t === 'bots') { netBotsTake(m); return; }
  if (m.t === 'botsAdd') { netBotsAddTake(m); return; }
  if (m.t === 'botsKick') { netBotsKickTake(m); return; }
  if (m.t === 'kick') { netKickTake(m); return; }
  if (m.t === 'rolePref') { netRolePrefTake(m); return; }
  if (m.t === 'hostClaim') { netHostClaimTake(m); return; }
  if (m.t === 'chat') {
    if (ROOM) roomLog('other', String(m.txt || '').slice(0, 80), p.name || '玩家');
    return;
  }
  if (m.t === 'seat') { netSeatClash(m); if (ROOM) { renderRoom(); netNote(); } return; }
  if (m.t === 'ready') { if (ROOM) { renderRoom(); roomReadyCheck(); } return; }
  if (m.t === 'cd') { if (ROOM && !NET.away) { if ((m.n | 0) > 0) roomCountdown(m.n | 0, false); else roomCountdown(0); } return; }
  if (m.t === 'begin') { netBegin(m); return; }
  if (m.t === 'rjok') { netTakeRejoin(m); return; }
  if (m.t === 'rjno') { NET.rjWait = 0; toast('重连失败：' + (m.r || '对局已经不在了')); if (ROOM) roomLog('sys', '重连失败：' + (m.r || '对局已经不在了')); return; }
  if (ROOM) { renderRoom(); netNote(); }
}
/* 撞座：谁先坐谁留（ts 小者留；同 ts 比 pid），后到的自动换空位 */
function netSeatClash(m) {
  var lselfClash = (ROOM && ROOM.lock) ? roomLockSelfSeat() : -1;
  if (ROOM && ROOM.lock && lselfClash >= 0 && lselfClash === NET.seat) return;   // 本局固定座位上的人不许被撞走
  if (ROOM && ROOM.lock && ROOM.lock.s && typeof m.seat === 'number' && ROOM.lock.s[m.seat]) return;
  if (typeof m.seat !== 'number' || m.seat !== NET.seat || m.seat < 0) return;
  var myTs = NET.seatAt || 0, hisTs = m.ts || 0;
  var hisFirst = (hisTs < myTs) || (hisTs === myTs && m.pid < NET.pid);
  if (!hisFirst) return;
  var list = netSeatList(), i;
  for (i = 0; i < 8; i++) {
    if (!list[i]) {
      NET.seat = i; NET.ready = false; NET.seatAt = Date.now();
      netPub({ t: 'seat', seat: i, ts: NET.seatAt, ready: false, name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [] });
      toast('座位被占了，换到' + (i < 4 ? '蓝方' : '红方') + '第 ' + ((i % 4) + 1) + ' 位');
      return;
    }
  }
  NET.seat = -1; NET.ready = false;
  netPub({ t: 'seat', seat: -1, ts: Date.now(), ready: false, name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [] });
  toast('座位被占满了，先站边上等一局');
}

