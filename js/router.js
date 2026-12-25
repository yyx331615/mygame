/* ============================================================
 * 夺桃像素版 · 功能模块：页面路由与暂停/投降
 * 文件：js/router.js
 * 最后修改：v353（BUILD 353 / 1.9.163，2026-12-22）
 * 本版本改动：v353 局内设置页删除回到首页与声音按钮，仅保留继续游戏/投降上下排列，按钮宽度缩短三分之一
 * 说明：页面切换路由、UI 点击音效、首页右上角退出、暂停弹层、主从机/延迟显示、投降二次确认
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 页面路由 ============ */
function go(id){
  if ((id === 'home' || id === 'heroes' || id === 'treasure') && typeof LIVE !== 'undefined' && (LIVE.on || LIVE.busy)) {
    try { vLiveStop(true); } catch (e) {}
  }
  var _ss = document.getElementById('setScr'); if (_ss) _ss.classList.remove('on');   /* v309：切页时收起控制面板 */
  var _rb = document.getElementById('renameBox'); if (_rb) { _rb.classList.remove('on'); _rb.setAttribute('aria-hidden', 'true'); }
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('on'));
  $('#'+id).classList.add('on');
  if(id==='heroes') renderHeroes();
  if(id==='treasure') renderTreasure();
  if(id==='room') renderRoom();
  if(id==='home') refreshHome();
  if(id!=='battle') setTimeout(function(){ try { verMaybePrompt(); } catch(e) {} }, 300);
  /* 原版首页 BGM / 战斗 BGM 跟随页面切换 */
  try { if (id === 'battle') bgmStart('battle'); else bgmStart('home'); } catch (e) {}
}
document.querySelectorAll('[data-go]').forEach(el=>el.onclick=()=>go(el.dataset.go));
/* 原版 UI 按钮音效：冒泡前捕获返回/关闭/切页/普通按钮点击，分别使用原版 system_back/close/switch/confirm */
document.addEventListener('pointerdown', function(ev){
  try {
    var t = ev.target; if (!t || !t.closest) return;
    if (t.closest('#setBack,#roomBack,#btnOk,[data-go="home"],#exitNo')) { SFX.back(); return; }
    if (t.closest('#exitYes,#aimCancel')) { SFX.close(); return; }
    if (t.closest('[data-go],.navItem,.heroCard,.hCard,.skinItem,.tRow,.mode')) { SFX.switch(); return; }
    if (t.closest('button,.rBtn,.seat,.fabaoItem')) SFX.pick();
  } catch (e) {}
}, true);
/* 浏览器自动播放限制：首次任意交互补起首页 BGM（若首页曲目已建但被拦截呈暂停态，也要重新 play） */
try {
  document.addEventListener('pointerdown', function(){
    if (bgmOn && !(typeof G !== 'undefined' && G && G.on && !G.over)) {
      try { if (_bgmTrack !== 'home' || !_bgm || _bgm.paused) bgmStart('home'); } catch (e) {}
    }
  }, { once: true });
} catch (e) {}
document.querySelectorAll('.mode.lock,.navItem.lock').forEach(el=>el.onclick=()=>toast('第一版暂未开放'));

/* ---------- 首页右上角菜单：唯一退出游戏入口 ---------- */
const exitBox = document.getElementById('exitBox');
let exitConfirmOpen = false;
let exitClosing = false;

function battleBackActive() {
  return !!(typeof G !== 'undefined' && G && G.on && !G.over);
}
function openExitConfirm() {
  if (exitClosing || exitConfirmOpen) return;
  exitConfirmOpen = true;
  const failTxt = document.getElementById('exitFailTxt');
  const noBtn = document.getElementById('exitNo');
  if (failTxt) failTxt.style.display = 'none';
  if (noBtn) noBtn.textContent = '否';
  try { ensureCloseSdk(); } catch (e) {}
  exitBox.classList.add('on');
}
function closeExitConfirm() {
  if (!exitConfirmOpen) return;
  exitConfirmOpen = false;
  exitBox.classList.remove('on');
}
let closeSdkPromise = null;
let closeBridgeCalled = false;
function ensureCloseSdk() {
  if (window.h5sdk || document.querySelector('script[data-dt-close-sdk="1"]')) return Promise.resolve();
  if (closeSdkPromise) return closeSdkPromise;
  closeSdkPromise = new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try {
      const s = document.createElement('script');
      s.src = 'https://lf-scm-cn.feishucdn.com/lark/op/h5-js-sdk-1.5.48.js';
      s.async = true;
      s.setAttribute('data-dt-close-sdk', '1');
      s.onload = finish;
      s.onerror = finish;
      document.body.appendChild(s);
    } catch (e) {}
    setTimeout(finish, 2500);
  });
  return closeSdkPromise;
}
function callCloseBridge() {
  if (closeBridgeCalled) return true;
  try {
    const tt = window.tt;
    if (tt) {
      if (typeof tt.closeWindow === 'function') { tt.closeWindow({}); closeBridgeCalled = true; return true; }
      if (typeof tt.exitMiniProgram === 'function') {
        tt.exitMiniProgram({ isFullExit: true }); closeBridgeCalled = true; return true;
      }
      if (tt.miniProgram && typeof tt.miniProgram.navigateBack === 'function') {
        tt.miniProgram.navigateBack({ delta: 1 }); closeBridgeCalled = true; return true;
      }
    }
    if (window.wx) {
      if (typeof wx.exitMiniProgram === 'function') { wx.exitMiniProgram({}); closeBridgeCalled = true; return true; }
      if (wx.miniProgram && typeof wx.miniProgram.navigateBack === 'function') {
        wx.miniProgram.navigateBack({ delta: 1 }); closeBridgeCalled = true; return true;
      }
    }
    if (window.navigator && window.navigator.app && typeof window.navigator.app.exitApp === 'function') {
      window.navigator.app.exitApp(); closeBridgeCalled = true; return true;
    }
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App &&
        typeof window.Capacitor.Plugins.App.exitApp === 'function') {
      window.Capacitor.Plugins.App.exitApp(); closeBridgeCalled = true; return true;
    }
    if (window.qg && typeof window.qg.exitApplication === 'function') {
      window.qg.exitApplication({}); closeBridgeCalled = true; return true;
    }
    if (window.WeixinJSBridge && typeof window.WeixinJSBridge.call === 'function') {
      window.WeixinJSBridge.call('closeWindow'); closeBridgeCalled = true; return true;
    }
    if (window.AlipayJSBridge && typeof window.AlipayJSBridge.call === 'function') {
      window.AlipayJSBridge.call('closeWebview'); closeBridgeCalled = true; return true;
    }
    if (window.Android) {
      const names = ['exitApp', 'closeApp', 'finishActivity', 'closeWebView', 'closePage'];
      for (const n of names) {
        if (typeof window.Android[n] === 'function') { window.Android[n](); closeBridgeCalled = true; return true; }
      }
    }
    if (window.android) {
      const names = ['exitApp', 'closeApp', 'finishActivity', 'closeWebView', 'closePage'];
      for (const n of names) {
        if (typeof window.android[n] === 'function') { window.android[n](); closeBridgeCalled = true; return true; }
      }
    }
    if (window.webkit && window.webkit.messageHandlers) {
      const mh = window.webkit.messageHandlers;
      const names = ['exitApp', 'closeApp', 'closeWebView', 'closeWindow', 'closePage', 'navigateBack'];
      for (const n of names) {
        if (mh[n] && typeof mh[n].postMessage === 'function') {
          mh[n].postMessage({ action: 'close' }); closeBridgeCalled = true; return true;
        }
      }
    }
    if (window.jsBridge) {
      const names = ['exit', 'close', 'closeWindow', 'closeWebView', 'closePage'];
      for (const n of names) {
        if (typeof window.jsBridge[n] === 'function') { window.jsBridge[n](); closeBridgeCalled = true; return true; }
      }
    }
  } catch (e) { closeBridgeCalled = false; }
  return false;
}
function nativeCloseGame() {
  callCloseBridge();
  try { window.close(); } catch (e) {}
  setTimeout(() => {
    if (!closeBridgeCalled && document.visibilityState === 'visible') {
      try { window.history.back(); } catch (e) {}
    }
  }, 120);
  ensureCloseSdk().then(() => {
    try {
      if (window.h5sdk && typeof window.h5sdk.ready === 'function') {
        window.h5sdk.ready(() => { callCloseBridge(); });
      }
    } catch (e) {}
    callCloseBridge();
  });
}
/* v254 起取消系统返回键拦截；清掉旧版本可能留在地址上的守卫 hash */
try {
  if (window.location.hash === '#dt-exit-guard') {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }
} catch (e) {}

document.getElementById('exitNo').onclick = closeExitConfirm;
document.getElementById('exitYes').onclick = () => {
  exitConfirmOpen = false;
  closeBridgeCalled = false;
  exitBox.classList.remove('on');
  try { if (typeof netQuitBattle === 'function' && battleBackActive()) netQuitBattle(); } catch (e) {}
  try { go('home'); } catch (e) {}
  nativeCloseGame();
  exitClosing = false;
  /* 容器不允许网页退出时只轻提示一次，绝不重新弹出确认框，避免死循环 */
  setTimeout(() => {
    if (document.visibilityState === 'visible') {
      try { toast('当前环境不允许网页直接退出，请手动关闭应用'); } catch (e) {}
    }
  }, 1000);
};
exitBox.addEventListener('click', e => { if (e.target === exitBox) closeExitConfirm(); });
document.getElementById('exitPanel').addEventListener('click', e => e.stopPropagation());
$('.mode.main').onclick=()=>{ if(!ensureMainHeroOwned())return; SFX.skill(); startBattle(); };
document.getElementById('testMode').onclick=()=>{ SFX.skill(); startBattle({ test: true }); };
drawHomeArt();
/* 桌面壳（APK）自己就是全屏，网页里不再放全屏 / 装桌面按钮 */
/* v334：原右上角暂停键与暂停弹层取消，局内改用首页同款设置按钮打开设置面板「局内设置」 */
/* ---------- 右上角：主从机 + 延迟（贴暂停键左边）----------
   v289 起只显示服务器中转 RTT。 */
function netTagTick() {
  const el = document.getElementById('netTag');
  if (!el) return;
  battleMicSync();          // 战斗语音键跟着「是否联机对局」显隐（放节流之前，切换对局时第一帧就同步）
  const now = Date.now();
  if (now - (netTagTick._t || 0) < 400) return;      // 2.5Hz 刷新足够，别每帧写 DOM
  netTagTick._t = now;
  if (!G || !G.on || !G.net) { el.className = ''; el.style.display = 'none'; return; }
  const host = G.net.role === 'host';
  const rel = (typeof NET !== 'undefined' && NET.rtt) ? NET.rtt : 0;
  const ms = rel;
  el.className = host ? '' : 'roleG';
  el.style.display = 'flex';
  const roleTxt = host ? '主机' : '从机';
  if (!ms) { el.innerHTML = '<span class="r">' + roleTxt + '</span>：<b class="m">测速…</b>'; return; }
  const col = ms <= 60 ? '#8ef29a' : (ms <= 130 ? '#ffd479' : '#ff7a6a');
  el.innerHTML = '<span class="r">' + roleTxt + '</span>：<b class="m" style="color:' + col + '">'
    + Math.round(ms) + 'ms</b><i class="p">中转</i>';
}
function syncPauseUI(){
  /* v352：局内设置只保留继续游戏/投降，声音按钮已移除 */
}
document.getElementById('pbResume').onclick = () => {
  if (G) G.paused = false;
  if (typeof closeSettings === 'function') closeSettings();
  syncPauseUI();
};
/* ---------- 投降二次确认 ---------- */
var surBox = document.getElementById('surBox');
function openSurrenderConfirm() {
  if (!G || !G.on || G.over) return;
  G.paused = true;
  syncPauseUI();
  surBox.classList.add('on');
}
function closeSurrenderConfirm() {
  surBox.classList.remove('on');
  if (G && G.on && !G.over) {
    var ss = document.getElementById('setScr');
    G.paused = !!(ss && ss.classList.contains('on'));
  }
  syncPauseUI();
}
document.getElementById('pbSurrender').onclick = openSurrenderConfirm;
document.getElementById('surNo').onclick = closeSurrenderConfirm;
surBox.addEventListener('click', e => { if (e.target === surBox) closeSurrenderConfirm(); });
document.getElementById('surPanel').addEventListener('click', e => e.stopPropagation());
document.getElementById('surYes').onclick = () => {
  surBox.classList.remove('on');
  if (typeof surrenderBattle === 'function') surrenderBattle();
};
