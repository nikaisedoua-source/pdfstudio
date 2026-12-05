// Encodage MP3 en arrière-plan : l'écran reste fluide pendant l'export d'un long chapitre.
importScripts("vendor/lame.min.js");

self.onmessage = (event) => {
  const { samples, rate, kbps } = event.data;
  try {
    const encoder = new lamejs.Mp3Encoder(1, rate, kbps);
    const block = 1152, buffer = new Int16Array(block), parts = [];
    let shown = -1;
    for (let i = 0; i < samples.length; i += block) {
      const n = Math.min(block, samples.length - i);
      const pcm = n === block ? buffer : new Int16Array(n);
      for (let k = 0; k < n; k++) {
        const x = samples[i + k];
        pcm[k] = (x < -1 ? -1 : x > 1 ? 1 : x) * 32767;
      }
      const out = encoder.encodeBuffer(pcm);
      if (out.length) parts.push(new Uint8Array(out));
      const percent = Math.floor((i / samples.length) * 100);
      if (percent !== shown) { shown = percent; self.postMessage({ percent }); }
    }
    const end = encoder.flush();
    if (end.length) parts.push(new Uint8Array(end));
    self.postMessage({ parts });
  } catch (error) {
    self.postMessage({ error: String(error && error.message || error) });
  }
};
