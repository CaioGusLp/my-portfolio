/* CriptoLab — analisador de força de senha (inspirado no zxcvbn) · Caio Lopes (CL DEV)
   Em vez de só contar caracteres, procura padrões que um atacante testaria primeiro
   (palavras comuns, sequências, repetições, teclado, datas) e calcula, por programação
   dinâmica, a forma mais barata de "explicar" a senha. O custo vira bits de entropia. */
(function (root) {
  'use strict';

  var COMMON = ('123456 123456789 12345678 password senha 12345 qwerty 1234567 111111 123123 abc123 1234567890 000000 iloveyou 654321 ' +
    'admin welcome monkey dragon master letmein login princess football baseball sunshine shadow superman batman trustno1 ' +
    'brasil flamengo corinthians palmeiras santos vasco gremio cruzeiro botafogo saopaulo amor teamo deus jesus familia ' +
    'gabriel lucas pedro maria ana julia beatriz mateus rafael bruno felipe camila amanda larissa fernanda juliana ' +
    'futebol cachorro gato estrela vitoria liberdade felicidade minhasenha mudar trocar acesso sistema usuario ' +
    'teste test segredo secret google facebook instagram whatsapp samsung iphone computador internet ' +
    'qwertyuiop asdfghjkl zxcvbnm abcdef abcd1234 senha123 admin123 root toor pass love hello').split(' ');
  var RANK = {}; COMMON.forEach(function (w, i) { if (!(w in RANK)) RANK[w] = i + 1; });
  // as palavras do gerador de frases também entram no dicionário (um atacante testaria a lista)
  function addWords(list) { list.forEach(function (w, i) { if (!(w in RANK)) RANK[w] = 500 + i; }); }

  var LEET = { '4': 'a', '@': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '5': 's', '$': 's', '7': 't', '+': 't', '8': 'b', '9': 'g' };
  var ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', '!@#$%¨&*()'];

  function log2(x) { return Math.log(x) / Math.LN2; }
  function charset(pw) {
    var n = 0;
    if (/[a-z]/.test(pw)) n += 26;
    if (/[A-Z]/.test(pw)) n += 26;
    if (/[0-9]/.test(pw)) n += 10;
    if (/[^a-zA-Z0-9À-ſ]/.test(pw)) n += 33;
    if (/[À-ſ]/.test(pw)) n += 40;
    return n || 1;
  }
  function deleet(s) { return s.toLowerCase().replace(/[4@3105$7+89!]/g, function (c) { return LEET[c] || c; }); }

  // cada detector devolve trechos { i, j (exclusivo), bits, kind, label }
  function dictMatches(pw) {
    var out = [], low = pw.toLowerCase(), dl = deleet(pw);
    for (var i = 0; i < pw.length; i++) for (var j = i + 3; j <= pw.length; j++) {
      var a = low.slice(i, j), b = dl.slice(i, j), rev = a.split('').reverse().join('');
      var r = RANK[a] || RANK[b] || RANK[rev];
      if (!r) continue;
      var bits = log2(r) + 1;
      var seg = pw.slice(i, j);
      if (/[A-Z]/.test(seg) && /[a-z]/.test(seg)) bits += /^[A-Z][^A-Z]*$/.test(seg) ? 1 : 3;
      else if (/^[A-Z]+$/.test(seg)) bits += 1;
      if (!RANK[a] && RANK[b]) bits += 2;                // trocou letras por números/símbolos
      if (!RANK[a] && !RANK[b] && RANK[rev]) bits += 1;  // palavra ao contrário
      out.push({ i: i, j: j, bits: bits, kind: 'dict', label: 'palavra comum "' + (RANK[a] ? a : RANK[b] ? b : rev) + '"' });
    }
    return out;
  }
  function seqMatches(pw) {
    var out = [], i = 0;
    while (i < pw.length - 2) {
      var d = pw.charCodeAt(i + 1) - pw.charCodeAt(i);
      if (Math.abs(d) !== 1) { i++; continue; }
      var j = i + 2;
      while (j < pw.length && pw.charCodeAt(j) - pw.charCodeAt(j - 1) === d) j++;
      if (j - i >= 3) {
        var first = pw[i], base = /[0-9]/.test(first) ? 10 : /[a-z]/i.test(first) ? 26 : 33;
        out.push({ i: i, j: j, bits: log2(base) + log2(j - i) + (d < 0 ? 1 : 0), kind: 'seq', label: 'sequência "' + pw.slice(i, j) + '"' });
      }
      i = j;
    }
    return out;
  }
  function repeatMatches(pw) {
    var out = [];
    for (var i = 0; i < pw.length; i++) {
      for (var unit = 1; unit <= 4; unit++) {
        var u = pw.substr(i, unit); if (u.length < unit) break;
        var j = i + unit;
        while (pw.substr(j, unit) === u) j += unit;
        var reps = (j - i) / unit;
        if (reps >= 2 && j - i >= 3) out.push({ i: i, j: j, bits: unit * log2(charset(u)) + log2(reps), kind: 'repeat', label: 'repetição "' + u + '" ×' + reps });
      }
    }
    return out;
  }
  function keyboardMatches(pw) {
    var out = [], low = pw.toLowerCase();
    ROWS.forEach(function (row) {
      for (var i = 0; i < low.length; i++) for (var j = i + 4; j <= low.length; j++) {
        var s = low.slice(i, j);
        if (row.indexOf(s) >= 0 || row.split('').reverse().join('').indexOf(s) >= 0)
          out.push({ i: i, j: j, bits: log2(ROWS.length * row.length) + log2(j - i), kind: 'keyboard', label: 'teclado "' + pw.slice(i, j) + '"' });
      }
    });
    return out;
  }
  function validDMY(d, m, y) { return d >= 1 && d <= 31 && m >= 1 && m <= 12 && ((y >= 0 && y <= 99) || (y >= 1900 && y <= 2049)); }
  function dateMatches(pw) {
    var out = [];
    for (var i = 0; i < pw.length; i++) for (var j = i + 4; j <= Math.min(pw.length, i + 10); j++) {
      var s = pw.slice(i, j), m, ok = false, year = false;
      if (/^\d{4}$/.test(s) && +s >= 1900 && +s <= 2049) { ok = true; year = true; }
      else if (/^\d{6}$/.test(s)) ok = validDMY(+s.slice(0, 2), +s.slice(2, 4), +s.slice(4));
      else if (/^\d{8}$/.test(s)) ok = validDMY(+s.slice(0, 2), +s.slice(2, 4), +s.slice(4)) || validDMY(+s.slice(6), +s.slice(4, 6), +s.slice(0, 4));
      else if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s))) ok = validDMY(+m[1], +m[2], +m[3]);
      if (ok) out.push({ i: i, j: j, bits: year ? log2(150) : log2(31 * 12 * 150), kind: 'date', label: (year ? 'ano "' : 'data "') + s + '"' });
    }
    return out;
  }

  function analyze(pw) {
    pw = String(pw || '');
    var n = pw.length;
    if (!n) return { bits: 0, naive: 0, score: 0, matches: [], guesses: 1, len: 0, charset: 0 };
    var cs = charset(pw), perChar = log2(cs);
    var seps = []; for (var q = 0; q < n; q++) if ('-_. '.indexOf(pw[q]) >= 0) seps.push({ i: q, j: q + 1, bits: 2, kind: 'sep', label: 'separador' });
    var all = [].concat(seps, dictMatches(pw), seqMatches(pw), repeatMatches(pw), keyboardMatches(pw), dateMatches(pw));
    // programação dinâmica: menor custo para explicar pw[0..k)
    var best = new Array(n + 1), back = new Array(n + 1);
    best[0] = 0;
    for (var k = 1; k <= n; k++) {
      best[k] = best[k - 1] + perChar; back[k] = { i: k - 1, j: k, bits: perChar, kind: 'brute' };
      for (var a = 0; a < all.length; a++) {
        var m = all[a];
        if (m.j !== k) continue;
        var cost = best[m.i] + m.bits;
        if (cost < best[k]) { best[k] = cost; back[k] = m; }
      }
    }
    var parts = [], p = n;
    while (p > 0) { parts.unshift(back[p]); p = back[p].i; }
    // junta os trechos de força bruta vizinhos
    var merged = [];
    parts.forEach(function (x) {
      var last = merged[merged.length - 1];
      if (x.kind === 'brute' && last && last.kind === 'brute') { last.j = x.j; last.bits += x.bits; }
      else merged.push({ i: x.i, j: x.j, bits: x.bits, kind: x.kind, label: x.label });
    });
    merged.forEach(function (x) { x.text = pw.slice(x.i, x.j); if (x.kind === 'brute') x.label = 'aleatório'; });
    var patterns = merged.filter(function (x) { return x.kind !== 'brute' && x.kind !== 'sep'; }).length;
    var bits = best[n] + log2(Math.max(1, patterns)) ;   // custo de escolher a combinação de padrões
    var naive = n * perChar;
    bits = Math.min(bits, naive);
    var score = bits < 28 ? 0 : bits < 36 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
    return { bits: bits, naive: naive, score: score, matches: merged, guesses: Math.pow(2, bits), len: n, charset: cs };
  }

  function crackTime(bits, perSec) {
    var secs = Math.pow(2, bits - 1) / perSec; // em média, metade do espaço
    return humanTime(secs);
  }
  function humanTime(s) {
    if (s < 1) return 'instantâneo';
    var units = [['segundo', 60], ['minuto', 60], ['hora', 24], ['dia', 30.44], ['mês', 12], ['ano', 100], ['século', 1e9]];
    var v = s, u = 0;
    while (u < units.length - 1 && v >= units[u][1]) { v /= units[u][1]; u++; }
    if (u === units.length - 1 && v > 1e6) return 'mais que a idade do universo';
    var n = Math.round(v), name = units[u][0];
    var plural = n === 1 ? name : name === 'mês' ? 'meses' : name === 'século' ? 'séculos' : name + 's';
    return n.toLocaleString('pt-BR') + ' ' + plural;
  }

  var WORDS = ('abacate abelha abismo acerola adega afeto agulha ajuda alecrim alface algodao alicate almofada alpaca amendoim ameixa ' +
    'ancora antena anzol arara areia armario arroz atalho aurora avental azeite azulejo bacia bainha baleia bambu banana bandeja ' +
    'barco barril bateria baunilha besouro bicicleta biscoito bolacha bolota borboleta bota brisa buzina cabana cacau cadeira caderno ' +
    'cafe caju calango camelo caneca canela canoa capivara caracol carambola carimbo carvao casaco castanha cebola cenoura cereja ' +
    'chaleira chapeu chave chinelo chocalho chuva cidade cinema cipreste cobertor coelho cogumelo colher cometa coqueiro coruja ' +
    'cristal cuica dado damasco degrau diamante dominio duna eclipse elefante enxada escada escova esponja estojo faisca farol ' +
    'feijao ferradura figo flauta floresta foguete formiga fosforo framboesa fumaca funil gaivota galho garrafa gaveta geada ' +
    'gelatina girafa girassol goiaba gravata grilo guarda guitarra hamaca harpa hortela iate igreja ilha impressora inverno ' +
    'jabuti jacare janela jangada jarra jasmim joaninha juta laranja lagarta lampada lanterna lapis leque limao lontra lousa ' +
    'macaco madeira mandioca manga mapa maracuja martelo melancia mel mesa mochila moeda montanha morango mosaico motor ' +
    'navio neblina ninho novelo oceano oficina onda orvalho ourico ovelha palito panela papagaio parafuso pastel pedra peneira ' +
    'pepino perfume peteca piano pipoca pirata planeta pomar ponte porta prato quiabo quintal rabanete radio raposa regador ' +
    'relogio remo rio roda rolha sabonete sacola salsicha sapato serrote sino sofa tamanco tambor tapete tatu teclado telhado ' +
    'tesoura tigela tijolo tomate tornado trator trem trigo tucano uva vagalume vassoura vela veleiro ventilador vulcao xicara zebra').split(' ');

  addWords(WORDS);

  function randInt(max) { // sem viés: descarta valores fora do múltiplo de max
    var lim = Math.floor(0x100000000 / max) * max, buf = new Uint32Array(1);
    do { root.crypto.getRandomValues(buf); } while (buf[0] >= lim);
    return buf[0] % max;
  }
  function generate(opts) {
    var pools = [];
    if (opts.lower) pools.push('abcdefghijkmnopqrstuvwxyz');
    if (opts.upper) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
    if (opts.digits) pools.push('23456789');
    if (opts.symbols) pools.push('!@#$%&*?-_=+');
    if (!pools.length) pools.push('abcdefghijkmnopqrstuvwxyz');
    var all = pools.join(''), out = [];
    pools.forEach(function (p) { out.push(p[randInt(p.length)]); });     // garante um de cada grupo
    while (out.length < opts.length) out.push(all[randInt(all.length)]);
    for (var i = out.length - 1; i > 0; i--) { var j = randInt(i + 1), t = out[i]; out[i] = out[j]; out[j] = t; } // Fisher-Yates
    return { value: out.slice(0, opts.length).join(''), bits: opts.length * log2(all.length) };
  }
  function passphrase(n) {
    var w = [];
    for (var i = 0; i < n; i++) w.push(WORDS[randInt(WORDS.length)]);
    return { value: w.join('-') + '-' + randInt(100), bits: n * log2(WORDS.length) + log2(100) };
  }

  root.Senha = { analyze: analyze, crackTime: crackTime, humanTime: humanTime, generate: generate, passphrase: passphrase, WORDS: WORDS };
  if (typeof module !== 'undefined') module.exports = root.Senha;
})(typeof window !== 'undefined' ? window : globalThis);
