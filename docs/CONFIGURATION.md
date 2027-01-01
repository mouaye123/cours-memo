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

## 2. Correction IA de la transcription (passerelle Vercel — aucune clé utilisateur)

Paramètres → **Correction IA** : l'utilisateur active simplement le consentement
(« J'accepte que le texte des cours soit envoyé au service de correction IA »).
**Aucune clé API n'est demandée ni stockée dans le navigateur.**

Fonctionnement :
- l'application appelle `POST {passerelle}/api/chat` avec le texte des segments (jamais
  l'audio), par lots de 12 segments / 4 500 caractères maximum, avec leurs identifiants ;
- la passerelle (`api/chat.js`, fonction serverless Vercel) ajoute la clé du fournisseur
  (variable d'environnement `GROQ_API_KEY`, jamais exposée au navigateur), impose le
  prompt système de correction et le modèle, limite la taille et le débit (30 req/min/IP) ;
- le modèle corrige orthographe, accents, homophones et termes techniques, retire les
  hésitations/bruits et les bavardages clairement hors sujet, sans changer le sens ni
  résumer le cours ;
- chaque lot corrigé est enregistré immédiatement ; garde-fous : réponse anormalement
  longue ignorée, lot entièrement vidé refusé, lots déjà corrigés conservés en cas
  d'échec ultérieur.

Le bouton **Tester le service** envoie une requête minimale sans consentement de cours.
Sur la fiche d'un cours : **Corriger avec l’IA** (confirmation de l'hôte destinataire,
progression par lots).

### Déployer la passerelle

Guide détaillé : **`docs/VERCEL.md`**. En résumé :
1. importer le dépôt sur Vercel ;
2. définir `GROQ_API_KEY` (clé gratuite sur console.groq.com) dans les variables
   d'environnement du projet Vercel ;
3. déployer — l'application servie par Vercel utilise automatiquement `/api/chat` ;
4. pour l'application servie par GitHub Pages : créer la variable de dépôt GitHub Actions
   `AI_GATEWAY_URL = https://<projet>.vercel.app/api/chat` puis relancer le déploiement
   (ou renseigner cette adresse une fois dans Réglages → Correction IA →
   « Configuration avancée »).

Variables d'environnement Vercel : `GROQ_API_KEY` (ou `AI_API_KEY`), `AI_MODEL` (défaut
`llama-3.3-70b-versatile`), `AI_UPSTREAM_URL` (autre fournisseur compatible OpenAI),
`ALLOWED_ORIGINS` (origines autorisées, `*` par défaut).

> Les quotas gratuits du fournisseur sont mutualisés entre tous les utilisateurs de la
> passerelle. En cas de `429`, l'application affiche un message clair et invite à réessayer
> plus tard. Pour un usage à grande échelle, prévoir une offre payante ou un modèle
> économique (la passerelle est le point d'entrée tout désigné pour cela).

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
