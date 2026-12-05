// Opérations longues de PDF Studio, sur une copie du document :
//  - recherche d'un mot ou d'une phrase dans toutes les pages ;
//  - allègement des images (redimensionnées et réencodées en JPEG) pour un fichier plus léger.
// Elles tournent dans pdf-worker.js pour garder l'écran fluide, ou dans la page si le worker est indisponible.

function openCopy(mupdf, bytes, password) {
  const doc = mupdf.PDFDocument.openDocument(bytes, "application/pdf");
  if (doc.needsPassword() && !(password && doc.authenticatePassword(password))) {
    doc.destroy();
    throw new Error("Document protégé par mot de passe.");
  }
  return doc;
}

const MAX_HITS = 5000;

/** Toutes les occurrences : [{ page, quads: [[8 nombres], ...] }]. */
export function searchAll(mupdf, { bytes, password, needle }, progress) {
  const doc = openCopy(mupdf, bytes, password), hits = [];
  try {
    const n = doc.countPages();
    for (let i = 0; i < n && hits.length < MAX_HITS; i++) {
      const page = doc.loadPage(i);
      try {
        for (const quads of page.search(needle)) hits.push({ page: i, quads: quads.map((q) => Array.from(q)) });
      } finally { page.destroy(); }
      progress?.(i + 1, n);
    }
  } finally { doc.destroy(); }
  return hits;
}

// Niveaux d'allègement : plus grand côté conservé (pixels) et qualité JPEG.
export const SHRINK = {
  light: { side: 2400, quality: 82 },
  strong: { side: 1500, quality: 68 },
};

/** Allège les images d'une copie et renvoie { bytes, images } (images = nombre d'images réduites). */
export function shrink(mupdf, { bytes, password, level }, progress) {
  const { side, quality } = SHRINK[level] || SHRINK.light;
  const doc = openCopy(mupdf, bytes, password);
  let done = 0;
  try {
    const n = doc.countObjects();
    for (let num = 1; num < n; num++) {
      if (num % 50 === 0) progress?.(num, n);
      let ref;
      try { ref = doc.newIndirect(num); } catch { continue; }
      try { if (shrinkImage(mupdf, doc, ref, side, quality)) done++; }
      catch (e) { /* image illisible ou format particulier : laissée telle quelle */ }
    }
    progress?.(n, n);
    const buffer = doc.saveToBuffer("garbage=compact,compress");
    try { return { bytes: buffer.asUint8Array().slice(), images: done }; }
    finally { buffer.destroy(); }
  } finally { doc.destroy(); }
}

function shrinkImage(mupdf, doc, ref, side, quality) {
  if (!ref.isStream()) return false;
  const name = (k) => { const v = ref.get(k); return v.isName() ? v.asName() : ""; };
  if (name("Subtype") !== "Image") return false;
  // Images laissées intactes : masques, noir et blanc (scans fax, JBIG2), tables de couleurs, transparences par clé.
  if (ref.get("ImageMask").isBoolean() && ref.get("ImageMask").asBoolean()) return false;
  if (!ref.get("Decode").isNull() || ref.get("Mask").isArray()) return false;
  const bpc = ref.get("BitsPerComponent");
  if (bpc.isNumber() && bpc.asNumber() < 8) return false;
  const filter = ref.get("Filter");
  const filters = filter.isArray() ? Array.from({ length: filter.length }, (_, i) => filter.get(i).asName()) : filter.isName() ? [filter.asName()] : [];
  if (filters.some((f) => /JBIG2|CCITT/.test(f))) return false;
  const cs = ref.get("ColorSpace");
  if (cs.isArray() && cs.length && cs.get(0).isName() && cs.get(0).asName() === "Indexed") return false;

  const w = ref.get("Width").asNumber(), h = ref.get("Height").asNumber();
  const before = ref.readRawStream().length;
  if (!(w > 0 && h > 0) || before < 24 * 1024) return false;

  const image = doc.loadImage(ref);
  let out = null, dev = null;
  try {
    const gray = image.getNumberOfComponents() === 1;
    const k = Math.min(1, side / Math.max(w, h));
    const nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
    const space = gray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB;
    // Rendu de l'image à la nouvelle taille : MuPDF filtre correctement lors de la réduction.
    out = new mupdf.Pixmap(space, [0, 0, nw, nh], false);
    out.clear(255);
    dev = new mupdf.DrawDevice(mupdf.Matrix.identity, out);
    dev.fillImage(image, [nw, 0, 0, nh, 0, 0], 1);
    dev.close();
    const jpeg = out.asJPEG(quality);
    if (jpeg.length > before * 0.9) return false; // pas de gain réel : on garde l'original
    ref.writeRawStream(jpeg);
    ref.put("Filter", doc.newName("DCTDecode"));
    ref.delete("DecodeParms");
    ref.put("Width", doc.newInteger(nw));
    ref.put("Height", doc.newInteger(nh));
    ref.put("BitsPerComponent", doc.newInteger(8));
    ref.put("ColorSpace", doc.newName(gray ? "DeviceGray" : "DeviceRGB"));
    return true;
  } finally {
    dev?.destroy?.(); out?.destroy(); image.destroy();
  }
}
