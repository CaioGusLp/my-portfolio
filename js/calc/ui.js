/* CalcJS — interface da planilha: grade, edição, seleção, copiar/colar, desfazer,
   inspetor da árvore sintática, setas de dependência e gráfico ao vivo. */
(function () {
  'use strict';
  var $ = Lab.$, $$ = Lab.$$, C = CalcEngine, esc = Lab.esc;
  var KEY = 'calcjs-v1';
  var REF_COLORS = ['#38bdf8', '#f472b6', '#a3e635', '#facc15', '#c084fc', '#fb923c', '#2dd4bf', '#f87171'];

  var sheet = new C.Sheet();
  var grid = $('#cj-grid'), scroller = $('#cj-scroll'), svg = $('#cj-arrows');
  var nameBox = $('#cj-name'), fx = $('#cj-fx'), fxState = $('#cj-fx-state');
  var editor = $('#cj-editor');
  var tds = {};                                   // id -> td
  var sel = { ar: 3, ac: 3, fr: 3, fc: 3 };       // âncora e foco
  var editing = null;                             // { id, source: 'cell'|'bar', orig }
  var point = null;                               // modo apontar: { start, end, anchor }
  var clip = null;                                // cópia interna
  var undo = [], redo = [];
  var chartRange = 'A4:D9';
  var showArrows = true;

  // ---------------- grade ----------------
  function build() {
    var h = '<thead><tr><th class="cj-corner"></th>';
    for (var c = 0; c < C.COLS; c++) h += '<th data-col="' + c + '">' + C.colName(c) + '</th>';
    h += '</tr></thead><tbody>';
    for (var r = 0; r < C.ROWS; r++) {
      h += '<tr><th data-row="' + r + '">' + (r + 1) + '</th>';
      for (c = 0; c < C.COLS; c++) h += '<td data-r="' + r + '" data-c="' + c + '"></td>';
      h += '</tr>';
    }
    grid.innerHTML = h + '</tbody>';
    $$('td', grid).forEach(function (td) { tds[C.idOf(+td.dataset.r, +td.dataset.c)] = td; });
  }

  function paintCell(id) {
    var td = tds[id]; if (!td) return;
    var cell = sheet.get(id), txt = sheet.display(id), v = cell ? cell.value : null;
    td.textContent = txt;
    td.className = '';
    if (cell) {
      if (C.isErr(v)) td.classList.add('is-err');
      else if (typeof v === 'number') td.classList.add('is-num');
      else if (typeof v === 'boolean') td.classList.add('is-bool');
      if (cell.ast) td.classList.add('is-formula');
      if (cell.bold) td.classList.add('is-bold');
      td.title = C.isErr(v) ? v.err + ' — ' + v.why : '';
    } else td.title = '';
  }
  function paintAll() { Object.keys(tds).forEach(paintCell); }

  // efeito de propagação: as células recalculadas piscam na ordem topológica
  function flash(order) {
    if (Lab.reduceMotion) return;
    order.forEach(function (id, i) {
      var td = tds[id]; if (!td) return;
      td.style.setProperty('--fd', Math.min(i * 45, 900) + 'ms');
      td.classList.remove('flash'); void td.offsetWidth; td.classList.add('flash');
    });
  }

  sheet.listeners.push(function (info, changed) {
    changed.forEach(paintCell);
    info.order.forEach(paintCell);
    flash(info.order.filter(function (id) { return changed.indexOf(id) < 0; }));
    $('#cj-recalc').innerHTML = '<b>' + info.count + '</b> fórmula' + (info.count === 1 ? '' : 's') + ' recalculada' + (info.count === 1 ? '' : 's') + ' em <b>' + info.ms.toFixed(2) + ' ms</b>';
    var cyc = info.cycles && info.cycles.length;
    $('#cj-cycle').hidden = !cyc;
    if (cyc) $('#cj-cycle').innerHTML = '<i class="bi bi-arrow-repeat"></i> Referência circular em ' + info.cycles.join(', ');
    renderOrder(info.order);
    save();
    drawChart();
  });

  // ---------------- seleção ----------------
  function rect() { return { r0: Math.min(sel.ar, sel.fr), r1: Math.max(sel.ar, sel.fr), c0: Math.min(sel.ac, sel.fc), c1: Math.max(sel.ac, sel.fc) }; }
  function curId() { return C.idOf(sel.fr, sel.fc); }
  function rectRef(R) { var a = C.idOf(R.r0, R.c0), b = C.idOf(R.r1, R.c1); return a === b ? a : a + ':' + b; }

  function select(r, c, extend) {
    r = Math.max(0, Math.min(C.ROWS - 1, r)); c = Math.max(0, Math.min(C.COLS - 1, c));
    if (!extend) { sel.ar = r; sel.ac = c; }
    sel.fr = r; sel.fc = c;
    renderSelection();
  }
  function renderSelection() {
    $$('.is-sel, .is-cur, .is-prec, .is-dep', grid).forEach(function (td) { td.classList.remove('is-sel', 'is-cur', 'is-prec', 'is-dep'); td.style.removeProperty('--rc'); });
    $$('th.is-hl', grid).forEach(function (th) { th.classList.remove('is-hl'); });
    var R = rect();
    for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) tds[C.idOf(r, c)].classList.add('is-sel');
    for (c = R.c0; c <= R.c1; c++) $('th[data-col="' + c + '"]', grid).classList.add('is-hl');
    for (r = R.r0; r <= R.r1; r++) $('th[data-row="' + r + '"]', grid).classList.add('is-hl');
    var id = curId(), td = tds[id];
    td.classList.add('is-cur');
    nameBox.value = rectRef(R);
    if (!editing) { fx.value = sheet.raw(id); }
    highlightRefs(editing ? editorText() : sheet.raw(id));
    sheet.dependentsOf(id).forEach(function (d) { if (tds[d]) tds[d].classList.add('is-dep'); });
    ensureVisible(td);
    inspect(id);
    stats();
    drawArrows();
  }
  function ensureVisible(td) {
    var s = scroller, top = td.offsetTop, left = td.offsetLeft, hh = 30, hw = 46;
    if (top - hh < s.scrollTop) s.scrollTop = top - hh;
    else if (top + td.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = top + td.offsetHeight - s.clientHeight;
    if (left - hw < s.scrollLeft) s.scrollLeft = left - hw;
    else if (left + td.offsetWidth > s.scrollLeft + s.clientWidth) s.scrollLeft = left + td.offsetWidth - s.clientWidth;
  }

  // referências coloridas, como no Excel
  function refTokens(raw) {
    if (!raw || raw.charAt(0) !== '=') return [];
    try { return C.tokenize(raw.slice(1)).filter(function (t) { return t.t === 'ref' || t.t === 'range'; }); } catch (e) { return []; }
  }
  function highlightRefs(raw) {
    var toks = refTokens(raw), seen = {};
    toks.forEach(function (t, i) {
      var key = t.v.replace(/\$/g, ''); if (seen[key] !== undefined) return; seen[key] = i;
      var color = REF_COLORS[Object.keys(seen).length - 1 & 7];
      var ids = t.t === 'range' ? (C.expandRange(key) || { ids: [] }).ids : [key];
      ids.forEach(function (id) { var p = C.parseId(id); if (p && tds[C.idOf(p.r, p.c)]) { var td = tds[C.idOf(p.r, p.c)]; td.classList.add('is-prec'); td.style.setProperty('--rc', color); } });
    });
    renderFxMirror(raw);
  }
  function renderFxMirror(raw) {
    var m = $('#cj-fx-mirror');
    $('.cj-fxwrap').classList.toggle('plain', !(raw && raw.charAt(0) === '='));
    if (!raw || raw.charAt(0) !== '=') { m.innerHTML = ''; fxState.className = 'cj-fx-state'; fxState.textContent = raw ? 'valor' : ''; return; }
    var src = raw.slice(1), toks, out = '=', last = 0, k = 0, colorOf = {};
    try { toks = C.tokenize(src); } catch (e) { m.innerHTML = ''; fxState.className = 'cj-fx-state bad'; fxState.textContent = e.message; return; }
    toks.forEach(function (t) {
      if (t.t === 'eof') return;
      var len = t.t === 'ref' || t.t === 'range' ? (/^\$?[A-Za-z]\$?\d+(?::\$?[A-Za-z]\$?\d+)?/.exec(src.slice(t.p)) || [''])[0].length
        : t.t === 'str' ? strLen(src, t.p) : (t.raw || String(t.v)).length;
      out += esc(src.slice(last, t.p));
      var piece = esc(src.substr(t.p, len)), cls = 'tk-' + t.t;
      if (t.t === 'ref' || t.t === 'range') {
        var key = t.v.replace(/\$/g, ''); if (colorOf[key] === undefined) colorOf[key] = REF_COLORS[k++ & 7];
        out += '<span style="color:' + colorOf[key] + '">' + piece + '</span>';
      } else out += '<span class="' + cls + '">' + piece + '</span>';
      last = t.p + len;
    });
    m.innerHTML = out + esc(src.slice(last));
    try { C.parse(src); fxState.className = 'cj-fx-state ok'; fxState.textContent = 'sintaxe ok'; }
    catch (e) { fxState.className = 'cj-fx-state bad'; fxState.textContent = e.message; }
  }
  function strLen(src, p) { var j = p + 1; while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { j += 2; continue; } return j - p + 1; } j++; } return src.length - p; }

  // ---------------- inspetor ----------------
  function inspect(id) {
    var cell = sheet.get(id), box = $('#cj-inspect');
    var v = cell ? cell.value : null;
    var head = '<div class="cj-ins-head"><b>' + id + '</b><span class="cj-type">' + typeName(v, cell) + '</span></div>';
    if (!cell) { box.innerHTML = head + '<p class="lab-hint">Célula vazia. Digite um valor ou uma fórmula começando com <kbd>=</kbd>.</p>'; return; }
    var h = head + '<div class="cj-ins-val">' + esc(sheet.display(id) || '—') + '</div>';
    if (C.isErr(v)) h += '<p class="cj-why"><i class="bi bi-exclamation-triangle"></i> ' + esc(v.why) + '</p>';
    if (cell.ast) {
      h += '<span class="lab-label">Árvore sintática</span><div class="cj-ast">' + astHtml(cell.ast) + '</div>';
    }
    var pre = sheet.precedents(id), dep = sheet.dependentsOf(id);
    h += '<span class="lab-label">Depende de <b>' + pre.length + '</b></span><div class="cj-chips">' + (pre.length ? chips(pre) : '<em>nada</em>') + '</div>';
    h += '<span class="lab-label">Usada por <b>' + dep.length + '</b></span><div class="cj-chips">' + (dep.length ? chips(dep) : '<em>ninguém</em>') + '</div>';
    box.innerHTML = h;
  }
  function chips(ids) {
    var max = 24, s = ids.slice(0, max).map(function (i) { return '<button type="button" data-go="' + i + '">' + i + '</button>'; }).join('');
    return s + (ids.length > max ? '<em>+' + (ids.length - max) + '</em>' : '');
  }
  function typeName(v, cell) {
    if (!cell) return 'vazia';
    if (C.isErr(v)) return 'erro';
    if (cell.ast) return 'fórmula → ' + (typeof v === 'number' ? 'número' : typeof v === 'boolean' ? 'lógico' : 'texto');
    return typeof v === 'number' ? 'número' : typeof v === 'boolean' ? 'lógico' : 'texto';
  }
  function astHtml(n) {
    var label, kids = [];
    switch (n.type) {
      case 'num': label = '<span class="tk-num">' + C.parseLiteralNumber(String(n.value)) + '</span>'; break;
      case 'str': label = '<span class="tk-str">"' + esc(n.value) + '"</span>'; break;
      case 'bool': label = '<span class="tk-bool">' + (n.value ? 'VERDADEIRO' : 'FALSO') + '</span>'; break;
      case 'ref': label = '<span class="tk-ref">' + n.ref + '</span> <small>= ' + esc(valStr(sheet.value(cleanId(n.ref)))) + '</small>'; break;
      case 'range': label = '<span class="tk-ref">' + n.ref + '</span> <small>intervalo</small>'; break;
      case 'bin': label = '<span class="tk-op">' + esc(n.op) + '</span>'; kids = [n.left, n.right]; break;
      case 'unary': label = '<span class="tk-op">' + n.op + '</span> <small>unário</small>'; kids = [n.expr]; break;
      case 'percent': label = '<span class="tk-op">%</span>'; kids = [n.expr]; break;
      case 'group': label = '<span class="tk-op">( )</span>'; kids = [n.expr]; break;
      case 'call': label = '<span class="tk-id">' + n.name + '</span>()' + (C.FN[n.name] ? '' : ' <small class="bad">desconhecida</small>'); kids = n.args; break;
      case 'name': label = '<span class="tk-id bad">' + n.name + '</span>'; break;
      case 'errlit': label = '<span class="bad">#REF!</span>'; break;
      default: label = n.type;
    }
    return '<div class="cj-node"><span>' + label + '</span>' + (kids.length ? '<div class="cj-kids">' + kids.map(astHtml).join('') + '</div>' : '') + '</div>';
  }
  function cleanId(ref) { var p = C.parseId(ref); return p ? C.idOf(p.r, p.c) : ref; }
  function valStr(v) { return C.isErr(v) ? v.err : v === null ? 'vazio' : typeof v === 'boolean' ? (v ? 'VERDADEIRO' : 'FALSO') : typeof v === 'number' ? (Math.round(v * 1e6) / 1e6).toLocaleString('pt-BR') : '"' + v + '"'; }

  function renderOrder(order) {
    var box = $('#cj-order');
    box.innerHTML = order.length ? order.slice(0, 40).map(function (id, i) { return '<span style="--i:' + i + '">' + id + '</span>'; }).join('<i class="bi bi-chevron-right"></i>') + (order.length > 40 ? ' …' : '') : '<em>nenhuma fórmula afetada</em>';
  }

  // ---------------- setas de dependência ----------------
  function center(id) { var td = tds[id]; return { x: td.offsetLeft + td.offsetWidth / 2, y: td.offsetTop + td.offsetHeight / 2 }; }
  function drawArrows() {
    svg.setAttribute('width', grid.offsetWidth); svg.setAttribute('height', grid.offsetHeight);
    var html = '<defs><marker id="cj-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffa500"/></marker>' +
      '<marker id="cj-ahg" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#00ff88"/></marker></defs>';
    if (!showArrows || editing) { svg.innerHTML = html; return; }
    var id = curId(), cell = sheet.get(id), to = center(id);
    if (cell && cell.ast) {
      refTokens(cell.raw).forEach(function (t) {
        var from;
        if (t.t === 'range') {
          var ex = C.expandRange(t.v.replace(/\$/g, '')); if (!ex) return;
          var a = tds[C.idOf(ex.r0, ex.c0)], b = tds[C.idOf(ex.r1, ex.c1)];
          var x0 = a.offsetLeft, y0 = a.offsetTop, x1 = b.offsetLeft + b.offsetWidth, y1 = b.offsetTop + b.offsetHeight;
          html += '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" rx="3" fill="rgba(255,165,0,.06)" stroke="#ffa500" stroke-width="1" stroke-dasharray="4 3"/>';
          from = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
        } else { var p = C.parseId(t.v); if (!p) return; from = center(C.idOf(p.r, p.c)); }
        html += curve(from, to, '#ffa500', 'cj-ah');
      });
    }
    sheet.dependentsOf(id).slice(0, 30).forEach(function (d) { html += curve(to, center(d), '#00ff88', 'cj-ahg', true); });
    svg.innerHTML = html;
  }
  function curve(a, b, color, marker, dashed) {
    if (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1) return '';
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.min(60, Math.abs(a.x - b.x) * 0.25 + 18);
    return '<circle cx="' + a.x + '" cy="' + a.y + '" r="3" fill="' + color + '"/><path d="M' + a.x + ',' + a.y + ' Q' + mx + ',' + my + ' ' + b.x + ',' + b.y + '" fill="none" stroke="' + color + '" stroke-width="1.6" ' + (dashed ? 'stroke-dasharray="5 4" ' : '') + 'marker-end="url(#' + marker + ')" opacity=".9"/>';
  }

  // ---------------- estatísticas da seleção ----------------
  function stats() {
    var R = rect(), n = 0, sum = 0, cnt = 0;
    for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) {
      var v = sheet.value(C.idOf(r, c));
      if (v !== null && v !== '') cnt++;
      if (typeof v === 'number') { n++; sum += v; }
    }
    $('#cj-stats').innerHTML = n > 0 ? 'Soma <b>' + fmt(sum) + '</b> · Média <b>' + fmt(sum / n) + '</b> · Contagem <b>' + cnt + '</b>' : (cnt ? 'Contagem <b>' + cnt + '</b>' : '');
  }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('pt-BR'); }

  // ---------------- edição ----------------
  function editorText() { return editing ? (editing.source === 'bar' ? fx.value : editor.value) : ''; }
  function startEdit(initial, source) {
    var id = curId();
    editing = { id: id, source: source || 'cell', orig: sheet.raw(id) };
    if (editing.source === 'cell') {
      var td = tds[id];
      editor.style.left = td.offsetLeft + 'px'; editor.style.top = td.offsetTop + 'px';
      editor.style.minWidth = td.offsetWidth + 'px'; editor.style.height = td.offsetHeight + 'px';
      editor.value = initial != null ? initial : editing.orig;
      editor.hidden = false; editor.focus();
      var L = editor.value.length; editor.setSelectionRange(L, L);
      fx.value = editor.value;
    }
    grid.classList.add('is-editing');
    drawArrows();
  }
  function commit(move) {
    if (!editing) return;
    var id = editing.id, val = editorText();
    editor.hidden = true; editing = null; point = null; grid.classList.remove('is-editing');
    if (val !== sheet.raw(id)) apply([{ id: id, raw: val }], 'Editar ' + id);
    if (move === 'down') select(sel.fr + 1, sel.fc); else if (move === 'right') select(sel.fr, sel.fc + 1); else if (move === 'up') select(sel.fr - 1, sel.fc); else renderSelection();
    grid.focus({ preventScroll: true });
  }
  function cancel() {
    if (!editing) return;
    editor.hidden = true; editing = null; point = null; grid.classList.remove('is-editing');
    renderSelection(); grid.focus({ preventScroll: true });
  }
  function canPoint() {
    if (!editing) return false;
    var t = editorText();
    if (t.charAt(0) !== '=') return false;
    var input = editing.source === 'bar' ? fx : editor;
    var before = t.slice(0, input.selectionStart).replace(/\s+$/, '');
    if (point) return true;
    return /[=+\-*/^(;,<>&:]$/.test(before);
  }
  function insertRef(ref) {
    var input = editing.source === 'bar' ? fx : editor, t = input.value;
    if (!point) point = { start: input.selectionStart, end: input.selectionStart };
    input.value = t.slice(0, point.start) + ref + t.slice(point.end);
    point.end = point.start + ref.length;
    input.setSelectionRange(point.end, point.end);
    if (editing.source === 'cell') fx.value = input.value; else editor.value = input.value;
    highlightRefs(input.value);
  }

  // ---------------- alterações com desfazer ----------------
  function snapshot(id) { var c = sheet.get(id); return c ? { raw: c.raw, fmt: c.fmt, bold: c.bold } : { raw: '', fmt: undefined, bold: undefined }; }
  function apply(changes, label) {
    var batch = { label: label, items: [] }, map = {};
    changes.forEach(function (ch) {
      var before = snapshot(ch.id);
      var after = { raw: ch.raw !== undefined ? ch.raw : before.raw, fmt: 'fmt' in ch ? ch.fmt : before.fmt, bold: 'bold' in ch ? ch.bold : before.bold };
      batch.items.push({ id: ch.id, before: before, after: after });
    });
    write(batch.items.map(function (it) { return { id: it.id, s: it.after }; }));
    undo.push(batch); if (undo.length > 200) undo.shift(); redo = [];
    updateUndoButtons();
  }
  function write(list) {
    var map = {};
    list.forEach(function (x) {
      var c = sheet.get(x.id);
      if (!c && (x.s.fmt || x.s.bold)) { sheet.cells[x.id] = { raw: '', fmt: x.s.fmt, bold: x.s.bold }; c = sheet.cells[x.id]; }
      if (c) { c.fmt = x.s.fmt; c.bold = x.s.bold; }
      map[x.id] = x.s.raw;
    });
    sheet.setMany(map);
    list.forEach(function (x) { var c = sheet.get(x.id); if (c) { c.fmt = x.s.fmt; c.bold = x.s.bold; } paintCell(x.id); });
    save(); renderSelection();
  }
  function doUndo() { var b = undo.pop(); if (!b) return; write(b.items.map(function (it) { return { id: it.id, s: it.before }; })); redo.push(b); updateUndoButtons(); Lab.toast('Desfeito: ' + b.label); }
  function doRedo() { var b = redo.pop(); if (!b) return; write(b.items.map(function (it) { return { id: it.id, s: it.after }; })); undo.push(b); updateUndoButtons(); Lab.toast('Refeito: ' + b.label); }
  function updateUndoButtons() { $('#cj-undo').disabled = !undo.length; $('#cj-redo').disabled = !redo.length; }

  function eachSel(fn) { var R = rect(), out = []; for (var r = R.r0; r <= R.r1; r++) for (var c = R.c0; c <= R.c1; c++) out.push(fn(C.idOf(r, c), r, c)); return out; }
  function setFmt(f) { apply(eachSel(function (id) { return { id: id, fmt: f }; }), 'Formatar'); }
  function toggleBold() { var on = !(sheet.get(curId()) || {}).bold; apply(eachSel(function (id) { return { id: id, bold: on }; }), 'Negrito'); }
  function clearSel() { apply(eachSel(function (id) { return { id: id, raw: '' }; }), 'Apagar ' + rectRef(rect())); }

  // ---------------- copiar e colar ----------------
  function copy(cut) {
    var R = rect(), rows = [], tsv = [];
    for (var r = R.r0; r <= R.r1; r++) {
      var row = [], trow = [];
      for (var c = R.c0; c <= R.c1; c++) { var id = C.idOf(r, c); row.push(snapshot(id)); trow.push(sheet.display(id)); }
      rows.push(row); tsv.push(trow.join('\t'));
    }
    clip = { r0: R.r0, c0: R.c0, rows: rows, text: tsv.join('\n'), cut: !!cut, rect: R };
    try { navigator.clipboard && navigator.clipboard.writeText(clip.text).catch(function () {}); } catch (e) {}
    $$('.is-clip', grid).forEach(function (td) { td.classList.remove('is-clip'); });
    eachSel(function (id) { tds[id].classList.add('is-clip'); });
    Lab.toast((cut ? 'Recortado: ' : 'Copiado: ') + rectRef(R));
  }
  function paste(text) {
    var changes = [], tr = sel.fr < sel.ar ? sel.fr : Math.min(sel.ar, sel.fr), tc = Math.min(sel.ac, sel.fc);
    if (clip && (!text || text === clip.text)) {
      var dr = tr - clip.r0, dc = tc - clip.c0;
      clip.rows.forEach(function (row, i) { row.forEach(function (s, j) {
        var r = tr + i, c = tc + j; if (r >= C.ROWS || c >= C.COLS) return;
        changes.push({ id: C.idOf(r, c), raw: clip.cut ? s.raw : C.shiftFormula(s.raw, dr, dc), fmt: s.fmt, bold: s.bold });
      }); });
      if (clip.cut) {
        var target = {}; changes.forEach(function (ch) { target[ch.id] = 1; });
        for (var r = clip.rect.r0; r <= clip.rect.r1; r++) for (var c = clip.rect.c0; c <= clip.rect.c1; c++) { var id = C.idOf(r, c); if (!target[id]) changes.push({ id: id, raw: '', fmt: undefined, bold: undefined }); }
        clip = null; $$('.is-clip', grid).forEach(function (td) { td.classList.remove('is-clip'); });
      }
    } else if (text) {
      text.replace(/\r/g, '').split('\n').forEach(function (line, i) {
        if (line === '' && i > 0) return;
        line.split('\t').forEach(function (v, j) { var r = tr + i, c = tc + j; if (r < C.ROWS && c < C.COLS) changes.push({ id: C.idOf(r, c), raw: v }); });
      });
    }
    if (changes.length) apply(changes, 'Colar');
  }

  // ---------------- gráfico ao vivo ----------------
  function drawChart() {
    var cv = $('#cj-chart'); if (!cv || !cv.offsetWidth) return;
    var dpr = Math.min(2, devicePixelRatio || 1), w = cv.offsetWidth, h = cv.offsetHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    $('#cj-chart-ref').textContent = chartRange;
    var ex = C.expandRange(chartRange.indexOf(':') > 0 ? chartRange : chartRange + ':' + chartRange); if (!ex) return;
    // rótulos: primeira coluna com texto; valores: última coluna numérica
    var labelCol = -1, valCol = -1;
    for (var c = ex.c0; c <= ex.c1; c++) {
      var anyNum = false, anyTxt = false;
      for (var r = ex.r0; r <= ex.r1; r++) { var v = sheet.value(C.idOf(r, c)); if (typeof v === 'number') anyNum = true; else if (typeof v === 'string' && v) anyTxt = true; }
      if (anyTxt && labelCol < 0) labelCol = c;
      if (anyNum) valCol = c;
    }
    if (valCol < 0) { g.fillStyle = '#6b6b78'; g.font = '12px JetBrains Mono, monospace'; g.textAlign = 'center'; g.fillText('sem números neste intervalo', w / 2, h / 2); return; }
    var items = [];
    for (r = ex.r0; r <= ex.r1; r++) {
      var val = sheet.value(C.idOf(r, valCol));
      if (typeof val !== 'number') continue;
      items.push({ v: val, l: labelCol >= 0 ? String(sheet.display(C.idOf(r, labelCol)) || '') : C.idOf(r, valCol) });
    }
    var max = Math.max.apply(null, items.map(function (i) { return Math.abs(i.v); })) || 1;
    var rowH = Math.min(30, (h - 10) / items.length), labW = Math.min(130, w * 0.42);
    g.font = '11px Poppins, sans-serif'; g.textBaseline = 'middle';
    items.forEach(function (it, i) {
      var y = 5 + i * rowH, bw = Math.max(2, (w - labW - 70) * Math.abs(it.v) / max);
      g.fillStyle = '#a0a0ab'; g.textAlign = 'right';
      var lab = it.l.length > 20 ? it.l.slice(0, 19) + '…' : it.l;
      g.fillText(lab, labW - 8, y + rowH / 2);
      var grad = g.createLinearGradient(labW, 0, labW + bw, 0); grad.addColorStop(0, '#ffa500'); grad.addColorStop(1, '#ffbe3d');
      g.fillStyle = it.v < 0 ? '#f87171' : grad;
      g.beginPath(); var bh = rowH * 0.62, by = y + (rowH - bh) / 2;
      if (g.roundRect) g.roundRect(labW, by, bw, bh, 4); else g.rect(labW, by, bw, bh); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '600 11px JetBrains Mono, monospace';
      g.fillText(it.v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }), labW + bw + 6, y + rowH / 2);
      g.font = '11px Poppins, sans-serif';
    });
  }

  // ---------------- persistência e exemplos ----------------
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ cells: sheet.toJSON(), chart: chartRange })); } catch (e) {} }
  function loadSaved() { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.cells && Object.keys(s.cells).length) { chartRange = s.chart || chartRange; return s.cells; } } catch (e) {} return null; }

  var DEMO = {
    A1: { r: 'Orçamento — projeto de site com painel', b: 1 },
    A3: { r: 'Etapa', b: 1 }, B3: { r: 'Horas', b: 1 }, C3: { r: 'Valor/hora', b: 1 }, D3: { r: 'Subtotal', b: 1 },
    A4: { r: 'Descoberta e UX' }, B4: { r: '12' }, C4: { r: '120', f: 'brl' }, D4: { r: '=B4*C4', f: 'brl' },
    A5: { r: 'Design de interface' }, B5: { r: '28' }, C5: { r: '=C4', f: 'brl' }, D5: { r: '=B5*C5', f: 'brl' },
    A6: { r: 'Front-end' }, B6: { r: '40' }, C6: { r: '110', f: 'brl' }, D6: { r: '=B6*C6', f: 'brl' },
    A7: { r: 'Back-end e API' }, B7: { r: '36' }, C7: { r: '130', f: 'brl' }, D7: { r: '=B7*C7', f: 'brl' },
    A8: { r: 'Banco de dados' }, B8: { r: '16' }, C8: { r: '140', f: 'brl' }, D8: { r: '=B8*C8', f: 'brl' },
    A9: { r: 'Testes e publicação' }, B9: { r: '10' }, C9: { r: '100', f: 'brl' }, D9: { r: '=B9*C9', f: 'brl' },
    A11: { r: 'Total de horas', b: 1 }, B11: { r: '=SOMA(B4:B9)' },
    A12: { r: 'Subtotal' }, D12: { r: '=SOMA(D4:D9)', f: 'brl' },
    A13: { r: 'Desconto por volume' }, C13: { r: '=PROCV(B11;F4:G7;2)', f: 'pct' }, D13: { r: '=-D12*C13', f: 'brl' },
    A14: { r: 'Imposto (ISS)' }, C14: { r: '5%', f: 'pct' }, D14: { r: '=(D12+D13)*C14', f: 'brl' },
    A15: { r: 'Total da proposta', b: 1 }, D15: { r: '=D12+D13+D14', f: 'brl', b: 1 },
    A16: { r: 'Prazo estimado (semanas)' }, B16: { r: '=ARRED(B11/30;1)' },
    A17: { r: 'Tipo de proposta' }, B17: { r: '=SE(D15>18000;"Premium";"Padrão")' },
    F3: { r: 'Horas a partir de', b: 1 }, G3: { r: 'Desconto', b: 1 },
    F4: { r: '0' }, G4: { r: '0%', f: 'pct' }, F5: { r: '100' }, G5: { r: '5%', f: 'pct' }, F6: { r: '150' }, G6: { r: '8%', f: 'pct' }, F7: { r: '200' }, G7: { r: '12%', f: 'pct' },
    F10: { r: 'Etapa mais cara', b: 1 }, G10: { r: '=MÁXIMO(D4:D9)', f: 'brl' },
    F11: { r: 'Média por etapa', b: 1 }, G11: { r: '=MÉDIA(D4:D9)', f: 'brl' },
    F12: { r: 'Etapas acima de R$ 4 mil', b: 1 }, G12: { r: '=CONT.SE(D4:D9;">4000")' },
    F13: { r: 'Valor médio da hora', b: 1 }, G13: { r: '=SEERRO(D12/B11;0)', f: 'brl' }
  };
  function loadDemo() {
    var cells = {}; Object.keys(DEMO).forEach(function (k) { cells[k] = { r: DEMO[k].r, f: DEMO[k].f, b: DEMO[k].b }; });
    var info = sheet.load(cells); undo = []; redo = []; updateUndoButtons(); chartRange = 'A4:D9';
    paintAll(); flash(info.order); save(); select(14, 3); drawChart();
  }

  // ---------------- eventos ----------------
  var dragging = false;
  grid.addEventListener('mousedown', function (e) {
    var td = e.target.closest('td'), th = e.target.closest('th');
    if (td) {
      var r = +td.dataset.r, c = +td.dataset.c;
      if (canPoint()) {
        e.preventDefault();
        point = point && e.shiftKey ? point : null;
        point = { start: null, end: null, anchor: { r: r, c: c } };
        var input = editing.source === 'bar' ? fx : editor;
        point.start = input.selectionStart; point.end = input.selectionEnd;
        insertRef(C.idOf(r, c)); dragging = 'point';
        return;
      }
      if (editing) commit(null);
      e.preventDefault(); grid.focus({ preventScroll: true });
      select(r, c, e.shiftKey); dragging = 'sel';
    } else if (th && !editing) {
      e.preventDefault(); grid.focus({ preventScroll: true });
      if (th.dataset.col !== undefined) { sel.ar = 0; sel.ac = +th.dataset.col; sel.fr = C.ROWS - 1; sel.fc = +th.dataset.col; renderSelection(); }
      else if (th.dataset.row !== undefined) { sel.ar = +th.dataset.row; sel.ac = 0; sel.fr = +th.dataset.row; sel.fc = C.COLS - 1; renderSelection(); }
    }
  });
  grid.addEventListener('mouseover', function (e) {
    if (!dragging) return;
    var td = e.target.closest('td'); if (!td) return;
    var r = +td.dataset.r, c = +td.dataset.c;
    if (dragging === 'point' && point) {
      var a = point.anchor, ref = C.idOf(Math.min(a.r, r), Math.min(a.c, c));
      if (a.r !== r || a.c !== c) ref += ':' + C.idOf(Math.max(a.r, r), Math.max(a.c, c));
      insertRef(ref);
    } else if (dragging === 'sel') { sel.fr = r; sel.fc = c; renderSelection(); }
  });
  addEventListener('mouseup', function () { if (dragging === 'point') { var input = editing && (editing.source === 'bar' ? fx : editor); if (input) input.focus(); } dragging = false; });
  grid.addEventListener('dblclick', function (e) { if (e.target.closest('td') && !editing) startEdit(null, 'cell'); });

  grid.addEventListener('keydown', function (e) {
    if (editing) return;
    var k = e.key, mod = e.ctrlKey || e.metaKey;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); doRedo(); return; }
    if (mod && (k === 'c' || k === 'C')) { e.preventDefault(); copy(false); return; }
    if (mod && (k === 'x' || k === 'X')) { e.preventDefault(); copy(true); return; }
    if (mod && (k === 'b' || k === 'B')) { e.preventDefault(); toggleBold(); return; }
    if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); sel.ar = 0; sel.ac = 0; sel.fr = C.ROWS - 1; sel.fc = C.COLS - 1; renderSelection(); return; }
    if (mod && (k === 'v' || k === 'V')) return; // tratado no evento paste
    var moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[k]) { e.preventDefault(); var m = moves[k]; if (mod) { select(m[0] ? (m[0] < 0 ? 0 : C.ROWS - 1) : sel.fr, m[1] ? (m[1] < 0 ? 0 : C.COLS - 1) : sel.fc, e.shiftKey); } else select(sel.fr + m[0], sel.fc + m[1], e.shiftKey); return; }
    if (k === 'Enter') { e.preventDefault(); if (e.shiftKey) select(sel.fr - 1, sel.fc); else startEdit(null, 'cell'); return; }
    if (k === 'Tab') { e.preventDefault(); select(sel.fr, sel.fc + (e.shiftKey ? -1 : 1)); return; }
    if (k === 'F2') { e.preventDefault(); startEdit(null, 'cell'); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSel(); return; }
    if (k === 'Escape') { clip = null; $$('.is-clip', grid).forEach(function (td) { td.classList.remove('is-clip'); }); return; }
    if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); startEdit(k, 'cell'); }
  });
  document.addEventListener('paste', function (e) {
    if (editing || document.activeElement !== grid) return;
    e.preventDefault();
    var text = e.clipboardData ? e.clipboardData.getData('text/plain') : null;
    paste(text);
  });

  editor.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); commit(e.shiftKey ? 'up' : 'down'); }
    else if (e.key === 'Tab') { e.preventDefault(); commit('right'); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    else if (/^Arrow/.test(e.key) && editor.value.charAt(0) !== '=' && editor.selectionStart === editor.value.length && e.key !== 'ArrowLeft') {
      e.preventDefault(); var dir = { ArrowDown: 'down', ArrowUp: 'up', ArrowRight: 'right' }[e.key]; commit(dir);
    }
  });
  editor.addEventListener('input', function () { point = null; fx.value = editor.value; highlightRefs(editor.value); autosize(); });
  function autosize() { if (!editing) return; editor.style.width = Math.max(tds[editing.id].offsetWidth, editor.value.length * 8 + 20) + 'px'; }

  fx.addEventListener('focus', function () { if (!editing) { editing = { id: curId(), source: 'bar', orig: sheet.raw(curId()) }; grid.classList.add('is-editing'); drawArrows(); } });
  fx.addEventListener('input', function () { point = null; highlightRefs(fx.value); });
  fx.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); commit('down'); }
    else if (e.key === 'Escape') { e.preventDefault(); fx.value = editing ? editing.orig : fx.value; cancel(); }
    else if (e.key === 'Tab') { e.preventDefault(); commit('right'); }
  });
  fx.addEventListener('blur', function () { setTimeout(function () { if (editing && editing.source === 'bar' && document.activeElement !== fx && !dragging) commit(null); }, 120); });
  fx.addEventListener('scroll', function () { $('#cj-fx-mirror').scrollLeft = fx.scrollLeft; });

  nameBox.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    var v = nameBox.value.trim().toUpperCase(), parts = v.split(':'), a = C.parseId(parts[0]), b = parts[1] ? C.parseId(parts[1]) : a;
    if (!a || !b) { Lab.toast('Referência inválida: ' + v, 'bad'); return; }
    sel.ar = a.r; sel.ac = a.c; sel.fr = b.r; sel.fc = b.c; renderSelection(); grid.focus({ preventScroll: true });
  });

  $('#cj-inspect').addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (!b) return; var p = C.parseId(b.dataset.go); select(p.r, p.c); grid.focus({ preventScroll: true }); });
  $('#cj-fns').addEventListener('click', function (e) {
    var b = e.target.closest('[data-fn]'); if (!b) return;
    var id = curId(), txt = '=' + b.dataset.fn + '(';
    select(sel.fr, sel.fc); startEdit(txt, 'cell');
  });

  // barra de ferramentas
  $('#cj-undo').addEventListener('click', doUndo);
  $('#cj-redo').addEventListener('click', doRedo);
  $('#cj-brl').addEventListener('click', function () { setFmt('brl'); });
  $('#cj-pct').addEventListener('click', function () { setFmt('pct'); });
  $('#cj-num').addEventListener('click', function () { setFmt('num'); });
  $('#cj-gen').addEventListener('click', function () { setFmt(undefined); });
  $('#cj-bold').addEventListener('click', toggleBold);
  $('#cj-copy').addEventListener('click', function () { copy(false); grid.focus({ preventScroll: true }); });
  $('#cj-paste').addEventListener('click', function () { if (clip) paste(null); else Lab.toast('Copie células primeiro (Ctrl+C)'); grid.focus({ preventScroll: true }); });
  $('#cj-arrows-toggle').addEventListener('click', function () { showArrows = !showArrows; this.classList.toggle('is-on', showArrows); drawArrows(); });
  $('#cj-demo').addEventListener('click', function () { loadDemo(); Lab.toast('Exemplo de orçamento carregado', 'ok'); });
  $('#cj-cycle-demo').addEventListener('click', function () {
    apply([{ id: 'I3', raw: 'Ciclo:', bold: true }, { id: 'J3', raw: '=J4+1' }, { id: 'J4', raw: '=J5*2' }, { id: 'J5', raw: '=J3-3' }, { id: 'J6', raw: '=J5+100' }], 'Criar ciclo');
    select(2, 9); Lab.toast('J3 → J4 → J5 → J3 formam um ciclo. Apague um deles para resolver.', 'bad');
  });
  $('#cj-clear').addEventListener('click', function () { apply(Object.keys(sheet.cells).map(function (id) { return { id: id, raw: '', fmt: undefined, bold: undefined }; }), 'Limpar tudo'); Lab.toast('Planilha limpa. Use Ctrl+Z para desfazer.'); });
  $('#cj-export').addEventListener('click', function () {
    var blob = new Blob(['﻿' + C.toCSV(sheet, false)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'calcjs.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    Lab.toast('CSV exportado com as fórmulas', 'ok');
  });
  $('#cj-import').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var rows = C.parseCSV(String(rd.result).replace(/^﻿/, '')), changes = [];
      Object.keys(sheet.cells).forEach(function (id) { changes.push({ id: id, raw: '', fmt: undefined, bold: undefined }); });
      var map = {}; changes.forEach(function (c) { map[c.id] = c; });
      rows.slice(0, C.ROWS).forEach(function (row, r) { row.slice(0, C.COLS).forEach(function (v, c) { var id = C.idOf(r, c); map[id] = { id: id, raw: v, fmt: undefined, bold: undefined }; }); });
      apply(Object.keys(map).map(function (k) { return map[k]; }), 'Importar CSV');
      Lab.toast(rows.length + ' linhas importadas', 'ok');
    };
    rd.readAsText(f); this.value = '';
  });
  $('#cj-chart-use').addEventListener('click', function () { chartRange = rectRef(rect()); save(); drawChart(); });
  Lab.tabs($('#cj-side'), function (id) { if (id === 'chart') drawChart(); });

  addEventListener('resize', function () { drawArrows(); drawChart(); });

  // ---------------- início ----------------
  build();
  var saved = loadSaved();
  if (saved) { var info = sheet.load(saved); paintAll(); select(14, 3); }
  else loadDemo();
  updateUndoButtons();
  $('#cj-arrows-toggle').classList.add('is-on');

  // lista de funções
  var groups = [
    ['Matemática', ['SOMA', 'MÉDIA', 'MÁXIMO', 'MÍNIMO', 'ARRED', 'ABS', 'RAIZ', 'POTÊNCIA', 'INT', 'MOD']],
    ['Lógica', ['SE', 'E', 'OU', 'NÃO', 'SEERRO', 'ÉERRO']],
    ['Busca e condição', ['PROCV', 'SOMASE', 'CONT.SE', 'CONT.NÚM', 'CONT.VALORES']],
    ['Texto', ['CONCATENAR', 'MAIÚSCULA', 'MINÚSCULA', 'NÚM.CARACT']]
  ];
  $('#cj-fns').innerHTML = groups.map(function (g) { return '<span class="lab-label">' + g[0] + '</span><div class="cj-chips">' + g[1].map(function (f) { return '<button type="button" data-fn="' + f + '">' + f + '</button>'; }).join('') + '</div>'; }).join('');
})();
