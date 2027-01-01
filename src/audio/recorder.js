/**
 * Gestionnaire d'enregistrement — MediaRecorder + robinet PCM 16 kHz.
 * Le PCM alimente la transcription en direct ; les fichiers MediaRecorder
 * (webm/mp4) sont conservés par segments dans IndexedDB pour la lecture,
 * l'export et la reprise après interruption.
 */
import { downsampleLinear } from './pcm.js';

export const REQUIRED_SAMPLE_RATE = 16000;

/**
 * Choix du conteneur audio le mieux supporté.
 * "" = laisser le navigateur choisir par défaut ; null = MediaRecorder absent.
 */
export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) return mime;
  }
  return '';
}

export class RecorderController {
  constructor(stream) {
    this._stream = stream;
    this.onSamples = null; // (Float32Array — 16 kHz mono)
    this.onChunk = null; // ({ blob }) — segment MediaRecorder persistable
    this.onError = null; // (Error)
    this.onLevel = null; // (0..1) — niveau d'entrée pour l'UI

    this.sampleRate = REQUIRED_SAMPLE_RATE; // fréquence de sortie du robinet PCM
    this.mime = '';
    this.state = 'idle'; // idle | recording | paused | stopped
    this._ctx = null;
    this._proc = null;
    this._recorder = null;
    this._sampleCount = 0; // échantillons 16 kHz capturés — base de l'horloge du cours
  }

  /** Durée d'audio effectivement capturée (hors pauses) — horloge officielle du cours. */
  get capturedMs() {
    return Math.round((this._sampleCount * 1000) / this.sampleRate);
  }

  get hasMediaRecorder() {
    return this._recorder !== null && typeof MediaRecorder !== 'undefined';
  }

  /** Démarre le graphe audio + MediaRecorder. */
  async start() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    let ctx;
    try {
      // Certains téléphones refusent une fréquence imposée (16 kHz) :
      // on retombe alors sur la fréquence native, sous-échantillonnée ensuite.
      ctx = new Ctor({ sampleRate: REQUIRED_SAMPLE_RATE });
    } catch {
      ctx = new Ctor();
    }
    this._ctx = ctx;
    await ctx.resume().catch(() => {});

    const source = ctx.createMediaStreamSource(this._stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
      if (this.state !== 'recording') return;
      const input = e.inputBuffer.getChannelData(0);
      // La sortie du robinet est TOUJOURS 16 kHz : on sous-échantillonne si besoin.
      const data =
        ctx.sampleRate === REQUIRED_SAMPLE_RATE
          ? input
          : downsampleLinear(input, ctx.sampleRate, REQUIRED_SAMPLE_RATE);
      this._sampleCount += data.length;
      this.onSamples?.(data);
      if (this.onLevel) {
        let sum = 0;
        let n = 0;
        for (let i = 0; i < input.length; i += 8) {
          sum += input[i] * input[i];
          n++;
        }
        const rms = Math.sqrt(sum / Math.max(1, n));
        this.onLevel(Math.min(1, rms * 6));
      }
    };
    source.connect(processor);
    processor.connect(ctx.destination); // sortie silencieuse — nécessaire au pompage du buffer
    this._proc = processor;

    const mime = pickRecorderMime();
    if (mime === null) {
      // MediaRecorder indisponible (ex. iOS Safari < 14.5) : transcription live seulement.
      this.mime = '';
      this._recorder = null;
    } else {
      const options = mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined;
      let recorder;
      try {
        recorder = new MediaRecorder(this._stream, options);
      } catch {
        // Type annoncé mais refusé à la construction : on laisse le navigateur choisir.
        recorder = new MediaRecorder(this._stream);
      }
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.onChunk?.({ blob: e.data });
      };
      recorder.onerror = (e) => this.onError?.(e.error || new Error('MediaRecorder a échoué'));
      recorder.start(2000); // segments de ~2 s persistés immédiatement
      this._recorder = recorder;
      this.mime = recorder.mimeType || mime || '';
    }

    this.state = 'recording';
  }

  pause() {
    if (this.state !== 'recording') return;
    this.state = 'paused';
    try {
      this._recorder?.pause();
    } catch {
      /* certains moteurs n'ont pas pause() */
    }
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'recording';
    try {
      this._recorder?.resume();
    } catch {
      /* no-op */
    }
  }

  /** Termine. Renvoie les blocs MediaRecorder pour fusion avant le nettoyage du graphe. */
  stop() {
    this.state = 'stopped';
    const recorder = this._recorder;
    return new Promise((resolve) => {
      if (!recorder || recorder.state === 'inactive') {
        this._cleanup();
        resolve([]);
        return;
      }
      const chunks = [];
      recorder.addEventListener('dataavailable', (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      });
      recorder.addEventListener(
        'stop',
        () => {
          this._cleanup();
          resolve(chunks);
        },
        { once: true },
      );
      try {
        recorder.stop(); // émet le dernier bloc partiel puis "stop"
      } catch {
        this._cleanup();
        resolve(chunks);
      }
    });
  }

  _cleanup() {
    if (this._proc) {
      this._proc.onaudioprocess = null;
      try {
        this._proc.disconnect();
      } catch {
        /* no-op */
      }
      this._proc = null;
    }
    if (this._ctx) {
      try {
        this._ctx.close();
      } catch {
        /* no-op */
      }
      this._ctx = null;
    }
    this._stream?.getTracks().forEach((t) => t.stop());
    this._stream = null;
    this._recorder = null;
    this.state = 'idle';
  }
}
