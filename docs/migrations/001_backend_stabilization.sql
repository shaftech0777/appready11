-- ============================================================================
-- AppReady AI — Incremental Backend Stabilization Migration (001)
-- ============================================================================
-- Safe, non-destructive migration intended to run AFTER docs/supabase-schema.sql.
-- Does NOT drop tables or delete existing user records.
--
-- ID FORMAT NOTE:
-- docs/supabase-schema.sql defines UUID primary keys on core tables.
-- In Supabase mode, ensure application/submission/assessment/job IDs generated
-- by the backend are UUIDs (e.g., crypto.randomUUID()), or alter column types
-- intentionally before first data load if using prefixed string identifiers.
--
-- ROLLBACK NOTES (manual only — review before running in production):
--   DROP FUNCTION IF EXISTS public.claim_next_assessment_job(text, integer);
--   DROP TABLE IF EXISTS public.assessment_reports;
--   DROP TABLE IF EXISTS public.assessment_explanations;
--   DROP TABLE IF EXISTS public.assessment_jobs;
--   -- Added nullable columns on existing tables can safely remain in place.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Core table additive columns ---------------------------------------------
alter table public.applications
  add column if not exists latest_risk_level text
    check (latest_risk_level in ('LOW','MODERATE','HIGH','CRITICAL','INSUFFICIENT_EVIDENCE')),
  add column if not exists latest_assessment_id uuid,
  add column if not exists questionnaire_completed_at timestamptz;

alter table public.questionnaire_answers
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade;

alter table public.repository_submissions
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade,
  add column if not exists original_file_name text,
  add column if not exists skipped_file_count integer not null default 0,
  add column if not exists detected_platforms jsonb not null default '[]'::jsonb,
  add column if not exists detection_summary text not null default '',
  add column if not exists user_override_platform text
    check (user_override_platform in ('android', 'ios', 'both')),
  add column if not exists inventory_json jsonb not null default '[]'::jsonb,
  add column if not exists warnings_json jsonb not null default '[]'::jsonb,
  add column if not exists extracted_files_json jsonb not null default '[]'::jsonb;

alter table public.assessments
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade,
  add column if not exists application_name text not null default '',
  add column if not exists target_platform text not null default 'both'
    check (target_platform in ('android', 'ios', 'both')),
  add column if not exists submission_id uuid references public.repository_submissions (id) on delete set null,
  add column if not exists submission_label text not null default '',
  add column if not exists detected_framework text not null default 'unknown',
  add column if not exists policy_snapshot_version text,
  add column if not exists job_status text not null default 'PENDING'
    check (job_status in ('PENDING','VALIDATING','QUEUED','ANALYZING','EVALUATING','GENERATING_EXPLANATIONS','GENERATING_REPORT','COMPLETED','FAILED')),
  add column if not exists job_steps_json jsonb not null default '[]'::jsonb,
  add column if not exists error_message text,
  add column if not exists is_demo_sample boolean not null default false,
  add column if not exists evidence_json jsonb not null default '[]'::jsonb,
  add column if not exists findings_json jsonb not null default '[]'::jsonb;

-- 2. Durable background job queue --------------------------------------------
create table if not exists public.assessment_jobs (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  application_id uuid not null references public.applications (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  idempotency_key text not null,
  include_ai_explanation boolean not null default false,
  status text not null default 'QUEUED'
    check (status in ('PENDING','VALIDATING','QUEUED','ANALYZING','EVALUATING','GENERATING_EXPLANATIONS','GENERATING_REPORT','COMPLETED','FAILED')),
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  locked_by text,
  locked_until timestamptz,
  next_run_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assessment_jobs_ready
  on public.assessment_jobs (status, next_run_at, locked_until);
create index if not exists idx_assessment_jobs_idempotency
  on public.assessment_jobs (idempotency_key)
  where status not in ('COMPLETED', 'FAILED');
create index if not exists idx_assessment_jobs_owner
  on public.assessment_jobs (owner_id, created_at desc);

-- 3. AI explanation audit history --------------------------------------------
create table if not exists public.assessment_explanations (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  source text not null check (source in ('groq', 'gemini', 'deterministic_fallback')),
  model_used text,
  prompt_version text,
  payload_json jsonb not null,
  generated_at timestamptz not null default now()
);
-- Ensure existing installations permit 'groq' alongside historic 'gemini' rows
alter table public.assessment_explanations
  drop constraint if exists assessment_explanations_source_check;
alter table public.assessment_explanations
  add constraint assessment_explanations_source_check
  check (source in ('groq', 'gemini', 'deterministic_fallback'));
create index if not exists idx_assessment_explanations_asm
  on public.assessment_explanations (assessment_id, generated_at desc);

-- 4. Generated report metadata -----------------------------------------------
create table if not exists public.assessment_reports (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  format text not null default 'pdf' check (format in ('pdf')),
  storage_path text,
  size_bytes integer not null default 0,
  generated_at timestamptz not null default now()
);
create index if not exists idx_assessment_reports_asm
  on public.assessment_reports (assessment_id, generated_at desc);

-- 5. Performance indexes on core tables --------------------------------------
create index if not exists idx_applications_owner_created
  on public.applications (owner_id, created_at desc);
create index if not exists idx_assessments_owner_created
  on public.assessments (owner_id, created_at desc);
create index if not exists idx_q_answers_app_submitted
  on public.questionnaire_answers (application_id, submitted_at desc);
create index if not exists idx_repo_sub_app_created
  on public.repository_submissions (application_id, created_at desc);

-- 6. Atomic job-claim RPC using FOR UPDATE SKIP LOCKED -----------------------
create or replace function public.claim_next_assessment_job(
  p_worker_id text,
  p_lease_seconds integer default 120
)
returns setof public.assessment_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_id uuid;
begin
  select id into v_job_id
  from public.assessment_jobs
  where status not in ('COMPLETED', 'FAILED')
    and next_run_at <= now()
    and (locked_until is null or locked_until <= now())
    and attempts < max_attempts
  order by next_run_at asc, created_at asc
  limit 1
  for update skip locked;

  if v_job_id is null then
    return;
  end if;

  return query
  update public.assessment_jobs
  set
    locked_by = p_worker_id,
    locked_until = now() + make_interval(secs => greatest(10, p_lease_seconds)),
    attempts = attempts + 1,
    updated_at = now()
  where id = v_job_id
  returning *;
end;
$$;

-- Restrict RPC execution strictly to service_role (backend worker only)
revoke all on function public.claim_next_assessment_job(text, integer) from public;
grant execute on function public.claim_next_assessment_job(text, integer) to service_role;

-- 7. Row Level Security on new tables ----------------------------------------
alter table public.assessment_jobs enable row level security;
alter table public.assessment_explanations enable row level security;
alter table public.assessment_reports enable row level security;

drop policy if exists "Users read own assessment jobs" on public.assessment_jobs;
create policy "Users read own assessment jobs"
  on public.assessment_jobs for select
  using (owner_id = auth.uid());

drop policy if exists "Users read own assessment explanations" on public.assessment_explanations;
create policy "Users read own assessment explanations"
  on public.assessment_explanations for select
  using (exists (
    select 1 from public.assessments a
    where a.id = assessment_explanations.assessment_id
      and (a.owner_id = auth.uid() or exists (
        select 1 from public.applications app
        where app.id = a.application_id and app.owner_id = auth.uid()
      ))
  ));

drop policy if exists "Users read own assessment reports" on public.assessment_reports;
create policy "Users read own assessment reports"
  on public.assessment_reports for select
  using (owner_id = auth.uid());

drop policy if exists "Users manage own questionnaire answers" on public.questionnaire_answers;
create policy "Users manage own questionnaire answers"
  on public.questionnaire_answers for all
  using (exists (
    select 1 from public.applications a
    where a.id = questionnaire_answers.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessment findings" on public.assessment_findings;
create policy "Users read own assessment findings"
  on public.assessment_findings for select
  using (exists (
    select 1 from public.assessments a
    join public.applications app on app.id = a.application_id
    where a.id = assessment_findings.assessment_id and app.owner_id = auth.uid()
  ));

-- Seed public.policies reference catalog idempotently
insert into public.policies (id, store, title, category, official_url, verification_status)
values
  ('gp-user-data-privacy', 'google_play', 'Google Play — User Data & Privacy Policy', 'Privacy & Data', 'https://support.google.com/googleplay/android-developer/', 'OFFICIAL_URL_MAPPED'),
  ('gp-account-deletion', 'google_play', 'Google Play — Account Deletion Requirements', 'Accounts & Access', 'https://support.google.com/googleplay/android-developer/', 'OFFICIAL_URL_MAPPED'),
  ('gp-permissions-sensitive', 'google_play', 'Google Play — Sensitive Permissions & APIs', 'Permissions', 'https://support.google.com/googleplay/android-developer/', 'OFFICIAL_URL_MAPPED'),
  ('gp-target-api-level', 'google_play', 'Google Play — Target API Level Readiness', 'Build & Compatibility', 'https://support.google.com/googleplay/android-developer/', 'UNVERIFIED_MAPPING'),
  ('gp-network-security', 'google_play', 'Google Play — App Security & Transport Protection', 'Security', 'https://support.google.com/googleplay/android-developer/', 'OFFICIAL_URL_MAPPED'),
  ('gp-monetization-ugc-families', 'google_play', 'Google Play — Monetization, UGC & Families', 'Content & Safety', 'https://support.google.com/googleplay/android-developer/', 'OFFICIAL_URL_MAPPED'),
  ('apple-app-privacy-manifest', 'apple_app_store', 'Apple App Store — Privacy Manifests & Data Disclosures', 'Privacy & Data', 'https://developer.apple.com/app-store/review/guidelines/', 'OFFICIAL_URL_MAPPED'),
  ('apple-usage-descriptions', 'apple_app_store', 'Apple App Store — Purpose Strings (NSUsageDescription)', 'Permissions', 'https://developer.apple.com/app-store/review/guidelines/', 'OFFICIAL_URL_MAPPED'),
  ('apple-account-deletion', 'apple_app_store', 'Apple App Store — Account Deletion Support', 'Accounts & Access', 'https://developer.apple.com/app-store/review/guidelines/', 'OFFICIAL_URL_MAPPED'),
  ('apple-ats-security', 'apple_app_store', 'Apple App Store — App Transport Security (ATS)', 'Security', 'https://developer.apple.com/app-store/review/guidelines/', 'OFFICIAL_URL_MAPPED'),
  ('apple-att-payments-ugc', 'apple_app_store', 'Apple App Store — Tracking, Payments & UGC Safety', 'Content & Safety', 'https://developer.apple.com/app-store/review/guidelines/', 'OFFICIAL_URL_MAPPED'),
  ('appready-internal-disclaimer', 'appready_internal', 'AppReady AI — Assessment Scope & Disclaimer', 'Internal Standard', 'https://support.google.com/googleplay/android-developer/', 'INTERNAL_STANDARD')
on conflict (id) do update set
  store = excluded.store,
  title = excluded.title,
  category = excluded.category,
  official_url = excluded.official_url,
  verification_status = excluded.verification_status;

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- 8. Schema version tracking & PostgREST cache reload --------------------------
create table if not exists public.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);

alter table public.schema_migrations enable row level security;

insert into public.schema_migrations (version)
values ('001_backend_stabilization')
on conflict (version) do nothing;

-- Notify PostgREST immediately so tables and RPC functions appear in the schema cache
notify pgrst, 'reload schema';
