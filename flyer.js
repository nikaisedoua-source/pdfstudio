// PDF Studio — fenêtre « Flyer 3 volets ».
// Le texte collé est mis en page en direct (flyer-engine.js) ; l'aperçu montre
// l'extérieur, l'intérieur et le flyer plié en 3D. Tout reste dans le navigateur.
import {
  FONT_FILES, PAGE, STYLES, STYLE_ORDER, flyerFileName, fontsForStyle, layoutFlyer, makeMetrics, panels, parseFlyer, renderFlyerPdf,
} from "./flyer-engine.js?v=1";

const $ = (s, root = document) => root.querySelector(s);
const A = window.Atelier;
const t = (s, v) => (A?.t ? A.t(s, v) : s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? ""));
// Les clés à nombre ({n0}) se traduisent sur le texte déjà rempli.
const tn = (s, n) => t(s.replace("{n0}", String(n)));
const PREFS = "pdfstudio-flyer";

// ---------------------------------------------------------------------------
// Icône et entrées de menu
// ---------------------------------------------------------------------------

// Atelier insère son sprite au chargement de la page ; l'icône du flyer a le sien, autonome.
if (!document.getElementById("i-flyer")) {
  const holder = document.createElement("div");
  holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"><symbol id="i-flyer" viewBox="0 0 24 24"><path d="M3 5.5 9 4v15l-6 1.5z"/><path d="m9 4 6 1.5v15L9 19"/><path d="m15 5.5 6-1.5v15l-6 1.5"/></symbol></svg>';
  document.body.append(holder.firstChild);
}
const icon = (name) => (A?.icon ? A.icon(name) : "");

$("#btnFlyer")?.addEventListener("click", () => openFlyer());

// ---------------------------------------------------------------------------
// Fenêtre
// ---------------------------------------------------------------------------

const css = `
#flyerDlg [hidden]{display:none!important}
dialog#flyerDlg{width:100%;max-width:min(96vw,1240px);max-height:94vh;overflow:auto}
.fl-body{display:grid;grid-template-columns:minmax(300px,400px) minmax(0,1fr);gap:var(--s5);padding:var(--s4) var(--s6) var(--s2)}
.fl-side{display:grid;gap:var(--s4);align-content:start}
.fl-side textarea{min-height:230px}
.fl-side input[type=text]{height:40px;border:0;border-radius:var(--r2);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line2);padding:0 var(--s3);font:400 14px/1 var(--ui);color:var(--ink)}
.fl-side input[type=text]:focus{outline:0;box-shadow:inset 0 0 0 1.5px var(--app),0 0 0 4px color-mix(in srgb,var(--app) 16%,transparent)}
.fl-sec{display:grid;gap:8px}
.fl-sec>span{font:600 13px/16px var(--ui);color:var(--ink)}
.fl-styles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.fl-style{display:grid;gap:6px;padding:6px;border:1px solid var(--line);border-radius:var(--r2);background:var(--surface);color:var(--ink);cursor:pointer;text-align:left;font:600 12px/15px var(--ui);transition:border-color var(--d1)}
.fl-style:hover{border-color:var(--line2)}
.fl-style[aria-checked=true]{border-color:var(--app);box-shadow:0 0 0 1px var(--app)}
.fl-mini{display:grid;grid-template-columns:1fr 1fr 1fr;aspect-ratio:297/150;border-radius:3px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.fl-mini i{display:block}
.fl-mini i:last-child{display:grid;place-items:center}
.fl-mini b{display:block;width:60%;height:5px;border-radius:1px}
.fl-pals{display:flex;flex-wrap:wrap;gap:6px}
.fl-pal{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px 0 6px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink);font:500 12px/1 var(--ui);cursor:pointer}
.fl-pal[aria-checked=true]{border-color:var(--app);box-shadow:0 0 0 1px var(--app)}
.fl-dots{display:inline-flex}.fl-dots i{width:14px;height:14px;border-radius:50%;margin-right:-4px;box-shadow:0 0 0 1.5px var(--surface)}
.fl-colors{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.fl-colors label{display:flex;align-items:center;gap:6px;font:500 12px/16px var(--ui);color:var(--ink2)}
.fl-colors input{width:30px;height:26px;padding:0;border:1px solid var(--line2);border-radius:6px;background:none;cursor:pointer}
.fl-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font:var(--f12);color:var(--ink2)}
.fl-row button{height:32px;padding:0 12px;border:0;border-radius:var(--r2);background:var(--surface);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line2);font:600 13px/1 var(--ui);cursor:pointer}
.fl-row button:hover{background:var(--sunken)}
.fl-thumb{width:32px;height:32px;object-fit:contain;border-radius:4px;background:#fff;box-shadow:inset 0 0 0 1px var(--line)}
.fl-view{display:grid;gap:var(--s3);align-content:start;position:sticky;top:0}
.fl-tabs{display:inline-flex;justify-self:start;padding:3px;border-radius:var(--r2);background:var(--sunken)}
.fl-tabs button{height:30px;padding:0 14px;border:0;border-radius:6px;background:transparent;color:var(--ink2);font:600 13px/1 var(--ui);cursor:pointer}
.fl-tabs button[aria-selected=true]{background:var(--raised);color:var(--ink);box-shadow:var(--e1)}
.fl-stage{position:relative;display:grid;place-items:center;min-height:300px;padding:var(--s4);border-radius:var(--r2);background:var(--sunken);overflow:hidden}
.fl-stage img{max-width:100%;height:auto;display:block;box-shadow:0 1px 2px rgba(0,0,0,.12),0 8px 24px rgba(0,0,0,.14);background:#fff}
.fl-busy{position:absolute;top:10px;right:12px;font:var(--f12);color:var(--muted)}
.fl-3d{perspective:1800px;display:grid;place-items:center;width:100%;padding:24px 0}
.fl-obj{position:relative;transform-style:preserve-3d;transition:transform .8s cubic-bezier(.3,.7,.2,1)}
.fl-obj.flip{transform:rotateY(180deg)}
.fl-leaf{position:absolute;top:0;transform-style:preserve-3d}
.fl-leaf.base{position:relative}
.fl-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;background-repeat:no-repeat;box-shadow:0 0 0 .5px rgba(0,0,0,.12)}
.fl-face.back{transform:rotateY(180deg)}
.fl-foldbar{display:flex;align-items:center;gap:10px;font:var(--f12);color:var(--ink2)}
.fl-foldbar input{flex:1}
.fl-stats{margin:0;font:var(--f12);color:var(--ink2)}
.fl-tip{margin:0;font:var(--f12);color:var(--muted)}
#flyerDlg .book-footer #flDownload{min-width:200px}
#flyerDlg .book-footer #flOpen{min-width:0;margin-left:auto}
#flyerDlg .book-footer #flPrint{min-width:0}
@media (max-width:900px){.fl-body{grid-template-columns:1fr;padding:var(--s3) var(--s4)}.fl-view{position:static}}
`;
document.head.append(Object.assign(document.createElement("style"), { textContent: css }));

const dialog = document.createElement("dialog");
dialog.id = "flyerDlg";
dialog.setAttribute("aria-labelledby", "flTitleHead");
dialog.innerHTML = `
<form method="dialog">
  <div class="book-head"><div><span class="book-kicker">Flyer 3 volets</span><h2 id="flTitleHead">Créer un dépliant A4</h2></div><button type="button" id="flClose" class="book-close" aria-label="Fermer">${icon("x")}</button></div>
  <p class="book-intro">Collez votre texte et choisissez un style&nbsp;: PDF Studio le répartit sur les six volets dans l’ordre de lecture, ajuste la taille du texte, et place contacts, avis et QR code au dos. Recto verso prêt à imprimer.</p>
  <div class="fl-body">
    <div class="fl-side">
      <label class="br-field"><span class="br-label">Votre texte <small id="flCount"></small></span><textarea id="flText" spellcheck="false" placeholder="TITRE DU FLYER&#10;&#10;Premier paragraphe (il ouvre la couverture)…&#10;&#10;UN INTERTITRE ?&#10;Texte de la section…&#10;&#10;Contacts : +243 …"></textarea><span class="br-help">Les lignes en capitales deviennent des intertitres. Contacts, avis («&nbsp;NB&nbsp;:&nbsp;», «&nbsp;Avis&nbsp;:&nbsp;») et liens vont au dos tout seuls. Une ligne «&nbsp;DOS&nbsp;» y envoie tout ce qui suit.</span></label>
      <label class="br-field"><span class="br-label">Titre de couverture <small>facultatif</small></span><input type="text" id="flTitle" autocomplete="off" placeholder="Détecté dans le texte"></label>
      <div class="fl-sec" role="radiogroup" aria-label="Style du flyer"><span>Style</span><div class="fl-styles" id="flStyles"></div></div>
      <div class="fl-sec"><span>Couleurs</span><div class="fl-pals" id="flPals" role="radiogroup" aria-label="Palette"></div>
        <div class="fl-colors"><label><input type="color" id="flCCover">Couverture</label><label><input type="color" id="flCHead">Titres</label><label><input type="color" id="flCAccent">Accent</label></div></div>
      <div class="fl-sec"><span>Dos du flyer</span>
        <div class="fl-row"><img id="flThumb" class="fl-thumb" alt="" hidden><button type="button" id="flImgBtn">Ajouter un QR code ou un logo</button><button type="button" id="flImgDel" hidden>Retirer</button><input type="file" id="flImgFile" accept="image/png,image/jpeg" hidden></div>
        <label class="fl-row"><input type="checkbox" id="flMarks">Repères de pli (petits traits en haut et en bas)</label>
      </div>
    </div>
    <div class="fl-view">
      <div class="fl-tabs" role="tablist" aria-label="Aperçu"><button type="button" role="tab" data-view="0" aria-selected="true">Extérieur</button><button type="button" role="tab" data-view="1" aria-selected="false">Intérieur</button><button type="button" role="tab" data-view="fold" aria-selected="false">Plié</button></div>
      <div class="fl-stage" id="flStage"><span class="fl-busy" id="flBusy" hidden>Mise en page…</span><img id="flPreview" alt="Aperçu du flyer"><div class="fl-3d" id="fl3d" hidden><div class="fl-obj" id="flObj"></div></div></div>
      <div class="fl-foldbar" id="flFoldBar" hidden><span>Déplié</span><input type="range" id="flFold" min="0" max="100" value="100" aria-label="Plier ou déplier"><span>Plié</span><div class="fl-row"><button type="button" id="flFlip">Retourner</button></div></div>
      <p class="fl-stats" id="flStats" role="status" aria-live="polite"></p>
      <div id="flWarn"></div>
    </div>
  </div>
  <div class="book-footer"><span>Imprimez en recto verso, bord court, taille réelle (100&nbsp;%).</span><button type="button" id="flOpen">Ouvrir dans PDF Studio</button><button type="button" id="flPrint">Imprimer…</button><button type="button" id="flDownload" class="primary">Télécharger le PDF</button></div>
</form>`;
document.body.append(dialog);

const ui = {
  text: $("#flText", dialog), title: $("#flTitle", dialog), count: $("#flCount", dialog), styles: $("#flStyles", dialog), pals: $("#flPals", dialog),
  cCover: $("#flCCover", dialog), cHead: $("#flCHead", dialog), cAccent: $("#flCAccent", dialog), marks: $("#flMarks", dialog),
  imgBtn: $("#flImgBtn", dialog), imgDel: $("#flImgDel", dialog), imgFile: $("#flImgFile", dialog), thumb: $("#flThumb", dialog),
  preview: $("#flPreview", dialog), stage: $("#flStage", dialog), busy: $("#flBusy", dialog), d3: $("#fl3d", dialog), obj: $("#flObj", dialog),
  foldBar: $("#flFoldBar", dialog), fold: $("#flFold", dialog), flip: $("#flFlip", dialog), stats: $("#flStats", dialog), warn: $("#flWarn", dialog),
  download: $("#flDownload", dialog), open: $("#flOpen", dialog),
};

// ---------------------------------------------------------------------------
// État et préférences
// ---------------------------------------------------------------------------

const state = { style: "royale", palette: 0, custom: null, foldMarks: false, view: "0", image: null };
try {
  const p = JSON.parse(localStorage.getItem(PREFS) || "{}");
  if (STYLES[p.style]) state.style = p.style;
  if (Number.isInteger(p.palette)) state.palette = p.palette;
  if (p.custom && typeof p.custom === "object") state.custom = p.custom;
  state.foldMarks = !!p.foldMarks;
  if (typeof p.text === "string") ui.text.value = p.text;
  if (typeof p.title === "string") ui.title.value = p.title;
} catch { /* préférences facultatives */ }
ui.marks.checked = state.foldMarks;

function savePrefs() {
  try {
    localStorage.setItem(PREFS, JSON.stringify({ style: state.style, palette: state.palette, custom: state.custom, foldMarks: state.foldMarks, text: ui.text.value.slice(0, 200000), title: ui.title.value }));
  } catch { /* stockage plein ou interdit */ }
}

const currentPalette = () => {
  const s = STYLES[state.style];
  const base = s.palettes[Math.min(state.palette, s.palettes.length - 1)] || s.palettes[0];
  return state.custom ? { ...base, ...state.custom } : base;
};

// ---------------------------------------------------------------------------
// Choix du style et des couleurs
// ---------------------------------------------------------------------------

function mini(style, pal) {
  const cover = style.coverFill ? pal.cover : pal.paper;
  const bar = (c, w = 60) => `<b style="background:${c};width:${w}%;opacity:.85"></b>`;
  const col = `<i style="background:${pal.paper};padding:12% 10%;display:grid;gap:3px;align-content:start">${bar(pal.heading, 55)}${bar(pal.ink + "55", 90)}${bar(pal.ink + "55", 80)}${bar(pal.ink + "55", 90)}</i>`;
  return `<span class="fl-mini">${col}${col}<i style="background:${cover}">${bar(style.coverFill ? pal.coverInk : pal.heading, 62)}</i></span>`;
}

function renderStyles() {
  ui.styles.replaceChildren();
  for (const key of STYLE_ORDER) {
    const s = STYLES[key];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fl-style";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(key === state.style));
    b.title = s.hint;
    b.innerHTML = `${mini(s, key === state.style ? currentPalette() : s.palettes[0])}<span>${s.label}</span>`;
    b.addEventListener("click", () => {
      if (state.style === key) return;
      state.style = key; state.palette = 0; state.custom = null;
      renderStyles(); renderPalettes(); schedule(0); savePrefs();
    });
    ui.styles.append(b);
  }
}

function renderPalettes() {
  const s = STYLES[state.style];
  ui.pals.replaceChildren();
  s.palettes.forEach((p, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fl-pal";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(!state.custom && i === state.palette));
    b.innerHTML = `<span class="fl-dots"><i style="background:${p.cover}"></i><i style="background:${p.heading}"></i><i style="background:${p.accent}"></i></span>${p.name}`;
    b.addEventListener("click", () => { state.palette = i; state.custom = null; renderPalettes(); renderStyles(); schedule(0); savePrefs(); });
    ui.pals.append(b);
  });
  const pal = currentPalette();
  ui.cCover.value = pal.cover; ui.cHead.value = pal.heading; ui.cAccent.value = pal.accent;
}

for (const [input, key] of [[ui.cCover, "cover"], [ui.cHead, "heading"], [ui.cAccent, "accent"]]) {
  input.addEventListener("input", () => {
    state.custom = { ...(state.custom || {}), [key]: input.value };
    ui.pals.querySelectorAll(".fl-pal").forEach((b) => b.setAttribute("aria-checked", "false"));
    schedule(120);
  });
  input.addEventListener("change", () => { renderStyles(); savePrefs(); });
}

ui.marks.addEventListener("change", () => { state.foldMarks = ui.marks.checked; schedule(0); savePrefs(); });
ui.text.addEventListener("input", () => { schedule(450); });
ui.title.addEventListener("input", () => { schedule(450); });

// Image du dos (QR code, logo).
ui.imgBtn.addEventListener("click", () => ui.imgFile.click());
ui.imgFile.addEventListener("change", async () => {
  const file = ui.imgFile.files?.[0];
  ui.imgFile.value = "";
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const dims = await new Promise((resolve) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { resolve({ w: im.naturalWidth, h: im.naturalHeight, url }); };
    im.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    im.src = url;
  });
  if (!dims) { showWarnings([t("Cette image ne peut pas être lue. Utilisez un PNG ou un JPEG.")]); return; }
  if (state.image?.url) URL.revokeObjectURL(state.image.url);
  state.image = { bytes, w: dims.w, h: dims.h, url: dims.url };
  ui.thumb.src = dims.url; ui.thumb.hidden = false; ui.imgDel.hidden = false;
  ui.imgBtn.textContent = t("Changer l’image");
  schedule(0);
});
ui.imgDel.addEventListener("click", () => {
  if (state.image?.url) URL.revokeObjectURL(state.image.url);
  state.image = null;
  ui.thumb.hidden = true; ui.thumb.removeAttribute("src"); ui.imgDel.hidden = true;
  ui.imgBtn.textContent = t("Ajouter un QR code ou un logo");
  schedule(0);
});

// ---------------------------------------------------------------------------
// MuPDF et polices (chargés à la première ouverture)
// ---------------------------------------------------------------------------

let mupdfPromise = null;
const fontCache = {};
async function engine(styleKey) {
  mupdfPromise ||= import("./vendor/mupdf.js");
  const mupdf = await mupdfPromise;
  await Promise.all(fontsForStyle(styleKey).map(async (key) => {
    if (fontCache[key]) return fontCache[key];
    fontCache[key] = (async () => {
      const res = await fetch(FONT_FILES[key]);
      if (!res.ok) throw new Error(t("Police introuvable : {0}", { 0: FONT_FILES[key] }));
      return new mupdf.Font(key, new Uint8Array(await res.arrayBuffer()));
    })().catch((e) => { delete fontCache[key]; throw e; });
    return fontCache[key];
  }));
  const fonts = {};
  for (const key of fontsForStyle(styleKey)) fonts[key] = await fontCache[key];
  return { mupdf, fonts };
}

// ---------------------------------------------------------------------------
// Mise en page et aperçu
// ---------------------------------------------------------------------------

let timer = 0, runId = 0, result = null;
const pageUrls = [null, null];

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(build, delay);
  if (delay > 0) ui.busy.hidden = false;
}

function updateCount() {
  const words = (ui.text.value.match(/\S+/g) || []).length;
  ui.count.textContent = words ? tn("{n0} mots", words.toLocaleString("fr-FR")) : "";
}

async function build() {
  const id = ++runId;
  updateCount();
  savePrefs();
  if (!ui.text.value.trim()) {
    result = null;
    ui.stats.textContent = t("Collez un texte pour voir le flyer se composer.");
    showWarnings([]);
    ui.busy.hidden = true;
    ui.preview.removeAttribute("src");
    return;
  }
  ui.busy.hidden = false;
  try {
    const { mupdf, fonts } = await engine(state.style);
    if (id !== runId) return;
    const model = parseFlyer(ui.text.value, { title: ui.title.value });
    ui.title.placeholder = model.title ? t("Détecté : {0}", { 0: model.title.length > 60 ? `${model.title.slice(0, 60)}…` : model.title }) : t("Détecté dans le texte");
    const layout = layoutFlyer(model, makeMetrics(fonts), {
      styleKey: state.style, palette: currentPalette(), foldMarks: state.foldMarks,
      image: state.image ? { w: state.image.w, h: state.image.h } : null,
    });
    const pdf = renderFlyerPdf(mupdf, layout, fonts, { image: state.image?.bytes || null, title: model.title || "Flyer" });
    if (id !== runId) return;
    // Aperçu : chaque face rendue en image.
    const doc = mupdf.Document.openDocument(pdf, "application/pdf");
    try {
      const k = Math.min(2.2, Math.max(1, (ui.stage.clientWidth || 800) * (window.devicePixelRatio || 1) / PAGE.w));
      for (let p = 0; p < 2; p++) {
        const page = doc.loadPage(p);
        const pix = page.toPixmap(mupdf.Matrix.scale(k, k), mupdf.ColorSpace.DeviceRGB, false);
        const png = pix.asPNG();
        pix.destroy?.(); page.destroy?.();
        if (pageUrls[p]) URL.revokeObjectURL(pageUrls[p]);
        pageUrls[p] = URL.createObjectURL(new Blob([png], { type: "image/png" }));
      }
    } finally { doc.destroy?.(); }
    result = { pdf, model, layout };
    const s = layout.summary;
    ui.stats.textContent = [
      t("Texte {0} pt", { 0: String(s.bodySize).replace(".", ",") }),
      tn("{n0} intertitre(s)", s.headings),
      tn("{n0} paragraphe(s)", s.paragraphs),
      s.backItems || state.image ? tn("dos : {n0} élément(s)", s.backItems + (state.image ? 1 : 0)) : t("dos : suite du texte"),
    ].join(" · ");
    showWarnings(layout.warnings);
    showView();
  } catch (error) {
    console.error("Flyer", error);
    if (id === runId) showWarnings([t("Le flyer n’a pas pu être préparé : {0}", { 0: error.message || String(error) })], "error");
  } finally {
    if (id === runId) ui.busy.hidden = true;
  }
}

function showWarnings(list, kind = "warn") {
  ui.warn.replaceChildren();
  if (!list.length) return;
  const box = document.createElement("div");
  box.className = `br-message br-${kind}`;
  const ul = document.createElement("ul");
  ul.style.margin = "0";
  for (const w of list) { const li = document.createElement("li"); li.textContent = t(w); ul.append(li); }
  box.append(ul);
  ui.warn.append(box);
}

// Onglets : extérieur, intérieur, plié (3D).
dialog.querySelectorAll(".fl-tabs button").forEach((b) => b.addEventListener("click", () => {
  state.view = b.dataset.view;
  dialog.querySelectorAll(".fl-tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  showView();
}));

function showView() {
  const fold = state.view === "fold";
  ui.preview.hidden = fold;
  ui.d3.hidden = !fold;
  ui.foldBar.hidden = !fold;
  if (!fold) {
    const url = pageUrls[Number(state.view)];
    if (url) ui.preview.src = url;
    ui.preview.alt = state.view === "0" ? t("Extérieur du flyer : rabat, dos et couverture") : t("Intérieur du flyer : les trois volets");
    return;
  }
  build3d();
}

let fold3dScale = 1;
function build3d() {
  if (!pageUrls[0] || !pageUrls[1]) return;
  const P = panels();
  const avail = Math.max(320, ui.stage.clientWidth - 40);
  const k = Math.min(avail / PAGE.w, 1.05);
  const H = PAGE.h * k;
  fold3dScale = k;
  const face = (page, p, cls = "") => `<div class="fl-face ${cls}" style="background-image:url('${pageUrls[page]}');background-size:${PAGE.w * k}px ${H}px;background-position:${-p.x * k}px 0"></div>`;
  ui.obj.style.width = `${P.in2.w * k}px`;
  ui.obj.style.height = `${H}px`;
  ui.obj.innerHTML = `
    <div class="fl-leaf base" style="width:${P.in2.w * k}px;height:${H}px">${face(1, P.in2)}${face(0, P.back, "back")}</div>
    <div class="fl-leaf" id="flLeafR" style="left:100%;width:${P.in3.w * k}px;height:${H}px;transform-origin:left center">${face(1, P.in3)}${face(0, P.flap, "back")}</div>
    <div class="fl-leaf" id="flLeafL" style="right:100%;width:${P.in1.w * k}px;height:${H}px;transform-origin:right center">${face(1, P.in1)}${face(0, P.cover, "back")}</div>`;
  ui.d3.style.minHeight = `${H + 48}px`;
  applyFold();
}

function applyFold() {
  const v = Number(ui.fold.value) / 100;
  // Le rabat étroit se plie d'abord, puis la couverture se rabat par-dessus.
  const r = Math.min(1, v * 2), l = Math.max(0, v * 2 - 1);
  const leafR = $("#flLeafR", dialog), leafL = $("#flLeafL", dialog);
  // Chaque volet replié est posé un peu plus haut que le précédent, comme l'épaisseur du papier.
  if (leafR) leafR.style.transform = `translateZ(${r * 1.5}px) rotateY(${-180 * r}deg)`;
  if (leafL) leafL.style.transform = `translateZ(${l * 3}px) rotateY(${180 * l}deg)`;
  // Recentre l'objet : les volets encore ouverts débordent à gauche et à droite.
  const P = panels(), k = fold3dScale;
  const deg = Math.PI / 180;
  const left = P.in1.w * Math.max(0, Math.cos(180 * l * deg)), right = P.in3.w * Math.max(0, Math.cos(180 * r * deg));
  const dx = ((left - right) * k) / 2;
  ui.obj.style.translate = `${ui.obj.classList.contains("flip") ? -dx : dx}px 0`;
}
ui.fold.addEventListener("input", applyFold);
ui.flip.addEventListener("click", () => { ui.obj.classList.toggle("flip"); applyFold(); });

// ---------------------------------------------------------------------------
// Ouverture, téléchargement
// ---------------------------------------------------------------------------

export function openFlyer({ text } = {}) {
  if (typeof text === "string" && text.trim()) ui.text.value = text;
  renderStyles();
  renderPalettes();
  updateCount();
  if (!dialog.open) dialog.showModal();
  ui.text.focus();
  schedule(0);
}

$("#flClose", dialog).addEventListener("click", () => dialog.close());
window.addEventListener("resize", () => { if (dialog.open && state.view === "fold") build3d(); });

function download(bytes, filename) {
  const href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

async function ready() {
  if (!result || timer) { clearTimeout(timer); timer = 0; await build(); }
  return result;
}

ui.download.addEventListener("click", async () => {
  const r = await ready();
  if (!r) { ui.text.focus(); return; }
  download(r.pdf, flyerFileName(r.model.title));
});
ui.open.addEventListener("click", async () => {
  const r = await ready();
  if (!r) { ui.text.focus(); return; }
  dialog.close();
  window.dispatchEvent(new CustomEvent("pdfstudio:open-bytes", { detail: { bytes: r.pdf, name: flyerFileName(r.model.title) } }));
});

// Espace d'impression : recto verso (bord court pour un flyer à l'italienne), taille réelle.
$("#flPrint", dialog).addEventListener("click", async () => {
  const r = await ready();
  if (!r) { ui.text.focus(); return; }
  if (!window.pdfStudioPrint) return download(r.pdf, flyerFileName(r.model.title));
  dialog.close();
  window.pdfStudioPrint.open({ bytes: r.pdf, name: flyerFileName(r.model.title).replace(/\.pdf$/, ""), preset: { layout: "1", duplex: true, paper: "A4" } });
});

window.pdfStudioFlyer = { open: openFlyer };
