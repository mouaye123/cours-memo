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

## 2. Traduction (LibreTranslate-compatible)

Paramètres → **Traduction** : URL d'une instance (ex. `https://libretranslate.com`)
et clé le cas échéant. API : `POST {url}/translate` avec
`{ q, source:'auto', target, format:'text', api_key }`.
Textes coupés par lots de 4 500 caractères, barre de progression.

Auto-hébergement possible (Docker `libretranslate`) — aucune dépendance à un SaaS.

## 3. Comptes Supabase

Le frontal utilise `@supabase/supabase-js` avec **URL + clé anon** (publique par
conception). La clé `service_role` ne doit **jamais** être collée dans le frontal.

### Étapes projet

1. Créez un projet → Authentication → Providers → **Email** activé.
2. Collez `URL` + `anon key` dans Paramètres → Compte & synchronisation.
3. Exécutez les fichiers SQL prêts à l'emploi du dossier **`supabase/`** dans le
   SQL Editor du projet (ordre et vérifications dans `supabase/README.md`) :
   `0001_tables.sql` (table courses, index, `updated_at` auto) puis
   `0002_rls.sql` (RLS + 4 politiques). Idempotents : les ré-exécuter ne casse
   rien. Aucun SQL n'est requis pour les comptes de la version actuelle — ces
   fichiers préparent la synchronisation v0.2.
4. Bucket Storage `audios` : **non nécessaire aujourd'hui** — l'app n'envoie
   jamais l'audio. Le fichier `0003_storage_audios_OPTIONNEL.sql` n'est à
   exécuter que si vous décidez vous-même d'héberger vos enregistrements.

> La synchronisation sera **opt-in** : aucun cours n'est envoyé même avec un compte
> configuré, tant que l'utilisateur n'a pas activé « Synchroniser mes cours ».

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
