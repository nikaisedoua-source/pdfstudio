// Tests de la brochure d'impression (moteur pur, sans navigateur).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as mupdf from "../vendor/mupdf.js";
import {
  BROCHURE_ASSETS, DEFAULT_CONTACTS, TEXT_SIZE, buildBrochure, frenchSpacing, imposition,
  LANGUAGES, OTHER_LANGUAGE, SPANISH_CONTACTS, detectLanguage, loadBrochureFonts, missingCharacters,
  parseBrochure, parseSermonText,
} from "../brochure-engine.js";

const root = new URL("../", import.meta.url);
const fonts = loadBrochureFonts(await Promise.all(BROCHURE_ASSETS.map(async (path) => new Uint8Array(await readFile(new URL(path, root))))));

// Imposition d'un livret de 8 pages (2 feuilles)
assert.deepEqual(imposition(8), [[8, 1], [2, 7], [6, 3], [4, 5]]);

// Typographie française
assert.equal(frenchSpacing("Amen ! « Oui » ; non : bien ?"), "Amen ! « Oui » ; non : bien ?");

// Lecture du texte : titre, sous-titre, paragraphes numérotés, numéro seul rattaché
const parsed = parseSermonText("KACOU 12 : LE TITRE\nPARTIE 1\n1 Premier paragraphe.\n2\nDeuxième paragraphe.\n3 Troisième.");
assert.equal(parsed.errors.length, 0);
assert.equal(parsed.document.title, "KACOU 12 : LE TITRE");
assert.deepEqual(parsed.document.blocks.map((b) => (b.paragraph ? b.paragraph.number : b.sectionTitle ?? b.subtitle)), ["PARTIE 1", 1, 2, 3]);

// Intertitres en capitales juste avant un paragraphe : gardés ; nom d'expéditeur WhatsApp : retiré
const caps = parseBrochure({ sermonText: "KACOU 4 : Le chemin\nINTRODUCTION\n1 Premier paragraphe.\nPARTE DOS\n2 Deuxième.\nJean Kouassi\n3 Troisième." });
assert.deepEqual(caps.errors, []);
assert.deepEqual(caps.content.blocks.map((b) => `${b.kind}:${b.text}`), ["heading:INTRODUCTION", "numbered:Premier paragraphe.", "heading:PARTE DOS", "numbered:Deuxième.", "numbered:Troisième."]);

// Numéro manquant : erreur claire avec la ligne
const missing = parseBrochure({ sermonText: "KACOU 12 : TITRE\n1 Un.\n3 Trois." });
assert.equal(missing.content, null);
assert.match(missing.errors[0], /ligne \d+ : .*Attendu 2 mais trouve 3/);
assert.match(parseBrochure({ sermonText: "  " }).errors[0], /Collez le texte/);

// Brochure complète
const words = "Le prophète a parlé de la consécration, de la révélation et de l’amour fraternel dans l’assemblée des saints".split(" ");
const sentence = (n) => Array.from({ length: 60 + (n % 7) * 9 }, (_, i) => words[(n + i) % words.length]).join(" ");
const sermonText = ["KACOU 42 : LA PAROLE VIVANTE", ...Array.from({ length: 70 }, (_, i) => `${i + 1} ${sentence(i)} : « Ceci est une citation ${i + 1} ».`)].join("\n");
const chaptersText = Array.from({ length: 41 }, (_, i) => `Kacou ${i + 1} : Titre de la prédication numéro ${i + 1}`).join("\n");

const result = await buildBrochure({ sermonText, contactsText: DEFAULT_CONTACTS, chaptersText, textSize: TEXT_SIZE.fixed12 }, fonts);
assert.deepEqual(result.errors, []);
assert(result.warnings.some((w) => w.includes("Kacou 42 ajouté")), "ajoute la prédication à la liste");
const s = result.summary;
assert.equal(s.pages % 4, 0, "livret en multiple de 4 pages");
assert.equal(s.sheets * 4, s.pages);
assert.equal(s.bodySize, 12, "corps à 12 pt");
assert(s.listSize >= 8 && s.listSize <= 11, "liste entre 8 et 11 pt");
assert.equal(s.sermonPages + s.listPages + s.blankPages, s.pages);
assert.equal(result.baseName, "KACOU 42");

// PDF page à page : A5, texte lisible, en-tête et folio
const pages = mupdf.Document.openDocument(result.files.pagesPdf, "application/pdf");
assert.equal(pages.countPages(), s.pages);
assert.deepEqual(pages.loadPage(0).getBounds().map(Math.round), [0, 0, 421, 595]);
const first = pages.loadPage(0).toStructuredText().asText();
assert(first.includes("KACOU 42 (Kc.42) : LA PAROLE VIVANTE"), "titre normalisé");
assert(first.includes("- 1 -"), "folio");
assert(!first.includes("Kc.42 ---"), "pas d’en-tête sur la première page");
assert(pages.loadPage(1).toStructuredText().asText().includes("--- Kc.42 ---"), "en-tête courant");
const last = pages.loadPage(s.pages - 1).toStructuredText().asText();
assert(last.includes("Kacou 42 :") || last.includes("Kacou 42 :"), "liste en fin de livret");
assert(last.includes("NB"), "note sous la liste");

// PDF livret : feuilles A4 paysage imposées
const booklet = mupdf.Document.openDocument(result.files.bookletPdf, "application/pdf");
assert.equal(booklet.countPages(), s.pages / 2);
assert.deepEqual(booklet.loadPage(0).getBounds().map(Math.round), [0, 0, 842, 595]);
const sheet = booklet.loadPage(0).toStructuredText().asText();
assert(sheet.includes(`- ${s.pages} -`) && sheet.includes("- 1 -"), "recto de la feuille 1 : dernière et première page");

// DOCX : archive ZIP valide, pliage livre
const docx = result.files.docx;
assert.equal(new TextDecoder().decode(docx.subarray(0, 2)), "PK");
const asText = new TextDecoder("latin1").decode(docx);
for (const part of ["word/document.xml", "word/settings.xml", "word/media/ornement.png", "word/footer1.xml"]) assert(asText.includes(part), part);

// Ni « paragraphes solidaires » ni « lignes solidaires » (carrés noirs dans
// la marge de Word) : les sauts voulus sont des sauts de section.
const { inflateRawSync } = await import("node:zlib");
function zipEntry(zip, name) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let at = 0; at < zip.length - 30; at++) {
    if (view.getUint32(at, true) !== 0x04034b50) continue;
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const entryName = new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + view.getUint16(at + 28, true);
    if (entryName === name) return new TextDecoder().decode(inflateRawSync(zip.subarray(start, start + size)));
    at = start + size - 1;
  }
  return null;
}
const documentXml = zipEntry(docx, "word/document.xml");
assert(documentXml.includes("<w:titlePg/>"));
for (const mark of ["keepNext", "keepLines", "pageBreakBefore"]) assert(!documentXml.includes(mark), mark);
assert(documentXml.includes("Times New Roman") || zipEntry(docx, "word/styles.xml").includes("Times New Roman"));

// Mode automatique : jamais plus de feuilles qu'en 12 pt fixe
const auto = await buildBrochure({ sermonText, contactsText: DEFAULT_CONTACTS, chaptersText, textSize: TEXT_SIZE.automatic }, fonts);
assert(auto.summary.pages <= s.pages);
assert(auto.summary.bodySize >= 12);

// Sans liste ni contacts
const bare = await buildBrochure({ sermonText }, fonts);
assert.equal(bare.summary.listPages, 0);
assert(bare.warnings.some((w) => w.includes("liste des titres est vide")));


// ---------------------------------------------------------------------------
// Régressions tirées des brochures réelles (KACOU 1, 2, 3 en espagnol,
// KACOU 183 en français, « Kacou 183 pronto » en chichewa)
// ---------------------------------------------------------------------------

// Langue du texte
const spanish = "KACOU 1: LA HORA DE LA SALVACIÓN\n1 Dios ha enviado a su profeta por la salvación de los hombres y el mundo entero está en las tinieblas.\n" +
  "2 Lo que el profeta ha dicho, es la Palabra del Señor para los que creen, y hay muy pocos que la escuchan con su corazón.\n" +
  "esta línea continúa el párrafo anterior porque empieza en minúscula.\n" +
  "Esta otra línea es un párrafo sin número.\n" +
  "3 Al final, el Señor está con los suyos [Kc.12v4] como lo ha prometido.";
const chichewa = "KACOU 183: MAWU A MULUNGU\n1 Mulungu anatumiza mneneri wake kwa anthu onse a dziko lapansi na mphamvu.\n" +
  "2 Iwo amene akhulupirira na mtima wawo onse adzapulumuka na Mulungu wawo na chikondi.\n3 Amen na Amen.";
const french = "KACOU 9 : LE TITRE\n1 Dans cette assemblée, nous sommes avec le prophète qui nous parle de la vie.\n" +
  "2 Il est venu pour que vous ne soyez pas dans les ténèbres mais dans la lumière.";
assert.equal(detectLanguage(spanish), "es");
assert.equal(detectLanguage(french), "fr");
assert.equal(detectLanguage(chichewa), OTHER_LANGUAGE, "« na » seul ne fait pas du chichewa du portugais");
assert.equal(detectLanguage("1 2 3"), OTHER_LANGUAGE, "texte trop court");

// Lignes sans numéro : rattachées (minuscule) ou paragraphe libre, jamais une erreur
const es = parseBrochure({ sermonText: spanish, contactsText: SPANISH_CONTACTS, chaptersText: "LISTA DE LOS CAPÍTULOS\n(Disponible en formato escrito y audio)\n1: La hora de la salvación\n2: El tiempo\nNB: Todos estos folletos son disponibles." });
assert.deepEqual(es.errors, []);
assert.equal(es.content.language, "es");
assert.equal(es.content.title, "KACOU 1: LA HORA DE LA SALVACIÓN", "titre espagnol sans (Kc.N)");
assert.deepEqual(es.content.blocks.map((b) => b.kind), ["numbered", "numbered", "plain", "numbered"]);
assert.match(es.content.blocks[1].text, /corazón\. esta línea continúa/, "ligne en minuscule rattachée au paragraphe");
assert.equal(es.content.listHeading, "LISTA DE LOS CAPÍTULOS");
assert.equal(es.content.listSubheading, "(Disponible en formato escrito y audio)");
assert.match(es.content.note, /^NB: Todos/);
assert(es.warnings.some((w) => /2 lignes sans numéro/.test(w)), "avertit des lignes sans numéro");
assert(!es.warnings.some((w) => /semble/.test(w)), "contacts et liste espagnols acceptés");

// Langue imposée et valeurs par défaut de la langue
const esDefaults = parseBrochure({ sermonText: spanish, chaptersText: "1: Uno\n2: Dos" });
assert.equal(esDefaults.content.listHeading, LANGUAGES.es.heading);
assert.equal(esDefaults.content.note, LANGUAGES.es.note);
const forcedFr = parseBrochure({ sermonText: spanish, language: "fr" });
assert.equal(forcedFr.content.title, "KACOU 1 (Kc.1) : LA HORA DE LA SALVACIÓN");

// Contacts d'une autre langue : avertissement
const mixed = parseBrochure({ sermonText: french, contactsText: SPANISH_CONTACTS });
assert(mixed.warnings.some((w) => /contacts semblent en español/i.test(w)));

// Langue inconnue : titres français gardés, avertissement si une liste est fournie
const ny = parseBrochure({ sermonText: chichewa, chaptersText: "1: Mutu woyamba" });
assert.deepEqual(ny.errors, []);
assert.equal(ny.content.language, OTHER_LANGUAGE);
assert(ny.warnings.some((w) => /Langue du texte non reconnue/.test(w)));
assert(!parseBrochure({ sermonText: chichewa }).warnings.some((w) => /non reconnue/.test(w)));

// Lettres grecques glissées dans un mot latin (« ocurriό ») et forme NFD
const greek = parseBrochure({ sermonText: "KACOU 2: EL TIEMPO\n1 Esto ocurri\u1f79 en el pueblo y la gente lo vio con sus ojos.\n2 Cafe\u0301 y m\u00e1s." });
assert.equal(greek.content.blocks[0].text.includes("ocurrió"), true);
assert.equal(greek.content.blocks[1].text.startsWith("Café"), true);
assert.deepEqual(missingCharacters(greek.content, fonts), []);
assert.deepEqual(missingCharacters({ ...greek.content, blocks: [{ kind: "numbered", number: 1, text: "Ա" }] }, fonts), ["Ա"]);

// Renvois « capítulos semejantes » reconnus en note
const similar = parseSermonText("KACOU 3: TITULO\n1 Texto del párrafo.\nCapítulos semejantes: Kc.4; Kc.5");
assert.equal(similar.errors.length, 0);

// Brochure espagnole complète : liste « Kacou N: », note espagnole, aucun mot perdu
const esFull = await buildBrochure({ sermonText: spanish, contactsText: SPANISH_CONTACTS, chaptersText: "1: La hora de la salvación\n2: El tiempo" }, fonts);
assert.deepEqual(esFull.errors, []);
const esPages = mupdf.Document.openDocument(esFull.files.pagesPdf, "application/pdf");
const esText = Array.from({ length: esPages.countPages() }, (_, i) => esPages.loadPage(i).toStructuredText().asText()).join("\n");
assert(esText.includes("KACOU 1: LA HORA DE LA SALVACIÓN"));
assert(/Kacou\s1:/.test(esText) && !/Kacou\s1\s:/.test(esText), "pas d’espace avant les deux-points en espagnol");
assert(esText.includes("LISTA DE LOS CAPÍTULOS"));
for (const word of ["corazón", "minúscula", "número", "prometido", "Ediciones"]) assert(esText.includes(word), word);
const esStyles = zipEntry(esFull.files.docx, "word/styles.xml");
assert(esStyles.includes('w:val="es-ES"'), "langue Word espagnole");

// Chichewa : livret sans liste, pas de langue Word imposée
const nyFull = await buildBrochure({ sermonText: chichewa }, fonts);
assert.deepEqual(nyFull.errors, []);
assert(!zipEntry(nyFull.files.docx, "word/styles.xml").includes("w:lang"), "pas de langue Word pour une langue inconnue");

console.log(`brochure : ${s.sheets} feuilles, ${s.pages} pages, liste ${s.listSize} pt — OK`);
