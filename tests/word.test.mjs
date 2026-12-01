// Tests de l'extension Word (modules purs, sans Office).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Engine } from "../engine.js";
import { paragraphsFromLines, withoutMargins, extractPageParagraphs, paragraphsFromOcrText, parsePageRange } from "../word-extract.js";
import { sendFile, FileReceiver, CHUNK_SIZE } from "../word-transfer.js";

const root = new URL("../", import.meta.url);
const loadFont = async (f) => new Uint8Array(await readFile(new URL(`fonts/${f}`, root)));

// Plages de pages
assert.deepEqual(parsePageRange("", 3), [0, 1, 2]);
assert.deepEqual(parsePageRange("1-3, 5", 10), [0, 1, 2, 4]);
assert.deepEqual(parsePageRange("4-2", 10), [1, 2, 3]);
assert.deepEqual(parsePageRange("2-99", 3), [1, 2]);
assert.throws(() => parsePageRange("abc", 3), /page valide/);
assert.throws(() => parsePageRange("9", 3), /Aucune page/);

// Paragraphes : lignes pleines fusionnées, versets séparés, césure recollée
const L = (text, y, o = {}) => ({ text, x: 50, y, w: 400, h: 10, size: 10, bold: false, block: 0, ...o });
const paras = paragraphsFromLines([
  L("Titre du message", 40, { size: 16, bold: true, w: 150 }),
  L("Première ligne d'un paragraphe qui conti-", 70),
  L("nue sur la ligne suivante.", 82, { w: 160 }),
  L("1. Le premier verset commence ici et", 104),
  L("se poursuit encore.", 116, { w: 120 }),
  L("2 Le second verset.", 128, { w: 130 }),
]);
assert.deepEqual(paras.map((p) => p.text), [
  "Titre du message",
  "Première ligne d'un paragraphe qui continue sur la ligne suivante.",
  "1. Le premier verset commence ici et se poursuit encore.",
  "2 Le second verset.",
]);
assert.equal(paras[0].heading, true);
assert.equal(paras[1].heading, false);

// Marges : en-tête en petit et numéro de page retirés, texte courant gardé
const kept = withoutMargins([
  L("En-tête courant", 20, { size: 7 }),
  L("Texte du corps", 400),
  L("Ligne de corps tout en bas", 790),
  L("12", 810),
], 0, 842).map((l) => l.text);
assert.deepEqual(kept, ["Texte du corps", "Ligne de corps tout en bas"]);

// OCR : lignes vides = paragraphes, versets séparés
assert.deepEqual(paragraphsFromOcrText("Bonjour à\ntous.\n\n3 Un verset\n4 Un autre").map((p) => p.text),
  ["Bonjour à tous.", "3 Un verset", "4 Un autre"]);

// Extraction réelle sur le PDF de test
const engine = new Engine(loadFont);
engine.open(new Uint8Array(await readFile(new URL("./fixtures/smoke.pdf", import.meta.url))));
const extracted = extractPageParagraphs(engine.doc, 0);
assert.ok(extracted.length > 0 && extracted.every((p) => p.text.length), "texte extrait du PDF");

// Transfert en morceaux : aller-retour exact
const bytes = new Uint8Array(CHUNK_SIZE * 2 + 1234).map((_, i) => (i * 37) & 255);
const messages = [];
sendFile((m) => messages.push(JSON.parse(JSON.stringify(m))), "docx", bytes, { name: "Recueil.docx" });
assert.ok(messages.length >= 4);
const receiver = new FileReceiver();
let done;
for (const m of messages) done = receiver.handle(m) || done;
assert.equal(done.kind, "docx");
assert.equal(done.meta.name, "Recueil.docx");
assert.deepEqual(done.bytes, bytes);
assert.equal(receiver.handle({ type: "ready" }), null);
// Fichier incomplet signalé
const lossy = new FileReceiver();
lossy.handle(messages[0]);
assert.throws(() => lossy.handle(messages.at(-1)), /en entier/);

console.log("word tests ok —", extracted.length, "paragraphe(s) extrait(s) de smoke.pdf");
