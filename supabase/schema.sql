-- SignalDesk schema for Supabase Postgres
-- Run this in Supabase Dashboard → SQL Editor → New query
--
-- Security:
-- - RLS is enabled on every public table
-- - anon/authenticated have no direct table grants
-- - Browser uses NEXT_PUBLIC_SUPABASE_ANON_KEY only
-- - Express backend uses SUPABASE_SERVICE_ROLE_KEY (server-only)

create extension if not exists "pgcrypto";

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  name text not null,
  watchlist text[] not null default array['B-BTC_USDT','B-ETH_USDT'],
  settings jsonb not null default '{"defaultPair":"B-BTC_USDT","emailAlerts":true,"theme":"dark"}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  symbol text not null,
  pair text not null,
  quantity numeric not null check (quantity >= 0),
  avg_buy_price numeric not null check (avg_buy_price >= 0),
  purchase_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists portfolio_holdings_user_id_idx on public.portfolio_holdings(user_id);

create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  pair text not null,
  current_price numeric not null,
  timeframe text not null,
  signal text not null,
  trend text not null,
  entry_low numeric,
  entry_high numeric,
  target_price numeric,
  stop_loss numeric,
  confidence numeric not null,
  risk text not null,
  bullish_probability numeric not null,
  bearish_probability numeric not null,
  expected_return numeric,
  volatility numeric,
  indicators jsonb not null default '{}'::jsonb,
  reasoning text not null default '',
  model_version text not null,
  data_quality text not null default 'ok',
  predicted_at timestamptz not null,
  horizon_ends_at timestamptz not null,
  settled boolean not null default false,
  outcome jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists predictions_pair_idx on public.predictions(pair);
create index if not exists predictions_settled_horizon_idx on public.predictions(settled, horizon_ends_at);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  type text not null,
  pair text not null,
  symbol text not null,
  threshold numeric,
  active boolean not null default true,
  triggered_at timestamptz,
  last_notified_at timestamptz,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists alerts_user_id_idx on public.alerts(user_id);
create index if not exists alerts_active_idx on public.alerts(active);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  title text not null,
  body text not null,
  read boolean not null default false,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_id_idx on public.notifications(user_id);

-- Backend uses the service role key, so RLS can stay on while service role bypasses it.
alter table public.app_users enable row level security;
alter table public.portfolio_holdings enable row level security;
alter table public.predictions enable row level security;
alter table public.alerts enable row level security;
alter table public.notifications enable row level security;

-- No anon policies: browser never talks to these tables directly.
revoke all on public.app_users from anon, authenticated;
revoke all on public.portfolio_holdings from anon, authenticated;
revoke all on public.predictions from anon, authenticated;
revoke all on public.alerts from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
