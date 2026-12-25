-- =============================================================================
-- Stora — Supabase Authentication, Activity & Paddle Billing Tracking SQL
-- Run this script in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Safe to re-run (uses IF NOT EXISTS, CREATE OR REPLACE, and DROP TRIGGER IF EXISTS).
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Seller Profiles (automatically mirrors auth.users on signup)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text not null default '',
  avatar_url text not null default '',
  auth_provider text not null default 'email',
  sign_in_count integer not null default 0,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles (lower(email));
create index if not exists idx_profiles_last_sign_in on public.profiles (last_sign_in_at desc);

-- 2. Authentication Audit Log (tracks signups, sign-ins, sign-outs, profile updates & plan upgrades)
create table if not exists public.auth_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  auth_user_id uuid references auth.users(id) on delete set null,
  email text,
  full_name text,
  event_type text not null check (
    event_type in (
      'signup',
      'login',
      'logout',
      'password_change',
      'profile_update',
      'plan_upgrade',
      'email_confirmed'
    )
  ),
  provider text not null default 'email',
  plan_id text,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_events_user_id on public.auth_events (user_id, created_at desc);
create index if not exists idx_auth_events_type on public.auth_events (event_type, created_at desc);
create index if not exists idx_auth_events_created_at on public.auth_events (created_at desc);

-- 3. Seller Subscriptions (synced with Paddle Billing)
-- Pro (Monthly):      pri_01manc3wz3x91kj6j77jpkvdjv
-- Pro Plus (Yearly):  pri_01manc65r8rj88zexvkmzf0tsk
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique,
  auth_user_id uuid references auth.users(id) on delete set null,
  email text,
  plan_id text not null default 'FREE_TRIAL' check (plan_id in ('FREE_TRIAL', 'MONTHLY', 'YEARLY')),
  plan_name text not null default 'STARTER TRIAL',
  price numeric(12, 2) not null default 0,
  currency text not null default 'USD',
  status text not null default 'trial' check (
    status in ('trial', 'trialing', 'active', 'pending_payment', 'past_due', 'canceled', 'cancelled')
  ),
  has_paid_access boolean not null default false,
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  next_billed_at timestamptz,
  paddle_customer_id text,
  paddle_subscription_id text,
  paddle_price_id text,
  paddle_transaction_id text,
  last_event_id text,
  last_payment_failed_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions add column if not exists currency text not null default 'USD';
alter table public.subscriptions add column if not exists has_paid_access boolean not null default false;
alter table public.subscriptions add column if not exists next_billed_at timestamptz;

create index if not exists idx_subscriptions_status on public.subscriptions (status);
create index if not exists idx_subscriptions_paddle_sub on public.subscriptions (paddle_subscription_id);
create index if not exists idx_subscriptions_paddle_customer on public.subscriptions (paddle_customer_id);

-- 4. Paddle Webhook Billing Events (idempotent payment audit log)
create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  owner_id text,
  plan_id text,
  status text not null default 'processed' check (status in ('processing', 'processed', 'ignored', 'failed')),
  paddle_customer_id text,
  paddle_price_id text,
  paddle_subscription_id text,
  paddle_transaction_id text,
  amount numeric(12, 2),
  currency text,
  error_message text,
  occurred_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_billing_events_owner on public.billing_events (owner_id, created_at desc);

-- =============================================================================
-- Automatic Triggers on auth.users (tracks every Supabase signup & login!)
-- =============================================================================

create or replace function public.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_provider text;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'Seller'
  );
  v_provider := coalesce(nullif(new.raw_app_meta_data ->> 'provider', ''), 'email');

  insert into public.profiles (id, email, full_name, auth_provider, sign_in_count, last_sign_in_at)
  values (new.id, new.email, v_full_name, v_provider, 0, new.last_sign_in_at)
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = case when excluded.full_name <> '' then excluded.full_name else public.profiles.full_name end,
    updated_at = now();

  insert into public.subscriptions (owner_id, auth_user_id, email, plan_id, plan_name, price, status, trial_ends_at)
  values (
    new.id::text,
    new.id,
    new.email,
    'FREE_TRIAL',
    'STARTER TRIAL',
    0,
    'trial',
    now() + interval '3 days'
  )
  on conflict (owner_id) do nothing;

  insert into public.auth_events (user_id, auth_user_id, email, full_name, event_type, provider, plan_id, metadata)
  values (
    new.id::text,
    new.id,
    new.email,
    v_full_name,
    'signup',
    v_provider,
    'FREE_TRIAL',
    jsonb_build_object('source', 'supabase_auth_trigger')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_auth_user_created();

create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider text;
begin
  v_provider := coalesce(nullif(new.raw_app_meta_data ->> 'provider', ''), 'email');

  -- Log login whenever last_sign_in_at advances
  if new.last_sign_in_at is distinct from old.last_sign_in_at and new.last_sign_in_at is not null then
    update public.profiles
    set
      last_sign_in_at = new.last_sign_in_at,
      sign_in_count = sign_in_count + 1,
      updated_at = now()
    where id = new.id;

    insert into public.auth_events (user_id, auth_user_id, email, event_type, provider, metadata)
    values (
      new.id::text,
      new.id,
      new.email,
      'login',
      v_provider,
      jsonb_build_object('last_sign_in_at', new.last_sign_in_at)
    );
  end if;

  -- Log email confirmation timestamp
  if new.email_confirmed_at is distinct from old.email_confirmed_at and new.email_confirmed_at is not null then
    insert into public.auth_events (user_id, auth_user_id, email, event_type, provider)
    values (new.id::text, new.id, new.email, 'email_confirmed', v_provider);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.handle_auth_user_updated();

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.auth_events enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users read own auth events" on public.auth_events;
create policy "Users read own auth events"
  on public.auth_events for select
  using (auth.uid() = auth_user_id);

drop policy if exists "Users read own subscription" on public.subscriptions;
create policy "Users read own subscription"
  on public.subscriptions for select
  using (auth.uid() = auth_user_id);

-- billing_events is strictly server/service-role only (no public client policies)

-- =============================================================================
-- Handy Views for Monitoring in Supabase SQL Editor
-- =============================================================================

create or replace view public.v_auth_summary as
select
  count(*) filter (where event_type = 'signup') as total_signups,
  count(*) filter (where event_type = 'login') as total_logins,
  count(*) filter (where event_type = 'logout') as total_logouts,
  count(*) filter (where event_type = 'plan_upgrade') as total_plan_upgrades,
  count(distinct user_id) filter (where created_at >= now() - interval '24 hours') as active_users_24h,
  count(distinct user_id) filter (where created_at >= now() - interval '7 days') as active_users_7d
from public.auth_events;

create or replace view public.v_recent_auth_activity as
select
  created_at,
  event_type,
  email,
  full_name,
  provider,
  plan_id,
  ip_address,
  user_agent
from public.auth_events
order by created_at desc
limit 200;

create or replace view public.v_active_subscriptions as
select
  owner_id,
  email,
  plan_id,
  plan_name,
  price,
  status,
  paddle_price_id,
  paddle_subscription_id,
  trial_ends_at,
  current_period_end,
  updated_at
from public.subscriptions
order by updated_at desc;

-- Example quick check queries:
-- select * from public.v_auth_summary;
-- select * from public.v_recent_auth_activity;
-- select * from public.v_active_subscriptions;
