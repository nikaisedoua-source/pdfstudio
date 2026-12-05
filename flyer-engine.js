// PDF Studio — moteur des flyers A4 à trois volets (pli roulé, recto verso).
//
// 1. parseFlyer() lit le texte collé : titre, intertitres, paragraphes,
//    citations, séparateurs, et ce qui va au dos (contacts, avis, liens).
// 2. layoutFlyer() répartit le tout sur les six volets dans l'ordre de lecture
//    (couverture → rabat → trois volets intérieurs ; dos à part), en cherchant
//    la plus grande taille de texte qui tient, sans titre orphelin ni ligne
//    isolée.
// 3. renderFlyerPdf() dessine le résultat en PDF vectoriel avec MuPDF
//    (polices réelles, réduites aux caractères utilisés).
// Le même code tourne dans le navigateur et dans Node (tests).

export const PAGE = { w: 841.89, h: 595.28 };
/** Le rabat qui rentre à l'intérieur est 3 mm plus étroit pour se plier sans gondoler. */
export const TUCK = 8.5;

export const FONT_FILES = {
  serif: "fonts/LiberationSerif-Regular.ttf",
  serifBold: "fonts/LiberationSerif-Bold.ttf",
  serifItalic: "fonts/LiberationSerif-Italic.ttf",
  garamond: "fonts/EBGaramond-Regular.ttf",
  garamondItalic: "fonts/EBGaramond-Italic.ttf",
  sans: "fonts/Carlito-Regular.ttf",
  sansBold: "fonts/Carlito-Bold.ttf",
  sansItalic: "fonts/Carlito-Italic.ttf",
  heavy: "fonts/ArchivoBlack-Regular.ttf",
  grotesk: "fonts/LiberationSans-Bold.ttf",
};

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
// fonts : body, bold, italic, heading, title, drop (clés de FONT_FILES).
// Couleurs : paper (fond), ink (texte), heading, accent, cover (fond de la
// couverture), coverInk (texte de la couverture).

export const STYLES = {
  royale: {
    label: "Édition royale",
    hint: "Bleu nuit, or et bordeaux. Lettrines, filets dorés, cadre.",
    fonts: { body: "garamond", bold: "serifBold", italic: "garamondItalic", heading: "serifBold", title: "serifBold", drop: "serifBold" },
    palettes: [
      { name: "Bordeaux et or", paper: "#f8f3e6", ink: "#24262c", heading: "#1f2a44", accent: "#b8892f", cover: "#7a1f2b", coverInk: "#fffaf0" },
      { name: "Nuit et or", paper: "#f6f2e9", ink: "#24262c", heading: "#7a1f2b", accent: "#b8892f", cover: "#1f2a44", coverInk: "#fffaf0" },
      { name: "Émeraude", paper: "#f3f5ee", ink: "#1e2620", heading: "#14503b", accent: "#b08a3a", cover: "#14503b", coverInk: "#fffaf0" },
    ],
    justify: true, leading: 1.25, maxSize: 12, dropCap: true, headingUpper: true, headingScale: 1.22,
    headingDeco: "under", frame: "double", coverFill: true, titleUpper: true, titleMax: 26, titleAlign: "center", titleRules: true,
  },
  classique: {
    label: "Classique épuré",
    hint: "Fond blanc, texte serif, titres sans serif, un filet de couleur.",
    fonts: { body: "serif", bold: "serifBold", italic: "serifItalic", heading: "grotesk", title: "serifBold", drop: "serifBold" },
    palettes: [
      { name: "Bleu", paper: "#ffffff", ink: "#1d1d1f", heading: "#1d1d1f", accent: "#2b5d9b", cover: "#ffffff", coverInk: "#1b2a3a" },
      { name: "Vert", paper: "#ffffff", ink: "#1d1d1f", heading: "#1d1d1f", accent: "#2f7d4f", cover: "#ffffff", coverInk: "#1c2b22" },
      { name: "Grenat", paper: "#ffffff", ink: "#1d1d1f", heading: "#1d1d1f", accent: "#9b2b3a", cover: "#ffffff", coverInk: "#2b1a1d" },
    ],
    justify: true, leading: 1.25, maxSize: 12, dropCap: false, headingUpper: false, headingScale: 1.2,
    headingDeco: "none", frame: null, coverFill: false, titleUpper: false, titleMax: 26, titleAlign: "center", titleRules: "under",
  },
  magazine: {
    label: "Magazine éditorial",
    hint: "Grand titre à fort contraste, chapeau en italique, accent rouge.",
    fonts: { body: "serif", bold: "serifBold", italic: "serifItalic", heading: "heavy", title: "heavy", drop: "heavy" },
    palettes: [
      { name: "Rouge", paper: "#faf8f4", ink: "#141414", heading: "#141414", accent: "#d6342c", cover: "#141414", coverInk: "#faf8f4" },
      { name: "Bleu électrique", paper: "#f7f8fb", ink: "#121621", heading: "#121621", accent: "#2f5bea", cover: "#121621", coverInk: "#f7f8fb" },
      { name: "Moutarde", paper: "#fbf8f0", ink: "#1a1712", heading: "#1a1712", accent: "#d39b16", cover: "#1a1712", coverInk: "#fbf8f0" },
    ],
    justify: true, leading: 1.25, maxSize: 12, dropCap: true, headingUpper: true, headingScale: 1.08,
    headingDeco: "bar", frame: null, coverFill: true, titleUpper: true, titleMax: 34, titleAlign: "left", titleRules: "bar", introItalic: true,
  },
  suisse: {
    label: "Minimal suisse",
    hint: "Grille stricte, sans serif, grands numéros, une couleur vive.",
    fonts: { body: "sans", bold: "sansBold", italic: "sansItalic", heading: "sansBold", title: "heavy", drop: "heavy" },
    palettes: [
      { name: "Orange", paper: "#ffffff", ink: "#111111", heading: "#111111", accent: "#ff4d00", cover: "#ff4d00", coverInk: "#ffffff" },
      { name: "Bleu", paper: "#ffffff", ink: "#111111", heading: "#111111", accent: "#0050ff", cover: "#0050ff", coverInk: "#ffffff" },
      { name: "Vert", paper: "#ffffff", ink: "#111111", heading: "#111111", accent: "#00a35c", cover: "#00a35c", coverInk: "#ffffff" },
    ],
    justify: false, leading: 1.3, maxSize: 12.5, dropCap: false, headingUpper: false, headingScale: 1.3,
    headingDeco: "number", frame: null, coverFill: true, titleUpper: false, titleMax: 34, titleAlign: "left", titleRules: false, panelRule: true,
  },
  noir: {
    label: "Prestige noir et or",
    hint: "Fond noir, or chaud, beaucoup d’air : un carton de luxe.",
    fonts: { body: "garamond", bold: "serifBold", italic: "garamondItalic", heading: "serifBold", title: "garamond", drop: "garamond" },
    palettes: [
      { name: "Noir et or", paper: "#161616", ink: "#ece5d3", heading: "#d4af37", accent: "#d4af37", cover: "#0c0c0c", coverInk: "#d4af37" },
      { name: "Nuit et argent", paper: "#141821", ink: "#e6e9ef", heading: "#c9ced8", accent: "#aab3c2", cover: "#0d1017", coverInk: "#e6e9ef" },
      { name: "Chocolat et or", paper: "#1e1612", ink: "#efe4d2", heading: "#d4a94a", accent: "#d4a94a", cover: "#140e0b", coverInk: "#d4a94a" },
    ],
    justify: true, leading: 1.28, maxSize: 11.5, dropCap: true, headingUpper: true, headingScale: 1.12, headingTracking: 0.08,
    headingDeco: "center", frame: "single", coverFill: true, titleUpper: true, titleMax: 28, titleAlign: "center", titleRules: true, titleTracking: 0.12, dark: true,
  },
  wax: {
    label: "Héritage wax",
    hint: "Bandes géométriques inspirées des pagnes : terre cuite, ocre, indigo.",
    fonts: { body: "sans", bold: "sansBold", italic: "sansItalic", heading: "heavy", title: "heavy", drop: "heavy" },
    palettes: [
      { name: "Terre et indigo", paper: "#fbf3e6", ink: "#2a1d14", heading: "#b2481f", accent: "#e0a526", cover: "#23395b", coverInk: "#f6c453", band: "#b2481f" },
      { name: "Kente", paper: "#fdf7e7", ink: "#1f1a10", heading: "#1d6b3a", accent: "#e8b417", cover: "#1d6b3a", coverInk: "#fde27a", band: "#c0392b" },
      { name: "Bogolan", paper: "#f4ecdf", ink: "#2b2118", heading: "#5a3a22", accent: "#c08a4a", cover: "#2b2118", coverInk: "#f0dcc0", band: "#8a5a32" },
    ],
    justify: true, leading: 1.27, maxSize: 12.5, dropCap: true, headingUpper: true, headingScale: 1.05,
    headingDeco: "none", frame: null, coverFill: true, titleUpper: true, titleMax: 30, titleAlign: "center", titleRules: false, bands: true,
  },
};

export const STYLE_ORDER = ["royale", "classique", "magazine", "suisse", "noir", "wax"];

/** Polices utilisées par un style (pour ne charger que celles-là). */
export function fontsForStyle(key) {
  const s = STYLES[key] || STYLES.royale;
  return [...new Set(Object.values(s.fonts))];
}

// ---------------------------------------------------------------------------
// Lecture du texte
// ---------------------------------------------------------------------------

const BACK_MARK = /^\s*(?:={2,}|-{2,}|\[)?\s*(?:dos|verso|back|contraportada|contracapa)\s*(?:={2,}|-{2,}|\])?\s*$/i;
const RULE = /^\s*[_\-–—=*·•~]{3,}\s*$/;
const PHONE = /(?:\+|\b0)\d[\d\s().\-/]{6,}\d/;
const CONTACT = /(?:\+|\b0)\d[\d\s().\-/]{6,}\d|@[a-z0-9-]+\.[a-z]{2,}|\bwww\.|https?:\/\//i;
const NOTICE = /^\s*(?:N\.?\s?B\.?|avis|note|important|attention|dimanyisha|aviso|notice|nota)\b\s*[:!.\-–]/i;
const INFO = /\b(?:play\s?store|app\s?store|google\s?play|whatsapp|facebook|youtube|telegram|t[ée]l[ée]charge[zr]?|site\s?(?:web|internet))\b/i;

const letters = (s) => (s.match(/\p{L}/gu) || []).length;
const upperRatio = (s) => { const l = letters(s); return l ? (s.match(/\p{Lu}/gu) || []).length / l : 0; };
const isUpperLine = (s) => letters(s) >= 3 && upperRatio(s) >= 0.8;
const endsSentence = (s) => /[.!?…:;»"”)\]]\s*$/.test(s);

function headingLike(line, isolated) {
  const t = line.trim();
  if (t.length > 110 || letters(t) < 3 || /[,;]$/.test(t)) return false;
  if (/^#{1,3}\s/.test(t)) return true;
  if (isUpperLine(t)) return true;
  return isolated && t.length <= 90 && /[?:]$/.test(t) && !/\.\s/.test(t);
}

function cleanSpaces(s) {
  return s.replace(/[ \t ]+/g, " ")
    .replace(/<<\s*/g, "« ").replace(/\s*>>/g, " »")
    .trim();
}

/**
 * Découpe le texte collé en blocs : { type, text }.
 * type : heading | para | quote | rule | contact | notice | info.
 * Renvoie { title, blocks, back } ; `back` reçoit ce qui ira au dos.
 */
export function parseFlyer(text, { title: forcedTitle = "" } = {}) {
  const raw = String(text || "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\s+$/, ""));
  let explicitBack = -1;
  raw.forEach((l, i) => { if (explicitBack < 0 && BACK_MARK.test(l)) explicitBack = i; });
  const mainLines = explicitBack >= 0 ? raw.slice(0, explicitBack) : raw;
  const backLines = explicitBack >= 0 ? raw.slice(explicitBack + 1) : [];

  const toBlocks = (lines) => {
    // Groupes séparés par des lignes vides.
    const groups = [];
    let cur = [];
    for (const l of lines) {
      if (!l.trim()) { if (cur.length) groups.push(cur); cur = []; } else cur.push(l);
    }
    if (cur.length) groups.push(cur);
    const lengths = lines.filter((l) => l.trim()).map((l) => l.trim().length).sort((a, b) => a - b);
    const median = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 0;
    const blocks = [];
    for (const g of groups) {
      let para = null;
      const flush = () => { if (para) { blocks.push(para); para = null; } };
      g.forEach((line, k) => {
        const t = line.trim();
        if (RULE.test(t)) { flush(); blocks.push({ type: "rule", text: "" }); return; }
        const isolated = g.length === 1;
        if (headingLike(t, isolated) && !(para && !endsSentence(para.text) && !isUpperLine(para.text))) {
          const prev = blocks[blocks.length - 1];
          // Intertitre sur plusieurs lignes (capitales coupées) : on les réunit.
          if (!para && prev?.type === "heading" && k > 0 && isUpperLine(t) && !/[?:!]$/.test(prev.text)) prev.text += ` ${t}`;
          else { flush(); blocks.push({ type: "heading", text: t.replace(/^#{1,3}\s+/, "") }); }
          return;
        }
        if (/^>\s?/.test(t)) { flush(); blocks.push({ type: "quote", text: t.replace(/^>\s?/, "") }); return; }
        if (!para) { para = { type: "para", text: t }; return; }
        // Ligne coupée par le copier-coller : on la rattache au paragraphe,
        // sauf si la précédente, nettement plus courte, finissait une phrase.
        const prevLine = g[k - 1].trim();
        const shortPrev = median >= 40 && prevLine.length < median * 0.72;
        const soft = !endsSentence(prevLine) || /^[\p{Ll}(«"“\d]/u.test(t) || !shortPrev;
        const phonesIn = (x) => (x.match(new RegExp(PHONE.source, "g")) || []).length;
        const contactEdge = /^\p{Lu}/u.test(t) && ((phonesIn(para.text) >= 2 && !PHONE.test(t)) || (!phonesIn(para.text) && PHONE.test(t) && endsSentence(prevLine)));
        const fresh = NOTICE.test(t) || contactEdge || (!NOTICE.test(para.text) && median >= 40 && prevLine.length < median * 0.45 && /^\p{Lu}/u.test(t));
        const inNotice = NOTICE.test(para.text) && para.text.length < 300 && !NOTICE.test(t);
        if ((soft || inNotice) && !fresh && !(g.length <= 3 && endsSentence(prevLine) && median < 40)) {
          para.text = /[-‐]$/.test(para.text) && /^\p{Ll}/u.test(t) ? para.text.replace(/[-‐]$/, "") + t : `${para.text} ${t}`;
        } else { flush(); para = { type: "para", text: t }; }
      });
      flush();
    }
    for (const b of blocks) {
      b.text = cleanSpaces(b.text);
      if (b.type === "para" && /^«[^«»]+»\.?$/.test(b.text)) b.type = "quote";
    }
    return blocks.filter((b) => b.type === "rule" || b.text);
  };

  let blocks = toBlocks(mainLines);
  let back = explicitBack >= 0 ? toBlocks(backLines).map((b) => ({ ...b, type: classifyBack(b) || (b.type === "heading" ? "heading" : "info") })) : [];

  // Titre : saisi, sinon le premier intertitre s'il ouvre le texte, sinon une
  // première ligne courte.
  let title = cleanSpaces(forcedTitle);
  if (!title && blocks[0] && (blocks[0].type === "heading" || (blocks[0].type === "para" && blocks[0].text.length <= 90 && blocks.length > 1 && !endsSentence(blocks[0].text.replace(/[?!]$/, ".x"))))) {
    title = blocks.shift().text;
  } else if (forcedTitle && blocks[0]?.type === "heading" && cleanSpaces(blocks[0].text).toLowerCase() === title.toLowerCase()) {
    blocks.shift();
  }

  // Dos : contacts, avis et liens repérés automatiquement (sauf repère « DOS »).
  if (explicitBack < 0) {
    const keep = [];
    for (const b of blocks) {
      const kind = b.type === "para" ? classifyBack(b) : null;
      if (kind) back.push({ ...b, type: kind }); else keep.push(b);
    }
    // Un intertitre resté sans texte après le départ de ses paragraphes au dos l'accompagne.
    const last = keep[keep.length - 1];
    if (last?.type === "heading" && back.length) { keep.pop(); back.unshift({ ...last, type: "heading" }); }
    blocks = keep;
    // Séparateurs inutiles en fin de texte.
    while (blocks.length && blocks[blocks.length - 1].type === "rule") blocks.pop();
  }
  return { title, blocks, back };
}

function classifyBack(b) {
  const t = b.text;
  if (NOTICE.test(t)) return "notice";
  const phones = (t.match(new RegExp(PHONE.source, "g")) || []).length;
  if (CONTACT.test(t) && (phones >= 2 || t.length < 260)) return "contact";
  if (INFO.test(t) && t.length < 420) return "info";
  return null;
}

// ---------------------------------------------------------------------------
// Mesures
// ---------------------------------------------------------------------------

/** Mesureur de texte à partir des polices MuPDF : { key: mupdf.Font }. */
export function makeMetrics(fonts) {
  const cache = new Map();
  const glyph = (font, cp) => {
    let g = font.encodeCharacter(cp);
    if (!g && cp === 0xa0) g = font.encodeCharacter(32);
    return g;
  };
  return {
    fonts,
    /** Largeur pour une taille de 1 pt. */
    unit(key, str) {
      const k = `${key}\u0000${str}`;
      let w = cache.get(k);
      if (w === undefined) {
        const font = fonts[key];
        w = 0;
        for (const ch of str) w += font.advanceGlyph(glyph(font, ch.codePointAt(0)));
        cache.set(k, w);
      }
      return w;
    },
    width(key, str, size, tracking = 0) {
      return this.unit(key, str) * size + (tracking ? tracking * size * Math.max(0, [...str].length - 1) : 0);
    },
    missing(key, str) {
      const font = fonts[key], out = new Set();
      for (const ch of str) { const cp = ch.codePointAt(0); if (cp > 32 && !glyph(font, cp)) out.add(ch); }
      return [...out];
    },
  };
}

// ---------------------------------------------------------------------------
// Géométrie des volets
// ---------------------------------------------------------------------------
// Recto (extérieur) : [rabat | dos | couverture]. Verso (intérieur) : [1 | 2 | 3].
// Le rabat et le volet 3 (son revers) sont 3 mm plus étroits.

export function panels() {
  const W = (PAGE.w + TUCK) / 3, F = W - TUCK;
  return {
    flap: { page: 0, x: 0, w: F, role: "flap" },
    back: { page: 0, x: F, w: W, role: "back" },
    cover: { page: 0, x: F + W, w: W, role: "cover" },
    in1: { page: 1, x: 0, w: W, role: "in1" },
    in2: { page: 1, x: W, w: W, role: "in2" },
    in3: { page: 1, x: 2 * W, w: F, role: "in3" },
  };
}

function contentBox(p, style) {
  const edgeL = p.x < 1, edgeR = p.x + p.w > PAGE.w - 1;
  const side = 20, edge = 27;
  const top = style.bands ? 44 : style.frame ? 36 : style.panelRule ? 40 : 32;
  const bottom = style.bands ? 44 : style.frame ? 36 : 30;
  const x = p.x + (edgeL ? edge : side), r = p.x + p.w - (edgeR ? edge : side);
  return { ...p, cx: x, cw: r - x, top, bottom: PAGE.h - bottom };
}

// ---------------------------------------------------------------------------
// Mise en page
// ---------------------------------------------------------------------------

const hex = (h) => { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const toRgb = hex;

function tokens(text) {
  return text
    .replace(/\s+([?!:;»])/g, " $1")
    .replace(/([«])\s+/g, "$1 ")
    .split(/[ \t\n]+/).filter(Boolean);
}

function breakLine(words, i, width, wf, space) {
  let w = 0, j = i;
  while (j < words.length) {
    const add = (j > i ? space : 0) + wf(words[j]);
    if (j > i && w + add > width + 0.01) break;
    w += add; j++;
  }
  return { end: j, natural: w };
}

/**
 * Met en page le flyer.
 * opts : { styleKey, palette (objet couleurs), image: { w, h } | null, foldMarks }
 * Renvoie { ops: [[...page0], [...page1]], summary, overflow, warnings }.
 */
export function layoutFlyer(model, metrics, opts = {}) {
  const style = STYLES[opts.styleKey] || STYLES.royale;
  const pal = { ...style.palettes[0], ...(opts.palette || {}) };
  const P = panels();
  const box = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, contentBox(p, style)]));
  const hasBack = model.back.length > 0 || !!opts.image;

  // Corps du texte : plus grande taille qui tient sur les volets.
  const minSize = opts.minSize || 7.5;
  let best = null;
  for (let size = style.maxSize; size >= minSize - 1e-6; size = Math.round((size - 0.25) * 100) / 100) {
    const run = flow(model, metrics, style, pal, box, hasBack, size);
    if (!run.overflow) { best = run; break; }
    best = run;
  }
  const backRun = hasBack ? layoutBack(model, metrics, style, pal, box.back, opts.image) : null;

  const pages = [[], []];
  decorate(pages, style, pal, P, box, opts);
  for (const op of best.ops) pages[op.page].push(op);
  if (backRun) for (const op of backRun.ops) pages[0].push(op);

  const warnings = [];
  if (best.overflow) warnings.push(`Le texte est trop long : environ ${best.overflowLines} ligne(s) ne tiennent pas, même en ${String(minSize).replace(".", ",")} pt. Raccourcissez-le ou passez une partie au dos.`);
  if (backRun?.overflow) warnings.push("Le dos est trop chargé : certaines informations ne tiennent pas.");
  if (!model.title) warnings.push("Aucun titre trouvé : saisissez-en un pour la couverture.");
  if (style.dark) warnings.push("Fond sombre : il consomme beaucoup d’encre. Idéal chez un imprimeur ou sur une imprimante laser couleur.");
  const missing = new Set();
  const allText = [model.title, ...model.blocks.map((b) => b.text), ...model.back.map((b) => b.text)].join(" ");
  for (const key of new Set(Object.values(style.fonts))) metrics.missing(key, allText).forEach((c) => missing.add(c));
  if (missing.size) warnings.push(`Caractères absents de la police : ${[...missing].join(" ")}`);

  return {
    pages,
    overflow: best.overflow || !!backRun?.overflow,
    warnings,
    summary: {
      bodySize: best.size,
      backSize: backRun?.size || 0,
      paragraphs: model.blocks.filter((b) => b.type === "para" || b.type === "quote").length,
      headings: model.blocks.filter((b) => b.type === "heading").length,
      backItems: model.back.length,
      fill: best.fill,
    },
  };
}

/** Dessine le titre de couverture ; renvoie la hauteur occupée. */
function coverTitle(ops, model, metrics, style, pal, cbox, y0) {
  const title = style.titleUpper ? model.title.toLocaleUpperCase("fr") : model.title;
  if (!title) return y0;
  const key = style.fonts.title, tr = style.titleTracking || 0;
  const maxH = (cbox.bottom - cbox.top) * 0.46;
  let size = style.titleMax, lines;
  for (; size >= 13; size -= 1) {
    lines = wrapSimple(tokens(title), cbox.cw - (style.titleAlign === "center" ? 8 : 0), (w) => metrics.width(key, w, size, tr), metrics.width(key, " ", size, tr));
    if (lines.length <= 6 && lines.length * size * 1.12 <= maxH && lines.every((l) => metrics.width(key, l, size, tr) <= cbox.cw)) break;
  }
  const ink = style.coverFill ? pal.coverInk : pal.heading;
  let y = y0;
  if (style.titleRules === "bar") { ops.push(rect(0, cbox.cx, y, 46, 5, pal.accent)); y += 20; }
  if (style.titleRules === true) { y = ornamentRule(ops, cbox, y, pal.accent) + 14; }
  for (const l of lines) {
    const w = metrics.width(key, l, size, tr);
    const x = style.titleAlign === "center" ? cbox.cx + (cbox.cw - w) / 2 : cbox.cx;
    y += size * 1.1;
    ops.push(text(0, key, size, ink, x, y - size * 0.18, l, tr, "cover"));
  }
  y += size * 0.35;
  if (style.titleRules === true) y = ornamentRule(ops, cbox, y + 8, pal.accent);
  if (style.titleRules === "under") { ops.push(line(0, cbox.cx + cbox.cw * 0.3, y + 10, cbox.cx + cbox.cw * 0.7, y + 10, 0.9, pal.accent)); y += 10; }
  return y + 18;
}

function ornamentRule(ops, cbox, y, color) {
  const cx = cbox.cx + cbox.cw / 2, half = cbox.cw * 0.28;
  ops.push(line(0, cx - half, y, cx - 7, y, 0.7, color, "cover"));
  ops.push(line(0, cx + 7, y, cx + half, y, 0.7, color, "cover"));
  ops.push(poly(0, [[cx, y - 3.2], [cx + 3.2, y], [cx, y + 3.2], [cx - 3.2, y]], color, "cover"));
  return y;
}

function wrapSimple(words, width, wf, space) {
  const out = [];
  let i = 0;
  while (i < words.length) {
    const { end } = breakLine(words, i, width, wf, space);
    out.push(words.slice(i, end).join(" "));
    i = end;
  }
  return out;
}

const text = (page, font, size, color, x, y, str, tracking = 0, tag) => ({ t: "text", page, font, size, color, x, y, str, tracking, tag });
const words = (page, font, size, color, y, runs, tag) => ({ t: "words", page, font, size, color, y, runs, tag });
const rect = (page, x, y, w, h, color, tag) => ({ t: "rect", page, x, y, w, h, color, tag });
const line = (page, x1, y1, x2, y2, width, color, tag) => ({ t: "line", page, x1, y1, x2, y2, width, color, tag });
const poly = (page, pts, color, tag) => ({ t: "poly", page, pts, color, tag });

/** Fait couler le texte principal à la taille `size`. */
function flow(model, metrics, style, pal, box, hasBack, size) {
  const ops = [];
  for (const b of model.blocks) { delete b._lead; delete b._qTop; }
  const lead = size * style.leading;
  const gap = size * 0.5;
  const F = style.fonts;

  // Cadres dans l'ordre de lecture.
  const coverBox = box.cover;
  const titleEnd = coverTitle(ops, model, metrics, style, pal, coverBox, coverBox.top + (style.titleAlign === "left" ? 18 : 10));
  const frames = [
    { ...coverBox, top: titleEnd, cover: true },
    box.flap, box.in1, box.in2, box.in3,
    ...(hasBack ? [] : [box.back]),
  ];
  let fi = 0, y = frames[0].top, first = true, overflow = false, overflowLines = 0;
  let headingNo = 0, introDone = false;
  const atTop = () => Math.abs(y - frames[fi].top) < 0.01;
  const next = () => {
    if (fi + 1 >= frames.length) { overflow = true; return false; }
    fi++; y = frames[fi].top; return true;
  };
  const inkFor = (f) => (f.cover && style.coverFill ? pal.coverInk : pal.ink);
  const headFor = (f) => (f.cover && style.coverFill ? pal.coverInk : pal.heading);

  for (let bi = 0; bi < model.blocks.length; bi++) {
    const b = model.blocks[bi];
    if (overflow) { overflowLines += estimateLines(b, metrics, style, size, frames[1].cw); continue; }

    if (b.type === "rule") {
      if (atTop()) continue;
      if (y + lead * 1.2 > frames[fi].bottom) { next(); continue; }
      const f = frames[fi], cx = f.cx + f.cw / 2;
      ops.push(poly(f.page, [[cx, y + lead * 0.6 - 2.6], [cx + 2.6, y + lead * 0.6], [cx, y + lead * 0.6 + 2.6], [cx - 2.6, y + lead * 0.6]], pal.accent));
      ops.push(line(f.page, cx - 30, y + lead * 0.6, cx - 8, y + lead * 0.6, 0.5, pal.accent));
      ops.push(line(f.page, cx + 8, y + lead * 0.6, cx + 30, y + lead * 0.6, 0.5, pal.accent));
      y += lead * 1.2;
      continue;
    }

    if (b.type === "heading") {
      // Pas d'intertitre sur la couverture : il ouvre le volet suivant.
      if (frames[fi].cover) { if (!next()) { overflowLines += 3; continue; } }
      const hs = size * style.headingScale, hl = hs * 1.16, key = F.heading, tr = style.headingTracking || 0;
      const label = style.headingUpper ? b.text.toLocaleUpperCase("fr") : b.text;
      const f0 = frames[fi];
      const numberH = style.headingDeco === "number" ? size * 2.2 : 0;
      const barH = style.headingDeco === "bar" ? 9 : 0;
      const before = atTop() ? 0 : size * 1.05;
      const hLines = wrapSimple(tokens(label), f0.cw, (w) => metrics.width(key, w, hs, tr), metrics.width(key, " ", hs, tr));
      const after = style.headingDeco === "under" || style.headingDeco === "center" ? size * 0.95 : size * 0.45;
      const need = before + numberH + barH + hLines.length * hl + after + lead * 2;
      if (y + need > f0.bottom && !atTop()) { if (!next()) { overflowLines += hLines.length + 2; continue; } bi--; continue; }
      const f = frames[fi];
      if (!atTop()) y += size * 1.05;
      headingNo++;
      if (numberH) {
        const n = String(headingNo).padStart(2, "0");
        ops.push(text(f.page, F.title, size * 1.9, pal.accent, f.cx, y + size * 1.75, n));
        y += numberH;
      }
      if (barH) { ops.push(rect(f.page, f.cx, y, 22, 3, pal.accent)); y += barH; }
      const lines = wrapSimple(tokens(label), f.cw, (w) => metrics.width(key, w, hs, tr), metrics.width(key, " ", hs, tr));
      for (const l of lines) {
        const w = metrics.width(key, l, hs, tr);
        const x = style.headingDeco === "center" ? f.cx + (f.cw - w) / 2 : f.cx;
        y += hl;
        ops.push(text(f.page, key, hs, headFor(f), x, y - hl * 0.22, l, tr));
      }
      if (style.headingDeco === "under") ops.push(line(f.page, f.cx, y + size * 0.3, f.cx + Math.min(f.cw * 0.42, 90), y + size * 0.3, 1.1, pal.accent));
      if (style.headingDeco === "center") ops.push(line(f.page, f.cx + f.cw / 2 - 18, y + size * 0.35, f.cx + f.cw / 2 + 18, y + size * 0.35, 0.8, pal.accent));
      y += after;
      b._afterHeading = true;
      if (model.blocks[bi + 1]) model.blocks[bi + 1]._lead = true;
      continue;
    }

    // Paragraphe ou citation.
    const quote = b.type === "quote";
    const isIntro = !introDone;
    introDone = true;
    let key = quote ? F.italic : F.body;
    if (isIntro && style.introItalic && frames[fi].cover) key = F.italic;
    const ws = tokens(b.text);
    const qIndent = quote ? 12 : 0;
    const wantDrop = style.dropCap && (isIntro || b._lead) && !quote && ws.length > 14 && /^[\p{L}\p{N}]/u.test(ws[0]);
    b._lead = false;
    let drop = null;
    if (wantDrop) {
      const ch = [...ws[0]][0];
      const dSize = lead * 2 + size * 0.62;
      const dw = metrics.width(F.drop, ch, dSize) + size * 0.45;
      drop = { ch, size: dSize, w: dw };
      ws[0] = ws[0].slice(ch.length);
      if (!ws[0]) ws.shift();
    }
    const space = metrics.width(key, " ", size);
    const wf = (w) => metrics.width(key, w, size);
    let i = 0, lineNo = 0;
    while (i < ws.length) {
      if (overflow) { overflowLines += Math.ceil((ws.length - i) / 9); break; }
      let f = frames[fi];
      if (y + lead > f.bottom + 0.01) { if (!next()) continue; continue; }
      const minFirst = drop ? 2 : 2;
      if (lineNo === 0 && !atTop() && y + lead * minFirst > f.bottom + 0.01) {
        const restW = ws.slice(i).reduce((a, w) => a + wf(w) + space, 0);
        if (restW > f.cw - qIndent) { if (!next()) continue; continue; }
      }
      const indent = (drop && lineNo < 2 ? drop.w : 0) + qIndent;
      const width = f.cw - indent;
      const { end, natural } = breakLine(ws, i, width, wf, space);
      const last = end >= ws.length;
      // Ligne veuve : on garde au moins deux lignes pour le volet suivant.
      if (!last && lineNo >= 2 && y + lead * 2 > f.bottom + 0.01 && fi + 1 < frames.length) {
        const restW = ws.slice(end).reduce((a, w) => a + wf(w) + space, 0) - space;
        if (restW <= frames[fi + 1].cw - qIndent) { next(); continue; }
      }
      const base = y + lead - (lead - size) / 2 - size * 0.2;
      const runs = [];
      const n = end - i;
      const justify = style.justify && !last && n > 1;
      const extra = justify ? (width - natural) / (n - 1) : 0;
      const stretch = justify && extra > size * 1.6 ? 0 : extra;
      let x = f.cx + indent;
      for (let k = i; k < end; k++) { runs.push([x, ws[k]]); x += wf(ws[k]) + space + stretch; }
      const ink = quote ? (f.cover && style.coverFill ? pal.coverInk : pal.heading) : inkFor(f);
      ops.push(words(f.page, key, size, ink, base, runs, f.cover ? "cover" : undefined));
      if (drop && lineNo === 0) {
        const dColor = f.cover && style.coverFill ? pal.accent : (style.dark ? pal.accent : pal.heading);
        ops.push(text(f.page, F.drop, drop.size, dColor, f.cx + qIndent, base + lead, drop.ch, 0, f.cover ? "cover" : undefined));
      }
      if (quote && lineNo === 0) b._qTop = { page: f.page, x: f.cx + 3, y };
      y += lead; i = end; lineNo++;
      if (quote && (last || y + lead > f.bottom)) {
        const top = b._qTop && b._qTop.page === f.page && b._qTop.x === f.cx + 3 ? b._qTop.y : frames[fi].top;
        ops.push(rect(f.page, f.cx + 2, top + lead * 0.15, 2, y - top - lead * 0.15, pal.accent));
        b._qTop = { page: f.page, x: -1, y: 0 };
      }
    }
    y += gap;
  }

  // Couverture : titre et chapeau centrés verticalement quand il reste de la place.
  const cov = frames[0];
  const coverOps = ops.filter((o) => o.tag === "cover");
  if (coverOps.length) {
    const lastY = fi === 0 ? y - gap : cov.bottom;
    const free = cov.bottom - lastY;
    const shift = style.titleAlign === "left" ? free * 0.62 : free / 2.4;
    if (free > 24) for (const o of coverOps) shiftOp(o, shift);
  }

  // Remplissage du dernier volet utilisé (0 à 1).
  const lastF = frames[Math.min(fi, frames.length - 1)];
  const fill = overflow ? 1 : (fi + Math.min(1, (y - lastF.top) / (lastF.bottom - lastF.top))) / frames.length;
  return { ops, size, overflow, overflowLines, fill };
}

function shiftOp(o, dy) {
  if (o.t === "text" || o.t === "words") o.y += dy;
  else if (o.t === "rect") o.y += dy;
  else if (o.t === "line") { o.y1 += dy; o.y2 += dy; }
  else if (o.t === "poly") o.pts = o.pts.map(([x, y]) => [x, y + dy]);
}

function estimateLines(b, metrics, style, size, width) {
  if (b.type === "rule") return 1;
  const w = metrics.width(style.fonts.body, b.text, size);
  return Math.ceil(w / width) + (b.type === "heading" ? 2 : 0);
}

/** Dos du flyer : informations, contacts, avis encadré, image ou QR code. */
function layoutBack(model, metrics, style, pal, bx, image) {
  const F = style.fonts;
  let result = null;
  for (let size = 10.5; size >= 6.5; size -= 0.25) {
    const ops = [];
    const lead = size * 1.28, gap = size * 0.75;
    let y = bx.top, overflow = false;
    const put = (str, key, color, center, s = size, l = lead, pad = 0) => {
      const ws = tokens(str), space = metrics.width(key, " ", s), wf = (w) => metrics.width(key, w, s);
      let i = 0;
      while (i < ws.length) {
        const width = bx.cw - pad * 2;
        const { end, natural } = breakLine(ws, i, width, wf, space);
        const last = end >= ws.length;
        const runs = [];
        const justify = !center && style.justify && !last && end - i > 1;
        const extra = justify ? (width - natural) / (end - i - 1) : 0;
        let x = bx.cx + pad + (center ? (width - natural) / 2 : 0);
        for (let k = i; k < end; k++) { runs.push([x, ws[k]]); x += wf(ws[k]) + space + (extra < s * 1.6 ? extra : 0); }
        ops.push(words(0, key, s, color, y + l - (l - s) / 2 - s * 0.2, runs));
        y += l; i = end;
      }
    };
    for (const b of model.back) {
      if (b.type === "rule") { y += lead * 0.6; continue; }
      if (b.type === "heading") {
        const hs = size * 1.15;
        put(style.headingUpper ? b.text.toLocaleUpperCase("fr") : b.text, F.heading, pal.heading, true, hs, hs * 1.2);
        y += gap * 0.6;
        continue;
      }
      if (b.type === "notice") {
        const top = y;
        y += size * 0.8;
        put(b.text, F.bold, pal.ink, true, size, lead, 10);
        y += size * 0.6;
        ops.push({ t: "frame", page: 0, x: bx.cx, y: top, w: bx.cw, h: y - top, color: pal.accent, width: 0.9 });
        y += gap;
        continue;
      }
      put(b.text, b.type === "contact" ? F.bold : F.body, b.type === "contact" ? pal.heading : pal.ink, b.type === "contact");
      y += gap;
    }
    let imgOp = null;
    if (image) {
      const side = Math.min(bx.cw * 0.5, 118);
      const k = Math.min(side / image.w, side / image.h);
      const w = image.w * k, h = image.h * k;
      y += 6;
      imgOp = { t: "image", page: 0, x: bx.cx + (bx.cw - w) / 2, y, w, h };
      y += h;
    }
    if (imgOp) ops.push(imgOp);
    if (y > bx.bottom) overflow = true;
    result = { ops, size, overflow };
    if (!overflow) {
      // Centré dans la hauteur du volet.
      const shift = Math.max(0, (bx.bottom - y) / 2);
      for (const o of ops) { if (o.t === "image" || o.t === "frame") o.y += shift; else shiftOp(o, shift); }
      break;
    }
  }
  return result;
}

/** Fonds, cadres, bandes et repères de pli. */
function decorate(pages, style, pal, P, box, opts) {
  for (const page of [0, 1]) {
    const ops = pages[page];
    if (pal.paper.toLowerCase() !== "#ffffff") ops.push(rect(page, 0, 0, PAGE.w, PAGE.h, pal.paper));
    if (page === 0 && style.coverFill) ops.push(rect(0, P.cover.x, 0, P.cover.w + 0.5, PAGE.h, pal.cover));
    if (style.bands) {
      const band = pal.band || pal.heading;
      for (const y0 of [12, PAGE.h - 12 - 16]) {
        ops.push(rect(page, 0, y0, PAGE.w, 16, pal.cover));
        for (let x = 0, k = 0; x < PAGE.w; x += 16, k++) {
          ops.push(poly(page, [[x, y0], [x + 8, y0 + 8], [x + 16, y0]], k % 2 ? pal.accent : band));
          ops.push(poly(page, [[x + 8, y0 + 16], [x + 12, y0 + 12], [x + 8, y0 + 8], [x + 4, y0 + 12]], pal.paper));
        }
      }
    }
    if (style.frame) {
      const inset = 13;
      ops.push({ t: "frame", page, x: inset, y: inset, w: PAGE.w - inset * 2, h: PAGE.h - inset * 2, color: pal.accent, width: style.frame === "double" ? 1.3 : 0.7 });
      if (style.frame === "double") ops.push({ t: "frame", page, x: inset + 3.5, y: inset + 3.5, w: PAGE.w - (inset + 3.5) * 2, h: PAGE.h - (inset + 3.5) * 2, color: pal.accent, width: 0.4 });
    }
    if (style.panelRule) {
      for (const p of Object.values(box)) if (p.page === page && !(p.role === "cover" && style.coverFill)) ops.push(line(page, p.cx, p.top - 14, p.cx + p.cw, p.top - 14, 1.6, pal.ink));
    }
    if (opts.foldMarks) {
      const xs = page === 0 ? [P.back.x, P.cover.x] : [P.in2.x, P.in3.x];
      for (const x of xs) {
        ops.push(line(page, x, 0, x, 7, 0.4, "#8a8a8a"));
        ops.push(line(page, x, PAGE.h - 7, x, PAGE.h, 0.4, "#8a8a8a"));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rendu PDF (MuPDF)
// ---------------------------------------------------------------------------

/**
 * Dessine la mise en page en PDF. `fonts` : { key: mupdf.Font } ;
 * `image` : octets PNG/JPEG (facultatif). Renvoie un Uint8Array.
 */
export function renderFlyerPdf(mupdf, layout, fonts, { image = null, title = "Flyer" } = {}) {
  const buf = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(buf, "pdf", "compress");
  const rgb = mupdf.ColorSpace.DeviceRGB;
  const I = mupdf.Matrix.identity;
  let img = null;
  try {
    if (image) img = new mupdf.Image(image);
    for (const ops of layout.pages) {
      const dev = writer.beginPage([0, 0, PAGE.w, PAGE.h]);
      for (const o of ops) {
        if (o.t === "rect") {
          const p = new mupdf.Path(); p.rect(o.x, o.y, o.x + o.w, o.y + o.h);
          dev.fillPath(p, false, I, rgb, hex(o.color), 1);
        } else if (o.t === "poly") {
          const p = new mupdf.Path();
          o.pts.forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y)));
          p.closePath();
          dev.fillPath(p, false, I, rgb, hex(o.color), 1);
        } else if (o.t === "line" || o.t === "frame") {
          const p = new mupdf.Path();
          if (o.t === "line") { p.moveTo(o.x1, o.y1); p.lineTo(o.x2, o.y2); } else p.rect(o.x, o.y, o.x + o.w, o.y + o.h);
          const st = new mupdf.StrokeState({ lineWidth: o.width, lineCap: "Butt", lineJoin: "Miter", miterLimit: 10 });
          dev.strokePath(p, st, I, rgb, hex(o.color), 1);
        } else if (o.t === "text" || o.t === "words") {
          const font = fonts[o.font];
          const t = new mupdf.Text();
          const show = (x, str) => {
            const s = str.replace(/ /g, font.encodeCharacter(0xa0) ? " " : " ");
            if (o.tracking) {
              let cx = x;
              for (const ch of s) {
                t.showString(font, [o.size, 0, 0, -o.size, cx, o.y], ch);
                cx += font.advanceGlyph(font.encodeCharacter(ch.codePointAt(0))) * o.size + o.tracking * o.size;
              }
            } else t.showString(font, [o.size, 0, 0, -o.size, x, o.y], s);
          };
          if (o.t === "text") show(o.x, o.str); else for (const [x, s] of o.runs) show(x, s);
          dev.fillText(t, I, rgb, hex(o.color), 1);
        } else if (o.t === "image" && img) {
          dev.fillImage(img, [o.w, 0, 0, o.h, o.x, o.y], 1);
        }
      }
      dev.close();
      writer.endPage();
    }
    writer.close();
    const raw = buf.asUint8Array().slice();
    // Polices réduites aux caractères utilisés, métadonnées.
    const doc = mupdf.PDFDocument.openDocument(raw, "application/pdf");
    try {
      try { doc.subsetFonts(); } catch { /* facultatif */ }
      try { doc.setMetaData("info:Title", title); doc.setMetaData("info:Creator", "PDF Studio — Flyer"); } catch { /* facultatif */ }
      const out = doc.saveToBuffer("garbage=compact,compress");
      try { return out.asUint8Array().slice(); } finally { out.destroy?.(); }
    } finally { doc.destroy?.(); }
  } finally {
    img?.destroy?.();
    writer.destroy?.();
    buf.destroy?.();
  }
}

/** Nom de fichier à partir du titre. */
export function flyerFileName(title) {
  let base = String(title || "Flyer").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  // Coupe sur un mot entier, sans laisser de ponctuation pendante.
  if (base.length > 60) base = base.slice(0, 61).replace(/\s+\S*$/, "");
  base = base.replace(/[\s.,;:!?'’-]+$/, "") || "Flyer";
  return `${base} - flyer 3 volets.pdf`;
}
