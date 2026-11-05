/**
 * Client du moteur de transcription, côté interface.
 * Encapsule le Web Worker, fait correspondre les réponses aux demandes
 * et expose un statut honnête du modèle (lazy, téléchargement, prêt, erreur).
 */
export class RecognizerClient {
  constructor() {
    this.worker = null;
    this.status = 'idle'; // idle | starting | warming | ready | error
    this.statusDetail = null;
    this._reqCounter = 0;
    this._pending = new Map();
    this._initPromise = null;
    this._initParams = null;
    this._listeners = new Set();
  }

  _spawn() {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (e) => this._onMessage(e.data));
    this.worker.addEventListener('error', (e) => {
      const message = e?.message || 'Le worker de transcription a crashé.';
      this.status = 'error';
      this.statusDetail = message;
      this._failAll(new Error(message));
      this._notify();
    });
    return this.worker;
  }

  _onMessage(m) {
    if (m.type === 'status') {
      if (['model-loading', 'model-progress', 'model-download'].includes(m.status)) {
        this.status = 'starting';
        this.statusDetail = m;
      } else if (m.status === 'warming-up') {
        this.status = 'warming';
        this.statusDetail = m;
      }
      this._notify();
      return;
    }
    if (m.type === 'ready') {
      this.status = 'ready';
      this.statusDetail = null;
      this._notify();
      return;
    }
    if (m.type === 'error') {
      if (m.reqId != null) {
        const p = this._pending.get(m.reqId);
        if (p) {
          this._pending.delete(m.reqId);
          p.reject(new Error(m.message || 'Erreur du moteur de transcription.'));
        }
      } else if (this.status !== 'error') {
        this.status = 'error';
        this.statusDetail = m.message;
        this._notify();
      }
      return;
    }
    if (m.type === 'result') {
      const p = this._pending.get(m.reqId);
      if (p) {
        this._pending.delete(m.reqId);
        p.resolve(m);
      }
    }
  }

  _notify() {
    for (const l of this._listeners) l();
  }

  onStatus(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  /**
   * Initialise le moteur (télécharge le modèle au premier appel).
   * Si la configuration a changé (autre modèle/langue), le worker est recréé.
   */
  async init({ modelId, language } = {}) {
    const params = { modelId, language };
    const changed =
      this._initParams &&
      (this._initParams.modelId !== modelId || this._initParams.language !== language);
    if (changed) await this.close();
    if (this._initPromise) {
      this._initPromise.captured = true;
      return this._initPromise;
    }

    this.status = 'starting';
    this.statusDetail = null;
    this._notify();

    this._initPromise = new Promise((resolve, reject) => {
      const w = this._spawn();
      const handler = (e) => {
        if (e.data.type === 'ready') {
          w.removeEventListener('message', handler);
          this.status = 'ready';
          this.statusDetail = null;
          this._notify();
          resolve(this);
        } else if (e.data.type === 'error' && e.data.reqId == null) {
          w.removeEventListener('message', handler);
          this.status = 'error';
          this.statusDetail = e.data.message;
          this._notify();
          reject(new Error(e.data.message || 'Initialisation du modèle impossible.'));
        }
      };
      w.addEventListener('message', handler);
      w.postMessage({ type: 'init', modelId, language });
    });
    this._initParams = params;

    this._initPromise.catch(() => {
      // On autorise une nouvelle tentative : le worker est détruit, le cache reste.
      this.worker?.terminate?.();
      this.worker = null;
      this._initPromise = null;
      this._initParams = null;
    });
    return this._initPromise;
  }

  get initParams() {
    return this._initParams;
  }

  get ready() {
    return this.status === 'ready' && this.worker != null;
  }

  /** Transcrit une fenêtre PCM (Float32Array 16 kHz) → { text } via le worker. */
  transcribe(pcm, { startMs, endMs } = {}) {
    if (!this.worker || (this.status !== 'ready' && this.status !== 'warming')) {
      return Promise.reject(new Error('Moteur de transcription non initialisé.'));
    }
    const reqId = ++this._reqCounter;
    return new Promise((resolve, reject) => {
      this._pending.set(reqId, { resolve, reject });
      this.worker.postMessage({ type: 'transcribe', reqId, pcm, startMs, endMs }, [pcm.buffer]);
    });
  }

  /** Nombre de demandes en cours (attendre la fin après un flush p. ex.). */
  get busyCount() {
    return this._pending.size;
  }

  /** Attend (avec garde-fou) que toutes les transcriptions soient terminées. */
  async drain(timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    while (this._pending.size > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 60));
    }
    this._failAll(new Error('Finalisation interrompue (délai dépassé).'));
  }

  async close() {
    const worker = this.worker;
    this.worker = null;
    this._initPromise = null;
    this._initParams = null;
    this.status = 'idle';
    this.statusDetail = null;
    this._failAll(new Error('Moteur fermé.'));
    worker?.terminate?.();
    this._notify();
  }

  _failAll(err) {
    for (const [, p] of this._pending) p.reject(err);
    this._pending.clear();
  }
}

/** Support du navigateur pour la transcription locale — affiché tel quel dans l'UI. */
export function checkLocalSupport() {
  return {
    webassembly: typeof WebAssembly !== 'undefined',
    mediaRecorder: typeof MediaRecorder !== 'undefined',
    getUserMedia: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    secure: window.isSecureContext === true,
    isolated: typeof crossOriginIsolated !== 'undefined' ? crossOriginIsolated : null,
  };
}
