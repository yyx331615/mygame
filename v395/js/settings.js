/* ============================================================
 * 夺桃像素版 · 功能模块：控制面板与启动初始化
 * 文件：js/settings.js
 * 最后修改：v389（BUILD 389 / 1.9.389，2026-12-26）
 * 本版本改动：v353 局内设置页删除回到首页与声音按钮，仅保留继续游戏/投降上下排列，按钮宽度缩短三分之一
 * 说明：基础/音效设置面板、音量滑条、改名弹窗、启动时刷新首页与设置 UI、调用自动更新检查（cleanPlayerName 已移至 boot.js）
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 控制面板：基础设置（灵敏度） / 音效设置（v309） ============ */
function setRangeFill(el){
  if (!el) return;
  var mn = +el.min || 0, mx = +el.max || 100, v = +el.value;
  var p = mx > mn ? Math.round((v - mn) / (mx - mn) * 100) : 0;
  try { el.style.setProperty('--p', p + '%'); } catch (e) {}
}
function setOptOn(row, on){
  if (!row) return;
  var a = row.querySelectorAll('.setOpt');
  for (var i = 0; i < a.length; i++) a[i].classList.toggle('on', (+a[i].getAttribute('data-v') === 1) === !!on);
}
  function currentPlayerName() {
    var n = (typeof SAVE.playerName === 'string') ? cleanPlayerName(SAVE.playerName) : '';
    if (!n) { try { var old = roomLoad(); n = roomPlayerName(old); } catch (e) {} }
    if (!n && typeof NET !== 'undefined' && NET && NET.name) n = cleanPlayerName(NET.name);
    return n;
  }
  function paintHomePlayerName() {
    var el = document.getElementById('homeNameTxt'), btn = document.getElementById('homeNameBtn');
    if (!el) return;
    var n = currentPlayerName();
    el.textContent = n || '未设置';
    if (btn) btn.classList.toggle('none', !n);
  }
  function refreshRoomNameAfterRename(name) {
    if (typeof NET === 'undefined' || !NET) return;
    NET.name = name;
    if (typeof ROOM !== 'undefined' && ROOM) {
      try { roomSave(); } catch (e) {}
      try {
        if (ROOM.lock && ROOM.lock.s) {
          for (var i = 0; i < ROOM.lock.s.length; i++) {
            var s = ROOM.lock.s[i];
            if (s && (s.pid === NET.pid || (NET.uid && s.uid === NET.uid))) s.name = name;
          }
        }
      } catch (e) {}
      try {
        netPub({ t: 'seat', seat: NET.seat, ts: NET.seatAt, name: name, hero: NET.hero,
          skin: NET.skin || '', uid: NET.uid || '', ready: !!NET.ready, rtt: NET.rtt | 0,
          rolePref: NET.rolePref || 'auto' });
      } catch (e) {}
      try { if (typeof renderRoom === 'function') renderRoom(); } catch (e) {}
    } else {
      try {
        var old = roomLoad();
        if (old && old.me) { old.me.name = name; localStorage.setItem(ROOM_KEY, JSON.stringify(old)); }
      } catch (e) {}
    }
  }
  function normalizePlayerName(raw) {
    var s = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    if (!s) return { ok: false, msg: '名字不能为空，请输入 1~12 个字' };
    if (Array.from(s).length > 12) return { ok: false, msg: '名字最多 12 个字，请缩短后再保存' };
    return { ok: true, name: s };
  }
  function openRenameDialog() {
    var box = document.getElementById('renameBox'), inp = document.getElementById('renameInp'), tip = document.getElementById('renameTip');
    if (!box || !inp) return;
    inp.value = currentPlayerName();
    if (tip) { tip.textContent = '名字长度 1~12 个字，保存后立即生效'; tip.classList.remove('err'); }
    box.classList.add('on'); box.setAttribute('aria-hidden', 'false');
    setTimeout(function () { try { inp.focus(); if (inp.select) inp.select(); } catch (e) {} }, 30);
  }
  function closeRenameDialog() {
    var box = document.getElementById('renameBox');
    if (box) { box.classList.remove('on'); box.setAttribute('aria-hidden', 'true'); }
  }
  function savePlayerName() {
    var inp = document.getElementById('renameInp'), tip = document.getElementById('renameTip');
    if (!inp) return false;
    var r = normalizePlayerName(inp.value);
    if (!r.ok) {
      if (tip) { tip.textContent = r.msg; tip.classList.add('err'); }
      try { inp.focus(); } catch (e) {}
      return false;
    }
    SAVE.playerName = r.name;
    persist();
    refreshRoomNameAfterRename(r.name);
    paintHomePlayerName();
    closeRenameDialog();
    try { if (typeof toast === 'function') toast('名字已保存', 1200); } catch (e) {}
    return true;
  }
  function paintSettingsUI(){
    var e;
  e = document.getElementById('setSens');
  if (e) {
    e.value = (typeof SAVE.sens === 'number' ? SAVE.sens : 100); setRangeFill(e);
    var sv = document.getElementById('setSensVal'); if (sv) sv.textContent = Math.round(+e.value) + '%';
  }
  e = document.getElementById('setBgmVol'); if (e) { e.value = (typeof SAVE.bgmV === 'number' ? SAVE.bgmV : 100); setRangeFill(e); }
  e = document.getElementById('setSfxVol'); if (e) { e.value = (typeof SAVE.sfxV === 'number' ? SAVE.sfxV : 100); setRangeFill(e); }
  e = document.getElementById('setLineVol'); if (e) { e.value = (typeof SAVE.lineV === 'number' ? SAVE.lineV : 100); setRangeFill(e); }
  e = document.getElementById('setChatVol'); if (e) { e.value = (typeof SAVE.chatV === 'number' ? SAVE.chatV : 100); setRangeFill(e); }
  var rows = document.querySelectorAll('#setPageSound .setRow[data-a]');
  for (var i = 0; i < rows.length; i++) {
    var k = rows[i].getAttribute('data-a');
    var on = (k === 'bgm') ? (SAVE.bgm !== false)
      : (k === 'sfx') ? (SAVE.snd !== false)
      : (k === 'line') ? (SAVE.line !== false)
      : (SAVE.chat !== false);
    setOptOn(rows[i], on);
  }
  /* v362（第2步）：画面质量单选（自动/高/中/低） */
  var qrow = document.getElementById('setRowQual');
  if (qrow) {
    var qm = (typeof QUALITY !== 'undefined' && QUALITY.mode) ? QUALITY.mode : (SAVE.quality || 'auto');
    var qops = qrow.querySelectorAll('.setOpt');
    for (var qi = 0; qi < qops.length; qi++) qops[qi].classList.toggle('on', qops[qi].getAttribute('data-q') === qm);
  }
  /* v367：性能诊断开关（localStorage.DT_PERF，只影响采样/显示，不动玩法） */
  var dsw = document.getElementById('setDiagSw');
  if (dsw) {
    var don = (typeof MSLOG !== 'undefined' && MSLOG.diagOn) ? MSLOG.diagOn() : false;
    dsw.classList.toggle('on', don);
    var dtx = document.getElementById('setDiagSwTxt'); if (dtx) dtx.textContent = don ? '开' : '关';
  }
}
function applyBgmSetting(){
  bgmOn = (SAVE.bgm !== false);
  /* 不限定必须在战斗中：首页 / 房间 / 英雄页 / 法宝页同样要恢复背景音乐；bgmStart() 内部会按当前状态选首页或战斗曲目 */
  if (bgmOn) { try { bgmStart(); } catch (e) {} }
  else bgmStop();
  try { if (_bgm) _bgm.volume = 0.32 * bgmVolF(); } catch (e) {}
}
function applyChatAudio(){
  var on = chatOnNow(), v = on ? chatVolF() : 0;
  try {
    if (typeof LIVE !== 'undefined' && LIVE && LIVE.streams) {
      for (var k in LIVE.streams) {
        var st = LIVE.streams[k];
        if (st && st.setAudioVolume) st.setAudioVolume(Math.round(v * 100));
      }
    }
  } catch (e) {}
  try {
    var box = document.getElementById('trtcAudioBox');
    if (box) {
      var as = box.querySelectorAll('audio');
      for (var i = 0; i < as.length; i++) { try { as[i].muted = !on; as[i].volume = v; } catch (e) {} }
    }
  } catch (e) {}
}
function setSensValue(v){
  v = +v; if (!isFinite(v)) v = 100;
  SAVE.sens = Math.max(50, Math.min(200, Math.round(v)));
  persist(); paintSettingsUI();
}
function setAudioSwitch(key, on){
  on = !!on;
  if (key === 'bgm') { SAVE.bgm = on; applyBgmSetting(); }
  else if (key === 'sfx') { SAVE.snd = on; sndOn = on; if (on) { try { if (typeof SFX !== 'undefined') SFX.pick(); } catch (e) {} } }
  else if (key === 'line') { SAVE.line = on; }
  else if (key === 'chat') { SAVE.chat = on; applyChatAudio(); }
  persist(); paintSettingsUI(); refreshHome();
}
function setAudioVolume(key, v){
  v = +v; if (!isFinite(v)) v = 100; v = Math.max(0, Math.min(100, Math.round(v)));
  if (key === 'bgm') { SAVE.bgmV = v; try { if (_bgm && bgmOn) _bgm.volume = 0.32 * bgmVolF(); } catch (e) {} }
  else if (key === 'sfx') SAVE.sfxV = v;
  else if (key === 'line') SAVE.lineV = v;
  else if (key === 'chat') { SAVE.chatV = v; applyChatAudio(); }
  persist(); paintSettingsUI();
}
function setTabTo(name){
  var btab = document.getElementById('setTabBattle');
  if (name === 'battle' && btab && btab.classList.contains('disabled')) name = 'base';
  var tabs = document.querySelectorAll('.setTab');
  for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('on', tabs[i].getAttribute('data-stab') === name);
  var pg = document.getElementById('setPageBase'), ps = document.getElementById('setPageSound'), pb = document.getElementById('setPageBattle');
  if (pg) pg.classList.toggle('on', name === 'base');
  if (ps) ps.classList.toggle('on', name === 'sound');
  if (pb) pb.classList.toggle('on', name === 'battle');
}
/* v322：基础设置 · 兑换码（任意 3 位数字 → 1000 元宝） */
var SET_CODE_TIP = '输入数字兑换码，可兑换 1000 元宝';
function setCodeStatus(text, cls){
  var tip = document.getElementById('setCodeTip');
  if (!tip) return;
  tip.textContent = text;
  tip.classList.remove('ok', 'err');
  if (cls) tip.classList.add(cls);
}
function redeemSetCode(){
  var inp = document.getElementById('setCodeInp');
  var code = inp ? String(inp.value == null ? '' : inp.value).replace(/^\s+|\s+$/g, '') : '';
  if (!/^\d{3}$/.test(code)) {
    setCodeStatus('您输入的兑换码不存在', 'err');
    try { if (inp) inp.focus(); } catch (e) {}
    return false;
  }
  SAVE.coins = (+SAVE.coins || 0) + 1000;
  persist();
  refreshHome();
  paintSettingsUI();
  if (inp) inp.value = '';
  setCodeStatus('兑换成功，获得 1000 元宝', 'ok');
  try { if (typeof toast === 'function') toast('兑换成功，获得 1000 元宝', 1500); } catch (e) {}
  return true;
}
function settingsInBattle(){
  var bs = document.getElementById('battle');
  return !!(bs && bs.classList.contains('on') && typeof G !== 'undefined' && G && G.on && !G.over);
}
function paintBattleTabState(inBattle){
  var bt = document.getElementById('setTabBattle');
  if (!bt) return;
  bt.style.display = '';
  bt.classList.toggle('disabled', !inBattle);
  bt.setAttribute('aria-disabled', inBattle ? 'false' : 'true');
  if (!inBattle) bt.classList.remove('on');
}
function openSettings(){
  closeRenameDialog(); paintSettingsUI();
  try { if (typeof scorePanelClose === 'function') scorePanelClose(); } catch (e) {}   // v389：打开设置前收起战绩栏
  var inBattle = settingsInBattle();
  paintBattleTabState(inBattle);
  setTabTo(inBattle ? 'battle' : 'base');
  var ci = document.getElementById('setCodeInp'); if (ci) ci.value = '';
  setCodeStatus(SET_CODE_TIP, '');
  var el = document.getElementById('setScr');
  if (el) { el.classList.add('on'); el.setAttribute('aria-hidden', 'false'); }
  if (inBattle && G) {
    G.paused = true;
    if (typeof syncPauseUI === 'function') syncPauseUI();
  }
}
function closeSettings(resume){
  closeRenameDialog();
  var el = document.getElementById('setScr');
  if (el) { el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); }
  if (resume !== false && typeof G !== 'undefined' && G && G.on && !G.over) {
    var sb = document.getElementById('surBox');
    if (!(sb && sb.classList.contains('on'))) {
      G.paused = false;
      if (typeof syncPauseUI === 'function') syncPauseUI();
    }
  }
}
(function bindSettings(){
  var b = document.getElementById('setBtn'); if (b) b.onclick = openSettings;
  var bb = document.getElementById('battleSetBtn');
  if (bb) bb.onclick = function () {
    if (typeof G !== 'undefined' && G && G.on && !G.over) openSettings();
  };
  var rb = document.getElementById('roomSetBtn'); if (rb) rb.onclick = openSettings;
  var bk = document.getElementById('setBack'); if (bk) bk.onclick = closeSettings;
  var scr = document.getElementById('setScr');
  if (scr) scr.addEventListener('click', function (e) { if (e.target === scr) closeSettings(); });
  var nameBtn = document.getElementById('homeNameBtn');
  if (nameBtn) nameBtn.onclick = openRenameDialog;
  var rBox = document.getElementById('renameBox'), rDlg = document.getElementById('renameDlg');
  if (rBox) rBox.addEventListener('click', function (e) { if (e.target === rBox) closeRenameDialog(); });
  if (rDlg) rDlg.addEventListener('click', function (e) { e.stopPropagation(); });
  var rCancel = document.getElementById('renameCancel'); if (rCancel) rCancel.onclick = closeRenameDialog;
  var rSave = document.getElementById('renameSave'); if (rSave) rSave.onclick = savePlayerName;
  var rInp = document.getElementById('renameInp');
  if (rInp) {
    rInp.addEventListener('input', function () {
      var tip = document.getElementById('renameTip');
      if (tip && tip.classList.contains('err')) { tip.textContent = '名字长度 1~12 个字，保存后立即生效'; tip.classList.remove('err'); }
    });
    rInp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); savePlayerName(); }
      else if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); closeRenameDialog(); }
    });
  }
  var tabs = document.querySelectorAll('.setTab');
  for (var i = 0; i < tabs.length; i++) {
    (function (t) {
      t.onclick = function () {
        if (t.classList.contains('disabled')) return;
        setTabTo(t.getAttribute('data-stab'));
      };
    })(tabs[i]);
  }
  var sg = document.getElementById('setSens');
  if (sg) sg.addEventListener('input', function () { setSensValue(sg.value); });
  var codeInp = document.getElementById('setCodeInp'), codeBtn = document.getElementById('setCodeBtn');
  if (codeBtn) codeBtn.onclick = redeemSetCode;
  if (codeInp) {
    codeInp.addEventListener('input', function () {
      var tip = document.getElementById('setCodeTip');
      if (tip && tip.classList.contains('err')) setCodeStatus(SET_CODE_TIP, '');
    });
    codeInp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); redeemSetCode(); }
      else if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); closeSettings(); }
    });
  }
  var map = [['setBgmVol', 'bgm'], ['setSfxVol', 'sfx'], ['setLineVol', 'line'], ['setChatVol', 'chat']];
  map.forEach(function (m) {
    var el = document.getElementById(m[0]);
    if (el) el.addEventListener('input', function () { setAudioVolume(m[1], el.value); });
  });
  var rows = document.querySelectorAll('#setPageSound .setRow[data-a]');
  for (var r = 0; r < rows.length; r++) {
    (function (row) {
      var key = row.getAttribute('data-a');
      var opts = row.querySelectorAll('.setOpt');
      for (var j = 0; j < opts.length; j++) {
        (function (op) {
          op.addEventListener('click', function () { setAudioSwitch(key, +op.getAttribute('data-v') === 1); });
        })(opts[j]);
      }
    })(rows[r]);
  }
  /* v362（第2步）：画面质量 自动/高/中/低 */
  var qrow = document.getElementById('setRowQual');
  if (qrow) {
    var qops = qrow.querySelectorAll('.setOpt');
    for (var qj = 0; qj < qops.length; qj++) {
      (function (op) {
        op.addEventListener('click', function () {
          var m = op.getAttribute('data-q');
          SAVE.quality = m;
          if (typeof qualitySetMode === 'function') qualitySetMode(m);
          persist(); paintSettingsUI();
          try { if (typeof toast === 'function') toast('画面质量：' + ({ auto: '自动', high: '高', mid: '中', low: '低' }[m] || m), 900); } catch (e) {}
        });
      })(qops[qj]);
    }
  }
  /* v367：性能诊断 开关 + 复制诊断 */
  var dsw = document.getElementById('setDiagSw');
  if (dsw) {
    dsw.addEventListener('click', function () {
      var on = !((typeof MSLOG !== 'undefined' && MSLOG.diagOn) ? MSLOG.diagOn() : false);
      try { if (typeof MSLOG !== 'undefined' && MSLOG.diagSet) MSLOG.diagSet(on); } catch (e) {}
      paintSettingsUI();
      try { if (typeof toast === 'function') toast(on ? '性能诊断：开（局内左上显示帧耗时；打完一局点「复制诊断」）' : '性能诊断：关', 1600); } catch (e) {}
    });
  }
  var dcp = document.getElementById('setDiagCopy');
  if (dcp) {
    dcp.addEventListener('click', function () {
      try { if (typeof MSLOG !== 'undefined' && MSLOG.diagCopy) MSLOG.diagCopy(); } catch (e) {}
    });
  }
})();
sndOn=SAVE.snd; bgmOn=SAVE.bgm; refreshHome(); paintSettingsUI();
try { if (_bgm && bgmOn) _bgm.volume = 0.32 * bgmVolF(); } catch (e) {}
verAutoUpdate();          /* 大厅/房间自动检查；对局中跳过，结算后强制更新 */
/* 首屏完成后空闲时后台预热战斗素材（地图/野怪/默认英雄小人等），不占首屏脚本与音乐优先级；
   正式测试环境无 http(s) location 不执行，进入战斗时 startBattle 仍会立即按需加载 */
(function scheduleBattleArtPreload() {
  try {
    if (typeof location === 'undefined' || !/^https?:/i.test(location.href || '')) return;
    if (typeof window === 'undefined' || !window.setTimeout) return;
    window.setTimeout(function () {
      try {
        if (typeof preloadBattleArt === 'function' && !(typeof G !== 'undefined' && G && G.on)) preloadBattleArt();
      } catch (e) {}
    }, 2500);
  } catch (e) {}
})();

