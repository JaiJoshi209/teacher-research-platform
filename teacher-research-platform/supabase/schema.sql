-- ============================================================================
-- Meridian Research Console — Supabase schema
-- ----------------------------------------------------------------------------
-- Run this ONCE in your Supabase project's SQL Editor (Dashboard -> SQL Editor
-- -> New query -> paste this whole file -> Run).
--
-- Each collection from the app becomes one table. Every table has the same
-- shape: an id (matches the app's own generated id) and a jsonb "data" column
-- holding the full record, so the app's data model never has to change.
-- ============================================================================

create table if not exists public.projects          (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.schools            (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.teachers            (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.questions             (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.tests                   (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.assignments               (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.responses                  (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public."learningModules"           (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public."recoRules"                  (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public."integrityEvents"             (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public."demographicFields"            (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.admins                          (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public.settings                         (id text primary key, data jsonb not null, created_at timestamptz not null default now());
create table if not exists public."learningProgress"                (id text primary key, data jsonb not null, created_at timestamptz not null default now());

-- ----------------------------------------------------------------------------
-- Access: this app has its own login screen (admin/teacher), separate from
-- Supabase's own auth system. To keep things simple, we disable Row Level
-- Security and let the public "anon" key read/write everything directly.
--
-- IMPORTANT: this means anyone who has your Supabase URL + anon key can read
-- or edit the data. That's normal for a small internal research tool used by
-- a known group of people, but do NOT put sensitive/real personal data (like
-- real names, if you can avoid it — the app already keeps identities behind
-- Research IDs) into a project set up this way, and don't publish the anon
-- key anywhere public beyond your app itself.
-- ----------------------------------------------------------------------------

alter table public.projects            disable row level security;
alter table public.schools              disable row level security;
alter table public.teachers              disable row level security;
alter table public.questions               disable row level security;
alter table public.tests                     disable row level security;
alter table public.assignments                 disable row level security;
alter table public.responses                    disable row level security;
alter table public."learningModules"             disable row level security;
alter table public."recoRules"                    disable row level security;
alter table public."integrityEvents"               disable row level security;
alter table public."demographicFields"              disable row level security;
alter table public.admins                            disable row level security;
alter table public.settings                           disable row level security;
alter table public."learningProgress"                  disable row level security;

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.projects, public.schools, public.teachers, public.questions, public.tests,
  public.assignments, public.responses, public."learningModules", public."recoRules",
  public."integrityEvents", public."demographicFields", public.admins, public.settings,
  public."learningProgress"
to anon, authenticated;

-- Done. Now copy your Project URL and anon public key (Project Settings ->
-- API) into js/supabase-config.js in the app.
