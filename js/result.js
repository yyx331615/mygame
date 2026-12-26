/* ============================================================
 * 夺桃像素版 · 功能模块：结算与全局输入收尾
 * 文件：js/result.js
 * 最后修改：v389（BUILD 389 / 1.9.389，2026-12-26）
 * 本版本改动：v334 对战右上角改为设置按钮，新增局内设置页收纳暂停菜单按钮
 * 说明：结算画面、退出当前对局、确认按钮、键盘/指针/失焦松键监听
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 结算 ---------- */
function endBattle(winTeam, reason, opts) {
  if (G.over) return;
  opts = opts || {};
  reason = reason || 'end';
  aimCancel(); huntPickClose();
  G.over = true;
  G.winTeam = winTeam;
  G.endReason = reason;
  /* v291：结算时必须收掉暂停菜单和投降确认框。
     对局结束后帧循环就停了，暂停弹层不会再被 syncPauseUI 收起，会盖住结算面板、按钮点不动 */
  G.paused = false;
  try { var sb = document.getElementById('surBox'); if (sb) sb.classList.remove('on'); } catch (e) {}
  try { if (typeof closeSettings === 'function') closeSettings(false); } catch (e) {}
  try { if (typeof scorePanelClose === 'function') scorePanelClose(); } catch (e) {}   // v389：结算时收起战绩栏
  try { if (typeof syncPauseUI === 'function') syncPauseUI(); } catch (e) {}
  try { atkHold = false; } catch (e) {}
  /* 投降者本机提前结算时，多人对局可能还在继续：不能提前解锁房间，也不能广播整局结束 */
  if (!opts.localOnly) {
    /* 本局打完：房间解锁（座位保留，大家回房间重新准备下一局） */
    if (ROOM && ROOM.lock) { try { netLockRelease(); } catch (e) {} }
    /* 联机：主机把终局结果与最后一帧推给所有人 */
    if (G.net && G.net.role === 'host' && !opts.localOnly) {
      try { netSnapSend(true); netToGuests({ t: 'ev', k: 'over', w: winTeam, r: reason }); } catch (e) {}
    }
  }
  const me = G.heroes[0];
  const a = teamPeach(0), b = teamPeach(1);
  const teamWin = winTeam === 0;
  const win = opts.forceLoss ? false : teamWin;
  const coins = 80 + Math.round(me.peaches * 0.6) + (win ? 140 : 0);
  SAVE.coins += coins; SAVE.games++; if (win) SAVE.wins++;
  persist();
  bgmStop();
  if (win) SFX.win();
  document.getElementById('rsTitle').textContent = reason === 'surrender' ? '已投降 · 夺桃失败'
    : reason === 'lastAlive' ? (win ? '最后一人 · 夺桃胜利！' : '夺桃失败')
    : winTeam === -1 ? '平局 · 仙桃打平'
    : (win ? '夺桃胜利！' : '夺桃失败');
  const row = (h) => '<div class="rk' + (h === me ? ' me' : '') + '"><span>' +
    (h.isPlayer ? '你·' : '') + h.def.name + ' <i style="font-style:normal;color:#8d7ba3">Lv' + h.level + '</i></span><b>' + Math.floor(h.peaches) + '</b></div>';
  const col = (tm, sum) => '<div class="rsCol"><h4><span style="color:' + TCOL[tm] + '">' + TNAME[tm] + '</span><b>' + Math.floor(sum) + ' 桃</b></h4>' +
    G.heroes.filter(h => h.team === tm).map(row).join('') + '</div>';
  document.getElementById('rsList').innerHTML = '<div class="rsCols">' + col(0, a) + col(1, b) + '</div>';
  document.getElementById('rsGain').textContent = '你 ' + Math.floor(me.peaches) + ' 桃 · 击杀 ' + (me.kills || 0) +
    ' · 获得 ' + coins + ' 元宝（共 ' + SAVE.coins + '）';
  try {
    MSLOG.log('battle', '对局结算', { winTeam: winTeam, result: win ? '胜' : (winTeam === -1 ? '平' : '负'),
      reason: reason, localOnly: opts.localOnly ? 1 : 0, forceLoss: opts.forceLoss ? 1 : 0,
      t: Math.round((G.t || 0) * 10) / 10,
      teamPeach: [Math.floor(a), Math.floor(b)], role: G.net ? G.net.role : '单机', hostPid: G.net ? (G.net.hostPid || '') : '',
      me: [String(me.def.id), Math.round(me.peaches), me.kills | 0, me.level | 0],
      q: G.net ? (G.net.role === 'host' ? (G.net.qSeq | 0) : (G.net.q | 0)) : 0,
      simErr: G.simErr | 0, renErr: G.renErr | 0 });
    MSLOG.autoSave(true);
  } catch (e) {}
  document.getElementById('result').classList.add('on');
  /* v224/v290：只要进入结算（含投降、最后一人提前结束、超时、主机中止）就发本局日志终稿；
     投降单独标记 endKind，其余仍归为正常结算。mslogMatchEnd 自身保证一局只发一次。 */
  try { mslogMatchEnd(reason === 'surrender' ? 'surrender' : 'end', reason); } catch (e) {}
  /* 对局结束后再检查强制更新，避免战斗中打断 */
  setTimeout(function () { try { verMaybePrompt(); } catch (e) {} }, 300);
}
/* 退出当前对局：暂停菜单、结算返回都走这里。
   必须同时清掉 G 与 NET.battle，否则回房间后 roomReadyCheck 被 NET.battle 挡死，房间永远开不了第二局 */
function netQuitBattle(keepSeat) {
  const wasNet = !!(G && G.net), wasHost = !!(wasNet && G.net.role === 'host');
  const wasHostPid = wasNet ? (G.net.hostPid || '') : '';
  try {
    MSLOG.log('battle', '退出对局', { wasNet: wasNet ? 1 : 0, wasHost: wasHost ? 1 : 0, keepSeat: keepSeat ? 1 : 0,
      role: (G && G.net) ? G.net.role : '-', t: G ? Math.round((G.t || 0) * 10) / 10 : 0,
      q: (G && G.net) ? (G.net.role === 'host' ? (G.net.qSeq | 0) : (G.net.q | 0)) : 0, over: (G && G.over) ? 1 : 0 });
    MSLOG.autoSave(true);
  } catch (e) {}
  /* v224：对局还没结束（没出结算）玩家就点返回主页/退出 → 先把本局日志终稿发出去（quit），再拆战斗态。
     放在记完「退出对局」事件之后、拆 G 之前：终稿里带得到退出事件和退出时的完整 state */
  try { if (MSLOG.mm && !MSLOG.mm.ended && typeof G !== 'undefined' && G && G.on && !G.over) mslogMatchEnd('quit'); } catch (e) {}
  /* 先发「离开对局」再拆本地战斗态：对面不会跟着中止，他自己接管主机、我的英雄交人机托管 */
  if (wasNet) {
    try {
      const lv = { t: 'ev', k: 'leave', pid: NET.pid };
      if (wasHost) netToGuests(lv); else if (!netSendTo(lv, wasHostPid)) netPub(lv);
    } catch (e) {}
  }
  if (G) { G.on = false; G.net = null; G.paused = false; }
  try { if (typeof scorePanelClose === 'function') scorePanelClose(); } catch (e) {}
  if (NET.battle) {
    NET.battle = null; NET.ready = false;
    try { netPub({ t: 'ready', ready: false, seat: NET.seat }); } catch (e) {}
    /* 明确告诉房间「我已经不在对局里」：两个人的 g 都归零，这局就散了，房间可以直接开下一轮 */
    try { netPub({ t: 'me', name: NET.name, hero: NET.hero, seat: NET.seat, ready: false, rtt: NET.rtt | 0, g: 0, aw: NET.away ? 1 : 0 }); } catch (e) {}
  }
  NET.rjSkip = 0; NET.rjWait = 0; hideRejoinPrompt();
  /* 不是「再来一局」而是退到主页：算离开房间，让出座位，房间才能被留下来的玩家重新开 */
  if (!keepSeat && ROOM) {
    NET.away = true;
    try { netPub({ t: 'me', name: NET.name, hero: NET.hero, seat: NET.seat, ready: false, rtt: NET.rtt | 0, g: 0, aw: 1 }); } catch (e) {}
  }
  if (ROOM) {
    ROOM.count = 0;
    if (ROOM.timer) { clearInterval(ROOM.timer); ROOM.timer = null; }
  }
  bgmStop();
  const r = document.getElementById('result'); if (r) r.classList.remove('on');
  if (typeof syncPauseUI === 'function') syncPauseUI();
  return wasNet;
}
/* v291：结算画面只留一个「确认」按钮，按了回到首页（联机时同时退出当前对局并让出座位） */
document.getElementById('btnOk').onclick = () => {
  try { netQuitBattle(); } catch (e) {}
  go('home');
};
addEventListener('keydown', e => {
  if (!G || !G.on || G.over) return;
  if (e.key === '4') tryCast(3);
  if (e.key === '5') tryCast(4);
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); atkHold = true; if (typeof atkRangeHintPing === 'function') atkRangeHintPing(); manualAttack(); }
  if (e.key === '1') tryCast(0);
  if (e.key === '2') tryCast(1);
  if (e.key === '3') tryCast(2);
});
addEventListener('keyup', e => { if (e.key === ' ' || e.code === 'Space') atkHold = false; });
addEventListener('pointerup', () => { atkHold = false; });
addEventListener('blur', () => { atkHold = false; });

