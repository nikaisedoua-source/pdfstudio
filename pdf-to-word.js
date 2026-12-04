// PDF → Word (.docx) en gardant la mise en page.
// Chaque page est analysée avec MuPDF (texte, traits, formes, images) puis
// reconstruite en paragraphes, tableaux, formules et illustrations Word.
import * as mupdf from "./vendor/mupdf.js";
import { writeDocx } from "./docx-writer.js";

// Descente utilisée par Word pour placer la ligne de base en interligne « exact ».
const DESC = 0.216;

const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
const percentile = (a, p) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const yieldUI = () => new Promise((r) => setTimeout(r, 0));
const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const unionBox = (a, b) => (a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
const interBox = (a, b) => {
  const x0 = Math.max(a.x0, b.x0), y0 = Math.max(a.y0, b.y0), x1 = Math.min(a.x1, b.x1), y1 = Math.min(a.y1, b.y1);
  return x1 >= x0 && y1 >= y0 ? { x0, y0, x1, y1 } : null;
};
const gapBetween = (a, b) => Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
const cx = (b) => (b.x0 + b.x1) / 2;
const cy = (b) => (b.y0 + b.y1) / 2;
const contains = (o, b, tol = 1) => b.x0 >= o.x0 - tol && b.x1 <= o.x1 + tol && b.y0 >= o.y0 - tol && b.y1 <= o.y1 + tol;
const isSpace = (c) => !c.kind && (c.c === " " || c.c === " ");

function UF(n) {
  const p = Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; }
    return i;
  };
  return { find, union: (a, b) => { a = find(a); b = find(b); if (a !== b) p[a] = b; } };
}

function cluster1D(values, tol) {
  const s = [...values].sort((a, b) => a - b);
  const out = [];
  for (const v of s) {
    const last = out[out.length - 1];
    if (last && v - last.max <= tol) { last.sum += v; last.n++; last.max = v; }
    else out.push({ sum: v, n: 1, min: v, max: v });
  }
  return out.map((g) => g.sum / g.n);
}

// ---------------------------------------------------------------- polices

const FAMILY_RULES = [
  [/^(CMMI|CMSY|CMEX|CMBSY|CMMIB|MSAM|MSBM|EUFM|EUFB|EUSM|EURM|LMMath|LatinModernMath|STIXMath|STIXTwoMath|XITSMath|CambriaMath|Cambria-Math|TeXGyre\w*Math|txmi|txsy|txex|rtxmi|pxmi|pxsy|pxex|zxlr|Asana|Symbol|StandardSymbol|MTSY|MTEX|MTMI|MathematicalPi|Euclid)/i, "Cambria Math", "roman"],
  [/^(CMTT|CMSLTT|CMITT|LMMono|SFTT|txtt|NimbusMon|Courier|Cousine|LiberationMono|TeXGyreCursor|pcrr|Inconsolata|DejaVuSansMono|Menlo|Monaco)/i, "Courier New", "modern"],
  [/^Consolas/i, "Consolas", "modern"],
  [/^(CMSS|LMSans|SFSS|ECSS)/i, "Arial", "swiss"],
  [/^(CMR|CMBX|CMTI|CMSL|CMCSC|CMB\d|CMU|CMDUNH|CMFIB|LMRoman|SFRM|SFBX|SFTI|SFSL|SFCC|ECRM|ECBX|ECTI|ECSL|LatinModern|lmr)/i, "Cambria", "roman"],
  [/^(NimbusRom|NimbusRoman|Times|TeXGyreTermes|Termes|Tinos|LiberationSerif|txr|ptmr|utmr|STIXTwoText|STIX)/i, "Times New Roman", "roman"],
  [/^(ArialNarrow|Arial-Narrow)/i, "Arial Narrow", "swiss"],
  [/^(ArialBlack|Arial-Black)/i, "Arial Black", "swiss"],
  [/^(NimbusSan|Helvetica|Arial|Arimo|LiberationSans|TeXGyreHeros|phvr|uhvr)/i, "Arial", "swiss"],
  [/^Calibri/i, "Calibri", "swiss"],
  [/^Cambria/i, "Cambria", "roman"],
  [/^Candara/i, "Candara", "swiss"],
  [/^Constantia/i, "Constantia", "roman"],
  [/^Corbel/i, "Corbel", "swiss"],
  [/^Georgia/i, "Georgia", "roman"],
  [/^(Garamond|EBGaramond|AGaramond|AdobeGaramond)/i, "Garamond", "roman"],
  [/^(BookAntiqua|Palatino|URWPalladio|TeXGyrePagella|pplr|P052)/i, "Palatino Linotype", "roman"],
  [/^(Bookman|URWBookman|TeXGyreBonum|pbkl)/i, "Bookman Old Style", "roman"],
  [/^(CenturySchoolbook|NewCenturySchlbk|TeXGyreSchola|C059|pncr)/i, "Century Schoolbook", "roman"],
  [/^(CenturyGothic|URWGothic|TeXGyreAdventor|pagk)/i, "Century Gothic", "swiss"],
  [/^Verdana/i, "Verdana", "swiss"],
  [/^Tahoma/i, "Tahoma", "swiss"],
  [/^SegoeUI/i, "Segoe UI", "swiss"],
  [/^Trebuchet/i, "Trebuchet MS", "swiss"],
  [/^ComicSans/i, "Comic Sans MS", "auto"],
  [/^DejaVuSerif/i, "DejaVu Serif", "roman"],
  [/^DejaVuSans/i, "DejaVu Sans", "swiss"],
  [/^OpenSans/i, "Open Sans", "swiss"],
  [/^SourceSans/i, "Source Sans Pro", "swiss"],
  [/^NotoSans/i, "Noto Sans", "swiss"],
  [/^NotoSerif/i, "Noto Serif", "roman"],
  [/^GillSans/i, "Gill Sans MT", "swiss"],
  [/^FranklinGothic/i, "Franklin Gothic Book", "swiss"],
  [/^Wingdings/i, "Wingdings", "auto"],
  [/^(ZapfDingbats|Dingbats|ITCZapfDingbats)/i, "Segoe UI Symbol", "auto"],
  [/^GlyphLess/i, null, "roman"],
];
const SYMBOL_RE = /^(CMSY|CMEX|CMBSY|MSAM|MSBM|EUFM|EUFB|EUSM|EURM|LMMathSymbols|LMMathExtension|Symbol|StandardSymbol|MTSY|MTEX|txsy|txex|pxsy|pxex|Wingdings|ZapfDingbats|Dingbats)/i;
const BOLD_RE = /(bold|black|heavy|demi|semibold|-medi|medium|^cmbx|^cmb\d|^cmmib|^cmbsy|^sfbx|^ecbx|bd$)/i;
const ITALIC_RE = /(italic|oblique|ital$|ital-|-it$|boldit$|slant|^cmti|^cmmi|^cmsl|^cmbxti|^cmbxsl|^sfti|^ecti|^sfsl|^cmitt|kursiv)/i;
const BB = { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" };
const blackboard = (c) => BB[c] || String.fromCodePoint(0x1d538 + c.charCodeAt(0) - 65);

const fontCache = new Map();
function fontInfo(font) {
  const raw = font.getName?.() || "";
  let fi = fontCache.get(raw);
  if (fi) return fi;
  const name = raw.replace(/^[A-Z]{6}\+/, "");
  const compact = name.replace(/\s+/g, "");
  let family = null, generic = null, matched = false;
  for (const [re, fam, gen] of FAMILY_RULES) if (re.test(compact)) { family = fam; generic = gen; matched = true; break; }
  if (!matched) {
    let base = compact.split(/[-,+]/)[0].replace(/(PSMT|PS|MT|Std|Pro|LT|OT)$/, "");
    base = base.replace(/(Bold|Italic|Regular|Light|Medium|Semibold|Oblique|Roman|Book)+$/i, "") || base;
    family = base.replace(/([a-z])([A-Z])/g, "$1 $2").trim() || null;
    generic = font.isMono?.() ? "modern" : font.isSerif?.() ? "roman" : "swiss";
  }
  const symbol = SYMBOL_RE.test(compact);
  let bold = BOLD_RE.test(compact) || !!font.isBold?.();
  let italic = ITALIC_RE.test(compact) || !!font.isItalic?.();
  if (symbol) { italic = false; bold = /^CMBSY/i.test(compact); }
  fi = { family, generic: generic || "auto", bold, italic, bb: /^MSBM/i.test(compact), raw: name };
  fontCache.set(raw, fi);
  return fi;
}

const SPACE_W = { "Times New Roman": 0.25, Arial: 0.278, Cambria: 0.22, "Cambria Math": 0.22, "Courier New": 0.6, Calibri: 0.226, Garamond: 0.25 };

function rgbHex(color) {
  let rgb;
  const n = color?.length || 0;
  if (n === 1) rgb = [color[0], color[0], color[0]];
  else if (n === 3) rgb = color;
  else if (n === 4) { const [c, m, y, k] = color; rgb = [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]; }
  else rgb = [0, 0, 0];
  return rgb.map((v) => clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
const isWhite = (hex) => [0, 2, 4].every((i) => parseInt(hex.slice(i, i + 2), 16) >= 245);

// ---------------------------------------------------------------- extraction

function walkPath(path, ctm, ox, oy) {
  const subs = [];
  let cur = null;
  const tx = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4] - ox, ctm[1] * x + ctm[3] * y + ctm[5] - oy];
  path.walk({
    moveTo(x, y) { cur = { pts: [tx(x, y)], curved: false, closed: false }; subs.push(cur); },
    lineTo(x, y) { if (!cur) { cur = { pts: [], curved: false, closed: false }; subs.push(cur); } cur.pts.push(tx(x, y)); },
    curveTo(x1, y1, x2, y2, x3, y3) {
      if (!cur) { cur = { pts: [], curved: false, closed: false }; subs.push(cur); }
      cur.curved = true; cur.pts.push(tx(x1, y1), tx(x2, y2), tx(x3, y3));
    },
    closePath() { if (cur) cur.closed = true; },
  });
  return subs;
}

function bboxPts(subs) {
  let b = null;
  for (const s of subs) for (const [x, y] of s.pts) b = unionBox(b, { x0: x, y0: y, x1: x, y1: y });
  return b;
}

function cleanPts(s) {
  const pts = [];
  for (const p of s.pts) {
    const q = pts[pts.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 0.05 || Math.abs(q[1] - p[1]) > 0.05) pts.push(p);
  }
  if (pts.length > 2) {
    const a = pts[0], z = pts[pts.length - 1];
    if (Math.abs(a[0] - z[0]) < 0.05 && Math.abs(a[1] - z[1]) < 0.05) { pts.pop(); s.closed = true; }
  }
  return pts;
}

function axisRect(s) {
  if (s.curved) return null;
  const pts = cleanPts(s);
  if (pts.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4];
    if (Math.abs(a[0] - b[0]) > 0.3 && Math.abs(a[1] - b[1]) > 0.3) return null;
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function mkRule(dir, a0, a1, c, t, color, dash) {
  t = Math.max(0.1, t);
  return dir === "H"
    ? { dir, x0: a0, x1: a1, y: c, y0: c - t / 2, y1: c + t / 2, t, color, dash }
    : { dir, y0: a0, y1: a1, x: c, x0: c - t / 2, x1: c + t / 2, t, color, dash };
}

function extractPage(page) {
  const b = page.getBounds();
  const ox = b[0], oy = b[1], W = b[2] - b[0], H = b[3] - b[1];
  const chars = [], slines = [];
  let cur = null, dir = [1, 0];
  const st = page.toStructuredText("preserve-whitespace");
  try {
    st.walk({
      beginLine(bbox, wmode, d) {
        dir = d || [1, 0];
        cur = { id: slines.length, text: "" };
        slines.push(cur);
      },
      onChar(c, origin, font, size, quad, color) {
        if (!cur) { cur = { id: slines.length, text: "" }; slines.push(cur); }
        const fi = fontInfo(font);
        if (fi.bb && c >= "A" && c <= "Z") c = blackboard(c);
        cur.text += c;
        const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
        chars.push({
          c,
          x0: Math.min(...xs) - ox, x1: Math.max(...xs) - ox,
          y0: Math.min(...ys) - oy, y1: Math.max(...ys) - oy,
          base: origin[1] - oy, size: size || 10, fi, color: rgbHex(color), sl: cur.id, seq: chars.length,
          rot: Math.abs(dir[1]) > 0.1 || dir[0] < 0,
        });
      },
    });
  } finally {
    st.destroy?.();
  }

  const rules = [], boxes = [], shapes = [], images = [], glyphs = [];
  const clips = [];
  let maskDepth = 0, tileDepth = 0, ignored = false;
  const curClip = () => (clips.length ? clips[clips.length - 1] : null);
  const pushClip = (bb) => {
    const c = curClip();
    clips.push(c && bb ? interBox(c, bb) || { x0: 0, y0: 0, x1: 0, y1: 0 } : bb || c);
  };
  const clipBox = (bb) => {
    const c = curClip();
    return c ? interBox(c, bb) : bb;
  };
  const skip = () => maskDepth > 0 || tileDepth > 0;
  const quadBox = (ctm) => {
    const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [ctm[0] * x + ctm[2] * y + ctm[4] - ox, ctm[1] * x + ctm[3] * y + ctm[5] - oy]);
    return bboxPts([{ pts }]);
  };

  const dev = new mupdf.Device({
    fillPath(path, evenOdd, ctm, cs, color, alpha) {
      if (skip() || alpha < 0.05) return;
      const hex = rgbHex(color);
      const subs = walkPath(path, ctm, ox, oy);
      if (!subs.length) return;
      const rects = subs.map(axisRect);
      if (rects.every(Boolean)) {
        for (const r0 of rects) {
          const r = clipBox(r0);
          if (!r) continue;
          const w = r.x1 - r.x0, h = r.y1 - r.y0;
          if (w < 0.05 && h < 0.05) continue;
          if (h <= 2.5 && w >= 3 * h && w > 2) rules.push(mkRule("H", r.x0, r.x1, (r.y0 + r.y1) / 2, h, hex, false));
          else if (w <= 2.5 && h >= 3 * w && h > 2) rules.push(mkRule("V", r.y0, r.y1, (r.x0 + r.x1) / 2, w, hex, false));
          else if (!isWhite(hex)) boxes.push({ ...r, color: hex });
        }
        return;
      }
      const bb = bboxPts(subs);
      const r = bb && clipBox(bb);
      if (r && area(r) > 0.01) shapes.push({ ...r, weak: isWhite(hex) });
    },
    strokePath(path, stroke, ctm, cs, color, alpha) {
      if (skip() || alpha < 0.05) return;
      const hex = rgbHex(color);
      const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) || 1;
      const lw = Math.max(0.1, (stroke.getLineWidth() || 0) * scale);
      const dashes = stroke.getDashes?.();
      const dash = !!(dashes && dashes.length);
      const subs = walkPath(path, ctm, ox, oy);
      for (const s of subs) {
        if (!s.curved) {
          const pts = cleanPts(s);
          const segs = [];
          for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]);
          if (s.closed && pts.length > 2) segs.push([pts[pts.length - 1], pts[0]]);
          const axis = segs.length && segs.every(([a, b]) => Math.abs(a[0] - b[0]) < 0.3 || Math.abs(a[1] - b[1]) < 0.3);
          if (axis) {
            for (const [a, b] of segs) {
              if (Math.abs(a[1] - b[1]) < 0.3) {
                const r = clipBox({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: a[1], y1: a[1] });
                if (r && r.x1 - r.x0 > 0.5) rules.push(mkRule("H", r.x0, r.x1, a[1], lw, hex, dash));
              } else {
                const r = clipBox({ y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), x0: a[0], x1: a[0] });
                if (r && r.y1 - r.y0 > 0.5) rules.push(mkRule("V", r.y0, r.y1, a[0], lw, hex, dash));
              }
            }
            continue;
          }
        }
        const bb = bboxPts([s]);
        if (!bb) continue;
        const r = clipBox({ x0: bb.x0 - lw / 2, y0: bb.y0 - lw / 2, x1: bb.x1 + lw / 2, y1: bb.y1 + lw / 2 });
        if (r) shapes.push({ ...r, weak: isWhite(hex) });
      }
    },
    clipPath(path, evenOdd, ctm) { pushClip(bboxPts(walkPath(path, ctm, ox, oy))); },
    clipStrokePath(path, stroke, ctm) { pushClip(bboxPts(walkPath(path, ctm, ox, oy))); },
    clipText() { pushClip(null); },
    clipStrokeText() { pushClip(null); },
    clipImageMask(image, ctm) { pushClip(quadBox(ctm)); },
    popClip() { clips.pop(); },
    beginMask() { maskDepth++; },
    endMask() { maskDepth = Math.max(0, maskDepth - 1); pushClip(null); },
    beginTile(area_) {
      if (!skip()) {
        const r = clipBox({ x0: area_[0] - ox, y0: area_[1] - oy, x1: area_[2] - ox, y1: area_[3] - oy });
        if (r) shapes.push({ ...r, weak: false });
      }
      tileDepth++;
      return 0;
    },
    endTile() { tileDepth = Math.max(0, tileDepth - 1); },
    fillImage(image, ctm, alpha) {
      if (skip()) return;
      const r = clipBox(quadBox(ctm));
      if (r && area(r) > 1) images.push({ ...r, pw: image.getWidth?.() || 0, ph: image.getHeight?.() || 0 });
    },
    fillImageMask(image, ctm) {
      if (skip()) return;
      const r = clipBox(quadBox(ctm));
      if (r && area(r) > 0.5) shapes.push({ ...r, weak: false });
    },
    fillShade() {
      if (skip()) return;
      const c = curClip();
      if (c && area(c) > 0.5 && area(c) < W * H * 0.9) shapes.push({ ...c, weak: false });
    },
    ignoreText() { ignored = true; },
    // Glyphes sans équivalent Unicode (grandes parenthèses TeX…) : boîte exacte, rendus en image.
    fillText(text, ctm, cs, color, alpha) {
      if (skip() || alpha < 0.05) return;
      text.walk({
        showGlyph(font, trm, gid, uni) {
          if (uni >= 0 && uni !== 0xfffd) return;
          const t = new mupdf.Text();
          t.showGlyph(font, trm, gid, 0xfffd);
          const b = t.getBounds(null, ctm);
          const r = { x0: b[0] - ox, y0: b[1] - oy, x1: b[2] - ox, y1: b[3] - oy };
          if (r.x1 - r.x0 < 0.2 || r.y1 - r.y0 < 0.2 || r.x1 - r.x0 > W / 2 || r.y1 - r.y0 > H / 2) { t.destroy?.(); return; }
          glyphs.push({ ...r, text: t, ctm, color: [...color], cs });
        },
      });
    },
  });
  try {
    page.run(dev, mupdf.Matrix.identity);
    dev.close();
  } finally {
    dev.destroy?.();
  }

  const links = [];
  try {
    for (const l of page.getLinks()) {
      if (!l.isExternal?.()) continue;
      const uri = l.getURI?.();
      if (!uri || !/^(https?:|mailto:|ftp:)/i.test(uri)) continue;
      const lb = l.getBounds();
      links.push({ x0: lb[0] - ox, y0: lb[1] - oy, x1: lb[2] - ox, y1: lb[3] - oy, uri });
    }
  } catch { /* pas de liens */ }
  for (const c of chars) {
    const l = links.find((k) => cx(c) >= k.x0 && cx(c) <= k.x1 && cy(c) >= k.y0 && cy(c) <= k.y1);
    if (l) c.link = l.uri;
  }

  // Les caractères « � » couverts par un glyphe mesuré sont remplacés par celui-ci.
  if (glyphs.length) {
    for (const c of chars) {
      if (c.c !== "\ufffd") continue;
      const g = glyphs.find((k) => !k.char && Math.abs(k.x0 - c.x0) < 1.5 && Math.min(k.y1, c.y1 + 2 * c.size) > Math.max(k.y0, c.y0 - 2 * c.size));
      if (g) {
        g.char = c; c.drop = true; g.size = c.size; g.sl = c.sl;
        // Grands délimiteurs : centrés sur l'axe mathématique (≈ 0,25 corps au-dessus de la ligne de base).
        g.base = g.y1 - g.y0 > 1.4 * c.size ? (g.y0 + g.y1) / 2 + 0.25 * c.size : c.base;
      }
    }
    for (let i = chars.length - 1; i >= 0; i--) if (chars[i].drop) chars.splice(i, 1);
  }
  return { W, H, ox, oy, chars, slines, rules, boxes, shapes, images, glyphs: glyphs.filter((g) => g.char), freeGlyphs: glyphs.filter((g) => !g.char), ignored };
}

// ---------------------------------------------------------------- en-têtes / pieds

const zoneOf = (b, H) => (b.y1 < H * 0.12 ? "h" : b.y0 > H * 0.88 ? "f" : null);
const sigOf = (t) => t.replace(/\s+/g, " ").trim().replace(/\d+/g, "#").toLowerCase();

function slineBoxes(data) {
  const map = new Map();
  for (const c of data.chars) {
    if (isSpace(c)) continue;
    let e = map.get(c.sl);
    if (!e) { e = { box: null, n: 0, sizes: [], bases: [] }; map.set(c.sl, e); }
    e.box = unionBox(e.box, c);
    e.n++;
    e.sizes.push(c.size);
    e.bases.push(c.base);
  }
  return map;
}

function lineKey(data, sl, box) {
  const zone = zoneOf(box, data.H);
  if (!zone) return null;
  const sig = sigOf(data.slines[sl]?.text || "");
  if (!sig) return null;
  const pos = zone === "h" ? box.y0 : data.H - box.y1;
  return { zone, key: `${zone}|${sig}|${Math.round(pos / 6)}` };
}

function summarize(data, stats) {
  const { W, H } = data;
  const info = { W, H, keys: new Set(), zoneLines: [], zoneGraphics: [], body: null };
  const sl = slineBoxes(data);
  const zoneSl = new Set();
  // Une ligne traversée par un filet vertical appartient à un tableau, pas à l'en-tête.
  const inGrid = (b) => data.rules.some((r) => r.dir === "V" && Math.min(r.y1, b.y1) - Math.max(r.y0, b.y0) > 0.5 * (b.y1 - b.y0));
  for (const [id, e] of sl) {
    const k = inGrid(e.box) ? null : lineKey(data, id, e.box);
    if (k) { info.zoneLines.push({ ...e.box, ...k }); info.keys.add(k.key); zoneSl.add(id); continue; }
    info.body = unionBox(info.body, e.box);
  }
  for (const c of data.chars) {
    if (isSpace(c) || zoneSl.has(c.sl)) continue;
    const s = Math.round(c.size * 2) / 2;
    stats.size.set(s, (stats.size.get(s) || 0) + 1);
    if (c.fi.family) stats.font.set(c.fi.family, (stats.font.get(c.fi.family) || 0) + 1);
  }
  // Interligne : lignes consécutives de même taille.
  const seq = [...sl.entries()].filter(([id]) => !zoneSl.has(id)).map(([id, e]) => ({ id, box: e.box, size: median(e.sizes), base: median(e.bases) }));
  for (let i = 0; i + 1 < seq.length; i++) {
    const a = seq[i], b = seq[i + 1];
    const d = b.base - a.base;
    if (Math.abs(a.size - b.size) < 0.6 && d > 0.95 * a.size && d < 1.8 * a.size && Math.min(a.box.x1, b.box.x1) > Math.max(a.box.x0, b.box.x0)) stats.ratios.push(d / a.size);
  }
  const page = W * H;
  for (const g of [...data.rules, ...data.boxes, ...data.shapes, ...data.images]) {
    if (area(g) > page * 0.85) continue;
    if (g.y1 < H * 0.12 || g.y0 > H * 0.88) info.zoneGraphics.push({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, rule: !!g.dir && g.dir === "H" });
    else info.body = unionBox(info.body, g);
  }
  return info;
}

// ---------------------------------------------------------------- rendu des illustrations

function noTextDevice(target) {
  return new mupdf.Device({
    fillPath: (p, eo, ctm, cs, col, a) => target.fillPath(p, eo, ctm, cs, col, a),
    strokePath: (p, st, ctm, cs, col, a) => target.strokePath(p, st, ctm, cs, col, a),
    clipPath: (p, eo, ctm) => target.clipPath(p, eo, ctm),
    clipStrokePath: (p, st, ctm) => target.clipStrokePath(p, st, ctm),
    clipText: (t, ctm) => target.clipText(t, ctm),
    clipStrokeText: (t, st, ctm) => target.clipStrokeText(t, st, ctm),
    fillShade: (s, ctm, a) => target.fillShade(s, ctm, a),
    fillImage: (im, ctm, a) => target.fillImage(im, ctm, a),
    fillImageMask: (im, ctm, cs, col, a) => target.fillImageMask(im, ctm, cs, col, a),
    clipImageMask: (im, ctm) => target.clipImageMask(im, ctm),
    popClip: () => target.popClip(),
    beginMask: (area_, lum, cs, col) => target.beginMask(area_, lum, cs, col),
    endMask: () => target.endMask(),
    beginGroup: (area_, cs, iso, ko, bm, a) => target.beginGroup(area_, cs, iso, ko, bm, a),
    endGroup: () => target.endGroup(),
    beginTile: (area_, view, xs, ys, ctm, id) => target.beginTile(area_, view, xs, ys, ctm, id),
    endTile: () => target.endTile(),
  });
}

function fnv(bytes) {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(bytes.length / 65536));
  for (let i = 0; i < bytes.length; i += step) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(16)}-${bytes.length}`;
}

function addMedia(ctx, data, ext) {
  const key = fnv(data);
  if (ctx.mediaKeys.has(key)) return ctx.mediaKeys.get(key);
  const index = ctx.media.length;
  ctx.media.push({ name: `image${index + 1}.${ext}`, data });
  ctx.mediaKeys.set(key, index);
  return index;
}

function renderBox(ctx, box, { withText = true, jpeg = false, scale = 3 } = {}) {
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const s = Math.max(0.5, Math.min(scale, 2600 / Math.max(bw, bh, 1)));
  const ix = [Math.floor(box.x0 * s), Math.floor(box.y0 * s), Math.ceil(box.x1 * s), Math.ceil(box.y1 * s)];
  if (ix[2] - ix[0] < 1) ix[2] = ix[0] + 1;
  if (ix[3] - ix[1] < 1) ix[3] = ix[1] + 1;
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, ix, false);
  pix.clear(255);
  const draw = new mupdf.DrawDevice(mupdf.Matrix.identity, pix);
  const m = [s, 0, 0, s, -ctx.ox * s, -ctx.oy * s];
  try {
    if (withText) ctx.page.run(draw, m);
    else {
      const dev = noTextDevice(draw);
      try { ctx.page.run(dev, m); dev.close(); }
      catch { /* repli : rendu complet */ dev.destroy?.(); ctx.page.run(draw, m); }
      finally { try { dev.destroy?.(); } catch { /* déjà libéré */ } }
    }
    draw.close();
    const data = jpeg ? pix.asJPEG(88) : pix.asPNG();
    return addMedia(ctx, data, jpeg ? "jpeg" : "png");
  } finally {
    draw.destroy?.();
    pix.destroy?.();
  }
}

function renderGlyph(ctx, g) {
  const s = 6;
  const box = { x0: g.x0 - 0.3, y0: g.y0 - 0.3, x1: g.x1 + 0.3, y1: g.y1 + 0.3 };
  const ix = [Math.floor(box.x0 * s), Math.floor(box.y0 * s), Math.ceil(box.x1 * s), Math.ceil(box.y1 * s)];
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, ix, false);
  pix.clear(255);
  const draw = new mupdf.DrawDevice(mupdf.Matrix.identity, pix);
  try {
    const m = mupdf.Matrix.concat(g.ctm, [s, 0, 0, s, -ctx.ox * s, -ctx.oy * s]);
    draw.fillText(g.text, m, g.cs, g.color, 1);
    draw.close();
    return { media: addMedia(ctx, pix.asPNG(), "png"), ...box };
  } finally {
    draw.destroy?.();
    pix.destroy?.();
  }
}

// ---------------------------------------------------------------- tableaux

function detectTables(rules, shapes, chars) {
  const H = [], V = [];
  rules.forEach((r, i) => (r.dir === "H" ? H : V).push(i));
  if (H.length < 2 || V.length < 2) return [];
  const uf = UF(rules.length);
  const T = 2;
  for (const i of H) {
    const h = rules[i];
    for (const j of V) {
      const v = rules[j];
      if (!(v.x >= h.x0 - T && v.x <= h.x1 + T && h.y >= v.y0 - T && h.y <= v.y1 + T)) continue;
      // Un trait qui ne dépasse l'autre que de quelques points appartient à une autre structure
      // (tableau imbriqué débordant légèrement de sa cellule) : pas de jonction.
      const over = (d) => d > T && d < 6;
      const endsAt = (x) => V.some((k) => k !== j && Math.abs(rules[k].x - x) <= T && h.y >= rules[k].y0 - T && h.y <= rules[k].y1 + T);
      if (over(h.x1 - v.x) && endsAt(h.x1)) continue;
      if (over(v.x - h.x0) && endsAt(h.x0)) continue;
      uf.union(i, j);
    }
  }
  const comps = new Map();
  rules.forEach((r, i) => {
    const k = uf.find(i);
    if (!comps.has(k)) comps.set(k, []);
    comps.get(k).push(r);
  });
  const tables = [];
  for (const comp of comps.values()) {
    const hs = comp.filter((r) => r.dir === "H"), vs = comp.filter((r) => r.dir === "V");
    if (hs.length < 2 || vs.length < 2) continue;
    const xs = cluster1D([...vs.map((v) => v.x), ...hs.flatMap((h) => [h.x0, h.x1])], 3);
    const ys = cluster1D([...hs.map((h) => h.y), ...vs.flatMap((v) => [v.y0, v.y1])], 3);
    if (xs.length < 2 || ys.length < 2) continue;
    const nc = xs.length - 1, nr = ys.length - 1;
    const hE = ys.map((y) => xs.slice(0, -1).map((x, j) => {
      const mid = (x + xs[j + 1]) / 2;
      return hs.find((h) => Math.abs(h.y - y) <= 3 && h.x0 <= mid && h.x1 >= mid) || null;
    }));
    const vE = xs.map((x) => ys.slice(0, -1).map((y, i) => {
      const mid = (y + ys[i + 1]) / 2;
      return vs.find((v) => Math.abs(v.x - x) <= 3 && v.y0 <= mid && v.y1 >= mid) || null;
    }));
    const t = { x0: xs[0], x1: xs[nc], y0: ys[0], y1: ys[nr], xs, ys, hE, vE, rules: comp };
    if (t.x1 - t.x0 < 8 || t.y1 - t.y0 < 6) continue;
    // Une forme qui traverse un trait de la grille : c'est un dessin, pas un tableau.
    const crosses = shapes.some((s) => {
      if (!interBox(s, t) || s.weak) return false;
      return comp.some((r) => (r.dir === "H"
        ? s.y0 < r.y - 3 && s.y1 > r.y + 3 && Math.min(s.x1, r.x1) - Math.max(s.x0, r.x0) > 3
        : s.x0 < r.x - 3 && s.x1 > r.x + 3 && Math.min(s.y1, r.y1) - Math.max(s.y0, r.y0) > 3));
    });
    if (crosses) continue;
    const inside = chars.filter((c) => !isSpace(c) && contains(t, c, 0.5));
    if (nc === 1 && nr === 1) {
      if (!inside.length) continue;
      // Formes collées au cadre : schéma.
      if (shapes.some((s) => !s.weak && gapBetween(s, t) < 1 && !contains(t, s, -1))) continue;
      // Cadre autour d'un mot dans une ligne : pas un tableau.
      const band = chars.some((c) => !isSpace(c) && !contains(t, c, 0.5) && c.base > t.y0 && c.base < t.y1 && gapBetween(c, t) < 6);
      if (band) continue;
    }
    tables.push(t);
  }
  return tables;
}

const upperIndex = (arr, v) => {
  let i = 0;
  while (i < arr.length - 2 && v > arr[i + 1]) i++;
  return i;
};
const emptyPool = () => ({ chars: [], rules: [], boxes: [], shapes: [], images: [], tables: [], floats: [] });

// Étiquette posée juste à gauche d'un tableau (« 2. » devant un tableau de signes) :
// elle devient une colonne sans bordure, sinon Word la rejetterait sous le tableau.
function withSideLabel(t, reg, pool) {
  const x0 = t.xs[0], y0 = t.ys[0], y1 = t.ys[t.ys.length - 1];
  const bySl = new Map();
  for (const c of pool.chars) {
    if (isSpace(c) || c.rot) continue;
    if (!bySl.has(c.sl)) bySl.set(c.sl, []);
    bySl.get(c.sl).push(c);
  }
  const side = [];
  for (const line of bySl.values()) {
    const L = { x0: Math.min(...line.map((c) => c.x0)), x1: Math.max(...line.map((c) => c.x1)), y0: Math.min(...line.map((c) => c.y0)), y1: Math.max(...line.map((c) => c.y1)) };
    if (L.x1 < x0 - 0.5 && x0 - L.x1 < 25 && L.x0 >= reg.left - 2 && L.y0 >= y0 - 1 && L.y1 <= y1 + 1) side.push(L);
    else if (L.x1 >= x0 - 0.5 && L.x0 < x0 && Math.min(L.y1, y1) > Math.max(L.y0, y0)) return t;
  }
  if (!side.length) return t;
  const sx = Math.min(...side.map((L) => L.x0));
  if (x0 - sx > 60) return t;
  const nr = t.ys.length - 1;
  return { ...t, side: true, xs: [Math.max(reg.left - 2, sx - 3), ...t.xs], vE: [new Array(nr).fill(null), ...t.vE], hE: t.hE.map((row) => [null, ...row]) };
}

function buildTable(ctx, t0, reg, pool, depth) {
  const t = withSideLabel(t0, reg, pool);
  const { xs, ys } = t;
  const nr = ys.length - 1, nc = xs.length - 1;
  const id = (r, c) => r * nc + c;
  const uf = UF(nr * nc);
  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      if (c + 1 < nc && !t.vE[c + 1][r]) uf.union(id(r, c), id(r, c + 1));
      if (r + 1 < nr && !t.hE[r + 1][c]) uf.union(id(r, c), id(r + 1, c));
    }
  }
  const groups = new Map();
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const k = uf.find(id(r, c));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push([r, c]);
  }
  const cellAt = new Array(nr * nc);
  const cells = [];
  for (const g of groups.values()) {
    const r0 = Math.min(...g.map((p) => p[0])), r1 = Math.max(...g.map((p) => p[0]));
    const c0 = Math.min(...g.map((p) => p[1])), c1 = Math.max(...g.map((p) => p[1]));
    if (g.length === (r1 - r0 + 1) * (c1 - c0 + 1)) {
      const cell = { r0, r1, c0, c1, pool: emptyPool(), shd: null };
      cells.push(cell);
      for (const [r, c] of g) cellAt[id(r, c)] = cell;
    } else {
      for (const [r, c] of g) {
        const cell = { r0: r, r1: r, c0: c, c1: c, pool: emptyPool(), shd: null };
        cells.push(cell);
        cellAt[id(r, c)] = cell;
      }
    }
  }
  const inT = (x, y) => x >= xs[0] - 0.5 && x <= xs[nc] + 0.5 && y >= ys[0] - 0.5 && y <= ys[nr] + 0.5;
  const locate = (x, y) => cellAt[id(upperIndex(ys, y), upperIndex(xs, x))];
  const cellBox = (cell) => ({ x0: xs[cell.c0], x1: xs[cell.c1 + 1], y0: ys[cell.r0], y1: ys[cell.r1 + 1] });
  for (const kind of ["chars", "rules", "shapes", "images", "boxes", "tables", "floats"]) {
    pool[kind] = pool[kind].filter((it) => {
      if (it === t0) return false;
      const x = cx(it), y = cy(it);
      if (!inT(x, y)) return true;
      if (kind === "boxes") {
        let used = false;
        for (const cell of cells) {
          const cb = cellBox(cell);
          const ib = interBox(cb, it);
          if (ib && area(ib) >= 0.85 * area(cb)) { cell.shd = it.color; used = true; }
        }
        if (used) return false;
      }
      locate(x, y).pool[kind].push(it);
      return false;
    });
  }
  // Marges intérieures des cellules.
  const pads = [];
  for (const cell of cells) {
    if (t.side && cell.c0 === 0) continue;
    const cs = cell.pool.chars.filter((c) => !isSpace(c));
    // Le plus petit des deux côtés : un contenu centré ne doit pas gonfler la marge.
    if (cs.length) pads.push(Math.min(Math.min(...cs.map((c) => c.x0)) - xs[cell.c0], xs[cell.c1 + 1] - Math.max(...cs.map((c) => c.x1))));
  }
  // La cellule la plus serrée fixe la marge : sinon son texte, un peu plus large dans Word, passerait à la ligne.
  // (on en garde la moitié : les polices de Word sont souvent un peu plus larges que celles du PDF).
  const pad = clamp(Math.min((percentile(pads, 0.25) ?? 3) - 0.3, pads.length ? 0.5 * Math.min(...pads) : 3), 0.5, 8);
  const edge = (r) => (r ? { w: r.t, color: r.color, style: r.dash ? "dashed" : "single" } : null);
  const rows = [];
  for (let r = 0; r < nr; r++) {
    // Word ajoute l'épaisseur du filet du haut à la hauteur de ligne.
    const topW = Math.max(0, ...t.hE[r].map((e) => (e ? e.t : 0)));
    const row = { h: Math.max(1, ys[r + 1] - ys[r] - topW), cells: [] };
    for (let c = 0; c < nc;) {
      const cell = cellAt[id(r, c)];
      const X0 = xs[cell.c0], X1 = xs[cell.c1 + 1];
      let vmerge;
      if (cell.r1 > cell.r0) vmerge = r === cell.r0 ? "restart" : "continue";
      const borders = {
        top: r === cell.r0 ? edge(t.hE[r][cell.c0]) : null,
        bottom: r === cell.r1 ? edge(t.hE[r + 1][cell.c0]) : null,
        left: edge(t.vE[cell.c0][r]),
        right: edge(t.vE[cell.c1 + 1][r]),
      };
      let blocks = [];
      if (r === cell.r0) {
        const sub = { x0: X0, x1: X1, y0: ys[cell.r0], y1: ys[cell.r1 + 1], left: X0 + pad, right: X1 - pad, top: ys[cell.r0] };
        blocks = layoutRegion(ctx, sub, cell.pool, depth + 1);
      }
      row.cells.push({ w: X1 - X0, span: cell.c1 - cell.c0 + 1, vmerge, borders, shd: cell.shd, blocks });
      c = cell.c1 + 1;
    }
    rows.push(row);
  }
  const grid = xs.slice(0, -1).map((x, j) => xs[j + 1] - x);
  const block = { t: "tbl", grid, indent: xs[0] - reg.left + ctx.tableShift, cellMar: { l: pad, r: pad, t: 0, b: 0 }, rows };
  return { kind: "tbl", y0: ys[0], y1: ys[nr], block };
}

// ---------------------------------------------------------------- illustrations

function makeWords(chars) {
  const by = new Map();
  for (const c of chars) {
    if (isSpace(c) || c.kind) continue;
    if (!by.has(c.sl)) by.set(c.sl, []);
    by.get(c.sl).push(c);
  }
  const words = [];
  for (const cs of by.values()) {
    cs.sort((a, b) => a.x0 - b.x0);
    const lineWords = [];
    let w = null;
    for (const c of cs) {
      if (!w || c.x0 - w.x1 > 0.25 * c.size || Math.abs(c.base - w.base) > 0.8 * c.size) {
        w = { chars: [], x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, base: c.base };
        lineWords.push(w);
      }
      w.chars.push(c);
      w.x0 = Math.min(w.x0, c.x0); w.x1 = Math.max(w.x1, c.x1);
      w.y0 = Math.min(w.y0, c.y0); w.y1 = Math.max(w.y1, c.y1);
    }
    const n = cs.length;
    for (const x of lineWords) { x.isolated = lineWords.length <= 2 && n <= 6; words.push(x); }
  }
  return words;
}

function clusterGraphics(items, rules, words, opts = {}) {
  const GAP = opts.gap ?? 3;
  const list = items.filter((s) => area(s) > 0 || s.x1 - s.x0 > 0.5 || s.y1 - s.y0 > 0.5);
  if (!list.length) return [];
  const order = list.map((_, i) => i).sort((a, b) => list[a].x0 - list[b].x0);
  const uf = UF(list.length);
  for (let a = 0; a < order.length; a++) {
    const A = list[order[a]];
    for (let b = a + 1; b < order.length; b++) {
      const B = list[order[b]];
      if (B.x0 > A.x1 + GAP) break;
      if (gapBetween(A, B) <= GAP) uf.union(order[a], order[b]);
    }
  }
  const map = new Map();
  list.forEach((s, i) => {
    const k = uf.find(i);
    if (!map.has(k)) map.set(k, { box: null, items: [], rules: [], words: [] });
    const C = map.get(k);
    C.items.push(s);
    C.box = unionBox(C.box, s);
  });
  let clusters = [...map.values()].filter((C) => C.items.some((s) => !s.weak));
  // Traits qui touchent un dessin (axes, flèches…).
  let changed = true;
  const free = new Set(rules);
  while (changed && free.size) {
    changed = false;
    for (const r of [...free]) {
      for (const C of clusters) {
        const e = { x0: C.box.x0 - 2, y0: C.box.y0 - 2, x1: C.box.x1 + 2, y1: C.box.y1 + 2 };
        if (interBox(e, r)) { C.rules.push(r); C.box = unionBox(C.box, r); free.delete(r); changed = true; break; }
      }
    }
  }
  // Fusion des groupes qui se chevauchent.
  changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        if (gapBetween(clusters[i].box, clusters[j].box) <= 0.5) {
          const A = clusters[i], B = clusters[j];
          A.items.push(...B.items); A.rules.push(...B.rules); A.box = unionBox(A.box, B.box);
          clusters.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  // Étiquettes : mots dans le dessin ou petits mots isolés tout près (mesuré sur le dessin seul).
  const taken = new Set();
  for (const C of clusters) {
    const g = { ...C.box };
    const big = area(g) > 150;
    for (const w of words) {
      if (taken.has(w)) continue;
      const x = cx(w), y = cy(w);
      const inside = x >= g.x0 - 0.5 && x <= g.x1 + 0.5 && y >= g.y0 - 0.5 && y <= g.y1 + 0.5;
      const near = !inside && opts.labels !== false && big && w.isolated && gapBetween(w, g) <= 10;
      if (inside || near) { C.words.push(w); taken.add(w); C.box = unionBox(C.box, w); }
    }
  }
  // Une ligne de texte dont seule une partie serait avalée reste du texte.
  for (const C of clusters) {
    const partial = new Set();
    for (const w of C.words) {
      const sib = words.filter((o) => o.chars[0].sl === w.chars[0].sl);
      if (sib.some((o) => !C.words.includes(o))) partial.add(w.chars[0].sl);
    }
    if (!partial.size) continue;
    C.words = C.words.filter((w) => !partial.has(w.chars[0].sl));
    C.box = C.items.concat(C.rules, C.words).reduce((b, o) => unionBox(b, o), null);
  }
  for (const C of clusters) Object.assign(C, C.box);
  return clusters;
}

// ---------------------------------------------------------------- traits liés au texte

function textRules(rules, chars, ctx) {
  const objs = [];
  const used = new Set();
  const left = [];
  const csz = (c) => c.size || ctx.defSize;
  const sameBase = (a, b, s) => Math.abs(a - b) < 0.3 * s;
  const remaining = [];
  // Flèches de vecteur (→ posée au-dessus de lettres, éventuellement allongée par des « − ») → accent.
  for (const a of chars) {
    if (used.has(a) || !"→⟶⃗".includes(a.c)) continue;
    const s0 = csz(a);
    const below = chars.filter((c) => !used.has(c) && !isSpace(c) && c !== a && /[\p{L}\p{N}]/u.test(c.c)
      && c.base - a.base > 0.35 * s0 && c.base - a.base < 1.3 * s0 && c.x0 > a.x0 - 4 * s0 && c.x1 < a.x1 + 0.6 * s0);
    if (!below.length) continue;
    const base = Math.max(...below.map((c) => c.base));
    // Pièces de la flèche : mêmes ligne de base et hauteur, jointives.
    const parts = [a];
    let x0 = a.x0;
    for (;;) {
      const p = chars.find((c) => !used.has(c) && !parts.includes(c) && (c.c === "−" || c.c === "-" || c.c === "\ufffd") && Math.abs(c.base - a.base) < 0.2 * s0 && c.x1 >= x0 - 0.8 && c.x0 < x0);
      if (!p) break;
      parts.push(p); x0 = p.x0;
    }
    const e = below.filter((c) => Math.abs(c.base - base) < 0.3 * csz(c) && cx(c) >= x0 - 0.5 && cx(c) <= a.x1 + 0.5).sort((p, q) => p.x0 - q.x0);
    if (!e.length) continue;
    for (const c of [...parts, ...e]) used.add(c);
    objs.push({ kind: "math", node: { t: "acc", chr: "⃗", e }, x0: Math.min(x0, e[0].x0), x1: Math.max(a.x1, e[e.length - 1].x1), y0: a.y0, y1: Math.max(...e.map((c) => c.y1)), base, size: median(e.map(csz)), c: "" });
  }
  // Radicaux : √ suivi d'un vinculum.
  for (const r of rules) {
    if (r.dir !== "H" || r.t > 1.6) { remaining.push(r); continue; }
    const rc = chars.find((c) => !used.has(c) && (c.c === "√" || c.c === "√") && Math.abs(c.x1 - r.x0) < 2.5 && r.y < c.base + 0.3 * c.size && r.y > c.base - 1.6 * c.size - 4);
    if (!rc) { remaining.push(r); continue; }
    const e = chars.filter((c) => c !== rc && !used.has(c) && !isSpace(c) && cx(c) >= r.x0 - 0.5 && cx(c) <= r.x1 + 0.5 && c.base > r.y && c.base - r.y < 1.6 * c.size);
    if (!e.length) { remaining.push(r); continue; }
    used.add(rc);
    for (const c of e) used.add(c);
    e.sort((a, b) => a.x0 - b.x0);
    const base = median(e.map((c) => c.base));
    objs.push({ kind: "math", node: { t: "rad", e }, x0: rc.x0, x1: r.x1, y0: r.y - 0.5, y1: Math.max(rc.y1, ...e.map((c) => c.y1)), base, size: median(e.map(csz)), c: "" });
  }
  // Les radicaux et fractions déjà reconnus peuvent former un numérateur ou un dénominateur.
  const pool = () => [...chars.filter((c) => !used.has(c) && !isSpace(c)), ...objs.filter((o) => !used.has(o))];
  // Fractions, des plus courtes (intérieures) aux plus longues.
  const rest2 = [];
  remaining.sort((a, b) => (a.x1 - a.x0) - (b.x1 - b.x0));
  for (const r of remaining) {
    const w = r.x1 - r.x0;
    if (r.dir !== "H" || r.t > 1.6 || w < 3 || w > 250) { rest2.push(r); continue; }
    const cs = pool();
    const inX = cs.filter((c) => cx(c) > r.x0 - 0.5 && cx(c) < r.x1 + 0.5);
    // Le numérateur est au-dessus de la barre (un souligné est juste sous la ligne de base).
    // Seul un numérateur en petit corps (fraction dans une fraction) peut frôler la barre.
    const above = inX.filter((c) => c.base < r.y - (csz(c) < 0.85 * ctx.defSize ? 0.1 : 0.25) * c.size && r.y - c.base < 1.4 * c.size);
    const below = inX.filter((c) => c.base > r.y && c.base - r.y < 1.7 * c.size);
    if (!above.length || !below.length) { rest2.push(r); continue; }
    const nb = Math.max(...above.map((c) => c.base)), db = Math.min(...below.map((c) => c.base));
    const num = above.filter((c) => sameBase(c.base, nb, c.size)), den = below.filter((c) => sameBase(c.base, db, c.size));
    // Voisins pris parmi tous les caractères (même ceux déjà utilisés par un radical) qui chevauchent le groupe en hauteur.
    const isolated = (grp) => {
      const gy0 = Math.min(...grp.map((c) => c.y0)), gy1 = Math.max(...grp.map((c) => c.y1));
      return !chars.some((c) => !isSpace(c) && !grp.includes(c) && Math.min(c.y1, gy1) - Math.max(c.y0, gy0) > 0.4 * (c.y1 - c.y0)
        && (cx(c) < r.x0 || cx(c) > r.x1) && (Math.abs(c.x1 - r.x0) < 3 || Math.abs(c.x0 - r.x1) < 3 || (c.x0 < r.x0 && c.x1 > r.x0) || (c.x0 < r.x1 && c.x1 > r.x1)));
    };
    const ext = (grp) => ({ x0: Math.min(...grp.map((c) => c.x0)), x1: Math.max(...grp.map((c) => c.x1)) });
    // Chaque groupe tient sous la barre et y est centré (ou la remplit).
    const fits = (grp) => {
      const e = ext(grp);
      if (e.x0 < r.x0 - 3 || e.x1 > r.x1 + 3) return false;
      return (e.x1 - e.x0) / w >= 0.6 || Math.abs((e.x0 + e.x1) / 2 - (r.x0 + r.x1) / 2) < 0.2 * w + 1.5;
    };
    if (!isolated(num) || !isolated(den) || !fits(num) || !fits(den)) { rest2.push(r); continue; }
    for (const c of [...num, ...den]) used.add(c);
    const s = median(num.map(csz));
    // Ligne de base de l'expression : caractères voisins sous la barre.
    const nbh = cs.filter((c) => !used.has(c) && c.base > r.y && c.base - r.y < 0.9 * c.size && (c.x1 < r.x0 + 0.5 || c.x0 > r.x1 - 0.5) && Math.min(Math.abs(c.x1 - r.x0), Math.abs(c.x0 - r.x1)) < 40);
    const base = nbh.length ? median(nbh.map((c) => c.base)) : r.y + 0.3 * (s / 0.75);
    num.sort((a, b) => a.x0 - b.x0); den.sort((a, b) => a.x0 - b.x0);
    objs.push({ kind: "math", node: { t: "f", num, den }, x0: r.x0, x1: r.x1, y0: Math.min(...num.map((c) => c.y0)), y1: Math.max(...den.map((c) => c.y1)), base, size: nbh.length ? median(nbh.map(csz)) : s / 0.75, c: "" });
  }
  // Soulignés, barrés, blancs à remplir.
  for (const r of rest2) {
    if (r.dir !== "H" || r.t > 2) { left.push(r); continue; }
    const w = r.x1 - r.x0;
    const cs = chars.filter((c) => !used.has(c) && cx(c) >= r.x0 - 0.5 && cx(c) <= r.x1 + 0.5);
    const under = cs.filter((c) => !isSpace(c) && r.y - c.base >= -0.3 && r.y - c.base <= 0.45 * c.size);
    const span = under.length ? Math.max(...under.map((c) => c.x1)) - Math.min(...under.map((c) => c.x0)) : 0;
    if (under.length && span >= 0.6 * w) {
      for (const c of cs) if (r.y - c.base >= -0.3 && r.y - c.base <= 0.45 * (c.size || 10)) { c.u = true; c.uColor = r.color; }
      continue;
    }
    const strike = cs.filter((c) => !isSpace(c) && c.base - r.y > 0.15 * c.size && c.base - r.y < 0.55 * c.size);
    if (strike.length >= 2) { for (const c of strike) c.strike = true; continue; }
    // Blanc à remplir : trait au niveau de la ligne de base, avec du texte à côté.
    const side = chars.filter((c) => !isSpace(c) && !used.has(c) && Math.abs(r.y - c.base) < 0.5 * c.size && (Math.abs(c.x1 - r.x0) < 30 || Math.abs(c.x0 - r.x1) < 30));
    if (side.length && w >= 8 && w < 0.7 * (ctx.regWidth || 500)) {
      const s = median(side.map(csz));
      objs.push({ kind: "blank", n: Math.max(2, Math.round(w / (0.25 * s))), x0: r.x0, x1: r.x1, y0: r.y - 0.7 * s, y1: r.y + 0.1, base: r.y - 0.5, size: s, c: "" });
      continue;
    }
    left.push(r);
  }
  return { objs: objs.filter((o) => !used.has(o)), used, rules: left };
}

// ---------------------------------------------------------------- lignes

const COMBINE = { "=": "≠", "∈": "∉", "⊂": "⊄", "⊃": "⊅", "≡": "≢", "<": "≮", ">": "≯", "≤": "≰", "≥": "≱", "∃": "∄", "∼": "≁", "≃": "≄", "≈": "≉", "|": "∤", "∣": "∤", "⊆": "⊈", "⊇": "⊉", "→": "↛", "∋": "∌" };

function groupLines(items) {
  const sorted = items.filter((c) => !isSpace(c) || true).sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const lines = [];
  for (const ch of sorted) {
    let best = null, bestScore = 0;
    for (let k = lines.length - 1; k >= 0 && k >= lines.length - 8; k--) {
      const L = lines[k];
      const ov = Math.min(ch.y1, L.y1) - Math.max(ch.y0, L.y0);
      const h = Math.min(ch.y1 - ch.y0, L.y1 - L.y0);
      if (h <= 0) continue;
      const score = ov / h;
      if (score > 0.5 && score > bestScore && Math.abs(ch.base - L.base) < 0.75 * Math.max(ch.size, L.size)) { best = L; bestScore = score; }
    }
    if (!best) {
      best = { items: [], y0: ch.y0, y1: ch.y1, base: ch.base, size: ch.size };
      lines.push(best);
    } else if (!isSpace(ch) && !ch.kind && ch.size > best.size + 0.5) {
      best.base = ch.base; best.size = ch.size; best.y0 = Math.min(best.y0, ch.y0); best.y1 = Math.max(best.y1, ch.y1);
    } else if (!ch.kind && !isSpace(ch) && ch.size >= best.size * 0.8) {
      best.y0 = Math.min(best.y0, ch.y0); best.y1 = Math.max(best.y1, ch.y1);
    }
    best.items.push(ch);
  }
  // Exposants ou indices restés seuls (créés avant leur ligne) : rattachés à la ligne voisine.
  const ext = (L) => { L.x0 = Math.min(...L.items.map((i) => i.x0)); L.x1 = Math.max(...L.items.map((i) => i.x1)); };
  lines.forEach(ext);
  for (const L of [...lines]) {
    const real = L.items.filter((i) => !isSpace(i));
    if (!real.length || real.length > 4 || real.some((i) => i.kind)) continue;
    let host = null;
    for (const M of lines) {
      if (M === L || M.items.length <= L.items.length) continue;
      if (!real.every((i) => i.size < 0.9 * M.size)) continue;
      if (Math.min(L.y1, M.y1) - Math.max(L.y0, M.y0) <= 0 || Math.abs(L.base - M.base) > 0.6 * M.size) continue;
      if (L.x0 < M.x0 - 5 || L.x1 > M.x1 + 5) continue;
      host = M;
      break;
    }
    if (!host) continue;
    host.items.push(...L.items);
    lines.splice(lines.indexOf(L), 1);
  }
  return lines.map(analyzeLine).filter(Boolean).sort((a, b) => a.base - b.base || a.x0 - b.x0);
}

// Ordre de lecture : position, puis ordre du flux (ligatures « fi » de largeur nulle).
const byX = (a, b) => (Math.abs(a.x0 - b.x0) > 0.05 ? a.x0 - b.x0 : (a.sl === b.sl && a.seq != null && b.seq != null ? a.seq - b.seq : a.x0 - b.x0));

function analyzeLine(L) {
  let items = L.items.sort(byX);
  // Barre de négation combinante (≠, ∉…).
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind || it.c !== "̸") continue;
    let best = null, ov = -0.6 * it.size;
    for (const j of [i - 1, i + 1, i - 2, i + 2]) {
      const o = items[j];
      if (!o || o.kind || isSpace(o)) continue;
      // Recouvrement horizontal ; une barre de largeur nulle juste avant le symbole compte aussi.
      const v = it.x1 - it.x0 >= 0.3 ? Math.min(o.x1, it.x1) - Math.max(o.x0, it.x0)
        : o.x0 >= it.x0 - 0.3 ? it.x0 - o.x0 : -99;
      if (v > ov) { ov = v; best = o; }
    }
    if (best && COMBINE[best.c]) { best.c = COMBINE[best.c]; it.drop = true; }
    else it.c = "/";
  }
  // Glyphes TeX en deux morceaux : « \mapstochar » + « → » = « ↦ ».
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!(it.glyph || (!it.kind && it.c === "\ufffd"))) continue;
    const nx = items[i + 1];
    if (nx && !nx.kind && (nx.c === "→" || nx.c === "⟶") && nx.x0 - it.x1 < 1) { nx.c = nx.c === "→" ? "↦" : "⟼"; nx.x0 = Math.min(nx.x0, it.x0); it.drop = true; }
    else if (!it.kind && it.x1 - it.x0 < 0.3) it.drop = true;
  }
  items = items.filter((i) => !i.drop);
  const real = items.filter((i) => !isSpace(i));
  if (!real.length) return null;
  const sized = real.filter((i) => !i.kind);
  const cnt = new Map();
  for (const i of sized) { const k = Math.round(i.size * 2) / 2; cnt.set(k, (cnt.get(k) || 0) + 1); }
  let dom = 0, best = -1;
  for (const [k, n] of cnt) if (n > best || (n === best && k > dom)) { dom = k; best = n; }
  if (!dom) dom = median(real.map((i) => i.size || 10));
  const domChars = sized.filter((i) => Math.abs(i.size - dom) < 0.6);
  const base = domChars.length ? median(domChars.map((i) => i.base)) : median(real.map((i) => i.base));
  for (const i of sized) {
    i.vert = null;
    if (i.size < dom * 0.88) {
      if (i.base < base - 0.12 * dom) i.vert = "sup";
      else if (i.base > base + 0.08 * dom) i.vert = "sub";
    }
  }
  for (const i of real) if (i.kind === "img") i.raise = clamp(base - i.y1, -dom, 3 * dom);
  // Segments séparés par de grands écarts (tabulations).
  const segs = [];
  let seg = null, prev = null;
  for (const it of items) {
    if (isSpace(it)) { if (seg) seg.items.push(it); continue; }
    const gap = prev ? it.x0 - prev.x1 : 0;
    if (!seg || gap > Math.max(1.6 * dom, 10)) { seg = { items: [], x0: it.x0, x1: it.x1 }; segs.push(seg); }
    seg.items.push(it);
    seg.x1 = Math.max(seg.x1, it.x1);
    prev = it;
  }
  for (const s of segs) {
    while (s.items.length && isSpace(s.items[s.items.length - 1])) s.items.pop();
    s.text = s.items.map((i) => (i.kind ? "□" : i.c)).join("");
  }
  return {
    items, segs, base, size: dom,
    x0: segs[0].x0, x1: segs[segs.length - 1].x1,
    y0: Math.min(...real.map((i) => i.y0)), y1: Math.max(...real.map((i) => i.y1)),
    hasObj: real.some((i) => i.kind === "math" || i.kind === "img"),
    allBold: sized.length > 0 && sized.every((i) => i.fi.bold),
    text: segs.map((s) => s.text).join("\t"),
  };
}

const BULLET_RE = /^[•◦▪▫‣⁃∙●○■□►▸▹➢➤✓✔✗✘–—\-∗*⋆★☐☑❖♦◆]$/;
const ENUM_RE = /^(\(?\d{1,3}[.)°]|\d{1,3}(\.\d{1,3})+\.?|[a-zA-Z][.)]|\(?[ivxlcIVXLC]{1,5}[.)])$/;

function markerOf(L) {
  const items = L.segs[0].items;
  const word = [];
  let prev = null;
  for (const it of items) {
    if (isSpace(it)) { if (word.length) break; continue; }
    if (it.kind) break;
    if (prev && it.x0 - prev.x1 > 0.2 * it.size) break;
    word.push(it);
    prev = it;
  }
  if (!word.length) return null;
  const text = word.map((i) => i.c).join("");
  if (!(BULLET_RE.test(text) || ENUM_RE.test(text))) return null;
  const after = items.filter((i) => !isSpace(i) && !word.includes(i) && i.x0 >= prev.x1 - 0.1);
  if (!after.length && L.segs.length < 2) return null;
  const next = after[0] || L.segs[1]?.items.find((i) => !isSpace(i));
  if (!next) return null;
  return { text, word, x0: word[0].x0, x1: prev.x1, textX: next.x0, next };
}

// ---------------------------------------------------------------- texte → runs

function styleOf(it, lineSize) {
  const fi = it.fi || {};
  const vert = it.vert || null;
  const size = vert ? lineSize : it.size || lineSize;
  return {
    font: fi.family || null, generic: fi.generic, size: Math.round(size * 2) / 2,
    bold: !!fi.bold, italic: !!fi.italic, color: it.color || "000000",
    u: !!it.u, uColor: it.uColor, strike: !!it.strike, vert, link: it.link || null,
  };
}
const keyOf = (s) => [s.font, s.size, s.bold, s.italic, s.color, s.u, s.uColor, s.strike, s.vert, s.link].join("|");

// Nœud d'équation : fractions et radicaux peuvent s'imbriquer.
function mathOf(n, lineSize) {
  const list = (items) => {
    const out = [];
    let buf = [];
    const flush = () => { if (buf.length) out.push(...runsOf(buf, lineSize)); buf = []; };
    for (const c of items) {
      if (c.kind === "math") { flush(); out.push({ t: "math", node: mathOf(c.node, lineSize) }); } else buf.push(c);
    }
    flush();
    return out;
  };
  if (n.t === "f") return { t: "f", num: list(n.num), den: list(n.den) };
  if (n.t === "acc") return { t: "acc", chr: n.chr, e: list(n.e) };
  return { t: "rad", e: list(n.e) };
}

function runsOf(items, lineSize) {
  const out = [];
  const add = (text, st) => {
    const k = keyOf(st);
    const last = out[out.length - 1];
    if (last && last.t === "r" && last.k === k) last.text += text;
    else out.push({ t: "r", text, ...st, k });
  };
  const reals = items.filter((i) => !isSpace(i));
  const nextReal = (i) => {
    for (let j = i + 1; j < items.length; j++) if (!isSpace(items[j])) return items[j];
    return null;
  };
  let prev = null, pending = false, reach = -Infinity;
  items.forEach((it, i) => {
    if (isSpace(it)) { if (prev) pending = true; return; }
    if (prev && !pending) {
      const s = Math.min(it.size || lineSize, prev.size || lineSize);
      if (it.x0 - reach > 0.2 * s) pending = true;
    }
    if (pending) {
      const src = prev && !prev.kind ? prev : !it.kind ? it : reals.find((r) => !r.kind);
      const st = src ? styleOf(src, lineSize) : { font: null, size: Math.round(lineSize * 2) / 2, color: "000000" };
      if (!(prev?.u && it.u)) st.u = false;
      if (prev?.vert !== it.vert) { st.vert = null; st.size = Math.round(lineSize * 2) / 2; }
      add(" ", st);
      pending = false;
    }
    if (it.kind === "math") {
      const n = it.node;
      out.push({ t: "math", node: mathOf(n, lineSize) });
    } else if (it.kind === "img") {
      out.push({ t: "img", media: it.media, w: it.w, h: it.h, raise: it.raise || 0 });
    } else if (it.kind === "blank") {
      const src = prev && !prev.kind ? prev : nextReal(i);
      const st = src && !src.kind ? styleOf(src, lineSize) : { font: null, size: Math.round(it.size * 2) / 2, color: "000000" };
      st.u = true; st.vert = null;
      add(" ".repeat(it.n), st);
    } else add(it.c, styleOf(it, lineSize));
    prev = it;
    reach = Math.max(reach, it.x1);
  });
  return out;
}

// ---------------------------------------------------------------- paragraphes

const KEEP_HYPHEN = new Set(["être", "ci", "là", "il", "elle", "ils", "elles", "on", "je", "tu", "nous", "vous", "moi", "toi", "lui", "leur", "leurs", "dire", "même", "mêmes", "à", "t", "y", "en", "dessus", "dessous", "delà", "ce", "unes", "uns"]);
const KEEP_PREFIX = /(^|\s)(anti|auto|demi|semi|ex|non|quasi|sous|sur|contre|après|avant|arrière|grand|mi|vice|néo|post|pré|extra|ultra|peut|est|c'est|est-ce|va|a|dit|dis|fait|lui|celui|celle|ceux|vis|porte|garde|chef|arc|belle|beau)$/i;

function firstWordWidth(L) {
  const items = L.segs[0].items.filter((i) => !isSpace(i));
  if (!items.length) return 0;
  let end = items[0].x1;
  for (let i = 1; i < items.length; i++) {
    if (items[i].x0 - items[i - 1].x1 > 0.2 * items[i].size) break;
    end = items[i].x1;
  }
  return end - items[0].x0;
}

function canJoin(P, L, reg, ctx) {
  const A = P.lines[P.lines.length - 1];
  if (A.segs.length > 1 || L.segs.length > 1) return false;
  const s = Math.max(A.size, L.size);
  if (Math.abs(A.size - L.size) > 0.15 * s) return false;
  const pitch = L.base - A.base;
  const exp = P.lines.length > 1 ? P.pitch : ctx.pitchRatio * A.size;
  // Un interligne plus grand que d'habitude sépare deux paragraphes, sauf si une ligne est haute (formule).
  const tall = (l) => l.hasObj || l.y1 - l.y0 > 1.45 * l.size;
  const maxPitch = tall(A) || tall(L) ? exp * 1.7 + 0.6 : exp * 1.12 + 0.6;
  if (pitch > maxPitch || pitch < Math.max(0.75 * exp, 0.8 * A.size)) return false;
  // Intertitre en gras au début d'une ligne après une phrase finie : nouveau paragraphe.
  const lead = L.segs[0].items.filter((i) => !isSpace(i) && !i.kind);
  if (/[.:!?»]$/.test(A.text.trim()) && lead.length > 3 && lead[0].fi?.bold && !A.allBold && lead.slice(0, 4).every((i) => i.fi?.bold)) return false;
  if (A.allBold && !L.allBold) return false;
  if (markerOf(L)) return false;
  const C = (reg.left + reg.right) / 2;
  const centered = (l) => Math.abs((l.x0 + l.x1) / 2 - C) < 3 && l.x0 > reg.left + 2 * l.size;
  if (centered(A) || centered(L)) return centered(A) && centered(L);
  // Le premier mot de la ligne suivante tenait-il sur la ligne ? Alors c'est un nouveau paragraphe.
  if (A.x1 + 0.3 * A.size + firstWordWidth(L) < reg.right - 1) return false;
  if (P.lines.length === 1) {
    if (L.x0 > A.x0 + 1 && !(P.marker && Math.abs(L.x0 - P.marker.textX) < 2)) return false;
    if (A.x0 - L.x0 > 4 * A.size) return false;
  } else if (Math.abs(L.x0 - P.lines[1].x0) > 1.5) return false;
  return true;
}

function textOfRuns(runs) {
  return runs.filter((r) => r.t === "r").map((r) => r.text).join("");
}

function mergeRuns(list) {
  const out = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (r.t === "r" && last && last.t === "r" && last.k === r.k) last.text += r.text;
    else out.push(r.t === "r" ? { ...r } : r);
  }
  return out;
}

function naturalWidth(L, items) {
  let w = 0, spaces = 0, n = 0, prev = null;
  for (const it of items) {
    if (isSpace(it)) { if (prev) spaces++; prev = null; continue; }
    w += it.x1 - it.x0;
    n++;
    prev = it;
  }
  const fam = items.find((i) => i.fi)?.fi.family;
  return { w: w + spaces * (SPACE_W[fam] || 0.25) * L.size, n: n + spaces };
}

function paraEl(P, reg, ctx, depth) {
  const lines = P.lines, first = lines[0], last = lines[lines.length - 1], n = lines.length;
  const sz = first.size;
  let L = n > 1 ? median(lines.slice(1).map((l, i) => l.base - lines[i].base)) : ctx.pitchRatio * sz;
  if (L < sz * 0.9) L = sz * 1.15;
  const hasObj = lines.some((l) => l.hasObj);
  const blk = { inl: [], line: L, lineRule: hasObj ? "atLeast" : "exact" };
  let y0 = first.base - (L - DESC * sz);
  let y1 = y0 + n * L;
  if (hasObj) { y0 = Math.min(y0, first.y0 - 0.5); y1 = Math.max(y1, last.y1 + DESC * sz); }
  const width = reg.right - reg.left;
  const C = (reg.left + reg.right) / 2;
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const tidy = (v) => (Math.abs(v) < 0.5 ? 0 : v);

  if (n === 1 && first.segs.length > 1) {
    // Ligne à tabulations (pied de page, sommaire…).
    const segs = first.segs;
    blk.tabs = [];
    const s0 = segs[0];
    blk.indLeft = tidy(s0.x0 - reg.left);
    segs.forEach((s, i) => {
      if (i === 0) { blk.inl.push(...runsOf(s.items, sz)); return; }
      let tab;
      if (i === segs.length - 1 && near(s.x1, reg.right, 3)) tab = { val: "right", pos: reg.right - reg.left };
      else if (near((s.x0 + s.x1) / 2, C, 3)) tab = { val: "center", pos: C - reg.left };
      else tab = { val: "left", pos: s.x0 - reg.left };
      blk.tabs.push(tab);
      blk.inl.push({ t: "tab" }, ...runsOf(s.items, sz));
    });
    blk.inl = mergeRuns(blk.inl);
    return { kind: "p", y0, y1, block: blk, lines };
  }

  let align = "left";
  const tolR = Math.max(2, 0.35 * sz);
  if (n === 1) {
    if (near((first.x0 + first.x1) / 2, C, 2.5) && first.x0 > reg.left + 2 * sz) align = "center";
    else if (near(first.x1, reg.right, 2) && first.x0 > reg.left + width * 0.3) align = "right";
  } else {
    const allCentered = lines.every((l) => near((l.x0 + l.x1) / 2, C, 3));
    const fullExceptLast = lines.slice(0, -1).every((l) => l.x1 >= reg.right - tolR);
    const allRight = lines.every((l) => near(l.x1, reg.right, 2));
    if (allCentered && lines.some((l) => l.x0 > reg.left + 2 * sz)) align = "center";
    else if (fullExceptLast) align = "justify";
    else if (allRight && lines.some((l) => l.x0 > reg.left + 0.3 * width)) align = "right";
  }
  blk.align = align;
  let listTab = null;
  if (align === "right") blk.indRight = tidy(reg.right - Math.max(...lines.map((l) => l.x1)));
  else if (align !== "center") {
    const contX = n > 1 ? lines[1].x0 : first.x0;
    blk.indLeft = tidy(contX - reg.left);
    blk.firstLine = tidy(first.x0 - contX);
    const mk = P.marker;
    if (mk) {
      const hanging = n > 1 && Math.abs(lines[1].x0 - mk.textX) < 2;
      const tabGap = mk.textX - mk.x1 > 0.6 * sz;
      if (hanging || (n === 1 && tabGap)) {
        blk.indLeft = tidy(mk.textX - reg.left);
        blk.firstLine = -(mk.textX - first.x0);
        listTab = mk;
      }
    }
    if (align === "left" && n > 1) blk.indRight = tidy(Math.max(0, reg.right - Math.max(...lines.map((l) => l.x1)) - 1));
  }

  // Texte : lignes jointes, césures retirées.
  let inl = [];
  lines.forEach((l, i) => {
    let items = l.segs[0].items;
    if (i === 0 && listTab) {
      inl.push(...runsOf(listTab.word, sz), { t: "tab" });
      const startX = listTab.next.x0;
      items = items.filter((it) => !listTab.word.includes(it) && it.x0 >= startX - 0.1);
    }
    while (items.length && isSpace(items[0])) items = items.slice(1);
    const runs = runsOf(items, sz);
    if (i > 0 && runs.length) {
      const prevRun = [...inl].reverse().find((r) => r.t === "r");
      const lastIt = inl[inl.length - 1];
      const nextText = textOfRuns(runs);
      const hy = prevRun && lastIt === prevRun && /[A-Za-zÀ-ÿ][-­‐]$/.test(prevRun.text) && /^[a-zà-ÿ]/.test(nextText);
      if (hy) {
        const before = textOfRuns(inl).match(/(\S+)[-­‐]$/)?.[1] || "";
        const after = nextText.match(/^[^\s,.;:!?)]+/)?.[0] || "";
        const keep = prevRun.text.endsWith("-") && (KEEP_HYPHEN.has(after.toLowerCase()) || KEEP_PREFIX.test(before));
        if (!keep) prevRun.text = prevRun.text.slice(0, -1);
      } else if (prevRun && lastIt === prevRun) {
        if (!/\s$/.test(prevRun.text)) prevRun.text += " ";
      } else inl.push({ t: "r", text: " ", font: null, size: Math.round(sz * 2) / 2, color: "000000", k: `sp|${sz}` });
    }
    inl.push(...runs);
  });
  // Les espaces de fin de run soulignés ne doivent pas couvrir la jointure.
  inl = mergeRuns(inl);
  if (inl.length && inl[inl.length - 1].t === "r") inl[inl.length - 1].text = inl[inl.length - 1].text.replace(/\s+$/, "");
  blk.inl = inl;

  // Condensation si Word ne pourrait pas faire tenir une ligne du PDF.
  const avail = width - (blk.indLeft || 0) - (blk.indRight || 0);
  let need = 0;
  const check = n === 1 ? lines : lines.slice(0, -1);
  check.forEach((l, i) => {
    const a = avail - (i === 0 ? blk.firstLine || 0 : 0);
    const nw = naturalWidth(l, l.segs[0].items);
    if (nw.n && nw.w > a - 0.5) need = Math.max(need, (nw.w - a + 1) / nw.n);
  });
  if (need > 0) {
    const sp = -Math.min(0.6, Math.ceil(need * 20) / 20);
    for (const r of blk.inl) if (r.t === "r") r.spacing = sp;
  }

  if (depth === 0 && n <= 3 && align !== "justify") {
    const ratio = sz / ctx.defSize;
    if (ratio >= 1.6) blk.style = "Titre1";
    else if (ratio >= 1.3) blk.style = "Titre2";
    else if (ratio >= 1.15 && first.allBold) blk.style = "Titre3";
  }
  return { kind: "p", y0, y1, block: blk, lines };
}

// ---------------------------------------------------------------- région (page ou cellule)

function layoutRegion(ctx, reg, pool, depth) {
  const els = [];
  const floats = [...(pool.floats || [])];
  const objs = [];
  ctx.regWidth = reg.right - reg.left;

  // 1. Tableaux.
  const tops = pool.tables.filter((t) => !pool.tables.some((o) => o !== t && contains(o, t) && !contains(t, o)));
  for (const t of tops) {
    if (!pool.tables.includes(t)) continue;
    try {
      els.push(buildTable(ctx, t, reg, pool, depth));
    } catch (e) {
      ctx.warnings.push(`tableau : ${e.message}`);
    }
  }

  // 2. Rectangles colorés : avec du texte → fond derrière le texte ; sinon → dessin.
  const textBoxes = [];
  for (const b of pool.boxes) {
    const n = pool.chars.filter((c) => !isSpace(c) && contains(b, c, 0.5)).length;
    if (n >= 3 && b.y1 - b.y0 > 4) textBoxes.push(b);
    else pool.shapes.push({ ...b, weak: false });
  }
  for (const b of textBoxes) {
    const media = renderBox(ctx, b, { withText: false });
    floats.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, media, behind: true });
  }

  // 3. Illustrations (formes + images + traits qui les touchent + étiquettes).
  const words = makeWords(pool.chars);
  const gItems = [...pool.shapes, ...pool.images.map((im) => ({ ...im, raster: true }))];
  const clusters = clusterGraphics(gItems, pool.rules, words);
  const usedRules = new Set(clusters.flatMap((C) => C.rules));
  pool.rules = pool.rules.filter((r) => !usedRules.has(r));
  const absorbed = new Set();
  const medSize = median(pool.chars.filter((c) => !isSpace(c)).map((c) => c.size)) || ctx.defSize;
  const clip = (b) => (depth > 0 ? interBox(b, { x0: reg.x0 + 0.6, y0: reg.y0 + 0.6, x1: reg.x1 - 0.6, y1: reg.y1 - 0.6 }) || b : b);
  for (const C of clusters) {
    const nText = C.words.reduce((s, w) => s + w.chars.length, 0);
    const box = clip({ x0: C.x0 - 0.75, y0: C.y0 - 0.75, x1: C.x1 + 0.75, y1: C.y1 + 0.75 });
    const onlyRaster = C.items.every((s) => s.raster) && !C.rules.length;
    if (nText > 40 && C.y1 - C.y0 > 30) {
      const media = renderBox(ctx, box, { withText: false, jpeg: onlyRaster });
      floats.push({ ...box, media, behind: true });
      continue;
    }
    for (const w of C.words) for (const c of w.chars) absorbed.add(c);
    const scale = onlyRaster ? clamp(Math.max(...C.items.map((s) => (s.pw || 0) / Math.max(1, s.x1 - s.x0))), 1.5, 3) : 3;
    const media = renderBox(ctx, box, { withText: nText > 0, jpeg: onlyRaster && !nText, scale });
    objs.push({ ...box, media, w: box.x1 - box.x0, h: box.y1 - box.y0, small: box.y1 - box.y0 <= 1.4 * medSize });
  }
  if (absorbed.size) {
    pool.chars = pool.chars.filter((c) => !absorbed.has(c));
    const alive = new Set(pool.chars.filter((c) => !isSpace(c)).map((c) => c.sl));
    pool.chars = pool.chars.filter((c) => !isSpace(c) || alive.has(c.sl));
  }

  // 4. Traits liés au texte : radicaux, fractions, soulignés, blancs.
  const tr = textRules(pool.rules, pool.chars, ctx);
  let chars = pool.chars.filter((c) => !tr.used.has(c));
  const pseudo = [...tr.objs];
  const longRules = [], shortRules = [];
  for (const r of tr.rules) {
    if (r.dir === "H" && (r.x1 - r.x0 >= 0.3 * (reg.right - reg.left) || r.x1 - r.x0 >= 72)) longRules.push(r);
    else if (r.dir === "V" && r.y1 - r.y0 > 0.5 * (reg.y1 - reg.y0) && depth === 0) { /* filet de colonne : ignoré */ }
    else shortRules.push(r);
  }
  for (const C of clusterGraphics(shortRules.map((r) => ({ ...r, weak: false })), [], makeWords(chars), { labels: false })) {
    const box = clip({ x0: C.x0 - 0.75, y0: C.y0 - 0.75, x1: C.x1 + 0.75, y1: C.y1 + 0.75 });
    const inside = new Set(C.words.flatMap((w) => w.chars));
    chars = chars.filter((c) => !inside.has(c));
    const media = renderBox(ctx, box, { withText: inside.size > 0 });
    objs.push({ ...box, media, w: box.x1 - box.x0, h: box.y1 - box.y0, small: box.y1 - box.y0 <= 1.4 * medSize });
  }
  for (const r of longRules) {
    els.push({
      kind: "hr", y0: r.y - r.t / 2, y1: r.y + r.t / 2 + 1,
      block: { inl: [], line: 1, lineRule: "exact", markSize: 1, borderTop: { w: r.t, color: r.color, style: r.dash ? "dashed" : "single", space: 0 }, indLeft: r.x0 - reg.left, indRight: Math.max(0, reg.right - r.x1) },
    });
  }

  // 5. Petits objets dans une ligne de texte → inline.
  const textChars = chars.filter((c) => !isSpace(c));
  for (const o of objs) {
    if (!o.small) continue;
    const band = textChars.filter((c) => Math.min(c.y1, o.y1) - Math.max(c.y0, o.y0) > 0.5 * Math.min(c.y1 - c.y0, o.h) && Math.min(Math.abs(c.x0 - o.x1), Math.abs(o.x0 - c.x1)) < 25);
    if (band.length) {
      o.inline = true;
      pseudo.push({ kind: "img", media: o.media, w: o.w, h: o.h, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, base: median(band.map((c) => c.base)), size: median(band.map((c) => c.size)), c: "" });
    }
  }

  // 6. Lignes et paragraphes.
  const lines = groupLines([...chars.filter((c) => !c.rot), ...pseudo]);
  const paras = [];
  let P = null;
  for (const L of lines) {
    if (P && canJoin(P, L, reg, ctx)) {
      if (P.lines.length === 1) P.pitch = L.base - P.lines[0].base;
      P.lines.push(L);
    } else {
      P = { lines: [L], marker: markerOf(L) };
      paras.push(P);
    }
  }
  for (const p of paras) els.push(paraEl(p, reg, ctx, depth));

  // 7. Objets restants : flottants (à côté du texte) ou rangées d'images.
  const blockObjs = [];
  for (const o of objs) {
    if (o.inline) continue;
    const beside = lines.some((l) => Math.min(l.y1, o.y1) - Math.max(l.y0, o.y0) > 0.5 * Math.min(l.y1 - l.y0, o.h) && (l.x1 < o.x0 || l.x0 > o.x1));
    const overText = lines.some((l) => Math.min(l.y1, o.y1) - Math.max(l.y0, o.y0) > 0.5 * (l.y1 - l.y0) && l.x1 > o.x0 && l.x0 < o.x1);
    // Le texte garde sa position d'origine : on ne l'enroule autour de l'image que si elle est
    // seule à côté de lui hors tableau (sinon Word repousserait des lignes déjà bien placées).
    if (beside || overText) floats.push({ ...o, behind: false, noWrap: overText || depth > 0 });
    else blockObjs.push(o);
  }
  blockObjs.sort((a, b) => a.y0 - b.y0);
  const rows = [];
  for (const o of blockObjs) {
    const row = rows.find((r) => Math.min(r.y1, o.y1) - Math.max(r.y0, o.y0) > 0.3 * Math.min(r.y1 - r.y0, o.h));
    if (row) { row.objs.push(o); row.y0 = Math.min(row.y0, o.y0); row.y1 = Math.max(row.y1, o.y1); }
    else rows.push({ objs: [o], y0: o.y0, y1: o.y1 });
  }
  for (const row of rows) {
    row.objs.sort((a, b) => a.x0 - b.x0);
    const h = row.y1 - row.y0;
    // « Au moins » : en interligne exact, Word remonte les grandes images au-dessus de la ligne.
    const blk = { inl: [], line: h + 1.5, lineRule: "atLeast", markSize: 1, tabs: [], indLeft: Math.max(0, row.objs[0].x0 - reg.left) };
    row.objs.forEach((o, i) => {
      if (i > 0) { blk.tabs.push({ val: "left", pos: o.x0 - reg.left }); blk.inl.push({ t: "tab", r: { size: 1 } }); }
      blk.inl.push({ t: "img", media: o.media, w: o.w, h: o.h, raise: row.y1 - o.y1 });
    });
    if (!blk.tabs.length) delete blk.tabs;
    els.push({ kind: "row", y0: row.y0 - 1.3, y1: row.y1 + 0.2, block: blk });
  }

  // 8. Assemblage vertical.
  els.sort((a, b) => a.y0 - b.y0 || a.y1 - b.y1);
  const out = [];
  let cursor = reg.top;
  const placed = [];
  for (const el of els) {
    const gap = el.y0 - cursor;
    if (el.kind === "tbl") {
      if (gap >= 1) out.push({ inl: [], before: 0, line: gap, lineRule: "exact", markSize: 1 });
      out.push(el.block);
      cursor = gap > 0 ? el.y1 : cursor + (el.y1 - el.y0);
    } else {
      el.block.before = Math.max(0, gap);
      out.push(el.block);
      el.top = gap > 0 ? el.y0 : cursor;
      cursor = el.top + (el.y1 - el.y0);
      placed.push(el);
    }
  }

  // 9. Ancrage des flottants.
  for (const f of floats) {
    let host = null;
    for (const el of placed) if (el.top <= f.y0 + 0.5) host = el;
    if (!host) host = placed[0];
    if (!host) {
      const sp = { inl: [], before: 0, line: 1, lineRule: "exact", markSize: 1 };
      out.unshift(sp);
      host = { block: sp, top: reg.top };
      placed.unshift(host);
    }
    const abs = f.abs;
    const im = {
      t: "img", media: f.media, w: f.x1 - f.x0, h: f.y1 - f.y0,
      float: abs
        ? { x: f.x0, y: f.y0, relH: "page", relV: "page", behind: f.behind, gap: 0 }
        : { x: f.x0 - reg.left, y: f.y0 - host.top, relH: "column", relV: "paragraph", behind: f.behind, noWrap: f.noWrap, gap: f.behind ? 0 : 3 },
    };
    host.block.inl = [im, ...(host.block.inl || [])];
  }
  return out;
}

// ---------------------------------------------------------------- page

function hfInfo(info, repeated) {
  const r = { hdr: null, ftr: null };
  for (const zl of info.zoneLines) {
    if (!repeated.has(zl.key)) { info.body = unionBox(info.body, zl); continue; }
    const k = zl.zone === "h" ? "hdr" : "ftr";
    r[k] = unionBox(r[k], zl);
  }
  for (const g of info.zoneGraphics) {
    const thin = g.y1 - g.y0 <= 2.6 && g.x1 - g.x0 >= info.W * 0.3;
    const isF = thin && r.ftr && g.y0 >= r.ftr.y0 - 22 && g.y1 <= r.ftr.y0 + 1;
    const isH = thin && r.hdr && g.y0 >= r.hdr.y1 - 1 && g.y1 <= r.hdr.y1 + 22;
    if (isF) r.ftrRuleY = Math.min(r.ftrRuleY ?? Infinity, g.y0);
    else if (isH) r.hdrRuleY = Math.max(r.hdrRuleY ?? -Infinity, g.y1);
    else info.body = unionBox(info.body, g);
  }
  return r;
}

function layoutPage(ctx, page, info, sec, repeated, pageNo) {
  const data = extractPage(page);
  const { W, H } = data;
  ctx.page = page; ctx.ox = data.ox; ctx.oy = data.oy;
  const hf = info.hf;
  // En-tête et pied répétés.
  const sl = slineBoxes(data);
  const hfSl = new Map();
  const inGrid = (b) => data.rules.some((r) => r.dir === "V" && Math.min(r.y1, b.y1) - Math.max(r.y0, b.y0) > 0.5 * (b.y1 - b.y0));
  for (const [id, e] of sl) {
    const k = inGrid(e.box) ? null : lineKey(data, id, e.box);
    if (k && repeated.has(k.key)) hfSl.set(id, k.zone);
  }
  const hfChars = { h: [], f: [] };
  data.chars = data.chars.filter((c) => {
    const z = hfSl.get(c.sl);
    if (z) { hfChars[z].push(c); return false; }
    return true;
  });
  const hfRules = { h: null, f: null };
  data.rules = data.rules.filter((r) => {
    if (r.dir !== "H" || r.x1 - r.x0 < W * 0.3 || r.t > 2.6) return true;
    if (hf.ftr && r.y0 >= hf.ftr.y0 - 22 && r.y1 <= hf.ftr.y0 + 1) { hfRules.f = r; return false; }
    if (hf.hdr && r.y0 >= hf.hdr.y1 - 1 && r.y1 <= hf.hdr.y1 + 22) { hfRules.h = r; return false; }
    return true;
  });
  // Texte tourné : traité comme un dessin.
  for (const c of data.chars) if (c.rot && !isSpace(c)) data.shapes.push({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, weak: false });
  data.chars = data.chars.filter((c) => !c.rot);
  // Images pleine page.
  const floats = [];
  const big = data.images.filter((im) => area(im) > 0.85 * W * H);
  const visible = data.chars.some((c) => !isSpace(c));
  if (big.length && visible) {
    data.images = data.images.filter((im) => !big.includes(im));
    if (!data.ignored) {
      for (const im of big) {
        const media = renderBox(ctx, im, { withText: false, jpeg: true, scale: clamp(im.pw / Math.max(1, im.x1 - im.x0), 1, 2.5) });
        floats.push({ ...im, media, behind: true, abs: true });
      }
    }
  }
  for (const g of data.glyphs) {
    try {
      const im = renderGlyph(ctx, g);
      data.chars.push({ kind: "img", c: "", media: im.media, w: im.x1 - im.x0, h: im.y1 - im.y0, x0: im.x0, x1: im.x1, y0: im.y0, y1: im.y1, base: g.base, size: g.size, sl: g.sl, glyph: true });
    } catch { /* glyphe ignoré */ }
  }
  for (const g of [...data.glyphs, ...data.freeGlyphs]) g.text.destroy?.();
  const tables = detectTables(data.rules, data.shapes, data.chars);
  const tRules = new Set(tables.flatMap((t) => t.rules));
  const pool = {
    chars: data.chars, rules: data.rules.filter((r) => !tRules.has(r)), boxes: data.boxes.filter((b) => area(b) < 0.6 * W * H),
    shapes: data.shapes, images: data.images, tables, floats,
  };
  const m = sec.margins;
  const reg = { x0: 0, x1: W, y0: 0, y1: H, left: m.left, right: W - m.right, top: m.top };
  const blocks = layoutRegion(ctx, reg, pool, 0);
  return { blocks, hfChars, hfRules, data };
}

function buildHF(ctx, chars, rule, zone, W, H, margins, pageNo) {
  if (!chars.length) return null;
  const reg = { x0: 0, x1: W, y0: 0, y1: H, left: margins.left, right: W - margins.right };
  const lines = groupLines(chars);
  if (!lines.length) return null;
  const blocks = [];
  let cursor = null, firstTop = null, lastBottom = null;
  for (const L of lines) {
    const el = paraEl({ lines: [L], marker: null }, reg, ctx, 1);
    const b = el.block;
    // Numéro de page → champ PAGE.
    b.inl = b.inl.flatMap((r) => {
      if (r.t !== "r") return [r];
      const re = new RegExp(`(^|\\D)(${pageNo})(?!\\d)`);
      const m = r.text.match(re);
      if (!m) return [r];
      const i = m.index + m[1].length;
      const st = { ...r };
      const parts = [];
      if (i > 0) parts.push({ ...st, text: r.text.slice(0, i) });
      parts.push({ t: "field", instr: "PAGE", text: String(pageNo), r: st });
      const after = r.text.slice(i + String(pageNo).length);
      if (after) parts.push({ ...st, text: after });
      return parts;
    });
    if (cursor == null) { b.before = 0; firstTop = el.y0; }
    else b.before = Math.max(0, el.y0 - cursor);
    cursor = (cursor == null ? el.y0 : Math.max(cursor, el.y0)) + (el.y1 - el.y0);
    lastBottom = cursor;
    blocks.push(b);
  }
  if (rule && zone === "f") {
    blocks[0].borderTop = { w: rule.t, color: rule.color, style: "single", space: clamp(Math.round(firstTop - rule.y1), 0, 31) };
    firstTop = rule.y0;
  }
  if (rule && zone === "h") blocks[blocks.length - 1].borderBottom = { w: rule.t, color: rule.color, style: "single", space: clamp(Math.round(rule.y0 - lastBottom), 0, 31) };
  return { blocks, top: firstTop, bottom: rule && zone === "h" ? rule.y1 : lastBottom };
}

function pageImageBlocks(ctx, page, sec) {
  const b = page.getBounds();
  ctx.page = page; ctx.ox = b[0]; ctx.oy = b[1];
  const W = b[2] - b[0], H = b[3] - b[1];
  const media = renderBox(ctx, { x0: 0, y0: 0, x1: W, y1: H }, { withText: true, jpeg: true, scale: 2 });
  const m = sec.margins;
  const aw = W - m.left - m.right, ah = H - m.top - m.bottom - 4;
  const k = Math.min(aw / W, ah / H, 1);
  return [{ inl: [{ t: "img", media, w: W * k, h: H * k }], before: 0, line: 1, lineRule: "auto" }];
}

// ---------------------------------------------------------------- point d'entrée

/**
 * Convertit un document MuPDF en .docx (Uint8Array).
 * @param {object} doc  document mupdf (PDF ou autre format pris en charge)
 * @param {{onProgress?:(done:number,total:number)=>void, pages?:number[], title?:string, author?:string}} opts
 */
export async function pdfToDocx(doc, opts = {}) {
  fontCache.clear();
  const total = doc.countPages();
  const pages = (opts.pages?.length ? opts.pages : [...Array(total).keys()]).filter((i) => i >= 0 && i < total);
  if (!pages.length) throw new Error("Aucune page à convertir.");
  const progress = opts.onProgress || (() => {});
  const steps = pages.length * 2 + 1;

  // Passe 1 : signatures d'en-tête/pied, statistiques, étendues.
  const stats = { size: new Map(), font: new Map(), ratios: [] };
  const infos = [];
  const keyCount = new Map();
  for (let k = 0; k < pages.length; k++) {
    const page = doc.loadPage(pages[k]);
    let info;
    try { info = summarize(extractPage(page), stats); }
    catch { const b = page.getBounds(); info = { W: b[2] - b[0], H: b[3] - b[1], keys: new Set(), zoneLines: [], zoneGraphics: [], body: null }; }
    finally { page.destroy?.(); }
    for (const key of info.keys) keyCount.set(key, (keyCount.get(key) || 0) + 1);
    infos.push(info);
    progress(k + 1, steps);
    if (k % 2 === 1) await yieldUI();
  }
  const n = pages.length;
  const need = n >= 3 ? Math.max(2, Math.ceil(n * 0.4)) : n === 2 ? 2 : Infinity;
  const repeated = new Set([...keyCount].filter(([, c]) => c >= need).map(([k]) => k));
  for (const info of infos) info.hf = hfInfo(info, repeated);

  const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  const defSize = top(stats.size) || 11;
  const defFont = top(stats.font) || "Times New Roman";
  const pitchRatio = clamp(median(stats.ratios) || 1.2, 1.0, 1.7);
  // Texte en Times (etc.) avec chiffres et ponctuation mathématiques en Computer Modern :
  // ces derniers prennent la police du texte, plus proche et plus étroite que Cambria.
  if (defFont !== "Cambria") {
    const gen = FAMILY_RULES.find((r) => r[1] === defFont)?.[2] || "roman";
    for (const fi of fontCache.values()) if (fi.family === "Cambria" && /^(CMR|CMBX|CMTI|CMSL|LMRoman|ECRM|ECBX|ECTI|lmr)/i.test(fi.raw)) { fi.family = defFont; fi.generic = gen; }
  }

  // Sections : pages de même format.
  const sections = [];
  let cur = null;
  infos.forEach((info, k) => {
    const key = `${Math.round(info.W)}x${Math.round(info.H)}`;
    if (!cur || cur.key !== key) { cur = { key, W: info.W, H: info.H, pages: [] }; sections.push(cur); }
    cur.pages.push(k);
  });
  for (const sec of sections) {
    const { W, H } = sec;
    let body = null, ftrTop = Infinity, hdrBot = -Infinity;
    for (const k of sec.pages) {
      const info = infos[k];
      if (info.body) body = unionBox(body, info.body);
      const hf = info.hf;
      if (hf.ftr) ftrTop = Math.min(ftrTop, hf.ftrRuleY ?? hf.ftr.y0, hf.ftr.y0);
      if (hf.hdr) hdrBot = Math.max(hdrBot, hf.hdrRuleY ?? hf.hdr.y1, hf.hdr.y1);
    }
    if (!body) body = { x0: W * 0.1, y0: H * 0.1, x1: W * 0.9, y1: H * 0.9 };
    const left = clamp(body.x0 - 0.5, 0, W / 3), right = clamp(W - body.x1 - 0.5, 0, W / 3);
    let topM = clamp(body.y0 - 3, 0, H / 3);
    if (hdrBot > -Infinity) topM = Math.max(topM, Math.min(hdrBot + 2, body.y0 - 1));
    let bottom = Math.max(6, Math.min(H - body.y1 - 2, 36));
    if (ftrTop < Infinity) bottom = clamp(H - ftrTop + 2, 6, Math.max(6, H - body.y1 - 1));
    sec.margins = { left, right, top: topM, bottom, header: 18, footer: 18 };
  }

  const ctx = {
    media: [], mediaKeys: new Map(), defSize, defFont, pitchRatio, warnings: [],
    tableShift: 0, page: null, ox: 0, oy: 0,
  };
  const model = {
    title: opts.title || doc.getMetaData?.("info:Title") || "",
    author: opts.author || doc.getMetaData?.("info:Author") || "",
    defaultFont: defFont, defaultSize: defSize, fonts: {}, media: ctx.media,
    header: null, footer: null, titlePg: false, sections: [],
  };
  const sample = { h: null, f: null };
  let done = pages.length;
  for (const sec of sections) {
    const S = { pageW: sec.W, pageH: sec.H, margins: sec.margins, blocks: [] };
    for (let i = 0; i < sec.pages.length; i++) {
      const k = sec.pages[i];
      const page = doc.loadPage(pages[k]);
      try {
        const res = layoutPage(ctx, page, infos[k], sec, repeated, pages[k] + 1);
        S.blocks.push(...res.blocks);
        for (const z of ["h", "f"]) {
          if (res.hfChars[z].length && (!sample[z] || res.hfChars[z].length > sample[z].chars.length)) {
            sample[z] = { chars: res.hfChars[z], rule: res.hfRules[z], W: res.data.W, H: res.data.H, margins: sec.margins, pageNo: pages[k] + 1 };
          }
        }
      } catch (e) {
        ctx.warnings.push(`page ${pages[k] + 1} : ${e.message}`);
        try { S.blocks.push(...pageImageBlocks(ctx, page, sec)); } catch { /* page illisible */ }
      } finally {
        page.destroy?.();
      }
      if (i < sec.pages.length - 1) S.blocks.push({ inl: [{ t: "page" }], before: 0, line: 1, lineRule: "exact", markSize: 1 });
      progress(++done, steps);
      await yieldUI();
    }
    model.sections.push(S);
  }

  // En-tête et pied de page communs.
  for (const z of ["h", "f"]) {
    const s = sample[z];
    if (!s) continue;
    const built = buildHF(ctx, s.chars, s.rule, z, s.W, s.H, s.margins, s.pageNo);
    if (!built) continue;
    if (z === "h") {
      model.header = built.blocks;
      for (const S of model.sections) S.margins.header = Math.max(4, built.top);
    } else {
      model.footer = built.blocks;
      for (const S of model.sections) S.margins.footer = Math.max(4, s.H - built.bottom);
    }
  }
  // Première page sans en-tête (ou sans pied) : page de titre distincte.
  const firstHf = infos[0].hf;
  const noHdr = !firstHf.hdr && !!model.header, noFtr = !firstHf.ftr && !!model.footer;
  model.titlePg = infos.length > 1 && (noHdr || noFtr);
  if (model.titlePg) {
    if (!noHdr) model.headerFirst = model.header;
    if (!noFtr) model.footerFirst = model.footer;
  }
  model.fonts[defFont] = FAMILY_RULES.find((r) => r[1] === defFont)?.[2] || "auto";

  const bytes = await writeDocx(model);
  progress(steps, steps);
  if (opts.onWarnings && ctx.warnings.length) opts.onWarnings(ctx.warnings);
  return bytes;
}
