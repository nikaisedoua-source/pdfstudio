// PDF Studio — fenêtre « Brochure d'impression » et menu « Créer ».
// Le moteur (brochure-engine.js) fait la mise en page ; ce module ne gère que
// l'interface : trois zones de saisie séparées, le choix de la taille du
// texte, le bilan et les téléchargements.
import {
  BROCHURE_ASSETS, DEFAULT_CONTACTS, LANGUAGES, OTHER_LANGUAGE, TEXT_SIZE, buildBrochure, detectLanguage,
  languageLabel, loadBrochureFonts,
} from "./brochure-engine.js?v=2";

const $ = (selector) => document.querySelector(selector);
const PREFS_KEY = "pdfstudio-brochure-impression";

const dialog = $("#brochureDlg");
const sermonInput = $("#brSermon");
const contactsInput = $("#brContacts");
const chaptersInput = $("#brChapters");
const sizeInput = $("#brSize");
const languageInput = $("#brLanguage");
const languageHint = $("#brLanguageHint");
const generate = $("#brGenerate");
const statusBox = $("#brStatus");
const resultBox = $("#brResult");

// ---------------------------------------------------------------------------
// Menu « Créer »
// ---------------------------------------------------------------------------

const createButton = $("#btnCreate");
const createList = $("#createList");

function closeCreateMenu() {
  createList.hidden = true;
  createButton.setAttribute("aria-expanded", "false");
}

createButton.addEventListener("click", (event) => {
  event.stopPropagation();
  const open = createList.hidden;
  createList.hidden = !open;
  createButton.setAttribute("aria-expanded", String(open));
  if (open) createList.querySelector("button")?.focus();
});
createList.addEventListener("click", () => closeCreateMenu());
createList.addEventListener("keydown", (event) => {
  const items = [...createList.querySelectorAll("button")];
  const index = items.indexOf(document.activeElement);
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
  } else if (event.key === "Escape") {
    closeCreateMenu();
    createButton.focus();
  }
});
document.addEventListener("click", (event) => {
  if (!createList.hidden && !event.target.closest(".create-menu")) closeCreateMenu();
});

// Raccourcis de l'écran d'accueil.
document.querySelectorAll("[data-create]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.create === "brochure") openBrochure();
    else $("#btnSermonBook").click();
  });
});

// ---------------------------------------------------------------------------
// Contacts et liste des titres mémorisés, par langue
// ---------------------------------------------------------------------------

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}; } catch { return {}; }
}

const prefs = loadPrefs();
// Anciennes préférences (une seule langue) : elles deviennent celles du français.
const byLanguage = prefs.byLanguage && typeof prefs.byLanguage === "object" ? prefs.byLanguage : {};
if (!byLanguage.fr && (typeof prefs.contacts === "string" || typeof prefs.chapters === "string")) {
  byLanguage.fr = { contacts: prefs.contacts ?? DEFAULT_CONTACTS, chapters: prefs.chapters ?? "" };
}
// Langue dont les contacts et la liste sont affichés.
let shownLanguage = LANGUAGES[prefs.shownLanguage] ? prefs.shownLanguage : "fr";

function savePrefs() {
  byLanguage[shownLanguage] = { contacts: contactsInput.value, chapters: chaptersInput.value };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      byLanguage,
      shownLanguage,
      contacts: byLanguage.fr?.contacts,
      chapters: byLanguage.fr?.chapters,
      textSize: sizeInput.value,
      language: languageInput.value,
    }));
  } catch { /* mémorisation facultative */ }
}

const defaultContacts = (code) => LANGUAGES[code]?.contacts || "";

function showLanguageFields(code) {
  const stored = byLanguage[code];
  contactsInput.value = typeof stored?.contacts === "string" ? stored.contacts : defaultContacts(code);
  chaptersInput.value = typeof stored?.chapters === "string" ? stored.chapters : "";
}

showLanguageFields(shownLanguage);
if (prefs.textSize === TEXT_SIZE.automatic) sizeInput.value = TEXT_SIZE.automatic;
if (LANGUAGES[prefs.language]) languageInput.value = prefs.language;

/** Langue de la brochure : choisie, ou reconnue dans le texte (null si inconnue). */
function effectiveLanguage() {
  if (languageInput.value !== "auto") return languageInput.value;
  const detected = sermonInput.value.trim() ? detectLanguage(sermonInput.value) : OTHER_LANGUAGE;
  return detected === OTHER_LANGUAGE ? null : detected;
}

/** Affiche les contacts et la liste mémorisés pour la langue du texte. */
function syncLanguage() {
  const code = effectiveLanguage();
  if (languageInput.value === "auto") {
    const detected = sermonInput.value.trim() ? detectLanguage(sermonInput.value) : null;
    languageHint.textContent = !detected ? "" : detected === OTHER_LANGUAGE ? "· non reconnue" : `· ${languageLabel(detected)}`;
  } else {
    languageHint.textContent = "";
  }
  if (!code || code === shownLanguage) return;
  savePrefs();
  shownLanguage = code;
  showLanguageFields(code);
  savePrefs();
}

$("#brContactsReset").addEventListener("click", () => {
  contactsInput.value = defaultContacts(shownLanguage) || DEFAULT_CONTACTS;
  contactsInput.dispatchEvent(new Event("input"));
});

// ---------------------------------------------------------------------------
// Fenêtre
// ---------------------------------------------------------------------------

let fontsPromise = null;
function fonts() {
  fontsPromise ||= Promise.all(BROCHURE_ASSETS.map(async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Fichier introuvable : ${path}`);
    return new Uint8Array(await response.arrayBuffer());
  })).then(loadBrochureFonts).catch((error) => { fontsPromise = null; throw error; });
  return fontsPromise;
}

let prepared = null;

function updateCounts() {
  const count = (text) => text.split("\n").filter((line) => line.trim()).length;
  $("#brSermonCount").textContent = sermonInput.value.trim() ? `${count(sermonInput.value)} lignes` : "";
  const titles = chaptersInput.value.split("\n").filter((line) => /^\s*(?:(?:KACOU|Kc\.?)\s*)?\d{1,4}\b/i.test(line)).length;
  $("#brChaptersCount").textContent = titles ? `${titles} titre${titles > 1 ? "s" : ""}` : "";
}

function clearResult() {
  prepared = null;
  resultBox.hidden = true;
  resultBox.replaceChildren();
  statusBox.hidden = true;
  statusBox.replaceChildren();
  generate.textContent = "Préparer la brochure";
}

[sermonInput, contactsInput, chaptersInput, sizeInput, languageInput].forEach((input) => {
  const select = input === sizeInput || input === languageInput;
  input.addEventListener(select ? "change" : "input", () => {
    clearResult();
    if (input === sermonInput || input === languageInput) syncLanguage();
    updateCounts();
    if (input !== sermonInput) savePrefs();
  });
});

/** Ouvre la fenêtre ; `sermonText` pré-remplit le texte (panneau Word). */
export function openBrochure({ sermonText } = {}) {
  if (typeof sermonText === "string" && sermonText.trim()) {
    sermonInput.value = sermonText;
    clearResult();
  }
  syncLanguage();
  updateCounts();
  if (!dialog.open) dialog.showModal();
  (sermonInput.value.trim() ? generate : sermonInput).focus();
  fonts().catch(() => {}); // préchargement des polices
}

$("#btnBrochure").addEventListener("click", () => openBrochure());
$("#brClose").addEventListener("click", () => dialog.close());

function message(kind, title, lines) {
  const box = document.createElement("div");
  box.className = `br-message br-${kind}`;
  const strong = document.createElement("strong");
  strong.textContent = title;
  box.append(strong);
  if (lines.length) {
    const list = document.createElement("ul");
    for (const line of lines.slice(0, 8)) {
      const item = document.createElement("li");
      item.textContent = line;
      list.append(item);
    }
    if (lines.length > 8) {
      const more = document.createElement("li");
      more.textContent = `… et ${lines.length - 8} autre(s).`;
      list.append(more);
    }
    box.append(list);
  }
  return box;
}

const fmt = (value) => String(value).replace(".", ",");

function showResult(result) {
  const s = result.summary;
  const card = document.createElement("div");
  card.className = "br-card";
  const figures = document.createElement("div");
  figures.className = "br-figures";
  for (const [value, label] of [[s.sheets, s.sheets > 1 ? "feuilles A4" : "feuille A4"], [s.pages, "pages A5"], [`${fmt(s.bodySize)} pt`, "texte"], [s.listSize ? `${fmt(s.listSize)} pt` : "—", "liste"]]) {
    const cell = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = value;
    const span = document.createElement("span");
    span.textContent = label;
    cell.append(b, span);
    figures.append(cell);
  }
  const detail = document.createElement("p");
  detail.className = "br-detail";
  detail.textContent = `${result.title} — ${LANGUAGES[result.language] ? `${languageLabel(result.language)}, ` : ""}${s.sermonPages} pages de texte, ${s.listPages} de liste` +
    `${s.blankPages ? `, ${s.blankPages} blanche${s.blankPages > 1 ? "s" : ""}` : ""} · interligne ${fmt(s.bodyLeading)} pt.`;

  const actions = document.createElement("div");
  actions.className = "br-actions";
  const button = (label, hint, action, primary = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.brAction = action;
    if (primary) b.className = "primary";
    const strong = document.createElement("strong");
    strong.textContent = label;
    const small = document.createElement("small");
    small.textContent = hint;
    b.append(strong, small);
    return b;
  };
  actions.append(
    button("Livret à imprimer", "PDF A4 paysage, pages déjà imposées", "booklet", true),
    button("Pages A5", "PDF page à page, pour relire ou partager", "pages"),
    button("Word", "DOCX A5 réglé en « pliage livre »", "docx"),
    button("Relire dans PDF Studio", "Ouvre les pages A5 dans l’éditeur", "open"),
  );
  const tip = document.createElement("p");
  tip.className = "br-tip";
  tip.textContent = "Impression du livret : recto verso, retourner sur le bord court, taille réelle (100 %). Pliez les feuilles ensemble au milieu.";
  card.append(figures, detail, actions, tip);
  resultBox.replaceChildren(card);
  resultBox.hidden = false;
}

function download(bytes, filename, type) {
  const href = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

resultBox.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-br-action]");
  if (!button || !prepared) return;
  const { files, baseName } = prepared;
  const action = button.dataset.brAction;
  if (action === "booklet") download(files.bookletPdf, `${baseName} - livret à imprimer.pdf`, "application/pdf");
  if (action === "pages") download(files.pagesPdf, `${baseName}.pdf`, "application/pdf");
  if (action === "docx") download(files.docx, `${baseName}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  if (action === "open") {
    dialog.close();
    window.dispatchEvent(new CustomEvent("pdfstudio:open-bytes", { detail: { bytes: files.pagesPdf, name: `${baseName}.pdf` } }));
  }
});

generate.addEventListener("click", async () => {
  if (generate.disabled) return;
  statusBox.hidden = true;
  resultBox.hidden = true;
  generate.disabled = true;
  generate.textContent = "Mise en page…";
  try {
    const result = await buildBrochure({
      sermonText: sermonInput.value,
      contactsText: contactsInput.value,
      chaptersText: chaptersInput.value,
      textSize: sizeInput.value,
      language: languageInput.value,
    }, await fonts());
    const messages = [];
    if (result.errors.length) messages.push(message("error", "Corrigez le texte avant de continuer :", result.errors));
    if (result.warnings.length) messages.push(message("warn", "À vérifier :", result.warnings));
    statusBox.replaceChildren(...messages);
    statusBox.hidden = !messages.length;
    if (!result.files) {
      generate.textContent = "Préparer la brochure";
      statusBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    prepared = result;
    showResult(result);
    generate.textContent = "Préparer à nouveau";
    resultBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
  } catch (error) {
    console.error("Brochure", error);
    statusBox.replaceChildren(message("error", "La brochure n’a pas pu être préparée.", [error.message || String(error)]));
    statusBox.hidden = false;
    generate.textContent = "Préparer la brochure";
  } finally {
    generate.disabled = false;
  }
});

updateCounts();
window.pdfStudioBrochure = { open: openBrochure };

// ---------------------------------------------------------------------------
// Mini-Studio : lire la prédication au téléprompteur et l'enregistrer
// ---------------------------------------------------------------------------
// Le texte voyage compressé dans le fragment (#text=…) : il n'est jamais
// envoyé à un serveur. Mini-Studio est servi par PDF Studio sous /studio/.

const STUDIO_URL = new URL("studio/", location.href).href;

async function packForStudio(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function openStudio(text = "") {
  const win = window.open("", "ministudio"); // ouvert tout de suite : pas de blocage de fenêtre
  const go = (url) => { if (win) { win.location.href = url; win.focus(); } else location.href = url; };
  if (!text.trim()) { go(STUDIO_URL); return; }
  packForStudio(text).then((packed) => go(`${STUDIO_URL}#from=PDF%20Studio&text=${packed}`), () => go(STUDIO_URL));
}

const studioItem = document.createElement("button");
studioItem.type = "button";
studioItem.id = "btnStudio";
studioItem.setAttribute("role", "menuitem");
studioItem.innerHTML = "<strong>Enregistrer l’audio</strong><small>Lire une prédication au téléprompteur et l’enregistrer verset par verset</small>";
studioItem.addEventListener("click", () => openStudio(sermonInput.value));
createList.appendChild(studioItem);

const studioButton = document.createElement("button");
studioButton.type = "button";
studioButton.id = "brStudio";
studioButton.textContent = "🎙 Lire et enregistrer";
studioButton.title = "Ouvrir ce texte dans Mini-Studio (téléprompteur d’enregistrement audio)";
studioButton.style.cssText = "background:#fff;color:#18212d;border:1px solid #d5dce5;margin-left:auto";
studioButton.addEventListener("click", () => openStudio(sermonInput.value));
generate.before(studioButton);
