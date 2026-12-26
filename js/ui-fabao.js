/* ============================================================
 * 夺桃像素版 · 功能模块：法宝页
 * 文件：js/ui-fabao.js
 * 最后修改：v351（BUILD 351 / 1.9.161，2026-12-22）
 * 本版本改动：v351 参数表同步：补入无常琴；13件法宝文案按参数表复制并删多余块；红孩儿/嫦娥/流沙/小白龙/白象王数值与技能机制同步
 * 说明：法宝三栏展示、拖拽备战、替换/卸下、属性与技能介绍渲染
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 法宝页（v257：三栏展示 + 复制拖拽备战） ============ */
function fabaoListOrdered(){
  return FABAO257.map((f, i) => ({ f, i }))
    .sort((a, b) => {
      const lockedDiff = Number(!fabaoOwned(a.f.id)) - Number(!fabaoOwned(b.f.id));
      return lockedDiff || a.i - b.i;
    })
    .map(x => x.f);
}
function fabaoCardHTML(f, selected){
  const owned = fabaoOwned(f.id);
  return '<div class="fbCard'+(selected?' sel':'')+(owned?'':' locked')+'" data-fb-id="'+f.id+'" title="'+f.name+(owned?'':'（未拥有）')+'">' +
    (owned ? '' : '<em>未解锁</em>') +
    '<img src="'+f.img+'" alt="'+f.name+'" draggable="false">' +
    '<div><b>'+f.name+'</b><span>'+(f.tier ? f.tier+' · 不可升级' : '最高等级 · 不可升级')+'</span></div></div>';
}
function renderTreasure(){
  const fb = normalizeFabaoSave();
  const list = $('#fbList'), detail = $('#fbDetail'), plans = $('#fbPlans');
  if (!list || !detail || !plans) return;
  const sel = FABAO_MAP[fb.selected] || FABAO257[0];
  const selOwned = fabaoOwned(sel.id);
  const fbBuyCls = selOwned ? 'fbBuyBtn owned' : ('fbBuyBtn' + (SAVE.coins < FABAO_PRICE ? ' poor' : ''));
  const fbBuyTxt = selOwned ? '已拥有' : (FABAO_PRICE + '元宝购买');

  list.innerHTML = '<h3 class="fbPanelTitle">法宝列表</h3><div class="fbListGrid">' +
    fabaoListOrdered().map(f => fabaoCardHTML(f, f.id === sel.id)).join('') + '</div>';
  detail.innerHTML =
    '<h3 class="fbPanelTitle">法宝介绍</h3>' +
    '<div class="fbArtWrap"><img class="fbArt" src="'+sel.img+'" alt="'+sel.name+'" draggable="false"></div>' +
    '<div class="fbTitle"><div class="fbTitleMain"><h2>'+(sel.tier ? sel.tier+'·'+sel.name : sel.name)+'</h2><span>'+(sel.tier ? sel.tier+' · 最高等级' : '最高等级')+'</span></div>' +
      '<button type="button" class="'+fbBuyCls+'" id="fbBuyBtn"'+(selOwned?' disabled':'')+'>'+fbBuyTxt+'</button></div>' +
    '<div class="fbInfo">' +
      '<p>'+(sel.intro || '')+'</p>' +
      '<h3>技能介绍</h3><p>'+escHtml(skCleanTxt(sel.effect))+'</p>' +
    '</div>';

  plans.innerHTML = '<h3 class="fbPanelTitle">法宝备战</h3>' + fb.plans.map((row, pi) => {
    const active = pi === fb.active;
    const slots = row.map((id, si) => {
      const f = id ? FABAO_MAP[id] : null;
      return '<div class="fbSlot '+(f?'filled':'empty')+(f && active?' canDrag':'')+'" data-plan="'+pi+'" data-slot="'+si+'">' +
        (f ? '<img src="'+f.img+'" alt="'+f.name+'" draggable="false">' : '') + '</div>';
    }).join('');
    const used = row.filter(Boolean).length;
    return '<div class="fbPlan'+(active?' sel':'')+'" data-plan-row="'+pi+'">' +
      '<div class="fbPlanHead"><b>方案 '+(pi+1)+'</b><em>'+(active?'● 出战中':(used+'/5 · 点击出战'))+'</em></div>' +
      '<div class="fbSlots">'+slots+'</div></div>';
  }).join('') + '<div class="fbHint">未拥有的法宝先在中间购买；已拥有法宝从法宝列表拖到任意方案的备战格保存，拖到已有法宝的格子会直接替换。只有当前出战方案的法宝可拖动，拖出原格子后松手即可卸下。</div>';

  const buyBtn = $('#fbBuyBtn');
  if (buyBtn && !selOwned) {
    buyBtn.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      const res = purchaseFabao(sel.id);
      if (res.ok) {
        SFX.skill();
        toast('购买并解锁 ' + sel.name);
        renderTreasure();
        refreshHome();
      } else if (res.reason === 'poor') {
        toast('元宝不足（' + FABAO_PRICE + '）');
      }
    });
  }

  list.querySelectorAll('.fbCard').forEach(card => {
    const id = card.getAttribute('data-fb-id');
    card.addEventListener('click', () => {
      if (Date.now() < (FABAO_UI.suppressClickUntil || 0)) return;
      fb.selected = id; persist(); renderTreasure(); SFX.skill();
    });
    card.addEventListener('pointerdown', e => fabaoDragStart(e, id));
  });
  plans.querySelectorAll('.fbPlan').forEach(rowEl => {
    rowEl.addEventListener('click', e => {
      if (Date.now() < (FABAO_UI.suppressClickUntil || 0)) return;
      const pi = +rowEl.getAttribute('data-plan-row');
      if (fb.active === pi) return;
      fb.active = pi; persist(); fabaoSyncToNet(); renderTreasure(); SFX.skill();
      toast('法宝方案 '+(pi+1)+' 出战');
    });
  });
  plans.querySelectorAll('.fbSlot.filled.canDrag').forEach(slotEl => {
    slotEl.addEventListener('pointerdown', e => {
      if (Date.now() < (FABAO_UI.suppressClickUntil || 0)) return;
      const pi = +slotEl.getAttribute('data-plan');
      const si = +slotEl.getAttribute('data-slot');
      if (pi !== fb.active || !fb.plans[pi] || !fb.plans[pi][si]) return;
      fabaoDragStart(e, fb.plans[pi][si], { type:'slot', plan:pi, slot:si, sourceEl:slotEl });
    });
  });
  requestAnimationFrame(syncFabaoCardMetrics);
  setTimeout(syncFabaoCardMetrics, 80);
}
function syncFabaoCardMetrics(){
  const list = $('#fbList');
  const body = (list && list.querySelector('.fbListGrid')) || list;
  const slot = document.querySelector('#fbPlans .fbSlot');
  if (!list || !body || !slot) return;
  if (window.matchMedia && !window.matchMedia('(orientation: landscape)').matches) {
    list.style.removeProperty('--fb-card-w');
    list.style.removeProperty('--fb-card-h');
    return;
  }
  const r = slot.getBoundingClientRect();
  const bodyH = body.clientHeight;
  const gap = parseFloat(window.getComputedStyle(body).rowGap) || 0;
  const listVisibleRows = 5;
  const h = Math.floor((bodyH - gap * (listVisibleRows - 1)) / listVisibleRows);
  if (r.width >= 12 && h >= 12) {
    list.style.setProperty('--fb-card-w', r.width + 'px');
    list.style.setProperty('--fb-card-h', h + 'px');
  }
}
window.addEventListener('resize', () => setTimeout(syncFabaoCardMetrics, 100));
window.addEventListener('orientationchange', () => setTimeout(syncFabaoCardMetrics, 180));
function fabaoDragStart(e, id, source){
  if (!e || (e.button !== undefined && e.button !== 0)) return;
  if (FABAO_UI.dragId != null) return;
  const f = FABAO_MAP[id]; if (!f) return;
  source = source || { type:'list' };
  if (source.type !== 'slot' && !fabaoOwned(id)) {
    toast('请先购买 ' + f.name);
    return;
  }
  const d = FABAO_UI;
  d.dragId = id; d.source = source.type || 'list';
  d.plan = Number.isInteger(source.plan) ? source.plan : -1;
  d.slot = Number.isInteger(source.slot) ? source.slot : -1;
  d.sourceEl = source.sourceEl || null;
  d.pointerId = e.pointerId; d.moved = false; d.removeArmed = false; d.removeHinted = false;
  d.startX = e.clientX; d.startY = e.clientY;
  document.querySelectorAll('.fbSlot.over,.fbSlot.deny,.fbSlot.dragSource').forEach(s => s.classList.remove('over','deny','dragSource'));
  if (d.sourceEl && d.sourceEl.classList) d.sourceEl.classList.add('dragSource');
  try { if (e.currentTarget && e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
  const ghost = document.createElement('img');
  ghost.className = 'fbDragGhost'; ghost.src = f.img; ghost.draggable = false;
  ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
  document.body.appendChild(ghost); d.ghost = ghost;
  window.addEventListener('pointermove', fabaoDragMove, { passive:false });
  window.addEventListener('pointerup', fabaoDragEnd, { once:true });
  window.addEventListener('pointercancel', fabaoDragCancel, { once:true });
}
function fabaoPointInRect(x, y, r){
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
function fabaoPointInsidePlans(x, y){
  const plans = $('#fbPlans');
  if (!plans || x == null || y == null) return false;
  return fabaoPointInRect(x, y, plans.getBoundingClientRect());
}
function fabaoPointOutsideSourceSlot(x, y){
  const d = FABAO_UI;
  if (x == null || y == null) return true;
  if (d.sourceEl && d.sourceEl.getBoundingClientRect) {
    return !fabaoPointInRect(x, y, d.sourceEl.getBoundingClientRect());
  }
  return !fabaoPointInsidePlans(x, y);
}
function fabaoSetRemoveArmed(armed){
  const d = FABAO_UI;
  d.removeArmed = !!armed;
  const plans = $('#fbPlans');
  if (plans && plans.classList) plans.classList.toggle('removeArmed', d.removeArmed);
  if (d.ghost && d.ghost.classList) d.ghost.classList.toggle('remove', d.removeArmed);
  if (d.removeArmed && !d.removeHinted) {
    d.removeHinted = true;
    toast('拖出原格子后松手即可卸下');
  }
}
function fabaoClearDragVisuals(){
  const d = FABAO_UI;
  document.querySelectorAll('.fbSlot.over,.fbSlot.deny,.fbSlot.dragSource').forEach(s => s.classList.remove('over','deny','dragSource'));
  const plans = $('#fbPlans');
  if (plans && plans.classList) plans.classList.remove('removeArmed');
  if (d.ghost) {
    if (d.ghost.classList) d.ghost.classList.remove('remove');
    d.ghost.remove();
  }
}
function fabaoSlotAtPoint(x, y){
  const el = document.elementFromPoint(x, y);
  const slot = el && el.closest ? el.closest('.fbPlan .fbSlot') : null;
  document.querySelectorAll('.fbSlot.over,.fbSlot.deny').forEach(s => { if (s !== slot) s.classList.remove('over','deny'); });
  if (slot) {
    const pi = +slot.getAttribute('data-plan');
    const si = +slot.getAttribute('data-slot');
    const fb = normalizeFabaoSave();
    const plan = fb.plans[pi];
    const duplicate = !!plan && plan.some((id, j) => j !== si && id === FABAO_UI.dragId);
    slot.classList.add(duplicate ? 'deny' : 'over');
  }
  return slot;
}
function fabaoDragMove(e){
  const d = FABAO_UI; if (!d.dragId || e.pointerId !== d.pointerId) return;
  if (!d.moved && Math.hypot(e.clientX-d.startX, e.clientY-d.startY) > 4) d.moved = true;
  if (!d.moved) return;
  e.preventDefault();
  if (d.ghost) { d.ghost.style.left = e.clientX+'px'; d.ghost.style.top = e.clientY+'px'; }
  if (d.source === 'slot') {
    fabaoSetRemoveArmed(fabaoPointOutsideSourceSlot(e.clientX, e.clientY));
  } else {
    fabaoSlotAtPoint(e.clientX, e.clientY);
  }
}
function fabaoDragEnd(e){
  const d = FABAO_UI;
  if (e && e.pointerId !== d.pointerId) return;
  window.removeEventListener('pointermove', fabaoDragMove);
  window.removeEventListener('pointercancel', fabaoDragCancel);
  const canRemove = !!(d.moved && d.source === 'slot' &&
    fabaoPointOutsideSourceSlot(e && e.clientX, e && e.clientY));
  let slot = null;
  if (d.moved && d.source !== 'slot') slot = fabaoSlotAtPoint(e.clientX, e.clientY);
  fabaoClearDragVisuals();
  if (d.moved) d.suppressClickUntil = Date.now() + 350;

  if (canRemove) {
    if (fabaoPlanRemoveAt(d.plan, d.slot)) {
      persist(); fabaoSyncToNet(); renderTreasure(); SFX.pick();
      toast('已从当前格子卸下');
    }
  } else if (slot) {
    const pi = +slot.getAttribute('data-plan'), si = +slot.getAttribute('data-slot');
    const fb = normalizeFabaoSave();
    if (fb.plans[pi]) {
      const oldId = fb.plans[pi][si];
      const copied = fabaoPlanCopyAt(fb.plans[pi], si, d.dragId);
      if (copied.ok) {
        persist(); fabaoSyncToNet(); renderTreasure(); SFX.pick();
        if (copied.replaced && copied.replaced !== d.dragId) {
          const oldName = (FABAO_MAP[copied.replaced] || {}).name || '原法宝';
          toast('已替换 ' + oldName);
        }
      } else if (copied.reason === 'duplicate') {
        toast('同一方案不能重复放入相同法宝');
      }
    }
  }
  FABAO_UI.dragId = null; FABAO_UI.source = 'list'; FABAO_UI.plan = -1; FABAO_UI.slot = -1;
  FABAO_UI.sourceEl = null; FABAO_UI.pointerId = null; FABAO_UI.ghost = null;
  FABAO_UI.moved = false; FABAO_UI.removeArmed = false; FABAO_UI.removeHinted = false;
}
function fabaoDragCancel(e){
  const d = FABAO_UI;
  if (e && e.pointerId !== d.pointerId) return;
  window.removeEventListener('pointermove', fabaoDragMove);
  fabaoClearDragVisuals();
  FABAO_UI.dragId = null; FABAO_UI.source = 'list'; FABAO_UI.plan = -1; FABAO_UI.slot = -1;
  FABAO_UI.sourceEl = null; FABAO_UI.pointerId = null; FABAO_UI.ghost = null;
  FABAO_UI.moved = false; FABAO_UI.removeArmed = false; FABAO_UI.removeHinted = false;
}

