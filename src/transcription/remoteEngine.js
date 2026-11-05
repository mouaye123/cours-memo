/**
 * Moteur de transcription DISTANT (OpenAI-compatible : OpenAI, Groq, serveur perso).
 * Aucun appel n'est fait sans configuration explicite + consentement de l'utilisateur,
 * et l'UI annonce toujours quel serveur reçoit l'audio.
 */

export function resolveEndpoint(url) {
  const u = (url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (/audio\/transcriptions$/.test(u)) return u;
  if (/\/v\d+(beta)?$/.test(u)) return `${u}/audio/transcriptions`;
  // Un nom de domaine seul est interprété comme une base OpenAI-compatible.
  if (/^https?:\/\/[^/]+$/.test(u)) return `${u}/v1/audio/transcriptions`;
  return `${u}/audio/transcriptions`;
}

export function isRemoteConfigured(remote) {
  return Boolean(remote && remote.url && remote.key && remote.model && remote.consent);
}

export function remoteHostLabel(remote) {
  try {
    return isRemoteConfigured(remote) ? new URL(remote.url).host : null;
  } catch {
    return null;
  }
}

/**
 * Transcrit un fichier audio via l'API distante.
 * @param {Blob} blob audio (webm/mp4 tel qu'enregistré)
 * @param {object} remote configuration des réglages { url, key, model, consent }
 * @param {string} language code UI ('fr', …) ; 'auto' omis
 */
export async function transcribeAudioRemotely(blob, remote, language = 'auto') {
  const endpoint = resolveEndpoint(remote.url);
  if (!isRemoteConfigured(remote)) {
    throw new Error('Service distant non configuré. Renseignez-le dans les Paramètres.');
  }
  const form = new FormData();
  const ext = /mp4/.test(remote.mimeEstimate || '') ? 'm4a' : 'webm';
  form.append('file', blob, `audio.${ext}`);
  form.append('model', remote.model);
  form.append('response_format', 'verbose_json');
  if (language && language !== 'auto') {
    const names = { fr: 'fr', en: 'en', es: 'es', de: 'de', it: 'it', pt: 'pt', nl: 'nl', ru: 'ru', ar: 'ar', zh: 'zh', tr: 'tr' };
    form.append('language', names[language] || 'auto');
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${remote.key}` },
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Le serveur a répondu ${res.status}. ${detail.slice(0, 180)}`);
  }
  const data = await res.json();
  const segments = Array.isArray(data?.segments)
    ? data.segments
        .filter((s) => s.text && s.text.trim())
        .map((s) => ({
          startMs: Math.round((s.start || 0) * 1000),
          endMs: Math.round((s.end || 0) * 1000),
          text: s.text.trim(),
        }))
    : null;
  return {
    text: (data?.text || '').trim(),
    segments: segments || null,
  };
}
