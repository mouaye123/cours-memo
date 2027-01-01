/**
 * Moteur de transcription local — Whisper exécuté dans ce worker
 * via transformers.js (WebAssembly / ONNX Runtime).
 *
 * Ce fichier tourne DANS un Web Worker : l'interface reste fluide
 * pendant que le modèle travaille.
 */
import { createWhisperEngine } from './localEngine.js';
import { tidyTranscriptText } from '../utils/text.js';

let engine = null;

self.addEventListener('message', async (event) => {
  const m = event.data;
  const post = (o) => self.postMessage(o);
  try {
    switch (m.type) {
      case 'init': {
        engine = await createWhisperEngine({
          modelId: m.modelId,
          language: m.language,
          singleThread: m.singleThread === true,
          onStatus: (status, extra) => post({ type: 'status', status, ...extra }),
        });
        post({ type: 'ready', modelId: m.modelId });
        break;
      }
      case 'transcribe': {
        if (!engine) throw new Error('engine-not-ready');
        const text = tidyTranscriptText(await engine.transcribe(m.pcm));
        post({ type: 'result', reqId: m.reqId, text, startMs: m.startMs, endMs: m.endMs });
        break;
      }
      default:
        post({ type: 'error', reqId: m.reqId ?? null, message: `message inconnu : ${m.type}` });
    }
  } catch (err) {
    post({
      type: 'error',
      reqId: m.reqId ?? null,
      code: String(err?.message || err).includes('engine-not-ready')
        ? 'engine-not-ready'
        : 'engine-error',
      message: engineErrorMessage(err),
    });
  }
});

export function engineErrorMessage(err) {
  const raw = String(err?.message || err || 'unknown');
  if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
    return 'Échec réseau : le modèle n’a pas pu être téléchargé. Une connexion est nécessaire une première fois, puis la transcription locale fonctionne hors ligne.';
  }
  if (/not supported/i.test(raw)) {
    return 'Ce modèle n’est pas pris en charge par le WebAssembly de ce navigateur.';
  }
  return raw;
}
