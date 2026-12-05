// Moteur d'édition PDF (mupdf WASM). Fonctionne dans le navigateur et dans Node.
import * as mupdf from "./vendor/mupdf.js";

const WIN = {0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,0x017E:0x9E,0x0178:0x9F};

export const FAMILIES = {
  serif:   { label: "Serif (Times)",    files: ["LiberationSerif-Regular","LiberationSerif-Bold","LiberationSerif-Italic","LiberationSerif-BoldItalic"], css: "'Liberation Serif', 'Times New Roman', serif" },
  sans:    { label: "Sans (Arial)",     files: ["LiberationSans-Regular","LiberationSans-Bold","LiberationSans-Italic","LiberationSans-BoldItalic"],     css: "'Liberation Sans', Arial, sans-serif" },
  arialblack: { label: "Arial Black",  files: ["ArchivoBlack-Regular","ArchivoBlack-Regular","ArchivoBlack-Regular","ArchivoBlack-Regular"],               css: "'Arial Black', 'Archivo Black', 'Liberation Sans', sans-serif" },
  carlito: { label: "Calibri",          files: ["Carlito-Regular","Carlito-Bold","Carlito-Italic","Carlito-BoldItalic"],                                   css: "Carlito, Calibri, sans-serif" },
  mono:    { label: "Mono (Courier)",   files: ["LiberationMono-Regular","LiberationMono-Bold","LiberationMono-Regular","LiberationMono-Bold"],           css: "'Liberation Mono', 'Courier New', monospace" },
};

export function guessFamily(fontName = "") {
  const n = fontName.toLowerCase();
  if (/arial[\s-]*black|archivo[\s-]*black/.test(n)) return "arialblack";
  if (/calibri|carlito/.test(n)) return "carlito";
  if (/mono|courier|consol/.test(n)) return "mono";
  if (/times|serif|garamond|georgia|cambria|palatino|book|minion/.test(n) && !/sans/.test(n)) return "serif";
  if (/arial|helvet|sans|verdana|tahoma|segoe|roboto|open|aptos|lato|inter|montserrat|poppins|nunito|source|noto/.test(n)) return "sans";
  return "serif";
}

/** Famille d'une police du document, sans préfixe de sous-ensemble ni variante (gras, italique…). */
export function fontBase(fontName = "") {
  return String(fontName).replace(/^[A-Z]{6}\+/, "").split(/[-,]/)[0].replace(/(PS)?(MT)?$/, "").toLowerCase();
}

/** Gras / italique d'une police d'après mupdf et, à défaut, d'après son nom. */
export function fontFlags(fontName = "", font = null) {
  const n = String(fontName).replace(/^[A-Z]{6}\+/, "");
  return {
    bold: Boolean(font?.isBold?.()) || /bold|black|heavy|semibold|demibold/i.test(n),
    italic: Boolean(font?.isItalic?.()) || /italic|oblique|ital$|-it$/i.test(n),
  };
}

const INFO = {
  title: "info:Title", author: "info:Author", subject: "info:Subject", keywords: "info:Keywords",
  creator: "info:Creator", producer: "info:Producer", creationDate: "info:CreationDate", modDate: "info:ModDate",
};

function toRGB(c) {
  if (!c || !c.length) return [0, 0, 0];
  if (c.length === 1) return [c[0], c[0], c[0]];
  if (c.length === 3) return [c[0], c[1], c[2]];
  const [C, M, Y, K] = c; // CMYK -> RGB approximatif
  return [(1 - C) * (1 - K), (1 - M) * (1 - K), (1 - Y) * (1 - K)];
}

const enc = (s) => new TextEncoder().encode(s);
function winAnsi(str) {
  const out = [];
  for (const ch of str) {
    const c = ch.codePointAt(0);
    const b = WIN[c] ?? (c < 256 ? c : 0x3F);
    if (b === 0x28 || b === 0x29 || b === 0x5C) out.push(0x5C);
    out.push(b);
  }
  return out;
}
const num = (n) => (Math.round(n * 1000) / 1000).toString();

function invert([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

function quadRect(q) {
  const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

let uid = 0;
const MAX_RENDER_PIXELS = 16_000_000;
const MAX_RENDER_SIDE = 10_000;

const cleanFontName = (name = "") => String(name).replace(/^[A-Z]{6}\+/, "") || "Police du document";

export class Engine {
  /** @param {(file:string)=>Promise<Uint8Array>|Uint8Array} loadFontFile */
  constructor(loadFontFile) {
    this.loadFontFile = loadFontFile;
    this.doc = null;
    this.fonts = new Map();          // polices de substitution ajoutées
    this.docFonts = new Map();       // polices trouvées dans le document
    this.fontSamples = new Map();    // largeurs imprimées par caractère, pour vérifier la table Unicode des polices d'origine
    this.docFontObjects = new Map(); // polices d'origine réinjectées
    this.password = null;            // mot de passe du document courant (jamais exporté)
    this.tag = Math.random().toString(36).slice(2, 6);
  }

  open(bytes, password = this.password) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 8) throw new Error("Fichier PDF vide ou incomplet.");
    const header = new TextDecoder("ascii").decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
    if (!header.includes("%PDF-")) throw new Error("Signature PDF absente.");
    let next;
    try { next = mupdf.PDFDocument.openDocument(bytes, "application/pdf"); }
    catch (e) { throw new Error("Ce fichier n’a pas pu être ouvert comme PDF : il est peut-être endommagé."); }
    if (next.needsPassword()) {
      if (password == null) {
        next.destroy();
        const err = new Error("Ce PDF est protégé par un mot de passe. Il est requis pour l’ouvrir.");
        err.code = "PASSWORD_REQUIRED";
        throw err;
      }
      if (!next.authenticatePassword(password)) {
        next.destroy();
        const err = new Error("Mot de passe incorrect.");
        err.code = "PASSWORD_INVALID";
        throw err;
      }
      this.password = password;
    } else this.password = null;
    let count;
    try { count = next.countPages(); }
    catch (e) { next.destroy(); throw new Error("Le document ne contient aucune page lisible."); }
    if (!Number.isInteger(count) || count < 1) { next.destroy(); throw new Error("Le document ne contient aucune page lisible."); }
    const previous = this.doc;
    this.doc = next;
    this.fonts.clear();
    this.docFonts.clear();
    this.fontSamples.clear();
    this.docFontObjects.clear();
    previous?.destroy();
    return count;
  }

  /** Crée un nouveau document PDF vierge (ex: A4 595x842 pt). */
  createBlank(width = 595, height = 842) {
    const next = new mupdf.PDFDocument();
    const res = next.newDictionary();
    const buf = new mupdf.Buffer();
    const page = next.addPage([0, 0, width, height], 0, res, buf);
    next.insertPage(-1, page);
    buf.destroy();
    const previous = this.doc;
    this.doc = next;
    this.fonts.clear();
    this.docFonts.clear();
    this.fontSamples.clear();
    this.docFontObjects.clear();
    this.password = null;
    previous?.destroy();
    return this.doc.countPages();
  }

  /** Ajoute une page blanche au document courant. */
  addBlankPage(at = this.doc?.countPages() ?? 0, width = 595, height = 842) {
    if (!this.doc) throw new Error("Aucun document ouvert.");
    const count = this.doc.countPages();
    const pos = Math.max(0, Math.min(count, Number.isInteger(at) ? at : count));
    const res = this.doc.newDictionary();
    const buf = new mupdf.Buffer();
    const page = this.doc.addPage([0, 0, width, height], 0, res, buf);
    this.doc.insertPage(pos, page);
    buf.destroy();
    this._invalidateDocFonts();
    return { count: this.doc.countPages(), at: pos };
  }

  pageCount() { return this.doc.countPages(); }

  _save(options) {
    const buffer = this.doc.saveToBuffer(options);
    try { return buffer.asUint8Array().slice(); }
    finally { buffer.destroy(); }
  }

  _openInternal(bytes) {
    const doc = mupdf.PDFDocument.openDocument(bytes, "application/pdf");
    if (doc.needsPassword() && !(this.password && doc.authenticatePassword(this.password))) {
      doc.destroy();
      const err = new Error("Le document chiffré doit être déverrouillé à nouveau.");
      err.code = "PASSWORD_REQUIRED";
      throw err;
    }
    return doc;
  }

  // Instantané fidèle : aucun objet n'est supprimé, le document de travail reste intact.
  snapshot() { return this._save("garbage=no"); }

  /**
   * Export. mode = "fidelity" conserve tous les objets référencés du document
   * (pièces jointes, formulaires, annotations, signets, calques, métadonnées, chiffrement)
   * et retire uniquement les objets devenus inaccessibles après une suppression.
   * mode = "compact" compacte une copie pour réduire la taille.
   */
  save(mode = "fidelity") {
    if (mode === "compact") {
      const tmp = this._openInternal(this.snapshot());
      try {
        const buffer = tmp.saveToBuffer("garbage=compact,compress");
        try { return buffer.asUint8Array().slice(); }
        finally { buffer.destroy(); }
      } finally { tmp.destroy(); }
    }
    // garbage=no conserverait les anciens flux de contenu, donc le texte supprimé.
    return this._save("garbage=yes");
  }

  pageSize(i) {
    const page = this.doc.loadPage(i);
    try {
      const b = page.getBounds(), w = b[2] - b[0], h = b[3] - b[1];
      if (![w, h].every(Number.isFinite) || w <= 0 || h <= 0) throw new Error("Dimensions de page PDF invalides.");
      return { w, h };
    } finally { page.destroy(); }
  }

  pageInfo(i) {
    const page = this.doc.loadPage(i);
    try {
      const o = page.getObject();
      const rot = o.getInheritable("Rotate");
      let label = "";
      try { label = page.getLabel() || ""; } catch {}
      return {
        rotation: rot.isNumber() ? ((Math.round(rot.asNumber() / 90) * 90) % 360 + 360) % 360 : 0,
        label,
        annotations: page.getAnnotations().length,
        widgets: page.getWidgets().length,
        links: page.getLinks().length,
      };
    } finally { page.destroy(); }
  }

  render(i, scale) {
    const page = this.doc.loadPage(i);
    let pm;
    try {
      const b = page.getBounds(), wPt = b[2] - b[0], hPt = b[3] - b[1];
      if (![wPt, hPt, scale].every(Number.isFinite) || wPt <= 0 || hPt <= 0 || scale <= 0) throw new Error("Paramètres de rendu PDF invalides.");
      const bounded = Math.min(scale, Math.sqrt(MAX_RENDER_PIXELS / (wPt * hPt)), MAX_RENDER_SIDE / Math.max(wPt, hPt));
      pm = page.toPixmap(mupdf.Matrix.scale(bounded, bounded), mupdf.ColorSpace.DeviceRGB, false);
      const w = pm.getWidth(), h = pm.getHeight(), stride = pm.getStride(), n = pm.getNumberOfComponents();
      if (w * h > MAX_RENDER_PIXELS * 1.02) throw new Error("La page dépasse la mémoire de rendu autorisée.");
      const src = pm.getPixels(), out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        let s = y * stride, o = y * w * 4;
        for (let x = 0; x < w; x++, s += n, o += 4) { out[o] = src[s]; out[o + 1] = src[s + 1]; out[o + 2] = src[s + 2]; out[o + 3] = 255; }
      }
      return { width: w, height: h, pixels: out };
    } finally { pm?.destroy(); page.destroy(); }
  }

  /** Lit le contenu éditable de la page : unités de texte (blocs ou lignes), glyphes et images. */
  model(i) {
    const page = this.doc.loadPage(i);
    let st;
    try {
      st = page.toStructuredText("preserve-images");
      const blocks = [], images = [], fonts = new Map();
      let blk = null, ln = null;
      st.walk({
        onImageBlock: (bbox, _t, image) => images.push({ id: images.length, bbox: [...bbox], image }),
        beginTextBlock: () => { blk = { lines: [] }; },
        beginLine: (bbox) => { ln = { bbox: [...bbox], text: "", x: null, y: null, style: null, mixed: false, glyphs: [], size: null, runs: [] }; },
        onChar: (c, origin, font, size, _q, color, _bidi) => {
          const fontName = font.getName();
          const style = { font: fontName, size, color: toRGB(color), bold: font.isBold(), italic: font.isItalic() };
          this.docFonts.set(fontName, font);
          if (_q && c.trim()) this._sample(fontName, c, Math.hypot(_q[6] - _q[4], _q[7] - _q[5]) / size);
          if (!fonts.has(fontName)) fonts.set(fontName, {
            name: fontName, label: cleanFontName(fontName),
            ...fontFlags(fontName, font), serif: font.isSerif(), mono: font.isMono(),
            family: guessFamily(fontName),
          });
          if (ln.style === null && c.trim() !== "") { ln.x = origin[0]; ln.y = origin[1]; ln.style = style; ln.size = size; }
          else if (ln.style && c.trim() !== "" &&
            (Math.abs(ln.style.size - size) > 0.3 || ln.style.font !== style.font || ln.style.color.join() !== style.color.join())) ln.mixed = true;
          ln.text += c;
          // Passages de même police (gras, italique…) pour réécrire le paragraphe sans perdre ses styles.
          const run = ln.runs[ln.runs.length - 1], blank = c.trim() === "";
          if (run && (run.font === fontName || blank)) run.t += c;
          else if (run && !run.t.trim()) Object.assign(run, { t: run.t + c, font: fontName, size, color: style.color });
          else ln.runs.push({ t: c, font: fontName, size, color: style.color });
          if (ln.size === null) ln.size = size;
          const q = _q ? quadRect(_q) : [origin[0], origin[1], origin[0] + size * 0.5, origin[1] + size];
          ln.glyphs.push({ c, quad: [..._q], rect: q, origin: [...origin], size, font: fontName, color: style.color });
        },
        endLine: () => {
          // Tabulation après un numéro de verset : gardée telle quelle (largeur d'origine).
          const lead = /^(\s*\d+)\s/.exec(ln.text), gap = lead && ln.glyphs[lead[1].length];
          if (gap && gap.rect[2] - gap.rect[0] > gap.size * 0.5) {
            ln.tab = gap.rect[2] - gap.rect[0];
            ln.text = lead[1] + "\t" + ln.text.slice(lead[0].length);
            let at = lead[1].length;
            for (const r of ln.runs) {
              if (at < r.t.length) { r.t = r.t.slice(0, at) + "\t" + r.t.slice(at + 1); break; }
              at -= r.t.length;
            }
          }
          ln.text = ln.text.replace(/\s+$/, "");
          while (ln.runs.length) {
            const last = ln.runs[ln.runs.length - 1];
            last.t = last.t.replace(/\s+$/, "");
            if (last.t) break;
            ln.runs.pop();
          }
          if (ln.style && ln.text.trim()) blk.lines.push(ln); ln = null; },
        endTextBlock: () => { if (blk.lines.length) blocks.push(blk); blk = null; },
      });

      // Unités éditables : un paragraphe entier, même s'il mélange gras et italique
      // (numéro de verset en gras, mot en italique…). Seules les lignes qui mélangent
      // des tailles ou des couleurs restent modifiables ligne par ligne.
      const units = [];
      const sameColor = (a, b) => a.join() === b.join();
      const near = (a, b) => Math.abs(a.size - b.size) <= 0.6 && sameColor(a.color, b.color);
      // Certains PDF (Word, Aptos…) mettent chaque ligne dans son propre bloc :
      // on recolle les blocs qui se suivent comme les lignes d'un même texte.
      const flow = [];
      for (const b of blocks) {
        const p = flow[flow.length - 1], a = p?.lines[p.lines.length - 1], c = b.lines[0];
        if (a && this._continues(p, a, c)) p.lines.push(...b.lines);
        else flow.push({ lines: [...b.lines] });
      }
      for (const b of flow) {
        let group = [], gd = null;
        const flush = () => {
          if (!group.length) return;
          const st = this._dominant(group), geo = this._geometry(group, st);
          if (geo.align === "left" && group.length > 1) {
            for (const part of this._split(group, geo, st)) units.push(this._unit(part.lines, units.length, { geo, multi: true }));
          } else units.push(this._unit(group, units.length, { geo, multi: group.length > 1 }));
          group = []; gd = null;
        };
        for (const l of b.lines) {
          const d = this._dominant([l]);
          if (!l.runs.every((r) => !r.t.trim() || near(r, d))) {
            flush();
            units.push(this._unit([l], units.length, { mixed: true }));
            continue;
          }
          if (gd && !near(d, gd)) flush();
          gd ??= d;
          group.push(l);
        }
        flush();
      }
      return { units, images, fonts: [...fonts.values()] };
    } finally {
      st?.destroy();
      page.destroy();
    }
  }

  _metric(family) {
    const name = family === "serif" ? "Times-Roman" : family === "mono" ? "Courier" : "Helvetica";
    if (!this._metrics) this._metrics = {};
    return (this._metrics[name] ??= new mupdf.Font(name));
  }

  /** La ligne `c` (début d'un bloc) continue-t-elle le texte du bloc `blk`, dont `a` est la dernière ligne ? */
  _continues(blk, a, c) {
    const da = this._dominant([a]), dc = this._dominant([c]);
    if (Math.abs(da.size - dc.size) > 0.6 || da.color.join() !== dc.color.join()) return false;
    const dy = c.y - a.y, size = Math.max(da.size, dc.size);
    if (!(dy > size * 0.6 && dy < size * 1.9)) return false; // ligne suivante, sans blanc entre les deux
    const left = Math.min(...blk.lines.map((l) => l.bbox[0])), right = Math.max(...blk.lines.map((l) => l.bbox[2]));
    if (Math.min(right, c.bbox[2]) - Math.max(left, c.bbox[0]) <= 0) return false; // autre colonne
    if (c.bbox[0] < left - size * 0.5 || c.bbox[0] > left + size * 3) return false;  // retrait raisonnable
    return true;
  }

  /** Style majoritaire (en nombre de caractères) d'un ensemble de lignes. */
  _dominant(lines) {
    const count = new Map();
    let best = null;
    for (const l of lines) for (const r of l.runs) {
      const n = r.t.replace(/\s/g, "").length;
      if (!n) continue;
      const k = `${r.font}|${r.size.toFixed(1)}|${r.color.join()}`;
      const e = count.get(k) || { n: 0, r };
      e.n += n; count.set(k, e);
      if (!best || e.n > best.n) best = e;
    }
    const r = best?.r ?? { font: lines[0].style.font, size: lines[0].style.size, color: lines[0].style.color };
    return { font: r.font, size: r.size, color: r.color, ...fontFlags(r.font, this.docFonts.get(r.font)) };
  }

  /** Géométrie d'un groupe de lignes : bords, interligne, alignement, justification. */
  _geometry(lines, st) {
    const x0 = Math.min(...lines.map((l) => l.bbox[0])), x1 = Math.max(...lines.map((l) => l.bbox[2]));
    let pitch = st.size * 1.2;
    if (lines.length > 1) {
      const d = []; for (let k = 1; k < lines.length; k++) d.push(lines[k].y - lines[k - 1].y);
      const pos = d.filter((v) => v > st.size * 0.5).sort((a, b) => a - b);
      if (pos.length) { const base = pos[0]; const close = pos.filter((v) => v < base * 1.6); pitch = close[Math.floor(close.length / 2)]; }
    }
    let align = "left";
    const spread = (a) => Math.max(...a) - Math.min(...a);
    if (lines.length > 1) {
      const L = lines.map((l) => l.bbox[0]), R = lines.map((l) => l.bbox[2]);
      const cx = lines.map((l) => (l.bbox[0] + l.bbox[2]) / 2);
      // Un retrait de première ligne ne change pas l'alignement à gauche.
      const Lrest = L.filter((v, k) => k === 0 || lines[k].y - lines[k - 1].y < pitch * 1.5);
      if (spread(L) < 1.5) align = "left";
      else if (spread(R) < 1.5) align = "right";
      else if (spread(cx) < 2) align = "center";
      else if (spread(L.slice(1)) < 1.5 || spread(Lrest.slice(1)) < 1.5) align = "left";
    }
    // justification : plusieurs lignes non finales avec le même bord droit
    const flush = lines.filter((l, k) => k < lines.length - 1 && Math.abs(l.bbox[2] - x1) <= 1.5 && lines[k + 1].y - l.y < pitch * 1.5).length;
    const justify = lines.length > 1 && align === "left" && flush >= 2;
    return { x0, x1, W: x1 - x0, pitch, align, justify };
  }

  /** Découpe un groupe en paragraphes : relie les lignes coupées automatiquement. */
  _split(lines, geo, st) {
    const metric = this._metric(guessFamily(st.font));
    const wid = (t) => this._width(metric, t, st.size), space = wid(" ");
    const out = []; let cur = null, prev = null;
    for (const l of lines) {
      const gap = prev ? Math.max(1, Math.round((l.y - prev.y) / geo.pitch)) : 1;
      let join = false;
      if (cur && gap === 1 && geo.align !== "center") {
        const next = l.text.trimStart().split(/\s+/)[0];
        join = prev.bbox[2] >= geo.x1 - 1.5 || (prev.bbox[2] - geo.x0) + space + wid(next) > geo.W + 0.5;
        // Début de paragraphe visible : retrait de première ligne, ou numéro (verset) dans un autre style.
        const lead = l.runs.find((r) => r.t.trim());
        if (join && geo.align === "left" && l.bbox[0] > geo.x0 + Math.max(3, st.size * 0.4)) join = false;
        if (join && lead && lead.font !== st.font && /^\s*\d+[\s.)]/.test(lead.t + " ")) {
          const fl = fontFlags(lead.font, this.docFonts.get(lead.font));
          if (fl.bold !== st.bold || fl.italic !== st.italic) join = false;
        }
      }
      if (join) cur.lines.push(l);
      else { cur = { gapBefore: prev ? gap - 1 : 0, lines: [l] }; out.push(cur); }
      prev = l;
    }
    return out;
  }

  _unit(lines, id, { geo = null, multi = lines.length > 1, mixed = false } = {}) {
    const y0 = Math.min(...lines.map((l) => l.bbox[1])), y1 = Math.max(...lines.map((l) => l.bbox[3]));
    const st = this._dominant(lines);
    geo ??= this._geometry(lines, st);
    const { x0, x1, W, pitch, align, justify } = geo;
    const family = guessFamily(st.font);
    const base = fontBase(st.font);

    // paragraphes et passages de style (le texte d'un paragraphe = ses passages mis bout à bout)
    const paras = [], runs = [];
    const add = (p, r) => {
      const last = p[p.length - 1];
      if (last && last.font === r.font) last.t += r.t;
      else p.push({ ...r });
    };
    for (const part of this._split(lines, geo, st)) {
      for (let g = 0; g < part.gapBefore; g++) { paras.push(""); runs.push([]); }
      const p = [];
      part.lines.forEach((l, k) => {
        if (k && p.length) p[p.length - 1].t += " ";
        for (const r of l.runs) {
          const flags = fontFlags(r.font, this.docFonts.get(r.font));
          // Un autre sous-ensemble de la même police, même graisse : c'est le texte courant.
          const font = r.font !== st.font && fontBase(r.font) === base && flags.bold === st.bold && flags.italic === st.italic ? st.font : r.font;
          add(p, { t: r.t, font, bold: flags.bold, italic: flags.italic });
        }
      });
      runs.push(p);
      paras.push(p.map((r) => r.t).join(""));
    }
    const rich = runs.some((p) => p.some((r) => r.font !== st.font && r.t.trim()));

    const glyphs = lines.flatMap((l) => l.glyphs).filter((g) => g.c.trim() !== "" && g.rect[2] > g.rect[0] && g.rect[3] > g.rect[1]);

    return {
      id, bbox: [x0, y0, x1, y1], x: lines[0].x, y: lines[0].y, pitch, align, justify,
      multi, width: W, paras, runs, rich, mixed, glyphs, tab: lines.find((l) => l.tab)?.tab ?? null,
      lines: lines.map((l) => ({ bbox: [...l.bbox], x: l.x, y: l.y, text: l.text, size: l.size })),
      style: { family, size: st.size, color: st.color, bold: st.bold, italic: st.italic, origFont: st.font, fontKey: st.font },
    };
  }

  // ---------- Polices ----------
  async _font(family, bold, italic, unicode = false) {
    const key = `${family}|${bold ? 1 : 0}|${italic ? 1 : 0}|${unicode ? "cid" : "latin"}`;
    if (this.fonts.has(key)) return this.fonts.get(key);
    const files = FAMILIES[family].files;
    const file = files[(bold ? 1 : 0) + (italic ? 2 : 0)];
    const data = await this.loadFontFile(file + ".ttf");
    const font = new mupdf.Font(file, data);
    const obj = unicode ? this.doc.addFont(font) : this.doc.addSimpleFont(font, "Latin");
    const rec = { font, obj, name: `FEd${this.tag}${++uid}`, cid: unicode, original: false };
    this.fonts.set(key, rec);
    return rec;
  }

  _sample(fontName, c, width) {
    let m = this.fontSamples.get(fontName);
    if (!m) this.fontSamples.set(fontName, m = new Map());
    const ws = m.get(c);
    if (!ws) m.set(c, [width]); else if (ws.length < 4) ws.push(width);
  }

  /**
   * Une police intégrée n'est réutilisée que si sa table Unicode donne, pour les
   * caractères déjà imprimés dans le PDF, la largeur réellement imprimée. Les sous-
   * ensembles produits par Word ou macOS ont souvent une table fausse : « 1 » y
   * tombe sur un autre glyphe (une apostrophe…), alors on prend la police de
   * remplacement.
   */
  _fontTrusted(fontName) {
    const font = this.docFonts.get(fontName), samples = this.fontSamples.get(fontName);
    if (!font || !samples) return Boolean(font);
    for (const [ch, ws] of samples) {
      const gid = font.encodeCharacter(ch.codePointAt(0));
      if (!gid) continue; // caractère absent : canType le signale déjà
      const adv = font.advanceGlyph(gid);
      if (!ws.some((w) => Math.abs(w - adv) <= Math.max(0.06, adv * 0.08))) return false;
    }
    return true;
  }

  _originalFont(fontName, bold, italic) {
    const font = this.docFonts.get(fontName);
    if (!font || !this._fontTrusted(fontName)) return null;
    const flags = fontFlags(fontName, font);
    if (Boolean(bold) !== flags.bold || Boolean(italic) !== flags.italic) return null;
    let rec = this.docFontObjects.get(fontName);
    if (!rec) {
      rec = { font, obj: this.doc.addFont(font), name: `FOrig${this.tag}${++uid}`, cid: true, original: true };
      this.docFontObjects.set(fontName, rec);
    }
    return rec;
  }

  canType(fontName, text) {
    const font = this.docFonts.get(fontName);
    if (!font) return { ok: false, missing: [...String(text)] };
    const missing = [];
    for (const ch of String(text)) {
      if (ch === "\n" || ch === "\r") continue;
      const gid = font.encodeCharacter(ch.codePointAt(0));
      if (!gid) missing.push(ch);
    }
    return { ok: missing.length === 0, missing: [...new Set(missing)] };
  }

  _width(font, str, size) {
    let w = 0;
    for (const ch of str) {
      const gid = font.encodeCharacter(ch.codePointAt(0));
      w += font.advanceGlyph(gid);
    }
    return w * size;
  }

  _wrap(font, text, size, maxW) {
    const out = [];
    for (const para of text.split("\n")) {
      if (!maxW) { out.push({ t: para, last: true }); continue; }
      const lines = []; let cur = "";
      for (const w of para.split(/(\s+)/)) {
        const t = cur + w;
        if (cur && this._width(font, t.trimEnd(), size) > maxW) { lines.push(cur.trimEnd()); cur = w.trimStart(); }
        else cur = t;
      }
      lines.push(cur.trimEnd());
      lines.forEach((t, k) => out.push({ t, last: k === lines.length - 1 }));
    }
    return out;
  }

  // ---------- Ecriture dans la page ----------
  _resources(pageObject) {
    let resources = pageObject.get("Resources");
    if (!resources.isNull()) return resources;
    let inherited = null, p = pageObject.get("Parent");
    while (!p.isNull()) { const r = p.get("Resources"); if (!r.isNull()) { inherited = r; break; } p = p.get("Parent"); }
    const clone = this.doc.newDictionary();
    if (inherited) inherited.forEach((v, k) => clone.put(k, v));
    pageObject.put("Resources", clone);
    return clone;
  }

  _resourceDict(resources, kind) {
    let d = resources.get(kind);
    const clone = this.doc.newDictionary();
    if (!d.isNull() && d.isDictionary()) d.forEach((v, k) => clone.put(k, v));
    resources.put(kind, clone);
    return clone;
  }

  _append(pageIdx, bytes, res = {}) {
    const doc = this.doc;
    const page = doc.loadPage(pageIdx);
    const po = page.getObject();
    const resources = this._resources(po);
    for (const [kind, map] of [["Font", res.fonts], ["XObject", res.xobjects], ["ExtGState", res.gstates]]) {
      if (!map) continue;
      const d = this._resourceDict(resources, kind);
      for (const [k, v] of Object.entries(map)) d.put(k, v);
    }

    // Isoler le contenu d'origine (q ... Q) puis ajouter le nôtre
    const arr = doc.newArray();
    arr.push(doc.addStream(enc("q\n"), doc.newDictionary()));
    const old = po.get("Contents");
    if (old.isArray()) { for (let k = 0; k < old.length; k++) arr.push(old.get(k)); } else if (!old.isNull()) arr.push(old);
    arr.push(doc.addStream(enc("\nQ\n"), doc.newDictionary()));
    const T = invert(page.getTransform());
    const head = enc(`q ${T.map(num).join(" ")} cm\n`);
    const tail = enc("\nQ\n");
    const body = new Uint8Array(head.length + bytes.length + tail.length);
    body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
    arr.push(doc.addStream(body, doc.newDictionary()));
    po.put("Contents", arr);
  }

  _redactRects(pageIdx, rects, { images = mupdf.PDFPage.REDACT_IMAGE_NONE, lineArt = mupdf.PDFPage.REDACT_LINE_ART_NONE, text = mupdf.PDFPage.REDACT_TEXT_REMOVE } = {}) {
    if (!rects.length) return;
    const page = this.doc.loadPage(pageIdx);
    for (const [x0, y0, x1, y1] of rects) {
      if (![x0, y0, x1, y1].every(Number.isFinite) || x1 - x0 < 0.2 || y1 - y0 < 0.2) continue;
      const a = page.createAnnotation("Redact");
      a.setRect([x0, y0, x1, y1]);
      a.setQuadPoints([[x0, y0, x1, y0, x0, y1, x1, y1]]);
    }
    page.applyRedactions(false, images, lineArt, text);
  }

  _redactionRectsFor(unit) {
    if (unit.glyphs?.length) {
      // Fusionne les glyphes voisins en petites passes pour ne retirer que le texte concerné.
      const rects = [];
      let run = null;
      for (const g of unit.glyphs) {
        const r = g.rect;
        if (!run) { run = [...r]; continue; }
        const gap = r[0] - run[2];
        const overlapY = Math.min(run[3], r[3]) - Math.max(run[1], r[1]);
        if (gap <= Math.max(0.8, g.size * 0.08) && overlapY > Math.min(run[3] - run[1], r[3] - r[1]) * 0.5) {
          run[0] = Math.min(run[0], r[0]); run[1] = Math.min(run[1], r[1]);
          run[2] = Math.max(run[2], r[2]); run[3] = Math.max(run[3], r[3]);
        } else {
          rects.push(run); run = [...r];
        }
      }
      if (run) rects.push(run);
      return rects.map(([x0, y0, x1, y1]) => [x0 - 0.15, y0 - 0.15, x1 + 0.15, y1 + 0.15]);
    }
    const [x0, y0, x1, y1] = unit.bbox;
    return [[x0 + 0.3, y0 + 0.3, x1 - 0.3, y1 - 0.3]];
  }

  /**
   * Remplace le texte d'une unité en conservant la police embarquée lorsque c'est possible.
   * opts: {text, family, size, color, bold, italic, align, fontKey}
   */
  async replaceText(pageIdx, unit, opts) {
    this._redactRects(pageIdx, this._redactionRectsFor(unit), { text: mupdf.PDFPage.REDACT_TEXT_REMOVE });
    const o = this._textOpts(unit, opts);
    if (!o.text.trim()) return { fidelity: "removed" };
    return opts.runs ? this.drawRich(pageIdx, o) : this.drawText(pageIdx, o);
  }

  _textOpts(unit, opts) {
    return {
      x: unit.x, y: unit.y, width: unit.multi ? unit.width : null, pitch: unit.pitch, tab: unit.tab,
      boxLeft: unit.bbox[0], boxRight: unit.bbox[2], justify: unit.justify,
      ...opts, text: (opts.text ?? "").replace(/\s+$/, ""), align: opts.align || unit.align,
      fontKey: opts.fontKey === undefined ? (unit.style?.fontKey ?? unit.style?.origFont) : opts.fontKey,
    };
  }

  /** Nombre de lignes qu'occupera le texte réécrit à la place de l'unité (sans rien modifier). */
  async measureText(pageIdx, unit, opts) {
    const o = this._textOpts(unit, opts);
    if (!o.text.trim()) return 0;
    return (await this.drawRich(pageIdx, { ...o, measure: true })).lines;
  }

  /**
   * Décale verticalement un texte existant sans le recomposer : chaque mot est redessiné
   * à sa position d'origine, dans sa police, `dy` points plus bas (ou plus haut si négatif).
   */
  async shiftText(pageIdx, unit, dy) {
    const pieces = [];
    for (const g of unit.glyphs) {
      const p = pieces[pieces.length - 1];
      const near = p && p.font === g.font && Math.abs(p.y - g.origin[1]) < 0.5 && Math.abs(p.size - g.size) < 0.1
        && p.color.join() === (g.color || [0, 0, 0]).join() && g.origin[0] - p.end < g.size * 0.12 && g.origin[0] >= p.end - g.size * 0.05;
      if (near) { p.t += g.c; p.end = g.rect[2]; }
      else pieces.push({ t: g.c, x: g.origin[0], y: g.origin[1], end: g.rect[2], font: g.font, size: g.size, color: g.color || [0, 0, 0] });
    }
    const recs = new Map();
    for (const p of pieces) {
      const key = p.font;
      if (!recs.has(key)) {
        const text = pieces.filter((q) => q.font === key).map((q) => q.t).join("");
        const fl = fontFlags(key, this.docFonts.get(key));
        const orig = this._originalFont(key, fl.bold, fl.italic);
        const unicode = [...text].some((ch) => ch.codePointAt(0) > 255);
        recs.set(key, orig && this.canType(key, text).ok ? orig : await this._font(guessFamily(key), fl.bold, fl.italic, unicode));
      }
    }
    this._redactRects(pageIdx, this._redactionRectsFor(unit), { text: mupdf.PDFPage.REDACT_TEXT_REMOVE });
    const parts = [enc("BT 0 Tw 0 Tc\n")], fonts = {};
    let current = null, color = null, size = null;
    for (const p of pieces) {
      const rec = recs.get(p.font);
      if (rec !== current || p.size !== size) { current = rec; size = p.size; fonts[rec.name] = rec.obj; parts.push(enc(`/${rec.name} ${num(p.size)} Tf\n`)); }
      if (p.color.join() !== color) { color = p.color.join(); parts.push(enc(`${p.color.map(num).join(" ")} rg\n`)); }
      parts.push(enc(`1 0 0 -1 ${num(p.x)} ${num(p.y + dy)} Tm `), ...this._encode(rec, p.t));
    }
    parts.push(enc("ET\n"));
    const len = parts.reduce((s, p) => s + p.length, 0);
    const buf = new Uint8Array(len); let off = 0;
    for (const p of parts) { buf.set(p, off); off += p.length; }
    this._append(pageIdx, buf, { fonts });
  }

  /**
   * Déplace et/ou redimensionne un texte existant : rédacte l'ancien emplacement
   * (glyphes d'origine) puis redessine le texte dans `rect` [L,T,R,B] (origine haut-gauche).
   * opts: {text, family, size, color, bold, italic, align, fontKey, pitch, justify}
   */
  async placeText(pageIdx, unit, rect, opts = {}) {
    const text = (opts.text ?? (unit.paras ? unit.paras.join("\n") : "")).replace(/\s+$/, "");
    this._redactRects(pageIdx, this._redactionRectsFor(unit), { text: mupdf.PDFPage.REDACT_TEXT_REMOVE });
    if (!text.trim()) return { fidelity: "removed" };
    const size = opts.size ?? unit.style.size;
    const [L, T, R] = rect;
    const o = {
      ...opts, text, size,
      x: L, y: T + size * 0.85,
      width: Math.max(20, R - L),
      boxLeft: L, boxRight: R,
      pitch: opts.pitch ?? size * 1.2, tab: unit.tab,
    };
    return opts.runs ? this.drawRich(pageIdx, o) : this.drawText(pageIdx, o);
  }

  _resolveFont(o) {
    const name = o.fontKey || (o.keepFont !== false ? o.origFont : null);
    if (name) {
      const rec = this._originalFont(name, o.bold, o.italic);
      if (rec) {
        const miss = this.canType(name, o.text);
        if (miss.ok) return { rec, missing: [] };
        return { rec: null, missing: miss.missing, requested: name };
      }
    }
    return { rec: null, missing: [], requested: null };
  }

  /** Dessine du texte. {x,y(baseline 1re ligne),text,family,size,color,bold,italic,underline,strike,align,width?,pitch?,bg?,fontKey?} */
  async drawText(pageIdx, o) {
    const resolved = this._resolveFont(o);
    let rec = resolved.rec, missing = resolved.missing, requested = resolved.requested;
    const unicode = [...o.text].some((ch) => ch.codePointAt(0) > 255);
    if (!rec) rec = await this._font(o.family, o.bold, o.italic, unicode);
    const font = rec.font, name = rec.name;
    const size = o.size, pitch = o.pitch || size * 1.2;
    const pg = this.pageSize(pageIdx);
    const maxW = o.width ?? Math.max(20, pg.w - o.x - 10);
    const lines = this._wrap(font, o.text, size, o.width ? maxW * (o.justify ? 1.03 : 1.005) : maxW);
    const [r, g, b] = o.color;
    const parts = [];
    if (o.bg) {
      const [bx0, by0, bx1, by1] = o.bg.rect, [br, bg, bb] = o.bg.color;
      parts.push(enc(`${num(br)} ${num(bg)} ${num(bb)} rg ${num(bx0)} ${num(by0)} ${num(bx1 - bx0)} ${num(by1 - by0)} re f\n`));
    }
    const deco = []; // rectangles souligné / barré (coordonnées haut-gauche)
    parts.push(enc(`BT /${name} ${num(size)} Tf ${num(r)} ${num(g)} ${num(b)} rg\n`));
    lines.forEach(({ t: line, last }, k) => {
      let x = o.x;
      const w = this._width(font, line, size);
      const left = o.boxLeft ?? o.x, right = o.boxRight ?? (o.x + (o.width ?? w));
      if (o.align === "center") x = (left + right) / 2 - w / 2;
      else if (o.align === "right") x = right - w;
      const baseY = o.y + k * pitch;
      const th = Math.max(0.6, size * 0.06);
      if (o.underline) deco.push([x, baseY + size * 0.11, w, th]);
      if (o.strike) deco.push([x, baseY - size * 0.32, w, th]);
      const spaces = (line.match(/ /g) || []).length;
      const tw = o.justify && o.width && !last && spaces ? (o.width - w) / spaces : 0;
      const matrix = `${num(tw)} Tw 1 0 0 -1 ${num(x)} ${num(baseY)} Tm `;
      if (rec.cid) {
        let hex = "<";
        for (const ch of line) {
          const gid = font.encodeCharacter(ch.codePointAt(0));
          if (!gid) throw new Error(`La police sélectionnée ne contient pas le glyphe « ${ch} ».`);
          if (gid > 0xFFFF) throw new Error("Ce glyphe ne peut pas être encodé dans ce PDF.");
          hex += gid.toString(16).padStart(4, "0");
        }
        parts.push(enc(matrix + hex + "> Tj\n"));
      } else parts.push(enc(matrix + "("), new Uint8Array(winAnsi(line)), enc(") Tj\n"));
    });
    parts.push(enc("ET\n"));
    for (const [dx, dy, dw, dh] of deco) {
      if (dw > 0.5) parts.push(enc(`${num(r)} ${num(g)} ${num(b)} rg ${num(dx)} ${num(dy)} ${num(dw)} ${num(dh)} re f\n`));
    }
    const len = parts.reduce((s, p) => s + p.length, 0);
    const buf = new Uint8Array(len); let off = 0;
    for (const p of parts) { buf.set(p, off); off += p.length; }
    this._append(pageIdx, buf, { fonts: { [name]: rec.obj } });
    return { fidelity: rec.original ? "original" : "substitute", missing, requested };
  }

  /** Police d'un passage : la police d'origine (ou une variante de la même famille), sinon une substitution. */
  async _runFont(run, family, text) {
    let requested = null, missing = [];
    if (run.fontKey) {
      const base = fontBase(run.fontKey);
      const names = [run.fontKey, ...[...this.docFonts.keys()].filter((n) => n !== run.fontKey && fontBase(n) === base)];
      for (const name of names) {
        if (!this._originalFont(name, run.bold, run.italic)) continue;
        const can = this.canType(name, text);
        if (can.ok) return { rec: this._originalFont(name, run.bold, run.italic), requested: null, missing: [] };
        if (!requested) { requested = name; missing = can.missing; }
      }
    }
    const unicode = [...text].some((ch) => ch.codePointAt(0) > 255);
    return { rec: await this._font(family, run.bold, run.italic, unicode), requested, missing };
  }

  _encode(rec, str) {
    if (!rec.cid) return [enc("("), new Uint8Array(winAnsi(str)), enc(") Tj\n")];
    let hex = "<";
    for (const ch of str) {
      const gid = rec.font.encodeCharacter(ch.codePointAt(0));
      if (!gid) throw new Error(`La police sélectionnée ne contient pas le glyphe « ${ch} ».`);
      if (gid > 0xFFFF) throw new Error("Ce glyphe ne peut pas être encodé dans ce PDF.");
      hex += gid.toString(16).padStart(4, "0");
    }
    return [enc(hex + "> Tj\n")];
  }

  /**
   * Dessine un texte dont les passages ont leur propre style (gras, italique, police).
   * Mêmes options que drawText, plus runs : [[{t, bold, italic, fontKey}]] (un tableau par paragraphe).
   * Chaque mot est placé lui-même : la justification marche aussi avec les polices d'origine.
   */
  async drawRich(pageIdx, o) {
    const size = o.size, pitch = o.pitch || size * 1.2;
    const paras = o.runs ?? String(o.text ?? "").split("\n").map((t) => [{ t, bold: o.bold, italic: o.italic, fontKey: o.fontKey ?? null }]);
    const keyOf = (r) => `${r.fontKey || ""}\u0001${r.bold ? 1 : 0}${r.italic ? 1 : 0}`;
    const styles = new Map();
    for (const p of paras) for (const r of p) {
      const k = keyOf(r), e = styles.get(k);
      if (e) e.text += r.t; else styles.set(k, { run: r, text: r.t });
    }
    const recs = new Map();
    let requested = null, missing = [], original = true;
    for (const [k, { run, text }] of styles) {
      const res = await this._runFont(run, o.family, text.replace(/\s/g, ""));
      recs.set(k, res.rec);
      if (!res.rec.original) original = false;
      if (res.requested && !requested) { requested = res.requested; missing = res.missing; }
    }
    const spaceOf = (rec) => { const gid = rec.font.encodeCharacter(32); const w = gid ? rec.font.advanceGlyph(gid) * size : 0; return w > 0 ? w : size * 0.25; };

    const pg = this.pageSize(pageIdx);
    const left = o.boxLeft ?? o.x;
    const wrapRight = o.width ? left + o.width : pg.w - 10;
    const alignRight = o.boxRight ?? (o.width ? left + o.width : null);
    const tol = 1.0005; // métriques exactes de la police réellement utilisée
    const tabW = o.tab || size * 0.75;

    // mots (un mot peut changer de style en son milieu) puis lignes
    const lines = [];
    for (const p of paras) {
      const words = []; let cur = null;
      for (const r of p) {
        const rec = recs.get(keyOf(r));
        for (const part of r.t.split(/(\s+)/)) {
          if (!part) continue;
          if (!part.trim()) {
            const tab = part.includes("\t");
            if (cur) { cur.space = tab ? tabW : spaceOf(rec); cur.tab = tab; }
            else if (tab) words.push({ pieces: [], w: tabW, space: 0, tab: false }); // tabulation en tête
            cur = null;
            continue;
          }
          if (!cur) { cur = { pieces: [], w: 0, space: spaceOf(rec), tab: false }; words.push(cur); }
          const w = this._width(rec.font, part, size);
          cur.pieces.push({ t: part, rec, w }); cur.w += w;
        }
      }
      let line = [], lw = 0, first = true;
      for (const w of words) {
        const add = (line.length ? line[line.length - 1].space : 0) + w.w;
        const limit = (wrapRight - (first ? o.x : left)) * tol;
        if (line.length && lw + add > limit) { lines.push({ words: line, w: lw, first, last: false }); first = false; line = [w]; lw = w.w; }
        else { line.push(w); lw += add; }
      }
      lines.push({ words: line, w: lw, first, last: true });
    }
    if (o.measure) return { lines: lines.length };

    const [r, g, b] = o.color;
    const parts = [], deco = [], fonts = {};
    if (o.bg) {
      const [bx0, by0, bx1, by1] = o.bg.rect, [br, bgc, bb] = o.bg.color;
      parts.push(enc(`${num(br)} ${num(bgc)} ${num(bb)} rg ${num(bx0)} ${num(by0)} ${num(bx1 - bx0)} ${num(by1 - by0)} re f\n`));
    }
    parts.push(enc(`BT 0 Tw 0 Tc ${num(r)} ${num(g)} ${num(b)} rg\n`));
    let current = null;
    lines.forEach((ln, k) => {
      const n = ln.words.length;
      if (!n) return;
      const start = ln.first ? o.x : left;
      const baseY = o.y + k * pitch;
      let x = start, extra = 0;
      if (o.align === "center" && alignRight != null) x = (left + alignRight) / 2 - ln.w / 2;
      else if (o.align === "right" && alignRight != null) x = alignRight - ln.w;
      else if (o.justify && o.width && !ln.last) {
        const gaps = ln.words.slice(0, -1).filter((w) => !w.tab).length; // les tabulations ne s'étirent pas
        if (gaps) extra = Math.max(0, (wrapRight - start - ln.w) / gaps);
      }
      const x0 = x;
      ln.words.forEach((w, j) => {
        for (const pc of w.pieces) {
          if (pc.rec !== current) { current = pc.rec; fonts[pc.rec.name] = pc.rec.obj; parts.push(enc(`/${pc.rec.name} ${num(size)} Tf\n`)); }
          parts.push(enc(`1 0 0 -1 ${num(x)} ${num(baseY)} Tm `), ...this._encode(pc.rec, pc.t));
          x += pc.w;
        }
        if (j < n - 1) x += w.space + (w.tab ? 0 : extra);
      });
      const th = Math.max(0.6, size * 0.06);
      if (o.underline) deco.push([x0, baseY + size * 0.11, x - x0, th]);
      if (o.strike) deco.push([x0, baseY - size * 0.32, x - x0, th]);
    });
    parts.push(enc("ET\n"));
    for (const [dx, dy, dw, dh] of deco) {
      if (dw > 0.5) parts.push(enc(`${num(r)} ${num(g)} ${num(b)} rg ${num(dx)} ${num(dy)} ${num(dw)} ${num(dh)} re f\n`));
    }
    const len = parts.reduce((s, p) => s + p.length, 0);
    const buf = new Uint8Array(len); let off = 0;
    for (const p of parts) { buf.set(p, off); off += p.length; }
    this._append(pageIdx, buf, { fonts });
    return { fidelity: original ? "original" : "substitute", missing, requested, lines: lines.length };
  }

  // ---------- Images ----------
  _drawImage(pageIdx, imageObj, rect) {
    const name = `ImEd${this.tag}${++uid}`;
    const [x0, y0, x1, y1] = rect, w = x1 - x0, h = y1 - y0;
    const xo = this.doc.addImage(imageObj);
    const ops = enc(`q ${num(w)} 0 0 ${num(-h)} ${num(x0)} ${num(y1)} cm /${name} Do Q\n`);
    this._append(pageIdx, ops, { xobjects: { [name]: xo } });
  }

  _removeImageAt(pageIdx, img, allImages) {
    const [x0, y0, x1, y1] = img.bbox;
    const inter = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const others = allImages.filter((o) => o.id !== img.id && inter(o.bbox, img.bbox));
    const rect = [x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5];
    this._redactRects(pageIdx, [rect], {
      images: others.length ? mupdf.PDFPage.REDACT_IMAGE_PIXELS : mupdf.PDFPage.REDACT_IMAGE_REMOVE,
      text: mupdf.PDFPage.REDACT_TEXT_NONE,
    });
  }

  deleteImage(pageIdx, img, all) { this._removeImageAt(pageIdx, img, all); }

  moveImage(pageIdx, img, all, rect) {
    this._removeImageAt(pageIdx, img, all);
    this._drawImage(pageIdx, img.image, rect);
  }

  replaceImage(pageIdx, img, all, bytes, rect = img.bbox) {
    this._removeImageAt(pageIdx, img, all);
    this._drawImage(pageIdx, new mupdf.Image(bytes), rect);
  }

  addImage(pageIdx, bytes, rect) { this._drawImage(pageIdx, new mupdf.Image(bytes), rect); }

  /** Rectangle plein (pour masquer du texte dans une image) */
  fillRect(pageIdx, rect, color) {
    const [x0, y0, x1, y1] = rect, [r, g, b] = color;
    this._append(pageIdx, enc(`${num(r)} ${num(g)} ${num(b)} rg ${num(x0)} ${num(y0)} ${num(x1 - x0)} ${num(y1 - y0)} re f\n`));
  }

  // ---------- Métadonnées et inventaire ----------
  metadata() {
    const out = {};
    for (const [k, key] of Object.entries(INFO)) {
      try { out[k] = this.doc.getMetaData(key) ?? ""; }
      catch { out[k] = ""; }
    }
    return out;
  }

  setMetadata(values) {
    for (const [k, v] of Object.entries(values || {})) {
      if (!INFO[k]) continue;
      this.doc.setMetaData(INFO[k], String(v ?? ""));
    }
    return this.metadata();
  }

  attachments() {
    try { return Object.keys(this.doc.getEmbeddedFiles() || {}); }
    catch { return []; }
  }

  _countOutline(items) {
    if (!Array.isArray(items)) return 0;
    return items.reduce((n, it) => n + 1 + this._countOutline(it.down), 0);
  }

  documentInfo() {
    let outline = null;
    try { outline = this.doc.loadOutline(); } catch {}
    let layers = 0;
    try { layers = this.doc.countLayers(); } catch {}
    return {
      pages: this.doc.countPages(),
      version: this.doc.getVersion?.() ?? "",
      repaired: this.doc.wasRepaired?.() ?? false,
      hasChanges: this.doc.hasUnsavedChanges?.() ?? false,
      encryption: this.doc.getMetaData("encryption") || "",
      attachments: this.attachments(),
      bookmarks: this._countOutline(outline),
      outline,
      layers,
      metadata: this.metadata(),
    };
  }

  // ---------- Pages ----------
  _invalidateDocFonts() {
    this.docFonts.clear();
    this.fontSamples.clear();
    this.docFontObjects.clear();
  }

  rotatePage(i, delta) {
    const page = this.doc.loadPage(i);
    try {
      const obj = page.getObject();
      const cur = obj.getInheritable("Rotate");
      const base = cur.isNumber() ? cur.asNumber() : 0;
      obj.put("Rotate", ((Math.round((base + delta) / 90) * 90) % 360 + 360) % 360);
    } finally { page.destroy(); }
    return this.pageInfo(i).rotation;
  }

  deletePage(i) {
    if (this.doc.countPages() <= 1) throw new Error("Un PDF doit conserver au moins une page.");
    this.doc.deletePage(i);
    return this.doc.countPages();
  }

  movePage(from, to) {
    const n = this.doc.countPages();
    if (from < 0 || from >= n) throw new Error("Page source invalide.");
    to = Math.max(0, Math.min(n - 1, to));
    if (from === to) return this.doc.countPages();
    const order = Array.from({ length: n }, (_, k) => k);
    const [item] = order.splice(from, 1);
    order.splice(to, 0, item);
    this.doc.rearrangePages(order);
    return this.doc.countPages();
  }

  duplicatePage(i) {
    const src = this._openInternal(this.snapshot());
    try { this.doc.graftPage(Math.min(i + 1, this.doc.countPages()), src, i); }
    finally { src.destroy(); }
    this._invalidateDocFonts();
    return this.doc.countPages();
  }

  insertPages(bytes, at = this.doc.countPages()) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 8) throw new Error("Fichier PDF invalide.");
    const src = mupdf.PDFDocument.openDocument(bytes, "application/pdf");
    try {
      if (src.needsPassword()) {
        const err = new Error("Le PDF à insérer est protégé par un mot de passe.");
        err.code = "PASSWORD_REQUIRED";
        throw err;
      }
      const n = src.countPages();
      const count = this.doc.countPages();
      const pos = Math.max(0, Math.min(count, Number.isInteger(at) ? at : count));
      for (let k = 0; k < n; k++) this.doc.graftPage(pos + k, src, k);
      this._invalidateDocFonts();
      return { inserted: n, count: this.doc.countPages(), at: pos };
    } finally { src.destroy(); }
  }

  extractPages(indices) {
    const list = [...new Set(indices)].filter((i) => Number.isInteger(i) && i >= 0 && i < this.doc.countPages());
    if (!list.length) throw new Error("Aucune page à extraire.");
    const out = new mupdf.PDFDocument();
    try {
      list.forEach((srcIndex, k) => out.graftPage(k, this.doc, srcIndex));
      for (const key of Object.values(INFO)) {
        const value = this.doc.getMetaData(key);
        if (value) out.setMetaData(key, value);
      }
      const buffer = out.saveToBuffer("garbage=compact,compress");
      try { return buffer.asUint8Array().slice(); }
      finally { buffer.destroy(); }
    } finally { out.destroy(); }
  }

  // ---------- Annotations ----------
  /** Texte couvert par un rectangle : un quadrilatère par ligne, pour le surligner. */
  textQuads(pageIdx, [x0, y0, x1, y1]) {
    const page = this.doc.loadPage(pageIdx), quads = [];
    let st, first = null, last = null;
    try {
      st = page.toStructuredText();
      st.walk({
        beginLine: () => { first = last = null; },
        onChar: (c, _o, _f, _s, q) => {
          if (!c.trim()) return;
          const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cy = (q[1] + q[3] + q[5] + q[7]) / 4;
          if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) { first ??= q; last = q; }
        },
        endLine: () => { if (first) quads.push([first[0], first[1], last[2], last[3], first[4], first[5], last[6], last[7]]); },
      });
    } finally { st?.destroy(); page.destroy(); }
    return quads;
  }

  addHighlight(pageIdx, quads, color = [1, 0.85, 0.1]) {
    if (!quads?.length) throw new Error("Aucun texte à surligner à cet endroit.");
    const page = this.doc.loadPage(pageIdx);
    try {
      const a = page.createAnnotation("Highlight");
      a.setColor(color);
      a.setQuadPoints(quads);
      a.update();
    } finally { page.destroy(); }
  }

  addNote(pageIdx, [x, y], text, color = [1, 0.8, 0.1]) {
    const page = this.doc.loadPage(pageIdx);
    try {
      const a = page.createAnnotation("Text");
      a.setRect([x, y, x + 20, y + 20]);
      a.setContents(String(text || ""));
      a.setColor(color);
      a.setIcon("Comment");
      a.update();
    } finally { page.destroy(); }
  }

  annotations(pageIdx) {
    const page = this.doc.loadPage(pageIdx);
    try {
      return page.getAnnotations().map((a, id) => {
        let text = "";
        try { text = a.getContents() || ""; } catch {}
        return { id, type: a.getType(), text };
      });
    } finally { page.destroy(); }
  }

  deleteAnnotation(pageIdx, id) {
    const page = this.doc.loadPage(pageIdx);
    try {
      const a = page.getAnnotations()[id];
      if (!a) throw new Error("Annotation introuvable.");
      page.deleteAnnotation(a);
    } finally { page.destroy(); }
  }

  // ---------- Filigrane ----------
  /** Texte en diagonale, semi-transparent, centré sur chaque page choisie. */
  async watermark({ text, pages, opacity = 0.18, color = [0.45, 0.45, 0.45], angle = 45 }) {
    text = String(text || "").replace(/\s+/g, " ").trim();
    if (!text) throw new Error("Saisissez le texte du filigrane.");
    const unicode = [...text].some((ch) => ch.codePointAt(0) > 255);
    const rec = await this._font("sans", true, false, unicode);
    let shown;
    if (rec.cid) {
      shown = "<";
      for (const ch of text) {
        const gid = rec.font.encodeCharacter(ch.codePointAt(0));
        if (!gid || gid > 0xFFFF) throw new Error(`La police du filigrane ne contient pas le caractère « ${ch} ».`);
        shown += gid.toString(16).padStart(4, "0");
      }
      shown = enc(shown + "> Tj\n");
    } else {
      shown = new Uint8Array([...enc("("), ...winAnsi(text), ...enc(") Tj\n")]);
    }
    const gs = this.doc.newDictionary();
    gs.put("Type", this.doc.newName("ExtGState"));
    gs.put("ca", this.doc.newReal(opacity));
    gs.put("CA", this.doc.newReal(opacity));
    const gsRef = this.doc.addObject(gs), gsName = `GSw${this.tag}${++uid}`;
    const unit = this._width(rec.font, text, 1);
    const rad = (angle * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad), ac = Math.abs(cos), as = Math.abs(sin);
    const [r, g, b] = color;
    for (const i of pages) {
      const { w, h } = this.pageSize(i);
      const size = Math.min(160, (0.82 * w) / (unit * ac + as), (0.82 * h) / (unit * as + ac));
      const tw = unit * size;
      // Point de départ de la ligne de base : le milieu du texte tombe au centre de la page.
      const x = w / 2 - (tw / 2) * cos + 0.35 * size * sin;
      const y = h / 2 + (tw / 2) * sin + 0.35 * size * cos;
      const head = enc(`q /${gsName} gs ${num(r)} ${num(g)} ${num(b)} rg BT /${rec.name} ${num(size)} Tf ${num(cos)} ${num(-sin)} ${num(-sin)} ${num(-cos)} ${num(x)} ${num(y)} Tm `);
      const tail = enc("ET Q\n");
      const body = new Uint8Array(head.length + shown.length + tail.length);
      body.set(head, 0); body.set(shown, head.length); body.set(tail, head.length + shown.length);
      this._append(i, body, { fonts: { [rec.name]: rec.obj }, gstates: { [gsName]: gsRef } });
    }
  }

  // ---------- Formulaires ----------
  widgets(i) {
    const page = this.doc.loadPage(i);
    try {
      return page.getWidgets().map((w, id) => {
        let value = "", options = [];
        try { value = w.getValue() ?? ""; } catch {}
        try { options = w.getOptions() || []; } catch {}
        return {
          id,
          type: w.getFieldType(),
          name: w.getName() || w.getLabel() || `Champ ${id + 1}`,
          label: w.getLabel() || "",
          value,
          options,
          readOnly: w.isReadOnly(),
          multiline: w.isMultiline?.(),
          password: w.isPassword?.(),
          rect: w.getRect(),
        };
      });
    } finally { page.destroy(); }
  }

  /** Nouveau champ de formulaire tracé sur la page : "text", "multiline" ou "checkbox". Renvoie son nom. */
  addField(pageIdx, rect, { type = "text", name = "" } = {}) {
    const doc = this.doc;
    const page = doc.loadPage(pageIdx);
    const po = page.getObject();
    const T = invert(page.getTransform());
    page.destroy();
    const at = (x, y) => [T[0] * x + T[2] * y + T[4], T[1] * x + T[3] * y + T[5]];
    const [ax, ay] = at(rect[0], rect[1]), [bx, by] = at(rect[2], rect[3]);
    const r = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    const w = r[2] - r[0], h = r[3] - r[1];
    const nm = (v) => doc.newName(v);
    const arr = (list) => { const a = doc.newArray(); for (const v of list) a.push(doc.newReal(v)); return a; };

    // Formulaire du document (créé s'il n'existe pas) avec les polices Helvetica et ZapfDingbats.
    const root = doc.getTrailer().get("Root");
    let form = root.get("AcroForm");
    if (!form.isDictionary()) { form = doc.addObject(doc.newDictionary()); root.put("AcroForm", form); }
    let fields = form.get("Fields");
    if (!fields.isArray()) { fields = doc.newArray(); form.put("Fields", fields); }
    let dr = form.get("DR");
    if (!dr.isDictionary()) { dr = doc.newDictionary(); form.put("DR", dr); }
    let fonts = dr.get("Font");
    if (!fonts.isDictionary()) { fonts = doc.newDictionary(); dr.put("Font", fonts); }
    const base = (key, font, encoding) => {
      if (!fonts.get(key).isNull()) return fonts.get(key);
      const f = doc.newDictionary();
      f.put("Type", nm("Font")); f.put("Subtype", nm("Type1")); f.put("BaseFont", nm(font));
      if (encoding) f.put("Encoding", nm(encoding));
      const ref = doc.addObject(f); fonts.put(key, ref); return ref;
    };
    base("Helv", "Helvetica", "WinAnsiEncoding");
    const zadb = base("ZaDb", "ZapfDingbats");
    if (form.get("DA").isNull()) form.put("DA", doc.newString("/Helv 0 Tf 0 g"));

    // Nom unique parmi les champs du document.
    const taken = new Set();
    for (let k = 0; k < fields.length; k++) { try { taken.add(fields.get(k).get("T").asString()); } catch {} }
    const stem = String(name || "").replace(/\s+/g, " ").trim().replace(/\./g, "_") || (type === "checkbox" ? "case" : "champ");
    let unique = stem;
    for (let n = 2; taken.has(unique); n++) unique = `${stem}_${n}`;

    const wd = doc.newDictionary();
    wd.put("Type", nm("Annot")); wd.put("Subtype", nm("Widget"));
    wd.put("Rect", arr(r)); wd.put("F", doc.newInteger(4)); wd.put("P", po);
    wd.put("T", doc.newString(unique));
    const mk = doc.newDictionary(); mk.put("BC", arr([0.45, 0.45, 0.45]));
    if (type === "checkbox") {
      wd.put("FT", nm("Btn")); wd.put("V", nm("Off")); wd.put("AS", nm("Off"));
      wd.put("DA", doc.newString("/ZaDb 0 Tf 0 g"));
      mk.put("CA", doc.newString("4"));
      // Apparences « Yes » (coche) et « Off » dessinées ici : tous les lecteurs les affichent.
      const frame = `0.45 0.45 0.45 RG 1 w 0.5 0.5 ${num(w - 1)} ${num(h - 1)} re S\n`;
      const size = Math.min(w, h) * 0.78;
      const tick = `q BT 0 g /ZaDb ${num(size)} Tf ${num((w - 0.846 * size) / 2)} ${num((h - 0.7 * size) / 2)} Td (4) Tj ET Q\n`;
      const xform = (ops) => {
        const d = doc.newDictionary(), res = doc.newDictionary(), rf = doc.newDictionary();
        d.put("Type", nm("XObject")); d.put("Subtype", nm("Form")); d.put("BBox", arr([0, 0, w, h]));
        rf.put("ZaDb", zadb); res.put("Font", rf); d.put("Resources", res);
        return doc.addStream(enc(ops), d);
      };
      const n = doc.newDictionary(); n.put("Yes", xform(frame + tick)); n.put("Off", xform(frame));
      const ap = doc.newDictionary(); ap.put("N", n); wd.put("AP", ap);
    } else {
      wd.put("FT", nm("Tx")); wd.put("V", doc.newString(""));
      const size = type === "multiline" ? 11 : Math.max(6, Math.min(12, Math.round(h * 0.6)));
      wd.put("DA", doc.newString(`/Helv ${size} Tf 0 g`));
      if (type === "multiline") wd.put("Ff", doc.newInteger(mupdf.PDFWidget.TX_FIELD_IS_MULTILINE));
    }
    wd.put("MK", mk);
    const ref = doc.addObject(wd);
    let annots = po.get("Annots");
    if (!annots.isArray()) { annots = doc.newArray(); po.put("Annots", annots); }
    annots.push(ref); fields.push(ref);

    // Apparence du champ texte calculée par MuPDF (cadre et police).
    if (type !== "checkbox") {
      const fresh = doc.loadPage(pageIdx);
      try {
        const widget = fresh.getWidgets().find((x) => { try { return x.getName() === unique; } catch { return false; } });
        widget?.update();
      } finally { fresh.destroy(); }
    }
    return unique;
  }

  deleteField(pageIdx, id) {
    const doc = this.doc, page = doc.loadPage(pageIdx);
    try {
      const widget = page.getWidgets()[id];
      if (!widget) throw new Error("Champ de formulaire introuvable.");
      const obj = widget.getObject();
      // Retirer aussi le champ de la liste du formulaire.
      const fields = doc.getTrailer().get("Root").get("AcroForm").get("Fields");
      if (fields.isArray() && obj.isIndirect()) {
        for (let k = fields.length - 1; k >= 0; k--) {
          const f = fields.get(k);
          if (f.isIndirect() && f.asIndirect() === obj.asIndirect()) fields.delete(k);
        }
      }
      page.deleteAnnotation(widget);
    } finally { page.destroy(); }
  }

  setWidget(i, id, value) {
    const page = this.doc.loadPage(i);
    try {
      const w = page.getWidgets()[id];
      if (!w) throw new Error("Champ de formulaire introuvable.");
      if (w.isReadOnly()) throw new Error("Ce champ est en lecture seule.");
      if (w.isText()) w.setTextValue(String(value ?? ""));
      else if (w.isChoice()) w.setChoiceValue(String(value ?? ""));
      else if (w.isCheckbox() || w.isRadioButton()) {
        const on = value === true || value === "true" || value === "Yes" || value === "On";
        const currentlyOn = w.getValue() !== "Off" && w.getValue() !== "";
        if (on !== currentlyOn) w.toggle();
      } else throw new Error("Ce type de champ n’est pas encore modifiable.");
      w.update();
    } finally { page.destroy(); }
  }
}
