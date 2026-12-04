// PDF Studio pour Word — page ouverte dans le navigateur par le panneau Word
// (Word sur Mac ne sait pas enregistrer un fichier lui-même).
// Le PDF arrive dans l'adresse, après « # » : cette partie n'est jamais envoyée
// au serveur. Format : #<nom encodé>|<fichier en base64> (PDF ou Word .docx)
const $ = (s) => document.querySelector(s);

function status(text, err) {
  const el = $("#status");
  el.textContent = text;
  el.className = `status${err ? " err" : ""}`;
}

function readHash() {
  // Word peut ré-encoder l'adresse (| → %7C, + → %2B…) : on décode d'abord.
  // Le base64 ne contient jamais « | » : on coupe au dernier.
  let hash = location.hash.slice(1);
  try { hash = decodeURIComponent(hash); } catch { /* déjà décodé */ }
  const bar = hash.lastIndexOf("|");
  if (bar < 0) return null;
  const name = hash.slice(0, bar).trim() || "document";
  const data = hash.slice(bar + 1).replace(/\s/g, "+").replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  const kind = head === "%PDF-" ? FORMATS.pdf : head.startsWith("PK") ? FORMATS.docx : null;
  if (!kind) return null;
  return { name: name.toLowerCase().endsWith(kind.ext) ? name : `${name.replace(/\.(pdf|docx)$/i, "")}${kind.ext}`, bytes, kind };
}

const FORMATS = {
  pdf: { ext: ".pdf", type: "application/pdf", label: "PDF", description: "Document PDF", preview: true },
  docx: { ext: ".docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "fichier Word", description: "Document Word", preview: false },
};

let file;
try { file = readHash(); } catch (e) { console.error(e); }
// On retire le PDF de l'adresse (historique plus léger, rien ne traîne).
if (location.hash) history.replaceState(null, "", location.pathname + location.search);

if (!file || file.bytes.length < 5) {
  $("h1").textContent = "Aucun fichier reçu";
  $("#hint").textContent = `Retourne dans Word et clique de nouveau sur « Enregistrer… » dans le panneau PDF Studio.`;
  $("#save").hidden = true;
  $("#show").hidden = true;
} else {
  const { kind } = file;
  const blob = new Blob([file.bytes], { type: kind.type });
  if (kind !== FORMATS.pdf) {
    document.title = "Enregistrer le fichier Word — PDF Studio";
    $("h1").textContent = "Ton fichier Word est prêt";
    $("header span").textContent = "Enregistrer le fichier venu de Word";
    $("#save").textContent = "Enregistrer le fichier Word…";
    $("#show").hidden = true;
  }
  const url = URL.createObjectURL(blob);
  const canPick = typeof window.showSaveFilePicker === "function";
  $("#name").textContent = file.name;
  $("#size").textContent = `${(file.bytes.length / 1048576).toFixed(2).replace(".", ",")} Mo`;
  $("#save").disabled = false;
  $("#show").disabled = false;
  $("#hint").textContent = canPick
    ? "La fenêtre d’enregistrement s’ouvre sur le Bureau : vérifie le nom puis clique sur « Enregistrer »."
    : kind.preview
      ? "Si ton navigateur range le fichier dans Téléchargements : clique sur « Afficher le PDF », puis Fichier › Enregistrer sous… (⌘S) et choisis le Bureau."
      : "Le fichier sera rangé dans le dossier Téléchargements : ouvre-le ensuite avec Word.";
  if (kind.preview) {
    const preview = $("#preview");
    preview.src = url;
    preview.hidden = false;
  }

  $("#save").onclick = async () => {
    if (canPick) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: file.name, startIn: "desktop",
          types: [{ description: kind.description, accept: { [kind.type]: [kind.ext] } }],
        });
        const out = await handle.createWritable();
        await out.write(blob);
        await out.close();
        status(`Enregistré : ${handle.name}`);
        return;
      } catch (e) {
        if (e?.name === "AbortError") { status("Enregistrement annulé."); return; }
        console.warn(e);
      }
    }
    const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
    document.body.append(a); a.click(); a.remove();
    status(`${kind === FORMATS.pdf ? "PDF" : "Fichier Word"} enregistré (dossier de téléchargement du navigateur).`);
  };
  $("#show").onclick = () => { location.href = url; };
}
