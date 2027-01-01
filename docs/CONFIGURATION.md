# Configuration facultative

Trois intégrations *externes* sont possibles — chacune est **désactivée par défaut**.
Rien ne part sans votre accord explicite (consentement dans Paramètres + rappel à l'usage).

---

## 1. Transcription distante (OpenAI-compatible)

Utilisée uniquement pour les transcriptions « après coup » d'un cours déjà enregistré.

Paramètres → **Transcription distante** :

| Champ | Exemple |
|---|---|
| URL de base | `https://api.openai.com/v1` · `https://api.groq.com/openai/v1` · votre relais |
| Modèle | `whisper-1`, `gpt-4o-mini-transcribe` (OpenAI), `whisper-large-v3` (Groq) |
| Clé API | clé limitée à la fonction audio — jamais une clé admin |

Le client appelle `POST {url}/audio/transcriptions` avec `multipart/form-data`
(`file`, `model`, `language`, `response_format=verbose_json`).
L'UI affiche toujours **l'hôte destinataire** avant l'envoi (modale de consentement).

> Respect RGPD : préférer un serveur auto-hébergé (faster-whisper, Speaches, …)
> pour des cours contenant des données de personnes.

## 2. Correction IA de la transcription (API texte compatible OpenAI)

Paramètres → **Correction IA**. Un modèle de **texte** (LLM) relit la transcription pour :

- corriger orthographe, grammaire, ponctuation, accents et homophones ;
- corriger les termes techniques manifestement mal transcrits, grâce au contexte voisin
  et à la matière du cours ;
- retirer les hésitations/bruits parasites (« euh », répétitions) et les passages
  clairement hors sujet, sans changer le sens ni résumer le cours.

**Seul le texte est envoyé** (jamais l'audio), par lots de 12 segments / 4 500 caractères
maximum, avec les identifiants ; chaque lot corrigé est enregistré immédiatement. Un
garde-fou ignore toute réponse anormalement longue ou qui viderait tout un lot.

Fournisseurs préremplis (offres gratuites, quotas variables — à vérifier chez chacun) :

| Fournisseur | URL de base | Modèle par défaut | Clé |
|---|---|---|---|
| **Groq** (recommandé) | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | console.groq.com/keys |
| OpenRouter | `https://openrouter.ai/api/v1` | `meta-llama/llama-3.3-70b-instruct:free` | openrouter.ai/keys |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/` | `gemini-2.5-flash` | aistudio.google.com/apikey |
| Cerebras | `https://api.cerebras.ai/v1` | `llama-3.3-70b` | cloud.cerebras.ai |
| Personnalisé | votre serveur / Ollama… | — | — |

Appel : `POST {url}/chat/completions` (`messages`, `temperature`, `max_tokens`).
Le bouton **Tester la connexion** envoie une requête minimale sans consentement de cours.
Sur la fiche d'un cours : **Corriger avec l’IA** (confirmation de l'hôte destinataire,
progression par lots, corrections conservées même en cas d'échec ultérieur).

> Si un fournisseur refuse les appels navigateur (CORS), passez par un petit relais
> (ex. Cloudflare Worker). Sur le free tier de Gemini, les contenus peuvent être
> utilisés par Google : à éviter pour des cours confidentiels.

## 3. Traduction (LibreTranslate-compatible)

Paramètres → **Traduction** : URL d'une instance (ex. `https://libretranslate.com`)
et clé le cas échéant. API : `POST {url}/translate` avec
`{ q, source:'auto', target, format:'text', api_key }`.
Textes coupés par lots de 4 500 caractères, barre de progression.

Auto-hébergement possible (Docker `libretranslate`) — aucune dépendance à un SaaS.

---

## En-têtes HTTP requis chez l'hébergeur

Le WebAssembly multithread exige l'isolation cross-origin :

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

Exemple Netlify (`_headers` à la racine du build) :

```
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: credentialless
```

Sans ces en-têtes l'app fonctionne (mono-thread) mais la transcription est plus lente.
