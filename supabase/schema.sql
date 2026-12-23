-- =============================================================================
-- Morning Edition — Supabase PostgreSQL Schema & Row Level Security
-- =============================================================================
-- Uses isolated schemas under the shared `Budgeting` Supabase project
-- (matching sibling apps: `flap` / `flap_internal`, `sports_dashboard`, `ridevoice`):
--   - `morning_brief`          -> exposed app schema (Data API + RLS)
--   - `morning_brief_internal` -> non-exposed internal schema (encrypted OAuth tokens)
--
-- Does NOT modify `public` (owned by Budgeting).
-- After running, add `morning_brief` to Exposed Schemas in:
--   Supabase Dashboard -> Project Settings -> API -> Exposed schemas
-- =============================================================================

create schema if not exists morning_brief;
create schema if not exists morning_brief_internal;

revoke all on schema morning_brief_internal from public, anon, authenticated;
grant usage on schema morning_brief_internal to service_role;

-- -----------------------------------------------------------------------------
-- Utility trigger function for updated_at (inside morning_brief)
-- -----------------------------------------------------------------------------
create or replace function morning_brief.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 0. morning_brief.allowed_users (single-owner Google Auth allowlist)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.allowed_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

alter table morning_brief.allowed_users enable row level security;

drop policy if exists "allowed_users_select_own" on morning_brief.allowed_users;
create policy "allowed_users_select_own" on morning_brief.allowed_users
  for select to authenticated
  using ((select auth.uid()) = user_id);

grant select on morning_brief.allowed_users to authenticated;
grant all on morning_brief.allowed_users to service_role;

insert into morning_brief.allowed_users (user_id, email)
values ('50b013dd-1d54-4180-bf76-0105b8562707', 'christer.lybeck@gmail.com')
on conflict (user_id) do nothing;

-- -----------------------------------------------------------------------------
-- 1. morning_brief.user_settings
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  location_name text not null default 'Helsinki',
  latitude numeric(7, 4) not null default 60.1699,
  longitude numeric(7, 4) not null default 24.9384,
  timezone text not null default 'Europe/Helsinki',
  location_mode text not null default 'auto' check (location_mode in ('auto', 'manual')),
  electricity_include_vat boolean not null default true,
  electricity_vat_rate numeric(5, 4) not null default 0.2550,
  electricity_unit text not null default 'c/kWh' check (electricity_unit in ('c/kWh', 'EUR/kWh')),
  training_dashboard_url text,
  flap_notes_url text,
  tasks_board_id text,
  news_topics jsonb not null default '["AI","Tech & Innovation","Semiconductors","Robotics"]'::jsonb,
  news_sources jsonb not null default '[]'::jsonb,
  show_markets boolean not null default true,
  watchlist_tickers jsonb not null default '[
    {"symbol":"OMXH25","yahooSymbol":"^OMXH25","name":"Helsinki 25","exchange":"HEL","enabled":true},
    {"symbol":"STOXX600","yahooSymbol":"^STOXX","name":"Europe Broad","exchange":"EU","enabled":true},
    {"symbol":"N225","yahooSymbol":"^N225","name":"Tokyo Prime","exchange":"TYO","enabled":true},
    {"symbol":"SPX","yahooSymbol":"^GSPC","name":"US Large Cap","exchange":"US","enabled":true},
    {"symbol":"NOKIA.HE","yahooSymbol":"NOKIA.HE","name":"Nokia Oyj","exchange":"EUR","enabled":false},
    {"symbol":"KNEBV.HE","yahooSymbol":"KNEBV.HE","name":"Kone Oyj","exchange":"EUR","enabled":false},
    {"symbol":"NVDA","yahooSymbol":"NVDA","name":"NVIDIA Corp.","exchange":"NASDAQ","enabled":false},
    {"symbol":"7203.T","yahooSymbol":"7203.T","name":"Toyota Motor","exchange":"TYO","enabled":false}
  ]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table morning_brief.user_settings enable row level security;

drop policy if exists "user_settings_select_own" on morning_brief.user_settings;
create policy "user_settings_select_own" on morning_brief.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_settings_insert_own" on morning_brief.user_settings;
create policy "user_settings_insert_own" on morning_brief.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_update_own" on morning_brief.user_settings;
create policy "user_settings_update_own" on morning_brief.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_delete_own" on morning_brief.user_settings;
create policy "user_settings_delete_own" on morning_brief.user_settings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop trigger if exists trg_user_settings_updated_at on morning_brief.user_settings;
create trigger trg_user_settings_updated_at
  before update on morning_brief.user_settings
  for each row execute function morning_brief.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 2. morning_brief.todos (Flap Notes sync mirror & Supabase fallback)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.todos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text,
  source text not null default 'supabase' check (source in ('flap_notes', 'supabase')),
  title text not null,
  tag text,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  is_completed boolean not null default false,
  completed_at timestamptz,
  due_date date not null default current_date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists todos_user_due_idx
  on morning_brief.todos (user_id, due_date, sort_order);

create unique index if not exists todos_user_source_external_uidx
  on morning_brief.todos (user_id, source, external_id)
  where external_id is not null;

alter table morning_brief.todos enable row level security;

drop policy if exists "todos_select_own" on morning_brief.todos;
create policy "todos_select_own" on morning_brief.todos
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "todos_insert_own" on morning_brief.todos;
create policy "todos_insert_own" on morning_brief.todos
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_update_own" on morning_brief.todos;
create policy "todos_update_own" on morning_brief.todos
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_delete_own" on morning_brief.todos;
create policy "todos_delete_own" on morning_brief.todos
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop trigger if exists trg_todos_updated_at on morning_brief.todos;
create trigger trg_todos_updated_at
  before update on morning_brief.todos
  for each row execute function morning_brief.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 3. morning_brief.training_sessions
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.training_sessions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_date date not null default current_date,
  scheduled_time text,
  title text not null,
  focus text,
  duration_minutes integer,
  notes text,
  readiness_score integer check (readiness_score between 0 and 100),
  week_label text,
  metrics jsonb not null default '{}'::jsonb,
  external_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists training_sessions_user_date_idx
  on morning_brief.training_sessions (user_id, session_date desc);

alter table morning_brief.training_sessions enable row level security;

drop policy if exists "training_sessions_select_own" on morning_brief.training_sessions;
create policy "training_sessions_select_own" on morning_brief.training_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "training_sessions_insert_own" on morning_brief.training_sessions;
create policy "training_sessions_insert_own" on morning_brief.training_sessions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "training_sessions_update_own" on morning_brief.training_sessions;
create policy "training_sessions_update_own" on morning_brief.training_sessions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "training_sessions_delete_own" on morning_brief.training_sessions;
create policy "training_sessions_delete_own" on morning_brief.training_sessions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop trigger if exists trg_training_sessions_updated_at on morning_brief.training_sessions;
create trigger trg_training_sessions_updated_at
  before update on morning_brief.training_sessions
  for each row execute function morning_brief.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. morning_brief.electricity_prices_cache (server-managed 15-min FI spot cache)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.electricity_prices_cache (
  slot_start timestamptz primary key,
  slot_end timestamptz not null,
  region text not null default 'FI',
  price_cents_kwh_no_vat numeric(10, 4) not null,
  price_cents_kwh_incl_vat numeric(10, 4) not null,
  source text not null,
  fetched_at timestamptz not null default now()
);

create index if not exists electricity_prices_cache_region_start_idx
  on morning_brief.electricity_prices_cache (region, slot_start);

alter table morning_brief.electricity_prices_cache enable row level security;

drop policy if exists "electricity_prices_cache_select_auth" on morning_brief.electricity_prices_cache;
create policy "electricity_prices_cache_select_auth" on morning_brief.electricity_prices_cache
  for select to authenticated
  using (true);

-- Note: INSERT / UPDATE / DELETE are intentionally restricted to service_role.

-- -----------------------------------------------------------------------------
-- 5. morning_brief.news_cache (server-managed RSS snapshot fallback)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.news_cache (
  id bigint generated always as identity primary key,
  region text not null check (region in ('finland', 'europe', 'japan', 'world')),
  url_hash text not null,
  title text not null,
  summary text,
  url text not null,
  source_name text not null,
  published_at timestamptz not null,
  fetched_at timestamptz not null default now()
);

create unique index if not exists news_cache_region_url_hash_uidx
  on morning_brief.news_cache (region, url_hash);

create index if not exists news_cache_region_published_idx
  on morning_brief.news_cache (region, published_at desc);

alter table morning_brief.news_cache enable row level security;

drop policy if exists "news_cache_select_auth" on morning_brief.news_cache;
create policy "news_cache_select_auth" on morning_brief.news_cache
  for select to authenticated
  using (true);

-- -----------------------------------------------------------------------------
-- 6. morning_brief_internal.user_oauth_tokens (zero client exposure; AES-256-GCM)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief_internal.user_oauth_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'google',
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  scopes text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table morning_brief_internal.user_oauth_tokens enable row level security;

-- Zero policies for anon/authenticated: accessed strictly via server-side service_role
-- after authenticating the caller with supabase.auth.getUser().

drop trigger if exists trg_user_oauth_tokens_updated_at on morning_brief_internal.user_oauth_tokens;
create trigger trg_user_oauth_tokens_updated_at
  before update on morning_brief_internal.user_oauth_tokens
  for each row execute function morning_brief.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 6b. Secure SECURITY DEFINER RPCs for single-owner encrypted Google OAuth tokens
-- -----------------------------------------------------------------------------
create or replace function morning_brief.upsert_google_oauth_token(
  p_encrypted_access_token text,
  p_encrypted_refresh_token text,
  p_scopes text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from morning_brief.allowed_users where user_id = v_uid
  ) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  insert into morning_brief_internal.user_oauth_tokens (
    user_id,
    provider,
    encrypted_access_token,
    encrypted_refresh_token,
    scopes,
    expires_at,
    updated_at
  )
  values (
    v_uid,
    'google',
    p_encrypted_access_token,
    p_encrypted_refresh_token,
    p_scopes,
    p_expires_at,
    now()
  )
  on conflict (user_id) do update set
    encrypted_access_token = excluded.encrypted_access_token,
    encrypted_refresh_token = coalesce(
      excluded.encrypted_refresh_token,
      morning_brief_internal.user_oauth_tokens.encrypted_refresh_token
    ),
    scopes = coalesce(
      excluded.scopes,
      morning_brief_internal.user_oauth_tokens.scopes
    ),
    expires_at = excluded.expires_at,
    updated_at = now();
end;
$$;

create or replace function morning_brief.get_google_oauth_token()
returns table (
  encrypted_access_token text,
  encrypted_refresh_token text,
  scopes text,
  expires_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from morning_brief.allowed_users where user_id = v_uid
  ) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  return query
    select
      t.encrypted_access_token,
      t.encrypted_refresh_token,
      t.scopes,
      t.expires_at,
      t.updated_at
    from morning_brief_internal.user_oauth_tokens t
    where t.user_id = v_uid
    limit 1;
end;
$$;

create or replace function morning_brief.delete_google_oauth_token()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from morning_brief.allowed_users where user_id = v_uid
  ) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  delete from morning_brief_internal.user_oauth_tokens
  where user_id = v_uid;
end;
$$;

revoke all on function morning_brief.upsert_google_oauth_token(text, text, text, timestamptz) from public, anon;
revoke all on function morning_brief.get_google_oauth_token() from public, anon;
revoke all on function morning_brief.delete_google_oauth_token() from public, anon;

grant execute on function morning_brief.upsert_google_oauth_token(text, text, text, timestamptz) to authenticated, service_role;
grant execute on function morning_brief.get_google_oauth_token() to authenticated, service_role;
grant execute on function morning_brief.delete_google_oauth_token() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. morning_brief.daily_briefings (cached AI-synthesized finance & tech hero)
-- -----------------------------------------------------------------------------
create table if not exists morning_brief.daily_briefings (
  user_id uuid not null references auth.users(id) on delete cascade,
  edition_date date not null,
  headline text not null,
  deck text not null,
  content jsonb not null default '{}'::jsonb,
  image_data_url text,
  image_caption text,
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, edition_date)
);

alter table morning_brief.daily_briefings enable row level security;

drop policy if exists "daily_briefings_select_own" on morning_brief.daily_briefings;
create policy "daily_briefings_select_own" on morning_brief.daily_briefings
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from morning_brief.allowed_users au where au.user_id = (select auth.uid()))
  );

drop policy if exists "daily_briefings_insert_own" on morning_brief.daily_briefings;
create policy "daily_briefings_insert_own" on morning_brief.daily_briefings
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from morning_brief.allowed_users au where au.user_id = (select auth.uid()))
  );

drop policy if exists "daily_briefings_update_own" on morning_brief.daily_briefings;
create policy "daily_briefings_update_own" on morning_brief.daily_briefings
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from morning_brief.allowed_users au where au.user_id = (select auth.uid()))
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from morning_brief.allowed_users au where au.user_id = (select auth.uid()))
  );

drop policy if exists "daily_briefings_delete_own" on morning_brief.daily_briefings;
create policy "daily_briefings_delete_own" on morning_brief.daily_briefings
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from morning_brief.allowed_users au where au.user_id = (select auth.uid()))
  );

drop trigger if exists trg_daily_briefings_updated_at on morning_brief.daily_briefings;
create trigger trg_daily_briefings_updated_at
  before update on morning_brief.daily_briefings
  for each row execute function morning_brief.handle_updated_at();

grant select, insert, update, delete on morning_brief.daily_briefings to authenticated;
grant all on morning_brief.daily_briefings to service_role;

-- -----------------------------------------------------------------------------
-- Explicit Schema & Table Grants
-- -----------------------------------------------------------------------------
grant usage on schema morning_brief to authenticated, service_role;
grant select, insert, update, delete on morning_brief.user_settings to authenticated;
grant select, insert, update, delete on morning_brief.todos to authenticated;
grant select, insert, update, delete on morning_brief.training_sessions to authenticated;
grant select on morning_brief.electricity_prices_cache to authenticated;
grant select on morning_brief.news_cache to authenticated;
grant all on all tables in schema morning_brief to service_role;
grant usage, select on all sequences in schema morning_brief to authenticated, service_role;

grant all on all tables in schema morning_brief_internal to service_role;

alter default privileges for role postgres in schema morning_brief
  grant all on tables to service_role;
alter default privileges for role postgres in schema morning_brief
  grant usage, select on sequences to authenticated, service_role;
