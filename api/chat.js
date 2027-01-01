/**
 * Passerelle de correction IA CoursMemo — fonction serverless Vercel.
 *
 * Les utilisateurs de l'application n'ont AUCUNE clé API à saisir : la clé du
 * fournisseur reste côté serveur (variables d'environnement Vercel).
 *
 * Variables d'environnement attendues :
 *   GROQ_API_KEY      clé API Groq (ou AI_API_KEY pour un autre fournisseur)
 *   AI_MODEL          modèle texte (défaut : openai/gpt-oss-120b)
 *   AI_UPSTREAM_URL   endpoint chat/completions (défaut : Groq)
 *   ALLOWED_ORIGINS   origines autorisées, séparées par des virgules (défaut : *)
 *
 * Le prompt système est imposé ici : la passerelle ne peut pas servir de proxy
 * de chat généraliste, et le modèle est toujours choisi côté serveur.
 */

const DEFAULT_UPSTREAM = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-120b';
const MAX_USER_CHARS = 24000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;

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

/** Limiteur de débit simple en mémoire (par instance serverless, par IP). */
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (!times.length || now - times[times.length - 1] > RATE_WINDOW_MS) hits.delete(key);
    }
  }
  return false;
}

function corsHeaders(req) {
  const raw = (process.env.ALLOWED_ORIGINS || '*').trim();
  const allowed = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers?.origin || '';
  let allowOrigin = '*';
  if (!allowed.includes('*')) {
    allowOrigin = allowed.includes(origin) ? origin : allowed[0] || 'null';
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return {};
}

export default async function handler(req, res) {
  const cors = corsHeaders(req);
  for (const [key, value] of Object.entries(cors)) res.setHeader(key, value);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: { message: 'Méthode non autorisée.' } });
    return;
  }

  const apiKey = process.env.AI_API_KEY || process.env.GROQ_API_KEY || '';
  if (!apiKey) {
    res.status(503).json({
      error: {
        message:
          "Passerelle non configurée : ajoutez la variable d'environnement GROQ_API_KEY dans Vercel.",
      },
    });
    return;
  }

  const ip =
    String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  if (rateLimited(ip)) {
    res.setHeader('Retry-After', '30');
    res.status(429).json({
      error: { message: 'Trop de requêtes. Patientez une minute avant de réessayer.' },
    });
    return;
  }

  const body = readBody(req);
  if (!body || !Array.isArray(body.messages)) {
    res.status(400).json({ error: { message: 'Requête invalide : messages manquants.' } });
    return;
  }
  // Seuls les messages utilisateur sont acceptés ; le prompt système est imposé.
  const userMessages = body.messages
    .filter((m) => m && m.role === 'user' && typeof m.content === 'string')
    .map((m) => m.content.trim())
    .filter(Boolean);
  const userChars = userMessages.reduce((n, text) => n + text.length, 0);
  if (!userMessages.length || userChars > MAX_USER_CHARS) {
    res.status(400).json({
      error: { message: 'Requête invalide ou trop longue (24 000 caractères maximum).' },
    });
    return;
  }

  const upstream = (process.env.AI_UPSTREAM_URL || DEFAULT_UPSTREAM).trim();
  const model = (process.env.AI_MODEL || DEFAULT_MODEL).trim();
  const payload = {
    model,
    temperature: clamp(body.temperature, 0, 0.5, 0.1),
    max_tokens: Math.round(clamp(body.max_tokens, 16, 3000, 1200)),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      ...userMessages.map((content) => ({ role: 'user', content })),
    ],
  };
  // Les modèles gpt-oss de Groq « réfléchissent » avant de répondre : on limite
  // ce budget pour garder des réponses rapides et préserver le quota gratuit.
  if (/gpt-oss/i.test(model)) payload.reasoning_effort = 'low';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let upRes;
  try {
    upRes = await fetch(upstream, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const aborted = e?.name === 'AbortError';
    res.status(aborted ? 504 : 502).json({
      error: {
        message: aborted
          ? "Le fournisseur d'IA n'a pas répondu à temps."
          : "Impossible de joindre le fournisseur d'IA.",
      },
    });
    return;
  }
  clearTimeout(timer);

  const raw = await upRes.text().catch(() => '');
  if (!upRes.ok) {
    let detail = '';
    try {
      const parsed = JSON.parse(raw);
      detail = parsed?.error?.message || parsed?.message || '';
    } catch {
      detail = raw.slice(0, 300);
    }
    // Modèle retiré / non autorisé pour ce compte : message actionnable en français.
    const modelIssue =
      /model/i.test(detail) &&
      /(does not exist|not found|not have access|no access|invalid model|unknown model|decommission|deprecated|not supported|unavailable|not available)/i.test(
        detail,
      );
    if (modelIssue) {
      res.status(503).json({
        error: {
          message: `Modèle « ${model} » indisponible chez le fournisseur. Définissez AI_MODEL dans Vercel (ex. openai/gpt-oss-120b).`,
        },
      });
      return;
    }
    res.status(upRes.status).json({
      error: { message: detail || `Erreur du fournisseur d'IA (${upRes.status}).` },
    });
    return;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    res.status(502).json({ error: { message: "Réponse illisible du fournisseur d'IA." } });
    return;
  }
  res.status(200).json(data);
}
