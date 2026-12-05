// PDF Studio — « Espace d'impression ».
// Aperçu feuille par feuille de ce qui sortira de l'imprimante (recto, verso, vue à
// contre-jour), profils d'imprimante avec calibrage du recto verso, pages par feuille,
// livret, affiche, rotation des pages, couleurs (texte noir pur, gris, économie d'encre,
// remplacement de couleurs, profils couleur et réglages fins), préréglages par marque,
// repères, fond perdu et contrôle avant impression pour l'imprimeur, séparations d'encres,
// réglages joints au PDF pour réimprimer à l'identique, estimation de l'encre et du coût.
// Les calculs tournent dans print-worker.js ; rien ne quitte l'appareil.
import { CHART_TEXT, COLOR_PRESETS, DEFAULT_PROFILE, DRIVER_TIPS, MM, NEUTRAL_ADJUST, PAPERS, PRINTER_PRESETS, estimateCost, parseRange, sanitizeSettings } from "./print-engine.js?v=2";

const $ = (s, root = document) => root.querySelector(s);
const A = window.Atelier;
const t = (s, v) => (A?.t ? A.t(s, v) : s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? ""));
const tn = (s, ...n) => t(n.reduce((acc, v, i) => acc.replace(`{n${i}}`, String(v)), s));
// Le profil par défaut porte un nom français : il suit la langue de l'interface tant qu'il n'est pas renommé.
const profileName = (p) => (!p?.name || p.name === "Mon imprimante" ? t("Mon imprimante") : p.name);
const icon = (name) => (A?.icon ? A.icon(name) : "");
const PREFS = "pdfstudio-print";
const fmtNum = (v, d = 0) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 });

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const css = `
#printDlg [hidden]{display:none!important}
dialog#printDlg{width:100%;max-width:min(96vw,1240px);max-height:94vh;overflow:auto}
.pr-doc{margin:var(--s1) 0 0;font:var(--f13);color:var(--muted);max-width:60ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pr-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(320px,390px);gap:var(--s5);padding:var(--s4) var(--s6) var(--s2)}
.pr-view{display:grid;gap:var(--s3);align-content:start;position:sticky;top:0;min-width:0}
.pr-stage{position:relative;display:grid;place-items:center;height:clamp(280px,calc(94vh - 340px),660px);padding:var(--s4);border-radius:var(--r2);background:var(--sunken);overflow:hidden}
.pr-sheet{position:relative;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.12),0 10px 30px rgba(0,0,0,.16);transition:width .25s ease,height .25s ease}
.pr-sheet img{position:absolute;inset:0;width:100%;height:100%;display:block}
.pr-ghost{opacity:.26;mix-blend-mode:multiply;pointer-events:none}
.pr-sheet.light{box-shadow:0 0 0 1px rgba(0,0,0,.08),0 0 60px 8px rgba(255,236,170,.55)}
.pr-margin{position:absolute;pointer-events:none;outline:1px dashed color-mix(in srgb,var(--app) 70%,transparent);outline-offset:0}
.pr-busy{position:absolute;top:10px;right:12px;font:var(--f12);color:var(--muted)}
.pr-empty{color:var(--muted);font:var(--f13);text-align:center;max-width:36ch}
.pr-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font:var(--f13);color:var(--ink2)}
.pr-nav .pr-pos{min-width:150px;text-align:center;font-variant-numeric:tabular-nums}
.pr-ibtn{width:32px;height:32px;display:grid;place-items:center;border:0;border-radius:8px;background:var(--surface);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line2);cursor:pointer;padding:0}
.pr-ibtn:disabled{opacity:.4;cursor:default}
.pr-seg{display:inline-flex;padding:3px;border-radius:var(--r2);background:var(--sunken);gap:2px;flex-wrap:wrap}
.pr-seg button{height:30px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--ink2);font:600 12.5px/1 var(--ui);cursor:pointer;white-space:nowrap}
.pr-seg button[aria-checked=true]{background:var(--raised);color:var(--ink);box-shadow:var(--e1)}
.pr-seg button:disabled{opacity:.4;cursor:default}
.pr-seg.wide{display:grid;grid-template-columns:repeat(5,1fr)}
.pr-seg.wide button{padding:0 4px}
.pr-check{display:flex;align-items:center;gap:8px;font:500 13px/18px var(--ui);color:var(--ink)}
.pr-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.pr-chips li{display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:999px;background:var(--surface);box-shadow:inset 0 0 0 1px var(--line);font:500 12px/1 var(--ui);color:var(--ink2)}
.pr-chips li.strong{color:var(--ink);font-weight:600}
.pr-side{display:grid;gap:var(--s4);align-content:start}
.pr-sec{display:grid;gap:10px;padding-bottom:var(--s4);border-bottom:1px solid var(--line)}
.pr-sec:last-child{border-bottom:0}
.pr-sec h3{margin:0;font:600 13px/16px var(--ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.pr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pr-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.pr-f{display:grid;gap:5px;align-content:start;font:600 12.5px/16px var(--ui);color:var(--ink);min-width:0}
.pr-f small{font-weight:400;color:var(--muted)}
#printDlg select,#printDlg input[type=text],#printDlg input[type=number]{height:38px;min-width:0;width:100%;border:0;border-radius:var(--r2);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line2);padding:0 var(--s3);font:400 14px/1 var(--ui);color:var(--ink)}
#printDlg select{appearance:none;-webkit-appearance:none;padding-right:var(--s8);background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 18px) 17px,calc(100% - 13px) 17px;background-size:5px 5px;background-repeat:no-repeat}
#printDlg select:focus,#printDlg input:focus{outline:0;box-shadow:inset 0 0 0 1.5px var(--app),0 0 0 4px color-mix(in srgb,var(--app) 16%,transparent)}
.pr-row{display:flex;gap:8px;align-items:center}
.pr-row select{flex:1}
.pr-btn{height:38px;padding:0 12px;border:0;border-radius:var(--r2);background:var(--surface);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line2);font:600 13px/1 var(--ui);cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.pr-btn:hover{background:var(--sunken)}
.pr-btn.sm{height:32px}
.pr-help{margin:0;font:400 12px/16px var(--ui);color:var(--muted)}
.pr-box{display:grid;gap:10px;padding:var(--s3);border-radius:var(--r2);background:var(--sunken)}
.pr-box .pr-btns{display:flex;gap:8px;flex-wrap:wrap}
.pr-modes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pr-mode{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r2);background:var(--surface);color:var(--ink);text-align:left;cursor:pointer;font:600 12.5px/16px var(--ui)}
.pr-mode small{grid-column:2;font:400 11.5px/14px var(--ui);color:var(--muted)}
.pr-mode[aria-checked=true]{border-color:var(--app);box-shadow:0 0 0 1px var(--app)}
.pr-mode i{grid-row:span 2;width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.pr-range{display:flex;align-items:center;gap:10px;font:500 12.5px/1 var(--ui);color:var(--ink2)}
.pr-range input{flex:1}
.pr-range output{min-width:38px;text-align:right;font-variant-numeric:tabular-nums}
.pr-swatches{display:flex;flex-wrap:wrap;gap:8px}
.pr-sw{position:relative;width:34px;height:34px;border:0;border-radius:50%;padding:0;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.pr-sw[data-to]{box-shadow:0 0 0 2px var(--surface),0 0 0 3.5px var(--app)}
.pr-sw span{position:absolute;inset:50% 0 0 50%;border-radius:0 0 50% 0}
.pr-sub{display:flex;justify-content:space-between;align-items:baseline;font:600 12.5px/16px var(--ui);color:var(--ink)}
.pr-sub small{font-weight:400;color:var(--muted)}
.pr-link{border:0;background:none;padding:0;color:var(--app);font:600 12px/1 var(--ui);cursor:pointer}
#printDlg .book-footer{position:sticky;bottom:0;background:var(--raised);border-top:1px solid var(--line);padding-top:var(--s4)}
#printDlg .book-footer span{max-width:520px}
#printDlg .book-footer button span{max-width:none;color:inherit;font:inherit}
#printDlg .book-footer #prPrint{display:inline-flex;align-items:center;justify-content:center;gap:8px}
#printDlg .book-footer #prDownload{min-width:0;margin-left:auto}
#printDlg .book-footer #prPrint{min-width:220px}
#printDlg .br-info{background:color-mix(in srgb,var(--app) 9%,var(--surface));color:var(--ink)}
#printDlg .pr-frame{position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none}
#printDlg .pr-nav select{height:32px;width:auto;padding-left:10px;font-size:13px}
.pr-ibtn .flip{transform:scaleX(-1)}
.pr-fine{display:grid;grid-template-columns:auto 1fr auto;gap:6px 10px;align-items:center;font:500 12.5px/1 var(--ui);color:var(--ink2)}
.pr-fine input{width:100%}
.pr-fine output{min-width:34px;text-align:right;font-variant-numeric:tabular-nums}
.pr-tipline{display:flex;gap:6px;align-items:flex-start}
.pr-tipline svg{flex:none;width:14px;height:14px;margin-top:1px}
.pr-report{display:grid;gap:6px;margin:0;padding:var(--s3);list-style:none;border-radius:var(--r2);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line)}
.pr-report li{display:grid;grid-template-columns:18px 1fr;gap:8px;font:400 12.5px/17px var(--ui);color:var(--ink)}
.pr-report li b{font-weight:700;text-align:center}
.pr-report li small{grid-column:2;color:var(--muted)}
.pr-report .ok b{color:#2f9e44}.pr-report .info b{color:var(--app)}.pr-report .warn b{color:#e8590c}.pr-report .error b{color:#e03131}
.pr-report h4{margin:0 0 2px;font:600 12.5px/16px var(--ui);color:var(--ink);display:flex;justify-content:space-between}
.pr-notice{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
@media (max-width:900px){.pr-body{grid-template-columns:1fr;padding:var(--s3) var(--s4)}.pr-view{position:static}.pr-stage{height:52vh}}
`;
document.head.append(Object.assign(document.createElement("style"), { textContent: css }));

// ---------------------------------------------------------------------------
// Fenêtre
// ---------------------------------------------------------------------------

const LAYOUT_LABELS = [["1", "1 page"], ["2", "2 par feuille"], ["4", "4 par feuille"], ["booklet", "Livret"], ["poster", "Affiche"]];
const MODES = [
  ["original", "Couleurs d’origine", "Tel quel", "conic-gradient(#e5484d 0 25%,#f5b100 0 50%,#2f9e44 0 75%,#1c7ed6 0)"],
  ["blacktext", "Texte noir pur", "Net, sans mélange d’encres", "linear-gradient(135deg,#000 50%,#e5484d 50%)"],
  ["gray", "Niveaux de gris", "Aucune encre couleur", "linear-gradient(135deg,#222,#ddd)"],
  ["eco", "Économie d’encre", "Aplats éclaircis, texte lisible", "linear-gradient(135deg,#9db9e8,#eef3fb)"],
];

const dialog = document.createElement("dialog");
dialog.id = "printDlg";
dialog.setAttribute("aria-labelledby", "prHead");
dialog.innerHTML = `
<form method="dialog">
  <div class="book-head"><div><span class="book-kicker">Espace d’impression</span><h2 id="prHead">Imprimer</h2><p class="pr-doc" id="prDoc"></p></div><button type="button" id="prClose" class="book-close" aria-label="Fermer">${icon("x")}</button></div>
  <div class="pr-body">
    <div class="pr-view">
      <div class="pr-stage" id="prStage">
        <div class="pr-sheet" id="prSheet" hidden><img id="prImg" alt=""><img id="prGhost" class="pr-ghost" alt="" hidden><div class="pr-margin" id="prMargin" hidden></div></div>
        <p class="pr-empty" id="prEmpty">Préparation de l’aperçu…</p>
        <span class="pr-busy" id="prBusy" hidden>Mise à jour…</span>
      </div>
      <div class="pr-nav">
        <button type="button" class="pr-ibtn" id="prPrev" aria-label="Feuille précédente">${icon("chevron-left")}</button>
        <span class="pr-pos" id="prPos" aria-live="polite"></span>
        <button type="button" class="pr-ibtn" id="prNext" aria-label="Feuille suivante">${icon("chevron-right")}</button>
        <div class="pr-seg" id="prFace" role="radiogroup" aria-label="Face"><button type="button" role="radio" data-face="front" aria-checked="true">Recto</button><button type="button" role="radio" data-face="back" aria-checked="false">Verso</button></div>
        <label class="pr-check" title="Superpose l’autre face, comme une feuille tenue devant une lampe"><input type="checkbox" id="prLight">À contre-jour</label>
        <button type="button" class="pr-ibtn" id="prRotPage" title="Faire pivoter les pages de cette face de 90°" aria-label="Faire pivoter les pages de cette face de 90°">${icon("rotate-ccw").replace('class="ic"', 'class="ic flip"')}</button>
        <select id="prViewSel" aria-label="Aperçu des encres" title="Aperçu des encres : une plaque à la fois, ou l’encre totale"><option value="color">Couleurs</option><option value="c">Cyan</option><option value="m">Magenta</option><option value="y">Jaune</option><option value="k">Noir</option><option value="tac">Encre totale</option></select>
      </div>
      <ul class="pr-chips" id="prSummary" role="status" aria-live="polite"></ul>
      <div id="prNotice"></div>
      <div id="prWarn"></div>
      <div id="prReport"></div>
    </div>
    <div class="pr-side">
      <section class="pr-sec">
        <h3>Imprimante</h3>
        <div class="pr-row"><select id="prProfile" aria-label="Profil d’imprimante"></select><button type="button" class="pr-btn" id="prEdit" aria-expanded="false">${icon("settings-2")}<span>Régler</span></button></div>
        <p class="pr-help" id="prProfileHelp"></p>
        <p class="pr-help pr-tipline" id="prDriverTip" hidden></p>
        <div class="pr-box" id="prBox" hidden>
          <label class="pr-f">Marque et modèle<small>Réglages de départ adaptés, à affiner avec la page test</small><select id="pfBrand"></select></label>
          <label class="pr-f">Nom du profil<input type="text" id="pfName" autocomplete="off" maxlength="40"></label>
          <div class="pr-grid2">
            <label class="pr-f">Recto verso<select id="pfDuplex"><option value="auto">Automatique</option><option value="manual">Manuel (2 passes)</option><option value="none">Non disponible</option></select></label>
            <label class="pr-f">Marge non imprimable<small>en mm</small><input type="number" id="pfMargin" min="0" max="20" step="0.5"></label>
          </div>
          <label class="pr-check"><input type="checkbox" id="pfColor">Imprimante couleur</label>
          <div id="pfManual" class="pr-box" style="background:var(--surface)">
            <label class="pr-check"><input type="checkbox" id="pfReverse">Imprimer les versos en ordre inverse</label>
            <label class="pr-check"><input type="checkbox" id="pfRotate">Faire pivoter les versos de 180°</label>
          </div>
          <div class="pr-f">Calage du verso<small>Imprimez la page test, puis lisez à contre-jour où tombe la croix du recto.</small></div>
          <div class="pr-grid3">
            <label class="pr-f">Horizontal<small>mm</small><input type="number" id="pfVx" min="-10" max="10" step="0.5"></label>
            <label class="pr-f">Vertical<small>mm</small><input type="number" id="pfVy" min="-10" max="10" step="0.5"></label>
            <div class="pr-f"><span>&nbsp;</span><button type="button" class="pr-btn" id="pfTest">${icon("printer")}<span>Page test</span></button></div>
          </div>
          <div class="pr-grid3">
            <label class="pr-f">Prix d’une feuille<input type="number" id="pfPaper" min="0" step="any"></label>
            <label class="pr-f">Encre par page<small>page à 5 %</small><input type="number" id="pfInk" min="0" step="any"></label>
            <label class="pr-f">Devise<input type="text" id="pfCur" maxlength="6" autocomplete="off"></label>
          </div>
          <div class="pr-btns"><button type="button" class="pr-btn sm" id="pfNew">${icon("plus")}<span>Nouveau profil</span></button><button type="button" class="pr-btn sm" id="pfDel">${icon("trash-2")}<span>Supprimer</span></button></div>
        </div>
      </section>
      <section class="pr-sec">
        <h3>Pages</h3>
        <div class="pr-grid2">
          <label class="pr-f">Pages<input type="text" id="prRange" autocomplete="off" placeholder="Toutes (ex. 1-3, 5)"></label>
          <label class="pr-f">Copies<input type="number" id="prCopies" min="1" max="99" value="1"></label>
        </div>
      </section>
      <section class="pr-sec">
        <h3>Mise en page</h3>
        <div class="pr-seg wide" id="prLayout" role="radiogroup" aria-label="Pages par feuille">${LAYOUT_LABELS.map(([v, l]) => `<button type="button" role="radio" data-v="${v}" aria-checked="false">${l}</button>`).join("")}</div>
        <div class="pr-grid2">
          <label class="pr-f">Papier<select id="prPaper">${Object.entries(PAPERS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("")}</select></label>
          <label class="pr-f" id="prScaleWrap">Taille<select id="prScale"><option value="fit">Adapter à la feuille</option><option value="actual">Taille réelle (100 %)</option></select></label>
          <label class="pr-f">Rotation<select id="prRot"><option value="auto">Automatique</option><option value="0">Aucune</option><option value="90">90° à droite</option><option value="180">180°</option><option value="270">90° à gauche</option></select></label>
          <label class="pr-f" id="prPosterWrap" hidden>Affiche<select id="prPoster"><option value="2">2 × 2 feuilles</option><option value="3">3 × 3 feuilles</option><option value="4">4 × 4 feuilles</option></select></label>
        </div>
        <label class="pr-check"><input type="checkbox" id="prDuplex">Recto verso</label>
        <button type="button" class="pr-link" id="prRotReset" hidden>Annuler les rotations page par page</button>
      </section>
      <section class="pr-sec">
        <h3>Couleurs</h3>
        <div class="pr-modes" id="prModes" role="radiogroup" aria-label="Couleurs">${MODES.map(([v, l, h, bg]) => `<button type="button" class="pr-mode" role="radio" data-v="${v}" aria-checked="false"><i style="background:${bg}"></i><span>${l}</span><small>${h}</small></button>`).join("")}</div>
        <label class="pr-range" id="prEcoWrap" hidden>Économie<input type="range" id="prEco" min="15" max="75" step="5" aria-label="Intensité de l’économie d’encre"><output id="prEcoVal"></output></label>
        <div class="pr-sub"><span>Profil couleur</span><button type="button" class="pr-link" id="prFineBtn" aria-expanded="false">Réglages fins</button></div>
        <select id="prCProfile" aria-label="Profil couleur"></select>
        <div class="pr-box" id="prFine" hidden>
          <div class="pr-fine" id="prSliders"></div>
          <div class="pr-btns">
            <button type="button" class="pr-btn sm" id="prCSave">${icon("plus")}<span>Enregistrer</span></button>
            <button type="button" class="pr-btn sm" id="prCDel" hidden>${icon("trash-2")}<span>Supprimer</span></button>
            <button type="button" class="pr-btn sm" id="prCReset">Neutre</button>
          </div>
          <div class="pr-btns">
            <button type="button" class="pr-btn sm" id="prChart">${icon("printer")}<span>Planche de couleurs</span></button>
            <button type="button" class="pr-btn sm" id="prCExport">${icon("download")}<span>Exporter</span></button>
            <button type="button" class="pr-btn sm" id="prCImport">${icon("upload")}<span>Importer</span></button>
          </div>
          <p class="pr-help">Imprimez la planche, comparez, ajustez : le profil est retenu pour cette imprimante.</p>
          <input type="file" id="prCFile" accept=".json,application/json" hidden>
        </div>
        <div id="prSwWrap" hidden>
          <div class="pr-sub"><span>Couleurs du document</span><small>cliquez pour remplacer</small></div>
          <div class="pr-swatches" id="prSwatches" style="margin-top:8px"></div>
          <button type="button" class="pr-link" id="prSwReset" hidden style="margin-top:8px">Rétablir les couleurs</button>
          <input type="color" id="prSwPick" hidden>
        </div>
      </section>
      <section class="pr-sec">
        <h3>Destination</h3>
        <div class="pr-seg" id="prDest" role="radiogroup" aria-label="Destination"><button type="button" role="radio" data-v="printer" aria-checked="true">Mon imprimante</button><button type="button" role="radio" data-v="pro" aria-checked="false">Imprimeur professionnel</button></div>
        <div id="prProBox" class="pr-box" hidden>
          <p class="pr-help">Une page par feuille, au format fini, avec fond perdu et repères autour.</p>
          <label class="pr-check"><input type="checkbox" id="prMarks" checked>Traits de coupe et repères de calage</label>
          <label class="pr-check"><input type="checkbox" id="prBar" checked>Gamme de contrôle des couleurs</label>
          <label class="pr-check"><input type="checkbox" id="prInfo" checked>Ligne d’informations (nom, page, format, date)</label>
          <label class="pr-f">Fond perdu automatique<small>Si le PDF n’en a pas : les bords sont reflétés en miroir</small><select id="prBleed"><option value="0">Aucun</option><option value="3">3 mm</option><option value="5">5 mm</option></select></label>
          <div class="pr-btns"><button type="button" class="pr-btn sm" id="prCheck">${icon("eye")}<span>Contrôle avant impression</span></button></div>
        </div>
        <button type="button" class="pr-link" id="prEmbed" title="Le PDF d’origine, avec ces réglages joints : il se réimprimera à l’identique dans PDF Studio, ici ou chez un autre utilisateur.">Enregistrer le PDF avec ces réglages</button>
      </section>
    </div>
  </div>
  <div class="book-footer"><span id="prTip"></span><button type="button" id="prDownload">Télécharger le PDF</button><button type="button" id="prPrint" class="primary">${icon("printer")}<span id="prPrintLabel">Imprimer…</span></button></div>
</form>`;
document.body.append(dialog);

const ui = Object.fromEntries([
  "prDoc", "prStage", "prSheet", "prImg", "prGhost", "prMargin", "prEmpty", "prBusy", "prPrev", "prNext", "prPos", "prFace", "prLight", "prSummary", "prWarn",
  "prProfile", "prEdit", "prProfileHelp", "prBox", "pfName", "pfDuplex", "pfMargin", "pfColor", "pfManual", "pfReverse", "pfRotate", "pfVx", "pfVy", "pfTest",
  "pfPaper", "pfInk", "pfCur", "pfNew", "pfDel", "prRange", "prCopies", "prLayout", "prPaper", "prScaleWrap", "prScale", "prPosterWrap", "prPoster", "prDuplex",
  "prModes", "prEcoWrap", "prEco", "prEcoVal", "prSwWrap", "prSwatches", "prSwReset", "prSwPick", "prDest", "prProBox", "prMarks", "prBar", "prInfo",
  "prTip", "prDownload", "prPrint", "prPrintLabel",
  "prRotPage", "prViewSel", "prNotice", "prReport", "pfBrand", "prDriverTip", "prRot", "prRotReset", "prFineBtn", "prCProfile", "prFine", "prSliders",
  "prCSave", "prCDel", "prCReset", "prChart", "prCExport", "prCImport", "prCFile", "prBleed", "prCheck", "prEmbed",
].map((id) => [id, $(`#${id}`, dialog)]));

// ---------------------------------------------------------------------------
// Préférences : profils d'imprimante et derniers réglages
// ---------------------------------------------------------------------------

// Profils couleur : réglages fins (−100…100), mode et intensité facultatifs.
const SLIDERS = [["bright", "Luminosité"], ["contrast", "Contraste"], ["sat", "Saturation"], ["c", "Cyan"], ["m", "Magenta"], ["y", "Jaune"], ["k", "Noir"]];
function cleanAdjust(a) {
  const out = {};
  for (const key of Object.keys(NEUTRAL_ADJUST)) { const v = Number(a?.[key]); out[key] = Number.isFinite(v) ? Math.max(-100, Math.min(100, Math.round(v))) : 0; }
  return out;
}
function cleanColorProfile(p) {
  if (!p || typeof p !== "object" || typeof p.name !== "string" || !p.name.trim()) return null;
  const out = { id: typeof p.id === "string" && /^u[\w-]{1,30}$/.test(p.id) ? p.id : `u${Math.random().toString(36).slice(2, 10)}`, name: p.name.trim().slice(0, 40), adjust: cleanAdjust(p.adjust) };
  if (["original", "blacktext", "gray", "eco"].includes(p.mode)) out.mode = p.mode;
  if (Number.isFinite(p.eco)) out.eco = Math.max(15, Math.min(75, Math.round(p.eco)));
  return out;
}
const sameAdjust = (a, b) => Object.keys(NEUTRAL_ADJUST).every((k) => (a?.[k] || 0) === (b?.[k] || 0));
const colorProfiles = () => [...COLOR_PRESETS.map((p) => ({ ...p, builtin: true, adjust: { ...NEUTRAL_ADJUST, ...p.adjust } })), ...S.colorProfiles];
const colorProfileById = (id) => colorProfiles().find((p) => p.id === id) || null;
const colorProfileName = (p) => (p?.builtin ? t(p.name) : p?.name || "");
/** Chez l'imprimeur, les profils intégrés (pensés pour une imprimante de bureau) ne s'appliquent pas :
 *  l'imprimeur calibre sa machine. Les réglages personnels, eux, sont conservés. */
const builtinSkipped = () => S.dest === "pro" && !!colorProfileById(S.colorProfile)?.builtin && S.colorProfile !== "neutral";
const effectiveAdjust = () => (builtinSkipped() ? { ...NEUTRAL_ADJUST } : { ...S.adjust });

const S = {
  profiles: [{ ...DEFAULT_PROFILE }],
  current: "default",
  layout: "1", paper: "A4", scale: "fit", poster: 2, duplex: true,
  mode: "original", eco: 45, dest: "printer", pro: { marks: true, colorBar: true, info: true, autoBleed: 0 },
  rotation: "auto", adjust: { ...NEUTRAL_ADJUST }, colorProfile: "neutral", colorProfiles: [],
};
try {
  const p = JSON.parse(localStorage.getItem(PREFS) || "{}");
  if (Array.isArray(p.profiles) && p.profiles.length) S.profiles = p.profiles.map((x) => ({ ...DEFAULT_PROFILE, ...x }));
  for (const k of ["current", "layout", "paper", "scale", "poster", "duplex", "mode", "eco", "dest", "rotation", "colorProfile"]) if (p[k] !== undefined) S[k] = p[k];
  if (p.pro && typeof p.pro === "object") S.pro = { ...S.pro, ...p.pro };
  if (p.adjust && typeof p.adjust === "object") S.adjust = { ...NEUTRAL_ADJUST, ...cleanAdjust(p.adjust) };
  if (Array.isArray(p.colorProfiles)) S.colorProfiles = p.colorProfiles.map(cleanColorProfile).filter(Boolean).slice(0, 40);
} catch { /* préférences facultatives */ }
if (!PAPERS[S.paper]) S.paper = "A4";
const profile = () => S.profiles.find((p) => p.id === S.current) || S.profiles[0];

function savePrefs() {
  try {
    const { profiles, current, layout, paper, scale, poster, duplex, mode, eco, dest, pro, rotation, adjust, colorProfile, colorProfiles } = S;
    localStorage.setItem(PREFS, JSON.stringify({ profiles, current, layout, paper, scale, poster, duplex, mode, eco, dest, pro, rotation, adjust, colorProfile, colorProfiles }));
  } catch { /* stockage plein ou interdit */ }
}

// Document en cours et réglages propres à ce document.
const D = { bytes: null, name: "", password: null, token: 0, count: 0, colors: null, map: [], manualStep: 0, rotatePages: {}, view: "color", embedded: null };

// ---------------------------------------------------------------------------
// Worker (avec repli dans la page)
// ---------------------------------------------------------------------------

let worker, seq = 0;
const jobs = new Map();
let localEngine = null;
const sent = { worker: 0, local: 0 };

async function runLocal(op, args) {
  localEngine ||= Promise.all([import("./vendor/mupdf.js"), import("./print-engine.js?v=2")]);
  const [mupdf, engine] = await localEngine;
  if (op !== "source" && op !== "test" && sent.local !== D.token) { engine.runPrintOp(mupdf, "source", { bytes: D.bytes, password: D.password }); sent.local = D.token; }
  return engine.runPrintOp(mupdf, op, args);
}

function post(op, args) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    jobs.set(id, { op, args, resolve, reject });
    worker.postMessage({ id, op, args });
  });
}

async function call(op, args = {}) {
  if (worker === null) return runLocal(op, args);
  if (!worker) {
    try {
      worker = new Worker(new URL("./print-worker.js?v=2", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        const job = jobs.get(data.id);
        if (!job) return;
        jobs.delete(data.id);
        if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
      };
      worker.onerror = (e) => {
        // Worker indisponible : le travail continue dans la page.
        e.preventDefault?.(); worker?.terminate(); worker = null;
        for (const [id, job] of jobs) { jobs.delete(id); runLocal(job.op, job.args).then(job.resolve, job.reject); }
      };
    } catch { worker = null; return runLocal(op, args); }
  }
  if (op !== "source" && op !== "test" && sent.worker !== D.token) {
    await post("source", { bytes: D.bytes.slice(), password: D.password });
    sent.worker = D.token;
  }
  return post(op, args);
}

// ---------------------------------------------------------------------------
// Construction de l'aperçu
// ---------------------------------------------------------------------------

let timer = 0, runId = 0, result = null, pos = 0;
let sideUrls = [];

function schedule(ms = 120) {
  clearTimeout(timer);
  timer = setTimeout(() => { timer = 0; build(); }, ms);
}

function jobOptions() {
  const pf = profile();
  const pages = parseRange(ui.prRange.value, D.count);
  const duplexAllowed = pf.duplex !== "none";
  return {
    pages,
    layout: S.layout,
    paper: S.paper,
    scale: S.layout === "1" ? S.scale : "fit",
    poster: Number(S.poster) || 2,
    duplex: S.duplex && duplexAllowed && S.layout !== "poster",
    copies: Math.max(1, Math.min(99, Math.round(Number(ui.prCopies.value) || 1))),
    profile: pf,
    color: { mode: S.mode, strength: S.eco / 100, map: D.map, adjust: effectiveAdjust() },
    rotation: S.rotation === "auto" ? "auto" : Number(S.rotation) || 0,
    rotatePages: { ...D.rotatePages },
    destination: S.dest,
    pro: { marks: S.pro.marks, colorBar: S.pro.colorBar, info: S.pro.info, autoBleed: Number(S.pro.autoBleed) || 0 },
    name: cleanName(D.name),
  };
}

async function build() {
  if (!D.bytes) return;
  const id = ++runId;
  let opts;
  try { opts = jobOptions(); } catch (error) {
    showMessages([error.message], "error");
    return;
  }
  ui.prBusy.hidden = false;
  try {
    const r = await call("build", { opts });
    if (id !== runId) return;
    sideUrls.forEach((u) => u && URL.revokeObjectURL(u));
    sideUrls = [];
    result = { ...r, opts };
    D.manualStep = 0;
    pos = Math.min(pos, r.sides.length - 1);
    if (pos < 0) pos = 0;
    await showSide();
    summarize();
    const warn = [...r.warnings];
    if (S.layout === "booklet") warn.unshift(t("Livret : pliez la pile de feuilles en deux, puis agrafez au pli."));
    if (S.layout === "poster") warn.unshift(t("Affiche : coupez la marge d’une feuille sur deux et collez-les en suivant les lettres (A1, A2…)."));
    showMessages(warn);
    updateFooter();
  } catch (error) {
    if (id !== runId) return;
    console.error("Impression", error);
    showMessages([t("L’aperçu n’a pas pu être préparé : {0}", { 0: error.message || String(error) })], "error");
  } finally {
    if (id === runId) ui.prBusy.hidden = true;
  }
}

async function sideUrl(index) {
  if (sideUrls[index]) return sideUrls[index];
  const stageW = ui.prStage.clientWidth || 600;
  const width = Math.round(Math.min(1500, Math.max(400, stageW * (window.devicePixelRatio || 1))));
  const { png } = await call("render", { index, width, view: D.view });
  const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
  sideUrls[index] = url;
  return url;
}

const partner = (index) => {
  const s = result?.sides[index];
  if (!s) return -1;
  return result.sides.findIndex((x, i) => i !== index && x.sheet === s.sheet && x.side !== s.side);
};

async function showSide() {
  if (!result || !result.sides.length) return;
  const s = result.sides[pos];
  const token = runId;
  const url = await sideUrl(pos);
  if (token !== runId) return;
  // Feuille à l'échelle de la scène.
  const stage = ui.prStage.getBoundingClientRect();
  const maxW = Math.max(120, stage.width - 48), maxH = Math.max(120, stage.height - 48);
  const k = Math.min(maxW / s.w, maxH / s.h);
  ui.prSheet.style.width = `${s.w * k}px`;
  ui.prSheet.style.height = `${s.h * k}px`;
  ui.prImg.src = url;
  ui.prImg.alt = s.side === "front" ? t("Aperçu du recto") : t("Aperçu du verso");
  ui.prSheet.hidden = false;
  ui.prEmpty.hidden = true;
  // Zone que l'imprimante ne peut pas atteindre.
  const m = (Number(profile().margin) || 0) * MM;
  ui.prMargin.hidden = S.dest === "pro" || !m;
  Object.assign(ui.prMargin.style, { left: `${(m / s.w) * 100}%`, right: `${(m / s.w) * 100}%`, top: `${(m / s.h) * 100}%`, bottom: `${(m / s.h) * 100}%` });
  ui.prMargin.title = t("Limite de la zone imprimable");
  // Contre-jour : l'autre face, vue par transparence (retournée selon le bord de reliure).
  const other = partner(pos);
  ui.prLight.disabled = other < 0;
  if (ui.prLight.checked && other >= 0) {
    const ghost = await sideUrl(other);
    if (token !== runId) return;
    ui.prGhost.src = ghost;
    // Les versos sont imposés pour se lire en tournant la feuille affichée comme une page
    // de livre (bord long en portrait, bord court en paysage) : miroir gauche-droite.
    ui.prGhost.style.transform = "scaleX(-1)";
    ui.prGhost.hidden = false;
    ui.prSheet.classList.add("light");
  } else {
    ui.prGhost.hidden = true;
    ui.prSheet.classList.remove("light");
  }
  // Navigation
  const sheets = result.sheets;
  const label = S.dest === "pro" ? tn("Page {n0} / {n1}", s.sheet + 1, sheets) : `${tn("Feuille {n0} / {n1}", s.sheet + 1, sheets)} · ${s.side === "front" ? t("recto") : t("verso")}`;
  ui.prPos.textContent = label;
  ui.prPrev.disabled = pos <= 0;
  ui.prNext.disabled = pos >= result.sides.length - 1;
  ui.prFace.querySelectorAll("button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.face === s.side));
    b.disabled = b.dataset.face !== s.side && other < 0;
  });
}

function summarize() {
  const r = result, o = r.opts, pf = profile();
  const chips = [];
  const n = o.pages.length;
  chips.push([n > 1 ? tn("{n0} pages", n) : t("1 page"), true]);
  if (S.dest === "pro") {
    chips.push([t("Imprimeur : une page par feuille, avec repères"), false]);
  } else {
    chips.push([r.sheets > 1 ? tn("{n0} feuilles", r.sheets) : t("1 feuille"), true]);
    chips.push([PAPERS[S.paper].label, false]);
    if (!o.duplex) chips.push([t("Recto seul"), false]);
    else if (pf.duplex === "manual") chips.push([t("Recto verso manuel, en 2 passes"), false]);
    else chips.push([r.duplexEdge === "short" ? t("Recto verso, bord court") : t("Recto verso, bord long"), false]);
  }
  const turned = Object.keys(D.rotatePages).length;
  if (turned) chips.push([tn("{n0} page(s) pivotée(s)", turned), false]);
  const cp = colorProfileById(S.colorProfile);
  if (S.colorProfile === "custom") chips.push([t("Couleurs personnalisées"), false]);
  else if (builtinSkipped()) chips.push([t("Couleurs d’origine pour l’imprimeur"), false]);
  else if (cp && cp.id !== "neutral") chips.push([t("Profil couleur : {0}", { 0: colorProfileName(cp) }), false]);
  const cover = Math.max(0, r.average || 0);
  chips.push([tn("Encre ≈ {n0} % par face", fmtNum(cover * 100, cover < 0.1 ? 1 : 0)), false]);
  if (pf.color === false && (r.color || 0) > 0.002 && S.mode !== "gray") chips.push([t("Imprimante noir et blanc : les couleurs sortiront en gris"), false]);
  const cost = estimateCost(pf, { sheets: S.dest === "pro" ? 0 : r.sheets, sides: r.sides.length, average: cover });
  if (cost.known) chips.push([t("Coût ≈ {0}", { 0: `${fmtNum(cost.total, cost.total < 10 ? 2 : 0)} ${pf.currency || ""}`.trim() }), true]);
  ui.prSummary.replaceChildren(...chips.map(([text, strong]) => Object.assign(document.createElement("li"), { textContent: text, className: strong ? "strong" : "" })));
}

function showMessages(list, kind = "warn") {
  ui.prWarn.replaceChildren();
  if (!list.length) return;
  const box = document.createElement("div");
  box.className = `br-message br-${kind}`;
  const ul = document.createElement("ul");
  ul.style.margin = "0";
  for (const w of list) { const li = document.createElement("li"); li.textContent = t(w); ul.append(li); }
  box.append(ul);
  ui.prWarn.append(box);
}

// ---------------------------------------------------------------------------
// Réglages → interface
// ---------------------------------------------------------------------------

const setChecked = (group, value) => group.querySelectorAll("[role=radio]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.v === String(value))));

function renderProfiles() {
  ui.prProfile.replaceChildren(...S.profiles.map((p) => Object.assign(document.createElement("option"), { value: p.id, textContent: profileName(p) })));
  ui.prProfile.value = profile().id;
  const pf = profile();
  ui.pfName.value = pf.name;
  ui.pfDuplex.value = pf.duplex;
  ui.pfMargin.value = pf.margin;
  ui.pfColor.checked = pf.color !== false;
  ui.pfReverse.checked = !!pf.manualReverse;
  ui.pfRotate.checked = !!pf.manualRotate;
  ui.pfVx.value = pf.versoX;
  ui.pfVy.value = pf.versoY;
  ui.pfPaper.value = pf.paperCost || "";
  ui.pfInk.value = pf.inkCost || "";
  ui.pfCur.value = pf.currency || "";
  ui.pfManual.hidden = pf.duplex !== "manual";
  ui.pfDel.hidden = S.profiles.length < 2;
  const groups = new Map();
  for (const b of PRINTER_PRESETS) { if (!groups.has(b.brand)) groups.set(b.brand, []); groups.get(b.brand).push(b); }
  ui.pfBrand.replaceChildren(Object.assign(document.createElement("option"), { value: "", textContent: t("Autre / non précisé") }),
    ...[...groups].map(([brand, list]) => {
      const g = document.createElement("optgroup");
      g.label = brand === "Autres" ? t("Autres") : brand;
      g.append(...list.map((b) => Object.assign(document.createElement("option"), { value: b.id, textContent: t(b.name) })));
      return g;
    }));
  const preset = PRINTER_PRESETS.find((b) => b.id === pf.brand);
  ui.pfBrand.value = preset ? preset.id : "";
  ui.prDriverTip.hidden = !preset;
  if (preset) {
    ui.prDriverTip.innerHTML = `${icon("printer")}<span></span>`;
    ui.prDriverTip.lastChild.textContent = t(DRIVER_TIPS[preset.tip]);
  }
  const bits = [pf.color === false ? t("Noir et blanc") : t("Couleur")];
  bits.push(pf.duplex === "auto" ? t("recto verso automatique") : pf.duplex === "manual" ? t("recto verso manuel") : t("recto seul"));
  bits.push(tn("marge {n0} mm", fmtNum(pf.margin, 1)));
  if (pf.versoX || pf.versoY) bits.push(t("verso calé"));
  const pfColors = colorProfileById(pf.colorProfile);
  if (pfColors && pfColors.id !== "neutral") bits.push(t("couleurs : {0}", { 0: colorProfileName(pfColors) }));
  ui.prProfileHelp.textContent = bits.join(" · ");
}

function renderSettings() {
  setChecked(ui.prLayout, S.layout);
  ui.prPaper.value = S.paper;
  ui.prScale.value = S.scale;
  ui.prPoster.value = String(S.poster);
  ui.prScaleWrap.hidden = S.layout !== "1" || S.dest === "pro";
  ui.prPosterWrap.hidden = S.layout !== "poster" || S.dest === "pro";
  const pf = profile();
  ui.prDuplex.checked = S.duplex && pf.duplex !== "none";
  ui.prDuplex.disabled = pf.duplex === "none" || S.layout === "poster" || S.dest === "pro";
  setChecked(ui.prModes, S.mode);
  ui.prEcoWrap.hidden = S.mode !== "eco";
  ui.prEco.value = S.eco;
  ui.prEcoVal.textContent = `${S.eco} %`;
  setChecked(ui.prDest, S.dest);
  ui.prProBox.hidden = S.dest !== "pro";
  ui.prMarks.checked = S.pro.marks; ui.prBar.checked = S.pro.colorBar; ui.prInfo.checked = S.pro.info;
  ui.prLayout.querySelectorAll("button").forEach((b) => { b.disabled = S.dest === "pro"; });
  ui.prPaper.disabled = S.dest === "pro";
  ui.prRot.value = String(S.rotation);
  ui.prRotReset.hidden = !Object.keys(D.rotatePages).length;
  ui.prBleed.value = String(S.pro.autoBleed || 0);
  ui.prViewSel.value = D.view;
  renderColorProfiles();
}

function renderColorProfiles() {
  const list = colorProfiles();
  const opt = (p) => Object.assign(document.createElement("option"), { value: p.id, textContent: colorProfileName(p) });
  const items = list.filter((p) => p.builtin).map(opt);
  const mine = list.filter((p) => !p.builtin);
  if (mine.length) { const g = document.createElement("optgroup"); g.label = t("Mes profils"); g.append(...mine.map(opt)); items.push(g); }
  if (S.colorProfile === "custom" || !colorProfileById(S.colorProfile)) items.push(Object.assign(document.createElement("option"), { value: "custom", textContent: t("Personnalisé") }));
  ui.prCProfile.replaceChildren(...items);
  ui.prCProfile.value = colorProfileById(S.colorProfile) ? S.colorProfile : "custom";
  ui.prCDel.hidden = !S.colorProfiles.some((p) => p.id === S.colorProfile);
  if (!ui.prSliders.childElementCount) {
    for (const [key, label] of SLIDERS) {
      const id = `prAdj-${key}`;
      const l = Object.assign(document.createElement("label"), { htmlFor: id, textContent: t(label) });
      const r = Object.assign(document.createElement("input"), { type: "range", id, min: -50, max: 50, step: 1 });
      r.dataset.k = key;
      const o = document.createElement("output");
      o.dataset.k = key;
      ui.prSliders.append(l, r, o);
    }
  }
  ui.prSliders.querySelectorAll("input").forEach((r) => { r.value = S.adjust[r.dataset.k] || 0; });
  ui.prSliders.querySelectorAll("output").forEach((o) => { const v = S.adjust[o.dataset.k] || 0; o.textContent = v > 0 ? `+${v}` : String(v); });
}

/** Applique un profil couleur (et le retient pour l'imprimante en cours). */
function applyColorProfile(id, { remember = true } = {}) {
  const cp = colorProfileById(id);
  if (!cp) return;
  S.colorProfile = cp.id;
  S.adjust = { ...NEUTRAL_ADJUST, ...cp.adjust };
  if (cp.mode) S.mode = cp.mode;
  if (cp.eco) S.eco = cp.eco;
  if (remember) profile().colorProfile = cp.id;
}

function updateFooter() {
  const pf = profile();
  const o = result?.opts;
  const manual = o && o.duplex && pf.duplex === "manual" && S.dest !== "pro";
  if (manual) ui.prPrintLabel.textContent = D.manualStep === 1 ? t("2. Imprimer les versos") : t("1. Imprimer les rectos");
  else ui.prPrintLabel.textContent = t("Imprimer…");
  const parts = [t("Dans la fenêtre d’impression : choisissez « {0} »", { 0: profileName(pf) }), t("taille réelle (100 %)")];
  if (S.dest === "pro") parts.splice(0, parts.length, t("Envoyez ce PDF à votre imprimeur : format fini et repères de coupe sont inclus."));
  else if (o?.duplex && pf.duplex === "auto") parts.push(result?.duplexEdge === "short" ? t("recto verso, retourner sur le bord court") : t("recto verso, retourner sur le bord long"));
  else if (manual) parts.push(t("recto seul : PDF Studio gère les deux passes"));
  ui.prTip.textContent = parts.join(", ") + (S.dest === "pro" ? "" : ".");
}

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------

const radioGroup = (group, fn) => group.addEventListener("click", (e) => {
  const b = e.target instanceof Element ? e.target.closest("[role=radio]") : null;
  if (!b || b.disabled) return;
  fn(b.dataset.v);
});
radioGroup(ui.prLayout, (v) => {
  S.layout = v;
  if (v === "booklet") S.duplex = true;
  pos = 0; renderSettings(); savePrefs(); schedule(0);
});
radioGroup(ui.prModes, (v) => { S.mode = v; renderSettings(); savePrefs(); schedule(0); });
radioGroup(ui.prDest, (v) => {
  S.dest = v; pos = 0; renderSettings(); savePrefs(); schedule(0);
  if (v === "pro") runPreflight(); else ui.prReport.replaceChildren();
});
ui.prPaper.addEventListener("change", () => { S.paper = ui.prPaper.value; savePrefs(); schedule(0); });
ui.prScale.addEventListener("change", () => { S.scale = ui.prScale.value; savePrefs(); schedule(0); });
ui.prPoster.addEventListener("change", () => { S.poster = Number(ui.prPoster.value); pos = 0; savePrefs(); schedule(0); });
ui.prDuplex.addEventListener("change", () => { S.duplex = ui.prDuplex.checked; pos = 0; savePrefs(); schedule(0); });
ui.prEco.addEventListener("input", () => { S.eco = Number(ui.prEco.value); ui.prEcoVal.textContent = `${S.eco} %`; schedule(250); });
ui.prEco.addEventListener("change", savePrefs);
for (const [el, key] of [[ui.prMarks, "marks"], [ui.prBar, "colorBar"], [ui.prInfo, "info"]]) el.addEventListener("change", () => { S.pro[key] = el.checked; savePrefs(); schedule(0); });
ui.prRange.addEventListener("input", () => { pos = 0; schedule(500); });
ui.prCopies.addEventListener("input", () => schedule(400));

// Rotation : toutes les pages, ou celles de la face affichée.
ui.prRot.addEventListener("change", () => { S.rotation = ui.prRot.value === "auto" ? "auto" : Number(ui.prRot.value); savePrefs(); schedule(0); });
ui.prRotPage.addEventListener("click", () => {
  const s = result?.sides[pos];
  if (!s?.pages?.length) return;
  for (const i of new Set(s.pages)) {
    const d = ((Number(D.rotatePages[i]) || 0) + 90) % 360;
    if (d) D.rotatePages[i] = d; else delete D.rotatePages[i];
  }
  renderSettings(); schedule(0);
});
ui.prRotReset.addEventListener("click", () => { D.rotatePages = {}; renderSettings(); schedule(0); });

// Aperçu des encres : couleurs, une plaque, ou l'encre totale.
ui.prViewSel.addEventListener("change", () => {
  D.view = ui.prViewSel.value;
  sideUrls.forEach((u) => u && URL.revokeObjectURL(u));
  sideUrls = [];
  showSide();
  if (D.view === "tac") showMessages([t("Encre totale : plus c’est sombre, plus il y a d’encre. En rouge : au-delà de 300 %, le papier risque de gondoler ou de maculer.")], "info");
  else if (D.view !== "color") showMessages([t("Aperçu d’une seule encre, comme la plaque d’un imprimeur ou le tambour d’un duplicateur.")], "info");
});

// Profils couleur et réglages fins.
ui.prCProfile.addEventListener("change", () => {
  if (ui.prCProfile.value === "custom") return;
  applyColorProfile(ui.prCProfile.value);
  renderSettings(); renderProfiles(); savePrefs(); schedule(0);
});
ui.prFineBtn.addEventListener("click", () => {
  ui.prFine.hidden = !ui.prFine.hidden;
  ui.prFineBtn.setAttribute("aria-expanded", String(!ui.prFine.hidden));
});
ui.prSliders.addEventListener("input", (e) => {
  const r = e.target;
  if (!(r instanceof HTMLInputElement)) return;
  S.adjust = { ...S.adjust, [r.dataset.k]: Number(r.value) };
  const cp = colorProfileById(S.colorProfile);
  if (!cp || !sameAdjust(cp.adjust, S.adjust)) S.colorProfile = "custom";
  const o = ui.prSliders.querySelector(`output[data-k="${r.dataset.k}"]`);
  if (o) o.textContent = r.value > 0 ? `+${r.value}` : r.value;
  if (ui.prCProfile.value !== S.colorProfile) renderColorProfiles();
  schedule(350);
});
ui.prSliders.addEventListener("change", savePrefs);
ui.prCReset.addEventListener("click", () => { applyColorProfile("neutral"); renderSettings(); renderProfiles(); savePrefs(); schedule(0); });
ui.prCSave.addEventListener("click", () => {
  const current = colorProfileById(S.colorProfile);
  const name = prompt(t("Nom du profil couleur :"), current && !current.builtin ? current.name : t("Mon profil couleur"));
  if (!name?.trim()) return;
  const existing = S.colorProfiles.find((p) => p.name === name.trim());
  const cp = cleanColorProfile({ id: existing?.id, name, adjust: S.adjust, mode: S.mode, eco: S.eco });
  S.colorProfiles = existing ? S.colorProfiles.map((p) => (p === existing ? cp : p)) : [...S.colorProfiles, cp];
  applyColorProfile(cp.id);
  renderSettings(); renderProfiles(); savePrefs();
  showMessages([t("Profil couleur « {0} » enregistré : il est retenu pour l’imprimante « {1} ».", { 0: cp.name, 1: profileName(profile()) })], "info");
});
ui.prCDel.addEventListener("click", () => {
  const cp = S.colorProfiles.find((p) => p.id === S.colorProfile);
  if (!cp || !confirm(t("Supprimer le profil couleur « {0} » ?", { 0: cp.name }))) return;
  S.colorProfiles = S.colorProfiles.filter((p) => p !== cp);
  for (const pf of S.profiles) if (pf.colorProfile === cp.id) pf.colorProfile = "neutral";
  applyColorProfile("neutral");
  renderSettings(); renderProfiles(); savePrefs(); schedule(0);
});
ui.prCExport.addEventListener("click", () => {
  const cp = colorProfileById(S.colorProfile);
  const data = { app: "PDF Studio", type: "profil-couleur", v: 1, name: cp && S.colorProfile !== "custom" ? colorProfileName(cp) : t("Mon profil couleur"), mode: S.mode, eco: S.eco, adjust: S.adjust };
  const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href, download: `${cleanName(data.name)}.pdfstudio-couleur.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
});
ui.prCImport.addEventListener("click", () => { ui.prCFile.value = ""; ui.prCFile.click(); });
ui.prCFile.addEventListener("change", async () => {
  const file = ui.prCFile.files?.[0];
  if (!file) return;
  try {
    if (file.size > 100_000) throw new Error("big");
    const data = JSON.parse(await file.text());
    const cp = cleanColorProfile({ ...data, id: undefined });
    if (!cp || data.app !== "PDF Studio") throw new Error("format");
    S.colorProfiles = [...S.colorProfiles.filter((p) => p.name !== cp.name), cp];
    applyColorProfile(cp.id);
    renderSettings(); renderProfiles(); savePrefs(); schedule(0);
    showMessages([t("Profil couleur « {0} » importé.", { 0: cp.name })], "info");
  } catch {
    showMessages([t("Ce fichier n’est pas un profil couleur de PDF Studio.")], "error");
  }
});
ui.prChart.addEventListener("click", async () => {
  ui.prChart.disabled = true;
  try {
    let opts;
    try { opts = jobOptions(); } catch { opts = { profile: profile(), color: { mode: S.mode, strength: S.eco / 100, adjust: { ...S.adjust } } }; }
    const labels = Object.fromEntries(CHART_TEXT.map((x) => [x, t(x)]));
    const r = await call("chart", { paper: S.paper, labels, colors: (D.colors || []).map((c) => c.hex).filter((h) => h !== "#ffffff"), opts: { color: { ...opts.color, map: [] }, profile: opts.profile } });
    printBytes(r.bytes, t("Planche de couleurs"));
    showMessages([t("Planche envoyée avec le profil couleur actuel. Comparez-la à l’écran, ajustez les réglages fins, puis réimprimez.")], "info");
  } catch (error) {
    showMessages([error.message || String(error)], "error");
  } finally { ui.prChart.disabled = false; }
});

// Imprimeur : fond perdu automatique et contrôle avant impression.
ui.prBleed.addEventListener("change", () => { S.pro.autoBleed = Number(ui.prBleed.value) || 0; savePrefs(); schedule(0); });
async function runPreflight() {
  if (!D.bytes) return;
  const token = D.token;
  ui.prCheck.disabled = true;
  ui.prReport.replaceChildren(Object.assign(document.createElement("p"), { className: "pr-help", textContent: t("Contrôle en cours…") }));
  try {
    let pages = null;
    try { pages = parseRange(ui.prRange.value, D.count); } catch { /* toutes les pages */ }
    const rep = await call("preflight", { pages });
    if (token !== D.token) return;
    const box = Object.assign(document.createElement("ul"), { className: "pr-report" });
    const bad = rep.items.filter((i) => i.level === "error" || i.level === "warn").length;
    const head = document.createElement("h4");
    head.append(Object.assign(document.createElement("span"), { textContent: t("Contrôle avant impression") }), Object.assign(document.createElement("small"), { textContent: bad ? tn("{n0} point(s) à vérifier", bad) : t("Prêt pour l’imprimeur") }));
    box.append(head);
    const mark = { ok: "✓", info: "i", warn: "!", error: "✕" };
    for (const it of rep.items) {
      const li = Object.assign(document.createElement("li"), { className: it.level });
      li.append(Object.assign(document.createElement("b"), { textContent: mark[it.level] || "·" }), Object.assign(document.createElement("span"), { textContent: t(it.text) }));
      if (it.pages?.length) li.append(Object.assign(document.createElement("small"), { textContent: t("Pages : {0}", { 0: it.pages.join(", ") }) }));
      box.append(li);
    }
    ui.prReport.replaceChildren(box);
  } catch (error) {
    ui.prReport.replaceChildren();
    showMessages([error.message || String(error)], "error");
  } finally { ui.prCheck.disabled = false; }
}
ui.prCheck.addEventListener("click", runPreflight);

// Réglages joints au PDF d'origine, pour réimprimer à l'identique (couvertures partagées…).
function currentSettings() {
  return sanitizeSettings({
    name: cleanName(D.name), layout: S.layout, paper: S.paper, duplex: S.duplex, scale: S.scale, dest: S.dest, poster: Number(S.poster),
    rotation: S.rotation, rotatePages: D.rotatePages,
    color: { mode: S.mode, strength: S.eco / 100, map: D.map, adjust: effectiveAdjust() },
    pro: { ...S.pro },
  });
}
ui.prEmbed.addEventListener("click", async () => {
  try {
    const { bytes } = await call("embed", { settings: currentSettings() });
    download(bytes, `${cleanName(D.name)} - ${t("réglages d’impression")}.pdf`);
    showMessages([t("PDF enregistré avec ses réglages d’impression : à l’ouverture dans l’espace d’impression, ils seront appliqués automatiquement.")], "info");
  } catch (error) {
    showMessages([error.message || String(error)], "error");
  }
});

/** Applique les réglages trouvés dans le PDF, avec possibilité de revenir aux siens. */
function applyEmbedded(set) {
  const before = { S: JSON.parse(JSON.stringify({ layout: S.layout, paper: S.paper, duplex: S.duplex, scale: S.scale, dest: S.dest, poster: S.poster, rotation: S.rotation, mode: S.mode, eco: S.eco, adjust: S.adjust, colorProfile: S.colorProfile, pro: S.pro })), map: D.map, rotatePages: D.rotatePages };
  for (const k of ["layout", "paper", "duplex", "scale", "dest", "poster", "rotation"]) if (set[k] !== undefined) S[k] = set[k];
  if (set.color) {
    if (set.color.mode) S.mode = set.color.mode;
    if (set.color.strength != null) S.eco = Math.max(15, Math.min(75, Math.round(set.color.strength * 100)));
    if (set.color.adjust) { S.adjust = { ...NEUTRAL_ADJUST, ...set.color.adjust }; const same = colorProfiles().find((p) => sameAdjust(p.adjust, S.adjust)); S.colorProfile = same ? same.id : "custom"; }
    if (set.color.map) D.map = set.color.map;
  }
  if (set.pro) S.pro = { ...S.pro, ...set.pro };
  if (set.rotatePages) D.rotatePages = { ...set.rotatePages };
  const box = Object.assign(document.createElement("div"), { className: "br-message br-info pr-notice" });
  box.append(Object.assign(document.createElement("span"), { textContent: t("Ce PDF contient ses réglages d’impression : ils sont appliqués pour retrouver les couleurs et la mise en page d’origine.") }));
  const undo = Object.assign(document.createElement("button"), { type: "button", className: "pr-btn sm", textContent: t("Ignorer") });
  undo.addEventListener("click", () => {
    Object.assign(S, before.S);
    D.map = before.map; D.rotatePages = before.rotatePages;
    ui.prNotice.replaceChildren();
    renderSettings(); renderSwatches(); schedule(0);
  });
  box.append(undo);
  ui.prNotice.replaceChildren(box);
}

ui.prPrev.addEventListener("click", () => { if (pos > 0) { pos--; showSide(); } });
ui.prNext.addEventListener("click", () => { if (result && pos < result.sides.length - 1) { pos++; showSide(); } });
ui.prFace.addEventListener("click", (e) => {
  const b = e.target instanceof Element ? e.target.closest("[role=radio]") : null;
  if (!b || b.disabled || !result) return;
  if (result.sides[pos]?.side === b.dataset.face) return;
  const other = partner(pos);
  if (other >= 0) { pos = other; showSide(); }
});
ui.prLight.addEventListener("change", () => showSide());
dialog.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === "ArrowRight" || e.key === "PageDown") { ui.prNext.click(); e.preventDefault(); }
  if (e.key === "ArrowLeft" || e.key === "PageUp") { ui.prPrev.click(); e.preventDefault(); }
});

// Profils d'imprimante
ui.prEdit.addEventListener("click", () => {
  ui.prBox.hidden = !ui.prBox.hidden;
  ui.prEdit.setAttribute("aria-expanded", String(!ui.prBox.hidden));
  if (!ui.prBox.hidden) ui.pfName.focus();
});
ui.prProfile.addEventListener("change", () => {
  S.current = ui.prProfile.value;
  if (profile().colorProfile) applyColorProfile(profile().colorProfile, { remember: false });
  if (profile().color === false && S.mode === "original") S.mode = "gray";
  renderProfiles(); renderSettings(); savePrefs(); schedule(0);
});
const profileFields = [
  [ui.pfName, "name", (v) => v.trim().slice(0, 40) || t("Mon imprimante")],
  [ui.pfDuplex, "duplex", (v) => v],
  [ui.pfMargin, "margin", (v) => clampNum(v, 0, 20, 4)],
  [ui.pfColor, "color", (_, el) => el.checked],
  [ui.pfReverse, "manualReverse", (_, el) => el.checked],
  [ui.pfRotate, "manualRotate", (_, el) => el.checked],
  [ui.pfVx, "versoX", (v) => clampNum(v, -10, 10, 0)],
  [ui.pfVy, "versoY", (v) => clampNum(v, -10, 10, 0)],
  [ui.pfPaper, "paperCost", (v) => clampNum(v, 0, 1e7, 0)],
  [ui.pfInk, "inkCost", (v) => clampNum(v, 0, 1e7, 0)],
  [ui.pfCur, "currency", (v) => v.trim().slice(0, 6)],
];
for (const [el, key, read] of profileFields) {
  el.addEventListener("change", () => {
    const pf = profile();
    pf[key] = read(el.value, el);
    const keepFocus = document.activeElement;
    renderProfiles(); renderSettings(); savePrefs(); schedule(0);
    keepFocus?.focus?.();
  });
}
ui.pfBrand.addEventListener("change", () => {
  const pf = profile();
  const preset = PRINTER_PRESETS.find((b) => b.id === ui.pfBrand.value);
  if (!preset) { delete pf.brand; renderProfiles(); savePrefs(); return; }
  const { id, brand, name, short, tip, colorProfile, ...values } = preset;
  const generic = !pf.name || pf.name === "Mon imprimante" || pf.name === t("Mon imprimante") || /^(Imprimante|Printer|Impresora|Impressora) \d+$/.test(pf.name) || PRINTER_PRESETS.some((b) => t(b.short) === pf.name);
  Object.assign(pf, values, { brand: id });
  if (generic) pf.name = t(short);
  applyColorProfile(colorProfile);
  if (pf.color === false && S.mode === "original") S.mode = "gray";
  renderProfiles(); renderSettings(); savePrefs(); schedule(0);
  showMessages([t("Réglages de départ appliqués pour « {0} » : marge, recto verso et profil couleur. Imprimez la page test pour caler le verso.", { 0: t(name) })], "info");
});
function clampNum(v, lo, hi, d) { const n = Number(String(v).replace(",", ".")); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; }
ui.pfNew.addEventListener("click", () => {
  const id = `p${Date.now().toString(36)}`;
  S.profiles.push({ ...DEFAULT_PROFILE, id, name: tn("Imprimante {n0}", S.profiles.length + 1) });
  S.current = id;
  renderProfiles(); renderSettings(); savePrefs(); schedule(0);
  ui.pfName.select();
});
ui.pfDel.addEventListener("click", () => {
  if (S.profiles.length < 2) return;
  const pf = profile();
  if (!confirm(t("Supprimer le profil « {0} » ?", { 0: profileName(pf) }))) return;
  S.profiles = S.profiles.filter((p) => p !== pf);
  S.current = S.profiles[0].id;
  renderProfiles(); renderSettings(); savePrefs(); schedule(0);
});
ui.pfTest.addEventListener("click", async () => {
  try {
    const { bytes } = await call("test", { paper: S.paper === "Letter" || S.paper === "Legal" ? S.paper : "A4" });
    printBytes(bytes, t("Page test recto verso"));
    showMessages([t("Page test envoyée : imprimez-la en recto verso, taille réelle. Regardez le verso à contre-jour et notez où tombe la croix du recto sur les réglettes.")], "info");
  } catch (error) {
    showMessages([error.message || String(error)], "error");
  }
});

// Couleurs du document : remplacement d'une couleur par une autre.
let swTarget = null;
function renderSwatches() {
  const list = (D.colors || []).filter((c) => c.hex !== "#ffffff").slice(0, 12);
  ui.prSwWrap.hidden = !list.length;
  ui.prSwatches.replaceChildren(...list.map((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pr-sw";
    b.style.background = c.hex;
    const m = D.map.find((x) => x.from === c.hex);
    if (m) {
      b.dataset.to = m.to;
      const half = document.createElement("span");
      half.style.background = m.to;
      b.append(half);
    }
    b.title = m ? t("{0} remplacée par {1}", { 0: c.hex.toUpperCase(), 1: m.to.toUpperCase() }) : `${c.hex.toUpperCase()}${c.text ? ` · ${t("texte")}` : ""}`;
    b.setAttribute("aria-label", b.title);
    b.addEventListener("click", () => {
      swTarget = c.hex;
      ui.prSwPick.value = m?.to || c.hex;
      ui.prSwPick.click();
    });
    return b;
  }));
  ui.prSwReset.hidden = !D.map.length;
}
ui.prSwPick.addEventListener("change", () => {
  if (!swTarget) return;
  const to = ui.prSwPick.value.toLowerCase();
  D.map = D.map.filter((x) => x.from !== swTarget);
  if (to !== swTarget) D.map.push({ from: swTarget, to });
  swTarget = null;
  renderSwatches(); schedule(0);
});
ui.prSwReset.addEventListener("click", () => { D.map = []; renderSwatches(); schedule(0); });

// ---------------------------------------------------------------------------
// Impression et téléchargement
// ---------------------------------------------------------------------------

function cleanName(name) {
  return String(name || "Document").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Document";
}

function download(bytes, filename) {
  const href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
let frame = null;
function printBytes(bytes, label) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  // Safari n'imprime pas un PDF placé dans un cadre caché : il s'ouvre dans un onglet.
  if (isSafari) {
    const w = window.open(url, "_blank");
    if (!w) download(bytes, `${cleanName(D.name)} - ${label || t("impression")}.pdf`);
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return;
  }
  frame?.remove();
  frame = document.createElement("iframe");
  frame.className = "pr-frame";
  frame.title = t("Document à imprimer");
  frame.addEventListener("load", () => {
    setTimeout(() => {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch {
        const w = window.open(url, "_blank");
        if (!w) download(bytes, `${cleanName(D.name)} - ${t("impression")}.pdf`);
      }
    }, 300);
  }, { once: true });
  frame.src = url;
  dialog.append(frame);
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

async function ready() {
  if (!result || timer) { clearTimeout(timer); timer = 0; await build(); }
  return result;
}

ui.prDownload.addEventListener("click", async () => {
  const r = await ready();
  if (!r) return;
  const suffix = S.dest === "pro" ? t("imprimeur") : S.layout === "booklet" ? t("livret") : S.layout === "poster" ? t("affiche") : t("impression");
  download(r.bytes, `${cleanName(D.name)} - ${suffix}.pdf`);
});

ui.prPrint.addEventListener("click", async () => {
  const r = await ready();
  if (!r) return;
  const pf = profile();
  const manual = r.opts.duplex && pf.duplex === "manual" && S.dest !== "pro";
  if (!manual) { printBytes(r.bytes); return; }
  // Recto verso manuel : rectos d'abord, puis versos une fois la pile remise dans le bac.
  const step = D.manualStep === 1 ? "back" : "front";
  ui.prPrint.disabled = true;
  try {
    const part = await call("build", { opts: { ...r.opts, manual: step }, keep: false });
    printBytes(part.bytes);
    if (step === "front") {
      D.manualStep = 1;
      showMessages([t("Quand les rectos sont sortis, reprenez la pile sans changer l’ordre et remettez-la dans le bac, face imprimée tournée comme l’indique votre imprimante. Puis cliquez sur « 2. Imprimer les versos »."),
        pf.manualReverse ? t("Les versos sortiront en ordre inverse, pour correspondre à la pile.") : t("Les versos sortiront dans l’ordre normal.")], "info");
    } else {
      D.manualStep = 0;
      showMessages([t("Versos envoyés. Si un verso est à l’envers, cochez « Faire pivoter les versos de 180° » dans les réglages de l’imprimante.")], "info");
    }
    updateFooter();
  } catch (error) {
    showMessages([error.message || String(error)], "error");
  } finally {
    ui.prPrint.disabled = false;
  }
});

// ---------------------------------------------------------------------------
// Ouverture
// ---------------------------------------------------------------------------

/**
 * Ouvre l'espace d'impression.
 * { bytes, name, password, preset: { layout, duplex, paper, mode } } ; sans bytes, le document ouvert dans PDF Studio.
 */
export async function openPrint({ bytes, name, password, preset } = {}) {
  const doc = window.pdfStudioDoc;
  const external = !!bytes;
  if (!bytes) {
    if (!doc?.count?.()) return;
    bytes = doc.bytes();
    name = doc.name();
    password = doc.password?.() || null;
  }
  if (!(bytes instanceof Uint8Array) || !bytes.length) return;
  D.bytes = bytes;
  D.name = name || "Document";
  D.password = password || null;
  D.token++;
  D.colors = null;
  D.map = [];
  D.manualStep = 0;
  D.rotatePages = {};
  D.view = "color";
  result = null; pos = 0;
  sideUrls.forEach((u) => u && URL.revokeObjectURL(u));
  sideUrls = [];
  if (preset) for (const k of ["layout", "duplex", "paper", "mode"]) if (preset[k] !== undefined) S[k] = preset[k];
  if (preset) S.dest = "printer";
  ui.prRange.value = "";
  ui.prCopies.value = "1";
  ui.prDoc.textContent = D.name;
  ui.prSheet.hidden = true;
  ui.prEmpty.hidden = false;
  ui.prEmpty.textContent = t("Préparation de l’aperçu…");
  ui.prSummary.replaceChildren();
  ui.prWarn.replaceChildren();
  ui.prNotice.replaceChildren();
  ui.prReport.replaceChildren();
  ui.prBox.hidden = true;
  ui.prEdit.setAttribute("aria-expanded", "false");
  renderProfiles();
  renderSettings();
  renderSwatches();
  if (!dialog.open) dialog.showModal();
  // Nombre de pages : lu par le moteur lors du premier aperçu.
  D.count = external ? await countPages(bytes, password) : doc.count();
  ui.prRange.placeholder = D.count > 1 ? t("Toutes (1-{0})", { 0: D.count }) : t("Toutes");
  updateFooter();
  // Réglages joints au PDF (par PDF Studio) : appliqués avant le premier aperçu.
  if (!preset) {
    const set = await call("readSettings", {}).catch(() => null);
    if (set && Object.keys(set).length) { applyEmbedded(set); renderSettings(); }
  }
  await build();
  if (S.dest === "pro") runPreflight();
  ui.prPrint.focus();
  // Couleurs du document, après le premier aperçu.
  const token = D.token;
  call("colors", {}).then((list) => { if (token === D.token) { D.colors = list; renderSwatches(); } }).catch(() => {});
}

async function countPages(bytes, password) {
  const mupdf = await import("./vendor/mupdf.js");
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  try {
    if (doc.needsPassword() && password) doc.authenticatePassword(password);
    return doc.countPages();
  } finally { doc.destroy(); }
}

$("#prClose", dialog).addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { frame?.remove(); frame = null; });
window.addEventListener("resize", () => { if (dialog.open && result) showSide(); });

$("#btnPrint")?.addEventListener("click", () => openPrint());

// Ctrl+P / Cmd+P : l'espace d'impression remplace l'impression de la page web.
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "p") return;
  if (!window.pdfStudioDoc?.count?.()) return;
  if (document.querySelector("dialog[open]:not(#printDlg)")) return;
  e.preventDefault();
  if (!dialog.open) openPrint();
}, true);

window.pdfStudioPrint = { open: openPrint };
