// PDF Studio pour Word — panneau Office.
// Le panneau ne remplace pas PDF Studio : il ouvre l'éditeur complet dans une
// grande fenêtre Word et ajoute des raccourcis qui écrivent dans le document.
import { Engine } from "./engine.js";
import { recognize } from "./ocr.js?v=1.0.2";
import { extractPageParagraphs, paragraphsFromOcrText, parsePageRange } from "./word-extract.js";
import { sendFile, FileReceiver, toBase64 } from "./word-transfer.js";

const $ = (s) => document.querySelector(s);
const MAX_PDF_BYTES = 200 * 1024 * 1024;
const MAX_INSERT_PAGES = 300;
const EDITOR_URL = new URL("word-editor.html", location.href).href;
const SAVE_URL = new URL("word-save.html", location.href).href;
const GUIDE_URL = new URL("guide.pdf", location.href).href;
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const engine = new Engine(async (f) => new Uint8Array(await (await fetch("fonts/" + f)).arrayBuffer()));
const state = { inWord: false, pdfName: "", pdfCount: 0, busy: false, dialog: null, pendingPdf: null, pendingBrochure: null, ocrPicture: false };

// ---------- interface ----------
function setStatus(text, kind = "") {
  const el = $("#status");
  el.textContent = text || "";
  el.className = `status ${kind}`;
}
function setProgress(done, total, text) {
  const box = $("#progress");
  if (total == null) { box.hidden = true; return; }
  box.hidden = false;
  $("#progressBar").style.width = `${Math.round((done / Math.max(1, total)) * 100)}%`;
  $("#progressText").textContent = text;
}
function setBusy(on) {
  state.busy = on;
  document.querySelectorAll("button").forEach((b) => {
    if (b.id === "handoffClose") return;
    if (on) { b.dataset.wasDisabled = b.disabled ? "1" : ""; b.disabled = true; }
    else { b.disabled = b.dataset.wasDisabled === "1"; }
  });
  if (!on) refresh();
}
function refresh() {
  if (state.busy) return;
  $("#pdfInsert").disabled = !state.inWord || !state.pdfCount;
  $("#openDoc").disabled = !state.inWord;
  $("#openStudio").disabled = !state.inWord;
  $("#openGuide").disabled = !state.inWord;
  $("#ocrRead").disabled = !state.inWord;
  $("#brochureDoc").disabled = !state.inWord;
}
const messageOf = (e) => (e && (e.message || e.toString())) || "Erreur inconnue";
const pause = () => new Promise((r) => setTimeout(r, 0));

// ---------- Word ----------
function wordSupports(set, version) {
  try { return Office.context.requirements.isSetSupported(set, version); } catch { return false; }
}

/** Le document Word ouvert, converti en PDF par Word lui-même. */
function currentDocumentAsPdf() {
  return new Promise((resolve, reject) => {
    Office.context.document.getFileAsync(Office.FileType.Pdf, { sliceSize: 4 * 1024 * 1024 }, (result) => {
      if (result.status !== Office.AsyncResultStatus.Succeeded) { reject(new Error(result.error?.message || "Word n’a pas pu produire le PDF.")); return; }
      const file = result.value;
      const parts = [];
      let received = 0;
      const next = (index) => file.getSliceAsync(index, (slice) => {
        if (slice.status !== Office.AsyncResultStatus.Succeeded) { file.closeAsync(); reject(new Error(slice.error?.message || "Lecture du PDF interrompue.")); return; }
        parts[index] = new Uint8Array(slice.value.data);
        received += parts[index].length;
        if (index + 1 < file.sliceCount) next(index + 1);
        else {
          file.closeAsync();
          const bytes = new Uint8Array(received);
          let at = 0;
          for (const p of parts) { bytes.set(p, at); at += p.length; }
          resolve(bytes);
        }
      });
      next(0);
    });
  });
}

/** Insère des paragraphes après le paragraphe du curseur, par lots. */
async function insertParagraphs(paragraphs, onProgress) {
  await Word.run(async (context) => {
    let anchor = context.document.getSelection().paragraphs.getLast();
    let pending = 0;
    for (let i = 0; i < paragraphs.length; i++) {
      const para = anchor.insertParagraph(paragraphs[i].text, "After");
      para.font.bold = !!paragraphs[i].heading;
      anchor = para;
      if (++pending >= 150) { await context.sync(); pending = 0; onProgress?.(i + 1); }
    }
    anchor.select("End");
    await context.sync();
  });
}

async function insertImages(images, onProgress) {
  await Word.run(async (context) => {
    let anchor = context.document.getSelection().paragraphs.getLast();
    for (let i = 0; i < images.length; i++) {
      const para = anchor.insertParagraph("", "After");
      const pic = para.insertInlinePictureFromBase64(images[i].base64, "Start");
      pic.width = images[i].width;
      pic.height = images[i].height;
      anchor = para;
      await context.sync();
      onProgress?.(i + 1);
    }
    anchor.select("End");
    await context.sync();
  });
}

async function insertDocx(bytes, newDocument) {
  const base64 = toBase64(bytes);
  await Word.run(async (context) => {
    if (newDocument) context.application.createDocument(base64).open();
    else context.document.getSelection().insertFileFromBase64(base64, "Replace");
    await context.sync();
  });
}

// ---------- PDF ----------
function renderCanvas(pageIndex, scale) {
  const { width, height, pixels } = engine.render(pageIndex, scale);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  canvas.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas;
}

function openPdfBytes(bytes, name) {
  if (bytes.length > MAX_PDF_BYTES) throw new Error("PDF trop volumineux (limite : 200 Mio).");
  const count = engine.open(bytes);
  state.pdfName = name;
  state.pdfCount = count;
  return count;
}

async function loadPdfFile(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { setStatus("Choisis un fichier PDF.", "err"); return; }
  setStatus("Lecture du PDF…");
  try {
    const count = openPdfBytes(new Uint8Array(await file.arrayBuffer()), file.name);
    $("#pdfName").textContent = file.name;
    $("#pdfMeta").textContent = `${count} page${count > 1 ? "s" : ""} · cliquer pour changer`;
    $("#pdfDrop").classList.add("ready");
    setStatus("");
  } catch (e) {
    state.pdfCount = 0;
    $("#pdfDrop").classList.remove("ready");
    setStatus(e.code === "PASSWORD_REQUIRED" ? "Ce PDF est protégé : ouvre-le dans l’éditeur complet pour saisir son mot de passe." : messageOf(e), "err");
  }
  refresh();
}

/** Texte des pages choisies ; OCR automatique pour les pages scannées. */
async function pagesToParagraphs(pages, { skipMargins, lang }) {
  const out = [];
  for (let n = 0; n < pages.length; n++) {
    const i = pages[n];
    setProgress(n, pages.length, `Lecture de la page ${i + 1} (${n + 1}/${pages.length})…`);
    await pause();
    let paragraphs = extractPageParagraphs(engine.doc, i, { skipMargins });
    if (!paragraphs.length) {
      setProgress(n, pages.length, `Page ${i + 1} scannée : reconnaissance du texte…`);
      const { text } = await recognize(renderCanvas(i, 2), lang);
      paragraphs = paragraphsFromOcrText(text);
    }
    out.push(...paragraphs);
  }
  return out;
}

async function pagesToImages(pages) {
  const out = [];
  for (let n = 0; n < pages.length; n++) {
    setProgress(n, pages.length, `Image de la page ${pages[n] + 1}…`);
    await pause();
    const page = engine.doc.loadPage(pages[n]);
    const [x0, y0, x1, y1] = page.getBounds();
    page.destroy();
    const w = x1 - x0, h = y1 - y0;
    const canvas = renderCanvas(pages[n], 1.6);
    const width = 450; // points : largeur utile d'une page A4
    out.push({ base64: canvas.toDataURL("image/png").split(",")[1], width, height: Math.round(width * (h / w)) });
  }
  return out;
}

async function insertPdf({ pagesSpec = "", mode = "text", skipMargins = true, lang = "fra" } = {}) {
  const pages = parsePageRange(pagesSpec, state.pdfCount);
  if (pages.length > MAX_INSERT_PAGES) throw new Error(`Choisis au plus ${MAX_INSERT_PAGES} pages à la fois (ex. 1-${MAX_INSERT_PAGES}).`);
  if (mode === "layout") {
    // Conversion fidèle : tableaux, colonnes, équations, images, en-têtes et pieds de page.
    const { pdfToDocx } = await import("./pdf-to-word.js");
    const bytes = await pdfToDocx(engine.doc, {
      pages,
      title: state.pdfName.replace(/\.pdf$/i, ""),
      onProgress: (d, n) => setProgress(d, n, "Conversion de la mise en page…"),
    });
    // Un nouveau document garde le format des pages, les marges et les en-têtes du PDF.
    const fresh = wordSupports("WordApi", "1.3");
    setProgress(1, 1, "Ouverture dans Word…");
    await insertDocx(bytes, fresh);
    const pl = pages.length > 1 ? "s" : "";
    return fresh ? `${pages.length} page${pl} convertie${pl} avec la mise en page, dans un nouveau document.` : `${pages.length} page${pl} insérée${pl} avec la mise en page.`;
  }
  if (mode === "image") {
    const images = await pagesToImages(pages);
    setProgress(0, images.length, "Insertion dans Word…");
    await insertImages(images, (d) => setProgress(d, images.length, `Insertion dans Word… ${d}/${images.length}`));
    return `${images.length} page${images.length > 1 ? "s" : ""} insérée${images.length > 1 ? "s" : ""} en image.`;
  }
  const paragraphs = await pagesToParagraphs(pages, { skipMargins, lang });
  if (!paragraphs.length) throw new Error("Aucun texte trouvé sur ces pages.");
  setProgress(0, paragraphs.length, "Insertion dans Word…");
  await insertParagraphs(paragraphs, (d) => setProgress(d, paragraphs.length, `Insertion dans Word… ${d}/${paragraphs.length}`));
  return `${paragraphs.length} paragraphe${paragraphs.length > 1 ? "s" : ""} inséré${paragraphs.length > 1 ? "s" : ""} (${pages.length} page${pages.length > 1 ? "s" : ""}).`;
}

async function run(task) {
  if (state.busy) return;
  setBusy(true);
  setStatus("");
  try {
    const message = await task();
    if (message) setStatus(message, "ok");
  } catch (e) {
    console.error(e);
    setStatus(messageOf(e), "err");
  } finally {
    setProgress(0, null);
    setBusy(false);
  }
}

// ---------- OCR d'une image Word ----------
async function readSelectedPicture() {
  let base64 = null;
  await Word.run(async (context) => {
    const pictures = context.document.getSelection().inlinePictures;
    pictures.load("items");
    await context.sync();
    if (!pictures.items.length) return;
    const src = pictures.items[0].getBase64ImageSrc();
    await context.sync();
    base64 = src.value;
  });
  if (!base64) throw new Error("Sélectionne d’abord une image dans le document (clic sur l’image).");
  const img = new Image();
  img.src = /^data:/.test(base64) ? base64 : `data:image/png;base64,${base64}`;
  await img.decode();
  const scale = Math.min(3, Math.max(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  setProgress(1, 2, "Reconnaissance du texte…");
  const { text, confidence } = await recognize(canvas, $("#ocrLang").value);
  return { text, confidence };
}

async function writeOcrText(replace) {
  const paragraphs = paragraphsFromOcrText($("#ocrText").value);
  if (!paragraphs.length) throw new Error("Le texte est vide.");
  await Word.run(async (context) => {
    const pictures = context.document.getSelection().inlinePictures;
    pictures.load("items");
    await context.sync();
    if (!pictures.items.length) throw new Error("L’image n’est plus sélectionnée : clique de nouveau dessus.");
    const pic = pictures.items[0];
    let anchor = pic.paragraph;
    for (const p of paragraphs) anchor = anchor.insertParagraph(p.text, "After");
    if (replace) pic.delete();
    await context.sync();
  });
  return replace ? "L’image a été remplacée par son texte." : "Le texte a été inséré sous l’image.";
}

// ---------- éditeur complet (fenêtre Word) ----------
function openEditor(pdf) {
  return new Promise((resolve, reject) => {
    if (!wordSupports("DialogApi", "1.2")) { reject(new Error("Cette version de Word ne peut pas ouvrir la fenêtre PDF Studio. Mets Word à jour.")); return; }
    Office.context.ui.displayDialogAsync(EDITOR_URL, { height: 92, width: 92, promptBeforeOpen: false }, (result) => {
      if (result.status !== Office.AsyncResultStatus.Succeeded) {
        const code = result.error?.code;
        reject(new Error(code === 12007 ? "La fenêtre PDF Studio est déjà ouverte." : code === 12009 || code === 12011 ? "Word a bloqué la fenêtre : autorise les fenêtres de PDF Studio puis réessaie." : (result.error?.message || "Impossible d’ouvrir PDF Studio.")));
        return;
      }
      const dialog = result.value;
      state.dialog = dialog;
      state.pendingPdf = pdf;
      const receiver = new FileReceiver();
      dialog.addEventHandler(Office.EventType.DialogMessageReceived, (arg) => {
        if (arg.origin && arg.origin !== location.origin) return;
        let message;
        try { message = JSON.parse(arg.message); } catch { return; }
        if (message.type === "ready") {
          try { dialog.messageChild(JSON.stringify({ type: "hello" })); } catch { /* fenêtre fermée */ }
          if (state.pendingPdf) {
            const { bytes, name } = state.pendingPdf;
            state.pendingPdf = null;
            sendFile((m) => dialog.messageChild(JSON.stringify(m)), "pdf", bytes, { name });
          }
          if (state.pendingBrochure != null) {
            sendBrochureText(dialog, state.pendingBrochure);
            state.pendingBrochure = null;
          }
          return;
        }
        if (message.type === "choice") { runChoice(Number(message.index)); return; }
        if (message.type === "close-editor") { try { dialog.close(); } catch { /* déjà fermée */ } state.dialog = null; return; }
        let file;
        try { file = receiver.handle(message); } catch (e) { setStatus(messageOf(e), "err"); return; }
        if (file && !file.pending) showHandoff(file);
      });
      dialog.addEventHandler(Office.EventType.DialogEventReceived, () => { state.dialog = null; });
      resolve();
    });
  });
}

// ---------- brochure d'impression ----------
/** Texte du document (ou de la sélection), un paragraphe Word par ligne. */
async function documentText() {
  return Word.run(async (context) => {
    const selection = context.document.getSelection().paragraphs;
    const body = context.document.body.paragraphs;
    selection.load("items/text");
    body.load("items/text");
    await context.sync();
    const lines = (collection) => collection.items.map((p) => p.text.replace(/[\r\v\u000b]+/g, " ").trimEnd());
    const picked = lines(selection);
    const useSelection = picked.length > 3 && picked.join("").trim().length > 200;
    return { text: (useSelection ? picked : lines(body)).join("\n").trim(), fromSelection: useSelection };
  });
}

function sendBrochureText(dialog, text) {
  sendFile((m) => dialog.messageChild(JSON.stringify(m)), "brochure", new TextEncoder().encode(text), { name: "brochure.txt" });
}

async function openBrochure() {
  setProgress(1, 2, "Lecture du texte du document…");
  const { text, fromSelection } = await documentText();
  if (!text) throw new Error("Le document est vide : colle d’abord le texte de la prédication dans Word.");
  setProgress(2, 2, "Ouverture de la brochure dans PDF Studio…");
  if (state.dialog) sendBrochureText(state.dialog, text); // fenêtre déjà ouverte
  else {
    state.pendingBrochure = text;
    try { await openEditor(null); } catch (e) { state.pendingBrochure = null; throw e; }
  }
  return fromSelection
    ? "La sélection est ouverte dans « Brochure d’impression » de PDF Studio."
    : "Le texte du document est ouvert dans « Brochure d’impression » de PDF Studio.";
}

/**
 * Enregistre le PDF (ou le fichier Word) sur l'ordinateur. Word de bureau ne
 * sait pas télécharger :
 *  • si le système propose sa fenêtre « Enregistrer » (Windows, navigateurs
 *    Chromium), elle s'ouvre directement sur le Bureau ;
 *  • Word dans un navigateur : téléchargement normal ;
 *  • Word sur Mac : le PDF s'ouvre dans le navigateur par défaut (le fichier
 *    voyage dans l'adresse après « # », qui n'est jamais envoyée au serveur),
 *    avec un bouton pour l'enregistrer sur le Bureau.
 */
async function saveFile(bytes, name) {
  const isDocx = /\.docx$/i.test(name);
  const label = isDocx ? "Fichier Word" : "PDF";
  const type = isDocx ? DOCX_TYPE : "application/pdf";
  const blob = new Blob([bytes], { type });
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: name, startIn: "desktop",
        types: [{ description: isDocx ? "Document Word" : "Document PDF", accept: { [type]: [isDocx ? ".docx" : ".pdf"] } }],
      });
      const out = await handle.createWritable();
      await out.write(blob);
      await out.close();
      return `${label} enregistré : ${handle.name}`;
    } catch (e) {
      if (e?.name === "AbortError") return "Enregistrement annulé.";
      console.warn("showSaveFilePicker", e); // cadre protégé : autre méthode ci-dessous
    }
  }
  if (Office.context.diagnostics?.platform === "OfficeOnline") {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return `${label} téléchargé : il est dans le dossier Téléchargements.`;
  }
  if (!wordSupports("OpenBrowserWindowApi", "1.1")) throw new Error(`Cette version de Word ne peut pas enregistrer le ${isDocx ? "fichier" : "PDF"}. Mets Word à jour.`);
  if (bytes.length > 40 * 1024 * 1024) throw new Error(`${label} trop lourd pour être transmis au navigateur (40 Mo au plus).`);
  Office.context.ui.openBrowserWindow(`${SAVE_URL}#${encodeURIComponent(name)}|${toBase64(bytes)}`);
  return `Le ${isDocx ? "fichier Word" : "PDF"} s’ouvre dans ton navigateur : clique sur « Enregistrer… » et choisis le Bureau.`;
}

const toDialog = (message) => { try { state.dialog?.messageChild(JSON.stringify(message)); } catch (e) { console.warn("messageChild", e); } };

/** Choix fait dans la fenêtre PDF Studio (qui cache le panneau dans Word de bureau). */
function runChoice(index) {
  const choice = state.choices?.[index];
  if (!choice) return;
  if (state.busy) { toDialog({ type: "choice-done", ok: false, text: "Word est occupé : réessaie dans un instant." }); return; }
  run(async () => {
    try {
      const text = await choice.task();
      toDialog({ type: "choice-done", ok: true, text, inWord: choice.inWord });
      return text;
    } catch (e) {
      toDialog({ type: "choice-done", ok: false, text: messageOf(e) });
      throw e;
    }
  });
}

/** Fichier exporté par PDF Studio : proposé à Word, sans rien imposer. */
function showHandoff({ kind, bytes, meta }) {
  const name = meta.name || (kind === "docx" ? "recueil.docx" : "document.pdf");
  $("#handoffName").textContent = name;
  const actions = $("#handoffActions");
  actions.replaceChildren();
  state.choices = [];
  const add = (label, primary, task) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label;
    if (primary) b.className = "primary";
    const index = state.choices.length;
    state.choices.push({ label, primary, task, inWord: !/^Enregistrer/.test(label) });
    b.onclick = () => runChoice(index);
    actions.append(b);
  };
  if (kind === "docx" && meta.source === "brochure") {
    // La brochure garde son format A5 « pliage livre » seulement dans son propre document.
    $("#handoffText").textContent = "La brochure Word (A5, pliage livre) est prête. Ouvre-la dans un nouveau document pour garder sa mise en page.";
    if (wordSupports("WordApi", "1.3")) add("Ouvrir dans un nouveau document", true, async () => { await insertDocx(bytes, true); return "Brochure ouverte dans un nouveau document : Fichier → Imprimer, recto verso."; });
    add("Insérer au curseur", !wordSupports("WordApi", "1.3"), async () => { await insertDocx(bytes, false); return "Brochure insérée dans le document."; });
    add("Enregistrer le fichier Word…", false, () => saveFile(bytes, name));
  } else if (kind === "docx") {
    $("#handoffText").textContent = "Le recueil est prêt. Choisis où l’ouvrir.";
    add("Insérer au curseur", true, async () => { await insertDocx(bytes, false); return "Recueil inséré dans le document."; });
    if (wordSupports("WordApi", "1.3")) add("Nouveau document", false, async () => { await insertDocx(bytes, true); return "Recueil ouvert dans un nouveau document."; });
    add("Enregistrer le fichier Word…", false, () => saveFile(bytes, name));
  } else if (meta.source === "brochure") {
    // Livret imposé ou pages A5 : à imprimer tels quels, pas à recomposer.
    $("#handoffText").textContent = `PDF de la brochure prêt (${(bytes.length / 1048576).toFixed(1)} Mo). Enregistre-le pour l’imprimer, ou mets ses pages dans Word.`;
    add("Enregistrer le PDF…", true, () => saveFile(bytes, name));
    add("Insérer en images", false, async () => { openPdfBytes(bytes, name); return insertPdf({ mode: "image" }); });
    add("Avec la mise en page", false, async () => { openPdfBytes(bytes, name); return insertPdf({ mode: "layout" }); });
  } else {
    $("#handoffText").textContent = `PDF exporté (${(bytes.length / 1048576).toFixed(1)} Mo). Enregistre-le sur ton ordinateur ou mets-le dans ce document.`;
    add("Enregistrer le PDF…", true, () => saveFile(bytes, name));
    add("Avec la mise en page", false, async () => { openPdfBytes(bytes, name); return insertPdf({ mode: "layout" }); });
    add("Insérer le texte", false, async () => { openPdfBytes(bytes, name); return insertPdf({ mode: "text", skipMargins: $("#skipMargins").checked, lang: $("#ocrLang").value }); });
    add("Insérer en images", false, async () => { openPdfBytes(bytes, name); return insertPdf({ mode: "image" }); });
  }
  $("#handoff").hidden = false;
  refresh();
  // Les mêmes choix, dans la fenêtre PDF Studio : c'est elle que l'on voit.
  toDialog({ type: "choices", name, text: $("#handoffText").textContent,
    actions: state.choices.map(({ label, primary }) => ({ label, primary: !!primary })) });
}

// ---------- démarrage ----------
function bind() {
  const drop = $("#pdfDrop");
  $("#pdfFile").addEventListener("change", (e) => loadPdfFile(e.target.files[0]));
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); loadPdfFile(e.dataTransfer.files[0]); });

  const syncPdfMode = () => { $("#skipMargins").disabled = document.querySelector("input[name=pdfMode]:checked").value !== "text"; };
  document.querySelectorAll("input[name=pdfMode]").forEach((r) => r.addEventListener("change", syncPdfMode));
  syncPdfMode();
  $("#pdfInsert").onclick = () => run(() => insertPdf({
    pagesSpec: $("#pdfPages").value,
    mode: document.querySelector("input[name=pdfMode]:checked").value,
    skipMargins: $("#skipMargins").checked,
    lang: $("#ocrLang").value,
  }));

  $("#openStudio").onclick = () => run(async () => { await openEditor(null); return "PDF Studio est ouvert."; });
  $("#openGuide").onclick = () => run(async () => {
    const res = await fetch(GUIDE_URL);
    if (!res.ok) throw new Error("Le guide est introuvable.");
    await openEditor({ bytes: new Uint8Array(await res.arrayBuffer()), name: "Guide PDF Studio.pdf" });
    return "Le guide est ouvert dans PDF Studio.";
  });
  $("#openDoc").onclick = () => run(async () => {
    setProgress(1, 3, "Word prépare le PDF du document…");
    const bytes = await currentDocumentAsPdf();
    setProgress(2, 3, "Ouverture de PDF Studio…");
    await openEditor({ bytes, name: "Document Word.pdf" });
    return "Ton document est ouvert dans PDF Studio.";
  });

  $("#ocrRead").onclick = () => run(async () => {
    const { text, confidence } = await readSelectedPicture();
    $("#ocrText").hidden = false;
    $("#ocrActions").hidden = false;
    $("#ocrText").value = text;
    if (!text.trim()) throw new Error("Aucun texte reconnu dans cette image.");
    return `Texte reconnu (fiabilité ${Math.round(confidence)} %). Corrige-le si besoin.`;
  });
  $("#brochureDoc").onclick = () => run(openBrochure);
  $("#ocrBelow").onclick = () => run(() => writeOcrText(false));
  $("#ocrReplace").onclick = () => run(() => writeOcrText(true));
  $("#handoffClose").onclick = () => { $("#handoff").hidden = true; };
}

function boot(info) {
  state.inWord = info?.host === Office.HostType.Word;
  const host = $("#host");
  host.classList.add(state.inWord ? "on" : "off");
  $("#hostLabel").textContent = state.inWord ? "Word connecté" : "Hors de Word";
  if (!state.inWord) setStatus("Ouvre ce panneau depuis Word (onglet Accueil → PDF Studio).");
  refresh();
}

bind();
refresh();
if (window.Office) Office.onReady(boot);
else boot(null);

window.pdfStudioWord = { insertPdf, openPdfBytes, state };
