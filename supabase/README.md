# Supabase — fichiers SQL de CoursMemo

Exécution dans le **SQL Editor** de votre propre projet Supabase
(Dashboard → SQL Editor → New query → coller le fichier → **Run**).
Les fichiers sont idempotents : les ré-exécuter ne casse rien.

## Ordre d'exécution

| Fichier | Quand | Rôle |
|---|---|---|
| `0001_tables.sql` | maintenant (optionnel mais recommandé) | Table `courses` (texte + métadonnées), index, `updated_at` automatique. |
| `0002_rls.sql` | juste après 0001 | RLS + 4 politiques « chaque compte ne voit que ses cours » + requêtes de vérification. |
| `0003_storage_audios_OPTIONNEL.sql` | **ne pas exécuter pour l'instant** | Bucket privé `audios` — uniquement si vous décidez un jour d'envoyer l'audio. CoursMemo n'envoie jamais l'audio automatiquement. |

## Important — à lire avant de commencer

- **Aucun SQL n'est nécessaire pour les comptes de la version actuelle.**
  L'inscription/connexion utilise `auth.users`, gérée par Supabase. Les deux
  premiers fichiers préparent la synchronisation des cours (v0.2, opt-in).
- Activez l'authentification e-mail : **Authentication → Providers → Email**
  (confirmations par e-mail à votre convenance).
- Copiez ensuite dans CoursMemo (**Réglages → Compte & synchronisation**) :
  - l'**URL** du projet (`https://xxxx.supabase.co`) ;
  - la clé **anon** (Settings → API — clé publique conçue pour le frontal).
- Ne collez **jamais** la clé `service_role` dans CoursMemo ou tout autre
  frontal : elle contourne RLS.
- Vérification immédiate après exécution : les requêtes en fin de
  `0002_rls.sql` doivent montrer `rowsecurity = true`, 4 politiques, et
  `rows_for_anonymous = 0`.

## Ce que la synchronisation (v0.2) synchronisera

Titre, matière, langue, durée, dates, transcription horodatée — **jamais
l'audio**, jamais sans l'activation explicite de « Synchroniser mes cours »
dans l'application.
