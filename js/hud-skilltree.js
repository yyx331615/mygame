/* ============================================================
 * 夺桃像素版 · 功能模块：技能树与技能详情
 * 文件：js/hud-skilltree.js
 * 最后修改：v357（BUILD 357 / 1.9.167，2026-12-22）
 * 本版本改动：v357 动作链——冷却/蓄力指针改由 rAF 逐帧写角度（spinDegOf + spinTick，规则与 updateHUD 完全一致），
 *               不再跟着 10Hz 的 HUD 刷新一跳一格；暂停 / 结算自动停泵，角度没变不写样式
 * 说明：左侧技能树面板、技能详情浮层、技能介绍文案生成、加点交互
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 左侧英雄技能树面板（P0：默认折叠，顶栏 #skEntry 展开；折叠态不建行、不刷 DOM） ---------- */
let skTreeCollapsed = true, skTreeInited = false, skTreeMe = null;
function syncSkEntry() {
  var b = null;
  try { b = (typeof G !== 'undefined' && G && G.skEntry) || document.getElementById('skEntry'); } catch (e) {}
  if (!b) return;
  var open = !skTreeCollapsed;
  var want = open ? 'true' : 'false';
  if (b.getAttribute('aria-expanded') !== want) b.setAttribute('aria-expanded', want);
  var ttl = open ? '收起技能树' : '展开技能树';
  if (b.title !== ttl) b.title = ttl;
  if (b.classList.contains('on') !== open) b.classList.toggle('on', open);
  var sp = b.querySelector && b.querySelector('span');
  if (sp && sp.textContent !== '技能树') sp.textContent = '技能树';
}
function buildSkillTree(me) {
  skTreeMe = me || (typeof G !== 'undefined' && G && G.heroes && G.heroes[0]) || null;
  skTreeCollapsed = true; skTreeInited = false;
  closeSkInfo();
  var tree = $('#sktree'); if (!tree) return;
  if (skTreeMe) { skTreeMe.treeRows = null; skTreeMe.treeHead = null; skTreeMe.treeEl = tree; }
  if (tree.firstChild) tree.innerHTML = '';
  tree.classList.add('collapsed');
  tree.style.display = 'none';
  syncSkEntry();
}
function buildSkillTreeDOM(me) {
  const tree = $('#sktree'); if (!tree || !me) return;
  tree.innerHTML = '';
  me.treeRows = [];
  const head = document.createElement('div');
  head.className = 'tHead';
  head.innerHTML = '<span>技能树</span><em id="skPts"></em><button type="button" id="skToggle" class="tToggle" aria-label="收起技能树" title="收起技能树">−</button>';
  tree.appendChild(head);
  const skBtn = head.querySelector('.tToggle');
  if (skBtn) {
    skBtn.textContent = '−';
    if (skBtn.setAttribute) skBtn.setAttribute('aria-label', '收起技能树');
    skBtn.title = '收起技能树';
    if (skBtn.addEventListener) skBtn.addEventListener('pointerdown', ev => { ev.stopPropagation(); });
    if (skBtn.addEventListener) skBtn.addEventListener('click', ev => {
      ev.preventDefault(); ev.stopPropagation();
      collapseSkillTree();
    });
  }
  me.treeHead = head.querySelector('em');
  const list = me.def.skills.map((s, i) => ({ i, name: s.name, icon: (SKILL_ICONS[me.def.id] || [])[i] }));
  list.push({ i: 3, name: ((me.def.pas && me.def.pas.n) || '天赋'), icon: null });
  list.forEach(r => {
    const el = document.createElement('div');
    el.className = 'tRow';
    const ic = document.createElement('div'); ic.className = 'ic';
    if (r.icon) {
      const im = document.createElement('img'); im.src = r.icon; im.alt = ''; im.draggable = false;
      im.addEventListener('error', () => { im.style.display = 'none'; const t0 = document.createElement('i'); t0.textContent = '技'; ic.appendChild(t0); }, { once: true });
      ic.appendChild(im);
    }
    else { const t = document.createElement('i'); t.textContent = '天'; ic.appendChild(t); }
    const nm = document.createElement('div'); nm.className = 'nm';
    nm.innerHTML = '<b>' + r.name + '</b>' +
      '<div class="pRow"><div class="pips">' + '<s></s>'.repeat(r.i === 3 ? pasMax(me.def) : SK_LVMAX) + '</div><u class="lv">Lv0</u></div>';
    const pl = document.createElement('div'); pl.className = 'tPlus'; pl.textContent = '+';
    el.appendChild(ic); el.appendChild(nm); el.appendChild(pl);
    el.addEventListener('pointerdown', ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (G && G.on && !G.over && !G.paused) showSkillInfo(r.i, el);
    });
    pl.addEventListener('pointerdown', ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (G && G.on && !G.over && !G.paused) {
        upSkill(r.i);                       // 加点只加点，不弹技能详情
        const si = document.getElementById('skInfo');
        if (si) si.style.display = 'none';
      }
    });
    tree.appendChild(el);
    me.treeRows.push({ i: r.i, el, pips: Array.from(nm.querySelectorAll('.pips s')), pas: r.i === 3,
      lvEl: nm.querySelector('.lv'), plusEl: pl });
  });
  me.treeEl = tree;
  refreshTree();
}
function openSkillTree() {
  if (!skTreeMe) return;
  const tree = $('#sktree'); if (!tree) return;
  skTreeCollapsed = false; skTreeInited = true;
  tree.style.display = '';
  tree.classList.remove('collapsed');
  buildSkillTreeDOM(skTreeMe);
  if (typeof layoutHUD === 'function') layoutHUD();
  syncSkEntry();
}
function collapseSkillTree() {
  skTreeCollapsed = true; skTreeInited = false;
  closeSkInfo();
  if (skTreeMe) { skTreeMe.treeRows = null; skTreeMe.treeHead = null; }
  const tree = $('#sktree');
  if (tree) {
    if (tree.firstChild) tree.innerHTML = '';
    tree.classList.add('collapsed');
    tree.style.display = 'none';
  }
  syncSkEntry();
}
function toggleSkillTree() {
  if (skTreeCollapsed) openSkillTree(); else collapseSkillTree();
}
/* ---------- 技能树详情浮层：点一行弹出该技能每级加成 ---------- */
function escHtml(t) {
  return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}
function ensureSkInfo() {
  var d = document.getElementById('skInfo');
  if (!d) {
    d = document.createElement('div'); d.id = 'skInfo';
    d.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    (document.getElementById('app') || document.body).appendChild(d);
  }
  return d;
}
function closeSkInfo() {
  var d = document.getElementById('skInfo');
  if (d) d.style.display = 'none';
}
function skCdTxt(v) { return (Math.round(v * 10) / 10) + 's'; }
/* 技能详情：名字 + 冷却 / 介绍 / 升级效果（1~4 级技能伤害加 20/40/60/80%） */
function showSkillInfo(idx, el) {
  var me = G && G.heroes && G.heroes[0];
  if (!me || !el) return;
  var box = ensureSkInfo(), html = '';
  if (idx === 3) {
    var P = me.def.pas || { k: 'none', p: 0, n: '天赋', d: '' };
    var NM = { atk: '攻击力', hp: '生命上限', spd: '移动速度', as: '攻击速度', dmg: '技能伤害', pdmg: '普攻伤害', cd: '冷却缩减', ls: '生命偷取', def: '伤害减免', none: '属性' };
    var cur = me.pasLv || 0, pMax = pasMax(me.def);
    if (P.k === 'dao') {
      /* 触发型被动（小青·刀意）：冷却写死，等级只给本技能加成，跟主动技能同一套面板 */
      html += '<div class="si-t">' + escHtml(P.n || '天赋') + '<u>冷却 ' + skCdTxt((P.cd || 3) * (me.cdMul || 1)) + '</u></div>';
      html += '<div class="si-d">介绍：' + escHtml(skCleanTxt(P.d || '')) + '</div>';
      for (var lvd = 1; lvd <= pMax; lvd++) {
        html += '<div class="si-lv' + (lvd === cur ? ' cur' : '') + '"><b>' + lvd + '级</b>：技能伤害增加<em>'
          + Math.round(SK_LV_BONUS[lvd - 1] * 100) + '%</em></div>';
      }
    } else {
      html += '<div class="si-t">' + escHtml(P.n || '天赋') + '<u>冷却 —</u></div>';
      html += '<div class="si-d">介绍：' + escHtml(skCleanTxt(P.d || ('每级提升' + (NM[P.k] || '属性')))) + '</div>';
      for (var lv = 1; lv <= pMax; lv++) {
        html += '<div class="si-lv' + (lv === cur ? ' cur' : '') + '"><b>' + lv + '级</b>：'
          + skCleanHtml(pasLevelEffectHTML(P, lv)) + '</div>';
      }
    }
  } else {
    var s = me.def.skills[idx], cur2 = me.sklv[idx] || 0;
    html += '<div class="si-t">' + escHtml(s.name) + '<u>冷却 ' + skCdTxt(skillCd(me, idx)) + '</u></div>';
    html += '<div class="si-d">介绍：' + escHtml(skCleanTxt(s.desc || '')) + '</div>';
    for (var lv2 = 1; lv2 <= SK_LVMAX; lv2++) {
      if (s.lvText && s.lvText[lv2 - 1]) {
        html += '<div class="si-lv' + (lv2 === cur2 ? ' cur' : '') + '"><b>' + lv2 + '级</b>：' + escHtml(skCleanTxt(s.lvText[lv2 - 1])) + '</div>';
      } else if (s.waveLv) {
        /* 只加次数、不加伤害的技能（小青·千蛇刀阵）：升级效果写召唤次数 */
        html += '<div class="si-lv' + (lv2 === cur2 ? ' cur' : '') + '"><b>' + lv2 + '级</b>：召唤次数<em>'
          + ((s.waves || 1) + lv2 * s.waveLv) + '次</em>（伤害不变）</div>';
      } else {
        html += '<div class="si-lv' + (lv2 === cur2 ? ' cur' : '') + '"><b>' + lv2 + '级</b>：技能伤害增加<em>'
          + Math.round(SK_LV_BONUS[lv2 - 1] * 100) + '%</em></div>';
      }
    }
  }
  html += '<div class="si-f"><span class="si-bt">加点 +1</span>' + (me.pts ? ('剩余点数 ' + me.pts) : '技能点不足') + '</div>';
  box.innerHTML = '<div class="si-inner">' + html + '</div>';
  box.style.display = 'block';
  /* v318：选宽的一侧放下技能详情；v321：默认宽度为原上限的三分之一（560→187px），
     纵向长度超出屏幕时在屏幕可容纳范围内逐步加宽，仍放不下才框内滚动 */
  var R = stageBoxOf(el);
  var treeEl = document.getElementById('sktree');
  var T = treeEl ? stageBoxOf(treeEl) : R;
  var aw = APPW || innerWidth, ah = APPH || innerHeight;
  var EDGE = 10, GAP = 10, CAP = 560, MINW = 180;
  var rightRoom = Math.max(0, aw - EDGE - (T.r + GAP));
  var leftRoom = Math.max(0, T.l - GAP - EDGE);
  var side = 'sideR';
  if (rightRoom < MINW && leftRoom > rightRoom) side = 'sideL';
  var room = side === 'sideR' ? rightRoom : leftRoom;
  var maxW = room > 0 ? Math.min(CAP, room) : Math.min(CAP, aw - 2 * EDGE);
  maxW = Math.max(Math.min(MINW, aw - 2 * EDGE), maxW);
  var baseW = Math.max(60, Math.round(maxW / 3));   /* v321：一般情况宽度 = 原最大宽度的三分之一（560→187px） */
  box.style.minWidth = '0px';
  box.style.maxWidth = Math.round(maxW) + 'px';
  var inner = box.querySelector('.si-inner');
  if (inner) inner.style.maxHeight = Math.max(80, ah - 2 * EDGE - 17) + 'px';
  box.style.left = '0px'; box.style.top = '0px';
  var fits = function (px) {
    box.style.width = Math.round(px) + 'px';
    return !inner || inner.scrollHeight <= inner.clientHeight + 0.5;
  };
  var w = baseW;
  if (!fits(w) && w < maxW) {
    if (!fits(maxW)) {
      w = maxW; fits(w);                            /* 加宽到原上限仍超出屏幕：保持上限，改为框内滚动 */
    } else {
      var lo = w, hi = maxW;                        /* 二分找出不超出屏幕所需的最小宽度 */
      while (hi - lo > 1) {
        var mid = Math.floor((lo + hi) / 2);
        if (fits(mid)) hi = mid; else lo = mid;
      }
      w = hi; fits(w);
    }
  }
  w = Math.round(box.offsetWidth || w);
  var h = box.offsetHeight;
  var left = side === 'sideR' ? (T.r + GAP) : (T.l - GAP - w);
  if (left + w > aw - EDGE) left = aw - EDGE - w;
  if (left < EDGE) left = EDGE;
  var mid = (R.t + R.b) / 2;
  var top = mid - h / 2;
  if (top < EDGE) top = EDGE;
  if (top + h > ah - EDGE) top = Math.max(EDGE, ah - EDGE - h);
  box.className = side;
  box.style.left = Math.round(left) + 'px'; box.style.top = Math.round(top) + 'px';
  box.style.setProperty('--ar', Math.round(Math.min(Math.max(mid - top - 5, 10), Math.max(10, h - 16))) + 'px');
  var bt = box.querySelector('.si-bt');
  if (bt) bt.onclick = function () { upSkill(idx); showSkillInfo(idx, el); };
  setTimeout(function () {
    document.addEventListener('pointerdown', function hh(e) {
      if (box.contains(e.target) || el.contains(e.target)) return;
      closeSkInfo();
      document.removeEventListener('pointerdown', hh, true);
    }, true);
  }, 0);
}
/* 加点：idx 0~2 主动技能，3 天赋。
   联机时从机这一下只是「请求」，真正的加点在主机执行并把结果发回来；
   以前从机只改本地，主机 120ms 一次的慢包立刻把 sklv/pts 冲回原样，看着就是「点不动」 */
function upSkill(idx) {
  const me = G && G.heroes && G.heroes[0];
  if (!me) return;
  const ok = spendPoint(me, idx);
  if (!ok) return;
  if (G.net && G.net.role === 'guest') {
    try { netToHost({ t: 'sk', i: idx | 0 }); } catch (e) {}
  }
  updateHUD();
}
function spendPoint(me, idx) {
  if (!me) return false;
  const max = idx === 3 ? pasMax(me.def) : SK_LVMAX;
  const cur = idx === 3 ? (me.pasLv || 0) : (me.sklv[idx] || 0);
  if (cur >= max) return false;
  if (!me.pts) {
    if (me.isPlayer) G.fx.push({ x: me.x, y: me.y - 52, txt: '技能点不足', t: 0.7, col: '#ffb0b0' });
    return false;
  }
  if (idx === 3) {
    me.pasLv = cur + 1; recalcHero(me);        // 加点成功：三个技能的剩余冷却按新系数当场缩短
    const PD = me.def.pas || {};
    if (G && G.fx && PD.k === 'dao') {
      const bonus = Math.round((skillLvMul(me.pasLv || 0) - 1) * 100);
      G.fx.push({ x: me.x, y: me.y - 78, txt: '刀意 技能加成 +' + bonus + '%', t: 1.0, col: '#7ce0c0' });
      G.fx.push({ x: me.x, y: me.y - 100, txt: '斩击 ' + Math.round((PD.ratio || 2) * 100 * skillLvMul(me.pasLv || 0)) + '% 伤害 · 全额回血', t: 1.5, col: '#7ce0c0' });
    } else if (G && G.fx && PD.k === 'dog') {
      const ratio = (PD.baseRatio || 0) + (PD.growRatio || 0) * (me.pasLv || 0);
      G.fx.push({ x: me.x, y: me.y - 78, txt: '哮天犬伤害 ' + Math.round(ratio * 100) + '% 攻击力', t: 1.2, col: '#ffd9a0' });
    } else if (G && G.fx && PD.k === 'sanmei') {
      const rs = PD.ratios || [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
      const lvS = Math.min(Math.max(me.pasLv || 0, 0), rs.length - 1);
      const ratio = rs[lvS] != null ? rs[lvS] : 0.5;
      const stS = (PD.stuns && PD.stuns[lvS]) || 0;
      G.fx.push({ x: me.x, y: me.y - 78, txt: '三昧真火爆炸 ' + Math.round(ratio * 100) + '% 攻击力' + (stS > 0 ? ' · 眩晕' + stS + '秒' : ''), t: 1.2, col: '#ffb066' });
    } else if (G && G.fx && PD.k === 'as') {
      const bonus = (PD.base || 0) + (PD.p || 0) * (me.pasLv || 0);
      G.fx.push({ x: me.x, y: me.y - 78, txt: '普攻攻速 +' + Math.round(bonus * 100) + '%', t: 1.0, col: '#ffd166' });
      G.fx.push({ x: me.x, y: me.y - 100, txt: '普攻间隔 ' + atkInterval(me).toFixed(2) + 's', t: 1.4, col: '#ffd166' });
    } else if (G && G.fx && PD.k === 'cd') {
      const red = (PD.base || 0) + (PD.p || 0) * (me.pasLv || 0);
      G.fx.push({ x: me.x, y: me.y - 78, txt: '全技能冷却 -' + Math.round(red * 100) + '%', t: 1.0, col: '#9fe8ff' });
      // 顺便把三个技能的「新冷却」直接报出来，不用玩家自己算
      G.fx.push({ x: me.x, y: me.y - 100, txt: '冷却 ' + [0, 1, 2].map(i2 => skillCd(me, i2).toFixed(1)).join(' / ') + 's', t: 1.5, col: '#9fe8ff' });
    } else if (G && G.fx && PD.k === 'bx') {
      const ratio = Math.round((1 + 0.5 * (me.pasLv || 0)) * 100);
      G.fx.push({ x: me.x, y: me.y - 78, txt: '嗜血连击 ' + ratio + '% 伤害', t: 1.2, col: '#ffd28a' });
    } else if (G && G.fx) {
      G.fx.push({ x: me.x, y: me.y - 78, txt: '全技能冷却 -' + Math.round((PD.p || 0) * 100) + '%', t: 1.0, col: '#9fe8ff' });
      // 顺便把三个技能的「新冷却」直接报出来，不用玩家自己算
      G.fx.push({ x: me.x, y: me.y - 100, txt: '冷却 ' + [0, 1, 2].map(i2 => skillCd(me, i2).toFixed(1)).join(' / ') + 's', t: 1.5, col: '#9fe8ff' });
    }
  }
  else me.sklv[idx] = cur + 1;
  me.pts--;
  if (me.isPlayer) SFX.pick();
  const nm = idx === 3 ? me.def.pas.n : me.def.skills[idx].name;
  G.fx.push({ x: me.x, y: me.y - 52, txt: nm + ' Lv.' + (cur + 1), t: 0.9, col: '#c8ff9a' });
  return true;
}
/* v380：HUD DOM 写入去重——同值不写。updateHUD 每 0.1 秒跑一次，原来无论值变没变都重写
   className / textContent / innerHTML，浏览器每 100ms 就要做一次样式重算与局部重绘。 */
function hudText(el, v) { if (el && el._tv !== v) { el._tv = v; el.textContent = v; } }
function hudHTML(el, v) { if (el && el._hv !== v) { el._hv = v; el.innerHTML = v; } }
function hudWidth(el, v) { if (el && el._wv !== v) { el._wv = v; el.style.width = v; } }
function hudCls(el, v) { if (el && el._cv !== v) { el._cv = v; el.className = v; } }
function hudOpacity(el, v) { if (el && el._ov !== v) { el._ov = v; el.style.opacity = v; } }
function refreshTree() {
  if (skTreeCollapsed || !skTreeInited) return;   // P0：折叠态不写任何技能树 DOM
  const me = G && G.heroes && G.heroes[0];
  if (!me || !me.treeRows) return;
  if (me.treeHead) {
    hudText(me.treeHead, me.pts ? ('+' + me.pts) : '');
    hudCls(me.treeHead, me.pts ? 'on' : '');
  }
  me.treeRows.forEach(r => {
    const lv = r.pas ? (me.pasLv || 0) : (me.sklv[r.i] || 0);
    const max = r.pas ? pasMax(me.def) : SK_LVMAX;
    r.pips.forEach((s, k) => hudCls(s, k < lv ? 'f' : ''));
    const canUp = me.pts > 0 && lv < max;
    hudCls(r.el, 'tRow' + (canUp ? ' up' : '') + (lv >= max ? ' max' : ''));
    const lvEl = r.lvEl || r.el.querySelector('.lv');
    if (lvEl) hudText(lvEl, lv >= max ? 'MAX' : ('Lv' + lv));
    const plus = r.plusEl || r.el.querySelector('.tPlus');
    if (plus) hudText(plus, lv >= max ? '满' : '+');
  });
}
var HUD_SPEC = null;
function layoutHUD() {
  if (!HUD_SPEC || !HUD_SPEC.length) return;
  const k = Math.min(APPW / 1188, APPH / 540);
  HUD_SPEC.forEach(b => {
    const r = b.r * k, el = b.el;
    el.style.width = el.style.height = (r * 2) + 'px';
    el.style.left = (APPW - (1188 - b.x) * k - r) + 'px';
    el.style.top = (APPH - (540 - b.y) * k - r) + 'px';
    if (!el.querySelector) return;
    el.querySelectorAll('.lb').forEach(s => { s.style.fontSize = '12px'; });
    const rn = el.querySelector('.rn');
    if (rn) rn.style.fontSize = '12px';
    const cd = el.querySelector('.cd');
    if (cd) cd.style.fontSize = '15px';
  });
  const me0 = G && G.heroes && G.heroes[0];
  if (me0 && me0.treeEl) me0.treeEl.style.transform = 'scale(' + (Math.min(k, 0.95)).toFixed(3) + ')';
  /* P0 验收补项⑤：小地图描金玻璃框跟着 miniBox 尺寸/位置走（CSS border-image 叠加，不占 canvas 绘制） */
  try {
    if (typeof miniBox === 'function' && typeof VW === 'number' && VW > 0 && typeof VH === 'number' && VH > 0) {
      let mf = document.getElementById('miniFrame');
      if (!mf) {
        const hud = document.getElementById('hud');
        if (hud) { mf = document.createElement('div'); mf.id = 'miniFrame'; mf.setAttribute('aria-hidden', 'true'); hud.insertBefore(mf, hud.firstChild); }
      }
      if (mf) {
        const MG = miniBox(), sx = APPW / VW, sy = APPH / VH;
        mf.style.left = (MG.mx * sx - 2) + 'px';
        mf.style.top = (MG.my * sy - 2) + 'px';
        mf.style.width = (MG.MW * sx + 4) + 'px';
        mf.style.height = (MG.MS * sy + 4) + 'px';
      }
    }
  } catch (eMf) {}
}
/* P0：按钮三态类切换（常态 / 冷却变暗 cooling / 可用金边呼吸 ready），只切 class，不改计时与布局 */
function skState(el, st) {
  if (!el || !el.classList) return;
  const cool = st === 'cooling';
  const ready = st === 'ready';
  if (el.classList.contains('cooling') !== cool) el.classList.toggle('cooling', cool);
  if (el.classList.contains('ready') !== ready) el.classList.toggle('ready', ready);
}
/* v354：技能冷却/蓄力指针。--cda 为从正上方起顺时针旋转角度，转满 360° 即冷却完成
   P0：保留原 conic-gradient 指针逻辑，同时恢复圆内 15px 居中冷却数字（.cdNum）；清空时不动其他子节点 */
function cdSpinClear(c) {
  if (!c) return;
  let changed = false;
  if (c.classList.contains('charge')) { c.classList.remove('charge'); changed = true; }
  if (c.classList.contains('cool')) { c.classList.remove('cool'); changed = true; }
  if (c._cdaV) {
    if (c.style.removeProperty) c.style.removeProperty('--cda');
    c._cdaV = '';
    changed = true;
  }
  if (c._num && c._num.textContent) { c._num.textContent = ''; changed = true; }
  const b = c.parentElement;
  if (b && b.classList && b.classList.contains('cooling')) { b.classList.remove('cooling'); changed = true; }
  return changed;
}
function cdSpinShow(c, p, charge, label) {
  if (!c) return;
  const deg = Math.max(0, Math.min(1, Number(p) || 0)) * 360;
  const vs = deg.toFixed(1) + 'deg';
  const cls = charge ? 'charge' : 'cool';
  const txt = label == null ? '' : String(label);
  const b = c.parentElement;
  /* v380：同一种指针已在显示时只更新角度/数字，不再先清 class 再加回来（每 0.1 秒一次的无谓样式失效） */
  if (c.classList.contains(cls) && c.style.display === 'flex') {
    if (c._cdaV !== vs) { c._cdaV = vs; if (c.style.setProperty) c.style.setProperty('--cda', vs); }
    if (c._num && c._num.textContent !== txt) c._num.textContent = txt;
    if (b) skState(b, 'cooling');
    spinKick();
    return;
  }
  cdSpinClear(c);
  c.style.display = 'flex';
  c.classList.add(cls);
  if (c._num) { if (c._num.textContent !== txt) c._num.textContent = txt; }
  else if (c.textContent) c.textContent = '';
  if (c.style.setProperty) c.style.setProperty('--cda', vs);
  c._cdaV = vs;
  if (b) skState(b, 'cooling');
  spinKick();                         // v357：一显示指针就点火逐帧推进（幂等：已在跑则什么都不做）
}
/* v357：冷却 / 蓄力指针逐帧推进。
   以前 --cda 只在 updateHUD 里写，而 HUD 最多 10Hz 刷新一次 → 60Hz 屏上指针每 6 帧才挪一格（高刷屏更碎），
   蓄力那一下（0.2~1.0s）看起来像在跳格。现在用 rAF 自循环按「真实剩余时间 / 总时长」逐帧算角度：
   - spinDegOf 的规则与 updateHUD 一一对应（蓄力 > 充能 > 白象旋枪「收」> 冷却 > 4 号位仙鹤冷却）；
   - 只有角度变了才写 --cda（一帧最多 3 个技能键，各一次 setProperty），不跑 updateHUD、不读写布局；
   - 暂停 / 结算 / 页面隐藏时停泵（不排下一帧 rAF），恢复后下一次 HUD 刷新或技能事件会重新点火；
   - 角度只由 G 里的计时字段决定（与逻辑同一套时钟），所以 60Hz / 高刷 / CPU 降速下转速一致。 */
function spinDegOf(me, i) {
  if (!me || !me.def) return null;
  const cl = (v) => Math.max(0, Math.min(1, v)) * 360;
  if (i < 3) {
    const sd = me.def.skills[i] || {};
    if ((me.castT || 0) > 0 && me.castIdx === i) {
      const cm = me.castMax > 0 ? me.castMax : Math.max(0.001, me.castT || 0.001);
      return cl(1 - (me.castT || 0) / cm);
    }
    if (sd.charges) {
      const n = (me.skChg && me.skChg[i]) | 0, mx = sd.charges | 0;
      if (n < mx) { const total = skillCd(me, i); return cl(total > 0 ? ((me.skChgT && me.skChgT[i]) || 0) / total : 1); }
      return null;
    }
    if (i === 2 && me.def.id === 'baixiangwang' && me.bxSpear) return null;   // 旋枪态显示「收」，不转圈
    const cd = me.cds[i] || 0;
    if (cd > 0) { const total = skillCd(me, i); return cl(total > 0 ? 1 - cd / total : 1); }
    return null;
  }
  if (i === 4) {
    const cd = me.craneCd || 0;
    if (cd > 0) {
      const total = (me.craneMax || 30) * ((typeof fabaoActive === 'function' && fabaoActive(me, 'ruyi')) ? 0.60 : 1);
      return cl(total > 0 ? 1 - cd / total : 1);
    }
  }
  return null;
}
let _spinRAF = 0;
function spinLive() {
  try { return typeof G !== 'undefined' && G && G.on && !G.over && !G.paused && !(typeof document !== 'undefined' && document.hidden); } catch (e) { return false; }
}
function spinKick() {
  if (_spinRAF || !spinLive() || typeof requestAnimationFrame !== 'function') return;
  _spinRAF = requestAnimationFrame(spinTick);
}
function spinTick() {
  _spinRAF = 0;
  if (!spinLive()) return;
  const me = G.heroes && G.heroes[0];
  if (!me || !me.skillEls) return;
  let live = false;
  for (let i = 0; i < 5; i++) {
    if (i === 3) continue;
    const el = me.skillEls[i];
    if (!el) continue;
    const c = el._cd || el.querySelector('.cd');
    if (!c || !c.classList) continue;
    if (!c.classList.contains('charge') && !c.classList.contains('cool')) continue;
    live = true;
    const deg = spinDegOf(me, i);
    if (deg == null) continue;
    const v = deg.toFixed(1) + 'deg';
    if (c._cdaV !== v) { c._cdaV = v; if (c.style.setProperty) c.style.setProperty('--cda', v); }
  }
  if (live) _spinRAF = requestAnimationFrame(spinTick);
}
function updateHUD() {
  const me = G.heroes[0];
  if (G.testMode) {
    const dm = G.testDummy;
    if (!G.tb0b) G.tb0b = G.tb0.querySelector('b');
    if (!G.tb1b) G.tb1b = G.tb1.querySelector('b');
    hudText(G.tb0b, '玩家');
    hudText(G.tb1b, String(dm ? (dm.alive ? Math.ceil(Math.max(0, dm.hp)) : 0) : 0));
    hudHTML(G.clock, '测试模式<s>' + (dm && dm.alive
      ? ('木桩 ' + Math.ceil(Math.max(0, dm.hp)) + ' / ' + dm.maxHp)
      : ('原地复活 ' + Math.max(0, dm ? dm.respawnT : 0).toFixed(1) + 's')) + '</s>');
  } else {
    const a = teamPeach(0), b = teamPeach(1);
    if (!G.tb0b) G.tb0b = G.tb0.querySelector('b');
    if (!G.tb1b) G.tb1b = G.tb1.querySelector('b');
    if (!G.tb0p) G.tb0p = G.tb0.querySelector('.ptn');
    if (!G.tb1p) G.tb1p = G.tb1.querySelector('.ptn');
    hudText(G.tb0b, String(Math.floor(a)));
    hudText(G.tb1b, String(Math.floor(b)));
    const cnt0 = G.points.filter(p => p.owner === 0).length, cnt1 = G.points.filter(p => p.owner === 1).length;
    hudText(G.tb0p, '我方据点 ' + cnt0);
    hudText(G.tb1p, '敌方据点 ' + cnt1);
    G.heroes.forEach(h => { if (h.hudDot) hudOpacity(h.hudDot, h.alive ? '1' : '0.25'); });
    const left = Math.max(0, CFG.duration - G.t);
    const st = G.final.team >= 0 ? ('决胜 ' + Math.ceil(G.final.t) + 's') : (G.t < CFG.treeOpen ? '桃树 ' + Math.ceil(CFG.treeOpen - G.t) + 's 后开花' : '夺桃中');
    hudHTML(G.clock, Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') + '<s>' + st + '</s>');
  }
  hudWidth(document.getElementById('hpFill'), clamp(me.hp / me.maxHp * 100, 0, 100) + '%');
  hudText(document.getElementById('hpTxt'), Math.max(0, Math.round(me.hp)) + ' / ' + Math.round(me.maxHp));
  /* v316：左下角蓝色经验条 + 前置当前等级（Lv15 格式，不带点） */
  const xpFillEl = document.getElementById('xpFill');
  if (xpFillEl) hudWidth(xpFillEl, (heroXpRatio(me) * 100).toFixed(2) + '%');
  const xpLvEl = document.getElementById('xpLv');
  if (xpLvEl) hudText(xpLvEl, 'Lv' + Math.max(1, ((me.level | 0) || 1)));
  /* v317：经验条数值（与血条「当前 / 上限」一致：当前经验 / 升到下一级所需；16 级满级显示当前累计 / 满级） */
  const xpTxtEl = document.getElementById('xpTxt');
  if (xpTxtEl) {
    const lvNow = Math.max(1, ((me.level | 0) || 1));
    const xpNow = Math.max(0, Math.floor(me.xp || 0));
    hudText(xpTxtEl, lvNow >= 16 ? (xpNow + ' / 满级') : (xpNow + ' / ' + heroXpNeed(me)));
  }
  const spdTxt = Math.round(heroMoveSpeed(me) * DIST_PER_PX);
  hudHTML(document.getElementById('lvTag'), '<i class="pIco"></i> ' +
    Math.floor(me.peaches) + '/' + me.cap + '　速度：' + spdTxt);
  renderHeroBuffs(me);
  const wt = document.getElementById('wepTag');
  hudText(wt, me.wep ? '冰' : '红');
  me.skillEls.forEach((el, i) => {
    const c = el._cd || el.querySelector('.cd');
    if (i < 3) {
      const sd = me.def.skills[i] || {};
      const chgEl = el._chg || el.querySelector('.chg');
      const charging = (me.castT || 0) > 0 && me.castIdx === i;
      const cm = me.castMax > 0 ? me.castMax : Math.max(0.001, me.castT || 0.001);
      const castP = 1 - (me.castT || 0) / cm;
      if (sd.charges) {
        /* 充能型（二郎神三连斩）：角标显示还剩几层；只要还有层在回能，指针就继续转圈（即使还有可用层） */
        const n = (me.skChg && me.skChg[i]) | 0;
        const mx = sd.charges | 0;
        if (chgEl) { chgEl.textContent = n; chgEl.style.display = n > 0 ? 'block' : 'none'; }
        if (charging) { cdSpinShow(c, castP, true, ''); return; }
        if (n < mx) {
          const total = skillCd(me, i);
          const t = (me.skChgT && me.skChgT[i]) || 0;
          cdSpinShow(c, total > 0 ? Math.max(0, Math.min(1, t / total)) : 1, false, t > 0 ? Math.ceil(t) : '');
        } else {
          cdSpinClear(c); c.style.display = 'none'; skState(el, 'ready');
        }
        return;
      }
      if (chgEl) chgEl.style.display = 'none';
      /* 蓄力类技能前摇期间显示随蓄力进度转圈的指针 */
      if (charging) { cdSpinShow(c, castP, true, ''); return; }
      /* 白象王·旋枪落地态：2 技能键常亮显示“收”，点击即收回（不显示冷却指针） */
      if (i === 2 && me.def.id === 'baixiangwang' && me.bxSpear) {
        if (me.bxSpear.state === 2) {
          cdSpinClear(c);
          c.style.display = 'flex';
          if (c._num) c._num.textContent = '收'; else c.textContent = '收';
          skState(el, 'ready');
          return;
        }
        cdSpinClear(c); c.style.display = 'none'; skState(el, 'normal'); return;
      }
      const cd = me.cds[i] || 0;
      if (cd > 0) {
        const total = skillCd(me, i);
        cdSpinShow(c, total > 0 ? 1 - cd / total : 1, false, Math.ceil(cd));
      } else { cdSpinClear(c); c.style.display = 'none'; skState(el, 'ready'); }
    } else if (i === 3) {
      const has = !!me.rune;
      const rn = el._rn || el.querySelector('.rn');
      if (rn) rn.textContent = has ? me.rune : '符';
      el.style.opacity = has ? 1 : 0.9;
      skState(el, has ? 'ready' : 'normal');
      cdSpinClear(c); c.style.display = 'none';
    } else {
      const cd = me.craneCd || 0;
      if (cd > 0) {
        const total = (me.craneMax || 30) * ((typeof fabaoActive === 'function' && fabaoActive(me, 'ruyi')) ? 0.60 : 1);
        cdSpinShow(c, total > 0 ? 1 - cd / total : 1, false, Math.ceil(cd));
      } else { cdSpinClear(c); c.style.display = 'none'; skState(el, 'ready'); }
    }
  });
  /* 小白龙专属：普攻键=龙斩（6 秒冷却显示指针+终式图标切换）；龙突/龙舞在终式就绪或神威期间切换为终式图标 */
  if (xblIs(me) && me.atkEl) {
    const strongAtk = xblFinaleReady(me, 0);
    const aurl = strongAtk ? XBL_ART.atk1 : XBL_ART.atk;
    if (me.atkEl._img && me.atkEl._imgSrc !== aurl) { me.atkEl._img.src = aurl; me.atkEl._imgSrc = aurl; }
    const ac = me.atkEl._cd || me.atkEl.querySelector('.cd');
    if (ac) {
      const cd0 = me.xblAtkCd || 0;
      if (cd0 > 0) {
        const total = 6 * (me.cdMul || 1);
        cdSpinShow(ac, total > 0 ? 1 - cd0 / total : 1, false, Math.ceil(cd0));
      } else { cdSpinClear(ac); ac.style.display = 'none'; skState(me.atkEl, 'ready'); }
    }
    const dstrong = xblFinaleReady(me, 1), sstrong = xblFinaleReady(me, 2);
    [['s0', dstrong], ['s1', sstrong]].forEach((q, k) => {
      const el = me.skillEls[k]; if (!el || !el._img) return;
      const u = q[1] ? XBL_ART[q[0] + '_1'] : XBL_ART[q[0]];
      if (u && el._imgSrc !== u) { el._img.src = u; el._imgSrc = u; }
    });
  } else if (me.atkEl) {
    /* 普通英雄普攻键常驻可用态（金边呼吸），冷却/蓄力由上面各技能槽处理 */
    const ac = me.atkEl._cd || me.atkEl.querySelector('.cd');
    if (ac && ac.style.display !== 'none') { cdSpinClear(ac); ac.style.display = 'none'; }
    skState(me.atkEl, 'ready');
  }
  refreshTree();
}

