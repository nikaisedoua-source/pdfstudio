// Mini-Studio — lecteur (téléprompteur) et liaison avec DEC DOCX / PDF Studio.
//
// Modes :
//   verse  : un verset fixe à l'écran ; la prise s'arrête au silence, est
//            rangée sous « Verset N » et le lecteur passe au suivant.
//   scroll : tous les versets défilent à une vitesse en mots/minute ;
//            option « Suit ma voix » (le texte s'arrête quand on se tait).
//   audio  : le défilement suit la durée de l'audio français de la
//            prédication en ligne (durée de chaque verset proportionnelle à
//            son nombre de mots en français), avec écoute possible au casque.
// En défilement, une seule prise longue est enregistrée avec des repères de
// versets, puis découpée verset par verset sur les pauses.
//
// Utilise les fonctions globales de index.html : S, SR, init, startRec, stop,
// releaseMic, render, playS, P, lin, total, speech, ready.
import { parseSermonText, extractKacouChapterNumber, detectLanguage } from "./sermon-text.js";

const g = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(3, "0");
const words = (s) => (String(s || "").match(/[\p{L}\p{N}]+/gu) || []).length;
const fmt = (sec) => { const m = Math.floor(sec / 60), s = Math.round(sec % 60); return m ? `${m} min ${String(s).padStart(2, "0")} s` : `${sec.toFixed(1).replace(".", ",")} s`; };
const label = (x) => (x.n === 0 ? "Titre" : `Verset ${x.n}`);
const MODES = ["verse", "scroll", "audio"];
const saved = (() => { try { return JSON.parse(localStorage.getItem("ministudio-tp")) || {}; } catch { return {}; } })();
const T = {
  open: false, mode: MODES.includes(saved.mode) ? saved.mode : "verse", i: 0,
  wpm: saved.wpm || 130, rate: saved.rate || 1, font: saved.font || 0, chain: saved.chain !== false,
  follow: !!saved.follow, listen: !!saved.listen,
  u: 0, end: 0, run: false, U: [], L: [], tops: [], hs: [], markers: [], pending: null,
  fr: null, au: null, recI: null, lastI: null, discard: false, after: null, count: 0, cd: 0, msg: "", raf: 0, last: 0,
};
function persist() {
  try { localStorage.setItem("ministudio-tp", JSON.stringify({ mode: T.mode, wpm: T.wpm, rate: T.rate, font: T.font, chain: T.chain, follow: T.follow, listen: T.listen })); } catch {}
}
const chap = () => S.chs[S.ci];
const items = () => chap()?.text?.items || [];
const takeOf = (n) => chap()?.v.find((v) => v.n === n);
const whenReady = () => new Promise((res) => { const f = () => (ready ? res() : setTimeout(f, 40)); f(); });
// Messages traduits ici (et non par l’observateur de la page) : ils sont comparés au texte affiché à chaque image.
const loc = (s) => (window.Atelier?.t ? Atelier.t(s) : s);
const status = (m) => { T.msg = loc(m); };

// ---------------------------------------------------------------------------
// Chargement du texte
// ---------------------------------------------------------------------------

function toItems(doc) {
  const out = [];
  if (doc.title) out.push({ n: 0, head: [], text: doc.title });
  let head = [];
  for (const b of doc.blocks) {
    if (b.paragraph) { out.push({ n: b.paragraph.number, head, text: b.paragraph.text }); head = []; }
    else if (b.continuation) {
      const last = out[out.length - 1];
      if (last && last.n > 0 && !head.length) last.text += "\n" + b.continuation.text; else head.push(b.continuation.text);
    } else if (b.sectionTitle || b.subtitle) head.push(b.sectionTitle || b.subtitle);
  }
  return out;
}

function showInfo(msg) { g("txInfo").textContent = msg; g("txInfo").title = ""; }

/** Texte numéroté → chapitre (créé ou repris) → lecteur. */
async function loadText(text, meta = {}) {
  await whenReady();
  let raw = String(text || "").replace(/^﻿/, "");
  // Sans ligne de titre, la première ligne serait prise pour le titre.
  const first = raw.split(/\r?\n/).find((l) => l.trim()) || "";
  if (/^[^\p{L}\p{N}]{0,8}\s*\d{1,3}[\s.)-]/u.test(first)) raw = `${meta.title || "Texte"}\n${raw}`;
  const r = parseSermonText(raw, meta.source || "Texte");
  if (!r.document) { showInfo("Le texte est vide."); return false; }
  return loadDoc(r.document, { ...meta, warn: r.errors || [], lang: detectLanguage(raw) });
}

async function loadDoc(doc, meta = {}) {
  await whenReady();
  const list = toItems(doc);
  if (!list.some((x) => x.n > 0)) { showInfo("Aucun verset numéroté (1, 2, 3…) dans ce texte."); return false; }
  const title = doc.title || meta.title || "Texte";
  const kc = /kacou|\bkc\b/i.test(title) ? extractKacouChapterNumber(title) : null;
  const tx = { title, kc, lang: meta.lang || "", source: meta.source || "", items: list, warn: meta.warn || [] };
  const name = kc != null ? `Kc.${kc}${tx.lang && tx.lang !== "fr" && tx.lang !== "other" ? " " + tx.lang.toUpperCase() : ""}` : title.slice(0, 60);
  let i = S.chs.findIndex((c) => c.text && c.text.title === title);
  if (i >= 0) S.chs[i].text = tx;
  else {
    const c = S.chs[S.ci];
    if (c && !c.v.length && !c.text) { c.name = uniqueName(name, S.ci); c.text = tx; i = S.ci; }
    else { S.chs.push({ name: uniqueName(name, -1), v: [], text: tx }); i = S.chs.length - 1; }
  }
  if (T.open) closeTp();
  S.ci = i;
  render();
  if (meta.open !== false) openTp();
  return true;
}

function uniqueName(name, self) {
  let n = name, k = 2;
  while (S.chs.some((c, j) => j !== self && c.name === n)) n = `${name} (${k++})`;
  return n;
}

function sync() {
  const c = chap(), t = c?.text;
  g("txOpen").hidden = !t;
  if (!t) { showInfo("Aucun texte. Collez le texte numéroté, ouvrez un fichier (.txt, .docx) ou envoyez-le depuis DEC DOCX ou PDF Studio."); return; }
  const n = t.items.filter((x) => x.n > 0).length;
  const done = t.items.filter((x) => c.v.some((v) => v.n === x.n)).length;
  g("txInfo").textContent = `${t.title} · ${n} versets · ${done}/${t.items.length} enregistrés${t.warn.length ? ` · ${t.warn.length} remarque(s)` : ""}`;
  g("txInfo").title = t.warn.join("\n");
  if (T.open) refreshDone();
  window.drawVmap?.(T.open ? T.i : null);
}
window.tpSync = sync;
window.tpJump = (n) => { const k = items().findIndex((x) => x.n === n); if (k >= 0 && T.open && !T.pending && !T.count) jump(k); };

// Lecture d'un .docx (texte de word/document.xml), sans bibliothèque.
async function docxText(buffer) {
  const u8 = new Uint8Array(buffer), dv = new DataView(buffer);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("fichier .docx illisible");
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  for (let k = 0; k < count; k++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (name !== "word/document.xml") continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u8.subarray(start, start + size);
    const raw = method === 0 ? data : new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(raw), "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    return [...xml.getElementsByTagNameNS(W, "p")].map((para) => {
      let t = "";
      for (const el of para.getElementsByTagNameNS(W, "*")) {
        if (el.localName === "t") t += el.textContent;
        else if (el.localName === "tab") t += "\t";
        else if (el.localName === "br" || el.localName === "cr") t += "\n";
      }
      return t;
    }).join("\n");
  }
  throw new Error("aucun texte dans ce .docx");
}

async function inflate(b64) {
  const bin = Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}

// ---------------------------------------------------------------------------
// Prédication française en ligne (texte, durée, audio)
// ---------------------------------------------------------------------------

const strip = (html) => (new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent || "").replace(/\s+/g, " ").trim();

async function frFetch(kc) {
  const urls = [`https://api.philippekacou.org/api/fr-fr/sermons/${kc}`, new URL(`../_sermon-image/api/fr-fr/sermons/${kc}`, location.href).href];
  let err;
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      let j = await r.json();
      j = j?.data ?? j;
      if (Array.isArray(j)) j = j[0];
      if (j && Array.isArray(j.verses) && j.verses.length) return j;
      throw new Error("prédication introuvable");
    } catch (e) { err = e; }
  }
  throw err;
}

function parseTime(t) {
  const m = String(t || "").match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*mn)?\s*(?:(\d+)\s*s)?/i);
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

async function ensureFr() {
  const t = chap()?.text;
  if (!t) return null;
  if (T.fr && T.fr.kc === t.kc) return T.fr;
  if (t.kc == null) { status("Mode audio : le titre doit contenir « KACOU N »."); g("tpFr").textContent = "Titre sans numéro Kacou"; return null; }
  status(`Recherche de l’audio français de Kacou ${t.kc}…`);
  try {
    const j = await frFetch(t.kc);
    const map = new Map();
    let total = words(`${j.chapter || ""} ${j.title || ""}`);
    const titleWords = total;
    for (const v of j.verses) { const w = words(strip(`${v.title || ""} ${v.content || ""}`)); map.set(Number(v.number), w); total += w; }
    const dur = parseTime(j.time);
    T.fr = { kc: t.kc, map, titleWords, total, dur: dur || total / 2.3, url: j.audio || j.cloud_audio || "", title: j.title || "" };
    if (T.au) { T.au.pause(); T.au.removeAttribute("src"); }
    T.au = null;
    if (T.fr.url) {
      const au = new Audio();
      au.preload = "metadata";
      au.src = T.fr.url;
      au.playbackRate = T.rate;
      au.onloadedmetadata = () => { if (T.fr && isFinite(au.duration) && au.duration > 10) { T.fr.dur = au.duration; reunit(); frInfo(); } };
      au.onerror = () => { g("tpFr").textContent = "Audio français illisible (durée estimée)"; };
      T.au = au;
    }
    frInfo();
    status("Audio français trouvé. Espace pour commencer.");
    return T.fr;
  } catch (e) {
    status(`Audio français indisponible : ${e.message}`);
    g("tpFr").textContent = "Audio français indisponible";
    return null;
  }
}

function frInfo() {
  const f = T.fr;
  if (!f) return;
  const mine = items().reduce((a, x) => a + words(x.head.join(" ") + " " + x.text), 0);
  g("tpFr").textContent = `Français : ${fmt(f.dur)} · ≈ ${Math.round(mine / (f.dur / 60) * T.rate)} mots/min dans votre texte`;
}

async function loadSite(kc) {
  showInfo(`Chargement du texte français de Kacou ${kc}…`);
  try {
    const j = await frFetch(kc);
    const blocks = [];
    for (const v of j.verses) {
      if (strip(v.title)) blocks.push({ sectionTitle: strip(v.title) });
      blocks.push({ paragraph: { number: Number(v.number), text: strip(v.content) } });
    }
    return loadDoc({ title: `KACOU ${kc} : ${strip(j.title)}`, blocks }, { source: "philippekacou.org", lang: "fr" });
  } catch (e) { showInfo(`Texte français introuvable : ${e.message}`); return false; }
}

// ---------------------------------------------------------------------------
// Lecteur
// ---------------------------------------------------------------------------

function openTp() {
  if (!items().length) return;
  T.open = true; S.holdMic = true; S.onTake = onTake;
  T.pending = null; T.lastI = null; g("tpAct").hidden = true;
  const c = chap();
  const first = items().findIndex((x) => !c.v.some((v) => v.n === x.n));
  T.i = first < 0 ? 0 : first;
  if (Number.isInteger(window.tpStartAt)) { const s = items().findIndex((x) => x.n === window.tpStartAt); if (s >= 0) T.i = s; }
  window.tpStartAt = null;
  g("tp").hidden = false;
  document.body.style.overflow = "hidden";
  build();
  setMode(T.mode, true);
  status(T.mode === "verse" ? "Espace pour enregistrer ce verset." : "Espace pour lancer le défilement et l’enregistrement.");
  if (!T.raf) T.raf = requestAnimationFrame(frame);
}

function closeTp() {
  if (T.count) cancelCount();
  if (S.rec) { T.discard = true; T.after = null; stop(false); }
  T.run = false; pauseAudio();
  T.open = false; S.onTake = null; S.holdMic = false; S.noAutoStop = false;
  if (!S.rec) releaseMic();
  g("tp").hidden = true;
  document.body.style.overflow = "";
  render();
}

function build() {
  const c = chap(), box = g("tpText");
  box.textContent = "";
  g("tpTitle").textContent = c.text.title;
  g("tpTitle").title = `${c.name} — ${c.text.title}`;
  items().forEach((x, k) => {
    const d = document.createElement("div");
    d.className = "tp-v" + (x.n === 0 ? " tp-t" : "");
    for (const h of x.head) { const e = document.createElement("div"); e.className = "tp-h"; e.textContent = h; d.appendChild(e); }
    const p = document.createElement("p"), n = document.createElement("span");
    n.className = "tp-n"; n.textContent = x.n === 0 ? "Titre" : x.n;
    p.append(n, document.createTextNode(x.text));
    d.appendChild(p);
    d.onclick = () => { if (T.mode !== "verse") jump(k); };
    box.appendChild(d);
  });
  applyFont();
  refreshDone();
}

function refreshDone() {
  const its = items();
  [...g("tpText").children].forEach((d, k) => d.classList.toggle("done", !!its[k] && !!takeOf(its[k].n)));
}

function applyFont() {
  if (T.font) g("tp").style.setProperty("--tpf", `${T.font}px`); else g("tp").style.removeProperty("--tpf");
  measure();
}

function measure() {
  const kids = [...g("tpText").children];
  T.tops = kids.map((d) => d.offsetTop);
  T.hs = kids.map((d) => d.offsetHeight);
}

function units() {
  const its = items(), f = T.fr, audio = T.mode === "audio" && f;
  let ratio = 1;
  if (audio) {
    let a = 0, b = 0;
    for (const x of its) { const fw = x.n === 0 ? f.titleWords : f.map.get(x.n); if (fw != null) { a += fw; b += words(x.head.join(" ") + " " + x.text); } }
    ratio = b ? a / b : 1;
  }
  T.L = its.map((x) => {
    const w = Math.max(1, words(x.head.join(" ") + " " + x.text));
    if (!audio) return w;
    const fw = x.n === 0 ? f.titleWords : f.map.get(x.n);
    return Math.max(0.4, (fw != null ? fw : w * ratio) * (f.dur / f.total));
  });
  T.U = [];
  let acc = 0;
  for (const l of T.L) { T.U.push(acc); acc += l; }
  T.end = acc;
}

function frac() { return T.L[T.i] ? Math.min(1, Math.max(0, (T.u - T.U[T.i]) / T.L[T.i])) : 0; }
function reunit() { const k = T.i, f = frac(); units(); T.u = (T.U[k] || 0) + f * (T.L[k] || 0); }
function idxAt(u) {
  let k = Math.min(T.i, T.U.length - 1);
  while (k > 0 && T.U[k] > u) k--;
  while (k < T.U.length - 1 && T.U[k + 1] <= u) k++;
  return Math.max(0, k);
}

function setMode(m, force) {
  if (!force && (S.rec || T.pending || T.count)) { g("tpMode").value = T.mode; return; }
  if (T.run) { T.run = false; pauseAudio(); }
  T.mode = m;
  g("tpMode").value = m;
  const tp = g("tp");
  MODES.forEach((x) => tp.classList.toggle(`m-${x}`, x === m));
  persist();
  units();
  T.u = T.U[T.i] || 0;
  measure();
  show();
  if (!force) status(m === "verse" ? "Espace pour enregistrer ce verset." : "Espace pour lancer le défilement et l’enregistrement.");
  if (m === "audio") ensureFr().then(() => { if (T.mode === "audio") { reunit(); show(); } });
}

function show() {
  const its = items();
  [...g("tpText").children].forEach((d, k) => { d.classList.toggle("cur", k === T.i); d.classList.toggle("nx", k === T.i + 1); });
  if (document.activeElement !== g("tpGo")) g("tpGo").value = its[T.i] ? (its[T.i].n === 0 ? loc("Titre") : its[T.i].n) : "";
  if (T.mode === "verse") g("tpView").scrollTop = 0; else place();
  window.drawVmap?.(T.i);
}

function place() {
  const H = g("tpView").clientHeight;
  const y = (T.tops[T.i] || 0) + frac() * (T.hs[T.i] || 0) - H * 0.38;
  g("tpText").style.transform = `translate3d(0,${(-y).toFixed(1)}px,0)`;
}

function jump(k) {
  const its = items();
  k = Math.max(0, Math.min(its.length - 1, k));
  if (T.mode === "verse") {
    if (S.rec) { T.discard = true; T.after = () => { T.i = k; show(); startTake(); }; stop(false); return; }
    T.i = k; show();
    status(takeOf(its[k].n) ? `${label(its[k])} déjà enregistré — Espace pour le refaire.` : `${label(its[k])} — Espace pour enregistrer.`);
    return;
  }
  T.u = T.U[k] || 0;
  if (T.mode === "audio" && T.listen && T.au) try { T.au.currentTime = T.u; } catch {}
  if (k !== T.i && S.rec) T.markers.push({ i: k, at: total });
  T.i = k;
  show();
}

// ---------------------------------------------------------------------------
// Enregistrement
// ---------------------------------------------------------------------------

async function startTake() {
  if (!T.open || S.rec) return;
  T.recI = T.i;
  S.noAutoStop = false;
  if (!(await startRec())) { status(g("st").textContent); return; }
  status(`${label(items()[T.i])} — lisez, la prise s’arrête au silence.`);
}

async function recToggle() {
  if (T.count) { cancelCount(); return; }
  if (S.rec) { stop(false); return; }
  if (T.pending) return;
  if (T.mode === "verse") { await startTake(); return; }
  if (T.mode === "audio" && !(await ensureFr())) return;
  try { await init(); } catch (e) { status(`Micro refusé ou indisponible : ${e.message}`); return; }
  if (T.u >= T.end - 0.01) { T.i = 0; T.u = 0; show(); }
  T.u = T.U[T.i] || 0;
  if (T.run) { T.run = false; pauseAudio(); }
  show();
  countdown(3, async () => {
    if (!(await startRec())) { status(g("st").textContent); return; }
    S.noAutoStop = true;
    T.markers = [{ i: T.i, at: 0 }];
    T.run = true;
    playAudio();
  });
}

function countdown(n, done) {
  const el = g("tpCount");
  T.count = n; el.hidden = false; el.textContent = n;
  status("Préparez-vous…");
  clearInterval(T.cd);
  T.cd = setInterval(() => {
    T.count--;
    if (T.count <= 0) { clearInterval(T.cd); el.hidden = true; T.count = 0; done(); }
    else el.textContent = T.count;
  }, 1000);
}
function cancelCount() { clearInterval(T.cd); T.count = 0; g("tpCount").hidden = true; status("Départ annulé."); }

function playAudio() {
  if (T.mode !== "audio" || !T.listen || !T.au) return;
  try { T.au.playbackRate = T.rate; T.au.currentTime = T.u; } catch {}
  T.au.play().catch((e) => status(`Lecture de l’audio français impossible : ${e.message}`));
}
function pauseAudio() { if (T.au && !T.au.paused) T.au.pause(); }

function keepTake(n, s) {
  const c = chap();
  c.v = c.v.filter((v) => v.n !== n);
  c.v.push({ name: `${c.name} - Verset ${pad(n)}${n === 0 ? " (titre)" : ""}`, n, s });
  c.v.sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9));
  render();
}

/** Appelé par stop() : la prise appartient au lecteur. */
function onTake(s, auto) {
  S.take = null;
  g("act").classList.remove("on");
  if (T.discard) {
    T.discard = false;
    const f = T.after; T.after = null;
    if (T.mode !== "verse") { T.run = false; pauseAudio(); S.noAutoStop = false; }
    status("Prise annulée.");
    if (f) setTimeout(f, 0);
    return true;
  }
  if (T.mode === "verse") {
    const k = T.recI ?? T.i, its = items(), x = its[k];
    if (!x) return true;
    if (s.length < SR * 0.25) { status("Prise trop courte, ignorée. Espace pour recommencer."); return true; }
    keepTake(x.n, s);
    T.lastI = k;
    if (k < its.length - 1) {
      T.i = k + 1; show();
      status(`${label(x)} enregistré (${(s.length / SR).toFixed(1).replace(".", ",")} s)${T.chain ? "" : " — Espace pour le suivant"} · R pour refaire`);
      if (T.chain && auto) setTimeout(() => { if (T.open && !S.rec && T.mode === "verse" && T.i === k + 1) startTake(); }, 450);
    } else status(`${label(x)} enregistré — dernier verset. Exportez depuis « Prises ».`);
    return true;
  }
  T.run = false; pauseAudio(); S.noAutoStop = false;
  T.pending = { s, markers: T.markers.slice() };
  showAct();
  return true;
}

function segments(p) {
  const s = p.s, raw = [];
  p.markers.forEach((m, j) => {
    const a = Math.min(m.at, s.length), b = Math.min(p.markers[j + 1]?.at ?? s.length, s.length);
    raw.push({ i: m.i, a, b });
  });
  // Frontières recalées au milieu de la pause la plus proche (±1,2 s).
  for (let j = 1; j < raw.length; j++) {
    const lo = raw[j - 1].a + Math.floor(SR * 0.2), hi = raw[j].b - Math.floor(SR * 0.2);
    if (hi <= lo) continue;
    const cut = quietCut(s, raw[j].a, lo, hi);
    raw[j - 1].b = cut; raw[j].a = cut;
  }
  return raw.filter((x) => x.b - x.a >= SR * 0.3);
}

function quietCut(s, center, lo, hi) {
  const f = Math.floor(SR * 0.03), from = Math.max(lo, center - Math.floor(SR * 1.2)), to = Math.min(hi, center + Math.floor(SR * 1.2));
  const thr = Math.max(lin(P().gt) * 0.7, 1e-4);
  let best = null, run = null, minE = Infinity, minAt = center;
  const close = (end) => {
    if (!run) return;
    const mid = (run.a + end) / 2, score = (end - run.a) / SR - 0.5 * Math.abs(mid - center) / SR;
    if (!best || score > best.score) best = { score, mid };
    run = null;
  };
  for (let p = from; p + f <= to; p += f) {
    let e = 0;
    for (let q = p; q < p + f; q++) e += s[q] * s[q];
    e = Math.sqrt(e / f);
    if (e < minE) { minE = e; minAt = p + f / 2; }
    if (e < thr) { if (!run) run = { a: p }; } else close(p);
  }
  close(to);
  return Math.round(best ? best.mid : minAt);
}

function showAct() {
  const p = T.pending, seg = segments(p), its = items();
  const a = its[seg[0]?.i], b = its[seg[seg.length - 1]?.i];
  g("tpActInfo").textContent = `Lecture de ${fmt(p.s.length / SR)}${a ? ` — ${label(a)} à ${label(b).toLowerCase()}` : ""}`;
  g("tpSplit").textContent = `Garder en ${seg.length} prise${seg.length > 1 ? "s" : ""} (une par verset)`;
  g("tpSplit").disabled = !seg.length;
  g("tpAct").hidden = false;
  status("Prise terminée : choisissez comment la garder (Entrée = par verset).");
}

function keepSplit() {
  const p = T.pending;
  if (!p) return;
  const its = items(), seg = segments(p), fade = Math.floor(SR * 0.01);
  let last = null;
  for (const x of seg) {
    const part = p.s.slice(x.a, x.b);
    for (let i = 0; i < fade && i < part.length; i++) { part[i] *= i / fade; part[part.length - 1 - i] *= i / fade; }
    if (its[x.i]) { const c = chap(); c.v = c.v.filter((v) => v.n !== its[x.i].n); c.v.push({ name: `${c.name} - Verset ${pad(its[x.i].n)}${its[x.i].n === 0 ? " (titre)" : ""}`, n: its[x.i].n, s: part }); last = x.i; }
  }
  chap().v.sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9));
  T.pending = null; g("tpAct").hidden = true;
  render();
  status(`${seg.length} prise(s) gardée(s), une par verset.`);
  if (last != null) T.lastI = last;
}

function keepWhole() {
  const p = T.pending;
  if (!p) return;
  const its = items(), seg = segments(p), c = chap();
  const a = its[seg[0]?.i], b = its[seg[seg.length - 1]?.i];
  c.v.push({ name: `${c.name} - Lecture continue${a ? ` (${label(a)} à ${label(b).toLowerCase()})` : ""}`, s: p.s });
  T.pending = null; g("tpAct").hidden = true;
  render();
  status("Lecture gardée en une seule prise.");
}

function dropPending() {
  if (!T.pending) return;
  const k = T.pending.markers[0]?.i ?? T.i;
  T.pending = null; g("tpAct").hidden = true;
  T.i = k; T.u = T.U[k] || 0; show();
  status("Prise jetée. Espace pour recommencer.");
}

function redo() {
  if (T.count) return;
  if (T.mode === "verse") {
    if (S.rec) { const k = T.recI ?? T.i; T.discard = true; T.after = () => { T.i = k; show(); startTake(); }; stop(false); return; }
    const k = T.lastI ?? T.i;
    T.i = k; show(); startTake();
    return;
  }
  const k = S.rec ? (T.markers[0]?.i ?? T.i) : T.pending ? (T.pending.markers[0]?.i ?? T.i) : T.i;
  const restart = () => { T.pending = null; g("tpAct").hidden = true; T.i = k; T.u = T.U[k] || 0; show(); recToggle(); };
  if (S.rec) { T.discard = true; T.after = restart; stop(false); } else restart();
}

function playCurrent() {
  if (T.mode === "verse") {
    const x = items()[T.i], t = takeOf(x?.n) || (T.lastI != null ? takeOf(items()[T.lastI]?.n) : null);
    if (t && !S.rec) playS(t.s); else status("Aucune prise à écouter pour ce verset.");
    return;
  }
  if (T.pending) { playS(T.pending.s); return; }
  if (S.rec || T.count) return;
  if (T.run) { T.run = false; pauseAudio(); status("Défilement en pause."); }
  else {
    if (T.u >= T.end - 0.01) { T.i = 0; T.u = 0; }
    if (T.mode === "audio" && !T.fr) { ensureFr().then((f) => { if (f) { reunit(); T.run = true; playAudio(); } }); return; }
    T.run = true; playAudio(); status("Défilement sans enregistrement (P pour arrêter).");
  }
}

function speed(d) {
  if (T.mode === "scroll") { T.wpm = Math.max(50, Math.min(240, T.wpm + 5 * d)); }
  else if (T.mode === "audio") { T.rate = Math.round(Math.max(0.6, Math.min(1.5, T.rate + 0.05 * d)) * 100) / 100; if (T.au) T.au.playbackRate = T.rate; frInfo(); }
  syncControls(); persist();
}

function esc() {
  if (T.count) { cancelCount(); return; }
  if (S.rec) { T.discard = true; T.after = null; stop(false); return; }
  if (T.run) { T.run = false; pauseAudio(); status("Défilement arrêté."); return; }
  if (T.pending) return;
  closeTp();
}

// ---------------------------------------------------------------------------
// Boucle d'affichage
// ---------------------------------------------------------------------------

function frame(now) {
  if (!T.open) { T.raf = 0; T.last = 0; return; }
  const dt = Math.min(0.1, (now - (T.last || now)) / 1000);
  T.last = now;
  if (T.mode !== "verse" && T.U.length) {
    if (T.run) {
      if (T.mode === "audio" && T.listen && T.au && !T.au.paused && T.au.readyState >= 2) T.u = T.au.currentTime;
      else {
        let sp = T.mode === "audio" ? T.rate : T.wpm / 60;
        if (T.mode === "scroll" && T.follow && S.rec && !(now - (S.voiceAt || -1e9) < 700)) sp = 0;
        T.u += sp * dt;
      }
      if (T.u >= T.end) { T.u = T.end; T.run = false; pauseAudio(); if (S.rec) { S.noAutoStop = false; status("Fin du texte — la prise s’arrêtera au silence."); } }
    }
    const k = idxAt(T.u);
    if (k !== T.i) { T.i = k; show(); if (S.rec) T.markers.push({ i: k, at: total }); }
    place();
  }
  const tp = g("tp");
  tp.classList.toggle("rec", !!S.rec);
  const rs = S.rec ? "rec" : T.count ? "count" : "idle", rb = g("tpRec");
  if (rb.dataset.state !== rs) { rb.dataset.state = rs; rb.setAttribute("aria-pressed", String(!!S.rec)); g("tpRecL").textContent = S.rec ? "Arrêter" : T.count ? "Annuler" : "Enregistrer"; }
  g("tpMode").disabled = !!(S.rec || T.pending || T.count);
  const rl = loc(T.run && !S.rec ? "Pause" : "Défiler");
  if (g("tpRunL").textContent !== rl) g("tpRunL").textContent = rl;
  g("tpRun").disabled = !!(S.rec || T.count);
  const st = S.rec
    ? `${loc(`Enregistrement… ${(total / SR).toFixed(1).replace(".", ",")} s`)}${T.mode === "verse" ? ` · ${loc(label(items()[T.recI ?? T.i] || { n: 0 }))}` : ""}${speech ? "" : ` · ${loc("en attente de voix")}`}${T.mode === "scroll" && T.follow && !(now - (S.voiceAt || -1e9) < 700) ? ` · ${loc("texte en pause")}` : ""}`
    : T.msg;
  if (g("tpSt").textContent !== st) g("tpSt").textContent = st;
  const m = g("mt");
  g("tpMt").style.transform = m.style.transform;
  g("tpMt").style.background = m.style.background;
  T.raf = requestAnimationFrame(frame);
}

function syncControls() {
  g("tpChain").checked = T.chain; g("tpFollow").checked = T.follow; g("tpListen").checked = T.listen;
  g("tpWpm").value = T.wpm; g("tpWpmV").textContent = T.wpm;
  g("tpRate").value = T.rate; g("tpRateV").textContent = T.rate.toFixed(2).replace(".", ",");
  g("tpSlV").textContent = String(P().sl).replace(".", ",");
}

// ---------------------------------------------------------------------------
// Branchements
// ---------------------------------------------------------------------------

const click = (id, f) => g(id).addEventListener("click", (e) => { e.currentTarget.blur(); f(); });
click("txOpen", openTp);
click("txPaste", () => { g("txArea").value = ""; g("txDlg").showModal(); g("txArea").focus(); });
g("txDlg").addEventListener("close", () => { if (g("txDlg").returnValue === "ok" && g("txArea").value.trim()) loadText(g("txArea").value, { source: "Texte collé" }); });
click("txFile", () => g("txIn").click());
g("txIn").addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  try {
    if (/\.pdf$/i.test(f.name)) throw new Error("pour un PDF, ouvrez-le dans PDF Studio puis « Enregistrer l’audio »");
    if (f.size > 30 * 1024 * 1024) throw new Error("fichier trop volumineux");
    const text = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text();
    await loadText(text, { source: f.name, title: f.name.replace(/\.[^.]+$/, "") });
  } catch (err) { showInfo(`Ouverture impossible : ${err.message}`); }
});
click("txSite", () => { g("kcNum").value = chap()?.text?.kc ?? ""; g("kcDlg").showModal(); g("kcNum").select(); });
g("kcDlg").addEventListener("close", () => { const n = parseInt(g("kcNum").value, 10); if (g("kcDlg").returnValue === "ok" && n > 0) loadSite(n); });

g("tpMode").addEventListener("change", (e) => { setMode(e.target.value); e.target.blur(); });
click("tpX", closeTp);
click("tpRec", recToggle);
click("tpPrev", () => jump(T.i - 1));
click("tpNext", () => jump(T.i + 1));
click("tpPlay", playCurrent);
click("tpRun", playCurrent);
click("tpSplit", keepSplit);
click("tpWhole", keepWhole);
click("tpHear", () => T.pending && playS(T.pending.s));
click("tpDrop", dropPending);
click("tpHelp", () => { g("tpKeys").hidden = !g("tpKeys").hidden; });
click("tpSm", () => { T.font = Math.max(16, (T.font || parseInt(getComputedStyle(g("tp")).getPropertyValue("--tpf")) || 34) - 3); applyFont(); show(); persist(); });
click("tpLg", () => { T.font = Math.min(80, (T.font || parseInt(getComputedStyle(g("tp")).getPropertyValue("--tpf")) || 34) + 3); applyFont(); show(); persist(); });
g("tpGo").addEventListener("change", (e) => {
  const v = e.target.value.trim(), n = /^t/i.test(v) ? 0 : parseInt(v, 10);
  const k = items().findIndex((x) => x.n === n);
  e.target.blur();
  if (k >= 0) jump(k); else status(`Verset ${v} introuvable.`);
});
g("tpChain").addEventListener("change", (e) => { T.chain = e.target.checked; persist(); });
g("tpFollow").addEventListener("change", (e) => { T.follow = e.target.checked; persist(); });
g("tpListen").addEventListener("change", (e) => { T.listen = e.target.checked; persist(); if (!T.listen) pauseAudio(); else if (T.run) playAudio(); });
g("tpWpm").addEventListener("input", (e) => { T.wpm = +e.target.value; syncControls(); persist(); });
g("tpRate").addEventListener("input", (e) => { T.rate = +e.target.value; if (T.au) T.au.playbackRate = T.rate; syncControls(); frInfo(); persist(); });
g("sl").addEventListener("input", syncControls);
new ResizeObserver(() => { if (T.open) { measure(); show(); } }).observe(g("tpView"));

document.addEventListener("keydown", (e) => {
  if (!T.open || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, tag = t.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !["checkbox", "range"].includes(t.type))) return;
  if (tag === "INPUT" && t.type === "range" && e.key.startsWith("Arrow")) return;
  let handled = true;
  switch (e.key) {
    case " ": case "Spacebar": if (!T.pending) recToggle(); break;
    case "Enter": if (T.pending) keepSplit(); else recToggle(); break;
    case "ArrowRight": case "ArrowDown": case "PageDown": jump(T.i + 1); break;
    case "ArrowLeft": case "ArrowUp": case "PageUp": jump(T.i - 1); break;
    case "r": case "R": redo(); break;
    case "p": case "P": playCurrent(); break;
    case "+": case "=": speed(1); break;
    case "-": case "_": speed(-1); break;
    case "Escape": esc(); break;
    default: handled = false;
  }
  if (handled) { e.preventDefault(); e.stopPropagation(); }
}, true);

// Texte envoyé par DEC DOCX ou PDF Studio : lien (#text=…) ou message.
const ALLOWED = [/^https:\/\/nikaisedoua-source\.github\.io$/, /^https:\/\/pdfstudio[\w-]*\.vercel\.app$/, /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/];
const allowed = (o) => o === location.origin || ALLOWED.some((r) => r.test(o));
window.addEventListener("message", (e) => {
  const d = e.data;
  if (!allowed(e.origin) || !d || d.type !== "ministudio-text" || typeof d.text !== "string") return;
  loadText(d.text, { source: String(d.source || "application").slice(0, 40), title: d.title });
  try { e.source?.postMessage({ type: "ministudio-received" }, e.origin); } catch {}
});

async function fromHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has("text") && !h.has("raw") && !h.has("kc")) return;
  history.replaceState(null, "", location.pathname + location.search);
  const source = (h.get("from") || "lien").slice(0, 40);
  try {
    if (h.has("text")) await loadText(await inflate(h.get("text")), { source });
    else if (h.has("raw")) await loadText(h.get("raw"), { source });
    else if (+h.get("kc") > 0) await loadSite(+h.get("kc"));
  } catch (e) { showInfo(`Texte reçu illisible : ${e.message}`); }
}

syncControls();
sync();
fromHash();
window.addEventListener("hashchange", fromHash);
if (window.opener) try { window.opener.postMessage({ type: "ministudio-ready" }, "*"); } catch {}
