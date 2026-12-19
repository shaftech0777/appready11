-- AppReady AI — Supabase PostgreSQL Schema & Row Level Security Migration
-- Designed for future deployment when Supabase credentials are configured.

create extension if not exists "pgcrypto";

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
create index if not exists idx_applications_owner on public.applications (owner_id);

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
create index if not exists idx_q_answers_app on public.questionnaire_answers (application_id);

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
create index if not exists idx_repo_sub_app on public.repository_submissions (application_id);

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
create index if not exists idx_assessments_app on public.assessments (application_id);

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

-- Enable Row Level Security (Supabase)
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

-- Reference catalogs (read-only for authenticated/public clients; backend writes via service_role)
drop policy if exists "Public read policies" on public.policies;
create policy "Public read policies"
  on public.policies for select using (true);

drop policy if exists "Public read policy versions" on public.policy_versions;
create policy "Public read policy versions"
  on public.policy_versions for select using (true);

drop policy if exists "Public read policy sources" on public.policy_sources;
create policy "Public read policy sources"
  on public.policy_sources for select using (true);

drop policy if exists "Public read questionnaire questions" on public.questionnaire_questions;
create policy "Public read questionnaire questions"
  on public.questionnaire_questions for select using (true);

drop policy if exists "Public read questionnaire options" on public.questionnaire_options;
create policy "Public read questionnaire options"
  on public.questionnaire_options for select using (true);

-- User-owned tables (idempotent policy definitions)
drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile"
  on public.profiles for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users manage own applications" on public.applications;
create policy "Users manage own applications"
  on public.applications for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users manage own application platforms" on public.application_platforms;
create policy "Users manage own application platforms"
  on public.application_platforms for all
  using (exists (
    select 1 from public.applications a
    where a.id = application_platforms.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users manage own questionnaire answers" on public.questionnaire_answers;
create policy "Users manage own questionnaire answers"
  on public.questionnaire_answers for all
  using (exists (
    select 1 from public.applications a
    where a.id = questionnaire_answers.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessments" on public.assessments;
create policy "Users read own assessments"
  on public.assessments for select
  using (exists (
    select 1 from public.applications a
    where a.id = assessments.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own assessment findings" on public.assessment_findings;
create policy "Users read own assessment findings"
  on public.assessment_findings for select
  using (exists (
    select 1 from public.assessments ast
    join public.applications a on a.id = ast.application_id
    where ast.id = assessment_findings.assessment_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own repositories" on public.repository_submissions;
create policy "Users read own repositories"
  on public.repository_submissions for select
  using (exists (
    select 1 from public.applications a
    where a.id = repository_submissions.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own scan jobs" on public.scan_jobs;
create policy "Users read own scan jobs"
  on public.scan_jobs for select
  using (exists (
    select 1 from public.applications a
    where a.id = scan_jobs.application_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own scan findings" on public.scan_findings;
create policy "Users read own scan findings"
  on public.scan_findings for select
  using (exists (
    select 1 from public.scan_jobs sj
    join public.applications a on a.id = sj.application_id
    where sj.id = scan_findings.scan_job_id and a.owner_id = auth.uid()
  ));

drop policy if exists "Users read own reports" on public.reports;
create policy "Users read own reports"
  on public.reports for select
  using (exists (
    select 1 from public.assessments ast
    join public.applications a on a.id = ast.application_id
    where ast.id = reports.assessment_id and a.owner_id = auth.uid()
  ));

-- Automatically create a public.profiles row when a Supabase Auth user signs up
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
    coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'developer'), '@', 1)),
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

-- Backfill profiles safely for any auth.users created before schema initialization
insert into public.profiles (id, email, display_name, role)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data->>'display_name', u.raw_user_meta_data->>'full_name', split_part(coalesce(u.email, 'developer'), '@', 1)),
  'developer'
from auth.users u
on conflict (id) do nothing;

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Ask PostgREST to reload its schema cache immediately
notify pgrst, 'reload schema';
