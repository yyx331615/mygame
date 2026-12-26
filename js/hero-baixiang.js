/* ============================================================
 * 夺桃像素版 · 功能模块：白象王专属模块
 * 文件：js/hero-baixiang.js
 * 最后修改：v392（BUILD 392 / 1.9.392，2026-12-26）
 * 本版本改动：v394 白象王嗜血连击/白牙象戟减速由 30% 降为 15%（全局减速 -50%）；v392 新增共鸣·白牙象戟直线连击（80% 伤害/8% 吸血），支持自定义倍率与吸血
 * 说明：白象王粒子/渐变辅助、嗜血连击、恐惧、破胆象吼、象鼻突袭、旋枪、逐帧推进与世界层绘制
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 白象王（原版 TbHero 白象王 / 0~5 级天赋） ============ */
var BX_SLASH_LEN_RAW = 326.7, BX_SLASH_WID_RAW = 100;   // 9.80078125 格长 / 3 格宽
var BX_UNIT_RAW = BX_SLASH_LEN_RAW / 9.80078125;        // v317：原版 1 世界单位（1 格）对应的距离值 ≈33.33
/* v317：原版粒子曲线 / 渐变色 / 柔光贴图染色辅助（供白象王嗜血连击复刻使用） */
function bxCurve(keys, p) {
  p = Math.max(0, Math.min(1, p));
  if (p <= keys[0][0]) return keys[0][1];
  for (var i = 1; i < keys.length; i++) {
    if (p <= keys[i][0]) {
      var a = keys[i - 1], b = keys[i], u = (p - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return keys[keys.length - 1][1];
}
function bxGradColor(stops, p) {
  p = Math.max(0, Math.min(1, p));
  if (p <= stops[0][0]) return stops[0][1];
  for (var i = 1; i < stops.length; i++) {
    if (p <= stops[i][0]) {
      var a = stops[i - 1], b = stops[i], u = (p - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [Math.round(a[1][0] + (b[1][0] - a[1][0]) * u),
              Math.round(a[1][1] + (b[1][1] - a[1][1]) * u),
              Math.round(a[1][2] + (b[1][2] - a[1][2]) * u)];
    }
  }
  return stops[stops.length - 1][1];
}
var _bxTintCache = {}, _bxTintN = 0;
/* 原版柔光贴图是黑底灰度图（靠加色混合让黑底透明）：这里把灰度转成 alpha、RGB 染成当前渐变颜色，
   颜色按 16 级量化并缓存，避免连续帧不断新建画布；CORS 异常时返回 null，调用方退回原贴图。 */
function bxTintSprite(key, rgb) {
  var im = (typeof BAIXIANG_FX_IMG !== 'undefined' && BAIXIANG_FX_IMG) ? BAIXIANG_FX_IMG[key] : null;
  if (!im || !im.complete || !(im.naturalWidth > 2) || typeof document === 'undefined') return null;   // v385：透明占位小图不染色
  var qr = Math.max(0, Math.min(255, Math.round(rgb[0] / 16) * 16));
  var qg = Math.max(0, Math.min(255, Math.round(rgb[1] / 16) * 16));
  var qb = Math.max(0, Math.min(255, Math.round(rgb[2] / 16) * 16));
  var ck = key + '|' + qr + ',' + qg + ',' + qb;
  if (_bxTintCache[ck]) return _bxTintCache[ck];
  try {
    /* v379：不再 getImageData 整图回读像素（GPU→CPU 同步等待 + 几十万像素 JS 循环 + putImageData 上传，
       战斗中第一次出现某个色阶时会卡住一帧）。原贴图是黑底灰度图，用 multiply 把灰度乘上目标色，
       等价于原来的「RGB=目标色, alpha=亮度」，纯 GPU 合成完成；调用处都是 lighter 加色混合，结果一致。 */
    var cv = document.createElement('canvas');
    cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    var g = cv.getContext('2d');
    g.drawImage(im, 0, 0);
    if (qr || qg || qb) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = 'rgb(' + qr + ',' + qg + ',' + qb + ')';
      g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
    }
    if (++_bxTintN > 400) { _bxTintCache = {}; _bxTintN = 1; }
    _bxTintCache[ck] = cv;
    return cv;
  } catch (e) { return null; }
}
function bxIs(h) { return !!(h && h.def && h.def.id === 'baixiangwang'); }
function bxTalent(h) { return (h && h.pasLv) | 0; }
function bxPlay(name, vol, gap, key) { try { if (typeof play === 'function' && name) play(name, vol, gap || 100, key || null); } catch (e) {} }
function baixiangDefMul(e) {
  if (!bxIs(e)) return 1;
  let n = (e.bxDef === undefined || e.bxDef === null) ? 2 : (e.bxDef | 0);
  n = Math.max(0, Math.min(2, n));
  return Math.pow(0.91, n);
}
/* 普攻命中计数：每次普攻命中计数 +1，计数在 0~4 之间循环；到 4 后下一次普攻替换为嗜血连击并清零 */
function baixiangBasicCount(h, dst) {
  if (!bxIs(h) || !dst) return;
  if (h.bxNextSlash) return;
  h.bxHitN = (h.bxHitN || 0) + 1;
  h.bxHitRef = null;
  if (h.bxHitN >= 4) {
    h.bxHitN = 4; h.bxNextSlash = 1;
    if (G && G.fx) G.fx.push({ x: h.x, y: h.y - 52, txt: '嗜血连击', t: 0.85, col: '#ffd28a' });
  }
}
/* 嗜血连击倍率：基础 100%，天赋每级 +50%（Lv1 150% … Lv5 350%） */
function bxSlashRatio(h) { return 1 + 0.5 * Math.max(0, Math.min(5, bxTalent(h))); }
/* 两点到线段最近距离（返回线段参数 t∈[0,1] 和距离） */
function bxSegInfo(ax, ay, bx, by, px, py) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  let t = l2 > 0.0001 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + vx * t, cy = ay + vy * t;
  return { t: t, dist: Math.hypot(px - cx, py - cy) };
}
/* 普攻替换为嗜血连击：1 段直线伤害（100% 起、随天赋提升至 350%），v394 减速 15% 2 秒并吸血 40%
   两段 Line_06 仅保留原版视觉表现，伤害只在第一段 0.20s 结算一次 */
function baixiangCastSlash(h, t, power) {
  const dx = t.x - h.x, dy = t.y - h.y, dd = Math.hypot(dx, dy) || 1;
  const ux = dx / dd, uy = dy / dd;
  h.face = ux >= 0 ? 1 : -1;
  h.bxNextSlash = 0; h.bxHitRef = null; h.bxHitN = 0;
  const len = du(BX_SLASH_LEN_RAW), w = du(BX_SLASH_WID_RAW);
  G.bxSlashes = G.bxSlashes || [];
  /* v317：复刻原版 ep_Baixiangwang_Attack_00——两条 Line_06 粒子错开 0.2s，每条寿命 0.2s；
     按参数表“1 段”只让第 1 条在 0.20s 结算伤害，第 2 条只做原版双层剑气表现。
     原版 Attack_00 prefab 没有 AudioSource；嗜血连击的单独触发音效来自 TbSkill 2539 SkillLineRef 8226/8227
     （Baixiangwang_Line_Pg05/Pg06「普攻-蓄力」，在触发攻击时由 audio.js 播放），命中音效 hit3 仍由命中 prefab 的 AudioSource 播放。 */
  G.bxSlashes.push({ owner: h, x0: h.x, y0: h.y - 8, ux: ux, uy: uy, len: len, w: w, t: 0.20, life: 0.20, delay: 0, age: 0, stage: 0, deal: true });
  G.bxSlashes.push({ owner: h, x0: h.x, y0: h.y - 8, ux: ux, uy: uy, len: len, w: w, t: 0.40, life: 0.20, delay: 0.20, age: 0, stage: 1, deal: false });
  G.fx.push({ x: h.x, y: h.y - 44, txt: '嗜血连击', t: 0.8, col: '#ffd28a' });
}
/* v392 共鸣·白牙象戟：下一次普攻替换为白象王【嗜血连击】80% 伤害版本（吸血 8% = 原 40% 的 20%，v394 减速 15% 2 秒） */
function fabaoBaiyaCastSlash(h, ux, uy) {
  if (!h || !G) return;
  const dd = Math.hypot(ux, uy) || 1; ux /= dd; uy /= dd;
  h.face = ux >= 0 ? 1 : -1;
  const len = du(BX_SLASH_LEN_RAW), w = du(BX_SLASH_WID_RAW);
  const ratio = (bxIs(h) ? bxSlashRatio(h) : 1) * BAIYA_DMG_MUL;
  const lsPct = 0.40 * BAIYA_LS_PCT;
  G.bxSlashes = G.bxSlashes || [];
  G.bxSlashes.push({ owner: h, x0: h.x, y0: h.y - 8, ux: ux, uy: uy, len: len, w: w, t: 0.20, life: 0.20, delay: 0, age: 0, stage: 0, deal: true,
    ratio: ratio, lifesteal: lsPct, fabao: 'baiya' });
  G.bxSlashes.push({ owner: h, x0: h.x, y0: h.y - 8, ux: ux, uy: uy, len: len, w: w, t: 0.40, life: 0.20, delay: 0.20, age: 0, stage: 1, deal: false,
    ratio: ratio, lifesteal: lsPct, fabao: 'baiya' });
  G.fx.push({ x: h.x, y: h.y - 44, txt: '白牙象戟·连击', t: 0.85, col: '#ffe0a3' });
}
function baixiangSlashHit(h, q) {
  const len = q.len, w = q.w, ux = q.ux, uy = q.uy;
  const ratio = q.ratio != null ? q.ratio : bxSlashRatio(h);
  const lsPct = q.lifesteal != null ? q.lifesteal : 0.40;
  const slowSrc = q.fabao === 'baiya' ? { fabao: 'baiya' } : { hero: 'baixiangwang', idx: 0 };
  let total = 0, hitN = 0;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    const dx = o.x - q.x0, dy = o.y - q.y0, rr = hitRadius(o);
    const proj = dx * ux + dy * uy;
    if (proj < -rr || proj - rr > len) return;
    if (Math.abs(dx * uy - dy * ux) > w / 2 + rr) return;
    const dmg = hurt(h, o, basicPower(h) * ratio, { basic: true, bxSlash: true, fbAoe: true });
    if (dmg > 0) { total += dmg; hitN++; }
    if (dmg > 0 && o.hp > 0 && !o.dead) {
      if (o.buffs && !controlImmune(o)) {
        o.buffs.slow = Math.max(o.buffs.slow || 0, BAIXIANG_SLASH_SLOW);
        o.buffs.slowT = Math.max(o.buffs.slowT || 0, 2.0);
        setBuffSrc(o, 'slow', slowSrc);
      }
    }
    /* v317：命中点复刻原版 ep_Hit_Baixiangwang_Audio_SpAttack（Center_Boom + Glow_Glow + Glow_Dark） */
    G.bxHits = G.bxHits || [];
    G.bxHits.push({ x: o.x, y: o.y - 20, t: 0.30, life: 0.30,
      rot1: rnd(0, 6.283), rot2: rnd(0, 6.283), rot3: rnd(0, 6.283) });
  });
  if (total > 0 && h && h.alive && !h.dead) {
    const heal = total * lsPct;
    h.hp = Math.min(h.maxHp, h.hp + heal);
    if (G.fx) G.fx.push({ x: h.x, y: h.y - 46, txt: '+' + Math.round(heal), t: 0.8, col: '#8df0a8' });
  }
  /* v317：原版命中 prefab 的 AudioSource 引用 Baixiangwang_Audio_hit3（0.547s，音量 1.0） */
  if (hitN > 0) bxPlay('baixiangwang_hit3', h.isPlayer ? 0.6 : 0.35, 90, 'bx_slashhit');
}
function tickBaixiangSlashes(dt) {
  const L = G.bxSlashes;
  if (L && L.length) {
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i];
      q.age = (q.age || 0) + dt;
      q.t -= dt;
      if (q.t > 0) continue;
      L.splice(i, 1);
      if (q.deal !== false && q.owner && q.owner.alive) baixiangSlashHit(q.owner, q);
    }
  }
  const H = G.bxHits;
  if (H && H.length) {
    for (let i = H.length - 1; i >= 0; i--) {
      H[i].t -= dt;
      if (H[i].t <= 0) H.splice(i, 1);
    }
  }
}
/* 恐惧：同时锁住行动并强迫远离恐惧源（每秒约 160 距离 = 100 像素） */
function baixiangApplyFear(o, h, dur, ax, ay, src) {
  if (!o || !o.alive || o.dead || !o.buffs) return;
  if (controlImmune(o)) return;
  dur = dur || 1.0;
  o.buffs.bxFearT = Math.max(o.buffs.bxFearT || 0, dur);
  o.buffs.bxFearAx = ax; o.buffs.bxFearAy = ay;
  o.buffs.bxFearSrc = buffSrcKey(src || (h ? skillBuffSrc(h, 1) : null)) || (h ? buffSrcKey({ hero: 'baixiangwang', idx: 1 }) : '');
  o.buffs.stunT = Math.max(o.buffs.stunT || 0, dur);
  o.buffs.stun = o.buffs.stunT;
  if (!o.buffs.stunSrc) o.buffs.stunSrc = src || (h ? skillBuffSrc(h, 1) : null);
}
function baixiangFearMove(h, dt) {
  const b = h.buffs;
  if (!b || !(b.bxFearT > 0) || !h.alive) return;
  let dx = h.x - (b.bxFearAx || 0), dy = h.y - (b.bxFearAy || 0);
  let dd = Math.hypot(dx, dy);
  if (dd < 0.5) { dx = (h.face || 1); dy = 0; dd = 1; }
  dx /= dd; dy /= dd;
  const step = du(160) * dt;
  const nx = clamp(h.x + dx * step, 24, WORLD - 24);
  const ny = clamp(h.y + dy * step, PY0 + 24, PY1 - 24);
  if (wallAt(nx, ny, 14) < 0) { h.x = nx; h.y = ny; }
  else if (wallAt(nx, h.y, 14) < 0) h.x = nx;
  else if (wallAt(h.x, ny, 14) < 0) h.y = ny;
}
/* 破胆象吼：恐惧 + 降攻 25% 持续 4 秒（无旧版野怪处决/护盾额外效果） */
function baixiangRoar(h, s, visOnly) {
  const R = s.radius || du(183);
  const fearDur = s.fear || 1.0, atkDown = s.atkDown || 0.25, atkDur = s.atkDownDur || 4.0;
  let heroHits = 0;
  G.fx.push({ x: h.x, y: h.y - 8, r: R, ring: true, t: 0.45, col: '#ffe0a3' });
  G.fx.push({ x: h.x, y: h.y - 8, r: R * 0.62, boom: true, t: 0.32, col: '#f0d28a' });
  G.fx.push({ x: h.x, y: h.y - 56, txt: '破胆象吼', t: 0.9, col: '#ffe0a3' });
  if (visOnly) { bxPlay('baixiangwang_s2hit', 0.35, 100, 'bx_s2hit'); return; }
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    const inside = D2(h, o) <= R + hitRadius(o) * 0.35;
    if (!inside) return;
    if (o.isHero) {
      heroHits++;
      if (!controlImmune(o)) {
        baixiangApplyFear(o, h, fearDur, h.x, h.y, skillBuffSrc(h, 1));
        o.buffs.bxAtkT = Math.max(o.buffs.bxAtkT || 0, atkDur);
        o.buffs.bxAtkSrc = buffSrcKey(skillBuffSrc(h, 1));
        setBuffSrc(o, 'atkDown', skillBuffSrc(h, 1));
      }
      G.fx.push({ x: o.x, y: o.y - 46, txt: '降攻25%', t: 0.8, col: '#ffb08a' });
    }
  });
  if (heroHits > 0) bxPlay('baixiangwang_s2hit', h.isPlayer ? 0.75 : 0.35, 100, 'bx_s2hit');
}
/* 象鼻突袭：直线飞行 350 距离（施法/搜索距离 300），命中首个敌人；0.3 秒后把自己拉向目标 */
function baixiangFireNose(h, px, py, s, power, visOnly) {
  let dx = px - h.x, dy = py - h.y, d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  /* 方向技能按效果长度飞满 350 距离（不因拖拽距离短而缩水） */
  const maxD = s.length || s.range || du(350);
  G.bxNoses = G.bxNoses || [];
  G.bxNoses.push({
    owner: h, x: h.x, y: h.y - 10, sx: h.x, sy: h.y - 10, ux: ux, uy: uy,
    speed: s.speed || du(1000), maxD: maxD, trav: 0,
    dmg: power * (s.ratio || 3.6), root: s.stun || 0.9, r: s.radius || du(50),
    col: s.color || '#ffe0a3', vis: visOnly ? 1 : 0, spin: 0
  });
  G.fx.push({ x: h.x, y: h.y - 10, r: 22, boom: true, t: 0.18, col: '#ffe0a3' });
}
function tickBaixiangNoses(dt, sim) {
  const L = G.bxNoses;
  if (!L || !L.length) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const n = L[i];
    n.spin = (n.spin || 0) + dt * 16;
    const left = Math.max(0, n.maxD - n.trav);
    const step = Math.min(n.speed * dt, left);
    const x0 = n.x, y0 = n.y;
    const x1 = n.x + n.ux * step, y1 = n.y + n.uy * step;
    let best = null, bestT = 2;
    const h = n.owner;
    if (h) {
      foesOf(h).forEach(o => {
        if (!o || o.dead) return;
        const info = bxSegInfo(x0, y0, x1, y1, o.x, o.y);
        if (info.dist <= hitRadius(o) + n.r && info.t < bestT) { bestT = info.t; best = o; }
      });
    }
    if (best) {
      n.x = x0 + (x1 - x0) * bestT; n.y = y0 + (y1 - y0) * bestT;
      if (sim && h) {
        const o = best;
        const dealt = hurt(h, o, n.dmg, { skill: true });
        if (o && o.alive && o.buffs && !controlImmune(o)) {
          const stSrc = skillBuffSrc(h, 0);
          o.buffs.stunT = Math.max(o.buffs.stunT || 0, n.root);
          o.buffs.stun = Math.max(o.buffs.stun || 0, n.root);
          o.buffs.stunSrc = stSrc;
          setBuffSrc(o, 'stun', stSrc);
          if (o.castT > 0) { o.castT = 0; o.castIdx = -1; }
        }
        h.bxNextSlash = 1; h.bxHitRef = null; h.bxHitN = 0;
        G.fx.push({ x: o.x, y: o.y - 44, txt: '眩晕 ' + n.root.toFixed(1) + 's', t: 0.8, col: '#ffe0a3' });
        G.fx.push({ x: n.x, y: n.y, r: 26, boom: true, t: 0.22, col: '#ffe0a3' });
        /* 0.3 秒后拉向目标身前（目标已死也拉向记录点）
           v356：落点间距 18 → 26.5px：英雄互推的静止距离是 26px，旧落点 18px 拉到位后还会被互推连续推开 8.4px（12 帧 0.7px 的回弹感）；
           直接停在 26.5px（26px + 0.5px 浮点余量）上就不再被推开、四舍五入也不会差一步。伤害 / 眩晕 / 冷却均未改动 */
        const tx = clamp(o.x - n.ux * 26.5, 24, WORLD - 24), ty = clamp(o.y - n.uy * 26.5, PY0 + 24, PY1 - 24);
        h.bxPull = { t: 0.3, max: 0.3, x0: h.x, y0: h.y, tx: tx, ty: ty, ux: n.ux, uy: n.uy, hit: o };
        h.bxPullT = 0.3;
        bxPlay('baixiangwang_s1hit', h.isPlayer ? 0.7 : 0.34, 100, 'bx_s1hit');
      } else if (!sim) {
        G.fx.push({ x: n.x, y: n.y, r: 22, boom: true, t: 0.2, col: '#ffe0a3' });
      }
      L.splice(i, 1);
      continue;
    }
    n.x = x1; n.y = y1; n.trav += step;
    if (n.trav >= n.maxD - 0.01) {
      L.splice(i, 1);
    }
  }
}
function tickBaixiangPull(h, dt) {
  if (!h || !h.bxPull) return;
  const p = h.bxPull;
  p.t -= dt;
  const k = clamp(1 - p.t / p.max, 0, 1);
  const nx = p.x0 + (p.tx - p.x0) * k, ny = p.y0 + (p.ty - p.y0) * k;
  h.x = clamp(nx, 24, WORLD - 24);
  h.y = clamp(ny, PY0 + 24, PY1 - 24);
  h.bxPullT = Math.max(0, p.t);
  if (G && G.fx && Math.random() < 0.5) G.fx.push({ x: h.x, y: h.y - 10, r: 9, ring: true, t: 0.14, col: '#ffe0a3' });
  if (p.t <= 0) {
    h.bxPull = null; h.bxPullT = 0;
    if (G && G.fx) G.fx.push({ x: h.x, y: h.y - 10, r: 24, boom: true, t: 0.18, col: '#ffe0a3' });
  }
}
/* 旋枪：1 去程 / 2 落地持续 / 3 回程；去程与回程各自独立命中同一敌人一次 */
function bxSpearHitList(h, sp, fromX, fromY, toX, toY, hitList, base) {
  let total = 0;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    if (hitList.indexOf(o) >= 0) return;
    const info = bxSegInfo(fromX, fromY, toX, toY, o.x, o.y);
    if (info.dist > hitRadius(o) + sp.laneR) return;
    hitList.push(o);
    const dmg = hurt(h, o, base, { skill: true, fbAoe: true });
    if (dmg > 0) total += dmg;
    G.fx.push({ x: o.x, y: o.y - 20, r: 16, ring: true, t: 0.15, col: '#ffe0a3' });
  });
  return total;
}
function bxSpearCast(h, ax, ay, s, power) {
  let dx = ax - h.x, dy = ay - h.y, d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const mr = s.range || du(300);
  if (d > mr) { d = mr; ax = h.x + ux * d; ay = h.y + uy * d; }
  const sp = {
    owner: h, state: 1, x: h.x, y: h.y - 12, sx: h.x, sy: h.y - 12, tx: ax, ty: ay,
    ux: ux, uy: uy, speed: s.speed || du(900), retSpeed: s.retSpeed || du(1150),
    radius: s.radius || du(120), laneR: du(34), power: power,
    ratioPath: s.ratioPath || 3.5, ratioTick: s.ratioTick || 0.5, tickIv: s.tick || 0.2,
    hitFly: [], hitBack: [], tickT: 0, loopT: 0, landT: 0, autoRet: s.autoRet || 4, spin: 0, col: s.color || '#e9c97d'
  };
  h.bxSpear = sp;
  h.face = ux >= 0 ? 1 : -1;
  G.fx.push({ x: h.x, y: h.y - 12, r: 22, boom: true, t: 0.16, col: '#ffe0a3' });
}
function bxSpearRetrieve(h) {
  if (!h.bxSpear || h.bxSpear.state !== 2) return;
  h.bxSpear.state = 3;
  G.fx.push({ x: h.bxSpear.x, y: h.bxSpear.y, r: 20, ring: true, t: 0.2, col: '#ffe0a3' });
  bxPlay('baixiangwang_s3hit2', h.isPlayer ? 0.55 : 0.3, 100, 'bx_s3ret');
}
function tickBaixiangSpear(h, dt, sim) {
  const sp = h && h.bxSpear;
  if (!sp) return;
  if (!sim) return;   // 副机：位置/状态完全由快照驱动，只负责绘制
  sp.spin = (sp.spin || 0) + dt * 15;
  if (sp.state === 1) {
    const dx = sp.tx - sp.x, dy = sp.ty - sp.y, dd = Math.hypot(dx, dy) || 1;
    const step = Math.min(dd, (sp.speed || du(900)) * dt);
    const nx = sp.x + dx / dd * step, ny = sp.y + dy / dd * step;
    bxSpearHitList(h, sp, sp.x, sp.y, nx, ny, sp.hitFly, sp.power * sp.ratioPath);
    sp.x = nx; sp.y = ny;
    if (dd <= step + 0.01) {
      sp.x = sp.tx; sp.y = sp.ty; sp.state = 2; sp.tickT = 0; sp.loopT = 0; sp.landT = 0;
      G.fx.push({ x: sp.x, y: sp.y, r: sp.radius * 0.55, boom: true, t: 0.24, col: '#ffe0a3' });
      G.fx.push({ x: sp.x, y: sp.y, r: sp.radius, ring: true, t: 0.35, col: '#ffe0a3' });
      G.fx.push({ x: sp.x, y: sp.y - 42, txt: '旋枪', t: 0.8, col: '#ffe0a3' });
      bxPlay('baixiangwang_s3hit1', h.isPlayer ? 0.55 : 0.3, 100, 'bx_s3land');
    }
  } else if (sp.state === 2) {
    sp.tickT += dt; sp.loopT = (sp.loopT || 0) + dt; sp.landT = (sp.landT || 0) + dt;
    /* 旋枪落地后 4 秒内自动回收（也可再次点击提前收回） */
    if (sp.landT >= (sp.autoRet || 4)) { bxSpearRetrieve(h); return; }
    if (sp.loopT >= 0.6) { sp.loopT = 0; bxPlay('baixiangwang_s3loop', h.isPlayer ? 0.35 : 0.2, 200, 'bx_s3loop'); }
    while (sp.tickT >= sp.tickIv) {
      sp.tickT -= sp.tickIv;
      const R = sp.radius || du(120);
      foesOf(h).forEach(o => {
        if (!o || o.dead) return;
        if (D2(sp, o) > R + hitRadius(o) * 0.35) return;
        const dmg = hurt(h, o, sp.power * sp.ratioTick, { skill: true, fbAoe: true, dot: true });   // v358：旋枪多段 tick 属 DoT，不触发顿帧
        if (dmg > 0 && G.fx && Math.random() < 0.5) fxSpark(o.x, o.y - 16, '#fff2c8', 0.14);
      });
    }
  } else if (sp.state === 3) {
    const tx = h.x, ty = h.y - 10;
    const dx = tx - sp.x, dy = ty - sp.y, dd = Math.hypot(dx, dy) || 1;
    const step = Math.min(dd, (sp.retSpeed || du(1150)) * dt);
    const nx = sp.x + dx / dd * step, ny = sp.y + dy / dd * step;
    bxSpearHitList(h, sp, sp.x, sp.y, nx, ny, sp.hitBack, sp.power * sp.ratioPath);
    sp.x = nx; sp.y = ny;
    if (dd <= step + 12) {
      G.fx.push({ x: h.x, y: h.y - 10, r: 24, ring: true, t: 0.22, col: '#ffe0a3' });
      h.bxSpear = null;
    }
  }
}
/* 主机/单机每帧：远程防御层数、恐惧移动、拉拽、象鼻、嗜血连击、旋枪 */
function tickBaixiangState(dt) {
  if (!G) return;
  const sim = !(G.net && G.net.role === 'guest');
  G.heroes.forEach(h => {
    if (!bxIs(h)) return;
    if (h.alive && sim) {
      /* 远程防御：普攻范围（5 格 = h.range）内每有 1 名敌方英雄，少 1 层（常驻上限 2 层） */
      let cnt = 0;
      G.heroes.forEach(o => {
        if (o === h || !o.isHero || !o.alive || o.dead || o.team === h.team) return;
        if (D2(o, h) <= h.range) cnt++;
      });
      h.bxDef = Math.max(0, Math.min(2, 2 - cnt));
    }
    if (sim) {
      baixiangFearMove(h, dt);
      if (h.bxPull) tickBaixiangPull(h, dt);
      tickBaixiangSpear(h, dt, sim);
    }
  });
  tickBaixiangNoses(dt, sim);
  if (sim) tickBaixiangSlashes(dt);
  if (!sim) {
    /* 副机：自己的 bxSpear 只按快照坐标画；无需额外推进 */
  }
}
/* 白象王世界层绘制（在英雄之后、通用 fx 之前）：象鼻光束、旋枪、嗜血连击残影 */
function drawBaixiangWorld(X) {
  if (!G || !X) return;
  /* 象鼻光束 */
  const noses = G.bxNoses || [];
  noses.forEach(n => {
    const h = n.owner; if (!h) return;
    X.save();
    X.lineCap = 'round';
    const midx = (h.x + n.x) / 2, midy = (h.y - 10 + n.y) / 2 - 14;
    const grd = X.createLinearGradient(h.x, h.y - 10, n.x, n.y);
    grd.addColorStop(0, 'rgba(255,232,180,0.18)');
    grd.addColorStop(0.45, 'rgba(255,214,138,0.72)');
    grd.addColorStop(1, 'rgba(255,247,220,0.95)');
    X.strokeStyle = grd; X.lineWidth = 11; X.globalAlpha = 0.72;
    X.beginPath(); X.moveTo(h.x, h.y - 10); X.quadraticCurveTo(midx, midy, n.x, n.y); X.stroke();
    X.strokeStyle = '#fff6dc'; X.lineWidth = 3.2; X.globalAlpha = 0.9;
    X.beginPath(); X.moveTo(h.x, h.y - 10); X.quadraticCurveTo(midx, midy, n.x, n.y); X.stroke();
    const ang = Math.atan2(n.uy, n.ux);
    X.translate(n.x, n.y); X.rotate(ang);
    X.globalAlpha = 0.95; X.fillStyle = '#ffe6a8';
    X.beginPath(); X.ellipse(0, 0, 14, 8, 0, 0, 6.283); X.fill();
    X.strokeStyle = '#9b6b24'; X.lineWidth = 1.6; X.stroke();
    X.fillStyle = '#fff9e8';
    X.beginPath(); X.arc(5, -2, 3.2, 0, 6.283); X.arc(5, 2, 3.2, 0, 6.283); X.fill();
    X.restore();
  });
  /* 旋枪：英雄身上的 bxSpear 与副机快照恢复的 bxSpear 统一画 */
  G.heroes.forEach(h => {
    if (!h || !bxIs(h) || !h.bxSpear) return;
    const sp = h.bxSpear;
    const R = sp.radius || du(120);
    X.save();
    if (sp.state === 2) {
      X.globalAlpha = 0.15 + 0.05 * Math.sin(G.t * 8);
      X.fillStyle = '#f0d28a';
      X.beginPath(); X.arc(sp.x, sp.y, R, 0, 6.283); X.fill();
      X.globalAlpha = 0.55; X.strokeStyle = '#ffe0a3'; X.lineWidth = 2;
      X.setLineDash([7, 7]); X.lineDashOffset = -G.t * 36;
      X.beginPath(); X.arc(sp.x, sp.y, R, 0, 6.283); X.stroke();
      X.setLineDash([]);
    } else if (sp.state === 1 || sp.state === 3) {
      X.globalAlpha = 0.28; X.strokeStyle = '#ffe0a3'; X.lineWidth = 2.2;
      X.setLineDash([8, 6]); X.lineDashOffset = -G.t * 70;
      X.beginPath(); X.moveTo(h.x, h.y - 10); X.lineTo(sp.x, sp.y); X.stroke();
      X.setLineDash([]);
    }
    X.translate(sp.x, sp.y);
    X.rotate(sp.state === 2 ? G.t * 9 : (Math.atan2(sp.uy || 0, sp.ux || 1) + (sp.state === 3 ? Math.PI : 0)));
    X.globalAlpha = 0.95;
    const lg = X.createLinearGradient(-26, 0, 26, 0);
    lg.addColorStop(0, '#9b6b24'); lg.addColorStop(0.45, '#ffe9b0'); lg.addColorStop(1, '#fff9e8');
    X.strokeStyle = lg; X.lineWidth = 5.2; X.lineCap = 'round';
    X.beginPath(); X.moveTo(-24, 0); X.lineTo(22, 0); X.stroke();
    X.fillStyle = '#fff6dc';
    X.beginPath(); X.moveTo(32, 0); X.lineTo(15, -8); X.lineTo(19, 0); X.lineTo(15, 8); X.closePath(); X.fill();
    X.fillStyle = '#c89438'; X.beginPath(); X.arc(-19, 0, 4.2, 0, 6.283); X.fill();
    X.restore();
  });
  /* v317：嗜血连击残影——复刻原版 ep_Baixiangwang_Attack_00：
     两条 Line_06 蓝色尖锥线，按攻击方向左右各偏 7.5°（另有 prefab 固定旋转 0.04276 rad），第 2 条滞后 0.2s；
     每条寿命 0.2s：长度 0→50% 展开到满长，宽度 0→19.5% 展开到 92.9%→100%，前 56.9% 全不透明后淡出。 */
  const lineImg = (typeof BAIXIANG_FX_IMG !== 'undefined' && BAIXIANG_FX_IMG) ? BAIXIANG_FX_IMG.line : null;
  const sl = G.bxSlashes || [];
  if (lineImg && lineImg.complete && lineImg.naturalWidth > 2) {
    sl.forEach(q => {
      const p = ((q.age || 0) - (q.delay || 0)) / (q.life || 0.20);
      if (p < 0 || p >= 1) return;
      const sx = bxCurve([[0, 0], [0.5, 1], [1, 1]], p);
      const sy = bxCurve([[0, 0], [0.195, 0.929], [1, 1]], p);
      if (sx <= 0.001 || sy <= 0.001) return;
      const al = p < 0.569 ? 1 : (1 - p) / (1 - 0.569);
      const ang = Math.atan2(q.uy, q.ux) + (q.stage ? 0.130899694 : -0.130899694) + 0.04276;
      const qw = q.len * sx, qh = q.w * 0.6 * sy;
      X.save();
      X.translate(q.x0, q.y0);
      X.rotate(ang);
      X.globalCompositeOperation = 'lighter';
      X.globalAlpha = clamp(al, 0, 1);
      X.drawImage(lineImg, 0, -qh / 2, qw, qh);
      X.restore();
    });
  }
  /* v317：嗜血连击命中——复刻原版 ep_Hit_Baixiangwang_Audio_SpAttack 三层粒子 */
  const hits = G.bxHits || [];
  hits.forEach(hb => { drawBxHitFx(X, hb); });
}
/* v317：原版命中 prefab 三层：Glow_Dark（0.3s 白→红柔光）+ Glow_Glow（0.2s 白→橙→青星芒）+ Center_Boom（0.2s 2×4 八帧青色漫画爆炸） */
function drawBxHitFx(X, hb) {
  if (!X || !hb || typeof BAIXIANG_FX_IMG === 'undefined' || !BAIXIANG_FX_IMG) return;
  const age = Math.max(0, (hb.life || 0.30) - hb.t);
  const unit = du(BX_UNIT_RAW);
  /* ① Glow_Dark：startSize 7，alpha 前 25.2% 保持 1 后淡出至 0，颜色白→红 */
  const darkIm = BAIXIANG_FX_IMG.dark;
  if (darkIm && darkIm.complete && darkIm.naturalWidth > 2) {
    const p = age / 0.30;
    if (p < 1) {
      const al = p < 0.252 ? 1 : (1 - p) / (1 - 0.252);
      const spr = bxTintSprite('dark', bxGradColor([[0, [255, 255, 255]], [1, [255, 24, 16]]], p)) || darkIm;
      const sz = unit * 7;
      X.save();
      X.globalCompositeOperation = 'lighter';
      X.globalAlpha = clamp(al, 0, 1);
      X.translate(hb.x, hb.y); X.rotate(hb.rot3 || 0);
      X.drawImage(spr, -sz / 2, -sz / 2, sz, sz);
      X.restore();
    }
  }
  /* ② Glow_Glow：startSize 15，尺寸曲线 (0.01→0, 0.146→0.926, 1→1)，
     颜色 白(0)→橙(0.288)→青蓝(0.734 起)，alpha 前 29.4% 全亮后淡出 */
  const glowIm = BAIXIANG_FX_IMG.glow;
  if (glowIm && glowIm.complete && glowIm.naturalWidth > 2) {
    const p = age / 0.20;
    if (p < 1) {
      const grow = bxCurve([[0.01, 0], [0.146, 0.926], [1, 1]], p);
      const al = p < 0.294 ? 1 : (1 - p) / (1 - 0.294);
      const col = bxGradColor([[0, [255, 255, 255]], [0.288, [255, 26, 0]], [0.734, [0, 160, 255]], [1, [0, 160, 255]]], p);
      const spr = bxTintSprite('glow', col) || glowIm;
      const sz = unit * 15 * grow;
      if (sz > 0.5) {
        X.save();
        X.globalCompositeOperation = 'lighter';
        X.globalAlpha = clamp(al, 0, 1);
        X.translate(hb.x, hb.y); X.rotate(hb.rot2 || 0);
        X.drawImage(spr, -sz / 2, -sz / 2, sz, sz);
        X.restore();
      }
    }
  }
  /* ③ Center_Boom：startSize 8×5，尺寸曲线 (0→0.306, 0.277→0.706, 1→1)，
     alpha 0.597 前 1 → 0.717 落到 0.078 → 1 归零；UV 2 列×4 行八帧按寿命播完 */
  const boomIm = BAIXIANG_FX_IMG.boom;
  if (boomIm && boomIm.complete && boomIm.naturalWidth > 2) {
    const p = age / 0.20;
    if (p < 1) {
      const grow = bxCurve([[0, 0.306], [0.277, 0.706], [1, 1]], p);
      const al = p < 0.597 ? 1 : (p < 0.717 ? 1 - (1 - 0.078) * ((p - 0.597) / (0.717 - 0.597)) : 0.078 * (1 - p) / (1 - 0.717));
      const f = Math.min(7, Math.floor(p * 8));
      const fw = boomIm.naturalWidth / 2, fh = boomIm.naturalHeight / 4;
      const w = unit * 8 * grow, h = unit * 5 * grow;
      X.save();
      /* 原版 Center_Boom 是带透明通道的漫画爆炸序列帧：正常叠加显示青色线稿，避免被柔光加色冲成纯白 */
      X.globalCompositeOperation = 'source-over';
      X.globalAlpha = clamp(al, 0, 1);
      X.translate(hb.x, hb.y); X.rotate(hb.rot1 || 0);
      X.drawImage(boomIm, (f % 2) * fw, Math.floor(f / 2) * fh, fw, fh, -w / 2, -h / 2, w, h);
      X.restore();
    }
  }
}

