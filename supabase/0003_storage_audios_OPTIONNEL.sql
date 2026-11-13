-- ============================================================================
-- CoursMemo — 0003_storage_audios_OPTIONNEL.sql
--
-- ⚠️  OPTIONNEL — N'EXÉCUTEZ PAS CE FICHIER POUR L'INSTANT ⚠️
--
-- Prépare un bucket privé « audios » si, un jour, vous décidez d'envoyer
-- vos enregistrements dans votre propre projet Supabase.
--
-- À ce jour, CoursMemo N'ENVOIE JAMAIS l'audio nulle part :
--   • les enregistrements restent dans l'IndexedDB de l'appareil ;
--   • la synchronisation prévue (v0.2) porte sur le TEXTE et les
--     métadonnées, pas sur l'audio ;
--   • si une version future propose l'envoi d'audio, ce sera une option
--     explicite, activée par vos soins, consentement à l'appui.
--
-- Isolation : chaque utilisateur ne voit que le dossier qui porte son
-- identifiant ({owner}/…). Aucun bucket public.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('audios', 'audios', false)
on conflict (id) do nothing;

drop policy if exists "audios_select_own" on storage.objects;
create policy "audios_select_own"
  on storage.objects for select
  using (
    bucket_id = 'audios'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "audios_insert_own" on storage.objects;
create policy "audios_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'audios'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "audios_update_own" on storage.objects;
create policy "audios_update_own"
  on storage.objects for update
  using (
    bucket_id = 'audios'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'audios'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "audios_delete_own" on storage.objects;
create policy "audios_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'audios'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
