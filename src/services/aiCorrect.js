/**
 * Correction IA de la transcription — API de texte compatible OpenAI
 * (POST {baseUrl}/chat/completions). Le texte seulement est envoyé, jamais l'audio.
 * Fonctionne avec Groq, OpenRouter, Gemini (compatibilité OpenAI), Cerebras,
 * ou tout serveur compatible.
 */
import { tidyTranscriptText } from '../utils/text.js';

const BATCH_MAX_SEGMENTS = 12;
const BATCH_MAX_CHARS = 4500;
const REQUEST_TIMEOUT_MS = 90000;

const SYSTEM_PROMPT = `Tu es un correcteur de transcription de cours. On te donne des segments d'une transcription automatique (Whisper), potentiellement bruités.
Ta mission : rendre la transcription fidèle, cohérente et lisible :
- corrige l'orthographe, la grammaire, la ponctuation, les accents et les homophones ;
- corrige les mots ou termes techniques manifestement mal transcrits, en t'aidant du contexte des segments voisins et de la matière ;
- retire les hésitations et bruits parasites (« euh », « hum », « ben », répétitions mécaniques, mots sans suite) ;
- retire les passages clairement hors sujet (bavardage, bruit de fond transcrit) sans lien avec le cours, mais conserve tout ce qui touche au sujet, même de façon secondaire.
Règles strictes :
1. Ne change pas le sens du cours, n'ajoute aucune information, ne résume pas, ne complète pas une phrase inachevée.
2. Conserve la langue d'origine et le registre du professeur.
3. Ne traduis pas. N'ajoute pas de titres, de commentaires ni de guillemets autour du texte.
4. Conserve exactement le même nombre d'éléments et les mêmes identifiants. Pour un segment à supprimer entièrement (bruit ou hors sujet), renvoie son identifiant avec un texte vide "".
5. En cas de doute, conserve le texte d'origine.
6. Réponds UNIQUEMENT par un JSON valide de la forme {"segments":[{"id":"0","text":"..."}]}, sans texte autour ni balises Markdown.`;

export function resolveChatEndpoint(url) {
  const u = (url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (/\/chat\/completions$/.test(u)) return u;
  if (/\/v\d+(beta)?$/.test(u) || /\/openai$/.test(u)) return `${u}/chat/completions`;
  // Un nom de domaine seul est interprété comme une base OpenAI-compatible.
  if (/^https?:\/\/[^/]+$/.test(u)) return `${u}/v1/chat/completions`;
  return `${u}/chat/completions`;
}

export function aiReadyForRequest(cfg) {
  return Boolean(cfg && cfg.url && cfg.key && cfg.model);
}

export function isAiConfigured(cfg) {
  return Boolean(aiReadyForRequest(cfg) && cfg.consent);
}

export function aiHostLabel(cfg) {
  try {
    return cfg?.url ? new URL(cfg.url).host : null;
  } catch {
    return null;
  }
}

function contentToString(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('');
  }
  return '';
}

function errorDetail(detail) {
  if (!detail) return '';
  try {
    const parsed = JSON.parse(detail);
    return parsed?.error?.message || parsed?.message || detail;
  } catch {
    return detail;
  }
}

async function chatCompletion(cfg, body) {
  const endpoint = resolveChatEndpoint(cfg?.url);
  if (!endpoint) throw new Error("URL du service d'IA manquante. Renseignez-la dans les Paramètres.");
  if (!cfg?.key) throw new Error('Clé API manquante. Renseignez-la dans les Paramètres.');
  if (!cfg?.model) throw new Error('Modèle manquant. Renseignez-le dans les Paramètres.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') {
      throw new Error("Le service d'IA n'a pas répondu à temps. Réessayez ou choisissez un modèle plus rapide.");
    }
    throw new Error(
      "Impossible de joindre le service d'IA (réseau, CORS ou URL incorrecte). Vérifiez l'URL et la connexion.",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const detail = errorDetail(await res.text().catch(() => ''));
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Clé API refusée (${res.status}). Vérifiez la clé dans les Paramètres.`);
    }
    if (res.status === 429) {
      throw new Error(
        'Quota gratuit atteint ou trop de requêtes (429). Patientez un peu, ou changez de modèle/fournisseur.',
      );
    }
    if (res.status === 404) {
      throw new Error(
        `Modèle ou URL introuvable (404). Vérifiez le nom du modèle « ${cfg.model} » et l'URL de base.`,
      );
    }
    throw new Error(
      `Le service d'IA a répondu ${res.status}${detail ? ` : ${String(detail).slice(0, 220)}` : ''}`,
    );
  }

  const data = await res.json().catch(() => null);
  const content = contentToString(data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text);
  return content;
}

/** Test rapide de la configuration (n'utilise pas le consentement de cours). */
export async function testAiConnection(cfg) {
  const content = await chatCompletion(cfg, {
    model: cfg.model,
    temperature: 0,
    max_tokens: 16,
    messages: [{ role: 'user', content: 'Réponds uniquement par le mot OK.' }],
  });
  return content.trim() || 'OK';
}

/** Regroupe les segments en lots raisonnables pour les quotas gratuits. */
function buildBatches(segments) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const seg of segments) {
    const len = (seg.text || '').length;
    if (
      current.length > 0 &&
      (current.length >= BATCH_MAX_SEGMENTS || chars + len > BATCH_MAX_CHARS)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(seg);
    chars += len;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function parseJsonResponse(content) {
  let s = (content || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first === -1 || last === -1) throw new Error('no-json');
  const parsed = JSON.parse(s.slice(first, last + 1));
  const list = Array.isArray(parsed) ? parsed : parsed?.segments;
  if (!Array.isArray(list)) throw new Error('no-segments');
  return list;
}

function buildBatchMessages(batch, { subject, language, previousTexts }) {
  const payload = {
    matiere: subject || '',
    langue: language || 'fr',
    segments: batch.map((seg, index) => ({ id: String(index), text: seg.text })),
  };
  if (previousTexts?.length) {
    payload.contexte_precedent = previousTexts;
  }
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content:
        'Corrige les segments suivants et renvoie uniquement le JSON demandé.\n' +
        JSON.stringify(payload),
    },
  ];
}

async function correctBatch(batch, cfg, ctx) {
  const messages = buildBatchMessages(batch, ctx);
  const totalChars = batch.reduce((n, s) => n + (s.text || '').length, 0);
  const body = {
    model: cfg.model,
    temperature: 0.1,
    max_tokens: Math.min(4096, Math.max(1200, Math.ceil(totalChars * 0.8) + 200)),
    messages,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const content = await chatCompletion(cfg, body);
    try {
      const list = parseJsonResponse(content);
      const byId = new Map(
        list
          .filter((item) => item && item.id != null && typeof item.text === 'string')
          .map((item) => [String(item.id), item.text]),
      );
      const out = batch
        .map((seg, index) => {
          const raw = byId.get(String(index));
          if (typeof raw !== 'string') return null;
          const text = tidyTranscriptText(raw);
          // Garde-fou : une réponse anormalement longue est ignorée (on conserve l'original).
          if (text.length > (seg.text || '').length * 3 + 200) return null;
          // Texte vide volontaire = segment de bruit / hors sujet à retirer.
          return { id: seg.id, text };
        })
        .filter(Boolean);
      // Une réponse qui viderait tout le lot est considérée comme invalide.
      if (!out.some((u) => u.text)) throw new Error('empty-batch');
      return out;
    } catch {
      // Réponse non JSON / incomplète / invalide : une seule nouvelle tentative.
    }
  }
  throw new Error(
    "La réponse de l'IA n'est pas exploitable (format inattendu). Réessayez ou changez de modèle.",
  );
}

/**
 * Corrige les segments d'un cours.
 * @param {object} opts
 * @param {Array<{id:string,text:string}>} opts.segments
 * @param {object} opts.cfg réglages `settings.ai`
 * @param {string} [opts.subject]
 * @param {string} [opts.language]
 * @param {(pct:number)=>void} [opts.onProgress]
 * @param {(updates:Array<{id:string,text:string}>)=>Promise<void>|void} [opts.onBatch]
 */
export async function correctTranscript({ segments, cfg, subject, language, onProgress, onBatch }) {
  if (!isAiConfigured(cfg)) {
    throw new Error(
      'Correction IA non configurée. Renseignez le fournisseur, la clé et le consentement dans les Paramètres.',
    );
  }
  const usable = (segments || []).filter((s) => s && typeof s.text === 'string' && s.text.trim());
  if (!usable.length) throw new Error("Aucun segment à corriger dans ce cours.");

  const batches = buildBatches(usable);
  let previousTexts = [];
  const allUpdates = [];

  for (let i = 0; i < batches.length; i++) {
    onProgress?.(Math.round((i / batches.length) * 95));
    const batch = batches[i];
    const updates = await correctBatch(batch, cfg, {
      subject,
      language,
      previousTexts,
    });
    if (updates.length > 0) {
      allUpdates.push(...updates);
      await onBatch?.(updates);
    }
    const batchMap = new Map(batch.map((s) => [s.id, s.text]));
    // Contexte pour le lot suivant : fin du lot telle qu'envoyée (ou corrigée).
    const correctedMap = new Map(updates.map((u) => [u.id, u.text]));
    previousTexts = batch
      .slice(-2)
      .map((s) => correctedMap.get(s.id) || batchMap.get(s.id) || s.text)
      .filter(Boolean);
    onProgress?.(Math.round(((i + 1) / batches.length) * 95));
  }

  onProgress?.(100);
  return allUpdates;
}
