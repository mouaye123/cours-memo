-- ============================================================================
-- CoursMemo — 0002_rls.sql
-- Sécurité Row Level Security : chaque compte ne voit / modifie QUE ses cours.
--
-- Où l'exécuter : Supabase Dashboard → SQL Editor → New query → coller → Run
-- (après 0001_tables.sql). Ré-exécutable sans risque.
--
-- Rappel : la clé « anon » du frontal est publique par conception ; ce sont
-- ces politiques qui garantissent l'isolation des données par utilisateur.
-- ============================================================================

alter table public.courses enable row level security;

-- Lecture : uniquement ses propres lignes.
drop policy if exists "courses_select_own" on public.courses;
create policy "courses_select_own"
  on public.courses for select
  using (owner = auth.uid());

-- Insertion : uniquement dans son propre dossier.
drop policy if exists "courses_insert_own" on public.courses;
create policy "courses_insert_own"
  on public.courses for insert
  with check (owner = auth.uid());

-- Modification : uniquement ses propres lignes.
drop policy if exists "courses_update_own" on public.courses;
create policy "courses_update_own"
  on public.courses for update
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Suppression : uniquement ses propres lignes.
drop policy if exists "courses_delete_own" on public.courses;
create policy "courses_delete_own"
  on public.courses for delete
  using (owner = auth.uid());

-- ---------------------------------------------------------------------------
-- Vérification (à exécuter tout de suite après, résultats attendus ci-dessous)
-- ---------------------------------------------------------------------------
-- rls_enabled : rowsecurity doit valoir « true »
select tablename, rowsecurity as rls_enabled
  from pg_tables
 where schemaname = 'public' and tablename = 'courses';

-- policies : 4 lignes — select / insert / update / delete, toutes « owner = auth.uid() »
select policyname, cmd
  from pg_policies
 where schemaname = 'public' and tablename = 'courses'
 order by cmd;

-- Sans connexion, la table doit renvoyer 0 ligne (et non une erreur) :
select count(*) as rows_for_anonymous from public.courses;
