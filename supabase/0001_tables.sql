-- ============================================================================
-- CoursMemo — 0001_tables.sql
-- Tables de données : préparation de la synchronisation (v0.2, opt-in).
--
-- Où l'exécuter : Supabase Dashboard → SQL Editor → New query → coller → Run.
-- Ré-exécutable sans risque (idempotent).
--
-- Important / honnête :
--   • La version actuelle de CoursMemo (v0.1.0) n'utilise Supabase QUE pour
--     l'authentification (auth.users, gérée par Supabase : aucun SQL requis
--     pour créer un compte).
--   • Ces tables ne sont pas encore lues/écrites par l'app ; elles préparent
--     la synchronisation opt-in de la v0.2.
--   • L'audio n'est JAMAIS synchronisé : seuls le texte et les métadonnées
--     le sont (transcription des segments, durée, matière…).
-- ============================================================================

create table if not exists public.courses (
  id          uuid primary key,
  owner       uuid not null references auth.users (id) on delete cascade,
  title       text not null,
  subject     text not null default 'Général',
  language    text not null default 'auto',
  engine_mode text not null default 'local',
  status      text not null default 'transcribed',
  duration_ms bigint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Transcription horodatée, même forme que la base locale :
  -- {"engine":"whisper-wasm","segments":[{"at":0,"text":"…"},…]}
  transcript  jsonb not null default '{"segments":[]}'::jsonb
);

comment on table public.courses is
  'Cours CoursMemo — texte et métadonnées uniquement (jamais l''audio).';

create index if not exists courses_owner_idx
  on public.courses (owner);
create index if not exists courses_owner_updated_idx
  on public.courses (owner, updated_at desc);

-- updated_at maintenu automatiquement à chaque mise à jour.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists courses_set_updated_at on public.courses;
create trigger courses_set_updated_at
  before update on public.courses
  for each row execute function public.set_updated_at();
