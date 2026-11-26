/* CL DEV — animações da home: rede de partículas, digitação, surgir ao rolar,
   inclinação 3D, holofote, botões magnéticos, contadores e prévias vivas do laboratório. */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(pointer: fine)').matches;
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function onVisible(el, cb, opts) {
    if (!('IntersectionObserver' in window)) { cb(true); return; }
    new IntersectionObserver(function (en) { en.forEach(function (e) { cb(e.isIntersecting, e); }); }, opts || { threshold: 0.05 }).observe(el);
  }

  // ---------------- barra de rolagem, voltar ao topo e menu ativo ----------------
  var bar = document.createElement('div'); bar.className = 'scroll-progress'; document.body.appendChild(bar);
  var top = document.createElement('button'); top.className = 'to-top'; top.type = 'button'; top.setAttribute('aria-label', 'Voltar ao topo'); top.innerHTML = '<i class="bi bi-arrow-up"></i>';
  top.addEventListener('click', function () { scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); });
  document.body.appendChild(top);
  var navLinks = $$('header nav.menu-desktop a[href^="#"]');
  var sections = navLinks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      var h = document.documentElement.scrollHeight - innerHeight, y = scrollY;
      bar.style.transform = 'scaleX(' + (h > 0 ? y / h : 0) + ')';
      top.classList.toggle('is-on', y > innerHeight * 0.8);
      var cur = -1;
      sections.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < innerHeight * 0.35) cur = i; });
      navLinks.forEach(function (a, i) { a.classList.toggle('is-active', i === cur); });
      ticking = false;
    });
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---------------- surgir ao rolar (marca automaticamente) ----------------
  var groups = [
    ['.section-header', null], ['.tech-card', 0.04], ['.especialidades-box', 0.1], ['.featured-card', 0.12],
    ['.lab-card', 0.1], ['.project-card', 0.1], ['.stat-item', 0.08], ['.img-sobre', null, 'zoom'], ['.txt-sobre', 0.1],
    ['#contact-form', null], ['.marquee', null]
  ];
  groups.forEach(function (g) {
    $$(g[0]).forEach(function (el, i) {
      if (el.hasAttribute('data-reveal')) return;
      el.setAttribute('data-reveal', g[2] || '');
      if (g[1]) el.style.setProperty('--d', ((i % 8) * g[1]).toFixed(2) + 's');
    });
  });
  var revealEls = $$('[data-reveal]');
  if (reduce || !('IntersectionObserver' in window)) revealEls.forEach(function (e) { e.classList.add('is-in'); });
  else {
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (e) { io.observe(e); });
  }
  // depois que um card terminou de surgir, a transição de hover original volta a valer
  revealEls.forEach(function (el) {
    el.addEventListener('transitionend', function te(ev) {
      if (ev.propertyName !== 'transform' || !el.classList.contains('is-in')) return;
      el.removeAttribute('data-reveal'); el.style.removeProperty('--d'); el.removeEventListener('transitionend', te);
    });
  });

  // ---------------- título palavra por palavra ----------------
  var h1 = $('[data-split]');
  if (h1 && !reduce) {
    var dot = h1.querySelector('span'), text = h1.firstChild.textContent.trim().split(/\s+/), html = '';
    text.forEach(function (w, i) {
      var last = i === text.length - 1;
      html += '<span class="w"><span style="--i:' + i + '">' + w + (last ? '<span class="dot">.</span>' : '') + '</span></span>' + (last ? '' : ' ');
    });
    h1.innerHTML = html;
    // espera a tela de carregamento sair
    var loader = $('#cyber-loader');
    h1.style.setProperty('--base', '0s');
    $$('.w > span', h1).forEach(function (s) { s.style.animationPlayState = 'paused'; });
    function play() { $$('.w > span', h1).forEach(function (s) { s.style.animationPlayState = 'running'; }); }
    if (loader && !loader.classList.contains('hidden')) {
      new MutationObserver(function (m, obs) { if (loader.classList.contains('hidden')) { play(); obs.disconnect(); } }).observe(loader, { attributes: true, attributeFilter: ['class'] });
      setTimeout(play, 4000);
    } else play();
  }

  // ---------------- digitação ----------------
  var typeEl = $('[data-type]');
  if (typeEl) {
    var words = typeEl.getAttribute('data-type').split('|'), wi = 0, ci = 0, del = false;
    if (reduce) typeEl.textContent = words[0];
    else (function tick() {
      var w = words[wi];
      if (!del) { ci++; typeEl.textContent = w.slice(0, ci); if (ci === w.length) { del = true; return setTimeout(tick, 1700); } }
      else { ci--; typeEl.textContent = w.slice(0, ci); if (ci === 0) { del = false; wi = (wi + 1) % words.length; } }
      setTimeout(tick, del ? 28 : 55 + Math.random() * 50);
    })();
  }

  // ---------------- contadores ----------------
  $$('[data-count]').forEach(function (el) {
    var to = +el.getAttribute('data-count'), from = +(el.getAttribute('data-from') || 0), done = false;
    el.textContent = from;
    onVisible(el, function (vis) {
      if (!vis || done) return; done = true;
      if (reduce) { el.textContent = to; return; }
      var t0 = performance.now(), dur = 1400;
      (function step(t) {
        var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    }, { threshold: 0.6 });
  });

  // ---------------- rede de partículas no topo ----------------
  var net = $('#hero-net');
  if (net) (function () {
    var ctx = net.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W = 0, H = 0, pts = [], mouse = { x: -9999, y: -9999 }, running = true;
    function size() {
      var r = net.getBoundingClientRect(); W = r.width; H = r.height;
      net.width = W * dpr; net.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.min(110, Math.round(W * H / 14000));
      pts = [];
      for (var i = 0; i < n; i++) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, g: Math.random() < .18 });
    }
    function frame() {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < 22000) { var f = (22000 - d2) / 22000 * 0.6; p.vx += dx / Math.sqrt(d2 + 1) * f * 0.08; p.vy += dy / Math.sqrt(d2 + 1) * f * 0.08; }
        p.vx *= 0.985; p.vy *= 0.985;
        if (Math.abs(p.vx) < 0.05) p.vx += (Math.random() - .5) * 0.05;
        if (Math.abs(p.vy) < 0.05) p.vy += (Math.random() - .5) * 0.05;
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
      }
      for (i = 0; i < pts.length; i++) {
        for (var j = i + 1; j < pts.length; j++) {
          var a = pts[i], b = pts[j], ddx = a.x - b.x, ddy = a.y - b.y, dd = ddx * ddx + ddy * ddy;
          if (dd < 15000) {
            var al = (1 - dd / 15000) * 0.35;
            ctx.strokeStyle = (a.g || b.g) ? 'rgba(0,255,136,' + al * 0.7 + ')' : 'rgba(255,165,0,' + al + ')';
            ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        var mdx = pts[i].x - mouse.x, mdy = pts[i].y - mouse.y, md = mdx * mdx + mdy * mdy;
        if (md < 30000) { ctx.strokeStyle = 'rgba(255,190,61,' + (1 - md / 30000) * 0.5 + ')'; ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); }
      }
      for (i = 0; i < pts.length; i++) {
        ctx.fillStyle = pts[i].g ? 'rgba(0,255,136,.8)' : 'rgba(255,165,0,.75)';
        ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, pts[i].g ? 1.8 : 1.4, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    size(); addEventListener('resize', size);
    var hero = net.parentElement;
    hero.addEventListener('pointermove', function (e) { var r = net.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
    hero.addEventListener('pointerleave', function () { mouse.x = mouse.y = -9999; });
    if (reduce) { running = true; frame(); running = false; return; }
    onVisible(net, function (vis) { var was = running; running = vis; if (vis && !was) requestAnimationFrame(frame); });
    requestAnimationFrame(frame);
  })();

  // ---------------- inclinação 3D, holofote e botões magnéticos ----------------
  if (finePointer && !reduce) {
    var heroTilt = $('[data-hero-tilt]');
    if (heroTilt) {
      var heroSec = heroTilt.closest('section');
      heroSec.addEventListener('pointermove', function (e) {
        var r = heroTilt.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / r.width, y = (e.clientY - r.top - r.height / 2) / r.height;
        heroTilt.style.transform = 'perspective(900px) rotateY(' + (x * 14) + 'deg) rotateX(' + (-y * 14) + 'deg)';
      });
      heroSec.addEventListener('pointerleave', function () { heroTilt.style.transform = ''; });
    }
    $$('[data-tilt]').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        el.style.transform = 'perspective(1100px) rotateY(' + (x * 6) + 'deg) rotateX(' + (-y * 6) + 'deg) translateY(-4px)';
      });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
    $$('.tech-card, .especialidades-box, .lab-card').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
    $$('.btn-primary-custom, .btn-outline-custom, .btn-contato button, .btn-submit-main').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
        el.style.transform = 'translate(' + x * 0.18 + 'px,' + y * 0.28 + 'px)';
      });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
    // cursor
    var glow = document.createElement('div'), dot = document.createElement('div');
    glow.className = 'cursor-glow'; dot.className = 'cursor-dot';
    document.body.appendChild(glow); document.body.appendChild(dot);
    var gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy;
    addEventListener('pointermove', function (e) { tx = e.clientX; ty = e.clientY; dot.style.transform = 'translate(' + tx + 'px,' + ty + 'px)'; });
    document.addEventListener('pointerover', function (e) { dot.classList.toggle('is-hover', !!e.target.closest('a, button, [data-tilt], input, textarea, canvas')); });
    (function follow() { gx += (tx - gx) * 0.08; gy += (ty - gy) * 0.08; glow.style.transform = 'translate(' + gx + 'px,' + gy + 'px)'; requestAnimationFrame(follow); })();
  }

  // ---------------- prévias vivas do laboratório ----------------
  function liveCanvas(cv, draw) {
    var ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W, H, vis = false, t0 = performance.now();
    function size() { var r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); addEventListener('resize', size);
    function loop(t) { if (!vis) return; draw(ctx, W, H, t - t0); requestAnimationFrame(loop); }
    onVisible(cv, function (v) { var was = vis; vis = v; if (v && !was) requestAnimationFrame(loop); });
    if (reduce) { vis = false; draw(ctx, W, H, 999999); }
  }

  // RotaLab: usa o motor de verdade para gerar os quadros e anima em loop
  var cvR = $('[data-preview="rotas"]');
  if (cvR && window.RotaEngine) (function () {
    var COLORS = ['#ffa500', '#00ff88', '#38bdf8', '#f472b6', '#a78bfa', '#facc15'];
    var seed = 7, pts, frames, fi, last = 0, hold = 0;
    function newRun() {
      pts = RotaEngine.scenario(26, seed++, 100, 46);
      var base = RotaEngine.baseline(pts, 1300), opt = RotaEngine.optimize(pts, 1300);
      frames = [{ routes: base.routes, total: base.total, label: 'vizinho mais próximo' }].concat(opt.frames.map(function (f) { return { routes: f.routes, total: f.total, label: f.phase }; }));
      fi = 0; hold = 0;
    }
    newRun();
    var names = { savings: 'Clarke & Wright', '2opt': '2-opt', relocate: 'realocação', swap: 'troca', done: 'otimizado', nn: 'vizinho mais próximo' };
    liveCanvas(cvR, function (ctx, W, H, t) {
      if (t - last > 380) { last = t; if (fi < frames.length - 1) fi++; else if (++hold > 6) newRun(); }
      var f = frames[fi], pad = 16, sx = (W - pad * 2) / 100, sy = (H - pad * 2 - 46) / 46;
      function X(p) { return pad + p.x * sx; } function Y(p) { return pad + 26 + p.y * sy; }
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,.035)';
      for (var gx = 0; gx < W; gx += 24) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (var gy = 0; gy < H; gy += 24) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
      f.routes.forEach(function (r, i) {
        ctx.beginPath(); ctx.moveTo(X(pts[0]), Y(pts[0]));
        r.forEach(function (v) { ctx.lineTo(X(pts[v]), Y(pts[v])); }); ctx.lineTo(X(pts[0]), Y(pts[0]));
        ctx.strokeStyle = COLORS[i % COLORS.length]; ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t / 40; ctx.stroke();
      });
      ctx.setLineDash([]);
      for (var i = 1; i < pts.length; i++) { ctx.beginPath(); ctx.arc(X(pts[i]), Y(pts[i]), 3.2, 0, 7); ctx.fillStyle = '#0a0b0e'; ctx.fill(); ctx.strokeStyle = '#d6d6dc'; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.fillStyle = '#ffa500'; ctx.fillRect(X(pts[0]) - 6, Y(pts[0]) - 6, 12, 12);
      ctx.font = '600 11px JetBrains Mono, monospace'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffbe3d';
      ctx.fillText(f.total.toFixed(1) + ' km · ' + (names[f.label] || f.label), 14, H - 12);
    });
  })();

  // CalcJS: uma mudança se propaga pelas células em cascata
  var pvS = $('[data-preview="planilha"]');
  if (pvS) (function () {
    var rows = [['Horas', 40, 'h'], ['Valor/hora', 120, 'brl'], ['Subtotal', '=A*B', 'brl'], ['Imposto 5%', '=C*0,05', 'brl'], ['Total', '=C+D', 'brl']];
    pvS.innerHTML = '<table><tr><th></th><th>A</th><th>B</th></tr>' + rows.map(function (r, i) { return '<tr><th>' + (i + 1) + '</th><td class="t">' + r[0] + '</td><td data-r="' + i + '"></td></tr>'; }).join('') + '</table><div class="pv-fx"><b>fx</b> <span></span></div>';
    var cells = $$('td[data-r]', pvS), fx = $('.pv-fx span', pvS), hours = 40, rate = 120;
    var fmtB = function (v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
    function paint(changed) {
      var sub = hours * rate, tax = sub * 0.05, vals = [hours + ' h', fmtB(rate), fmtB(sub), fmtB(tax), fmtB(sub + tax)];
      cells.forEach(function (c, i) { c.textContent = vals[i]; c.classList.toggle('f', i >= 2); c.classList.remove('src'); });
      if (changed == null || reduce) return;
      cells[changed].classList.add('src');
      [2, 3, 4].forEach(function (i, k) { var c = cells[i]; c.style.animationDelay = (k * 160 + 120) + 'ms'; c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); });
    }
    paint();
    var step = 0, vis = false;
    onVisible(pvS, function (v) { vis = v; });
    if (!reduce) setInterval(function () {
      if (!vis) return;
      step++;
      if (step % 2) { hours = [32, 48, 56, 40, 64][step % 5]; fx.textContent = 'B1 = ' + hours + '  →  recalcula B3, B4, B5'; paint(0); }
      else { rate = [110, 135, 150, 120][step % 4]; fx.textContent = 'B2 = ' + rate + '  →  recalcula B3, B4, B5'; paint(1); }
    }, 2200);
    fx.textContent = 'B5 = B3 + B4';
  })();

  // CriptoLab: bytes cifrados e o efeito avalanche
  var cvC = $('[data-preview="cripto"]');
  if (cvC) (function () {
    var bytes = [], flips = [], lastSwap = 0, N = 0;
    function regen() { for (var i = 0; i < N; i++) { bytes[i] = (Math.random() * 256) | 0; flips[i] = 1; } }
    liveCanvas(cvC, function (ctx, W, H, t) {
      var cols = Math.max(12, Math.floor((W - 30) / 30)), rows = Math.max(4, Math.floor((H - 70) / 24)), n = cols * rows;
      if (n !== N) { N = n; regen(); }
      if (t - lastSwap > 1600) { lastSwap = t; for (var i = 0; i < N; i++) { if (Math.random() < 0.5) { bytes[i] = (Math.random() * 256) | 0; flips[i] = 1; } } }
      ctx.clearRect(0, 0, W, H);
      ctx.font = '12px JetBrains Mono, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var cw = (W - 30) / cols, y0 = 52;
      for (i = 0; i < N; i++) {
        var c = i % cols, r = (i / cols) | 0, f = flips[i];
        ctx.fillStyle = f > 0.05 ? 'rgba(255,165,0,' + (0.15 + f * 0.6) + ')' : 'rgba(255,255,255,.04)';
        ctx.fillRect(15 + c * cw + 2, y0 + r * 24, cw - 4, 20);
        ctx.fillStyle = f > 0.3 ? '#111' : '#9a9aa6';
        ctx.fillText(('0' + bytes[i].toString(16)).slice(-2), 15 + c * cw + cw / 2, y0 + r * 24 + 10);
        flips[i] *= 0.94;
      }
      ctx.textAlign = 'left'; ctx.fillStyle = '#00ff88'; ctx.font = '600 11px JetBrains Mono, monospace';
      ctx.fillText('1 bit muda na entrada → ~50% dos bits mudam na saída', 14, H - 12);
    });
  })();

  // DevFood DB: digita a consulta e mostra o resultado
  var pvD = $('[data-preview="banco"]');
  if (pvD) (function () {
    var pre = $('pre', pvD), tb = $('tbody', pvD), vis = false, busy = false;
    var queries = [
      { sql: 'SELECT restaurante, faturamento\n  FROM vw_desempenho_restaurante\n ORDER BY faturamento DESC LIMIT 3;', rows: [['Kaze Sushi', '11.068,82'], ['Forno da Vila', '8.353,06'], ['Brasa 61 Burger', '6.011,30']] },
      { sql: 'SELECT status, COUNT(*) AS pedidos\n  FROM pedidos\n GROUP BY status ORDER BY 2 DESC LIMIT 3;', rows: [['entregue', '333'], ['cancelado', '14'], ['saiu_entrega', '5']] },
      { sql: "SELECT c.nome, SUM(p.total) AS gasto\n  FROM pedidos p JOIN clientes c ON c.id = p.cliente_id\n WHERE p.status = 'entregue' GROUP BY c.id\n ORDER BY gasto DESC LIMIT 3;", rows: [['Bruno Teixeira', '2.767,82'], ['Thiago Barros', '2.654,51'], ['João Pedro Silva', '2.502,42']] }
    ];
    var qi = 0;
    function hl(s) { return s.replace(/[<>&]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]; }).replace(/\b(SELECT|FROM|ORDER BY|DESC|LIMIT|GROUP BY|COUNT|SUM|AS|JOIN|ON|WHERE)\b/g, '<span class="k">$1</span>'); }
    function run() {
      if (!vis || busy) return; busy = true;
      var q = queries[qi++ % queries.length], i = 0; tb.innerHTML = '';
      if (reduce) { pre.innerHTML = hl(q.sql); tb.innerHTML = q.rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join(''); busy = false; return; }
      (function type() {
        pre.innerHTML = hl(q.sql.slice(0, i)) + '<span style="color:#00ff88">▌</span>';
        if (i < q.sql.length) { i += 2; return setTimeout(type, 22); }
        pre.innerHTML = hl(q.sql);
        q.rows.forEach(function (r, k) { setTimeout(function () { tb.insertAdjacentHTML('beforeend', '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'); }, 200 + k * 160); });
        setTimeout(function () { busy = false; }, 2600);
      })();
    }
    onVisible(pvD, function (v) { vis = v; if (v) run(); });
    setInterval(run, 4200);
  })();
})();
