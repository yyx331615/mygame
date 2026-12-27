/* ============================================================
 * 夺桃像素版 · 功能模块：右上角战绩栏
 * 文件：js/hud-scoreboard.js
 * 最后修改：v390（BUILD 390 / 1.9.390，2026-12-26）
 * 本版本改动：v390 战绩栏触控修复——按钮改用 pointerdown 响应（拖动轮盘时第二根手指也能点开），取消点面板外关闭；v389 新增右上角「战绩」入口 + 实时面板：双方英雄击杀 / 死亡 / 助攻 / 所带法宝 / 所持桃数
 * 说明：HUD 纯展示模块（不结算、不改玩法）；数据直接读 G.heroes（主机/单机权威；副机由快照尾部同步）
 * 加载约定：各模块为普通 script 标签，共享全局作用域；本文件依赖 data.js(G.heroes/FABAO_MAP)、
 *           battle-setup.js(TNAME)、hud-skilltree.js(hudText)，须排在它们之后、result.js 之前加载。
 * ============================================================ */
(function () {
  var open = false;
  var cells = [];
  var timer = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
    });
  }
  function visibleHeroes() {
    if (typeof G === 'undefined' || !G || !G.heroes) return [];
    return G.heroes.filter(function (h) { return h && h.isHero && !h.isDummy; });
  }
  function fabaoNamesOf(h) {
    var out = [], arr = (h && h.fabao) || [];
    for (var i = 0; i < arr.length; i++) {
      var id = arr[i];
      var f = (typeof FABAO_MAP !== 'undefined' && FABAO_MAP) ? FABAO_MAP[id] : null;
      var nm = f && f.name ? f.name : '';
      if (nm && out.indexOf(nm) < 0) out.push(nm);
    }
    return out;
  }
  function peachOf(h) {
    var v = (h && h.peaches) || 0;
    return Math.max(0, Math.floor(v));
  }
  function bodyEl() { return document.getElementById('scoreBody'); }

  function build() {
    var body = bodyEl();
    if (!body) return;
    cells = [];
    if (typeof G === 'undefined' || !G || !G.on || !G.heroes || !G.heroes.length) {
      body.innerHTML = '<div class="scEmpty">对局进行中可查看双方英雄战绩</div>';
      return;
    }
    var list = visibleHeroes();
    if (!list.length) { body.innerHTML = '<div class="scEmpty">暂无英雄数据</div>'; return; }
    var html = '';
    for (var tm = 0; tm < 2; tm++) {
      var hs = list.filter(function (h) { return (h.team | 0) === tm; });
      if (!hs.length) continue;
      html += '<div class="scTeam t' + tm + '">';
      html += '<div class="scTeamHd"><b>' + esc((typeof TNAME !== 'undefined' && TNAME[tm]) || (tm ? '红队' : '蓝队')) +
        '</b><em data-team-tot="' + tm + '">0 桃</em></div>';
      html += '<div class="scRow scCols"><span>英雄</span><span>击杀</span><span>死亡</span><span>助攻</span><span>所带法宝</span><span>桃数</span></div>';
      for (var i = 0; i < hs.length; i++) {
        var h = hs[i];
        var isMe = !!h.isPlayer || (G.heroes[0] === h);
        var fbs = fabaoNamesOf(h);
        html += '<div class="scRow scHero' + (isMe ? ' me' : '') + '" data-seat="' + (h.seat | 0) + '" data-hero="' +
          esc((h.def && h.def.id) || '') + '">' +
          '<span class="scNm">' + esc((h.def && h.def.name) || '') + (isMe ? '<i>你</i>' : '') + '</span>' +
          '<b class="scK">0</b><b class="scD">0</b><b class="scA">0</b>' +
          '<span class="scFb' + (fbs.length ? '' : ' none') + '">' + esc(fbs.length ? fbs.join('、') : '无') + '</span>' +
          '<b class="scP">0</b></div>';
      }
      html += '</div>';
    }
    body.innerHTML = html;
    var rows = body.querySelectorAll('.scHero');
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r], seat = row.getAttribute('data-seat') | 0, hh = null;
      for (var j = 0; j < G.heroes.length; j++) {
        if (G.heroes[j] && (G.heroes[j].seat | 0) === seat) { hh = G.heroes[j]; break; }
      }
      if (!hh) continue;
      if (!hh.alive) row.classList.add('dead');
      cells.push({
        h: hh, row: row, dead: hh.alive ? false : true,
        k: row.querySelector('.scK'), d: row.querySelector('.scD'),
        a: row.querySelector('.scA'), p: row.querySelector('.scP')
      });
    }
    refresh();
  }

  function refresh() {
    if (!open) return;
    if (typeof G === 'undefined' || !G || !G.heroes) return;
    var list = visibleHeroes();
    if (cells.length !== list.length) { build(); return; }
    var setText = typeof hudText === 'function'
      ? hudText
      : function (el, v) { if (el && el.textContent !== v) el.textContent = v; };
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i], h = c.h;
      setText(c.k, String(h.kills | 0));
      setText(c.d, String(h.deaths | 0));
      setText(c.a, String(h.assists | 0));
      setText(c.p, String(peachOf(h)));
      var dead = !h.alive;
      if (dead !== c.dead) { c.dead = dead; c.row.classList.toggle('dead', dead); }
    }
    var body = bodyEl();
    if (!body) return;
    for (var tm = 0; tm < 2; tm++) {
      var tot = body.querySelector('[data-team-tot="' + tm + '"]');
      if (!tot) continue;
      var sum = 0;
      for (var j = 0; j < G.heroes.length; j++) {
        var hh = G.heroes[j];
        if (hh && hh.isHero && !hh.isDummy && (hh.team | 0) === tm) sum += Math.max(0, hh.peaches || 0);
      }
      setText(tot, Math.floor(sum) + ' 桃');
    }
  }

  function tick() {
    if (!open) return;
    if (typeof G === 'undefined' || !G || !G.on || G.over) { applyOpen(false); return; }
    refresh();
  }

  function applyOpen(v) {
    open = !!v;
    var btn = document.getElementById('scoreBtn'), panel = document.getElementById('scorePanel');
    if (btn) {
      btn.classList.toggle('on', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (panel) {
      panel.classList.toggle('on', open);
      panel.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (open) {
      build();
      if (!timer) timer = setInterval(tick, 250);
    } else {
      if (timer) { clearInterval(timer); timer = 0; }
      cells = [];
    }
  }

  function openPanel() {
    if (typeof G === 'undefined' || !G || !G.on || G.over) return;
    applyOpen(true);
  }
  function closePanel() { if (open) applyOpen(false); }
  function togglePanel() { if (open) applyOpen(false); else openPanel(); }

  window.scorePanelClose = closePanel;
  window.scorePanelToggle = togglePanel;
  window.scorePanelRefresh = function () { if (open) refresh(); };

  function bind() {
    var btn = document.getElementById('scoreBtn'), panel = document.getElementById('scorePanel');
    var cls = document.getElementById('scoreClose');
    if (!btn || !panel) return;
    /* v390：改用 pointerdown 立即响应 —— 左手拖摇杆时右手第二根手指点「战绩」
       浏览器不会给第二根手指合成 click，只有 pointerdown 能稳定收到；同时不再监听面板外点击，
       面板打开后点其他区域不关闭，避免战斗中误触关掉战绩栏。 */
    btn.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      togglePanel();
    });
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopPropagation(); togglePanel(); }
    });
    if (cls) {
      cls.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        closePanel();
      });
      cls.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
      cls.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopPropagation(); closePanel(); }
      });
    }
    panel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    var sb = document.getElementById('battleSetBtn');
    if (sb) sb.addEventListener('click', function () { closePanel(); });
    window.addEventListener('keydown', function (ev) {
      if (open && (ev.key === 'Escape' || ev.key === 'Esc')) closePanel();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();