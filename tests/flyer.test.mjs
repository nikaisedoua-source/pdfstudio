// Tests du flyer 3 volets (moteur pur, sans navigateur).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as mupdf from "../vendor/mupdf.js";
import {
  FONT_FILES, PAGE, STYLES, STYLE_ORDER, TUCK, flyerFileName, layoutFlyer, makeMetrics, panels, parseFlyer, renderFlyerPdf,
} from "../flyer-engine.js";

const root = new URL("../", import.meta.url);
const fonts = {};
for (const [key, path] of Object.entries(FONT_FILES)) fonts[key] = new mupdf.Font(key, new Uint8Array(await readFile(new URL(path, root))));
const metrics = makeMetrics(fonts);

// Géométrie du pli roulé : 6 volets, le rabat et son revers plus étroits de 3 mm
const P = panels();
assert.equal(STYLE_ORDER.length, 6);
assert.ok(Math.abs(P.flap.w + P.back.w + P.cover.w - PAGE.w) < 0.01);
assert.ok(Math.abs(P.in1.w + P.in2.w + P.in3.w - PAGE.w) < 0.01);
assert.ok(Math.abs(P.back.w - P.flap.w - TUCK) < 0.01);
assert.equal(P.in3.w, P.flap.w); // le revers du rabat est le volet intérieur droit

// Lecture du texte : titre, intertitres, lignes coupées recollées, dos repéré tout seul
const text = [
  "GRANDE CONVENTION",
  "Venez nombreux à cette rencontre unique qui réunit toute la",
  "communauté autour de la Parole.",
  "LE PROGRAMME",
  "Louanges, enseignements et témoignages pendant trois jours.",
  "Contacts : +225 07 00 00 00 00",
  "NB : Entrée libre. Partagez ce flyer.",
].join("\n");
const model = parseFlyer(text);
assert.equal(model.title, "GRANDE CONVENTION");
assert.deepEqual(model.blocks.map((b) => b.type), ["para", "heading", "para"]);
assert.match(model.blocks[0].text, /toute la communauté/);
assert.deepEqual(model.back.map((b) => b.type), ["contact", "notice"]);

// Titre imposé ; « DOS » envoie la suite au verso
const forced = parseFlyer("Premier paragraphe.\nDOS\nTexte du dos.", { title: "Mon titre" });
assert.equal(forced.title, "Mon titre");
assert.equal(forced.back.length, 1);

// Mise en page et PDF de 2 pages A4 paysage pour chaque style
for (const styleKey of STYLE_ORDER) {
  const layout = layoutFlyer(model, metrics, { styleKey, palette: STYLES[styleKey].palettes[0], image: null, foldMarks: true });
  assert.equal(layout.pages.length, 2, styleKey);
  assert.equal(layout.overflow, false, styleKey);
  assert.ok(layout.summary.bodySize >= 7.5 && layout.summary.bodySize <= STYLES[styleKey].maxSize, styleKey);
  const pdf = renderFlyerPdf(mupdf, layout, fonts, { image: null, title: model.title });
  const doc = mupdf.Document.openDocument(pdf, "application/pdf");
  assert.equal(doc.countPages(), 2, styleKey);
  const [x0, y0, x1, y1] = doc.loadPage(0).getBounds();
  assert.ok(Math.abs(x1 - x0 - PAGE.w) < 1 && Math.abs(y1 - y0 - PAGE.h) < 1, styleKey);
  assert.match(doc.loadPage(0).toStructuredText().asText(), /GRANDE\s+CONVENTION/, styleKey);
  doc.destroy?.();
}

// Texte trop long : signalé, pas tronqué en silence
const long = parseFlyer(`TITRE\n${"Une phrase assez longue pour remplir les volets du flyer. ".repeat(900)}`);
const over = layoutFlyer(long, metrics, { styleKey: "classique", palette: STYLES.classique.palettes[0] });
assert.equal(over.overflow, true);
assert.ok(over.warnings.some((w) => /trop long/.test(w)));

// Nom de fichier : coupé sur un mot entier
assert.equal(flyerFileName("TUDIKU NE BUA KUTONDA MPEKATU YETU KUMPALA KUA TSHISUMBU ANYI ?"), "TUDIKU NE BUA KUTONDA MPEKATU YETU KUMPALA KUA TSHISUMBU - flyer 3 volets.pdf");
assert.equal(flyerFileName(""), "Flyer - flyer 3 volets.pdf");

console.log("flyer : OK");
