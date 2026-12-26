/* ============================================================
 * 夺桃像素版 · 功能模块：英雄/天赋/法宝数据库
 * 文件：js/data.js
 * 最后修改：v352（BUILD 352 / 1.9.162，2026-12-22）
 * 本版本改动：v352 按参数表同步英雄/法宝与流沙河机制；新增蓄力技能转圈冷却指针
 * 说明：英雄表、英雄天赋、技能前摇/距离换算/冷却等静态常量、七件法宝定义
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 英雄表（全部取自原版数据表 TbAttrTab / TbAttr / TbSkill / TbSkillShow）
   血量、攻击、攻速、射程、桃上限、技能名、冷却、伤害比例都是原版数值，只做像素化缩放：
   距离标准：固定 1 世界像素 = 2 距离，不再按屏幕宽度换算（视野基准仍为整屏可见世界宽度 700 世界像素）；
   表里的射程 / 移速、技能的长度 / 宽度 / 半径 / 施法距离 / 弹道速度单位都是「距离」，
   运行时统一用 du(距离) 换算成世界像素：du(d) = d / 2。
   例：后羿射程 300 距离 = 150 世界像素；嫦娥月光 500 距离 = 250 世界像素、宽 100 距离 = 50 世界像素。
   防御值 = 受到伤害的系数（巨灵神 0.54 最肉） */
const DIST_PER_PX = 1.6;   /* 固定换算：1 世界像素 = 1.6 距离 */
function du(d) { return d / DIST_PER_PX; }   /* 距离 → 世界像素（固定基准，不随屏幕变化） */
/* v393 全局英雄基础普攻/移速微调（所有英雄统一口径，技能射程/技能速度/弹道速度不受影响）：
   普攻范围 ×0.70、移速 ×0.98、普攻间隔 ×1.10（即普攻频率约 -9.1%） */
const HERO_ATK_RANGE_MUL = 0.70;
const HERO_MOVE_SPEED_MUL = 0.98;
const HERO_ATK_CD_MUL = 1.10;
/* v394 本轮数值口径：
   · 巨灵神普攻频率额外 -10%：攻击间隔 ÷ 0.90（在全体 ×1.10 基础上叠加）；
   · 任何英雄造成的敌方减速 -50%：下表各 slow 数值均已 ×0.50；
   · 任何英雄造成的眩晕时长 -40%：下表各眩晕数值均已 ×0.60（冻结/恐惧/定身保持原时长，不在此列）。 */
const HERO_SLOW_MUL = 0.50;
const HERO_STUN_DUR_MUL = 0.60;
const JULINGSHEN_ATK_FREQ_MUL = 0.90;
const LIUSHA_SLOW = 0.20 * HERO_SLOW_MUL;          // 流沙河减速 20% → 10%
const WUCHANGQIN_SLOW = 0.10 * HERO_SLOW_MUL;      // 无常琴减速 10% → 5%
const BAIXIANG_SLASH_SLOW = 0.30 * HERO_SLOW_MUL;  // 白象王嗜血连击减速 30% → 15%
const YANGJIAN_FROST_SLOW = 0.20 * HERO_SLOW_MUL;  // 二郎神冰刀减速 20% → 10%
const OUYI_SUN_STUN = 0.60 * HERO_STUN_DUR_MUL;    // 后羿射日眩晕 0.6s → 0.36s
const ROLL_STUN_DUR = 1.50 * HERO_STUN_DUR_MUL;    // 巨灵滚滚撞击眩晕 1.5s → 0.9s
const RUNE_TU_STUN = 1.50 * HERO_STUN_DUR_MUL;     // 土符眩晕 1.5s → 0.9s
function heroAtkCdBaseMul(def) {
  return HERO_ATK_CD_MUL * (def && def.id === 'julingshen' ? 1 / JULINGSHEN_ATK_FREQ_MUL : 1);
}
const HEROES = [
  {id:'ouyi',name:'后羿',title:'射日神弓',price:0,priceSrc:'新手英雄',color:'#f2c14e',hp:2200,hpGrow:155,atk:110,atkGrow:6.5,defR:0.6796875,speed:190,atkRange:300,atkCd:0.6,cap:500,
   desc:'原版：2200 血 / 110 攻 / 射程 9 / 攻速 0.6s',
   skills:[
     {name:'散射箭',cd:8,type:'multi',aim:'dir',ratio:0.8,count:6,speed:820,color:'#ffe066',desc:'朝指定方向散射六箭，每箭造成 80% 伤害'},
     {name:'追踪箭',cd:7,type:'homing',aim:'dir',ratio:1.0,hits:4,bounce:100,speed:780,color:'#ffd166',desc:'追踪箭会在敌对单位中弹射，弹射距离 100，最多弹射 4 次，每次造成 100% 伤害'},
     {name:'射日',cd:22,type:'ult',ratio:4.5,color:'#ff9f1a',desc:'锁定最近的敌方英雄后放出射日箭，直线穿透1500距离，造成450%伤害'}]},

  {id:'honghaier',name:'红孩儿',title:'三昧真火',price:566,priceSrc:'566闹币',color:'#ff6b4a',hp:2250,hpGrow:150,atk:60,atkGrow:4.2,defR:0.6484375,speed:183,atkRange:250,atkCd:0.5,cap:1000,
   desc:'原版：2250 血 / 60 攻 / 射程 7.5 / 攻速 0.5s',
   skills:[
     {name:'加速',cd:7,cdByLv:[6.5,6,5.5,5],lvText:['冷却6.5秒','冷却6秒','冷却5.5秒','冷却5秒'],type:'buff',atkUp:0.1,spdUp:0.5,dur:3,color:'#ffb066',desc:'3秒内移动速度+50%、攻击力+10%'},
     {name:'喷火',cd:6,type:'breath',aim:'dir',ratio:5.6,length:300,width:75,dur:2,bursts:8,color:'#ff5a2a',desc:'朝前方喷出长300、宽75的火柱，连喷8次，每次造成140%伤害'},
     {name:'真火灵弹',cd:6,type:'aoe',aim:'point',ratio:3.4,radius:120,range:192,bomb:1,bombSpeed:528,bombDur:0.5,color:'#ff4d1a',desc:'朝指定地点丢出真火灵弹，爆炸对半径120范围造成340%伤害'}]},

  {id:'qingshe',name:'小青',title:'青蛇缠影',price:0,priceSrc:'活动兑换',color:'#4de0a5',hp:1550,hpGrow:118,atk:60,atkGrow:3.69921875,defR:0.6796875,speed:190,atkRange:133,atkCd:0.5,cap:1000,
   desc:'原版：1550 血 / 60 攻 / 射程 4 / 攻速 0.5s',
   skills:[
     {name:'毒液',cd:9,type:'snake',aim:'point',ratio:0.88,radius:95,dur:6,tick:0.5,range:340,speed:780,slow:0.30 * HERO_SLOW_MUL,color:'#6ee7a5',desc:'抛出一条毒蛇，落地化成毒水：6秒内每0.5秒造成44%伤害，被毒水伤到的单位减速15%'},
     {name:'青蛇剑舞',cd:5,type:'blade',ratio:4.0,radius:120,self:true,delay:0.14,color:'#2ecc9b',desc:'点击以自身为中心释放：召出圆形刀阵，凝聚后造成 400% 攻击范围伤害'},
     {name:'千蛇刀阵',cd:15,type:'blade',ratio:4.0,radius:120,self:true,delay:0,head:0.5,span:0.25,waves:2,waveLv:1,lvPower:false,color:'#7ce0c0',desc:'点击以自身为中心释放：头顶先悬一把剑 0.5 秒（期间自身定身且无敌），随后每 0.25 秒落一次刀阵，初始 2 次，每次造成 400% 攻击范围伤害（伤害固定不随等级提升，每加 1 级多召唤 1 次）'}]},

  {id:'change',name:'嫦娥',title:'月华玉兔',price:566,priceSrc:'566闹币',color:'#a9c7ff',hp:1750,hpGrow:115,atk:54,atkGrow:3.6015625,defR:0.6796875,speed:190,atkRange:267,atkCd:0.9,cap:1000,
   desc:'原版：1750 血 / 54 攻 / 射程 8 / 攻速 0.9s',
   skills:[
     {name:'月光',cd:3,type:'line',aim:'dir',ratio:4.2,length:500,width:100,rampUp:0.5,color:'#cfe0ff',desc:'朝指定方向打出一道月光冲击波（长500、宽100距离），造成420%伤害；越远越痛，最远端额外+50%伤害（独立增伤）'},
     {name:'奔月',cd:4,type:'charm',aim:'point',dist:280,radius:80,stun:0.80 * HERO_STUN_DUR_MUL,color:'#a9c7ff',desc:'向指定方向位移，短暂魅惑碰到的目标（每魅惑一个，冷却 +5 秒）'},
     {name:'大招',cd:32,type:'moonult',ratio:0.7,ticks:10,dur:3,shieldDur:3,color:'#bcd4ff',desc:'获得50%生命护盾、减伤10%，3秒内打出10道月光，每道造成70%伤害'}]},

  {id:'anglidaxian',name:'羊力大仙',title:'冰霜羚羊',price:566,priceSrc:'566闹币',color:'#9fe8ff',hp:1675,hpGrow:105,atk:84,atkGrow:6.5,defR:0.671875,speed:190,atkRange:267,atkCd:0.7,cap:800,
   desc:'原版：1675 血 / 84 攻 / 射程 8 / 攻速 0.7s',
   skills:[
     {name:'发球',cd:10,type:'ring',aim:'point',ratio:2.4,radius:100,wait:1,stun:1.50 * HERO_STUN_DUR_MUL,range:420,speed:900,color:'#9fe8ff',desc:'朝目标点丢出一个能量圆环，落地停 1 秒后炸一次，造成 240% 攻击范围伤害并眩晕 0.9 秒'},
     {name:'火球',cd:10,type:'fireball',aim:'dir',ratio:2.0,radius:32,boomR:75,speed:200,flyT:1.2,iv:0.2,range:420,color:'#ff8a3d',desc:'瞬发：朝指定方向推出一团直径64的火球；碰到就立刻受200%伤害，只要还在火焰范围内就每0.2秒再受200%；火球每秒飞200距离，1.2秒后爆炸，爆炸直径150（对范围内再补一次200%）'},
     {name:'恶羊吞虎',cd:25,type:'homing',heroLock:true,sheep:1,ratio:8.0,hits:1,speed:300,range:700,color:'#bfe9ff',desc:'对700内距离最近的敌方英雄释放一个羊头，以300距离/秒一路追踪，追上后爆炸造成800%伤害；范围里没有敌方英雄会提示“无合适的目标”'}]},

  {id:'jinjiao',name:'金角',title:'紫金葫芦',price:0,priceSrc:'新手赠送',color:'#ffcf6b',hp:1750,hpGrow:125,atk:48,atkGrow:3.80078125,defR:0.6796875,speed:183.3333333333,atkRange:300,atkCd:0.7,cap:1000,
   desc:'原版：1750 血 / 48 攻 / 射程 9 / 攻速 0.7s',
   skills:[
     {name:'幻影',cd:12,type:'shade',ratio:1.5,spdUp:0.3,dur:3,iv:0.6,count:5,travel:250,speed:620,color:'#ffcf6b',desc:'3秒内移速+30%，每隔一段时间分出一道虚影直飞向最近的敌人（不追踪），沿途敌人各受150%伤害，飞出250距离后消失'},
     {name:'加攻速',cd:14,type:'atkspd',atkUp:0.2,atkSpd:0.75,dur:4,color:'#ffe08a',desc:'4 秒内攻击力 +20%、攻速 +75%'},
     {name:'七星剑',cd:17,type:'sword',aim:'dir',ratio:10.0,length:520,flyLen:1500,width:105,speed:1050,color:'#ffb84d',desc:'朝指定方向掷出七星剑，飞剑可飞出1500距离，贯穿路径上所有敌人，造成1000%伤害'}]},

  {id:'yangjian',name:'二郎神',title:'天眼三尖',price:866,priceSrc:'特殊获取折算',color:'#c9d6ff',hp:2200,hpGrow:188,atk:60,atkGrow:4.80078125,defR:0.62109375,speed:190,atkRange:133,atkCd:0.8,cap:700,
   desc:'原版：2200 血 / 60 攻 / 射程 4 / 攻速 0.8s',
   skills:[
     {name:'三连斩',cd:6,charges:3,type:'triDash',aim:'point',ratio:1.5,dist:280,radius:52,speed:1000,color:'#c9d6ff',desc:'可蓄3次，每6秒回一层：按住拖向目标地点松手，冲向该处，沿途敌人各受150%伤害。'},
     {name:'换兵器',cd:3,type:'weapon',color:'#9fd8ff',desc:'3 秒切换一次：切到冰刀直接获得 3 秒冰霜之力，首次普攻冻结敌人 1 秒；切到红刀直接获得 3 秒神力，首次普攻造成 2 倍伤害。效果触发或超时后状态立即消失'},
     {name:'天眼追魂',cd:20,type:'hunt',ratio:3.0,stun:1.50 * HERO_STUN_DUR_MUL,speed:500,fly:true,color:'#8fa8ff',desc:'点技能弹出敌方英雄头像，滑到其中一个松手：化作飞鹰飞翔至目标，飞行过程可直接穿过障碍；飞行中可释放其他技能，技能出手后立即结束追魂飞行。命中造成300%伤害并眩晕0.9秒'}]},

  {id:'julingshen',name:'巨灵神',title:'法天象地',price:566,priceSrc:'566闹币',color:'#ff9e6b',hp:2300,hpGrow:145,atk:72,atkGrow:4.6015625,defR:0.5390625,speed:190,atkRange:133,atkCd:0.8,cap:600,
   desc:'原版：2300 血 / 72 攻 / 射程 4 / 攻速 0.8s',
   skills:[
     {name:'巨灵狂击',cd:5,type:'atkFast',atkSpd:3,shots:6,shotsLv:1,color:'#ff9e6b',desc:'攻速提升到4倍（普攻间隔0.98→0.24秒），持续6次普攻',
      lvText:['持续7次普攻','持续8次普攻','持续9次普攻','持续10次普攻']},
     // 原版 2123：自身周围固定圆范围，RangeParamArray[0]=5，施法距离 0（自身）；变大技能 2124 为 10。
     // 以普攻 RangeParam=4 对应 atkRange=133 校准原始距离值；du() 会统一换算为世界像素。
     {name:'双锤互击',cd:9,type:'aoe',ratio:3.36,radius:166,bigRadiusMul:2,slow:0.70 * HERO_SLOW_MUL,color:'#ff7a3d',desc:'周围造成 336% 攻击范围伤害，减速 35% 持续 1.5 秒'},
     {name:'法天象地',cd:22,type:'big',atkUp:0.25,defUp:0.25,shield:0.25,rangeMul:2,skillRangeMul:2,dur:8,visDur:8,visScale:3,color:'#ffb066',desc:'身躯放大3倍持续8秒：攻击与防御+25%、攻击范围和双锤范围翻倍，并获得25%生命护盾'}]},

  {id:'liushadawang',name:'流沙大王',title:'流沙河主',price:1888,priceSrc:'1888闹币',color:'#e0b060',hp:2125,hpGrow:125,atk:64,atkGrow:4.80078125,defR:0.62890625,speed:190,atkRange:133,atkCd:0.7,cap:1000,
   desc:'原版：2125 血 / 64 攻 / 射程 4 / 攻速 0.7s / 防御 37',
   skills:[
     {name:'流沙跃击',cd:6,type:'liushaLeap',dist:267,ratio:1.85,stun:1.5,speed:1000,radius:45,color:'#e6b860',desc:'自动冲向267距离内生命最低的敌人，造成185%攻击伤害并定身1.5秒，命中必定触发骨鱼之灵；范围内没有合适目标时提示“无合适的目标”且不进入冷却'},
     {name:'怨骨念珠',cd:5.5,type:'liushaPearl',self:true,range:133,ratio:1.55,dur:5,radius:33,lvMul:[1.4,1.4,1.6,1.6],color:'#e8c26b',desc:'在周围召唤3颗怨骨念珠围绕自己，持续5秒；每颗念珠首次碰到敌人造成155%攻击伤害，并有20%几率触发骨鱼之灵',
      lvText:['技能伤害加40%','技能伤害加40%','技能伤害加60%','召唤4颗怨骨念珠']},
     {name:'流沙河',cd:24,type:'liushaRiver',self:true,range:200,radius:200,ratio:0.32,dur:4,r0:200,r1:317,tick:0.5,slow:LIUSHA_SLOW,slowDur:0.6,exitRatio:2.6,exitRadius:117,exitDelay:0.6,color:'#d9a441',desc:'原地召唤缓缓扩大的流沙区域，持续4秒，范围从200扩大到317；流沙大王在河中移速+50%并隐身，敌人每0.5秒受到32%攻击伤害并减速10%；持续4秒后钻出，0.6秒后对周围半径117范围造成260%攻击伤害；受流沙伤害的敌人有25%几率触发骨鱼之灵。'}]},

  {id:'baixiangwang',name:'白象王',title:'镇岳象王',price:1888,priceSrc:'1888闹币',color:'#e8dcc0',hp:2500,hpGrow:168,atk:45,atkGrow:3.25,defR:0.5,speed:190,atkRange:167,atkCd:0.7,cap:1000,
   desc:'原版：2500 血 / 45 攻 / 射程 5 / 攻速 0.7s / 防御 50',
   skills:[
     {name:'象鼻突袭',cd:8,type:'bxNose',aim:'dir',range:300,dist:300,length:350,radius:50,ratio:3.6,speed:1000,stun:1.50 * HERO_STUN_DUR_MUL,color:'#ffe0a3',desc:'朝指定方向伸出象鼻（最远350距离），对碰到的首个目标造成360%攻击伤害并眩晕0.9秒，0.3秒后将自己拉向目标；命中后下一次普攻立即变为嗜血连击'},
     {name:'破胆象吼',cd:12,type:'bxRoar',self:true,radius:183,fear:1.0,atkDown:0.25,atkDownDur:4.0,color:'#f0d28a',desc:'使周围183距离内的敌方英雄陷入恐惧并朝远离你的方向移动1秒，同时使其攻击降低25%，持续4秒',
      lvText:['恐惧1秒、攻击降低25%持续4秒','同1级（本技能无伤害成长）','同1级（本技能无伤害成长）','同1级（本技能无伤害成长）']},
     {name:'旋枪',cd:6,type:'bxSpear',aim:'point',range:300,radius:120,ratioPath:3.5,ratioTick:0.5,tick:0.2,speed:900,retSpeed:1150,autoRet:4,color:'#e9c97d',desc:'朝指定地点抛出旋枪（最远300距离），对抛出和返回路径上的敌人分别造成350%攻击伤害，并每0.2秒对落点周围120距离内的敌人造成50%攻击伤害；再次点击可收回旋枪。4秒内长枪会自动回收'}
   ]},

  {id:'xiaobailong',name:'小白龙',title:'白龙太子',price:1888,priceSrc:'1888闹币',color:'#8fdcff',hp:1875,hpGrow:133,atk:69,atkGrow:4.80078125,defR:0.58984375,speed:190,atkRange:133,atkCd:0.7,cap:800,
   desc:'原版：1875 血 / 69 攻 / 射程 4 / 防御 41',
   skills:[
     {name:'龙突',cd:6,type:'xblDash',aim:'point',range:167,radius:100,ratio:1.3,ratioStrong:1.6,stun:1.0,strongRange:227,hitEvery:0.1,hitDur:0.4,color:'#7fd4ff',desc:'按住拖向目标地点松手：最多突进5格（167距离），0.4秒内每0.1秒对路径周围半径3格（100距离）内敌人造成130%攻击伤害（对小怪和精英×0.8），同一次突进同一目标只受击一次；终式·强突：突进6.8格（227距离），造成160%攻击伤害，命中敌方英雄定身1秒（同一目标2秒内免疫定身）'},
     {name:'龙舞',cd:6,type:'xblDance',self:true,radius:150,ratio:0.55,ratioStrong:0.70,ticks:4,tick:0.2,dur:0.8,defPct:20,defPctStrong:30,slowSelf:0.5,color:'#8fe0ff',desc:'点击以自身为中心旋舞：0.8秒内每0.2秒对半径4.5格（150距离）内敌人造成55%攻击伤害（对小怪和精英×0.8）；期间自身防御+20（独立减伤来源）、移动速度-50%；终式·强舞：每跳伤害提升至70%，自身防御+30、移动速度-50%'},
     {name:'龙威',cd:26,cdTalent:18,type:'xblWei',self:true,dur:10,layers:3,layersTalent:4,color:'#9de6ff',desc:'10秒内接下来的3次龙斩、龙突、龙舞直接变为对应的终式，每次终式消耗1层神威；不同终式连续释放时，额外对周围6.5格（217距离）内敌人造成6%最大生命值真伤（伤害来源优先按技能实际结算）'}
   ]}
];
const HERO_MAP = {}; HEROES.forEach(h=>HERO_MAP[h.id]=h);

/* ============ 英雄天赋（技能树第 4 格，随加点成长） ============ */
const PAS = {
  ouyi:        {n:'射日神弓', k:'as',  base:0.05, p:0.05, d:'普攻攻速增加5%'},
  honghaier:   {n:'三昧真火', k:'sanmei', p:0, max:5, ratios:[0.5, 1.0, 1.5, 2.0, 2.5, 3.0], stuns:[0, 0, 0, 0, 0.25 * HERO_STUN_DUR_MUL, 0.5 * HERO_STUN_DUR_MUL], radius:120, maxStack:3, dur:6, markChance:0.5, bombChance:1,
                d:'【被动】红孩儿0级即可施加三昧真火印记（负面状态），自身普攻或技能对敌人造成伤害后有50%概率附加真火印记、真火灵弹必定施加；印记持续6秒，叠加到3层时爆炸，对半径120距离内敌人造成50%攻击伤害并眩晕'},
  qingshe:     {n:'刀意', k:'dao', p:0, max:4, cd:3, ratio:2.0,
                d:'普通攻击附加刀意：突袭到目标身前斩击，造成 200% 伤害，并把伤害全额转化为自身生命（冷却 3 秒，受冷却缩减影响）'},
  change:      {n:'月光祝福', k:'atk', base:0.05, p:0.05, d:'攻击力每级+5%'},
  anglidaxian: {n:'背水一战', k:'bs',  p:0.15, d:'生命低于 50% 时，最终伤害每级 +15%（满级 +75%）'},
  jinjiao:     {n:'紫金葫芦', k:'cd',  base:0.05, p:0.05, d:'技能冷却每级-5%'},
  yangjian:    {n:'哮天犬',   k:'dog', baseRatio:0.5, growRatio:0.5, stunChance:0.15, stunT:1.0 * HERO_STUN_DUR_MUL,
                d:'哮天犬自动追击撕咬，普攻造成50%攻击力伤害，并有15%概率眩晕目标0.6秒。超出英雄300距离会跟上英雄'},
  julingshen:  {n:'巨灵之力', k:'pdmg', base:0.20, p:0.15, d:'普攻伤害 +20%，每级再 +15%（满级 +80%）'},
  liushadawang: {n:'骨鱼之灵', k:'liusha', p:0, max:5,
                d:'【被动】流沙大王造成伤害时有几率召唤骨鱼之灵：对目标及其周围小范围造成100%攻击额外伤害并吸血40%。触发概率：普攻30%、怨骨念珠20%/颗、流沙河25%/跳、流沙跃击100%；0级即生效'},
  baixiangwang: {n:'勇猛战将', k:'bx', p:0, max:5,
                d:'【被动】常驻2层远程防御，每层提升防御9点，普攻范围内每有1名敌方英雄减少1层；获得一个增益状态：每次普攻计数加1，计数在0~4之间循环，计数到第4次后，下次普攻触发嗜血连击。技能效果：对连线方向造成1段100%攻击直线伤害，减速15%持续2秒并吸血40%'},
  xiaobailong: {n:'龙魂', k:'xbl', p:0, max:5,
                d:'【被动】使用龙斩、龙突、龙舞中的不同基础式后，6秒内下一招会变为终式；连续使用不同终式会触发终式真伤；0级即可触发6%最大生命值真伤，不同基础式间的连招窗口持续6秒'}
};
HEROES.forEach(h => { h.pas = PAS[h.id]; });

/* 技能前摇（取自原版 TbSkill.HitTime，单位 0.1 秒）：起手→出手的时间，期间有蓄力表现 */
const SKILL_WIND = {
  ouyi:        [0.5, 0.4, 0.2],   // 散射箭 0.5s / 追踪箭 0.4s / 射日 0.2s
  honghaier:   [0.06, 0.12, 0.1],
  qingshe:     [0.1, 0.08, 0],    // 大招千蛇刀阵：取消 1.3s 吟唱，点了就放
  change:      [1.0, 0.2, 0.4],   // 月光 1.0s（原版最慢的一招）
  anglidaxian: [0.1, 0, 0.1],     // 火球瞬发（用户要求取消 0.4s 施法延迟）
  jinjiao:     [0.05, 0.05, 0.5], // 七星剑 0.5s
  yangjian:    [0.08, 0, 0.25],
  julingshen:  [0, 0, 0],           // 狂击 / 双锤互击（应要求取消 0.5s 前摇）/ 法天象地 全部瞬发
  liushadawang:[0.2, 0.3, 0.1],     // 流沙跃击 HitTime2 / 怨骨念珠 HitTimeRights3 / 流沙河 HitTime1
  baixiangwang:[0.3, 0.5, 0.1],     // 象鼻突袭 CastLastTime3 / 破胆象吼 HitTime5 / 旋枪起手
  xiaobailong:[0.4, 0.9, 0.5]       // 龙突 HitTime4 / 龙舞 HitTime9 / 龙威 HitTime5
};
HEROES.forEach(h => { (h.skills || []).forEach((s, i) => { s.wind = (SKILL_WIND[h.id] || [])[i] || 0; }); });

/* 技能表里的距离字段统一按「1 像素 = 1.6 距离」换算成世界像素后再交给全部逻辑 / 判定 / 特效使用。
   原数值留一份底稿（_distBase），屏幕尺寸变化（fitCanvas）时重算一次，所有读取 s.radius / s.length / s.speed … 的地方自动一致。 */
const SKILL_DIST_KEYS = ['speed', 'range', 'strongRange', 'dist', 'length', 'flyLen', 'width', 'radius', 'travel', 'boomR'];
let _distBase = null;
function rescaleDistances() {
  if (!_distBase) {
    _distBase = HEROES.map(def => (def.skills || []).map(s0 => {
      const o = {};
      SKILL_DIST_KEYS.forEach(k => { if (typeof s0[k] === 'number') o[k] = s0[k]; });
      return o;
    }));
  }
  HEROES.forEach((def, di) => {
    (def.skills || []).forEach((s, si) => {
      const b = _distBase[di][si];
      SKILL_DIST_KEYS.forEach(k => { if (b[k] !== undefined) s[k] = du(b[k]); });
    });
  });
}
/* 普攻收招表现时长（只做视觉，不延迟伤害） */
const ATK_ANIM = 0.22;

/* 技能等级上限（3 个主动技能各 4 级 + 天赋 5 级） */
const SK_LVMAX = 4, PAS_LVMAX = 5;
/* 天赋等级上限：默认 5 级；个别英雄（小青·刀意）只有 4 级，加成跟主动技能同一套 20/40/60/80% */
function pasMax(def) { return (def && def.pas && def.pas.max) || PAS_LVMAX; }
/* 技能等级加成（独立乘区，只作用于本技能）：1级 技能伤害+20% / 2级 +40% / 3级 +60% / 4级 +80% */
const SK_LV_BONUS = [0.20, 0.40, 0.60, 0.80];


/* ============ 法宝 ============ */
/* v286：旧版可升级珍宝属性已全部删除；局内法宝属性只读取当前出战方案的 5 个格子。 */

/* v257：从原游戏 TbMagicbook 解析的七件法宝；不可升级，文案取原表最高等级。
   图片为原包 MagicWeaponIcon 大图（176×280），经平台素材存储托管。 */
const FABAO_SLOT_COUNT = 5;
const FABAO_PLAN_COUNT = 4;
const LEIGONG_SHOCK_DAMAGE = 100;
// 原版雷公鼓/天鼓雷音范围参数最大半径为 10；按普攻 4→133 的同一原始距离比例校准。
const LEIGONG_SHOCK_RADIUS = 200;
/* v392 共鸣法宝数值（取截图「共鸣」档最高等级；距离为原版原始距离，运行时 du() 换算世界像素） */
const YINLONG_PCT = 0.045, YINLONG_MAX = 5, YINLONG_CASTS = 6, YINLONG_SPIN_RADIUS = 150, YINLONG_SPIN_MUL = 0.80;
const BAIYA_NEAR_PCT = 0.04, BAIYA_NEAR_RADIUS = 300, BAIYA_CD = 8, BAIYA_DMG_MUL = 0.80, BAIYA_LS_PCT = 0.20;
const LIANGREN_PCT = 0.015, LIANGREN_EVERY = 5, LIANGREN_MAX = 13, LIANGREN_SPLASH_RADIUS = 120, LIANGREN_SPLASH_RATIO = 0.50;
// 法宝列表按数组顺序逐行排列；后续新增法宝直接追加到本数组末尾。
// 韧性属性已移除：后续从原游戏配置重构/导入法宝时，韧性（tenacity/resilience/toughness）一律丢弃，不映射、不展示。
const FABAO_IGNORED_STAT_KEYS = ['韧性', 'tenacity', 'resilience', 'toughness'];
const FABAO257 = [
  { id:'hunyuan', origId:1, name:'混元伞', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DvqsbB3fKoU5s7x1P1ocLpHxnKg',
    intro:'混元伞撑开时稳如金钟，受击后会立刻反哺携带者生机。',
    effect:'受到任意伤害后，立刻恢复相当于自身生命上限 5% 的生命值，冷却时间3秒。' },
  { id:'bajiao', origId:31, name:'芭蕉扇', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/Ddubb38TaokPsRxHWmJcqHSonCf',
    intro:'扇起灵风，攻势与身法会在连续施法中越打越快。',
    effect:'每次释放技能提供 2% 攻击和 2% 移速，持续 6 秒，最多叠加 5 层。' },
  { id:'fenghuo', origId:41, name:'风火轮', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/CyZXbp7MJoandyx5gmIcHGrWnte',
    intro:'双轮生风、火焰缠身，移动速度提升。',
    effect:'提高自身12% 移速。' },
  { id:'qiankun', origId:43, name:'乾坤圈', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/HkIgbAjQ4opXtUxkulqcapEwnlc',
    intro:'乾坤圈随降妖数量积累威势，越战越稳。',
    effect:'每击杀 10 个持桃小怪后（不含精英力士），提升 1.5% 防御力，最多提升 6 次；击杀满 60 个持桃小怪及 10 个精英力士后，额外增加 7% 最大生命值。' },
  { id:'chitong', origId:39, name:'赤铜锤', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/DcuobsmxboGgvZxCIJhcDkUrnLx',
    intro:'重锤中的寒铁之力会周期性蓄成冰霜之力。',
    effect:'每 50 秒蓄得一层冰霜之力；冰霜之力存在时，下一次普攻命中敌方英雄会将其冰冻 2秒，触发后重新进入蓄力。' },
  { id:'qinghong', origId:34, name:'青虹剑', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/LOZ2bGr6uolj1rxuz7pciPMNnEd',
    intro:'剑气如虹，造成伤害时可持续汲取敌方气血。',
    effect:'造成伤害时汲取敌方气血，提供 15% 伤害吸血。' },
  { id:'leigong', origId:46, name:'雷公凿', img:'https://media.doubao.com/space/api/box/stream/download/all_by_mount_point/FEdEbsLHXoKHlyxyC9ZccZbHnYe',
    intro:'雷公凿引动天鼓雷音，主动技能出手时会激起震波。',
    effect:'释放英雄主动技能后，在自身周围（伤害半径200距离）激起震波，造成 100 点伤害。' },
  { id:'jiangjunling', origId:5, name:'将军翎', img:'https://aka.doubaocdn.com/s/9sHJxdwit6',
    intro:'将军翎以凤羽凝威，临危之际燃起护主之焰，疗愈创伤并振奋战意。',
    effect:'生命值低于上限的40%时，4秒内恢复相当于生命上限30%的生命值，并且攻击提高10%，冷却时间25秒。' },
  { id:'zhaohunfan', origId:20, name:'招魂幡', img:'https://aka.doubaocdn.com/s/czYPT9j7Y9',
    intro:'招魂幡引灵护魂，令携带者更快重返战场；同伴阵亡之魂则化作永久庇佑。',
    effect:'携带者重生所需时间缩短3秒。' },
  { id:'ruyi', origId:28, name:'玉如意', img:'https://aka.doubaocdn.com/s/TEdb90ID28',
    intro:'玉如意驾驭仙鹤更为得心应手，落地后灵光护体，短暂不惧控制。',
    effect:'仙鹤持续时间延长1秒，速度提高50%，冷却时间降低40%。' },
  { id:'baozhang', origId:33, name:'降妖宝杖', img:'https://aka.doubaocdn.com/s/IGIBsevCau',
    intro:'降妖宝杖惩妖锁魄，击中敌人时将其束缚；',
    effect:'英雄造成技能伤害时可定身目标1.5秒，冷却时间：20秒。' },
  { id:'lianhua', origId:22, name:'莲花宝座', img:'https://aka.doubaocdn.com/s/UAKF6ycG3S',
    intro:'莲花宝座吐纳清灵，脱离战斗后持续滋养携带者；受创后灵息会逐渐减弱。',
    effect:'脱战后每0.5秒恢复4%最大生命值。进入战斗状态后每0.5秒恢复1%最大生命值。' },
  { id:'wuchangqin', origId:26, name:'无常琴', tier:'共鸣', img:'https://aka.doubaocdn.com/s/rs7cGuB3KN',
    intro:'无常琴以音律震慑敌人，无视部分防御；对濒死之敌，琴音更会缠身迟滞。',
    effect:'造成伤害忽视敌方 8.5% 防御；对生命值低于 20% 的敌人造成伤害时，额外施加 5% 减速效果，持续 3 秒。' },
  { id:'yinlong', name:'银龙双刃', tier:'共鸣', img:'img/fabao/yinlong.png',
    intro:'银龙双刃随斩杀精英而愈发锋锐，连番施法后更会引动白龙双旋。',
    effect:'每击败 3 个精英力士，提高自身 4.5% 攻击，该效果最多可叠加至 5 次；每使用 6 次技能后，释放白龙被动【龙斩】第一段双旋技能效果。' },
  { id:'baiya', name:'白牙象戟', tier:'共鸣', img:'img/fabao/baiya.png',
    intro:'白牙象戟遇强敌而愈奋，凝势八秒后下一击化作白象王的嗜血连击。',
    effect:'周围每有一个敌方英雄，攻击提高 4%（条件达成时会有 buff 图标提示）；每 8 秒获得效果，下次普攻可触发 80% 伤害的白象王的【嗜血连击】技能效果，吸血效果为原技能的 20%。' },
  { id:'liangren', name:'两刃三尖刀', tier:'共鸣', img:'img/fabao/liangren.png',
    intro:'两刃三尖刀饮小妖之血而鸣，叠势既成，每一次普攻都会向四周溅开刀光。',
    effect:'每击败 5 个持桃小怪后（不包括精英力士），提高自身 1.5% 攻击，最多可叠加 13 次；获得 2 次攻击加成后，普攻伤害模式变为溅射伤害。' }
];
/* v329：原版五件法宝的待机(Free01)/触发(Ready01) 2行×8列组合动画素材；index.html 加载本文件后生效 */
const FABAO_VIS = {
  jiangjunling: { art:'https://aka.doubaocdn.com/s/G9Rh5ltxUz', fw:188, fh:120, n:8, freeDur:1.333, readyDur:3.333, h:34 },
  zhaohunfan:   { art:'https://aka.doubaocdn.com/s/RmcZ21U15M', fw:92,  fh:120, n:8, freeDur:2.333, readyDur:2.333, h:36 },
  ruyi:         { art:'https://aka.doubaocdn.com/s/ReXbhvmgNH', fw:92,  fh:120, n:8, freeDur:1.333, readyDur:3.333, h:30 },
  baozhang:     { art:'https://aka.doubaocdn.com/s/YIcKayQ2j1', fw:92,  fh:120, n:8, freeDur:2.0,   readyDur:2.0,   h:34 },
  lianhua:      { art:'https://aka.doubaocdn.com/s/w4mt8zCM07', fw:220, fh:120, n:8, freeDur:3.333, readyDur:3.333, h:28 },
  wuchangqin:   { art:'https://aka.doubaocdn.com/s/7oQ2a1HR35', fw:92,  fh:120, n:8, freeDur:1.4,   readyDur:2.0,   h:34 }
};
const FABAO_MAP = Object.fromEntries(FABAO257.map(f => [f.id, f]));
function defaultFabaoPlans(){
  return Array.from({length:FABAO_PLAN_COUNT}, () => Array(FABAO_SLOT_COUNT).fill(null));
}

