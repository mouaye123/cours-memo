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

  /** Image RMS la plus basse d'une zone (retourne un index absolu, ou null). */
  _pickQuietestPoint(fromSample, toSample) {
    const zone = this.pending.subarray(fromSample, toSample);
    if (zone.length < WIN * 2) return null;
    const rms = frameRms(zone, WIN);
    let best = -1;
    for (let i = 0; i < rms.length; i++) {
      if (best === -1 || rms[i] < rms[best]) best = i;
    }
    return best < 0 ? null : fromSample + best * WIN;
  }

  /**
   * Cherche un VRAI silence (pause) dans une zone : trame la plus calme dont
   * l'énergie reste sous un seuil absolu et très inférieur au niveau de parole
   * du segment. Retourne un index absolu, ou null si la zone est parlée en continu.
   */
  _findRealSilence(fromSample, toSample) {
    const zone = this.pending.subarray(fromSample, toSample);
    if (zone.length < WIN * 2) return null;
    const rms = frameRms(zone, WIN);
    const whole = frameRms(this.pending.subarray(0, toSample), WIN);
    let peak = 0;
    for (let i = 0; i < whole.length; i++) peak = Math.max(peak, whole[i]);
    if (peak <= 0) return null;
    const thr = Math.max(0.0025, peak * 0.12);
    let best = -1;
    for (let i = 0; i < rms.length; i++) {
      if (rms[i] <= thr && (best === -1 || rms[i] < rms[best])) best = i;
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
   *
   * Whisper est entraîné sur des fenêtres de 30 s : lui envoyer des extraits de
   * 2 à 5 s coupés en pleine phrase le fait halluciner (phrases inventées ou
   * boucles répétitives). On accumule donc la parole jusqu'à `targetMaxMs`, puis :
   *  - dès qu'un vrai silence est disponible, on coupe dedans (frontière propre) ;
   *  - sinon on attend jusqu'à `hardMaxMs` (sous la limite des 30 s) et on coupe
   *    au point le plus calme de la zone récente.
   */
  extract() {
    const pendingMs = this.pendingMs;
    if (pendingMs < this.minMs) return null;

    const toSamples = (ms) => Math.floor((ms / 1000) * this.rate);
    let cutSample = null;

    if (pendingMs >= this.hardMaxMs) {
      // Trop long : coupe inévitable, au point le plus calme de la zone [12 s … hardMax].
      const from = toSamples(Math.max(0, this.targetMaxMs - 3000));
      const to = Math.min(this.pending.length, toSamples(this.hardMaxMs));
      cutSample = this._pickQuietestPoint(from, to) ?? to;
    } else if (pendingMs >= this.targetMaxMs) {
      // Assez de matière : on ne coupe que si l'on trouve une vraie pause.
      const from = Math.max(0, this.pending.length - toSamples(this.silenceWindowMs));
      cutSample = this._findRealSilence(from, this.pending.length);
      // Pas de pause : on patiente encore un peu (jusqu'à hardMaxMs).
    }
    // En dessous de targetMaxMs on attend toujours : pas de découpe sur parole.

    if (cutSample == null || cutSample < toSamples(1600)) return null;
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
