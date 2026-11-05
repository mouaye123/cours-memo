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
3. (Version v0.2 — synchronisation) Créez les tables **maintenant** pour être prêt :

```sql
-- Politiques RLS : chaque compte ne voit que ses cours.
create table if not exists courses (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject text not null default 'Général',
  language text not null default 'auto',
  duration_ms bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  transcript jsonb not null default '{"segments":[]}',
  storage_path text -- audio dans Supabase Storage (optionnel)
);
alter table courses enable row level security;

create policy "courses_select_own" on courses for select
  using (owner = auth.uid());
create policy "courses_insert_own" on courses for insert
  with check (owner = auth.uid());
create policy "courses_update_own" on courses for update
  using (owner = auth.uid());
create policy "courses_delete_own" on courses for delete
  using (owner = auth.uid());
```

4. (v0.2) Storage bucket `audios`, privé, politiques RLS par dossier `owner`.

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
