/* ============================================================
 * 夺桃像素版 · 功能模块：战斗同步：输入层
 * 文件：js/sync-input.js
 * 最后修改：v352（BUILD 352 / 1.9.162，2026-12-22）
 * 本版本改动：v352 按参数表同步英雄/法宝与流沙河机制；新增蓄力技能转圈冷却指针
 * 说明：投降退场与主机处理、托管收回、远端真人输入驱动、技能/符文出手事件广播与从机重放
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 战斗同步（主机权威 · 输入上行 · 快照约 9Hz） ============ */
function netSeatHero(seat) {
  if (!G || !G.heroes) return null;
  for (let i = 0; i < G.heroes.length; i++) if (G.heroes[i].seat === seat) return G.heroes[i];
  return null;
}
function netHeroByPid(pid) {
  if (!G || !G.heroes || !pid) return null;
  for (let i = 0; i < G.heroes.length; i++) if (G.heroes[i].netPid === pid) return G.heroes[i];
  return null;
}
/* v290 投降退场：不删英雄（结算列表/尸体表现仍在），但永久关闭复活与 AI 接管 */
const SURRENDER_RESPAWN_T = 99999;
function netActiveHumanHeroes() {
  if (!G || !G.heroes) return [];
  return G.heroes.filter(h => h && !h.surrendered && (h.isPlayer || h.wasHuman || h.netPid));
}
function netMarkHeroSurrendered(h, name) {
  if (!h || h.surrendered) return false;
  h.surrendered = true;
  h.alive = false;
  h.dead = true;
  h.hp = 0;
  h.respawnT = SURRENDER_RESPAWN_T;
  h.in = null;
  h.rx = null;
  h.atkReq = 0;
  h.aiP = null;
  if (name) h.name = name;
  try { clearHeroState(h); } catch (e) {}
  if (typeof h.x === 'number') {
    h.deathX = h.x; h.deathY = h.y; h.dieT = 0; h._dieDust = 0;
    h.deathFace = h.face || 1; h.deathFallDir = -(h.face || 1);
    G.fx.push({ x: h.x, y: h.y - 56, txt: (h.name || '玩家') + ' 投降退场', t: 1.8, col: '#ffb0a8' });
  }
  try {
    MSLOG.log('battle', '玩家投降退场', { who: h.name || '', pid: h.netPid || '', team: h.team,
      t: Math.round((G.t || 0) * 10) / 10, q: G.net ? (G.net.role === 'host' ? (G.net.qSeq | 0) : (G.net.q | 0)) : 0 });
  } catch (e) {}
  return true;
}
/* 主机处理投降：广播退场；若场上只剩一名真人玩家，由主机统一给出胜利终局 */
function netHostSurrender(pid, name) {
  if (!G || G.over) return;
  let h = netHeroByPid(pid);
  if (!h && (!G.net || pid === NET.pid)) h = G.heroes[0];
  if (!h) return;
  const isSelf = h.isPlayer || pid === NET.pid;
  netMarkHeroSurrendered(h, name);
  if (G.net && G.net.role === 'host') {
    try { netToGuests({ t: 'ev', k: 'surrender', spid: pid || h.netPid || '', name: h.name || '' }); } catch (e) {}
  }
  const remain = netActiveHumanHeroes();
  if (remain.length <= 1) {
    const winTeam = remain[0] ? remain[0].team : (h.team === 0 ? 1 : 0);
    endBattle(winTeam, isSelf ? 'surrender' : 'lastAlive', { forceLoss: isSelf });
  } else if (isSelf) {
    /* 还有其他玩家：投降者只在本机出失败结算，不把整局广播成结束；主机退出后仍走原有迁移 */
    endBattle(-1, 'surrender', { localOnly: !!(G.net && G.net.role === 'host'), forceLoss: true });
  }
}
/* 玩家点确认投降：从机先请求主机权威处理，同时本机立即按失败结算，避免等待网络 */
function surrenderBattle() {
  if (!G || !G.on || G.over) return;
  try { MSLOG.log('battle', '确认投降', { role: G.net ? G.net.role : '单机', t: Math.round((G.t || 0) * 10) / 10 }); } catch (e) {}
  if (G.net && G.net.role === 'guest') {
    const msg = { t: 'ev', k: 'surrender', pid: NET.pid, name: NET.name };
    try {
      const hp = G.net.hostPid;
      if (hp && !netSendTo(msg, hp)) netPub(msg);
      else if (!hp) netPub(msg);
    } catch (e) {}
    endBattle(-1, 'surrender', { localOnly: true, forceLoss: true });
  } else {
    netHostSurrender(NET.pid, NET.name);
  }
}
/* 托管中的英雄：原主人真的操作了就立刻还给他（站着不动发的空输入包不算操作） */
function netReclaim(pid) {
  if (!pid || !G || !G.heroes) return null;
  for (let i = 0; i < G.heroes.length; i++) {
    const qh = G.heroes[i];
    if (!qh.orphanPid || qh.orphanPid !== pid) continue;
    qh.netPid = pid; qh.orphanPid = null;
    qh.in = null; qh.rx = null; qh.atkReq = 0; qh.aiP = null;
    qh.inAt = Date.now(); qh.stillAt = Date.now();
    G.fx.push({ x: qh.x, y: qh.y - 56, txt: (qh.name || '玩家') + ' 已恢复操作', t: 1.4, col: '#bfe8c0' });
    return qh;
  }
  return null;
}
function netBattleMsg(m) {
  if (!G || !G.net) return false;
  if (m.t === 'snap') { if (G.net.role === 'guest') netSnapApply(m); return true; }
  if (m.t === 'vcast') { if (G.net.role === 'guest') netVcastOnce(m); return true; }
  if (m.t === 'castAck') { if (G.net.role === 'guest') netCastAckTake(m); return true; }
  if (m.t === 'ev') {
    if (m.k === 'over' && G.net.role === 'guest' && !G.over) endBattle(m.w === -2 ? -1 : m.w, m.r || 'end');
    if (m.k === 'surrender') {
      const surrenderPid = m.spid || m.pid;
      if (G.net.role === 'host') netHostSurrender(surrenderPid, m.name);
      else netMarkHeroSurrendered(netHeroByPid(surrenderPid), m.name);
      return true;
    }
    /* 有人退出对局：整局不中止。留下的人继续打，走掉的那位英雄交人机托管；
       走的是主机，则由这一侧接管主机（主机迁移） */
    if (m.k === 'leave') {
      if (G.net.role === 'host') {
        var lh = netHeroByPid(m.pid);
        if (lh && lh.surrendered) {
          lh.netPid = null; lh.in = null; lh.atkReq = 0; lh.inAt = 0; lh.aiP = null;
        } else if (lh && !lh.isPlayer) {
          lh.netPid = null; lh.in = null; lh.atkReq = 0; lh.inAt = 0; lh.aiP = null;
          G.fx.push({ x: lh.x, y: lh.y - 56, txt: (lh.name || '对手') + ' 离开 · 人机托管', t: 1.6, col: '#ffb0b0' });
        }
      } else if (m.pid === G.net.hostPid) netHostGone(m.pid);
    }
    if (m.k === 'abort' && G.net.role === 'guest' && !G.over) {
      toast('主机退出了对局');
      endBattle(-1);
    }
    return true;
  }
  /* 掉线的玩家要回来：把那个 AI 托管的英雄交还给他，并打包整局状态发过去 */
  if (m.t === 'rj') {
    if (G.net.role !== 'host') return true;
    var rh = null;
    if (G.over) {
      var no0 = { t: 'rjno', to: m.pid, r: '这一局已经结束' };
      if (!netSendTo(no0, m.pid)) netPub(no0);
      return true;
    }
    var rh0 = netSeatHero(m.seat | 0);
    if (rh0 && !rh0.isPlayer && rh0.wasHuman && !rh0.netPid) rh = rh0;
    if (!rh) G.heroes.forEach(function (x) {
      if (rh || x.isPlayer || !x.wasHuman || x.netPid) return;
      if (m.name && x.name === m.name) rh = x;
    });
    if (!rh) {
      var no1 = { t: 'rjno', to: m.pid, r: '没有可以重连的英雄' };
      if (!netSendTo(no1, m.pid)) netPub(no1);
      return true;
    }
    rh.netPid = m.pid; rh.in = { mx: 0, my: 0 }; rh.inAt = Date.now(); rh.aiP = null;
    rh.rx = rh.x; rh.ry = rh.y; rh.rxAt = Date.now();
    if (m.name) rh.name = m.name;
    G.fx.push({ x: rh.x, y: rh.y - 56, txt: (m.name || '玩家') + ' 重连归队', t: 1.8, col: '#9dffb0' });
    var ok = { t: 'rjok', to: m.pid, seat: rh.seat | 0, hostPid: NET.pid, seats: netSeatPack(), st: netStatePack() };
    if (!netSendTo(ok, m.pid)) netPub(ok);
    netSnapSend(true);
    return true;
  }
  if (G.net.role !== 'host') return false;
  if (m.t === 'sk') {
    /* 从机点技能树：主机这边真加，然后立刻回一帧快照（从机的本地加点被这一帧确认） */
    const h = netHeroByPid(m.pid);
    if (h && spendPoint(h, m.i | 0)) netSnapSend(true);
    return true;
  }
  if (m.t === 'in') {
    let h = netHeroByPid(m.pid);
    if (!h) {
      /* 被托管了：只有真的动了（方向有量 / 按了普攻）才立刻夺回，
         否则站着不动的空包会一帧就把托管撤销，托管根本没意义 */
      const moved = (Math.abs(+m.mx || 0) + Math.abs(+m.my || 0)) > 0.15 || m.atk;
      if (moved) h = netReclaim(m.pid);
      if (!h) return true;
    }
    h.in = { mx: +m.mx || 0, my: +m.my || 0 };
    h.inAt = Date.now();
    if (typeof m.x === 'number' && typeof m.y === 'number') {
      h.rx = m.x; h.ry = m.y; h.rxAt = Date.now();
      if (m.face) h.face = m.face;
    }
    if (m.atk) h.atkReq = 1;
    return true;
  }
  if (m.t === 'atk') { const h = netHeroByPid(m.pid) || netReclaim(m.pid); if (h) { h.atkReq = 1; netSnapSend(true); } return true; }
  if (m.t === 'cast') return netHostCast(m);
  if (m.t === 'needstate') { netSnapSend(true); return true; }
  return false;
}
/* 主机：远端真人的英雄由他的输入驱动 + 位置用他自己上报的权威坐标校正 */
function netRemoteDrive(h, dt) {
  const now = Date.now();
  /* 英雄「原地静止」累计 20 秒 → 交给人机托管（站着不动但连接还好的玩家也会被接管）。
     静止按真实输入算，不按「有没有收到包」算：切后台/断流时输入停更，同样会走这条路 */
  if (h.in && now - (h.inAt || 0) < 900 && (Math.abs(h.in.mx) + Math.abs(h.in.my)) > 0.15) h.stillAt = now;
  if (!h.stillAt) h.stillAt = now;
  if (now - h.stillAt > 20000) {
    h.orphanPid = h.netPid;
    h.netPid = null; h.in = null; h.atkReq = 0;
    G.fx.push({ x: h.x, y: h.y - 56, txt: (h.name || '玩家') + ' 静止20秒 · 交给人机', t: 1.6, col: '#ffd9a0' });
    return;
  }
  if (h.in && now - (h.inAt || 0) < 900) moveHero(h, h.in.mx, h.in.my, dt);
  /* v295 主机权威位移宽限：嫦娥奔月是瞬时落点，从机回传的还是位移前旧坐标，
     位移后短时间内不能用 rx 回追，否则主机会把人从落点往回拽（瞬移过去又弹回）。
     dash/冲刺/飞翔/追击等持续位移期间同理；从机吸附新锚点并回传后自动恢复校正。
     输入移动（上面的 moveHero）不受影响，只跳过“按旧 rx 纠位置”这一段。 */
  const hostMoveLock = (h.dashT > 0 || h.huntT > 0 ||
    (typeof heroFlying === 'function' && heroFlying(h)) ||
    now < (h.netMoveGraceUntil || 0));
  if (h.rx != null && now - (h.rxAt || 0) < 1500 && !hostMoveLock) {
    const d = Math.hypot(h.x - h.rx, h.y - h.ry);
    /* 只有真瞬移（大于 400px：冲刺/刀意突袭/复活）才硬跳；其余按 400px/s 追。
       以前 150px 就吸附，等于把从机卡住时上报的死坐标当成权威，两边一起钉在原地 */
    if (d > 400) { h.x = h.rx; h.y = h.ry; }
    else if (d > 6) {
      const k = Math.max(0.10, Math.min(1, 220 * dt / d));
      const tx = h.x + (h.rx - h.x) * k, ty = h.y + (h.ry - h.y) * k;
      /* 追的位置也必须站得住：往砖台里纠就会和 solidPush 对着顶，画面上就是从机原地抖。
         仙鹤/天眼/飞翔冲刺例外：飞行中可以压到砖台上方，这里必须照样跟过去，否则主机会把轨迹拉回墙边 */
      if (heroFlying(h)) { h.x = tx; h.y = ty; }
      else if (wallPen(tx, ty) <= 0) { h.x = tx; h.y = ty; }
      else if (wallPen(tx, h.y) <= 0) h.x = tx;
      else if (wallPen(h.x, ty) <= 0) h.y = ty;
    }
  }
  if (h.atkReq) { h.atkReq = 0; if (h.alive) manualAttackFor(h); }
  unstickHero(h, dt, !!h.in && (Math.abs(h.in.mx) + Math.abs(h.in.my)) > 0.15);
}
/* 主机：技能/符文/仙鹤真的出手了，就把「哪个座位、放了哪个、朝哪」发给从机
   从机用同一套 resolveSkill/useRune 在本地重放一遍表现（伤害被 hurt 拦掉）。
   v220：出手事件带递增 id 记进 vcRing（保留 500ms），随快照重发 —— 单发那条丢了也不丢演出；
   从机按 id 去重（netVcastOnce），同一条到达两次只播一次 */
function netVcast(h, i, ax, ay, kind, rn) {
  if (!G || !G.net || G.net.role !== 'host' || G.visCast) return;
  let seat = -1;
  for (let k = 0; k < G.heroes.length; k++) {
    if (G.heroes[k] === h) { seat = (G.heroes[k].seat == null ? k : G.heroes[k].seat); break; }
  }
  if (seat < 0) return;
  G.net.vcSeq = (G.net.vcSeq || 0) + 1;
  const kk = G.net.vcSeq;
  const o = { t: 'vcast', k: kk, s: seat, i: i | 0, ax: Math.round(ax), ay: Math.round(ay) };
  if (kind === 'rune') { o.vk = 'rune'; o.rn = rn || ''; }
  else if (kind === 'crane') o.vk = 'crane';
  /* v392 共鸣·白牙象戟：普攻替换为直线连击，从机回放剑气表现（伤害由主机结算） */
  else if (kind === 'baiya') o.vk = 'baiya';
  /* v392 共鸣法宝客机表现：银龙双刃第 6 次施法双旋 / 两刃三尖刀溅射环（伤害仍由主机 hurt 结算） */
  else if (kind === 'ylspin') o.vk = 'ylspin';
  else if (kind === 'ldsplash') o.vk = 'ldsplash';
  const ring = G.net.vcRing || (G.net.vcRing = []);
  ring.push({ k: kk, at: Date.now(), o: o });
  netToGuests(o);
}
/* 从机：出手事件只播一次（直达 vcast 与快照重发谁先到算谁） */
function netVcastOnce(m) {
  if (!m) return;
  const k = m.k | 0;
  if (k && k <= (G.net.vcMax || 0)) return;
  if (k) G.net.vcMax = k;
  netVcastApply(m);
}
/* 从机：把主机的这次出手在本地重放（只出画面/音效）。
   落点类技能会临时改英雄坐标来算位置，回放完把坐标/血量/符文/增益全部还原，
   位置永远以主机快照为准，不会被回放带跑 */
function netVcastApply(m) {
  if (!G || !G.net || G.net.role !== 'guest' || G.over) return;
  const h = netSeatHero(m.s | 0);
  if (!h) return;
  const keep = G.heroes.map(x => ({ x: x.x, y: x.y, face: x.face, rune: x.rune, hp: x.hp,
    dashT: x.dashT, huntT: x.huntT, castT: x.castT, castIdx: x.castIdx,
    dash: x.dash, hunt: x.hunt, buf: Object.assign({}, x.buffs) }));
  G.visCast = 1;
  try {
    if (m.vk === 'rune') { if (m.rn) h.rune = m.rn; useRune(h, m.ax, m.ay); }
    else if (m.vk === 'crane') useCrane(h, m.ax, m.ay);
    else if (m.vk === 'baiya') { if (typeof fabaoBaiyaReplayFx === 'function') fabaoBaiyaReplayFx(h, m.ax, m.ay); }
    else if (m.vk === 'ylspin') { if (typeof fabaoYinlongSpin === 'function') fabaoYinlongSpin(h); }
    else if (m.vk === 'ldsplash') {
      G.fx.push({ x:m.ax, y:m.ay - 6, r:du(LIANGREN_SPLASH_RADIUS), ring:true, t:0.22, col:'#ffbf6e' });
    }
    else if ((m.i | 0) >= 5) {
      /* 小白龙·龙斩（普攻槽）表现回放：只出刀光/斗气波/音效，伤害由主机结算 */
      if (xblIs(h)) { const gdx = m.ax - h.x, gdy = m.ay - h.y, gdd = Math.hypot(gdx, gdy) || 1; xblCastSlash(h, gdx / gdd, gdy / gdd, true); }
    }
    else {
      resolveSkill(h, m.i | 0, m.ax, m.ay);
    }
  } catch (e) {}
  G.visCast = 0;
  G.heroes.forEach((x, k) => {
    const p = keep[k];
    if (!p) return;
    x.x = p.x; x.y = p.y; x.face = p.face; x.rune = p.rune; x.hp = p.hp; x.buffs = p.buf;
    x.dashT = p.dashT; x.huntT = p.huntT; x.castT = p.castT; x.castIdx = p.castIdx;
    x.dash = p.dash; x.hunt = p.hunt;
  });
}
