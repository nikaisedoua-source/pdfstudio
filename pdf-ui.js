// Liaisons de l'interface Atelier v2 avec les fonctions existantes de PDF Studio.
// Aucune logique métier ici : chaque entrée de menu ou de la palette clique le bouton d'origine.

const $ = (s) => document.querySelector(s);
const A = window.Atelier;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// Raccourci affiché selon le système.
if (!isMac) document.querySelectorAll(".kbd-mod").forEach((k) => { k.textContent = "Ctrl"; });

// [data-click="id"] : relais vers le bouton d'origine (menus Plus, Exporter, accueil).
document.addEventListener("click", (event) => {
  const relay = event.target.closest?.("[data-click]");
  if (!relay) return;
  const target = document.getElementById(relay.dataset.click);
  if (target && !target.disabled) target.click();
});

// Le menu « Créer » gère sa propre ouverture : il ferme d'abord les autres menus.
$("#btnCreate")?.addEventListener("click", () => A?.closeMenus(), true);

// Icône de l'entrée « Enregistrer l'audio » ajoutée par brochure.js.
const studioItem = $("#btnStudio");
if (studioItem && !studioItem.querySelector(".ic,[data-i]")) {
  studioItem.insertAdjacentHTML("afterbegin", A ? A.icon("mic-vocal") : "");
}

// État des outils pour les lecteurs d'écran.
const tools = $("#tools");
const syncPressed = () => tools?.querySelectorAll("[data-tool]").forEach((b) => b.setAttribute("aria-pressed", String(b.classList.contains("on"))));
syncPressed();
if (tools) new MutationObserver(syncPressed).observe(tools, { subtree: true, attributes: true, attributeFilter: ["class"] });

// Palette d'actions (⌘K / Ctrl+K).
const btn = (id, label, icon, group, keywords = "") => ({
  label, icon, group, keywords,
  get disabled() { const b = document.getElementById(id); return !b || b.disabled; },
  run: () => document.getElementById(id)?.click(),
});
const tool = (name, label, icon, keywords) => ({
  label, icon, group: "Outils", keywords,
  get disabled() { const b = document.querySelector(`#tools [data-tool="${name}"]`); return !b || b.disabled; },
  run: () => document.querySelector(`#tools [data-tool="${name}"]`)?.click(),
});
// Ouvre une section du panneau Document (Filigrane, Export…).
const section = (k, label, icon, group, keywords, then) => ({
  label, icon, group, keywords,
  get disabled() { return Boolean($("#findOpen")?.disabled); },
  run: () => {
    const sel = document.querySelector('#tools [data-tool="select"]');
    if (!document.querySelector(`#panel details[data-k="${k}"]`)) sel?.click();
    const d = document.querySelector(`#panel details[data-k="${k}"]`);
    if (!d) return;
    if (!d.open) { d.open = true; d.dispatchEvent(new Event("toggle")); }
    d.scrollIntoView({ block: "nearest" });
    then?.(d);
  },
});
const mode = (pref, label, icon) => ({ label, icon, group: "Affichage", keywords: "theme apparence mode clair sombre", run: () => A.setMode(pref) });

A?.palette(() => [
  btn("open", "Ouvrir un PDF", "folder-open", "Fichier", "importer charger"),
  btn("save", "Enregistrer le PDF", "save", "Fichier", "exporter telecharger sauvegarder"),
  btn("btnPrint", "Imprimer", "printer", "Fichier", "impression imprimante recto verso livret affiche ctrl+p"),
  btn("toWord", "Convertir en Word", "file-text", "Fichier", "docx exporter"),
  section("export", "Enregistrer une version allégée", "download", "Fichier", "reduire taille compresser leger email whatsapp", (d) => d.querySelector('[value="reduced"]')?.click()),
  btn("btnNewDoc", "Nouveau document vierge", "file", "Créer", "page a4 nouveau"),
  btn("btnSermonBook", "Recueil de prédications", "library", "Créer", "livre kacou chapitres"),
  btn("btnBrochure", "Brochure d’impression", "book-open", "Créer", "livret a5 imprimer"),
  btn("btnFlyer", "Flyer 3 volets", "flyer", "Créer", "depliant prospectus tract trois volets imprimer"),
  btn("btnStudio", "Enregistrer l’audio dans Mini-Studio", "mic-vocal", "Créer", "teleprompteur prompteur voix"),
  btn("undo", "Annuler", "undo-2", "Édition"),
  btn("redo", "Rétablir", "redo-2", "Édition", "refaire"),
  tool("select", "Modifier un élément", "mouse-pointer-2", "selection selectionner"),
  tool("addtext", "Ajouter du texte", "type", "texte bloc"),
  btn("btnOpenFullEditor", "Éditeur de texte complet", "notebook-pen", "Outils", "rediger"),
  tool("addimage", "Ajouter une image", "image-plus", "photo inserer"),
  tool("patch", "Retoucher une image (OCR)", "scan-text", "ocr scan aplati"),
  tool("annotate", "Surligner ou ajouter une note", "highlighter", "annoter commentaire surligneur"),
  btn("findOpen", "Rechercher dans le texte", "search", "Édition", "trouver chercher mot phrase"),
  section("stamp", "Ajouter un filigrane", "stamp", "Outils", "confidentiel brouillon tampon", (d) => d.querySelector("input")?.focus()),
  section("pages", "Ajouter un champ de formulaire", "plus", "Outils", "formulaire champ case cocher remplir zone texte", (d) => d.querySelector("#fn-name")?.scrollIntoView({ block: "center" })),
  btn("prev", "Page précédente", "chevron-left", "Affichage"),
  btn("next", "Page suivante", "chevron-right", "Affichage"),
  btn("zin", "Zoom avant", "plus", "Affichage", "agrandir"),
  btn("zout", "Zoom arrière", "minus", "Affichage", "reduire"),
  btn("fit", "Ajuster à la largeur", "maximize", "Affichage", "zoom"),
  mode("papier", "Mode Papier", "sun"),
  mode("cabine", "Mode Cabine", "moon"),
  mode("systeme", "Suivre le système", "monitor"),
  btn("btnGuide", "Guide de PDF Studio", "circle-help", "Aide", "aide manuel"),
  btn("decDocxBridge", "Ouvrir DEC DOCX", "external-link", "Applications", "word"),
]);
