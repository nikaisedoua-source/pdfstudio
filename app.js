import { Engine, FAMILIES, fontBase, guessFamily } from "./engine.js";
import { recognize, recognizeLines } from "./ocr.js";

const $ = (s) => document.querySelector(s);
const engine = new Engine(async (f) => new Uint8Array(await (await fetch("fonts/" + f)).arrayBuffer()));

// Limites de défense en profondeur pour éviter les allocations accidentelles excessives.
const MAX_PDF_BYTES = 200 * 1024 * 1024;
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 32_000_000;
const MAX_RENDER_PIXELS = 16_000_000;
const WARN_PDF_BYTES = 80 * 1024 * 1024;
const MAX_HISTORY_BYTES = 256 * 1024 * 1024;

const S = {
  page: 0, count: 0, zoom: 1, tool: "select", name: "document", ocrLang: "fra",
  size: null, model: null, sel: null, ed: null, ocrLines: [], ocrPage: -1,
  undo: [], redo: [], stateId: 0, savedStateId: 0, stateSeq: 0, busy: false, docToken: 0,
  info: null, metadata: null, widgets: [], pageMeta: null, exportMode: "fidelity",
  openSections: new Set(["meta", "pages", "export"]),
};
Object.assign(S, { annotMode: "highlight", annotColor: "jaune", notePending: null, annots: [], shrinkLevel: "light", shrink: null, wmText: "", wmOpacity: "0.18", wmPages: "all", fieldType: "text", fieldName: "", fieldPending: false });
const ov = $("#ov"), cv = $("#cv"), panel = $("#panel"), pageList = $("#pageList");
const ANNOT_COLORS = { jaune: [1, 0.85, 0.1], vert: [0.45, 0.85, 0.35], bleu: [0.4, 0.7, 1], rose: [1, 0.5, 0.72] };
const ANNOT_NAMES = { jaune: "Jaune", vert: "Vert", bleu: "Bleu", rose: "Rose" };
const annotColor = () => ANNOT_COLORS[S.annotColor] || ANNOT_COLORS.jaune;
const EXPORT_SUFFIX = { fidelity: "-modifie", compact: "-compact", reduced: "-allege" };

function setBusy(on, message = "") {
  S.busy = on;
  document.body.classList.toggle("busy", on);
  document.body.setAttribute("aria-busy", String(on));
  if (message) $("#toolStatus").textContent = message;
  updateChrome();
}

function hasUnsavedChanges() { return S.count > 0 && S.stateId !== S.savedStateId; }

function validatePdfBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) throw new Error("Le fichier est vide ou trop court pour être un PDF valide.");
  const head = new TextDecoder("ascii").decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
  if (!head.includes("%PDF-")) throw new Error("Le fichier ne contient pas d’en-tête PDF reconnaissable.");
}

function safeRenderScale(size, requested) {
  const area = Math.max(1, size.w * size.h);
  const maxByPixels = Math.sqrt(MAX_RENDER_PIXELS / area);
  const maxBySide = 10000 / Math.max(size.w, size.h);
  return Math.max(0.0001, Math.min(requested, maxByPixels, maxBySide));
}

function cleanBaseName(name) {
  return String(name || "document")
    .replace(/\.pdf$/i, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ").trim().slice(0, 100) || "document";
}

function trimHistory() {
  let trimmed = false;
  const bytesUsed = () => [...S.undo, ...S.redo].reduce((n, entry) => n + entry.bytes.byteLength, 0);
  while (bytesUsed() > MAX_HISTORY_BYTES) {
    if (S.undo.length > 1) S.undo.shift();
    else if (S.redo.length > 1) S.redo.shift();
    else if (S.redo.length) S.redo.shift();
    else if (S.undo.length) S.undo.shift();
    else break;
    trimmed = true;
  }
  return trimmed;
}

// ---------- utilitaires ----------
let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 3600);
}
const hex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const fmtSize = (n) => n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " Mio" : Math.max(1, Math.round(n / 1024)) + " Kio";
const pdfVersion = (v) => { const s = String(v || ""); return s.length > 1 ? `${s.slice(0, -1)}.${s.slice(-1)}` : s ? `1.${s}` : "—"; };
const pdfDate = (value) => {
  const m = /^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(String(value || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4] || "00"}:${m[5] || "00"}` : (value || "—");
};

function downloadBytes(bytes, filename, type = "application/pdf") {
  const href = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = href; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

function askPassword(message) {
  return new Promise((resolve) => {
    const dlg = $("#pwdlg");
    $("#pwmsg").textContent = message;
    $("#pwin").value = "";
    dlg.returnValue = "";
    dlg.onclose = () => { dlg.onclose = null; resolve(dlg.returnValue === "ok" ? $("#pwin").value : null); };
    dlg.showModal();
    setTimeout(() => $("#pwin").focus(), 30);
  });
}

async function toUsableImage(file) {
  if (!file || file.size > MAX_IMAGE_BYTES) throw new Error("Image trop volumineuse (limite : 40 Mio).");
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width: w, height: h } = bmp;
    if (!w || !h || w * h > MAX_IMAGE_PIXELS) throw new Error("Image trop grande pour être traitée sans risque.");
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Impossible de préparer cette image.");
    ctx.drawImage(bmp, 0, 0);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Le navigateur n’a pas pu convertir cette image.");
    return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
  } finally {
    bmp?.close();
  }
}
const pickFile = (input) => new Promise((res) => {
  input.value = "";
  input.onchange = () => { input.onchange = null; res(input.files[0] || null); };
  input.click();
});

async function pickPdfBytes() {
  const f = await pickFile($("#fpdf"));
  if (!f) return null;
  if (f.size > MAX_PDF_BYTES) { toast("PDF trop volumineux (limite : 200 Mio)."); return null; }
  const bytes = new Uint8Array(await f.arrayBuffer());
  validatePdfBytes(bytes);
  return bytes;
}

function updateThumbActive() {
  pageList.querySelectorAll(".page-thumb").forEach((el, i) => el.classList.toggle("active", i === S.page));
  const active = pageList.querySelector(".page-thumb.active");
  if (active) {
    const top = active.offsetTop, bottom = top + active.offsetHeight;
    if (top < pageList.scrollTop) pageList.scrollTop = top - 8;
    else if (bottom > pageList.scrollTop + pageList.clientHeight) pageList.scrollTop = bottom - pageList.clientHeight + 8;
  }
}

async function renderThumbnails() {
  if (!S.count) return;
  const token = S.docToken;
  pageList.innerHTML = "";
  for (let i = 0; i < S.count; i++) {
    if (token !== S.docToken) return;
    const size = engine.pageSize(i), scale = safeRenderScale(size, Math.min(0.22, 108 / size.w, 152 / size.h));
    const r = engine.render(i, scale), b = document.createElement("button");
    b.type = "button"; b.className = "page-thumb"; b.title = `Aller à la page ${i + 1}`;
    const thumb = document.createElement("canvas"); thumb.width = r.width; thumb.height = r.height;
    thumb.getContext("2d").putImageData(new ImageData(r.pixels, r.width, r.height), 0, 0);
    b.append(thumb);
    b.insertAdjacentHTML("beforeend", `<div class="thumb-meta"><span>Page ${i + 1}</span><span>${Math.round(size.w)} × ${Math.round(size.h)}</span></div>`);
    b.onclick = () => { if (S.busy) return; S.page = i; S.sel = null; refresh(); };
    pageList.append(b);
    if (i % 2 === 1) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  $("#pagecount").textContent = `${S.count} ${S.count > 1 ? "pages" : "page"}`;
  updateThumbActive();
}

// ---------- ouverture / enregistrement ----------
async function openBytes(bytes, name) {
  setBusy(true, "Vérification et ouverture du PDF…");
  try {
    validatePdfBytes(bytes);
    let count = 0, password = null;
    for (;;) {
      try { count = engine.open(bytes, password); break; }
      catch (e) {
        if (e.code !== "PASSWORD_REQUIRED" && e.code !== "PASSWORD_INVALID") throw e;
        setBusy(false);
        const pwd = await askPassword(e.code === "PASSWORD_INVALID"
          ? "Mot de passe incorrect. Réessayez."
          : "Ce PDF est protégé. Saisissez le mot de passe pour l’ouvrir. Il reste sur cet appareil.");
        if (pwd == null) throw new Error("Ouverture annulée : un mot de passe est requis.");
        password = pwd;
        setBusy(true, "Déverrouillage du PDF…");
      }
    }
    if (!Number.isInteger(count) || count < 1) throw new Error("Ce PDF ne contient aucune page lisible.");
    S.count = count; S.docToken++;
    S.name = cleanBaseName(name); S.page = 0; S.undo = []; S.redo = []; S.sel = null; S.ed = null;
    S.stateId = ++S.stateSeq; S.savedStateId = S.stateId;
    S.info = null; S.metadata = null; S.widgets = []; S.pageMeta = null;
    $("#empty").style.display = "none"; $("#pagewrap").style.display = "block";
    $("#docName").textContent = `${S.name}.pdf`;
    $("#docMeta").textContent = `${S.count} ${S.count > 1 ? "pages" : "page"} · fichier local`;
    const size = engine.pageSize(0);
    S.zoom = Math.min(1.6, Math.max(0.3, safeRenderScale(size, ($("#stage").clientWidth - 40) / size.w)));
    await renderThumbnails();
    await refresh();
    $("#toolStatus").textContent = "Document prêt à modifier";
  } catch (e) {
    console.error("PDF open failed", e);
    toast(e?.message || "Impossible d’ouvrir ce PDF. Il peut être endommagé, chiffré ou non pris en charge.");
  } finally {
    setBusy(false);
  }
}

async function openBlankDocument() {
  if (S.busy) return;
  if (hasUnsavedChanges() && !confirm("Les modifications non enregistrées seront perdues. Continuer ?")) return;
  setBusy(true, "Création du document vierge…");
  try {
    const count = engine.createBlank(595, 842);
    S.count = count; S.docToken++;
    S.name = "Nouveau-document"; S.page = 0; S.undo = []; S.redo = []; S.sel = null; S.ed = null;
    S.stateId = ++S.stateSeq; S.savedStateId = S.stateId;
    S.info = null; S.metadata = null; S.widgets = []; S.pageMeta = null;
    $("#empty").style.display = "none"; $("#pagewrap").style.display = "block";
    $("#docName").textContent = `${S.name}.pdf`;
    $("#docMeta").textContent = "1 page · nouveau document A4";
    const size = engine.pageSize(0);
    S.zoom = Math.min(1.6, Math.max(0.3, safeRenderScale(size, ($("#stage").clientWidth - 40) / size.w)));
    await renderThumbnails();
    await refresh();
    $("#toolStatus").textContent = "Document vierge prêt à être édité";
    toast("Document vierge créé. Utilisez les outils pour ajouter du texte ou des images.");
  } catch (e) {
    console.error("Blank doc creation failed", e);
    toast("Impossible de créer le document : " + (e.message || e));
  } finally {
    setBusy(false);
  }
}
async function handlePdfFile(f) {
  if (!f || S.busy) return;
  if (f.size > MAX_PDF_BYTES) return toast("PDF trop volumineux (limite de cette version : 200 Mio).");
  if (f.size > WARN_PDF_BYTES && !confirm("Ce PDF est volumineux et peut ralentir les appareils avec peu de mémoire. Continuer ?")) return;
  if (hasUnsavedChanges() && !confirm("Les modifications non enregistrées seront perdues. Continuer ?")) return;
  setBusy(true, "Lecture du fichier…");
  try { await openBytes(new Uint8Array(await f.arrayBuffer()), f.name); }
  catch (e) { console.error("File read failed", e); toast("Impossible de lire ce fichier sur cet appareil."); }
  finally { setBusy(false); }
}
$("#open").onclick = $("#open2").onclick = async () => handlePdfFile(await pickFile($("#fpdf")));
// Brochure d'impression : « Relire dans PDF Studio » ouvre les pages A5 préparées.
window.addEventListener("pdfstudio:open-bytes", (event) => {
  const { bytes, name } = event.detail || {};
  if (bytes) handlePdfFile(new File([bytes], name || "document.pdf", { type: "application/pdf" }));
});
// Espace d'impression (print.js) : le document tel qu'il est à l'écran, modifications comprises.
window.pdfStudioDoc = {
  count: () => (S.busy ? 0 : S.count),
  name: () => S.name,
  bytes: () => engine.save("fidelity"),
  password: () => engine.password || null,
};
// Guide de PDF Studio (par Decassan Nikaise) : ouvert seul à la première visite,
// puis à tout moment avec le bouton « Guide ».
const GUIDE_SEEN_KEY = "pdfstudio-guide-v1";
async function openGuide() {
  try {
    const res = await fetch("guide.pdf");
    if (!res.ok) throw new Error(res.status);
    await handlePdfFile(new File([await res.blob()], "Guide PDF Studio.pdf", { type: "application/pdf" }));
  } catch (e) { console.error("Guide", e); toast("Impossible d’ouvrir le guide."); }
}
$("#btnGuide").onclick = () => openGuide();
for (const id of ["#btnNewDoc", "#btnNewDoc2"]) { const b = $(id); if (b) b.onclick = () => openBlankDocument(); }
function openGuideFirstTime() {
  let seen = true;
  try { seen = localStorage.getItem(GUIDE_SEEN_KEY) === "1"; localStorage.setItem(GUIDE_SEEN_KEY, "1"); } catch {}
  // Jamais dans un cadre (PDF Studio dans Word reçoit le document Word).
  if (seen || window.self !== window.top || S.count || S.busy) return;
  openGuide();
}
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", async (e) => {
  e.preventDefault(); const f = e.dataTransfer.files[0];
  if (f) await handlePdfFile(f);
});
const dropzone = $("#dropzone");
dropzone.addEventListener("dragenter", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", async (e) => {
  e.preventDefault(); e.stopPropagation(); dropzone.classList.remove("dragover");
  const f = e.dataTransfer.files[0];
  if (f && (/\.pdf$/i.test(f.name) || f.type === "application/pdf")) await handlePdfFile(f);
  else toast("Déposez un fichier PDF pour commencer.");
});

$("#save").onclick = async () => {
  if (!S.count || S.busy) return;
  setBusy(true, "Préparation du PDF exporté…");
  try {
    const mode = EXPORT_SUFFIX[S.exportMode] ? S.exportMode : "fidelity";
    const out = mode === "reduced" ? (await prepareShrink()).bytes : engine.save(mode);
    if (!(out instanceof Uint8Array) || !out.length) throw new Error("Le moteur n’a retourné aucun contenu PDF.");
    downloadBytes(out, `${cleanBaseName(S.name)}${EXPORT_SUFFIX[mode]}.pdf`);
    S.savedStateId = S.stateId;
    const label = { fidelity: "fidélité intégrale", compact: "compact", reduced: "allégé" }[mode];
    toast(`PDF exporté (${label}) · ${fmtSize(out.length)}.`);
  } catch (e) {
    console.error("PDF export failed", e);
    toast("L’export a échoué. Vérifiez l’espace mémoire disponible puis réessayez.");
  } finally {
    setBusy(false);
  }
};

// PDF → Word : le document tel qu'il est à l'écran (modifications comprises), mise en page conservée.
$("#toWord").onclick = async () => {
  if (!S.count || S.busy) return;
  setBusy(true, "Conversion en Word…");
  let doc = null;
  try {
    const [{ pdfToDocx }, mupdf] = await Promise.all([import("./pdf-to-word.js"), import("./vendor/mupdf.js")]);
    doc = mupdf.Document.openDocument(engine.save("fidelity"), "application/pdf");
    if (doc.needsPassword() && !(engine.password && doc.authenticatePassword(engine.password))) throw new Error("Document protégé par mot de passe.");
    let warned = 0;
    const out = await pdfToDocx(doc, {
      title: cleanBaseName(S.name),
      onProgress: (done, total) => { $("#toolStatus").textContent = `Conversion en Word… ${Math.round((100 * done) / Math.max(1, total))}\u202f%`; },
      onWarnings: (w) => { warned = w.length; if (w.length) console.warn("PDF → Word", w); },
    });
    downloadBytes(out, `${cleanBaseName(S.name)}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    toast(`Document Word créé · ${S.count} page${S.count > 1 ? "s" : ""} · ${fmtSize(out.length)}${warned ? " · quelques éléments ont été simplifiés" : ""}.`);
  } catch (e) {
    console.error("PDF → Word failed", e);
    toast(`La conversion en Word a échoué : ${e.message || e}`);
  } finally {
    doc?.destroy?.();
    setBusy(false);
    $("#toolStatus").textContent = "Prêt à modifier";
  }
};

// ---------- travail long en arrière-plan (recherche, allègement des images) ----------
let heavyWorker, heavySeq = 0;
const heavyJobs = new Map();
async function runHere(op, args, onProgress) {
  const [mupdf, heavy] = await Promise.all([import("./vendor/mupdf.js"), import("./heavy.js?v=1")]);
  return (op === "search" ? heavy.searchAll : heavy.shrink)(mupdf, args, (d, t) => onProgress?.(t ? d / t : 0));
}
function runHeavy(op, args, onProgress) {
  if (heavyWorker === null) return runHere(op, args, onProgress);
  if (!heavyWorker) {
    try {
      heavyWorker = new Worker(new URL("./pdf-worker.js?v=2", import.meta.url), { type: "module" });
      heavyWorker.onmessage = ({ data }) => {
        const job = heavyJobs.get(data.id);
        if (!job) return;
        if ("progress" in data) return job.onProgress?.(data.progress);
        heavyJobs.delete(data.id);
        if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
      };
      heavyWorker.onerror = (e) => {
        // Worker indisponible : le travail continue dans la page.
        e.preventDefault?.(); heavyWorker?.terminate(); heavyWorker = null;
        for (const [id, job] of heavyJobs) { heavyJobs.delete(id); runHere(job.op, job.args, job.onProgress).then(job.resolve, job.reject); }
      };
    } catch { heavyWorker = null; return runHere(op, args, onProgress); }
  }
  return new Promise((resolve, reject) => {
    const id = ++heavySeq;
    heavyJobs.set(id, { op, args, onProgress, resolve, reject });
    heavyWorker.postMessage({ id, op, args });
  });
}
const docState = () => `${S.docToken}:${S.stateId}`;

// ---------- rechercher dans le document ----------
const F = { q: "", hits: [], at: -1, state: "", token: 0 };
const findBar = $("#findBar"), findInput = $("#findInput");
const qRect = (q) => [Math.min(q[0], q[2], q[4], q[6]), Math.min(q[1], q[3], q[5], q[7]), Math.max(q[0], q[2], q[4], q[6]), Math.max(q[1], q[3], q[5], q[7])];
function openFind() {
  if (!S.count) return toast("Ouvrez d'abord un PDF.");
  findBar.hidden = false; findInput.focus(); findInput.select();
  if (findInput.value.trim()) runFind();
}
function closeFind() {
  findBar.hidden = true; F.q = ""; F.hits = []; F.at = -1; F.token++;
  if (S.count) drawOverlay();
}
function showFindCount() {
  const n = F.hits.length;
  $("#findCount").textContent = !F.q ? "" : n ? `${F.at + 1} / ${n}${n >= 5000 ? "+" : ""}` : "Aucun résultat";
  $("#findPrev").disabled = $("#findNext").disabled = n < 2;
  $("#findMark").disabled = !n;
}
async function runFind(stay = false) {
  const q = findInput.value.trim();
  if (q === F.q && F.state === docState()) return;
  const token = ++F.token;
  F.q = q; F.hits = []; F.at = -1; F.state = docState();
  if (!q || !S.count) { showFindCount(); if (S.count) drawOverlay(); return; }
  $("#findCount").textContent = "Recherche…";
  try {
    const hits = await runHeavy("search", { bytes: engine.snapshot(), password: engine.password, needle: q },
      (p) => { if (token === F.token) $("#findCount").textContent = `Recherche… ${Math.round(p * 100)}\u202f%`; });
    if (token !== F.token) return;
    F.hits = hits;
    const next = hits.findIndex((h) => h.page >= S.page);
    F.at = hits.length ? Math.max(0, next) : -1;
    showFindCount();
    if (F.at >= 0 && !stay) await gotoHit(F.at); else drawOverlay();
  } catch (e) {
    if (token === F.token) { $("#findCount").textContent = ""; toast("Recherche impossible : " + (e.message || e)); }
  }
}
async function gotoHit(i) {
  if (!F.hits.length) return;
  F.at = (i + F.hits.length) % F.hits.length;
  const hit = F.hits[F.at];
  showFindCount();
  if (hit.page !== S.page) { S.page = hit.page; S.sel = null; await refresh(); } else drawOverlay();
  ov.querySelector(".find-hit.cur")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
}
let findTimer = 0;
findInput.addEventListener("input", () => { clearTimeout(findTimer); findTimer = setTimeout(() => runFind(), 350); });
findInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault(); clearTimeout(findTimer);
    if (findInput.value.trim() !== F.q || F.state !== docState()) runFind(); else gotoHit(F.at + (e.shiftKey ? -1 : 1));
  } else if (e.key === "Escape") { e.preventDefault(); closeFind(); }
});
$("#findOpen").onclick = openFind;
$("#findPrev").onclick = () => gotoHit(F.at - 1);
$("#findNext").onclick = () => gotoHit(F.at + 1);
$("#findClose").onclick = closeFind;
$("#findMark").onclick = async () => {
  if (!F.hits.length) return;
  const byPage = new Map();
  for (const h of F.hits) { if (!byPage.has(h.page)) byPage.set(h.page, []); byPage.get(h.page).push(...h.quads); }
  const n = F.hits.length;
  if (await commit(() => { for (const [p, quads] of byPage) engine.addHighlight(p, quads, annotColor()); })) {
    toast(n > 1 ? `${n} résultats surlignés.` : "1 résultat surligné.");
  }
};

// ---------- export allégé : estimation de la taille ----------
const shrinkKey = () => `${docState()}|${S.shrinkLevel}`;
function prepareShrink() {
  const key = shrinkKey();
  if (S.shrink?.key === key) return S.shrink.job;
  const before = engine.save("fidelity");
  const entry = { key, before: before.length, bytes: null, images: 0, progress: 0, error: null };
  entry.job = runHeavy("shrink", { bytes: before, password: engine.password, level: S.shrinkLevel }, (p) => { entry.progress = p; paintShrink(entry); })
    .then((r) => { entry.bytes = r.bytes.length < before.length ? r.bytes : before; entry.images = r.images; paintShrink(entry); return entry; },
      (e) => { entry.error = e; paintShrink(entry); throw e; });
  S.shrink = entry;
  return entry.job;
}
function shrinkEstimate() {
  const s = S.shrink;
  if (!s || s.key !== shrinkKey()) { queueMicrotask(() => prepareShrink()?.catch(() => {})); return "Calcul…"; }
  if (s.error) return "Estimation indisponible";
  if (!s.bytes) return `Calcul… ${Math.round(s.progress * 100)}\u202f%`;
  if (!s.images) return `${fmtSize(s.bytes.length)} · aucune image à alléger`;
  const gain = 1 - s.bytes.length / s.before;
  return `${fmtSize(s.bytes.length)} au lieu de ${fmtSize(s.before)}${gain >= 0.01 ? ` (−${Math.round(gain * 100)}\u202f%)` : ""}`;
}
function paintShrink(entry) {
  const el = $("#shrinkEst b");
  if (S.shrink === entry && el) el.textContent = shrinkEstimate();
}

// ---------- historique ----------
async function commit(fn) {
  if (S.busy) return false;
  setBusy(true, "Application de la modification…");
  let snap = null, committed = false;
  try {
    snap = engine.snapshot();
    await fn();
    S.undo.push({ bytes: snap, stateId: S.stateId });
    if (S.undo.length > 12) S.undo.shift();
    S.stateId = ++S.stateSeq;
    S.redo = [];
    S.ocrLines = []; S.ocrPage = -1;
    if (trimHistory()) toast("Pour préserver la mémoire, les étapes les plus anciennes de l’historique ont été supprimées.");
    committed = true;
    return true;
  } catch (e) {
    console.error(e);
    if (snap) { try { S.count = engine.open(snap); } catch (restoreError) { console.error("Rollback failed", restoreError); } }
    toast("Modification impossible : " + (e.message || e));
    return false;
  } finally {
    try {
      if (S.count) {
        S.count = engine.pageCount();
        S.page = Math.max(0, Math.min(S.page, S.count - 1));
        await refresh();
        if (committed) await renderThumbnails();
      }
    } catch (e) { console.error("Refresh failed", e); toast("La modification a réussi, mais l’aperçu n’a pas pu être actualisé. Réessayez ou rechargez le document."); }
    setBusy(false);
  }
}
async function swap(from, to) {
  if (!from.length) return;
  if (S.busy) return;
  setBusy(true, "Restauration de l’historique…");
  const target = from.pop();
  let current = null;
  try {
    current = { bytes: engine.snapshot(), stateId: S.stateId };
    to.push(current);
    trimHistory();
    S.count = engine.open(target.bytes); S.stateId = target.stateId;
    S.sel = null; S.ed = null; S.ocrLines = []; S.ocrPage = -1; S.page = Math.min(S.page, S.count - 1);
    await refresh(); await renderThumbnails();
  } catch (e) {
    if (to.at(-1) === current) to.pop();
    if (current) { try { S.count = engine.open(current.bytes); S.stateId = current.stateId; } catch (restoreError) { console.error("History rollback failed", restoreError); } }
    from.push(target); console.error(e); toast("Impossible de restaurer cette étape de l’historique.");
  } finally { setBusy(false); }
}
$("#undo").onclick = () => swap(S.undo, S.redo);
$("#redo").onclick = () => swap(S.redo, S.undo);

// ---------- affichage ----------
async function refresh() {
  closeEditor();
  S.size = engine.pageSize(S.page);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = engine.render(S.page, safeRenderScale(S.size, S.zoom * dpr));
  cv.width = r.width; cv.height = r.height;
  cv.style.width = S.size.w * S.zoom + "px"; cv.style.height = S.size.h * S.zoom + "px";
  cv.getContext("2d", { willReadFrequently: true }).putImageData(new ImageData(r.pixels, r.width, r.height), 0, 0);
  S.model = engine.model(S.page);
  S.info = engine.documentInfo();
  S.metadata = S.info.metadata;
  S.pageMeta = engine.pageInfo(S.page);
  try { S.widgets = engine.widgets(S.page); } catch (e) { console.error("Widgets failed", e); S.widgets = []; }
  try { S.annots = engine.annotations(S.page); } catch (e) { console.error("Annotations failed", e); S.annots = []; }
  if (!findBar.hidden && F.q && F.state !== docState()) setTimeout(() => runFind(true), 0);
  S.sel = S.sel && S.model.images.find((i) => close4(i.bbox, S.sel.bbox)) || null;
  drawOverlay(); updateChrome(); renderPanel();
}
const close4 = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1.5);

function updateChrome() {
  $("#save").disabled = !S.count || S.busy;
  $("#toWord").disabled = !S.count || S.busy;
  $("#btnPrint").disabled = !S.count || S.busy;
  $("#findOpen").disabled = !S.count;
  $("#open").disabled = S.busy;
  $("#undo").disabled = !S.undo.length || S.busy; $("#redo").disabled = !S.redo.length || S.busy;
  $("#zlabel").textContent = Math.round(S.zoom * 100) + "\u202f%";
  $("#pageinfo").textContent = S.count ? `Page ${S.page + 1} sur ${S.count}` : "–";
  $("#prev").disabled = S.page <= 0 || S.busy; $("#next").disabled = S.page >= S.count - 1 || S.busy;
  document.querySelectorAll("#tools button").forEach((b) => { b.classList.toggle("on", b.dataset.tool === S.tool); b.disabled = S.busy; });
  $("#zin").disabled = $("#zout").disabled = $("#fit").disabled = S.busy;
  ov.className = "t-" + S.tool;
  const labels = { select: "Modifier un élément · poignée ✥ pour déplacer le texte", addtext: "Cliquez pour placer le texte, puis saisissez-le", addimage: "Choisissez une image, ou glissez-déposez-la sur la page", patch: "Tracez un rectangle sur le texte aplati, puis corrigez l'OCR", annotate: S.annotMode === "note" ? "Cliquez à l’endroit où placer la note" : "Tracez un rectangle sur les lignes à surligner" };
  $("#toolStatus").textContent = S.count ? labels[S.tool] : "Prêt à modifier";
  if (S.count) {
    const locked = S.info?.encryption && S.info.encryption !== "None" ? " · chiffré" : "";
    $("#docMeta").textContent = `${S.count} ${S.count > 1 ? "pages" : "page"} · page ${S.page + 1} active${locked} · local`;
    updateThumbActive();
  }
}

function box(el, [x0, y0, x1, y1], pad = 0) {
  const z = S.zoom;
  Object.assign(el.style, { left: x0 * z - pad + "px", top: y0 * z - pad + "px", width: (x1 - x0) * z + pad * 2 + "px", height: (y1 - y0) * z + pad * 2 + "px" });
}

function drawOverlay() {
  ov.innerHTML = "";
  if (F.hits.length && F.state === docState()) {
    F.hits.forEach((h, k) => {
      if (h.page !== S.page) return;
      for (const q of h.quads) { const d = document.createElement("div"); d.className = "find-hit" + (k === F.at ? " cur" : ""); box(d, qRect(q), 1); ov.append(d); }
    });
  }
  if (S.tool === "annotate" && S.notePending) drawNotePopover();
  if (S.tool === "patch" && S.ocrPage === S.page) {
    for (const line of S.ocrLines) {
      const d = document.createElement("button"); d.type = "button"; d.className = "ocr-hit"; d.title = line.text;
      box(d, line.rect, 2); d.setAttribute("aria-label", `Retoucher : ${line.text}`);
      d.onclick = (e) => { e.stopPropagation(); applyPatchRect(line.rect); };
      ov.append(d);
    }
  }
  if (S.tool === "select") {
    for (const u of S.model.units) {
      const d = document.createElement("div"); d.className = "hit"; box(d, u.bbox, 2);
      d.onclick = (e) => { e.stopPropagation(); S.sel = null; openEditor(u, null, [e.clientX, e.clientY]); };
      ov.append(d);
    }
    for (const im of S.model.images) {
      if (S.sel && S.sel.id === im.id) continue;
      const d = document.createElement("div"); d.className = "hit img"; box(d, im.bbox);
      d.onpointerdown = (e) => {
        e.stopPropagation(); e.preventDefault();
        const x0 = e.clientX, y0 = e.clientY, orig = [...im.bbox];
        let rect = orig.slice(), moved = false;
        S.sel = im; renderPanel();
        const move = (m) => {
          const dx = (m.clientX - x0) / S.zoom, dy = (m.clientY - y0) / S.zoom;
          if (!moved && Math.hypot(dx, dy) < 3) return;
          moved = true; rect = [orig[0] + dx, orig[1] + dy, orig[2] + dx, orig[3] + dy]; box(d, rect);
        };
        const up = async () => {
          removeEventListener("pointermove", move); removeEventListener("pointerup", up);
          if (moved) { S.sel = { ...im, bbox: rect.slice() }; await commit(() => engine.moveImage(S.page, im, S.model.images, rect)); }
          else { drawOverlay(); renderPanel(); }
        };
        addEventListener("pointermove", move); addEventListener("pointerup", up);
      };
      ov.prepend(d);
    }
    if (S.sel) drawSelection(S.sel);
  }
}

// Bulle de saisie d'une note, à l'endroit cliqué.
function drawNotePopover() {
  const [x, y] = S.notePending;
  const pin = document.createElement("div"); pin.className = "note-pin"; box(pin, [x, y, x + 20, y + 20]);
  const pop = document.createElement("div"); pop.className = "note-pop";
  pop.style.left = Math.max(0, Math.min(x * S.zoom, S.size.w * S.zoom - 254)) + "px";
  pop.style.top = (y + 24) * S.zoom + "px";
  pop.innerHTML = `<textarea aria-label="Texte de la note" placeholder="Votre note…"></textarea><div class="row"><button type="button" class="btn ghost sm" data-a="cancel">Annuler</button><button type="button" class="btn primary sm" data-a="ok">Ajouter la note</button></div>`;
  ov.append(pin, pop);
  const ta = pop.querySelector("textarea"), ok = pop.querySelector('[data-a="ok"]');
  const cancel = () => { S.notePending = null; drawOverlay(); };
  pop.addEventListener("pointerdown", (e) => e.stopPropagation());
  pop.querySelector('[data-a="cancel"]').onclick = cancel;
  ok.onclick = async () => {
    const text = ta.value.trim();
    if (!text) return ta.focus();
    const at = S.notePending; S.notePending = null;
    if (await commit(() => engine.addNote(S.page, at, text, annotColor()))) toast("Note ajoutée.");
  };
  ta.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); cancel(); } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ok.click(); };
  setTimeout(() => ta.focus(), 0);
}

// ---------- sélection d'image: déplacer / redimensionner ----------
function drawSelection(im) {
  const el = document.createElement("div"); el.className = "sel"; box(el, im.bbox); ov.append(el);
  const actions = document.createElement("div"); actions.className = "image-actions";
  actions.innerHTML = '<button type="button" data-image-action="replace">Remplacer</button><button type="button" data-image-action="delete">Supprimer</button><button type="button" data-image-action="done" aria-label="Terminer la sélection">Terminer</button>';
  actions.addEventListener("pointerdown", (e) => e.stopPropagation());
  actions.querySelector('[data-image-action="replace"]').onclick = () => $("#ir")?.click();
  actions.querySelector('[data-image-action="delete"]').onclick = () => $("#id")?.click();
  actions.querySelector('[data-image-action="done"]').onclick = () => $("#ix")?.click();
  el.append(actions);
  let rect = [...im.bbox];
  const place = () => box(el, rect);
  const start = (e, mode) => {
    e.stopPropagation(); e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, orig = [...im.bbox], ratio = (orig[2] - orig[0]) / (orig[3] - orig[1]);
    const mv = (m) => {
      const dx = (m.clientX - x0) / S.zoom, dy = (m.clientY - y0) / S.zoom;
      let [a, b, c, d] = orig;
      if (mode === "move") { a += dx; c += dx; b += dy; d += dy; }
      else {
        if (mode.includes("w")) a += dx; if (mode.includes("e")) c += dx;
        if (mode.includes("n")) b += dy; if (mode.includes("s")) d += dy;
        if (mode.length === 2 && !m.altKey) { // coins: proportions conservées
          const w = c - a; const h = w / ratio;
          if (mode.includes("n")) b = d - h; else d = b + h;
        }
        if (c - a < 8) c = a + 8; if (d - b < 8) d = b + 8;
      }
      rect = [a, b, c, d]; place();
    };
    const up = async () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
      if (!close4(rect, orig)) { S.sel = { ...im, bbox: rect.slice() }; await commit(() => engine.moveImage(S.page, im, S.model.images, rect)); }
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  el.onpointerdown = (e) => start(e, "move");
  for (const [mode, [fx, fy]] of Object.entries({ nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] })) {
    const h = document.createElement("i");
    h.title = mode.length === 2 ? "Redimensionner en conservant les proportions (Alt pour libérer)" : "Redimensionner";
    Object.assign(h.style, { left: `calc(${fx * 100}% - 10px)`, top: `calc(${fy * 100}% - 10px)`, cursor: mode + "-resize" });
    h.onpointerdown = (e) => start(e, mode); el.append(h);
  }
}

// ---------- éditeur de texte ----------
function newUnit(x, y) {
  const size = 12, width = 320;
  return {
    id: -1, isNew: true, bbox: [x, y - size, x + width, y + size * 0.4], x, y, pitch: size * 1.2, align: "left", justify: false,
    multi: false, width, paras: [""], mixed: false,
    style: { family: "serif", size, color: [0, 0, 0], bold: false, italic: false, fontKey: null },
  };
}

function sampleBg(rect) {
  // couleur dominante autour du rectangle (bords), lue sur le rendu
  const k = cv.width / S.size.w, c = cv.getContext("2d", { willReadFrequently: true });
  const [x0, y0, x1, y1] = rect.map((v) => v * k);
  const px = [];
  const grab = (x, y) => { x = Math.max(0, Math.min(cv.width - 1, x)); y = Math.max(0, Math.min(cv.height - 1, y)); px.push(c.getImageData(x | 0, y | 0, 1, 1).data); };
  for (let t = 0; t <= 1; t += 0.1) { grab(x0 + (x1 - x0) * t, y0 + 1); grab(x0 + (x1 - x0) * t, y1 - 1); grab(x0 + 1, y0 + (y1 - y0) * t); grab(x1 - 1, y0 + (y1 - y0) * t); }
  const med = (i) => px.map((p) => p[i]).sort((a, b) => a - b)[px.length >> 1] / 255;
  return [med(0), med(1), med(2)];
}

// Rend un rectangle de la page (coordonnées PDF pt, origine haut-gauche) en canevas haute résolution pour l'OCR.
// La page est rendue à une échelle suffisante pour que la zone fasse au moins ~300 dpi.
function renderRect(rect, targetDpi = 300) {
  const [x0, y0, x1, y1] = rect;
  const wPt = Math.max(1, x1 - x0), hPt = Math.max(1, y1 - y0);
  const scale = Math.min(6, Math.max(2, targetDpi / 72));
  const full = safeRenderScale(S.size, scale);
  const r = engine.render(S.page, full);
  const kx = r.width / S.size.w, ky = r.height / S.size.h;
  const sx = Math.max(0, Math.floor(x0 * kx)), sy = Math.max(0, Math.floor(y0 * ky));
  const sw = Math.max(1, Math.min(r.width - sx, Math.ceil(wPt * kx)));
  const sh = Math.max(1, Math.min(r.height - sy, Math.ceil(hPt * ky)));
  const src = document.createElement("canvas"); src.width = r.width; src.height = r.height;
  src.getContext("2d").putImageData(new ImageData(r.pixels, r.width, r.height), 0, 0);
  const out = document.createElement("canvas"); out.width = sw; out.height = sh;
  const ctx = out.getContext("2d");
  // fond blanc (les PDF transparents rendent du noir sinon) pour améliorer la reconnaissance
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

// OCR Asynchrone d'un rectangle : remplit le textarea s'il est resté vide (l'utilisateur n'a rien saisi).
async function ocrInto(rect, token) {
  try {
    const canvas = renderRect(rect, 300);
    const { text, confidence } = await recognize(canvas, S.ocrLang);
    if (S.ed !== token || !S.ed || S.ed.ta !== token.ta) return;
    const currentText = getEditorText();
    if (currentText.trim() !== "") return;
    if (text && text.trim()) {
      setEditorText(text);
      autosize();
      updateCharCount();
      if (confidence && confidence < 55) toast(`Texte reconnu (confiance ${Math.round(confidence)} %). Vérifiez puis appliquez.`);
      else toast("Texte reconnu. Vérifiez puis appliquez.");
    } else {
      toast("Aucun texte reconnu dans cette zone. Saisissez-le manuellement.");
    }
  } catch (e) {
    console.error("Échec OCR :", e);
    toast("La reconnaissance de texte a échoué. Saisissez le texte manuellement.");
  }
}

// ---------- Retouche d'un texte dans une image (Outil « patch ») ----------

// Raye la zone et prépare l'éditeur de remplacement (fond échantillonné + OCR de pré-remplissage).
function applyPatchRect(rect) {
  const color = sampleBg(rect), h = Math.max(1, rect[3] - rect[1]);
  const unit = newUnit(rect[0] + 1, rect[1] + h * 0.8);
  unit.style.size = Math.max(6, Math.min(48, Math.round(h * 0.8)));
  unit.style.color = lum(color) > 0.55 ? [0.05, 0.05, 0.05] : [1, 1, 1];
  unit.bbox = rect; unit.width = rect[2] - rect[0]; unit.pitch = unit.style.size * 1.2;
  openEditor(unit, { rect, color });
  const token = S.ed;
  if (token) { toast("Reconnaissance du texte en cours…"); ocrInto(rect, token); }
}

// Tracé initial d'un rectangle (rubber-band). Appelle onDone(rect) si la zone est valide.
function startRubber(e, onDone, onSmall) {
  e.preventDefault();
  const rb = document.createElement("div"); rb.className = "rubber"; ov.append(rb);
  const start = ptAt(e);
  const draw = (p) => box(rb, [Math.min(start[0], p[0]), Math.min(start[1], p[1]), Math.max(start[0], p[0]), Math.max(start[1], p[1])]);
  const mv = (m) => draw(ptAt(m));
  const up = (m) => {
    removeEventListener("pointermove", mv); removeEventListener("pointerup", up); rb.remove();
    const p = ptAt(m);
    const rect = [Math.min(start[0], p[0]), Math.min(start[1], p[1]), Math.max(start[0], p[0]), Math.max(start[1], p[1])];
    if (rect[2] - rect[0] < 6 || rect[3] - rect[1] < 6) { if (onSmall) onSmall(p); else toast("Tracez un rectangle plus grand autour du texte."); return; }
    onDone(rect);
  };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}

// ---------- cadre de manipulation directe du texte (façon Photoshop) ----------
const edRect = () => (S.ed.bg ? S.ed.bg.rect : S.ed.unit.bbox);
const setEdRect = (r) => { if (S.ed.bg) S.ed.bg.rect = r; else S.ed.unit.bbox = r; };
const clampSize = (s) => Math.max(3, Math.min(200, Math.round(s * 10) / 10));

function placeTextFrame() {
  const ed = S.ed;
  if (!ed || !ed.frame) return;
  const r = edRect(), z = S.zoom;
  const thPt = ed.ta ? (ed.ta.offsetHeight || ed.ta.scrollHeight || 0) / z : 0;
  const bottom = Math.max(r[3], r[1] + thPt);
  box(ed.frame, [r[0], r[1], r[2], bottom], 2);
}

function clearTextFrame() { if (S.ed && S.ed.frame) { S.ed.frame.remove(); S.ed.frame = null; } }

function mountTextFrame() {
  clearTextFrame();
  const ed = S.ed;
  const el = document.createElement("div");
  el.className = "sel text-frame";
  const grip = document.createElement("div");
  grip.className = "tf-grip"; grip.title = "Déplacer le texte"; grip.textContent = "✥";
  el.append(grip);
  ov.append(el);
  ed.frame = el;

  const begin = (e, mode) => {
    e.stopPropagation(); e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY;
    const rect0 = edRect().slice();
    const size0 = ed.st.size, w0 = Math.max(1, rect0[2] - rect0[0]);
    const MINW = 40;
    const move = (m) => {
      const dx = (m.clientX - x0) / S.zoom, dy = (m.clientY - y0) / S.zoom;
      let [a, b, c, d] = rect0;
      if (mode === "move") { a += dx; c += dx; b += dy; d += dy; }
      else {
        if (mode.includes("w")) a = rect0[0] + dx;
        if (mode.includes("e")) c = rect0[2] + dx;
        if (c - a < MINW) { if (mode.includes("w")) a = rect0[2] - MINW; else c = rect0[0] + MINW; }
        if (mode.length === 2) { // coins : met à l'échelle la police
          ed.st.size = clampSize(size0 * ((c - a) / w0));
          const ps = document.querySelector("#ps"); if (ps) ps.value = +ed.st.size.toFixed(1);
        }
      }
      a = Math.max(0, Math.min(S.size.w - 20, a));
      c = Math.max(a + 20, Math.min(S.size.w, c));
      b = Math.max(0, b);
      d = Math.max(b + 8, Math.min(S.size.h, d));
      setEdRect([a, b, c, d]);
      styleEditor();
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  grip.onpointerdown = (e) => begin(e, "move");
  for (const [mode, [fx, fy]] of Object.entries({ nw: [0, 0], ne: [1, 0], e: [1, .5], se: [1, 1], sw: [0, 1], w: [0, .5] })) {
    const h = document.createElement("i");
    Object.assign(h.style, { left: `calc(${fx * 100}% - 7px)`, top: `calc(${fy * 100}% - 7px)`, cursor: mode + "-resize" });
    h.onpointerdown = (e) => begin(e, mode);
    el.append(h);
  }
  placeTextFrame();
}

/** Contenu de l'éditeur : le paragraphe avec ses mots en gras ou en italique. */
function unitHtml(unit) {
  const base = unit.style.origFont;
  if (!unit.runs) return esc(unit.paras.join("\n"));
  return unit.runs.map((p) => p.map((r) => (!r.font || r.font === base) ? esc(r.t)
    : `<span data-font="${esc(r.font)}" style="font-weight:${r.bold ? 700 : 400};font-style:${r.italic ? "italic" : "normal"}">${esc(r.t)}</span>`).join("")).join("\n");
}

/** Lit l'éditeur : un tableau de passages {t, bold, italic, fontKey} par paragraphe. */
function getEditorRuns() {
  const ta = S.ed?.ta;
  if (!ta) return [];
  const st = S.ed.st, paras = [[]];
  let pendingBreak = false;
  const newLine = () => { paras.push([]); pendingBreak = false; };
  const push = (text, el) => {
    if (!text) return;
    if (pendingBreak && paras[paras.length - 1].length) newLine();
    pendingBreak = false;
    const cs = getComputedStyle(el);
    const bold = cs.fontWeight === "bold" || Number(cs.fontWeight) >= 600;
    const italic = cs.fontStyle !== "normal";
    const holder = el.closest("[data-font]");
    const fontKey = holder && ta.contains(holder) ? holder.dataset.font : (st.fontKey || null);
    text.replace(/\u00a0/g, " ").split("\n").forEach((part, i) => {
      if (i) newLine();
      if (!part) return;
      const p = paras[paras.length - 1], last = p[p.length - 1];
      if (last && last.bold === bold && last.italic === italic && last.fontKey === fontKey) last.t += part;
      else p.push({ t: part, bold, italic, fontKey });
    });
  };
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) push(child.nodeValue, child.parentElement);
      else if (child.nodeName === "BR") newLine();
      else if (child.nodeType === 1) {
        const block = /^(DIV|P|LI|H\d)$/.test(child.nodeName);
        if (block && paras[paras.length - 1].length) newLine();
        walk(child);
        if (block) pendingBreak = true;
      }
    }
  };
  walk(ta);
  while (paras.length > 1 && !paras[paras.length - 1].some((r) => r.t.trim())) paras.pop();
  const last = paras[paras.length - 1];
  if (last.length) last[last.length - 1].t = last[last.length - 1].t.replace(/\s+$/, "");
  return paras;
}

const runsText = (paras) => paras.map((p) => p.map((r) => r.t).join("")).join("\n").replace(/\s+$/, "");

/** Variante (gras, italique) de la même police du document, si elle existe. */
function siblingFont(name, bold, italic) {
  if (!name) return null;
  const base = fontBase(name);
  return (S.model?.fonts || []).find((f) => fontBase(f.name) === base && Boolean(f.bold) === Boolean(bold) && Boolean(f.italic) === Boolean(italic))?.name ?? null;
}

/** Vrai si des mots sont sélectionnés dans l'éditeur. */
function editorSelection() {
  const ta = S.ed?.ta, sel = window.getSelection();
  return Boolean(ta && sel && sel.rangeCount && !sel.isCollapsed && ta.contains(sel.anchorNode) && ta.contains(sel.focusNode));
}

function openEditor(unit, bg = null, at = null) {
  closeEditor();
  const st = { ...unit.style, align: unit.justify && unit.align === "left" ? "justify" : unit.align };
  st.fontKey = unit.isNew ? (unit.style.fontKey || null) : (unit.style.fontKey || unit.style.origFont || null);
  const baseSize = unit.style.size || 12;
  const basePitch = unit.pitch || baseSize * 1.2;
  st.underline = false; st.strike = false;
  st.leading = Math.max(0.8, Math.min(3, basePitch / baseSize));
  const startRect = (bg ? bg.rect : unit.bbox).slice();
  S.ed = { unit, st, bg, origRect: startRect };

  // --- contentEditable rich editor ---
  const ta = document.createElement("div");
  ta.id = "ed"; ta.className = "ce-editor";
  ta.contentEditable = "true"; ta.spellcheck = true;
  ta.setAttribute("data-placeholder", "Saisissez votre texte…");
  ta.setAttribute("role", "textbox"); ta.setAttribute("aria-multiline", "true");
  ta.innerHTML = unitHtml(unit);
  S.ed.ta = ta; ov.append(ta);
  styleEditor(); mountTextFrame(); mountTextToolbar(); renderPanel();
  S.ed.origHtml = ta.innerHTML; S.ed.origSt = JSON.stringify(st);
  ta.focus();
  // curseur à l'endroit cliqué (sinon à la fin)
  const sel = window.getSelection();
  let range = at && document.caretRangeFromPoint ? document.caretRangeFromPoint(at[0], at[1]) : null;
  if (!range || !ta.contains(range.startContainer)) { range = document.createRange(); range.selectNodeContents(ta); range.collapse(false); }
  sel.removeAllRanges(); sel.addRange(range);

  ta.oninput = () => { autosize(); updateCharCount(); };
  ta.onkeydown = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") { closeEditor(); renderPanel(); return; }
    if (e.key === "Enter" && mod) { e.preventDefault(); applyEditor(); return; }
    if (e.key === "Enter") { e.preventDefault(); document.execCommand("insertLineBreak"); autosize(); return; }
    // Rich text shortcuts
    if (mod && !e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === "b") { e.preventDefault(); toggleFlag("bold", true); return; }
      if (k === "i") { e.preventDefault(); toggleFlag("italic", true); return; }
      if (k === "u") { e.preventDefault(); toggleFlag("underline", false); return; }
    }
    if (mod && e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === "x" || k === "s") { e.preventDefault(); toggleFlag("strike", false); return; }
    }
    // Tab key: insert tab spaces
    if (e.key === "Tab") {
      e.preventDefault();
      document.execCommand("insertText", false, "    ");
    }
  };
  // paste as plain text
  ta.addEventListener("paste", (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, text);
  });
  updateCharCount();
}

// ---------- barre de formatage flottante (façon Photoshop) ----------
function fontValue(st) { return st.fontKey ? "doc:" + st.fontKey : "fam:" + st.family; }

function applyFont(value) {
  const ed = S.ed; if (!ed) return;
  const docFonts = S.model?.fonts || [];
  if (value.startsWith("doc:")) {
    const name = value.slice(4), f = docFonts.find((x) => x.name === name);
    ed.st.fontKey = name;
    if (f) { ed.st.bold = f.bold; ed.st.italic = f.italic; ed.st.family = f.family; }
  } else if (value.startsWith("fam:")) { ed.st.fontKey = null; ed.st.family = value.slice(4); }
  styleEditor(); syncTextUI(); renderPanel();
}

function stylePatch(patch, rerender = false) {
  const ed = S.ed; if (!ed) return;
  Object.assign(ed.st, patch);
  styleEditor(); syncTextUI();
  if (rerender) renderPanel();
}

function toggleFlag(key, fontReset) {
  const ed = S.ed; if (!ed) return;
  // Des mots sélectionnés : seuls ces mots passent en gras / italique.
  if ((key === "bold" || key === "italic") && editorSelection()) {
    document.execCommand("styleWithCSS", false, true);
    document.execCommand(key);
    ed.ta.focus();
    return;
  }
  ed.st[key] = !ed.st[key];
  if (fontReset) ed.st.fontKey = siblingFont(ed.st.fontKey || ed.unit.style?.origFont, ed.st.bold, ed.st.italic);
  stylePatch({}, true);
}

function mountTextToolbar() {
  clearTextToolbar();
  const ed = S.ed; if (!ed) return;
  const docFonts = S.model?.fonts || [];
  const group = docFonts.length ? docFonts.map((f) => `<option value="doc:${esc(f.name)}">${esc(f.label)}</option>`).join("") : "";
  const fams = Object.entries(FAMILIES).map(([k, v]) => `<option value="fam:${k}">${v.label}</option>`).join("");
  const bar = document.createElement("div");
  bar.className = "fmt-bar";
  bar.innerHTML = `
    <div class="fb-group">
      <select class="fb-font" title="Police">${group ? `<optgroup label="Document">${group}</optgroup>` : ""}<optgroup label="Substitution">${fams}</optgroup></select>
      <input class="fb-size" type="number" min="3" max="200" step="0.5" title="Taille (pt)">
    </div>
    <div class="fb-sep"></div>
    <div class="fb-group">
      <button data-st="bold" title="Gras (Ctrl+B)"><b>G</b></button>
      <button data-st="italic" title="Italique (Ctrl+I)"><i>I</i></button>
      <button data-st="underline" title="Souligné (Ctrl+U)"><u>U</u></button>
      <button data-st="strike" title="Barré (Ctrl+Maj+S)"><s>S</s></button>
    </div>
    <div class="fb-sep"></div>
    <div class="fb-group">
      <input class="fb-color" type="color" title="Couleur du texte">
    </div>
    <div class="fb-sep"></div>
    <div class="fb-group">
      <button data-al="left" title="Aligner à gauche">⟸</button>
      <button data-al="center" title="Centrer">↔</button>
      <button data-al="right" title="Aligner à droite">⟹</button>
      <button data-al="justify" title="Justifier">☰</button>
    </div>
    <div class="fb-sep"></div>
    <div class="fb-group">
      <input class="fb-lead" type="number" min="0.8" max="3" step="0.05" title="Interligne (×)">
    </div>
    <span class="fb-char-count" title="Nombre de caractères">0</span>`;
  ov.append(bar);
  ed.bar = bar;
  bar.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); }); // garde la sélection
  bar.querySelector(".fb-font").onchange = (e) => applyFont(e.target.value);
  const sz = bar.querySelector(".fb-size");
  sz.oninput = (e) => stylePatch({ size: Math.max(3, Math.min(200, +e.target.value || S.ed.st.size)) });
  const ld = bar.querySelector(".fb-lead");
  ld.oninput = (e) => stylePatch({ leading: Math.max(0.8, Math.min(3, +e.target.value || S.ed.st.leading)) });
  bar.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => toggleFlag(b.dataset.st, b.dataset.st === "bold" || b.dataset.st === "italic"));
  bar.querySelector(".fb-color").oninput = (e) => stylePatch({ color: unhex(e.target.value) });
  bar.querySelectorAll("[data-al]").forEach((b) => b.onclick = () => stylePatch({ align: b.dataset.al }));
  syncTextUI();
  placeTextToolbar();
  updateCharCount();
}

function clearTextToolbar() { if (S.ed && S.ed.bar) { S.ed.bar.remove(); S.ed.bar = null; } }

function placeTextToolbar() {
  const ed = S.ed; if (!ed || !ed.bar) return;
  const r = edRect(), z = S.zoom;
  const cx = (r[0] + r[2]) / 2 * z, top = r[1] * z;
  const taH = ed.ta ? ed.ta.offsetHeight : 0;
  const barH = ed.bar.offsetHeight || 36;
  let y = top - barH - 34; // au-dessus de la poignée ✥
  if (y < 2) y = top + Math.max(r[3] * z, taH) + 12; // sinon sous le texte
  ed.bar.style.left = cx + "px";
  ed.bar.style.top = y + "px";
}

function syncTextUI() {
  const ed = S.ed; if (!ed) return;
  const st = ed.st;
  const fv = fontValue(st);
  if (ed.bar) {
    const fs = ed.bar.querySelector(".fb-font"); if (fs && fs.value !== fv) fs.value = fv;
    const sz = ed.bar.querySelector(".fb-size"); if (sz && document.activeElement !== sz) sz.value = +st.size.toFixed(1);
    const ld = ed.bar.querySelector(".fb-lead"); if (ld && document.activeElement !== ld) ld.value = +st.leading.toFixed(2);
    const col = ed.bar.querySelector(".fb-color"); if (col) col.value = hex(st.color);
    ed.bar.querySelectorAll("[data-st]").forEach((b) => b.classList.toggle("on", !!st[b.dataset.st]));
    ed.bar.querySelectorAll("[data-al]").forEach((b) => b.classList.toggle("on", st.align === b.dataset.al));
  }
  const pf = $("#pf"); if (pf && pf.value !== fv) pf.value = fv;
  const ps = $("#ps"); if (ps && document.activeElement !== ps) ps.value = +st.size.toFixed(1);
  const pc = $("#pc"); if (pc) pc.value = hex(st.color);
  const pl = $("#pl"); if (pl && document.activeElement !== pl) pl.value = +st.leading.toFixed(2);
  [["#pB", "bold"], ["#pI", "italic"], ["#pU", "underline"], ["#pS", "strike"]].forEach(([sel, key]) => { const el = $(sel); if (el) el.classList.toggle("on", !!st[key]); });
  panel.querySelectorAll("[data-al]").forEach((b) => b.classList.toggle("on", st.align === b.dataset.al));
}

function updateCharCount() {
  const ed = S.ed; if (!ed || !ed.bar) return;
  const counter = ed.bar.querySelector(".fb-char-count");
  if (!counter) return;
  const text = getEditorText();
  counter.textContent = text.length.toString();
  counter.title = `${text.length} caractère${text.length !== 1 ? "s" : ""}`;
}

/** Extracts plain text from the contentEditable or textarea */
function getEditorText() {
  const ta = S.ed?.ta;
  if (!ta) return "";
  if (ta.tagName === "TEXTAREA") return ta.value;
  // contentEditable: extract text, preserving line breaks
  return ta.innerText || ta.textContent || "";
}

/** Sets text content into the editor element */
function setEditorText(text) {
  const ta = S.ed?.ta;
  if (!ta) return;
  if (ta.tagName === "TEXTAREA") { ta.value = text; }
  else { ta.textContent = text; }
}

function fontCss(st) {
  const docFont = st.fontKey ? (S.model?.fonts || []).find((f) => f.name === st.fontKey) : null;
  const named = st.fontKey ? guessFamily(st.fontKey) : null; // Calibri/Carlito, Arial Black… : le nom fait foi, pas le drapeau « serif » de la police
  if (docFont && (named === "carlito" || named === "arialblack")) return FAMILIES[named].css;
  if (docFont) return docFont.mono ? FAMILIES.mono.css : docFont.serif ? FAMILIES.serif.css : FAMILIES.sans.css;
  return FAMILIES[st.family]?.css || FAMILIES.serif.css;
}

function styleEditor() {
  const { unit, st, bg, ta } = S.ed, z = S.zoom;
  const b = bg ? bg.rect : unit.bbox;
  const bgc = bg ? bg.color : sampleBg(unit.bbox);
  const wPt = Math.max(40, b[2] - b[0]);
  Object.assign(ta.style, {
    left: b[0] * z - 3 + "px", top: b[1] * z - 3 + "px", width: wPt * z + 6 + "px",
    minHeight: (b[3] - b[1]) * z + 6 + "px",
    fontFamily: fontCss(st), fontSize: st.size * z + "px",
    lineHeight: (st.size * st.leading) * z + "px",
    fontWeight: st.bold ? 700 : 400, fontStyle: st.italic ? "italic" : "normal",
    textDecoration: `${st.underline ? "underline " : ""}${st.strike ? "line-through" : ""}`.trim() || "none",
    color: hex(st.color), textAlign: st.align === "justify" ? "justify" : (st.align === "left" && unit.justify ? "justify" : st.align),
    background: hex(bgc),
  });
  autosize();
  placeTextFrame();
  placeTextToolbar();
}
function autosize() {
  const ta = S.ed.ta;
  if (ta.tagName === "TEXTAREA") { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; }
  else { ta.style.height = "auto"; ta.style.height = Math.max(ta.scrollHeight, 20) + 2 + "px"; }
}
function editorChanged() {
  const ed = S.ed;
  if (!ed) return false;
  if (ed.unit.isNew) return Boolean(ed.ta.innerText.trim());
  return ed.ta.innerHTML !== ed.origHtml || JSON.stringify(ed.st) !== ed.origSt || (!ed.bg && !close4(ed.unit.bbox, ed.origRect));
}
function closeEditor() {
  if (S.ed) {
    S.ed.ta.remove();
    clearTextToolbar(); clearTextFrame();
    S.ed = null;
  }
}

async function applyEditor() {
  const ed = S.ed;
  const { unit, st, bg } = ed;
  const runs = getEditorRuns(), text = runsText(runs), page = S.page;
  const rect = edRect();
  const origRect = ed.origRect;
  const opts = {
    text, family: st.family, size: st.size, color: st.color, bold: st.bold, italic: st.italic, align: st.align === "justify" ? "left" : st.align,
    underline: !!st.underline, strike: !!st.strike,
    pitch: st.size * st.leading,
    fontKey: st.fontKey || null,
    justify: st.align === "justify",
    runs,
  };
  closeEditor();
  let result = null, reflow = null;
  const ok = await commit(async () => {
    if (bg) {
      engine.fillRect(page, rect, bg.color);
      if (text.trim()) result = await engine.drawRich(page, { x: rect[0] + 1, y: rect[1] + st.size * 0.9, width: Math.max(20, rect[2] - rect[0] - 2), justify: false, ...opts });
    } else if (unit.isNew) {
      const w = Math.max(40, Math.min(rect[2] - rect[0], S.size.w - rect[0] - 5));
      if (text.trim()) result = await engine.drawRich(page, { x: rect[0], y: rect[1] + st.size * 0.85, width: w, ...opts });
    } else if (!close4(unit.bbox, origRect)) {
      result = await engine.placeText(page, unit, unit.bbox, opts); // déplacé/redimensionné
    } else {
      // Le paragraphe change de nombre de lignes : la suite de la colonne monte ou descend.
      let dy = 0;
      if (text.trim() && unit.multi && unit.paras.length === 1) {
        dy = ((await engine.measureText(page, unit, opts)) - (unit.lines?.length || 0)) * opts.pitch;
      }
      const flow = dy ? followersOf(unit) : null;
      if (flow && flow.chain.length && (dy < 0 || flow.bottom + dy <= flow.limit)) {
        if (dy > 0) for (const v of [...flow.chain].reverse()) await engine.shiftText(page, v, dy);
        result = await engine.replaceText(page, unit, opts);
        if (dy < 0) for (const v of flow.chain) await engine.shiftText(page, v, dy);
        reflow = { moved: flow.chain.length, dy };
      } else {
        result = await engine.replaceText(page, unit, opts);
        if (flow && dy > 0 && (flow.chain.length || unit.bbox[3] + dy > flow.limit)) reflow = { overflow: Math.round(dy / opts.pitch) };
      }
    }
  });
  if (!ok) return;
  if (reflow?.overflow) {
    const n = reflow.overflow;
    toast(`Le paragraphe prend ${n} ligne${n > 1 ? "s" : ""} de plus et la page n’a plus de place : il chevauche la suite. Raccourcissez-le, réduisez la taille ou annulez.`);
  } else if (reflow?.moved) toast(`La suite de la colonne a été ${reflow.dy > 0 ? "descendue" : "remontée"} pour suivre le paragraphe.`);
  else if (result?.requested) toast(`Police d'origine sans les glyphes « ${result.missing.join(" ")} » : substitution appliquée.`);
  else if (result?.fidelity === "original") toast("Texte réécrit avec la police embarquée du document.");
}

/**
 * Paragraphes sous `unit` dans la même colonne, qui se suivent sans grand blanc.
 * S'arrête au premier élément séparé (numéro de page, image, texte plus petit…) : `limit` est son haut.
 */
function followersOf(unit) {
  const [ux0, , ux1] = unit.bbox;
  const overlap = (b) => Math.min(ux1, b[2]) - Math.max(ux0, b[0]);
  const below = [
    ...S.model.units.filter((v) => v.id !== unit.id).map((v) => ({ v, b: v.bbox })),
    ...S.model.images.map((im) => ({ img: im, b: im.bbox })),
  ].filter(({ b }) => overlap(b) > Math.min(ux1 - ux0, b[2] - b[0]) * 0.5 && b[1] >= unit.bbox[3] - 2)
    .sort((a, b) => a.b[1] - b.b[1]);
  const chain = []; let bottom = unit.bbox[3], stop = null;
  for (const e of below) {
    const separate = e.img || e.b[1] - bottom > unit.pitch * 2.5 || e.v.style.size < unit.style.size * 0.9
      || /^[\s\-–—.]*\d+[\s\-–—.]*$/.test(e.v.paras.join(" ")) || (e.v.align === "center" && !e.v.multi);
    if (separate) { stop = e; break; }
    chain.push(e.v); bottom = e.b[3];
  }
  return { chain, bottom, limit: stop ? stop.b[1] - 1 : S.size.h - 12 };
}

// ---------- panneau de droite ----------
function renderPanel() {
  if (S.ed) return panelText();
  if (S.sel) return panelImage();
  panelDoc();
}

function panelDoc() {
  if (!S.count) {
    panel.innerHTML = `<h2>Outils</h2><p>Ouvrez un PDF pour commencer. Le document reste sur cet appareil : aucune donnée n’est envoyée.</p>`;
    return;
  }
  const info = S.info || engine.documentInfo();
  const meta = S.metadata || info.metadata || {};
  const pm = S.pageMeta || { rotation: 0, annotations: 0, widgets: 0, links: 0, label: "" };
  const encrypted = info.encryption && info.encryption !== "None";
  const enter = (k, title, body) => `<details data-k="${k}" ${S.openSections.has(k) ? "open" : ""}><summary>${title}</summary><div class="body">${body}</div></details>`;
  const field = (id, label, value) => `<label for="${id}">${label}</label><input id="${id}" class="meta-in" type="text" value="${esc(value || "")}">`;

  const metaBody = `
    ${field("mt-title", "Titre", meta.title)}
    ${field("mt-author", "Auteur", meta.author)}
    ${field("mt-subject", "Sujet", meta.subject)}
    ${field("mt-keywords", "Mots-clés", meta.keywords)}
    <div class="stack"><button class="primary" id="mt-save">Enregistrer les métadonnées</button></div>
    <div class="save-note">Créé : ${esc(pdfDate(meta.creationDate))}<br>Modifié : ${esc(pdfDate(meta.modDate))}</div>`;

  const pageBody = `
    <div class="doc-line"><span>Page</span><b>${S.page + 1} / ${S.count}</b></div>
    <div class="doc-line"><span>Format</span><b>${Math.round(S.size.w)} × ${Math.round(S.size.h)} pt</b></div>
    <div class="doc-line"><span>Rotation</span><b>${pm.rotation}°</b></div>
    <div class="grid-actions">
      <button id="pg-rotl">↺ Pivoter −90°</button>
      <button id="pg-rotr">↻ Pivoter +90°</button>
      <button id="pg-dup">Dupliquer</button>
      <button class="danger" id="pg-del">Supprimer</button>
      <button id="pg-up" ${S.page === 0 ? "disabled" : ""}>Monter</button>
      <button id="pg-down" ${S.page >= S.count - 1 ? "disabled" : ""}>Descendre</button>
      <button class="wide" id="pg-ins">Insérer un PDF après cette page…</button>
      <button class="wide" id="pg-ext">Extraire cette page…</button>
      <button class="wide" id="pg-merge">Fusionner un PDF à la fin…</button>
    </div>`;

  const formBody = S.widgets.map((w) => {
    const id = `fw-${w.id}`;
    const dis = w.readOnly ? "disabled" : "";
    let control;
    if (w.type === "text") {
      control = w.multiline
        ? `<textarea id="${id}" data-w="${w.id}" class="meta-in" style="height:64px;padding:6px 8px" ${dis}>${esc(w.value)}</textarea>`
        : `<input id="${id}" data-w="${w.id}" class="meta-in" type="${w.password ? "password" : "text"}" value="${esc(w.value)}" ${dis}>`;
    } else if (w.type === "combobox" || w.type === "listbox") {
      const opts = (w.options || []).map((o) => `<option ${o === w.value ? "selected" : ""}>${esc(o)}</option>`).join("");
      control = `<select id="${id}" data-w="${w.id}" ${dis}>${opts}</select>`;
    } else if (w.type === "checkbox" || w.type === "radiobutton") {
      const on = w.value && w.value !== "Off";
      control = `<label style="font-weight:400;margin:0"><input id="${id}" data-w="${w.id}" type="checkbox" ${on ? "checked" : ""} ${dis}> ${on ? "Coché" : "Décoché"}</label>`;
    } else {
      control = `<div class="note" style="margin:0">${esc(w.value || `Champ non modifiable (${w.type})`)}</div>`;
    }
    return `<div class="fm-field"><div class="fm-head"><label for="${id}" translate="no">${esc(w.label || w.name)}</label><button type="button" class="tb" data-fdel="${w.id}" title="Supprimer ce champ" aria-label="Supprimer ce champ"><i data-i="trash-2" class="ic-sm"></i></button></div>${control}${w.readOnly ? '<div class="hint">Lecture seule</div>' : ""}</div>`;
  }).join("");

  const formsBody = S.widgets.length
    ? `${formBody}<div class="stack"><button class="primary" id="fm-apply">Appliquer les champs</button></div><div class="save-note">Les valeurs sont écrites dans les champs du formulaire, sans aplatir la page.</div>`
    : `<p style="margin:0">Aucun champ de formulaire sur cette page.</p>`;
  const FIELD_TYPES = [["text", "Texte"], ["multiline", "Paragraphe"], ["checkbox", "Case à cocher"]];
  const fieldNew = `<div class="annot-tools field-new">
    <p>Ajouter un champ à remplir</p>
    <div class="seg2" role="group" aria-label="Type de champ">${FIELD_TYPES.map(([k, l]) => `<button type="button" data-ft="${k}" aria-pressed="${S.fieldType === k}">${l}</button>`).join("")}</div>
    <input id="fn-name" class="meta-in" placeholder="Nom du champ (facultatif)" value="${esc(S.fieldName)}">
    <button class="wide" id="fn-draw"><i data-i="plus" class="ic-sm"></i>Tracer le champ sur la page</button>
  </div>`;

  const invBody = `
    <div class="chips">
      <span class="chip ${encrypted ? "ok" : ""}">${encrypted ? "Chiffrement conservé" : "Non chiffré"}</span>
      ${info.repaired ? '<span class="chip warn">Structure réparée à l’ouverture</span>' : ""}
      <span class="chip">${S.count} page${S.count > 1 ? "s" : ""}</span>
      <span class="chip">${info.bookmarks} signet${info.bookmarks > 1 ? "s" : ""}</span>
      <span class="chip">${info.layers} calque${info.layers > 1 ? "s" : ""}</span>
    </div>
    <div class="doc-line"><span>Pièces jointes</span><b>${info.attachments.length ? esc(info.attachments.join(", ")) : "Aucune"}</b></div>
    <div class="doc-line"><span>Annotations (page)</span><b>${pm.annotations}</b></div>
    <div class="doc-line"><span>Champs (page)</span><b>${pm.widgets}</b></div>
    <div class="doc-line"><span>Liens (page)</span><b>${pm.links}</b></div>
    <div class="doc-line"><span>Version PDF</span><b>${pdfVersion(info.version)}</b></div>
    <div class="doc-line"><span>Producteur</span><b>${esc(meta.producer || "—")}</b></div>
    <div class="doc-line"><span>Créateur</span><b>${esc(meta.creator || "—")}</b></div>
    <div class="save-note">L’export fidélité conserve les pièces jointes, signets, formulaires, annotations, images, calques, métadonnées et le chiffrement.</div>`;

  const expBody = `
    <div class="radio-row">
      <label><input type="radio" name="expmode" value="fidelity" ${S.exportMode === "fidelity" ? "checked" : ""}><span><b>Fidélité intégrale</b><small>Conserve tous les objets du fichier. Fichier plus volumineux.</small></span></label>
      <label><input type="radio" name="expmode" value="compact" ${S.exportMode === "compact" ? "checked" : ""}><span><b>Compact</b><small>Compacte une copie ; les objets inutilisés sont supprimés, les éléments référencés restent.</small></span></label>
      <label><input type="radio" name="expmode" value="reduced" ${S.exportMode === "reduced" ? "checked" : ""}><span><b>Allégé</b><small>Réduit les images pour un fichier léger, à envoyer par e-mail ou messagerie.</small></span></label>
    </div>
    ${S.exportMode === "reduced" ? `<label for="shrinkLevel">Allègement des images</label>
    <select id="shrinkLevel" class="meta-in"><option value="light" ${S.shrinkLevel === "light" ? "selected" : ""}>Léger · bonne qualité d’impression</option><option value="strong" ${S.shrinkLevel === "strong" ? "selected" : ""}>Fort · lecture à l’écran</option></select>
    <div class="doc-line" id="shrinkEst"><span>Taille finale</span><b>${esc(shrinkEstimate())}</b></div>` : ""}
    <div class="save-note">Fichier : ${esc(cleanBaseName(S.name))}${EXPORT_SUFFIX[S.exportMode] || "-modifie"}.pdf</div>`;

  const stampBody = `
    <label for="wm-text">Texte</label><input id="wm-text" class="meta-in" type="text" value="${esc(S.wmText)}" placeholder="CONFIDENTIEL">
    <label for="wm-op">Intensité</label>
    <select id="wm-op" class="meta-in"><option value="0.1" ${S.wmOpacity === "0.1" ? "selected" : ""}>Discrète</option><option value="0.18" ${S.wmOpacity === "0.18" ? "selected" : ""}>Moyenne</option><option value="0.3" ${S.wmOpacity === "0.3" ? "selected" : ""}>Marquée</option></select>
    <div class="radio-row">
      <label><input type="radio" name="wm-pages" value="all" ${S.wmPages !== "one" ? "checked" : ""}><span>Toutes les pages</span></label>
      <label><input type="radio" name="wm-pages" value="one" ${S.wmPages === "one" ? "checked" : ""}><span>Cette page seulement</span></label>
    </div>
    <div class="stack"><button class="primary" id="wm-apply">Ajouter le filigrane</button></div>
    <div class="save-note">Texte gris en diagonale, au centre de la page. « Annuler » le retire.</div>`;

  const tips = {
    select: "Cliquez sur un texte pour le modifier : déplacez-le avec la poignée ✥, redimensionnez avec les poignées, ou double-cliquez pour éditer. Cliquez sur une image pour la déplacer/redimensionner.",
    addtext: "Cliquez sur la page pour placer un bloc de texte, saisissez-le, puis déplacez-le (poignée ✥) ou redimensionnez-le (coins = taille de police).",
    addimage: "Choisissez une image, ou glissez-déposez un fichier image directement sur la page.",
    patch: "Tracez un rectangle sur le texte aplati dans l'image : l'éditeur s'ouvre avec le texte reconnu (OCR). Corrigez, ajustez le cadre, puis Appliquez.",
    annotate: "Surligner : tracez un rectangle sur les lignes à mettre en valeur. Note : cliquez à l’endroit voulu et écrivez votre remarque.",
  };
  const TYPE_LABEL = { Highlight: "Surlignage", Text: "Note", FreeText: "Texte libre", Underline: "Soulignement", StrikeOut: "Barré", Squiggly: "Ondulé", Ink: "Dessin", Square: "Rectangle", Circle: "Cercle", Line: "Ligne", Stamp: "Tampon", FileAttachment: "Pièce jointe", Popup: "Bulle" };
  const annotTools = S.tool === "annotate" ? `<div class="ocr-tools annot-tools">
    <div class="seg2" role="group" aria-label="Type d’annotation">
      <button type="button" data-am="highlight" aria-pressed="${S.annotMode === "highlight"}"><i data-i="highlighter" class="ic-sm"></i>Surligner</button>
      <button type="button" data-am="note" aria-pressed="${S.annotMode === "note"}"><i data-i="sticky-note" class="ic-sm"></i>Note</button>
    </div>
    <div class="swatches" role="group" aria-label="Couleur">${Object.entries(ANNOT_COLORS).map(([k, c]) => `<button type="button" data-ac="${k}" aria-pressed="${S.annotColor === k}" title="${ANNOT_NAMES[k]}" aria-label="${ANNOT_NAMES[k]}" style="background:rgb(${c.map((v) => Math.round(v * 255)).join(",")})"></button>`).join("")}</div>
    <p>Annotations de cette page</p>
    ${S.annots.filter((a) => a.type !== "Popup").length ? `<ul class="annot-list">${S.annots.filter((a) => a.type !== "Popup").map((a) => `<li><span><b>${esc(TYPE_LABEL[a.type] || a.type)}</b>${a.text ? `<small translate="no">${esc(a.text.slice(0, 80))}</small>` : ""}</span><button type="button" class="tb" data-adel="${a.id}" title="Supprimer" aria-label="Supprimer cette annotation"><i data-i="trash-2" class="ic-sm"></i></button></li>`).join("")}</ul>` : `<p>Aucune pour l’instant.</p>`}
  </div>` : "";
  const noText = S.model && !S.model.units.length && S.model.images.length
    ? `<div class="warn">Cette page ne contient pas de texte sélectionnable (image ou scan). Utilisez « Retoucher une image » pour modifier un texte à l’intérieur.</div>` : "";
  const ocrTools = S.tool === "patch" ? `<div class="ocr-tools"><p>Détectez les textes intégrés aux images sur cette page, puis cliquez sur une zone encadrée pour la modifier. Répétez sur chaque page du document.</p><label for="ocrPageLang">Langue du texte</label><select id="ocrPageLang"><option value="fra" ${S.ocrLang === "fra" ? "selected" : ""}>Français</option><option value="eng" ${S.ocrLang === "eng" ? "selected" : ""}>Anglais</option><option value="rus" ${S.ocrLang === "rus" ? "selected" : ""}>Russe</option></select><button class="wide primary" id="scanPageText">Détecter le texte de cette page</button>${S.ocrPage === S.page ? `<p>${S.ocrLines.length} zone${S.ocrLines.length === 1 ? "" : "s"} détectée${S.ocrLines.length === 1 ? "" : "s"}. Cliquez sur un encadré pour la retoucher.</p>` : ""}</div>` : "";

  panel.innerHTML = `<h2>Document</h2>
    <p>${S.count ? tips[S.tool] : ""}</p>${noText}${ocrTools}${annotTools}
    ${enter("meta", "Métadonnées", metaBody)}
    ${enter("pages", "Pages et formulaire", pageBody + formsBody + fieldNew)}
    ${enter("stamp", "Filigrane", stampBody)}
    ${enter("integrity", encrypted ? "Intégrité et chiffrement" : "Intégrité du document", invBody)}
    ${enter("export", "Export", expBody)}`;
  window.Atelier?.hydrateIcons?.(panel);

  panel.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) S.openSections.add(d.dataset.k); else S.openSections.delete(d.dataset.k);
  }));
  panel.querySelectorAll('[name="expmode"]').forEach((r) => r.onchange = () => { S.exportMode = r.value; panelDoc(); });
  if ($("#shrinkLevel")) $("#shrinkLevel").onchange = (e) => { S.shrinkLevel = e.target.value; panelDoc(); };
  panel.querySelectorAll("[data-am]").forEach((b) => b.onclick = () => { S.annotMode = b.dataset.am; S.notePending = null; drawOverlay(); updateChrome(); panelDoc(); });
  panel.querySelectorAll("[data-ac]").forEach((b) => b.onclick = () => { S.annotColor = b.dataset.ac; panelDoc(); });
  panel.querySelectorAll("[data-adel]").forEach((b) => b.onclick = async () => {
    if (await commit(() => engine.deleteAnnotation(S.page, Number(b.dataset.adel)))) toast("Annotation supprimée.");
  });
  $("#wm-text").oninput = (e) => { S.wmText = e.target.value; };
  $("#wm-op").onchange = (e) => { S.wmOpacity = e.target.value; };
  panel.querySelectorAll('[name="wm-pages"]').forEach((r) => r.onchange = () => { S.wmPages = r.value; });
  $("#wm-apply").onclick = async () => {
    const text = $("#wm-text").value.trim();
    if (!text) { toast("Saisissez le texte du filigrane."); return $("#wm-text").focus(); }
    const pages = S.wmPages === "one" ? [S.page] : Array.from({ length: S.count }, (_, i) => i);
    if (await commit(() => engine.watermark({ text, pages, opacity: Number(S.wmOpacity) || 0.18 }))) {
      toast(pages.length > 1 ? `Filigrane ajouté sur ${pages.length} pages.` : "Filigrane ajouté sur cette page.");
    }
  };
  if (S.tool === "patch" && $("#scanPageText")) {
    $("#ocrPageLang").onchange = (e) => { S.ocrLang = e.target.value; };
    $("#scanPageText").onclick = scanPageText;
  }

  $("#mt-save").onclick = async () => {
    const values = {
      title: $("#mt-title").value, author: $("#mt-author").value,
      subject: $("#mt-subject").value, keywords: $("#mt-keywords").value,
    };
    if (await commit(() => engine.setMetadata(values))) toast("Métadonnées enregistrées.");
  };

  $("#pg-rotl").onclick = async () => { if (await commit(() => engine.rotatePage(S.page, -90))) toast("Page pivotée."); };
  $("#pg-rotr").onclick = async () => { if (await commit(() => engine.rotatePage(S.page, 90))) toast("Page pivotée."); };
  $("#pg-dup").onclick = async () => {
    if (await commit(() => { S.count = engine.duplicatePage(S.page); S.page = Math.min(S.page + 1, S.count - 1); })) toast("Page dupliquée.");
  };
  $("#pg-del").onclick = async () => {
    if (S.count <= 1) return toast("Un PDF doit conserver au moins une page.");
    if (!confirm(`Supprimer la page ${S.page + 1} ? L’action est réversible avec Annuler.`)) return;
    if (await commit(() => engine.deletePage(S.page))) toast("Page supprimée. Utilisez Annuler pour revenir en arrière.");
  };
  $("#pg-up").onclick = async () => {
    if (S.page <= 0) return;
    if (await commit(() => { engine.movePage(S.page, S.page - 1); S.page--; })) toast("Page déplacée.");
  };
  $("#pg-down").onclick = async () => {
    if (S.page >= S.count - 1) return;
    if (await commit(() => { engine.movePage(S.page, S.page + 1); S.page++; })) toast("Page déplacée.");
  };
  $("#pg-ins").onclick = async () => {
    try {
      const bytes = await pickPdfBytes(); if (!bytes) return;
      if (await commit(() => { const r = engine.insertPages(bytes, S.page + 1); S.count = r.count; S.page = r.at; })) toast("PDF inséré.");
    } catch (e) { toast(e.message || "PDF non lisible."); }
  };
  $("#pg-merge").onclick = async () => {
    try {
      const bytes = await pickPdfBytes(); if (!bytes) return;
      if (await commit(() => { const r = engine.insertPages(bytes, engine.pageCount()); S.count = r.count; })) toast("PDF fusionné à la fin.");
    } catch (e) { toast(e.message || "PDF non lisible."); }
  };
  $("#pg-ext").onclick = () => {
    try {
      const bytes = engine.extractPages([S.page]);
      downloadBytes(bytes, `${cleanBaseName(S.name)}-page-${S.page + 1}.pdf`);
      toast("Page extraite localement.");
    } catch (e) { toast(e.message || "Extraction impossible."); }
  };

  panel.querySelectorAll("[data-ft]").forEach((b) => b.onclick = () => { S.fieldType = b.dataset.ft; panel.querySelectorAll("[data-ft]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); });
  if ($("#fn-name")) $("#fn-name").oninput = (e) => { S.fieldName = e.target.value; };
  if ($("#fn-draw")) $("#fn-draw").onclick = () => {
    S.fieldPending = true; S.sel = null; closeEditor(); drawOverlay(); ov.classList.add("t-field");
    toast(S.fieldType === "checkbox" ? "Cliquez sur la page pour placer la case (Échap pour annuler)." : "Tracez le champ sur la page (Échap pour annuler).");
  };
  panel.querySelectorAll("[data-fdel]").forEach((b) => b.onclick = async () => {
    if (await commit(() => engine.deleteField(S.page, Number(b.dataset.fdel)))) toast("Champ supprimé.");
  });
  if ($("#fm-apply")) $("#fm-apply").onclick = async () => {
    const values = [];
    for (const w of S.widgets) {
      const el = panel.querySelector(`[data-w="${w.id}"]`);
      if (!el || w.readOnly) continue;
      values.push([w.id, (w.type === "checkbox" || w.type === "radiobutton") ? el.checked : el.value]);
    }
    if (await commit(() => { for (const [id, v] of values) engine.setWidget(S.page, id, v); })) toast("Champs du formulaire mis à jour.");
  };
}

async function scanPageText() {
  if (!S.count || S.busy) return;
  const page = S.page;
  setBusy(true, `Reconnaissance du texte de la page ${page + 1}…`);
  try {
    const rendered = engine.render(page, safeRenderScale(S.size, 4));
    const canvas = document.createElement("canvas"); canvas.width = rendered.width; canvas.height = rendered.height;
    canvas.getContext("2d").putImageData(new ImageData(rendered.pixels, rendered.width, rendered.height), 0, 0);
    const { lines } = await recognizeLines(canvas, S.ocrLang);
    if (S.page !== page) return;
    S.ocrLines = lines.map((line) => ({ ...line, rect: [
      line.bbox[0] / rendered.width * S.size.w, line.bbox[1] / rendered.height * S.size.h,
      line.bbox[2] / rendered.width * S.size.w, line.bbox[3] / rendered.height * S.size.h,
    ] }));
    S.ocrPage = page;
    drawOverlay(); renderPanel();
    toast(S.ocrLines.length ? `${S.ocrLines.length} zone${S.ocrLines.length === 1 ? "" : "s"} détectée${S.ocrLines.length === 1 ? "" : "s"}. Cliquez sur un encadré pour la retoucher.` : "Aucun texte détecté sur cette page.");
  } catch (e) {
    console.error("Échec OCR page :", e); toast("La détection a échoué. Vous pouvez toujours tracer une zone manuellement.");
  } finally { setBusy(false); }
}

function panelText() {
  const { unit, st, bg } = S.ed;
  const docFonts = S.model?.fonts || [];
  const group = docFonts.length
    ? docFonts.map((f) => `<option value="doc:${esc(f.name)}" ${st.fontKey === f.name ? "selected" : ""}>${esc(f.label)}${f.bold ? " · gras" : ""}${f.italic ? " · italique" : ""}</option>`).join("")
    : `<option value="" disabled>Aucune police du document détectée</option>`;
  const fams = Object.entries(FAMILIES).map(([k, v]) => `<option value="fam:${k}" ${!st.fontKey && st.family === k ? "selected" : ""}>${v.label}</option>`).join("");
  const usingOriginal = Boolean(st.fontKey);
  panel.innerHTML = `<h2>${bg ? "Texte sur l'image" : unit.isNew ? "Nouveau texte" : "Modifier le texte"}</h2>
  ${unit.mixed ? `<div class="warn">Cette ligne mélange des tailles ou des couleurs différentes. Elles seront unifiées.</div>` : ""}
  ${!bg ? `<div class="note">Pour mettre des mots en gras ou en italique, sélectionnez-les puis G ou I. Sans sélection, G et I s'appliquent à tout le texte.</div>` : ""}
  <label>Police</label><select id="pf"><optgroup label="Polices du document (fidélité)">${group}</optgroup><optgroup label="Substitution">${fams}</optgroup></select>
  ${unit.style.origFont ? `<div class="note">Police d'origine : ${esc(unit.style.origFont.replace(/^[A-Z]{6}\+/, ""))}${usingOriginal ? " — réutilisée à l’identique." : " — remplacée par une police de substitution."}</div>` : ""}
  <div class="row"><div><label>Taille (pt)</label><input id="ps" type="number" min="3" max="200" step="0.5" value="${+st.size.toFixed(1)}"></div>
  <div><label>Couleur</label><input id="pc" type="color" value="${hex(st.color)}"></div></div>
  <div class="row" style="margin-top:8px"><div><label>Interligne (×)</label><input id="pl" type="number" min="0.8" max="3" step="0.05" value="${+st.leading.toFixed(2)}"></div></div>
  ${bg ? `<label>Couleur du fond (masque)</label><input id="pb" type="color" value="${hex(bg.color)}">
  <div class="row" style="margin-top:10px"><div><label>Langue de reconnaissance</label><select id="poml"><option value="fra" ${S.ocrLang === "fra" ? "selected" : ""}>Français</option><option value="eng" ${S.ocrLang === "eng" ? "selected" : ""}>Anglais</option><option value="rus" ${S.ocrLang === "rus" ? "selected" : ""}>Russe</option></select></div>
  <div style="display:flex;align-items:flex-end"><button class="wide" id="pomr" title="Relancer la reconnaissance optique de la zone">↻ Reconnaître (OCR)</button></div></div>` : ""}
  <div class="row" style="margin-top:10px"><button id="pB" class="${st.bold ? "on" : ""}" title="Gras (substitution)"><b>G</b></button><button id="pI" class="${st.italic ? "on" : ""}" title="Italique (substitution)"><i>I</i></button>
  <button id="pU" class="${st.underline ? "on" : ""}" title="Souligné"><u>U</u></button><button id="pS" class="${st.strike ? "on" : ""}" title="Barré"><s>S</s></button>
  <button data-al="left" class="${st.align === "left" ? "on" : ""}">⟸</button><button data-al="center" class="${st.align === "center" ? "on" : ""}">↔</button><button data-al="right" class="${st.align === "right" ? "on" : ""}">⟹</button><button data-al="justify" class="${st.align === "justify" ? "on" : ""}" title="Justifier">☰</button></div>
  <div class="stack"><button id="openBigText">Ouvrir l’éditeur grand format</button><button class="primary" id="pa">Appliquer (Ctrl+Entrée)</button><button id="px">Annuler (Échap)</button>
  ${!unit.isNew && !bg ? `<button class="danger" id="pd">Supprimer ce texte</button>` : ""}</div>
  <div class="note">Les retours à la ligne sont recalculés automatiquement ; une ligne vide sépare deux paragraphes.</div>`;

  $("#pf").onchange = (e) => applyFont(e.target.value);
  $("#ps").oninput = (e) => stylePatch({ size: Math.max(3, Math.min(200, +e.target.value || S.ed.st.size)) });
  $("#pc").oninput = (e) => stylePatch({ color: unhex(e.target.value) });
  $("#pl").oninput = (e) => stylePatch({ leading: Math.max(0.8, Math.min(3, +e.target.value || S.ed.st.leading)) });
  if (bg) $("#pb").oninput = (e) => { bg.color = unhex(e.target.value); styleEditor(); syncTextUI(); };
  if (bg) {
    $("#poml").onchange = (e) => { S.ocrLang = e.target.value; };
    $("#pomr").onclick = () => {
      const token = S.ed;
      toast("Reconnaissance du texte en cours…");
      ocrInto(bg.rect, token);
    };
  }
  $("#openBigText").onclick = openFullComposer;
  for (const id of ["#pB", "#pI"]) $(id).onmousedown = (e) => e.preventDefault(); // garde la sélection
  $("#pB").onclick = () => toggleFlag("bold", true);
  $("#pI").onclick = () => toggleFlag("italic", true);
  $("#pU").onclick = () => toggleFlag("underline", false);
  $("#pS").onclick = () => toggleFlag("strike", false);
  panel.querySelectorAll("[data-al]").forEach((b) => b.onclick = () => stylePatch({ align: b.dataset.al }));
  $("#pa").onclick = applyEditor;
  $("#px").onclick = () => { closeEditor(); renderPanel(); };
  if ($("#pd")) $("#pd").onclick = () => { setEditorText(""); applyEditor(); };
  syncTextUI();
}

function openFullComposer() {
  const dlg = $("#fullTextDlg"), sheet = $("#ftContent");
  const linked = Boolean(S.ed);
  const st = linked ? { ...S.ed.st } : { family: "sans", size: 14, color: [0.09, 0.13, 0.18], bold: false, italic: false, underline: false, strike: false, align: "left", leading: 1.2 };
  const text = linked ? getEditorText() : "";
  const setColor = (hexColor) => unhex(hexColor);
  const selectedLineTransform = (fn) => {
    const value = sheet.innerText || "";
    sheet.textContent = fn(value);
  };
  const updateStats = () => {
    const value = sheet.innerText || "", words = value.trim() ? value.trim().split(/\s+/).length : 0;
    $("#ftStats").textContent = `${words} mot${words === 1 ? "" : "s"} · ${value.length} caractère${value.length === 1 ? "" : "s"} · ${Math.max(1, value.split("\n").length)} ligne${value.split("\n").length === 1 ? "" : "s"}`;
  };
  const paint = () => {
    Object.assign(sheet.style, { fontFamily: fontCss(st), fontSize: `${st.size}px`, fontWeight: st.bold ? "700" : "400", fontStyle: st.italic ? "italic" : "normal", textDecoration: `${st.underline ? "underline " : ""}${st.strike ? "line-through" : ""}`.trim() || "none", color: hex(st.color), textAlign: st.align, lineHeight: String(st.leading) });
    $("#ftFont").value = `fam:${st.family}`; $("#ftSize").value = st.size; $("#ftColor").value = hex(st.color); $("#ftLeading").value = String(st.leading);
    $("#ftBold").classList.toggle("on", st.bold); $("#ftItalic").classList.toggle("on", st.italic); $("#ftUnderline").classList.toggle("on", st.underline); $("#ftStrike").classList.toggle("on", st.strike);
    document.querySelectorAll("[data-ftal]").forEach((b) => b.classList.toggle("on", b.dataset.ftal === st.align));
  };
  if (linked) sheet.innerHTML = S.ed.ta.innerHTML; else sheet.textContent = text;
  paint(); updateStats();
  sheet.oninput = updateStats;
  $("#ftStylePreset").value = "p";
  $("#ftStylePreset").onchange = (e) => {
    const presets = { p: [12, false, false], h1: [24, true, false], h2: [18, true, false], h3: [14, true, false], quote: [12, false, true], lead: [14, false, false] };
    [st.size, st.bold, st.italic] = presets[e.target.value]; paint();
  };
  $("#ftFont").onchange = (e) => { st.fontKey = null; st.family = e.target.value.slice(4); paint(); };
  $("#ftSize").oninput = (e) => { st.size = Math.max(6, Math.min(144, Number(e.target.value) || 12)); paint(); };
  $("#ftLeading").onchange = (e) => { st.leading = Number(e.target.value) || 1.2; paint(); };
  $("#ftColor").oninput = (e) => { st.color = setColor(e.target.value); paint(); };
  $("#ftBold").onclick = () => { st.bold = !st.bold; if (st.bold) st.fontKey = null; paint(); };
  $("#ftItalic").onclick = () => { st.italic = !st.italic; if (st.italic) st.fontKey = null; paint(); };
  $("#ftUnderline").onclick = () => { st.underline = !st.underline; paint(); };
  $("#ftStrike").onclick = () => { st.strike = !st.strike; paint(); };
  document.querySelectorAll(".ft-color-swatch").forEach((b) => b.onclick = () => { st.color = setColor(b.dataset.c); paint(); });
  document.querySelectorAll("[data-ftal]").forEach((b) => b.onclick = () => { st.align = b.dataset.ftal; paint(); });
  $("#ftBulletList").onclick = () => { selectedLineTransform((v) => v.split("\n").map((line) => line.trim() ? `• ${line.replace(/^(?:•\s*|\d+[.)]\s*)/, "")}` : line).join("\n")); updateStats(); };
  $("#ftNumList").onclick = () => { selectedLineTransform((v) => v.split("\n").map((line, i) => line.trim() ? `${i + 1}. ${line.replace(/^(?:•\s*|\d+[.)]\s*)/, "")}` : line).join("\n")); updateStats(); };
  $("#ftCaseUpper").onclick = () => { selectedLineTransform((v) => v.toLocaleUpperCase()); updateStats(); };
  $("#ftCaseLower").onclick = () => { selectedLineTransform((v) => v.toLocaleLowerCase()); updateStats(); };
  $("#ftInsertDate").onclick = () => { sheet.focus(); document.execCommand("insertText", false, new Intl.DateTimeFormat("fr-FR").format(new Date())); updateStats(); };
  const close = () => { if (dlg.open) dlg.close(); };
  $("#ftClose").onclick = $("#ftCancel").onclick = close;
  $("#ftApplyBtn").textContent = linked ? "Appliquer au texte" : "Insérer sur la page";
  $("#ftApplyBtn").onclick = async () => {
    const value = sheet.innerText || sheet.textContent || "";
    if (!value.trim()) return toast("Saisissez du texte avant de l’appliquer.");
    close();
    if (!linked) {
      const unit = newUnit(Math.max(16, S.size.w * 0.12), S.size.h * 0.35);
      unit.width = S.size.w * 0.76; unit.bbox = [unit.x, unit.y - st.size, unit.x + unit.width, unit.y + st.size * 1.2]; unit.isNew = true;
      openEditor(unit);
    }
    if (linked) S.ed.ta.innerHTML = sheet.innerHTML; else setEditorText(value);
    Object.assign(S.ed.st, st);
    styleEditor(); syncTextUI(); autosize(); updateCharCount();
    await applyEditor();
  };
  $("#ftNewPageBtn").onclick = async () => {
    close();
    if (await commit(() => { const added = engine.addBlankPage(S.page + 1, Math.max(595, S.size.w), Math.max(842, S.size.h)); S.count = added.count; S.page = added.at; })) {
      const unit = newUnit(S.size.w * 0.12, S.size.h * 0.32); unit.width = S.size.w * 0.76; unit.bbox = [unit.x, unit.y - st.size, unit.x + unit.width, unit.y + st.size * 1.2];
      openEditor(unit); setEditorText(sheet.innerText || ""); Object.assign(S.ed.st, st); styleEditor(); syncTextUI();
    }
  };
  if (!dlg.open) dlg.showModal();
  sheet.focus();
}

function panelImage() {
  const im = S.sel, w = Math.round(im.bbox[2] - im.bbox[0]), h = Math.round(im.bbox[3] - im.bbox[1]);
  panel.innerHTML = `<h2>Image</h2><p>${w} × ${h} pt</p>
  <div class="note">Glissez directement l’image pour la déplacer. Tirez une poignée pour la redimensionner ; les coins gardent les proportions (Alt les libère). Les boutons de remplacement et de suppression sont aussi près du cadre.</div>
  <label>Remplacement</label>
  <select id="irfit"><option value="fill">Remplir la zone (même forme)</option><option value="contain">Ajuster (proportions, tout voir)</option></select>
  <div class="stack"><button class="primary" id="pr">Modifier un texte dans cette image</button><button id="ir">Remplacer l’image…</button><button class="danger" id="id">Supprimer l’image</button><button id="ix">Terminer</button></div>`;
  $("#pr").onclick = () => {
    S.sel = null; S.tool = "patch"; closeEditor(); updateChrome(); drawOverlay(); renderPanel();
    toast("Tracez un rectangle autour du texte, même dans l’image de droite.");
  };
  $("#ir").onclick = async () => {
    const f = await pickFile($("#fimg")); if (!f) return;
    try {
      const img = await toUsableImage(f);
      const [a, b, c, d] = im.bbox, bw = c - a, bh = d - b;
      let rect = [a, b, c, d]; // par défaut : remplit exactement l'emplacement d'origine (même forme)
      if ($("#irfit")?.value === "contain") {
        const k = Math.min(bw / img.w, bh / img.h);
        const rw = img.w * k, rh = img.h * k, rx = a + (bw - rw) / 2, ry = b + (bh - rh) / 2;
        rect = [rx, ry, rx + rw, ry + rh];
      }
      if (await commit(() => engine.replaceImage(S.page, im, S.model.images, img.bytes, rect))) toast("Image remplacée.");
    } catch (e) { toast("Image non lisible."); }
  };
  $("#id").onclick = () => { S.sel = null; commit(() => engine.deleteImage(S.page, im, S.model.images)); };
  $("#ix").onclick = () => { S.sel = null; drawOverlay(); renderPanel(); };
}

// ---------- import d'images (centre ou glisser-déposer) ----------
function clientToPage(cx, cy) { const r = ov.getBoundingClientRect(); return [(cx - r.left) / S.zoom, (cy - r.top) / S.zoom]; }
function imageRectAt(img, cx, cy) {
  const [px, py] = (cx === undefined) ? [S.size.w / 2, S.size.h / 2] : clientToPage(cx, cy);
  const w = Math.min(S.size.w * 0.4, img.w * 0.75), h = w * img.h / img.w;
  const x = Math.max(0, Math.min(S.size.w - w, px - w / 2));
  const y = Math.max(0, Math.min(S.size.h - h, py - h / 2));
  return [x, y, x + w, y + h];
}
async function addImageFile(file, cx, cy) {
  const img = await toUsableImage(file);
  const rect = imageRectAt(img, cx, cy);
  if (await commit(() => engine.addImage(S.page, img.bytes, rect))) {
    S.sel = S.model.images.find((i) => close4(i.bbox, rect)) || null;
    drawOverlay(); renderPanel();
    toast("Image ajoutée. Déplacez-la, tirez les poignées pour la redimensionner.");
    return true;
  }
  return false;
}

// ---------- outils ----------
document.querySelectorAll("#tools button").forEach((b) => b.onclick = async () => {
  if (!S.count) return toast("Ouvrez d'abord un PDF.");
  S.tool = b.dataset.tool; S.sel = null; S.notePending = null; S.fieldPending = false; ov.classList.remove("t-field"); closeEditor();
  if (S.tool === "addimage") {
    const f = await pickFile($("#fimg")); S.tool = "select";
    if (f) try { await addImageFile(f); } catch (e) { toast("Image non lisible."); }
    updateChrome(); drawOverlay(); renderPanel();
    return;
  }
  updateChrome(); drawOverlay(); renderPanel();
});
$("#btnOpenFullEditor").onclick = () => {
  if (!S.count) return toast("Ouvrez un PDF avant de saisir du texte.");
  openFullComposer();
};

const ptAt = (e) => { const r = ov.getBoundingClientRect(); return [(e.clientX - r.left) / S.zoom, (e.clientY - r.top) / S.zoom]; };
ov.addEventListener("pointerdown", (e) => {
  if (e.target.id === "ed" || e.target.closest(".ce-editor")) return; // clics dans l'éditeur en ligne
  if (S.fieldPending) {
    if (e.target !== ov) return;
    const place = async (rect) => {
      S.fieldPending = false; ov.classList.remove("t-field");
      let name = "";
      if (await commit(() => { name = engine.addField(S.page, rect, { type: S.fieldType, name: S.fieldName }); })) {
        S.fieldName = ""; toast(`Champ « ${name} » ajouté.`);
      }
    };
    startRubber(e, place, ([x, y]) => S.fieldType === "checkbox" ? place([x - 7, y - 7, x + 7, y + 7]) : toast("Tracez un rectangle de la taille du champ."));
    return;
  }
  if (S.tool === "patch") {
    // Ne démarrer un tracé que sur l'overlay nu (pas sur le cadre, les poignées ou la barre d'actions).
    if (e.target !== ov) return;
    startRubber(e, (rect) => applyPatchRect(rect)); // une seule étape : on ouvre directement l'éditeur (OCR)
    return;
  }
  if (S.tool === "annotate") {
    if (e.target !== ov) return;
    if (S.annotMode === "note") { e.preventDefault(); const [x, y] = ptAt(e); S.notePending = [x - 10, y - 10]; drawOverlay(); return; }
    startRubber(e, async (rect) => {
      const quads = engine.textQuads(S.page, rect);
      if (!quads.length) return toast("Aucun texte sélectionnable dans cette zone : tracez le rectangle sur des lignes de texte.");
      if (await commit(() => engine.addHighlight(S.page, quads, annotColor()))) toast("Passage surligné.");
    });
    return;
  }
  if (e.target !== ov && S.tool !== "addtext") return;
  if (S.tool === "select") {
    if (e.target === ov && (S.sel || S.ed)) {
      // Clic à côté : on garde ce qui a été tapé (Échap reste le moyen d'annuler).
      if (editorChanged()) { S.sel = null; applyEditor(); return; }
      S.sel = null; closeEditor(); drawOverlay(); renderPanel();
    }
    return;
  }
  if (e.target.id === "ed" || e.target.closest(".ce-editor")) return;
  e.preventDefault();
  const [x, y] = ptAt(e);
  if (S.tool === "addtext") {
    openEditor(newUnit(x, y + 10)); S.tool = "select"; updateChrome(); return;
  }
});

// Glisser-déposer une image directement sur la page.
const stageEl = $("#stage");
["dragenter", "dragover"].forEach((ev) => stageEl.addEventListener(ev, (e) => {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
  e.preventDefault(); stageEl.classList.add("dropzone");
}));
["dragleave", "dragend"].forEach((ev) => stageEl.addEventListener(ev, () => stageEl.classList.remove("dropzone")));
stageEl.addEventListener("drop", async (e) => {
  e.preventDefault(); stageEl.classList.remove("dropzone");
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  if (!S.count) return toast("Ouvrez d'abord un PDF.");
  if (!f.type.startsWith("image/")) return toast("Déposez un fichier image (PNG, JPEG…).");
  if (S.busy) return;
  try { await addImageFile(f, e.clientX, e.clientY); } catch (err) { toast("Image non lisible."); }
});

// ---------- navigation, zoom, clavier ----------
const go = (d) => { S.page = Math.max(0, Math.min(S.count - 1, S.page + d)); S.sel = null; refresh(); };
$("#prev").onclick = () => go(-1); $("#next").onclick = () => go(1);
const zoom = (f) => { S.zoom = Math.max(0.3, Math.min(4, S.zoom * f)); if (S.count) refresh(); };
$("#zin").onclick = () => zoom(1.2); $("#zout").onclick = () => zoom(1 / 1.2);
$("#fit").onclick = () => {
  if (!S.count) return;
  const available = Math.max(280, $("#stage").clientWidth - 72);
  S.zoom = Math.max(0.3, Math.min(2.4, available / S.size.w));
  refresh();
};
addEventListener("keydown", (e) => {
  if (S.busy) return;
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  const typing = Boolean(e.target?.isContentEditable || e.target?.closest(".ce-editor") || e.target?.matches(
    "textarea, select, input:not([type]), input[type='text'], input[type='number'], input[type='search'], input[type='email'], input[type='url'], input[type='tel'], input[type='password']",
  ));
  if (mod && key === "s") { e.preventDefault(); if (S.count) $("#save").click(); }
  else if (mod && key === "f" && S.count) { e.preventDefault(); openFind(); }
  else if (mod && !typing && (key === "z" || key === "y")) {
    e.preventDefault(); (key === "y" || e.shiftKey ? $("#redo") : $("#undo")).click();
  }
  else if (!typing && e.key === "PageUp") { e.preventDefault(); if (S.count) go(-1); }
  else if (!typing && e.key === "PageDown") { e.preventDefault(); if (S.count) go(1); }
  else if (!typing && e.key === "Home") { e.preventDefault(); if (S.count) { S.page = 0; refresh(); } }
  else if (!typing && e.key === "End") { e.preventDefault(); if (S.count) { S.page = S.count - 1; refresh(); } }
  else if (e.key === "Escape" && S.fieldPending) { S.fieldPending = false; ov.classList.remove("t-field"); toast("Ajout du champ annulé."); }
  else if (e.key === "Escape" && S.sel) { S.sel = null; drawOverlay(); renderPanel(); }
  else if (e.key === "Delete" && S.sel && !typing) $("#id")?.click();
});
addEventListener("beforeunload", (e) => {
  if (!hasUnsavedChanges()) return;
  e.preventDefault(); e.returnValue = "";
});

// ---------- démarrage ----------
renderPanel(); updateChrome();
$("#loading").remove();
openGuideFirstTime();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
