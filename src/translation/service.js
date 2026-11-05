/**
 * Traduction — adaptateur LibreTranslate-compatible.
 *
 * La traduction n'est PAS active par défaut : tant qu'aucun service n'est
 * configuré (Paramètres), la page l'affiche clairement. Le service local
 * (Argos Translate en WASM) est prévu en phase 2, voir docs/ROADMAP.md.
 *
 * Format d'API attendu (POST /translate) :
 *   { q, source, target, format: "text", api_key }
 *   → { translatedText }
 */
import { DEFAULT_SETTINGS } from '../utils/constants.js';

export function isTranslationConfigured(cfg) {
  return Boolean(cfg && cfg.url);
}

export function translationHostLabel(cfg) {
  try {
    return cfg?.url ? new URL(cfg.url).host : null;
  } catch {
    return null;
  }
}

export const TRANSLATION_TARGETS = [
  'fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'ru', 'ar', 'zh', 'tr',
];

export const TARGET_LABELS = {
  fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien',
  pt: 'Portugais', nl: 'Néerlandais', ru: 'Russe', ar: 'Arabe', zh: 'Chinois', tr: 'Turc',
};

/**
 * Traduit un texte. La coupure en tronçons évite les corps de requêtes
 * trop longs (limites serveur variables).
 */
export async function translateText(text, target, cfg, onProgress) {
  if (!isTranslationConfigured(cfg)) {
    throw new Error('Service de traduction non configuré — ouvrez Paramètres.');
  }
  const url = (cfg.url || '').trim().replace(/\/+$/, '');
  const endpoint = /\/translate$/.test(url) ? url : `${url}/translate`;
  const chunks = splitForChunks(text, 4500);
  let done = 0;
  const parts = [];
  for (const chunk of chunks) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: chunk,
        source: 'auto',
        target,
        format: 'text',
        ...(cfg.key ? { api_key: cfg.key } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Le serveur de traduction a répondu ${res.status}. ${detail.slice(0, 160)}`);
    }
    const data = await res.json();
    parts.push(data?.translatedText ?? '');
    done += 1;
    onProgress?.(Math.round((done / chunks.length) * 100));
  }
  return parts.join('\n\n');
}

function splitForChunks(text, size) {
  const clean = (text || '').trim();
  if (clean.length <= size) return clean ? [clean] : [];
  const words = clean.split(/(\s+)/);
  const out = [];
  let current = '';
  for (const w of words) {
    if ((current + w).length > size && current.trim().length > 0) {
      out.push(current.trim());
      current = '';
    }
    current += w;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

export function translationDefaults() {
  return { ...DEFAULT_SETTINGS.translation };
}
