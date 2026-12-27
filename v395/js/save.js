/* ============================================================
 * 夺桃像素版 · 功能模块：本地存档与备战方案
 * 文件：js/save.js
 * 最后修改：v319（BUILD 319 / 1.9.129，2026-12-22）
 * 本版本改动：v319 从 index.html 原样拆出为独立脚本，逻辑未改（对应原 index 第 2370–2514 行）
 * 说明：SAVE 读写、皮肤、法宝备战方案（复制/替换/拖出）、联机出战法宝同步
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 存档 ============ */
const SKEY='nntg_px_v2';
const SHOP_RESET_BUILD=282;
const FABAO_PRICE=500;
const DEF_SAVE={coins:10000,owned:[],ownedFb:[],main:'ouyi',skin:{},playerName:'',
  fabao:{active:0,selected:'hunyuan',plans:defaultFabaoPlans()},games:0,wins:0,snd:true,gift10k:1,shopReset:SHOP_RESET_BUILD,
  bgm:true,bgmV:100,sfxV:100,line:true,lineV:100,chat:true,chatV:100,sens:100,audioV:2};
let SAVE = load();
delete SAVE.tre;   // v286：旧珍宝升级字段不再参与任何属性计算，读取后直接丢弃。
if (!SAVE.skin || typeof SAVE.skin !== 'object') SAVE.skin = {};
if (!Array.isArray(SAVE.owned)) SAVE.owned = [];
if (!Array.isArray(SAVE.ownedFb)) SAVE.ownedFb = [];
if (typeof SAVE.playerName !== 'string') SAVE.playerName = '';
SAVE.playerName = cleanPlayerName(SAVE.playerName);
normalizeFabaoSave();
persist();      // 新档 / 补币后立即落盘，避免刷新又变回旧值
function load(){
  try{ const s=JSON.parse(localStorage.getItem(SKEY));
    if(s&&s.owned){
      if(!s.gift10k){ s.coins=Math.max(s.coins||0,10000); s.gift10k=1; }   // 老存档一次性补到 1 万元宝
      if(s.shopReset !== SHOP_RESET_BUILD){
        /* v282：按明确要求把货币、英雄、法宝购买状态和法宝方案整体重置；皮肤/设置/战绩等其他存档保留。 */
        s.coins = 10000;
        s.owned = [];
        s.ownedFb = [];
        const oldFbId = s.fabao && s.fabao.selected;
        s.fabao = {
          active: 0,
          selected: FABAO_MAP[oldFbId] ? oldFbId : FABAO257[0].id,
          plans: defaultFabaoPlans()
        };
        s.shopReset = SHOP_RESET_BUILD;
      }
      if (s.bgm === undefined) s.bgm = (s.snd !== false);   /* v309：游戏音乐独立开关，老存档沿用原音效总开关 */
      if (s.line === undefined) s.line = (s.snd !== false); /* v309：台词音乐独立开关，老存档沿用原音效总开关 */
      return Object.assign(JSON.parse(JSON.stringify(DEF_SAVE)),s);
    }
  }catch(e){}
  return JSON.parse(JSON.stringify(DEF_SAVE));
}
function persist(){ try{ localStorage.setItem(SKEY,JSON.stringify(SAVE)); }catch(e){} }
function heroOwned(id){ return Array.isArray(SAVE.owned) && SAVE.owned.indexOf(id) >= 0; }
function fabaoOwned(id){ return Array.isArray(SAVE.ownedFb) && SAVE.ownedFb.indexOf(id) >= 0; }
function heroBuyText(h){
  if (!h) return '';
  if ((h.price | 0) <= 0) return '免费领取';
  return (SAVE.coins >= h.price ? '购买 · ' : '元宝不足（') + h.price + (SAVE.coins >= h.price ? ' 元宝' : '）');
}
function purchaseHero(id){
  const h = HERO_MAP[id];
  if (!h || heroOwned(id)) return { ok:false, reason:'owned' };
  const price = h.price | 0;
  if (SAVE.coins < price) return { ok:false, reason:'poor', price:price };
  SAVE.coins -= price;
  SAVE.owned.push(h.id);
  SAVE.main = h.id;
  SAVE.skin[h.id] = SAVE.skin[h.id] || heroCurrentSkin(h).id;
  persist();
  return { ok:true, price:price };
}
function purchaseFabao(id){
  const f = FABAO_MAP[id];
  if (!f || fabaoOwned(id)) return { ok:false, reason: f ? 'owned' : 'missing' };
  if (SAVE.coins < FABAO_PRICE) return { ok:false, reason:'poor', price:FABAO_PRICE };
  SAVE.coins -= FABAO_PRICE;
  SAVE.ownedFb.push(f.id);
  persist();
  return { ok:true, price:FABAO_PRICE };
}
function ensureMainHeroOwned(){
  const id = SAVE.main;
  if (heroOwned(id)) return true;
  const h = HERO_MAP[id] || HEROES[0];
  toast('请先购买 ' + h.name);
  try { heroPickId = h.id; } catch (e) {}
  try { go('heroes'); } catch (e) {}
  return false;
}
/* v257 法宝备战存档：plans 为多套 5 格方案，active 为当前出战行；拖拽只复制，不改动左侧列表。 */
function normalizeFabaoSave(){
  const fb = SAVE.fabao;
  const base = defaultFabaoPlans();
  if (!fb || typeof fb !== 'object') { SAVE.fabao = { active:0, selected:FABAO257[0].id, plans:base }; return SAVE.fabao; }
  if (!Array.isArray(fb.plans)) fb.plans = base;
  fb.plans = fb.plans.slice(0, FABAO_PLAN_COUNT);
  while (fb.plans.length < FABAO_PLAN_COUNT) fb.plans.push(Array(FABAO_SLOT_COUNT).fill(null));
  fb.plans = fb.plans.map(row => {
    const a = Array.isArray(row) ? row.slice(0, FABAO_SLOT_COUNT) : [];
    while (a.length < FABAO_SLOT_COUNT) a.push(null);
    const seen = new Set();
    return a.map(id => {
      if (!id || !FABAO_MAP[id] || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
  });
  if (!(fb.active >= 0 && fb.active < FABAO_PLAN_COUNT)) fb.active = 0;
  if (!FABAO_MAP[fb.selected]) fb.selected = FABAO257[0].id;
  return fb;
}
function activeFabaoPlanIndex(){ return normalizeFabaoSave().active | 0; }
function activeFabaoIds(){
  const fb = normalizeFabaoSave();
  return fabaoIdsNormalize(fb.plans[fb.active] || []);
}
function fabaoIdsOfPlan(idx){
  const fb = normalizeFabaoSave();
  return fabaoIdsNormalize(fb.plans[idx] || []);
}
function fabaoPlanCanAdd(plan, id){
  return Array.isArray(plan) && !!id && FABAO_MAP[id] && plan.indexOf(id) < 0;
}
/* 从列表复制到指定格：目标格允许用新法宝替换旧法宝；重复判定排除目标格自身。 */
function fabaoPlanCopyAt(plan, si, id){
  if (!Array.isArray(plan) || !Number.isInteger(si) || si < 0 || si >= plan.length || !FABAO_MAP[id]) {
    return { ok:false, reason:'bad' };
  }
  if (plan[si] === id) return { ok:false, reason:'same', replaced:null };
  const duplicateElsewhere = plan.some((x, j) => j !== si && x === id);
  if (duplicateElsewhere) return { ok:false, reason:'duplicate', replaced:null };
  const replaced = plan[si] || null;
  plan[si] = id;
  return { ok:true, replaced:replaced };
}
function fabaoPlanRemoveAt(pi, si){
  const fb = normalizeFabaoSave();
  if (!fb.plans[pi] || !fb.plans[pi][si]) return false;
  fb.plans[pi][si] = null;
  return true;
}
function fabaoHas(ids, id){ return Array.isArray(ids) && ids.indexOf(id) >= 0; }
let FABAO_UI = { dragId:null, source:'list', plan:-1, slot:-1, pointerId:null, moved:false, removeArmed:false, suppressClickUntil:0 };
/* 联机座位只同步当前出战的 5 个法宝 id；主机据此给对应英雄挂属性。 */
function fabaoNetPayload(){ return activeFabaoIds(); }
function fabaoSyncToNet(){
  try {
    if (typeof NET === 'undefined' || !NET) return;
    NET.fabao = fabaoNetPayload();
    if (typeof ROOM !== 'undefined' && ROOM && NET.seat >= 0 && typeof netPub === 'function') {
      netPub({ t:'seat', seat:NET.seat, ts:Date.now(), ready:!!NET.ready, name:NET.name,
        hero:NET.hero, skin:NET.skin || '', fabao:NET.fabao });
    }
  } catch (e) {}
}

