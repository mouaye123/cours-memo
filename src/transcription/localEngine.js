/**
 * Création du moteur Whisper local (transformers.js / ONNX Runtime Web).
 * Exécuté dans le worker. Les poids sont mis en cache par le navigateur :
 * après le premier téléchargement, la transcription locale est possible
 * hors ligne (c'est le seul mode réellement "offline" de l'app).
 */
import { pipeline, env } from '@huggingface/transformers';

// Les modèles sont servis par le Hub Hugging Face, jamais depuis /src.
env.allowLocalModels = false;
env.backends.onnx.wasm.proxy = false;

export const LANGUAGE_CODES = {
  fr: 'french',
  en: 'english',
  es: 'spanish',
  de: 'german',
  it: 'italian',
  pt: 'portuguese',
  nl: 'dutch',
  ru: 'russian',
  ar: 'arabic',
  zh: 'chinese',
  tr: 'turkish',
};

export async function createWhisperEngine({ modelId, language, singleThread = false, onStatus }) {
  // WebAssembly multithread si le contexte est isolé (voir vite.config : COOP/COEP).
  // Certains appareils/navigateurs (pthread WASM, mémoire limitée) plantent en
  // multi-thread : l'appelant peut imposer singleThread=true (repli automatique).
  try {
    const isolated = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    const threads =
      !singleThread && isolated
        ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
        : 1;
    env.backends.onnx.wasm.numThreads = threads;
  } catch {
    env.backends.onnx.wasm.numThreads = 1;
  }

  // transformers.js n'implémente pas la détection automatique de langue :
  // sans langue, le modèle force l'anglais (voir TODO dans la bibliothèque).
  // Défaut assumé : français (app francophone) ; jamais d'anglais silencieux.
  const requested =
    language && language !== 'auto' ? LANGUAGE_CODES[language] || language : LANGUAGE_CODES.fr;

  onStatus?.('model-loading', { modelId });
  const asr = await pipeline('automatic-speech-recognition', modelId, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => {
      if (p?.status === 'progress' && p.file) {
        onStatus?.('model-download', {
          file: p.file,
          progress: Math.round(p.progress || 0),
          loaded: p.loaded,
          total: p.total,
        });
      } else if (p?.status) {
        onStatus?.('model-progress', { stage: p.status, file: p.file });
      }
    },
  });

  onStatus?.('warming-up');
  // Préchauffage court : force la compilation des kernels (détection PID TokFree etc.)
  await asr(new Float32Array(16000), { language: requested, task: 'transcribe' });

  onStatus?.('ready');
  return {
    async transcribe(pcm) {
      if (!pcm || pcm.length === 0) return '';
      // chunk_length_s : au-delà de 30 s, transformers.js tronque
      // silencieusement l'audio à ses 30 premières secondes. Le découpage
      // interne (avec chevauchement) couvre tout l'audio si un appelant
      // dépasse cette durée.
      const output = await asr(pcm, {
        language: requested,
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      return output?.text || '';
    },
  };
}
