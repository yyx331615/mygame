/* ============================================================
 * 夺桃像素版 · 功能模块：房间模式
 * 文件：js/room.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 6730–7314 行）
 * 说明：房间 UI、座位操作、人机增删、房主踢人、准备/倒计时/开局
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 房间模式（联网对战 · 唯一常驻房） ============ */
var ROOM = null;
var ROOM_TALK = ['准备好啦，开打！', '谁跟我一路？', '我走中路', '别抢我桃子', '这把稳了', '等我攒满桃子', '小心对面仙鹤', '来了来了', '我打野，别管我'];

function roomEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function roomHeroId() { return HERO_MAP[SAVE.main] ? SAVE.main : HEROES[0].id; }
/* 当前出战英雄选中的局内皮肤（无原版皮肤模型时退回默认） */
function roomSkinId() {
  var hid = roomHeroId();
  var s = (SAVE.skin && SAVE.skin[hid]) || 'default';
  if (s !== 'default' && !(typeof HERO_SKIN_BODY !== 'undefined' && HERO_SKIN_BODY[hid] && HERO_SKIN_BODY[hid][s])) s = 'default';
  return s;
}
var ROOM_KEY = 'daztao_room_v1';
function roomLoad() {
  try {
    var s = localStorage.getItem(ROOM_KEY);
    if (!s) return null;
    var o = JSON.parse(s);
    if (!o || o.v !== 1) return null;
    return o;
  } catch (e) { return null; }
}
/* 本地只存名字与座位；人机不落盘，进房一律空房间 */
function roomSave() {
  if (!NET.name) return;
  try {
    localStorage.setItem(ROOM_KEY, JSON.stringify({
      v: 1,
      uid: NET.uid || '',
      me: { name: NET.name, seat: NET.seat },
      bots: []
    }));
  } catch (e) {}
}
function roomPlayerName(old) {
  var n = (typeof SAVE !== 'undefined' && SAVE && typeof SAVE.playerName === 'string') ? cleanPlayerName(SAVE.playerName) : '';
  if (!n && old && old.me && old.me.name) n = String(old.me.name).trim();
  return n;
}
function roomRndName(used) {
  for (var k = 0; k < 300; k++) {
    var n = '玩家' + (100 + Math.floor(Math.random() * 900));
    if (!used[n]) { used[n] = 1; return n; }
  }
  return '玩家' + Math.floor(Math.random() * 1000);
}
function roomBotName(used) {
  for (var k = 0; k < 300; k++) {
    var n = '人机' + (100 + Math.floor(Math.random() * 900));
    if (!used[n]) { used[n] = 1; return n; }
  }
  return '人机' + Math.floor(Math.random() * 1000);
}

function enterRoom() {
  /* 全局只有一个房间：没有房间码，点联网对战就直接进这一间 */
  var old = roomLoad(), used = {}, myHero = roomHeroId();
  var myName = roomPlayerName(old) || roomRndName(used);
  used[myName] = 1;
  var mySeat = (old && old.me && typeof old.me.seat === 'number' && old.me.seat >= 0 && old.me.seat < 8) ? old.me.seat : 0;
  /* 设备身份：刷新/退后台后换会话 pid，但 uid 不变，锁定中的房间能把我认回原座位 */
  NET.uid = (old && old.uid) ? old.uid : ('u' + Math.random().toString(36).slice(2, 10));
  NET.name = myName; NET.hero = myHero; NET.skin = roomSkinId(); NET.seat = mySeat; NET.seatAt = Date.now(); NET.ready = false;
  try { NET.fabao = fabaoNetPayload(); } catch (e) { NET.fabao = []; }
  /* 进房间就是「没在打」：清掉可能残留的战斗态，否则 roomReadyCheck 会一直被 NET.battle 挡住 */
  NET.battle = null;
  NET.away = false;
  NET.rjSkip = 0; NET.rjWait = 0; NET.rjHost = '';
  hideRejoinPrompt();
  if (typeof G !== 'undefined' && G) { G.on = false; G.net = null; }

  /* 每次进房都是空房间：人机需要手动加，不自动恢复上次的 */
  NET.bots = [];
  NET.kickShadow = {};
  NET.rolePref = 'auto';
  NET.enterAt = Date.now();

  ROOM = { log: [], logTab: 'all', count: 0, timer: null, roomNo: 1, spawned: {}, lock: null, lockSeatMsg: '', lockSpecMsg: '', hostPid: '', hostEpoch: 0 };
  /* 兼容视图：seats 永远是"当前房间 8 个座位"的实时快照 */
  Object.defineProperty(ROOM, 'seats', { get: function () { return ROOM.lock ? roomLockSeatList() : netSeatList(); }, configurable: true });
  Object.defineProperty(ROOM, 'my', {
    get: function () { return NET.seat; },
    set: function (v) { NET.seat = v | 0; },
    configurable: true
  });
  go('room');
  var lg = document.getElementById('roomLog');
  roomLogClear(lg);
  var tabDefs = [['roomTabAll', 'all'], ['roomTabChat', 'chat'], ['roomTabSys', 'sys']];
  tabDefs.forEach(function (t) {
    var tb = document.getElementById(t[0]);
    if (tb) tb.onclick = function () { roomLogTab(t[1]); };
  });
  roomLogTab('all');
  roomLog('sys', '进入〔1号房〕，你是 ' + myName);
  try { MSLOG.log('room', '进入房间', { pid: NET.pid, name: myName, hero: NET.hero, seat: NET.seat, topic: NET.topic || '', bk: NET.bk || '' }); } catch (e) {}
  roomSave();
  var rjBtn = document.getElementById('roomRejoin');
  if (rjBtn) rjBtn.onclick = function () { roomRejoinClick(); };
  var drBtn = document.getElementById('roomDirect');
  if (drBtn) drBtn.onclick = function () { netCycleRole(); };
  netConnect();
  netNote();
  if (NET.conn) netHello();   /* 已连着服务器再进房：立刻报一次自己的状态，别让房间等下一拍心跳 */
  renderRoom();
}

function roomSend() {
  var inp = document.getElementById('roomInput');
  if (!inp || !ROOM) return;
  var v = (inp.value || '').trim();
  if (!v) return;
  inp.value = '';
  roomLog('me', v);
  netPub({ t: 'chat', txt: v.slice(0, 80), name: NET.name });
}

function roomMsgEl(m) {
  var d = document.createElement('div');
  d.className = 'msg ' + m.kind;
  if (m.kind === 'me') d.innerHTML = '<b>我：</b>' + roomEsc(m.txt);
  else if (m.kind === 'other') d.innerHTML = '<b>' + roomEsc(m.who) + '：</b>' + roomEsc(m.txt);
  else d.textContent = m.txt;
  return d;
}
function roomLogClear(el) {
  if (!el) return;
  try { el.innerHTML = ''; } catch (e) {}
  if (Array.isArray(el.children)) el.children.length = 0;   // 回归脚本的假 DOM：children 是普通数组
}
/* 系统信息（含直连结果提示）和玩家对话分开归类：全部 / 对话 / 系统 */
function roomLogIsChat(kind) { return kind === 'me' || kind === 'other'; }
function roomLogShow(m) {
  var tab = (ROOM && ROOM.logTab) || 'all';
  if (tab === 'all') return true;
  if (tab === 'chat') return roomLogIsChat(m.kind);
  return !roomLogIsChat(m.kind);
}
function roomLogRedraw() {
  var el = document.getElementById('roomLog');
  if (!el || !ROOM) return;
  roomLogClear(el);
  (ROOM.log || []).forEach(function (m) { if (roomLogShow(m)) el.appendChild(roomMsgEl(m)); });
  el.scrollTop = el.scrollHeight;
}
function roomLogTab(tab) {
  if (!ROOM) return;
  ROOM.logTab = (tab === 'chat' || tab === 'sys') ? tab : 'all';
  [['roomTabAll', 'all'], ['roomTabChat', 'chat'], ['roomTabSys', 'sys']].forEach(function (t) {
    var el = document.getElementById(t[0]);
    if (el && el.classList) el.classList.toggle('on', ROOM.logTab === t[1]);
  });
  roomLogRedraw();
}
function roomLog(kind, txt, who) {
  if (!ROOM) return;
  var m = { kind: kind, txt: txt, who: who || '' };
  ROOM.log.push(m);
  if (!roomLogShow(m)) return;
  var el = document.getElementById('roomLog');
  if (!el) return;
  el.appendChild(roomMsgEl(m));
  el.scrollTop = el.scrollHeight;
}

function roomLockPeerState(e) {
  if (!e || e.kind === 'm') return { offline: false };
  var selfSeat = roomLockSelfSeat();
  if (selfSeat === e.i) return { offline: !!NET.away };
  var p = null, bestAt = -1, k, q;
  /* 同一设备刷新/重开后会有新旧两个会话：取最新心跳的那个，别被还没过期的旧会话误判成离线 */
  if (e.uid) for (k in NET.peers) {
    q = NET.peers[k];
    if (netAlive(q) && q.uid === e.uid && (q.at || 0) > bestAt) { p = q; bestAt = q.at || 0; }
  }
  if (!p && e.pid && NET.peers[e.pid] && netAlive(NET.peers[e.pid])) p = NET.peers[e.pid];
  if (!p) for (k in NET.peers) {
    q = NET.peers[k];
    if (netAlive(q) && q.seat === e.i && q.name === e.name && (q.at || 0) > bestAt) { p = q; bestAt = q.at || 0; }
  }
  return { offline: !p || !!p.away };
}
function roomLockSeatList() {
  var out = [null, null, null, null, null, null, null, null], s = (ROOM.lock && ROOM.lock.s) || [], selfSeat = roomLockSelfSeat(), i;
  for (i = 0; i < 8; i++) {
    var e = s[i];
    if (!e) continue;
    var isM = e.kind === 'm', isMe = !isM && selfSeat === i;
    out[i] = {
      kind: isM ? 'm' : (isMe ? 'me' : 'p'), me: isMe, pid: e.pid, uid: e.uid,
      name: e.name, hero: e.hero, skin: e.skin || '', ready: false, locked: true,
      offline: roomLockPeerState(e).offline
    };
  }
  /* 空座位不锁：后来进房的玩家可以在这些空位先坐下、先准备，等本局结束后一起开下一局 */
  var hum = netHumans();
  for (i in hum) {
    var seat = +i;
    if (out[seat] || seat < 0 || seat > 7) continue;
    var h = hum[i];
    out[seat] = {
      kind: h.kind, me: !!h.me, pid: h.pid, uid: h.uid,
      name: h.name, hero: h.hero, skin: h.skin || '', ready: !!h.ready, locked: false, waiting: true, offline: false
    };
  }
  return out;
}
function renderRoom() {
  if (!ROOM) return;
  roomRoleButtonSync();
  var box = document.getElementById('roomSeats');
  if (!box) return;
  var locked = !!(ROOM.lock && ROOM.lock.s);
  var list = locked ? roomLockSeatList() : netSeatList();
  var lself = locked ? roomLockSelfSeat() : -1;
  var owner = netIsOwner();
  var html = '';
  list.forEach(function (s, i) {
    var team = i < 4 ? 'blue' : 'red';
    var isM = !!s && s.kind === 'm';
    var isMe = !!s && (s.kind === 'me' || !!s.me);
    var inGame = !!s && locked && !!s.locked;
    var offline = inGame && !!s.offline;
    var canKickHuman = owner && !!s && s.kind === 'p' && !isMe && !inGame;
    var kickOff = !(isM || canKickHuman);
    var btns = locked ? '' : ('<div class="snBtns">' +
      '<b class="add' + (s ? ' off' : '') + '" data-act="bot" data-i="' + i + '">人机</b>' +
      '<b class="kick' + (kickOff ? ' off' : '') + '" data-act="kick" data-i="' + i + '"' +
      (canKickHuman ? ' title="踢出玩家"' : (isM ? ' title="踢出人机"' : '')) + '>×</b>' +
      '</div>');
    if (s) {
      var cls = 'seat ' + team + (isMe ? ' me' : '') + ((!inGame && s.ready) ? ' rdy' : '') + (isM ? ' isM' : '') + (s.kind === 'p' ? ' isP' : '') +
        (inGame ? (offline ? ' off' : ' gaming') : '');
      var art = (typeof HERO_ART !== 'undefined' && HERO_ART[s.hero]) ? HERO_ART[s.hero] : '';
      var st;
      if (inGame) st = offline ? '离线中' : '游戏中...';
      else st = s.ready ? (isM ? '人机 · 已准备' : '已准备')
        : (ROOM.count > 0 && isMe ? '即将开始' : (isM ? '人机 · 等待' : (s.kind === 'p' ? '在线 · 未准备' : '等待准备')));
      html += '<div class="' + cls + '" data-i="' + i + '">' + btns +
        '<div class="ava">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
        '<div class="info"><div class="nm">' + roomEsc(s.name) + (isMe ? '<i class="meTag">我</i>' : '') + '</div>' +
        '<div class="st">' + st + '</div></div></div>';
    } else {
      html += '<div class="seat empty ' + team + '" data-i="' + i + '">' + btns +
        '<div class="ph">空位<br>点我入座</div></div>';
    }
  });
  box.innerHTML = html;
  Array.prototype.forEach.call(box.querySelectorAll('.seat'), function (el) {
    el.onclick = function () { netSeat(parseInt(el.getAttribute('data-i'), 10)); };
  });
  Array.prototype.forEach.call(box.querySelectorAll('.snBtns b'), function (b) {
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      var act = b.getAttribute('data-act'), i = parseInt(b.getAttribute('data-i'), 10);
      if (act === 'bot') netBotAdd(i); else netKick(i);
    };
  });
  var rb = document.getElementById('roomReady');
  if (rb) {
    if (locked && lself >= 0) { rb.textContent = '对局中'; rb.className = 'rBtn dis'; rb.disabled = true; }
    else {
      rb.disabled = false;
      if (ROOM.count > 0) { rb.textContent = '取消'; rb.className = 'rBtn on'; }
      else if (NET.ready) { rb.textContent = '取消准备'; rb.className = 'rBtn on'; }
      else { rb.textContent = '准备'; rb.className = 'rBtn'; }
    }
  }
  var lg = document.getElementById('roomLog');
  if (lg) lg.scrollTop = lg.scrollHeight;
  netNote();
}

function roomExit() {
  try { if (typeof vLiveStop === 'function') vLiveStop(true); } catch (e) {}
  try { MSLOG.log('room', '退出房间', { pid: NET.pid, seat: NET.seat }); MSLOG.autoSave(true); } catch (e) {}
  netPub({ t: 'bye', name: NET.name });
  if (NET.client) { try { NET.client.end(true); } catch (e) {} }
  NET.client = null; NET.conn = false; NET.connecting = false;
  if (NET.beatTimer) { clearInterval(NET.beatTimer); NET.beatTimer = 0; }
  if (ROOM) {
    roomSave();
    if (ROOM.timer) clearInterval(ROOM.timer);
    ROOM = null;
  }
  go('home');
}

/* ---------- 座位操作（联机版：先抢座、再加人机） ---------- */
function netSeat(i) {
  if (!ROOM) return;
  if (!(i >= 0 && i < 8)) return;
  if (i === NET.seat) { toast('你已经坐在这里了'); return; }
  /* 本局固定座位上的人不能换座；空座位不锁，后来玩家可以落座等下一局 */
  if (ROOM.lock && roomLockSelfSeat() >= 0) { toast('本局对战进行中，你的座位已固定'); return; }
  var list = netSeatList();
  if (list[i]) { toast('座位已被 ' + list[i].name + ' 占用'); return; }
  NET.seat = i; NET.ready = false; NET.seatAt = Date.now();
  netPub({ t: 'seat', seat: i, ts: NET.seatAt, ready: false, name: NET.name, hero: NET.hero, skin: NET.skin || '', fabao: NET.fabao || [] });
  roomLog('sys', '你入了' + (i < 4 ? '蓝方' : '红方') + '第 ' + ((i % 4) + 1) + ' 个座位' + (ROOM.lock ? '，等本局结束后一起开下一局' : ''));
  try { MSLOG.log('room', '入座', { seat: i, hero: NET.hero, player: NET.name }); } catch (e) {}
  roomSave(); renderRoom(); roomReadyCheck();
}
/* 收到别人广播的人机名单：并集合入（只增不删，删靠 botsKick 增量），
   这样后端晚进来的人也能补齐，不会被谁的“空名单”清掉 */
function netBotsTake(m) {
  if (!Array.isArray(m.list)) return;
  if (m.nm && m.nm === NET.name) return;            // 自己的另一个窗口（幽灵会话）
  if (!m.botAt) return;                             // 老版本客户端广播没有时间戳，忽略
  if (!ROOM) return;
  var list = netSeatList(), ch = 0;
  m.list.forEach(function (b) {
    if (!b || !(b.i >= 0 && b.i < 8)) return;
    if (NET.bots.some(function (x) { return x.i === b.i; })) return;
    if (list[b.i]) return;
    NET.bots.push({ i: b.i, name: b.name, hero: b.hero }); ch++;
  });
  if (!ch) return;
  NET.bots.sort(function (a, c) { return a.i - c.i; });
  renderRoom(); roomReadyCheck();
}
function netBotsPub() {
  netPub({ t: 'bots', list: NET.bots, nm: NET.name, botAt: Date.now() });
  if (ROOM) { renderRoom(); roomReadyCheck(); }
}
function netBotAdd(i) {
  if (!ROOM) return;
  if (ROOM.lock) { toast('本局对战进行中，房间已锁定'); return; }
  if (!(i >= 0 && i < 8)) return;
  var list = netSeatList();
  if (list[i]) { toast(list[i].kind === 'm' ? '这个座位已经有人机了' : '这个座位已经有人了'); return; }
  var used = {}; list.forEach(function (s) { if (s) used[s.name] = 1; });
  var myHero = NET.hero || roomHeroId();
  var pool = HEROES.map(function (h) { return h.id; }).filter(function (id) { return id !== myHero; });
  var b = { i: i, name: roomBotName(used), hero: pool[Math.floor(Math.random() * pool.length)] || 'ouyi' };
  NET.bots.push(b);
  NET.bots.sort(function (a, c) { return a.i - c.i; });
  SFX.skill();
  roomLog('sys', '加了一个人机，坐进' + (i < 4 ? '蓝方' : '红方') + '第 ' + ((i % 4) + 1) + ' 位');
  roomSave();
  netPub({ t: 'botsAdd', b: b, nm: NET.name, botAt: Date.now() });
  renderRoom(); roomReadyCheck();
}
/* 别人加的人机：各自并集合入（不再只由房主合并，房主换人也不会丢） */
function netBotsAddTake(m) {
  if (!m || !m.b || !(m.b.i >= 0 && m.b.i < 8)) return;
  if (m.nm && m.nm === NET.name) return;
  if (NET.bots.some(function (x) { return x.i === m.b.i; })) return;
  var list = netSeatList();
  if (list[m.b.i]) return;
  NET.bots.push({ i: m.b.i, name: m.b.name, hero: m.b.hero });
  NET.bots.sort(function (a, c) { return a.i - c.i; });
  roomSave();
  if (ROOM) { renderRoom(); roomReadyCheck(); }
}
function netKick(i) {
  if (!ROOM) return;
  if (ROOM.lock) { toast('本局对战进行中，房间已锁定'); return; }
  if (!(i >= 0 && i < 8)) return;
  var list = netSeatList(), s = list[i];
  if (!s) { toast('这个座位没有人机'); return; }
  if (s.kind === 'm') {
    var k = -1;
    NET.bots.forEach(function (b, n) { if (b.i === i) k = n; });
    if (k < 0) { toast('这个座位没有人机'); return; }
    var nm = NET.bots[k].name;
    NET.bots.splice(k, 1);
    roomLog('sys', nm + ' 被踢出了房间');
    roomSave();
    netPub({ t: 'botsKick', i: i, nm: NET.name });
    renderRoom(); roomReadyCheck();
    return;
  }
  /* 真人玩家：只有当前房主能踢，且不能踢自己（人机沿用原逻辑不受影响） */
  if (s.me) { toast('不能踢出自己'); return; }
  if (!netIsOwner()) { toast('只有房主可以踢出玩家'); return; }
  if (!s.pid && !s.uid) { toast('找不到这个玩家'); return; }
  var tn = s.name || '玩家';
  netKickShadowAdd(s.pid, s.uid, tn);
  netKickDropPeer(s.pid, s.uid);
  roomLog('sys', tn + ' 被房主踢出了房间');
  try { MSLOG.log('room', '房主踢出玩家', { tp: s.pid, tu: s.uid || '', name: tn, seat: i }); } catch (e) {}
  var ko = { t: 'kick', tp: s.pid, tu: s.uid || '', tn: tn, nm: NET.name };
  if (ROOM.hostPid) { ko.mh = ROOM.hostPid; ko.he = ROOM.hostEpoch | 0; }
  netPub(ko);
  ROOM.kickResendAt = Date.now();
  try { if (typeof SFX !== 'undefined' && SFX && SFX.pick) SFX.pick(); } catch (e) {}
  renderRoom(); roomReadyCheck();
}
/* 被房主踢出后各端短暂屏蔽该玩家的心跳，避免还没离场的旧心跳把座位顶回来 */
function netKickShadowKeyPid(pid) { return 'p:' + String(pid || ''); }
function netKickShadowKeyUid(uid) { return 'u:' + String(uid || ''); }
function netKickShadowAdd(pid, uid, name) {
  if (!pid && !uid) return;
  NET.kickShadow = NET.kickShadow || {};
  var now = Date.now(), e = { pid: pid || '', uid: uid || '', name: name || '', at: now };
  if (pid) NET.kickShadow[netKickShadowKeyPid(pid)] = e;
  if (uid) NET.kickShadow[netKickShadowKeyUid(uid)] = e;
}
function netKickShadowGet(pid, uid) {
  var ks = NET.kickShadow;
  if (!ks) return null;
  var now = Date.now(), k, e, hit = null, dead = [];
  for (k in ks) {
    e = ks[k];
    if (!e || now - (e.at || 0) > 10500) { dead.push(k); continue; }
    if ((pid && e.pid && e.pid === pid) || (uid && e.uid && e.uid === uid)) hit = e;
  }
  for (var j = 0; j < dead.length; j++) delete ks[dead[j]];
  return hit || null;
}
function netKickShadowClear(pid, uid) {
  var ks = NET.kickShadow;
  if (!ks) return;
  for (var k in ks) {
    var e = ks[k];
    if (!e) continue;
    if ((pid && (k === netKickShadowKeyPid(pid) || e.pid === pid)) ||
        (uid && (k === netKickShadowKeyUid(uid) || e.uid === uid))) delete ks[k];
  }
}
function netKickDropPeer(pid, uid) {
  var removed = null, k, p;
  for (k in NET.peers) {
    p = NET.peers[k];
    if ((pid && k === pid) || (uid && p && p.uid === uid)) {
      if (!removed) removed = { pid: k, name: (p && p.name) || '' };
      delete NET.peers[k];
      if (typeof RTC !== 'undefined' && RTC.dc && RTC.dc[k] && !(typeof rtcOpenDc === 'function' && rtcOpenDc(k))) {
        try { RTC.dc[k].close(); } catch (e) {}
      }
    }
  }
  return removed;
}
/* 房主踢出真人玩家的广播处理：目标本人退出房间；其他端立即清掉该座位 */
function netKickTake(m) {
  if (!ROOM || !m) return;
  var tp = String(m.tp || ''), tu = String(m.tu || '');
  if (!tp && !tu) return;
  if (m.pid !== netRoomHostPid()) return;
  var tn = String(m.tn || '玩家').slice(0, 24);
  if ((tp && tp === NET.pid) || (tu && tu === NET.uid)) {
    try { MSLOG.log('room', '被房主踢出房间', { pid: NET.pid, seat: NET.seat, host: m.pid }); } catch (e) {}
    try { toast('你已被房主踢出房间'); } catch (e) {}
    roomExit();
    return;
  }
  var wasShadowed = !!netKickShadowGet(tp, tu);
  var was = netKickDropPeer(tp, tu);
  if (!tn && was && was.name) tn = was.name;
  netKickShadowAdd(tp, tu, tn);
  if (!wasShadowed) roomLog('sys', tn + ' 被房主踢出了房间');
  renderRoom(); roomReadyCheck();
}
function netBotsKickTake(m) {
  if (!m) return;
  if (m.nm && m.nm === NET.name) return;
  var i = m.i | 0, k = -1;
  NET.bots.forEach(function (b, n) { if (b.i === i) k = n; });
  if (k >= 0) { NET.bots.splice(k, 1); if (ROOM) { renderRoom(); roomReadyCheck(); } }
}

/* ---------- 准备 / 倒计时 / 开局 ---------- */
function netReady(on) {
  if (!ROOM) return;
  /* 本局固定座次里的玩家要先打完/重连本局；空位上等待的后来玩家可以提前准备下一局 */
  if (ROOM.lock && roomLockSelfSeat() >= 0) { toast('本局对战进行中，请等待本局结束'); return; }
  if (NET.seat < 0) { toast('先点一个空位坐下'); return; }
  const wantReady = (on === undefined) ? !NET.ready : !!on;
  if (wantReady && !heroOwned(NET.hero || SAVE.main)) {
    toast('请先购买所选英雄');
    return;
  }
  NET.ready = wantReady;
  netPub({ t: 'ready', ready: NET.ready, seat: NET.seat });
  try { MSLOG.log('room', '准备状态', { ready: NET.ready, seat: NET.seat }); } catch (e) {}
  roomLog('sys', NET.ready ? (ROOM.lock ? '你已准备，等本局结束后一起开下一局' : '你已准备') : '你取消了准备');
  if (NET.ready && !ROOM.lock && netSeatList().filter(Boolean).length < 2) toast('房间里只有你，先加几个人机才能开局');
  renderRoom(); roomReadyCheck();
}
function roomReadyCheck() {
  if (!ROOM || NET.battle || NET.away || ROOM.lock) return;
  var list = netSeatList(), hum = netHumans(), i, k, cnt = 0, all = true;
  for (i = 0; i < 8; i++) if (list[i]) cnt++;
  for (k in hum) { if (!hum[k].ready) all = false; }
  var canStart = all && cnt >= 2 && !!hum[NET.seat] && hum[NET.seat].ready;
  /* 还有人在打上一局：这局没散场，房间不许开新的一轮（两个人都不在对局里才能重开） */
  for (k in NET.peers) if (netAlive(NET.peers[k]) && NET.peers[k].g) canStart = false;
  /* 房里有旧版本客户端（快照协议对不上）：这一局不开，提示对方刷新页面更新 */
  var olds = netOldPeers();
  if (olds.length && canStart) {
    canStart = false;
    var vnow = Date.now();
    if (vnow - (NET._verHintAt || 0) > 5000) {
      NET._verHintAt = vnow;
      var vtxt = '有玩家版本过旧(v' + ((olds[0].v | 0) || '?') + ')，请对方刷新页面更新到 v' + BUILD + ' 再开局';
      toast(vtxt); roomLog('sys', vtxt);
      try { MSLOG.log('room', '版本不一致阻止开局', { old: olds[0].v | 0, build: BUILD }); } catch (e) {}
    }
  }
  if (!netIsOwner()) return;
  if (canStart) {
    if (ROOM.count > 0) return;
    netPub({ t: 'cd', n: 3 });
    roomCountdown(3, true);
  } else if (ROOM.count > 0) {
    ROOM.count = 0;
    if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
    netPub({ t: 'cd', n: 0 });
    roomLog('sys', '有人取消准备，倒计时取消');
    renderRoom();
  }
}
function roomCountdown(n, mine) {
  if (!ROOM) return;
  if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
  if (!(n > 0)) { ROOM.count = 0; renderRoom(); return; }
  ROOM.count = n;
  /* v365：倒计时 3 秒内先预热本局英雄与战斗贴图（双方都做；正式开局若尚未完成由 startBattle 等完） */
  try {
    if (typeof prewarmBattleArt === 'function') {
      var ps = netSeatList(), pp = [];
      for (var pi = 0; pi < ps.length; pi++) if (ps[pi] && ps[pi].hero) pp.push([ps[pi].hero, ps[pi].skin || 'default']);
      if (pp.length) prewarmBattleArt(pp);
    }
  } catch (e) {}
  renderRoom();
  roomLog('sys', '倒计时 ' + n);
  ROOM.timer = setInterval(function () {
    if (!ROOM) return;
    ROOM.count--;
    if (ROOM.count <= 0) {
      ROOM.count = 0;
      if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
      renderRoom();
      if (mine) netBeginHost();
    } else { roomLog('sys', '倒计时 ' + ROOM.count); renderRoom(); }
  }, 1000);
}
function netBeginHost() {
  if (!ROOM || !netIsOwner() || NET.battle || ROOM.lock) return;
  var list = netSeatList(), hostPid = netHostPid(), i;
  /* 不再自动补人机：座位上有几个人就打几个人（双方各自加的人机一并计入） */
  var seats = list.map(function (s) { return s ? { name: s.name, hero: s.hero, skin: s.skin || '', fabao: Array.isArray(s.fabao) ? s.fabao.slice(0, 5) : [], kind: s.kind, pid: s.pid || null, uid: s.uid || '' } : null; });
  var lead = 900;                       // 距开局的相对毫秒数；不能用绝对时间戳，跨设备时钟差会让从机一直等在“开局前”
  var t0 = Date.now() + lead;
  var lockId = hostPid + ':' + t0 + ':' + NET.pid;
  try { MSLOG.log('room', '房主发起开局', { hostPid: hostPid, count: seats.filter(Boolean).length, seats: seats.map(function (s) { return s ? (s.name + '/' + s.hero + '/' + s.kind + (s.pid ? '/' + String(s.pid).slice(-4) : '')) : null; }) }); } catch (e) {}
  netPub({ t: 'begin', seats: seats, hostPid: hostPid, t0: t0, lead: lead, lockId: lockId });
  netBegin({ seats: seats, hostPid: hostPid, t0: t0, lead: lead, lockId: lockId });
}
function netBegin(m) {
  if (!m || !m.seats || NET.battle || !ROOM) return;
  /* 已经退回主页（不在房间里）的人不该被别人的开局拽进战斗 */
  if (NET.away) return;
  if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
  ROOM.count = 0;
  var seats = m.seats.map(function (s) { return s ? { name: s.name, hero: s.hero, skin: s.skin || '', fabao: Array.isArray(s.fabao) ? s.fabao.slice(0, 5) : [], kind: s.kind, pid: s.pid || null, uid: s.uid || '' } : null; });
  var hostPid = m.hostPid || netHostPid();
  /* 开局延迟按本机时钟算：远端时钟和本机可能差很多，直接用对端的绝对 t0 会卡在开局倒计时里 */
  var t0 = m.lead != null ? (Date.now() + Math.max(0, +m.lead || 0)) : (m.t0 || (Date.now() + 600));
  /* v224：对局日志的配对锚点用房主广播的绝对开局时刻 m.t0（两端拿到的是同一个数），
     不用本机算的倒计时 t0（各设备时钟/网络延迟不同，主从会差几百毫秒甚至跨秒） */
  var logAnchor = (+m.t0) || t0;
  NET.battle = { role: (hostPid === NET.pid) ? 'host' : 'guest', hostPid: hostPid, t0: t0, anchor: logAnchor };
  try { MSLOG.log('battle', '开局指令', { role: NET.battle.role, hostPid: hostPid, myPid: NET.pid, mySeat: NET.seat, lead: m.lead,
    seats: seats.map(function (s) { return s ? (s.name + '/' + s.hero + '/' + s.kind + (s.pid ? '/' + String(s.pid).slice(-4) : '')) : null; }) }); } catch (e) {}
  /* 开局即锁房：把本局 8 个固定座次（含人机）记下来，之后谁离线/谁进出都不改这张表 */
  var lockId = m.lockId || (hostPid + ':' + (m.t0 || t0));
  ROOM.lock = netLockBuild(seats, lockId, hostPid);
  ROOM.hostPid = hostPid;
  ROOM.hostEpoch = Math.max(ROOM.hostEpoch | 0, 1);
  ROOM.lockSeatMsg = ''; ROOM.lockSpecMsg = '';
  roomLockRebindSelf();
  NET.ready = false;
  roomSave();
  SFX.skill();
  try {
    if (typeof prewarmBattleArt === 'function') {
      var pp2 = [];
      for (var pj = 0; pj < seats.length; pj++) if (seats[pj] && seats[pj].hero) pp2.push([seats[pj].hero, seats[pj].skin || 'default']);
      if (pp2.length) prewarmBattleArt(pp2);
    }
  } catch (e) {}
  startBattle({ seats: seats, mySeat: NET.seat, net: { role: NET.battle.role, hostPid: hostPid, t0: NET.battle.t0, logT0: logAnchor, lockId: lockId } });
}

/* 旧接口兼容（回归脚本与老调用点） */
function roomSeatClick(i) { netSeat(i); }
function roomSeatAct(act, i) { if (act === 'bot') netBotAdd(i); else netKick(i); }
function roomToggleReady() { netReady(); }
function roomCheckStart() { roomReadyCheck(); }
function roomScheduleBots() { /* 人机由房间统一准备，不再单独排定时器 */ }

