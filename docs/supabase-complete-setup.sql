-- ============================================================================
-- AppReady AI — Complete Non-Destructive Supabase Setup & Hardening Script
-- ============================================================================
-- Combines docs/supabase-schema.sql + docs/migrations/001_backend_stabilization.sql
-- with least-privilege RLS, column grants, and role-escalation protections.
--
-- Safety guarantees:
--   * Does NOT drop tables, truncate, or delete existing user records.
--   * Safe to execute more than once (idempotent).
--   * Keeps Row Level Security (RLS) ENABLED on every table.
--   * Prevents authenticated users from modifying profiles.role or non-editable fields.
--   * Restricts write operations on system/backend-managed tables to service_role.
--   * Restricts claim_next_assessment_job() RPC strictly to service_role.
--   * Seeds public.policies with ON CONFLICT DO NOTHING (preserves existing rows).
--   * Backfills public.profiles for any existing auth.users rows.
--   * Reloads the PostgREST schema cache at the end.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Core tables -------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null,
  role text not null default 'developer' check (role in ('developer', 'reviewer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  bundle_id text,
  description text not null,
  category text not null,
  target_platform text not null check (target_platform in ('android', 'ios', 'both')),
  is_demo_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.application_platforms (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  package_name text,
  min_sdk text,
  target_sdk text,
  unique (application_id, platform)
);

create table if not exists public.questionnaire_questions (
  id text primary key,
  version text not null,
  step_group text not null,
  prompt text not null,
  help_text text,
  question_type text not null check (question_type in ('single_choice', 'multiple_choice', 'yes_no', 'text')),
  required boolean not null default true,
  platforms text[] not null default '{android,ios,both}',
  condition_json jsonb,
  display_order integer not null default 0
);

create table if not exists public.questionnaire_options (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references public.questionnaire_questions (id) on delete cascade,
  value text not null,
  label text not null,
  display_order integer not null default 0
);

create table if not exists public.questionnaire_answers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  questionnaire_version text not null,
  answers_json jsonb not null,
  submitted_at timestamptz not null default now()
);

create table if not exists public.repository_submissions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  source_type text not null check (source_type in ('zip_upload', 'github_public', 'sample_project')),
  label text not null,
  storage_path text,
  github_url text,
  default_branch text,
  commit_sha text,
  archive_size_bytes bigint,
  file_count integer not null default 0,
  inspected_file_count integer not null default 0,
  detected_framework text not null default 'unknown',
  detection_confidence text not null default 'LOW',
  detection_signals jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.policies (
  id text primary key,
  store text not null check (store in ('google_play', 'apple_app_store', 'appready_internal')),
  title text not null,
  category text not null,
  official_url text not null,
  verification_status text not null check (verification_status in ('OFFICIAL_URL_MAPPED', 'UNVERIFIED_MAPPING', 'INTERNAL_STANDARD')),
  created_at timestamptz not null default now()
);

create table if not exists public.policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id text not null references public.policies (id) on delete cascade,
  version_note text not null,
  requirement_summary text not null,
  applicable_conditions text not null,
  last_verified_date date,
  recorded_at timestamptz not null default now()
);

create table if not exists public.policy_sources (
  id uuid primary key default gen_random_uuid(),
  policy_id text not null references public.policies (id) on delete cascade,
  source_url text not null,
  source_label text not null
);

create table if not exists public.scan_jobs (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  submission_id uuid references public.repository_submissions (id) on delete set null,
  status text not null check (status in ('PENDING','VALIDATING','QUEUED','ANALYZING','EVALUATING','GENERATING_REPORT','COMPLETED','FAILED')),
  steps_json jsonb not null default '[]'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.scan_findings (
  id uuid primary key default gen_random_uuid(),
  scan_job_id uuid not null references public.scan_jobs (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'cross_platform')),
  category text not null,
  file_path text,
  line_number integer,
  evidence_key text not null,
  evidence_value text not null,
  source_type text not null check (source_type in ('direct_config','detected_dependency','inferred_indicator','user_declared','missing_information')),
  confidence text not null check (confidence in ('HIGH', 'MEDIUM', 'LOW')),
  collected_at timestamptz not null default now()
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  scan_job_id uuid references public.scan_jobs (id) on delete set null,
  questionnaire_answer_id uuid references public.questionnaire_answers (id) on delete set null,
  rule_engine_version text not null,
  risk_level text check (risk_level in ('LOW','MODERATE','HIGH','CRITICAL','INSUFFICIENT_EVIDENCE')),
  risk_summary_json jsonb,
  ai_explanation_json jsonb,
  missing_information jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.assessment_findings (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  rule_id text not null,
  rule_version text not null,
  policy_id text references public.policies (id),
  platform text not null,
  category text not null,
  title text not null,
  status text not null check (status in ('PASS','FAIL','NEEDS_REVIEW','NOT_APPLICABLE')),
  severity text not null check (severity in ('CRITICAL','HIGH','MEDIUM','LOW','INFORMATIONAL')),
  confidence text not null check (confidence in ('HIGH','MEDIUM','LOW')),
  reason text not null,
  remediation_guidance text not null,
  evidence_locations jsonb not null default '[]'::jsonb,
  evaluated_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  pdf_storage_path text,
  format text not null default 'pdf',
  generated_at timestamptz not null default now()
);

-- 2. Additive columns required by backend repositories (001 stabilization) --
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

-- Ensure assessments.job_status permits GENERATING_EXPLANATIONS on older schemas
alter table public.assessments
  drop constraint if exists assessments_job_status_check;
alter table public.assessments
  add constraint assessments_job_status_check
  check (job_status in ('PENDING','VALIDATING','QUEUED','ANALYZING','EVALUATING','GENERATING_EXPLANATIONS','GENERATING_REPORT','COMPLETED','FAILED'));

-- 3. Durable job queue, AI explanations audit & report metadata --------------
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

alter table public.assessment_jobs
  drop constraint if exists assessment_jobs_status_check;
alter table public.assessment_jobs
  add constraint assessment_jobs_status_check
  check (status in ('PENDING','VALIDATING','QUEUED','ANALYZING','EVALUATING','GENERATING_EXPLANATIONS','GENERATING_REPORT','COMPLETED','FAILED'));

create table if not exists public.assessment_explanations (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  source text not null check (source in ('groq', 'gemini', 'deterministic_fallback')),
  model_used text,
  prompt_version text,
  payload_json jsonb not null,
  generated_at timestamptz not null default now()
);

alter table public.assessment_explanations
  drop constraint if exists assessment_explanations_source_check;
alter table public.assessment_explanations
  add constraint assessment_explanations_source_check
  check (source in ('groq', 'gemini', 'deterministic_fallback'));

create table if not exists public.assessment_reports (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  format text not null default 'pdf' check (format in ('pdf')),
  storage_path text,
  size_bytes integer not null default 0,
  generated_at timestamptz not null default now()
);

-- 4. Indexes -----------------------------------------------------------------
create index if not exists idx_applications_owner on public.applications (owner_id);
create index if not exists idx_applications_owner_created on public.applications (owner_id, created_at desc);
create index if not exists idx_q_answers_app on public.questionnaire_answers (application_id);
create index if not exists idx_q_answers_app_submitted on public.questionnaire_answers (application_id, submitted_at desc);
create index if not exists idx_repo_sub_app on public.repository_submissions (application_id);
create index if not exists idx_repo_sub_app_created on public.repository_submissions (application_id, created_at desc);
create index if not exists idx_assessments_app on public.assessments (application_id);
create index if not exists idx_assessments_owner_created on public.assessments (owner_id, created_at desc);
create index if not exists idx_assessment_jobs_ready on public.assessment_jobs (status, next_run_at, locked_until);
create index if not exists idx_assessment_jobs_idempotency
  on public.assessment_jobs (idempotency_key)
  where status not in ('COMPLETED', 'FAILED');
create index if not exists idx_assessment_jobs_owner on public.assessment_jobs (owner_id, created_at desc);
create index if not exists idx_assessment_explanations_asm on public.assessment_explanations (assessment_id, generated_at desc);
create index if not exists idx_assessment_reports_asm on public.assessment_reports (assessment_id, generated_at desc);

-- 5. Profile sync trigger, role protection & safe auth.users backfill --------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      new.raw_user_meta_data->>'display_name',
      new.raw_user_meta_data->>'full_name',
      split_part(coalesce(new.email, 'developer'), '@', 1)
    ),
    'developer'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Defense-in-depth: block any direct anon/authenticated attempt to escalate profiles.role
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.role := 'developer';
    elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
      raise exception 'Modifying profiles.role is restricted to trusted server-side operations.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before insert or update on public.profiles
  for each row execute function public.protect_profile_role();

insert into public.profiles (id, email, display_name, role)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(
    u.raw_user_meta_data->>'display_name',
    u.raw_user_meta_data->>'full_name',
    split_part(coalesce(u.email, 'developer'), '@', 1)
  ),
  'developer'
from auth.users u
on conflict (id) do nothing;

-- 6. Atomic worker job-claim RPC (FOR UPDATE SKIP LOCKED) --------------------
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

-- 7. Seed public.policies reference catalog (non-overwriting / idempotent) ---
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
on conflict (id) do nothing;

-- 8. Row Level Security (strictly enabled on every table) --------------------
alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.application_platforms enable row level security;
alter table public.questionnaire_questions enable row level security;
alter table public.questionnaire_options enable row level security;
alter table public.questionnaire_answers enable row level security;
alter table public.repository_submissions enable row level security;
alter table public.policies enable row level security;
alter table public.policy_versions enable row level security;
alter table public.policy_sources enable row level security;
alter table public.scan_jobs enable row level security;
alter table public.scan_findings enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_findings enable row level security;
alter table public.reports enable row level security;
alter table public.assessment_jobs enable row level security;
alter table public.assessment_explanations enable row level security;
alter table public.assessment_reports enable row level security;

-- Reference catalogs (read-only for anon/authenticated; writes via service_role only)
drop policy if exists "Public read policies" on public.policies;
create policy "Public read policies"
  on public.policies for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read policy versions" on public.policy_versions;
create policy "Public read policy versions"
  on public.policy_versions for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read policy sources" on public.policy_sources;
create policy "Public read policy sources"
  on public.policy_sources for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read questionnaire questions" on public.questionnaire_questions;
create policy "Public read questionnaire questions"
  on public.questionnaire_questions for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read questionnaire options" on public.questionnaire_options;
create policy "Public read questionnaire options"
  on public.questionnaire_options for select
  to anon, authenticated
  using (true);

-- Drop overly broad legacy FOR ALL policies if present from earlier setups
drop policy if exists "Users manage own profile" on public.profiles;
drop policy if exists "Users manage own applications" on public.applications;
drop policy if exists "Users manage own application platforms" on public.application_platforms;
drop policy if exists "Users manage own questionnaire answers" on public.questionnaire_answers;

-- Profiles: authenticated users may read and update only their own non-privileged fields
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- User-owned workspace tables: backend performs all mutations via service_role;
-- authenticated policies enforce strict ownership isolation on reads.
drop policy if exists "Users read own applications" on public.applications;
create policy "Users read own applications"
  on public.applications for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Users read own application platforms" on public.application_platforms;
create policy "Users read own application platforms"
  on public.application_platforms for select
  to authenticated
  using (exists (
    select 1 from public.applications a
    where a.id = application_platforms.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own questionnaire answers" on public.questionnaire_answers;
create policy "Users read own questionnaire answers"
  on public.questionnaire_answers for select
  to authenticated
  using (
    (owner_id is null or owner_id = auth.uid())
    and exists (
      select 1 from public.applications a
      where a.id = questionnaire_answers.application_id and a.owner_id = auth.uid()
    )
  );

drop policy if exists "Users read own repositories" on public.repository_submissions;
create policy "Users read own repositories"
  on public.repository_submissions for select
  to authenticated
  using (
    (owner_id is null or owner_id = auth.uid())
    and exists (
      select 1 from public.applications a
      where a.id = repository_submissions.application_id and a.owner_id = auth.uid()
    )
  );

drop policy if exists "Users read own scan jobs" on public.scan_jobs;
create policy "Users read own scan jobs"
  on public.scan_jobs for select
  to authenticated
  using (exists (
    select 1 from public.applications a
    where a.id = scan_jobs.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own scan findings" on public.scan_findings;
create policy "Users read own scan findings"
  on public.scan_findings for select
  to authenticated
  using (exists (
    select 1 from public.scan_jobs sj
    join public.applications a on a.id = sj.application_id
    where sj.id = scan_findings.scan_job_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessments" on public.assessments;
create policy "Users read own assessments"
  on public.assessments for select
  to authenticated
  using (
    (owner_id is null or owner_id = auth.uid())
    and exists (
      select 1 from public.applications a
      where a.id = assessments.application_id and a.owner_id = auth.uid()
    )
  );

drop policy if exists "Users read own assessment findings" on public.assessment_findings;
create policy "Users read own assessment findings"
  on public.assessment_findings for select
  to authenticated
  using (exists (
    select 1 from public.assessments ast
    join public.applications a on a.id = ast.application_id
    where ast.id = assessment_findings.assessment_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessment jobs" on public.assessment_jobs;
create policy "Users read own assessment jobs"
  on public.assessment_jobs for select
  to authenticated
  using (
    owner_id = auth.uid()
    and exists (
      select 1 from public.applications a
      where a.id = assessment_jobs.application_id and a.owner_id = auth.uid()
    )
  );

drop policy if exists "Users read own assessment explanations" on public.assessment_explanations;
create policy "Users read own assessment explanations"
  on public.assessment_explanations for select
  to authenticated
  using (exists (
    select 1 from public.assessments a
    join public.applications app on app.id = a.application_id
    where a.id = assessment_explanations.assessment_id
      and (a.owner_id is null or a.owner_id = auth.uid())
      and app.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessment reports" on public.assessment_reports;
create policy "Users read own assessment reports"
  on public.assessment_reports for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Users read own reports" on public.reports;
create policy "Users read own reports"
  on public.reports for select
  to authenticated
  using (exists (
    select 1 from public.assessments ast
    join public.applications a on a.id = ast.application_id
    where ast.id = reports.assessment_id and a.owner_id = auth.uid()
  ));

-- 9. Least-privilege table, column, sequence & RPC grants -------------------
-- Note: Supabase default privileges often grant table/function access to anon and
-- authenticated on creation; revoke first and grant only what is actually used.
grant usage on schema public to anon, authenticated, service_role;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- Public read-only reference catalogs
grant select on table
  public.policies,
  public.policy_versions,
  public.policy_sources,
  public.questionnaire_questions,
  public.questionnaire_options
to anon, authenticated;

-- Authenticated profile read + safe column-scoped update (excludes role/email/id)
grant select on table public.profiles to authenticated;
grant update (display_name, updated_at) on table public.profiles to authenticated;

-- Authenticated read-only access to own records (writes performed via backend service_role)
grant select on table
  public.applications,
  public.application_platforms,
  public.questionnaire_answers,
  public.repository_submissions,
  public.scan_jobs,
  public.scan_findings,
  public.assessments,
  public.assessment_findings,
  public.assessment_jobs,
  public.assessment_explanations,
  public.assessment_reports,
  public.reports
to authenticated;

-- Full backend privileges for trusted server-side service_role
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Lock down trigger helpers and worker RPC from public/anon/authenticated
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_profile_role() from public, anon, authenticated;
revoke all on function public.claim_next_assessment_job(text, integer) from public, anon, authenticated;
grant execute on function public.claim_next_assessment_job(text, integer) to service_role;

-- 10. Migration version tracking & PostgREST schema reload -------------------
create table if not exists public.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);
alter table public.schema_migrations enable row level security;
revoke all on table public.schema_migrations from public, anon, authenticated;
grant all privileges on table public.schema_migrations to service_role;

insert into public.schema_migrations (version)
values
  ('001_backend_stabilization'),
  ('002_rls_role_hardening')
on conflict (version) do nothing;

notify pgrst, 'reload schema';
