// PDF Studio pour Word — reconstruction des paragraphes d'une page PDF.
// Module pur (navigateur et Node) : aucune dépendance à Office ni au DOM.

const VERSE_START = /^[^\p{L}\p{N}]{0,3}\d{1,3}(?:[.)\-]\s*|\s+)\S/u;
const SENTENCE_END = /[.!?…:»”"')\]]$/u;

/** Lignes horizontales d'une page, dans l'ordre de lecture donné par MuPDF. */
export function linesFromStructured(json) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const lines = [];
  (data?.blocks || []).forEach((block, blockIndex) => {
    if (block.type !== "text") return;
    for (const line of block.lines || []) {
      const text = String(line.text || "").replace(/\s+/g, " ").trim();
      if (!text || line.wmode) continue;
      const b = line.bbox || {};
      lines.push({
        text,
        block: blockIndex,
        x: Number(b.x) || 0,
        y: Number(b.y) || 0,
        w: Number(b.w) || 0,
        h: Number(b.h) || 0,
        size: Number(line.font?.size) || Number(b.h) || 0,
        bold: line.font?.weight === "bold",
      });
    }
  });
  return lines;
}

function median(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Regroupe les lignes en paragraphes : même taille de police, interligne
 * régulier, pas de numéro de verset en début de ligne, ligne précédente pleine.
 * Les mots coupés en fin de ligne (« -») sont recollés.
 */
export function paragraphsFromLines(lines) {
  if (!lines.length) return [];
  const right = lines.map((l) => l.x + l.w);
  const fullRight = median(right);
  const left = median(lines.map((l) => l.x));
  const gaps = [];
  for (let i = 1; i < lines.length; i++) {
    const gap = lines[i].y - lines[i - 1].y;
    if (gap > 0) gaps.push(gap);
  }
  const leading = median(gaps) || median(lines.map((l) => l.size)) * 1.2;

  const paragraphs = [];
  let current = null;
  for (const line of lines) {
    if (current) {
      const prev = current.last;
      const gap = line.y - prev.y;
      const sameSize = Math.abs(line.size - prev.size) <= Math.max(0.8, prev.size * 0.08);
      const regularGap = gap > 0 && gap <= leading * 1.35;
      const prevFull = prev.x + prev.w >= fullRight - Math.max(24, prev.size * 3);
      const indented = line.x > left + Math.max(10, line.size);
      const startsVerse = VERSE_START.test(line.text);
      const prevEnds = SENTENCE_END.test(prev.text);
      const join = sameSize && regularGap && !startsVerse && prevFull
        && !(indented && prevEnds);
      if (join) {
        if (/[A-Za-zÀ-ÿ]-$/.test(current.text) && /^\p{Ll}/u.test(line.text)) {
          current.text = current.text.slice(0, -1) + line.text;
        } else {
          current.text += " " + line.text;
        }
        current.last = line;
        continue;
      }
    }
    current = { text: line.text, last: line, bold: line.bold, size: line.size };
    paragraphs.push(current);
  }
  const body = median(lines.map((l) => l.size));
  return paragraphs.map((p) => ({
    text: p.text.trim(),
    heading: p.size >= body * 1.25 || (p.bold && p.text.length < 90 && !VERSE_START.test(p.text)),
  }));
}

/** Retire l'en-tête et le pied de page courants (7 % du haut et du bas). */
export function withoutMargins(lines, top, bottom) {
  const height = bottom - top;
  if (!(height > 0)) return lines;
  const band = height * 0.07;
  const body = median(lines.map((l) => l.size));
  return lines.filter((l) => {
    const inBand = l.y < top + band || l.y + l.h > bottom - band;
    return !inBand || (l.size >= body * 0.9 && !/^\d{1,4}$/.test(l.text));
  });
}

/** Texte d'une page déjà ouverte par le moteur PDF Studio (MuPDF). */
export function extractPageParagraphs(doc, pageIndex, { skipMargins = false } = {}) {
  const page = doc.loadPage(pageIndex);
  let st;
  try {
    st = page.toStructuredText("preserve-whitespace");
    let lines = linesFromStructured(st.asJSON());
    if (skipMargins) {
      const [, y0, , y1] = page.getBounds();
      lines = withoutMargins(lines, y0, y1);
    }
    return paragraphsFromLines(lines);
  } finally {
    st?.destroy?.();
    page.destroy();
  }
}

/** Paragraphes issus de l'OCR (texte brut avec lignes) : même règle de fusion. */
export function paragraphsFromOcrText(text) {
  const rows = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const paragraphs = [];
  let current = "";
  const flush = () => { if (current.trim()) paragraphs.push({ text: current.trim(), heading: false }); current = ""; };
  for (const raw of rows) {
    const row = raw.replace(/\s+/g, " ").trim();
    if (!row) { flush(); continue; }
    if (current && VERSE_START.test(row)) flush();
    if (!current) { current = row; continue; }
    if (/[A-Za-zÀ-ÿ]-$/.test(current) && /^\p{Ll}/u.test(row)) current = current.slice(0, -1) + row;
    else current += " " + row;
  }
  flush();
  return paragraphs;
}

/** Analyse « 1-3, 5, 8-10 » en indices de pages (base 0), bornés au document. */
export function parsePageRange(spec, count) {
  const value = String(spec || "").trim();
  if (!value) return Array.from({ length: count }, (_, i) => i);
  const pages = new Set();
  for (const part of value.split(/[,;\s]+/)) {
    if (!part) continue;
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part);
    if (!m) throw new Error(`« ${part} » n’est pas une page valide.`);
    let a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a > b) [a, b] = [b, a];
    for (let p = a; p <= b; p++) if (p >= 1 && p <= count) pages.add(p - 1);
  }
  if (!pages.size) throw new Error(`Aucune page entre 1 et ${count}.`);
  return [...pages].sort((x, y) => x - y);
}
