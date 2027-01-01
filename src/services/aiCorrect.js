/**
 * Correction IA de la transcription via la passerelle CoursMemo
 * (fonction serverless Vercel `api/chat`). Les utilisateurs n'ont aucune clé à
 * saisir : le fournisseur (Groq par défaut) et sa clé restent côté serveur.
 * Seul le texte est envoyé, jamais l'audio.
 */
import { tidyTranscriptText } from '../utils/text.js';

const BATCH_MAX_SEGMENTS = 12;
const BATCH_MAX_CHARS = 4500;
const REQUEST_TIMEOUT_MS = 90000;

/** Accepte l'adresse complète de la passerelle, une origine seule ou /api/chat. */
export function resolveChatEndpoint(url) {
  const u = (url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (/\/api\/chat$/.test(u)) return u;
  if (/\/chat\/completions$/.test(u)) return u;
  if (/^https?:\/\/[^/]+$/.test(u)) return `${u}/api/chat`;
  return u;
}

export function aiReadyForRequest(cfg) {
  return Boolean(resolveChatEndpoint(cfg?.url));
}

export function isAiConfigured(cfg) {
  return Boolean(aiReadyForRequest(cfg) && cfg.consent);
}

export function aiHostLabel(cfg) {
  const url = (cfg?.url || '').trim();
  if (!url) return null;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    return new URL(url, base).host;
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
  if (!endpoint) {
    throw new Error(
      "Service de correction IA indisponible : adresse de la passerelle manquante.",
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') {
      throw new Error("Le service d'IA n'a pas répondu à temps. Réessayez dans un instant.");
    }
    throw new Error(
      "Impossible de joindre le service de correction IA (réseau indisponible ou adresse incorrecte). Vérifiez votre connexion puis réessayez.",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const detail = errorDetail(await res.text().catch(() => ''));
    if (res.status === 401 || res.status === 403) {
      throw new Error('Le service de correction IA a refusé la requête (configuration serveur).');
    }
    if (res.status === 429) {
      throw new Error(
        detail && /requêtes/i.test(detail)
          ? detail
          : 'Quota gratuit atteint ou trop de requêtes (429). Patientez un instant avant de réessayer.',
      );
    }
    if (res.status === 404) {
      throw new Error(
        "Service de correction IA introuvable (404). Vérifiez l'adresse de la passerelle dans les Paramètres.",
      );
    }
    if (res.status === 503) {
      throw new Error(
        detail || "Le service de correction IA n'est pas encore configuré côté serveur.",
      );
    }
    throw new Error(
      `Le service de correction IA a répondu ${res.status}${detail ? ` : ${String(detail).slice(0, 220)}` : ''}`,
    );
  }

  const data = await res.json().catch(() => null);
  const content = contentToString(data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text);
  return content;
}

/** Test rapide de la configuration (n'utilise pas le consentement de cours). */
export async function testAiConnection(cfg) {
  const content = await chatCompletion(cfg, {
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
  // Le prompt système (règles de correction) est imposé par la passerelle.
  return [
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
    temperature: 0.1,
    max_tokens: Math.min(3000, Math.max(1200, Math.ceil(totalChars * 0.8) + 200)),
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
    "La réponse de l'IA n'est pas exploitable (format inattendu). Réessayez dans un instant.",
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
      'Correction IA non activée. Activez le consentement dans les Paramètres.',
    );
  }
  const usable = (segments || []).filter((s) => s && typeof s.text === 'string' && s.text.trim());
  if (!usable.length) throw new Error('Aucun segment à corriger dans ce cours.');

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
