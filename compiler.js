const $ = (selector) => document.querySelector(selector);
const dialog = $("#bookDlg");
const localeInput = $("#bookLocale");
const selectionInput = $("#bookSelection");
const current = $("#bookCurrent");
const progress = $("#bookProgress");
const progressbar = $("#bookProgressbar");
const paperInput = $("#bookPaper");
const fontInput = $("#bookFont");
const fontSizeInput = $("#bookFontSize");
const styleInput = $("#bookStyle");
const resultActions = $("#bookResult");
const previewDialog = $("#bookPreview");
const previewFrame = $("#bookPreviewFrame");
const generate = $("#bookGenerate");
const updateNotice = $("#updateNotice");
const newBadge = $("#newBadge");
const updateSeenKey = "pdfstudio-update-sermon-book-v5";

const LOCAL_LABELS = { "fr-fr": "Français", "en-en": "English", "es-es": "Español", "pt-pt": "Português" };
const LOCALES = Object.keys(LOCAL_LABELS);
const LANG_WORDS = {
  "fr-fr": { cover: "Le livre du prophète Kacou Philippe", toc: "Sommaire", print: "Imprimer / enregistrer en PDF", docx: "Télécharger le DOCX · Word / LibreOffice", chapters: "prédications", source: "Source publiée", prepared: "Compilation préparée le", nav: "Sommaire cliquable · liens de retour inclus" },
  "en-en": { cover: "The Book of Prophet Kacou Philippe", toc: "Contents", print: "Print / save as PDF", docx: "Download DOCX · Word / LibreOffice", chapters: "sermons", source: "Published source", prepared: "Compiled on", nav: "Clickable contents · return links included" },
  "es-es": { cover: "El libro del profeta Kacou Philippe", toc: "Índice", print: "Imprimir / guardar como PDF", docx: "Descargar DOCX · Word / LibreOffice", chapters: "predicaciones", source: "Fuente publicada", prepared: "Compilado el", nav: "Índice interactivo · incluye enlaces de retorno" },
  "pt-pt": { cover: "O livro do profeta Kacou Philippe", toc: "Índice", print: "Imprimir / guardar como PDF", docx: "Transferir DOCX · Word / LibreOffice", chapters: "pregações", source: "Fonte publicada", prepared: "Preparado em", nav: "Índice clicável · inclui ligações de regresso" }
};
const LANG_UI = {
  "fr-fr": { title: "Réunir les prédications", intro: "Choisissez une langue, une sélection de chapitres et une présentation. Les chapitres sont relus en ligne au moment de la compilation.", labels: ["Langue", "Sélection Kc.", "Format", "Police", "Taille du texte", "Présentation"], footer: "Textes repris sans reformulation. PDF et DOCX prêts depuis une seule compilation.", action: "Préparer le recueil", loading: "Lecture de la liste actuelle sur le site…", wait: "L’estimation s’ajustera pendant la récupération.", remaining: "restantes", preparing: "Récupération", ready: "Recueil prêt : les fichiers PDF et DOCX sont disponibles ci-dessous.", fail: "Le recueil n’a pas été créé", missing: "n’apparaît pas dans la liste du site.", popup: "Autorisez l’ouverture du nouvel onglet pour préparer le recueil." },
  "en-en": { title: "Collect the sermons", intro: "Choose a language, chapter selection and layout. Chapters are read from the live site when you compile.", labels: ["Language", "Chapter selection", "Paper", "Font", "Text size", "Style"], footer: "Text is reproduced without rewriting. PDF and DOCX come from the same collection.", action: "Prepare collection", loading: "Reading the current list from the website…", wait: "The estimate updates as chapters are retrieved.", remaining: "remaining", preparing: "Retrieving", ready: "Collection ready: PDF and DOCX files are available below.", fail: "The collection could not be created", missing: "does not appear in the website list.", popup: "Allow the new tab to open to prepare the collection." },
  "es-es": { title: "Reunir las predicaciones", intro: "Elija un idioma, una selección de capítulos y un diseño. Los capítulos se leen del sitio web en el momento de crear la colección.", labels: ["Idioma", "Selección Kc.", "Formato", "Fuente", "Tamaño", "Estilo"], footer: "Textos reproducidos sin reformular. PDF y DOCX se preparan en una sola compilación.", action: "Preparar colección", loading: "Leyendo la lista actual del sitio…", wait: "La estimación se actualizará durante la recuperación.", remaining: "restantes", preparing: "Recuperando", ready: "Colección lista: los archivos PDF y DOCX están disponibles a continuación.", fail: "No se pudo crear la colección", missing: "no aparece en la lista del sitio.", popup: "Permita abrir la nueva pestaña para preparar la colección." },
  "pt-pt": { title: "Reunir as pregações", intro: "Escolha o idioma, os capítulos e a apresentação. Os capítulos são lidos do site no momento da compilação.", labels: ["Idioma", "Seleção Kc.", "Formato", "Tipo de letra", "Tamanho", "Estilo"], footer: "Textos reproduzidos sem reformulação. PDF e DOCX preparados na mesma compilação.", action: "Preparar coletânea", loading: "A ler a lista atual do site…", wait: "A estimativa é atualizada durante a recolha.", remaining: "restantes", preparing: "A recolher", ready: "Coletânea pronta: os ficheiros PDF e DOCX estão disponíveis abaixo.", fail: "Não foi possível criar a coletânea", missing: "não aparece na lista do site.", popup: "Permita a abertura do novo separador para preparar a coletânea." }
};
const allowedTags = new Set(["DIV", "SPAN", "P", "STRONG", "B", "EM", "I", "U", "BR", "SUP", "SUB", "H2", "H3", "H4", "UL", "OL", "LI", "BLOCKQUOTE"]);
let available = new Map();
let languageDiscoveryPromise = null;
let languageDiscoveryComplete = false;
let languageScanErrors = 0;
let loadingList = false;
let pendingListLoad = false;
let completedBooks = new Map();
let previewBook = null;
const imageCache = new Map();

const RATE_KEY = "pdfstudio-sermon-fetch-seconds-v1";
const DEFAULT_SECONDS_PER_CHAPTER = 0.7;

function estimatedSeconds(count) {
  let rate = DEFAULT_SECONDS_PER_CHAPTER;
  try { rate = Math.max(0.15, Math.min(8, Number(localStorage.getItem(RATE_KEY)) || rate)); } catch {}
  return Math.max(3, Math.ceil(count * rate * (localeInput.value === "all" ? LOCALES.length : 1) + 3));
}

function durationLabel(seconds, locale = localeInput.value) {
  const minutes = Math.ceil(seconds / 60);
  if (locale === "en-en") return seconds < 60 ? `about ${seconds} sec` : `about ${minutes} min`;
  if (locale === "es-es") return seconds < 60 ? `unos ${seconds} s` : `unos ${minutes} min`;
  if (locale === "pt-pt") return seconds < 60 ? `cerca de ${seconds} s` : `cerca de ${minutes} min`;
  return seconds < 60 ? `environ ${seconds} s` : `environ ${minutes} min`;
}

function updateEstimate() {
  const words = LANG_UI[localeInput.value] || LANG_UI["fr-fr"];
  let count = 0;
  try { count = parseSelection(selectionInput.value).length; } catch (error) { progress.textContent = error.message; return; }
  if (Number.isInteger(count) && count > 0) progress.textContent = localeInput.value === "fr-fr"
    ? `Temps estimé pour ${count} chapitre${count > 1 ? "s" : ""} : ${durationLabel(estimatedSeconds(count))}. ${words.wait}`
    : localeInput.value === "es-es"
      ? `Tiempo estimado para ${count} predicaciones: ${durationLabel(estimatedSeconds(count))}. ${words.wait}`
      : localeInput.value === "pt-pt"
        ? `Tempo estimado para ${count} pregações: ${durationLabel(estimatedSeconds(count))}. ${words.wait}`
        : `Estimated time for ${count} sermons: ${durationLabel(estimatedSeconds(count))}. ${words.wait}`;
}
function parseSelection(value) {
  const selected = new Set();
  const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) throw new Error("Indiquez au moins un numéro de prédication.");
  for (const part of parts) {
    const match = /^(?:Kc\.)?(\d+)(?:\s*-\s*(?:Kc\.)?(\d+))?$/i.exec(part);
    if (!match) throw new Error(`Sélection invalide : « ${part} ». Utilisez par exemple 1, 5, 8 ou 1-10, 15.`);
    const start = Number(match[1]), end = Number(match[2] || match[1]);
    if (start < 1 || end < start || end - start > 2000) throw new Error(`Intervalle invalide : « ${part} ».`);
    for (let number = start; number <= end; number++) selected.add(number);
  }
  return [...selected].sort((a, b) => a - b);
}
function selectionLabel(numbers) {
  const ranges = [];
  for (let i = 0; i < numbers.length;) {
    const start = numbers[i];
    let end = start;
    while (numbers[i + 1] === end + 1) end = numbers[++i];
    ranges.push(end === start ? `Kc.${start}` : `Kc.${start}–Kc.${end}`);
    i++;
  }
  if (ranges.length === 1) return ranges[0];
  return ranges.join(", ");
}
function applyBookLanguage() {
  const uiLocale = LANG_UI[localeInput.value] ? localeInput.value : "fr-fr";
  const words = LANG_UI[uiLocale] || LANG_UI["fr-fr"];
  const options = {
    "fr-fr": [["A4 · standard", "A5 · livre", "A6 · poche"], ["Georgia · classique", "Palatino · littéraire", "Garamond · élégant", "Arial · sans serif"], ["Noir et blanc · simple", "Premium · éditorial", "Ultra · haut de gamme"]],
    "en-en": [["A4 · standard", "A5 · book", "A6 · pocket"], ["Georgia · classic", "Palatino · literary", "Garamond · elegant", "Arial · sans serif"], ["Black and white · simple", "Premium · editorial", "Ultra · luxury"]],
    "es-es": [["A4 · estándar", "A5 · libro", "A6 · bolsillo"], ["Georgia · clásica", "Palatino · literaria", "Garamond · elegante", "Arial · sans serif"], ["Blanco y negro · simple", "Premium · editorial", "Ultra · alta gama"]],
    "pt-pt": [["A4 · padrão", "A5 · livro", "A6 · bolso"], ["Georgia · clássica", "Palatino · literária", "Garamond · elegante", "Arial · sem serifa"], ["Preto e branco · simples", "Premium · editorial", "Ultra · luxo"]]
  }[uiLocale];
  const allLabel = {
    "fr-fr": `Toutes les langues avec texte · ${LOCALES.length}`,
    "en-en": `All languages with texts · ${LOCALES.length}`,
    "es-es": `Todos los idiomas con textos · ${LOCALES.length}`,
    "pt-pt": `Todos os idiomas com textos · ${LOCALES.length}`,
  }[uiLocale];
  const bridgeCopy = {
    "fr-fr": ["Pour continuer dans DEC DOCX, téléchargez un DOCX, ouvrez l’application, puis importez ce fichier.", "Ouvrir DEC DOCX ↗"],
    "en-en": ["To continue in DEC DOCX, download a DOCX, open the app, then import that file.", "Open DEC DOCX ↗"],
    "es-es": ["Para continuar en DEC DOCX, descargue un DOCX, abra la aplicación e importe ese archivo.", "Abrir DEC DOCX ↗"],
    "pt-pt": ["Para continuar no DEC DOCX, transfira um DOCX, abra a aplicação e importe esse ficheiro.", "Abrir DEC DOCX ↗"]
  }[uiLocale];
  const allOption = localeInput.querySelector('option[value="all"]');
  if (allOption) allOption.textContent = allLabel;
  $(".book-bridge span").textContent = bridgeCopy[0];
  $("#bookBridgeLink").textContent = bridgeCopy[1];
  $("#bookTitle").textContent = words.title;
  $(".book-intro").textContent = words.intro;
  $(".book-footer span").textContent = words.footer;
  generate.textContent = words.action;
  $("#bookSelectionHelp").textContent = localeInput.value === "en-en" ? "Separate chapter numbers with commas; use a hyphen for a range (for example, 1-10, 15, 20)." : localeInput.value === "es-es" ? "Separe los números con comas; use un guion para indicar un intervalo (por ejemplo: 1-10, 15, 20)." : localeInput.value === "pt-pt" ? "Separe os números por vírgulas; use um hífen para indicar um intervalo (por exemplo: 1-10, 15, 20)." : "Séparez les chapitres par des virgules; utilisez un tiret pour un intervalle (ex. 1-10, 15, 20).";
  if ($("#bookPrint")) $("#bookPrint").textContent = localeInput.value === "en-en" ? "Open print view" : localeInput.value === "es-es" ? "Abrir vista de impresión" : localeInput.value === "pt-pt" ? "Abrir versão para impressão" : "Ouvrir la version PDF";
  if ($("#bookDownloadWord")) $("#bookDownloadWord").textContent = (LANG_WORDS[localeInput.value] || LANG_WORDS["fr-fr"]).docx;
  $("#bookPreviewClose").textContent = localeInput.value === "en-en" ? "Back to options" : localeInput.value === "es-es" ? "Volver a las opciones" : localeInput.value === "pt-pt" ? "Voltar às opções" : "Retour aux options";
  [...document.querySelectorAll("#bookDlg .book-fields label")].forEach((field, index) => {
    if (field.firstChild?.nodeType === Node.TEXT_NODE) field.firstChild.nodeValue = words.labels[index];
  });
  [paperInput, fontInput, styleInput].forEach((select, index) => [...select.options].forEach((option, optionIndex) => { option.textContent = options[index][optionIndex]; }));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function pathFor(locale, chapter = "") {
  return `/_source/${locale}/sermons${chapter ? `/${chapter}` : ""}`;
}

function chapterIndex(html) {
  const documentPage = new DOMParser().parseFromString(html, "text/html");
  const chapters = new Map();
  for (const heading of documentPage.querySelectorAll("h3")) {
    const match = /^Kacou\s+(\d+)\s*\(\s*Kc\./i.exec(heading.textContent.trim());
    if (match) chapters.set(Number(match[1]), heading.textContent.trim().replace(/\s+/g, " "));
  }
  return chapters;
}

function findLanguageCatalog(documentPage) {
  const catalog = new Map(Object.entries(LOCAL_LABELS));
  for (const button of documentPage.querySelectorAll("button")) {
    const code = button.querySelector("img[alt]")?.alt?.trim().toLowerCase();
    const label = button.textContent.trim().replace(/\s+/g, " ");
    if (!code || !label || !/^[a-z]{2,3}-[a-z0-9]{2,8}(?:-[a-z0-9]{2,8})?$/i.test(code)) continue;
    if (!catalog.has(code)) catalog.set(code, label);
  }
  return catalog;
}

function updateLanguagePicker() {
  const selected = localeInput.value;
  const uiLocale = LANG_UI[selected] ? selected : "fr-fr";
  const allLabels = {
    "fr-fr": `Toutes les langues avec texte · ${LOCALES.length}`,
    "en-en": `All languages with texts · ${LOCALES.length}`,
    "es-es": `Todos los idiomas con textos · ${LOCALES.length}`,
    "pt-pt": `Todos os idiomas com textos · ${LOCALES.length}`,
  };
  const allOption = localeInput.querySelector('option[value="all"]') || new Option();
  allOption.value = "all";
  allOption.textContent = allLabels[uiLocale];
  localeInput.replaceChildren(allOption);
  for (const locale of LOCALES) {
    const count = available.get(locale)?.size || 0;
    localeInput.add(new Option(`✓ ${LOCAL_LABELS[locale]} · ${count} prédications`, locale));
  }
  localeInput.value = selected === "all" || LOCALES.includes(selected) ? selected : "fr-fr";
  const names = LOCALES.map((locale) => `${LOCAL_LABELS[locale]} (${available.get(locale)?.size || 0})`);
  const availability = $("#bookLanguageAvailability");
  if (availability) {
    availability.textContent = LOCALES.length
      ? `Langues avec prédications vérifiées sur le site · ${LOCALES.length} : ${names.join(" · ")}`
      : "Aucune langue n’a encore été vérifiée sur le site.";
  }
}

async function discoverTextLanguages() {
  if (languageDiscoveryComplete) return;
  if (languageDiscoveryPromise) return languageDiscoveryPromise;
  languageDiscoveryPromise = (async () => {
    const indexHtml = await fetchPage(pathFor("fr-fr"));
    const indexDocument = new DOMParser().parseFromString(indexHtml, "text/html");
    const catalog = findLanguageCatalog(indexDocument);
    const candidates = [...catalog.entries()];
    const verified = new Map();
    const frenchIndex = chapterIndex(indexHtml);
    if (frenchIndex.size) verified.set("fr-fr", frenchIndex);

    let next = 0;
    let checked = 0;
    const worker = async () => {
      while (next < candidates.length) {
        const [locale] = candidates[next++];
        if (locale === "fr-fr") continue;
        try {
          const chapters = chapterIndex(await fetchPage(pathFor(locale)));
          if (chapters.size) verified.set(locale, chapters);
        } catch {
          languageScanErrors++;
        }
        checked++;
        current.textContent = `Vérification des textes en ligne : ${checked}/${candidates.length} langues examinées…`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, candidates.length) }, worker));
    available = verified;
    for (const [locale, label] of catalog) LOCAL_LABELS[locale] = label;
    LOCALES.splice(0, LOCALES.length, ...[...verified.keys()].sort((a, b) =>
      (Object.keys(LOCAL_LABELS).indexOf(a) - Object.keys(LOCAL_LABELS).indexOf(b)) || LOCAL_LABELS[a].localeCompare(LOCAL_LABELS[b])
    ));
    languageDiscoveryComplete = true;
    updateLanguagePicker();
  })().catch((error) => {
    languageDiscoveryPromise = null;
    throw error;
  });
  return languageDiscoveryPromise;
}

function fetchPage(path) {
  return fetch(path, { credentials: "same-origin", cache: "no-store", redirect: "follow" }).then((response) => {
    if (!response.ok) throw new Error(`Le site a répondu ${response.status} pour ${path}.`);
    return response.text();
  });
}

async function loadChapterList() {
  if (loadingList) { pendingListLoad = true; return; }
  loadingList = true;
  const requestedLocale = localeInput.value;
  current.textContent = (LANG_UI[localeInput.value] || LANG_UI["fr-fr"]).loading;
  generate.disabled = true;
  try {
    await discoverTextLanguages();
    const locales = requestedLocale === "all" ? LOCALES : [requestedLocale];
    if (!locales.length) throw new Error("Aucune langue avec texte n’a été reconnue sur le site.");
    for (const locale of locales) if (!available.has(locale)) throw new Error(`${LOCAL_LABELS[locale] || locale} n’a pas de texte disponible sur le site.`);
    const commonNumbers = locales.map((locale) => new Set(available.get(locale).keys()))
      .reduce((common, numbers) => new Set([...common].filter((number) => numbers.has(number))));
    const numbers = [...commonNumbers].sort((a, b) => a - b);
    if (!numbers.length) throw new Error("Aucune prédication commune n’a été trouvée entre les langues sélectionnées.");
    if (requestedLocale !== localeInput.value) return;
    selectionInput.value = numbers.length === numbers.at(-1) - numbers[0] + 1
      ? `${numbers[0]}-${numbers.at(-1)}` : numbers.join(", ");
    current.textContent = requestedLocale === "all"
      ? `Langues avec texte · ${LOCALES.length} : ${LOCALES.map((locale) => `${LOCAL_LABELS[locale]} (${available.get(locale).size})`).join(" · ")}. Sélection commune : Kc.${numbers[0]} à Kc.${numbers.at(-1)}.`
      : `${LOCAL_LABELS[locales[0]]} · ${numbers.length} chapitres trouvés, de Kc.${numbers[0]} à Kc.${numbers.at(-1)}. Liste relue à l’instant.`;
    generate.disabled = false;
    progressbar.hidden = true;
    updateEstimate();
  } catch (error) {
    current.textContent = `Impossible de vérifier les langues du site : ${error.message}`;
    generate.disabled = true;
  } finally {
    const reloadForLatestSelection = pendingListLoad || requestedLocale !== localeInput.value;
    pendingListLoad = false;
    loadingList = false;
    if (reloadForLatestSelection) await loadChapterList();
  }
}

function cleanSourceHtml(container, locale, chapter) {
  const serialize = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.nodeValue || "");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const element = /** @type {Element} */ (node);
    const tag = element.tagName;
    if (["SCRIPT", "STYLE", "SVG", "AUDIO", "VIDEO", "IFRAME", "INPUT", "FORM"].includes(tag)) return "";
    if (tag === "IMG") {
      const original = element.getAttribute("src");
      if (!original) return "";
      let url;
      try {
        const parsed = new URL(original, `https://www.philippekacou.org/${locale}/sermons/${chapter}`);
        if (parsed.hostname === "api.philippekacou.org") url = `/_sermon-image${parsed.pathname}${parsed.search}`;
        else if (parsed.hostname === "www.philippekacou.org") url = `/_source${parsed.pathname}${parsed.search}`;
        else return "";
      } catch { return ""; }
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(element.getAttribute("alt") || "")}">`;
    }
    const contents = [...element.childNodes].map(serialize).join("");
    if (tag === "BUTTON") return `<span class="reference">${contents}</span>`;
    if (!allowedTags.has(tag)) return contents;
    if (tag === "BR") return "<br>";
    return `<${tag.toLowerCase()}>${contents}</${tag.toLowerCase()}>`;
  };
  return [...container.childNodes].map(serialize).join("");
}

async function readSermon(locale, number) {
  const html = await fetchPage(pathFor(locale, number));
  const documentPage = new DOMParser().parseFromString(html, "text/html");
  const title = documentPage.querySelector("#invoice > h1")?.textContent?.trim().replace(/\s+/g, " ");
  const content = documentPage.querySelector("#invoice .invoice");
  if (!title || !new RegExp(`Kacou\\s+${number}\\s*\\(\\s*Kc\\.`, "i").test(title) || !content || !content.textContent.trim()) {
    throw new Error(`Kc.${number} n’est pas disponible comme texte sur le site.`);
  }
  const body = cleanSourceHtml(content, locale, number);
  if (!body.trim()) throw new Error(`Le texte de Kc.${number} est vide.`);
  return { number, title, body, url: `https://www.philippekacou.org/${locale}/sermons/${number}` };
}

async function loadImageForWord(src) {
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = (async () => {
    const response = await fetch(src, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error(`Une image d’une prédication n’a pas pu être récupérée (HTTP ${response.status}).`);
    const original = await response.blob();
    const bitmap = await createImageBitmap(original);
    const scale = Math.min(1, 1800 / bitmap.width, 2400 / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const mime = original.type === "image/png" ? "image/png" : "image/jpeg";
    const encoded = await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Conversion d’image impossible.")), mime, 0.9));
    return { src, bytes: new Uint8Array(await encoded.arrayBuffer()), width: canvas.width, height: canvas.height, mime, ext: mime === "image/png" ? "png" : "jpg" };
  })();
  imageCache.set(src, promise);
  return promise;
}

function printDocument(sermons, locale, options) {
  const words = LANG_WORDS[locale] || LANG_WORDS["fr-fr"];
  const first = sermons[0].number;
  const last = sermons.at(-1).number;
  const range = selectionLabel(sermons.map((sermon) => sermon.number));
  const dimensions = { A4: [210, 297], A5: [148, 210], A6: [105, 148] }[options.paper];
  const theme = {
    simple: { accent: "#222222", dark: "#111111", soft: "#4a4a4a", border: "#c8c8c8", cover: "#ffffff" },
    premium: { accent: "#b8714d", dark: "#182c40", soft: "#46586d", border: "#e5e9ee", cover: "#ffffff" },
    ultra: { accent: "#b99554", dark: "#172538", soft: "#d6c7a5", border: "#d9d1c2", cover: "#172538" }
  }[options.style];
  const coverText = options.style === "ultra" ? "#f5f0e5" : theme.dark;
  const contents = sermons.map((sermon, index) => {
    const imageDocument = new DOMParser().parseFromString(`<div>${sermon.body}</div>`, "text/html");
    imageDocument.querySelectorAll("img[src]").forEach((image) => { image.src = new URL(image.getAttribute("src"), location.origin).href; });
    const contentHtml = imageDocument.body.firstElementChild.innerHTML;
    return `
    <section class="sermon" id="kc-${sermon.number}">
      <h1>${escapeHtml(sermon.title)}</h1>
      <div class="book-content">${contentHtml}</div>
      <p class="source-link">${words.source} : <a href="${sermon.url}">${escapeHtml(sermon.url)}</a> · <a href="#contents">${words.toc}</a></p>
    </section>`;
  }).join("");
  const toc = sermons.map((sermon) => `<li><a href="#kc-${sermon.number}"><span>${escapeHtml(sermon.title)}</span><b>Kc.${sermon.number}</b></a></li>`).join("");
  return `<!doctype html><html lang="${locale.slice(0, 2)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${words.cover} · ${range}</title>
  <style>
    @page{size:A4;margin:19mm 19mm 21mm;@top-left{content:"${words.cover.toUpperCase()}";font:700 8pt Arial,sans-serif;letter-spacing:.13em;color:#647184}@top-right{content:"${range}";font:8pt Arial,sans-serif;color:#647184}@bottom-left{content:"${LOCAL_LABELS[locale]} · philippekacou.org";font:8pt Arial,sans-serif;color:#778396}@bottom-right{content:counter(page);font:8pt Arial,sans-serif;color:#33445a}}
    *{box-sizing:border-box}body{margin:0;color:#172433;font:11pt/1.58 Georgia,"Times New Roman",serif}a{color:inherit}.cover{height:245mm;display:flex;flex-direction:column;justify-content:center;border-top:6px solid #b8714d;padding:15mm 10mm}.cover-mark{font:700 10pt Arial,sans-serif;letter-spacing:.22em;color:#b8714d}.cover h1{font:700 36pt/1.12 Georgia,serif;max-width:145mm;margin:18mm 0 7mm;color:#182c40}.cover-range{font:16pt Arial,sans-serif;color:#46586d}.cover-rule{width:24mm;height:2px;background:#b8714d;margin:13mm 0}.cover-meta{font:10pt/1.7 Arial,sans-serif;color:#718095}.toc{break-before:page}.toc h1{font:700 24pt Georgia,serif;color:#182c40;margin:0 0 8mm;border-bottom:2px solid #b8714d;padding-bottom:5mm}.toc ol{list-style:none;margin:0;padding:0;columns:2;column-gap:14mm}.toc li{break-inside:avoid;border-bottom:1px solid #e5e9ee;padding:2.4mm 0}.toc a{text-decoration:none;display:flex;gap:4mm;justify-content:space-between;font:9pt/1.35 Arial,sans-serif}.toc a span{flex:1}.toc b{white-space:nowrap;color:#a15e40}.sermon{break-before:page}.sermon h1{font:700 21pt/1.2 Georgia,serif;color:#182c40;border-bottom:2px solid #b8714d;padding-bottom:5mm;margin:0 0 9mm}.book-content{font:11pt/1.62 Georgia,"Times New Roman",serif;text-align:justify;overflow-wrap:anywhere}.book-content div{margin:0 0 3.6mm}.book-content h2,.book-content h3,.book-content h4{font:700 13pt/1.3 Arial,sans-serif;text-align:left;color:#293f56;margin:8mm 0 3mm;break-after:avoid}.book-content blockquote{margin:4mm 8mm;border-left:2px solid #b8714d;padding-left:5mm;color:#38495c}.book-content .reference{font:9pt Arial,sans-serif;color:#9b5b3f;white-space:nowrap}.book-content ul,.book-content ol{padding-left:7mm}.source-link{margin-top:12mm;padding-top:3mm;border-top:1px solid #e5e9ee;font:8pt Arial,sans-serif;color:#778396;overflow-wrap:anywhere}.source-link a{text-decoration:none}
    @media screen{body{max-width:210mm;margin:24px auto;padding:15mm;background:#fff;box-shadow:0 8px 45px #14223620}.cover{height:245mm}.toolbar{position:sticky;top:10px;z-index:3;display:flex;justify-content:flex-end;gap:10px;margin-bottom:10px}.toolbar button{background:#b8714d;color:#fff;border:0;border-radius:7px;padding:12px 18px;font-weight:700;cursor:pointer}.toolbar button.secondary{background:#263a4e}.sermon{margin-top:18mm}.toc{margin-top:18mm}.cover,.toc,.sermon{page-break-after:auto}}
    @media print{.toolbar{display:none}.cover{height:245mm}.toc{break-before:page}.sermon{break-before:page}.source-link{break-inside:avoid}}
  </style><style>
    @page{size:${options.paper};margin:19mm 19mm 21mm}
    body{max-width:${dimensions[0]}mm;font-family:"${options.font}","Times New Roman",serif;font-size:${options.fontSize}pt}
    .cover{height:${dimensions[1] - 52}mm;background:${theme.cover};border-color:${theme.accent};color:${coverText}}
    .cover h1{color:${coverText};font-family:"${options.font}",serif}
    .cover-mark{color:${theme.accent}}.cover-rule{background-color:${theme.accent}}
    .cover-meta,.cover-range{color:${options.style === "ultra" ? "#e1d7c4" : theme.soft}}
    .toc h1,.sermon h1{color:${theme.dark};border-color:${theme.accent}}
    .toc b{color:${theme.accent}}.book-content .reference{display:inline-block;font:7.5pt Arial,sans-serif;color:${theme.accent};white-space:nowrap;margin-right:1.2mm;line-height:1.1;vertical-align:baseline}
    .toc li,.source-link{border-color:${theme.border}}
    .book-content{font-family:"${options.font}","Times New Roman",serif;font-size:${options.fontSize}pt}
    .book-content h2,.book-content h3,.book-content h4{color:${theme.dark}}
    .book-content img{display:block;max-width:100%;max-height:${dimensions[1] - 55}mm;height:auto;object-fit:contain;margin:6mm auto;break-inside:avoid}
    .book-content blockquote{border-color:${theme.accent}}
    .book-content img{display:block;max-width:100%;max-height:245mm;height:auto;object-fit:contain;margin:6mm auto;break-inside:avoid}
    @media screen{body{max-width:${dimensions[0]}mm}.cover{height:${dimensions[1] - 52}mm}}
    @media print{.cover{height:${dimensions[1] - 52}mm}}
  </style></head><body>
  <div class="toolbar"><button id="downloadWord" class="secondary">${words.docx}</button><button id="printBook">${words.print}</button></div>
  <section class="cover"><div class="cover-mark">PHILIPPE KACOU</div><h1>${words.cover}</h1><div class="cover-range">${range}</div><div class="cover-rule"></div><div class="cover-meta">${sermons.length} ${words.chapters} · ${LOCAL_LABELS[locale]}<br>${words.prepared} ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date())}<br>${words.nav}<br>philippekacou.org</div></section>
  <section class="toc" id="contents"><h1>${words.toc}</h1><ol>${toc}</ol></section>${contents}</body></html>`;
}

// Minimal OOXML package writer: keeps the export self-contained and works offline.
function xmlEscape(value) { return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]); }
function wordRun(text, tags = []) {
  if (!text) return "";
  const props = `${tags.includes("B") || tags.includes("STRONG") ? "<w:b/>" : ""}${tags.includes("I") || tags.includes("EM") ? "<w:i/>" : ""}${tags.includes("U") ? '<w:u w:val="single"/>' : ""}${tags.includes("SUP") ? '<w:vertAlign w:val="superscript"/>' : ""}${tags.includes("SUB") ? '<w:vertAlign w:val="subscript"/>' : ""}`;
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
}
function wordInline(node, tags = [], imageIds = new Map()) {
  if (node.nodeType === Node.TEXT_NODE) return wordRun(node.nodeValue || "", tags);
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = /** @type {Element} */ (node);
  if (el.tagName === "BR") return "<w:r><w:br/></w:r>";
  if (["SCRIPT", "STYLE"].includes(el.tagName)) return "";
  if (el.tagName === "IMG") return imageIds.has(el.getAttribute("src")) ? wordImage(imageIds.get(el.getAttribute("src"))) : "";
  const next = [...tags, el.tagName];
  if (el.tagName === "BUTTON") return wordRun(el.textContent, [...tags, "U"]);
  return [...el.childNodes].map((child) => wordInline(child, next, imageIds)).join("");
}
function wordImage(image) {
  const cx = Math.round(Math.min(6.2 * 914400, image.width * 9525));
  const cy = Math.round(cx * image.height / image.width);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${image.id}" name="Prédication image ${image.id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${image.id}" name="image${image.id}.${image.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${image.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></pic:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}
function wordParagraph(inner, style = "Normal", extra = "") {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${inner}</w:p>`;
}
function wordContent(html, imageIds) {
  const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const output = [];
  const walk = (element) => {
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.nodeValue.trim()) output.push(wordParagraph(wordInline(child)));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = /** @type {Element} */ (child);
      if (el.tagName === "IMG") {
        output.push(wordParagraph(wordInline(el, [], imageIds)));
      } else if (["UL", "OL"].includes(el.tagName)) {
        for (const li of el.querySelectorAll(":scope > li")) output.push(wordParagraph(wordInline(li), "Normal", '<w:ind w:left="420" w:hanging="240"/>'));
      } else if (["P", "DIV", "BLOCKQUOTE", "LI", "H2", "H3", "H4"].includes(el.tagName)) {
        if (["DIV", "BLOCKQUOTE"].includes(el.tagName) && el.querySelector("p,div,h2,h3,h4,ul,ol")) walk(el);
        else {
          const style = el.tagName === "H2" || el.tagName === "H3" || el.tagName === "H4" ? "Heading2" : "Normal";
          const ind = el.tagName === "BLOCKQUOTE" ? '<w:ind w:left="480"/>' : "";
          output.push(wordParagraph(wordInline(el, [], imageIds), style, ind));
        }
      } else walk(el);
    }
  };
  walk(parsed.body.firstElementChild);
  return output.join("");
}
function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1)); }
  return (crc ^ -1) >>> 0;
}
function makeZip(files) {
  const encoder = new TextEncoder();
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name), data = content instanceof Uint8Array ? content : encoder.encode(content), crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x800, true); lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30); local.set(data, 30 + nameBytes.length); locals.push(local);
    const central = new Uint8Array(46 + nameBytes.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true); cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true);
    central.set(nameBytes, 46); centrals.push(central); offset += local.length;
  }
  const centralLength = centrals.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, centrals.length, true); ev.setUint16(10, centrals.length, true); ev.setUint32(12, centralLength, true); ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, end], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
function makeDocx(sermons, locale, options) {
  const today = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date());
  const paras = [];
  const files = {};
  const imageIds = new Map();
  let imageIndex = 0;
  for (const sermon of sermons) for (const image of sermon.images || []) {
    if (imageIds.has(image.src)) continue;
    const id = ++imageIndex;
    imageIds.set(image.src, { id, rId: `rIdImage${id}`, width: image.width, height: image.height, ext: image.ext });
    files[`word/media/image${id}.${image.ext}`] = image.bytes;
  }
  const pageBreak = () => paras.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  const words = LANG_WORDS[locale] || LANG_WORDS["fr-fr"];
  paras.push(wordParagraph(wordRun("PHILIPPE KACOU"), "Kicker"));
  paras.push(wordParagraph(wordRun(words.cover), "Title"));
  paras.push(wordParagraph(wordRun(selectionLabel(sermons.map((sermon) => sermon.number))), "Subtitle"));
  paras.push(wordParagraph(wordRun(`${sermons.length} ${words.chapters} · ${LOCAL_LABELS[locale]} · ${today}`), "Normal"));
  pageBreak();
  paras.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="9999" w:name="contents"/>${wordRun(words.toc)}<w:bookmarkEnd w:id="9999"/></w:p>`);
  sermons.forEach((sermon, index) => {
    const id = `chapter${sermon.number}`;
    const label = xmlEscape(sermon.title);
    paras.push(`<w:p><w:hyperlink w:anchor="${id}" w:history="1"><w:r><w:rPr><w:color w:val="263A4E"/><w:u w:val="single"/></w:rPr><w:t>${xmlEscape(`Kc.${sermon.number} · ${sermon.title}`)}</w:t></w:r></w:hyperlink><w:r><w:tab/><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGEREF ${id} \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${index + 3}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`);
  });
  sermons.forEach((sermon) => {
    pageBreak();
    paras.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:keepNext/></w:pPr><w:bookmarkStart w:id="${sermon.number}" w:name="chapter${sermon.number}"/>${wordRun(sermon.title)}<w:bookmarkEnd w:id="${sermon.number}"/></w:p>`);
    paras.push(wordContent(sermon.body, imageIds));
    paras.push(`<w:p><w:hyperlink w:anchor="contents"><w:r><w:rPr><w:color w:val="B8714D"/><w:u w:val="single"/></w:rPr><w:t>${xmlEscape(locale === "en-en" ? "↑ Back to contents" : locale === "es-es" ? "↑ Volver al índice" : locale === "pt-pt" ? "↑ Voltar ao índice" : "↑ Retour au sommaire")}</w:t></w:r></w:hyperlink></w:p>`);
    paras.push(wordParagraph(wordRun(`${words.source} : ${sermon.url}`), "Source"));
  });
  const pageDimensions = { A4: [11906, 16838], A5: [8391, 11906], A6: [5953, 8391] }[options.paper];
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${paras.join("")}<w:sectPr><w:pgSz w:w="${pageDimensions[0]}" w:h="${pageDimensions[1]}"/><w:pgMar w:top="1134" w:right="1077" w:bottom="1191" w:left="1077" w:header="500" w:footer="500" w:gutter="0"/><w:cols w:space="720"/></w:sectPr></w:body></w:document>`;
  let styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="22"/><w:color w:val="172433"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="150" w:line="360" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="52"/><w:color w:val="182C40"/></w:rPr><w:pPr><w:spacing w:before="1800" w:after="420"/><w:jc w:val="left"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="30"/><w:color w:val="A15E40"/></w:rPr><w:pPr><w:spacing w:after="650"/><w:jc w:val="left"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Kicker"><w:name w:val="Kicker"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="20"/><w:color w:val="B8714D"/></w:rPr><w:pPr><w:spacing w:before="1800"/><w:jc w:val="left"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="280"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="34"/><w:color w:val="182C40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:jc w:val="left"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="293F56"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Source"><w:name w:val="Source"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="778396"/></w:rPr><w:pPr><w:spacing w:before="280"/></w:pPr></w:style></w:styles>`;
  const themeColors = {
    simple: { dark: "111111", accent: "222222", secondary: "4A4A4A" },
    premium: { dark: "182C40", accent: "B8714D", secondary: "293F56" },
    ultra: { dark: "172538", accent: "B99554", secondary: "D6C7A5" }
  }[options.style];
  styles = styles.replaceAll("Georgia", options.font)
    .replace('w:sz w:val="22"', `w:sz w:val="${Number(options.fontSize) * 2}"`)
    .replaceAll("182C40", themeColors.dark).replaceAll("A15E40", themeColors.accent)
    .replaceAll("B8714D", themeColors.accent).replaceAll("293F56", themeColors.secondary);
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const imageRels = [...imageIds.values()].map((image) => `<Relationship Id="${image.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${image.id}.${image.ext}"/>`).join("");
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${imageRels}</Relationships>`;
  const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/></w:settings>`;
  const fileName = `Le-livre-Kacou-Philippe-${locale}-Kc-${sermons[0].number}-a-${sermons.at(-1).number}.docx`;
  return { blob: makeZip({ "[Content_Types].xml": contentTypes, "_rels/.rels": rels, "word/document.xml": document, "word/styles.xml": styles, "word/settings.xml": settings, "word/_rels/document.xml.rels": docRels, ...files }), fileName };
}
function selectedOptions() {
  return { paper: paperInput.value, font: fontInput.value, fontSize: Number(fontSizeInput.value), style: styleInput.value };
}
function downloadWord(sermons, locale, options) {
  const { blob, fileName } = makeDocx(sermons, locale, options);
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = href; link.download = fileName; link.click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

async function compile() {
  const locales = localeInput.value === "all" ? LOCALES : [localeInput.value];
  const options = selectedOptions();
  if (locales.some((locale) => !available.has(locale))) { await loadChapterList(); return; }
  let selectedNumbers;
  try { selectedNumbers = parseSelection(selectionInput.value); }
  catch (error) { progress.textContent = error.message; return; }
  const missing = [];
  for (const locale of locales) for (const number of selectedNumbers) if (!available.get(locale).has(number)) missing.push(`${LOCAL_LABELS[locale]} Kc.${number}`);
  if (missing.length) {
    progress.textContent = `Compilation interrompue : ${missing.join(", ")} n’apparaît pas dans toutes les langues sélectionnées.`;
    return;
  }

  completedBooks = new Map();
  resultActions.hidden = true;
  resultActions.replaceChildren();
  generate.disabled = true;
  let secondsPerChapter = (() => { try { return Math.max(0.15, Number(localStorage.getItem(RATE_KEY)) || DEFAULT_SECONDS_PER_CHAPTER); } catch { return DEFAULT_SECONDS_PER_CHAPTER; } })();
  progressbar.hidden = false;
  progressbar.max = selectedNumbers.length * locales.length;
  progressbar.value = 0;
  try {
    const total = selectedNumbers.length * locales.length;
    let done = 0;
    for (const locale of locales) {
      const sermons = [];
      const uiText = LANG_UI[localeInput.value] || LANG_UI[locale] || LANG_UI["fr-fr"];
      for (const number of selectedNumbers) {
        progress.textContent = `${LOCAL_LABELS[locale]} · ${uiText.preparing} Kc.${number} · ${done}/${total} · ${durationLabel(Math.max(1, Math.ceil((total - done) * secondsPerChapter)))} ${uiText.remaining}`;
        progressbar.value = done;
        const chapterStarted = performance.now();
        const sermon = await readSermon(locale, number);
        const parsed = new DOMParser().parseFromString(`<div>${sermon.body}</div>`, "text/html");
        sermon.images = [];
        for (const image of parsed.querySelectorAll("img[src]")) {
          progress.textContent = `${LOCAL_LABELS[locale]} · ${uiText.preparing} Kc.${number} · ${locale === "fr-fr" ? "conservation des images…" : locale === "es-es" ? "conservando imágenes…" : locale === "pt-pt" ? "a preservar imagens…" : "preserving images…"}`;
          sermon.images.push(await loadImageForWord(image.getAttribute("src")));
        }
        sermons.push(sermon);
        const elapsed = (performance.now() - chapterStarted) / 1000;
        secondsPerChapter = secondsPerChapter * 0.7 + elapsed * 0.3;
        done++;
        progressbar.value = done;
        progress.textContent = `${LOCAL_LABELS[locale]} · ${uiText.preparing} Kc.${number} · ${done}/${total} · ${durationLabel(Math.ceil((total - done) * secondsPerChapter))} ${uiText.remaining}`;
      }
      completedBooks.set(locale, { sermons, locale, options });
    }
    try { localStorage.setItem(RATE_KEY, String(Math.max(0.15, Math.min(8, secondsPerChapter)))); } catch {}
    for (const locale of locales) {
      const book = completedBooks.get(locale);
      const row = document.createElement("div");
      row.className = "book-language-result";
      const label = document.createElement("strong"); label.textContent = LOCAL_LABELS[locale]; row.append(label);
      const pdfLabels = { "fr-fr": "Aperçu PDF", "en-en": "PDF / Print", "es-es": "Ver PDF", "pt-pt": "Ver PDF" };
      const pdf = document.createElement("button"); pdf.type = "button"; pdf.dataset.bookAction = "pdf"; pdf.dataset.locale = locale; pdf.textContent = pdfLabels[locale]; row.append(pdf);
      const docx = document.createElement("button"); docx.type = "button"; docx.dataset.bookAction = "docx"; docx.dataset.locale = locale; docx.className = "primary"; docx.textContent = "DOCX"; row.append(docx);
      resultActions.append(row);
    }
    resultActions.hidden = false;
    progressbar.hidden = true;
    progress.textContent = localeInput.value === "all"
      ? "Les éditions PDF et DOCX sont prêtes pour toutes les langues sélectionnées."
      : (LANG_UI[locales[0]] || LANG_UI["fr-fr"]).ready;
  } catch (error) {
    completedBooks = new Map();
    resultActions.hidden = true;
    progressbar.hidden = true;
    progress.textContent = `Le recueil n’a pas été créé : ${error.message} Aucun chapitre manquant n’a été ignoré.`;
  } finally {
    generate.disabled = false;
  }
}

function openPrintDocument(locale) {
  const book = completedBooks.get(locale);
  if (!book) return;
  previewBook = book;
  previewFrame.onload = () => {
    const preview = previewFrame.contentDocument;
    preview.getElementById("printBook")?.addEventListener("click", async () => {
    const images = [...preview.images];
    await Promise.all(images.map((image) => image.decode()));
    previewFrame.contentWindow.print();
    });
    preview.getElementById("downloadWord")?.addEventListener("click", () =>
      downloadWord(previewBook.sermons, previewBook.locale, previewBook.options));
  };
  previewFrame.srcdoc = printDocument(book.sermons, book.locale, book.options);
  dialog.close();
  previewDialog.showModal();
}

$("#btnSermonBook").addEventListener("click", async () => {
  updateNotice.hidden = true;
  newBadge.hidden = true;
  try { localStorage.setItem(updateSeenKey, "seen"); } catch {}
  progress.textContent = "";
  completedBooks = new Map();
  resultActions.hidden = true;
  dialog.showModal();
  applyBookLanguage();
  await loadChapterList();
});
try {
  if (localStorage.getItem(updateSeenKey) === "seen") updateNotice.hidden = true;
} catch {}
$("#updateOpen").addEventListener("click", () => $("#btnSermonBook").click());
$("#updateLater").addEventListener("click", () => {
  updateNotice.hidden = true;
  try { localStorage.setItem(updateSeenKey, "seen"); } catch {}
});
$("#bookClose").addEventListener("click", () => dialog.close());
function clearPreparedBook() {
  completedBooks = new Map();
  resultActions.hidden = true;
  resultActions.replaceChildren();
}
localeInput.addEventListener("change", () => { clearPreparedBook(); applyBookLanguage(); loadChapterList(); });
selectionInput.addEventListener("input", () => { clearPreparedBook(); updateEstimate(); });
[paperInput, fontInput, fontSizeInput, styleInput].forEach((select) => select.addEventListener("change", clearPreparedBook));
generate.addEventListener("click", compile);
resultActions.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-book-action]");
  if (!button) return;
  if (button.dataset.bookAction === "pdf") openPrintDocument(button.dataset.locale);
  if (button.dataset.bookAction === "docx") {
    const book = completedBooks.get(button.dataset.locale);
    if (book) downloadWord(book.sermons, book.locale, book.options);
  }
});
$("#bookPreviewClose").addEventListener("click", () => {
  previewDialog.close();
  dialog.showModal();
});
