/* ============================================================
 * 夺桃像素版 · 功能模块：主循环
 * 文件：js/battle-loop.js
 * 最后修改：v386（BUILD 386 / 1.9.386，2026-12-26）
 * 本版本改动：v386 每步平滑英雄纯视觉朝向 faceY（约 0.1~0.15s 到位，木桩固定 0）；v384 AI 方向表现与三连斩保留
 * 说明：技能表现层逐帧推进、战斗 tick 主循环
 * 加载约定：各模块为普通 script 标签，共享全局作用域，必须按 index.html 引用顺序执行；
 *           勿在文件间重复声明同名 const/let/class，勿无故调整引用顺序。
 * ============================================================ */
/* ---------- 主循环 ---------- */
/* 技能表现层：主机每帧推进；副机只回放主机的出手，也从这里推进。
   伤害结算统一走 hurt()，副机的 hurt 直接返回 0，所以同一套代码在从机上是「只演不打」 */
function tickSkillVfx(dt) {
  /* v301：红孩儿技能后续音效（如技能1的 Skill01_hit 延迟 0.1 秒）统一走对局时间队列 */
  if (G.hhAuQ && G.hhAuQ.length) {
    for (let qi = G.hhAuQ.length - 1; qi >= 0; qi--) {
      const q = G.hhAuQ[qi];
      q.delay -= dt;
      if (q.delay > 0) continue;
      G.hhAuQ.splice(qi, 1);
      hhPlayAt(q.name, q.x, q.y, q.isPlayer, q.vol, q.gap, q.key, false);
    }
  }
  // 持续区域
  G.zones.forEach(z => {
    z.life -= dt; z.tick -= dt;
    if (z.liusha) {
      /* 流沙河·TbSkill 2256：半径 200→317 线性扩张；每 0.5 秒 32% 伤害 + 25% 骨鱼，v394 命中减速 10%（原 20% 减半；平铺不叠层，0.6 秒） */
      z.r = Math.min(z.r1, z.r0 + (z.r1 - z.r0) * clamp(1 - z.life / z.maxLife, 0, 1));
      if (z.tick <= 0) {
        const iv = z.iv || 0.5;
        z.tick = iv;
        foesOf(z.owner).forEach(o => {
          if (!o || o.dead || (o.isHero && !o.alive) || o.hp <= 0) return;
          if (D2(o, z) < z.r + hitRadius(o)) {
            hurt(z.owner, o, z.tickDmg, { skill: true, boneFishChance: 0.25, fbAoe: true, dot: true });   // v358：DoT 每跳不触发顿帧
            if (o.buffs && !controlImmune(o)) {
              o.buffs.liushaSlowT = 0.6;
              o.buffs.liushaSlowSrc = z.buffSrc || { hero: 'liushadawang', idx: 2 };
            }
          }
        });
      }
      return;
    }
    if (z.tick <= 0) {
      const iv = z.iv || 0.5;
      z.tick = iv;
      foesOf(z.owner).forEach(o => {
        /* 伤害区域统一按碰撞体判定：目标碰撞体碰到圈就算中（圈画多大就打到多大） */
        if (D2(o, z) < z.r + hitRadius(o)) {
          hurt(z.owner, o, z.dps * iv, { skill: true, fbAoe: true, dot: true });      // 多段伤害：每段都要跳数字
          if (z.slow && o.buffs && !controlImmune(o)) {
            o.buffs.slow = Math.max(o.buffs.slow || 0, z.slow); o.buffs.slowT = 1.5;
            if (z.buffSrc) o.buffs.slowSrc = z.buffSrc;
          }
          if (z.stun && o.buffs && !controlImmune(o)) {           // 发球：炸到的人眩晕 0.9 秒（v394 原 1.5 秒 -40%；霸体/控制免疫不生效）
            const st2 = z.stun;
            o.buffs.stun = Math.max(o.buffs.stun || 0, st2);
            o.buffs.stunT = Math.max(o.buffs.stunT || 0, st2);
            if (z.buffSrc) o.buffs.stunSrc = z.buffSrc;
            if (o.isHero) o.castT = 0, o.castIdx = -1;
            G.fx.push({ x: o.x, y: o.y - 30, r: 16, ring: true, t: 0.3, col: '#ffe08a' });
          }
        }
      });
    }
  });
  tickLiushaState(dt);
  tickBaixiangState(dt);
  tickXblState(dt);
  compact(G.zones, z => z.life > 0);

  // v299：原版素材爆炸的时间线（炸弹爆炸、扩散环、火舌）本地推进，主机/从机各自播放
  if (G.hhBooms && G.hhBooms.length) { G.hhBooms.forEach(b => b.t -= dt); compact(G.hhBooms, b => b.t > 0); }

  // 抛蛇 / 炸弹 / 刀阵的延时落地结算
  if (G.casts && G.casts.length) {
    G.casts.forEach(c => {
      c.t -= dt;
      if (c.t > 0 || c.done) return;
      const o = c.owner, dd = c.data;
      c.done = true;
      if (c.kind === 'bomb') {
        /* v299 对齐原版：施放后固定 0.5 秒爆炸（飞行+原地燃烧共用这 0.5 秒），爆炸层全部用原版贴图表现 */
        if (!G.hhBooms) G.hhBooms = [];
        G.hhBooms.push({ x: c.ex, y: c.ey - 12, r: dd.r, t: 0.52, dur: 0.52, seed: (c.seed || 0) * 97 % 1000 });
        /* v301：先播真火灵弹爆炸原音，再结算范围伤害；避免命中音效先占全局45ms闸门把爆炸声吞掉 */
        if (o && hhRedHero(o)) hhPlayAt('honghaier_s3b', c.ex, c.ey, !!o.isPlayer, 0.56, 160, 'hh_s3b', false);
        if (o) aoeAt(o, c.ex, c.ey, dd.r, dd.dmg, dd.s || {}, dd.src || null);
        if (o && o.isPlayer) sweep(380, 120, 0.13, 'sawtooth', 0.03);
      } else if (c.kind === 'snake') {
        G.zones.push({ x: c.ex, y: c.ey, r: dd.r, dps: dd.dps, owner: o, life: dd.life,
          color: dd.color, tick: 0, iv: dd.iv, slow: dd.slow, buffSrc: dd.buffSrc || null });
        G.fx.push({ x: c.ex, y: c.ey, r: dd.r * 0.95, boom: 1, t: 0.28, col: dd.color });
        G.fx.push({ x: c.ex, y: c.ey, r: dd.r, ring: true, t: 0.34, col: dd.color });
      } else if (c.kind === 'ring') {
        /* 羊力大仙·发球：圆环落到点上，停 wait 秒再炸一次（区域只跳一段伤害） */
        const wv2 = dd.wait || 1;
        G.zones.push({ x: c.ex, y: c.ey, r: dd.r, dps: dd.dmg, owner: o, life: wv2,
          color: dd.color, tick: wv2, iv: wv2, stun: dd.stun || 0, pad: 1 });
        G.fx.push({ x: c.ex, y: c.ey, r: dd.r * 0.5, boom: 1, t: 0.22, col: dd.color });
        G.fx.push({ x: c.ex, y: c.ey, r: dd.r, ring: true, t: 0.3, col: dd.color });
      } else if (c.kind === 'blade') {
        if (!G.blades) G.blades = [];
        const swd = [];
        for (let q = 0; q < 6; q++) {
          const an2 = Math.random() * 6.2832, rr2 = Math.sqrt(Math.random()) * dd.r * 0.64;
          swd.push({ ox: Math.cos(an2) * rr2, oy: Math.sin(an2) * rr2, ang: Math.random() * 6.2832, len: dd.r * 1.05 });
        }
        G.blades.push({ x: c.ex, y: c.ey, r: dd.r, t: 0.48, total: 0.48, col: dd.color, rot: 0, swords: swd });
        if (o) aoeAt(o, c.ex, c.ey, dd.r, dd.dmg, dd.s || {});   // 主人已死也照常结算
        if (o && o.isPlayer) sweep(380, 120, 0.13, 'sawtooth', 0.03);
      }
    });
    compact(G.casts, c => !c.done);
  }
  if (G.blades && G.blades.length) {
    G.blades.forEach(b => { b.t -= dt; b.rot += dt * 9; });
    compact(G.blades, b => b.t > 0);
  }
  /* 小青大招起手的头顶剑：0.5 秒到点消失（主人死了也照常走完） */
  if (G.qHead && G.qHead.length) {
    G.qHead.forEach(q => { q.t -= dt; });
    compact(G.qHead, q => q.t > 0);
  }

  /* 羊力大仙·火球：沿方向匀速滚过去，贴身的单位每 iv 秒吃一次伤害，走完 flyT 就爆炸 */
  if (G.balls && G.balls.length) {
    G.balls.forEach(b => {
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      /* 火焰尾迹：每 0.06 秒在地上留一团还在烧的火（纯表现，不结算伤害） */
      if (!b.tr) b.tr = [];
      b.trT = (b.trT || 0) - dt;
      if (b.trT <= 0) {
        b.trT = 0.05;
        if (b.tr.length < 16) b.tr.push({ x: b.x + rnd(-b.r * 0.55, b.r * 0.55),
          y: b.y + b.r * rnd(0.42, 0.92), r: b.r * rnd(0.4, 0.72), t: 0.5, t0: 0.5 });
      }
      for (let i = b.tr.length - 1; i >= 0; i--) { b.tr[i].t -= dt; if (b.tr[i].t <= 0) b.tr.splice(i, 1); }
      /* 火星：顺着尾巴往后飘、往上窜 */
      b.spT = (b.spT || 0) - dt;
      if (b.spT <= 0) {
        b.spT = 0.03;
        firePart(b.x - b.vx * 0.05 + rnd(-b.r * 0.55, b.r * 0.55), b.y + rnd(-b.r * 0.5, b.r * 0.5),
          -b.vx * rnd(0.05, 0.18) + rnd(-24, 24), -b.vy * 0.06 - rnd(26, 78), 'ember');
      }
      /* 碰到就立刻吃一下，之后每 iv 秒再吃一下；离开火焰范围后重新算「接触」 */
      const tm = b.tm || (b.tm = new Map());
      foesOf(b.owner).forEach(o => {
        if (D2(o, b) < b.r + hitRadius(o)) {
          if (!tm.has(o)) { hurt(b.owner, o, b.dmg, { skill: true, fbAoe: true, dot: true }); tm.set(o, b.iv); }
          else {
            const left = tm.get(o) - dt;
            if (left <= 0) { hurt(b.owner, o, b.dmg, { skill: true, fbAoe: true, dot: true }); tm.set(o, b.iv); }
            else tm.set(o, left);
          }
        } else if (tm.has(o)) tm.delete(o);
      });
      if (b.life <= 0) {
        b.dead = true;
        const br2 = b.boomR || du(75);          // 爆炸范围：直径 150（半径 75）
        foesOf(b.owner).forEach(o => {
          if (D2(o, b) < br2 + hitRadius(o)) hurt(b.owner, o, b.dmg, { skill: true, fbAoe: true });
        });
        G.fx.push({ x: b.x, y: b.y, r: br2, boom: 1, t: 0.34, col: b.col });
        G.fx.push({ x: b.x, y: b.y, r: br2, ring: true, t: 0.42, col: b.col });
        /* v225：火球爆炸后不再冒余烬/烟团/地上残火（用户要求去掉爆炸后的燃烧特效），只留上面这一下爆炸闪光 */
      }
    });
    compact(G.balls, b => !b.dead);
  }
  /* 火球的火星 / 烟 / 残火：球炸完了也继续烧完 */
  if (G.fireP && G.fireP.length) {
    G.fireP.forEach(p => {
      p.t -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'ember') { p.vy -= 60 * dt; p.vx *= (1 - 1.7 * dt); }
      else if (p.kind === 'smoke') { p.vy -= 26 * dt; p.vx *= (1 - 0.9 * dt); p.r += 22 * dt; }
    });
    compact(G.fireP, p => p.t > 0);
  }

  // 喷火：按间隔连喷 8 口，每口单独结算、喷完即散
  if (G.breaths && G.breaths.length) {
    G.breaths.forEach(b => {
      if (b.left <= 0) return;
      const o = b.owner;
      if (!o || G.over || (o.alive && (o.buffs.stunT > 0 || o.buffs.immT > 0))) { b.left = 0; return; }
      b.t -= dt;
      if (b.t <= 0) breathOnce(b);
    });
    compact(G.breaths, b => b.left > 0);
  }

  // 金角幻影：每 0.6 秒分出一道虚影扑向最近的敌人
  if (G.shades && G.shades.length) {
    G.shades.forEach(sh => {
      if (sh.left <= 0) return;
      const o = sh.owner;
      if (!o || G.over) { sh.left = 0; return; }
      sh.t -= dt;
      if (sh.t <= 0) shadeOnce(sh);
    });
    compact(G.shades, sh => sh.left > 0);
  }

  // 定时波（嫦娥大招的十道月光 / 天眼的暴露）
  if (G.waves && G.waves.length) {
    G.waves.forEach(w => {
      w.t -= dt;
      if (w.t <= 0 && !w.done) {
        w.done = true;
        if (w.ratio > 0 && w.owner) {
          const near = foesOf(w.owner).filter(o => D2(o, w.owner) < w.r + hitRadius(o));
          const heroes = near.filter(o => o.isHero);
          const pool = heroes.length ? heroes : near;
          if (pool.length) {
            const tg = pool[Math.floor(Math.random() * pool.length)];
            hurt(w.owner, tg, w.owner.atk * heroAttackMul(w.owner) * w.ratio, { skill: true, fbAoe: true });
            G.fx.push({ x: tg.x, y: tg.y - 30, r: 26, ring: true, t: 0.25, col: w.color });
          }
        }
      }
    });
    compact(G.waves, w => !w.done);
  }

}
/* 英雄互推（贴太近时把彼此往外挤）速度：px/秒。以 60Hz 为基准换算：旧值 0.7px/步 × 60 = 42px/s，60fps 下手感完全一致 */
const HERO_SEP_SPEED = 42;
function update(dt) {
  // 命中顿帧已按要求全局取消（原：G.hs 触发 0.02~0.06s 的时间缩放）
  G.t += dt;
  const me = G.heroes[0];
  /* 每帧统一清掉「本帧在移动」标记：远端真人这一帧没收到新输入时，不能残留上一帧的 true（巨灵滚滚要靠它判在不在走） */
  G.heroes.forEach(function (h) { h.moved = false; });

  G.ringR = G.testMode ? 0 : (G.t > CFG.ringStart ? Math.max(560, 1800 - (G.t - CFG.ringStart) / 180 * 1250) : 0);

  // 玩家输入
  if (me.alive) {
    let dx = 0, dy = 0;
    if (keys['a'] || keys['arrowleft']) dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;
    if (keys['w'] || keys['arrowup']) dy -= 1;
    if (keys['s'] || keys['arrowdown']) dy += 1;
    if (stick.on) { dx += stick.vx; dy += stick.vy; }
    /* 静止 20 秒交给人机托管；只要还在按方向/普攻，或正在出手、施法、冲刺，就算在操作 */
    const nw0 = Date.now();
    const actIn = (Math.abs(dx) + Math.abs(dy)) > 0.15 || atkHold;
    const actFx = !me.afk && (me.atkAnim > 0 || me.castT > 0 || me.dash || me.hunt);
    if (actIn || actFx) {
      me.actAt = nw0;
      if (me.afk) {
        me.afk = 0;
        G.fx.push({ x: me.x, y: me.y - 56, txt: '已恢复操作', t: 1.2, col: '#bfe8c0' });
      }
    } else if (!me.afk && !G.testMode && nw0 - (me.actAt || 0) > 20000) {
      me.afk = 1;
      G.fx.push({ x: me.x, y: me.y - 56, txt: '静止20秒 · 交给人机托管（动一下就回来）', t: 2.0, col: '#ffd9a0' });
    }
    me.moved = false;
    if (!me.afk) {
      moveHero(me, dx, dy, dt);
      unstickHero(me, dt, (Math.abs(dx) + Math.abs(dy)) > 0.15);   /* 自己按住方向却动不了 0.7 秒就解软锁 */
    }
  }

  // 英雄
  G.heroes.forEach(h => {
    if (!h.alive) {
      // 通用死亡倒地动画计时：0~0.42s 后仰倒地，落地扬尘，1.35s 后躺尸渐隐
      h.dieT = (h.dieT || 0) + dt;
      if (!h._dieDust && h.dieT >= DEATH_FALL_T) {
        h._dieDust = 1;
        G.fx.push({ x: h.deathX, y: h.deathY + 5, dust: true, r: 28, t: 0.42, col: '#e8dfcf' });
        G.fx.push({ x: h.deathX, y: h.deathY + 4, ring: true, r: 22, t: 0.28, col: 'rgba(232,223,207,.55)' });
      }
      // 死亡期间冷却照常走
      if (h.combatT > 0) h.combatT = Math.max(0, h.combatT - dt);   // 战斗状态倒地也照常脱战倒计时（复活清状态清不掉它）
      for (var ci = 0; ci < h.cds.length; ci++) h.cds[ci] = Math.max(0, h.cds[ci] - dt);
      tickCharges(h, dt);
      h.craneCd = Math.max(0, h.craneCd - dt);
      /* 投降退场的英雄不再复活；主机保留尸体淡出表现，也不再走复活点逻辑 */
      if (h.surrendered) return;
      h.respawnT -= dt;
      if (h.respawnT <= 0) {
        if (h.isDummy) { h.x = h.homeX; h.y = h.homeY; h.face = -1; }   // 木桩：原地复活，不换点
        else { const sp = respawnPoint(h.team, h.deathX, h.deathY); h.x = sp.x; h.y = sp.y; }
        h.hp = h.maxHp; h.alive = true; h.dead = false;
        h.dieT = 0; h._dieDust = 0;                  // 复活清掉倒地表现
        h.cloudT = 0; h.rune = h.rune; h.buffs.stunT = 0;
        h.actAt = Date.now(); h.stillAt = Date.now(); h.afk = 0;   // 复活重新计时，别把等待时间算成静止
        clearHeroState(h);          // 复活再兜一次底：任何状态都不带进新一命
        if (typeof fabaoOnRespawn === 'function') fabaoOnRespawn(h);
        G.fx.push({ x: h.x, y: h.y, r: h.isDummy ? 46 : 40, ring: true, t: 0.4, col: TCOL[h.team] });
      }
      return;
    }
    // 缓冲计时
    ['atkT', 'spdT', 'defT', 'slowT', 'stunT', 'rootT', 'liushaSlowT', 'shieldT', 'markT', 'immT', 'cloudImm', 'bigT', 'bigVisT', 'woodT', 'lsT', 'atkSpdT', 'freezeT', 'yjIceT', 'yjRedT', 'sanmeiT', 'bxFearT', 'bxAtkT', 'ccImmT'].forEach(k => {
      if (h.buffs[k] > 0) {
        h.buffs[k] -= dt;
        if (h.buffs[k] <= 0) {
          h.buffs[k] = 0;
          if (k === 'atkT') h.buffs.atkUp = 0;
          if (k === 'spdT') h.buffs.spdUp = 0;
          if (k === 'defT') h.buffs.defUp = 0;
          if (k === 'slowT') h.buffs.slow = 0;
          if (k === 'stunT') h.buffs.stun = 0;
          if (k === 'shieldT') { h.buffs.shield = 0; h.buffs.bxShieldN = 0; }
          if (k === 'markT') h.buffs.markT = 0;
          if (k === 'bxFearT') { h.buffs.bxFearSrc = null; }
          if (k === 'bxAtkT') { h.buffs.bxAtkSrc = null; }
          if (k === 'sanmeiT') h.buffs.sanmeiN = 0;
          if (k === 'rootT') h.buffs.rootSrc = null;
          if (k === 'liushaSlowT') { h.buffs.liushaSlowN = 0; h.buffs.liushaSlowSrc = null; }
          if (k === 'lsT') h.buffs.ls = 0;
          if (k === 'atkSpdT') { h.buffs.atkSpdMul = 0; }
          if (k === 'yjRedT') h.buffs.yjPower = 0;
          if (k === 'bigT') { h.buffs.size = 1; h.buffs.rangeMul = 1; }
          if (k === 'bigVisT') h.buffs.bigScale = 1;
          if (k === 'woodT') { h.hp = h.maxHp; G.fx.push({ x: h.x, y: h.y - 40, txt: '木符回满', t: 1.0, col: '#7ce07c' }); }
        }
      }
    });
    /* v357：被硬控（眩晕 / 冻结 / 魅惑都是 stunT；定身 rootT 只锁移动、不打断动作，不在此列）时，
       在 1 个逻辑步（≤1 帧）内把动作表现状态清干净：前摇读条、普攻收招弧、动作序列帧、刀意抬手定身、前摇方向锁 */
    if ((h.buffs.stunT > 0 || h.buffs.freezeT > 0) &&
        (h.castT > 0 || h.atkAnim > 0 || h.actT > 0 || h.actKey || h.daoLock > 0 || h.castUx !== undefined || h.yjDashT > 0 || h.actDir !== undefined || h.atkSign)) clearActState(h);
    if (h.pick > 0) h.pick -= dt;
    if (h.atkAnim > 0) h.atkAnim = Math.max(0, h.atkAnim - dt);
    if (h.actT > 0) h.actT = Math.max(0, h.actT - dt);
    if (h.faceHoldT > 0) h.faceHoldT = Math.max(0, h.faceHoldT - dt);   // v393：出手后朝向锁定倒计时
    /* v384：二郎神三连斩段数 3 秒窗口（纯视觉；超时回第 1 段） */
    if (h.yjDashT > 0) {
      h.yjDashT = Math.max(0, h.yjDashT - dt);
      if (h.yjDashT <= 0) { h.yjDashStage = 0; h.yjDashDir = undefined; }
    }
    if (h.hurtT > 0) h.hurtT = Math.max(0, h.hurtT - dt);   // v358：英雄受击闪白随时间衰减（0.12s，不叠加）
    if (h.castPop > 0) h.castPop = Math.max(0, h.castPop - dt);
    tickCast(h, dt);                       // 前摇推进 → 出手
    tickDash(h, dt);                       // 冲刺位移（三连斩等：1000/秒 逐帧推进）
    tickHunt(h, dt);                       // 天眼追魂飞行
    if (h.dog) tickDog(h, dt);             // 哮天犬跟随 / 咬人
    tickCharges(h, dt);
    for (var ci2 = 0; ci2 < h.cds.length; ci2++) h.cds[ci2] = Math.max(0, h.cds[ci2] - dt);
    h.craneCd = Math.max(0, h.craneCd - dt);
    if (h.craneT > 0) {
      h.craneT = Math.max(0, h.craneT - dt);
      /* v343 按参数表删除落地金光表现；落地仍播放原版音效 */
      if (h.craneT <= 0 && h.alive && typeof craneEndFx === 'function') craneEndFx(h);
      /* v351 玉如意只保留仙鹤时长/速度/冷却加成，落地不再获得控制免疫 */
    }
    /* v329 新法宝逐帧结算（将军翎回血/莲花宝座脱战回血；从机仅推进动画） */
    if (typeof fabaoTick === 'function') fabaoTick(h, dt);

    // 圈外压迫伤害（雷云已删除，只剩缩圈外掉血）
    if (cloudAt(h.x, h.y) && h.buffs.cloudImm <= 0) h.cloudT += dt;
    else h.cloudT = Math.max(0, h.cloudT - dt * 1.6);
    if (h.cloudT > 0.5 && h.buffs.cloudImm <= 0) {
      /* 每帧结算会让 hurt() 每帧跑一遍（含受击音），改成 4Hz 批量结算，音效与刷字都干净 */
      h.cloudAcc = (h.cloudAcc || 0) + (6 + h.cloudT * 4.5) * dt;
      h.cloudSnd = (h.cloudSnd || 0) + dt;
      if (h.cloudSnd >= 0.25) { hurt(null, h, h.cloudAcc, { silent: true }); h.cloudAcc = 0; h.cloudSnd = 0; }
      if (Math.random() < dt * 2.2) fxBolt(h.x + rnd(-14, 14), h.y - rnd(6, 46), '#c9a6ff', 0.18);   // v360：粒子走对象池（cat 'bolt'）
    }

    if (!h.isDummy && (!h.isPlayer || h.afk)) {
      /* 注意：本地玩家英雄自己身上也带着 netPid（就是自己的 pid），所以必须先把 isPlayer 排掉，
         否则被托管时会走进 netRemoteDrive（等远端输入）→ 站着不动 */
      if (!h.isPlayer && h.netPid) netRemoteDrive(h, dt);   // 联机：远端真人的英雄听他的输入
      else aiTick(h, dt);                                   // 人机；或被托管的本地玩家
    }
    /* 人机：卡进砖块或想走却不动时兜底（真人走 netRemoteDrive / 从机自己那一路的看门狗）；测试木桩不参与 */
    if (h.alive && !h.isDummy && (h.isPlayer ? h.afk : !h.netPid)) unstickHero(h, dt, h.tgtX != null && Math.hypot(h.tgtX - h.x, h.tgtY - h.y) > 6);

    // 普攻：玩家不自动出手，必须点右下普攻键（长按可连打）；AI 仍然自动
    h.atkTimer -= dt;
    if (h.daoCd > 0) h.daoCd = Math.max(0, h.daoCd - dt);
    if (h.daoGlow > 0) h.daoGlow = Math.max(0, h.daoGlow - dt);
    if (h.daoLock > 0) h.daoLock = Math.max(0, h.daoLock - dt);
    if (h.isPlayer && !h.afk) {
      if (atkHold && h.atkTimer <= 0 && h.buffs.stunT <= 0) manualAttack();
    } else if (!h.isDummy && (!h.netPid || (h.isPlayer && h.afk)) && h.castT <= 0 && h.atkTimer <= 0 && h.buffs.stunT <= 0 && (h.bxPullT || 0) <= 0) {
      if (xblIs(h)) {
        /* 小白龙：AI 不普通近战，冷却好就朝索敌方向放龙斩（矩形最远 8 格≈267 距离） */
        if ((h.xblAtkCd || 0) <= 0 && h.buffs.rootT <= 0) {
          const tx = atkTarget(h, du(267));
          if (tx) {
            const tdx = tx.x - h.x, tdy = tx.y - h.y, tdd = Math.hypot(tdx, tdy) || 1;
            xblCastSlash(h, tdx / tdd, tdy / tdd, false);
          }
        }
      } else {
      const t = atkTarget(h, atkRangeOf(h));
      if (t) {
        h.atkTimer = atkInterval(h);
        SFX.atk(h);
        h.atkAnim = ATK_ANIM;
        if (typeof prepAtkVisual === 'function') prepAtkVisual(h, t);   // v384：三英雄 AI 普攻方向/AtkSign（纯视觉）
        startAct(h, 'atk');
        h.face = t.x >= h.x ? 1 : -1;
        h.faceHoldT = atkInterval(h) + 0.06;
        const power = basicPower(h);
        if (typeof fabaoBaiyaTryBasic === 'function' && fabaoBaiyaTryBasic(h, t)) {
          /* v392 白牙象戟：本发普攻已替换为 80% 伤害的嗜血连击 */
        } else if (daoStrike(h, t, power)) {
          /* 刀意已结算完毕 */
        } else if (h.def.id === 'baixiangwang' && h.bxNextSlash) {
          baixiangCastSlash(h, t, power);
        } else if (h.def.id === 'yangjian') {
          if (typeof fxArc === 'function') fxArc(h.x, h.y - 8, atkArcColor(h), h.face, 0.16, 34, h.actDir, h.atkSign);
          yangjianBasic(h, t, power);
        } else if (h.def.atkRange > 200 || h.def.id === 'baixiangwang') {
          const a = Math.atan2(t.y - h.y, t.x - h.x);
          if (h.def.id === 'baixiangwang' && typeof fxArc === 'function') fxArc(h.x, h.y - 8, atkArcColor(h), h.face, 0.16, 36, h.actDir, h.atkSign);
          fireProj(h, Math.cos(a), Math.sin(a), power, { speed: du(900), color: h.color, tg: t, basic:true });
        } else {
          hurt(h, t, power, { basic:true });
          G.fx.push({ x: t.x, y: t.y, r: 16, ring: true, t: 0.12, col: '#fff' });
          if (h.def.id === 'qingshe' && typeof fxArc === 'function') fxArc(h.x, h.y - 8, '#fff6d8', h.face, 0.16, 34, h.actDir, h.atkSign);
        }
        burnFastShot(h);
      }
      }   // 非小白龙 AI 普攻
    }
    tickRoll(h, dt);                       // 巨灵滚滚：脱战移动蓄力 → 起滚 → 渐加速 → 撞人结算（走完 AI/输入之后再判）
    G.heroes.forEach(o => {
      if (o === h || !o.alive) return;
      const d = D2(h, o);
      if (d < 26 && d > 0.01) {
        /* v356：0.7px/帧 的常量改成 dt 驱动（HERO_SEP_SPEED×dt，1/60 步长下仍是 0.7px），并夹在世界边界内 */
        const a = Math.atan2(h.y - o.y, h.x - o.x), ps = HERO_SEP_SPEED * dt;
        h.x = clamp(h.x + Math.cos(a) * ps, PLAY_X0, PLAY_X1);
        h.y = clamp(h.y + Math.sin(a) * ps, PLAY_Y0, PLAY_Y1);
      }
    });
    /* v358：受击微击退——沿受击方向 ≤4px（hurt() 里用 token bucket 给了预算），50px/s × dt 逐帧写入坐标：
       每步 ≤0.84px 远小于 LOOP_SNAP，走 heroes 的正常插值，不需要 _ns 豁免；被夹在世界边界内，不回弹 */
    if (h.kbLeft > 0) {
      const ks = Math.min(h.kbLeft, HERO_KB_SPEED * dt);
      h.x = clamp(h.x + (h.kbUx || 0) * ks, PLAY_X0, PLAY_X1);
      h.y = clamp(h.y + (h.kbUy || 0) * ks, PLAY_Y0, PLAY_Y1);
      h.kbLeft -= ks;
      if (h.kbLeft <= 1e-6) h.kbLeft = 0;
    }
    /* 木桩：钉死在擂台上，不被击退 / 推开 / 位移 */
    if (h.isDummy) { h.x = h.homeX; h.y = h.homeY; h.face = -1; h.moved = false; h.faceY = 0; h.faceYT = 0; h.faceS = 0; h.yaw = 0; h.yawT = 0; }
    else {
      /* v386：纯本地视觉朝向平滑（约 0.1~0.15s 到位）；只影响绘制，不改坐标/判定/同步 */
      h.faceY = (h.faceY == null ? 0 : h.faceY) + ((h.faceYT || 0) - (h.faceY == null ? 0 : h.faceY)) * Math.min(1, dt * 10);
      /* v387：轮盘朝向角 yaw 同步平滑（最短弧，约 0.1~0.15s 到位；纯本地视觉，不入快照、不参与判定）
         v388 修复：最短弧用完整取模（不再只回卷一次 2π），更新后把 h.yaw 规范到 [-π,π]，防止累计多圈后反向急转 */
      var _ya = (h.yaw == null) ? (h.face < 0 ? Math.PI : 0) : h.yaw;
      var _yb = (h.yawT == null) ? _ya : h.yawT;
      var _yd = ((_yb - _ya + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
      h.yaw = _ya + _yd * Math.min(1, dt * 10);
      h.yaw = ((h.yaw + Math.PI) % 6.283185307179586 + 6.283185307179586) % 6.283185307179586 - Math.PI;
    }
  });

  /* 自己英雄阵亡：战场平滑压暗（约 0.45 秒淡入），复活后平滑恢复（约 0.32 秒）；
     HUD/小地图画在压暗之后，保持明亮可读 */
  {
    const dimTarget = (me && !me.alive) ? 1 : 0, dim0 = G.deathDim || 0;
    G.deathDim = dimTarget > dim0 ? Math.min(1, dim0 + dt / 0.45) : Math.max(0, dim0 - dt / 0.32);
  }

  tickDaoHits(dt);                       // 刀意·警戒一击的延时落刀（技能已触发就不再受死亡影响）

  // 野怪（正常模式刷怪 + AI；测试模式中央 4 个不攻击木桩，上方据点下 4 个站桩攻击精英，死 1 秒原地复活）
  if (G.testMode) {
    if (typeof testDmgTick === 'function') testDmgTick(dt);   // v331：10 秒无伤害自动清空输出表
    G.creeps.forEach(c => {
      if (c.dead) {
        c.hurtT = Math.max(0, c.hurtT - dt);
        c.respawnT = (c.respawnT || 0) - dt;
        if (c.respawnT <= 0) {
          c.dead = false; c.hp = c.maxHp; c.hurtT = 0; c.throwT = 0; c.buffs = {};
          c.x = c.home.x; c.y = c.home.y;
          c.face = c.testRanged ? 1 : -1;
          c.atkTimer = c.testRanged ? 0.45 : 999;
          G.fx.push({ x: c.x, y: c.y, r: 44, ring: true, t: 0.4, col: '#d9b6ff' });
        }
      } else if (c.testRanged) {
        testEliteTick(c, dt);
      } else {
        if (c.hurtT > 0) c.hurtT = Math.max(0, c.hurtT - dt);
        c.x = c.home.x; c.y = c.home.y; c.face = -1;
      }
    });
  } else {
    G.creeps.forEach(c => neutralTick(c, dt));
    /* v394：桃妖改为每只独立计时——某只桃妖死亡后登记 25 秒，到点只复活该槽位这一只；
       取消原「每 25 秒按固定刷新点补满 42 只桃妖」的固定波次。 */
    G.creepRespawns = G.creepRespawns || [];
    for (let i = G.creepRespawns.length - 1; i >= 0; i--) {
      const q = G.creepRespawns[i];
      q.t -= dt;
      if (q.t <= 0) { G.creepRespawns.splice(i, 1); respawnSmallCreep(q.slot); }
    }
    // 桃精刷新模式不变：每 120 秒按固定刷新点补缺（原位置存活则跳过），缺多少补多少（共 14 只）
    G.eliteT = (G.eliteT === undefined ? CFG.eliteWave : G.eliteT) - dt;
    if (G.eliteT <= 0) { G.eliteT = CFG.eliteWave; spawnEliteWave(); }
    compact(G.creeps, c => !c.dead);
  }
  G.pets.forEach(p => petTick(p, dt));
  compact(G.pets, p => !p.dead);

  // 子弹
  G.projs.forEach(p => {
    /* 脏弹道（无主 / 缺 hit 数组，比如从机接管时没清干净的影子箭）直接判死，绝不让一条坏弹道拖垮整帧模拟 */
    if (!p || !p.owner || !Array.isArray(p.hit)) { if (p) p.life = 0; return; }
    p.life -= dt;
    // 锁定弹（英雄普攻）：每帧朝目标修正方向，目标先倒下就收弹，绝不擦身而过
    if (p.tg) {
      const tg2 = p.tg;
      if (tg2.dead || (tg2.isHero && !tg2.alive) || (tg2.hp !== undefined && tg2.hp <= 0)) { p.tg = null; p.life = 0; }
      else {
        const sp = Math.hypot(p.vx, p.vy) || 900;
        const ang2 = Math.atan2(tg2.y - p.y, tg2.x - p.x);
        p.vx = Math.cos(ang2) * sp; p.vy = Math.sin(ang2) * sp;
      }
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const px0 = p.x - p.vx * dt, py0 = p.y - p.vy * dt;   // 本帧起点：弹道按线段扫过碰撞体，防高速擦身/穿透
    if (p.maxD) { p.trav += Math.hypot(p.vx, p.vy) * dt; if (p.trav >= p.maxD) p.life = 0; }
    if (p.x < 0 || p.y < PLAY_Y0 - 24 || p.x > WORLD || p.y > PLAY_Y1 + 24) p.life = 0;   // v424：弹道随可活动边界扩（相对旧版同留 24px 余量）
    if (p.noHit > 0) p.noHit -= dt;
    // 野怪丢的桃子只会砸英雄（不打其他野怪，也不炸自己）
    const tgts = p.creepShot ? liveHeroes() : foesOf(p.owner);
    for (const o of tgts) {
      if (p.noHit > 0) break;
      if (p.tg && o !== p.tg) continue;      // 锁定弹只认锁定目标，半路的人穿过去
      if (p.hit.includes(o)) continue;
      if (segHits(px0, py0, p.x, p.y, o, p.r)) {
        hurt(p.owner, o, (p.creepMul && !o.isHero) ? p.dmg * p.creepMul : p.dmg,
          { noDef: !!p.noDef, basic: !!p.basic, skill: !!p.skill, fbAoe: !!p.pierce });
        /* 二郎神战戟/寒霜剑：本体命中后再单独结算一段「最大生命 4%」附加伤害（金色飘字，和普攻分开） */
        if (p.bonus > 0) {
          const b = hurt(p.owner, o, p.bonus, { silent: true });
          if (b > 0) G.fx.push({ x: o.x + 16, y: o.y - 42, txt: '-' + Math.round(b), t: 0.6, col: '#ffd76a' });
        }
        if (p.creepShot) {
          G.fx.push({ x: p.x, y: p.y, r: p.peach === 2 ? 22 : 13, boom: 1, t: 0.22, col: p.color });
        }
        /* 羊力大仙·恶羊吞虎：羊头咬到人就地炸开 */
        if (p.boom) {
          G.fx.push({ x: o.x, y: o.y - 6, r: 34, boom: 1, t: 0.3, col: p.color });
          G.fx.push({ x: o.x, y: o.y - 6, r: 40, ring: true, t: 0.36, col: p.color });
        }
        if (p.slow && o.buffs && !controlImmune(o)) {
          o.buffs.slow = p.slow; o.buffs.slowT = 3;
          if (p.buffSrc) o.buffs.slowSrc = p.buffSrc;
        }
        if (p.stun && o.buffs && !controlImmune(o)) {
          o.buffs.stun = p.stun; o.buffs.stunT = p.stun;
          if (p.buffSrc) o.buffs.stunSrc = p.buffSrc;
        }
        if (p.freeze) applyFreeze(p.owner, o, 1, p.buffSrc);
        p.hit.push(o);
        if (p.homing) {
          p.done = (p.done || 0) + 1;
          p.last = o;                    // 记录本次命中目标，弹射下一段时不重复选它
          p.hit.length = 0;              // 追踪弹允许后续折返再次命中
          p.noHit = 0.22;
          if (p.done >= (p.hits || 1)) { p.life = 0; break; }
        } else if (!p.pierce) { p.life = 0; break; }
      }
    }
    // 追踪弹转向下一个目标；后羿追踪箭首段照旧自动追敌，命中后只在 100 距离内弹射到下一个敌对单位
    if (p.homing && p.life > 0) {
      let best = null, bd = (p.bounceR && p.done > 0) ? p.bounceR : 1e9;
      foesOf(p.owner).forEach(o => {
        if (p.hit.includes(o)) return;
        if (p.bounceR && p.done > 0 && o === p.last) return;
        if (o.dead || (o.isHero && !o.alive) || o.hp <= 0) return;
        const d = D2(p, o) - hitRadius(o);
        if (d <= bd) { bd = d; best = o; }
      });
      if (best) {
        const a = Math.atan2(best.y - p.y, best.x - p.x), sp = Math.hypot(p.vx, p.vy) || 700;
        p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
      } else if (p.bounceR && p.done > 0) {
        p.life = 0; p.vx = 0; p.vy = 0;   // 100 距离内没有可弹射目标就结束
      }
    }
  });
  compact(G.projs, p => p.life > 0);
  // 后羿射日的锁定标记（8 秒内没放就消失）
  if (G.ouyiMark) {
    G.ouyiMark.t += dt;
    const tg = G.ouyiMark.target;
    if (!tg || !tg.alive || tg.dead || G.ouyiMark.t > 8 || !G.heroes[0].alive) G.ouyiMark = null;
  }

  tickSkillVfx(dt);                       // 区域/抛蛇/刀阵/头顶剑/火球/喷火/幻影/月光
  if (G.testDummy && G.testDummy.alive) { G.testDummy.x = G.testDummy.homeX; G.testDummy.y = G.testDummy.homeY; }

  // 据点 / 桃树 / 采桃（测试模式不占点、不产金桃）
  if (!G.testMode) G.points.forEach(p => pointTick(p, dt));
  // 传送门
  G.portals.forEach(p => {
    G.heroes.forEach(h => {
      if (!h.alive || h.isDummy) return;
      if (D2(h, p) <= p.r + hitRadius(h) && !h.moved) {
        h.portChan = (h.portChan || 0) + dt;
        if (h.portChan >= 1.2) {
          h.portChan = 0; h.x = p.tx; h.y = p.ty;
          G.fx.push({ x: p.tx, y: p.ty, r: 56, ring: true, t: 0.45, col: '#c9a6ff' });
          if (h.isPlayer) toast('传送门');
        }
      } else h.portChan = 0;
    });
  });
  // 五行符拾取
  const cyc = Math.floor(G.t / CFG.runeCycle);
  G.runePts.forEach((r, i) => {
    r.type = RUNE_T[(cyc + i) % 5];
    if (r.cool > 0) { r.cool -= dt; if (r.cool <= 0) r.taken = false; }
  });
  G.heroes.forEach(h => {
    if (!h.alive || h.rune || h.isDummy) return;
    G.runePts.forEach(r => {
      if (r.taken) return;
      if (heroTouchesRune(h, r)) {
        r.taken = true; r.cool = 26; h.rune = r.type;
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.2);   // 吃任意五行符回 20% 最大生命
        G.fx.push({ x: h.x, y: h.y - 44, txt: r.type + '符', t: 1.0, col: RUNE_INFO[r.type].c });
        if (h.isPlayer) SFX.pick();
      }
    });
  });
  // 拾取地上仙桃（小/大桃走上去就吃；金色大桃要在圈里待满 3 秒，进度各自独立）
  // 判定：英雄圆形碰撞体（半径锚定外观，随技能变大）与仙桃圆形碰撞体（半径 = 精灵边长一半）重叠，即圆心距 ≤ 半径之和
  G.heroes.forEach(h => { h.holdT = 0; h.goldHold = 0; h.goldTarget = null; });
  const golds = [];
  G.tokens = G.tokens.filter(t => {
    if (t.tier >= 2) { golds.push(t); return true; }        // 金桃单独处理
    let h = null;
    G.heroes.forEach(q => {
      if (h || !q.alive || q.isDummy) return;
      if (t.team != null && t.team !== q.team) return;
      if (heroTouchesPeach(q, t)) h = q;   // 两个碰撞圆重叠就吃掉
    });
    if (!h) return true;
    gainPeach(h, t.v);
    peachHeal(h, t);
    t.picked = true;
    if (h.isPlayer) SFX.pick();
    return false;
  });
  golds.forEach(t => {
    // 每个英雄在金桃圈里各算各的进度：走动不打断，谁先攒满谁拿走
    // 「进圈」同样按碰撞体重叠判定：英雄半径 + 金桃半径
    const holds = t.holds || (t.holds = new Map());
    holds.forEach((v, q) => {          // 死了 / 换阵营 / 走出圈 → 该英雄的进度作废
      if (!q.alive || (t.team != null && t.team !== q.team) || !heroTouchesPeach(q, t)) holds.delete(q);
    });
    G.heroes.forEach(q => {
      if (!q.alive || q.isDummy) return;
      if (t.team != null && t.team !== q.team) return;
      if (!heroTouchesPeach(q, t)) return;
      const v = (holds.get(q) || 0) + dt;      // 站着、走着都照涨
      holds.set(q, v);
      if (v > q.goldHold) { q.goldHold = v; q.goldTarget = t; }
      q.holdT = Math.max(q.holdT || 0, v);
    });
    let win = null, wv = 0;
    holds.forEach((v, q) => { if (v > wv) { wv = v; win = q; } });
    t.hold = wv; t.holder = win;              // 环上显示当前最快的那位
    if (!win || wv < CFG.goldHold) return;    // 还没人满 → 继续攒
    gainPeach(win, t.v);
    peachHeal(win, t);
    t.picked = true;
    if (win.isPlayer) SFX.pick();
    if (t.point && t.point.gold === t) t.point.gold = null;
    win.goldHold = 0; win.goldTarget = null;
    G.fx.push({ x: t.x, y: t.y - 40, txt: '+' + t.v, t: 1.1, col: '#ffd75e' });
    G.fx.push({ x: t.x, y: t.y, r: 30, ring: true, t: 0.4, col: '#ffd75e' });
    G.tokens = G.tokens.filter(q => q !== t);
  });
  G.tokens.forEach(t => { t.t -= dt; t.born = Math.min(1, (t.born || 0) + dt * 3.5); });
  compact(G.tokens, t => t.t > 0);

  // 桃王
  let king = null;
  G.heroes.forEach(h => { if (h.alive && (!king || h.peaches > king.peaches)) king = h; });
  G.king = king;

  // 决胜时刻
  if (!G.testMode) finalTick(dt);

  // 特效
  for (let i = 0; i < G.fx.length; i++) {
    const f = G.fx[i];
    f.t -= dt;
    if (f.t <= 0 && f.__pc && typeof fxPoolRelease === 'function') fxPoolRelease(f);   // v360：到点归还对象池
  }
  compact(G.fx, f => f.t > 0);
  if (typeof fxCapSweep === 'function') fxCapSweep(G.fx);                              // v360：同屏按类型上限（火花/飘字/环/爆/弧/线/文字/粒子各自封顶）

  // 相机
  const camT = me.alive ? me : { x: me.deathX || 1200, y: me.deathY || 1200 };
  const vw = VW / ZOOM, vh = VH / ZOOM;
  /* 主机与从机同一套：英雄永远在屏幕正中心，地图外留黑 */
  G.camx = camT.x - vw / 2;
  G.camy = camT.y - vh / 2;

  if (G.t - G.lastHud > 0.1) { G.lastHud = G.t; updateHUD(); }
  if (!G.testMode && G.t >= CFG.duration) {
    const a = teamPeach(0), b = teamPeach(1);
    endBattle(a === b ? -1 : (a > b ? 0 : 1));
  }
}

