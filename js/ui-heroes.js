/* ============================================================
 * 夺桃像素版 · 功能模块：英雄展示页与技能介绍框
 * 文件：js/ui-heroes.js
 * 最后修改：v351（BUILD 351 / 1.9.161，2026-12-22）
 * 本版本改动：v351 参数表同步：补入无常琴；13件法宝文案按参数表复制并删多余块；红孩儿/嫦娥/流沙/小白龙/白象王数值与技能机制同步
 * 说明：英雄页头像列表、详情/皮肤预览、首页技能介绍框定位与放大、技能文案去空格工具
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 英雄页：左头像列表 + 右详情/皮肤 ============ */
let heroPickId = null;
let heroSkillPick = null;
/* 英雄展示页的皮肤预览草稿：只在当前页面会话内生效，点“选择出战”后才写入 SAVE.skin */
let heroSkinDraft = {};
function heroSkinList(h){
  const list = [{id:'default', name:'默认', title:'默认', art:HERO_ART[h.id] || '', spr:HERO_SPR[h.id] || ''}];
  if (Array.isArray(h.skins) && h.skins.length) {
    h.skins.forEach((s, i) => list.push(typeof s === 'string'
      ? {id:s, name:(i === 0 ? '默认' : String(i)), title:s, art:HERO_ART[h.id] || '', spr:HERO_SPR[h.id] || ''}
      : {id:s.id || ('skin' + i), name:s.name || (i === 0 ? '默认' : String(i)), title:s.title || s.name || '',
         art:s.art || HERO_ART[h.id] || '', spr:s.spr || HERO_SPR[h.id] || ''}));
  }
  /* 原版皮肤：默认之后按原版 TbSkin 顺序排 1、2、3…，按钮只显示序号，悬停 title 显示皮肤名 */
  const extra = (typeof HERO_SKINS !== 'undefined' && HERO_SKINS[h.id]) || [];
  extra.forEach((s) => {
    const n = list.length;                       // 0 是默认，所以序号从 1 开始
    list.push({id:'skin' + n, name:String(n), title:s.name || ('皮肤' + n),
      art:s.art || HERO_ART[h.id] || '', spr:HERO_SPR[h.id] || ''});
  });
  return list;
}
function heroCurrentSkin(h){
  const skins = heroSkinList(h);
  const saved = SAVE.skin[h.id];
  return skins.find(s => s.id === saved) || skins[0];
}
/* 展示页当前预览皮肤：未点出战前，切换皮肤只改这里，不改已保存的 SAVE.skin */
function heroPreviewSkin(h){
  const skins = heroSkinList(h);
  const draftId = Object.prototype.hasOwnProperty.call(heroSkinDraft, h.id) ? heroSkinDraft[h.id] : SAVE.skin[h.id];
  return skins.find(s => s.id === draftId) || skins[0];
}
function heroAvatarHTML(h, cls){
  const art = HERO_ART[h.id];
  return (art ? '<img src="'+art+'" alt="'+h.name+'">' : '<canvas width="120" height="80"></canvas>') +
    '<span>'+h.name+'</span>' + cls;
}
function paintHeroAvatar(root, h, w, hgt, scale){
  const cv = root.querySelector('canvas');
  if (!cv || typeof paintHero !== 'function') return;
  paintHero(cv.getContext('2d'), h, w, hgt, scale, 1, 0, false);
}
function renderHeroList(){
  const box = $('#heroList');
  if (!box) return;
  const keepTop = box.scrollTop;
  box.innerHTML = '';
  HEROES.forEach(h => {
    const owned = heroOwned(h.id);
    const active = heroPickId === h.id;
    const chosen = SAVE.main === h.id;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'hsAvatar' + (active ? ' on' : '') + (owned ? '' : ' locked');
    el.title = h.name + (owned ? '' : '（未拥有）');
    const badge = owned ? (chosen ? '<em>出战</em>' : '') : '<em>未解锁</em>';
    el.innerHTML = heroAvatarHTML(h, badge);
    paintHeroAvatar(el, h, 60, 66, 1.55);
    el.onclick = () => {
      if (heroPickId === h.id) return;
      heroPickId = h.id;
      heroSkillPick = null;
      renderHeroList();
      renderHeroDetail();
    };
    box.appendChild(el);
  });
  box.scrollTop = keepTop;
}
/* 首页技能圈的技能详情：基于英雄静态定义生成（复用战斗内 showSkillInfo 的文案口径，但不依赖对局对象） */
const HERO_SK_ATTR_NM = { atk: '攻击力', hp: '生命上限', spd: '移动速度', as: '攻击速度', dmg: '技能伤害', pdmg: '普攻伤害', cd: '冷却缩减', ls: '生命偷取', def: '伤害减免', none: '属性' };
/* 天赋每一级的具体成长。描述里写了“每级/升1级加多少”的定制成长，必须在这里逐级别展开，
   不能只靠介绍文案；新增非标准百分比天赋时在这里加对应 k 的行内容。 */
function pasLevelEffectHTML(P, lv) {
  P = P || {};
  if (P.k === 'sanmei') {
    const rs = P.ratios || [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
    const ri = Math.min(Math.max(lv, 0), rs.length - 1);
    const rr = rs[ri] != null ? rs[ri] : 0.5;
    const st = (P.stuns && P.stuns[ri] != null) ? P.stuns[ri] : 0;
    return '三昧真火爆炸伤害 <em>' + Math.round(rr * 100) + '%</em> 攻击力，眩晕 <em>' + st + '</em> 秒';
  }
  if (P.k === 'atk') {
    const bonus = lv > 0 ? ((P.base || 0) + (P.p || 0) * lv) : 0;
    return '攻击力 <em>+' + Math.round(bonus * 100) + '%</em>';
  }
  if (P.k === 'as') {
    const bonus = (P.base || 0) + (P.p || 0) * lv;
    return '普攻攻速增加 <em>' + Math.round(bonus * 100) + '%</em>';
  }
  if (P.k === 'dog') {
    const ratio = (P.baseRatio || 0) + (P.growRatio || 0) * lv;
    return '哮天犬伤害 <em>' + Math.round(ratio * 100) + '%</em> 攻击力';
  }
  if (P.k === 'liusha') {
    const rows = [
      '骨灵回血：骨鱼吸血比例由 <em>40%</em> 提升至 <em>80%</em>',
      '冲锋暴击：流沙跃击冷却由 6 秒降至 <em>5</em> 秒，伤害提升至 <em>150%</em>',
      '暴力连击：怨骨念珠伤害提升至 <em>120%</em>；命中非英雄不再消失，改为每 0.1 秒对其周围半径 <em>33</em> 范围造成 <em>25%</em> 攻击伤害',
      '连击数量 + 大型骨灵：怨骨念珠增加至 <em>4 颗</em>；骨鱼范围 <em>50→100</em>、伤害提升至 <em>120%</em>',
      '斩灵流沙：目标生命低于 40% 时骨鱼伤害 <em>×2</em>；目标生命低于 50% 时吸血 <em>×2</em>；自身生命低于 50% 时防御提高（最多 <em>+50%</em>）；流沙河冷却降至 <em>20</em> 秒，河中每 0.5 秒回复 <em>2%</em> 最大生命'
    ];
    return rows[Math.max(1, Math.min(5, lv | 0)) - 1];
  }
  if (P.k === 'cd') {
    const red = lv > 0 ? ((P.base || 0) + (P.p || 0) * lv) : 0;
    return '技能冷却 <em>-' + Math.round(red * 100) + '%</em>';
  }
  if (P.k === 'bx') {
    return '嗜血连击造成 <em>' + Math.round((1 + 0.5 * lv) * 100) + '%</em> 伤害';
  }
  if (P.k === 'xbl') {
    const rows = [
      '终式回血 + 脱战回血：使用任意终式立即回复 <em>6%</em> 最大生命；脱战后每秒回复 <em>6%</em> 最大生命',
      '攻击强化 + 连招增伤：攻击力 <em>+10%</em>；使用龙斩、龙突、龙舞叠 1 层连招（每层攻击 <em>+3%</em>，最多 <em>6</em> 层，持续 2 秒）',
      '连招精研：终式回复提升至 <em>8%</em>；脱战每秒回复提升至 <em>7%</em>；攻击力提升至 <em>+15%</em>',
      '龙威精研：龙威冷却由 26 秒降至 <em>18</em> 秒；神威层数由 3 层提升至 <em>4</em> 层',
      '龙血强化：终式回复提升至 <em>10%</em>；脱战每秒回复提升至 <em>9%</em>；攻击力提升至 <em>+20%</em>；防御与生命上限各 <em>+10%</em>；不同终式连续释放的真伤由 6% 提升至 <em>8%</em> 最大生命'
    ];
    return rows[Math.max(1, Math.min(5, lv | 0)) - 1];
  }
  const val = (P.base ? (P.base + P.p * (lv - 1)) : (P.p * lv)) * 100;
  return (HERO_SK_ATTR_NM[P.k] || '属性') + ' <em>+' + Math.round(val) + '%</em>';
}
/* v318：技能介绍文案去掉正文中的多余空格（不改数据原文，只影响介绍框显示） */
function skCleanTxt(t) {
  return String(t == null ? '' : t).replace(/\s+/g, '');
}
function skCleanHtml(html) {
  return String(html == null ? '' : html).split(/(<[^>]*>)/).map(function(part){
    return part.charAt(0) === '<' ? part : part.replace(/\s+/g, '');
  }).join('');
}
function heroSkillInfoHTML(def, idx){
  if (!def) return '';
  let html = '';
  if (idx === 3) {
    const P = def.pas || { k: 'none', p: 0, n: '天赋', d: '' };
    const pMax = pasMax(def);
    html += '<div class="si-t">' + escHtml(P.n || '天赋') + '<u>冷却 —</u></div>';
    html += '<div class="si-d">介绍：' + escHtml(skCleanTxt(P.d || ('每级提升' + (HERO_SK_ATTR_NM[P.k] || '属性')))) + '</div>';
    if (P.k === 'dao') {
      for (let lv = 1; lv <= pMax; lv++) {
        html += '<div class="si-lv"><b>' + lv + '级</b>：技能伤害增加<em>' + Math.round(SK_LV_BONUS[lv - 1] * 100) + '%</em></div>';
      }
    } else {
      for (let lv = 1; lv <= pMax; lv++) {
        html += '<div class="si-lv"><b>' + lv + '级</b>：' + skCleanHtml(pasLevelEffectHTML(P, lv)) + '</div>';
      }
    }
  } else {
    const s = (def.skills || [])[idx];
    if (!s) return '';
    html += '<div class="si-t">' + escHtml(s.name) + '<u>冷却 ' + skCdTxt(s.cd || 0) + '</u></div>';
    html += '<div class="si-d">介绍：' + escHtml(skCleanTxt(s.desc || '')) + '</div>';
    for (let lv = 1; lv <= SK_LVMAX; lv++) {
      if (s.lvText && s.lvText[lv - 1]) {
        html += '<div class="si-lv"><b>' + lv + '级</b>：' + escHtml(skCleanTxt(s.lvText[lv - 1])) + '</div>';
      } else if (s.waveLv) {
        html += '<div class="si-lv"><b>' + lv + '级</b>：召唤次数<em>' + ((s.waves || 1) + lv * s.waveLv) + '次</em>（伤害不变）</div>';
      } else {
        html += '<div class="si-lv"><b>' + lv + '级</b>：技能伤害增加<em>' + Math.round(SK_LV_BONUS[lv - 1] * 100) + '%</em></div>';
      }
    }
  }
  return html;
}
function heroSkillCirclesHTML(h){
  const icons = (typeof SKILL_ICONS !== 'undefined' && SKILL_ICONS[h.id]) || [];
  const list = (h.skills || []).map((s, i) => ({ i, name: s.name, icon: icons[i] }));
  list.push({ i: 3, name: (h.pas && h.pas.n) || '天赋', icon: null });
  return '<div class="hsSkills">' + list.map(r =>
    '<button type="button" class="hsSk" data-i="'+r.i+'" title="'+escHtml(r.name)+'">' +
      (r.icon ? '<img src="'+r.icon+'" alt="" draggable="false">' : '<span>天</span>') +
    '</button>'
  ).join('') + '</div>';
}
/* v318：技能介绍框挂到英雄页（#heroes）上，不再被狭小的 .hsStage 裁住；
   v320：默认宽度为原最大宽度（520）的三分之一（约 173px）；若内容高度超出屏幕，
   在屏幕可容纳范围内逐步加宽，仍放不下才框内滚动 */
function ensureHeroSkInfo(){
  var d = document.getElementById('hsSkInfo');
  var host = document.getElementById('heroes') || document.getElementById('app') || document.body;
  if (!d) { d = document.createElement('div'); d.id = 'hsSkInfo'; d.className = 'hsSkInfo'; }
  if (d.parentNode !== host) host.appendChild(d);
  return d;
}
function placeHeroSkInfo(){
  var box = document.getElementById('hsSkInfo');
  if (!box || !box.classList.contains('show')) return;
  var aw = APPW || innerWidth, ah = APPH || innerHeight, edge = 8;
  var stage = document.querySelector('#heroDetail .hsStage');
  var cir = document.querySelector('#heroDetail .hsSkills');
  var S = stage ? stageBoxOf(stage) : null;
  var C = cir ? stageBoxOf(cir) : null;
  var maxScreenW = Math.max(160, aw - 2 * edge);
  var avail = C ? (C.l - 8 - edge) : (aw - 2 * edge);
  if (avail < 280) avail = aw - 2 * edge;   /* 屏幕极窄时优先保证可读宽度，箱子仍限制在屏内 */
  var cap = Math.max(180, Math.min(520, maxScreenW, avail));
  var maxH = Math.max(80, Math.round(ah - 2 * edge));
  var baseW = Math.max(60, Math.round(cap / 3));   /* v320：一般情况宽度 = 原最大宽度的三分之一（520→173px） */
  box.style.maxWidth = Math.round(cap) + 'px';
  box.style.maxHeight = maxH + 'px';
  var fits = function(px){
    box.style.width = Math.round(px) + 'px';
    return box.scrollHeight <= box.clientHeight + 0.5;
  };
  var w = baseW;
  if (!fits(w) && w < cap) {
    if (!fits(cap)) {
      w = cap; fits(w);                            /* 加宽到原上限仍超出屏幕：保持上限，改为框内滚动 */
    } else {
      var lo = w, hi = cap;                        /* 二分找出不超出屏幕所需的最小宽度 */
      while (hi - lo > 1) {
        var mid = Math.floor((lo + hi) / 2);
        if (fits(mid)) hi = mid; else lo = mid;
      }
      w = hi; fits(w);
    }
  }
  w = Math.round(box.offsetWidth || w);
  var h = box.offsetHeight;
  var anchorRight = C ? (C.l - 8) : (aw - edge);
  if (w > anchorRight - edge) anchorRight = aw - edge;
  var left = Math.min(Math.max(edge, anchorRight - w), Math.max(edge, aw - edge - w));
  var top = S ? (S.t + 8) : edge;
  top = Math.max(edge, Math.min(top, Math.max(edge, ah - edge - h)));
  box.style.left = Math.round(left) + 'px';
  box.style.top = Math.round(top) + 'px';
}
/* 技能介绍框不设关闭按钮：点击弹框以外的空白处即收起 */
function closeHeroSkillInfo(){
  heroSkillPick = null;
  const box = document.getElementById('hsSkInfo');
  if (box) { box.className = 'hsSkInfo'; box.innerHTML = ''; box.style.left = ''; box.style.top = ''; box.style.width = ''; box.style.maxWidth = ''; box.style.maxHeight = ''; }
  document.querySelectorAll('#heroDetail .hsSk.on').forEach(b => b.classList.remove('on'));
}
if (typeof document !== 'undefined' && !window.__hsSkBlankBound) {
  window.__hsSkBlankBound = true;
  document.addEventListener('click', function(ev){
    if (heroSkillPick === null) return;
    const t = ev.target;
    if (t && t.closest && t.closest('.hsSkInfo, .hsSk')) return;
    closeHeroSkillInfo();
  });
}
function renderHeroDetail(){
  const box = $('#heroDetail');
  if (!box) return;
  const skInfoBox = ensureHeroSkInfo();
  if (heroSkillPick === null) {
    skInfoBox.className = 'hsSkInfo'; skInfoBox.innerHTML = '';
    skInfoBox.style.left = ''; skInfoBox.style.top = ''; skInfoBox.style.width = ''; skInfoBox.style.maxWidth = ''; skInfoBox.style.maxHeight = '';
  }
  const h = HERO_MAP[heroPickId] || HERO_MAP[SAVE.main] || HEROES[0];
  heroPickId = h.id;
  const owned = heroOwned(h.id);
  const skins = heroSkinList(h);
  const savedSkin = heroCurrentSkin(h);
  const skin = heroPreviewSkin(h);
  const chosen = SAVE.main === h.id && savedSkin.id === skin.id;
  const art = skin.art || HERO_ART[h.id] || '';
  let ctaCls = 'hsCta', ctaTxt = '';
  if (owned) {
    if (chosen) { ctaCls += ' dim'; ctaTxt = '已出战'; }
    else { ctaCls += ' owned'; ctaTxt = '选择出战'; }
  } else {
    ctaTxt = heroBuyText(h);
    if (SAVE.coins < (h.price | 0)) ctaCls += ' dim';
  }
  box.innerHTML =
    '<div class="hsInfo">' +
      '<div class="hsStats">' +
        heroStatRows(h).map(r =>
          '<div class="hsStat"><span>'+r.k+'：</span><b>'+r.v+'</b></div>'
        ).join('') +
      '</div>' +
      (h.desc ? '<p class="hsDesc">'+h.desc+'</p>' : '') +
      '<button type="button" class="'+ctaCls+'" id="hsCta">'+ctaTxt+'</button>' +
    '</div>' +
    '<div class="hsStage">' +
      '<div class="hsName"><b>'+h.name+'</b><em>'+h.title+'</em></div>' +
      (art ? '<img src="'+art+'" alt="'+h.name+'">' : '<canvas width="320" height="360"></canvas>') +
      heroSkillCirclesHTML(h) +
    '</div>' +
    '<aside class="hsSkins"><div class="hsSkinTitle">皮肤</div>' +
      skins.map((s, i) =>
        '<button type="button" class="hsSkin'+(s.id === skin.id ? ' on' : '')+'" data-skin="'+s.id+'" title="'+escHtml(s.title || s.name || '')+'">'+
          (s.name || (i === 0 ? '默认' : String(i))) +
        '</button>'
      ).join('') +
    '</aside>';
  paintHeroAvatar(box.querySelector('.hsStage'), h, 160, 310, 3.1);
  /* 技能圈：点一下弹出该技能的介绍与逐级升级详情（弹框放在英雄页上层，宽度随内容放大且不超出屏幕） */
  const paintSkPick = () => {
    box.querySelectorAll('.hsSk').forEach(b => b.classList.toggle('on', +b.dataset.i === heroSkillPick));
  };
  const showHeroSkill = (i) => {
    if (!skInfoBox) return;
    if (heroSkillPick === i) {
      heroSkillPick = null;
      skInfoBox.className = 'hsSkInfo';
      skInfoBox.innerHTML = '';
      skInfoBox.style.left = ''; skInfoBox.style.top = ''; skInfoBox.style.width = ''; skInfoBox.style.maxWidth = ''; skInfoBox.style.maxHeight = '';
    } else {
      heroSkillPick = i;
      skInfoBox.innerHTML = heroSkillInfoHTML(h, i);
      skInfoBox.className = 'hsSkInfo show';
      placeHeroSkInfo();
    }
    paintSkPick();
  };
  box.querySelectorAll('.hsSk').forEach(btn => {
    btn.onclick = (ev) => { ev.stopPropagation(); showHeroSkill(+btn.dataset.i); };
  });
  if (heroSkillPick !== null) {
    const keepSk = heroSkillPick;
    heroSkillPick = null;
    showHeroSkill(keepSk);
  }
  box.querySelectorAll('.hsSkin').forEach(btn => {
    btn.onclick = () => {
      /* 只更新本页预览；不写 SAVE.skin、不同步房间，点“选择出战”后才真正生效 */
      heroSkinDraft[h.id] = btn.dataset.skin;
      renderHeroDetail();
    };
  });
  const cta = $('#hsCta');
  if (cta) {
    cta.className = ctaCls;
    cta.textContent = ctaTxt;
    cta.onclick = () => {
      if (owned) {
        if (chosen) return;
        SAVE.main = h.id;
        SAVE.skin[h.id] = skin.id;
        persist();
        /* 确认出战后，再把皮肤同步给等待房间里的其他玩家 */
        if (typeof ROOM !== 'undefined' && ROOM && SAVE.main === h.id) {
          if (typeof NET !== 'undefined') {
            NET.skin = roomSkinId();
            if (NET.seat >= 0) netPub({ t: 'seat', seat: NET.seat, ts: NET.seatAt, ready: !!NET.ready, name: NET.name, hero: NET.hero, skin: NET.skin, fabao: NET.fabao || [] });
          }
        }
        renderHeroList();
        renderHeroDetail();
        refreshHome();
        toast('已选择 ' + h.name + (skin.title ? ' · ' + skin.title : ''));
      } else {
        const bought = purchaseHero(h.id);
        if (bought.ok) {
          SAVE.skin[h.id] = skin.id;
          persist();
          renderHeroList();
          renderHeroDetail();
          refreshHome();
          SFX.skill();
          toast((bought.price > 0 ? '购买并解锁 ' : '免费解锁 ') + h.name);
        } else if (bought.reason === 'poor') {
          toast('元宝不足（' + bought.price + '）');
        }
      }
    };
  }
}
function renderHeroes(){
  if (!HERO_MAP[heroPickId]) heroPickId = SAVE.main;
  heroSkinDraft = {};
  renderHeroList();
  renderHeroDetail();
}

