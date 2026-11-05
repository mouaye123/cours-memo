/** Traitement du signal PCM (16 kHz mono) destiné aux moteurs de transcription. */
import { frameRms } from './pcm.js';

const WIN = 320; // 20 ms @ 16 kHz

/** Coupe les blancs en tête et en queue d'un segment PCM. Renvoie { data, offsetMs }. */
export function trimSilenceEdges(samples, rate, { floorAbs = 0.004 } = {}) {
  const frames = Math.floor(samples.length / WIN);
  if (frames === 0) return { data: new Float32Array(0), offsetMs: 0 };
  const rms = frameRms(samples, WIN);
  let peak = 0;
  for (let i = 0; i < rms.length; i++) peak = Math.max(peak, rms[i]);
  if (peak < floorAbs) {
    return { data: new Float32Array(0), offsetMs: 0 };
  }
  const thr = Math.max(floorAbs * 2, peak * 0.06);
  let first = 0;
  while (first < rms.length && rms[first] < thr) first++;
  let last = rms.length - 1;
  while (last > first && rms[last] < thr) last--;
  const start = first * WIN;
  const end = Math.min(samples.length, (last + 1) * WIN);
  return {
    data: samples.slice(start, end),
    offsetMs: (start * 1000) / rate,
  };
}

/**
 * Tampon glissant qui extrait des fenêtres de parole pour le moteur Whisper.
 * Tout y est déjà à 16 kHz.
 */
export class AudioSegmenter {
  constructor(config = {}) {
    this.rate = 16000;
    this.minMs = config.minMs ?? 5000;
    this.targetMaxMs = config.targetMaxMs ?? 15000;
    this.hardMaxMs = config.hardMaxMs ?? 22000;
    this.silenceWindowMs = config.silenceWindowMs ?? 2600;
    this.capMs = config.capMs ?? 180000;

    this.pending = new Float32Array(0);
    this.consumedMs = 0; // position de lecture absolue (temps de cours)
    this.droppedMs = 0; // audio sacrifié si le moteur était trop lent (rare)
  }

  push(samples) {
    const merged = new Float32Array(this.pending.length + samples.length);
    merged.set(this.pending);
    merged.set(samples, this.pending.length);
    this.pending = merged;
    this._applyCap();
  }

  get lengthSamples() {
    return this.pending.length;
  }

  get pendingMs() {
    return (this.pending.length * 1000) / this.rate;
  }

  /** Position du silence le plus marqué dans une zone (retourne un index absolu, ou null). */
  _pickSilentPoint(fromSample, toSample) {
    const zone = this.pending.subarray(fromSample, toSample);
    if (zone.length < WIN * 2) return null;
    const rms = frameRms(zone, WIN);
    let best = -1;
    for (let i = 0; i < rms.length; i++) {
      if (best === -1 || rms[i] < rms[best]) best = i;
    }
    return best < 0 ? null : fromSample + best * WIN;
  }

  _applyCap() {
    const capSamples = Math.floor((this.capMs / 1000) * this.rate);
    if (this.pending.length <= capSamples) return;
    const drop = this.pending.length - capSamples;
    this.pending = this.pending.slice(drop);
    const dropMs = (drop * 1000) / this.rate;
    this.consumedMs += dropMs;
    this.droppedMs += dropMs;
  }

  _sliceAndConsume(cutSamples) {
    const pcm = this.pending.slice(0, cutSamples);
    this.pending = this.pending.slice(cutSamples);
    const startMs = this.consumedMs;
    const durMs = (pcm.length * 1000) / this.rate;
    this.consumedMs += durMs;
    return { pcm, startMs, endMs: startMs + durMs };
  }

  /**
   * Renvoie la prochaine fenêtre { pcm, startMs, endMs }, ou null s'il faut patienter.
   * Coupes de préférence sur un silence pour limiter les coupures de mots.
   */
  extract() {
    const pendingMs = this.pendingMs;
    if (pendingMs < this.minMs) return null;

    let cutSample = null;

    if (pendingMs >= this.hardMaxMs) {
      const from = Math.floor(((this.targetMaxMs - 3000) / 1000) * this.rate);
      const best = this._pickSilentPoint(from, Math.floor((this.hardMaxMs / 1000) * this.rate));
      cutSample = best ?? Math.floor((this.hardMaxMs / 1000) * this.rate);
    } else if (pendingMs >= this.targetMaxMs) {
      cutSample = this.pending.length; // fenêtre pleine : coupe sèche
    } else {
      const from = Math.max(0, Math.floor((pendingMs - this.silenceWindowMs) / 1000) * this.rate);
      const best = this._pickSilentPoint(from, this.pending.length);
      if (best != null) cutSample = best; // beau silence : on scinde ici
      // sinon : on attend un calme ou que la fenêtre se remplisse
    }
    if (cutSample == null || cutSample < Math.floor((1600 / 1000) * this.rate)) return null;
    return this._sliceAndConsume(cutSample);
  }

  /** Vide tout le reste (pause / arrêt). */
  flush() {
    const pendingMs = this.pendingMs;
    if (pendingMs < 800) {
      const dropped = this._sliceAndConsume(this.pending.length);
      this.droppedMs += dropped.endMs - dropped.startMs;
      return null;
    }
    return this._sliceAndConsume(this.pending.length);
  }

  clear() {
    this.pending = new Float32Array(0);
    this.consumedMs = 0;
    this.droppedMs = 0;
  }
}
