/* ============================================================
 * 夺桃像素版 · 功能模块：小白龙专属模块
 * 文件：js/hero-xiaobailong.js
 * 最后修改：v351（BUILD 351 / 1.9.161，2026-12-22）
 * 本版本改动：v351 参数表同步：补入无常琴；13件法宝文案按参数表复制并删多余块；红孩儿/嫦娥/流沙/小白龙/白象王数值与技能机制同步
 * 说明：小白龙龙斩/龙突/龙舞/终式/龙威与连招状态逻辑
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ============ 小白龙（原版 TbHero 23 / TbSkill 2272~2278、2282、2283、2352 / 天赋 348~355） ============ */
function xblTalent(h) { return (h && h.pasLv) | 0; }
function xblAtkPct(h) { const n = xblTalent(h); return n >= 5 ? 0.20 : n >= 3 ? 0.15 : n >= 2 ? 0.10 : 0; }
function xblHpPct(h) { return xblTalent(h) >= 5 ? 0.10 : 0; }
/* 防御来源：天赋5级防御+10% 与 龙舞/强舞（+20/+30防御）都是独立乘区（各来源相乘） */
function xblDefMul(e) {
  if (!xblIs(e)) return 1;
  let mul = 1;
  if (xblTalent(e) >= 5) mul *= 0.90;
  if ((e.xblDanceT || 0) > 0) mul *= 1 - Math.max(0, Math.min(0.95, (e.xblDanceDef || 0) / 100));
  return mul;
}
function xblComboStacks(h) { return (xblIs(h) && xblTalent(h) >= 2 && (h.xblComboT || 0) > 0) ? Math.max(0, Math.min(6, h.xblComboN | 0)) : 0; }
function xblWeiActive(h) { return xblIs(h) && (h.xblWeiT || 0) > 0 && (h.xblWeiLayers || 0) > 0; }
/* type: 0=龙斩(普攻键) 1=龙突(技能0) 2=龙舞(技能1) */
function xblFinaleReady(h, type) {
  if (!xblIs(h)) return false;
  if (xblWeiActive(h)) return true;
  return !!(h.xblReady && h.xblReady[type] && (h.xblUsed && (h.xblUsed[0] > 0 || h.xblUsed[1] > 0 || h.xblUsed[2] > 0)));
}
function xblResetCombo(h) { h.xblUsed = [0, 0, 0]; h.xblReady = [0, 0, 0]; }
/* 基础式命中/使用：叠连招增伤并记录本招已用；若另外两招中有一招已在 6 秒内用过，则把剩下那一招变为终式 */
function xblMarkBaseUsed(h, type) {
  const U = h.xblUsed || (h.xblUsed = [0, 0, 0]);
  const R = h.xblReady || (h.xblReady = [0, 0, 0]);
  R[type] = 0;
  for (let j = 0; j < 3; j++) {
    if (j === type || !(U[j] > 0)) continue;
    const k = 3 - type - j;
    if (k >= 0 && k < 3 && k !== type) R[k] = 1;
  }
  U[type] = 6.0;
}
function xblTrueDamage(h) {
  const ratio = xblTalent(h) >= 5 ? 0.08 : 0.06;
  const rad = du(217);                       // 6.5 格
  let hit = 0;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    if (Math.hypot(o.x - h.x, o.y - h.y) > rad + hitRadius(o)) return;
    const d = hurt(h, o, (o.maxHp || 0) * ratio, { noDef: true });
    if (d > 0) hit++;
  });
  if (G.fx) {
    G.fx.push({ x: h.x, y: h.y - 10, r: rad, ring: true, t: 0.32, col: '#8fe8ff' });
    if (hit) G.fx.push({ x: h.x, y: h.y - 56, txt: '终式真伤 ' + Math.round(ratio * 100) + '% 最大生命', t: 0.9, col: '#a8eeff' });
  }
  xblPlay(h, 'xiaobailong_s3b', h.isPlayer ? 0.5 : 0.25, 110, 'xbl_true');
}
/* 每次使用龙斩/龙突/龙舞（含终式）：叠连招层数；终式则消耗神威/清空连招窗口、判定不同终式真伤、触发终式回血 */
function xblBeginUse(h, type, strong) {
  if (xblTalent(h) >= 2) { h.xblComboN = Math.min(6, (h.xblComboN | 0) + 1); h.xblComboT = 2.0; }
  if (strong) {
    const kind = type + 1;
    if (xblWeiActive(h)) {
      h.xblWeiLayers = Math.max(0, (h.xblWeiLayers | 0) - 1);
      if (!h.xblWeiLayers) { h.xblWeiT = 0; xblResetCombo(h); }
    } else xblResetCombo(h);
    if ((h.xblLastFinale | 0) && (h.xblLastFinale | 0) !== kind) xblTrueDamage(h);
    h.xblLastFinale = kind;
    if (xblTalent(h) >= 1) {
      const pct = xblTalent(h) >= 5 ? 0.10 : xblTalent(h) >= 3 ? 0.08 : 0.06;
      const heal = h.maxHp * pct;
      if (h.hp > 0 && h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + heal);
        if (G.fx) G.fx.push({ x: h.x, y: h.y - 46, txt: '+' + Math.round(heal), t: 0.8, col: '#8df0a8' });
      }
    }
  } else xblMarkBaseUsed(h, type);
}
/* 普攻键·龙斩（TbSkill 2272）/ 终式·强斩（2273 + 子弹 2085） */
function xblCastSlash(h, ux, uy, visOnly) {
  if (!xblIs(h) || !h.alive) return;
  const L0 = Math.hypot(ux, uy) || 1; ux /= L0; uy /= L0;
  const localSim = !visOnly && !(G && G.net && G.net.role === 'guest');
  const strong = xblFinaleReady(h, 0);
  const power = basicPower(h);
  h.face = ux >= 0 ? 1 : -1;
  if (localSim) {
    h.xblAtkCd = 6 * (h.cdMul || 1);
    xblBeginUse(h, 0, strong);
    if (!G.visCast) netVcast(h, 5, h.x + ux * du(267), h.y + uy * du(267), 'sk');
    /* v392 共鸣·白牙象戟：龙斩是小白龙的普攻槽，同样消耗凝势追加一次直线连击 */
    if (!G.visCast && typeof fabaoBaiyaTryBasic === 'function') fabaoBaiyaTryBasic(h, null, ux, uy);
  }
  SFX.atk(h);
  if (h.isPlayer) xblVoice(h, 1);
  h.atkAnim = ATK_ANIM;
  if (!h.actKey || h.actKey !== 'atk') startAct(h, 'atk');
  /* 矩形：宽 4 格、长 8 格、前偏 1.5 格（原版 TargetType7，X=8 / Y=4 / SkewX=1.5） */
  const off = du(50), len = du(267), halfW = du(67);
  const x0 = h.x + ux * off, y0 = h.y + uy * off;
  let anyHit = false;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    const dx = o.x - x0, dy = o.y - y0, rr = hitRadius(o);
    const proj = dx * ux + dy * uy;
    if (proj < -rr || proj - rr > len) return;
    if (Math.abs(dx * uy - dy * ux) > halfW + rr) return;
    const ratio = strong ? 2.70 : 1.80;
    const mult = (!strong && !o.isHero) ? 0.8 : 1;
    const d = hurt(h, o, power * ratio * mult, { fbAoe: true });
    if (d > 0) { anyHit = true; G.fx.push({ x: o.x, y: o.y - 22, r: 18, ring: true, t: 0.16, col: strong ? '#d6fbff' : '#8fdcff' }); }
  });
  if (strong) {
    /* 强斩斗气波：TbBullet 2085 / Track 66，沿面朝向直线飞行 18 格（600 距离），穿透，160%，小怪/精英 ×0.6 */
    G.xblWaves = G.xblWaves || [];
    G.xblWaves.push({ owner: h, x: h.x + ux * du(24), y: h.y - 8 + uy * du(16), ux: ux, uy: uy, speed: du(1500),
      maxD: du(600), trav: 0, hit: [], dmg: power * 1.60, rot: 0 });
    if (G.fx) G.fx.push({ x: h.x + ux * 28, y: h.y - 8, r: 30, boom: true, t: 0.2, col: '#bff2ff' });
    if (h.isPlayer) xblVoice(h, 1);
  }
  G.xblSlashes = G.xblSlashes || [];
  G.xblSlashes.push({ owner: h, x0: h.x, y0: h.y - 8, ux: ux, uy: uy, off: off, length: len, halfW: halfW,
    t: 0.28, max: 0.28, strong: strong });
  if (anyHit) xblPlay(h, 'xiaobailong_slash_hit', h.isPlayer ? 0.55 : 0.3, 90, 'xbl_sh');
}
/* 龙突（2274/2282/2301/2304）/ 终式·强突（2275/2283/2303） */
function xblCastDash(h, ax, ay, s, power, visOnly) {
  if (!xblIs(h) || !h.alive) return;
  const localSim = !visOnly && !(G && G.net && G.net.role === 'guest');
  const strong = xblFinaleReady(h, 1);
  if (localSim) xblBeginUse(h, 1, strong);
  const dx0 = ax - h.x, dy0 = ay - h.y, d0 = Math.hypot(dx0, dy0);
  const maxD = strong ? (s.strongRange || du(227)) : (s.range || du(167));
  const ux = d0 > 0.5 ? dx0 / d0 : (h.face >= 0 ? 1 : -1), uy = d0 > 0.5 ? dy0 / d0 : 0;
  const dist = Math.min(d0 > 0.5 ? d0 : maxD, maxD);
  h.face = ux >= 0 ? 1 : -1;
  h.xblPulse = { t: 0.4, total: 0.4, next: 0, hit: [], strong: !!strong, power: power, s: s };
  startDash(h, ux, uy, dist, { speed: Math.max(60, dist / 0.4), dmg: 0, col: s.color || '#7fd4ff', radius: du(100) });
  if (G.fx) {
    G.fx.push({ x: h.x, y: h.y - 8, r: 26, boom: true, t: 0.18, col: s.color || '#7fd4ff' });
    G.fx.push({ x: h.x, y: h.y - 50, txt: strong ? '龙突·终式' : '龙突', t: 0.75, col: '#a8ecff' });
  }
}
function xblDashPulse(h, q) {
  if (!h || !h.alive) return;
  const rad = du(100);                       // 半径 3 格
  const strong = !!q.strong;
  let hits = 0;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    if (q.hit.indexOf(o) >= 0) return;
    if (Math.hypot(o.x - h.x, o.y - h.y) > rad + hitRadius(o)) return;
    q.hit.push(o);
    const ratio = strong ? 1.60 : 1.30;
    const mult = (!strong && !o.isHero) ? 0.8 : 1;
    const d = hurt(h, o, q.power * ratio * mult, { skill: true, fbAoe: true });
    if (d > 0) {
      hits++;
      G.fx.push({ x: o.x, y: o.y - 22, r: 18, ring: true, t: 0.15, col: '#8fe4ff' });
      /* 强突命中英雄：定身 1 秒；目标获得 2 秒定身免疫（原版 Buff 40097） */
      if (strong && o.isHero && !(o.xblRootImmT > 0) && o.buffs && !controlImmune(o)) {
        o.buffs.rootT = Math.max(o.buffs.rootT || 0, 1.0);
        o.buffs.rootSrc = skillBuffSrc(h, 0);
        if (typeof setBuffSrc === 'function') setBuffSrc(o, 'root', skillBuffSrc(h, 0));
        o.xblRootImmT = 2.0;
        G.fx.push({ x: o.x, y: o.y - 54, txt: '定身 1.0s', t: 0.85, col: '#bff2ff' });
      }
    }
  });
  if (hits) xblPlay(h, 'xiaobailong_s1hit', h.isPlayer ? 0.55 : 0.28, 90, 'xbl_s1h');
}
/* 龙舞（2276/2299/2279/2135/2151）/ 终式·强舞（2277/2300/2171） */
function xblCastDance(h, s, power, visOnly) {
  if (!xblIs(h) || !h.alive) return;
  const localSim = !visOnly && !(G && G.net && G.net.role === 'guest');
  const strong = xblFinaleReady(h, 2);
  if (localSim) xblBeginUse(h, 2, strong);
  h.xblDanceT = 0.8; h.xblDanceTotal = 0.8; h.xblDanceNext = 0;
  h.xblDanceStrong = strong ? 1 : 0;
  h.xblDanceDef = strong ? 30 : 20;
  h.xblDancePower = power; h.xblDanceS = s;
  if (G.fx) {
    G.fx.push({ x: h.x, y: h.y - 6, r: 34, ring: true, t: 0.22, col: '#9deaff' });
    G.fx.push({ x: h.x, y: h.y - 50, txt: strong ? '龙舞·终式' : '龙舞', t: 0.75, col: '#a8ecff' });
  }
}
function xblDancePulse(h) {
  if (!h || !h.alive) return;
  const rad = du(150);                       // 4.5 格
  const s = h.xblDanceS || {};
  const strong = !!h.xblDanceStrong;
  const ratio = strong ? 0.70 : 0.55;
  let hits = 0;
  foesOf(h).forEach(o => {
    if (!o || o.dead) return;
    if (Math.hypot(o.x - h.x, o.y - h.y) > rad + hitRadius(o)) return;
    const mult = o.isHero ? 1 : 0.8;
    const d = hurt(h, o, (h.xblDancePower || 0) * ratio * mult, { skill: true, fbAoe: true });
    if (d > 0) hits++;
  });
  if (G.fx) G.fx.push({ x: h.x, y: h.y - 6, r: rad, ring: true, t: 0.24, col: strong ? '#c6f7ff' : '#8fe0ff' });
  if (hits) xblPlay(h, 'xiaobailong_s2hit', h.isPlayer ? 0.5 : 0.26, 120, 'xbl_s2h');
}
/* 龙威（2278 / Buff2298）：10 秒内 3 次（天赋4级 4 次）任意招式直接变为终式，每次消耗 1 层 */
function xblCastWei(h, s, visOnly) {
  if (!xblIs(h) || !h.alive) return;
  const localSim = !visOnly && !(G && G.net && G.net.role === 'guest');
  if (localSim) {
    const layers = xblTalent(h) >= 4 ? (s.layersTalent || 4) : (s.layers || 3);
    h.xblWeiT = s.dur || 10;
    h.xblWeiLayers = layers;
    xblResetCombo(h);
    if (G.fx) G.fx.push({ x: h.x, y: h.y - 54, txt: '龙威 · 神威×' + layers, t: 0.95, col: '#b8f2ff' });
  }
  if (G.fx) G.fx.push({ x: h.x, y: h.y - 8, r: 42, boom: true, t: 0.28, col: '#9de6ff' });
}
function tickXblState(dt) {
  if (!G) return;
  const hs = G.heroes || [];
  for (let hi = 0; hi < hs.length; hi++) {
    const h = hs[hi];
    if (!h || !xblIs(h)) continue;
    if (h.xblAtkCd > 0) h.xblAtkCd = Math.max(0, h.xblAtkCd - dt);
    if (h.xblWeiT > 0) {
      h.xblWeiT = Math.max(0, h.xblWeiT - dt);
      if (h.xblWeiT <= 0) { h.xblWeiLayers = 0; xblResetCombo(h); }
    }
    if (h.xblUsed) for (let k = 0; k < 3; k++) if (h.xblUsed[k] > 0) h.xblUsed[k] = Math.max(0, h.xblUsed[k] - dt);
    if (h.xblComboT > 0) { h.xblComboT = Math.max(0, h.xblComboT - dt); if (h.xblComboT <= 0) h.xblComboN = 0; }
    if (h.xblRootImmT > 0) h.xblRootImmT = Math.max(0, h.xblRootImmT - dt);
    if (h.alive) {
      /* 天赋·脱战回血：脱战每秒回复 6%/7%/9% 最大生命（脚本实值 6%，文案 7%，按脚本记录差异） */
      if (xblTalent(h) >= 1 && (h.combatT || 0) <= 0) {
        h.xblOutT = (h.xblOutT || 0) + dt;
        if (h.xblOutT >= 1) {
          h.xblOutT -= 1;
          const pct = xblTalent(h) >= 5 ? 0.09 : xblTalent(h) >= 3 ? 0.07 : 0.06;
          if (h.hp > 0 && h.hp < h.maxHp) {
            const heal = h.maxHp * pct;
            h.hp = Math.min(h.maxHp, h.hp + heal);
            if (G.fx) G.fx.push({ x: h.x, y: h.y - 46, txt: '+' + Math.round(heal), t: 0.7, col: '#8df0a8' });
          }
        }
      } else h.xblOutT = 0;
      /* 龙突路径脉冲：0.4 秒内 4 跳（0 / 0.1 / 0.2 / 0.3 秒） */
      if (h.xblPulse) {
        const q = h.xblPulse;
        q.t = Math.max(0, q.t - dt);
        const el = q.total - q.t;
        let guard = 0;
        while (q.next < 4 && el >= q.next * 0.1 - 0.001 && guard++ < 4) { xblDashPulse(h, q); q.next++; }
        if (q.t <= 0) h.xblPulse = null;
      }
      /* 龙舞/强舞：0.8 秒内 4 跳（0 / 0.2 / 0.4 / 0.6 秒） */
      if (h.xblDanceT > 0) {
        h.xblDanceT = Math.max(0, h.xblDanceT - dt);
        const total = h.xblDanceTotal || 0.8, el = total - h.xblDanceT;
        let guard = 0;
        while ((h.xblDanceNext || 0) < 4 && el >= (h.xblDanceNext || 0) * 0.2 - 0.001 && guard++ < 4) {
          xblDancePulse(h); h.xblDanceNext = (h.xblDanceNext || 0) + 1;
        }
      }
      if (h.moved && (h.xblMoveVoiceT || 0) <= 0 && Math.random() < dt * 0.05) {
        h.xblMoveVoiceT = 10 + Math.random() * 10;
        const pre = xblSkin3(h) ? 'xiaobailong_skin3_vmove' : 'xiaobailong_vmove';
        xblPlay(h, pre + (1 + Math.floor(Math.random() * 5)), h.isPlayer ? 0.28 : 0.14, 500, 'xbl_mv');
      }
      if (h.xblMoveVoiceT > 0) h.xblMoveVoiceT -= dt;
    } else {
      h.xblPulse = null; h.xblDanceT = 0; h.xblDanceNext = 0; h.xblDanceDef = 0;
    }
  }
  const cr = G.creeps || [];
  for (let i = 0; i < cr.length; i++) if (cr[i] && cr[i].xblRootImmT > 0) cr[i].xblRootImmT = Math.max(0, cr[i].xblRootImmT - dt);
  /* 强斩斗气波（穿透，同一目标只吃一次） */
  const W = G.xblWaves || [];
  for (let i = W.length - 1; i >= 0; i--) {
    const w = W[i];
    w.t = (w.t === undefined) ? 1.2 : w.t - dt;
    w.rot = (w.rot || 0) + dt * 14;
    const left = Math.max(0, w.maxD - w.trav);
    const step = Math.min(w.speed * dt, left);
    const x0 = w.x, y0 = w.y;
    const nx = w.x + w.ux * step, ny = w.y + w.uy * step;
    const h = w.owner;
    if (h && h.alive) {
      foesOf(h).forEach(o => {
        if (!o || o.dead) return;
        if (w.hit.indexOf(o) >= 0) return;
        if (!segHits(x0, y0, nx, ny, o, du(45))) return;
        w.hit.push(o);
        const mult = o.isHero ? 1 : 0.6;
        const d = hurt(h, o, w.dmg * mult, { fbAoe: true });
        if (d > 0) G.fx.push({ x: o.x, y: o.y - 22, r: 20, ring: true, t: 0.16, col: '#bff2ff' });
      });
    }
    w.x = nx; w.y = ny; w.trav += step;
    if (w.trav >= w.maxD - 0.01 || w.t <= 0) W.splice(i, 1);
  }
  const S = G.xblSlashes || [];
  for (let i = S.length - 1; i >= 0; i--) { S[i].t -= dt; if (S[i].t <= 0) S.splice(i, 1); }
}
function drawXblWorld(X) {
  if (!G) return;
  const S = G.xblSlashes || [];
  for (let i = 0; i < S.length; i++) {
    const q = S[i];
    const k = clamp(1 - q.t / q.max, 0, 1);
    const a = Math.max(0, 1 - k);
    if (a <= 0) continue;
    X.save();
    X.translate(q.x0, q.y0);
    X.rotate(Math.atan2(q.uy, q.ux));
    const len = q.off + q.length;
    const w = q.halfW * (q.strong ? 1.05 : 0.9) * Math.max(0.25, Math.sin(Math.min(1, k * 1.15 + 0.15) * Math.PI));
    X.globalCompositeOperation = 'lighter';
    const grd = X.createLinearGradient(q.off, 0, len, 0);
    grd.addColorStop(0, 'rgba(120,220,255,0)');
    grd.addColorStop(0.32, q.strong ? 'rgba(180,246,255,' + (0.78 * a) + ')' : 'rgba(125,215,255,' + (0.58 * a) + ')');
    grd.addColorStop(1, 'rgba(230,252,255,' + (0.22 * a) + ')');
    X.fillStyle = grd;
    X.beginPath();
    X.moveTo(q.off, -w);
    X.quadraticCurveTo(len * 0.7, -w * 0.62, len, 0);
    X.quadraticCurveTo(len * 0.7, w * 0.62, q.off, w);
    X.closePath(); X.fill();
    X.strokeStyle = 'rgba(230,252,255,' + (0.85 * a) + ')';
    X.lineWidth = q.strong ? 3.4 : 2.2;
    X.beginPath(); X.moveTo(q.off, -w); X.quadraticCurveTo(len * 0.7, -w * 0.56, len, 0); X.stroke();
    X.restore();
  }
  const W = G.xblWaves || [];
  for (let i = 0; i < W.length; i++) {
    const w = W[i];
    X.save();
    X.translate(w.x, w.y);
    X.rotate(Math.atan2(w.uy, w.ux));
    X.globalCompositeOperation = 'lighter';
    const r = du(45);
    const grd = X.createLinearGradient(-r * 1.2, 0, r * 0.8, 0);
    grd.addColorStop(0, 'rgba(110,205,255,.05)'); grd.addColorStop(0.55, 'rgba(150,235,255,.72)'); grd.addColorStop(1, 'rgba(235,253,255,.92)');
    X.fillStyle = grd;
    X.beginPath(); X.arc(0, 0, r, -1.22, 1.22);
    X.arc(-r * 0.42, 0, r * 0.86, 1.13, -1.13, true); X.closePath(); X.fill();
    X.strokeStyle = 'rgba(235,253,255,.9)'; X.lineWidth = 2.2;
    X.beginPath(); X.arc(0, 0, r * 1.04, -1.02, 1.02); X.stroke();
    X.restore();
  }
}
