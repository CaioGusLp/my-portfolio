/* CalcJS — motor de planilha  ·  Caio Lopes (CL DEV)

   Tokenizador → parser Pratt (precedência de operadores) → árvore sintática (AST)
   → avaliação com valores de erro (#DIV/0!, #REF!, #NOME?, #VALOR!, #N/D, #CICLO!).

   Grafo de dependências: cada fórmula sabe de quais células depende e quem depende dela.
   Ao mudar uma célula, só os dependentes (diretos e indiretos) são recalculados, em ordem
   topológica obtida com o algoritmo de Tarjan; componentes com ciclo viram #CICLO!.

   Sem dependências: roda no navegador e no Node. */
(function (root) {
  'use strict';

  var COLS = 26, ROWS = 60;

  // ---------------- referências ----------------
  function colName(c) { return String.fromCharCode(65 + c); }
  function idOf(r, c) { return colName(c) + (r + 1); }
  function parseId(id) {
    var m = /^\$?([A-Z])\$?(\d+)$/.exec(String(id).toUpperCase());
    if (!m) return null;
    var c = m[1].charCodeAt(0) - 65, r = +m[2] - 1;
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    return { r: r, c: c };
  }

  // ---------------- erros ----------------
  function Err(code, why) { this.err = code; this.why = why || ''; }
  Err.prototype.toString = function () { return this.err; };
  function isErr(v) { return v instanceof Err; }
  var E = {
    div0: function () { return new Err('#DIV/0!', 'Divisão por zero'); },
    ref: function (w) { return new Err('#REF!', w || 'Referência inválida'); },
    name: function (n) { return new Err('#NOME?', 'Função ou nome desconhecido: ' + n); },
    value: function (w) { return new Err('#VALOR!', w || 'Tipo de valor errado'); },
    na: function (w) { return new Err('#N/D', w || 'Valor não encontrado'); },
    cycle: function () { return new Err('#CICLO!', 'Referência circular'); },
    parse: function (w) { return new Err('#ERRO!', w || 'Fórmula inválida'); }
  };

  // ---------------- tokenizador ----------------
  var RE_REF = /^\$?[A-Za-z]\$?\d+(?::\$?[A-Za-z]\$?\d+)?/;
  var RE_NUM = /^(?:\d+(?:[.,]\d+)?\.?|\.\d+)(?:[eE][+-]?\d+)?/; // vírgula entre dígitos = decimal (padrão pt-BR)
  var RE_ID = /^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*/;
  var OPS = ['<=', '>=', '<>', '+', '-', '*', '/', '^', '&', '=', '<', '>', '%', '(', ')', ';', ','];

  function tokenize(src) {
    var out = [], i = 0, s = src;
    while (i < s.length) {
      var ch = s[i], rest = s.slice(i), m;
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') {
        var j = i + 1, str = '';
        for (;;) {
          if (j >= s.length) throw new Error('Texto sem aspas de fechamento');
          if (s[j] === '"') { if (s[j + 1] === '"') { str += '"'; j += 2; continue; } break; }
          str += s[j++];
        }
        out.push({ t: 'str', v: str, p: i }); i = j + 1; continue;
      }
      if (rest.indexOf('#REF!') === 0) { out.push({ t: 'err', v: '#REF!', raw: '#REF!', p: i }); i += 5; continue; }
      if ((m = RE_NUM.exec(rest))) { out.push({ t: 'num', v: parseFloat(m[0].replace(',', '.')), raw: m[0], p: i }); i += m[0].length; continue; }
      if ((m = RE_REF.exec(rest)) && s[i + m[0].length] !== '(' && !/[A-Za-z0-9_.]/.test(s[i + m[0].length] || '')) {
        out.push({ t: m[0].indexOf(':') > 0 ? 'range' : 'ref', v: m[0].toUpperCase(), p: i }); i += m[0].length; continue;
      }
      if ((m = RE_ID.exec(rest))) {
        var name = m[0].toUpperCase();
        if (name === 'VERDADEIRO' || name === 'TRUE') out.push({ t: 'bool', v: true, raw: m[0], p: i });
        else if (name === 'FALSO' || name === 'FALSE') out.push({ t: 'bool', v: false, raw: m[0], p: i });
        else out.push({ t: 'id', v: name, raw: m[0], p: i });
        i += m[0].length; continue;
      }
      var op = null;
      for (var k = 0; k < OPS.length; k++) if (rest.indexOf(OPS[k]) === 0) { op = OPS[k]; break; }
      if (!op) throw new Error('Caractere inesperado "' + ch + '"');
      out.push({ t: 'op', v: op === ',' ? ';' : op, raw: op, p: i }); i += op.length;
    }
    out.push({ t: 'eof', p: s.length });
    return out;
  }

  // ---------------- parser Pratt ----------------
  var BP = { '=': 10, '<>': 10, '<': 10, '>': 10, '<=': 10, '>=': 10, '&': 20, '+': 30, '-': 30, '*': 40, '/': 40, '^': 50 };
  var BP_PREFIX = 60, BP_PERCENT = 70;

  function parse(src) {
    var toks = tokenize(src), pos = 0;
    function peek() { return toks[pos]; }
    function next() { return toks[pos++]; }
    function expectOp(v) {
      var t = next();
      if (t.t !== 'op' || t.v !== v) throw new Error('Esperava "' + v + '" na posição ' + (t.p + 1));
    }
    function nud(t) {
      switch (t.t) {
        case 'num': return { type: 'num', value: t.v };
        case 'str': return { type: 'str', value: t.v };
        case 'bool': return { type: 'bool', value: t.v };
        case 'err': return { type: 'errlit', code: t.v };
        case 'ref': return { type: 'ref', ref: t.v };
        case 'range': return { type: 'range', ref: t.v };
        case 'id':
          if (peek().t === 'op' && peek().v === '(') {
            next();
            var args = [];
            if (!(peek().t === 'op' && peek().v === ')')) {
              for (;;) {
                if (peek().t === 'op' && (peek().v === ';' || peek().v === ')')) args.push({ type: 'empty' });
                else args.push(expr(0));
                if (peek().t === 'op' && peek().v === ';') { next(); continue; }
                break;
              }
            }
            expectOp(')');
            return { type: 'call', name: t.v, args: args };
          }
          return { type: 'name', name: t.v };
        case 'op':
          if (t.v === '(') { var e = expr(0); expectOp(')'); return { type: 'group', expr: e }; }
          if (t.v === '-' || t.v === '+') return { type: 'unary', op: t.v, expr: expr(BP_PREFIX) };
      }
      throw new Error(t.t === 'eof' ? 'Fórmula incompleta' : 'Símbolo inesperado "' + (t.raw || t.v) + '" na posição ' + (t.p + 1));
    }
    function expr(rbp) {
      var left = nud(next());
      for (;;) {
        var t = peek();
        if (t.t !== 'op') break;
        if (t.v === '%') { if (BP_PERCENT <= rbp) break; next(); left = { type: 'percent', expr: left }; continue; }
        var bp = BP[t.v];
        if (!bp || bp <= rbp) break;
        next();
        left = { type: 'bin', op: t.v, left: left, right: expr(bp) };
      }
      return left;
    }
    var ast = expr(0);
    if (peek().t !== 'eof') throw new Error('Sobrou "' + (peek().raw || peek().v) + '" na posição ' + (peek().p + 1));
    return ast;
  }

  // ---------------- conversões ----------------
  function toNum(v) {
    if (isErr(v)) return v;
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    var n = parseLiteralNumber(String(v));
    return n === null ? E.value('"' + v + '" não é número') : n;
  }
  function toStr(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
    if (typeof v === 'number') return fmtNumber(v);
    return String(v);
  }
  function toBool(v) {
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (v === null || v === '') return false;
    var u = String(v).toUpperCase();
    if (u === 'VERDADEIRO' || u === 'TRUE') return true;
    if (u === 'FALSO' || u === 'FALSE') return false;
    return E.value('"' + v + '" não é lógico');
  }
  // aceita 1234.5 · 1.234,5 · 12,5 · R$ 1.200,00 · 15%
  function parseLiteralNumber(s) {
    var t = s.trim().replace(/^R\$\s*/i, ''), pct = false;
    if (/%$/.test(t)) { pct = true; t = t.slice(0, -1).trim(); }
    if (!t) return null;
    var n;
    if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) n = parseFloat(t.replace(/\./g, '').replace(',', '.'));
    else if (/^[+-]?\d+,\d+$/.test(t)) n = parseFloat(t.replace(',', '.'));
    else if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) n = parseFloat(t);
    else return null;
    return pct ? n / 100 : n;
  }
  function fmtNumber(n) {
    if (!isFinite(n)) return E.div0().err;
    var r = Math.round(n * 1e10) / 1e10;
    return r.toLocaleString('pt-BR', { maximumFractionDigits: 10 });
  }
  function cmp(a, b) {
    if (a === null || a === undefined) a = typeof b === 'string' ? '' : 0;
    if (b === null || b === undefined) b = typeof a === 'string' ? '' : 0;
    if (typeof a === 'string' && typeof b === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); return a < b ? -1 : a > b ? 1 : 0; }
    if (typeof a === 'string') return 1;   // texto > número, como no Excel
    if (typeof b === 'string') return -1;
    a = +a; b = +b; return a < b ? -1 : a > b ? 1 : 0;
  }

  // ---------------- funções ----------------
  function flat(args) {
    var out = [];
    args.forEach(function (a) {
      if (a && a.range) a.vals.forEach(function (row) { row.forEach(function (v) { out.push({ v: v, fromRange: true }); }); });
      else out.push({ v: a, fromRange: false });
    });
    return out;
  }
  function nums(args) { // ignora texto e vazio vindos de intervalo (como o Excel)
    var out = [], fl = flat(args);
    for (var i = 0; i < fl.length; i++) {
      var v = fl[i].v;
      if (isErr(v)) return v;
      if (fl[i].fromRange) { if (typeof v === 'number') out.push(v); continue; }
      var n = toNum(v); if (isErr(n)) return n; out.push(n);
    }
    return out;
  }
  function criteria(c) {
    var m = /^(<=|>=|<>|=|<|>)?(.*)$/.exec(toStr(c)), op = m[1] || '=', rhs = m[2];
    var n = parseLiteralNumber(rhs), target = n !== null ? n : rhs;
    var wild = typeof target === 'string' && /[*?]/.test(target) ? new RegExp('^' + target.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
    return function (v) {
      if (wild) return (op === '<>') !== wild.test(toStr(v));
      if (typeof target === 'number' && typeof v !== 'number') return op === '<>';
      var k = cmp(v, target);
      switch (op) { case '=': return k === 0; case '<>': return k !== 0; case '<': return k < 0; case '>': return k > 0; case '<=': return k <= 0; default: return k >= 0; }
    };
  }
  function need(args, min, max) {
    if (args.length < min || args.length > max) return E.value('Número de argumentos errado (' + args.length + ')');
    return null;
  }
  function scalar(v) { return v && v.range ? (v.vals.length === 1 && v.vals[0].length === 1 ? v.vals[0][0] : E.value('Intervalo onde se esperava um valor')) : v; }

  var FN = {};
  function def(names, lazy, fn) { names.split(' ').forEach(function (n) { FN[n] = { lazy: lazy, fn: fn }; }); }

  def('SOMA SUM', false, function (a) { var n = nums(a); if (isErr(n)) return n; return n.reduce(function (s, x) { return s + x; }, 0); });
  def('MÉDIA MEDIA AVERAGE', false, function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? n.reduce(function (s, x) { return s + x; }, 0) / n.length : E.div0(); });
  def('MÁXIMO MAXIMO MÁX MAX', false, function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? Math.max.apply(null, n) : 0; });
  def('MÍNIMO MINIMO MÍN MIN', false, function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? Math.min.apply(null, n) : 0; });
  def('CONT.NÚM CONT.NUM COUNT', false, function (a) { var c = 0; flat(a).forEach(function (x) { if (typeof x.v === 'number') c++; }); return c; });
  def('CONT.VALORES COUNTA', false, function (a) { var c = 0; flat(a).forEach(function (x) { if (x.v !== null && x.v !== '') c++; }); return c; });
  def('ABS', false, function (a) { var e = need(a, 1, 1); if (e) return e; var n = toNum(scalar(a[0])); return isErr(n) ? n : Math.abs(n); });
  def('RAIZ SQRT', false, function (a) { var e = need(a, 1, 1); if (e) return e; var n = toNum(scalar(a[0])); if (isErr(n)) return n; return n < 0 ? E.value('Raiz de número negativo') : Math.sqrt(n); });
  def('POTÊNCIA POTENCIA POWER', false, function (a) { var e = need(a, 2, 2); if (e) return e; var x = toNum(scalar(a[0])), y = toNum(scalar(a[1])); if (isErr(x)) return x; if (isErr(y)) return y; return Math.pow(x, y); });
  def('ARRED ROUND', false, function (a) {
    var e = need(a, 1, 2); if (e) return e;
    var x = toNum(scalar(a[0])), d = a.length > 1 ? toNum(scalar(a[1])) : 0; if (isErr(x)) return x; if (isErr(d)) return d;
    var f = Math.pow(10, d); return Math.round((x + (x >= 0 ? 1e-12 : -1e-12)) * f) / f;
  });
  def('INT', false, function (a) { var e = need(a, 1, 1); if (e) return e; var n = toNum(scalar(a[0])); return isErr(n) ? n : Math.floor(n); });
  def('MOD', false, function (a) { var e = need(a, 2, 2); if (e) return e; var x = toNum(scalar(a[0])), y = toNum(scalar(a[1])); if (isErr(x)) return x; if (isErr(y)) return y; if (y === 0) return E.div0(); return x - y * Math.floor(x / y); });
  def('CONCATENAR CONCAT', false, function (a) { var out = '', fl = flat(a); for (var i = 0; i < fl.length; i++) { if (isErr(fl[i].v)) return fl[i].v; out += toStr(fl[i].v); } return out; });
  def('MAIÚSCULA MAIUSCULA UPPER', false, function (a) { var e = need(a, 1, 1); if (e) return e; var v = scalar(a[0]); return isErr(v) ? v : toStr(v).toUpperCase(); });
  def('MINÚSCULA MINUSCULA LOWER', false, function (a) { var e = need(a, 1, 1); if (e) return e; var v = scalar(a[0]); return isErr(v) ? v : toStr(v).toLowerCase(); });
  def('NÚM.CARACT NUM.CARACT LEN', false, function (a) { var e = need(a, 1, 1); if (e) return e; var v = scalar(a[0]); return isErr(v) ? v : toStr(v).length; });
  def('E AND', false, function (a) { var fl = flat(a); for (var i = 0; i < fl.length; i++) { var b = toBool(fl[i].v); if (isErr(b)) return b; if (!b) return false; } return true; });
  def('OU OR', false, function (a) { var fl = flat(a); for (var i = 0; i < fl.length; i++) { var b = toBool(fl[i].v); if (isErr(b)) return b; if (b) return true; } return false; });
  def('NÃO NAO NOT', false, function (a) { var e = need(a, 1, 1); if (e) return e; var b = toBool(scalar(a[0])); return isErr(b) ? b : !b; });
  def('ÉERRO EERRO ISERROR', false, function (a) { return isErr(scalar(a[0])); });
  // preguiçosas: só avaliam o ramo necessário
  def('SE IF', true, function (args, ev) {
    if (args.length < 2 || args.length > 3) return E.value('SE precisa de 2 ou 3 argumentos');
    var c = toBool(scalar(ev(args[0]))); if (isErr(c)) return c;
    return c ? scalar(ev(args[1])) : (args.length > 2 ? scalar(ev(args[2])) : false);
  });
  def('SEERRO IFERROR', true, function (args, ev) {
    if (args.length !== 2) return E.value('SEERRO precisa de 2 argumentos');
    var v = scalar(ev(args[0])); return isErr(v) ? scalar(ev(args[1])) : v;
  });
  def('SOMASE SUMIF', false, function (a) {
    var e = need(a, 2, 3); if (e) return e;
    if (!a[0] || !a[0].range) return E.value('SOMASE precisa de um intervalo');
    var test = criteria(scalar(a[1])), src = a[0].vals, sum = a.length > 2 && a[2].range ? a[2].vals : src, s = 0;
    for (var r = 0; r < src.length; r++) for (var c = 0; c < src[r].length; c++) {
      if (test(src[r][c])) { var v = sum[r] && sum[r][c]; if (isErr(v)) return v; if (typeof v === 'number') s += v; }
    }
    return s;
  });
  def('CONT.SE COUNTIF', false, function (a) {
    var e = need(a, 2, 2); if (e) return e;
    if (!a[0] || !a[0].range) return E.value('CONT.SE precisa de um intervalo');
    var test = criteria(scalar(a[1])), n = 0;
    a[0].vals.forEach(function (row) { row.forEach(function (v) { if (test(v)) n++; }); });
    return n;
  });
  def('PROCV VLOOKUP', false, function (a) {
    var e = need(a, 3, 4); if (e) return e;
    var key = scalar(a[0]); if (isErr(key)) return key;
    if (!a[1] || !a[1].range) return E.value('PROCV precisa de um intervalo');
    var col = toNum(scalar(a[2])); if (isErr(col)) return col;
    var t = a[1].vals; col = Math.floor(col);
    if (col < 1 || col > t[0].length) return E.ref('Coluna ' + col + ' fora do intervalo');
    var approx = a.length > 3 ? toBool(scalar(a[3])) : true; if (isErr(approx)) return approx;
    if (!approx) { for (var r = 0; r < t.length; r++) if (cmp(t[r][0], key) === 0) return t[r][col - 1]; return E.na('PROCV não achou ' + toStr(key)); }
    var hit = -1; for (r = 0; r < t.length; r++) { if (t[r][0] === null) continue; if (cmp(t[r][0], key) <= 0) hit = r; else break; }
    return hit < 0 ? E.na('PROCV não achou ' + toStr(key)) : t[hit][col - 1];
  });

  // ---------------- planilha ----------------
  function Sheet() {
    this.cells = {};        // id -> { raw, ast, deps:[], value, error, fmt, bold }
    this.dependents = {};   // id -> { depId: true }
    this.lastRecalc = { count: 0, ms: 0, order: [] };
    this.listeners = [];
  }

  Sheet.prototype.get = function (id) { return this.cells[id]; };
  Sheet.prototype.value = function (id) { var c = this.cells[id]; return c ? c.value : null; };
  Sheet.prototype.raw = function (id) { var c = this.cells[id]; return c ? c.raw : ''; };

  function expandRange(ref) {
    var parts = ref.split(':'), a = parseId(parts[0]), b = parseId(parts[1]);
    if (!a || !b) return null;
    var r0 = Math.min(a.r, b.r), r1 = Math.max(a.r, b.r), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c), ids = [];
    for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) ids.push(idOf(r, c));
    return { ids: ids, r0: r0, r1: r1, c0: c0, c1: c1 };
  }
  function collectDeps(ast, out) {
    if (!ast) return out;
    switch (ast.type) {
      case 'ref': var p = parseId(ast.ref); if (p) out[idOf(p.r, p.c)] = 1; break;
      case 'range': var ex = expandRange(ast.ref); if (ex) ex.ids.forEach(function (i) { out[i] = 1; }); break;
      case 'unary': case 'percent': case 'group': collectDeps(ast.expr, out); break;
      case 'bin': collectDeps(ast.left, out); collectDeps(ast.right, out); break;
      case 'call': ast.args.forEach(function (a) { collectDeps(a, out); }); break;
    }
    return out;
  }

  Sheet.prototype.evalAst = function (ast) {
    var self = this;
    function ev(n) {
      switch (n.type) {
        case 'num': case 'str': case 'bool': return n.value;
        case 'empty': return null;
        case 'errlit': return E.ref('Referência apagada ou fora da planilha');
        case 'group': return ev(n.expr);
        case 'ref':
          var p = parseId(n.ref); if (!p) return E.ref(n.ref + ' não existe');
          return self.value(idOf(p.r, p.c));
        case 'range':
          var ex = expandRange(n.ref); if (!ex) return E.ref(n.ref + ' não existe');
          var vals = [];
          for (var r = ex.r0; r <= ex.r1; r++) { var row = []; for (var c = ex.c0; c <= ex.c1; c++) row.push(self.value(idOf(r, c))); vals.push(row); }
          return { range: true, vals: vals };
        case 'name': return E.name(n.name);
        case 'unary':
          var u = toNum(scalar(ev(n.expr))); if (isErr(u)) return u; return n.op === '-' ? -u : u;
        case 'percent':
          var pc = toNum(scalar(ev(n.expr))); if (isErr(pc)) return pc; return pc / 100;
        case 'bin':
          var L = scalar(ev(n.left)); if (isErr(L)) return L;
          var R = scalar(ev(n.right)); if (isErr(R)) return R;
          if (n.op === '&') return toStr(L) + toStr(R);
          if (n.op === '=' ) return cmp(L, R) === 0;
          if (n.op === '<>') return cmp(L, R) !== 0;
          if (n.op === '<' ) return cmp(L, R) < 0;
          if (n.op === '>' ) return cmp(L, R) > 0;
          if (n.op === '<=') return cmp(L, R) <= 0;
          if (n.op === '>=') return cmp(L, R) >= 0;
          var a = toNum(L); if (isErr(a)) return a;
          var b = toNum(R); if (isErr(b)) return b;
          switch (n.op) {
            case '+': return a + b; case '-': return a - b; case '*': return a * b;
            case '/': return b === 0 ? E.div0() : a / b;
            case '^': var pw = Math.pow(a, b); return isFinite(pw) ? pw : E.value('Potência inválida');
          }
          return E.value();
        case 'call':
          var f = FN[n.name]; if (!f) return E.name(n.name);
          if (f.lazy) return f.fn(n.args, ev);
          var args = n.args.map(ev);
          var res = f.fn(args);
          return res;
      }
      return E.value();
    }
    var out = scalar(ev(ast));
    if (typeof out === 'number' && !isFinite(out)) return E.div0();
    return out;
  };

  // grava a célula sem recalcular (usado em lote)
  Sheet.prototype._write = function (id, raw) {
    var old = this.cells[id], self = this;
    if (old && old.deps) old.deps.forEach(function (d) { if (self.dependents[d]) delete self.dependents[d][id]; });
    raw = raw == null ? '' : String(raw);
    var keep = old ? { fmt: old.fmt, bold: old.bold } : {};
    if (raw === '' && !keep.fmt && !keep.bold) { delete this.cells[id]; return; }
    var cell = { raw: raw, ast: null, deps: [], value: null, error: null, fmt: keep.fmt, bold: keep.bold };
    if (raw.charAt(0) === '=' && raw.length > 1) {
      try {
        cell.ast = parse(raw.slice(1));
        cell.deps = Object.keys(collectDeps(cell.ast, {}));
        cell.deps.forEach(function (d) { (self.dependents[d] = self.dependents[d] || {})[id] = true; });
      } catch (e) { cell.value = E.parse(e.message); cell.parseError = e.message; }
    } else if (raw === '') {
      cell.value = null;
    } else {
      var n = parseLiteralNumber(raw);
      if (n !== null) { cell.value = n; if (!cell.fmt) { if (/^R\$/i.test(raw.trim())) cell.fmt = 'brl'; else if (/%\s*$/.test(raw)) cell.fmt = 'pct'; } }
      else { var u = raw.toUpperCase(); cell.value = u === 'VERDADEIRO' ? true : u === 'FALSO' ? false : raw; }
    }
    this.cells[id] = cell;
  };

  // dependentes diretos e indiretos de um conjunto de células
  Sheet.prototype._affected = function (ids) {
    var seen = {}, stack = ids.slice(), self = this;
    while (stack.length) {
      var id = stack.pop();
      if (seen[id]) continue; seen[id] = 1;
      var deps = self.dependents[id];
      if (deps) for (var k in deps) if (!seen[k]) stack.push(k);
    }
    return Object.keys(seen);
  };

  // Tarjan sobre o subgrafo afetado (aresta: célula -> quem depende dela)
  Sheet.prototype._order = function (nodes) {
    var inSet = {}, self = this; nodes.forEach(function (n) { inSet[n] = 1; });
    var index = 0, idx = {}, low = {}, onStack = {}, stack = [], sccs = [];
    function strong(v) {
      idx[v] = low[v] = index++; stack.push(v); onStack[v] = 1;
      var ds = self.dependents[v];
      if (ds) for (var w in ds) {
        if (!inSet[w]) continue;
        if (idx[w] === undefined) { strong(w); low[v] = Math.min(low[v], low[w]); }
        else if (onStack[w]) low[v] = Math.min(low[v], idx[w]);
      }
      if (low[v] === idx[v]) {
        var comp = [], x;
        do { x = stack.pop(); delete onStack[x]; comp.push(x); } while (x !== v);
        sccs.push(comp);
      }
    }
    nodes.forEach(function (n) { if (idx[n] === undefined) strong(n); });
    sccs.reverse(); // Tarjan devolve em ordem topológica reversa
    return sccs.map(function (comp) {
      var cyc = comp.length > 1 || (self.dependents[comp[0]] && self.dependents[comp[0]][comp[0]]);
      return { ids: comp, cycle: !!cyc };
    });
  };

  Sheet.prototype._recalc = function (changed) {
    var t0 = (typeof performance !== 'undefined' ? performance : Date).now(), self = this;
    var nodes = this._affected(changed), comps = this._order(nodes), order = [], cycles = [];
    comps.forEach(function (comp) {
      comp.ids.forEach(function (id) {
        var c = self.cells[id];
        if (!c || !c.ast) return;
        if (comp.cycle) { c.value = E.cycle(); cycles.push(id); }
        else { c.value = self.evalAst(c.ast); }
        order.push(id);
      });
    });
    this.lastRecalc = { count: order.length, ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, order: order, cycles: cycles };
    this.listeners.forEach(function (fn) { fn(self.lastRecalc, changed); });
    return this.lastRecalc;
  };

  Sheet.prototype.set = function (id, raw) { this._write(id, raw); return this._recalc([id]); };
  Sheet.prototype.setMany = function (map) {
    var ids = Object.keys(map), self = this;
    ids.forEach(function (id) { self._write(id, map[id]); });
    return this._recalc(ids);
  };
  Sheet.prototype.recalcAll = function () { return this._recalc(Object.keys(this.cells)); };
  Sheet.prototype.clear = function () { this.cells = {}; this.dependents = {}; };

  Sheet.prototype.precedents = function (id) { var c = this.cells[id]; return c && c.deps ? c.deps.slice() : []; };
  Sheet.prototype.dependentsOf = function (id) { return Object.keys(this.dependents[id] || {}); };

  Sheet.prototype.display = function (id) {
    var c = this.cells[id]; if (!c) return '';
    var v = c.value;
    if (isErr(v)) return v.err;
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
    if (typeof v === 'number') {
      if (c.fmt === 'brl') return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      if (c.fmt === 'pct') return (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
      if (c.fmt === 'num') return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return fmtNumber(v);
    }
    return String(v);
  };

  Sheet.prototype.toJSON = function () {
    var out = {}, self = this;
    Object.keys(this.cells).forEach(function (id) { var c = self.cells[id]; out[id] = { r: c.raw }; if (c.fmt) out[id].f = c.fmt; if (c.bold) out[id].b = 1; });
    return out;
  };
  Sheet.prototype.load = function (obj) {
    this.clear(); var self = this;
    Object.keys(obj).forEach(function (id) {
      var o = obj[id]; self.cells[id] = { fmt: o.f, bold: !!o.b }; self._write(id, o.r);
    });
    return this.recalcAll();
  };

  // ---------------- copiar com referências relativas ----------------
  function shiftFormula(raw, dr, dc) {
    if (raw.charAt(0) !== '=') return raw;
    var toks;
    try { toks = tokenize(raw.slice(1)); } catch (e) { return raw; }
    var src = raw.slice(1), out = '', last = 0;
    toks.forEach(function (t) {
      if (t.t !== 'ref' && t.t !== 'range') return;
      var len = rawLenAt(src, t.p);
      var shifted = t.v.split(':').map(function (part) {
        var m = /^(\$?)([A-Z])(\$?)(\d+)$/.exec(part);
        var c = m[2].charCodeAt(0) - 65, r = +m[4] - 1;
        if (!m[1]) c += dc; if (!m[3]) r += dr;
        if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return '#REF!';
        return m[1] + colName(c) + m[3] + (r + 1);
      }).join(':');
      out += src.slice(last, t.p) + (shifted.indexOf('#REF!') >= 0 ? '#REF!' : shifted);
      last = t.p + len;
    });
    return '=' + out + src.slice(last);
  }
  function rawLenAt(src, p) { var m = RE_REF.exec(src.slice(p)); return m ? m[0].length : 0; }

  // ---------------- CSV ----------------
  function toCSV(sheet, values) {
    var maxR = 0, maxC = 0;
    Object.keys(sheet.cells).forEach(function (id) { var p = parseId(id); if (p) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); } });
    var lines = [];
    for (var r = 0; r <= maxR; r++) {
      var row = [];
      for (var c = 0; c <= maxC; c++) {
        var id = idOf(r, c), v = values ? sheet.display(id) : sheet.raw(id);
        row.push(/[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
      }
      lines.push(row.join(';'));
    }
    return lines.join('\n');
  }
  function parseCSV(text) {
    var rows = [], row = [], cur = '', q = false, sep = text.indexOf(';') >= 0 ? ';' : ',';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  root.CalcEngine = {
    COLS: COLS, ROWS: ROWS, Sheet: Sheet, tokenize: tokenize, parse: parse, parseId: parseId, idOf: idOf, colName: colName,
    expandRange: expandRange, shiftFormula: shiftFormula, toCSV: toCSV, parseCSV: parseCSV, isErr: isErr, FN: FN,
    parseLiteralNumber: parseLiteralNumber
  };
  if (typeof module !== 'undefined') module.exports = root.CalcEngine;
})(typeof window !== 'undefined' ? window : globalThis);
