/* CL DEV — apps que funcionam dentro dos celulares da home
   FinPay (Pix com validação e BR Code), DevFood (carrinho, cupons e rastreio com A*),
   ParkSmart (vagas ao vivo e tarifa) e NexusCloud (métricas e benchmark SQLite real). */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function brl(v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function onVisible(el, cb) { if (!('IntersectionObserver' in window)) return cb(true); new IntersectionObserver(function (en) { cb(en[0].isIntersecting); }, { threshold: 0.05 }).observe(el); }

  // relógio real nas barras de status
  function clocks() { var t = hhmm(new Date()); $$('[data-clock]').forEach(function (e) { e.textContent = t; }); }
  clocks(); setInterval(clocks, 15000);

  function phoneApi(card) {
    var phone = $('.phone-mockup', card), screens = $('.app-screens', card);
    return {
      card: card, phone: phone,
      go: function (n) { var b = $('.screen-btn[data-target="' + n + '"]', card); if (b) b.click(); },
      toast: function (msg, bad) {
        var old = $('.app-toast', screens); if (old) old.remove();
        var t = document.createElement('div'); t.className = 'app-toast' + (bad ? ' bad' : '');
        t.innerHTML = '<i class="bi ' + (bad ? 'bi-exclamation-octagon-fill' : 'bi-check-circle-fill') + '"></i><span>' + msg + '</span>';
        screens.appendChild(t);
        setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 300); }, 2600);
      },
      sheet: function (html) {
        var s = document.createElement('div'); s.className = 'app-sheet'; s.innerHTML = '<div class="app-sheet__box">' + html + '</div>';
        screens.appendChild(s);
        s.addEventListener('click', function (e) { if (e.target === s) s.remove(); });
        return s;
      }
    };
  }

  // =====================================================================
  // FINPAY
  // =====================================================================
  var fpCard = $('[data-app="finpay"]');
  if (fpCard) (function () {
    var A = phoneApi(fpCard), KEY = 'finpay-v1';
    var CAT = { assin: ['Assinaturas', '#a78bfa'], compras: ['Compras', '#38bdf8'], comida: ['Alimentação', '#ffa500'], transp: ['Transporte', '#f472b6'], pix: ['Pix enviado', '#facc15'], rec: ['Recebido', '#00ff88'] };
    var ICON = { assin: 'bi-cloud-check', compras: 'bi-bag-check', comida: 'bi-cup-hot', transp: 'bi-car-front', pix: 'bi-lightning-charge', rec: 'bi-arrow-down-left-circle' };
    var DEF = { balance: 14850.9, locked: false, hidden: false, tx: [
      { n: 'Transferência recebida', d: 'Projeto Dev', c: 'rec', v: 3500 },
      { n: 'Google Cloud', d: 'Assinatura', c: 'assin', v: -142 },
      { n: 'Mercado Livre', d: 'Compra no débito', c: 'compras', v: -219.9 },
      { n: 'Restaurante Sabor', d: 'Almoço', c: 'comida', v: -68.4 },
      { n: 'Uber', d: 'Viagem', c: 'transp', v: -32.5 },
      { n: 'Spotify', d: 'Assinatura', c: 'assin', v: -21.9 },
      { n: 'Padaria Central', d: 'Café', c: 'comida', v: -18 }
    ] };
    var S = load(KEY, null); if (!S || typeof S.balance !== 'number' || !Array.isArray(S.tx)) S = JSON.parse(JSON.stringify(DEF));
    function persist() { save(KEY, S); }

    var balEl = $('[data-fp-balance]', fpCard), shown = S.balance;
    function renderBalance(animate) {
      balEl.classList.toggle('hide', S.hidden);
      $('[data-fp-eye] i', fpCard).className = 'bi ' + (S.hidden ? 'bi-eye-slash' : 'bi-eye');
      if (!animate || reduce) { shown = S.balance; balEl.textContent = brl(S.balance); return; }
      var from = shown, to = S.balance, t0 = performance.now();
      (function step(t) { var k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3); shown = from + (to - from) * e; balEl.textContent = brl(shown); if (k < 1) requestAnimationFrame(step); })(t0);
    }
    function txHtml(t) {
      return '<div class="tx-item"><i class="bi ' + ICON[t.c] + '"></i><div><strong>' + esc(t.n) + '</strong><small>' + esc(t.d) + '</small></div><span class="' + (t.v > 0 ? 'pos' : 'neg') + '">' + (t.v > 0 ? '+' : '−') + brl(Math.abs(t.v)) + '</span></div>';
    }
    function renderTx() {
      $('[data-fp-recent]', fpCard).innerHTML = S.tx.slice(0, 3).map(txHtml).join('');
      $('[data-fp-all]', fpCard).innerHTML = S.tx.map(txHtml).join('');
      drawDonut();
    }
    function drawDonut() {
      var cv = $('[data-fp-donut]', fpCard), g = cv.getContext('2d'), sums = {}, total = 0;
      S.tx.forEach(function (t) { if (t.v < 0) { sums[t.c] = (sums[t.c] || 0) - t.v; total -= t.v; } });
      var keys = Object.keys(sums).sort(function (a, b) { return sums[b] - sums[a]; });
      g.clearRect(0, 0, 224, 224);
      var a0 = -Math.PI / 2;
      keys.forEach(function (k) {
        var a1 = a0 + sums[k] / total * Math.PI * 2;
        g.beginPath(); g.arc(112, 112, 92, a0, a1); g.strokeStyle = CAT[k][1]; g.lineWidth = 26; g.stroke(); a0 = a1 + 0.02;
      });
      g.fillStyle = '#fff'; g.font = '700 26px Poppins, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(brl(total).replace(/,\d+$/, ''), 112, 104); g.fillStyle = '#a0a0ab'; g.font = '18px Poppins, sans-serif'; g.fillText('gastos', 112, 134);
      $('[data-fp-legend]', fpCard).innerHTML = keys.map(function (k) { return '<div><i style="background:' + CAT[k][1] + '"></i>' + CAT[k][0] + '<b>' + Math.round(sums[k] / total * 100) + '%</b></div>'; }).join('');
    }
    $('[data-fp-month]', fpCard).textContent = new Date().toLocaleDateString('pt-BR', { month: 'long' }).replace(/^./, function (c) { return c.toUpperCase(); });

    // cartão
    var cardEl = $('[data-fp-card]', fpCard), lockBtn = $('[data-fp-lock]', fpCard);
    function renderLock() { cardEl.classList.toggle('locked', S.locked); lockBtn.classList.toggle('on', S.locked); $('span', lockBtn).textContent = S.locked ? 'Desbloq.' : 'Bloquear'; }
    cardEl.addEventListener('click', function () { if (!S.locked) cardEl.classList.toggle('flip'); else A.toast('Cartão bloqueado. Desbloqueie para ver.', true); });
    lockBtn.addEventListener('click', function () { S.locked = !S.locked; cardEl.classList.remove('flip'); renderLock(); persist(); A.toast(S.locked ? 'Cartão bloqueado para compras' : 'Cartão desbloqueado'); });
    $('[data-fp-eye]', fpCard).addEventListener('click', function () { S.hidden = !S.hidden; renderBalance(false); persist(); });
    $$('[data-fp-go]', fpCard).forEach(function (b) { b.addEventListener('click', function () { A.go(b.dataset.fpGo); if (b.dataset.fpMode) setMode(b.dataset.fpMode); }); });

    // --------- chave Pix: detecção e validação ---------
    function digits(s) { return String(s).replace(/\D/g, ''); }
    function cpfOk(c) {
      if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
      for (var t = 9; t < 11; t++) { var s = 0; for (var i = 0; i < t; i++) s += +c[i] * (t + 1 - i); var d = (s * 10) % 11 % 10; if (d !== +c[t]) return false; }
      return true;
    }
    function cnpjOk(c) {
      if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
      function dv(base) { var w = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], s = 0; for (var i = 0; i < w.length; i++) s += +base[i] * w[i]; var r = s % 11; return r < 2 ? 0 : 11 - r; }
      return dv(c.slice(0, 12)) === +c[12] && dv(c.slice(0, 13)) === +c[13];
    }
    function keyInfo(raw) {
      var v = raw.trim(), d = digits(v);
      if (!v) return { type: '—', ok: false, hint: 'Teste um CPF válido como 529.982.247-25' };
      if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return { type: 'E-mail', ok: true, mask: v.replace(/^(.).*(@.*)$/, '$1•••$2') };
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) return { type: 'Aleatória', ok: true, mask: v.slice(0, 8) + '-••••' };
      if (/^\+/.test(v) || /^\(/.test(v)) {
        var p = d.replace(/^55/, '');
        return p.length === 11 && p[2] === '9' ? { type: 'Celular', ok: true, mask: '(' + p.slice(0, 2) + ') 9••••-' + p.slice(7) } : { type: 'Celular', ok: false, hint: 'Celular precisa de DDD + 9 dígitos' };
      }
      if (/^[\d.\-\/\s]+$/.test(v)) {
        if (d.length === 11) {
          if (cpfOk(d)) return { type: 'CPF', ok: true, mask: '•••.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-••' };
          if (d[2] === '9' && !/[.\-]/.test(v)) return { type: 'Celular', ok: true, mask: '(' + d.slice(0, 2) + ') 9••••-' + d.slice(7) };
          return { type: 'CPF', ok: false, hint: 'Dígitos verificadores do CPF não conferem' };
        }
        if (d.length === 14) return cnpjOk(d) ? { type: 'CNPJ', ok: true, mask: d.slice(0, 2) + '.' + d.slice(2, 5) + '.•••/••••-' + d.slice(12) } : { type: 'CNPJ', ok: false, hint: 'Dígitos verificadores do CNPJ não conferem' };
        return { type: d.length < 11 ? 'CPF?' : 'CNPJ?', ok: false, hint: d.length + ' dígitos: CPF tem 11, CNPJ tem 14' };
      }
      return { type: '?', ok: false, hint: 'Formato não reconhecido' };
    }

    // --------- valor com máscara ---------
    function moneyInput(el, onChange) {
      function set(c) { c = Math.max(0, Math.min(999999999, c)); el.dataset.cents = c; el.value = brl(c / 100); if (onChange) onChange(c / 100); }
      // teclado: cada dígito entra pela direita, como no app do banco (o cursor não importa)
      el.addEventListener('keydown', function (e) {
        var c = +el.dataset.cents || 0;
        if (/^\d$/.test(e.key)) { e.preventDefault(); set(c * 10 + +e.key); }
        else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); set(Math.floor(c / 10)); }
      });
      // colar ou teclado virtual: usa os dígitos do texto
      el.addEventListener('input', function () { set(+digits(el.value).slice(-9) || 0); });
      el.addEventListener('focus', function () { setTimeout(function () { el.setSelectionRange(el.value.length, el.value.length); }, 0); });
      el.dataset.cents = +digits(el.value) || 0;
    }
    var amount = $('[data-fp-amount]', fpCard), keyEl = $('[data-fp-key]', fpCard), review = $('[data-fp-review]', fpCard);
    function validate() {
      var k = keyInfo(keyEl.value), v = (+amount.dataset.cents || 0) / 100, kt = $('[data-fp-keytype]', fpCard), hint = $('[data-fp-keyhint]', fpCard);
      kt.textContent = k.type; kt.className = 'fp-keytype' + (keyEl.value.trim() ? (k.ok ? ' ok' : ' bad') : '');
      keyEl.classList.toggle('ok', k.ok); keyEl.classList.toggle('bad', !k.ok && !!keyEl.value.trim());
      hint.textContent = k.ok ? 'Chave ' + k.type + ' válida · ' + k.mask : k.hint; hint.className = 'app-hint' + (k.ok ? ' ok' : keyEl.value.trim() ? ' bad' : '');
      review.disabled = !(k.ok && v > 0);
      return { k: k, v: v };
    }
    moneyInput(amount, validate);
    keyEl.addEventListener('input', validate);

    function e2eId() {
      var d = new Date(), p = function (n) { return ('0' + n).slice(-2); }, s = '', abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
      for (var i = 0; i < 11; i++) s += abc[Math.floor(Math.random() * abc.length)];
      return 'E' + '18236120' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + s;
    }
    review.addEventListener('click', function () {
      var r = validate(), h = new Date().getHours(), night = h >= 20 || h < 6;
      if (r.v > S.balance) return A.toast('Saldo insuficiente para esse Pix', true);
      if (night && r.v > 1000) return A.toast('Limite noturno do Pix: R$ 1.000,00 entre 20h e 6h', true);
      var desc = $('[data-fp-desc]', fpCard).value.trim();
      var sh = A.sheet('<div class="app-label">Confirme o Pix</div><div style="font-size:24px;font-weight:800">' + brl(r.v) + '</div>' +
        '<div class="tx-item"><i class="bi bi-person-check"></i><div><strong>Chave ' + r.k.type + '</strong><small>' + esc(r.k.mask) + '</small></div><span class="pos">R$ 0,00</span></div>' +
        (desc ? '<p class="app-hint">“' + esc(desc) + '”</p>' : '') +
        '<p class="app-hint">Saldo depois: ' + brl(S.balance - r.v) + (night ? ' · horário noturno' : '') + '</p>' +
        '<button class="app-btn fp-hold" type="button"><span>Segure para confirmar</span></button><button class="app-btn ghost sm" type="button" data-x>Cancelar</button>');
      $('[data-x]', sh).addEventListener('click', function () { sh.remove(); });
      var hold = $('.fp-hold', sh), raf = null, t0 = 0;
      function down(e) { e.preventDefault(); t0 = performance.now(); (function grow(t) { var p = Math.min(1, ((t || performance.now()) - t0) / 900); hold.style.setProperty('--p', p); if (p >= 1) return done(); raf = requestAnimationFrame(grow); })(); }
      function up() { cancelAnimationFrame(raf); if (+hold.style.getPropertyValue('--p') < 1) hold.style.setProperty('--p', 0); }
      hold.addEventListener('pointerdown', down); hold.addEventListener('pointerup', up); hold.addEventListener('pointerleave', up);
      hold.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); done(); } });
      function done() {
        cancelAnimationFrame(raf); hold.removeEventListener('pointerup', up);
        S.balance = Math.round((S.balance - r.v) * 100) / 100;
        S.tx.unshift({ n: 'Pix para ' + r.k.mask, d: desc || 'Pix enviado', c: 'pix', v: -r.v });
        persist(); renderTx(); renderBalance(true);
        var id = e2eId();
        $('.app-sheet__box', sh).innerHTML = '<div class="fp-ok"><div class="check"><i class="bi bi-check-lg"></i></div><h5>Pix enviado!</h5><p class="app-hint">' + brl(r.v) + ' para ' + esc(r.k.mask) + '</p><code>ID ' + id + '</code><button class="app-btn" type="button" data-x>Concluir</button></div>';
        $('[data-x]', sh).addEventListener('click', function () { sh.remove(); A.go(1); });
        amount.value = brl(0); amount.dataset.cents = 0; keyEl.value = ''; $('[data-fp-desc]', fpCard).value = ''; validate();
      }
    });

    // --------- receber: BR Code (EMV) com CRC16 ---------
    function tlv(id, v) { return id + ('0' + v.length).slice(-2) + v; }
    function crc16(s) {
      var crc = 0xFFFF;
      for (var i = 0; i < s.length; i++) {
        crc ^= s.charCodeAt(i) << 8;
        for (var b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
      }
      return ('000' + crc.toString(16).toUpperCase()).slice(-4);
    }
    var PIXKEY = '7d9f0335-8dcc-4054-9bf9-0dbd61d36906', txid = 'CLDEV' + Date.now().toString(36).toUpperCase();
    function brcode(v) {
      var p = tlv('00', '01') + tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', PIXKEY)) + tlv('52', '0000') + tlv('53', '986') +
        (v > 0 ? tlv('54', v.toFixed(2)) : '') + tlv('58', 'BR') + tlv('59', 'CAIO LOPES') + tlv('60', 'SAO PAULO') + tlv('62', tlv('05', txid)) + '6304';
      return p + crc16(p);
    }
    var ramount = $('[data-fp-ramount]', fpCard), codeEl = $('[data-fp-brcode]', fpCard);
    function renderCode() {
      var c = brcode((+ramount.dataset.cents || 0) / 100);
      codeEl.innerHTML = esc(c).replace(/(5303986)/, '<b>$1</b>').replace(/(54\d{2}[\d.]+)/, '<b>$1</b>').replace(/(6304[0-9A-F]{4})$/, '<b>$1</b>');
      codeEl.dataset.code = c;
    }
    moneyInput(ramount, renderCode); renderCode();
    $('[data-fp-copy]', fpCard).addEventListener('click', function () {
      try { navigator.clipboard.writeText(codeEl.dataset.code); A.toast('Código copiado'); } catch (e) { A.toast('Não foi possível copiar', true); }
    });
    $('[data-fp-simulate]', fpCard).addEventListener('click', function () {
      var v = (+ramount.dataset.cents || 0) / 100, btn = this;
      if (!v) return A.toast('Informe um valor', true);
      btn.disabled = true; btn.textContent = 'Aguardando pagamento…';
      setTimeout(function () {
        S.balance = Math.round((S.balance + v) * 100) / 100;
        S.tx.unshift({ n: 'Pix recebido', d: 'Cliente · ' + txid.slice(0, 10), c: 'rec', v: v });
        persist(); renderTx(); renderBalance(true);
        A.toast('Você recebeu ' + brl(v) + ' via Pix');
        var bell = $('[data-fp-bell]', fpCard); bell.className = 'bi bi-bell-fill';
        btn.disabled = false; btn.textContent = 'Simular pagamento recebido';
        txid = 'CLDEV' + Date.now().toString(36).toUpperCase(); renderCode();
      }, 1300);
    });
    function setMode(m) {
      $$('[data-fp-seg] button', fpCard).forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
      $('[data-fp-send]', fpCard).style.display = m === 'send' ? 'flex' : 'none';
      $('[data-fp-receive]', fpCard).style.display = m === 'receive' ? 'flex' : 'none';
    }
    $$('[data-fp-seg] button', fpCard).forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode); }); });

    renderBalance(false); renderLock(); renderTx(); validate();
  })();

  // =====================================================================
  // DEVFOOD
  // =====================================================================
  var dfCard = $('[data-app="devfood"]');
  if (dfCard) (function () {
    var A = phoneApi(dfCard);
    var MENU = [
      { id: 'sup', cat: 'pizza', n: 'Supreme Trufada (G)', d: '★ 4,9 · mussarela, pepperoni, trufa', p: 68.9, i: 'bi-fire' },
      { id: 'qq', cat: 'pizza', n: 'Quatro Queijos', d: '★ 4,8 · gorgonzola e parmesão', p: 62, i: 'bi-circle-half' },
      { id: 'cal', cat: 'pizza', n: 'Calabresa Artesanal', d: '★ 4,7 · cebola roxa e azeitona', p: 54.9, i: 'bi-disc' },
      { id: 'mar', cat: 'pizza', n: 'Margherita', d: '★ 4,9 · fermentação natural 48h', p: 58, i: 'bi-flower1' },
      { id: 'ref', cat: 'bebida', n: 'Refrigerante 2 L', d: 'Gelado', p: 14, i: 'bi-cup-straw' },
      { id: 'suc', cat: 'bebida', n: 'Suco natural 500 ml', d: 'Laranja ou limão', p: 12, i: 'bi-cup' },
      { id: 'agu', cat: 'bebida', n: 'Água com gás', d: '500 ml', p: 6, i: 'bi-droplet' },
      { id: 'cho', cat: 'doce', n: 'Pizza de chocolate (broto)', d: 'Com morango', p: 39.9, i: 'bi-heart' },
      { id: 'pet', cat: 'doce', n: 'Petit gâteau', d: 'Com sorvete', p: 24, i: 'bi-cake2' }
    ];
    var byId = {}; MENU.forEach(function (m) { byId[m.id] = m; });
    var KM = 3.2, cart = {}, cat = 'pizza', coupon = null, order = null, orderNo = 4092;

    function count() { var n = 0; for (var k in cart) n += cart[k]; return n; }
    function totals() {
      var sub = 0, pizzas = [];
      for (var k in cart) { sub += byId[k].p * cart[k]; if (byId[k].cat === 'pizza') for (var q = 0; q < cart[k]; q++) pizzas.push(byId[k].p); }
      var fee = Math.round((4 + 1.2 * KM) * 10) / 10, disc = 0, msg = '';
      if (coupon === 'DEV10') { if (sub >= 50) { disc = Math.round(sub * 10) / 100; msg = '10% de desconto'; } else msg = 'DEV10 vale a partir de R$ 50'; }
      if (coupon === 'FRETEGRATIS') { if (sub >= 80) { disc = fee; msg = 'Entrega grátis'; } else msg = 'FRETEGRATIS vale a partir de R$ 80'; }
      if (coupon === 'PIZZA2') { if (pizzas.length >= 2) { disc = Math.round(Math.min.apply(null, pizzas) * 50) / 100; msg = '50% na pizza mais barata'; } else msg = 'PIZZA2 precisa de 2 pizzas'; }
      return { sub: sub, fee: fee, disc: disc, total: Math.max(0, sub + fee - disc), msg: msg, ok: disc > 0 };
    }
    function renderMenu() {
      $$('[data-df-cats] button', dfCard).forEach(function (b) { b.classList.toggle('on', b.dataset.cat === cat); });
      var items = MENU.filter(function (m) { return m.cat === cat; });
      var html = items.map(function (m) {
        var q = cart[m.id] || 0;
        return '<div class="df-item' + (q ? ' in' : '') + '"><div class="df-ico"><i class="bi ' + m.i + '"></i></div><div><strong>' + m.n + '</strong><small>' + m.d + '</small><span class="price">' + brl(m.p) + '</span></div>' +
          '<button class="df-add" type="button" data-add="' + m.id + '" aria-label="Adicionar ' + m.n + '">+' + (q ? '<span class="q">' + q + '</span>' : '') + '</button></div>';
      }).join('');
      var n = count();
      if (n) html += '<button class="df-bar" type="button" data-df-cartbar><span>Ver carrinho · ' + n + (n === 1 ? ' item' : ' itens') + '</span><span>' + brl(totals().sub) + '</span></button>';
      $('[data-df-menu]', dfCard).innerHTML = html;
      var badge = $('[data-df-badge]', dfCard); badge.hidden = !n; badge.textContent = n;
    }
    function renderCart() {
      var n = count(), box = $('[data-df-cart]', dfCard);
      $('[data-df-count]', dfCard).textContent = n + (n === 1 ? ' item' : ' itens');
      if (!n) { box.innerHTML = '<div class="app-empty"><i class="bi bi-cart-x"></i>Carrinho vazio.<button class="app-btn sm" type="button" data-df-menu-go style="width:auto;padding:8px 14px">Ver cardápio</button></div>'; box.style.cssText = 'display:flex;flex:1'; return; }
      box.style.cssText = 'display:flex;flex-direction:column;gap:8px;flex:1';
      var t = totals();
      box.innerHTML = '<div>' + Object.keys(cart).map(function (k) {
        return '<div class="df-line"><span>' + byId[k].n + '</span><div class="df-qty"><button type="button" data-dec="' + k + '">−</button><b>' + cart[k] + '</b><button type="button" data-inc="' + k + '">+</button></div><strong>' + brl(byId[k].p * cart[k]) + '</strong></div>';
      }).join('') + '</div>' +
        '<div class="df-coupon"><input class="app-input' + (coupon ? (t.ok ? ' ok' : ' bad') : '') + '" data-df-coupon placeholder="Cupom: DEV10, FRETEGRATIS, PIZZA2" value="' + (coupon || '') + '" autocomplete="off"><button class="app-btn sm" type="button" data-df-apply style="width:auto;padding:8px 12px">Aplicar</button></div>' +
        (coupon ? '<p class="app-hint ' + (t.ok ? 'ok' : 'bad') + '">' + t.msg + '</p>' : '') +
        '<div class="df-sum"><div><span>Subtotal</span><span>' + brl(t.sub) + '</span></div><div><span>Entrega (' + KM.toString().replace('.', ',') + ' km)</span><span>' + brl(t.fee) + '</span></div>' +
        (t.disc ? '<div class="disc"><span>Cupom ' + coupon + '</span><span>−' + brl(t.disc) + '</span></div>' : '') +
        '<div class="tot"><span>Total</span><span>' + brl(t.total) + '</span></div></div>' +
        '<button class="app-btn" type="button" data-df-checkout>Finalizar pedido · ' + brl(t.total) + '</button>';
    }
    dfCard.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !dfCard.contains(b)) return;
      if (b.dataset.add) { cart[b.dataset.add] = (cart[b.dataset.add] || 0) + 1; renderMenu(); renderCart(); }
      else if (b.dataset.inc) { cart[b.dataset.inc]++; renderMenu(); renderCart(); }
      else if (b.dataset.dec) { if (--cart[b.dataset.dec] <= 0) delete cart[b.dataset.dec]; renderMenu(); renderCart(); }
      else if (b.dataset.cat) { cat = b.dataset.cat; renderMenu(); }
      else if (b.hasAttribute('data-df-cartbar')) A.go(2);
      else if (b.hasAttribute('data-df-menu-go')) A.go(1);
      else if (b.hasAttribute('data-df-apply')) {
        var v = $('[data-df-coupon]', dfCard).value.trim().toUpperCase();
        coupon = v || null;
        if (coupon && ['DEV10', 'FRETEGRATIS', 'PIZZA2'].indexOf(coupon) < 0) { A.toast('Cupom "' + esc(coupon) + '" não existe', true); coupon = null; }
        renderCart();
      }
      else if (b.hasAttribute('data-df-checkout')) checkout();
      else if (b.dataset.star) { $$('[data-star]', dfCard).forEach(function (s) { s.className = 'bi ' + (+s.dataset.star <= +b.dataset.star ? 'bi-star-fill' : 'bi-star'); }); A.toast('Obrigado pela avaliação de ' + b.dataset.star + ' estrela' + (b.dataset.star > 1 ? 's' : '') + '!'); }
    });
    dfCard.addEventListener('keydown', function (e) { if (e.target.matches('[data-df-coupon]') && e.key === 'Enter') $('[data-df-apply]', dfCard).click(); });

    // --------- mapa e A* ---------
    var GW = 19, GH = 12;
    function buildCity(seed) {
      var rnd = (function (s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(seed);
      var grid = [];
      for (var y = 0; y < GH; y++) { grid.push([]); for (var x = 0; x < GW; x++) grid[y].push(x % 3 === 0 || y % 3 === 0 ? 0 : 1); }
      for (var k = 0; k < 7; k++) { var rx = Math.floor(rnd() * GW), ry = Math.floor(rnd() * GH); if (grid[ry][rx] === 0 && (rx % 3 || ry % 3)) grid[ry][rx] = 2; } // obras
      return grid;
    }
    function astar(grid, s, g) {
      var key = function (p) { return p.y * GW + p.x; }, open = [{ x: s.x, y: s.y, g: 0, f: 0 }], came = {}, gs = {}; gs[key(s)] = 0;
      var h = function (p) { return Math.abs(p.x - g.x) + Math.abs(p.y - g.y); };
      while (open.length) {
        var bi = 0; for (var i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
        var cur = open.splice(bi, 1)[0];
        if (cur.x === g.x && cur.y === g.y) { var path = [cur], k = key(cur); while (came[k]) { path.unshift(came[k]); k = key(came[k]); } return path; }
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          var nx = cur.x + d[0], ny = cur.y + d[1];
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || grid[ny][nx] !== 0) return;
          var nk = ny * GW + nx, ng = gs[key(cur)] + 1;
          if (gs[nk] === undefined || ng < gs[nk]) { gs[nk] = ng; came[nk] = { x: cur.x, y: cur.y }; open.push({ x: nx, y: ny, g: ng, f: ng + h({ x: nx, y: ny }) }); }
        });
      }
      return null;
    }
    function checkout() {
      var t = totals();
      var seed = 7 + orderNo, grid, path, rest = { x: 0, y: 0 }, home = { x: 18, y: 9 };
      for (var tries = 0; tries < 20; tries++) { grid = buildCity(seed + tries * 13); path = astar(grid, rest, home); if (path) break; }
      order = { no: ++orderNo, total: t.total, items: count(), t0: performance.now(), grid: grid, path: path, rest: rest, home: home, delivered: false };
      cart = {}; coupon = null; renderMenu(); renderCart();
      A.go(3); A.toast('Pedido #' + order.no + ' confirmado · pagamento aprovado');
      renderTrack(true);
    }
    var PREP = 6000, RIDE = 14000;
    function stage(el) { if (!order) return -1; if (el < 1200) return 0; if (el < PREP) return 1; if (el < PREP + RIDE) return 2; return 3; }
    function renderTrack(full) {
      var box = $('[data-df-track]', dfCard);
      if (!order) {
        $('[data-df-order]', dfCard).textContent = 'Rastreio'; $('[data-df-status]', dfCard).textContent = '—';
        box.innerHTML = '<div class="app-empty"><i class="bi bi-scooter"></i>Nenhum pedido em andamento.<button class="app-btn sm" type="button" data-df-menu-go style="width:auto;padding:8px 14px">Fazer um pedido</button></div>';
        return;
      }
      if (full) {
        box.innerHTML = '<canvas class="df-map" width="512" height="336"></canvas><div class="df-eta"><span>Chega em</span><b data-eta>25:00</b></div><div class="df-steps">' +
          ['Pedido confirmado', 'Preparando no forno a lenha', 'Saiu para entrega', 'Entregue'].map(function (s, i) { return '<div class="df-step" data-st="' + i + '"><i class="bi ' + ['bi-check-lg', 'bi-fire', 'bi-scooter', 'bi-house-check'][i] + '"></i><span>' + s + '</span><small></small></div>'; }).join('') + '</div>';
        $('[data-df-order]', dfCard).textContent = 'Pedido #' + order.no;
      }
    }
    function tickTrack() {
      if (!order) return;
      var el = performance.now() - order.t0, st = stage(el), box = $('[data-df-track]', dfCard);
      var cv = $('canvas', box); if (!cv) return;
      var labels = ['Confirmado', 'Em preparo', 'Em rota', 'Entregue'];
      $('[data-df-status]', dfCard).textContent = labels[st];
      $$('.df-step', box).forEach(function (s, i) {
        s.classList.toggle('done', i < st || st === 3); s.classList.toggle('now', i === st && st < 3);
        var sm = $('small', s); if (i <= st && !sm.textContent) sm.textContent = hhmm(new Date());
      });
      var totalMs = PREP + RIDE, left = Math.max(0, totalMs - el), demoMin = left / totalMs * 25;
      $('[data-eta]', box).textContent = st === 3 ? 'chegou!' : Math.floor(demoMin) + ':' + ('0' + Math.floor((demoMin % 1) * 60)).slice(-2);
      // desenho
      var g = cv.getContext('2d'), W = 512, H = 336, cw = W / GW, ch = H / GH;
      g.clearRect(0, 0, W, H); g.fillStyle = '#0d0e12'; g.fillRect(0, 0, W, H);
      for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
        var c = order.grid[y][x];
        if (c === 1) { g.fillStyle = (x + y) % 5 === 0 ? 'rgba(0,255,136,.07)' : 'rgba(255,255,255,.06)'; g.beginPath(); if (g.roundRect) g.roundRect(x * cw + 2, y * ch + 2, cw - 4, ch - 4, 4); else g.rect(x * cw + 2, y * ch + 2, cw - 4, ch - 4); g.fill(); }
        else if (c === 2) { g.fillStyle = 'rgba(239,68,68,.35)'; g.fillRect(x * cw + 4, y * ch + 4, cw - 8, ch - 8); g.strokeStyle = '#ef4444'; g.beginPath(); g.moveTo(x * cw + 4, y * ch + 4); g.lineTo(x * cw + cw - 4, y * ch + ch - 4); g.stroke(); }
      }
      var P = order.path, cx = function (p) { return p.x * cw + cw / 2; }, cy = function (p) { return p.y * ch + ch / 2; };
      g.setLineDash([8, 7]); g.lineDashOffset = -el / 40; g.strokeStyle = 'rgba(255,165,0,.85)'; g.lineWidth = 4; g.beginPath();
      P.forEach(function (p, i) { if (i) g.lineTo(cx(p), cy(p)); else g.moveTo(cx(p), cy(p)); }); g.stroke(); g.setLineDash([]);
      function pin(p, color, txt) { g.fillStyle = color; g.beginPath(); g.arc(cx(p), cy(p), 12, 0, 7); g.fill(); g.fillStyle = '#111'; g.font = '700 13px Poppins'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, cx(p), cy(p) + 1); }
      pin(order.rest, '#ffa500', 'R'); pin(order.home, '#38bdf8', 'C');
      var k = st < 2 ? 0 : Math.min(1, (el - PREP) / RIDE), fpos = k * (P.length - 1), i0 = Math.floor(fpos), a = P[i0], b = P[Math.min(P.length - 1, i0 + 1)], u = fpos - i0;
      var rx = cx(a) + (cx(b) - cx(a)) * u, ry = cy(a) + (cy(b) - cy(a)) * u;
      g.shadowColor = '#00ff88'; g.shadowBlur = 18; g.fillStyle = '#00ff88'; g.beginPath(); g.arc(rx, ry, 8, 0, 7); g.fill(); g.shadowBlur = 0;
      g.fillStyle = '#a0a0ab'; g.font = '16px JetBrains Mono'; g.textAlign = 'left'; g.fillText('A*: ' + (P.length - 1) + ' quadras · obras evitadas', 10, H - 12);
      if (st === 3 && !order.delivered) {
        order.delivered = true;
        A.toast('Pedido #' + order.no + ' entregue. Bom apetite!');
        $('.df-steps', box).insertAdjacentHTML('afterend', '<div class="df-eta" style="justify-content:center;gap:6px;font-size:18px">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="bi bi-star" data-star="' + n + '" style="background:none;border:0;color:#ffa500;cursor:pointer;font-size:18px" aria-label="' + n + ' estrelas"></button>'; }).join('') + '</div>');
      }
    }
    var dfVisible = false; onVisible(dfCard, function (v) { dfVisible = v; });
    (function loop() { if (dfVisible) tickTrack(); requestAnimationFrame(loop); })();
    renderMenu(); renderCart(); renderTrack(false);
  })();

  // =====================================================================
  // PARKSMART
  // =====================================================================
  var pkCard = $('[data-app="parksmart"]');
  if (pkCard) (function () {
    var A = phoneApi(pkCard);
    var spots = [], sel = null, dur = 60, ticket = null, hist = [], spent = 0, speed = 60, occ = [];
    ['A', 'B', 'C'].forEach(function (r) { for (var i = 1; i <= 4; i++) spots.push({ id: r + '-0' + i, busy: Math.random() < 0.5 }); });
    function price(min) { if (min <= 30) return 2; return Math.min(18, 3.5 + Math.ceil((min - 60) / 60) * 2.5); }
    function plateOk(p) { p = p.toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(p) ? 'Mercosul' : /^[A-Z]{3}[0-9]{4}$/.test(p) ? 'modelo antigo' : null; }
    function renderGrid(changedId) {
      var free = 0;
      $('[data-pk-grid]', pkCard).innerHTML = spots.map(function (s) {
        var mine = ticket && ticket.spot === s.id, cls = mine ? 'mine' : s.id === sel ? 'sel' : s.busy ? 'busy' : 'free';
        if (!s.busy && !mine) free++;
        return '<button type="button" class="pk-spot ' + cls + (s.id === changedId ? ' changed' : '') + '" data-spot="' + s.id + '"' + (s.busy && !mine ? ' aria-disabled="true"' : '') + '>' + s.id + '<small>' + (mine ? 'sua' : s.busy ? 'ocupada' : 'livre') + '</small></button>';
      }).join('');
      $('[data-pk-free]', pkCard).textContent = free;
      occ.push(12 - free); if (occ.length > 40) occ.shift();
      drawSpark(); renderGo();
    }
    function renderGo() {
      var btn = $('[data-pk-go]', pkCard), p = plateOk($('[data-pk-plate]', pkCard).value);
      $('[data-pk-plate-ok]', pkCard).textContent = p ? '✓ ' + p : 'inválida';
      $('[data-pk-plate]', pkCard).classList.toggle('ok', !!p); $('[data-pk-plate]', pkCard).classList.toggle('bad', !p);
      if (ticket) { btn.disabled = true; btn.textContent = 'Você já tem um ticket ativo'; return; }
      btn.disabled = !(sel && p);
      btn.textContent = sel ? (p ? 'Ativar ticket em ' + sel + ' · ' + brl(price(dur)) : 'Placa inválida') : 'Escolha uma vaga livre';
    }
    pkCard.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !pkCard.contains(b)) return;
      if (b.dataset.spot) {
        var s = spots.filter(function (x) { return x.id === b.dataset.spot; })[0];
        if (ticket && ticket.spot === s.id) { A.go(2); return; }
        if (s.busy) { A.toast('Vaga ' + s.id + ' está ocupada', true); return; }
        sel = sel === s.id ? null : s.id; renderGrid();
      } else if (b.dataset.min) { dur = +b.dataset.min; $$('[data-pk-durs] button', pkCard).forEach(function (x) { x.classList.toggle('on', x === b); }); renderGo(); }
      else if (b.hasAttribute('data-pk-go')) activate();
      else if (b.hasAttribute('data-pk-renew')) renew();
      else if (b.hasAttribute('data-pk-end')) end('Ticket encerrado. Vaga liberada.');
      else if (b.dataset.speed) { speed = +b.dataset.speed; renderTicket(true); }
      else if (b.hasAttribute('data-pk-back')) A.go(1);
    });
    $('[data-pk-plate]', pkCard).addEventListener('input', function () { var p = this.selectionStart; this.value = this.value.toUpperCase(); this.setSelectionRange(p, p); renderGo(); });

    function activate() {
      var s = spots.filter(function (x) { return x.id === sel; })[0];
      if (!s || s.busy) { A.toast('Essa vaga acabou de ser ocupada. Escolha outra.', true); sel = null; renderGrid(); return; }
      var cost = price(dur);
      ticket = { spot: sel, plate: $('[data-pk-plate]', pkCard).value.toUpperCase(), min: dur, used: 0, paid: cost, start: new Date() };
      s.busy = true; sel = null; spent += cost;
      hist.unshift({ spot: ticket.spot, plate: ticket.plate, min: dur, v: cost, at: hhmm(new Date()) });
      renderGrid(); renderHist(); renderTicket(true);
      $('[data-pk-badge]', pkCard).hidden = false;
      A.go(2); A.toast('Ticket ativo na vaga ' + ticket.spot + ' · ' + brl(cost));
    }
    function renew() {
      if (!ticket) return;
      var before = price(ticket.min), after = price(ticket.min + 60), extra = Math.max(0, after - before);
      ticket.min += 60; ticket.paid += extra; spent += extra;
      hist.unshift({ spot: ticket.spot, plate: ticket.plate, min: 60, v: extra, at: hhmm(new Date()), renew: true });
      renderHist(); renderTicket(true);
      A.toast(extra ? '+1 hora · ' + brl(extra) : '+1 hora sem custo: teto diário atingido');
    }
    function end(msg, bad) {
      if (!ticket) return;
      var s = spots.filter(function (x) { return x.id === ticket.spot; })[0]; if (s) s.busy = false;
      ticket = null; $('[data-pk-badge]', pkCard).hidden = true;
      renderGrid(); renderTicket(true); A.toast(msg, bad);
    }
    function renderTicket(full) {
      var box = $('[data-pk-ticket]', pkCard);
      if (!ticket) {
        $('[data-pk-spot]', pkCard).textContent = '—';
        box.innerHTML = '<div class="app-empty"><i class="bi bi-p-circle"></i>Nenhum ticket ativo.<button class="app-btn sm" type="button" data-pk-back style="width:auto;padding:8px 14px">Escolher vaga</button></div>';
        return;
      }
      $('[data-pk-spot]', pkCard).textContent = 'Vaga ' + ticket.spot;
      if (full || !$('.pk-ring', box)) {
        var ends = new Date(ticket.start.getTime() + ticket.min * 60000);
        box.innerHTML = '<div class="pk-ring"><svg viewBox="0 0 160 160"><circle class="bg" cx="80" cy="80" r="70"/><circle class="fg" cx="80" cy="80" r="70" stroke-dasharray="439.8" stroke-dashoffset="0"/></svg><div class="txt"><small>tempo restante</small><b data-left>--:--</b><small>expira às ' + hhmm(ends) + '</small></div></div>' +
          '<div class="pk-meta"><div>Placa<b>' + esc(ticket.plate) + '</b></div><div>Pago<b>' + brl(ticket.paid) + '</b></div></div>' +
          '<div class="pk-speed">Demonstração: <button type="button" data-speed="1" class="' + (speed === 1 ? 'on' : '') + '">tempo real</button><button type="button" data-speed="60" class="' + (speed === 60 ? 'on' : '') + '">1 s = 1 min</button></div>' +
          '<button class="app-btn" type="button" data-pk-renew><i class="bi bi-plus-circle"></i> Renovar 1 hora</button><button class="app-btn ghost sm" type="button" data-pk-end>Encerrar e liberar a vaga</button>';
      }
    }
    var lastT = performance.now();
    function tick() {
      var now = performance.now(), dt = (now - lastT) / 1000; lastT = now;
      if (!ticket) return;
      ticket.used += dt * speed / 60; // minutos
      var left = Math.max(0, ticket.min - ticket.used), box = $('[data-pk-ticket]', pkCard), ring = $('.fg', box);
      var l = $('[data-left]', box);
      if (l) { var h = Math.floor(left / 60), m = Math.floor(left % 60), s = Math.floor((left * 60) % 60); l.textContent = (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + s).slice(-2); }
      if (ring) { ring.style.strokeDashoffset = 439.8 * (1 - left / ticket.min); ring.style.stroke = left < 10 ? '#ef4444' : left < 20 ? '#facc15' : '#ffa500'; }
      if (left <= 0) end('Ticket da vaga ' + ticket.spot + ' expirou', true);
    }
    function renderHist() {
      $('[data-pk-spent]', pkCard).textContent = brl(spent);
      $('[data-pk-hist]', pkCard).innerHTML = hist.length ? hist.slice(0, 6).map(function (h) {
        return '<div class="tx-item"><i class="bi ' + (h.renew ? 'bi-arrow-repeat' : 'bi-ticket-perforated') + '"></i><div><strong>' + (h.renew ? 'Renovação' : 'Vaga ' + h.spot) + ' · ' + (h.min >= 60 ? h.min / 60 + 'h' : h.min + 'min') + '</strong><small>' + esc(h.plate) + ' · ' + h.at + '</small></div><span>' + brl(h.v) + '</span></div>';
      }).join('') : '<p class="app-hint">Nenhum ticket ainda.</p>';
    }
    function drawSpark() {
      var cv = $('[data-pk-spark]', pkCard), g = cv.getContext('2d'), W = 512, H = 108;
      g.clearRect(0, 0, W, H);
      if (occ.length < 2) return;
      var X = function (i) { return i / (occ.length - 1) * (W - 8) + 4; }, Y = function (v) { return H - 8 - v / 12 * (H - 16); };
      var grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, 'rgba(255,165,0,.4)'); grd.addColorStop(1, 'rgba(255,165,0,0)');
      g.beginPath(); occ.forEach(function (v, i) { if (i) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); }); g.lineTo(X(occ.length - 1), H); g.lineTo(X(0), H); g.fillStyle = grd; g.fill();
      g.beginPath(); occ.forEach(function (v, i) { if (i) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); }); g.strokeStyle = '#ffa500'; g.lineWidth = 4; g.stroke();
    }
    var pkVisible = false; onVisible(pkCard, function (v) { pkVisible = v; });
    setInterval(function () {
      if (!pkVisible || reduce) return;
      var cands = spots.filter(function (s) { return s.id !== sel && !(ticket && ticket.spot === s.id); });
      var s = cands[Math.floor(Math.random() * cands.length)];
      var busyCount = spots.filter(function (x) { return x.busy; }).length;
      if (s.busy && busyCount > 3) s.busy = false; else if (!s.busy && busyCount < 10) s.busy = true; else return;
      renderGrid(s.id);
    }, 2600);
    setInterval(tick, 250);
    renderGrid(); renderTicket(true); renderHist();
  })();

  // =====================================================================
  // NEXUSCLOUD
  // =====================================================================
  var nxCard = $('[data-app="nexus"]');
  if (nxCard) (function () {
    var A = phoneApi(nxCard);
    var qps = [], lat = [], cpuV = 38, spikeUntil = 0, replicas = 2, hot = 0, cool = 0;
    var nodes = [{ n: 'db-primary', r: 'escrita' }, { n: 'replica-1', r: 'leitura' }, { n: 'replica-2', r: 'leitura' }];
    for (var i = 0; i < 60; i++) { qps.push(1300 + Math.random() * 200); lat.push(14 + Math.random() * 4); }
    function renderNodes() {
      $('[data-nx-nodes]', nxCard).innerHTML = nodes.map(function (n, i) {
        var warn = cpuV > 85 && i > 0;
        return '<div class="nx-node' + (warn ? ' warn' : '') + '"><i></i><span>' + n.n + ' <small>' + n.r + '</small></span><small>' + (i === 0 ? 'lag 0 ms' : 'lag ' + Math.round(warn ? 40 + Math.random() * 60 : 2 + Math.random() * 6) + ' ms') + '</small></div>';
      }).join('');
    }
    function step() {
      var now = Date.now(), spike = now < spikeUntil;
      var base = spike ? 4200 : 1400, last = qps[qps.length - 1];
      var q = last + (base - last) * 0.18 + (Math.random() - 0.5) * (spike ? 500 : 160);
      qps.push(Math.max(200, q)); qps.shift();
      var load = q / (replicas * 1000);
      cpuV += ((Math.min(98, load * 55)) - cpuV) * 0.25 + (Math.random() - 0.5) * 3;
      var l = 9 + Math.pow(load, 2.2) * 4 + Math.random() * 2;
      lat.push(l); lat.shift();
      if (cpuV > 82) hot++; else hot = 0;
      if (!spike && cpuV < 45) cool++; else cool = 0;
      if (hot >= 3 && replicas < 4) { replicas++; nodes.push({ n: 'replica-' + replicas, r: 'autoescala' }); hot = 0; A.toast('Autoescala: replica-' + replicas + ' adicionada'); }
      if (cool >= 12 && replicas > 2) { nodes.pop(); replicas--; cool = 0; A.toast('Carga normal: réplica extra desligada'); }
      $('[data-nx-qps]', nxCard).textContent = Math.round(q).toLocaleString('pt-BR');
      $('[data-nx-lat]', nxCard).textContent = l.toFixed(0) + ' ms';
      $('[data-nx-cpu]', nxCard).textContent = Math.round(cpuV) + '%';
      $('[data-nx-cpu]', nxCard).style.color = cpuV > 80 ? '#ef4444' : cpuV > 60 ? '#facc15' : '';
      renderNodes(); draw();
    }
    function draw() {
      var cv = $('[data-nx-chart]', nxCard), g = cv.getContext('2d'), W = 512, H = 176;
      g.clearRect(0, 0, W, H);
      g.strokeStyle = 'rgba(255,255,255,.05)'; for (var y = 0; y < H; y += 44) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      var mq = 5000, X = function (i) { return i / 59 * W; };
      var grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, 'rgba(255,165,0,.35)'); grd.addColorStop(1, 'rgba(255,165,0,0)');
      g.beginPath(); qps.forEach(function (v, i) { var yy = H - v / mq * (H - 10); if (i) g.lineTo(X(i), yy); else g.moveTo(X(i), yy); }); g.lineTo(W, H); g.lineTo(0, H); g.fillStyle = grd; g.fill();
      g.beginPath(); qps.forEach(function (v, i) { var yy = H - v / mq * (H - 10); if (i) g.lineTo(X(i), yy); else g.moveTo(X(i), yy); }); g.strokeStyle = '#ffa500'; g.lineWidth = 3; g.stroke();
      g.beginPath(); lat.forEach(function (v, i) { var yy = H - Math.min(v, 120) / 120 * (H - 10); if (i) g.lineTo(X(i), yy); else g.moveTo(X(i), yy); }); g.strokeStyle = '#00ff88'; g.lineWidth = 2; g.stroke();
      g.font = '18px JetBrains Mono'; g.fillStyle = '#ffa500'; g.fillText('QPS', 10, 22); g.fillStyle = '#00ff88'; g.fillText('latência', 64, 22);
    }
    $('[data-nx-spike]', nxCard).addEventListener('click', function () { spikeUntil = Date.now() + 9000; A.toast('Pico de acesso: 3x mais consultas', true); });
    var nxVisible = false; onVisible(nxCard, function (v) { nxVisible = v; });
    setInterval(function () { if (nxVisible) step(); }, 600);
    step();

    // --------- benchmark real com SQLite (WebAssembly) ---------
    var chat = $('[data-nx-chat]', nxCard), runBtn = $('[data-nx-run]', nxCard), SQLp = null;
    function bubble(html, who) { var d = document.createElement('div'); d.className = 'chat-bubble ' + (who || 'ai'); d.innerHTML = html; chat.appendChild(d); var sc = chat.closest('.app-screen'); sc.scrollTop = sc.scrollHeight; return d; }
    function loadSql() {
      if (SQLp) return SQLp;
      SQLp = new Promise(function (res, rej) {
        function init() { window.initSqlJs({ locateFile: function (f) { return 'vendor/' + f; } }).then(res, rej); }
        if (window.initSqlJs) return init();
        var s = document.createElement('script'); s.src = 'vendor/sql-wasm.js'; s.onload = init; s.onerror = function () { rej(new Error('não carregou o sql-wasm.js')); }; document.head.appendChild(s);
      });
      return SQLp;
    }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function timeQuery(db, sql, runs) { var t0 = performance.now(); for (var i = 0; i < runs; i++) db.exec(sql); return (performance.now() - t0) / runs; }
    function plan(db, sql) { var r = db.exec('EXPLAIN QUERY PLAN ' + sql); return r.length ? r[0].values.map(function (v) { return v[3]; }).join(' · ') : ''; }
    runBtn.addEventListener('click', async function () {
      runBtn.disabled = true; runBtn.innerHTML = '<i class="bi bi-hourglass-split"></i> Rodando…';
      $('[data-nx-bars]', nxCard).hidden = true;
      $$('.chat-bubble', chat).slice(2).forEach(function (b) { b.remove(); });
      try {
        var b = bubble('Carregando o SQLite compilado para WebAssembly…');
        var SQL = await loadSql(); var db = new SQL.Database();
        b.innerHTML = '<b>SQLite pronto.</b> Gerando a tabela <code>pedidos</code> com 200.000 linhas…';
        await wait(60);
        var t0 = performance.now();
        db.exec("CREATE TABLE pedidos (id INTEGER PRIMARY KEY, cliente_id INTEGER, valor REAL, criado_em TEXT);" +
          "WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 200000) " +
          "INSERT INTO pedidos (cliente_id, valor, criado_em) SELECT abs(random()) % 5000, round(abs(random()) % 50000 / 100.0, 2), date('2026-01-01', '+' || (n % 330) || ' days') FROM seq;");
        var tIns = performance.now() - t0;
        var cli = 1 + Math.floor(Math.random() * 4999);
        var Q = 'SELECT COUNT(*), ROUND(SUM(valor), 2) FROM pedidos WHERE cliente_id = ' + cli;
        var res = db.exec(Q)[0].values[0];
        b.innerHTML = '<b>200.000 linhas</b> criadas em ' + tIns.toFixed(0) + ' ms. Agora meço a consulta do cliente ' + cli + ':<span class="nx-plan">' + esc(Q) + '</span>';
        await wait(80);
        var t1 = timeQuery(db, Q, 5), p1 = plan(db, Q);
        bubble('Sem índice: <b>' + t1.toFixed(2) + ' ms</b> por consulta. O plano mostra que o banco lê a tabela inteira:<span class="nx-plan">' + esc(p1) + '</span>');
        await wait(80);
        t0 = performance.now(); db.exec('CREATE INDEX idx_pedidos_cliente ON pedidos (cliente_id)'); var tIdx = performance.now() - t0;
        var t2 = timeQuery(db, Q, 20), p2 = plan(db, Q);
        var x = t1 / Math.max(t2, 0.001);
        bubble('Criei <code>idx_pedidos_cliente</code> em ' + tIdx.toFixed(0) + ' ms. Com índice: <b>' + t2.toFixed(3) + ' ms</b>, cerca de <b>' + (x >= 10 ? Math.round(x) : x.toFixed(1)) + 'x mais rápido</b>. Resultado: ' + res[0] + ' pedidos, ' + brl(res[1] || 0) + '.<span class="nx-plan">' + esc(p2) + '</span>');
        $('[data-nx-bars]', nxCard).hidden = false;
        $('[data-nx-t1]', nxCard).textContent = t1.toFixed(2) + ' ms'; $('[data-nx-t2]', nxCard).textContent = t2.toFixed(3) + ' ms';
        requestAnimationFrame(function () { $('[data-nx-b1]', nxCard).style.width = '100%'; $('[data-nx-b2]', nxCard).style.width = Math.max(2, t2 / t1 * 100) + '%'; });
        var sc = chat.closest('.app-screen'); setTimeout(function () { sc.scrollTop = sc.scrollHeight; }, 50);
        db.close();
        $('[data-nx-dbstate]', nxCard).textContent = 'medido';
      } catch (e) {
        bubble('Não consegui rodar o banco aqui: ' + esc(e.message) + '. Abra o site por um servidor (http) para o WebAssembly carregar.');
      }
      runBtn.disabled = false; runBtn.innerHTML = '<i class="bi bi-arrow-repeat"></i> Rodar de novo';
    });

    // --------- tarefas ---------
    var TK = 'nexus-tasks-v1', tasks = load(TK, null);
    if (!Array.isArray(tasks)) tasks = [{ t: 'Modelagem de dados', a: 'Banco SQL', d: true }, { t: 'Design system mobile', a: 'Front-end', d: true }, { t: 'API de pagamentos', a: 'Back-end', d: false }, { t: 'Auditoria de segurança', a: 'SecOps', d: false }, { t: 'Testes de carga', a: 'Infra', d: false }];
    function renderTasks() {
      var done = tasks.filter(function (t) { return t.d; }).length, pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
      $('[data-nx-pct]', nxCard).textContent = pct + '%'; $('[data-nx-bar]', nxCard).style.width = pct + '%';
      $('[data-nx-tasks]', nxCard).innerHTML = tasks.map(function (t, i) {
        return '<label class="nx-task' + (t.d ? ' done' : '') + '"><input type="checkbox" data-i="' + i + '"' + (t.d ? ' checked' : '') + '><span>' + esc(t.t) + ' <small>' + esc(t.a) + '</small></span><button type="button" class="del" data-del="' + i + '" aria-label="Apagar tarefa"><i class="bi bi-x-lg"></i></button></label>';
      }).join('');
      save(TK, tasks);
    }
    $('[data-nx-tasks]', nxCard).addEventListener('change', function (e) { var i = e.target.dataset.i; if (i == null) return; tasks[i].d = e.target.checked; renderTasks(); if (tasks.every(function (t) { return t.d; })) A.toast('Sprint concluída!'); });
    $('[data-nx-tasks]', nxCard).addEventListener('click', function (e) { var b = e.target.closest('[data-del]'); if (!b) return; e.preventDefault(); tasks.splice(+b.dataset.del, 1); renderTasks(); });
    function addTask() { var inp = $('[data-nx-new]', nxCard), v = inp.value.trim(); if (!v) return; tasks.push({ t: v, a: 'Nova', d: false }); inp.value = ''; renderTasks(); }
    $('[data-nx-add]', nxCard).addEventListener('click', addTask);
    $('[data-nx-new]', nxCard).addEventListener('keydown', function (e) { if (e.key === 'Enter') addTask(); });
    renderTasks();
  })();
})();
