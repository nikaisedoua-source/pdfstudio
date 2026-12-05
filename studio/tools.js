// Mini-Studio : outils d'export et de contrôle des prises.
//  - volume homogène (chaque prise ramenée au même niveau perçu, sans dépasser le plafond) ;
//  - prises à refaire (saturées, trop faibles, trop courtes pour leur texte) ;
//  - MP3 encodé en arrière-plan, avec titre, album et un repère par verset (ID3 CHAP/CTOC) ;
//  - sauvegarde compacte du projet (.ministudio : audio 24 bits brut, au lieu de chiffres en texte).
(() => {
  const SR = 48000;
  const t = (s, v = {}) => (window.Atelier && Atelier.t ? Atelier.t(s, v) : s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ""));
  const lin = (d) => Math.pow(10, d / 20);
  const dB = (x) => 20 * Math.log10(Math.max(x, 1e-9));

  // ---------- Mesure d'une prise ----------
  const cache = new WeakMap();
  function measure(s) {
    if (cache.has(s)) return cache.get(s);
    const frame = Math.round(SR * 0.05), floor = lin(-45) ** 2;
    let energy = 0, voiced = 0, peak = 0, near = 0;
    for (let i = 0; i < s.length; i += frame) {
      const n = Math.min(frame, s.length - i);
      let e = 0;
      for (let k = 0; k < n; k++) { const x = s[i + k]; e += x * x; const a = x < 0 ? -x : x; if (a > peak) peak = a; }
      if (e / n > floor) { energy += e; voiced += n; }
    }
    // Échantillons collés au maximum : signe d'un limiteur écrasé ou d'une saturation du micro.
    if (peak > lin(-1.5)) { const edge = peak * 0.97; for (let i = 0; i < s.length; i++) { const a = s[i] < 0 ? -s[i] : s[i]; if (a >= edge) near++; } }
    const m = { rms: voiced ? Math.sqrt(energy / voiced) : 0, voiced: voiced / SR, peak, near, dur: s.length / SR };
    cache.set(s, m);
    return m;
  }

  // ---------- Volume homogène ----------
  const TARGET = lin(-18);
  function normalize(s, ceilingDb = -1) {
    const m = measure(s);
    if (!m.rms || !m.peak) return s;
    let g = TARGET / m.rms;
    g = Math.min(g, lin(ceilingDb) / m.peak, 8);
    g = Math.max(g, 0.25);
    if (Math.abs(g - 1) < 0.02) return s;
    const out = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s[i] * g;
    return out;
  }

  // ---------- Prises à refaire ----------
  const words = (x) => (String(x || "").match(/[\p{L}\p{N}]+/gu) || []).length;
  function issues(v, chapter) {
    const m = measure(v.s), out = [];
    if (m.voiced < 0.3) out.push(t("presque vide"));
    else if (m.rms < lin(-36)) out.push(t("trop faible"));
    if (m.near > SR * 0.02) out.push(t("saturée"));
    const item = Number.isInteger(v.n) && chapter?.text?.items?.find((x) => x.n === v.n);
    const w = item ? words(item.text) : 0;
    if (m.dur < 0.8 && v.n !== 0) out.push(t("trop courte"));
    else if (w >= 6 && m.voiced < (w / 2.6) * 0.45) out.push(t("incomplète ?"));
    return out;
  }

  // ---------- MP3 en arrière-plan ----------
  let lameLoaded = null;
  const loadLame = () => lameLoaded || (lameLoaded = new Promise((resolve, reject) => {
    if (window.lamejs) return resolve();
    const el = document.createElement("script");
    el.src = "vendor/lame.min.js"; el.onload = resolve; el.onerror = () => reject(new Error(t("Encodeur MP3 introuvable.")));
    document.head.append(el);
  }));
  async function encodeHere(samples, kbps) {
    await loadLame();
    const enc = new lamejs.Mp3Encoder(1, SR, kbps), q = new Int16Array(samples.length), parts = [];
    for (let i = 0; i < samples.length; i++) q[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
    for (let i = 0; i < q.length; i += 1152) { const b = enc.encodeBuffer(q.subarray(i, i + 1152)); if (b.length) parts.push(new Uint8Array(b)); }
    const f = enc.flush(); if (f.length) parts.push(new Uint8Array(f));
    return parts;
  }
  function encode(samples, { kbps = 320, progress } = {}) {
    let worker;
    try { worker = new Worker("mp3-worker.js"); } catch { return encodeHere(samples, kbps); }
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.parts) { worker.terminate(); resolve(data.parts); }
        else if (data.error) { worker.terminate(); reject(new Error(data.error)); }
        else if (progress) progress(data.percent);
      };
      worker.onerror = (e) => { e.preventDefault(); worker.terminate(); encodeHere(samples, kbps).then(resolve, reject); };
      worker.postMessage({ samples, rate: SR, kbps });
    });
  }

  // ---------- Étiquettes ID3v2.3 avec repères ----------
  const join = (list) => { const n = list.reduce((a, x) => a + x.length, 0), o = new Uint8Array(n); let p = 0; for (const x of list) { o.set(x, p); p += x.length; } return o; };
  const u32 = (n) => Uint8Array.of(n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255);
  const latin = (s) => Uint8Array.from(String(s), (c) => c.charCodeAt(0) & 255);
  const utf16 = (s) => { const o = new Uint8Array(2 + s.length * 2); o[0] = 0xff; o[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o[2 + i * 2] = c & 255; o[3 + i * 2] = c >> 8; } return o; };
  const frame = (id, body) => join([latin(id), u32(body.length), Uint8Array.of(0, 0), body]);
  const text = (id, s) => frame(id, join([Uint8Array.of(1), utf16(String(s))]));
  function id3({ title, album, marks = [] }) {
    const frames = [text("TIT2", title), text("TALB", album), text("TSSE", "Mini-Studio")];
    if (marks.length) {
      const ids = marks.map((_, i) => `ch${i}`);
      marks.forEach((m, i) => frames.push(frame("CHAP", join([latin(ids[i]), Uint8Array.of(0), u32(Math.round(m.start * 1000)), u32(Math.round(m.end * 1000)), u32(0xffffffff), u32(0xffffffff), text("TIT2", m.title)]))));
      const toc = (id, top, children) => frame("CTOC", join([latin(id), Uint8Array.of(0, top ? 3 : 1, children.length), ...children.map((c) => join([latin(c), Uint8Array.of(0)]))]));
      if (ids.length <= 255) frames.push(toc("toc", true, ids));
      else {
        const groups = [];
        for (let i = 0; i < ids.length; i += 255) groups.push(ids.slice(i, i + 255));
        frames.push(toc("toc", true, groups.map((_, i) => `toc${i + 1}`)));
        groups.forEach((g, i) => frames.push(toc(`toc${i + 1}`, false, g)));
      }
    }
    const body = join(frames), size = body.length;
    const header = join([latin("ID3"), Uint8Array.of(3, 0, 0, size >> 21 & 127, size >> 14 & 127, size >> 7 & 127, size & 127)]);
    return join([header, body]);
  }

  // ---------- Sauvegarde compacte (.ministudio) ----------
  // Fichier : « MINISTUDIO2\n », taille de l'en-tête (4 octets), en-tête JSON, puis l'audio 24 bits de chaque prise.
  const MAGIC = "MINISTUDIO2\n";
  function pack(project) {
    const takes = [];
    const head = {
      format: "mini-studio", version: 2, rate: SR, exportedAt: new Date().toISOString(), proj: project.proj, ci: project.ci,
      chs: project.chs.map((c) => ({ name: c.name, text: c.text, v: c.v.map((v) => { takes.push(v.s); return { name: v.name, n: v.n, len: v.s.length }; }) })),
    };
    const json = new TextEncoder().encode(JSON.stringify(head));
    const parts = [latin(MAGIC), u32(json.length), json];
    for (const s of takes) {
      const b = new Uint8Array(s.length * 3);
      for (let i = 0, o = 0; i < s.length; i++, o += 3) {
        const x = Math.round(Math.max(-1, Math.min(1, s[i])) * 8388607);
        b[o] = x & 255; b[o + 1] = x >> 8 & 255; b[o + 2] = x >> 16 & 255;
      }
      parts.push(b);
    }
    return new Blob(parts, { type: "application/octet-stream" });
  }
  async function unpack(file) {
    const start = new Uint8Array(await file.slice(0, MAGIC.length + 4).arrayBuffer());
    if (String.fromCharCode(...start.subarray(0, MAGIC.length)) !== MAGIC) return null; // ancienne sauvegarde JSON
    const n = (start[MAGIC.length] << 24 | start[MAGIC.length + 1] << 16 | start[MAGIC.length + 2] << 8 | start[MAGIC.length + 3]) >>> 0;
    const head = JSON.parse(new TextDecoder().decode(await file.slice(MAGIC.length + 4, MAGIC.length + 4 + n).arrayBuffer()));
    if (head.format !== "mini-studio" || !Array.isArray(head.chs)) throw new Error(t("Ce fichier n’est pas une sauvegarde Mini-Studio valide."));
    let pos = MAGIC.length + 4 + n;
    for (const c of head.chs) {
      for (const v of c.v) {
        const len = Number(v.len) || 0;
        const b = new Uint8Array(await file.slice(pos, pos + len * 3).arrayBuffer());
        if (b.length !== len * 3) throw new Error(t("Sauvegarde incomplète : le fichier a été coupé."));
        const s = new Float32Array(len);
        for (let i = 0, o = 0; i < len; i++, o += 3) { let x = b[o] | b[o + 1] << 8 | b[o + 2] << 16; if (x & 0x800000) x -= 0x1000000; s[i] = x / 8388607; }
        v.s = s; delete v.len; pos += len * 3;
      }
    }
    return head;
  }

  // ---------- Rappel de sauvegarde ----------
  const KEY = "ministudio-backup";
  const count = (chs) => chs.reduce((a, c) => a + c.v.length, 0);
  const backedUp = (chs) => { try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n: count(chs) })); } catch {} };
  function unsaved(chs) {
    let last = { at: 0, n: 0 };
    try { last = JSON.parse(localStorage.getItem(KEY)) || last; } catch {}
    const n = count(chs);
    const fresh = Math.max(0, n - (last.n || 0));
    const days = (Date.now() - (last.at || 0)) / 864e5;
    return (last.at ? fresh >= 15 || (fresh > 0 && days > 2) : n >= 5) ? fresh : 0;
  }
  // Demande au navigateur de ne pas effacer les prises en cas de manque de place.
  try { navigator.storage?.persist?.(); } catch {}

  window.MiniTools = { measure, normalize, issues, encode, id3, pack, unpack, backedUp, unsaved, SR };
})();
