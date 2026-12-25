-- =============================================================================
-- Stora — Complete Supabase PostgreSQL Schema (Auth Tracking + App Data + Paddle Billing)
-- Run this entire script in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Safe to re-run (uses IF NOT EXISTS, CREATE OR REPLACE, and DROP TRIGGER/POLICY IF EXISTS).
--
-- Paddle Catalog Price IDs:
--   PRO (Monthly, $20/mo):       pri_01manc3wz3x91kj6j77jpkvdjv
--   PRO PLUS (Yearly, $240/yr):  pri_01manc65r8rj88zexvkmzf0tsk
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 0. Shared utility trigger: keep updated_at current automatically
-- =============================================================================

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. Seller Profiles (auto-synced with Supabase auth.users)
-- =============================================================================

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

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 2. Authentication & Activity Audit Log
--    Tracks signup, login, logout, password changes, profile updates,
--    email confirmations, and plan upgrades / billing changes.
-- =============================================================================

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
      'payment_failed',
      'subscription_canceled',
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

-- =============================================================================
-- 3. Seller Storefronts (single active DM channel + custom domain verification)
-- =============================================================================

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  auth_user_id uuid references auth.users(id) on delete set null,
  name text not null default '',
  username text not null unique,
  description text not null default '',
  logo_text text not null default 'S',
  logo_url text not null default '',
  banner_color text not null default '#1d1d1f',
  accent_color text not null default '#0071e3',
  currency text not null default 'USD',
  layout text not null default 'grid' check (layout in ('grid', 'list')),
  is_published boolean not null default true,
  -- Strictly ONE active DM channel link per store
  dm_platform text not null default 'whatsapp' check (dm_platform in ('whatsapp', 'instagram', 'messenger')),
  dm_link text not null default '',
  business_hours text not null default '',
  location text not null default '',
  custom_domain text,
  custom_domain_status text not null default 'unconfigured'
    check (custom_domain_status in ('none', 'unconfigured', 'pending', 'verified', 'error')),
  custom_domain_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stores_owner_id on public.stores (owner_id);
create unique index if not exists idx_stores_custom_domain_unique
  on public.stores (lower(custom_domain))
  where custom_domain is not null and custom_domain <> '';

drop trigger if exists trg_stores_updated_at on public.stores;
create trigger trg_stores_updated_at
  before update on public.stores
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 4. Product Categories
-- =============================================================================

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_categories_store on public.categories (store_id);

-- =============================================================================
-- 5. Products (multiple photos/videos + horizontal review media slides)
-- =============================================================================

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  price numeric(12, 2) not null default 0 check (price >= 0),
  sale_price numeric(12, 2) check (sale_price is null or sale_price >= 0),
  category text not null default 'General',
  available boolean not null default true,
  stock_qty integer check (stock_qty is null or stock_qty >= 0),
  sku text not null default '',
  description text not null default '',
  image text not null default '',
  media jsonb not null default '[]'::jsonb,
  review_media jsonb not null default '[]'::jsonb,
  views integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_store on public.products (store_id, created_at desc);
create index if not exists idx_products_category on public.products (store_id, category);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 6. Tracked Buyer Carts (real-time cart notifications, no buyer email stored)
-- =============================================================================

create table if not exists public.tracked_carts (
  id text primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  order_number text,
  buyer_label text not null default 'Visitor',
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_address text not null default '',
  buyer_location text not null default '',
  buyer_device text not null default '',
  buyer_source text not null default '',
  note text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12, 2) not null default 0,
  total_quantity integer not null default 0,
  currency text not null default 'USD',
  platform text check (platform in ('whatsapp', 'instagram', 'messenger')),
  status text not null default 'active'
    check (status in ('active', 'sent', 'completed', 'cleared', 'cancelled')),
  last_action text not null default '',
  activity_log jsonb not null default '[]'::jsonb,
  unread boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tracked_carts_store on public.tracked_carts (store_id, updated_at desc);
create index if not exists idx_tracked_carts_unread on public.tracked_carts (store_id, unread) where unread = true;

drop trigger if exists trg_tracked_carts_updated_at on public.tracked_carts;
create trigger trg_tracked_carts_updated_at
  before update on public.tracked_carts
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 7. Live Store Analytics Events (powers overview dashboard & Shopify-style globe)
-- =============================================================================

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  type text not null check (type in ('store_visit', 'product_view', 'cart_add', 'chat_click', 'order_sent')),
  product_id uuid references public.products(id) on delete set null,
  product_name text,
  platform text check (platform in ('whatsapp', 'instagram', 'messenger')),
  country text,
  city text,
  lat double precision,
  lng double precision,
  device text,
  source text,
  approx_geo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_store_time on public.analytics_events (store_id, created_at desc);
create index if not exists idx_analytics_type on public.analytics_events (store_id, type);

-- =============================================================================
-- 8. Push Notification Device Tokens (Web Push VAPID & Android/iOS FCM/APNs)
-- =============================================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  auth_user_id uuid references auth.users(id) on delete set null,
  store_username text not null,
  platform text not null check (platform in ('web', 'android', 'ios')),
  endpoint text not null unique,
  subscription_json jsonb,
  device_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subs_store on public.push_subscriptions (store_username);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 9. Seller Subscriptions (synced server-side with Paddle Billing webhooks)
-- =============================================================================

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
    status in ('trial', 'trialing', 'active', 'pending_payment', 'past_due', 'paused', 'canceled', 'cancelled')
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

-- Safe migrations when re-running against an existing subscriptions table
alter table public.subscriptions add column if not exists currency text not null default 'USD';
alter table public.subscriptions add column if not exists has_paid_access boolean not null default false;
alter table public.subscriptions add column if not exists next_billed_at timestamptz;

create index if not exists idx_subscriptions_status on public.subscriptions (status);
create index if not exists idx_subscriptions_paddle_sub on public.subscriptions (paddle_subscription_id)
  where paddle_subscription_id is not null;
create index if not exists idx_subscriptions_paddle_customer on public.subscriptions (paddle_customer_id)
  where paddle_customer_id is not null;

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 10. Paddle Webhook Billing Events (idempotent payment audit log)
--     Strictly server/service-role accessible — NO public client access.
-- =============================================================================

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
create index if not exists idx_billing_events_type on public.billing_events (event_type, created_at desc);
create index if not exists idx_billing_events_sub on public.billing_events (paddle_subscription_id)
  where paddle_subscription_id is not null;

-- =============================================================================
-- 11. Automatic Supabase Auth Triggers on auth.users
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
-- 12. Row Level Security (RLS) on every table
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.auth_events enable row level security;
alter table public.stores enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.tracked_carts enable row level security;
alter table public.analytics_events enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;

-- Profiles
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Auth events
drop policy if exists "Users read own auth events" on public.auth_events;
create policy "Users read own auth events"
  on public.auth_events for select
  using (auth.uid() = auth_user_id);

-- Stores
drop policy if exists "Public can read published stores" on public.stores;
create policy "Public can read published stores"
  on public.stores for select
  using (is_published = true or auth.uid() = auth_user_id);

drop policy if exists "Owners manage their own stores" on public.stores;
create policy "Owners manage their own stores"
  on public.stores for all
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

-- Categories
drop policy if exists "Public can read categories of published stores" on public.categories;
create policy "Public can read categories of published stores"
  on public.categories for select
  using (exists (
    select 1 from public.stores s
    where s.id = categories.store_id and (s.is_published = true or s.auth_user_id = auth.uid())
  ));

drop policy if exists "Owners manage their own categories" on public.categories;
create policy "Owners manage their own categories"
  on public.categories for all
  using (exists (
    select 1 from public.stores s
    where s.id = categories.store_id and s.auth_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.stores s
    where s.id = categories.store_id and s.auth_user_id = auth.uid()
  ));

-- Products
drop policy if exists "Public can read products of published stores" on public.products;
create policy "Public can read products of published stores"
  on public.products for select
  using (exists (
    select 1 from public.stores s
    where s.id = products.store_id and (s.is_published = true or s.auth_user_id = auth.uid())
  ));

drop policy if exists "Owners manage their own products" on public.products;
create policy "Owners manage their own products"
  on public.products for all
  using (exists (
    select 1 from public.stores s
    where s.id = products.store_id and s.auth_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.stores s
    where s.id = products.store_id and s.auth_user_id = auth.uid()
  ));

-- Tracked carts (buyers may submit carts on published stores; only owners read/manage)
drop policy if exists "Buyers can upsert cart sessions" on public.tracked_carts;
create policy "Buyers can upsert cart sessions"
  on public.tracked_carts for insert
  with check (exists (
    select 1 from public.stores s
    where s.id = tracked_carts.store_id and s.is_published = true
  ));

drop policy if exists "Owners manage their store carts" on public.tracked_carts;
create policy "Owners manage their store carts"
  on public.tracked_carts for all
  using (exists (
    select 1 from public.stores s
    where s.id = tracked_carts.store_id and s.auth_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.stores s
    where s.id = tracked_carts.store_id and s.auth_user_id = auth.uid()
  ));

-- Analytics events (public insert on published stores; owners read)
drop policy if exists "Public can insert analytics events" on public.analytics_events;
create policy "Public can insert analytics events"
  on public.analytics_events for insert
  with check (exists (
    select 1 from public.stores s
    where s.id = analytics_events.store_id and s.is_published = true
  ));

drop policy if exists "Owners read their own analytics" on public.analytics_events;
create policy "Owners read their own analytics"
  on public.analytics_events for select
  using (exists (
    select 1 from public.stores s
    where s.id = analytics_events.store_id and s.auth_user_id = auth.uid()
  ));

-- Push subscriptions
drop policy if exists "Owners manage their push subscriptions" on public.push_subscriptions;
create policy "Owners manage their push subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

-- Subscriptions (read-only for authenticated owner; writes are server/service-role only)
drop policy if exists "Users read own subscription" on public.subscriptions;
drop policy if exists "Owners read their own subscription" on public.subscriptions;
create policy "Users read own subscription"
  on public.subscriptions for select
  using (auth.uid() = auth_user_id);

-- billing_events: intentionally NO client policies (server/service-role only).

-- =============================================================================
-- 13. Monitoring Views (for quick inspection inside Supabase SQL Editor)
-- =============================================================================

create or replace view public.v_auth_summary as
select
  count(*) filter (where event_type = 'signup') as total_signups,
  count(*) filter (where event_type = 'login') as total_logins,
  count(*) filter (where event_type = 'logout') as total_logouts,
  count(*) filter (where event_type = 'plan_upgrade') as total_plan_upgrades,
  count(*) filter (where event_type = 'payment_failed') as total_payment_failures,
  count(*) filter (where event_type = 'subscription_canceled') as total_cancellations,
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
  currency,
  status,
  has_paid_access,
  paddle_price_id,
  paddle_subscription_id,
  paddle_customer_id,
  trial_ends_at,
  current_period_end,
  next_billed_at,
  last_payment_failed_at,
  canceled_at,
  updated_at
from public.subscriptions
order by updated_at desc;

create or replace view public.v_billing_events_recent as
select
  created_at,
  event_id,
  event_type,
  status,
  owner_id,
  plan_id,
  paddle_price_id,
  paddle_subscription_id,
  paddle_transaction_id,
  amount,
  currency,
  error_message
from public.billing_events
order by created_at desc
limit 200;

create or replace view public.v_store_overview as
select
  s.id as store_id,
  s.username,
  s.name,
  s.is_published,
  s.dm_platform,
  s.custom_domain,
  s.custom_domain_status,
  (select count(*) from public.products p where p.store_id = s.id) as product_count,
  (select count(*) from public.categories c where c.store_id = s.id) as category_count,
  (select count(*) from public.analytics_events a where a.store_id = s.id and a.type = 'store_visit') as total_visits,
  (select count(*) from public.analytics_events a where a.store_id = s.id and a.type = 'chat_click') as total_chat_clicks,
  (select count(*) from public.tracked_carts tc where tc.store_id = s.id) as total_tracked_carts,
  s.updated_at
from public.stores s
order by s.updated_at desc;

-- =============================================================================
-- 14. Optional: Enable Supabase Realtime for live carts & analytics
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.tracked_carts;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.analytics_events;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- Quick verification queries (run separately in SQL Editor if desired):
-- select * from public.v_auth_summary;
-- select * from public.v_recent_auth_activity;
-- select * from public.v_active_subscriptions;
-- select * from public.v_billing_events_recent;
-- select * from public.v_store_overview;
