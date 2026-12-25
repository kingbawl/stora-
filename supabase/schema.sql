-- Stora Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Paste this into your Supabase SQL Editor when connecting your project.

create extension if not exists "pgcrypto";

-- 1. Seller Profiles / Storefronts
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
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
  custom_domain_status text check (custom_domain_status in ('unconfigured', 'pending', 'verified')),
  custom_domain_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

-- 3. Products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  price numeric(12, 2) not null default 0,
  sale_price numeric(12, 2),
  category text not null default 'General',
  available boolean not null default true,
  stock_qty integer,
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

-- 4. Tracked Buyer Carts (no buyer email collected)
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
  status text not null default 'active' check (status in ('active', 'sent', 'completed', 'cleared', 'cancelled')),
  last_action text not null default '',
  activity_log jsonb not null default '[]'::jsonb,
  unread boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Analytics Events (tracks visits, product views, Chat to Buy clicks & approximate location)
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

-- 5b. Push Subscriptions (Web Push VAPID & Capacitor FCM/APNs mobile device tokens)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  store_username text not null,
  platform text not null check (platform in ('web', 'android', 'ios')),
  endpoint text not null unique,
  subscription_json jsonb,
  device_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Seller Subscriptions (synced with Paddle Billing: Pro Monthly & Pro Plus Yearly)
-- Pro (Monthly):     pri_01manc3wz3x91kj6j77jpkvdjv
-- Pro Plus (Yearly): pri_01manc65r8rj88zexvkmzf0tsk
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique,
  auth_user_id uuid references auth.users(id) on delete set null,
  email text,
  plan_id text not null default 'FREE_TRIAL' check (plan_id in ('FREE_TRIAL', 'MONTHLY', 'YEARLY')),
  plan_name text not null default 'STARTER TRIAL',
  price numeric(12, 2) not null default 0,
  status text not null default 'trial' check (status in ('trial', 'trialing', 'active', 'pending_payment', 'past_due', 'canceled', 'cancelled')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  paddle_customer_id text,
  paddle_subscription_id text,
  paddle_price_id text,
  paddle_transaction_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.stores enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.tracked_carts enable row level security;
alter table public.analytics_events enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.subscriptions enable row level security;

-- Public read access for published storefronts
create policy "Public can read published stores"
  on public.stores for select
  using (is_published = true or auth.uid() = owner_id);

create policy "Owners manage their own stores"
  on public.stores for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Public can read categories of published stores"
  on public.categories for select
  using (exists (
    select 1 from public.stores s
    where s.id = categories.store_id and (s.is_published = true or s.owner_id = auth.uid())
  ));

create policy "Owners manage their own categories"
  on public.categories for all
  using (exists (
    select 1 from public.stores s
    where s.id = categories.store_id and s.owner_id = auth.uid()
  ));

create policy "Public can read products of published stores"
  on public.products for select
  using (exists (
    select 1 from public.stores s
    where s.id = products.store_id and (s.is_published = true or s.owner_id = auth.uid())
  ));

create policy "Owners manage their own products"
  on public.products for all
  using (exists (
    select 1 from public.stores s
    where s.id = products.store_id and s.owner_id = auth.uid()
  ));

-- Buyers can create/update their own cart sessions on published stores; owners can read/update all
create policy "Buyers can upsert cart sessions"
  on public.tracked_carts for insert
  with check (exists (
    select 1 from public.stores s
    where s.id = tracked_carts.store_id and s.is_published = true
  ));

create policy "Owners manage their store carts"
  on public.tracked_carts for all
  using (exists (
    select 1 from public.stores s
    where s.id = tracked_carts.store_id and s.owner_id = auth.uid()
  ));

create policy "Public can insert analytics events"
  on public.analytics_events for insert
  with check (exists (
    select 1 from public.stores s
    where s.id = analytics_events.store_id and s.is_published = true
  ));

create policy "Owners read their own analytics"
  on public.analytics_events for select
  using (exists (
    select 1 from public.stores s
    where s.id = analytics_events.store_id and s.owner_id = auth.uid()
  ));

create policy "Owners manage their push subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Owners read their own subscription"
  on public.subscriptions for select
  using (auth.uid() = auth_user_id);
