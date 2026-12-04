// PDF Studio pour Word — fenêtre de l'éditeur complet.
// PDF Studio (index.html) tourne tel quel dans un cadre : aucune de ses
// fonctions n'est retirée ni modifiée. Ce script se contente de
//  • lui donner le PDF envoyé par Word (comme un glisser-déposer) ;
//  • transmettre au panneau Word les fichiers que PDF Studio exporte
//    (PDF enregistré, recueil DOCX), en laissant le téléchargement normal.
import { sendFile, FileReceiver } from "./word-transfer.js";

const frame = document.getElementById("studio");
const receiver = new FileReceiver();
let officeReady = false;
let nativeDownloads = true; // faux dans Word de bureau (Mac, Windows)
let frameReady = false;
let queuedPdf = null;

function toast(html) {
  const box = document.getElementById("toast");
  document.getElementById("toastText").innerHTML = html;
  box.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove("show"), 5200);
}

const post = (message) => {
  if (officeReady) Office.context.ui.messageParent(JSON.stringify(message));
};

/**
 * Ouvre le PDF dans PDF Studio par son propre bouton « Ouvrir un PDF » : on
 * répond simplement à sa demande de fichier à la place du sélecteur. (Word sur
 * Mac ignore le fichier d'un glisser-déposer simulé ; ce chemin marche partout.)
 */
function giveToStudio({ bytes, name }, tries = 0) {
  if (!frameReady) { queuedPdf = { bytes, name }; return; }
  const w = frame.contentWindow;
  const d = w.document;
  const file = new w.File([bytes], name || "Document Word.pdf", { type: "application/pdf" });
  const input = d.getElementById("fpdf");
  const opener = d.getElementById("open");
  if (input && opener && typeof opener.onclick === "function") {
    input.click = function pick() {
      delete input.click;
      Object.defineProperty(input, "files", { configurable: true, get: () => [file] });
      try { if (typeof input.onchange === "function") input.onchange(new w.Event("change")); }
      finally { delete input.files; }
    };
    opener.click();
    if (Object.prototype.hasOwnProperty.call(input, "click")) delete input.click;
    return;
  }
  if (tries < 40) { setTimeout(() => giveToStudio({ bytes, name }, tries + 1), 250); return; }
  // Dernier recours : le même chemin qu'un glisser-déposer.
  const transfer = new w.DataTransfer();
  transfer.items.add(file);
  w.dispatchEvent(new w.DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
}

/** Observe les téléchargements de PDF Studio sans les empêcher. */
function watchDownloads() {
  const w = frame.contentWindow;
  const proto = w.HTMLAnchorElement.prototype;
  if (proto.__pdfStudioWord) return;
  // La politique de sécurité de PDF Studio interdit de relire un lien blob:
  // par le réseau : on garde donc l'objet Blob au moment où il est créé.
  const blobs = new Map();
  const create = w.URL.createObjectURL.bind(w.URL);
  const revoke = w.URL.revokeObjectURL.bind(w.URL);
  w.URL.createObjectURL = (obj) => { const url = create(obj); if (obj instanceof w.Blob) blobs.set(url, obj); return url; };
  w.URL.revokeObjectURL = (url) => { blobs.delete(url); return revoke(url); };
  const original = proto.click;
  proto.click = function click(...args) {
    try {
      const name = this.download || "";
      const blob = blobs.get(this.href || "");
      if (name && blob && /\.(pdf|docx)$/i.test(name) && officeReady) {
        forward(blob, name).catch((e) => toast(escapeHtml(e.message)));
        // Word de bureau ne sait pas télécharger : le lien remplacerait
        // l'éditeur par le fichier. Le fichier part donc seulement vers Word.
        if (!nativeDownloads) return undefined;
      }
    } catch (e) { console.warn("Word bridge", e); }
    return original.apply(this, args);
  };
  proto.__pdfStudioWord = true;
}

async function forward(blob, name) {
  if (!officeReady) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const kind = /\.docx$/i.test(name) ? "docx" : "pdf";
  const source = frame.contentWindow.document.getElementById("brochureDlg")?.open ? "brochure" : "studio";
  sendFile(post, kind, bytes, { name, source });
  toast(`Préparation de <b>${escapeHtml(name)}</b>…`);
}

/** Choix proposés par Word pour le fichier exporté, affichés ici même. */
function showChoices({ name, text, actions }) {
  const box = document.getElementById("choices");
  document.getElementById("choiceName").textContent = name || "";
  document.getElementById("choiceText").textContent = text || "";
  const row = document.getElementById("choiceActions");
  row.replaceChildren();
  actions.forEach(({ label, primary }, index) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label;
    if (primary) b.className = "primary";
    b.onclick = () => {
      row.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      setChoiceStatus("En cours…");
      post({ type: "choice", index });
    };
    row.append(b);
  });
  setChoiceStatus("");
  clearTimeout(toast.timer);
  document.getElementById("toast").classList.remove("show");
  box.hidden = false;
}

function setChoiceStatus(text, kind = "") {
  const el = document.getElementById("choiceStatus");
  el.textContent = text;
  el.className = kind;
}

function choiceDone({ ok, text, inWord }) {
  const row = document.getElementById("choiceActions");
  row.querySelectorAll("button").forEach((x) => { x.disabled = false; });
  setChoiceStatus(text || (ok ? "C’est fait." : "Échec."), ok ? "ok" : "err");
  if (ok && inWord) {
    // Le document Word est derrière cette fenêtre : proposer de la fermer.
    const b = document.createElement("button");
    b.type = "button"; b.className = "primary"; b.textContent = "Fermer et voir le document";
    b.onclick = () => post({ type: "close-editor" });
    row.replaceChildren(b);
  }
}

document.getElementById("choiceClose").onclick = () => { document.getElementById("choices").hidden = true; };

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Ouvre « Brochure d'impression » de PDF Studio avec le texte du document Word. */
function openBrochure(sermonText, tries = 0) {
  const api = frameReady && frame.contentWindow.pdfStudioBrochure;
  if (api) {
    api.open({ sermonText });
    toast("Le texte de ton document est dans <b>Brochure d’impression</b> : vérifie contacts et liste, puis « Préparer la brochure ».");
    return;
  }
  if (tries < 60) setTimeout(() => openBrochure(sermonText, tries + 1), 250);
  else toast("PDF Studio n’a pas pu ouvrir la brochure. Ferme la fenêtre et réessaie.");
}

// Dans Word sur Mac, une touche Échap que la page laisse passer ferme toute la
// fenêtre (et le travail en cours). PDF Studio s'en sert déjà pour annuler ou
// désélectionner : on garde ces usages et on empêche seulement la fermeture.
function holdEscape(e) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  e.preventDefault();
  const doc = e.target?.ownerDocument || document;
  const open = e.target?.closest?.("dialog[open]") || doc.querySelector("dialog[open]");
  if (open && open.dispatchEvent(new Event("cancel", { cancelable: true }))) open.close();
}
window.addEventListener("keydown", holdEscape);

frame.addEventListener("load", () => {
  frameReady = true;
  try { frame.contentWindow.addEventListener("keydown", holdEscape); } catch { /* autre origine */ }
  watchDownloads();
  if (queuedPdf) { const q = queuedPdf; queuedPdf = null; giveToStudio(q); }
});

let heard = false, readyTimer = null;
function onParentMessage(arg) {
  heard = true; clearInterval(readyTimer);
  let message;
  try { message = JSON.parse(arg.message); } catch { return; }
  if (message.type === "hello") return; // le panneau a entendu « ready »
  if (message.type === "choices") { showChoices(message); return; }
  if (message.type === "choice-done") { choiceDone(message); return; }
  let file;
  try { file = receiver.handle(message); } catch (e) { toast(escapeHtml(e.message)); return; }
  if (file && !file.pending && file.kind === "brochure") {
    openBrochure(new TextDecoder().decode(file.bytes));
    return;
  }
  if (file && !file.pending && file.kind === "pdf") {
    giveToStudio({ bytes: file.bytes, name: file.meta.name });
    toast("Ton document Word est ouvert dans PDF Studio.");
  }
}

if (window.Office) {
  Office.onReady(() => {
    if (!Office.context?.ui?.messageParent) return; // page ouverte hors de Word
    officeReady = true;
    nativeDownloads = Office.context.diagnostics?.platform === "OfficeOnline";
    Office.context.ui.addHandlerAsync(Office.EventType.DialogParentMessageReceived, onParentMessage, () => {
      // Le premier « ready » peut partir avant que le panneau n'écoute (fenêtre
      // ouverte depuis le cache) : on le répète jusqu'à la première réponse.
      post({ type: "ready" });
      let tries = 0;
      readyTimer = setInterval(() => { if (heard || ++tries > 20) clearInterval(readyTimer); else post({ type: "ready" }); }, 1000);
    });
  });
}

window.pdfStudioWordEditor = { giveToStudio, openBrochure, receiver };
