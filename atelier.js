/* ATELIER — comportements communs : mode Papier / Cabine, icônes, menus,
   palette d'actions (⌘K / Ctrl+K) et fondus de défilement.
   Chargé de façon synchrone dans <head> pour poser le mode avant le premier rendu.
   Icônes : Lucide 0.460.0 (licence ISC, © Lucide Contributors), intégrées localement. */
(function () {
  "use strict";
  var KEY = "atelier-mode";
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function stored() {
    try { var v = localStorage.getItem(KEY); if (v === "papier" || v === "cabine" || v === "systeme") return v; } catch (e) {}
    return root.getAttribute("data-default-mode") || "papier";
  }
  function resolve(pref) { return pref === "systeme" ? (media && media.matches ? "cabine" : "papier") : pref; }
  function apply(pref) {
    var mode = resolve(pref);
    root.setAttribute("data-mode", mode);
    root.setAttribute("data-mode-pref", pref);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "cabine" ? "#141412" : "#F6F5F1");
    syncSegs();
    try { window.dispatchEvent(new CustomEvent("atelier:mode", { detail: { mode: mode, pref: pref } })); } catch (e) {}
  }
  function setMode(pref) { try { localStorage.setItem(KEY, pref); } catch (e) {} apply(pref); }
  if (media && media.addEventListener) media.addEventListener("change", function () { if (stored() === "systeme") apply("systeme"); });
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(stored()); });
  apply(stored());

  // ---------- Langue de l'interface (français, anglais, espagnol, portugais) ----------
  // Les textes sont écrits en français dans le code ; un dictionnaire (attribut data-i18n de <html>)
  // donne leur traduction. Il n'est chargé que si une autre langue est choisie.
  var LKEY = "atelier-lang", LANGS = ["fr", "en", "es", "pt"], COL = { en: 0, es: 1, pt: 2 };
  function storedLang() {
    try { var v = localStorage.getItem(LKEY); if (LANGS.indexOf(v) >= 0) return v; } catch (e) {}
    var list = navigator.languages || [navigator.language || "fr"];
    for (var i = 0; i < list.length; i++) { var l = String(list[i]).slice(0, 2).toLowerCase(); if (LANGS.indexOf(l) >= 0) return l; }
    return "fr";
  }
  var lang = storedLang(), SRC = {}, dict = null, patterns = [], prefixes = [], dictState = 0, observer = null;
  root.setAttribute("lang", lang);
  // Le fichier dictionnaire appelle addStrings en se chargeant : il est donc prêt dès cet appel.
  function addStrings(obj) { for (var k in obj) SRC[k] = obj[k]; dict = null; dictState = 2; }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function build() {
    dict = new Map(); patterns = []; prefixes = [];
    if (lang === "fr") return;
    var c = COL[lang];
    Object.keys(SRC).forEach(function (k) {
      var v = SRC[k] && SRC[k][c];
      if (!v) return;
      if (/\{\w+\}/.test(k)) {
        var names = [], literal = 0;
        var re = "^" + k.split(/\{(\w+)\}/).map(function (part, i) {
          // {n0}, {n1}… n'acceptent qu'un nombre ; {0}, {1}… acceptent n'importe quel texte.
          if (i % 2) { names.push(part); return /^n\d/.test(part) ? "(\\d[\\d\\s.,\u202f\u00a0]*)" : "([\\s\\S]*?)"; }
          literal += part.length; return escRe(part);
        }).join("") + "$";
        patterns.push({ re: new RegExp(re), names: names, out: v, weight: literal });
      } else {
        dict.set(k, v);
        if (/\s?:$/.test(k)) prefixes.push([k, v]);
      }
    });
    patterns.sort(function (a, b) { return b.weight - a.weight; });
    prefixes.sort(function (a, b) { return b[0].length - a[0].length; });
  }
  function lookup(core, depth) {
    var hit = dict.get(core);
    if (hit != null) return hit;
    for (var i = 0; i < patterns.length; i++) {
      var p = patterns[i], m = p.re.exec(core);
      if (!m) continue;
      return p.out.replace(/\{(\w+)\}/g, function (_, k) {
        var v = m[p.names.indexOf(k) + 1];
        return v == null ? "" : depth < 1 ? tr(v, depth + 1) : v;
      });
    }
    for (var j = 0; j < prefixes.length; j++) {
      var pre = prefixes[j][0];
      if (core.length > pre.length && core.indexOf(pre) === 0) return prefixes[j][1] + " " + tr(core.slice(pre.length).trim(), depth + 1);
    }
    return null;
  }
  /** Traduit un texte français dans la langue de l'interface (le texte reste inchangé s'il est inconnu). */
  function tr(s, depth) {
    if (lang === "fr" || s == null) return s;
    s = String(s);
    if (!/[A-Za-zÀ-ÿ]/.test(s)) return s;
    if (!dict) build();
    if (s.indexOf("\n") >= 0 && !/^\s|\s$/.test(s)) return s.split("\n").map(function (x) { return tr(x, depth); }).join("\n");
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    var core = s.slice(lead.length, s.length - trail.length).replace(/\s+/g, " ");
    var out = lookup(core, depth || 0);
    return out == null ? s : lead + out + trail;
  }
  function t(s, vars) {
    var out = tr(s);
    return vars ? String(out).replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ""; }) : out;
  }

  // Traduction de l'affichage : textes et infobulles, sans jamais toucher aux contenus saisis ou chargés.
  var ATTRS = ["title", "aria-label", "placeholder", "alt", "data-tip", "data-placeholder"];
  var SKIP = '[translate="no"],textarea,script,style,code,pre,[contenteditable=""],[contenteditable="true"],.ce-editor';
  // Les zones de saisie gardent leur contenu, mais leurs infobulles et textes d'exemple sont traduits
  // (sur la zone elle-même seulement, jamais sur ce que l'utilisateur y a collé).
  var SKIP_ATTR = '[translate="no"],script,style,code,pre', EDIT = '[contenteditable=""],[contenteditable="true"],.ce-editor';
  function skipped(el) { return !el || (el.closest && el.closest(SKIP)); }
  function skippedAttr(el) { return !el || (el.closest && (el.closest(SKIP_ATTR) || (el.parentElement && el.parentElement.closest(EDIT)))); }
  function doText(n) {
    var v = n.nodeValue;
    if (n.__atOut !== v) n.__atFr = v; // nouveau texte écrit par l'application (en français)
    var out = lang === "fr" ? n.__atFr : tr(n.__atFr);
    n.__atOut = out;
    if (out !== v) n.nodeValue = out;
  }
  function doAttrs(el) {
    var store = el.__atAttr || (el.__atAttr = {});
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], v = el.getAttribute(a);
      if (v == null) continue;
      var rec = store[a];
      if (!rec || rec.out !== v) rec = store[a] = { fr: v, out: v };
      var out = lang === "fr" ? rec.fr : tr(rec.fr);
      if (out !== v) { rec.out = out; el.setAttribute(a, out); }
    }
  }
  function walk(node) {
    if (node.nodeType === 3) { if (!skipped(node.parentElement)) doText(node); return; }
    if (node.nodeType !== 1) return;
    if (!skippedAttr(node)) doAttrs(node);
    if (skipped(node) && node.tagName !== "TEXTAREA") return;
    var tw = document.createTreeWalker(node, 5, null), n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 1) { if (!skippedAttr(n)) doAttrs(n); }
      else if (n.parentElement && !skipped(n.parentElement)) doText(n);
    }
  }
  var busy = false;
  function onMutations(list) {
    if (busy) return;
    busy = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === "characterData") { if (!skipped(m.target.parentElement)) doText(m.target); }
        else if (m.type === "attributes") { if (!skippedAttr(m.target)) doAttrs(m.target); }
        else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
      }
    } finally { observer && observer.takeRecords(); busy = false; }
  }
  function translateAll() {
    if (!document.body) return;
    if (!document.__atTitle) document.__atTitle = document.title;
    document.title = lang === "fr" ? document.__atTitle : tr(document.__atTitle);
    busy = true;
    try { walk(document.body); } finally { observer && observer.takeRecords(); busy = false; }
    if (!observer && lang !== "fr" && window.MutationObserver) {
      observer = new MutationObserver(onMutations);
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
    syncLang();
  }
  function loadDict(done) {
    var src = root.getAttribute("data-i18n");
    if (dictState === 2 || !src) { done(); return; }
    var s = document.createElement("script");
    s.src = src; s.onload = s.onerror = function () { dictState = 2; dict = null; done(); };
    dictState = 1;
    document.head.appendChild(s);
  }
  // Fenêtres du navigateur (alert, confirm, prompt) traduites elles aussi.
  ["alert", "confirm", "prompt"].forEach(function (k) {
    var orig = window[k];
    if (typeof orig !== "function") return;
    window[k] = function (msg) { var args = Array.prototype.slice.call(arguments); args[0] = tr(msg); return orig.apply(window, args); };
  });
  function setLang(l) {
    if (LANGS.indexOf(l) < 0) return;
    try { localStorage.setItem(LKEY, l); } catch (e) {}
    lang = l; dict = null;
    root.setAttribute("lang", l);
    loadDict(function () {
      translateAll();
      try { window.dispatchEvent(new CustomEvent("atelier:lang", { detail: { lang: l } })); } catch (e) {}
    });
  }
  function syncLang() {
    document.querySelectorAll("[data-lang-seg]").forEach(function (seg) {
      var btns = seg.querySelectorAll("button[data-set-lang]"), idx = 0;
      btns.forEach(function (b, i) { var on = b.getAttribute("data-set-lang") === lang; b.setAttribute("aria-pressed", String(on)); if (on) idx = i; });
      seg.style.setProperty("--n", btns.length);
      seg.style.setProperty("--i", idx);
    });
  }
  // Dictionnaire demandé dès le chargement de la page si la langue n'est pas le français.
  if (lang !== "fr" && root.getAttribute("data-i18n")) { dictState = 1; document.write('<script src="' + root.getAttribute("data-i18n") + '"><\/script>'); } // sans onload : la CSP de la page interdit les gestionnaires en ligne

  var SPRITE = '<symbol id="i-file-pen-line" viewBox="0 0 24 24"><path d="m18 5-2.414-2.414A2 2 0 0 0 14.172 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2"/><path d="M21.378 12.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/><path d="M8 18h1"/></symbol>'
    + '<symbol id="i-chevron-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>'
    + '<symbol id="i-chevron-up" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></symbol>'
    + '<symbol id="i-highlighter" viewBox="0 0 24 24"><path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></symbol>'
    + '<symbol id="i-sticky-note" viewBox="0 0 24 24"><path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/></symbol>'
    + '<symbol id="i-stamp" viewBox="0 0 24 24"><path d="M5 22h14"/><path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z"/><path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13"/></symbol>'
    + '<symbol id="i-file-plus" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/></symbol>'
    + '<symbol id="i-file" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></symbol>'
    + '<symbol id="i-book-open" viewBox="0 0 24 24"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></symbol>'
    + '<symbol id="i-folder-open" viewBox="0 0 24 24"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></symbol>'
    + '<symbol id="i-undo-2" viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/></symbol>'
    + '<symbol id="i-redo-2" viewBox="0 0 24 24"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"/></symbol>'
    + '<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></symbol>'
    + '<symbol id="i-ellipsis" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></symbol>'
    + '<symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></symbol>'
    + '<symbol id="i-file-text" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></symbol>'
    + '<symbol id="i-save" viewBox="0 0 24 24"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></symbol>'
    + '<symbol id="i-mouse-pointer-2" viewBox="0 0 24 24"><path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/></symbol>'
    + '<symbol id="i-type" viewBox="0 0 24 24"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></symbol>'
    + '<symbol id="i-notebook-pen" viewBox="0 0 24 24"><path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/></symbol>'
    + '<symbol id="i-image-plus" viewBox="0 0 24 24"><path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/></symbol>'
    + '<symbol id="i-scan-text" viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/></symbol>'
    + '<symbol id="i-circle-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></symbol>'
    + '<symbol id="i-chevron-left" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>'
    + '<symbol id="i-chevron-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>'
    + '<symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>'
    + '<symbol id="i-plus" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></symbol>'
    + '<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></symbol>'
    + '<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></symbol>'
    + '<symbol id="i-monitor" viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></symbol>'
    + '<symbol id="i-mic-vocal" viewBox="0 0 24 24"><path d="m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12"/><path d="M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5"/><circle cx="16" cy="7" r="5"/></symbol>'
    + '<symbol id="i-external-link" viewBox="0 0 24 24"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></symbol>'
    + '<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></symbol>'
    + '<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>'
    + '<symbol id="i-book-open-text" viewBox="0 0 24 24"><path d="M12 7v14"/><path d="M16 12h2"/><path d="M16 8h2"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/><path d="M6 12h2"/><path d="M6 8h2"/></symbol>'
    + '<symbol id="i-keyboard" viewBox="0 0 24 24"><path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/></symbol>'
    + '<symbol id="i-play" viewBox="0 0 24 24"><polygon points="6 3 20 12 6 21 6 3"/></symbol>'
    + '<symbol id="i-pause" viewBox="0 0 24 24"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></symbol>'
    + '<symbol id="i-square" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="3" rx="2"/></symbol>'
    + '<symbol id="i-rotate-ccw" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></symbol>'
    + '<symbol id="i-skip-back" viewBox="0 0 24 24"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/></symbol>'
    + '<symbol id="i-skip-forward" viewBox="0 0 24 24"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/></symbol>'
    + '<symbol id="i-settings-2" viewBox="0 0 24 24"><path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></symbol>'
    + '<symbol id="i-upload" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></symbol>'
    + '<symbol id="i-trash-2" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></symbol>'
    + '<symbol id="i-volume-2" viewBox="0 0 24 24"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/></symbol>'
    + '<symbol id="i-list" viewBox="0 0 24 24"><path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/></symbol>'
    + '<symbol id="i-sparkles" viewBox="0 0 24 24"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></symbol>'
    + '<symbol id="i-layers" viewBox="0 0 24 24"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></symbol>'
    + '<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></symbol>'
    + '<symbol id="i-maximize" viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></symbol>'
    + '<symbol id="i-clipboard-paste" viewBox="0 0 24 24"><path d="M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10"/><path d="m17 10 4 4-4 4"/></symbol>'
    + '<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></symbol>'
    + '<symbol id="i-scroll-text" viewBox="0 0 24 24"><path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/></symbol>'
    + '<symbol id="i-timer" viewBox="0 0 24 24"><line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/></symbol>'
    + '<symbol id="i-gauge" viewBox="0 0 24 24"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></symbol>'
    + '<symbol id="i-list-checks" viewBox="0 0 24 24"><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/></symbol>'
    + '<symbol id="i-library" viewBox="0 0 24 24"><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></symbol>'
    + '<symbol id="i-history" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></symbol>'
    + '<symbol id="i-wand-sparkles" viewBox="0 0 24 24"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/></symbol>'
    + '<symbol id="i-arrow-left" viewBox="0 0 24 24"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></symbol>'
    + '<symbol id="i-arrow-right" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></symbol>'
    + '<symbol id="i-refresh-cw" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></symbol>'
    + '<symbol id="i-file-audio" viewBox="0 0 24 24"><path d="M17.5 22h.5a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M2 19a2 2 0 1 1 4 0v1a2 2 0 1 1-4 0v-4a6 6 0 0 1 12 0v4a2 2 0 1 1-4 0v-1a2 2 0 1 1 4 0"/></symbol>'
    + '<symbol id="i-headphones" viewBox="0 0 24 24"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></symbol>'
    + '<symbol id="i-mic" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></symbol>'
    + '<symbol id="i-copy" viewBox="0 0 24 24"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></symbol>'
    + '<symbol id="i-file-down" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></symbol>'
    + '<symbol id="i-printer" viewBox="0 0 24 24"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></symbol>'
    + '<symbol id="i-home" viewBox="0 0 24 24"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></symbol>'
    + '<symbol id="i-panel-right" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></symbol>'
    + '<symbol id="i-circle-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></symbol>'
    + '<symbol id="i-align-left" viewBox="0 0 24 24"><path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/></symbol>'
    + '<symbol id="i-align-center" viewBox="0 0 24 24"><path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/></symbol>'
    + '<symbol id="i-align-right" viewBox="0 0 24 24"><path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/></symbol>'
    + '<symbol id="i-align-justify" viewBox="0 0 24 24"><path d="M3 12h18"/><path d="M3 18h18"/><path d="M3 6h18"/></symbol>'
    + '<symbol id="i-list-ordered" viewBox="0 0 24 24"><path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></symbol>'
    + '<symbol id="i-calendar" viewBox="0 0 24 24"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></symbol>'
    + '<symbol id="i-case-upper" viewBox="0 0 24 24"><path d="m3 15 4-8 4 8"/><path d="M4 13h6"/><path d="M15 11h4.5a2 2 0 0 1 0 4H15V7h4a2 2 0 0 1 0 4"/></symbol>'
    + '<symbol id="i-case-lower" viewBox="0 0 24 24"><circle cx="7" cy="12" r="3"/><path d="M10 9v6"/><circle cx="17" cy="12" r="3"/><path d="M14 7v8"/></symbol>'
    + '<symbol id="i-lock" viewBox="0 0 24 24"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></symbol>'
    + '<symbol id="i-pen-line" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></symbol>'
    + '<symbol id="i-triangle-alert" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></symbol>';

  function icon(name, cls) {
    return '<svg class="ic' + (cls ? " " + cls : "") + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  }
  function hydrateIcons(scope) {
    (scope || document).querySelectorAll("i[data-i]").forEach(function (el) {
      var cls = (el.getAttribute("class") || "").replace(/\bic\b/, "").trim();
      var tmp = document.createElement("span");
      tmp.innerHTML = icon(el.getAttribute("data-i"), cls);
      var svg = tmp.firstChild;
      if (el.getAttribute("style")) svg.setAttribute("style", el.getAttribute("style"));
      el.replaceWith(svg);
    });
  }

  // ---------- Sélecteurs de mode ----------
  function syncSegs() {
    var pref = root.getAttribute("data-mode-pref");
    document.querySelectorAll("[data-mode-seg]").forEach(function (seg) {
      var btns = seg.querySelectorAll("button[data-set-mode]");
      var idx = 0;
      btns.forEach(function (b, i) { var on = b.getAttribute("data-set-mode") === pref; b.setAttribute("aria-pressed", String(on)); if (on) idx = i; });
      seg.style.setProperty("--n", btns.length);
      seg.style.setProperty("--i", idx);
    });
  }

  // ---------- Menus ----------
  var openMenu = null;
  function closeMenu(focusBack) {
    if (!openMenu) return;
    var m = openMenu; openMenu = null;
    m.menu.classList.remove("open");
    m.btn.setAttribute("aria-expanded", "false");
    if (focusBack) m.btn.focus();
  }
  function items(menu) { return Array.prototype.filter.call(menu.querySelectorAll(".mi,.seg button"), function (b) { return !b.disabled && b.offsetParent !== null; }); }
  function toggleMenu(btn) {
    var menu = document.getElementById(btn.getAttribute("data-menu"));
    if (!menu) return;
    if (openMenu && openMenu.menu === menu) { closeMenu(false); return; }
    closeMenu(false);
    menu.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    openMenu = { menu: menu, btn: btn };
  }

  // ---------- Palette d'actions ----------
  var pal = null, palActions = null, palBack = null, palSel = 0, palList = [];
  var norm = function (s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function highlight(label, q) {
    if (!q) return esc(label);
    var i = norm(label).indexOf(q);
    if (i < 0) return esc(label);
    return esc(label.slice(0, i)) + "<mark>" + esc(label.slice(i, i + q.length)) + "</mark>" + esc(label.slice(i + q.length));
  }
  function buildPal() {
    pal = document.createElement("div");
    pal.className = "pal"; pal.setAttribute("role", "dialog"); pal.setAttribute("aria-modal", "true"); pal.setAttribute("aria-label", "Rechercher une action");
    pal.innerHTML = '<div class="box"><div class="q">' + icon("search") + '<input id="atPalQ" placeholder="Que voulez-vous faire ?" autocomplete="off" spellcheck="false" role="combobox" aria-controls="atPalL" aria-expanded="true" aria-autocomplete="list"><kbd class="kbd-hint">Échap</kbd></div><ul id="atPalL" role="listbox"></ul><div class="ft"><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>↵</kbd> exécuter</span><span id="atPalN"></span></div></div>';
    document.body.appendChild(pal);
    var q = pal.querySelector("input");
    q.addEventListener("input", renderPal);
    q.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!palList.length) return; palSel = (palSel + (e.key === "ArrowDown" ? 1 : palList.length - 1)) % palList.length; markSel(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); runSel(palSel); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePal(); }
    });
    pal.addEventListener("mousedown", function (e) { if (e.target === pal) { e.preventDefault(); closePal(); } });
    pal.querySelector("ul").addEventListener("click", function (e) { var li = e.target.closest("li[data-n]"); if (li) runSel(+li.getAttribute("data-n")); });
    pal.querySelector("ul").addEventListener("mousemove", function (e) { var li = e.target.closest("li[data-n]"); if (li && +li.getAttribute("data-n") !== palSel) { palSel = +li.getAttribute("data-n"); markSel(); } });
  }
  function renderPal() {
    var q = norm(pal.querySelector("input").value.trim());
    var all = (typeof palActions === "function" ? palActions() : palActions || []).filter(function (a) { return a && a.label; });
    // Libellés dans la langue de l'interface ; la recherche accepte aussi les mots français.
    all = all.map(function (a) { var o = Object.create(a); o.label = tr(a.label); o.group = a.group && tr(a.group); o.keywords = (a.keywords || "") + " " + a.label + (lang === "fr" ? "" : " " + tr(a.keywords || "")); return o; });
    palList = all.filter(function (a) { return !q || norm(a.label + " " + (a.group || "") + " " + (a.keywords || "")).indexOf(q) >= 0; });
    palList.sort(function (a, b) { return (q && norm(a.label).indexOf(q) === 0 ? 0 : 1) - (q && norm(b.label).indexOf(q) === 0 ? 0 : 1); });
    palSel = 0;
    var ul = pal.querySelector("ul");
    ul.innerHTML = palList.length ? palList.map(function (a, i) {
      return '<li role="option" id="atPal' + i + '" data-n="' + i + '"' + (a.disabled ? ' aria-disabled="true"' : "") + ">" + icon(a.icon || "arrow-right") + "<span>" + highlight(a.label, q) + "</span>" + (a.group ? '<span class="g">' + esc(a.group) + "</span>" : "") + "</li>";
    }).join("") : '<li class="none" role="option" aria-disabled="true">Aucune action ne correspond.</li>';
    pal.querySelector("#atPalN").textContent = palList.length + " action" + (palList.length > 1 ? "s" : "");
    markSel();
  }
  function markSel() {
    pal.querySelectorAll("li[data-n]").forEach(function (li) { var on = +li.getAttribute("data-n") === palSel; li.setAttribute("aria-selected", String(on)); if (on) li.scrollIntoView({ block: "nearest" }); });
    pal.querySelector("input").setAttribute("aria-activedescendant", palList.length ? "atPal" + palSel : "");
  }
  function runSel(i) {
    var a = palList[i];
    if (!a || a.disabled) return;
    closePal(true);
    setTimeout(function () { a.run(); }, 0);
  }
  function openPal() {
    if (!palActions) return;
    if (!pal) buildPal();
    if (pal.classList.contains("open")) return;
    closeMenu(false);
    palBack = document.activeElement;
    var q = pal.querySelector("input");
    q.value = "";
    renderPal();
    pal.classList.add("open");
    q.focus();
  }
  function closePal(noFocus) {
    if (!pal || !pal.classList.contains("open")) return;
    pal.classList.remove("open");
    if (!noFocus && palBack && palBack.focus) palBack.focus();
  }

  // ---------- Fondus de défilement ----------
  function fade(el) {
    if (!el || el.__atFade) return;
    el.__atFade = true;
    el.classList.add("hf");
    var f = function () {
      var m = el.scrollWidth - el.clientWidth;
      el.classList.toggle("fl", el.scrollLeft > 4);
      el.classList.toggle("fr", m - el.scrollLeft > 4);
    };
    el.addEventListener("scroll", f, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(f).observe(el);
    if (window.MutationObserver) new MutationObserver(f).observe(el, { childList: true, subtree: true });
    f();
  }

  function init() {
    var holder = document.createElement("div");
    holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">' + SPRITE + "</svg>";
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
    hydrateIcons();
    syncSegs();
    if (lang !== "fr") translateAll(); else syncLang();
    document.querySelectorAll("[data-fade]").forEach(fade);

    document.addEventListener("click", function (e) {
      var t = e.target;
      var trigger = t.closest && t.closest("[data-menu]");
      if (trigger) { e.preventDefault(); toggleMenu(trigger); return; }
      var setter = t.closest && t.closest("[data-set-mode]");
      if (setter) { setMode(setter.getAttribute("data-set-mode")); return; }
      var langBtn = t.closest && t.closest("[data-set-lang]");
      if (langBtn) { setLang(langBtn.getAttribute("data-set-lang")); return; }
      var palBtn = t.closest && t.closest("[data-pal]");
      if (palBtn) { e.preventDefault(); openPal(); return; }
      if (openMenu) {
        if (t.closest && t.closest(".mi") && openMenu.menu.contains(t)) closeMenu(false);
        else if (!openMenu.menu.contains(t)) closeMenu(false);
      }
    });
    document.addEventListener("keydown", function (e) {
      var k = e.key && e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && k === "k" && palActions) {
        e.preventDefault();
        if (pal && pal.classList.contains("open")) closePal(); else openPal();
        return;
      }
      if (!openMenu) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        var list = items(openMenu.menu);
        if (!list.length) return;
        e.preventDefault();
        var i = list.indexOf(document.activeElement);
        list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1 + (i < 0 ? 1 : 0))) % list.length].focus();
      } else if (e.key === "Tab") closeMenu(false);
    });
  }

  window.Atelier = {
    setMode: setMode,
    mode: function () { return root.getAttribute("data-mode"); },
    icon: icon,
    hydrateIcons: hydrateIcons,
    fade: fade,
    palette: function (actions) { palActions = actions; },
    t: t,
    tr: function (s) { return tr(s); },
    lang: function () { return lang; },
    setLang: setLang,
    addStrings: addStrings,
    translate: function (el) { if (lang !== "fr") { busy = true; try { walk(el || document.body); } finally { observer && observer.takeRecords(); busy = false; } } },
    __dictReady: function () { dictState = 2; dict = null; },
    openPalette: openPal,
    closeMenus: function () { closeMenu(false); },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
