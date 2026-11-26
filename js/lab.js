/* Base das páginas do laboratório — Caio Lopes (CL DEV)
   Menu no celular, barra de rolagem, elementos que surgem ao rolar e avisos (toast). */
(function (root) {
  'use strict';

  var Lab = {};

  Lab.$ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  Lab.$$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  Lab.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  Lab.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Gerador pseudoaleatório com semente (mulberry32): mesma semente, mesmo cenário
  Lab.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  Lab.fmt = function (n, dec) {
    return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  };

  Lab.toast = function (msg, type) {
    var box = Lab.$('.lab-toasts');
    if (!box) { box = document.createElement('div'); box.className = 'lab-toasts'; document.body.appendChild(box); }
    var icon = type === 'ok' ? 'bi-check-circle-fill' : type === 'bad' ? 'bi-x-octagon-fill' : 'bi-info-circle-fill';
    var el = document.createElement('div');
    el.className = 'lab-toast ' + (type || '');
    el.setAttribute('role', 'status');
    el.innerHTML = '<i class="bi ' + icon + '"></i><span>' + Lab.esc(msg) + '</span>';
    box.appendChild(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 320); }, 3200);
  };

  // Abas genéricas: [data-tabs] contendo .lab-tab[data-tab] e .lab-pane[data-pane]
  Lab.tabs = function (rootEl, onChange) {
    var tabs = Lab.$$('.lab-tab', rootEl);
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        var id = t.getAttribute('data-tab');
        tabs.forEach(function (x) { x.classList.toggle('is-on', x === t); x.setAttribute('aria-selected', String(x === t)); });
        Lab.$$('.lab-pane', rootEl).forEach(function (p) { p.classList.toggle('is-on', p.getAttribute('data-pane') === id); });
        if (onChange) onChange(id);
      });
    });
  };

  function boot() {
    // Menu mobile
    var menu = document.getElementById('menu-mobile');
    ['btn-menu', 'btn-fechar', 'overlay-menu'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && menu) el.addEventListener('click', function () { menu.classList.toggle('abrir-menu'); });
    });
    Lab.$$('.menu-mobile nav a').forEach(function (a) {
      a.addEventListener('click', function () { menu.classList.remove('abrir-menu'); });
    });

    // Barra de progresso da rolagem
    var bar = document.createElement('div');
    bar.className = 'scroll-progress';
    document.body.appendChild(bar);
    var ticking = false;
    function onScroll() {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () {
        var h = document.documentElement.scrollHeight - innerHeight;
        bar.style.transform = 'scaleX(' + (h > 0 ? scrollY / h : 0) + ')';
        ticking = false;
      });
    }
    addEventListener('scroll', onScroll, { passive: true }); onScroll();

    // Surgir ao rolar
    var items = Lab.$$('[data-reveal]');
    if (!('IntersectionObserver' in window) || Lab.reduceMotion) {
      items.forEach(function (e) { e.classList.add('is-in'); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
      items.forEach(function (e) { io.observe(e); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  root.Lab = Lab;
})(window);
