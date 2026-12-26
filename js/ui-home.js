/* ============================================================
 * 夺桃像素版 · 功能模块：首页界面
 * 文件：js/ui-home.js
 * 最后修改：v348（BUILD 348 / 1.9.158，2026-12-22）
 * 本版本改动：v348 恢复网页链接直接进入游戏，撤销 v347 的仅 APK 判断
 * 说明：首页背景像素画绘制与首页渲染（英雄预览、名字、元宝/版本栏由启动逻辑刷新）
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 首页背景（v340：原版夏日海滩背景图由 #homeBg 承载） ============ */
function drawHomeArt(){
  /* v340：旧夜空像素画绘制已移除，首页背景改用原版夏日海滩图 assets/home_bg.jpg */
}

/* ============ 首页渲染 ============ */
function heroStatRows(h){
  /* v393：面板展示值同步全局调整（普攻射程 ×0.70、移速 ×0.98、普攻间隔 ×1.10）；v394 巨灵神额外 ×1/0.90 */
  const rMul = (typeof HERO_ATK_RANGE_MUL === 'number') ? HERO_ATK_RANGE_MUL : 1;
  const sMul = (typeof HERO_MOVE_SPEED_MUL === 'number') ? HERO_MOVE_SPEED_MUL : 1;
  const cMul = (typeof HERO_ATK_CD_MUL === 'number') ? HERO_ATK_CD_MUL : 1;
  const atk = Math.round(h.atk);
  const hp = Math.round(h.hp);
  const spd = Math.round(h.speed * sMul);
  const def = Math.round((1-(h.defR||0))*100);
  const cBase = (typeof heroAtkCdBaseMul === 'function') ? heroAtkCdBaseMul(h) : cMul;
  const rate = Math.round((1/((h.atkCd || 0.8) * cBase))*100)/100;
  return [
    {k:'生命', v:hp},
    {k:'攻击', v:atk},
    {k:'防御', v:def},
    {k:'攻速', v:rate},
    {k:'移速', v:spd},
    {k:'射程', v:Math.round(h.atkRange * rMul)},
    {k:'持桃', v:(h.cap || 1000)}
  ];
}
function refreshHome(){
  $('#coinTxt').textContent = SAVE.coins;
  paintHomePlayerName();
  const h = HERO_MAP[SAVE.main] || HEROES[0];
  const vt = $('#verTxt'); if (vt) vt.textContent = 'v' + BUILD;
  const skin = heroCurrentSkin(h);
  const art = skin.art || HERO_ART[h.id] || '';
  const artImg = $('#hArt');
  if (artImg) {
    artImg.classList.remove('ready', 'fail');
    artImg.alt = h.name;
    artImg.onload = () => artImg.classList.add('ready');
    artImg.onerror = () => artImg.classList.add('fail');
    if (art) {
      artImg.src = art;
      if (artImg.complete && artImg.naturalWidth) artImg.classList.add('ready');
    } else {
      artImg.removeAttribute('src');
      artImg.classList.add('fail');
    }
  }
  $('#hName').textContent = h.name;
    drawPreview(h);
  persist();
}
let pvT=0;
function drawPreview(h){
  const cv=$('#pv'), c=cv.getContext('2d');
  c.clearRect(0,0,150,150);
  paintHero(c,h,75,100,2.5,1,pvT,false);
}
function pvLoop(ts){ pvT=ts/1000; if($('#home').classList.contains('on')) drawPreview(HERO_MAP[SAVE.main]||HEROES[0]); requestAnimationFrame(pvLoop); }
requestAnimationFrame(pvLoop);

