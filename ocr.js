// Reconnaissance optique de caractères (Tesseract.js, local, hors ligne).
// Le moteur et les données de langue (fra/eng/rus) sont embarqués dans vendor/tesseract.
// Chargé paresseusement : aucun coût tant que l'utilisateur n'a pas demandé d'OCR.

let modPromise = null;
let worker = null;
let workerLang = null;

async function loadTesseract() {
  if (!modPromise) modPromise = import("./vendor/tesseract/tesseract.min.js");
  await modPromise;
  // Le bundle UMD expose Tesseract sur l'objet global (self/window).
  return globalThis.Tesseract;
}

export function ocrSupported() {
  return true;
}

// Seuls les cœurs « lstm » et « relaxedsimd-lstm » sont embarqués. Laissé à
// lui-même, Tesseract réclamerait « simd-lstm » dans Safari et dans Word sur
// Mac (SIMD sans relaxed SIMD) : fichier absent, OCR en échec. On désigne donc
// nous-mêmes le cœur embarqué adapté au navigateur.
const RELAXED_SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);

function corePath() {
  let relaxed = false;
  try { relaxed = WebAssembly.validate(RELAXED_SIMD_PROBE); } catch {}
  return `vendor/tesseract/tesseract-core-${relaxed ? "relaxedsimd-" : ""}lstm.wasm.js`;
}

async function getWorker(lang) {
  const T = await loadTesseract();
  if (!T || typeof T.createWorker !== "function") throw new Error("Moteur OCR indisponible.");
  if (worker && workerLang === lang) return worker;
  if (worker) { try { await worker.terminate(); } catch {} worker = null; workerLang = null; }
  worker = await T.createWorker(lang, 1, {
    workerPath: "vendor/tesseract/worker.min.js",
    corePath: corePath(),
    langPath: "vendor/tesseract/lang",
    workerBlobURL: false,
    logger: () => {},
  });
  workerLang = lang;
  return worker;
}

/**
 * Reconnaît le texte d'un canevas (image) dans la langue donnée.
 * @param {HTMLCanvasElement} canvas
 * @param {string} lang fra | eng | rus
 * @returns {Promise<{text:string, confidence:number}>}
 */
export async function recognize(canvas, lang = "fra") {
  const w = await getWorker(lang);
  const { data } = await w.recognize(canvas);
  const text = String(data?.text || "").replace(/[ \t]+$/gm, "").replace(/\s+$/, "");
  return { text, confidence: Number(data?.confidence) || 0 };
}

/** Recognizes text lines and their pixel bounds for whole-page editing. */
export async function recognizeLines(canvas, lang = "fra") {
  const w = await getWorker(lang);
  const { data } = await w.recognize(canvas);
  const lines = (data?.lines || []).map((line) => ({
    text: String(line.text || "").trim(),
    confidence: Number(line.confidence) || 0,
    bbox: [line.bbox?.x0, line.bbox?.y0, line.bbox?.x1, line.bbox?.y1].map(Number),
  })).filter((line) => line.text && line.bbox.every(Number.isFinite) && line.bbox[2] > line.bbox[0] && line.bbox[3] > line.bbox[1]);
  return { lines, confidence: Number(data?.confidence) || 0 };
}

export async function terminateOcr() {
  if (worker) { try { await worker.terminate(); } catch {} worker = null; workerLang = null; }
}
