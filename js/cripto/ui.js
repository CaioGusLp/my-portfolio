/* CriptoLab — criptografia real com a Web Crypto API · Caio Lopes (CL DEV)
   Nada sai do navegador: as chaves são geradas e usadas localmente. */
(function () {
  'use strict';
  var $ = Lab.$, $$ = Lab.$$, esc = Lab.esc, subtle = window.crypto && window.crypto.subtle;
  var enc = new TextEncoder(), dec = new TextDecoder();

  if (!subtle) {
    $('#cl-app').insertAdjacentHTML('afterbegin', '<p class="cl-warn">A Web Crypto API precisa de HTTPS (ou localhost). Abra esta página por um endereço seguro.</p>');
    return;
  }

  // ---------- utilidades ----------
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function b64(buf) { var s = '', u = new Uint8Array(buf); for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function b64url(buf) { return b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return unb64(s); }
  function rand(n) { var u = new Uint8Array(n); crypto.getRandomValues(u); return u; }
  function now() { return performance.now(); }
  function hexGrid(el, bytes, cls) {
    var u = new Uint8Array(bytes), h = '';
    for (var i = 0; i < Math.min(u.length, 96); i++) h += '<span class="' + (cls ? cls(i) : '') + '" style="--i:' + i + '">' + ('0' + u[i].toString(16)).slice(-2) + '</span>';
    if (u.length > 96) h += '<em>+' + (u.length - 96) + ' bytes</em>';
    el.innerHTML = h;
  }

  // =====================================================================
  // 1. COFRE: AES-256-GCM com chave derivada da senha (PBKDF2-SHA256)
  // =====================================================================
  var ITER = 600000; // recomendação OWASP para PBKDF2-HMAC-SHA256
  async function deriveKey(pass, salt) {
    var base = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  var vault = { msg: $('#cv-msg'), pass: $('#cv-pass'), out: $('#cv-out'), info: $('#cv-info'), grid: $('#cv-grid'), steps: $('#cv-steps') };

  function vaultStep(n, text) {
    $$('li', vault.steps).forEach(function (li, i) { li.classList.toggle('is-done', i < n); li.classList.toggle('is-run', i === n); });
    if (text) vault.info.textContent = text;
  }
  $('#cv-enc').addEventListener('click', async function () {
    var msg = vault.msg.value, pass = vault.pass.value;
    if (!msg || !pass) { Lab.toast('Escreva a mensagem e a senha', 'bad'); return; }
    var btn = this; btn.disabled = true;
    try {
      vaultStep(0, 'Gerando sal e vetor de inicialização…');
      var salt = rand(16), iv = rand(12);
      await new Promise(function (r) { setTimeout(r, 250); });
      vaultStep(1, 'Derivando a chave com PBKDF2 (' + ITER.toLocaleString('pt-BR') + ' iterações)…');
      var t0 = now(), key = await deriveKey(pass, salt), tKey = now() - t0;
      vaultStep(2, 'Cifrando com AES-256-GCM…');
      var ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(msg));
      var pkg = 'CL1.' + b64(salt) + '.' + b64(iv) + '.' + b64(ct);
      vault.out.value = pkg; vault.out.classList.remove('is-bad'); vault.out.classList.add('is-ok');
      vaultStep(3);
      vault.info.innerHTML = 'Chave derivada em <b>' + tKey.toFixed(0) + ' ms</b>. ' + enc.encode(msg).length + ' bytes de texto viraram ' + new Uint8Array(ct).length + ' bytes (os 16 finais são a etiqueta de autenticação).';
      var n = new Uint8Array(ct).length;
      hexGrid(vault.grid, ct, function (i) { return i >= n - 16 ? 'tag' : ''; });
      Lab.toast('Mensagem cifrada', 'ok');
    } catch (e) { Lab.toast('Erro: ' + e.message, 'bad'); }
    btn.disabled = false;
  });
  $('#cv-dec').addEventListener('click', async function () {
    var pkg = vault.out.value.trim(), pass = $('#cv-pass2').value || vault.pass.value;
    var parts = pkg.split('.');
    if (parts.length !== 4 || parts[0] !== 'CL1') { Lab.toast('Pacote inválido. Formato: CL1.sal.iv.cifra', 'bad'); return; }
    var btn = this; btn.disabled = true;
    try {
      var salt = unb64(parts[1]), iv = unb64(parts[2]), ct = unb64(parts[3]);
      vault.info.textContent = 'Derivando a chave e conferindo a etiqueta…';
      var key = await deriveKey(pass, salt);
      var pt = await subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
      $('#cv-plain').textContent = dec.decode(pt);
      $('#cv-plain').className = 'cl-plain ok';
      vault.info.innerHTML = '<span class="ok">Etiqueta GCM válida:</span> a mensagem não foi alterada e a senha confere.';
      Lab.toast('Mensagem decifrada', 'ok');
    } catch (e) {
      $('#cv-plain').textContent = 'Falha na autenticação. Senha errada ou pacote adulterado.';
      $('#cv-plain').className = 'cl-plain bad';
      vault.info.innerHTML = '<span class="bad">O AES-GCM recusou os dados.</span> Ele não devolve texto "quase certo": ou tudo confere, ou nada sai.';
      Lab.toast('Autenticação falhou', 'bad');
    }
    btn.disabled = false;
  });
  $('#cv-tamper').addEventListener('click', function () {
    var parts = vault.out.value.trim().split('.');
    if (parts.length !== 4) { Lab.toast('Cifre uma mensagem primeiro', 'bad'); return; }
    var ct = unb64(parts[3]), pos = Math.floor(Math.random() * ct.length);
    ct[pos] ^= 1 << Math.floor(Math.random() * 8);
    parts[3] = b64(ct); vault.out.value = parts.join('.');
    vault.out.classList.remove('is-ok'); vault.out.classList.add('is-bad');
    hexGrid(vault.grid, ct, function (i) { return i === pos ? 'flip' : i >= ct.length - 16 ? 'tag' : ''; });
    vault.info.innerHTML = 'Um bit do byte <b>' + pos + '</b> foi invertido. Tente decifrar agora.';
    Lab.toast('1 bit adulterado no byte ' + pos);
  });

  // =====================================================================
  // 2. TROCA DE CHAVES: ECDH P-256 + HKDF → AES-GCM entre Alice e Bob
  // =====================================================================
  var X = { alice: null, bob: null, keyA: null, keyB: null };
  async function fingerprint(buf) { return hex(await subtle.digest('SHA-256', buf)).slice(0, 16).match(/.{4}/g).join(' '); }
  async function sessionKey(priv, pub) {
    var bits = await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
    var hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    var key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('cl-dev-criptolab'), info: enc.encode('chat v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return { key: key, fp: await fingerprint(bits) };
  }
  async function genPair(who) {
    var kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    var jwk = await subtle.exportKey('jwk', kp.publicKey);
    X[who] = kp;
    $('#kx-' + who + '-pub').innerHTML = '<span>x</span> ' + jwk.x.slice(0, 22) + '…<br><span>y</span> ' + jwk.y.slice(0, 22) + '…';
    $('#kx-' + who).classList.add('has-key');
  }
  function flyPacket(fromLeft, label, cls) {
    var lane = $('#kx-lane'), p = document.createElement('div');
    p.className = 'kx-packet ' + (cls || '') + (fromLeft ? ' ltr' : ' rtl');
    p.textContent = label;
    lane.appendChild(p);
    return new Promise(function (r) { setTimeout(function () { r(); }, Lab.reduceMotion ? 0 : 900); setTimeout(function () { p.remove(); }, 1400); });
  }
  function eveLog(html) {
    var box = $('#kx-eve'), d = document.createElement('div');
    d.innerHTML = html; box.appendChild(d); box.scrollTop = box.scrollHeight;
  }
  $('#kx-start').addEventListener('click', async function () {
    var btn = this; btn.disabled = true;
    try {
      $('#kx-a-msgs').innerHTML = ''; $('#kx-b-msgs').innerHTML = ''; $('#kx-eve').innerHTML = '';
      $$('.kx-person').forEach(function (p) { p.classList.remove('has-key', 'has-secret'); });
      await Promise.all([genPair('alice'), genPair('bob')]);
      eveLog('<b>Eve</b> vê duas chaves públicas passando. Sozinhas, elas não revelam o segredo.');
      await Promise.all([flyPacket(true, 'chave pública A', 'pub'), flyPacket(false, 'chave pública B', 'pub')]);
      var a = await sessionKey(X.alice.privateKey, X.bob.publicKey);
      var b = await sessionKey(X.bob.privateKey, X.alice.publicKey);
      X.keyA = a.key; X.keyB = b.key;
      $('#kx-alice-fp').textContent = a.fp; $('#kx-bob-fp').textContent = b.fp;
      $('#kx-alice').classList.add('has-secret'); $('#kx-bob').classList.add('has-secret');
      $('#kx-match').innerHTML = a.fp === b.fp ? '<i class="bi bi-check-circle-fill"></i> Os dois chegaram ao mesmo segredo sem nunca enviá-lo' : '<i class="bi bi-x-circle"></i> Segredos diferentes';
      $('#kx-match').className = 'kx-match ' + (a.fp === b.fp ? 'ok' : 'bad');
      $$('.kx-send').forEach(function (b) { b.disabled = false; });
      Lab.toast('Canal seguro estabelecido', 'ok');
    } catch (e) { Lab.toast('Erro: ' + e.message, 'bad'); }
    btn.disabled = false;
  });
  async function send(from) {
    var input = $('#kx-' + from + '-in'), text = input.value.trim(); if (!text) return;
    var key = from === 'a' ? X.keyA : X.keyB, other = from === 'a' ? X.keyB : X.keyA;
    var iv = rand(12), ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(text));
    input.value = '';
    addMsg(from, text, 'me');
    eveLog('<span class="t">intercepta</span> ' + b64(ct).slice(0, 40) + '…');
    await flyPacket(from === 'a', b64(ct).slice(0, 10) + '…', 'ct');
    var pt = dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: iv }, other, ct));
    addMsg(from === 'a' ? 'b' : 'a', pt, 'them');
  }
  function addMsg(side, text, who) {
    var box = $('#kx-' + side + '-msgs'), d = document.createElement('div');
    d.className = 'kx-msg ' + who; d.textContent = text; box.appendChild(d); box.scrollTop = box.scrollHeight;
  }
  ['a', 'b'].forEach(function (s) {
    $('#kx-' + s + '-send').addEventListener('click', function () { send(s); });
    $('#kx-' + s + '-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') send(s); });
  });

  // =====================================================================
  // 3. HASH: efeito avalanche e integridade de arquivos
  // =====================================================================
  var hashIn = $('#hs-in'), algo = $('#hs-algo');
  function bitsOf(buf) { var u = new Uint8Array(buf), out = []; for (var i = 0; i < u.length; i++) for (var b = 7; b >= 0; b--) out.push((u[i] >> b) & 1); return out; }
  async function updateHash() {
    var text = hashIn.value, alg = algo.value;
    var flipped = text.length ? text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) ^ 1) : '\u0001';
    var h1 = await subtle.digest(alg, enc.encode(text)), h2 = await subtle.digest(alg, enc.encode(flipped));
    $('#hs-out').textContent = hex(h1);
    $('#hs-out2').textContent = hex(h2);
    $('#hs-flip').textContent = JSON.stringify(flipped.slice(-12));
    var a = bitsOf(h1), b = bitsOf(h2), diff = 0, html = '';
    for (var i = 0; i < a.length; i++) { var d = a[i] !== b[i]; if (d) diff++; html += '<i class="' + (d ? 'd' : '') + '"></i>'; }
    $('#hs-bits').innerHTML = html;
    $('#hs-bits').style.setProperty('--cols', a.length > 256 ? 32 : 32);
    var pct = diff / a.length * 100;
    $('#hs-diff').innerHTML = '<b>' + diff + '</b> de ' + a.length + ' bits mudaram (<b>' + pct.toFixed(1) + '%</b>)';
    $('#hs-meter').style.width = pct + '%';
  }
  hashIn.addEventListener('input', updateHash); algo.addEventListener('change', updateHash);

  var drop = $('#hs-drop');
  function handleFile(f) {
    if (!f) return;
    if (f.size > 200 * 1024 * 1024) { Lab.toast('Arquivo maior que 200 MB', 'bad'); return; }
    var t0 = now();
    $('#hs-file').innerHTML = 'Lendo <b>' + esc(f.name) + '</b>…';
    f.arrayBuffer().then(function (buf) {
      return Promise.all(['SHA-1', 'SHA-256', 'SHA-512'].map(function (a) { return subtle.digest(a, buf); })).then(function (hs) {
        var ms = now() - t0, mb = f.size / 1048576;
        $('#hs-file').innerHTML = '<b>' + esc(f.name) + '</b> · ' + (f.size < 1024 ? f.size + ' B' : mb < 1 ? (f.size / 1024).toFixed(1) + ' KB' : mb.toFixed(2) + ' MB') + ' · ' + ms.toFixed(0) + ' ms' +
          '<dl><dt>SHA-1</dt><dd>' + hex(hs[0]) + '</dd><dt>SHA-256</dt><dd>' + hex(hs[1]) + '</dd><dt>SHA-512</dt><dd>' + hex(hs[2]) + '</dd></dl>' +
          '<input class="lab-input mono" id="hs-cmp" placeholder="Cole um hash para comparar (ex.: o publicado no site do download)">';
        $('#hs-cmp').addEventListener('input', function () {
          var v = this.value.trim().toLowerCase(), all = hs.map(hex), ok = all.indexOf(v) >= 0;
          this.classList.toggle('is-ok', ok); this.classList.toggle('is-bad', !!v && !ok);
        });
      });
    }).catch(function (e) { Lab.toast('Erro ao ler: ' + e.message, 'bad'); });
  }
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('is-over'); handleFile(e.dataTransfer.files[0]); });
  $('#hs-pick').addEventListener('change', function () { handleFile(this.files[0]); this.value = ''; });

  // =====================================================================
  // 4. JWT: assinar e verificar HS256 (HMAC-SHA256)
  // =====================================================================
  var jw = { head: $('#jw-head'), pay: $('#jw-pay'), secret: $('#jw-secret'), token: $('#jw-token'), state: $('#jw-state'), view: $('#jw-view') };
  async function hmacKey(secret, usage) { return subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]); }
  function parseJson(el) { try { var v = JSON.parse(el.value); el.classList.remove('is-bad'); return v; } catch (e) { el.classList.add('is-bad'); return null; } }
  async function sign() {
    var h = parseJson(jw.head), p = parseJson(jw.pay);
    if (!h || !p) { jw.state.innerHTML = '<span class="bad">JSON inválido</span>'; return; }
    var data = b64url(enc.encode(JSON.stringify(h))) + '.' + b64url(enc.encode(JSON.stringify(p)));
    var sig = await subtle.sign('HMAC', await hmacKey(jw.secret.value, 'sign'), enc.encode(data));
    jw.token.value = data + '.' + b64url(sig);
    await verify();
  }
  async function verify() {
    var t = jw.token.value.trim(), parts = t.split('.');
    if (parts.length !== 3) { jw.state.innerHTML = '<span class="bad">O token precisa de 3 partes separadas por ponto</span>'; jw.view.innerHTML = ''; return; }
    jw.view.innerHTML = '<span class="j-h">' + esc(parts[0]) + '</span>.<span class="j-p">' + esc(parts[1]) + '</span>.<span class="j-s">' + esc(parts[2]) + '</span>';
    var head, pay;
    try { head = JSON.parse(dec.decode(unb64url(parts[0]))); pay = JSON.parse(dec.decode(unb64url(parts[1]))); }
    catch (e) { jw.state.innerHTML = '<span class="bad">Não consegui decodificar o cabeçalho ou o conteúdo</span>'; return; }
    if (head.alg !== 'HS256') { jw.state.innerHTML = '<span class="bad">Algoritmo "' + esc(String(head.alg)) + '" recusado. Só HS256 é aceito (evita o ataque alg=none).</span>'; return; }
    var ok = false;
    try { ok = await subtle.verify('HMAC', await hmacKey(jw.secret.value, 'verify'), unb64url(parts[2]), enc.encode(parts[0] + '.' + parts[1])); } catch (e) { ok = false; }
    var nowS = Math.floor(Date.now() / 1000), msgs = [];
    msgs.push(ok ? '<span class="ok"><i class="bi bi-patch-check-fill"></i> Assinatura válida</span>' : '<span class="bad"><i class="bi bi-x-octagon-fill"></i> Assinatura inválida</span>');
    if (typeof pay.exp === 'number') msgs.push(pay.exp < nowS ? '<span class="bad">expirou há ' + Senha.humanTime(nowS - pay.exp) + '</span>' : '<span class="ok">expira em ' + Senha.humanTime(pay.exp - nowS) + '</span>');
    if (typeof pay.nbf === 'number' && pay.nbf > nowS) msgs.push('<span class="bad">ainda não vale</span>');
    jw.state.innerHTML = msgs.join(' · ');
    $('#jw-decoded').textContent = JSON.stringify(pay, null, 2);
  }
  var signT; function signSoon() { clearTimeout(signT); signT = setTimeout(sign, 180); }
  jw.head.addEventListener('input', signSoon); jw.pay.addEventListener('input', signSoon); jw.secret.addEventListener('input', signSoon);
  jw.token.addEventListener('input', function () { clearTimeout(signT); signT = setTimeout(verify, 150); });
  $('#jw-exp').addEventListener('click', function () {
    var p = parseJson(jw.pay); if (!p) return;
    p.iat = Math.floor(Date.now() / 1000); p.exp = p.iat + 3600; jw.pay.value = JSON.stringify(p, null, 2); sign();
  });
  $('#jw-forge').addEventListener('click', function () {
    var parts = jw.token.value.split('.'); if (parts.length !== 3) return;
    var p = JSON.parse(dec.decode(unb64url(parts[1]))); p.role = 'admin';
    parts[1] = b64url(enc.encode(JSON.stringify(p))); jw.token.value = parts.join('.'); verify();
    Lab.toast('Conteúdo trocado para role=admin sem a chave: a assinatura não bate', 'bad');
  });

  // =====================================================================
  // 5. SENHAS: análise por padrões + gerador sem viés
  // =====================================================================
  var pw = $('#pw-in'), LABELS = ['Muito fraca', 'Fraca', 'Razoável', 'Forte', 'Muito forte'];
  var KIND = { dict: 'palavra comum', seq: 'sequência', repeat: 'repetição', keyboard: 'teclado', date: 'data', brute: 'aleatório', sep: 'separador' };
  function analyzePw() {
    var a = Senha.analyze(pw.value);
    $('#pw-score').textContent = pw.value ? LABELS[a.score] : '—';
    $('#pw-score').dataset.s = pw.value ? a.score : '';
    $('#pw-bar').style.width = pw.value ? Math.min(100, a.bits / 100 * 100) + '%' : '0';
    $('#pw-bar').dataset.s = a.score;
    $('#pw-bits').innerHTML = '<b>' + a.bits.toFixed(1) + '</b> bits efetivos · contagem ingênua daria ' + a.naive.toFixed(1);
    $('#pw-parts').innerHTML = a.matches.map(function (m) {
      return '<span class="pw-part k-' + m.kind + '" title="' + esc(m.label) + ' · ' + m.bits.toFixed(1) + ' bits"><b>' + esc(m.text) + '</b><small>' + KIND[m.kind] + ' · ' + m.bits.toFixed(1) + 'b</small></span>';
    }).join('');
    var sc = [['Ataque online com bloqueio', 10], ['Ataque online sem bloqueio', 1e3], ['Banco vazado com bcrypt', 1e4], ['Banco vazado com SHA-256 (GPU)', 1e10]];
    $('#pw-times').innerHTML = sc.map(function (s) { return '<li><span>' + s[0] + '</span><b>' + (pw.value ? Senha.crackTime(a.bits, s[1]) : '—') + '</b></li>'; }).join('');
    var tips = [];
    a.matches.forEach(function (m) {
      if (m.kind === 'dict') tips.push('Evite palavras e senhas conhecidas, mesmo com letras trocadas por números.');
      if (m.kind === 'date') tips.push('Datas e anos são das primeiras coisas testadas.');
      if (m.kind === 'seq' || m.kind === 'keyboard') tips.push('Sequências como 123, abc e qwerty quase não somam força.');
      if (m.kind === 'repeat') tips.push('Repetir caracteres não aumenta muito a força.');
    });
    if (pw.value && a.len < 12) tips.push('Use pelo menos 12 caracteres. Tamanho pesa mais que símbolos.');
    if (pw.value && a.score >= 3 && !tips.length) tips.push('Boa senha. Guarde num gerenciador de senhas e não reutilize.');
    $('#pw-tips').innerHTML = tips.filter(function (t, i) { return tips.indexOf(t) === i; }).map(function (t) { return '<li>' + t + '</li>'; }).join('');
  }
  pw.addEventListener('input', analyzePw);
  $('#pw-show').addEventListener('click', function () { pw.type = pw.type === 'password' ? 'text' : 'password'; this.innerHTML = pw.type === 'password' ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>'; });
  $('#pw-len').addEventListener('input', function () { $('#pw-len-out').textContent = this.value; });
  $('#pw-gen').addEventListener('click', function () {
    var g = Senha.generate({ length: +$('#pw-len').value, lower: $('#pw-l').checked, upper: $('#pw-u').checked, digits: $('#pw-d').checked, symbols: $('#pw-s').checked });
    pw.value = g.value; pw.type = 'text'; analyzePw();
    $('#pw-gen-info').textContent = 'Gerada com crypto.getRandomValues, sem viés de módulo: ' + g.bits.toFixed(1) + ' bits de entropia real.';
  });
  $('#pw-phrase').addEventListener('click', function () {
    var g = Senha.passphrase(5);
    pw.value = g.value; pw.type = 'text'; analyzePw();
    $('#pw-gen-info').textContent = '5 palavras sorteadas de ' + Senha.WORDS.length + ' + um número: ' + g.bits.toFixed(1) + ' bits mesmo que o atacante conheça a lista.';
  });
  $$('[data-try]').forEach(function (b) { b.addEventListener('click', function () { pw.value = b.dataset.try; pw.type = 'text'; analyzePw(); }); });

  // ---------- início ----------
  Lab.tabs($('#cl-app'));
  updateHash();
  sign();
  analyzePw();
})();
