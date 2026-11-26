/* RotaLab — motor de roteirização (CVRP: várias rotas com capacidade por veículo)
   Caio Lopes (CL DEV)

   Etapas:
   1. Vizinho mais próximo ........ solução de referência (gulosa)
   2. Clarke & Wright (savings) ... junta rotas pela economia s(i,j) = d(0,i) + d(0,j) - d(i,j)
   3. 2-opt ....................... desfaz cruzamentos dentro de cada rota
   4. Realocação (relocate) ....... move uma parada para outra rota quando cabe e encurta
   5. Troca (swap) ................ troca paradas entre rotas quando cabe e encurta

   Cada melhoria vira um "quadro" para a interface animar. Sem dependências: roda no navegador e no Node. */
(function (root) {
  'use strict';

  function makeDist(pts) {
    var n = pts.length, d = new Float64Array(n * n);
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, v = Math.sqrt(dx * dx + dy * dy);
      d[i * n + j] = v; d[j * n + i] = v;
    }
    return function (a, b) { return d[a * n + b]; };
  }

  function routeLen(r, D) {
    if (!r.length) return 0;
    var s = D(0, r[0]);
    for (var i = 1; i < r.length; i++) s += D(r[i - 1], r[i]);
    return s + D(r[r.length - 1], 0);
  }
  function totalLen(routes, D) { var s = 0; for (var i = 0; i < routes.length; i++) s += routeLen(routes[i], D); return s; }
  function load(r, pts) { var s = 0; for (var i = 0; i < r.length; i++) s += pts[r[i]].demand; return s; }
  function clone(routes) { return routes.map(function (r) { return r.slice(); }); }

  // ---------- 1. Vizinho mais próximo ----------
  function nearestNeighbor(pts, cap, D) {
    var left = {}, count = 0;
    for (var i = 1; i < pts.length; i++) { left[i] = 1; count++; }
    var routes = [];
    while (count > 0) {
      var r = [], cur = 0, used = 0;
      for (;;) {
        var best = -1, bd = Infinity;
        for (var k in left) {
          k = +k;
          if (used + pts[k].demand > cap) continue;
          var dd = D(cur, k);
          if (dd < bd) { bd = dd; best = k; }
        }
        if (best < 0) break;
        r.push(best); used += pts[best].demand; delete left[best]; count--; cur = best;
      }
      if (!r.length) { // parada maior que o caminhão: vai sozinha (fica marcada como excesso)
        var k0 = +Object.keys(left)[0]; r.push(k0); delete left[k0]; count--;
      }
      routes.push(r);
    }
    return routes;
  }

  // ---------- 2. Clarke & Wright ----------
  function clarkeWright(pts, cap, D, emit) {
    var n = pts.length, routes = {}, of = new Int32Array(n), loads = {};
    for (var i = 1; i < n; i++) { routes[i] = [i]; of[i] = i; loads[i] = pts[i].demand; }
    var sav = [];
    for (i = 1; i < n; i++) for (var j = i + 1; j < n; j++) {
      sav.push([D(0, i) + D(0, j) - D(i, j), i, j]);
    }
    sav.sort(function (a, b) { return b[0] - a[0]; });

    function snapshot() { return Object.keys(routes).map(function (k) { return routes[k].slice(); }); }
    var merges = 0, every = Math.max(1, Math.floor(n / 14));

    for (var s = 0; s < sav.length; s++) {
      var sv = sav[s][0], a = sav[s][1], b = sav[s][2];
      if (sv <= 0) break;
      var ra = of[a], rb = of[b];
      if (ra === rb) continue;
      if (loads[ra] + loads[rb] > cap) continue;
      var A = routes[ra], B = routes[rb];
      var aEnd = A[A.length - 1] === a, aStart = A[0] === a;
      var bEnd = B[B.length - 1] === b, bStart = B[0] === b;
      if (!(aEnd || aStart) || !(bEnd || bStart)) continue; // só junta pelas pontas
      var merged;
      if (aEnd && bStart) merged = A.concat(B);
      else if (aStart && bEnd) merged = B.concat(A);
      else if (aEnd && bEnd) merged = A.concat(B.slice().reverse());
      else merged = A.slice().reverse().concat(B); // aStart && bStart
      routes[ra] = merged; loads[ra] += loads[rb];
      delete routes[rb]; delete loads[rb];
      for (var m = 0; m < B.length; m++) of[B[m]] = ra;
      merges++;
      if (emit && merges % every === 0) emit('savings', snapshot(), 'Junta ' + a + '↔' + b + ' (economia ' + sv.toFixed(1) + ' km)', [a, b]);
    }
    return snapshot();
  }

  // ---------- 3. 2-opt dentro da rota ----------
  function twoOpt(routes, D, emit) {
    var improvedAny = true, rounds = 0;
    while (improvedAny && rounds < 50) {
      improvedAny = false; rounds++;
      for (var ri = 0; ri < routes.length; ri++) {
        var r = routes[ri];
        if (r.length < 3) continue;
        var improved = true;
        while (improved) {
          improved = false;
          var path = [0].concat(r, [0]);
          for (var i = 0; i < path.length - 3 && !improved; i++) {
            for (var k = i + 2; k < path.length - 1; k++) {
              var a = path[i], b = path[i + 1], c = path[k], d = path[k + 1];
              var delta = D(a, c) + D(b, d) - D(a, b) - D(c, d);
              if (delta < -1e-9) {
                var seg = path.slice(i + 1, k + 1).reverse();
                path = path.slice(0, i + 1).concat(seg, path.slice(k + 1));
                r = path.slice(1, -1); routes[ri] = r;
                improved = true; improvedAny = true;
                if (emit) emit('2opt', clone(routes), '2-opt na rota ' + (ri + 1) + ': desfaz cruzamento (−' + (-delta).toFixed(1) + ' km)', [b, c]);
                break;
              }
            }
          }
        }
      }
    }
    return routes;
  }

  // ---------- 4. Realocação entre rotas ----------
  function relocate(routes, pts, cap, D, emit) {
    var improved = true, passes = 0;
    while (improved && passes < 30) {
      improved = false; passes++;
      for (var ra = 0; ra < routes.length; ra++) {
        for (var ia = 0; ia < routes[ra].length; ia++) {
          var A = routes[ra], v = A[ia];
          var prev = ia ? A[ia - 1] : 0, next = ia < A.length - 1 ? A[ia + 1] : 0;
          var removeGain = D(prev, v) + D(v, next) - D(prev, next);
          var best = null;
          for (var rb = 0; rb < routes.length; rb++) {
            if (rb === ra) continue;
            var B = routes[rb];
            if (load(B, pts) + pts[v].demand > cap) continue;
            for (var p = 0; p <= B.length; p++) {
              var x = p ? B[p - 1] : 0, y = p < B.length ? B[p] : 0;
              var add = D(x, v) + D(v, y) - D(x, y);
              var delta = add - removeGain;
              if (delta < -1e-9 && (!best || delta < best.delta)) best = { rb: rb, p: p, delta: delta };
            }
          }
          if (best) {
            A.splice(ia, 1);
            routes[best.rb].splice(best.p, 0, v);
            var msg = 'Move a parada ' + v + ' da rota ' + (ra + 1) + ' para a ' + (best.rb + 1) + ' (−' + (-best.delta).toFixed(1) + ' km)';
            if (!A.length) { routes.splice(ra, 1); msg += ' · um veículo a menos'; }
            improved = true;
            if (emit) emit('relocate', clone(routes), msg, [v]);
            break;
          }
        }
        if (improved) break;
      }
    }
    return routes;
  }

  // ---------- 5. Troca entre rotas ----------
  function swap(routes, pts, cap, D, emit) {
    var improved = true, passes = 0;
    while (improved && passes < 30) {
      improved = false; passes++;
      outer:
      for (var ra = 0; ra < routes.length; ra++) {
        for (var rb = ra + 1; rb < routes.length; rb++) {
          var A = routes[ra], B = routes[rb], la = load(A, pts), lb = load(B, pts);
          for (var i = 0; i < A.length; i++) for (var j = 0; j < B.length; j++) {
            var u = A[i], v = B[j];
            if (la - pts[u].demand + pts[v].demand > cap) continue;
            if (lb - pts[v].demand + pts[u].demand > cap) continue;
            var ap = i ? A[i - 1] : 0, an = i < A.length - 1 ? A[i + 1] : 0;
            var bp = j ? B[j - 1] : 0, bn = j < B.length - 1 ? B[j + 1] : 0;
            var delta = D(ap, v) + D(v, an) - D(ap, u) - D(u, an) + D(bp, u) + D(u, bn) - D(bp, v) - D(v, bn);
            if (delta < -1e-9) {
              A[i] = v; B[j] = u; improved = true;
              if (emit) emit('swap', clone(routes), 'Troca ' + u + ' (rota ' + (ra + 1) + ') ↔ ' + v + ' (rota ' + (rb + 1) + ') (−' + (-delta).toFixed(1) + ' km)', [u, v]);
              break outer;
            }
          }
        }
      }
    }
    return routes;
  }

  function localSearch(routes, pts, cap, D, emit) {
    for (var round = 0; round < 4; round++) {
      var before = totalLen(routes, D);
      routes = twoOpt(routes, D, emit);
      routes = relocate(routes, pts, cap, D, emit);
      routes = swap(routes, pts, cap, D, emit);
      if (before - totalLen(routes, D) < 1e-6) break;
    }
    routes = twoOpt(routes, D, emit);
    return routes.filter(function (r) { return r.length; });
  }

  /* Otimização completa, com dois pontos de partida (Clarke & Wright e vizinho mais próximo).
     Fica com o melhor e devolve os quadros dele para animar. */
  function optimize(pts, cap) {
    var D = makeDist(pts);
    var now = function () { return (typeof performance !== 'undefined' ? performance : Date).now(); };
    function run(start) {
      var frames = [];
      function emit(phase, routes, msg, focus) {
        frames.push({ phase: phase, routes: routes, msg: msg, focus: focus || [], total: totalLen(routes, D) });
      }
      var routes;
      if (start === 'cw') {
        routes = clarkeWright(pts, cap, D, emit);
        emit('savings', clone(routes), 'Clarke & Wright terminou: ' + routes.length + ' rotas', []);
      } else {
        routes = nearestNeighbor(pts, cap, D);
        emit('nn', clone(routes), 'Partida pelo vizinho mais próximo: ' + routes.length + ' rotas', []);
      }
      routes = localSearch(routes, pts, cap, D, emit);
      emit('done', clone(routes), 'Otimização concluída', []);
      return { routes: routes, frames: frames, total: totalLen(routes, D), start: start };
    }
    var t0 = now();
    var a = run('cw'), b = run('nn');
    var best = b.total < a.total - 1e-6 ? b : a;
    best.ms = now() - t0;
    best.alt = (best === a ? b : a).total;
    return best;
  }

  function baseline(pts, cap) {
    var D = makeDist(pts), routes = nearestNeighbor(pts, cap, D);
    return { routes: routes, total: totalLen(routes, D) };
  }

  /* Cenário fictício: depósito no centro, clientes espalhados em bairros (clusters) */
  function scenario(n, seed, w, h) {
    var rnd = (root.Lab && root.Lab.rng) ? root.Lab.rng(seed) : (function (s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(seed || 1);
    w = w || 100; h = h || 64;
    var pts = [{ x: w / 2, y: h / 2, demand: 0, name: 'CD' }];
    var hubs = [], nh = 4 + Math.floor(rnd() * 3);
    for (var i = 0; i < nh; i++) hubs.push({ x: 8 + rnd() * (w - 16), y: 6 + rnd() * (h - 12), s: 5 + rnd() * 9 });
    for (i = 0; i < n; i++) {
      var x, y;
      if (rnd() < 0.78) {
        var hb = hubs[Math.floor(rnd() * hubs.length)], a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * hb.s;
        x = hb.x + Math.cos(a) * r; y = hb.y + Math.sin(a) * r;
      } else { x = 3 + rnd() * (w - 6); y = 3 + rnd() * (h - 6); }
      x = Math.max(2, Math.min(w - 2, x)); y = Math.max(2, Math.min(h - 2, y));
      pts.push({ x: x, y: y, demand: Math.round((40 + rnd() * 360) / 10) * 10 });
    }
    return pts;
  }

  root.RotaEngine = {
    makeDist: makeDist, routeLen: routeLen, totalLen: totalLen, load: load,
    nearestNeighbor: nearestNeighbor, clarkeWright: clarkeWright, twoOpt: twoOpt,
    relocate: relocate, swap: swap, optimize: optimize, baseline: baseline, scenario: scenario
  };
  if (typeof module !== 'undefined') module.exports = root.RotaEngine;
})(typeof window !== 'undefined' ? window : globalThis);
