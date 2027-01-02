/* ============================================================
 * 夺桃像素版 · 功能模块：移动/墙体/寻路
 * 文件：js/battle-move.js
 * 最后修改：v386（BUILD 386 / 1.9.386，2026-12-26）
 * 本版本改动：v386 moveHero 按实际输入方向写纯视觉朝向 faceYT/faceS（竖向分量/0.55 平滑档位，纯上下不翻面），
 *              停下后保持上次朝向；移动/墙体/寻路逻辑与 v356 一致
 * 说明：移动速度、飞行位移、贴墙滑行/卡墙自解/看门狗、墙体碰撞、A* 寻路、风道
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 移动 ---------- */
/* 当前实际移动速度（世界像素/秒）：基础移速 × 增益/减速 × 战斗减速 × 仙鹤/滚滚等状态，与 moveHero 同口径 */
function heroMoveSpeed(h) {
  if ((h.buffs.stunT || 0) > 0 || (h.buffs.rootT || 0) > 0 || h.buffs.immT > 0 || h.dead || (h.bxPullT || 0) > 0) return 0;
  if (h.huntT > 0 || h.dashT > 0 || h.daoLock > 0) return 0;
  /* 减速最狠也只压到 85%：任何叠加都不许把英雄彻底钉死；玉如意控制免疫期间减速不生效 */
  const ccImm = (h.buffs.ccImmT || 0) > 0;
  const lsSlow = (!ccImm && (h.buffs.liushaSlowT || 0) > 0) ? LIUSHA_SLOW : 0;
  const slowV = ccImm ? 0 : Math.min(0.85, Math.max(0, h.buffs.slow || 0) + lsSlow);
  let sp = h.speed * HERO_MOVE_SPEED_MUL * (1 + (h.buffs.spdUp || 0)) * (1 - slowV) * fabaoMoveMul(h);
  if (liushaInRiver(h)) sp *= 1.5;              // 流沙河：河中移速 +50%
  if ((h.combatT || 0) > 0) sp *= 1 - COMBAT_SLOW;   // 战斗状态（2 秒内打到过 / 被敌方英雄打到过）：移速 -30%
  if (h.craneT > 0) sp *= fabaoActive(h, 'ruyi') ? 1.5 : 1.4;   // 仙鹤形态：移速 +40%；玉如意 +50%
  if (h.roll) {                                // 巨灵滚滚：滚动 3 秒内移速渐增到 +30%；被破坏后的 1 秒减速期内移速加成同步线性回落
    const rf = h.rollBreakT > 0 ? Math.max(0, Math.min(1, h.rollBreakT / ROLL.endRamp)) : 1;
    sp *= 1 + ROLL.spd * Math.min(1, (h.rollT || 0) / ROLL.ramp) * rf;
  }
  if (h.castT > 0) sp *= 0.3;                  // 技能前摇：几乎定身，只有一点挪步余量
  if ((h.xblDanceT || 0) > 0) sp *= 0.5;       // 小白龙·龙舞/强舞：施舞期间自身移速 -50%
  return sp;
}
/* 飞行位移：仙鹤、天眼追魂、明确标记 fly 的飞翔冲刺都不受砖台碰撞/推出/卡墙修正影响。
   普通突进（三连斩等）仍沿原逻辑：位移过程不撞墙，但落点压进障碍后会被正常推出。 */
function heroFlying(h) {
  return !!h && ((h.craneT || 0) > 0 || (h.huntT || 0) > 0 || (h.dash && h.dash.fly));
}
/* v359：位移技能进行中（冲刺 / 天眼追魂）——按目标距离走满、轨迹连续：
   期间不受砖台碰撞/自解/推出影响（落点压进砖台时的推出交给位移结束后的 solidPush 正常处理） */
function heroDashing(h) {
  return !!h && ((h.dashT || 0) > 0 || !!h.dash || (h.huntT || 0) > 0);
}
function moveHero(h, dirx, diry, dt) {
  if ((h.buffs.stunT || 0) > 0 || (h.buffs.rootT || 0) > 0 || h.buffs.immT > 0 || h.dead) return;
  if (h.huntT > 0) return;                     // 天眼追魂飞行中，方向由技能接管
  if (h.bxPullT > 0) return;                   // 白象王·象鼻突袭：被拉向目标途中，方向由技能接管
  if (h.dashT > 0) return;                     // 冲刺位移中，方向由技能接管
  if (h.daoLock > 0) return;                   // 刀意·警戒一击：突到身前的 0.2 秒蓄力定身

  let sp = heroMoveSpeed(h);
  const len = Math.hypot(dirx, diry);
  if (len > 0.01) {
    const mag = Math.min(1, len);
    sp *= windFactor(h.x, h.y, dirx, diry);    // 顺风/逆风
    const stx = dirx / len * sp * mag * dt, sty = diry / len * sp * mag * dt;
    const nx = clamp(h.x + stx, PLAY_X0, PLAY_X1), ny = clamp(h.y + sty, PLAY_Y0, PLAY_Y1);
    const solid = !heroFlying(h);               // 仙鹤/飞翔技能可穿过障碍；普通英雄、野怪、召唤宠、哮天犬吃砖台碰撞
    if (!solid) { h.x = nx; h.y = ny; }
    else {
      /* 圆对身体判定：矩形膨胀判定在贴住砖角时会把上下左右一起判死，人就钉死在楼梯砖角上。
         圆判定角上更宽松，再加上「已经贴着砖台时，往离开砖台的方向挪也算前进」，能自己蹭出来。
         注意：只有真的动了（这一轴位移不为零）才算「滑行成功」，否则零位移会把下面的兜底吃掉 */
      const p0 = wallPen(h.x, h.y);
      const p1 = wallPen(nx, ny);
      if (p1 <= 0) { h.x = nx; h.y = ny; }
      else if (Math.abs(nx - h.x) > 0.05 && wallPen(nx, h.y) <= 0) h.x = nx;   // 贴墙滑行
      else if (Math.abs(ny - h.y) > 0.05 && wallPen(h.x, ny) <= 0) h.y = ny;
      else if (p0 > 0 && p1 < p0 - 1e-4) { h.x = nx; h.y = ny; }              // 正贴着砖台：先往空处挪
      else if (p0 > 0 && Math.abs(nx - h.x) > 0.05 && wallPen(nx, h.y) < p0 - 1e-4) h.x = nx;
      else if (p0 > 0 && Math.abs(ny - h.y) > 0.05 && wallPen(h.x, ny) < p0 - 1e-4) h.y = ny;
      else slideCorner(h, stx, sty, sp, dt, p0);                              // 被砖角顶死：沿墙面蹭过去
    }
    /* v386：纯视觉朝向跟随轮盘（不改移动/碰撞/命中任何逻辑）
       faceYT = -dy/len/0.55（竖向分量 ≥0.55 满档，中间线性）；faceS = 行进水平符号，纯上下移动为 0；
       |dirx|<0.25 且 |diry|>0.6 时视为纯上下，不翻转 h.face，避免上下走时左右来回翻面 */
    var _ax = Math.abs(dirx), _ay = Math.abs(diry);
    /* v393：接近纯上下移动时把「横向分量占比」门槛从 0.25/0.6 提到 |dx|>=0.45|dy|：
       手机摇杆向上/下稍偏时拇指抖动不会让左右朝向反复翻面（巨灵神/人机左右抽搐的朝向侧原因） */
    var _side = _ax >= _ay * 0.45;
    h.faceYT = clamp(-diry / len / 0.55, -1, 1);
    h.faceS = _side ? (dirx > 0 ? 1 : -1) : 0;
    /* v387：真实轮盘朝向角 β（弧度；0右/π/2朝下/π左/-π/2朝上）——纯本地视觉，只给杨戬默认皮肤方向帧选档用，不进快照、不参与任何判定 */
    h.yawT = Math.atan2(diry, dirx);
    /* v393：普攻/施法/动作帧期间锁住朝向（faceHoldT / castT / actT），走路不再马上把出手朝向翻回去；
       否则人机边绕圈边普攻会「出手朝目标 1 帧、下一帧朝移动方向」反复翻面，看起来就是左右抽搐 */
    if (_ax > 0.2 && _side && !(h.faceHoldT > 0) && !(h.castT > 0) && !(h.actT > 0)) h.face = dirx > 0 ? 1 : -1;
    h.moved = true;
  }
  if (h.moved && hhRedHero(h)) hhMoveTick(h, dt);
  solidPush(h, dt);
}
/* 贴角滑行：直线走不动、两轴滑行也全堵死时，找一条「垂直方向有出路」的墙沿，朝 45° 蹭过去。
   没有这一步，英雄被砖角顶住就只剩 solidPush 往回弹，画面上就是一抖一抖、整局挪不动 */
function slideCorner(h, stx, sty, sp, dt, p0) {
  const pn = Math.hypot(stx, sty);
  if (pn < 1e-4) return false;
  if (p0 === undefined) p0 = wallPen(h.x, h.y);
  const ux = stx / pn, uy = sty / pn;
  const qx = -uy, qy = ux;                      // 垂直方向
  /* v356：最小步长 1.2px/帧 改成 dt 驱动（1.2px/步 × 60 = 72px/s；60Hz 下仍是 1.2px，减速时不再被抬速） */
  const step = Math.max(72 * dt, sp * dt);
  for (let s = 1; s >= -1; s -= 2) {
    /* 这个垂直方向上「绕过砖角后还能接着朝原方向走」才算出路（最多看 2.8 个身位）。
       只判「垂直方向有空地」会让顶着长墙走的人被横着带跑，所以还要验一下绕过去之后原方向通不通 */
    let open = false;
    for (let o = 3; o <= WALL_R * 2.8; o += 3) {
      const ox2 = h.x + qx * s * o, oy2 = h.y + qy * s * o;
      if (wallPen(ox2, oy2) <= 0 && wallPen(ox2 + ux * 12, oy2 + uy * 12) <= 0) { open = true; break; }
    }
    if (!open) continue;
    const mx = (ux * 0.55 + qx * s * 0.84) * step, my = (uy * 0.55 + qy * s * 0.84) * step;
    const tx2 = clamp(h.x + mx, PLAY_X0, PLAY_X1), ty2 = clamp(h.y + my, PLAY_Y0, PLAY_Y1);
    const p2 = wallPen(tx2, ty2);
    if (p2 <= 0 || p2 < p0 - 1e-4) { h.x = tx2; h.y = ty2; return true; }
    const sx2 = qx * s * step, sy2 = qy * s * step;
    const p3 = wallPen(h.x + sx2, h.y + sy2);
    if (p3 <= 0 || p3 < p0 - 1e-4) { h.x += sx2; h.y += sy2; return true; }
  }
  return false;
}
/* 卡进砖块自解：往外螺旋找第一个能站的点（位移技、瞬移校正都可能把人塞进砖里，
   一旦塞进去 moveHero 的四个方向都会被 wallAt 挡回，整局就再也不动了） */
function escapeWall(h) {
  if (!h) return false;
  if (heroFlying(h)) return false;                // 仙鹤/飞翔位移：飞在砖台上方，不算卡住，绝不拽出来
  if (heroDashing(h)) return false;               // v359：普通突进（三连斩等）冲刺途中穿砖台也不拽出来，落点交给 solidPush
  /* 只判「人真的站在砖体里」（半径 2 的中心点判定）；贴着墙边正常站位会与砖台相交，
     那不是卡住，不能把人弹开 */
  if (wallAt(h.x, h.y, 0) < 0) { h.pushX = 0; h.pushY = 0; return false; }
  for (let r = 10; r <= 200; r += 4) {
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2;
      const nx = clamp(h.x + Math.cos(a) * r, PLAY_X0, PLAY_X1);
      const ny = clamp(h.y + Math.sin(a) * r, PLAY_Y0, PLAY_Y1);
      if (wallAt(nx, ny, 2) < 0) {
        h.x = nx; h.y = ny; h.pushX = 0; h.pushY = 0;
        return true;
      }
    }
  }
  return false;
}
/* 防卡死看门狗：明明按着方向却原地不动 0.7 秒，就把所有"软锁"清掉再找地方站。
   正常战斗里所有锁都会自己到期，这里只在真的动不了时兜底，不影响手感。 */
function unstickHero(h, dt, wantMove) {
  if (!h) return;
  if (heroFlying(h)) { h.stk = null; h.pushT = 0; return; }  // 仙鹤/飞翔技能中：无墙可卡，看门狗不插手
  /* v359：位移技能进行中（含非 fly 的三连斩/奔月/流沙跃击/龙突）看门狗不插手——
     冲刺途中 tickDash 是穿砖推进的，每步都在砖里；这里一旦 escapeWall 就会把人螺旋拽出，轨迹被打断（按着方向键时连发） */
  if (heroDashing(h)) { h.stk = null; return; }
  if (!h.alive) { h.stk = null; return; }
  const st = h.stk || (h.stk = { t: 0, x: h.x, y: h.y });
  if (wantMove) {
    if (Math.hypot(h.x - st.x, h.y - st.y) > 1.5) { st.t = 0; st.x = h.x; st.y = h.y; }
    else st.t += dt;
  } else { st.t = 0; st.x = h.x; st.y = h.y; }
  /* 只有真的在按键（想走）时才做「塞砖自解」：贴着砖边正常站位也会与砖台相交，
     那不是卡住，不能把人弹开（冲刺落点在砖台上时交给 solidPush 正常推出来）。
     v359：solidPush 正在推（pushX/pushY 非 0）时也不抢——让它按 230px/s 平滑推到 pen<=0，
     只有推不动了（pushX/pushY 被清零）才由 escapeWall 兜底 */
  if (wantMove && wallAt(h.x, h.y, 0) >= 0 && !h.pushX && !h.pushY) escapeWall(h);
  if (st.t < 0.7) return;
  st.t = 0; st.x = h.x; st.y = h.y;
  if (h.daoLock > 0) h.daoLock = 0;
  if (h.castT > 0) { h.castT = 0; h.castIdx = -1; }
  if (h.dashT > 0 && !h.dash) h.dashT = 0;
  if (h.huntT > 0 && !h.hunt) { h.huntT = 0; h.hunt = null; }
  if (h.buffs) {
    if ((h.buffs.stunT || 0) > 3) { h.buffs.stunT = 0; h.buffs.stun = 0; }
    if ((h.buffs.immT || 0) > 2.5) h.buffs.immT = 0;
    if ((h.buffs.slow || 0) > 0.85) h.buffs.slow = 0.85;
  }
  escapeWall(h);
}
/* ---------- 墙体：按底图砖台划出的障碍区（底图像素坐标，世界 y = 底图 y + 500） ---------- */
const WALL_SRC=[[664,16,63,46],[1697,16,63,120],[1376,40,224,40],[344,96,248,40],[1912,104,208,48],[504,136,62,112],[112,138,88,238],[2042,152,78,198],[704,184,82,75],[1480,216,62,112],[288,224,64,81],[2192,232,88,192],[1642,256,285,39],[704,259,168,37],[992,290,272,38],[1264,292,54,36],[816,296,56,112],[288,305,208,39],[1264,328,278,80],[1656,392,215,82],[816,409,222,39],[2002,424,278,94],[320,440,351,80],[1656,474,78,84],[1168,488,160,44],[596,520,75,80],[1266,532,62,72],[1450,568,75,152],[596,600,276,40],[802,640,110,34],[872,674,64,118],[1522,680,70,44],[1525,720,275,48],[1064,744,60,80],[1720,768,80,64],[664,808,64,73],[1064,824,152,40],[1722,833,356,87],[112,842,280,86],[528,881,200,86],[1352,906,238,44],[112,928,72,264],[848,946,288,79],[1520,952,67,112],[2202,976,78,247],[1904,1010,207,46],[272,1016,64,196],[848,1025,67,118],[1080,1025,328,39],[2034,1056,77,80],[472,1064,288,40],[1520,1064,176,34],[1613,1098,83,78],[1832,1106,64,118],[272,1212,208,36],[1832,1224,232,40],[624,1256,72,64],[784,1280,240,40]];
/* v424：WALL_SRC 只覆盖旧底图（世界 y≥500）内砖台；v423 外延露出的上下平台原来没有碰撞。
   以下 11 个矩形取自原版 Level10 BoxCollider2D（Map/qiangti/*，已换算 H5 世界坐标），
   只补新可活动带内露出的平台：顶部 y≈472~571、底部 y≈1820~1875。与旧 WALL 重叠处取并集。 */
const WALL_EXT = [
  [256.1, 476.3, 437.7, 38.3],   // 顶部左排 p/L1/zudang1
  [640.5, 477.7, 48.0, 37.3],    // 顶部左排竖柱上半 p/L1/zudang2
  [1456.0, 472.7, 281.8, 41.2],  // 顶部中右排 p/L2/zudang2
  [1686.3, 476.5, 48.0, 38.5],   // 顶部中右竖柱上半 p/L2/zudang3
  [800.5, 532.4, 218.9, 38.3],   // 顶部中排 p/heng/zudang2
  [1836.1, 477.7, 328.3, 35.6],  // 顶部右排 p/heng2/zudang1
  [1706.2, 1833.4, 437.7, 38.3], // 底部右排 blue/L1/zudang1
  [1704.8, 1820.0, 54.7, 50.3],  // 底部右排竖柱 blue/L1/zudang2（新带 y≥1820）
  [662.2, 1834.1, 281.8, 41.2],  // 底部左中排 blue/L2/zudang2
  [659.2, 1820.0, 54.5, 51.5],   // 底部左中竖柱 blue/L2/zudang3（新带 y≥1820）
  [235.6, 1834.7, 328.3, 35.6],  // 底部左排 blue/heng2/zudang1
];
const WALL = WALL_SRC.map(r => ({ x: r[0], y: r[1] + PY0, w: r[2], h: r[3] }))
  .concat(WALL_EXT.map(r => ({ x: r[0], y: r[1], w: r[2], h: r[3] })));
const WALL_R = 13;                        // 英雄落脚半径
/* 砖台按 128 像素格分块索引：查询只看身上 3×3 格，不再每帧线性扫全部砖块（碰撞形状与原来完全一致） */
const WCELL = 128, WPAD = 28;
const WGY0 = PY0 - WPAD;
const WGW = Math.ceil(WORLD / WCELL) + 1;
const WGH = Math.ceil((PY1 + WPAD - WGY0) / WCELL) + 1;
const WGRID = new Array(WGW * WGH);
(function () {
  for (let i = 0; i < WALL.length; i++) {
    const t = WALL[i];
    const cx0 = Math.max(0, Math.floor((t.x - WPAD) / WCELL));
    const cx1 = Math.min(WGW - 1, Math.floor((t.x + t.w + WPAD) / WCELL));
    const cy0 = Math.max(0, Math.floor((t.y - WPAD - WGY0) / WCELL));
    const cy1 = Math.min(WGH - 1, Math.floor((t.y + t.h + WPAD - WGY0) / WCELL));
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = cy * WGW + cx;
        (WGRID[k] || (WGRID[k] = [])).push(i);
      }
    }
  }
})();
/* 枚举 (x,y) 附近可能相交的砖块；cb 返回 false 提前结束 */
function wallEach(x, y, cb) {
  const cx = Math.floor(x / WCELL), cy = Math.floor((y - WGY0) / WCELL);
  for (let j = cy - 1; j <= cy + 1; j++) {
    if (j < 0 || j >= WGH) continue;
    for (let i = cx - 1; i <= cx + 1; i++) {
      if (i < 0 || i >= WGW) continue;
      const b = WGRID[j * WGW + i];
      if (!b) continue;
      for (let k = 0; k < b.length; k++) if (cb(b[k]) === false) return;
    }
  }
}
function wallAt(x, y, r) {
  r = r === undefined ? WALL_R : r;
  let hit = -1;
  wallEach(x, y, function (i) {
    const t = WALL[i];
    if (x > t.x - r && x < t.x + t.w + r && y > t.y - r && y < t.y + t.h + r) { hit = i; return false; }
  });
  return hit;
}
/* 圆对身体判定：返回与最近砖台的「贴住深度」（<=0 表示整块砖都没碰到身体）。
   wallAt 是矩形膨胀（角是方的），贴身贴角时会把四个方向一起判死；这里按圆算，角上更宽松 */
function wallPen(x, y, r) {
  r = r === undefined ? WALL_R : r;
  let pen = 0;
  wallEach(x, y, function (i) {
    const t = WALL[i];
    const cx = x < t.x ? t.x : (x > t.x + t.w ? t.x + t.w : x);
    const cy = y < t.y ? t.y : (y > t.y + t.h ? t.y + t.h : y);
    const dx = x - cx, dy = y - cy;
    const p = r - Math.sqrt(dx * dx + dy * dy);
    if (p > pen) pen = p;
  });
  return pen;
}
/* ================= 寻路（A* 网格 + 视线拉直）=================
   给「人机」用：按目标点 + 自己当前位置 + 砖台障碍，自动规划一条绕过墙体的路线。
   - 网格 24px 一格，覆盖整张战场；格子中心离任何砖台不足 身位+2 像素（15px）判为不可走
   - 8 方向扩展（不允许斜穿墙角），欧氏距离代价，八向启发
   - 起点/终点若落在砖台里（贴墙站位、目标点在墙后）自动吸附到最近的可走格
   - 出来的折线再用「视线检测」拉直：能直接看到的下一个节点就跳过去，走起来不会锯齿抖动
   只在「当前位置 → 目标」直线被砖台挡住时才真正跑 A*，并且每个人机各自缓存 0.6 秒 / 目标挪动 48px 才重算 */
const PF_CELL = 24;
const PF_OFF = 0, PF_Y0 = PLAY_Y0;   // v425：寻路网格纵向跟着可活动边界覆盖 PLAY_Y0..PLAY_Y1（450..1936，62 行）
const PF_COLS = Math.ceil(WORLD / PF_CELL), PF_ROWS = Math.ceil((PLAY_Y1 - PLAY_Y0) / PF_CELL);
const PF_N = PF_COLS * PF_ROWS;
const PF_BLOCK = new Uint8Array(PF_N);
const PF_RCLR = WALL_R + 2;                    // 格子需要留出的通行净空
let PF_READY = false;
function pfBuild() {
  for (let r = 0; r < PF_ROWS; r++) {
    for (let c = 0; c < PF_COLS; c++) {
      const x = PF_OFF + c * PF_CELL + PF_CELL / 2, y = PF_Y0 + r * PF_CELL + PF_CELL / 2;
      const out = x < PLAY_X0 || x > PLAY_X1 || y < PLAY_Y0 || y > PLAY_Y1;
      PF_BLOCK[r * PF_COLS + c] = (out || wallPen(x, y, PF_RCLR) > 0) ? 1 : 0;
    }
  }
  PF_READY = true;
}
function pfCell(x, y) {
  const c = clamp(Math.floor((x - PF_OFF) / PF_CELL), 0, PF_COLS - 1);
  const r = clamp(Math.floor((y - PF_Y0) / PF_CELL), 0, PF_ROWS - 1);
  return r * PF_COLS + c;
}
function pfFree(idx) { return idx >= 0 && idx < PF_N && PF_BLOCK[idx] === 0; }
/* 找离 idx 最近的可走格（被逼到墙边 / 目标点压在砖上时用），最多找 5 圈 */
function pfNearestFree(idx) {
  if (pfFree(idx)) return idx;
  const c0 = idx % PF_COLS, r0 = (idx / PF_COLS) | 0;
  for (let rad = 1; rad <= 5; rad++) {
    let best = -1, bd = 1e9;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= PF_ROWS || c < 0 || c >= PF_COLS) continue;
        const k = r * PF_COLS + c;
        if (PF_BLOCK[k]) continue;
        const d = dr * dr + dc * dc;
        if (d < bd) { bd = d; best = k; }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}
function pfCenter(idx) {
  const c = idx % PF_COLS, r = (idx / PF_COLS) | 0;
  return [PF_OFF + c * PF_CELL + PF_CELL / 2, PF_Y0 + r * PF_CELL + PF_CELL / 2];
}
/* 两点之间是否走得过（按身体半径采样，每 6px 验一次 wallPen） */
function pfLos(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 1) return true;
  const n = Math.ceil(d / 6), r = WALL_R - 1;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (wallPen(x0 + dx * t, y0 + dy * t, r) > 0) return false;
  }
  return true;
}
/* 简易二叉堆（A* 开放列表，按 f 排序，存节点下标数组） */
const pfHeap = [], pfF = new Float32Array(PF_N), pfG = new Float32Array(PF_N);
const pfFrom = new Int32Array(PF_N), pfClosed = new Uint8Array(PF_N), pfInOpen = new Uint8Array(PF_N);
function pfHeapPush(i) {
  const a = pfHeap; let k = a.length; a.push(i);
  while (k > 0) { const p = (k - 1) >> 1; if (pfF[a[p]] <= pfF[a[k]]) break; const t = a[p]; a[p] = a[k]; a[k] = t; k = p; }
}
function pfHeapPop() {
  const a = pfHeap, top = a[0], last = a.pop();
  if (a.length) {
    a[0] = last; let k = 0;
    for (;;) {
      const l = k * 2 + 1, r = l + 1; let m = k;
      if (l < a.length && pfF[a[l]] < pfF[a[m]]) m = l;
      if (r < a.length && pfF[a[r]] < pfF[a[m]]) m = r;
      if (m === k) break;
      const t = a[k]; a[k] = a[m]; a[m] = t; k = m;
    }
  }
  return top;
}
/* A*：返回折线路径 [[x,y],...]（不含起点，含终点附近的路点）；走不通返回 null */
function pfFindPath(x0, y0, x1, y1) {
  if (!PF_READY) pfBuild();
  let s = pfNearestFree(pfCell(x0, y0)), e = pfNearestFree(pfCell(x1, y1));
  if (s < 0 || e < 0) return null;
  if (s === e) return [[x1, y1]];
  pfHeap.length = 0;
  pfF.fill(1e9); pfG.fill(1e9); pfFrom.fill(-1); pfClosed.fill(0); pfInOpen.fill(0);
  const ec = e % PF_COLS, er = (e / PF_COLS) | 0;
  const hfun = (idx) => { const c = idx % PF_COLS, r = (idx / PF_COLS) | 0; const dx = Math.abs(c - ec), dy = Math.abs(r - er); return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); };
  pfG[s] = 0; pfF[s] = hfun(s); pfInOpen[s] = 1; pfHeapPush(s);
  let found = false, steps = 0;
  while (pfHeap.length) {
    const cur = pfHeapPop();
    if (pfClosed[cur]) continue;
    pfClosed[cur] = 1; pfInOpen[cur] = 0;
    if (cur === e) { found = true; break; }
    if (++steps > 9000) break;
    const cc = cur % PF_COLS, cr = (cur / PF_COLS) | 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = cr + dr, nc = cc + dc;
        if (nr < 0 || nr >= PF_ROWS || nc < 0 || nc >= PF_COLS) continue;
        const nk = nr * PF_COLS + nc;
        if (PF_BLOCK[nk] || pfClosed[nk]) continue;
        if (dr && dc) {                                   // 斜走不许贴着墙角穿：两个正交格都得能走
          if (PF_BLOCK[cr * PF_COLS + nc] || PF_BLOCK[nr * PF_COLS + cc]) continue;
        }
        const ng = pfG[cur] + (dr && dc ? Math.SQRT2 : 1);
        if (ng >= pfG[nk]) continue;
        pfG[nk] = ng; pfFrom[nk] = cur; pfF[nk] = ng + hfun(nk);
        if (!pfInOpen[nk]) { pfInOpen[nk] = 1; pfHeapPush(nk); }
      }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let k = e; k !== -1; k = pfFrom[k]) { cells.push(k); if (k === s) break; }
  cells.reverse();
  const pts = [];
  for (let i = 1; i < cells.length; i++) pts.push(pfCenter(cells[i]));
  if (pts.length) pts[pts.length - 1] = [x1, y1];
  else pts.push([x1, y1]);
  return pts;
}
/* 人机走路用：给定目标点，返回「这一步该朝哪走」的转向点。
   直线能走就直奔目标；被墙挡住就查缓存的 A* 路线，沿路点逐个走，能跳过的路点用视线检测直接拉直 */
function aiSteer(h, tx, ty) {
  const dx = tx - h.x, dy = ty - h.y, dist = Math.hypot(dx, dy);
  if (dist < 90) { h.pfPath = null; return { x: tx, y: ty }; }        // 近身直接走，别绕圈
  if (pfLos(h.x, h.y, tx, ty)) { h.pfPath = null; return { x: tx, y: ty }; }
  const now = G.t || 0;
  let P = h.pfPath;
  const stale = !P || now - P.t > 0.6 ||
    Math.hypot(P.gx - tx, P.gy - ty) > 48 || Math.hypot(P.sx - h.x, P.sy - h.y) > 70;
  if (stale) {
    const path = pfFindPath(h.x, h.y, tx, ty);
    P = h.pfPath = { gx: tx, gy: ty, sx: h.x, sy: h.y, t: now, path: path, idx: 0 };
  }
  if (!P.path || !P.path.length) return { x: tx, y: ty };           // 真找不到路：退回直走（交给贴墙滑行）
  while (P.idx < P.path.length && Math.hypot(P.path[P.idx][0] - h.x, P.path[P.idx][1] - h.y) < 20) P.idx++;
  if (P.idx >= P.path.length) return { x: tx, y: ty };
  /* 视线拉直：往后最多看 8 个路点，能直接走到最远的那个就跳过中间点 */
  for (let k = Math.min(P.path.length - 1, P.idx + 8); k > P.idx; k--) {
    if (pfLos(h.x, h.y, P.path[k][0], P.path[k][1])) { P.idx = k; break; }
  }
  const wp = P.path[P.idx];
  return { x: wp[0], y: wp[1] };
}
/* 被位移/突进带进墙里：锁定一个脱离方向，匀速推出来；飞行形态不受影响 */
function nearestFreeSpot(h) {
  /* 极少数多层夹缝：四面 120px 内都走不出去时，贴到最近的一块空地（沿 16 个方向、半径 6..180 每 6px 试） */
  for (let r = 6; r <= 180; r += 6) {
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      const nx = clamp(h.x + Math.cos(a) * r, PLAY_X0, PLAY_X1);
      const ny = clamp(h.y + Math.sin(a) * r, PLAY_Y0, PLAY_Y1);
      if (wallPen(nx, ny) <= 0) { h.x = nx; h.y = ny; return true; }
    }
  }
  return false;
}
function solidPush(h, dt) {
  if ((!h.isHero && !h.isCreep) || heroFlying(h) || h.dead) return;
  /* v359：位移技能进行中不推（冲刺按目标距离走满、轨迹连续）；推出方向/计时清零，位移结束落点若压在砖台上，
     下一步起按本函数原有规则（230px/s → pen<=0；0.6s 兜底 nearestFreeSpot）平滑推出 */
  if (heroDashing(h)) { h.pushT = 0; h.pushX = 0; h.pushY = 0; return; }
  const pen0 = wallPen(h.x, h.y);
  /* 只有真压进砖体里（身体压进去一半以上）才「开始」强推：正常「贴着砖边走」交给 moveHero 自己蹭。
     以前只要挨着砖台就每帧往回推 230px/s，和玩家输入对着顶，主机那边看就是从机原地抖。
     v356：起始阈值不变，但一旦开始推就推到完全离开砖体（pen<=0）为止——旧版推到 pen<0.55R(7.15px) 就停，
     英雄半嵌在砖面上，贴着这一面横走时 moveHero 的滑行判定不通过（原地不动），看着就是撞墙后卡住。
     （实测：三连斩落在砖台里 → 旧版停在 pen=6.33 再也走不动；新版推到位 pen<=0，落地即可继续走） */
  if (pen0 <= 0.001 || (pen0 < WALL_R * 0.55 && !h.pushX && !h.pushY)) { h.pushX = 0; h.pushY = 0; h.pushT = 0; return; }
  /* v356 最短推出方向：沿上下左右四个方向各试走一步，取「第一个完全离开砖体的位置」最近的那条。
     旧实现拿邻格里每块砖台的四条膨胀边算距离、不判是否真的压到：隔了一百多像素的砖台也能算出 1px 的假距离把方向带偏
     （实测落在 [1352..1590]×[1406..1450] 里本该向上推 28px，却被 105px 外一块砖算成「向右 1px」，
     横着推了 175px 再触发 0.6s 兜底瞬移 29px）；两块砖拼成的凹角里也会在两块砖之间来回换方向。
     现在只有「朝这边真的能走出去」的方向才是候选，凹角会自动选能绕出去的那条。 */
  if (!h.pushX && !h.pushY) {
    let bx = 0, by = 0, bd = 1e9;
    for (let k = 0; k < 4; k++) {
      const dx = k === 0 ? -1 : (k === 1 ? 1 : 0), dy = k === 2 ? -1 : (k === 3 ? 1 : 0);
      for (let d = 2; d <= 120; d += 2) {
        const nx = clamp(h.x + dx * d, PLAY_X0, PLAY_X1), ny = clamp(h.y + dy * d, PLAY_Y0, PLAY_Y1);
        if (wallPen(nx, ny) <= 0) { if (d < bd) { bd = d; bx = dx; by = dy; } break; }
      }
    }
    if (bd === 1e9) { h.pushX = 0; h.pushY = 0; h.pushT = 0; nearestFreeSpot(h); return; }
    h.pushX = bx; h.pushY = by;
  }
  const step = 230 * (dt || LOOP_STEP);
  const px = h.x, py = h.y;
  h.x = clamp(h.x + h.pushX * step, PLAY_X0, PLAY_X1);
  h.y = clamp(h.y + h.pushY * step, PLAY_Y0, PLAY_Y1);
  if (Math.abs(h.x - px) < 1e-4 && Math.abs(h.y - py) < 1e-4) { h.pushX = 0; h.pushY = 0; }  // 顶到边界就换方向
  /* 匀速推了 0.6 秒还嵌在砖里（被好几块砖夹住）：直接贴到最近的一块空地，别一直嵌着 */
  h.pushT = (h.pushT || 0) + dt;
  if (h.pushT > 0.6 && wallPen(h.x, h.y) > 0.001) { h.pushT = 0; h.pushX = 0; h.pushY = 0; nearestFreeSpot(h); }
}
/* 风道：顺着流向加速、逆行减速（受全局开关 WIND_ON 控制；当前全局关闭，测试场也始终不生效） */
function windFactor(x, y, dx, dy) {
  if (!WIND_ON || (typeof G !== 'undefined' && G && G.testMode)) return 1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  for (let i = 0; i < WIND.length; i++) {
    const s = WIND[i];
    const vx = s.x2 - s.x1, vy = s.y2 - s.y1;
    const L2 = vx * vx + vy * vy;
    let t = ((x - s.x1) * vx + (y - s.y1) * vy) / L2;
    t = clamp(t, 0, 1);
    const px = s.x1 + vx * t, py = s.y1 + vy * t;
    if (Math.hypot(x - px, y - py) > 78) continue;
    const vl = Math.sqrt(L2) || 1;
    const dot = (ux * vx + uy * vy) / vl;
    return dot > 0 ? 1 + 0.35 * dot : 1 + 0.28 * dot;
  }
  return 1;
}

