/** Constantes applicatives — listes de choix, catalogue de modèles, réglages par défaut. */

export const APP = {
  name: 'CoursMemo',
  version: '0.1.0',
  tagline: 'Enregistrez vos cours, gardez le texte.',
};

/** Matières proposées pour classer les cours. */
export const SUBJECTS = [
  'Général',
  'Mathématiques',
  'Physique',
  'Chimie',
  'Biologie',
  'Informatique',
  'Histoire',
  'Géographie',
  'Philosophie',
  'Littérature',
  'Langues',
  'Économie',
  'Droit',
  'Médecine',
  'Autre',
];

/**
 * Langues couvertes par Whisper (multilingue). `whisper` = nom attendu par le
 * modèle. PAS d'option « auto » ici : le moteur local (transformers.js)
 * n'implémente pas la détection de langue et retomberait sur l'anglais
 * (TODO présent dans la bibliothèque). Le moteur distant, lui, gère
 * l'auto-détection côté serveur.
 */
export const LANGUAGES = [
  { code: 'fr', label: 'Français', whisper: 'french' },
  { code: 'en', label: 'Anglais', whisper: 'english' },
  { code: 'es', label: 'Espagnol', whisper: 'spanish' },
  { code: 'de', label: 'Allemand', whisper: 'german' },
  { code: 'it', label: 'Italien', whisper: 'italian' },
  { code: 'pt', label: 'Portugais', whisper: 'portuguese' },
  { code: 'nl', label: 'Néerlandais', whisper: 'dutch' },
  { code: 'ru', label: 'Russe', whisper: 'russian' },
  { code: 'ar', label: 'Arabe', whisper: 'arabic' },
  { code: 'zh', label: 'Chinois', whisper: 'chinese' },
  { code: 'tr', label: 'Turc', whisper: 'turkish' },
];

export function languageLabel(code) {
  return LANGUAGES.find((l) => l.code === code)?.label || code;
}

/** Modèles Whisper exécutables localement (WebAssembly). */
export const WHISPER_MODELS = [
  {
    id: 'Xenova/whisper-tiny',
    label: 'Whisper Tiny',
    size: '≈ 45 Mo',
    note: 'Rapide, fonctionne avec des téléphones modestes.',
  },
  {
    id: 'Xenova/whisper-base',
    label: 'Whisper Base',
    size: '≈ 85 Mo',
    note: 'Meilleure précision, un peu plus lent.',
  },
  {
    id: 'Xenova/whisper-small',
    label: 'Whisper Small',
    size: '≈ 250 Mo',
    note: 'Précision supérieure — recommandé sur ordinateur.',
  },
];

export function modelInfo(id) {
  return WHISPER_MODELS.find((m) => m.id === id) || WHISPER_MODELS[0];
}

/**
 * Fournisseurs de correction IA (API de texte compatible OpenAI, /chat/completions).
 * Tous proposent une offre gratuite (quotas variables, à vérifier chez le fournisseur).
 * Les champs URL/modèle restent modifiables dans les Paramètres.
 */
export const AI_PROVIDERS = [
  {
    id: 'groq',
    label: 'Groq (gratuit, rapide)',
    url: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    keysUrl: 'https://console.groq.com/keys',
    note: 'Gratuit sans carte bancaire. Créez une clé sur console.groq.com.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (modèles « :free »)',
    url: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    keysUrl: 'https://openrouter.ai/keys',
    note: 'Choisissez un modèle dont le nom se termine par « :free » — quotas quotidiens limités.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (free tier)',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-2.5-flash',
    keysUrl: 'https://aistudio.google.com/apikey',
    note: 'Clé gratuite sur Google AI Studio. Sur le free tier, les contenus peuvent servir à améliorer les produits Google.',
  },
  {
    id: 'cerebras',
    label: 'Cerebras (gratuit)',
    url: 'https://api.cerebras.ai/v1',
    model: 'llama-3.3-70b',
    keysUrl: 'https://cloud.cerebras.ai',
    note: 'Gratuit, très rapide. Créez une clé dans la console Cerebras.',
  },
  {
    id: 'custom',
    label: 'Personnalisé (compatible OpenAI)',
    url: '',
    model: '',
    note: 'Tout service exposant POST /chat/completions (serveur auto-hébergé, Ollama, etc.).',
  },
];

/** Réglages par défaut (persistés dans IndexedDB). */
export const DEFAULT_SETTINGS = {
  theme: 'system', // 'system' | 'light' | 'dark'
  defaultSubject: 'Général',
  transcription: {
    mode: 'local', // 'local' | 'remote'
    language: 'fr', // le moteur local n'a pas de détection auto (voir LANGUAGES)
    modelId: 'Xenova/whisper-base', // Tiny confond trop de termes en français
  },
  remote: {
    url: '',
    model: 'whisper-1',
    key: '',
    consent: false,
  },
  ai: {
    // Correction du texte (cohérence / orthographe) via API compatible OpenAI.
    provider: 'groq',
    url: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    key: '',
    consent: false,
  },
  translation: {
    url: '',
    key: '',
  },
};

/** Messages d'erreur du microphone, rédigés pour un étudiant. */
const MIC_NOT_ALLOWED =
  "L'accès au microphone a été refusé. Autorisez le micro pour ce site (icône dans la barre d'adresse) puis réessayez.";

export const MIC_ERRORS = {
  NotAllowedError: MIC_NOT_ALLOWED,
  PermissionDeniedError: MIC_NOT_ALLOWED,
  NotFoundError: 'Aucun microphone n’a été détecté sur cet appareil.',
  NotReadableError: 'Le microphone est déjà utilisé par une autre application ou est indisponible.',
  OverconstrainedError: "La configuration audio n'est pas supportée par ce micro.",
  SecurityError: 'Le micro exige une connexion sécurisée (https) ou localhost.',
  AbortError: "Le démarrage de l'enregistrement a été interrompu.",
};

export function micErrorToMessage(err) {
  if (!err || typeof err !== 'object') return String(err || 'Erreur inconnue du micro.');
  if (err.name === 'TypeError') {
    return 'MediaRecorder ou le microphone n’est pas disponible dans ce navigateur. Essayez Chrome.';
  }
  return MIC_ERRORS[err.name] || `Erreur du microphone : ${err.name || 'inconnue'}`;
}

/** Messages pour les erreurs MediaRecorder (événement error du recorder). */
export function recorderErrorToMessage(err) {
  const name = err?.name || '';
  if (name === 'NotSupportedError') {
    return "Ce navigateur ne supporte pas l'enregistrement audio. Essayez Chrome ou Edge.";
  }
  if (name === 'SecurityError') {
    return 'Un contexte sécurisé (https ou localhost) est requis pour enregistrer.';
  }
  const msg = err?.message || String(err || 'erreur inconnue');
  return `Erreur d'enregistrement : ${msg}`;
}

/** Au-delà de cette durée, la transcription différée locale est refusée (mémoire). */
export const MAX_RETRO_TX_DURATION_MS = 4 * 60 * 60 * 1000;

/**
 * Fenêtres d'extraction des segments de transcription (sources 16 kHz).
 * Whisper travaille sur des fenêtres de 30 s maximum : on accumule 15 à 28 s
 * de parole avant d'envoyer un segment (des extraits de 2 à 5 s le font
 * halluciner). `targetMaxMs` = âge minimal avant de couper sur un vrai silence ;
 * `hardMaxMs` = limite absolue (marge sous les 30 s de Whisper).
 */
export const SEGMENTER = {
  minMs: 5000,
  targetMaxMs: 15000,
  hardMaxMs: 28000,
  silenceWindowMs: 2600,
};
