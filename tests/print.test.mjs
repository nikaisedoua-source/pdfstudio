// Tests de l'espace d'impression (moteur pur, sans navigateur).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as mupdf from "../vendor/mupdf.js";
import {
  DEFAULT_PROFILE, PAPERS, MM, LAYOUTS, COLOR_MODES, parseRange, hexOf, rgbOf, colorTransform,
  planSheets, buildPrintPdf, inkCoverage, estimateCost, duplexTestPdf, runPrintOp,
  rotationPlan, sanitizeSettings, readPrintSettings, embedPrintSettings, preflight, colorChartPdf, renderSidePng,
  PRINTER_PRESETS, DRIVER_TIPS, COLOR_PRESETS, CHART_TEXT,
} from "../print-engine.js";

const root = new URL("../", import.meta.url);
const smoke = new Uint8Array(await readFile(new URL("tests/fixtures/smoke.pdf", root)));
const guide = new Uint8Array(await readFile(new URL("guide.pdf", root)));
const open = (bytes) => mupdf.Document.openDocument(bytes, "application/pdf");
const pageCount = (bytes) => { const d = open(bytes); try { return d.countPages(); } finally { d.destroy(); } };
const guidePages = pageCount(guide);
const close = (a, b, eps = 1) => Math.abs(a - b) <= eps;

// ---- Plage de pages ----
assert.deepEqual(parseRange("", 4), [0, 1, 2, 3]);
assert.deepEqual(parseRange("1-3, 5", 6), [0, 1, 2, 4]);
assert.deepEqual(parseRange("4-", 6), [3, 4, 5]);
assert.deepEqual(parseRange("3-1", 5), [2, 1, 0]);
assert.deepEqual(parseRange("2; 2", 3), [1, 1]);
assert.throws(() => parseRange("abc", 5), /Plage de pages invalide : « abc »/);
assert.throws(() => parseRange("2-9", 5), /n’a que 5 page\(s\)/);
assert.throws(() => parseRange(" , ", 5), /Aucune page à imprimer/);

// ---- Couleurs ----
assert.equal(hexOf([1, 0.5, 0]), "#ff8000");
assert.deepEqual(rgbOf("#FF0000"), [1, 0, 0]);
assert.equal(rgbOf("rouge"), null);
const gray = colorTransform({ mode: "gray" });
const [g1, g2, g3] = gray.vector([1, 0, 0], false);
assert.ok(g1 === g2 && g2 === g3 && g1 > 0 && g1 < 1, "le gris est neutre");
assert.equal(colorTransform().active, false);
assert.equal(colorTransform({ map: [{ from: "#112233", to: "#ffffff" }] }).active, true);
const bt = colorTransform({ mode: "blacktext" });
assert.deepEqual(bt.vector([0.2, 0.2, 0.6], true), [0, 0, 0], "texte foncé → noir pur");
assert.deepEqual(bt.vector([0.2, 0.2, 0.6], false), [0.2, 0.2, 0.6], "les aplats gardent leur couleur");
const eco = colorTransform({ mode: "eco", strength: 0.5 });
assert.deepEqual(eco.vector([0.1, 0.1, 0.1], true), [0.1, 0.1, 0.1], "le texte sombre reste lisible");
assert.ok(eco.vector([0.2, 0.2, 0.2], false)[0] > 0.5, "les aplats sont éclaircis");
assert.ok(eco.pixel(0.05, 0.05, 0.05, 0)[0] < 0.1, "pixel sombre isolé (texte) gardé");
assert.ok(eco.pixel(0.05, 0.05, 0.05, 1)[0] > 0.3, "pixel dans un grand aplat sombre éclairci");
const swap = colorTransform({ map: [{ from: "#EEF2F7", to: "#1C7ED6" }] });
assert.equal(hexOf(swap.vector(rgbOf("#EEF2F7"), false)), "#1c7ed6");
assert.equal(hexOf(swap.vector(rgbOf("#000000"), true)), "#000000");

// ---- Plan des feuilles ----
const portrait = (n) => Array.from({ length: n }, () => ({ w: PAPERS.A4.w, h: PAPERS.A4.h }));
const booklet = planSheets(portrait(8), { layout: "booklet" });
assert.equal(booklet.sheets.length, 2);
assert.equal(booklet.duplexEdge, "short");
assert.deepEqual(booklet.sheets.map((s) => [s.front.map((c) => c.page), s.back.map((c) => c.page)]), [[[7, 0], [1, 6]], [[5, 2], [3, 4]]]);
const odd = planSheets(portrait(5), { layout: "booklet" });
assert.deepEqual(odd.sheets[0].front.map((c) => c.page), [null, 0], "pages blanches complétées au multiple de 4");
assert.equal(planSheets(portrait(5), { layout: "2" }).sheets.length, 2);
assert.equal(planSheets(portrait(9), { layout: "4", duplex: false }).sheets.length, 3);
assert.equal(planSheets(portrait(3), { layout: "1", duplex: false }).sheets.length, 3);
assert.equal(planSheets(portrait(3), { layout: "1", duplex: true }).sheets.length, 2);
assert.equal(planSheets(portrait(1), { layout: "poster", poster: 3 }).sheets.length, 9);
assert.equal(planSheets(portrait(2), { layout: "1" }).duplexEdge, "long");
const margin = planSheets(portrait(1), { layout: "1", margin: 6 }).sheets[0].front[0];
assert.ok(margin.x >= 6 * MM - 0.01 && margin.y >= 6 * MM - 0.01, "la marge non imprimable est respectée");

// ---- PDF à imprimer : toutes les mises en page et couleurs ----
for (const layout of LAYOUTS) {
  for (const mode of COLOR_MODES) {
    const r = buildPrintPdf(mupdf, guide, { layout, paper: "A4", duplex: true, color: { mode }, name: "guide" });
    const n = pageCount(r.bytes);
    assert.equal(n, r.sides.length, `${layout}/${mode} : une page PDF par face`);
    assert.ok(n > 0 && r.sheets > 0);
    assert.ok(r.sheetSizes.every((s) => close(Math.min(s.w, s.h), PAPERS.A4.w) && close(Math.max(s.w, s.h), PAPERS.A4.h)), `${layout} : feuilles A4`);
  }
}
const oneUp = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, scale: "actual" });
assert.equal(pageCount(oneUp.bytes), guidePages);
const booklet2 = buildPrintPdf(mupdf, guide, { layout: "booklet", duplex: true });
assert.equal(booklet2.sheets, Math.ceil(guidePages / 4));
assert.equal(booklet2.duplexEdge, "short");
assert.match(buildPrintPdf(mupdf, guide, { layout: "booklet", duplex: false }).warnings.join(" "), /livret s’imprime en recto verso/);

// Copies assemblées et sélection de pages
const copies = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0, 1], copies: 3 });
assert.equal(pageCount(copies.bytes), 6);
assert.equal(copies.sheets, 6);

// Recto verso manuel : rectos puis versos (inversés)
const manual = { ...DEFAULT_PROFILE, duplex: "manual", manualReverse: true };
const all = buildPrintPdf(mupdf, guide, { layout: "1", duplex: true, profile: manual });
const fronts = buildPrintPdf(mupdf, guide, { layout: "1", duplex: true, profile: manual, manual: "front" });
const backs = buildPrintPdf(mupdf, guide, { layout: "1", duplex: true, profile: manual, manual: "back" });
assert.equal(fronts.sides.length + backs.sides.length, all.sides.length);
assert.ok(fronts.sides.every((s) => s.side === "front") && backs.sides.every((s) => s.side === "back"));
assert.deepEqual(backs.sides.map((s) => s.sheet), [...backs.sides.map((s) => s.sheet)].sort((a, b) => b - a), "versos en ordre inverse");

// Imprimeur professionnel : une page par feuille, format fini + repères
const pro = buildPrintPdf(mupdf, smoke, { destination: "pro", pro: { marks: true, colorBar: true, info: true }, name: "smoke" });
assert.equal(pageCount(pro.bytes), pageCount(smoke));
{
  const d = open(pro.bytes).asPDF();
  const page = d.findPage(0);
  assert.ok(!page.get("TrimBox").isNull() && !page.get("BleedBox").isNull(), "TrimBox et BleedBox présents");
  d.destroy();
}
assert.match(pro.warnings.join(" "), /pas de fond perdu/);

// Le rendu n'est pas blanc, et le noir et blanc en consomme moins que l'original en couleur
const coverOf = (bytes) => { const d = open(bytes); try { const c = inkCoverage(mupdf, d, { limit: 3 }); return c.reduce((s, x) => s + x.ink, 0) / c.length; } finally { d.destroy(); } };
const colorFirst = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0] });
const ecoFirst = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0], color: { mode: "eco", strength: 0.6 } });
const inkColor = coverOf(colorFirst.bytes), inkEco = coverOf(ecoFirst.bytes);
assert.ok(inkColor > 0.01, "la page imprimée n’est pas blanche");
assert.ok(inkEco < inkColor, "l’économie d’encre réduit la couverture");
{
  const d = open(buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0], color: { mode: "gray" } }).bytes);
  const c = inkCoverage(mupdf, d, { limit: 1 });
  assert.ok(c[0].color < 0.01, "niveaux de gris : aucune encre couleur");
  d.destroy();
}

// Erreurs lisibles
assert.throws(() => buildPrintPdf(mupdf, guide, { pages: [999] }), /Aucune page à imprimer/);

// ---- Rotation des pages ----
{
  const d = open(guide).asPDF();
  assert.deepEqual([...rotationPlan(d, [0, 1], { rotation: 90 })], [[0, 90], [1, 90]]);
  assert.deepEqual([...rotationPlan(d, [0, 1], { rotation: 0, rotatePages: { 1: 270 } })], [[1, 270]]);
  assert.equal(rotationPlan(d, [0, 1], { rotation: "auto", layout: "1" }).size, 0, "auto ne tourne rien en 1 page par feuille");
  assert.equal(rotationPlan(d, [0, 1], { rotation: "auto", layout: "booklet" }).size, 0, "pages portrait déjà droites dans un livret");
  d.destroy();
}
{
  const turned = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0], rotation: 90 });
  assert.ok(turned.sheetSizes[0].w > turned.sheetSizes[0].h, "une page portrait tournée de 90° sort en paysage");
  const perPage = buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0, 1], rotatePages: { 1: 90 } });
  assert.ok(perPage.sheetSizes[0].h > perPage.sheetSizes[0].w && perPage.sheetSizes[1].w > perPage.sheetSizes[1].h, "rotation page par page");
  assert.deepEqual(perPage.sides.map((s) => s.pages), [[0], [1]], "chaque face connaît ses pages source");
}

// ---- Réglages fins des couleurs ----
{
  const bright = colorTransform({ adjust: { bright: 40 } });
  assert.equal(bright.active, true);
  assert.ok(bright.vector([0.4, 0.4, 0.4], false)[0] > 0.4, "la luminosité éclaircit");
  assert.deepEqual(colorTransform({ adjust: { ...{ bright: 0 } } }).active, false, "réglages neutres : rien à faire");
  const cyan = colorTransform({ adjust: { c: 50 } });
  const out = cyan.vectorCmyk([0.4, 0, 0, 0], false);
  assert.ok(out && close(out[0], 0.6, 0.01) && out[3] === 0, "le CMJN reste du CMJN, densité du cyan augmentée");
  assert.equal(colorTransform({ mode: "gray", adjust: { c: 10 } }).vectorCmyk([0.4, 0, 0, 0], false), null, "en gris, conversion RVB");
  const light = coverOf(buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0], color: { adjust: { bright: 50 } } }).bytes);
  assert.ok(light < inkColor, "plus lumineux : moins d’encre");
}
for (const p of COLOR_PRESETS) assert.ok(p.id && p.name && p.adjust, `profil couleur ${p.id}`);
for (const p of PRINTER_PRESETS) {
  assert.ok(DRIVER_TIPS[p.tip], `conseil de pilote pour ${p.id}`);
  assert.ok(COLOR_PRESETS.some((c) => c.id === p.colorProfile), `profil couleur de ${p.id}`);
  assert.ok(["auto", "manual", "none"].includes(p.duplex) && p.margin >= 0 && p.margin <= 20, `réglages de ${p.id}`);
}

// ---- Fond perdu automatique (miroir) ----
{
  const r = buildPrintPdf(mupdf, guide, { destination: "pro", pages: [0], pro: { autoBleed: 3 } });
  assert.match(r.warnings.join(" "), /Fond perdu de 3 mm ajouté/);
  const d = open(r.bytes).asPDF();
  const num = (o) => { const a = []; for (let i = 0; i < 4; i++) a.push(o.get(i).asNumber()); return a; };
  const trim = num(d.findPage(0).get("TrimBox")), bleed = num(d.findPage(0).get("BleedBox"));
  assert.ok(close(trim[0] - bleed[0], 3 * MM, 0.01) && close(bleed[2] - trim[2], 3 * MM, 0.01), "BleedBox à 3 mm du format fini");
  d.destroy();
}

// ---- Réglages joints au PDF ----
{
  const settings = { name: "Couverture", layout: "2", rotation: 90, rotatePages: { 2: 180, x: 5 }, color: { mode: "eco", strength: 0.3, map: [{ from: "#112233", to: "#FFFFFF" }, { from: "rouge", to: "#000000" }], adjust: { bright: 12, sat: 400 } }, pro: { autoBleed: 3 }, pirate: true };
  const clean = sanitizeSettings(settings);
  assert.equal(clean.pirate, undefined, "clés inconnues ignorées");
  assert.deepEqual(clean.rotatePages, { 2: 180 });
  assert.deepEqual(clean.color.map, [{ from: "#112233", to: "#ffffff" }]);
  assert.equal(clean.color.adjust.sat, 100, "valeurs bornées");
  const withSettings = embedPrintSettings(mupdf, guide, settings);
  assert.equal(pageCount(withSettings), guidePages, "le PDF d’origine est intact");
  assert.ok(withSettings.length > guide.length && withSettings.length < guide.length + 4096, "ajout en fin de fichier");
  assert.deepEqual(readPrintSettings(mupdf, withSettings), clean);
  assert.equal(readPrintSettings(mupdf, guide), null);
  assert.equal(readPrintSettings(mupdf, new Uint8Array([1, 2, 3])), null, "fichier illisible : pas de réglages");
}

// ---- Contrôle avant impression ----
{
  const rep = preflight(mupdf, smoke);
  assert.ok(Array.isArray(rep.items) && rep.items.length >= 6 && rep.checked === pageCount(smoke));
  assert.ok(rep.items.every((i) => ["ok", "info", "warn", "error"].includes(i.level) && typeof i.text === "string"));
  assert.match(rep.items.map((i) => i.text).join(" "), /Polices non incorporées : Helvetica/);
  const g = preflight(mupdf, guide, { pages: [0], limit: 1 });
  assert.equal(g.checked, 1);
  assert.match(g.items.find((i) => i.level === "ok" && /polices/.test(i.text))?.text || "", /Toutes les polices sont incorporées/);
}

// ---- Planche de couleurs et aperçu des encres ----
assert.equal(pageCount(colorChartPdf(mupdf, "A4", ["#1c7ed6", { hex: "#ff0000" }, "pas une couleur"])), 1);
assert.equal(pageCount(colorChartPdf(mupdf, "A5")), 1, "en A5, la planche passe en A4");
assert.ok(CHART_TEXT.includes("Planche de couleurs"));
{
  const d = open(buildPrintPdf(mupdf, guide, { layout: "1", duplex: false, pages: [0] }).bytes);
  for (const view of ["color", "c", "m", "y", "k", "tac"]) {
    const png = renderSidePng(mupdf, d, 0, 120, view);
    assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47], `aperçu ${view}`);
  }
  d.destroy();
}

// ---- Coût ----
assert.deepEqual(estimateCost({ paperCost: 0, inkCost: 0 }, { sheets: 3, sides: 6, average: 0.05 }), { paper: 0, ink: 0, total: 0, known: false });
const cost = estimateCost({ paperCost: 25, inkCost: 10 }, { sheets: 4, sides: 8, average: 0.1 });
assert.equal(cost.paper, 100);
assert.equal(cost.ink, 160);
assert.equal(cost.total, 260);
assert.equal(cost.known, true);

// ---- Page test recto verso ----
assert.equal(pageCount(duplexTestPdf(mupdf, "A4")), 2);
assert.equal(pageCount(duplexTestPdf(mupdf, "Letter")), 2);

// ---- Opérations du worker ----
assert.throws(() => runPrintOp(mupdf, "render", { index: 0 }), /Aucun aperçu/);
assert.deepEqual(runPrintOp(mupdf, "source", { bytes: guide }), { ok: true });
const built = runPrintOp(mupdf, "build", { opts: { layout: "2", duplex: true } });
assert.equal(built.pages, built.sides.length);
assert.ok(built.average > 0 && built.average < 1);
const png = runPrintOp(mupdf, "render", { index: 0, width: 200 }).png;
assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47], "aperçu PNG");
assert.ok(runPrintOp(mupdf, "colors", {}).length > 0, "couleurs du document trouvées");
assert.equal(pageCount(runPrintOp(mupdf, "test", { paper: "A4" }).bytes), 2);
assert.ok(runPrintOp(mupdf, "render", { index: 0, width: 100, view: "tac" }).png.length > 100);
assert.ok(runPrintOp(mupdf, "preflight", {}).items.length > 0);
assert.equal(pageCount(runPrintOp(mupdf, "chart", { paper: "A4", labels: { "Planche de couleurs": "Colour chart" }, opts: { color: { adjust: { sat: 20 } } } }).bytes), 1);
const embedded = runPrintOp(mupdf, "embed", { settings: { layout: "booklet" } }).bytes;
assert.deepEqual(runPrintOp(mupdf, "readSettings", { bytes: embedded }), { layout: "booklet" });
assert.equal(runPrintOp(mupdf, "readSettings", {}), null);
assert.throws(() => runPrintOp(mupdf, "inconnue", {}), /Opération inconnue/);

console.log("print.test : OK");
