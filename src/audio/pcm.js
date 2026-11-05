/** Utilitaires PCM partagés (rééchantillonnage, énergie). */

/** Rééchantillonnage linéaire — suffisant pour la parole (48k→16k, etc.). */
export function downsampleLinear(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const outLength = Math.floor(samples.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

/** RMS par fenêtres fixes (détection de silence). */
export function frameRms(samples, windowLen) {
  const frames = Math.max(1, Math.floor(samples.length / windowLen));
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const start = f * windowLen;
    const end = Math.min(samples.length, start + windowLen);
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / Math.max(1, end - start));
  }
  return rms;
}
