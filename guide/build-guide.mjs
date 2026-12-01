// Construit guide.pdf à partir de guide/guide.html (Chrome sans fenêtre),
// puis écrit les métadonnées du PDF (auteur : Decassan Nikaise).
// Usage : npm run guide
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import * as mupdf from "../vendor/mupdf.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = join(root, "guide", "guide.html");
const raw = join(root, "guide", ".guide-raw.pdf");
const out = join(root, "guide.pdf");
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

execFileSync(chrome, [
  "--headless", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files",
  `--print-to-pdf=${raw}`, pathToFileURL(html).href,
], { stdio: ["ignore", "ignore", "ignore"] });

const doc = mupdf.Document.openDocument(readFileSync(raw), "application/pdf");
const meta = {
  "info:Title": "PDF Studio — Guide de démarrage",
  "info:Author": "Decassan Nikaise",
  "info:Subject": "Toutes les fonctions de PDF Studio et de son extension Word",
  "info:Keywords": "PDF Studio, guide, Decassan Nikaise",
  "info:Creator": "PDF Studio par Decassan Nikaise",
};
for (const [k, v] of Object.entries(meta)) doc.setMetaData(k, v);
writeFileSync(out, doc.saveToBuffer("garbage=compact,compress").asUint8Array());
rmSync(raw, { force: true });
console.log(`guide.pdf : ${doc.countPages()} pages, auteur ${doc.getMetaData("info:Author")}`);
