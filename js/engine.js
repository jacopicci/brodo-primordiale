/* Brodo Primordiale: rule engine (pure logic, no DOM).
   Browser: window.BPEngine.create(BP_DATA). Node: require('./engine.js').create(data).

   Model
   -----
   - An item is a named id ("nigiri") or a generated id: "tool(a+b)" for a technique applied to a set,
     "(a+b+c)" for an unnamed mix. Atoms inside a generated id are sorted and flattened.
   - comp(item) is the set of atoms an item contributes when mixed: a named assembly is transparent
     (it contributes the atoms of its definition), everything a tool produced is one opaque atom.
   - resolve(tool, atoms) answers "what do these atoms become": exact named recipes first, then named
     recipes with class slots, then naming templates, then (for mixes only) a generic mix.
   - stamp(country, item) turns an item (or the closest of its classes) into that country's version.
*/
(function (root) {
  'use strict';
  var G = root.BPGrammar || (typeof require !== 'undefined' ? require('./grammar.js') : null);

  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function uniqSorted(arr) { var s = Array.from(new Set(arr)); s.sort(cmp); return s; }
  function push(map, k, v) { var l = map.get(k); if (!l) map.set(k, l = []); l.push(v); }

  function splitTop(str) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === '+' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  function parseProc(id) {
    var i = id.indexOf('(');
    if (i < 0 || id[id.length - 1] !== ')') return null;
    return { tool: id.slice(0, i), atoms: splitTop(id.slice(i + 1, -1)) };
  }
  function procDepth(id) {
    var p = parseProc(id); if (!p) return 0;
    var d = 0; for (var i = 0; i < p.atoms.length; i++) d = Math.max(d, procDepth(p.atoms[i]));
    return d + (p.tool ? 1 : 0);
  }

  function create(D) {
    var items = D.items, LIM = D.core.limits, NEUTRAL = D.core.neutral || [], DESC = D.desc || {}, X2 = D.exact2 || null, INERT = D.core.inert || [];
    var tools = {}, cats = {}, countries = {};
    D.core.tools.forEach(function (t) { tools[t.id] = t; });
    D.core.cats.forEach(function (c) { cats[c.id] = c; });
    D.core.countries.forEach(function (c) { countries[c.cc] = c; });

    var infoCache = new Map(), ancCache = new Map(), depthCache = new Map(), rankCache = new Map();

    // ---------------------------------------------------------------- classes
    function directIsa(id) {
      var it = items[id]; if (it) return it.isa || [];
      var f = info(id); return f ? f.isa : [];
    }
    /* Map(class id -> distance), including the item itself at distance 0. */
    function ancestors(id) {
      var m = ancCache.get(id); if (m) return m;
      m = new Map(); m.set(id, 0);
      var frontier = directIsa(id).slice(), dist = 1;
      while (frontier.length && dist < 40) {
        var next = [];
        for (var i = 0; i < frontier.length; i++) {
          var c = frontier[i]; if (m.has(c)) continue;
          m.set(c, dist);
          var it = items[c]; if (it && it.isa) for (var j = 0; j < it.isa.length; j++) next.push(it.isa[j]);
        }
        frontier = next; dist++;
      }
      ancCache.set(id, m); return m;
    }
    function isA(id, cls) { return ancestors(id).has(cls); }
    function depth(c, guard) {
      if (depthCache.has(c)) return depthCache.get(c);
      var it = items[c], d = 0; guard = guard || 0;
      if (it && it.isa && guard < 40) for (var i = 0; i < it.isa.length; i++) d = Math.max(d, 1 + depth(it.isa[i], guard + 1));
      depthCache.set(c, d); return d;
    }
    var RANKS = [['meat', 0], ['seafood', 0], ['egg', 1], ['cooked_grain', 2], ['cooked_pasta', 2], ['pasta', 2], ['bread', 2], ['dough', 2], ['grain', 2],
      ['cheese', 3], ['dairy', 4], ['legume', 5], ['cooked_legume', 5], ['vegetable', 5], ['mushroom', 5], ['fruit', 6], ['nut', 6], ['seed', 7],
      ['sauce', 8], ['paste', 8], ['herb', 9], ['spice', 9], ['sweetener', 9], ['fat', 10], ['acid', 10], ['alcohol', 11], ['stock', 12]];
    function rankOf(id) {
      if (rankCache.has(id)) return rankCache.get(id);
      var r = 6;
      if (id === 'water' || id === 'salt' || id === 'ice') r = 13;
      else for (var i = 0; i < RANKS.length; i++) if (isA(id, RANKS[i][0])) { r = RANKS[i][1]; break; }
      rankCache.set(id, r); return r;
    }
    function orderForName(ids) { return ids.slice().sort(function (a, b) { return rankOf(a) - rankOf(b) || cmp(a, b); }); }

    // ---------------------------------------------------------------- composition
    function comp(id) {
      var a = D.asm[id]; if (a) return a;
      if (id[0] === '(') { var p = parseProc(id); return p ? p.atoms : [id]; }
      return [id];
    }
    function flatten(ids) { var out = []; for (var i = 0; i < ids.length; i++) { var c = comp(ids[i]); for (var j = 0; j < c.length; j++) out.push(c[j]); } return out; }

    // exact named assemblies, indexed by their smallest atom, for covering a set with named parts
    var asmByFirst = new Map();
    Object.keys(D.asm).forEach(function (id) { var set = D.asm[id]; if (set.length >= 2) push(asmByFirst, set[0], { set: set, out: id, alt: false }); });
    (D.alt || []).forEach(function (a) { var set = a[0].split('+'); if (set.length >= 2) push(asmByFirst, set[0], { set: set, out: a[1], alt: true }); });

    // ---------------------------------------------------------------- patterned rules and templates
    var pats = [];
    (D.rules || []).forEach(function (r, i) { pats.push({ kind: 'rule', ix: i, t: r.t || '', fx: r.fx || [], cs: r.cs || [], v: null, out: r.out, prio: r.prio || 0 }); });
    (D.tpls || []).forEach(function (t, i) { pats.push({ kind: 'tpl', ix: 1000000 + i, t: t.t || '', fx: t.fx || [], cs: t.cs || [], v: t.v || null, tpl: t, prio: t.prio || 0 }); });
    pats.slice().forEach(function (p) {
      if (!p.fx.length) return;
      var ff = uniqSorted(flatten(p.fx));
      if (ff.join('+') !== uniqSorted(p.fx).join('+')) { var q = {}; for (var k in p) q[k] = p[k]; q.fx = ff; q.flatDup = true; pats.push(q); }
    });
    var byTool = new Map();
    pats.forEach(function (p) {
      var ix = byTool.get(p.t); if (!ix) byTool.set(p.t, ix = { fx: new Map(), cls: new Map(), any: [] });
      if (p.fx.length) push(ix.fx, p.fx[0], p);
      else if (p.cs.length) p.cs[0].forEach(function (c) { push(ix.cls, c, p); });
      else if (p.v && p.v.of && p.v.of.length) p.v.of.forEach(function (c) { push(ix.cls, c, p); });
      else ix.any.push(p);
    });

    function candidates(tool, parts) {
      var ix = byTool.get(tool); if (!ix) return [];
      var set = new Set(ix.any);
      for (var i = 0; i < parts.length; i++) {
        var l = ix.fx.get(parts[i]); if (l) for (var j = 0; j < l.length; j++) set.add(l[j]);
        ancestors(parts[i]).forEach(function (d, c) { var l2 = ix.cls.get(c); if (l2) for (var k = 0; k < l2.length; k++) set.add(l2[k]); });
      }
      return Array.from(set);
    }

    function formOf(id) { var f = info(id); return f ? f.form : 'solid'; }
    /* water, ice and salt are never "an ingredient" of a generic dish unless a template asks for them by name */
    function isInert(id) { for (var q = 0; q < INERT.length; q++) if (isA(id, INERT[q])) return true; return false; }

    /* Match a pattern against ALL parts (exact=true) or a SUBSET of them (exact=false, rules without var only). */
    function matchPat(p, parts, exact) {
      var i, rest = parts;
      if (p.fx.length) {
        for (i = 0; i < p.fx.length; i++) if (parts.indexOf(p.fx[i]) < 0) return null;
        rest = parts.filter(function (x) { return p.fx.indexOf(x) < 0; });
      }
      var k = p.cs.length, v = p.v, dl = p.tpl ? p.tpl.drop : null;
      if (exact && dl && dl.length) rest = rest.filter(function (x) { for (var q = 0; q < dl.length; q++) if (isA(x, dl[q])) return false; return true; });
      if (exact) {
        if (!v && rest.length !== k) return null;
        if (v && (rest.length - k < (v.min || 0) || rest.length - k > (v.max || 9))) return null;
      } else if (rest.length < k) return null;
      var slots = new Array(k), used = new Array(rest.length).fill(false);
      function okVar() {
        if (!exact || !v) return true;
        var need = !(v.need && v.need.length);
        for (var a = 0; a < rest.length; a++) {
          if (used[a]) continue;
          var id = rest[a];
          if (v.of && v.of.length) { if (!v.of.some(function (c) { return isA(id, c); })) return false; }
          else if (isInert(id)) return false;
          if (v.not && v.not.some(function (c) { return isA(id, c); })) return false;
          if (v.forms && v.forms.indexOf(formOf(id)) < 0) return false;
          if (!need && v.need.some(function (c) { return isA(id, c); })) need = true;
        }
        return need;
      }
      function rec(si) {
        if (si === k) return okVar();
        for (var a = 0; a < rest.length; a++) {
          if (used[a]) continue;
          var id = rest[a], ok = false;
          for (var c = 0; c < p.cs[si].length; c++) if (isA(id, p.cs[si][c])) { ok = true; break; }
          if (!ok) continue;
          used[a] = true; slots[si] = id;
          if (rec(si + 1)) return true;
          used[a] = false;
        }
        return false;
      }
      if (!rec(0)) return null;
      var vs = []; for (i = 0; i < rest.length; i++) if (!used[i]) vs.push(rest[i]);
      return { slots: slots.slice(), v: vs };
    }

    function scorePat(p, b) {
      var s = (p.kind === 'rule' ? 1000000000 : 0) + p.prio * 10000000 + (p.tpl && p.tpl.fb ? 0 : 5000000) + p.fx.length * 100000, i, d, c;
      for (i = 0; i < p.cs.length; i++) {
        d = 0; for (c = 0; c < p.cs[i].length; c++) if (isA(b.slots[i], p.cs[i][c])) d = Math.max(d, depth(p.cs[i][c]));
        s += 10000 + d * 100;
      }
      if (p.v) {
        var md = 0;
        if (p.v.of && p.v.of.length && b.v.length) {
          md = 99;
          for (i = 0; i < b.v.length; i++) { d = 0; for (c = 0; c < p.v.of.length; c++) if (isA(b.v[i], p.v.of[c])) d = Math.max(d, depth(p.v.of[c])); md = Math.min(md, d); }
        }
        s += 1000 + md * 10 + (p.v.need && p.v.need.length ? 3 : 0) + (p.v.forms ? 1 : 0);
      }
      return s;
    }

    function madeWith(id, tool) {
      var p = parseProc(id);
      if (p && p.tool === '') { for (var i = 0; i < p.atoms.length; i++) if (madeWith(p.atoms[i], tool)) return true; return false; }
      if (p) return p.tool === tool;
      var l = D.by && D.by[id]; return !!(l && l.indexOf(tool) >= 0);
    }
    function bestPat(tool, parts) {
      var cand = candidates(tool, parts), best = null, again = false, k;
      if (tool) for (k = 0; k < parts.length; k++) if (madeWith(parts[k], tool)) { again = true; break; }
      for (var i = 0; i < cand.length; i++) {
        var p = cand[i];
        if (again && p.tpl && p.tpl.fb) continue;
        var b = matchPat(p, parts, true); if (!b) continue;
        var sc = scorePat(p, b);
        if (!best || sc > best.score || (sc === best.score && p.ix < best.p.ix)) best = { p: p, b: b, score: sc };
      }
      return best;
    }

    /* Rewrite a flat set of atoms as named parts: greedy cover by exact named assemblies (largest first),
       then collapse any subset that a named class-slot assembly rule recognises.
       changed=true when an alternative recipe or a class-slot rule was used (the caller re-flattens). */
    function structure(S) {
      var remaining = new Set(S), parts = [], changed = false;
      for (;;) {
        var best = null;
        remaining.forEach(function (a) {
          var l = asmByFirst.get(a); if (!l) return;
          for (var i = 0; i < l.length; i++) {
            var r = l[i]; if (r.set.length > remaining.size) continue;
            var ok = true; for (var j = 0; j < r.set.length; j++) if (!remaining.has(r.set[j])) { ok = false; break; }
            if (!ok) continue;
            if (!best || r.set.length > best.set.length ||
              (r.set.length === best.set.length && ((best.alt && !r.alt) || (best.alt === r.alt && r.out < best.out)))) best = r;
          }
        });
        if (!best) break;
        parts.push(best.out); if (best.alt) changed = true;
        for (var q = 0; q < best.set.length; q++) remaining.delete(best.set[q]);
      }
      remaining.forEach(function (a) { parts.push(a); });
      parts = uniqSorted(parts);
      for (var it = 0; it < 4 && parts.length >= 2; it++) {
        var cand = candidates('', parts), bestR = null;
        for (var i = 0; i < cand.length; i++) {
          var p = cand[i]; if (p.kind !== 'rule') continue;
          var n = p.fx.length + p.cs.length; if (n < 2 || n > parts.length) continue;
          var b = matchPat(p, parts, false); if (!b) continue;
          var sc = n * 1e9 + scorePat(p, b);
          if (!bestR || sc > bestR.sc || (sc === bestR.sc && p.ix < bestR.p.ix)) bestR = { p: p, b: b, sc: sc };
        }
        if (!bestR) break;
        var usedSet = new Set(bestR.p.fx.concat(bestR.b.slots));
        parts = parts.filter(function (x) { return !usedSet.has(x); });
        parts.push(bestR.p.out); parts = uniqSorted(parts); changed = true;
      }
      return { parts: parts, changed: changed };
    }

    /* Every named class-slot assembly a subset of these parts would turn into (used by the build to register
       the partially assembled forms of a recipe, so that the order of mixing never matters). */
    function collapses(parts) {
      var out = [], cand = candidates('', parts);
      for (var i = 0; i < cand.length; i++) {
        var p = cand[i]; if (p.kind !== 'rule' || p.flatDup) continue;
        var n = p.fx.length + p.cs.length; if (n < 2 || n > parts.length) continue;
        var b = matchPat(p, parts, false); if (!b) continue;
        out.push({ out: p.out, used: p.fx.concat(b.slots) });
      }
      return out;
    }

    /* A "thin" preparation (chopped, diced, ground...) is still the same food: project it back to the food. */
    function isThin(id) { if (items[id]) return false; var f = info(id); return !!(f && f.thin); }
    function project(S, keep) {
      var out = [], ch = false;
      for (var i = 0; i < S.length; i++) {
        var a = S[i];
        if ((!keep || keep.indexOf(a) < 0) && isThin(a)) { var f = info(a); for (var j = 0; j < f.of.length; j++) out.push(f.of[j]); ch = true; }
        else out.push(a);
      }
      return ch ? uniqSorted(flatten(out)) : S;
    }

    /* Core lookup. tool '' means plain assembly. Returns {ok:true,id} or {ok:false,why}. */
    function resolve(tool, atomsIn, noProject, trace) {
      var S = uniqSorted(atomsIn);
      for (var iter = 0; iter < 10; iter++) {
        if (S.length > LIM.max_atoms) return { ok: false, why: 'too_many' };
        var key = tool + ':' + S.join('+'), hit = D.exact[key] || (X2 && X2[key]);
        if (trace) trace.push('set ' + key);
        if (hit) { if (trace) trace.push('exact recipe -> ' + hit); return { ok: true, id: hit }; }
        if (tool === '' && S.length === 1) return { ok: true, id: S[0] };
        var st = structure(S);
        if (st.changed) {
          var S2 = uniqSorted(flatten(st.parts));
          if (S2.join('+') !== S.join('+')) { if (trace) trace.push('named parts recognised: ' + st.parts.join(' + ')); S = S2; continue; }
        }
        var parts = st.parts;
        if (tool === '' && parts.length === 1) return { ok: true, id: parts[0] };
        var m = bestPat(tool, parts);
        if (parts.join('+') !== S.join('+')) { var m2 = bestPat(tool, S); if (m2 && (!m || m2.score > m.score)) m = m2; }
        if (tool !== '' && parts.length > 1 && !(m && m.p.kind === 'rule')) {
          // a tool applied to something the player assembled (a sandwich, raw dumplings...) sees the assembled dish first
          var w = resolve('', S, true), wf = w.ok && w.id.charAt(0) === '(' ? info(w.id) : null;
          if (wf && wf.tpl && !wf.generic) {
            var mw = bestPat(tool, [w.id]);
            if (mw && (mw.p.kind === 'rule' || !mw.p.tpl.fb || !m || m.p.tpl.fb)) {
              if (trace) trace.push('the mix is ' + w.id + ': ' + (mw.p.kind === 'rule' ? 'class recipe -> ' + mw.p.out : 'template ' + mw.p.tpl.id));
              if (mw.p.kind === 'rule') return { ok: true, id: mw.p.out };
              var wid = tool + '(' + w.id + ')';
              if (procDepth(wid) > LIM.max_depth) return { ok: false, why: 'too_complex' };
              return { ok: true, id: wid };
            }
          }
        }
        if (trace) trace.push(m ? (m.p.kind === 'rule' ? 'class recipe -> ' + m.p.out : 'template ' + m.p.tpl.id + ' (score ' + m.score + ')') : 'no recipe or template matches');
        if (m && m.p.kind === 'rule') return { ok: true, id: m.p.out };
        if (m) {
          // canonical form: generic slots become their class, neutral atoms vanish, cuts are ignored
          var t = m.p.tpl;
          if (t.thru || t.abs || t.drop) {
            var sl = m.b.slots.slice(), x;
            if (t.abs) for (x = 0; x < t.abs.length; x++) if (sl[t.abs[x]] !== undefined) sl[t.abs[x]] = m.p.cs[t.abs[x]][0];
            var Sn = uniqSorted(flatten(m.p.fx.concat(sl, m.b.v)));
            if (t.thru) Sn = project(Sn, uniqSorted(flatten(m.p.fx)));
            if (Sn.join('+') !== S.join('+')) { if (trace) trace.push('canonical form: ' + Sn.join(' + ')); S = Sn; continue; }
          }
        }
        if (!noProject && (!m || m.p.tpl.fb)) {
          // only a generic fallback fits (or nothing): a named recipe may still fit without salt, or once cuts are ignored
          var Sq = S.filter(function (a) { for (var q = 0; q < NEUTRAL.length; q++) if (isA(a, NEUTRAL[q])) return false; return true; });
          if (!m) Sq = project(Sq, null);
          if (Sq.length >= (tool === '' ? 2 : 1) && Sq.join('+') !== S.join('+')) {
            var rq = resolve(tool, Sq, true), rf = rq.ok && !items[rq.id] ? info(rq.id) : null;
            if (rq.ok && (items[rq.id] || (rf && rf.tpl && !rf.generic))) { if (trace) trace.push('recipe found ignoring cuts/salt: ' + Sq.join(' + ') + ' -> ' + rq.id); return rq; }
          }
        }
        var id = tool + '(' + S.join('+') + ')';
        if (m) {
          if (procDepth(id) > LIM.max_depth) return { ok: false, why: 'too_complex' };
          return { ok: true, id: id };
        }
        if (tool !== '') return { ok: false, why: 'tool_reject' };
        if (parts.length > LIM.max_parts) return { ok: false, why: 'too_many' };
        return { ok: true, id: id };
      }
      return { ok: false, why: 'too_complex' };
    }

    // ---------------------------------------------------------------- item info
    function noun(id) {
      var f = info(id) || { it: id, en: id };
      return { id: id, s: f.it, p: f.pl, g: f.g, pg: f.pg, n: f.n, coll: f.coll, proper: f.proper, al: f.al, en: f.en, en_p: f.en_p };
    }
    function ctxFor(b) {
      return {
        get: function (ref) { if (ref === 'v') return b.v.map(noun); var x = b.slots[+ref - 1]; return x ? [noun(x)] : []; },
        subj: function (N) { var f = info(N.id); return (f && f.of ? f.of : [N.id]).map(noun); }
      };
    }
    function subjOf(t, b) {
      var path = (t.subj || (t.v && b.v.length ? 'v' : '1')).split('.');
      var ids = path[0] === 'v' ? b.v.slice() : (b.slots[+path[0] - 1] ? [b.slots[+path[0] - 1]] : []);
      if (!ids.length && b.v.length) ids = b.v.slice();
      for (var i = 1; i < path.length; i++) if (path[i] === 'of') {
        var nl = []; ids.forEach(function (x) { var f = info(x); (f && f.of ? f.of : [x]).forEach(function (y) { if (nl.indexOf(y) < 0) nl.push(y); }); });
        ids = nl;
      }
      return ids;
    }
    function pickIcon(spec, first, second, tool) {
      if (!spec) return null;
      if (spec === '$subj') return first ? first.icon : null;
      if (spec === '$subj2') return second ? second.icon : null;
      if (spec === '$tool') return tools[tool] ? tools[tool].icon : null;
      return spec;
    }
    function mixForm(parts) {
      var fs = parts.map(formOf), all = fs.every(function (f) { return f === fs[0]; });
      if (all) return fs[0];
      if (fs.indexOf('dough') >= 0) return 'dough';
      if (fs.indexOf('solid') >= 0) return 'solid';
      return 'paste';
    }

    function namedInfo(id, it) {
      return { id: id, named: true, kind: it.kind || 'dish', it: it.it, en: it.en || it.it, g: it.g || 'm', n: it.n || 's', pl: it.pl || null, en_p: it.en_p || null,
        coll: it.coll || 's', proper: !!it.proper, al: it.al || null, of: it.of ? [it.of] : [id], isa: it.isa || [], cat: it.cat || 'pantry',
        form: it.form || 'solid', origin: it.origin || null, also: it.also || [], icon: it.icon || null, badge: it.badge || null,
        pg: it.pg || null, d_it: it.d_it || (DESC[id] ? DESC[id][0] : ''), d_en: it.d_en || (DESC[id] ? DESC[id][1] : ''), wd: it.wd || null,
        start: !!it.start, thin: false, isaOwn: it.isa || [] };
    }

    function info(id) {
      var it = items[id]; if (it) { var c0 = infoCache.get(id); if (!c0) infoCache.set(id, c0 = namedInfo(id, it)); return c0; }
      var c = infoCache.get(id); if (c) return c;
      var p = parseProc(id); if (!p) return null;
      // guard against re-entrancy on malformed ids
      infoCache.set(id, c = { id: id, named: false, kind: 'proc', it: id, en: id, g: 'm', n: 's', coll: 's', of: [id], isa: [], cat: 'mix', form: 'solid', icon: null, badge: null });
      var S = p.atoms, st = structure(S), parts = st.parts;
      var m = bestPat(p.tool, parts);
      if (parts.join('+') !== S.join('+')) { var m2 = bestPat(p.tool, S); if (m2 && (!m || m2.score > m.score)) m = m2; }
      var built;
      if (m && m.p.kind === 'tpl') {
        var t = m.p.tpl, b = { slots: m.b.slots, v: orderForName(m.b.v) }, ctx = ctxFor(b);
        var rit = G.render('it', t.it, ctx), ren = G.render('en', t.en || t.it, ctx);
        var subj = subjOf(t, b), first = subj.length ? info(subj[0]) : null, second = subj.length > 1 ? info(subj[1]) : null;
        var own = t.isa || [], isaAll = own;
        if ((t.inherit || t.thin) && subj.length) isaAll = own.concat(subj.filter(function (x) { return own.indexOf(x) < 0 && x !== id; }));
        built = { id: id, named: false, kind: 'proc', it: rit.text, en: ren.text, g: t.g || rit.g, n: t.n || rit.n, pl: null, en_p: null, coll: 's', proper: false, al: null,
          of: subj.length ? subj : [id], isa: isaAll, isaOwn: own, thin: !!t.thin, cat: t.cat || (tools[p.tool] ? tools[p.tool].cat : 'mix'),
          form: t.form === '=' ? (first ? first.form : 'solid') : (t.form || 'solid'), origin: t.origin || null, also: [],
          icon: pickIcon(t.icon, first, second, p.tool) || (first && first.icon) || null, badge: pickIcon(t.badge, first, second, p.tool),
          d_it: '', d_en: '', tpl: t.id, tool: p.tool, generic: !!t.fb };
      } else {
        // unnamed mix (or a legacy id no template covers any more)
        var ord = parts.slice().sort(function (a, b2) {
          var fa = info(a), fb = info(b2), da = (fa && fa.kind === 'dish') || D.asm[a] ? 0 : 1, db = (fb && fb.kind === 'dish') || D.asm[b2] ? 0 : 1;
          return da - db || rankOf(a) - rankOf(b2) || cmp(a, b2);
        });
        var head = ord[0], hf = info(head), dishy = ord.length > 1 && ((hf && hf.kind === 'dish') || !!D.asm[head]);
        var bb = dishy ? { slots: [head], v: ord.slice(1) } : { slots: [], v: ord }, cx = ctxFor(bb);
        var ri = G.render('it', dishy ? '{1} con {v}' : '{v}', cx), re = G.render('en', dishy ? '{1} with {v}' : '{v}', cx);
        var f2 = ord.length > 1 ? info(ord[1]) : null;
        built = { id: id, named: false, kind: p.tool ? 'proc' : 'mix', it: ri.text, en: re.text, g: ri.g, n: ri.n, pl: null, en_p: null, coll: 's', proper: false, al: null,
          of: ord, isa: [], cat: 'mix', form: mixForm(parts), origin: null, also: [], icon: hf ? hf.icon : null, badge: f2 ? f2.icon : null,
          d_it: '', d_en: '', tpl: null, tool: p.tool, generic: true };
      }
      infoCache.set(id, built); ancCache.delete(id);
      return built;
    }
    function name(id, lang) { var f = info(id); return f ? (lang === 'en' ? f.en : f.it) : id; }

    // ---------------------------------------------------------------- player actions
    function combine(a, b) {
      if (a === b) return { ok: false, why: 'same' };
      var ca = comp(a), cb = comp(b), S = uniqSorted(ca.concat(cb));
      if (S.length === ca.length || S.length === cb.length) return { ok: false, why: 'subset' };
      var r = resolve('', S);
      if (r.ok && (r.id === a || r.id === b)) return { ok: false, why: 'noop' };
      return r;
    }
    function useTool(tool, a) {
      if (!tools[tool]) return { ok: false, why: 'tool_reject' };
      var r = resolve(tool, comp(a));
      if (r.ok && r.id === a) return { ok: false, why: 'noop' };
      return r;
    }
    function stamp(cc, id) {
      var V = D.var, out = V[id + '|' + cc], via = id;
      if (!out) {
        var f = info(id); if (!f) return { ok: false, why: 'no_variant' };
        // a generated dish is also a kind of every generic named dish ("hub") whose class recipe fits part of it:
        // a chicken, carrot and onion soup is a chicken soup, so it takes the stamps of the chicken soup
        if (!f.named && f.tpl) {
          var pp = parseProc(id), hp = pp ? structure(pp.atoms).parts : [], hc = pp ? candidates(pp.tool, hp) : [], hub = null;
          for (var h = 0; h < hc.length; h++) {
            var q = hc[h]; if (q.kind !== 'rule' || q.flatDup || !V[q.out + '|' + cc]) continue;
            var qn = q.fx.length + q.cs.length; if (qn < 1 || qn > hp.length) continue;
            var qb = matchPat(q, hp, false); if (!qb) continue;
            var qs = qn * 1e9 + scorePat(q, qb);
            if (!hub || qs > hub.sc || (qs === hub.sc && q.out < hub.out)) hub = { out: q.out, sc: qs };
          }
          if (hub) { out = V[hub.out + '|' + cc]; via = hub.out; }
        }
        // a cut or a smoked version of a food is not "the food" for a passport stamp: only its own classes count
        var frontier = (f.named ? f.isa : (f.isaOwn || [])).slice(), seen = new Set([id]);
        while (frontier.length && !out) {
          frontier.sort(cmp); var next = [];
          for (var i = 0; i < frontier.length; i++) {
            var c = frontier[i]; if (seen.has(c)) continue; seen.add(c);
            if (V[c + '|' + cc]) { out = V[c + '|' + cc]; via = c; break; }
            var ci = items[c]; if (ci && ci.isa) for (var j = 0; j < ci.isa.length; j++) next.push(ci.isa[j]);
          }
          frontier = next;
        }
      }
      if (!out) return { ok: false, why: 'no_variant' };
      if (out === id) return { ok: false, why: 'noop' };
      return { ok: true, id: out, via: via };
    }
    // ---------------------------------------------------------------- progression (shared by the game and the simulator)
    /* state: { items:Set, tools:Set, stamps:Set }. discover() adds an item and returns the list of events it caused:
       {t:'item',id,how} {t:'tool',id,by} {t:'stamp',cc,by}. The first item of a category unlocks that category's tool
       (with its gift ingredients); the first dish of a country unlocks its stamp (with its basket of ingredients). */
    function newState() { return { items: new Set(), tools: new Set(), stamps: new Set() }; }
    function discover(st, id, ev, how) {
      ev = ev || [];
      if (st.items.has(id)) return ev;
      var f = info(id); if (!f || f.kind === 'class') return ev;
      st.items.add(id); ev.push({ t: 'item', id: id, how: how || 'made' });
      var c = cats[f.cat];
      if (c && c.tool && tools[c.tool] && !st.tools.has(c.tool)) {
        st.tools.add(c.tool); ev.push({ t: 'tool', id: c.tool, by: id });
        (tools[c.tool].gifts || []).forEach(function (g) { discover(st, g, ev, 'gift:' + c.tool); });
      }
      var cc = f.origin;
      if (cc && f.kind !== 'base' && countries[cc] && !st.stamps.has(cc)) {
        st.stamps.add(cc); ev.push({ t: 'stamp', cc: cc, by: id });
        (countries[cc].basket || []).forEach(function (g) { discover(st, g, ev, 'basket:' + cc); });
      }
      return ev;
    }
    function begin(st) {
      var ev = [];
      D.core.tools.forEach(function (t) { if (t.start) st.tools.add(t.id); });
      (D.core.start || []).forEach(function (id) { discover(st, id, ev, 'start'); });
      return ev;
    }

    /* Re-resolve an id saved by an older data version. Returns the current id, or null if it no longer exists. */
    function canonical(id) {
      if (items[id]) return id;
      var p = parseProc(id); if (!p) return null;
      var atoms = [];
      for (var i = 0; i < p.atoms.length; i++) { var a = canonical(p.atoms[i]); if (!a) return null; atoms.push(a); }
      if (p.tool && !tools[p.tool]) return null;
      var r = resolve(p.tool, flatten(atoms));
      return r.ok ? r.id : null;
    }

    // ---------------------------------------------------------------- reverse indexes (recipe book, hints)
    var rev = null, bySet = null, minus1 = null;
    function buildRev() {
      rev = new Map(); bySet = new Map(); minus1 = new Map();
      Object.keys(D.exact).forEach(function (k) {
        var i = k.indexOf(':'), tool = k.slice(0, i), setKey = k.slice(i + 1), out = D.exact[k], atoms = splitTop(setKey);
        push(rev, out, { t: tool, in: atoms });
        push(bySet, setKey, { t: tool, out: out });
        if (atoms.length >= 2 && atoms.length <= 6) for (var j = 0; j < atoms.length; j++) {
          var sub = atoms.filter(function (_, x) { return x !== j; }).join('+');
          push(minus1, tool + ':' + sub, { out: out, missing: atoms[j] });
        }
      });
      (D.rules || []).forEach(function (r) { push(rev, r.out, { t: r.t || '', in: (r.fx || []).concat((r.cs || []).map(function (c) { return '@' + c.join('|'); })) }); });
      Object.keys(D.var).forEach(function (k) { var i = k.lastIndexOf('|'); push(rev, D.var[k], { base: k.slice(0, i), cc: k.slice(i + 1) }); });
    }
    function recipesFor(id) { if (!rev) buildRev(); return rev.get(id) || []; }
    /* Near misses for a failed or generic attempt: same ingredients with another tool, or one ingredient short. */
    function hints(tool, atoms) {
      if (!rev) buildRev();
      var S = uniqSorted(atoms), key = S.join('+'), P = project(S, null), pk = P.join('+');
      var other = (bySet.get(key) || []).filter(function (x) { return x.t !== tool; });
      var miss = (minus1.get(tool + ':' + key) || []).slice();
      if (pk !== key) {
        (bySet.get(pk) || []).forEach(function (x) { if (x.t !== tool) other.push(x); });
        (minus1.get(tool + ':' + pk) || []).forEach(function (x) { miss.push(x); });
      }
      return { otherTools: other, missing: miss };
    }

    return { D: D, tools: tools, cats: cats, countries: countries, info: info, name: name, combine: combine, useTool: useTool, stamp: stamp,
      comp: comp, flatten: flatten, isA: isA, ancestors: ancestors, depth: depth, canonical: canonical, resolve: resolve, structure: structure,
      recipesFor: recipesFor, hints: hints, project: project, isThin: isThin, bestPat: bestPat, collapses: collapses,
      newState: newState, discover: discover, begin: begin, formOf: formOf,
      parseProc: parseProc, procDepth: procDepth, splitTop: splitTop, uniqSorted: uniqSorted };
  }

  var api = { create: create, parseProc: parseProc, splitTop: splitTop, procDepth: procDepth };
  root.BPEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
