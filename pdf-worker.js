// Travail long de PDF Studio en arrière-plan (recherche, allègement des images).
// Le récepteur est posé tout de suite : MuPDF met un moment à démarrer, et un message
// arrivé pendant ce temps serait perdu si l'on attendait le chargement pour l'écouter.
const ready = Promise.all([import("./vendor/mupdf.js"), import("./heavy.js?v=1")]);

self.onmessage = async ({ data }) => {
  const { id, op, args } = data;
  try {
    const [mupdf, heavy] = await ready;
    const run = { search: heavy.searchAll, shrink: heavy.shrink }[op];
    if (!run) throw new Error(`Opération inconnue : ${op}`);
    const progress = (done, total) => self.postMessage({ id, progress: total ? done / total : 0 });
    const result = run(mupdf, args, progress);
    self.postMessage({ id, result }, result?.bytes ? [result.bytes.buffer] : []);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
