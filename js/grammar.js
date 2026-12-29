/* Brodo Primordiale: name grammar (Italian + English) for generated items.
   Pure functions, no DOM. Browser: window.BPGrammar. Node: require() returns the same object.

   Pattern mini-language (used by templates):
     {1} {2} ...   the item bound to the 1st, 2nd ... class slot
     {v}           the list of items bound to the variable slot
     .of           project to the main ingredient(s) of the item ("Bocconcini di manzo" -> manzo)
     Italian only: .di  -> "di carote e patate" (collective form)   .dis -> singular   .dip -> plural
                   .al  -> "al limone", "alle vongole"              .als -> singular   .alp -> plural
                   .pl  -> plural form, no preposition      .c -> collective form, no preposition
                   {o}  -> agreement ending o/a/i/e with the last list rendered before it
                   {a:secco|secca|secchi|secche} -> explicit agreement forms (ms|fs|mp|fp)
     English only: .c   -> collective form (plural for countable things: "Fried potatoes")
                   .pl  -> plural
*/
(function (root) {
  'use strict';

  var VOWEL = /^[aeiouàáèéìíòóùúâêîôûäëïöüh]/i;
  var TRUE_VOWEL = /^[aeiouàáèéìíòóùúâêîôûäëïöü]/i;
  var LO = /^(z|x|y|gn|ps|pn|sh|s[bcdfgklmnpqrtvwz]|i[aeou])/i;
  var A_ART = { 'il': 'al', 'lo': 'allo', "l'": "all'", 'la': 'alla', 'i': 'ai', 'gli': 'agli', 'le': 'alle' };

  function lcFirst(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function ucFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function artClass(word, g, n) {
    var v = VOWEL.test(word), lo = LO.test(word);
    if (g === 'f') return n === 'p' ? 'le' : (v ? "l'" : 'la');
    if (n === 'p') return (v || lo) ? 'gli' : 'i';
    return v ? "l'" : (lo ? 'lo' : 'il');
  }

  // which: 'base' | 'coll' | 'sg' | 'pl'
  function itForm(N, which) {
    var text = N.s, n = N.n || 's';
    var wantPl = which === 'pl' || (which === 'coll' && N.coll === 'p');
    var gg = N.g || 'm';
    if (wantPl && n === 's' && N.p) { text = N.p; n = 'p'; if (N.pg) gg = N.pg; }
    return { text: N.proper ? text : lcFirst(text), g: gg, n: n };
  }

  function enPlural(w) {
    var m = w.match(/^(.*?)(\S+)$/); if (!m) return w;
    var head = m[1], last = m[2];
    if (/(s|x|z|ch|sh)$/i.test(last)) last += 'es';
    else if (/[^aeiou]y$/i.test(last)) last = last.slice(0, -1) + 'ies';
    else last += 's';
    return head + last;
  }
  function enForm(N, which) {
    var text = N.en || N.s;
    var wantPl = which === 'pl' || (which === 'coll' && N.coll === 'p');
    if (wantPl && (N.n || 's') === 's') text = N.en_p || enPlural(text);
    return { text: N.proper ? text : lcFirst(text) };
  }

  function joinList(lang, arr) {
    if (arr.length <= 1) return arr.join('');
    var and = lang === 'it' ? ' e ' : ' and ';
    return arr.slice(0, -1).join(', ') + and + arr[arr.length - 1];
  }

  function agreeOf(forms) {
    if (!forms.length) return { g: 'm', n: 's' };
    if (forms.length === 1) return { g: forms[0].g, n: forms[0].n };
    var anyM = forms.some(function (f) { return f.g !== 'f'; });
    return { g: anyM ? 'm' : 'f', n: 'p' };
  }

  function uniqById(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) { var k = list[i].id; if (!seen[k]) { seen[k] = 1; out.push(list[i]); } }
    return out;
  }

  /* ctx: { get(ref) -> noun[], subj(noun) -> noun[] }
     noun: { id, s, p, g, n, coll, proper, al, en, en_p }
     returns { text, g, n } */
  function render(lang, pat, ctx) {
    var agree = null, first = null;
    var out = pat.replace(/\{([^}]+)\}/g, function (_, tok) {
      if (tok === 'o') { var a0 = agree || { g: 'm', n: 's' }; return a0.n === 'p' ? (a0.g === 'f' ? 'e' : 'i') : (a0.g === 'f' ? 'a' : 'o'); }
      if (tok.slice(0, 2) === 'a:') {
        var forms4 = tok.slice(2).split('|'), a1 = agree || { g: 'm', n: 's' };
        return forms4[(a1.n === 'p' ? 2 : 0) + (a1.g === 'f' ? 1 : 0)] || forms4[0];
      }
      var bits = tok.split('.'), list = ctx.get(bits[0]) || [], mode = '';
      for (var i = 1; i < bits.length; i++) {
        if (bits[i] === 'of') {
          var nl = []; for (var j = 0; j < list.length; j++) nl = nl.concat(ctx.subj(list[j]));
          list = uniqById(nl);
        } else mode = bits[i];
      }
      if (!list.length) return '';
      if (lang !== 'it') {
        var ew = (mode === 'pl') ? 'pl' : (mode === 'c' ? 'coll' : 'base');
        var texts = list.map(function (N) { return enForm(N, ew).text; });
        if (!first) first = { g: 'm', n: 's' };
        return joinList('en', texts);
      }
      var which = 'base';
      if (mode === 'di' || mode === 'al' || mode === 'c') which = 'coll';
      else if (mode === 'dip' || mode === 'alp' || mode === 'pl') which = 'pl';
      else if (mode === 'dis' || mode === 'als') which = 'sg';
      var forms = list.map(function (N) { return itForm(N, which); });
      agree = agreeOf(forms); if (!first) first = agree;
      var joined = joinList('it', forms.map(function (f) { return f.text; }));
      if (mode === 'di' || mode === 'dis' || mode === 'dip') {
        return (TRUE_VOWEL.test(forms[0].text) && forms[0].n === 's') ? "d'" + joined : 'di ' + joined;
      }
      if (mode === 'al' || mode === 'als' || mode === 'alp') {
        if (list[0].al && mode === 'al') {
          var rest = forms.slice(1).map(function (f) { return f.text; });
          return rest.length ? list[0].al + ' e ' + joinList('it', rest) : list[0].al;
        }
        var art = A_ART[artClass(forms[0].text, forms[0].g, forms[0].n)];
        return art + (art.charAt(art.length - 1) === "'" ? '' : ' ') + joined;
      }
      return joined;
    });
    out = out.replace(/\s+/g, ' ').trim();
    return { text: ucFirst(out), g: (first || { g: 'm' }).g, n: (first || { n: 's' }).n };
  }

  var api = { render: render, artClass: artClass, itForm: itForm, enForm: enForm, joinList: joinList, lcFirst: lcFirst, ucFirst: ucFirst };
  root.BPGrammar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
