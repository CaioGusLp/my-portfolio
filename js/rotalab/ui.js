/* RotaLab — interface: mapa em canvas, animação da otimização e simulação das entregas */
(function () {
  'use strict';
  var $ = Lab.$, E = RotaEngine;

  var W = 100, H = 64;                       // plano do mapa em km
  var COST_KM = 3.8;                          // custo fictício por km rodado
  var COLORS = ['#ffa500', '#00ff88', '#38bdf8', '#f472b6', '#a78bfa', '#facc15', '#fb7185', '#34d399', '#60a5fa', '#f97316', '#c084fc', '#2dd4bf', '#e879f9', '#fde047', '#4ade80', '#93c5fd'];

  var cv = $('#rl-map'), ctx = cv.getContext('2d');
  var chart = $('#rl-chart'), cctx = chart.getContext('2d');
  var ui = {
    n: $('#rl-n'), nOut: $('#rl-n-out'), cap: $('#rl-cap'), capOut: $('#rl-cap-out'), seed: $('#rl-seed'),
    speed: $('#rl-speed'), speedOut: $('#rl-speed-out'),
    dist: $('#rl-k-dist'), veh: $('#rl-k-veh'), occ: $('#rl-k-occ'), gain: $('#rl-k-gain'), cost: $('#rl-k-cost'), ms: $('#rl-k-ms'),
    log: $('#rl-log'), routes: $('#rl-routes'), phase: $('#rl-phase'), status: $('#rl-status'), tip: $('#rl-tip')
  };

  var S = {
    pts: [], routes: [], base: null, frames: [], frameIdx: 0, playing: false, focus: [],
    history: [], scale: 1, ox: 0, oy: 0, dpr: 1, hover: -1, dragDepot: false, sim: null, dash: 0, roads: [], river: []
  };

  // ---------- coordenadas ----------
  function resize() {
    var r = cv.parentElement.getBoundingClientRect();
    var w = r.width, h = Math.max(320, Math.min(r.width * (H / W), 640));
    S.dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = w * S.dpr; cv.height = h * S.dpr; cv.style.height = h + 'px';
    var pad = 18;
    S.scale = Math.min((w - pad * 2) / W, (h - pad * 2) / H);
    S.ox = (w - W * S.scale) / 2; S.oy = (h - H * S.scale) / 2;
    var cr = chart.getBoundingClientRect();
    chart.width = cr.width * S.dpr; chart.height = cr.height * S.dpr;
    drawChart();
  }
  function sx(x) { return S.ox + x * S.scale; }
  function sy(y) { return S.oy + y * S.scale; }
  function toWorld(px, py) { return { x: (px - S.ox) / S.scale, y: (py - S.oy) / S.scale }; }

  // ---------- cenário ----------
  function decor(seed) {
    var rnd = Lab.rng(seed * 31 + 7);
    S.river = [];
    var y0 = 10 + rnd() * 44, amp = 4 + rnd() * 6, f = 0.04 + rnd() * 0.05, ph = rnd() * 6;
    for (var x = -2; x <= W + 2; x += 2) S.river.push({ x: x, y: y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7) * amp * 0.3 });
    S.roads = [];
    for (var i = 0; i < 5; i++) {
      var horiz = rnd() < 0.5, p = [], c = 5 + rnd() * (horiz ? H - 10 : W - 10), wob = rnd() * 4;
      for (var t = -2; t <= (horiz ? W : H) + 2; t += 4) {
        var o = c + Math.sin(t * 0.07 + i) * wob;
        p.push(horiz ? { x: t, y: o } : { x: o, y: t });
      }
      S.roads.push(p);
    }
  }

  function newScenario() {
    stopSim();
    var seed = parseInt(ui.seed.value, 10) || 1;
    S.pts = E.scenario(+ui.n.value, seed, W, H);
    decor(seed);
    S.routes = []; S.frames = []; S.history = []; S.base = null; S.focus = [];
    setPhase('Cenário pronto', '');
    log('Cenário #' + seed + ': ' + (S.pts.length - 1) + ' clientes, ' + Lab.fmt(totalDemand()) + ' kg para entregar', 'hl');
    updateKpis(); drawChart(); renderRoutes();
  }
  function totalDemand() { var s = 0; for (var i = 1; i < S.pts.length; i++) s += S.pts[i].demand; return s; }

  // ---------- ações ----------
  function runBaseline() {
    stopAnim(); stopSim();
    var cap = +ui.cap.value, t0 = performance.now();
    S.base = E.baseline(S.pts, cap);
    S.routes = S.base.routes; S.history = [S.base.total]; S.focus = [];
    setPhase('Vizinho mais próximo', 'referência');
    log('Vizinho mais próximo: ' + S.base.total.toFixed(1) + ' km em ' + S.base.routes.length + ' rotas (' + (performance.now() - t0).toFixed(1) + ' ms)', 'hl');
    updateKpis(); drawChart(); renderRoutes();
  }

  function runOptimize() {
    stopAnim(); stopSim();
    var cap = +ui.cap.value;
    if (!S.base) S.base = E.baseline(S.pts, cap);
    var res = E.optimize(S.pts, cap);
    S.frames = res.frames; S.frameIdx = 0; S.history = [S.base.total]; S.lastMs = res.ms;
    log('Calculado em ' + res.ms.toFixed(1) + ' ms · partida vencedora: ' + (res.start === 'cw' ? 'Clarke & Wright' : 'vizinho mais próximo') + ' (a outra deu ' + res.alt.toFixed(1) + ' km)', 'hl');
    if (Lab.reduceMotion) { S.frameIdx = S.frames.length - 1; applyFrame(S.frames[S.frameIdx]); finish(); return; }
    S.playing = true; ui.status.textContent = 'otimizando';
    stepAnim();
  }

  var animTimer = null;
  function stepAnim() {
    if (!S.playing) return;
    var f = S.frames[S.frameIdx];
    applyFrame(f);
    S.frameIdx++;
    if (S.frameIdx >= S.frames.length) { finish(); return; }
    var spd = +ui.speed.value;                    // 1 (devagar) .. 10 (rápido)
    animTimer = setTimeout(stepAnim, 520 / spd);
  }
  function applyFrame(f) {
    S.routes = f.routes; S.focus = f.focus; S.history.push(f.total);
    var names = { savings: 'Clarke & Wright', nn: 'Vizinho mais próximo', '2opt': '2-opt', relocate: 'Realocação', swap: 'Troca entre rotas', done: 'Concluído' };
    setPhase(names[f.phase] || f.phase, f.total.toFixed(1) + ' km');
    log(f.msg, f.phase === 'done' ? 'ok' : '');
    updateKpis(); drawChart(); renderRoutes();
  }
  function finish() {
    S.playing = false; S.focus = []; ui.status.textContent = 'pronto';
    var t = E.totalLen(S.routes, E.makeDist(S.pts));
    var g = (1 - t / S.base.total) * 100;
    log('Resultado: ' + t.toFixed(1) + ' km · ' + g.toFixed(1) + '% menor que o vizinho mais próximo', 'ok');
    Lab.toast('Rotas otimizadas: ' + g.toFixed(1) + '% menos quilômetros', 'ok');
    updateKpis();
  }
  function stopAnim() { S.playing = false; clearTimeout(animTimer); ui.status.textContent = 'pronto'; }

  // ---------- simulação das entregas ----------
  function startSim() {
    if (!S.routes.length) { Lab.toast('Calcule as rotas primeiro', 'bad'); return; }
    stopAnim();
    var D = E.makeDist(S.pts);
    S.sim = {
      t: 0, trucks: S.routes.map(function (r, i) {
        var path = [0].concat(r, [0]), seg = [], acc = 0;
        for (var k = 1; k < path.length; k++) { var d = D(path[k - 1], path[k]); seg.push({ a: path[k - 1], b: path[k], from: acc, len: d }); acc += d; }
        return { color: COLORS[i % COLORS.length], seg: seg, len: acc, done: {} };
      })
    };
    S.sim.max = Math.max.apply(null, S.sim.trucks.map(function (t) { return t.len; }));
    ui.status.textContent = 'entregando';
    log('Simulação: ' + S.routes.length + ' veículos saindo do CD', 'hl');
  }
  function stopSim() { S.sim = null; }
  function simTick(dt) {
    if (!S.sim) return;
    S.sim.t += dt * 0.012 * S.sim.max * (+ui.speed.value / 5);
    S.sim.trucks.forEach(function (tr) {
      tr.seg.forEach(function (sg) { if (S.sim.t >= sg.from + sg.len && sg.b) tr.done[sg.b] = 1; });
    });
    if (S.sim.t >= S.sim.max) {
      ui.status.textContent = 'pronto';
      log('Todas as entregas feitas. Frota de volta ao CD.', 'ok');
      Lab.toast('Simulação concluída', 'ok');
      S.sim.finished = true; var keep = S.sim; setTimeout(function () { if (S.sim === keep) S.sim = null; }, 1600);
      S.sim.t = S.sim.max;
    }
  }
  function truckPos(tr, t) {
    t = Math.min(t, tr.len);
    for (var i = 0; i < tr.seg.length; i++) {
      var sg = tr.seg[i];
      if (t <= sg.from + sg.len) {
        var u = sg.len ? (t - sg.from) / sg.len : 1, A = S.pts[sg.a], B = S.pts[sg.b];
        return { x: A.x + (B.x - A.x) * u, y: A.y + (B.y - A.y) * u, ang: Math.atan2(B.y - A.y, B.x - A.x) };
      }
    }
    return { x: S.pts[0].x, y: S.pts[0].y, ang: 0 };
  }

  // ---------- desenho ----------
  var routeOf = {};
  function indexRoutes() { routeOf = {}; S.routes.forEach(function (r, i) { r.forEach(function (v) { routeOf[v] = i; }); }); }

  function draw() {
    var w = cv.width / S.dpr, h = cv.height / S.dpr;
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // fundo e grade
    ctx.fillStyle = '#0a0b0e'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)'; ctx.lineWidth = 1;
    for (var gx = 0; gx <= W; gx += 5) { ctx.beginPath(); ctx.moveTo(sx(gx), sy(0)); ctx.lineTo(sx(gx), sy(H)); ctx.stroke(); }
    for (var gy = 0; gy <= H; gy += 5) { ctx.beginPath(); ctx.moveTo(sx(0), sy(gy)); ctx.lineTo(sx(W), sy(gy)); ctx.stroke(); }
    // rio e estradas fictícias
    ctx.save(); ctx.beginPath(); ctx.rect(sx(0), sy(0), W * S.scale, H * S.scale); ctx.clip();
    ctx.strokeStyle = 'rgba(56,189,248,0.10)'; ctx.lineWidth = 2.2 * S.scale; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    poly(S.river); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 0.6 * S.scale;
    S.roads.forEach(function (p) { poly(p); ctx.stroke(); });
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.strokeRect(sx(0), sy(0), W * S.scale, H * S.scale);

    indexRoutes();
    // rotas
    S.dash = (S.dash + 0.6) % 1000;
    S.routes.forEach(function (r, i) {
      if (!r.length) return;
      var col = COLORS[i % COLORS.length];
      ctx.beginPath(); ctx.moveTo(sx(S.pts[0].x), sy(S.pts[0].y));
      r.forEach(function (v) { ctx.lineTo(sx(S.pts[v].x), sy(S.pts[v].y)); });
      ctx.lineTo(sx(S.pts[0].x), sy(S.pts[0].y));
      ctx.strokeStyle = hexA(col, 0.22); ctx.lineWidth = 5; ctx.setLineDash([]); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash([7, 6]); ctx.lineDashOffset = -S.dash; ctx.stroke();
    });
    ctx.setLineDash([]);

    // clientes
    var maxD = 400;
    for (var i = 1; i < S.pts.length; i++) {
      var p = S.pts[i], ri = routeOf[i], col = ri === undefined ? '#8b8b96' : COLORS[ri % COLORS.length];
      var rad = 3 + (p.demand / maxD) * 4.5;
      var done = S.sim && S.sim.trucks[ri] && S.sim.trucks[ri].done[i];
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), rad, 0, Math.PI * 2);
      ctx.fillStyle = done ? '#00ff88' : '#0a0b0e'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = done ? '#00ff88' : col; ctx.stroke();
      if (S.focus.indexOf(i) >= 0) {
        ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), rad + 6 + Math.sin(performance.now() / 120) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (i === S.hover) {
        ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), rad + 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    // depósito
    var d0 = S.pts[0], pulse = (performance.now() / 1400) % 1;
    ctx.beginPath(); ctx.arc(sx(d0.x), sy(d0.y), 8 + pulse * 22, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,165,0,' + (0.5 * (1 - pulse)) + ')'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffa500'; roundRect(sx(d0.x) - 9, sy(d0.y) - 9, 18, 18, 4); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = '700 9px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CD', sx(d0.x), sy(d0.y) + 0.5);

    // caminhões
    if (S.sim) S.sim.trucks.forEach(function (tr) {
      var q = truckPos(tr, S.sim.t);
      ctx.save(); ctx.translate(sx(q.x), sy(q.y)); ctx.rotate(q.ang);
      ctx.shadowColor = tr.color; ctx.shadowBlur = 14;
      ctx.fillStyle = tr.color; roundRect(-7, -4.5, 14, 9, 2.5); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#111'; ctx.fillRect(3, -3, 3, 6);
      ctx.restore();
    });
  }
  function poly(p) { ctx.beginPath(); p.forEach(function (q, i) { if (i) ctx.lineTo(sx(q.x), sy(q.y)); else ctx.moveTo(sx(q.x), sy(q.y)); }); }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }

  function drawChart() {
    var w = chart.width / S.dpr, h = chart.height / S.dpr;
    cctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); cctx.clearRect(0, 0, w, h);
    var data = S.history;
    if (data.length < 1) {
      cctx.fillStyle = '#6b6b78'; cctx.font = '11px JetBrains Mono, monospace'; cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
      cctx.fillText('a curva da distância aparece aqui', w / 2, h / 2); return;
    }
    var mx = Math.max.apply(null, data), mn = Math.min.apply(null, data), pad = 6;
    if (mx - mn < 1) { mx += 1; mn -= 1; }
    function X(i) { return pad + (data.length === 1 ? 0 : i / (data.length - 1)) * (w - pad * 2); }
    function Y(v) { return pad + (1 - (v - mn) / (mx - mn)) * (h - pad * 2); }
    if (S.base) { cctx.strokeStyle = 'rgba(255,255,255,.18)'; cctx.setLineDash([3, 4]); cctx.beginPath(); cctx.moveTo(pad, Y(S.base.total)); cctx.lineTo(w - pad, Y(S.base.total)); cctx.stroke(); cctx.setLineDash([]); }
    var g = cctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,165,0,.35)'); g.addColorStop(1, 'rgba(255,165,0,0)');
    cctx.beginPath(); data.forEach(function (v, i) { if (i) cctx.lineTo(X(i), Y(v)); else cctx.moveTo(X(i), Y(v)); });
    cctx.lineTo(X(data.length - 1), h); cctx.lineTo(X(0), h); cctx.closePath(); cctx.fillStyle = g; cctx.fill();
    cctx.beginPath(); data.forEach(function (v, i) { if (i) cctx.lineTo(X(i), Y(v)); else cctx.moveTo(X(i), Y(v)); });
    cctx.strokeStyle = '#ffa500'; cctx.lineWidth = 2; cctx.stroke();
    var last = data[data.length - 1];
    cctx.beginPath(); cctx.arc(X(data.length - 1), Y(last), 3.5, 0, Math.PI * 2); cctx.fillStyle = '#ffa500'; cctx.fill();
  }

  // ---------- painéis ----------
  function updateKpis() {
    var cap = +ui.cap.value;
    if (!S.routes.length) {
      ui.dist.textContent = '—'; ui.veh.textContent = '—'; ui.occ.textContent = '—'; ui.gain.textContent = '—'; ui.cost.textContent = '—'; ui.ms.textContent = '—';
      return;
    }
    var D = E.makeDist(S.pts), t = E.totalLen(S.routes, D);
    ui.dist.textContent = Lab.fmt(t, 1) + ' km';
    ui.veh.textContent = S.routes.length;
    ui.occ.textContent = Math.round(totalDemand() / (S.routes.length * cap) * 100) + '%';
    var g = S.base ? (1 - t / S.base.total) * 100 : 0;
    ui.gain.textContent = (g > 0.05 ? '−' : '') + Math.abs(g).toFixed(1) + '%';
    ui.gain.className = g > 0.05 ? 'up' : '';
    ui.cost.textContent = 'R$ ' + Lab.fmt(t * COST_KM, 0);
    ui.ms.textContent = S.lastMs != null && S.frames.length ? S.lastMs.toFixed(1) + ' ms' : '—';
  }
  function renderRoutes() {
    var cap = +ui.cap.value, D = E.makeDist(S.pts);
    if (!S.routes.length) { ui.routes.innerHTML = '<p class="lab-hint">Nenhuma rota ainda. Clique em <b>Otimizar</b>.</p>'; return; }
    ui.routes.innerHTML = S.routes.map(function (r, i) {
      var l = E.load(r, S.pts), pct = Math.min(100, l / cap * 100), col = COLORS[i % COLORS.length];
      return '<div class="rl-route" style="--c:' + col + '"><div class="rl-route__head"><i></i>Rota ' + (i + 1) + '<span>' + r.length + ' paradas · ' + E.routeLen(r, D).toFixed(1) + ' km</span></div>' +
        '<div class="rl-bar"><b style="width:' + pct + '%"></b></div><small>' + Lab.fmt(l) + ' / ' + Lab.fmt(cap) + ' kg</small></div>';
    }).join('');
  }
  function setPhase(name, extra) { ui.phase.innerHTML = '<b>' + Lab.esc(name) + '</b>' + (extra ? ' · ' + Lab.esc(extra) : ''); }
  function log(msg, cls) {
    var d = document.createElement('div'), t = new Date();
    d.innerHTML = '<span class="t">' + t.toTimeString().slice(0, 8) + '</span> <span class="' + (cls || '') + '">' + Lab.esc(msg) + '</span>';
    ui.log.appendChild(d);
    while (ui.log.children.length > 200) ui.log.firstChild.remove();
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  // ---------- interação com o mapa ----------
  function pick(px, py) {
    var best = -1, bd = 14;
    for (var i = 0; i < S.pts.length; i++) {
      var dx = sx(S.pts[i].x) - px, dy = sy(S.pts[i].y) - py, d = Math.sqrt(dx * dx + dy * dy);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function evPos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function invalidate(msg) {
    stopAnim(); stopSim(); S.routes = []; S.frames = []; S.history = []; S.base = null;
    if (msg) log(msg); setPhase('Cenário editado', 'recalcule as rotas'); updateKpis(); drawChart(); renderRoutes();
  }

  cv.addEventListener('pointerdown', function (e) {
    var p = evPos(e), i = pick(p.x, p.y);
    if (i === 0) { S.dragDepot = true; cv.setPointerCapture(e.pointerId); return; }
    if (i > 0) {
      var removed = S.pts.splice(i, 1)[0];
      invalidate('Parada removida (' + removed.demand + ' kg)');
      return;
    }
    var w = toWorld(p.x, p.y);
    if (w.x < 0 || w.y < 0 || w.x > W || w.y > H) return;
    var demand = Math.round((40 + Math.random() * 360) / 10) * 10;
    S.pts.push({ x: w.x, y: w.y, demand: demand });
    invalidate('Nova parada em (' + w.x.toFixed(1) + ', ' + w.y.toFixed(1) + ') · ' + demand + ' kg');
  });
  cv.addEventListener('pointermove', function (e) {
    var p = evPos(e);
    if (S.dragDepot) {
      var w = toWorld(p.x, p.y);
      S.pts[0].x = Math.max(1, Math.min(W - 1, w.x)); S.pts[0].y = Math.max(1, Math.min(H - 1, w.y));
      return;
    }
    var i = pick(p.x, p.y); S.hover = i;
    cv.style.cursor = i === 0 ? 'grab' : i > 0 ? 'pointer' : 'crosshair';
    if (i > 0) {
      var ri = routeOf[i];
      ui.tip.hidden = false;
      ui.tip.style.left = (p.x + 14) + 'px'; ui.tip.style.top = (p.y + 10) + 'px';
      ui.tip.innerHTML = '<b>Parada ' + i + '</b><br>' + S.pts[i].demand + ' kg' + (ri !== undefined ? ' · rota ' + (ri + 1) : '') + '<br><small>clique para remover</small>';
    } else if (i === 0) {
      ui.tip.hidden = false; ui.tip.style.left = (p.x + 14) + 'px'; ui.tip.style.top = (p.y + 10) + 'px';
      ui.tip.innerHTML = '<b>Centro de distribuição</b><br><small>arraste para mudar de lugar</small>';
    } else ui.tip.hidden = true;
  });
  cv.addEventListener('pointerup', function () { if (S.dragDepot) { S.dragDepot = false; invalidate('Centro de distribuição movido'); } });
  cv.addEventListener('pointerleave', function () { S.hover = -1; ui.tip.hidden = true; });

  // ---------- controles ----------
  ui.n.addEventListener('input', function () { ui.nOut.textContent = ui.n.value; });
  ui.n.addEventListener('change', newScenario);
  ui.cap.addEventListener('input', function () { ui.capOut.textContent = Lab.fmt(+ui.cap.value) + ' kg'; });
  ui.cap.addEventListener('change', function () { if (S.routes.length) invalidate('Capacidade alterada para ' + Lab.fmt(+ui.cap.value) + ' kg'); });
  ui.speed.addEventListener('input', function () { ui.speedOut.textContent = ui.speed.value + 'x'; });
  $('#rl-new').addEventListener('click', newScenario);
  $('#rl-dice').addEventListener('click', function () { ui.seed.value = 1 + Math.floor(Math.random() * 9999); newScenario(); });
  $('#rl-base').addEventListener('click', runBaseline);
  $('#rl-opt').addEventListener('click', runOptimize);
  $('#rl-sim').addEventListener('click', startSim);
  $('#rl-skip').addEventListener('click', function () {
    if (!S.playing) return;
    stopAnim();
    for (; S.frameIdx < S.frames.length; S.frameIdx++) S.history.push(S.frames[S.frameIdx].total);
    var f = S.frames[S.frames.length - 1]; S.routes = f.routes; S.focus = [];
    setPhase('Concluído', f.total.toFixed(1) + ' km'); renderRoutes(); drawChart(); finish();
  });

  // ---------- laço ----------
  var last = performance.now(), visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }).observe(cv);
  function loop(t) {
    var dt = Math.min(64, t - last); last = t;
    if (visible) { simTick(dt / 16.67); draw(); }
    requestAnimationFrame(loop);
  }

  addEventListener('resize', function () { resize(); });
  resize(); newScenario();
  ui.nOut.textContent = ui.n.value; ui.capOut.textContent = Lab.fmt(+ui.cap.value) + ' kg'; ui.speedOut.textContent = ui.speed.value + 'x';
  requestAnimationFrame(loop);
  // demonstração automática quando o mapa aparece pela primeira vez
  var auto = false;
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting && !auto) { auto = true; io.disconnect(); setTimeout(function () { runBaseline(); setTimeout(runOptimize, 900); }, 500); }
    }, { threshold: 0.4 });
    io.observe(cv);
  }
})();
