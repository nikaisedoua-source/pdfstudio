// PDF Studio pour Word — transfert de fichiers entre le panneau Word et la
// fenêtre PDF Studio. Office limite la taille d'un message : les fichiers
// sont envoyés en morceaux base64 (« -begin », « -chunk », « -end »).

export const CHUNK_SIZE = 24000;

export function toBase64(bytes) {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function fromBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Envoie `bytes` sous le nom de message `kind` via `post(objet)`. */
export function sendFile(post, kind, bytes, meta = {}) {
  const base64 = toBase64(bytes);
  const total = Math.max(1, Math.ceil(base64.length / CHUNK_SIZE));
  post({ type: `${kind}-begin`, total, ...meta });
  for (let index = 0; index < total; index++) {
    post({ type: `${kind}-chunk`, index, data: base64.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE) });
  }
  post({ type: `${kind}-end`, total });
}

/**
 * Reconstitue les fichiers reçus. `handle(message)` renvoie
 * `null` (message ordinaire), `{ pending: true }` ou
 * `{ kind, bytes, meta }` quand un fichier est complet.
 */
export class FileReceiver {
  constructor() { this.incoming = new Map(); }

  handle(message) {
    const m = /^(.+)-(begin|chunk|end)$/.exec(message?.type || "");
    if (!m) return null;
    const [, kind, step] = m;
    if (step === "begin") {
      const { type, total, ...meta } = message;
      this.incoming.set(kind, { total: Number(total) || 0, parts: [], count: 0, meta });
      return { pending: true };
    }
    const entry = this.incoming.get(kind);
    if (!entry) return { pending: true };
    if (step === "chunk") {
      if (typeof message.data === "string" && entry.parts[message.index] === undefined) {
        entry.parts[message.index] = message.data;
        entry.count++;
      }
      return { pending: true };
    }
    this.incoming.delete(kind);
    if (entry.count !== entry.total) throw new Error("Le fichier n’est pas arrivé en entier. Réessaie.");
    return { kind, bytes: fromBase64(entry.parts.join("")), meta: entry.meta };
  }
}
