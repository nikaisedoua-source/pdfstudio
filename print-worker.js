// Espace d'impression de PDF Studio : calculs en arrière-plan (imposition, couleurs,
// aperçus, couverture d'encre) pour garder l'écran fluide, même sur des centaines de pages.
// Le récepteur est posé tout de suite : MuPDF met un moment à démarrer.
const ready = Promise.all([import("./vendor/mupdf.js"), import("./print-engine.js?v=1")]);

self.onmessage = async ({ data }) => {
  const { id, op, args } = data;
  try {
    const [mupdf, engine] = await ready;
    const result = engine.runPrintOp(mupdf, op, args);
    self.postMessage({ id, result }, result?.bytes ? [result.bytes.buffer] : result?.png ? [result.png.buffer] : []);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
