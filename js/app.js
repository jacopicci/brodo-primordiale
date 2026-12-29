/* Brodo Primordiale: game layer and interface.
   The rules live in engine.js (shared with the build pipeline and the simulator); this file only keeps the
   player's state, draws it, and turns gestures into engine calls. */
(function () {
  'use strict';
  var D = window.BP_DATA, ICONS = window.BP_ICONS, TXT = window.BPText;
  D.desc = window.BP_DESC || {};
  var E = window.BPEngine.create(D);
  var SAVE_KEY = 'brodo-primordiale.save.v1', SAVE_VERSION = 1;
  var FALLBACK_ICON = '1f37d', PAGE = 140;

  // ------------------------------------------------------------------ small helpers
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function html(s) { var t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; }
  function t(key, vars) {
    var s = (TXT[S.lang] && TXT[S.lang][key]) || TXT.it[key] || key;
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }
  function nm(id) { return E.name(id, S.lang); }
  function L(o) { return S.lang === 'en' ? (o.en || o.it) : o.it; }

  var UI = {
    book: '<svg viewBox="0 0 24 24"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.200 3 14.800 0 18M12 3c-3 3.200-3 14.800 0 18"/></svg>',
    help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.500 9.300a2.600 2.600 0 1 1 3.700 2.400c-.800.400-1.200 1-1.200 1.900M12 17h.010"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500h.010"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    bin: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    lock: '<svg class="lock" viewBox="0 0 12 12"><path d="M3 5V3.500a3 3 0 0 1 6 0V5h.500a1 1 0 0 1 1 1v4.500a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1.500 0h3V3.500a1.500 1.500 0 0 0-3 0z"/></svg>'
  };

  // ------------------------------------------------------------------ icons
  var SVGNS = 'http://www.w3.org/2000/svg', spriteEl = $('#sprite'), haveSym = {};
  function sym(id) {
    if (!id) return null;
    if (haveSym[id]) return id;
    var m = ICONS.s[id]; if (!m) return null;
    var s = document.createElementNS(SVGNS, 'symbol');
    s.setAttribute('id', 'i-' + id); s.setAttribute('viewBox', ICONS.vb); s.innerHTML = m;
    spriteEl.appendChild(s); haveSym[id] = 1; return id;
  }
  function ic(id, cls) {
    var k = sym(id) || sym(FALLBACK_ICON);
    return '<svg class="' + (cls || 'ic') + '" viewBox="' + ICONS.vb + '" aria-hidden="true"><use href="#i-' + k + '"/></svg>';
  }
  function flagId(cc) { return (0x1F1E6 + cc.charCodeAt(0) - 65).toString(16) + '-' + (0x1F1E6 + cc.charCodeAt(1) - 65).toString(16); }
  function flag(cc) { return ICONS.s[flagId(cc)] ? ic(flagId(cc), 'flag') : ic('1f3f3', 'flag'); }
  function defaultIcon(f) {
    if (f.form === 'liquid') return '1f4a7';
    if (f.kind === 'drink') return '1f964';
    if (f.kind === 'base') return '1f331';
    return FALLBACK_ICON;
  }
  function itemIco(f, cls) {
    var main = f.icon && ICONS.s[f.icon] ? f.icon : defaultIcon(f);
    var h = '<span class="' + (cls || 'ico') + '">' + ic(main, 'ic');
    if (f.badge && f.badge !== main && ICONS.s[f.badge]) h += ic(f.badge, 'bdg');
    return h + '</span>';
  }
  function kindOf(f) { return f.kind === 'proc' ? 'exp' : f.kind; }
  function chipHTML(id, o) {
    o = o || {};
    var f = E.info(id); if (!f) return '';
    var cls = 'chip k-' + kindOf(f) + (o.cls ? ' ' + o.cls : '') + (o.fresh ? ' is-fresh' : '');
    var attrs = ' data-id="' + esc(id) + '"' + (o.drag ? ' data-drag="' + o.drag + '"' : '') + (o.k ? ' data-k="' + o.k + '"' : '') + (o.style ? ' style="' + o.style + '"' : '');
    return '<' + (o.tag || 'button') + (o.tag ? '' : ' type="button"') + ' class="' + cls + '"' + attrs + ' title="' + esc(nm(id)) + '">' + itemIco(f) +
      '<span class="chip-n">' + esc(nm(id)) + '</span>' + (f.origin && E.countries[f.origin] ? ic(flagId(f.origin), 'cflag') : '') + '</' + (o.tag || 'button') + '>';
  }
  function toolChip(id) { var tl = E.tools[id]; return '<span class="toolchip">' + ic(tl.icon) + esc(L(tl)) + '</span>'; }
  function stampChip(cc) { var c = E.countries[cc]; return '<span class="toolchip">' + flag(cc) + esc(c ? L(c) : cc) + '</span>'; }

  // ------------------------------------------------------------------ state
  var S = null;            // persistent bits that are not derivable from the engine state
  var st = null;           // engine state: { items:Set, tools:Set, stamps:Set } (items keep discovery order)
  var haveCls = new Set(); // every class at least one discovered item belongs to
  var board = [];          // [{k,id,x,y,el}]
  var sel = null, uid = 0, saveTimer = 0, ownTheme = false;

  function blank() {
    return { lang: window.BPLang(), theme: 'auto', how: {}, fresh: {}, tickets: [], skipped: [], served: 0, hints: 0, moves: 0, coach: 0, hl: {}, cbNames: 0,
      fKind: 'all', fDept: '', fSort: 'recent', by: {} };
  }
  function noteClasses(id) { E.ancestors(id).forEach(function (d, c) { haveCls.add(c); }); }
  function absorb(ev, quiet) {
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.t === 'item') {
        noteClasses(e.id);
        if (!quiet) S.fresh[e.id] = 1;
        if (e.how && e.how.indexOf('gift:') === 0) S.how[e.id] = ['g', e.how.slice(5)];
        else if (e.how && e.how.indexOf('basket:') === 0) S.how[e.id] = ['b', e.how.slice(7)];
        else if (e.how === 'start') S.how[e.id] = ['0'];
      } else if (e.t === 'tool') S.by['t:' + e.id] = e.by;
      else if (e.t === 'stamp') S.by['s:' + e.cc] = e.by;
    }
  }
  function restore(raw) {
    S = blank(); st = E.newState(); haveCls = new Set(); board = []; sel = null;
    absorb(E.begin(st), true);
    if (raw && raw.v === SAVE_VERSION && Array.isArray(raw.order)) {
      ['lang', 'theme', 'served', 'hints', 'moves', 'coach', 'cbNames', 'fKind', 'fDept', 'fSort'].forEach(function (k) { if (raw[k] !== undefined) S[k] = raw[k]; });
      var howIn = raw.how || {}, byIn = raw.by || {};
      raw.order.forEach(function (id) {
        var cid = E.canonical(String(id)); if (!cid || st.items.has(cid)) return;
        var f = E.info(cid); if (!f || f.kind === 'class' || f.kind === 'mix') return;
        absorb(E.discover(st, cid, [], 'made'), true);
        if (howIn[id]) S.how[cid] = howIn[id];
      });
      (raw.tools || []).forEach(function (id) { var tl = E.tools[id]; if (tl && !st.tools.has(id)) { st.tools.add(id); (tl.gifts || []).forEach(function (g) { absorb(E.discover(st, g, [], 'gift:' + id), true); }); } });
      (raw.stamps || []).forEach(function (cc) { var c = E.countries[cc]; if (c && !st.stamps.has(cc)) { st.stamps.add(cc); (c.basket || []).forEach(function (g) { absorb(E.discover(st, g, [], 'basket:' + cc), true); }); } });
      for (var k in byIn) if (S.by[k] === undefined) S.by[k] = byIn[k];
      (raw.fresh || []).forEach(function (id) { if (st.items.has(id)) S.fresh[id] = 1; });
      S.hl = raw.hl || {};
      S.skipped = (raw.skipped || []).filter(function (id) { return D.items[id]; });
      S.tickets = (raw.tickets || []).filter(function (x) { return x && D.items[x.id] && !st.items.has(x.id); });
      S._board = (raw.board || []).map(function (b) { var cid = E.canonical(String(b[0])); return cid ? [cid, +b[1] || 0, +b[2] || 0] : null; }).filter(Boolean);
    }
    if (!TXT[S.lang]) S.lang = window.BPLang();
  }
  function snapshot() {
    return { v: SAVE_VERSION, lang: S.lang, theme: S.theme, order: Array.from(st.items), tools: Array.from(st.tools), stamps: Array.from(st.stamps),
      how: S.how, by: S.by, fresh: Object.keys(S.fresh).slice(-300), tickets: S.tickets, skipped: S.skipped.slice(-40), served: S.served, hints: S.hints, moves: S.moves,
      coach: S.coach, hl: S.hl, cbNames: S.cbNames, fKind: S.fKind, fDept: S.fDept, fSort: S.fSort,
      board: board.map(function (b) { return [b.id, Math.round(b.x), Math.round(b.y)]; }) };
  }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = 0;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot())); } catch (e) { /* storage may be unavailable: the game still works for this visit */ }
  }
  function saveSoon() { if (!saveTimer) saveTimer = setTimeout(saveNow, 500); }
  function loadSaved() { try { var s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  // ------------------------------------------------------------------ static indexes (cookbook)
  var NAMED = [], BY_CAT = {}, BY_CC = {}, CAT_ORDER = {}, SEARCH = {};
  Object.keys(D.items).forEach(function (id) {
    var it = D.items[id]; if (it.kind === 'class') return;
    NAMED.push(id);
    var cat = it.cat || 'pantry'; (BY_CAT[cat] = BY_CAT[cat] || []).push(id);
    if (it.origin && it.kind !== 'base') (BY_CC[it.origin] = BY_CC[it.origin] || []).push(id);
  });
  D.core.cats.forEach(function (c, i) { CAT_ORDER[c.id] = i; });
  var COUNTRIES_WITH_FOOD = D.core.countries.filter(function (c) { return BY_CC[c.cc] || (c.basket && c.basket.length); }).length || D.core.countries.length;
  function searchKey(id) {
    var k = SEARCH[id]; if (k) return k;
    var f = E.info(id), it = D.items[id];
    return (SEARCH[id] = norm(f.it + ' ' + f.en + (it && it.aka ? ' ' + it.aka.join(' ') : '')));
  }
  var DEPTS = [
    ['veg', ['vegetable', 'mushroom', 'seaweed', 'chopped_veg', 'veg_puree']], ['fruit', ['fruit', 'fruit_puree', 'dried_fruit']], ['nuts', ['nut', 'seed', 'nut_paste']],
    ['grain', ['grain', 'flour', 'dough', 'bread', 'pasta', 'cooked_grain', 'cooked_pasta', 'batter', 'malt']], ['legume', ['legume', 'cooked_legume', 'tofu']],
    ['meat', ['meat', 'sausage', 'cured_meat', 'diced_meat', 'minced_meat', 'bone', 'animal_fat', 'insect', 'casing']], ['fish', ['seafood', 'fish_fillet', 'sashimi', 'cured_fish']],
    ['dairy', ['egg', 'dairy']], ['spice', ['herb', 'spice', 'flower', 'ground_spice', 'tea_leaf', 'coffee_bean', 'cacao']],
    ['sweet', ['sweetener', 'cake', 'cookie', 'pastry', 'candy', 'chocolate', 'ice_cream', 'jam', 'custard', 'pudding']],
    ['drink', ['alcohol', 'soft_drink', 'tea', 'coffee', 'juice', 'smoothie', 'hot_drink', 'plant_milk', 'water']],
    ['sauce', ['sauce', 'condiment', 'paste', 'fat', 'acid', 'pickle', 'fermented_food', 'stock', 'salt']]
  ];
  function inDept(id, key) { for (var i = 0; i < DEPTS.length; i++) if (DEPTS[i][0] === key) return DEPTS[i][1].some(function (c) { return E.isA(id, c); }); return true; }

  // ------------------------------------------------------------------ doing things
  /* kind 'mix': a and b are items. 'tool': a is a tool id, b an item. 'stamp': a is a country code, b an item. */
  function perform(kind, a, b) {
    S.moves++;
    var r;
    if (kind === 'mix') r = E.combine(a, b);
    else if (kind === 'tool') r = st.tools.has(a) ? E.useTool(a, b) : { ok: false, why: 'locked' };
    else r = st.stamps.has(a) ? E.stamp(a, b) : { ok: false, why: 'no_variant' };
    r.kind = kind; r.a = a; r.b = b;
    if (!r.ok) return r;
    var f = E.info(r.id), ev = [];
    r.f = f;
    if (f.kind !== 'mix' && !st.items.has(r.id)) {   // nameless mixes live on the counter only
      E.discover(st, r.id, ev, 'made');
      S.how[r.id] = kind === 'mix' ? ['m', a, b] : kind === 'tool' ? ['t', a, b] : ['s', a, b];
      absorb(ev, false);
    }
    r.isNew = ev.length > 0; r.events = ev;
    return r;
  }
  function atomsOf(r) { return r.kind === 'mix' ? E.uniqSorted(E.flatten([r.a, r.b])) : E.uniqSorted(E.comp(r.b)); }
  function nearMiss(r) {
    if (r.kind === 'stamp') return null;
    var h = E.hints(r.kind === 'tool' ? r.a : '', atomsOf(r));
    var other = h.otherTools.filter(function (x) { return !st.items.has(x.out); }), miss = h.missing.filter(function (x) { return !st.items.has(x.out); });
    if (!other.length && !miss.length) return null;
    return { other: other, miss: miss };
  }
  function whyText(r) {
    if (r.why === 'tool_reject') return t('why_tool_reject', { tool: L(E.tools[r.a]) });
    if (r.why === 'no_variant') return t('why_no_variant', { country: E.countries[r.a] ? L(E.countries[r.a]) : r.a });
    return t('why_' + r.why);
  }

  /* everything that follows a successful action: celebrate, unlock, tick orders, save */
  function settle(r, ent) {
    var gifts = {}, i, e;
    if (!S.coach) { S.coach = 1; renderCoach(); }
    for (i = 0; i < r.events.length; i++) {
      e = r.events[i];
      if (e.t === 'item' && e.how !== 'made') { var src = e.how; (gifts[src] = gifts[src] || []).push(e.id); }
    }
    for (i = 0; i < r.events.length; i++) {
      e = r.events[i];
      if (e.t === 'tool') queueUnlock({ type: 'tool', id: e.id, by: e.by, gifts: gifts['gift:' + e.id] || [] });
      else if (e.t === 'stamp') queueUnlock({ type: 'stamp', cc: e.cc, by: e.by, gifts: gifts['basket:' + e.cc] || [] });
    }
    if (ent) {
      if (r.isNew) { ent.el.classList.add('is-new'); floatAt(ent, t('newItem'), 'good'); }
      else if (r.f.kind === 'mix' || r.f.generic) {
        var nmiss = nearMiss(r);
        if (nmiss) hintFloat(ent, nmiss);
      }
    }
    if (r.isNew) {
      var done = S.tickets.filter(function (x) { return st.items.has(x.id); });
      if (done.length) serveTickets(done);
      renderGauges(); renderDock(); renderStamps(); renderPantry(); fillTickets();
    }
    updateStatus(); saveSoon();
  }
  function fail(r, ent, also) {
    if (ent) { reshake(ent.el); floatAt(ent, whyText(r), 'bad'); }
    else toast({ icon: r.kind === 'tool' && E.tools[r.a] ? E.tools[r.a].icon : null, small: '', title: whyText(r), life: 2.6 });
    if (also) reshake(also.el);
    var nmiss = (r.why === 'tool_reject' || r.why === 'noop') ? nearMiss(r) : null;
    if (nmiss && ent) setTimeout(function () { if (board.indexOf(ent) >= 0) hintFloat(ent, nmiss); }, 500);
    saveSoon();
  }
  function reshake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  // ------------------------------------------------------------------ the counter
  var boardEl = $('#board'), coachEl = $('#coach'), statusEl = $('#status'), chipbar = null;
  function entryOf(el) { var k = el && el.dataset.k; for (var i = 0; i < board.length; i++) if (String(board[i].k) === k) return board[i]; return null; }
  function drawEntry(ent) {
    var old = ent.el;
    var el = html(chipHTML(ent.id, { tag: 'div', cls: 'bchip', drag: 'board', k: ent.k, style: 'left:' + ent.x + 'px;top:' + ent.y + 'px' }));
    el.tabIndex = 0;
    if (old) old.replaceWith(el); else boardEl.appendChild(el);
    ent.el = el;
    if (sel === ent) el.classList.add('is-sel');
    fit(ent);
  }
  /* x,y is where the player put the chip; dx,dy is where it is drawn (kept inside the counter). Resizing the
     window, a hidden tab or an on-screen keyboard must never move the chips for good. */
  function laidOut() { return boardEl.clientWidth > 120 && boardEl.clientHeight > 120; }
  function fit(ent) {
    var W = boardEl.clientWidth, H = boardEl.clientHeight, w = ent.el.offsetWidth, h = ent.el.offsetHeight;
    if (laidOut()) { ent.dx = clamp(ent.x, 4, Math.max(4, W - w - 4)); ent.dy = clamp(ent.y, 4, Math.max(4, H - h - 24)); }
    else { ent.dx = ent.x; ent.dy = ent.y; }
    ent.el.style.left = ent.dx + 'px'; ent.el.style.top = ent.dy + 'px';
  }
  function place(ent, x, y) { ent.x = x; ent.y = y; fit(ent); if (laidOut()) { ent.x = ent.dx; ent.y = ent.dy; } }
  function freeSpot() {
    var W = boardEl.clientWidth, H = boardEl.clientHeight, cw = 190, ch = 46;
    for (var y = 48; y + ch < H - 24; y += ch + 6) for (var x = 16; x + cw < W - 8; x += cw + 10) {
      var hit = false;
      for (var i = 0; i < board.length; i++) { var b = board[i], bw = b.el.offsetWidth, bh = b.el.offsetHeight; if (x < b.dx + bw + 6 && x + cw > b.dx - 6 && y < b.dy + bh + 4 && y + ch > b.dy - 4) { hit = true; break; } }
      if (!hit) return { x: x, y: y };
    }
    return { x: 20 + Math.random() * Math.max(40, W - 240), y: 50 + Math.random() * Math.max(40, H - 140) };
  }
  function addToBoard(id, x, y, keep) {
    if (x === undefined) { var p = freeSpot(); x = p.x; y = p.y; }
    var ent = { k: ++uid, id: id, x: x, y: y, dx: x, dy: y, el: null };
    board.push(ent); drawEntry(ent);
    if (!keep && laidOut()) { ent.x = ent.dx; ent.y = ent.dy; }
    seen(id); renderCoach(); saveSoon();
    return ent;
  }
  function removeEntry(ent) {
    var i = board.indexOf(ent); if (i < 0) return;
    board.splice(i, 1); ent.el.remove();
    if (sel === ent) select(null);
    renderCoach(); saveSoon();
  }
  function setEntry(ent, id) { ent.id = id; drawEntry(ent); if (sel === ent) placeChipbar(); }
  function select(ent) {
    if (sel && sel.el) sel.el.classList.remove('is-sel');
    sel = ent && board.indexOf(ent) >= 0 ? ent : null;
    if (sel) sel.el.classList.add('is-sel');
    placeChipbar(); updateStatus();
  }
  function placeChipbar() {
    if (!sel) { if (chipbar) { chipbar.remove(); chipbar = null; } return; }
    if (!chipbar) {
      chipbar = html('<div class="chipbar"><button type="button" data-act="info" title="' + esc(t('info')) + '">' + UI.info + '</button><button type="button" data-act="dup" title="' + esc(t('duplicate')) + '">' + UI.copy + '</button><button type="button" data-act="del" title="' + esc(t('remove')) + '">' + UI.bin + '</button></div>');
      boardEl.appendChild(chipbar);
    }
    var y = sel.dy - 37; if (y < 4) y = sel.dy + sel.el.offsetHeight + 5;
    chipbar.style.left = clamp(sel.dx, 4, boardEl.clientWidth - 100) + 'px'; chipbar.style.top = y + 'px';
  }
  function floatAt(ent, text, cls) {
    var f = html('<div class="float ' + (cls || '') + '"></div>'); f.textContent = text;
    boardEl.appendChild(f); f.addEventListener('animationend', function () { f.remove(); });
    placeFloat(f, ent);
    return f;
  }
  /* Keeps the whole bubble on the counter, whatever its text: call it again when the text changes. The CSS hangs
     the bubble from its bottom centre and lifts it by 10px, 22px while it fades. */
  function placeFloat(f, ent) {
    var W = boardEl.clientWidth, H = boardEl.clientHeight, w = f.offsetWidth, h = f.offsetHeight, y = ent.dy;
    if (f.classList.contains('hint')) {
      var barBelow = ent.dy - 37 < 4, under = ent.dy + ent.el.offsetHeight + (barBelow ? 40 : 6) + h + 10;
      y = under <= H - 4 ? under : ent.dy - (barBelow ? 0 : 34);
    }
    f.style.left = clamp(ent.dx + ent.el.offsetWidth / 2, w / 2 + 8, Math.max(w / 2 + 8, W - w / 2 - 8)) + 'px';
    f.style.top = Math.max(h + 14, y) + 'px';
  }
  function hintFloat(ent, nmiss) {
    var first = nmiss.other.length ? t('hintOther') : t('hintMissing');
    var f = floatAt(ent, '', 'hint'); f.innerHTML = '💡 ' + esc(first) + ' <u>' + esc(t('hintReveal')) + '</u>';
    placeFloat(f, ent);
    var stage = 0;
    f.addEventListener('click', function (e) {
      e.stopPropagation(); stage++; S.hints++;
      var line;
      if (nmiss.other.length) line = nmiss.other[0].t ? t('hintTool', { tool: L(E.tools[nmiss.other[0].t]) }) : t('hintMix');
      else {
        var m = nmiss.miss[0].missing, f2 = E.info(m), cls = f2 && f2.isa && f2.isa.length ? f2.isa[0] : null;
        line = (stage === 1 && cls && D.items[cls]) ? t('hintIngrKind', { name: nm(cls).toLowerCase() }) : t('hintIngr', { name: nm(m) });
        if (stage === 1 && cls && D.items[cls]) { f.innerHTML = '💡 ' + esc(line) + ' <u>' + esc(t('hintReveal')) + '</u>'; placeFloat(f, ent); restartAnim(f); return; }
      }
      f.textContent = '💡 ' + line; placeFloat(f, ent); restartAnim(f); saveSoon();
    });
  }
  function restartAnim(el) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  function renderCoach() {
    var show = !S.coach && board.length < 2;
    coachEl.hidden = !show;
    $('#btn-clear').hidden = show || !board.length; /* nothing worth clearing yet, and on a phone it would cover the first tip */
    if (show && !coachEl.firstChild) coachEl.innerHTML = [1, 2, 3].map(function (i) { return '<div class="coach-step"><b>' + i + '</b><span>' + esc(t('coach' + i)) + '</span></div>'; }).join('');
  }
  function updateStatus() { statusEl.textContent = sel ? t('coachSel', { name: nm(sel.id) }) : (board.length ? t('coachIdle') : ''); }
  function seen(id) { if (S.fresh[id]) { delete S.fresh[id]; var el = $('#pantry-list .chip[data-id="' + cssq(id) + '"]'); if (el) el.classList.remove('is-fresh'); } }
  function cssq(s) { return String(s).replace(/["\\]/g, '\\$&'); }

  /* the four ways an action reaches the counter */
  function mixEntries(src, dst) {
    var r = perform('mix', dst.id, src.id);
    if (!r.ok) { fail(r, dst, src); return; }
    removeEntry(src); setEntry(dst, r.id); settle(r, dst);
  }
  function mixInto(dst, id) {
    var r = perform('mix', dst.id, id);
    if (!r.ok) { fail(r, dst); return; }
    seen(id); setEntry(dst, r.id); settle(r, dst);
  }
  function toolOn(tool, ent) {
    var r = perform('tool', tool, ent.id);
    if (!r.ok) { fail(r, ent); return; }
    setEntry(ent, r.id); settle(r, ent);
  }
  function stampOn(cc, ent) {
    var r = perform('stamp', cc, ent.id);
    if (!r.ok) { fail(r, ent); return; }
    setEntry(ent, r.id); settle(r, ent);
  }
  function looseAction(kind, a, id) {   // a pantry item dropped straight onto a tool or a stamp
    var r = perform(kind, a, id);
    if (!r.ok) { fail(r, null); return; }
    seen(id); var ent = addToBoard(r.id); settle(r, ent);
  }

  boardEl.addEventListener('click', function (e) {
    var b = e.target.closest('.chipbar button');
    if (b && sel) {
      var act = b.dataset.act, s0 = sel;
      if (act === 'info') openItem(s0.id);
      else if (act === 'dup') { var n = addToBoard(s0.id, s0.dx + 26, s0.dy + 30); select(n); }
      else removeEntry(s0);
      return;
    }
    var chip = e.target.closest('.bchip');
    if (!chip) { if (!e.target.closest('.float, .board-tools')) select(null); return; }
    var ent = entryOf(chip); if (!ent) return;
    if (sel && sel !== ent) { var from = sel; select(null); mixEntries(from, ent); if (board.indexOf(ent) >= 0) select(ent); }
    else select(sel === ent ? null : ent);
  });
  boardEl.addEventListener('dblclick', function (e) {
    var chip = e.target.closest('.bchip'), ent = chip && entryOf(chip);
    if (ent) addToBoard(ent.id, ent.dx + 26, ent.dy + 30);
  });
  $('#btn-clear').addEventListener('click', function () { board.slice().forEach(removeEntry); });

  // ------------------------------------------------------------------ tool wall, stamps, pantry
  var dockGrid = $('#dock-grid'), stampsStrip = $('#stamps-strip'), listEl = $('#pantry-list'), searchEl = $('#search'), stampSearch = $('#stamps-search');
  var freshTools = {}, freshStamps = {};
  function renderDock() {
    dockGrid.innerHTML = D.core.tools.map(function (tl) {
      var has = st.tools.has(tl.id), cat = E.cats[tl.cat];
      var tip = L(tl) + ' — ' + (has ? (S.lang === 'en' ? tl.does_en : tl.does_it) : t('lockedTool', { cat: cat ? L(cat) : '' }));
      return '<button type="button" class="tool' + (has ? '' : ' is-locked') + (freshTools[tl.id] ? ' is-new' : '') + '" data-id="' + tl.id + '"' + (has ? ' data-drag="tool"' : '') + ' title="' + esc(tip) + '">' +
        ic(tl.icon) + '<span class="tool-n' + (/\S{11,}/.test(L(tl)) ? ' long' : '') + '">' + esc(L(tl)) + '</span>' + (has ? '' : UI.lock) + '</button>';
    }).join('');
    $('#dock-count').textContent = st.tools.size + '/' + D.core.tools.length;
  }
  dockGrid.addEventListener('click', function (e) {
    var b = e.target.closest('.tool'); if (!b) return;
    var id = b.dataset.id; delete freshTools[id]; b.classList.remove('is-new');
    if (sel && st.tools.has(id)) toolOn(id, sel); else openTool(id);
  });
  function renderStamps() {
    var q = norm(stampSearch.value), out = [];
    st.stamps.forEach(function (cc) {
      var c = E.countries[cc]; if (!c) return;
      if (q && norm(c.it + ' ' + c.en + ' ' + cc).indexOf(q) < 0) return;
      out.push('<button type="button" class="stamp' + (freshStamps[cc] ? ' is-new' : '') + '" data-id="' + cc + '" data-drag="stamp" title="' + esc(L(c)) + '" style="--tilt:' + ((cc.charCodeAt(0) * 7 + cc.charCodeAt(1) * 3) % 13 - 6) + 'deg"><span class="stamp-ring">' + flag(cc) + '</span><span class="stamp-n">' + cc + '</span></button>');
    });
    stampsStrip.innerHTML = out.length ? out.join('') : '<span class="stamps-empty">' + esc(st.stamps.size ? t('nothingFound') : t('ps_none')) + '</span>';
    $('#stamps-count').textContent = st.stamps.size + '/' + COUNTRIES_WITH_FOOD;
    stampSearch.hidden = st.stamps.size < 9;
  }
  stampsStrip.addEventListener('click', function (e) {
    var b = e.target.closest('.stamp'); if (!b) return;
    var cc = b.dataset.id; delete freshStamps[cc]; b.classList.remove('is-new');
    if (sel) stampOn(cc, sel); else openCountry(cc);
  });
  stampsStrip.addEventListener('wheel', function (e) { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { stampsStrip.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  stampSearch.addEventListener('input', renderStamps);

  var view = [], shown = 0, nameCache = {};
  function sortName(id) { return nameCache[id] || (nameCache[id] = norm(nm(id))); }
  function renderPantry() {
    var q = norm(searchEl.value.trim()), kind = S.fKind, dept = S.fDept, ids = [];
    st.items.forEach(function (id) {
      var f = E.info(id); if (!f) return;
      if (kind !== 'all' && kindOf(f) !== kind) return;
      if (dept && !inDept(id, dept)) return;
      if (q && searchKey(id).indexOf(q) < 0) return;
      ids.push(id);
    });
    if (S.fSort === 'recent') ids.reverse();
    else if (S.fSort === 'az') ids.sort(function (a, b) { return sortName(a) < sortName(b) ? -1 : sortName(a) > sortName(b) ? 1 : 0; });
    else ids.sort(function (a, b) { var ca = CAT_ORDER[E.info(a).cat] || 0, cb = CAT_ORDER[E.info(b).cat] || 0; return ca - cb || (sortName(a) < sortName(b) ? -1 : 1); });
    view = ids; shown = 0; listEl.innerHTML = ''; listEl.scrollTop = 0;
    if (!ids.length) listEl.innerHTML = '<div class="pantry-empty">' + esc(t('nothingFound')) + '</div>';
    else morePantry();
    $('#pantry-count').textContent = ids.length === st.items.size ? String(ids.length) : ids.length + '/' + st.items.size;
  }
  function morePantry() {
    var btn = $('.more-btn', listEl); if (btn) btn.remove();
    var end = Math.min(view.length, shown + PAGE), h = '', lastCat = shown && S.fSort === 'cat' ? E.info(view[shown - 1]).cat : null;
    for (var i = shown; i < end; i++) {
      var id = view[i];
      if (S.fSort === 'cat') { var c = E.info(id).cat; if (c !== lastCat) { lastCat = c; h += '<div class="group-h">' + esc(E.cats[c] ? L(E.cats[c]) : c) + '</div>'; } }
      h += chipHTML(id, { drag: 'pantry', fresh: S.fresh[id] });
    }
    shown = end;
    if (shown < view.length) h += '<button type="button" class="more-btn">' + esc(t('more', { n: Math.min(PAGE, view.length - shown) })) + '</button>';
    listEl.insertAdjacentHTML('beforeend', h);
  }
  listEl.addEventListener('click', function (e) {
    if (e.target.closest('.more-btn')) { morePantry(); return; }
    var c = e.target.closest('.chip'); if (!c) return;
    var id = c.dataset.id;
    if (sel) mixInto(sel, id); else { addToBoard(id); }
  });
  listEl.addEventListener('scroll', function () { if (shown < view.length && listEl.scrollTop + listEl.clientHeight > listEl.scrollHeight - 240) morePantry(); });
  listEl.addEventListener('pointerover', function (e) { var c = e.target.closest('.chip.is-fresh'); if (c) { delete S.fresh[c.dataset.id]; c.classList.remove('is-fresh'); saveSoon(); } });
  searchEl.addEventListener('input', renderPantry);
  function renderFilters() {
    var kinds = ['all', 'base', 'prep', 'dish', 'drink', 'exp'];
    $('#kinds').innerHTML = kinds.map(function (k) { return '<button type="button" class="kind" role="tab" data-k="' + k + '" aria-selected="' + (S.fKind === k) + '"' + (k === 'all' ? '' : ' style="--k:var(--k-' + k + ')"') + '>' + (k === 'all' ? '' : '<i></i>') + esc(t(k === 'all' ? 'all' : 'k_' + k)) + '</button>'; }).join('');
    $('#dept').innerHTML = '<option value="">' + esc(t('dept_all')) + '</option>' + DEPTS.map(function (d) { return '<option value="' + d[0] + '"' + (S.fDept === d[0] ? ' selected' : '') + '>' + esc(t('d_' + d[0])) + '</option>'; }).join('');
    $('#sort').innerHTML = ['recent', 'az', 'cat'].map(function (k) { return '<option value="' + k + '"' + (S.fSort === k ? ' selected' : '') + '>' + esc(t('sort_' + k)) + '</option>'; }).join('');
  }
  $('#kinds').addEventListener('click', function (e) { var b = e.target.closest('.kind'); if (!b) return; S.fKind = b.dataset.k; renderFilters(); renderPantry(); saveSoon(); });
  $('#dept').addEventListener('change', function (e) { S.fDept = e.target.value; renderPantry(); saveSoon(); });
  $('#sort').addEventListener('change', function (e) { S.fSort = e.target.value; renderPantry(); saveSoon(); });
  function renderGauges() {
    var named = 0; st.items.forEach(function (id) { if (D.items[id]) named++; });
    $('#gauges').innerHTML = '<span class="gauge"><b class="hot">' + st.items.size + '</b>' + esc(t('discovered')) + '</span>' +
      '<span class="gauge"><b>' + named + '</b>/ ' + NAMED.length + ' ' + esc(t('cookbook').toLowerCase()) + '</span>' +
      '<span class="gauge"><b>' + st.tools.size + '</b>/ ' + D.core.tools.length + ' ' + esc(t('tools').toLowerCase()) + '</span>' +
      '<span class="gauge"><b>' + st.stamps.size + '</b>/ ' + COUNTRIES_WITH_FOOD + ' ' + esc(t('stamps').toLowerCase()) + '</span>';
  }

  // ------------------------------------------------------------------ orders (comande)
  var railEl = $('#rail');
  function readyClass(list) { for (var i = 0; i < list.length; i++) if (haveCls.has(list[i])) return true; return false; }
  /* how many actions away an item is, given what the player owns (Infinity if not reachable within the budget) */
  function stepsTo(id, budget, memo, stack) {
    if (st.items.has(id)) return 0;
    if (budget <= 0) return Infinity;
    var key = id + '|' + budget; if (memo[key] !== undefined) return memo[key];
    if (stack[id]) return Infinity;
    stack[id] = 1;
    var best = Infinity, i, j, c, a;
    if (D.items[id]) {
      if (D.items[id].kind === 'class') best = haveCls.has(id) ? 0 : Infinity;
      else {
        var rs = E.recipesFor(id);
        for (i = 0; i < rs.length; i++) {
          var r = rs[i]; c = 1;
          if (r.cc) { if (!st.stamps.has(r.cc)) continue; c += stepsTo(r.base, budget - 1, memo, stack); }
          else {
            if (r.t && !st.tools.has(r.t)) continue;
            for (j = 0; j < r.in.length && c <= budget; j++) { a = r.in[j]; c += a.charAt(0) === '@' ? (readyClass(a.slice(1).split('|')) ? 0 : Infinity) : stepsTo(a, budget - c, memo, stack); }
          }
          if (c < best) best = c;
        }
      }
    } else {
      var p = E.parseProc(id);
      if (p && (!p.tool || st.tools.has(p.tool))) { c = 1; for (j = 0; j < p.atoms.length && c <= budget; j++) c += stepsTo(p.atoms[j], budget - c, memo, stack); best = c; }
    }
    delete stack[id];
    if (best > budget) best = Infinity;
    return (memo[key] = best);
  }
  function pickTickets(n) {
    var memo = {}, cands = [], taken = {};
    S.tickets.forEach(function (x) { taken[x.id] = 1; });
    S.skipped.forEach(function (id) { taken[id] = 1; });
    for (var i = 0; i < NAMED.length; i++) {
      var id = NAMED[i], it = D.items[id];
      if (it.kind === 'base' || st.items.has(id) || taken[id]) continue;
      var s = stepsTo(id, 3, memo, {}); if (s === Infinity) continue;
      var cat = E.cats[it.cat], uTool = !!(cat && cat.tool && !st.tools.has(cat.tool)), uStamp = !!(it.origin && E.countries[it.origin] && !st.stamps.has(it.origin));
      cands.push({ id: id, s: s, uTool: uTool, uStamp: uStamp, sc: (it.kind === 'prep' ? 0 : 8) + (s === 2 ? 6 : s === 1 ? 4 : 0) + Math.random() * 14 });
    }
    var out = [], wantTool = 1, wantStamp = 1;
    S.tickets.forEach(function (x) { var it = D.items[x.id], cat = E.cats[it.cat]; if (cat && cat.tool && !st.tools.has(cat.tool)) wantTool = 0; if (it.origin && !st.stamps.has(it.origin)) wantStamp = 0; });
    while (out.length < n && cands.length) {
      var best = -1, bs = -1;
      for (var k = 0; k < cands.length; k++) { var c = cands[k], v = c.sc + (c.uTool ? 40 * wantTool : 0) + (c.uStamp ? 26 * wantStamp : 0); if (v > bs) { bs = v; best = k; } }
      var ch = cands.splice(best, 1)[0];
      if (ch.uTool) wantTool = 0; if (ch.uStamp) wantStamp = 0;
      out.push({ id: ch.id, s: ch.s });
    }
    return out;
  }
  function fillTickets() {
    var before = S.tickets.length;
    S.tickets = S.tickets.filter(function (x) { return D.items[x.id] && !st.items.has(x.id); });
    if (S.tickets.length < 3) { if (!S.tickets.length && !pickTickets(1).length) S.skipped = []; S.tickets = S.tickets.concat(pickTickets(3 - S.tickets.length)); }
    if (S.tickets.length !== before || !railEl.firstChild) renderTickets();
  }
  function renderTickets() {
    var h = '<span class="rail-label">' + esc(t('orders')) + '</span>';
    if (!S.tickets.length) h += '<span class="rail-empty">' + esc(t('noOrders')) + '</span>';
    S.tickets.forEach(function (x, i) {
      var it = D.items[x.id], f = E.info(x.id), cat = E.cats[f.cat], tags = '';
      if (cat && cat.tool && !st.tools.has(cat.tool)) tags += '<span class="tag">' + esc(t('unlocksTool')) + '</span>';
      if (f.origin && E.countries[f.origin] && !st.stamps.has(f.origin)) tags += '<span class="tag">' + esc(t('unlocksStamp')) + '</span>';
      var no = String(S.served + i + 1); while (no.length < 3) no = '0' + no;
      h += '<button type="button" class="ticket" data-id="' + esc(x.id) + '"><span class="ticket-top"><span>N. ' + no + '</span><span>' + esc(t('k1_' + (it.kind || 'dish'))) + '</span></span>' +
        '<span class="ticket-name">' + esc(nm(x.id)) + '</span><span class="ticket-sub">' + (f.origin && E.countries[f.origin] ? flag(f.origin) + '<span>' + esc(L(E.countries[f.origin])) + '</span>' : '<span>' + esc(cat ? L(cat) : '') + '</span>') + '</span>' +
        (tags ? '<span class="ticket-tags">' + tags + '</span>' : '') + '</button>';
    });
    railEl.innerHTML = h;
  }
  function serveTickets(done) {
    done.forEach(function (x) {
      S.served++;
      var el = $('.ticket[data-id="' + cssq(x.id) + '"]', railEl); if (el) el.classList.add('is-done');
      toast({ icon: E.info(x.id).icon, small: t('orderDone'), title: nm(x.id), life: 3.4 });
    });
    S.tickets = S.tickets.filter(function (x) { return done.indexOf(x) < 0; });
    setTimeout(function () { renderTickets(); fillTickets(); renderTickets(); saveSoon(); }, 650);
  }
  railEl.addEventListener('click', function (e) { var b = e.target.closest('.ticket'); if (b) openItem(b.dataset.id); });
  function skipTicket(id) {
    S.tickets = S.tickets.filter(function (x) { return x.id !== id; });
    S.skipped.push(id); if (S.skipped.length > 40) S.skipped.shift();
    fillTickets(); renderTickets(); saveSoon();
  }

  // ------------------------------------------------------------------ toasts and unlock cards
  var toastsEl = $('#toasts'), unlockQ = [], unlockOpen = null;
  function toast(o) {
    var el = html('<div class="toast" style="--life:' + (o.life || 4.6) + 's">' + (o.flag ? '<span class="ico">' + flag(o.flag) + '</span>' : '<span class="ico">' + ic(o.icon || FALLBACK_ICON) + '</span>') +
      '<div>' + (o.small ? '<small>' + esc(o.small) + '</small>' : '') + '<b>' + esc(o.title) + '</b>' + (o.sub ? '<span class="t-sub">' + esc(o.sub) + '</span>' : '') + '</div></div>');
    toastsEl.appendChild(el);
    while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
    setTimeout(function () { el.remove(); }, ((o.life || 4.6) + 0.4) * 1000);
  }
  function queueUnlock(u) { unlockQ.push(u); if (u.type === 'tool') freshTools[u.id] = 1; else freshStamps[u.cc] = 1; if (!unlockOpen) setTimeout(nextUnlock, 380); }
  function nextUnlock() {
    if (unlockOpen || !unlockQ.length) return;
    var u = unlockQ.shift(), tl = u.type === 'tool' ? E.tools[u.id] : null, c = u.type === 'stamp' ? E.countries[u.cc] : null;
    var GIFT_MAX = 15, gifts = u.gifts.slice(0, GIFT_MAX).map(function (g) { return chipHTML(g, { tag: 'span', cls: 'static' }); }).join('') +
      (u.gifts.length > GIFT_MAX ? '<span class="gift-more">+' + (u.gifts.length - GIFT_MAX) + ' ' + esc(t('inPantry')) + '</span>' : '');
    var el = html('<div class="scrim"><div class="unlock" role="dialog" aria-modal="true"><div class="unlock-band">' + esc(t(tl ? 'newTool' : 'newStamp')) + '</div>' +
      '<div class="unlock-icon">' + (tl ? ic(tl.icon) : flag(u.cc)) + '</div><h3>' + esc(L(tl || c)) + '</h3>' +
      '<p>' + esc(tl ? (S.lang === 'en' ? tl.does_en : tl.does_it) : t('stampDoes')) + '</p>' +
      '<div class="by">' + esc(t('unlockedBy')) + ': ' + esc(nm(u.by)) + '</div>' +
      (gifts ? '<div class="unlock-gifts"><small>' + esc(tl ? t('newGift') : t('basketOf', { name: L(c) })) + '</small><div class="gift-row">' + gifts + '</div></div>' : '') +
      '<button type="button" class="btn primary">' + esc(t('gotIt')) + '</button></div></div>');
    function close() { el.remove(); unlockOpen = null; document.removeEventListener('keydown', key, true); setTimeout(nextUnlock, 120); }
    function key(e) { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('.btn')) close(); });
    document.addEventListener('keydown', key, true);
    unlockOpen = el; document.body.appendChild(el); $('.btn', el).focus();
  }

  // ------------------------------------------------------------------ sheets (modal windows)
  var sheets = [];
  function openSheet(o) {
    var el = html('<div class="scrim"><div class="sheet ' + (o.cls || '') + '" role="dialog" aria-modal="true"><div class="sheet-head"><h2>' + esc(o.title) + '</h2><button type="button" class="x" aria-label="' + esc(t('close')) + '">' + UI.x + '</button></div>' +
      (o.tabs ? '<div class="sheet-tabs" role="tablist"></div>' : '') + '<div class="sheet-body"></div>' + (o.foot ? '<div class="sheet-foot"></div>' : '') + '</div></div>');
    var sh = { el: el, body: $('.sheet-body', el), foot: $('.sheet-foot', el), tabs: $('.sheet-tabs', el), close: function () { var i = sheets.indexOf(sh); if (i >= 0) sheets.splice(i, 1); el.remove(); if (o.onClose) o.onClose(); } };
    el.addEventListener('mousedown', function (e) { if (e.target === el) sh.close(); });
    $('.x', el).addEventListener('click', sh.close);
    sheets.push(sh); document.body.appendChild(el);
    return sh;
  }
  function closeAllSheets() { sheets.slice().forEach(function (s) { s.close(); }); }
  function sheetChips(root) {   // chips inside sheets open the card of their item
    root.addEventListener('click', function (e) {
      var c = e.target.closest('[data-open]'); if (c) { openItem(c.dataset.open); return; }
      var tl = e.target.closest('[data-tool]'); if (tl) { openTool(tl.dataset.tool); return; }
      var cc = e.target.closest('[data-cc]'); if (cc) openCountry(cc.dataset.cc);
    });
  }
  function openChip(id) { var f = E.info(id); return f ? chipHTML(id, {}).replace('data-id=', 'data-open=') : ''; }
  function unknownChip(id, known) { return '<button type="button" class="unknown" data-open="' + esc(id) + '">' + (known ? esc(nm(id)) : '???') + '</button>'; }

  /* the recipe closest to what the player owns: used for hints */
  function bestRecipe(id) {
    var rs = E.recipesFor(id), best = null, bs = -1e9;
    rs.forEach(function (r) {
      var sc = 0;
      if (r.cc) sc = (st.stamps.has(r.cc) ? 3 : -2) + (st.items.has(r.base) || haveCls.has(r.base) ? 2 : 0);
      else { sc = (!r.t || st.tools.has(r.t)) ? 3 : -2; r.in.forEach(function (a) { sc += (a.charAt(0) === '@' ? readyClass(a.slice(1).split('|')) : st.items.has(a)) ? 2 : -1; }); sc -= r.in.length * 0.2; }
      if (sc > bs) { bs = sc; best = r; }
    });
    return best;
  }
  function atomHTML(a, reveal) {
    if (a.charAt(0) === '@') return '<span class="unknown">' + esc(t('hint_any')) + ': ' + esc(a.slice(1).split('|').map(function (c) { return nm(c).toLowerCase(); }).join(' / ')) + '</span>';
    if (st.items.has(a) || !D.items[a]) return st.items.has(a) || E.info(a) ? openChip(a) : '';
    return unknownChip(a, reveal);
  }
  function hintsHTML(id) {
    var f = E.info(id), r = bestRecipe(id), lv = S.hl[id] || 0, rows = [], max = 0;
    var desc = S.lang === 'en' ? f.d_en : f.d_it;
    if (desc) { max++; if (lv >= max) rows.push('<li><span>' + esc(t('hint_desc')) + '</span><span>' + esc(desc) + '</span></li>'); }
    if (r) {
      max++;
      if (lv >= max) {
        if (r.cc) rows.push('<li><span>' + esc(t('hint_stamp')) + '</span><span class="row">' + stampChip(r.cc) + '</span></li>');
        else rows.push('<li><span>' + esc(t('hint_tool')) + '</span><span class="row">' + (r.t ? '<span data-tool="' + r.t + '">' + toolChip(r.t) + '</span>' : esc(t('hint_noTool'))) + '<span class="pill">' + r.in.length + ' ' + esc(t('hint_count').toLowerCase()) + '</span></span></li>');
      }
      max++;
      if (lv >= max) rows.push('<li><span>' + esc(t('hint_ingr')) + '</span><span class="row">' + (r.cc ? atomHTML(r.base, true) : r.in.map(function (a) { return atomHTML(a, true); }).join('<span class="op">+</span>')) + '</span></li>');
    }
    return { html: rows.length ? '<ul class="hint-list">' + rows.join('') + '</ul>' : '', lv: lv, max: max };
  }
  function howHTML(id) {
    var h = S.how[id]; if (!h) return '<span class="note">' + esc(t('how_unknown')) + '</span>';
    if (h[0] === '0') return '<span class="note">' + esc(t('how_start')) + '</span>';
    if (h[0] === 'g') return '<span class="row"><span class="note">' + esc(t('how_gift', { name: '' }).replace(/[:.]\s*\.?$/, ':')) + '</span><span data-tool="' + esc(h[1]) + '">' + (E.tools[h[1]] ? toolChip(h[1]) : '') + '</span></span>';
    if (h[0] === 'b') return '<span class="row"><span class="note">' + esc(t('how_basket', { name: '' }).replace(/[:.]\s*\.?$/, ':')) + '</span><span data-cc="' + esc(h[1]) + '">' + stampChip(h[1]) + '</span></span>';
    if (h[0] === 'm') return '<span class="row">' + openChip(h[1]) + '<span class="op">+</span>' + openChip(h[2]) + '</span>';
    if (h[0] === 't') return '<span class="row">' + openChip(h[2]) + '<span class="op">→</span><span data-tool="' + esc(h[1]) + '">' + (E.tools[h[1]] ? toolChip(h[1]) : '') + '</span></span>';
    if (h[0] === 's') return '<span class="row">' + openChip(h[2]) + '<span class="op">→</span><span data-cc="' + esc(h[1]) + '">' + stampChip(h[1]) + '</span></span>';
    return '';
  }
  function openItem(id) {
    var f = E.info(id); if (!f) return;
    var have = st.items.has(id) || f.kind === 'mix', ticket = S.tickets.filter(function (x) { return x.id === id; })[0];
    var sh = openSheet({ title: have ? t('k1_' + kindOf(f)) : t('notYet'), cls: 'narrow', foot: true });
    sheetChips(sh.body);
    function draw() {
      var other = S.lang === 'en' ? f.it : f.en, cat = E.cats[f.cat], h = '';
      h += '<div class="card-top">' + itemIco(f, 'card-ico') + '<div><h3 class="card-name">' + esc(nm(id)) + '</h3>' + (f.named && other && other !== nm(id) ? '<div class="card-alt">' + esc(other) + '</div>' : '') + '<div class="card-meta">' +
        '<span class="pill" style="--k:var(--k-' + (kindOf(f) === 'mix' ? 'exp' : kindOf(f)) + ')"><i></i>' + esc(t('k1_' + kindOf(f))) + '</span>' +
        (cat && f.cat !== 'pantry' && f.cat !== 'mix' ? '<span class="pill">' + esc(L(cat)) + '</span>' : '') +
        (f.origin && E.countries[f.origin] ? '<span class="pill" data-cc="' + f.origin + '">' + flag(f.origin) + esc(L(E.countries[f.origin])) + '</span>' : '') + '</div></div></div>';
      var desc = S.lang === 'en' ? f.d_en : f.d_it;
      if (have) {
        if (desc) h += '<p class="card-desc">' + esc(desc) + '</p>';
        var isa = (f.isa || []).filter(function (c) { return D.items[c]; });
        if (isa.length) h += '<div class="sec"><h4>' + esc(t('isA')) + '</h4><div class="row">' + isa.map(function (c) { return '<span class="pill">' + esc(nm(c)) + '</span>'; }).join('') + '</div></div>';
        if (f.also && f.also.length) h += '<div class="sec"><h4>' + esc(t('alsoIn')) + '</h4><div class="row">' + f.also.filter(function (c) { return E.countries[c]; }).map(function (c) { return '<span class="pill">' + flag(c) + esc(L(E.countries[c])) + '</span>'; }).join('') + '</div></div>';
        var comp = E.comp(id);
        if (f.kind === 'mix' || (!f.named && comp.length > 1)) h += '<div class="sec"><h4>' + esc(t('composition')) + '</h4><div class="row">' + comp.map(openChip).join('<span class="op">+</span>') + '</div></div>';
        if (f.kind !== 'mix') h += '<div class="sec"><h4>' + esc(t('howMade')) + '</h4>' + howHTML(id) + '</div>';
        var used = []; for (var k in S.how) { var w = S.how[k]; if ((w[0] === 'm' && (w[1] === id || w[2] === id)) || ((w[0] === 't' || w[0] === 's') && w[2] === id)) { if (st.items.has(k)) used.push(k); if (used.length >= 14) break; } }
        if (used.length) h += '<div class="sec"><h4>' + esc(t('usedIn')) + '</h4><div class="items-flow">' + used.map(openChip).join('') + '</div></div>';
        if (f.wd) h += '<div class="sec"><a class="link" href="https://www.wikidata.org/wiki/' + esc(f.wd) + '" target="_blank" rel="noopener noreferrer">' + esc(t('wikidata')) + ' ↗</a></div>';
      } else {
        var hh = hintsHTML(id);
        h += '<div class="sec"><h4>' + esc(t('hints')) + '</h4>' + (hh.html || '') + (hh.lv < hh.max ? '<button type="button" class="btn small primary" data-hint="1" style="margin-top:8px">💡 ' + esc(t('hintNext')) + '</button>' : '<p class="note" style="margin-top:8px">' + esc(t('hint_all')) + '</p>') + '</div>';
      }
      sh.body.innerHTML = h;
      sh.foot.innerHTML = (ticket && !have ? '<button type="button" class="btn" data-skip="1">' + esc(t('skip')) + '</button>' : '') + (have && f.kind !== 'mix' ? '<button type="button" class="btn primary" data-put="1">+ ' + esc(S.lang === 'en' ? 'Put on the counter' : 'Metti sul banco') + '</button>' : '') + '<button type="button" class="btn" data-close="1">' + esc(t('close')) + '</button>';
    }
    draw();
    sh.el.addEventListener('click', function (e) {
      if (e.target.closest('[data-hint]')) { S.hl[id] = (S.hl[id] || 0) + 1; S.hints++; saveSoon(); draw(); }
      else if (e.target.closest('[data-skip]')) { sh.close(); skipTicket(id); }
      else if (e.target.closest('[data-put]')) { closeAllSheets(); addToBoard(id); }
      else if (e.target.closest('[data-close]')) sh.close();
    });
  }
  function openTool(id) {
    var tl = E.tools[id]; if (!tl) return;
    var has = st.tools.has(id), cat = E.cats[tl.cat], by = S.by['t:' + id];
    var sh = openSheet({ title: has ? t('tools') : t('locked'), cls: 'narrow' });
    sheetChips(sh.body);
    var found = (BY_CAT[tl.cat] || []).filter(function (x) { return st.items.has(x); }).length, tot = (BY_CAT[tl.cat] || []).length;
    sh.body.innerHTML = '<div class="card-top"><span class="card-ico" style="background:var(--bar-2)">' + ic(tl.icon) + '</span><div><h3 class="card-name">' + esc(L(tl)) + '</h3><div class="card-meta"><span class="pill">' + esc(cat ? L(cat) : '') + '</span><span class="pill">' + found + ' / ' + tot + '</span></div></div></div>' +
      '<p class="card-desc">' + esc(S.lang === 'en' ? tl.does_en : tl.does_it) + '</p>' +
      (has ? (by ? '<div class="sec"><h4>' + esc(t('unlockedBy')) + '</h4><div class="row">' + openChip(by) + '</div></div>' : '') +
        (tl.gifts && tl.gifts.length ? '<div class="sec"><h4>' + esc(t('toolGifts')) + '</h4><div class="items-flow">' + tl.gifts.map(openChip).join('') + '</div></div>' : '')
        : '<div class="sec"><h4>' + esc(t('locked')) + '</h4><p>' + esc(t('lockedTool', { cat: cat ? L(cat) : '' })) + '</p></div>');
  }
  function countryBody(cc) {
    var c = E.countries[cc], has = st.stamps.has(cc), all = BY_CC[cc] || [], found = all.filter(function (x) { return st.items.has(x); }), by = S.by['s:' + cc];
    var h = '<div class="card-top"><span class="card-ico">' + flag(cc).replace('class="flag"', 'class="ic"') + '</span><div><h3 class="card-name">' + esc(L(c)) + '</h3><div class="card-meta"><span class="pill">' + esc(t(has ? 'ps_unlocked' : 'ps_locked')) + '</span><span class="pill">' + found.length + ' / ' + all.length + ' ' + esc(t('ps_dishes')) + '</span></div></div></div>';
    if (has && by) h += '<div class="sec"><h4>' + esc(t('unlockedBy')) + '</h4><div class="row">' + openChip(by) + '</div></div>';
    if (has && c.basket && c.basket.length) h += '<div class="sec"><h4>' + esc(t('ps_basket')) + '</h4><div class="items-flow">' + c.basket.map(openChip).join('') + '</div></div>';
    h += '<div class="sec"><h4>' + esc(t('cb_found')) + ' ' + found.length + '</h4><div class="items-flow">' + found.map(openChip).join('') + '</div></div>';
    var rest = all.filter(function (x) { return !st.items.has(x); });
    if (rest.length) h += '<div class="sec"><h4>' + esc(t('cb_hidden')) + ' ' + rest.length + '</h4><label class="check"><input type="checkbox" data-names="1"' + (S.cbNames ? ' checked' : '') + '>' + esc(t('cb_showNames')) + '</label><div class="items-flow" style="margin-top:9px">' +
      (S.cbNames ? rest.sort(function (a, b) { return sortName(a) < sortName(b) ? -1 : 1; }).map(function (x) { return unknownChip(x, true); }).join('') : '') + '</div></div>';
    return h;
  }
  function openCountry(cc) {
    if (!E.countries[cc]) return;
    var sh = openSheet({ title: t('passport'), cls: '' });
    sheetChips(sh.body);
    function draw() { sh.body.innerHTML = countryBody(cc); }
    sh.body.addEventListener('change', function (e) { if (e.target.dataset.names) { S.cbNames = e.target.checked ? 1 : 0; saveSoon(); draw(); } });
    draw();
  }
  function openCookbook(startTab) {
    var sh = openSheet({ title: t('cookbook'), cls: 'wide', tabs: true }), tab = startTab || 'cats', detail = null;
    sheetChips(sh.body);
    function tabs() { sh.tabs.innerHTML = [['cats', 'cb_cats'], ['countries', 'cb_countries']].map(function (x) { return '<button type="button" role="tab" data-tab="' + x[0] + '" aria-selected="' + (tab === x[0]) + '">' + esc(t(x[1])) + '</button>'; }).join(''); }
    function meter(a, b) { return '<div class="meter"><i style="width:' + (b ? Math.round(100 * a / b) : 0) + '%"></i></div>'; }
    function draw() {
      tabs(); var h = '';
      if (detail && tab === 'cats') {
        var cat = E.cats[detail], all = BY_CAT[detail] || [], found = all.filter(function (x) { return st.items.has(x); }), rest = all.filter(function (x) { return !st.items.has(x); });
        var off = []; st.items.forEach(function (x) { if (!D.items[x] && E.info(x).cat === detail) off.push(x); });
        h += '<div class="cb-head"><button type="button" class="btn small" data-back="1">← ' + esc(t('cb_back')) + '</button><h3>' + esc(L(cat)) + '</h3><span class="pill">' + found.length + ' / ' + all.length + '</span>' + (cat.tool ? '<span data-tool="' + cat.tool + '">' + toolChip(cat.tool) + '</span>' : '') + '</div>';
        h += '<div class="items-flow">' + found.map(openChip).join('') + '</div>';
        if (rest.length) h += '<div class="sec"><h4>' + esc(t('cb_hidden')) + ' ' + rest.length + '</h4><label class="check"><input type="checkbox" data-names="1"' + (S.cbNames ? ' checked' : '') + '>' + esc(t('cb_showNames')) + '</label><div class="items-flow" style="margin-top:9px">' +
          (S.cbNames ? rest.sort(function (a, b) { return sortName(a) < sortName(b) ? -1 : 1; }).map(function (x) { return unknownChip(x, true); }).join('') : '') + '</div></div>';
        if (off.length) h += '<div class="sec"><h4>' + esc(t('k_exp')) + ' ' + off.length + '</h4><div class="items-flow">' + off.slice(0, 200).map(openChip).join('') + '</div></div>';
      } else if (detail && tab === 'countries') {
        h += '<div class="cb-head"><button type="button" class="btn small" data-back="1">← ' + esc(t('cb_back')) + '</button></div>' + countryBody(detail);
      } else if (tab === 'cats') {
        h += '<div class="cb-grid">' + D.core.cats.filter(function (c) { return c.id !== 'mix'; }).map(function (c) {
          var all = BY_CAT[c.id] || [], n = all.filter(function (x) { return st.items.has(x); }).length, tl = c.tool ? E.tools[c.tool] : null, locked = tl && !st.tools.has(tl.id);
          return '<button type="button" class="cb-card' + (locked ? ' is-locked' : '') + '" data-detail="' + c.id + '">' + ic(tl ? tl.icon : '1f9fa') + '<span><span class="cb-name">' + esc(L(c)) + '</span><br><span class="cb-num">' + n + ' / ' + all.length + '</span>' + meter(n, all.length) + '</span></button>';
        }).join('') + '</div>';
      } else {
        h += '<p>' + esc(t('ps_intro')) + '</p>';
        D.core.regions.forEach(function (rg) {
          var list = D.core.countries.filter(function (c) { return c.region === rg[0] && (BY_CC[c.cc] || st.stamps.has(c.cc)); });
          if (!list.length) return;
          list.sort(function (a, b) { return norm(L(a)) < norm(L(b)) ? -1 : 1; });
          h += '<div class="region-h">' + esc(S.lang === 'en' ? rg[2] : rg[1]) + '</div><div class="cb-grid">' + list.map(function (c) {
            var all = BY_CC[c.cc] || [], n = all.filter(function (x) { return st.items.has(x); }).length;
            return '<button type="button" class="cb-card' + (st.stamps.has(c.cc) ? '' : ' is-locked') + '" data-detail="' + c.cc + '">' + flag(c.cc) + '<span><span class="cb-name">' + esc(L(c)) + '</span><br><span class="cb-num">' + n + ' / ' + all.length + '</span>' + meter(n, all.length) + '</span></button>';
          }).join('') + '</div>';
        });
      }
      sh.body.innerHTML = h; sh.body.scrollTop = 0;
    }
    sh.tabs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.tab; detail = null; draw(); } });
    sh.body.addEventListener('click', function (e) {
      var d = e.target.closest('[data-detail]'); if (d) { detail = d.dataset.detail; draw(); return; }
      if (e.target.closest('[data-back]')) { detail = null; draw(); }
    });
    sh.body.addEventListener('change', function (e) { if (e.target.dataset.names) { S.cbNames = e.target.checked ? 1 : 0; saveSoon(); draw(); } });
    draw();
  }
  function openHelp() {
    var sh = openSheet({ title: t('help'), cls: '' });
    sh.body.innerHTML = '<div class="help-grid">' + [1, 2, 3, 4, 5, 6].map(function (i) { return '<div class="help-card"><h4>' + esc(t('h_' + i + 't')) + '</h4><p>' + esc(t('h_' + i)) + '</p></div>'; }).join('') + '</div>' +
      '<div class="sec"><h4>' + esc(t('credits')) + '</h4><p class="note">' + esc(t('credits_txt')) + '</p></div>';
  }
  function openSettings() {
    var sh = openSheet({ title: t('settings'), cls: 'narrow' }), asking = false, msg = '';
    function seg(name, cur, opts) { return '<span class="seg">' + opts.map(function (o) { return '<button type="button" data-' + name + '="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</span>'; }
    function draw() {
      var named = 0; st.items.forEach(function (id) { if (D.items[id]) named++; });
      sh.body.innerHTML = '<div class="kv"><span class="k">' + esc(t('st_lang')) + '</span>' + seg('lang', S.lang, [['it', 'Italiano'], ['en', 'English']]) +
        '<span class="k">' + esc(t('st_theme')) + '</span>' + seg('theme', S.theme, [['auto', t('th_auto')], ['light', t('th_light')], ['dark', t('th_dark')]]) + '</div>' +
        '<div class="sec"><h4>' + esc(t('st_stats')) + '</h4><div class="stat-row"><span class="stat"><b>' + st.items.size + '</b>' + esc(t('st_items')) + '</span><span class="stat"><b>' + named + ' / ' + NAMED.length + '</b>' + esc(t('st_named')) + '</span><span class="stat"><b>' + st.tools.size + ' / ' + D.core.tools.length + '</b>' + esc(t('tools')) + '</span><span class="stat"><b>' + st.stamps.size + '</b>' + esc(t('stamps')) + '</span><span class="stat"><b>' + S.served + '</b>' + esc(t('served')) + '</span><span class="stat"><b>' + S.hints + '</b>' + esc(t('hintsUsed')) + '</span><span class="stat"><b>' + S.moves + '</b>' + esc(t('st_moves')) + '</span></div>' +
        '<p class="note" style="margin-top:10px">' + esc(t('st_data', { items: NAMED.length, recipes: Object.keys(D.exact).length + D.rules.length + Object.keys(D.var).length, tpls: D.tpls.length })) + '</p></div>' +
        '<div class="sec"><h4>' + esc(t('st_save')) + '</h4><div class="row"><button type="button" class="btn small" data-export="1">' + esc(t('st_export')) + '</button><button type="button" class="btn small" data-import="1">' + esc(t('st_import')) + '</button>' +
        (asking ? '<span class="note">' + esc(t('st_resetAsk')) + '</span><button type="button" class="btn small danger" data-reset="2">' + esc(t('st_resetYes')) + '</button><button type="button" class="btn small" data-reset="0">' + esc(t('cancel')) + '</button>' : '<button type="button" class="btn small" data-reset="1">' + esc(t('st_reset')) + '</button>') + '</div>' +
        '<textarea id="save-text" placeholder="' + esc(t('st_importPh')) + '" style="margin-top:9px"></textarea>' + (msg ? '<p class="note">' + esc(msg) + '</p>' : '') + '</div>';
    }
    draw();
    sh.body.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.lang) { S.lang = b.dataset.lang; nameCache = {}; applyPrefs(); renderAll(); sh.close(); openSettings(); saveSoon(); }
      else if (b.dataset.theme) { S.theme = b.dataset.theme; applyPrefs(); draw(); saveSoon(); }
      else if (b.dataset.export) {
        var code = encodeSave(), ta = $('#save-text', sh.body); ta.value = code; ta.select();
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function () { msg = t('st_copied'); draw(); $('#save-text', sh.body).value = code; }, function () { msg = t('st_copyFail'); draw(); $('#save-text', sh.body).value = code; });
        else { msg = t('st_copyFail'); }
      } else if (b.dataset.import) {
        var raw = decodeSave($('#save-text', sh.body).value);
        if (!raw) { msg = t('st_badSave'); draw(); return; }
        boot(raw); saveNow(); sh.close(); toast({ icon: '1f4be', title: t('st_imported'), life: 3 });
      } else if (b.dataset.reset === '1') { asking = true; draw(); }
      else if (b.dataset.reset === '0') { asking = false; draw(); }
      else if (b.dataset.reset === '2') { var keep = { v: SAVE_VERSION, order: [], lang: S.lang, theme: S.theme }; boot(keep); saveNow(); sh.close(); }
    });
  }
  function encodeSave() { try { return 'BP1.' + btoa(unescape(encodeURIComponent(JSON.stringify(snapshot())))); } catch (e) { return ''; } }
  function decodeSave(s) {
    try { s = String(s || '').trim(); if (s.indexOf('BP1.') !== 0) return null; var o = JSON.parse(decodeURIComponent(escape(atob(s.slice(4))))); return o && o.v === SAVE_VERSION && Array.isArray(o.order) ? o : null; } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ dragging
  var drag = null, swallow = false, hot = null;
  function ghostOf(d) {
    var g = d.el.cloneNode(true);
    g.classList.remove('bchip', 'is-sel', 'is-new', 'is-fresh', 'shake'); g.classList.add('ghost'); g.removeAttribute('style');
    if (d.type === 'board' || d.type === 'pantry') g.style.width = d.w + 'px';
    document.body.appendChild(g); return g;
  }
  function startDrag(x, y) {
    drag.started = true; drag.ghost = ghostOf(drag);
    if (drag.type === 'board') drag.el.classList.add('is-drag');
    if (drag.type !== 'board' && drag.type !== 'pantry') { drag.ox = 30; drag.oy = 30; }
    moveGhost(x, y);
  }
  function moveGhost(x, y) { drag.ghost.style.left = (x - drag.ox) + 'px'; drag.ghost.style.top = (y - drag.oy) + 'px'; }
  function targetAt(x, y) {
    var el = document.elementFromPoint(x, y); if (!el) return {};
    return { chip: el.closest('.bchip'), tool: el.closest('.tool:not(.is-locked)'), stamp: el.closest('.stamp'), board: el.closest('#board'), pantry: el.closest('#pantry') };
  }
  function setHot(el, cls) {
    if (hot && (hot.el !== el || hot.cls !== cls)) { hot.el.classList.remove(hot.cls); hot = null; }
    if (el && !hot) { el.classList.add(cls); hot = { el: el, cls: cls }; }
  }
  function endDrag() {
    if (!drag) return;
    clearTimeout(drag.timer);
    if (drag.ghost) drag.ghost.remove();
    if (drag.el) drag.el.classList.remove('is-drag');
    setHot(null); drag = null;
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (sheets.length || unlockOpen) return;
    var el = e.target.closest('[data-drag]'); if (!el) return;
    var r = el.getBoundingClientRect();
    drag = { el: el, type: el.dataset.drag, id: el.dataset.id, sx: e.clientX, sy: e.clientY, pid: e.pointerId, started: false, touch: e.pointerType === 'touch', ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, moved: 0 };
    if (drag.touch && drag.type !== 'board') drag.timer = setTimeout(function () { if (drag && !drag.started) { startDrag(drag.sx, drag.sy); if (navigator.vibrate) navigator.vibrate(12); } }, 280);
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dist = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy); drag.moved = Math.max(drag.moved, dist);
    if (!drag.started) {
      if (drag.touch && drag.type !== 'board') { if (dist > 10) endDrag(); return; }
      if (dist < 5) return;
      startDrag(e.clientX, e.clientY);
    }
    moveGhost(e.clientX, e.clientY);
    var tg = targetAt(e.clientX, e.clientY), d = drag;
    if (tg.chip && tg.chip !== d.el) setHot(tg.chip, 'drop-hot');
    else if ((d.type === 'board' || d.type === 'pantry') && (tg.tool || tg.stamp)) setHot(tg.tool || tg.stamp, 'drop-hot');
    else if (d.type === 'board' && tg.pantry) setHot($('#pantry'), 'is-over');
    else if (d.type === 'pantry' && tg.board) setHot(boardEl, 'is-over');
    else setHot(null);
  });
  document.addEventListener('touchmove', function (e) { if (drag && drag.started) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerup', function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = drag, x = e.clientX, y = e.clientY;
    if (!d.started) { endDrag(); return; }
    var tg = targetAt(x, y), still = d.touch && d.moved < 8;
    endDrag();
    swallow = true; setTimeout(function () { swallow = false; }, 60);
    if (still) { if (d.type === 'tool') openTool(d.id); else if (d.type === 'stamp') openCountry(d.id); else openItem(d.id); return; }
    var br = boardEl.getBoundingClientRect(), ent = d.type === 'board' ? entryOf(d.el) : null, tEnt = tg.chip ? entryOf(tg.chip) : null;
    if (d.type === 'pantry') {
      if (tEnt) mixInto(tEnt, d.id);
      else if (tg.tool) looseAction('tool', tg.tool.dataset.id, d.id);
      else if (tg.stamp) looseAction('stamp', tg.stamp.dataset.id, d.id);
      else if (tg.board) addToBoard(d.id, x - d.ox - br.left, y - d.oy - br.top);
    } else if (d.type === 'board' && ent) {
      if (tEnt && tEnt !== ent) { place(ent, x - d.ox - br.left, y - d.oy - br.top + 44); mixEntries(ent, tEnt); }
      else if (tg.tool) toolOn(tg.tool.dataset.id, ent);
      else if (tg.stamp) stampOn(tg.stamp.dataset.id, ent);
      else if (tg.board) { place(ent, x - d.ox - br.left, y - d.oy - br.top); boardEl.appendChild(ent.el); if (sel === ent) placeChipbar(); saveSoon(); }
      else removeEntry(ent);
    } else if (d.type === 'tool') { if (tEnt) toolOn(d.id, tEnt); }
    else if (d.type === 'stamp') { if (tEnt) stampOn(d.id, tEnt); }
  });
  document.addEventListener('pointercancel', function (e) { if (drag && e.pointerId === drag.pid) endDrag(); });
  document.addEventListener('click', function (e) { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('contextmenu', function (e) {
    var c = e.target.closest('.chip[data-id], .tool, .stamp'); if (!c || sheets.length) return;
    e.preventDefault();
    if (c.classList.contains('tool')) openTool(c.dataset.id); else if (c.classList.contains('stamp')) openCountry(c.dataset.id); else openItem(c.dataset.id);
  });
  document.addEventListener('keydown', function (e) {
    if (unlockOpen) return;
    if (sheets.length) { if (e.key === 'Escape') sheets[sheets.length - 1].close(); return; }
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if (typing) { if (e.key === 'Escape') document.activeElement.blur(); return; }
    if (e.key === 'Escape') select(null);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeEntry(sel); }
    else if (e.key === '/') { e.preventDefault(); searchEl.focus(); }
    else if (e.key === 'Enter' && document.activeElement && document.activeElement.classList.contains('bchip')) { var en = entryOf(document.activeElement); if (en) select(sel === en ? null : en); }
  });
  window.addEventListener('resize', function () { board.forEach(fit); placeChipbar(); });

  // ------------------------------------------------------------------ chrome
  function applyPrefs() {
    document.documentElement.lang = S.lang;
    if (S.theme === 'light' || S.theme === 'dark') { document.documentElement.setAttribute('data-theme', S.theme); ownTheme = true; }
    else if (ownTheme) { document.documentElement.removeAttribute('data-theme'); ownTheme = false; }
  }
  function renderChrome() {
    document.title = t('title');
    $('#btn-cookbook').innerHTML = UI.book + '<span>' + esc(t('cookbook')) + '</span>';
    $('#btn-passport').innerHTML = UI.globe + '<span>' + esc(t('passport')) + '</span>';
    $('#btn-help').innerHTML = UI.help + '<span>' + esc(t('help')) + '</span>';
    $('#btn-settings').innerHTML = UI.gear + '<span>' + esc(t('settings')) + '</span>';
    ['cookbook', 'passport', 'help', 'settings'].forEach(function (k) { $('#btn-' + k).title = t(k); });
    $('#dock-title').textContent = t('tools'); $('#stamps-title').textContent = t('stamps'); $('#pantry-title').textContent = t('pantry');
    $('#btn-clear').textContent = t('clear'); $('#btn-clear').title = t('clearTip');
    searchEl.placeholder = t('search'); stampSearch.placeholder = t('searchStamps');
    var tabs = document.querySelectorAll('#tabs button'), names = ['tab_pantry', 'tab_tools', 'tab_stamps'];
    for (var i = 0; i < tabs.length; i++) { tabs[i].textContent = t(names[i]); tabs[i].setAttribute('aria-selected', tabs[i].dataset.tab === $('#stage').dataset.tab); }
    coachEl.innerHTML = '';
  }
  function renderAll() {
    renderChrome(); renderFilters(); renderGauges(); renderDock(); renderStamps(); renderPantry(); renderTickets(); renderCoach();
    board.forEach(drawEntry); if (chipbar) { chipbar.remove(); chipbar = null; } placeChipbar(); updateStatus();
  }
  $('#btn-cookbook').addEventListener('click', function () { openCookbook('cats'); });
  $('#btn-passport').addEventListener('click', function () { openCookbook('countries'); });
  $('#btn-help').addEventListener('click', openHelp);
  $('#btn-settings').addEventListener('click', openSettings);
  $('#tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; $('#stage').dataset.tab = b.dataset.tab; renderChrome(); });

  // ------------------------------------------------------------------ boot
  function boot(raw) {
    closeAllSheets();
    board.forEach(function (b) { if (b.el) b.el.remove(); });
    restore(raw);
    st.items.forEach(noteClasses);
    applyPrefs();
    $('#boot').hidden = true; $('#app').hidden = false;
    var saved = S._board || []; delete S._board;
    renderAll();
    saved.forEach(function (b) { addToBoard(b[0], b[1], b[2], true); });
    fillTickets(); renderTickets(); renderCoach(); updateStatus();
  }
  function start(hotData) {
    var raw = hotData && hotData.v === SAVE_VERSION ? hotData : loadSaved();
    boot(raw);
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(function () { return snapshot(); });
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', function () { if (document.hidden) saveNow(); });
  }
  /* for tests and the console: act() does what a drop on the counter does, without a chip */
  window.BP = { engine: E, state: function () { return st; }, snapshot: snapshot, perform: perform,
    act: function (kind, a, b) { var r = perform(kind, a, b); if (r.ok) settle(r, null); return r; } };
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
  else start(window.claude && window.claude.hot && window.claude.hot.data ? window.claude.hot.data : null);
})();
