/* ============================================================
 * 夺桃像素版 · 功能模块：掉线重连与主机迁移
 * 文件：js/sync-reconnect.js
 * 最后修改：v389（BUILD 389 / 1.9.389，2026-12-26）
 * 本版本改动：v343 按参数表删除仙鹤起手/落地金光特效并保留音效与飞鹤动画；参数检查新增内核副本逐行对比
 * 说明：主机掉线迁移、看守看门狗、座位/整局状态打包还原、手动重连
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 掉线重连 / 主机迁移 ============ */
/* 主机掉线（收到 bye 或快照断流）：从机直接接管主机，别让画面停在那里 */
function netPeerOffline() {
  if (!G || !G.net || G.net.role !== 'guest') { if (ROOM) roomLog('sys', '对手已离开'); return; }
  G.net.hostGone = Date.now();
  netPromoteHost('主机离开');
}
function netHostGone(pid) {
  if (!G || !G.net || G.net.role !== 'guest' || G.over) return;
  if (pid && G.net.hostPid && pid !== G.net.hostPid) return;
  try { MSLOG.log('net', '收到主机掉线通知', { hostPid: pid || G.net.hostPid || '', q: G.net.q | 0 }); } catch (e) {}
  netPromoteHost('主机掉线');
}
/* 从机接管主机：自己的英雄立刻变成本地权威，掉线真人的英雄交人机 */
function netPromoteHost(reason) {
  if (!G || !G.net || G.net.role !== 'guest' || G.over) return false;
  var oldHost = G.net.hostPid;
  G.net.role = 'host';
  G.net.hostPid = NET.pid;
  G.net.lastSnap = 0; G.net.lastSlow = 0; G.net.lastIn = 0;
  G.net.hostGone = 0;
  if (NET.battle) { NET.battle.role = 'host'; NET.battle.hostPid = NET.pid; }
  if (ROOM) {
    ROOM.hostPid = NET.pid;
    ROOM.hostEpoch = (ROOM.hostEpoch | 0) + 1;
    if (ROOM.lock) ROOM.lock.host = NET.pid;
  }
  G.heroes.forEach(function (h) {
    if (h.isPlayer) return;
    if (h.netPid && h.netPid === oldHost) {
      h.netPid = null; h.in = null; h.atkReq = 0; h.inAt = 0; h.aiP = null;
      G.fx.push({ x: h.x, y: h.y - 56, txt: (h.name || '对手') + ' 掉线 · 人机托管', t: 1.8, col: '#ffb0b0' });
    }
  });
  /* 插值缓冲全部作废：从现在起位置由本地模拟说了算 */
  G.heroes.forEach(function (h) {
    h._buf = []; h._nx = h.x; h._ny = h.y; h._nxMoveAt = 0; h._px2 = h.x; h._py2 = h.y;
    h.rx = null; h.ry = null; h.rxAt = 0;
  });
  /* v221 关键修复：清掉全部「从机影子弹道」。从机的影子弹道（自己预演的箭 _mine、主机 pj 广播的影子）
     没有 owner / 主机结算字段；接管后 update() 把它们当真实弹道结算 → foesOf(undefined) 抛 TypeError，
     且异常发生在 render() 之前 → 画面永久定住（就是「提示主机掉线后彻底卡死」的根因）。
     接管时一律丢弃，弹道由新主机重新模拟生成。同时复位从机回放用的弹道/特效/出手去重表 */
  var pjBefore = (G.projs || []).length;
  G.projs = (G.projs || []).filter(function (p) { return p && !p._g && p.owner && Array.isArray(p.hit); });
  var pjAfter = G.projs.length;
  if (G.net) {
    G.net.gpj = {}; G.net.pjMax = 0; G.net.fxMax = 0; G.net.vcMax = 0;
    G.net.pjRing = null; G.net.fxRing = null; G.net.vcRing = null;
    G.net.qSeq = G.net.qSeq || G.net.q || 0;   // 快照序号接着往下走，别倒退
  }
  /* 技能表现类对象：只保留字段完整（有 owner）的，从机回放中途的半成品直接清掉，避免接管后 update 结算出错 */
  ['balls', 'zones', 'breaths', 'shades', 'casts', 'blades'].forEach(function (kk) {
    if (Array.isArray(G[kk])) G[kk] = G[kk].filter(function (o) { return o && o.owner; });
  });
  G.visCast = 0;
  try { toast('主机掉线 · 你已接管对局，对手英雄由人机托管'); } catch (e) {}
  if (ROOM) roomLog('sys', '主机掉线，你已接管对局（' + (reason || '') + '）');
  try {
    MSLOG.log('net', '★从机接管主机（' + (reason || '') + '）', { oldHost: oldHost || '', newHost: NET.pid, q: G.net.q | 0, qSeq: G.net.qSeq | 0,
      t: Math.round((G.t || 0) * 10) / 10, projsBefore: pjBefore, projsAfter: pjAfter, simErr: G.simErr | 0, renErr: G.renErr | 0 });
    MSLOG.autoSave(true);
  } catch (e) {}
  return true;
}
/* 从机侧看门狗：主机的快照 4.5 秒没来就接管（4.5 秒够扛住一次网络抖动，又不至于让人干等） */
var _hostWatchAt = 0;
function netHostWatch() {
  if (!G || !G.net || G.net.role !== 'guest' || G.over) return;
  var now = Date.now();
  if (now - _hostWatchAt < 500) return;
  _hostWatchAt = now;
  var last = G.net.snapAt || G.net.t0 || 0;
  /* v289 起只走 MQTT 中转，快照断流看门狗统一放宽到 10 秒，避免高延迟下两端各自当主机分叉 */
  var hp = G.net.hostPid;
  var wait = 10000;
  if (!last || now - last < wait) return;
  /* 原主机心跳还在（6 秒内发过 me）：它只是掉帧/卡了一下，快照早晚会来，别把它的主机位顶掉。
     只有快照断流且心跳也停了，才认定它真掉线 */
  var hpk = NET.peers[hp];
  if (hpk && netAlive(hpk) && now - (hpk.at || 0) < 6000) return;
  /* 多人局保护：只能有一个人接管。以前谁先到 10 秒谁就变成主机，
     3~4 个从机同时抢的时候会各自发一份快照互相打架（5 人测试里 P1~P3 都在发快照就是这个）。
     规则：所有存活真人（不含原主机）按 pid 排序，只有最小的那个可以接管，其余继续等真主机回来 */
  var cands = [NET.pid], k2, p2;
  for (k2 in NET.peers) {
    p2 = NET.peers[k2];
    if (!netAlive(p2) || k2 === hp) continue;
    cands.push(k2);
  }
  if (cands.length > 1) {
    cands.sort();
    if (cands[0] !== NET.pid) return;
  }
  netPromoteHost('中转主机快照中断');
}
/* 座位表打包：重连的人要靠它把 8 个英雄/座位/归属原样建回来 */
function netSeatPack() {
  var out = [];
  for (var i = 0; i < 8; i++) {
    var h = netSeatHero(i);
    if (!h) { out.push(null); continue; }
    out.push({ name: h.name || ('玩家' + i), hero: h.def.id, skin: h.skin || '',
      kind: h.isPlayer ? 'me' : (h.wasHuman ? 'p' : 'm'), pid: h.netPid || null });
  }
  return out;
}
/* 整局状态打包（重连用）：英雄属性/技能/装备/桃子/据点/小怪/桃子/时间/决胜 */
function netStatePack() {
  var st = { h: Math.round(G.t * 10) / 10, r: Math.round(G.ringR),
    f: [G.final.team, Math.round(G.final.t * 10) / 10], H: [], P: [], C: [], T: [] };
  G.heroes.forEach(function (h) {
    st.H.push([h.seat | 0, h.def.id, h.name || '', h.team, h.alive ? 1 : 0,
      Math.round(h.x), Math.round(h.y), Math.round(h.hp), Math.round(h.maxHp),
      Math.round(h.atk), Math.round(h.speed), h.level | 0, Math.round(h.peaches), h.kills | 0,
      Math.round((h.respawnT || 0) * 10) / 10,
      h.rune ? (RUNE_T.indexOf(h.rune) + 1) : 0, h.wep | 0, h.pasLv | 0, h.pts | 0,
      h.sklv[0] | 0, h.sklv[1] | 0, h.sklv[2] | 0,
      Math.round((h.cds[0] || 0) * 10) / 10, Math.round((h.cds[1] || 0) * 10) / 10, Math.round((h.cds[2] || 0) * 10) / 10,
      Math.round((h.craneCd || 0) * 10) / 10, h.craneT > 0 ? 1 : 0, Math.round((h.daoCd || 0) * 10) / 10,
      h.wasHuman ? 1 : 0, Math.round((h.defR || 0.7) * 100) / 100,
      Math.round((h.atkCd || 0.8) * 100) / 100, Math.round((h.cdMul || 1) * 100) / 100,
      h.deaths | 0, h.assists | 0]);   // [32][33] v389 战绩栏死亡/助攻（尾部追加，不重排 0~31）
  });
  G.points.forEach(function (p) { st.P.push([p.owner, Math.round(p.prog[0] * 10) / 10, Math.round(p.prog[1] * 10) / 10]); });
  G.creeps.forEach(function (c) { if (!c.dead) st.C.push([c.cid | 0, Math.round(c.x), Math.round(c.y), Math.round(c.hp), Math.round(c.maxHp), c.elite ? 1 : 0]); });
  (G.tokens || []).forEach(function (t) { st.T.push([Math.round(t.x), Math.round(t.y), t.v | 0, t.tier | 0, Math.round((t.t || 0) * 10) / 10]); });
  return st;
}
/* 整局状态还原：英雄按座位对齐（英雄对不上就跳过那个，宁可少还原也不换英雄） */
function netStateApply(st) {
  if (!G || !st) return;
  if (st.h != null) G.t = +st.h || G.t;
  if (st.r != null) G.ringR = st.r;
  if (st.f) { G.final.team = st.f[0] | 0; G.final.t = +st.f[1] || 0; }
  (st.H || []).forEach(function (a) {
    var h = netSeatHero(a[0] | 0);
    if (!h) return;
    if (a[1] && h.def.id !== a[1]) return;
    clearHeroState(h);
    h.name = a[2] || h.name;
    const wasAliveA = h.alive;
    h.alive = !!a[4]; h.dead = !a[4];
    if (!h.alive) {
      h.deathX = a[5]; h.deathY = a[6]; h.deathFace = h.face || 1; h.deathFallDir = -(h.face || 1);
      if (wasAliveA) { h.dieT = 0; h._dieDust = 0; }
      else if (h.dieT === undefined) { h.dieT = DEATH_TOTAL_T; h._dieDust = 1; }
    } else { h.dieT = 0; h._dieDust = 0; }
    h.x = a[5]; h.y = a[6];
    h.maxHp = a[8] || h.maxHp; h.atk = a[9] || h.atk; h.speed = a[10] || h.speed;
    h.hp = Math.min(h.maxHp, a[7] == null ? h.maxHp : a[7]); h.hpTar = h.hp;
    h.level = (a[11] | 0) || 1; h.peaches = a[12] || 0; h.kills = a[13] | 0;
    h.respawnT = a[14] || 0;
    h.rune = a[15] ? RUNE_T[(a[15] | 0) - 1] : null;
    h.wep = a[16] | 0; h.pasLv = a[17] | 0; h.pts = a[18] | 0;
    if (h.sklv) { h.sklv[0] = a[19] | 0; h.sklv[1] = a[20] | 0; h.sklv[2] = a[21] | 0; }
    if (h.cds) { h.cds[0] = a[22] || 0; h.cds[1] = a[23] || 0; h.cds[2] = a[24] || 0; }
    var wasCraneR = (h.craneT || 0) > 0;
    h.craneCd = a[25] || 0; h.craneT = a[26] ? Math.max(0.6, h.craneT || 0) : 0;
    if (wasCraneR && !a[26] && h.alive && typeof craneEndFx === 'function') craneEndFx(h);
    h.daoCd = a[27] || 0;
    h.wasHuman = a[28] ? 1 : 0;
    if (a[29]) h.defR = a[29];
    if (a[30]) h.atkCd = a[30];
    if (a[31]) { h.cdMul = a[31]; h.baseCdMul = a[31]; }
    if (a.length > 32) h.deaths = a[32] | 0;      // v389 战绩栏（旧主机无此槽位时保持 0）
    if (a.length > 33) h.assists = a[33] | 0;
    h._buf = []; h._nx = h.x; h._ny = h.y; h._nxMoveAt = 0; h._px2 = h.x; h._py2 = h.y;
    h.atkTimer = 0; h.moved = false;
  });
  if (st.P) st.P.forEach(function (a, i) { var p = G.points[i]; if (p) { p.owner = a[0]; p.prog[0] = a[1]; p.prog[1] = a[2]; } });
  if (st.C) {
    G.creeps.length = 0;
    var maxId = G.cidSeq || 0;
    st.C.forEach(function (a) {
      var c = makeCreep(a[1], a[2], !!a[5]);
      c.cid = a[0] | 0; c.x = a[1]; c.y = a[2];
      c.hp = a[3]; c.maxHp = a[4] || a[3]; c.dead = false;
      if (c.cid > maxId) maxId = c.cid;
      G.creeps.push(c);
    });
    G.cidSeq = maxId;
  }
  if (st.T) {
    G.tokens.length = 0;
    st.T.forEach(function (a) { G.tokens.push({ x: a[0], y: a[1], v: a[2], tier: a[3], t: a[4] || 6, born: 1 }); });
  }
}
/* 房间里能重连的英雄（来自各主机的托管广播） */
function netOpenSeats() {
  var out = [];
  for (var k in NET.peers) {
    var p = NET.peers[k];
    if (!netAlive(p) || !p.bs || !p.bs.o) continue;
    p.bs.o.forEach(function (a) {
      out.push({ hostPid: k, seat: a[0] | 0, name: a[1] || '', hero: a[2] || '', gt: p.bs.gt || 0 });
    });
  }
  return out;
}
function hideRejoinPrompt() { var e = document.getElementById('rjBox'); if (e && e.parentNode) e.parentNode.removeChild(e); }
function showRejoinBox(it) {
  if (document.getElementById('rjBox')) return;
  var hn = (HERO_MAP[it.hero] && HERO_MAP[it.hero].name) || it.hero || '英雄';
  var el = document.createElement('div');
  el.id = 'rjBox';
  el.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:9000;' +
    'min-width:264px;max-width:86vw;padding:16px 18px;border-radius:14px;background:rgba(24,18,36,.97);' +
    'border:1px solid rgba(255,214,120,.45);box-shadow:0 14px 44px rgba(0,0,0,.6);color:#f4ecff;text-align:center';
  el.innerHTML = '<div style="font-size:15px;color:#ffd76b;margin-bottom:8px">对局还在进行</div>' +
    '<div style="font-size:13.5px;line-height:1.7;margin-bottom:14px">「' + roomEsc(it.name || '玩家') + '」（' +
    roomEsc(hn) + '）那一局还没结束，<br>要重连回去接着打吗？</div>' +
    '<div style="display:flex;gap:10px">' +
    '<b id="rjYes" style="flex:1;padding:9px 0;border-radius:10px;cursor:pointer;background:linear-gradient(180deg,#ffd76b,#e8a83a);color:#3a2600">重连</b>' +
    '<b id="rjNo" style="flex:1;padding:9px 0;border-radius:10px;cursor:pointer;background:rgba(255,255,255,.14);color:#e7def7">不用</b></div>';
  document.body.appendChild(el);
  var yes = document.getElementById('rjYes'), no = document.getElementById('rjNo');
  if (yes) yes.onclick = function () { hideRejoinPrompt(); netRejoin(it.hostPid); };
  if (no) no.onclick = function () { hideRejoinPrompt(); NET.rjSkip = 1; };
}
/* 自动重连已关闭：进房间不再自动弹「要不要重连」，也不自动回局。
   这里只负责给右上角「重连」按钮上灯：自己座位上还有没打完的局就亮起来，点一下才真的回局 */
function netRejoinOpen() {
  if (!ROOM || NET.battle) return null;
  /* 房间锁定时，只有本局座次表里的人才能重连，站边上的旁观者不行 */
  if (ROOM.lock && roomLockSelfSeat() < 0) return null;
  var open = netOpenSeats();
  for (var i = 0; i < open.length; i++) if (open[i].seat === NET.seat) return open[i];
  return null;
}
function rejoinCheck() {
  hideRejoinPrompt();
  var btn = document.getElementById('roomRejoin');
  if (!btn) return;
  if (NET.rjWait && Date.now() - NET.rjWait > 8000) NET.rjWait = 0;   // 请求石沉大海就解锁
  var mine = netRejoinOpen();
  btn.className = 'rRj' + ((mine || NET.rjWait) ? ' hot' : '');
  btn.textContent = NET.rjWait ? '重连中…' : '重连';
}
/* 点「重连」：① 连接断了先把服务器连回来；② 连上后找自己座位上没打完的局，找到就回局 */
function roomRejoinClick() {
  if (!ROOM) return;
  if (NET.battle) { toast('已经在对局中'); return; }
  if (NET.rjWait && Date.now() - NET.rjWait < 8000) { toast('正在重连，稍等…'); return; }
  if (!NET.conn) {
    NET.retry = 0; NET.bi = 0; NET.note = '正在重连服务器…'; NET.bk = ''; NET.topic = '';
    if (NET.client) { try { NET.client.end(true); } catch (e) {} }
    NET.client = null; NET.conn = false; NET.connecting = false;
    netNote();
    if (ROOM) roomLog('sys', '正在重连服务器…');
    netConnect();
    roomRejoinTry(8);            // 连上之后（最多等 8 拍）接着找对局
    return;
  }
  roomRejoinTry(0);
}
function roomRejoinTry(left) {
  if (!ROOM || NET.battle) return;
  if (!NET.conn) {
    if (left > 0) setTimeout(function () { roomRejoinTry(left - 1); }, 700);
    return;
  }
  var mine = netRejoinOpen();
  if (!mine) {
    /* 刚连上时对手的心跳（带托管名单）还没到，多等几拍再判死刑 */
    if (left > 0) { setTimeout(function () { roomRejoinTry(left - 1); }, 700); return; }
    toast('现在没有可以重连的对局');
    if (ROOM) roomLog('sys', '现在没有可以重连的对局');
    return;
  }
  var hn = (HERO_MAP[mine.hero] && HERO_MAP[mine.hero].name) || mine.hero || '英雄';
  if (ROOM) roomLog('sys', '重连回「' + (mine.name || '玩家') + '」（' + hn + '）那一局…');
  netRejoin(mine.hostPid);
}
function netRejoin(hostPid) {
  if (!ROOM || NET.battle || !hostPid) return;
  NET.rjWait = Date.now(); NET.rjHost = hostPid;
  if (ROOM) roomLog('sys', '正在重连回对局…');
  var o = { t: 'rj', seat: NET.seat, name: NET.name, hero: NET.hero, skin: NET.skin || '', to: hostPid };
  if (!netSendTo(o, hostPid)) netPub(o);
}
/* 收到主机的整局状态包：按原座位把战斗建起来再还原 */
function netTakeRejoin(m) {
  if (!m || !ROOM || NET.battle) return;
  if (!m.seats || m.seats.length !== 8 || !m.st) { toast('重连数据不完整'); NET.rjWait = 0; return; }
  NET.rjWait = 0;
  var hp = m.hostPid || m.pid;
  NET.seat = m.seat | 0;
  NET.away = false;
  var t0 = Date.now();
  NET.battle = { role: 'guest', hostPid: hp, t0: t0 };
  NET.ready = false;
  var mine = m.seats[NET.seat];
  if (mine && mine.hero && HERO_MAP[mine.hero]) { SAVE.main = mine.hero; try { persist(); } catch (e) {} }
  hideRejoinPrompt();
  if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
  ROOM.count = 0;
  try { SFX.skill(); } catch (e) {}
  startBattle({ seats: m.seats, mySeat: NET.seat, net: { role: 'guest', hostPid: hp, t0: t0 } });
  try { netStateApply(m.st); } catch (e) {}
  if (G && G.net) { G.net.snapAt = Date.now(); G.net.t0 = t0; }   /* 刚接上：给看门狗一个起点，别立刻又触发接管 */
  toast('已重连回对局');
  netToHost({ t: 'needstate' });
}
