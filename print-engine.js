// PDF Studio — moteur de l'espace d'impression (pur, sans interface).
//
// Principe : les pages ne sont jamais « redessinées ». Chacune devient un objet
// formulaire PDF (Form XObject) posé sur la feuille : texte, vecteurs, polices et
// images restent intacts. Les couleurs sont réécrites directement dans les flux
// de contenu (texte noir pur, niveaux de gris, économie d'encre, remplacement de
// couleurs) ; seules les pages trop complexes (dégradés, motifs, images en ligne)
// passent en image 300 dpi, et elles sont signalées.

export const MM = 72 / 25.4;

export const PAPERS = {
  A4: { label: "A4", w: 595.28, h: 841.89 },
  A3: { label: "A3", w: 841.89, h: 1190.55 },
  A5: { label: "A5", w: 419.53, h: 595.28 },
  Letter: { label: "Lettre US", w: 612, h: 792 },
  Legal: { label: "Légal US", w: 612, h: 1008 },
};

export const LAYOUTS = ["1", "2", "4", "booklet", "poster"];
export const COLOR_MODES = ["original", "blacktext", "gray", "eco"];

export const DEFAULT_PROFILE = {
  id: "default",
  name: "Mon imprimante",
  color: true, // imprimante couleur
  duplex: "auto", // "auto" (recto verso automatique), "manual" (on retourne la pile), "none"
  margin: 4, // marge non imprimable, en mm
  versoX: 0, versoY: 0, // correction du verso, en mm (feuilles en portrait)
  manualRotate: false, // recto verso manuel : faire pivoter les versos de 180°
  manualReverse: true, // recto verso manuel : imprimer les versos en ordre inverse
  paperCost: 0, inkCost: 0, currency: "FCFA", // coût d'une feuille, coût d'encre d'une page à 5 %
};

/**
 * Préréglages par marque et famille d'imprimantes : valeurs de départ prudentes (marge non
 * imprimable, recto verso, profil couleur), à affiner avec la page test. tip : conseil de pilote.
 */
export const PRINTER_PRESETS = [
  { id: "epson-tank", brand: "Epson", name: "Epson EcoTank / Expression", short: "Epson EcoTank", tip: "epson", margin: 3, duplex: "auto", color: true, colorProfile: "plain" },
  { id: "epson-pro", brand: "Epson", name: "Epson WorkForce / SureColor", short: "Epson WorkForce", tip: "epson", margin: 3, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "hp-deskjet", brand: "HP", name: "HP DeskJet (recto verso manuel)", short: "HP DeskJet", tip: "hp", margin: 3.5, duplex: "manual", manualReverse: true, manualRotate: false, color: true, colorProfile: "plain" },
  { id: "hp-ink", brand: "HP", name: "HP ENVY / OfficeJet / Smart Tank", short: "HP OfficeJet", tip: "hp", margin: 3.5, duplex: "auto", color: true, colorProfile: "plain" },
  { id: "hp-laser", brand: "HP", name: "HP LaserJet", short: "HP LaserJet", tip: "laser", margin: 4.5, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "canon-pixma", brand: "Canon", name: "Canon PIXMA / MegaTank", short: "Canon PIXMA", tip: "canon", margin: 5, duplex: "auto", color: true, colorProfile: "plain" },
  { id: "canon-laser", brand: "Canon", name: "Canon i-SENSYS / imageCLASS", short: "Canon i-SENSYS", tip: "laser", margin: 5, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "brother-ink", brand: "Brother", name: "Brother MFC-J / InkBenefit", short: "Brother MFC-J", tip: "brother", margin: 3, duplex: "auto", color: true, colorProfile: "plain" },
  { id: "brother-laser", brand: "Brother", name: "Brother HL / DCP / MFC-L", short: "Brother laser", tip: "laser", margin: 4.5, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "laser-other", brand: "Autres", name: "Xerox, Samsung, Lexmark, Kyocera (laser)", short: "Laser", tip: "laser", margin: 4.5, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "copier", brand: "Autres", name: "Copieur (Ricoh, Konica Minolta, Sharp, Toshiba, imageRUNNER)", short: "Copieur", tip: "copier", margin: 4.5, duplex: "auto", color: true, colorProfile: "neutral" },
  { id: "riso-comcolor", brand: "Riso", name: "Riso ComColor / FORCEJET", short: "Riso ComColor", tip: "comcolor", margin: 3, duplex: "auto", color: true, colorProfile: "vivid" },
  { id: "riso-dup", brand: "Riso", name: "Riso duplicateur (SF, MF, EZ, CV)", short: "Riso duplicateur", tip: "riso", margin: 5, duplex: "manual", manualReverse: false, manualRotate: false, color: false, colorProfile: "riso" },
];

/** Conseils de pilote, par famille (le pilote garde la main sur le type de papier et la qualité). */
export const DRIVER_TIPS = {
  epson: "Pilote Epson : choisissez le type de papier chargé et la qualité « Élevée ». Si vous réglez les couleurs ici, désactivez la correction des couleurs du pilote (« Pas d’ajustement »).",
  hp: "Pilote HP : qualité « Supérieure » et type de papier exact. Pour un document sans couleur, « Niveaux de gris : encre noire uniquement » donne un noir plus net.",
  canon: "Pilote Canon : choisissez le type de support et la qualité « Élevée ». Si vous réglez les couleurs ici, mettez la correspondance des couleurs du pilote sur « Aucune ».",
  brother: "Pilote Brother : mode couleur « Naturel » pour des couleurs fidèles, « Vif » pour les affiches, et le type de papier chargé.",
  laser: "Pilote laser : désactivez l’économie de toner pour les documents importants (PDF Studio gère déjà l’économie d’encre) et indiquez le grammage du papier.",
  copier: "Copieur : choisissez le bac et le grammage dans le pilote. Pour un livret, laissez PDF Studio faire l’imposition et imprimez en recto verso, bord court.",
  comcolor: "Riso ComColor : indiquez le type de papier dans le pilote. Les couleurs ressortent plus douces sur papier ordinaire : le profil « Couleurs vives » compense.",
  riso: "Duplicateur Riso : un master par page et une encre par tambour. Évitez les grands aplats ; pour plusieurs couleurs, imprimez chaque plaque séparément (aperçu par encre).",
};

/** Profils couleur prêts à l'emploi (réglages fins de −100 à 100 ; mode facultatif). */
export const COLOR_PRESETS = [
  { id: "neutral", name: "Neutre", adjust: {} },
  { id: "plain", name: "Papier ordinaire (jet d’encre)", adjust: { bright: 6, contrast: 5 } },
  { id: "photo", name: "Papier photo brillant", adjust: { contrast: 6, sat: 10 } },
  { id: "vivid", name: "Couleurs vives (affiches)", adjust: { contrast: 8, sat: 20 } },
  { id: "riso", name: "Duplicateur (contraste renforcé)", mode: "gray", adjust: { bright: 4, contrast: 20 } },
];

// ---------------------------------------------------------------------------
// Pages à imprimer
// ---------------------------------------------------------------------------

/** « 1-3, 5, 8- » → indices 0-based. Lève une erreur lisible si la plage est invalide. */
export function parseRange(text, count) {
  const src = String(text ?? "").trim();
  if (!src) return Array.from({ length: count }, (_, i) => i);
  const out = [];
  for (const part of src.split(/[,;]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d*)\s*[-–]\s*(\d*)$/.exec(p);
    let a, b;
    if (m) { a = m[1] ? Number(m[1]) : 1; b = m[2] ? Number(m[2]) : count; }
    else if (/^\d+$/.test(p)) a = b = Number(p);
    else throw new Error(`Plage de pages invalide : « ${p} ». Exemple : 1-3, 5`);
    if (a < 1 || b < 1 || a > count || b > count) throw new Error(`Le document n’a que ${count} page(s) : « ${p} » est hors limites.`);
    const step = a <= b ? 1 : -1;
    for (let i = a; step > 0 ? i <= b : i >= b; i += step) out.push(i - 1);
  }
  if (!out.length) throw new Error("Aucune page à imprimer.");
  return out;
}

// ---------------------------------------------------------------------------
// Lecture des flux de contenu PDF (lexer minimal, sûr pour les données binaires)
// ---------------------------------------------------------------------------

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
const latin1 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
const toBytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };

/** Parcourt un flux de contenu ; appelle onOp(op, operands, start, end) pour chaque opérateur. */
function lexContent(s, onOp) {
  let i = 0, opStart = -1;
  let operands = [];
  const n = s.length;
  const code = (k) => s.charCodeAt(k);
  while (i < n) {
    const c = code(i);
    if (WS.has(c)) { i++; continue; }
    if (c === 37) { while (i < n && code(i) !== 10 && code(i) !== 13) i++; continue; } // commentaire
    const start = i;
    if (opStart < 0) opStart = start;
    if (c === 40) { // chaîne littérale
      let depth = 0;
      for (; i < n; i++) {
        const d = code(i);
        if (d === 92) { i++; continue; }
        if (d === 40) depth++;
        else if (d === 41 && --depth === 0) { i++; break; }
      }
      operands.push({ t: "str" });
      continue;
    }
    if (c === 60) {
      if (code(i + 1) === 60) { i += 2; operands.push({ t: "<<" }); continue; }
      i = s.indexOf(">", i) + 1 || n; operands.push({ t: "hex" }); continue;
    }
    if (c === 62) { i += code(i + 1) === 62 ? 2 : 1; operands.push({ t: ">>" }); continue; }
    if (c === 91 || c === 93 || c === 123 || c === 125) { i++; operands.push({ t: String.fromCharCode(c) }); continue; }
    if (c === 47) { // nom
      i++;
      while (i < n && !WS.has(code(i)) && !DELIM.has(code(i))) i++;
      operands.push({ t: "name", v: s.slice(start + 1, i).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) });
      continue;
    }
    while (i < n && !WS.has(code(i)) && !DELIM.has(code(i))) i++;
    const word = s.slice(start, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) { operands.push({ t: "num", v: Number(word) }); continue; }
    if (word === "true" || word === "false" || word === "null") { operands.push({ t: "kw" }); continue; }
    // Opérateur
    if (word === "BI") {
      // Image en ligne : BI … ID <données> EI
      const id = s.indexOf("ID", i);
      let j = id < 0 ? n : id + 3;
      const re = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r \/\[<(%]|$)/g;
      re.lastIndex = j;
      const m = re.exec(s);
      i = m ? m.index + m[0].length : n;
      onOp("BI", [], opStart, i);
    } else onOp(word, operands, opStart, i);
    operands = [];
    opStart = -1;
  }
}

// ---------------------------------------------------------------------------
// Espaces de couleur → RVB
// ---------------------------------------------------------------------------

class Fallback extends Error {}

/** Libère la mémoire WebAssembly des objets MuPDF (indispensable sur les gros documents). */
const free = (...objs) => { for (const o of objs) { try { o?.destroy?.(); } catch { /* déjà libéré */ } } };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const luma = (rgb) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
const cmyk2rgb = ([c, m, y, k]) => [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)];
const fmt = (v) => { const r = Math.round(v * 10000) / 10000; return String(r); };
export const hexOf = (rgb) => "#" + rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0")).join("");
export const rgbOf = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

const DEVICE = { DeviceGray: { kind: "gray", n: 1 }, G: { kind: "gray", n: 1 }, DeviceRGB: { kind: "rgb", n: 3 }, RGB: { kind: "rgb", n: 3 }, DeviceCMYK: { kind: "cmyk", n: 4 }, CMYK: { kind: "cmyk", n: 4 }, Pattern: { kind: "pattern", n: 0 } };

function evalFn(fn, t) {
  // Fonctions de type 2 (exponentielles) : les plus courantes pour les tons directs.
  if (!fn || !fn.isDictionary?.() || fn.get("FunctionType").asNumber() !== 2) return null;
  const arr = (o, d) => { if (!o || !o.isArray()) return d; const a = []; for (let i = 0; i < o.length; i++) a.push(o.get(i).asNumber()); return a; };
  const c0 = arr(fn.get("C0"), [0]), c1 = arr(fn.get("C1"), [1]), N = fn.get("N").asNumber() || 1;
  const x = Math.pow(clamp01(t), N);
  return c1.map((v, i) => (c0[i] ?? 0) + x * (v - (c0[i] ?? 0)));
}

function resolveCs(obj, depth = 0) {
  if (!obj || depth > 4) return null;
  obj = obj.resolve ? obj.resolve() : obj;
  if (obj.isName?.()) return DEVICE[obj.asName()] || null;
  if (!obj.isArray?.() || !obj.length) return null;
  const kind = obj.get(0).asName();
  if (kind === "ICCBased") {
    const n = obj.get(1).resolve().get("N").asNumber();
    return n === 1 ? DEVICE.DeviceGray : n === 3 ? DEVICE.DeviceRGB : n === 4 ? DEVICE.DeviceCMYK : null;
  }
  if (kind === "CalGray") return DEVICE.DeviceGray;
  if (kind === "CalRGB") return DEVICE.DeviceRGB;
  if (kind === "Lab") return { kind: "lab", n: 3 };
  if (kind === "Pattern") return DEVICE.Pattern;
  if (kind === "Indexed") {
    const base = resolveCs(obj.get(1), depth + 1);
    if (!base || base.kind === "pattern" || base.kind === "indexed") return null;
    const lk = obj.get(3);
    const bytes = lk.isStream() ? lk.readStream().asUint8Array() : lk.asByteString?.();
    if (!bytes) return null;
    return { kind: "indexed", n: 1, base, table: bytes instanceof Uint8Array ? bytes : toBytes(String(bytes)), hival: obj.get(2).asNumber() };
  }
  if (kind === "Separation" || kind === "DeviceN") {
    const names = kind === "Separation" ? [obj.get(1).asName()] : (() => { const a = obj.get(1), r = []; for (let i = 0; i < a.length; i++) r.push(a.get(i).asName()); return r; })();
    const alt = resolveCs(obj.get(2), depth + 1);
    const fn = obj.get(3).resolve();
    return { kind: "sep", n: names.length, names, alt, fn };
  }
  return null;
}

/** RVB d'une couleur, ou null si l'espace de couleur n'est pas géré. */
function toRgb(cs, comps) {
  if (!cs) return null;
  switch (cs.kind) {
    case "gray": return [comps[0] ?? 0, comps[0] ?? 0, comps[0] ?? 0];
    case "rgb": return [comps[0] ?? 0, comps[1] ?? 0, comps[2] ?? 0];
    case "cmyk": return cmyk2rgb([comps[0] ?? 0, comps[1] ?? 0, comps[2] ?? 0, comps[3] ?? 1]);
    case "lab": { const L = clamp01((comps[0] ?? 0) / 100); return [L, L, L]; }
    case "indexed": {
      const idx = Math.max(0, Math.min(cs.hival, Math.round(comps[0] ?? 0))), n = cs.base.n;
      const vals = []; for (let k = 0; k < n; k++) vals.push((cs.table[idx * n + k] ?? 0) / 255);
      return toRgb(cs.base, vals);
    }
    case "sep": {
      if (cs.n === 1 && (cs.names[0] === "Black" || cs.names[0] === "All")) { const v = 1 - clamp01(comps[0] ?? 1); return [v, v, v]; }
      if (cs.n === 1 && cs.names[0] === "None") return null;
      if (cs.n === 1 && cs.alt) { const out = evalFn(cs.fn, comps[0] ?? 1); if (out) return toRgb(cs.alt, out); }
      return null;
    }
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Transformations de couleur
// ---------------------------------------------------------------------------

/** Fabrique la fonction de couleur d'un réglage { mode, strength, map }. */
/** Réglages fins neutres : luminosité, contraste, saturation, densité de chaque encre (−100…100). */
export const NEUTRAL_ADJUST = { bright: 0, contrast: 0, sat: 0, c: 0, m: 0, y: 0, k: 0 };

/** Réglages fins appliqués à une couleur RVB (0–1) ; renvoie la couleur d'origine si tout est neutre. */
function adjuster(adjust) {
  const a = { ...NEUTRAL_ADJUST, ...(adjust || {}) };
  for (const k of Object.keys(NEUTRAL_ADJUST)) a[k] = Math.max(-100, Math.min(100, Number(a[k]) || 0)) / 100;
  const on = Object.keys(NEUTRAL_ADJUST).some((k) => a[k]);
  const inks = a.c || a.m || a.y || a.k;
  const tone = (v) => {
    if (a.bright > 0) v += (1 - v) * a.bright * 0.6; else if (a.bright < 0) v *= 1 + a.bright * 0.6;
    if (a.contrast) v = (v - 0.5) * (1 + a.contrast) + 0.5;
    return clamp01(v);
  };
  // Densité d'encre : en CMJN, plus d'encre = plus foncé sur ce canal.
  const dens = (v, d) => clamp01(v * (1 + d));
  const cmykAdjust = ([c, m, y, k]) => {
    let out = [dens(c, a.c), dens(m, a.m), dens(y, a.y), dens(k, a.k)];
    if (a.sat) { const g = Math.min(out[0], out[1], out[2]); out = [g + (out[0] - g) * (1 + a.sat), g + (out[1] - g) * (1 + a.sat), g + (out[2] - g) * (1 + a.sat), out[3]].map(clamp01); }
    if (a.bright || a.contrast) out = out.map((v) => 1 - tone(1 - v));
    return out;
  };
  const rgb = (c) => {
    if (!on) return c;
    let o = c;
    if (inks) {
      const K = 1 - Math.max(o[0], o[1], o[2]);
      const C = K < 1 ? (1 - o[0] - K) / (1 - K) : 0, M = K < 1 ? (1 - o[1] - K) / (1 - K) : 0, Y = K < 1 ? (1 - o[2] - K) / (1 - K) : 0;
      const [c2, m2, y2, k2] = [dens(C, a.c), dens(M, a.m), dens(Y, a.y), dens(K, a.k)];
      o = cmyk2rgb([c2, m2, y2, k2]);
    }
    if (a.sat) { const L = luma(o); o = o.map((v) => clamp01(L + (v - L) * (1 + a.sat))); }
    if (a.bright || a.contrast) o = o.map(tone);
    return o;
  };
  return { on, rgb, cmyk: (c) => (on ? cmykAdjust(c) : c) };
}

export function colorTransform({ mode = "original", strength = 0.45, map = [], adjust = null } = {}) {
  const adj = adjuster(adjust);
  const pairs = (map || []).map((p) => ({ from: rgbOf(p.from), to: rgbOf(p.to) })).filter((p) => p.from && p.to);
  const TOL2 = 0.07 * 0.07 * 3;
  const remap = (rgb) => {
    for (const p of pairs) {
      const d = (rgb[0] - p.from[0]) ** 2 + (rgb[1] - p.from[1]) ** 2 + (rgb[2] - p.from[2]) ** 2;
      if (d <= TOL2) return p.to;
    }
    return rgb;
  };
  const s = clamp01(strength);
  const base = (rgb, text) => {
    let c = remap(rgb);
    if (mode === "blacktext") return text && luma(c) < 0.85 ? [0, 0, 0] : c;
    if (mode === "gray") { const L = luma(c); return [L, L, L]; }
    if (mode === "eco") {
      if (text && luma(c) < 0.5) return c; // le texte sombre reste lisible
      return c.map((v) => 1 - (1 - v) * (1 - s));
    }
    return c;
  };
  return {
    mode, pairs,
    adjusting: adj.on,
    active: mode !== "original" || pairs.length > 0 || adj.on,
    vector: (rgb, text) => {
      const c = base(rgb, text);
      if (mode === "gray") { const L = luma(adj.rgb(c)); return [L, L, L]; }
      return adj.rgb(c);
    },
    // Couleur CMJN d'origine : réglée en CMJN, sans passer par le RVB, si rien d'autre ne la change.
    vectorCmyk: (cmyk, text) => {
      if (!adj.on || mode === "gray" || mode === "eco") return null;
      const rgb = cmyk2rgb(cmyk);
      const b = base(rgb, text);
      if (b[0] !== rgb[0] || b[1] !== rgb[1] || b[2] !== rgb[2]) return null;
      return adj.cmyk(cmyk);
    },
    // Pixels (images et pages passées en image). En économie d'encre, un pixel sombre
    // isolé (texte, trait fin) est gardé ; dans une grande zone sombre (aplat, fond),
    // il est éclairci. area : noirceur moyenne autour du pixel (0–1).
    pixel: (r, g, b, area = 0) => {
      let c = pairs.length ? remap([r, g, b]) : [r, g, b];
      if (adj.on) c = adj.rgb(c);
      if (mode === "gray") { const L = luma(c); return [L, L, L]; }
      if (mode === "eco") {
        const L = luma(c);
        const keep = L < 0.28 ? 0 : L < 0.4 ? (L - 0.28) / 0.12 : 1;
        const zone = area <= 0.45 ? 0 : area >= 0.7 ? 1 : (area - 0.45) / 0.25;
        const k = Math.max(keep, zone);
        return c.map((v) => 1 - (1 - v) * (1 - s * k));
      }
      return c;
    },
    gray: mode === "gray",
  };
}

// ---------------------------------------------------------------------------
// Réécriture des couleurs d'une page
// ---------------------------------------------------------------------------

function colorOpText(rgb, gray, stroke) {
  if (gray || (rgb[0] === rgb[1] && rgb[1] === rgb[2])) return `${fmt(rgb[0])} ${stroke ? "G" : "g"}`;
  return `${fmt(rgb[0])} ${fmt(rgb[1])} ${fmt(rgb[2])} ${stroke ? "RG" : "rg"}`;
}

/**
 * Réécrit un flux de contenu. Retourne la nouvelle chaîne (latin1) ou null si rien n'a changé.
 * ctx : { tf, res (PDFObject Resources), job } ; lève Fallback si la page doit passer en image.
 */
function rewriteContent(src, ctx) {
  const { tf, job } = ctx;
  const res = ctx.res;
  const needExact = tf.mode === "gray" || tf.mode === "eco" || tf.adjusting;
  const blackText = tf.mode === "blacktext";
  let out = "", last = 0, changed = false;
  const initial = () => ({ cs: DEVICE.DeviceGray, csName: null, rgb: [0, 0, 0], text: "0 g", dirty: false });
  let st = { f: initial(), s: initial() };
  st.s.text = "0 G";
  const stack = [];
  let inBT = false, btRestore = "";
  const csCache = new Map();
  const lookupCs = (name) => {
    if (DEVICE[name]) return DEVICE[name];
    if (csCache.has(name)) return csCache.get(name);
    const o = res?.get?.("ColorSpace")?.get?.(name);
    const cs = o && !o.isNull?.() ? resolveCs(o) : null;
    csCache.set(name, cs);
    return cs;
  };
  const emit = (start, end, text) => { out += src.slice(last, start) + text; last = end; changed = true; };
  const clone = (x) => ({ f: { ...x.f }, s: { ...x.s } });

  lexContent(src, (op, ops, start, end) => {
    const opText = () => src.slice(start, end);
    switch (op) {
      case "q": stack.push(clone(st)); return;
      case "Q": if (stack.length) st = stack.pop(); return;
      case "BI": if (needExact) throw new Fallback("image en ligne"); return;
      case "sh": if (needExact) throw new Fallback("dégradé"); return;
      case "BT": {
        inBT = true; btRestore = "";
        if (blackText) {
          let add = "";
          for (const [k, stroke] of [["f", false], ["s", true]]) {
            const cur = st[k];
            const L = cur.rgb ? luma(cur.rgb) : 0;
            if (L < 0.85 && !(cur.rgb && cur.rgb[0] === 0 && cur.rgb[1] === 0 && cur.rgb[2] === 0)) {
              add += ` ${stroke ? "0 G" : "0 g"}`;
              btRestore += ` ${cur.text}`;
            }
          }
          if (add) emit(start, end, `BT${add}`);
        }
        return;
      }
      case "ET":
        inBT = false;
        if (btRestore) { emit(start, end, `ET${btRestore}`); btRestore = ""; }
        return;
      case "Do": {
        const name = ops[ops.length - 1]?.v;
        if (name) ctx.onXObject(name);
        return;
      }
      case "cs": case "CS": {
        const k = op === "cs" ? "f" : "s";
        const name = ops[ops.length - 1]?.v;
        const cs = lookupCs(name);
        st[k] = { cs, csName: name, rgb: cs && cs.kind !== "pattern" ? toRgb(cs, cs.kind === "cmyk" ? [0, 0, 0, 1] : cs.kind === "sep" ? [1] : [0, 0, 0]) : null, text: opText(), dirty: false };
        if (needExact && (!cs || cs.kind === "pattern")) throw new Fallback(cs ? "motif" : "espace de couleur");
        return;
      }
      case "g": case "G": case "rg": case "RG": case "k": case "K": case "sc": case "scn": case "SC": case "SCN": {
        const stroke = op === "G" || op === "RG" || op === "K" || op === "SC" || op === "SCN";
        const k = stroke ? "s" : "f";
        const nums = ops.filter((o) => o.t === "num").map((o) => o.v);
        const hasName = ops.some((o) => o.t === "name");
        let cs;
        if (op === "g" || op === "G") cs = DEVICE.DeviceGray;
        else if (op === "rg" || op === "RG") cs = DEVICE.DeviceRGB;
        else if (op === "k" || op === "K") cs = DEVICE.DeviceCMYK;
        else cs = st[k].cs;
        const named = !(op === "g" || op === "G" || op === "rg" || op === "RG" || op === "k" || op === "K");
        if (hasName || cs?.kind === "pattern") {
          if (needExact) throw new Fallback("motif");
          st[k] = { ...st[k], rgb: null, text: (st[k].csName ? `/${st[k].csName} ${stroke ? "CS" : "cs"} ` : "") + opText(), dirty: false };
          return;
        }
        const rgb = toRgb(cs, nums);
        const restoreText = named && st[k].csName ? `/${st[k].csName} ${stroke ? "CS" : "cs"} ${opText()}` : opText();
        if (!rgb) {
          if (needExact) throw new Fallback("ton direct");
          st[k] = { ...st[k], rgb: null, text: restoreText };
          return;
        }
        if (cs?.kind === "cmyk" && nums.length === 4 && tf.vectorCmyk) {
          const nc = tf.vectorCmyk(nums, inBT);
          if (nc) {
            emit(start, end, `${nc.map(fmt).join(" ")} ${stroke ? "K" : "k"}`);
            st[k] = { ...st[k], cs: named ? st[k].cs : cs, rgb, text: restoreText, dirty: named };
            return;
          }
        }
        const next = tf.vector(rgb, inBT);
        const same = next[0] === rgb[0] && next[1] === rgb[1] && next[2] === rgb[2];
        let csPrefix = "";
        if (!needExact && same) {
          // Couleur inchangée : si un remplacement précédent a changé l'espace courant, on le rétablit.
          if (named && st[k].dirty && st[k].csName) { emit(start, start, `/${st[k].csName} ${stroke ? "CS" : "cs"} `); st[k].dirty = false; }
          st[k] = { ...st[k], cs, rgb, text: restoreText };
          return;
        }
        emit(start, end, csPrefix + colorOpText(next, tf.gray, stroke));
        st[k] = { ...st[k], cs: named ? st[k].cs : cs, rgb, text: restoreText, dirty: named };
        return;
      }
      default:
    }
  });
  if (!changed) return null;
  return out + src.slice(last);
}

/** Lit tout le contenu d'une page (flux unique ou tableau de flux). */
function pageContent(pageObj) {
  const c = pageObj.get("Contents");
  if (!c || c.isNull?.()) return "";
  // Attention : resolve() d'un flux renvoie son dictionnaire ; on lit le flux sur la référence.
  if (c.isArray()) { let s = ""; for (let i = 0; i < c.length; i++) { const e = c.get(i); if (e.isStream()) s += latin1(e.readStream().asUint8Array()) + "\n"; } return s; }
  return c.isStream() ? latin1(c.readStream().asUint8Array()) : "";
}

/**
 * Noirceur moyenne du voisinage de chaque pixel (rayon en pixels), calculée sur une grille
 * réduite pour rester légère en mémoire. Retourne (x, y) → 0–1.
 */
function areaMap(px, n, nc, stride, w, h, radius) {
  const B = Math.max(1, Math.round(radius / 4));
  const gw = Math.ceil(w / B), gh = Math.ceil(h / B);
  const grid = new Float32Array(gw * gh), cnt = new Uint16Array(gw * gh);
  for (let y = 0; y < h; y++) {
    const row = ((y / B) | 0) * gw;
    for (let x = 0, o = y * stride; x < w; x++, o += n) {
      const L = nc === 1 ? px[o] / 255 : (0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]) / 255;
      const g = row + ((x / B) | 0);
      grid[g] += 1 - L; cnt[g]++;
    }
  }
  const W1 = gw + 1, I = new Float64Array(W1 * (gh + 1));
  for (let y = 0; y < gh; y++) {
    let line = 0;
    for (let x = 0; x < gw; x++) {
      const g = y * gw + x;
      line += cnt[g] ? grid[g] / cnt[g] : 0;
      I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + line;
    }
  }
  const R = Math.max(1, Math.round(radius / B));
  const local = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const x0 = Math.max(0, x - R), x1 = Math.min(gw, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(gh, y + R + 1);
    local[y * gw + x] = (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return (x, y) => local[((y / B) | 0) * gw + ((x / B) | 0)];
}

/** radius : taille (en pixels) au-delà de laquelle une zone sombre est un aplat, pas un trait. */
function transformPixmapInPlace(pix, tf, radius = 0) {
  const px = pix.getPixels(), n = pix.getNumberOfComponents() + (pix.getAlpha?.() ? 1 : 0);
  const stride = pix.getStride(), w = pix.getWidth(), h = pix.getHeight();
  const nc = pix.getNumberOfComponents();
  const area = tf.mode === "eco" ? areaMap(px, n, nc, stride, w, h, radius || Math.max(3, Math.min(w, h) * 0.012)) : null;
  for (let y = 0; y < h; y++) {
    let o = y * stride;
    for (let x = 0; x < w; x++, o += n) {
      const a = area ? area(x, y) : 0;
      if (nc === 1) { const v = tf.pixel(px[o] / 255, px[o] / 255, px[o] / 255, a); px[o] = Math.round(luma(v) * 255); }
      else { const v = tf.pixel(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255, a); px[o] = Math.round(v[0] * 255); px[o + 1] = Math.round(v[1] * 255); px[o + 2] = Math.round(v[2] * 255); }
    }
  }
}

/** Applique les réglages de couleur à un PDFDocument (sur place). Retourne les pages passées en image. */
export function applyColors(mupdf, doc, pageIndices, settings, { dpi = 300 } = {}) {
  const tf = colorTransform(settings);
  const rastered = [];
  if (!tf.active) return { rastered, tf };
  const imgDone = new Map(); // num objet image → nouvelle référence (ou null)
  const formDone = new Set();
  const convertImage = (ref) => {
    const num = ref.isIndirect() ? ref.asIndirect() : -1;
    if (imgDone.has(num)) return imgDone.get(num);
    let result = null;
    const obj = ref.resolve();
    if (!obj.get("ImageMask")?.asBoolean?.() && (tf.gray || tf.mode === "eco" || tf.pairs.length || tf.adjusting)) {
      const img = doc.loadImage(ref);
      const raw = img.toPixmap();
      const pix = raw.convertToColorSpace(tf.gray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, false);
      if (!tf.gray) transformPixmapInPlace(pix, tf);
      const mask = img.getMask();
      const next = new mupdf.Image(pix, mask || undefined);
      result = doc.addImage(next);
      free(next, pix, raw, mask, img);
    }
    imgDone.set(num, result);
    return result;
  };
  const processForm = (ref, inheritedRes, pending) => {
    const num = ref.isIndirect() ? ref.asIndirect() : -1;
    if (formDone.has(num)) return;
    formDone.add(num);
    const form = ref.resolve();
    const fres = form.get("Resources");
    const r = fres && !fres.isNull() ? fres.resolve() : inheritedRes;
    const src = latin1(ref.readStream().asUint8Array());
    const next = rewriteContent(src, { tf, res: r, onXObject: (name) => visitXObject(r, name, pending) });
    if (next != null) pending.push(() => ref.writeStream(toBytes(next)));
  };
  const visitXObject = (res, name, pending) => {
    const dict = res?.get?.("XObject");
    if (!dict || dict.isNull()) return;
    const ref = dict.get(name);
    if (!ref || ref.isNull()) return;
    const obj = ref.resolve();
    const sub = obj.get("Subtype")?.asName?.();
    if (sub === "Image") {
      if (tf.gray || tf.mode === "eco" || tf.adjusting) pending.push(() => { const nr = convertImage(ref); if (nr) dict.put(name, nr); });
    } else if (sub === "Form") processForm(ref, res, pending);
  };

  for (const index of pageIndices) {
    const page = doc.loadPage(index);
    const pageObj = page.getObject();
    const resObj = pageObj.get("Resources");
    const res = resObj && !resObj.isNull() ? resObj.resolve() : null;
    const pending = [];
    try {
      const src = pageContent(pageObj);
      const next = rewriteContent(src, { tf, res, onXObject: (name) => visitXObject(res, name, pending) });
      if (next != null) pending.push(() => {
        const ref = doc.addStream(toBytes(next), doc.newDictionary());
        pageObj.put("Contents", ref);
      });
      for (const fn of pending) fn();
    } catch (error) {
      if (!(error instanceof Fallback)) throw error;
      rasterPage(mupdf, doc, page, pageObj, tf, dpi);
      rastered.push({ page: index, reason: error.message });
    } finally {
      free(page);
    }
  }
  return { rastered, tf };
}

function rasterPage(mupdf, doc, page, pageObj, tf, dpi) {
  const b = page.getBounds();
  const w = b[2] - b[0], h = b[3] - b[1];
  const k = dpi / 72;
  const pix = page.toPixmap([k, 0, 0, k, -b[0] * k, -b[1] * k], tf.gray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, false, true);
  if (!tf.gray) transformPixmapInPlace(pix, tf, (dpi * 2.5) / 25.4); // aplat : plus de 2,5 mm de noir
  const image = new mupdf.Image(pix);
  const ref = doc.addImage(image);
  free(image, pix);
  const xo = doc.newDictionary();
  xo.put("PSImg", ref);
  const res = doc.newDictionary();
  res.put("XObject", xo);
  const box = doc.newArray();
  [0, 0, w, h].forEach((v) => box.push(doc.newReal(v)));
  pageObj.put("MediaBox", box);
  pageObj.put("CropBox", box);
  pageObj.delete("TrimBox"); pageObj.delete("BleedBox"); pageObj.delete("ArtBox");
  pageObj.put("Rotate", doc.newInteger(0));
  pageObj.put("Resources", res);
  pageObj.delete("Annots");
  pageObj.put("Contents", doc.addStream(toBytes(`q ${fmt(w)} 0 0 ${fmt(h)} 0 0 cm /PSImg Do Q`), doc.newDictionary()));
}

/** Couleurs utilisées par le document (pour l'atelier couleur), triées par fréquence. */
export function scanColors(doc, pageIndices, limit = 12) {
  const counts = new Map();
  const tf = { mode: "scan", vector: (rgb, text) => { const hx = hexOf(rgb); const e = counts.get(hx) || { hex: hx, n: 0, text: 0 }; e.n++; if (text) e.text++; counts.set(hx, e); return rgb; }, gray: false };
  const seen = new Set();
  const walk = (src, res) => rewriteContent(src, {
    tf, res, onXObject: (name) => {
      const ref = res?.get?.("XObject")?.get?.(name);
      if (!ref || ref.isNull()) return;
      const num = ref.isIndirect() ? ref.asIndirect() : -1;
      if (seen.has(num)) return;
      seen.add(num);
      const o = ref.resolve();
      if (o.get("Subtype")?.asName?.() !== "Form") return;
      const r = o.get("Resources");
      walk(latin1(ref.readStream().asUint8Array()), r && !r.isNull() ? r.resolve() : res);
    },
  });
  for (const i of pageIndices.slice(0, 60)) {
    try {
      const page = doc.loadPage(i);
      const pageObj = page.getObject();
      const r = pageObj.get("Resources");
      walk(pageContent(pageObj), r && !r.isNull() ? r.resolve() : null);
      free(page);
    } catch { /* page illisible : ignorée */ }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Plan de feuilles (imposition)
// ---------------------------------------------------------------------------

/**
 * sizes : [{w, h}] taille visuelle de chaque page à imprimer (dans l'ordre d'impression).
 * Retourne { sheets: [{ front: slots, back: slots|null, w, h }], duplexEdge }.
 * Un emplacement : { page (index dans sizes) | null, x, y, w, h (cellule, y vers le bas), fit, rotate?, window? }.
 */
export function planSheets(sizes, opts) {
  const { layout = "1", paper = "A4", duplex = true, scale = "fit", margin = 4, poster = 2 } = opts;
  const P = PAPERS[paper] || PAPERS.A4;
  const m = Math.max(0, margin) * MM;
  const first = sizes[0] || { w: P.w, h: P.h };
  const portraitDoc = first.h >= first.w;
  const sheets = [];
  const cells = (W, H, cols, rows, gap) => {
    const cw = (W - 2 * m - gap * (cols - 1)) / cols, ch = (H - 2 * m - gap * (rows - 1)) / rows;
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: m + c * (cw + gap), y: m + r * (ch + gap), w: cw, h: ch });
    return out;
  };
  let duplexEdge = "long";
  if (layout === "1") {
    const list = sizes.map((s, i) => {
      const land = s.w > s.h;
      const W = land ? Math.max(P.w, P.h) : Math.min(P.w, P.h), H = land ? Math.min(P.w, P.h) : Math.max(P.w, P.h);
      return { W, H, slot: { page: i, x: m, y: m, w: W - 2 * m, h: H - 2 * m, fit: scale === "fit", full: { x: 0, y: 0, w: W, h: H } } };
    });
    for (let i = 0; i < list.length; i += duplex ? 2 : 1) {
      const a = list[i], b = duplex ? list[i + 1] : null;
      sheets.push({ w: a.W, h: a.H, front: [a.slot], back: duplex ? (b ? [b.slot] : []) : null });
    }
    // Le sens de retournement vaut pour tout le travail : on suit l’orientation de la majorité des pages
    // (une couverture pivotée seule ne doit pas faire basculer tout le document en bord court).
    const land = sizes.filter((s) => s.w > s.h).length;
    duplexEdge = land * 2 > sizes.length ? "short" : "long";
  } else if (layout === "2" || layout === "4") {
    const per = layout === "2" ? 2 : 4;
    const landSheet = layout === "2" ? portraitDoc : !portraitDoc;
    const W = landSheet ? Math.max(P.w, P.h) : Math.min(P.w, P.h), H = landSheet ? Math.min(P.w, P.h) : Math.max(P.w, P.h);
    const grid = layout === "2" ? (landSheet ? [2, 1] : [1, 2]) : [2, 2];
    const slots = cells(W, H, grid[0], grid[1], 6 * MM);
    const side = (start) => slots.map((c, k) => ({ ...c, page: start + k < sizes.length ? start + k : null, fit: true }));
    for (let i = 0; i < sizes.length; i += per * (duplex ? 2 : 1)) {
      sheets.push({ w: W, h: H, front: side(i), back: duplex ? side(i + per) : null });
    }
    duplexEdge = W > H ? "short" : "long";
  } else if (layout === "booklet") {
    const n = Math.ceil(sizes.length / 4) * 4;
    const W = Math.max(P.w, P.h), H = Math.min(P.w, P.h);
    const half = [{ x: m, y: m, w: W / 2 - m - 3 * MM, h: H - 2 * m }, { x: W / 2 + 3 * MM, y: m, w: W / 2 - m - 3 * MM, h: H - 2 * m }];
    const at = (p, cell, align) => ({ ...cell, page: p < sizes.length ? p : null, fit: true, align });
    for (let s = 0; s < n / 4; s++) {
      // Pages 1-based : recto [n-2s, 2s+1], verso [2s+2, n-2s-1]
      sheets.push({
        w: W, h: H,
        front: [at(n - 1 - 2 * s, half[0], "right"), at(2 * s, half[1], "left")],
        back: [at(2 * s + 1, half[0], "right"), at(n - 2 - 2 * s, half[1], "left")],
      });
    }
    duplexEdge = "short";
  } else if (layout === "poster") {
    // Une page agrandie sur N×N feuilles, avec 8 mm de recouvrement à coller.
    const N = Math.max(2, Math.min(4, poster | 0));
    const s = first;
    const land = s.w > s.h;
    const W = land ? Math.max(P.w, P.h) : Math.min(P.w, P.h), H = land ? Math.min(P.w, P.h) : Math.max(P.w, P.h);
    const ov = 8 * MM;
    const tileW = W - 2 * m, tileH = H - 2 * m;
    const totalW = N * tileW - (N - 1) * ov, totalH = N * tileH - (N - 1) * ov;
    const k = Math.min(totalW / s.w, totalH / s.h);
    const offX = (totalW - s.w * k) / 2, offY = (totalH - s.h * k) / 2;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      sheets.push({
        w: W, h: H, back: null,
        front: [{ page: 0, x: m, y: m, w: tileW, h: tileH, poster: { k, dx: offX - c * (tileW - ov), dy: offY - r * (tileH - ov), row: r, col: c, N, ov } }],
      });
    }
    duplexEdge = null;
  }
  return { sheets, duplexEdge: duplex ? duplexEdge : null };
}

// ---------------------------------------------------------------------------
// Construction du PDF à imprimer
// ---------------------------------------------------------------------------

const enc = (s) => {
  // Texte pour Helvetica (WinAnsi) : Latin-1, le reste remplacé.
  let o = "";
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    const b = c === 0x2019 ? 0x92 : c === 0x2013 ? 0x96 : c === 0x2014 ? 0x97 : c === 0x2026 ? 0x85 : c === 0x201c ? 0x93 : c === 0x201d ? 0x94 : c === 0x2022 ? 0x95 : c < 256 ? c : 63;
    o += b === 40 || b === 41 || b === 92 ? "\\" + String.fromCharCode(b) : b < 32 || b > 126 ? "\\" + b.toString(8).padStart(3, "0") : String.fromCharCode(b);
  }
  return `(${o})`;
};

function formFor(doc, pageObj, cache) {
  const key = pageObj.asIndirect ? pageObj.asIndirect() : null;
  if (key != null && cache.has(key)) return cache.get(key);
  const page = pageObj.resolve();
  const num = (o) => o.asNumber();
  const boxOf = (name) => { let o = page.get(name); if (!o || o.isNull()) return null; o = o.resolve(); return [num(o.get(0)), num(o.get(1)), num(o.get(2)), num(o.get(3))]; };
  const norm = (b) => [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  const media = norm(boxOf("MediaBox") || [0, 0, 595.28, 841.89]);
  let crop = boxOf("CropBox") ? norm(boxOf("CropBox")) : media;
  crop = [Math.max(crop[0], media[0]), Math.max(crop[1], media[1]), Math.min(crop[2], media[2]), Math.min(crop[3], media[3])];
  const rot = ((page.get("Rotate")?.asNumber?.() || 0) % 360 + 360) % 360;
  const [x0, y0, x1, y1] = crop, w = x1 - x0, h = y1 - y0;
  // Matrice : boîte de recadrage → page visuelle (origine en bas à gauche, rotation appliquée).
  const M = rot === 90 ? [0, -1, 1, 0, -y0, x1] : rot === 180 ? [-1, 0, 0, -1, x1, y1] : rot === 270 ? [0, 1, -1, 0, y1, -x0] : [1, 0, 0, 1, -x0, -y0];
  const vw = rot % 180 ? h : w, vh = rot % 180 ? w : h;
  const dict = doc.newDictionary();
  dict.put("Type", doc.newName("XObject"));
  dict.put("Subtype", doc.newName("Form"));
  const bbox = doc.newArray(); crop.forEach((v) => bbox.push(doc.newReal(v)));
  dict.put("BBox", bbox);
  const mat = doc.newArray(); M.forEach((v) => mat.push(doc.newReal(v)));
  dict.put("Matrix", mat);
  const res = page.get("Resources");
  if (res && !res.isNull()) dict.put("Resources", res);
  const group = page.get("Group");
  if (group && !group.isNull()) dict.put("Group", group);
  const ref = doc.addStream(toBytes(pageContent(page)), dict);
  // Boîtes utiles à l'imprimeur, exprimées dans la page visuelle.
  const toVisual = (b) => {
    if (!b) return null;
    const pts = [[b[0], b[1]], [b[2], b[3]], [b[0], b[3]], [b[2], b[1]]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(vw, Math.max(...xs)), Math.min(vh, Math.max(...ys))];
  };
  const out = { ref, w: vw, h: vh, trim: toVisual(boxOf("TrimBox") && norm(boxOf("TrimBox"))), bleed: toVisual(boxOf("BleedBox") && norm(boxOf("BleedBox"))) };
  if (key != null) cache.set(key, out);
  return out;
}

const fmtMm = (v) => String(Math.round(v * 10) / 10).replace(".", ",");

const box = (doc, b) => { const a = doc.newArray(); b.forEach((v) => a.push(doc.newReal(v))); return a; };

/** Ligne de traits de coupe et de repères autour d'une zone (coordonnées PDF, y vers le haut). */
function proMarks({ trim, bleed, W, H, info, colorBar }) {
  const [tx0, ty0, tx1, ty1] = trim;
  const off = Math.max(bleed, 0) + 3 * MM, len = 6 * MM;
  let s = "q 0.25 w 1 1 1 1 K\n"; // couleur de repérage : 100 % de chaque encre
  for (const [x, y, sx, sy] of [[tx0, ty0, -1, -1], [tx1, ty0, 1, -1], [tx0, ty1, -1, 1], [tx1, ty1, 1, 1]]) {
    s += `${fmt(x + sx * off)} ${fmt(y)} m ${fmt(x + sx * (off + len))} ${fmt(y)} l S\n`;
    s += `${fmt(x)} ${fmt(y + sy * off)} m ${fmt(x)} ${fmt(y + sy * (off + len))} l S\n`;
  }
  // Repères de repérage (cibles) au milieu de chaque côté
  const target = (cx, cy) => {
    const r = 2.6 * MM;
    const k = 0.5523 * r;
    return `${fmt(cx + r)} ${fmt(cy)} m ${fmt(cx + r)} ${fmt(cy + k)} ${fmt(cx + k)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)} c ${fmt(cx - k)} ${fmt(cy + r)} ${fmt(cx - r)} ${fmt(cy + k)} ${fmt(cx - r)} ${fmt(cy)} c ${fmt(cx - r)} ${fmt(cy - k)} ${fmt(cx - k)} ${fmt(cy - r)} ${fmt(cx)} ${fmt(cy - r)} c ${fmt(cx + k)} ${fmt(cy - r)} ${fmt(cx + r)} ${fmt(cy - k)} ${fmt(cx + r)} ${fmt(cy)} c S\n`
      + `${fmt(cx - r * 1.6)} ${fmt(cy)} m ${fmt(cx + r * 1.6)} ${fmt(cy)} l S ${fmt(cx)} ${fmt(cy - r * 1.6)} m ${fmt(cx)} ${fmt(cy + r * 1.6)} l S\n`;
  };
  const d = off + len / 2 + 1 * MM;
  s += target((tx0 + tx1) / 2, ty1 + d) + target((tx0 + tx1) / 2, ty0 - d) + target(tx0 - d, (ty0 + ty1) / 2) + target(tx1 + d, (ty0 + ty1) / 2);
  s += "Q\n";
  if (colorBar) {
    // Gamme de contrôle : C, M, J, N, puis N 75/50/25 %, et les trichromies R, V, B.
    const patches = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0, 0.75], [0, 0, 0, 0.5], [0, 0, 0, 0.25], [0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 0]];
    const pw = 5 * MM, ph = 4 * MM;
    const x0 = (tx0 + tx1) / 2 + 14 * MM, y0 = Math.min(H - ph - 2 * MM, ty1 + off + 1 * MM);
    patches.forEach((c, i) => { s += `${c.map(fmt).join(" ")} k ${fmt(x0 + i * pw)} ${fmt(y0)} ${fmt(pw)} ${fmt(ph)} re f\n`; });
  }
  if (info) s += `q 0 0 0 1 k BT /PSF 6 Tf ${fmt(tx0)} ${fmt(Math.max(2 * MM, ty0 - off - len - 3 * MM))} Td ${enc(info)} Tj ET Q\n`;
  return s;
}

/**
 * Construit le PDF à imprimer.
 * opts : { pages (indices), layout, paper, duplex (bool), scale ("fit"|"actual"), profile, color, destination ("printer"|"pro"),
 *          pro: { marks, colorBar, info, bleed (mm) }, name, manual: "front"|"back"|null, poster }
 * Retourne { bytes, sheets, sides, duplexEdge, rastered, warnings, sheetSizes }.
 */
export function buildPrintPdf(mupdf, srcBytes, opts) {
  const docs = [];
  try { return buildInner(mupdf, srcBytes, opts, docs); } finally { free(...docs.reverse()); }
}

/**
 * Rotation de chaque page (degrés, sens horaire) : rotation globale, puis page par page
 * (opts.rotatePages = { index: degrés }), et en mode « auto », les pages couchées
 * d'une mise en page à plusieurs sont tournées pour remplir leur case.
 */
export function rotationPlan(src, pages, opts = {}) {
  const map = new Map();
  const glob = Number(opts.rotation) || 0;
  const per = opts.rotatePages || {};
  const sizeOf = (i) => {
    const p = src.loadPage(i);
    try { const b = p.getBounds(); const r = ((glob + (Number(per[i]) || 0)) % 180 + 180) % 180; return r === 90 ? [b[3] - b[1], b[2] - b[0]] : [b[2] - b[0], b[3] - b[1]]; } finally { free(p); }
  };
  let target = null;
  if (opts.rotation === "auto" && opts.destination !== "pro") {
    if (opts.layout === "booklet") target = "portrait";
    else if (opts.layout === "2" || opts.layout === "4") { const [w, h] = sizeOf(pages[0]); target = w > h ? "landscape" : "portrait"; }
  }
  for (const i of new Set(pages)) {
    let d = glob + (Number(per[i]) || 0);
    if (target) { const [w, h] = sizeOf(i); if ((w > h) !== (target === "landscape") && Math.abs(w - h) > 1) d += 90; }
    d = ((d % 360) + 360) % 360;
    if (d) map.set(i, d);
  }
  return map;
}

function buildInner(mupdf, srcBytes, opts, docs) {
  const profile = { ...DEFAULT_PROFILE, ...(opts.profile || {}) };
  const warnings = [];
  const opened = mupdf.Document.openDocument(srcBytes, "application/pdf");
  docs.push(opened);
  const src = opened.asPDF();
  if (!src) throw new Error("Ce document n’est pas un PDF.");
  if (opened.needsPassword() && !(opts.password && opened.authenticatePassword(opts.password))) throw new Error("Ce PDF est protégé par un mot de passe.");
  const count = src.countPages();
  const pages = (opts.pages || Array.from({ length: count }, (_, i) => i)).filter((i) => i >= 0 && i < count);
  if (!pages.length) throw new Error("Aucune page à imprimer.");
  for (const [i, d] of rotationPlan(src, pages, opts)) {
    const po = src.findPage(i);
    const cur = po.getInheritable("Rotate");
    const r0 = cur && !cur.isNull() ? cur.asNumber() : 0;
    po.put("Rotate", src.newInteger((((r0 + d) % 360) + 360) % 360));
  }
  try { src.bake(true, true); } catch { /* rien à aplatir */ }
  const { rastered } = applyColors(mupdf, src, [...new Set(pages)], opts.color || {}, { dpi: opts.dpi || 300 });
  if (rastered.length) warnings.push(`${rastered.length} page(s) contiennent des dégradés ou des motifs : elles sont converties en image 300 dpi pour appliquer les couleurs.`);

  const out = new mupdf.PDFDocument();
  docs.push(out);
  // Pages source copiées dans le document de sortie, puis transformées en formulaires.
  const forms = [];
  const formCache = new Map();
  const graftMap = out.newGraftMap();
  const pageRefs = new Map();
  for (const i of pages) {
    if (!pageRefs.has(i)) {
      graftMap.graftPage(-1, src, i);
      pageRefs.set(i, out.findPage(out.countPages() - 1));
    }
    forms.push(formFor(out, pageRefs.get(i), formCache));
  }
  const tempPages = out.countPages();

  const pro = opts.destination === "pro";
  const sheetsOut = [];
  const sides = [];
  let duplexEdge = null;
  const fontRes = () => {
    const f = out.newDictionary();
    f.put("Type", out.newName("Font")); f.put("Subtype", out.newName("Type1")); f.put("BaseFont", out.newName("Helvetica")); f.put("Encoding", out.newName("WinAnsiEncoding"));
    const fonts = out.newDictionary(); fonts.put("PSF", out.addObject(f));
    return fonts;
  };
  const addSheet = (W, H, content, used, boxes) => {
    const res = out.newDictionary();
    const xo = out.newDictionary();
    for (const k of used) xo.put(`P${k}`, forms[k].ref);
    res.put("XObject", xo);
    res.put("Font", fontRes());
    const pageObj = out.addPage([0, 0, W, H], 0, res, toBytes(content));
    if (boxes?.trim) pageObj.put("TrimBox", box(out, boxes.trim));
    if (boxes?.bleed) pageObj.put("BleedBox", box(out, boxes.bleed));
    out.insertPage(-1, pageObj);
  };

  if (pro) {
    // Imprimeur : une page par feuille, au format fini + marges de repères.
    forms.forEach((f, k) => {
      const trim = f.trim || [0, 0, f.w, f.h];
      const bleedBox = f.bleed || null;
      const autoBleed = !bleedBox && !f.trim ? Math.max(0, Math.min(10, Number(opts.pro?.autoBleed) || 0)) * MM : 0;
      const b = bleedBox ? Math.max(trim[0] - bleedBox[0], trim[1] - bleedBox[1], bleedBox[2] - trim[2], bleedBox[3] - trim[3], 0) : autoBleed;
      if (!bleedBox && !autoBleed && k === 0) warnings.push("Ce PDF n’a pas de fond perdu : les couleurs qui touchent le bord risquent un liseré blanc après la coupe.");
      if (autoBleed && k === 0) warnings.push(`Fond perdu de ${fmtMm(autoBleed / MM)} mm ajouté par effet miroir autour de chaque page.`);
      const slug = b + 16 * MM;
      const tw = trim[2] - trim[0], th = trim[3] - trim[1];
      const W = tw + 2 * slug, H = th + 2 * slug;
      const ox = slug - trim[0], oy = slug - trim[1];
      const clip = bleedBox ? [bleedBox[0] + ox, bleedBox[1] + oy, bleedBox[2] - bleedBox[0], bleedBox[3] - bleedBox[1]] : [slug - b, slug - b, tw + 2 * b, th + 2 * b];
      let c = `q ${clip.map(fmt).join(" ")} re W n 1 0 0 1 ${fmt(ox)} ${fmt(oy)} cm /P${k} Do Q\n`;
      if (autoBleed) {
        // Bandes de fond perdu : le bord de la page reflété comme dans un miroir (côtés et coins).
        const span = (s, size) => (s < 0 ? [-b, b] : s > 0 ? [size, b] : [0, size]);
        for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) {
          if (!sx && !sy) continue;
          const [x0, w0] = span(sx, tw), [y0, h0] = span(sy, th);
          const a = sx ? -1 : 1, d = sy ? -1 : 1, e = sx > 0 ? 2 * tw : 0, g = sy > 0 ? 2 * th : 0;
          c += `q ${fmt(slug + x0)} ${fmt(slug + y0)} ${fmt(w0)} ${fmt(h0)} re W n 1 0 0 1 ${fmt(slug)} ${fmt(slug)} cm ${a} 0 0 ${d} ${fmt(e)} ${fmt(g)} cm /P${k} Do Q\n`;
        }
      }
      const trimOut = [slug, slug, slug + tw, slug + th];
      if (opts.pro?.marks !== false) c += proMarks({ trim: trimOut, bleed: b, W, H, colorBar: opts.pro?.colorBar !== false, info: opts.pro?.info !== false ? `${opts.name || "Document"}  ·  page ${pages[k] + 1}  ·  ${Math.round(tw / MM)} × ${Math.round(th / MM)} mm  ·  ${new Date().toLocaleDateString("fr-FR")}` : "" });
      addSheet(W, H, c, [k], { trim: trimOut, bleed: [slug - b, slug - b, slug + tw + b, slug + th + b] });
      sheetsOut.push({ w: W, h: H });
      sides.push({ sheet: k, side: "front", w: W, h: H, pages: [pages[k]] });
    });
  } else {
    const plan = planSheets(forms.map((f) => ({ w: f.w, h: f.h })), {
      layout: opts.layout, paper: opts.paper, duplex: opts.duplex && opts.layout !== "poster", scale: opts.scale, margin: profile.margin, poster: opts.poster,
    });
    duplexEdge = plan.duplexEdge;
    const renderSide = (sheet, slots, back) => {
      const { w: W, h: H } = sheet;
      let c = "";
      const used = [];
      // Correction du verso (calibrée sur des feuilles en portrait), et rotation du recto verso manuel.
      if (back && H >= W && (profile.versoX || profile.versoY)) c += `1 0 0 1 ${fmt(profile.versoX * MM)} ${fmt(-profile.versoY * MM)} cm\n`;
      if (back && profile.duplex === "manual" && profile.manualRotate) c += `-1 0 0 -1 ${fmt(W)} ${fmt(H)} cm\n`;
      for (const slot of slots) {
        if (slot.page == null) continue;
        const f = forms[slot.page];
        used.push(slot.page);
        // Cellule en coordonnées PDF (y vers le haut)
        const cx = slot.x, cy = H - slot.y - slot.h;
        if (slot.poster) {
          const { k, dx, dy, row, col, N } = slot.poster;
          // dy est mesuré depuis le haut : conversion en repère PDF.
          const ty = cy + slot.h - (dy + f.h * k);
          c += `q ${fmt(cx)} ${fmt(cy)} ${fmt(slot.w)} ${fmt(slot.h)} re W n ${fmt(k)} 0 0 ${fmt(k)} ${fmt(cx + dx)} ${fmt(ty)} cm /P${slot.page} Do Q\n`;
          c += `q 0.3 w 0.6 G [2 2] 0 d ${fmt(cx)} ${fmt(cy)} ${fmt(slot.w)} ${fmt(slot.h)} re S Q\n`;
          c += `q 0.45 g BT /PSF 7 Tf ${fmt(cx + 2)} ${fmt(cy + 3)} Td ${enc(`${String.fromCharCode(65 + row)}${col + 1} / ${N}×${N} — recouvrement 8 mm`)} Tj ET Q\n`;
          continue;
        }
        let k;
        const fit = slot.fit;
        if (fit) k = Math.min(slot.w / f.w, slot.h / f.h);
        else k = 1;
        const pw = f.w * k, ph = f.h * k;
        let x = cx + (slot.w - pw) / 2;
        if (slot.align === "left") x = cx;
        if (slot.align === "right") x = cx + slot.w - pw;
        const y = cy + (slot.h - ph) / 2;
        const area = !fit && slot.full ? slot.full : slot;
        const ay = H - area.y - area.h;
        c += `q ${fmt(area.x)} ${fmt(ay)} ${fmt(area.w)} ${fmt(area.h)} re W n ${fmt(k)} 0 0 ${fmt(k)} ${fmt(x)} ${fmt(y)} cm /P${slot.page} Do Q\n`;
      }
      if (!fit0(slots) && opts.layout === "1" && slots[0]?.page != null) {
        const f = forms[slots[0].page];
        if (f.w > W - 2 * profile.margin * MM + 0.5 || f.h > H - 2 * profile.margin * MM + 0.5) warnFit = true;
      }
      return { content: `q\n${c}Q\n`, used };
    };
    let warnFit = false;
    const fit0 = (slots) => slots.every((s) => s.fit);
    const manual = opts.duplex && profile.duplex === "manual" && opts.layout !== "poster";
    const list = [];
    plan.sheets.forEach((sheet, si) => {
      list.push({ si, side: "front", sheet, slots: sheet.front });
      if (sheet.back) list.push({ si, side: "back", sheet, slots: sheet.back });
    });
    // Copies assemblées : le jeu complet est répété (chaque copie commence sur une nouvelle feuille).
    const copies = Math.max(1, Math.min(99, Math.round(Number(opts.copies) || 1)));
    let chosen = [];
    for (let c = 0; c < copies; c++) chosen.push(...list);
    if (manual && opts.manual === "front") chosen = chosen.filter((s) => s.side === "front");
    if (manual && opts.manual === "back") {
      chosen = chosen.filter((s) => s.side === "back");
      if (profile.manualReverse) chosen = chosen.reverse();
    }
    for (const s of chosen) {
      const r = renderSide(s.sheet, s.slots, s.side === "back");
      addSheet(s.sheet.w, s.sheet.h, r.content, r.used);
      sides.push({ sheet: s.si, side: s.side, w: s.sheet.w, h: s.sheet.h, pages: s.slots.filter((sl) => sl.page != null).map((sl) => pages[sl.page]) });
    }
    for (let c = 0; c < copies; c++) plan.sheets.forEach((s) => sheetsOut.push({ w: s.w, h: s.h }));
    if (warnFit) warnings.push("En taille réelle, certaines pages dépassent la zone imprimable : leurs bords seront coupés. Choisissez « Adapter » pour tout garder.");
    if (opts.layout === "booklet" && !opts.duplex) warnings.push("Un livret s’imprime en recto verso : activez-le pour obtenir les bonnes pages au dos.");
  }

  // Les pages copiées ne servent plus qu'à travers leurs formulaires.
  for (let i = 0; i < tempPages; i++) out.deletePage(0);

  // Préférences d'impression lues par Acrobat et la plupart des lecteurs PDF.
  const root = out.getTrailer().get("Root");
  const vp = out.newDictionary();
  vp.put("PrintScaling", out.newName("None"));
  vp.put("Duplex", out.newName(duplexEdge === "short" ? "DuplexFlipShortEdge" : duplexEdge === "long" && !opts.manual ? "DuplexFlipLongEdge" : "Simplex"));
  vp.put("PickTrayByPDFSize", out.newBoolean ? out.newBoolean(true) : out.newName("true"));
  root.put("ViewerPreferences", vp);
  if (opts.embed) putSettings(out, opts.embed);
  try { out.setMetaData("info:Title", `${opts.name || "Document"} — impression`); out.setMetaData("info:Creator", "PDF Studio"); } catch { /* facultatif */ }
  const buf = out.saveToBuffer("garbage=compact,compress");
  const bytes = buf.asUint8Array().slice();
  free(buf);
  return { bytes, sheets: sheetsOut.length, sides, duplexEdge, rastered, warnings, sheetSizes: sheetsOut };
}

// ---------------------------------------------------------------------------
// Estimation de l'encre et du coût
// ---------------------------------------------------------------------------

/** Couverture d'encre moyenne de chaque face (0–1), mesurée sur un rendu à 20 dpi. */
export function inkCoverage(mupdf, doc, { dpi = 20, limit = 80 } = {}) {
  const k = dpi / 72, out = [];
  const n = Math.min(doc.countPages(), limit);
  for (let i = 0; i < n; i++) {
    const page = doc.loadPage(i);
    const pix = page.toPixmap([k, 0, 0, k, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
    const px = pix.getPixels(), nc = pix.getNumberOfComponents(), stride = pix.getStride();
    let ink = 0, color = 0, cnt = 0;
    for (let y = 0; y < pix.getHeight(); y++) for (let x = 0, o = y * stride; x < pix.getWidth(); x++, o += nc) {
      const r = px[o] / 255, g = px[o + 1] / 255, b = px[o + 2] / 255;
      const K = 1 - Math.max(r, g, b);
      const C = (1 - r - K) / (1 - K || 1), M = (1 - g - K) / (1 - K || 1), Y = (1 - b - K) / (1 - K || 1);
      // Encre déposée : le noir, plus les couleurs sous le noir (0 = blanc, 1 = aplat noir plein).
      ink += K + (1 - K) * (C + M + Y) / 3; color += (1 - K) * (C + M + Y) / 3; cnt++;
    }
    out.push({ ink: ink / cnt, color: color / cnt });
    free(pix, page);
  }
  return out;
}

/**
 * Coût : feuilles × prix du papier + encre (prix d'une page à 5 % × couverture / 5 %).
 * average : couverture moyenne d'une face (0–1), sides : nombre de faces imprimées.
 */
export function estimateCost(profile, { sheets, sides, average }) {
  const p = { ...DEFAULT_PROFILE, ...profile };
  const paper = sheets * (Number(p.paperCost) || 0);
  const ink = (Number(p.inkCost) || 0) * sides * (average / 0.05);
  return { paper, ink, total: paper + ink, known: !!(Number(p.paperCost) || Number(p.inkCost)) };
}

/** Teinte d'aperçu de chaque encre (plaques séparées). */
const INK_TINT = { c: [0, 174, 239], m: [236, 0, 140], y: [255, 242, 0], k: [35, 31, 32] };

/**
 * Rend une face du PDF à imprimer en PNG (aperçu), largeur en pixels.
 * view : "color" (par défaut), "c" | "m" | "y" | "k" (une seule plaque d'encre),
 * ou "tac" (encre totale : plus c'est sombre, plus il y a d'encre ; en rouge au-delà de la limite).
 */
export function renderSidePng(mupdf, doc, index, width = 520, view = "color", tacLimit = 300) {
  const page = doc.loadPage(index);
  try {
    const b = page.getBounds();
    const k = width / Math.max(1, b[2] - b[0]);
    const m = [k, 0, 0, k, -b[0] * k, -b[1] * k];
    if (!view || view === "color" || !(view in INK_TINT || view === "tac")) {
      const pix = page.toPixmap(m, mupdf.ColorSpace.DeviceRGB, false, true);
      const png = pix.asPNG().slice();
      free(pix);
      return png;
    }
    const cmyk = page.toPixmap(m, mupdf.ColorSpace.DeviceCMYK, false, true);
    const w = cmyk.getWidth(), h = cmyk.getHeight();
    const rgb = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
    try {
      // Les vues sur la mémoire WebAssembly sont prises après les deux allocations.
      const src = cmyk.getPixels(), ss = cmyk.getStride(), dst = rgb.getPixels(), ds = rgb.getStride();
      const ch = { c: 0, m: 1, y: 2, k: 3 }[view];
      const tint = INK_TINT[view];
      const over = tacLimit * 255 / 100;
      for (let y = 0; y < h; y++) {
        for (let x = 0, o = y * ss, p = y * ds; x < w; x++, o += 4, p += 3) {
          if (view === "tac") {
            const sum = src[o] + src[o + 1] + src[o + 2] + src[o + 3];
            if (sum > over) { dst[p] = 230; dst[p + 1] = 30; dst[p + 2] = 45; continue; }
            const g = 255 - sum / 4;
            dst[p] = g; dst[p + 1] = g; dst[p + 2] = g;
          } else {
            const v = src[o + ch] / 255;
            dst[p] = 255 - v * (255 - tint[0]); dst[p + 1] = 255 - v * (255 - tint[1]); dst[p + 2] = 255 - v * (255 - tint[2]);
          }
        }
      }
      return rgb.asPNG().slice();
    } finally { free(rgb, cmyk); }
  } finally { free(page); }
}

// ---------------------------------------------------------------------------
// Réglages d'impression intégrés au PDF (pour réimprimer à l'identique)
// ---------------------------------------------------------------------------

const SETTINGS_KEY = "PDFStudioPrint";
const ADJUST_KEYS = Object.keys(NEUTRAL_ADJUST);

/** Ne garde que les réglages connus, aux bonnes valeurs (un PDF reçu n'est pas digne de confiance). */
export function sanitizeSettings(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const out = {};
  const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
  if (typeof s.name === "string") out.name = s.name.slice(0, 60);
  if (LAYOUTS.includes(s.layout)) out.layout = s.layout;
  if (typeof s.paper === "string" && s.paper in PAPERS) out.paper = s.paper;
  if (typeof s.duplex === "boolean") out.duplex = s.duplex;
  if (s.scale === "fit" || s.scale === "actual") out.scale = s.scale;
  if (s.dest === "printer" || s.dest === "pro") out.dest = s.dest;
  if ([2, 3, 4].includes(s.poster)) out.poster = s.poster;
  if (s.rotation === "auto" || [0, 90, 180, 270].includes(s.rotation)) out.rotation = s.rotation;
  if (s.rotatePages && typeof s.rotatePages === "object") {
    out.rotatePages = {};
    for (const [i, d] of Object.entries(s.rotatePages).slice(0, 2000)) if (/^\d+$/.test(i) && [90, 180, 270].includes(d)) out.rotatePages[i] = d;
  }
  if (s.color && typeof s.color === "object") {
    const c = {};
    if (COLOR_MODES.includes(s.color.mode)) c.mode = s.color.mode;
    const st = num(s.color.strength, 0, 1); if (st != null) c.strength = st;
    if (Array.isArray(s.color.map)) c.map = s.color.map.filter((p) => p && rgbOf(p.from) && rgbOf(p.to)).slice(0, 24).map((p) => ({ from: hexOf(rgbOf(p.from)), to: hexOf(rgbOf(p.to)) }));
    if (s.color.adjust && typeof s.color.adjust === "object") {
      c.adjust = {};
      for (const key of ADJUST_KEYS) c.adjust[key] = Math.round(num(s.color.adjust[key], -100, 100) ?? 0);
    }
    out.color = c;
  }
  if (s.pro && typeof s.pro === "object") {
    out.pro = {};
    for (const key of ["marks", "colorBar", "info"]) if (typeof s.pro[key] === "boolean") out.pro[key] = s.pro[key];
    const ab = num(s.pro.autoBleed, 0, 10); if (ab != null) out.pro.autoBleed = ab;
  }
  return out;
}

function putSettings(doc, settings) {
  const clean = sanitizeSettings(settings);
  if (!clean) return;
  const json = JSON.stringify({ v: 1, app: "PDF Studio", ...clean });
  const dict = doc.newDictionary();
  dict.put("Subtype", doc.newName("JSON"));
  const ref = doc.addStream(new TextEncoder().encode(json), dict);
  doc.getTrailer().get("Root").put(SETTINGS_KEY, ref);
}

function openPdf(mupdf, bytes, password) {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  if (doc.needsPassword() && !(password && doc.authenticatePassword(password))) { doc.destroy(); throw new Error("Ce PDF est protégé par un mot de passe."); }
  return doc;
}

/** Réglages d'impression enregistrés dans un PDF par PDF Studio, ou null. */
export function readPrintSettings(mupdf, bytes, password = null) {
  let doc;
  try {
    doc = openPdf(mupdf, bytes, password);
    const pdf = doc.asPDF();
    const ref = pdf?.getTrailer().get("Root").get(SETTINGS_KEY);
    if (!ref || ref.isNull() || !ref.isStream()) return null;
    const data = JSON.parse(new TextDecoder().decode(ref.readStream().asUint8Array()));
    return data?.app === "PDF Studio" ? sanitizeSettings(data) : null;
  } catch { return null; } finally { doc?.destroy(); }
}

/** Le PDF d'origine, inchangé, avec les réglages d'impression joints (ajout en fin de fichier). */
export function embedPrintSettings(mupdf, bytes, settings, password = null) {
  const doc = openPdf(mupdf, bytes, password);
  try {
    const pdf = doc.asPDF();
    if (!pdf) throw new Error("Ce document n’est pas un PDF.");
    putSettings(pdf, settings);
    let buf;
    try { buf = pdf.saveToBuffer("incremental"); } catch { buf = pdf.saveToBuffer("garbage=compact,compress"); }
    const out = buf.asUint8Array().slice();
    free(buf);
    return out;
  } finally { doc.destroy(); }
}

// ---------------------------------------------------------------------------
// Contrôle avant impression (prépresse)
// ---------------------------------------------------------------------------

const PROCESS_INKS = new Set(["Cyan", "Magenta", "Yellow", "Black", "All", "None"]);

/**
 * Vérifie un PDF comme le ferait un imprimeur : polices, résolution des images, encre totale,
 * couleurs RVB et tons directs, marges de sécurité, formats, fond perdu.
 * Retourne { items: [{ level: "ok"|"info"|"warn"|"error", text, pages: [numéros] }], checked, total }.
 */
export function preflight(mupdf, bytes, { password = null, pages: sel = null, limit = 40, minPpi = 150, tacLimit = 300, safe = 3 } = {}) {
  const doc = openPdf(mupdf, bytes, password);
  try {
    const pdf = doc.asPDF();
    if (!pdf) throw new Error("Ce document n’est pas un PDF.");
    const total = doc.countPages();
    const all = sel?.length ? [...new Set(sel)].filter((i) => i >= 0 && i < total) : Array.from({ length: total }, (_, i) => i);
    const idx = all.slice(0, limit);
    const items = [];
    const add = (level, text, pages = []) => items.push({ level, text, pages: [...new Set(pages)].sort((a, b) => a - b).slice(0, 12).map((i) => i + 1) });

    const missing = new Map(), embedded = new Set(), spot = new Set(), rgbPages = new Set();
    const lowImg = [], nearEdge = [], tacPages = [];
    let minPpiSeen = Infinity, tacMax = 0, bleedMin = Infinity, noBleed = [];
    const sizes = new Map();
    const seen = new Set();

    const fontsOf = (res, pi) => {
      const F = res.get("Font");
      if (!F || F.isNull()) return;
      F.resolve().forEach((ref) => {
        const key = ref.isIndirect() ? ref.asIndirect() : null;
        if (key != null) { if (seen.has("f" + key)) return; seen.add("f" + key); }
        const f = ref.resolve();
        const sub = f.get("Subtype")?.asName?.();
        if (sub === "Type3") return;
        const base = f.get("BaseFont");
        const name = (base && !base.isNull() ? base.asName() : "?").replace(/^[A-Z]{6}\+/, "");
        let fd = f.get("FontDescriptor");
        if (sub === "Type0") { const d = f.get("DescendantFonts"); if (d && !d.isNull()) fd = d.resolve().get(0).resolve().get("FontDescriptor"); }
        const r = fd && !fd.isNull() ? fd.resolve() : null;
        const ok = !!r && ["FontFile", "FontFile2", "FontFile3"].some((k) => { const v = r.get(k); return v && !v.isNull(); });
        if (ok) embedded.add(name);
        else { const p = missing.get(name) || []; p.push(pi); missing.set(name, p); }
      });
    };
    const csOf = (name, res) => {
      if (DEVICE[name]) return DEVICE[name];
      const d = res?.get?.("ColorSpace");
      const v = d && !d.isNull() ? d.resolve().get(name) : null;
      return v && !v.isNull() ? resolveCs(v) : null;
    };
    const scan = (content, res, pi, depth = 0) => {
      if (res) fontsOf(res, pi);
      lexContent(content, (op, ops) => {
        if (op === "rg" || op === "RG") rgbPages.add(pi);
        else if ((op === "cs" || op === "CS") && ops[0]?.t === "name") {
          const cs = csOf(ops[0].v, res);
          if (cs?.kind === "rgb") rgbPages.add(pi);
          if (cs?.kind === "sep") cs.names.forEach((n) => { if (!PROCESS_INKS.has(n)) spot.add(n); });
        } else if (op === "Do" && ops[0]?.t === "name" && depth < 6) {
          const ref = res?.get?.("XObject")?.get?.(ops[0].v);
          if (!ref || ref.isNull()) return;
          const num = ref.isIndirect() ? ref.asIndirect() : null;
          if (num != null) { if (seen.has("x" + num)) return; seen.add("x" + num); }
          const o = ref.resolve();
          if (o.get("Subtype")?.asName?.() !== "Form" || !ref.isStream()) return;
          const r = o.get("Resources");
          scan(latin1(ref.readStream().asUint8Array()), r && !r.isNull() ? r.resolve() : res, pi, depth + 1);
        }
      });
    };

    const tk = 15 / 72;
    for (const i of idx) {
      const page = doc.loadPage(i);
      try {
        const pageObj = page.getObject();
        const b = page.getBounds();
        const pw = b[2] - b[0], ph = b[3] - b[1];
        const key = `${Math.round(pw / MM)} × ${Math.round(ph / MM)} mm`;
        sizes.set(key, (sizes.get(key) || 0) + 1);
        // Formats de coupe et fond perdu (repère MuPDF : origine en haut à gauche).
        const arr = (o) => { const v = pageObj.getInheritable ? pageObj.getInheritable(o) : pageObj.get(o); if (!v || v.isNull() || !v.isArray()) return null; const a = []; for (let k = 0; k < 4; k++) a.push(v.get(k).asNumber()); return [Math.min(a[0], a[2]), Math.min(a[1], a[3]), Math.max(a[0], a[2]), Math.max(a[1], a[3])]; };
        const rot = (() => { const r = pageObj.getInheritable("Rotate"); return r && !r.isNull() ? ((r.asNumber() % 360) + 360) % 360 : 0; })();
        const crop = arr("CropBox") || arr("MediaBox");
        const trimPdf = arr("TrimBox"), bleedPdf = arr("BleedBox");
        let trim = [b[0], b[1], b[2], b[3]];
        if (trimPdf && crop && rot === 0) trim = [b[0] + trimPdf[0] - crop[0], b[1] + crop[3] - trimPdf[3], b[0] + trimPdf[2] - crop[0], b[1] + crop[3] - trimPdf[1]];
        if (trimPdf && bleedPdf) {
          const bl = Math.min(trimPdf[0] - bleedPdf[0], trimPdf[1] - bleedPdf[1], bleedPdf[2] - trimPdf[2], bleedPdf[3] - trimPdf[3]);
          if (bl > 0.5) bleedMin = Math.min(bleedMin, bl); else noBleed.push(i);
        } else noBleed.push(i);

        // Contenu : polices, RVB, tons directs.
        const r = pageObj.get("Resources");
        const res = r && !r.isNull() ? r.resolve() : null;
        try { scan(pageContent(pageObj), res, i); } catch { /* contenu illisible : ignoré */ }

        // Texte proche du bord de coupe, images (résolution effective, RVB).
        const st = page.toStructuredText("preserve-images");
        try {
          const s = safe * MM;
          let near = false;
          st.walk({
            beginLine(bb) {
              if (near || bb[2] - bb[0] < 1) return;
              if (bb[2] < trim[0] || bb[0] > trim[2] || bb[3] < trim[1] || bb[1] > trim[3]) return; // hors page
              if (bb[0] < trim[0] + s || bb[2] > trim[2] - s || bb[1] < trim[1] + s || bb[3] > trim[3] - s) near = true;
            },
            onImageBlock(bb, _m, image) {
              try {
                const w = (bb[2] - bb[0]) / 72, hh = (bb[3] - bb[1]) / 72;
                if (w * 72 < 24 || hh * 72 < 24) return; // pictogrammes
                const ppi = Math.min(image.getWidth() / w, image.getHeight() / hh);
                minPpiSeen = Math.min(minPpiSeen, ppi);
                if (ppi < minPpi) lowImg.push(i);
                if (image.getColorSpace()?.isRGB?.()) rgbPages.add(i);
              } finally { free(image); }
            },
          });
          if (near) nearEdge.push(i);
        } finally { free(st); }

        // Encre totale (CMJN, rendu basse résolution : moyenne sur ~1,7 mm).
        const pix = page.toPixmap([tk, 0, 0, tk, 0, 0], mupdf.ColorSpace.DeviceCMYK, false, true);
        try {
          const px = pix.getPixels(), stride = pix.getStride(), W = pix.getWidth(), H = pix.getHeight();
          let over = 0, maxHere = 0;
          for (let y = 0; y < H; y++) for (let x = 0, o = y * stride; x < W; x++, o += 4) {
            const sum = (px[o] + px[o + 1] + px[o + 2] + px[o + 3]) / 2.55;
            if (sum > maxHere) maxHere = sum;
            if (sum > tacLimit) over++;
          }
          tacMax = Math.max(tacMax, maxHere);
          if (over > 0) tacPages.push(i);
        } finally { free(pix); }
      } finally { free(page); }
    }

    // Rapport, du plus grave au plus anodin dans chaque rubrique.
    if (missing.size) add("error", `Polices non incorporées : ${[...missing.keys()].slice(0, 6).join(", ")}. L’imprimeur risque de les remplacer.`, [...missing.values()].flat());
    else if (embedded.size) add("ok", `Toutes les polices sont incorporées (${embedded.size}).`);
    else add("ok", "Aucune police à incorporer.");
    if (lowImg.length) add("warn", `Images en basse résolution : jusqu’à ${Math.round(minPpiSeen)} ppi (300 ppi conseillés).`, lowImg);
    else if (minPpiSeen < Infinity) add("ok", `Résolution des images correcte : ${Math.round(minPpiSeen)} ppi au minimum.`);
    if (tacPages.length) add("warn", `Encre totale jusqu’à ${Math.round(tacMax)} % (limite conseillée : ${tacLimit} %). Le papier risque de gondoler ou de maculer.`, tacPages);
    else add("ok", `Encre totale maximale : ${Math.round(tacMax)} %.`);
    if (rgbPages.size) add("info", "Couleurs RVB : elles seront converties en CMJN à l’impression ; vérifiez les couleurs vives avec la planche de couleurs.", [...rgbPages]);
    else add("ok", "Couleurs en CMJN ou en niveaux de gris.");
    if (spot.size) add("info", `Tons directs : ${[...spot].slice(0, 6).join(", ")}. Précisez-les à l’imprimeur.`);
    if (nearEdge.length) add("warn", `Texte à moins de ${safe} mm du bord de coupe : il risque d’être rogné.`, nearEdge);
    else add("ok", `Marges de sécurité respectées (${safe} mm).`);
    if (sizes.size > 1) add("warn", `Formats de page différents : ${[...sizes.keys()].slice(0, 4).join(", ")}.`);
    else add("ok", `Format unique : ${[...sizes.keys()][0] || "—"}.`);
    if (noBleed.length === idx.length) add("warn", "Pas de fond perdu : activez le fond perdu automatique si des couleurs touchent le bord.");
    else if (noBleed.length) add("warn", "Fond perdu absent sur certaines pages.", noBleed);
    else add("ok", `Fond perdu : ${fmtMm(bleedMin / MM)} mm.`);
    if (idx.length < all.length) add("info", `Contrôle effectué sur les ${idx.length} premières pages.`);
    return { items, checked: idx.length, total };
  } finally { doc.destroy(); }
}

// ---------------------------------------------------------------------------
// Planche de couleurs (calibration)
// ---------------------------------------------------------------------------

/** Textes de la planche de couleurs (traduits par l'interface). */
export const CHART_TEXT = ["Planche de couleurs", "Imprimez-la avec le profil couleur à tester, puis comparez-la à l’écran ou à un nuancier. Ajustez, réimprimez.",
  "Encres CMJN, de 0 à 100 %", "Cyan", "Magenta", "Jaune", "Noir", "Superpositions et noirs", "Couleurs d’écran (RVB)", "Gris (RVB)", "Peau, ciel, végétation",
  "Couleurs de votre document", "C+M", "C+J", "M+J", "C+M+J", "Noir riche", "Noir 100 % K", "Gris neutre", "Rouge", "Vert", "Bleu", "Orange", "Violet",
  "Peau claire", "Peau mate", "Peau foncée", "Ciel", "Feuillage", "Sable", "planche de couleurs", "imprimer en taille réelle (100 %)"];

/** Planche à imprimer avec le profil couleur à tester : gammes CMJN, RVB, gris, noirs, couleurs du document. */
export function colorChartPdf(mupdf, paper = "A4", docColors = [], tr = (x) => x) {
  if (!PAPERS[paper] || PAPERS[paper].h < PAPERS.Letter.h) paper = "A4"; // la planche demande au moins un A4
  const P = PAPERS[paper];
  const W = P.w, H = P.h;
  const doc = new mupdf.PDFDocument();
  const mk = (base) => { const f = doc.newDictionary(); f.put("Type", doc.newName("Font")); f.put("Subtype", doc.newName("Type1")); f.put("BaseFont", doc.newName(base)); f.put("Encoding", doc.newName("WinAnsiEncoding")); return doc.addObject(f); };
  const res = doc.newDictionary(); const fonts = doc.newDictionary();
  fonts.put("B", mk("Helvetica-Bold")); fonts.put("R", mk("Helvetica")); res.put("Font", fonts);
  const L = 14 * MM, usable = W - 2 * L;
  let y = H - 18 * MM;
  let s = "";
  const text = (f, size, x, yy, str) => { s += `0 0 0 1 k BT /${f} ${size} Tf ${fmt(x)} ${fmt(yy)} Td ${enc(str)} Tj ET\n`; };
  const title = (str) => { y -= 9 * MM; text("B", 10, L, y, str); y -= 3 * MM; };
  const row = (patches, label) => {
    const n = patches.length, gap = 1.2 * MM, lw = label ? 16 * MM : 0;
    const pw = Math.min(18 * MM, (usable - lw - gap * (n - 1)) / n), ph = 11 * MM;
    y -= ph;
    if (label) text("B", 8, L, y + ph / 2 - 3, label);
    patches.forEach((p, k) => {
      const x = L + lw + k * (pw + gap);
      s += `${p.op} ${fmt(x)} ${fmt(y)} ${fmt(pw)} ${fmt(ph)} re f\n`;
      s += `0.6 G 0.3 w ${fmt(x)} ${fmt(y)} ${fmt(pw)} ${fmt(ph)} re S\n`;
      if (p.label) { s += `0 0 0 0.75 k BT /R 6 Tf ${fmt(x + 1)} ${fmt(y - 7)} Td ${enc(p.label)} Tj ET\n`; }
    });
    y -= 9;
  };
  const cmyk = (c, m, yy, k, label) => ({ op: `${fmt(c)} ${fmt(m)} ${fmt(yy)} ${fmt(k)} k`, label });
  const rgb = (r, g, b, label) => ({ op: `${fmt(r)} ${fmt(g)} ${fmt(b)} rg`, label });
  const steps = Array.from({ length: 11 }, (_, i) => i / 10);
  text("B", 16, L, y, tr("Planche de couleurs"));
  text("R", 8, L, y - 13, tr("Imprimez-la avec le profil couleur à tester, puis comparez-la à l’écran ou à un nuancier. Ajustez, réimprimez."));
  y -= 10;
  title(tr("Encres CMJN, de 0 à 100 %"));
  row(steps.map((v) => cmyk(v, 0, 0, 0, `${Math.round(v * 100)}`)), tr("Cyan"));
  row(steps.map((v) => cmyk(0, v, 0, 0, `${Math.round(v * 100)}`)), tr("Magenta"));
  row(steps.map((v) => cmyk(0, 0, v, 0, `${Math.round(v * 100)}`)), tr("Jaune"));
  row(steps.map((v) => cmyk(0, 0, 0, v, `${Math.round(v * 100)}`)), tr("Noir"));
  title(tr("Superpositions et noirs"));
  row([cmyk(1, 1, 0, 0, tr("C+M")), cmyk(1, 0, 1, 0, tr("C+J")), cmyk(0, 1, 1, 0, tr("M+J")), cmyk(1, 1, 1, 0, tr("C+M+J")), cmyk(0.6, 0.4, 0.4, 1, tr("Noir riche")), cmyk(0, 0, 0, 1, tr("Noir 100 % K")), cmyk(0.5, 0.4, 0.4, 0, tr("Gris neutre"))]);
  title(tr("Couleurs d’écran (RVB)"));
  row([rgb(1, 0, 0, tr("Rouge")), rgb(0, 1, 0, tr("Vert")), rgb(0, 0, 1, tr("Bleu")), rgb(0, 1, 1, tr("Cyan")), rgb(1, 0, 1, tr("Magenta")), rgb(1, 1, 0, tr("Jaune")), rgb(1, 0.5, 0, tr("Orange")), rgb(0.5, 0, 0.5, tr("Violet"))]);
  title(tr("Gris (RVB)"));
  row(steps.map((v) => rgb(1 - v, 1 - v, 1 - v, `${Math.round(v * 100)}`)));
  title(tr("Peau, ciel, végétation"));
  row([rgb(0.96, 0.8, 0.69, tr("Peau claire")), rgb(0.78, 0.56, 0.42, tr("Peau mate")), rgb(0.48, 0.31, 0.22, tr("Peau foncée")), rgb(0.53, 0.72, 0.9, tr("Ciel")), rgb(0.33, 0.55, 0.25, tr("Feuillage")), rgb(0.88, 0.84, 0.72, tr("Sable"))]);
  const cols = docColors.map((c) => (typeof c === "string" ? c : c?.hex)).filter((h) => rgbOf(h)).slice(0, 16);
  if (cols.length) {
    title(tr("Couleurs de votre document"));
    for (let k = 0; k < cols.length; k += 8) row(cols.slice(k, k + 8).map((h) => { const [r, g, b] = rgbOf(h); return rgb(r, g, b, h.toUpperCase()); }));
  }
  s += `0 0 0 0.6 k BT /R 7 Tf ${fmt(L)} ${fmt(10 * MM)} Td ${enc(`PDF Studio · ${tr("planche de couleurs")} · ${paper} · ${tr("imprimer en taille réelle (100 %)")}`)} Tj ET\n`;
  doc.insertPage(-1, doc.addPage([0, 0, W, H], 0, res, toBytes(s)));
  const buf = doc.saveToBuffer("garbage=compact,compress");
  const bytes = buf.asUint8Array().slice();
  free(buf, doc);
  return bytes;
}

// ---------------------------------------------------------------------------
// Page test recto verso
// ---------------------------------------------------------------------------

export function duplexTestPdf(mupdf, paper = "A4") {
  const P = PAPERS[paper] || PAPERS.A4;
  const W = P.w, H = P.h, cx = W / 2, cy = H / 2;
  const doc = new mupdf.PDFDocument();
  const font = doc.newDictionary();
  font.put("Type", doc.newName("Font")); font.put("Subtype", doc.newName("Type1")); font.put("BaseFont", doc.newName("Helvetica-Bold")); font.put("Encoding", doc.newName("WinAnsiEncoding"));
  const font2 = doc.newDictionary();
  font2.put("Type", doc.newName("Font")); font2.put("Subtype", doc.newName("Type1")); font2.put("BaseFont", doc.newName("Helvetica")); font2.put("Encoding", doc.newName("WinAnsiEncoding"));
  const text = (f, size, x, y, s, align = "left") => {
    const approx = String(s).length * size * (f === "B" ? 0.56 : 0.5);
    const tx = align === "center" ? x - approx / 2 : x;
    return `BT /${f} ${size} Tf ${fmt(tx)} ${fmt(y)} Td ${enc(s)} Tj ET\n`;
  };
  const scale = (label) => {
    // Croix centrale et réglettes ±10 mm, graduées tous les millimètres.
    let s = "q 0 G 0.5 w\n";
    s += `${fmt(cx - 14 * MM)} ${fmt(cy)} m ${fmt(cx + 14 * MM)} ${fmt(cy)} l S ${fmt(cx)} ${fmt(cy - 14 * MM)} m ${fmt(cx)} ${fmt(cy + 14 * MM)} l S\n`;
    s += "0.3 w\n";
    for (let i = -10; i <= 10; i++) {
      const len = i % 5 === 0 ? 3.2 * MM : i % 2 === 0 ? 2.2 * MM : 1.4 * MM;
      s += `${fmt(cx + i * MM)} ${fmt(cy - 22 * MM)} m ${fmt(cx + i * MM)} ${fmt(cy - 22 * MM + len)} l S\n`;
      s += `${fmt(cx + 22 * MM)} ${fmt(cy - i * MM)} m ${fmt(cx + 22 * MM - len)} ${fmt(cy - i * MM)} l S\n`;
    }
    s += `${fmt(cx - 10 * MM)} ${fmt(cy - 22 * MM)} m ${fmt(cx + 10 * MM)} ${fmt(cy - 22 * MM)} l S ${fmt(cx + 22 * MM)} ${fmt(cy - 10 * MM)} m ${fmt(cx + 22 * MM)} ${fmt(cy + 10 * MM)} l S Q\n`;
    s += "0 g\n";
    for (const i of [-10, -5, 0, 5, 10]) {
      s += text("R", 6, cx + i * MM, cy - 26 * MM, `${i > 0 ? "+" : ""}${i}`, "center");
      s += text("R", 6, cx + 24 * MM, cy - i * MM - 2, `${i > 0 ? "+" : ""}${i}`);
    }
    s += text("R", 7, cx, cy - 31 * MM, `${label} : horizontal (mm)`, "center");
    s += text("R", 7, cx + 31 * MM, cy, "vertical", "left");
    return s;
  };
  const arrow = (y) => `q 0 g ${fmt(cx)} ${fmt(y + 16 * MM)} m ${fmt(cx - 7 * MM)} ${fmt(y + 6 * MM)} l ${fmt(cx - 2.5 * MM)} ${fmt(y + 6 * MM)} l ${fmt(cx - 2.5 * MM)} ${fmt(y)} l ${fmt(cx + 2.5 * MM)} ${fmt(y)} l ${fmt(cx + 2.5 * MM)} ${fmt(y + 6 * MM)} l ${fmt(cx + 7 * MM)} ${fmt(y + 6 * MM)} l h f Q\n`;
  const frame = `q 0.6 G 0.5 w [3 3] 0 d ${fmt(10 * MM)} ${fmt(10 * MM)} ${fmt(W - 20 * MM)} ${fmt(H - 20 * MM)} re S Q\n`;
  const page = (n, title, lines) => {
    let s = frame + arrow(H - 52 * MM) + text("B", 11, cx, H - 58 * MM, "HAUT", "center");
    s += text("B", 22, cx, H - 26 * MM, title, "center");
    s += text("B", 110, cx, cy + 40 * MM, String(n), "center");
    s += scale(n === 1 ? "Recto" : "Verso");
    lines.forEach((l, i) => { s += text("R", 10, 22 * MM, 62 * MM - i * 15, l); });
    s += text("R", 7, cx, 14 * MM, "PDF Studio · page test recto verso · imprimer en taille réelle (100 %)", "center");
    const res = doc.newDictionary(); const fonts = doc.newDictionary();
    fonts.put("B", doc.addObject(font)); fonts.put("R", doc.addObject(font2)); res.put("Font", fonts);
    doc.insertPage(-1, doc.addPage([0, 0, W, H], 0, res, toBytes(s)));
  };
  page(1, "PAGE TEST RECTO VERSO — RECTO", [
    "1. Imprimez ces deux pages en recto verso, en taille réelle (100 %).",
    "2. Retournez la feuille comme une page de livre : la flèche du verso doit aussi pointer vers le haut.",
    "3. Regardez le verso à contre-jour : la croix du recto doit se trouver au centre de la réglette du verso.",
  ]);
  page(2, "VERSO", [
    "Côté verso, à contre-jour : lisez où tombe la croix du recto sur ces réglettes.",
    "Reportez les deux valeurs (horizontale, verticale) dans le profil de votre imprimante.",
    "Si ce verso est à l’envers, choisissez « bord court » (ou cochez « Pivoter les versos » en manuel).",
  ]);
  const buf = doc.saveToBuffer("garbage=compact,compress");
  const bytes = buf.asUint8Array().slice();
  free(buf, doc);
  return bytes;
}

// ---------------------------------------------------------------------------
// Point d'entrée commun (worker, ou page si le worker est indisponible)
// ---------------------------------------------------------------------------

let last = null; // { doc } : le dernier PDF à imprimer, gardé ouvert pour les aperçus
let source = null; // { bytes, password } : le document à imprimer, envoyé une seule fois

export function runPrintOp(mupdf, op, args) {
  if (op === "source") { source = { bytes: args.bytes, password: args.password || null }; return { ok: true }; }
  if (op === "build") {
    const bytes = args.bytes || source?.bytes;
    if (!bytes) throw new Error("Aucun document à imprimer.");
    const r = buildPrintPdf(mupdf, bytes, { password: source?.password, ...args.opts });
    if (args.keep === false) return r; // impression en deux passes : l'aperçu reste celui du document complet
    last?.doc?.destroy?.();
    const doc = mupdf.Document.openDocument(r.bytes, "application/pdf");
    last = { doc };
    const coverage = inkCoverage(mupdf, doc, { limit: 60 });
    const average = coverage.length ? coverage.reduce((s, c) => s + c.ink, 0) / coverage.length : 0;
    const color = coverage.length ? coverage.reduce((s, c) => s + c.color, 0) / coverage.length : 0;
    return { ...r, bytes: r.bytes.slice(), average, color, pages: doc.countPages() };
  }
  if (op === "render") {
    if (!last) throw new Error("Aucun aperçu à afficher.");
    return { png: renderSidePng(mupdf, last.doc, args.index, args.width, args.view, args.tacLimit) };
  }
  if (op === "preflight") {
    const bytes = args.bytes || source?.bytes;
    if (!bytes) throw new Error("Aucun document à imprimer.");
    return preflight(mupdf, bytes, { password: args.password || source?.password, pages: args.pages, tacLimit: args.tacLimit });
  }
  if (op === "chart") {
    // La planche passe par le même moteur que le document : elle montre le profil couleur appliqué.
    const chart = colorChartPdf(mupdf, args.paper, args.colors || [], (x) => args.labels?.[x] || x);
    const { color, embed } = args.opts || {};
    return buildPrintPdf(mupdf, chart, { layout: "1", duplex: false, scale: "actual", paper: args.paper, color, embed, profile: args.opts?.profile, name: "Planche de couleurs" });
  }
  if (op === "embed") {
    const bytes = args.bytes || source?.bytes;
    if (!bytes) throw new Error("Aucun document à imprimer.");
    return { bytes: embedPrintSettings(mupdf, bytes, args.settings, args.password || source?.password) };
  }
  if (op === "readSettings") {
    const bytes = args.bytes || source?.bytes;
    return bytes ? readPrintSettings(mupdf, bytes, args.password || source?.password) : null;
  }
  if (op === "colors") {
    const bytes = args.bytes || source?.bytes;
    if (!bytes) return [];
    const doc = mupdf.Document.openDocument(bytes, "application/pdf");
    try {
      const pwd = args.password || source?.password;
      if (doc.needsPassword() && !(pwd && doc.authenticatePassword(pwd))) return [];
      const pdf = doc.asPDF();
      const n = doc.countPages();
      return scanColors(pdf, Array.from({ length: n }, (_, i) => i));
    } finally { doc.destroy(); }
  }
  if (op === "test") return { bytes: duplexTestPdf(mupdf, args.paper) };
  throw new Error(`Opération inconnue : ${op}`);
}
