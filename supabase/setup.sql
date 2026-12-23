-- Orbit journal: complete database setup.
-- Run once in Supabase: SQL Editor -> New query -> paste this whole file -> Run.
-- It is safe to run again any time (for example after updating Orbit): it only adds what is missing.
-- Every table is locked to its owner with row-level security.

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
create table if not exists public.accounts (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,                         -- trading account number (login)
  login text,
  nickname text,
  challenge text,
  phase int default 1,
  phases int default 1,
  status text not null default 'active' check (status in ('active','passed','failed','funded')),
  status_detail text,
  balance numeric default 0,
  initial_balance numeric default 0,
  currency text default 'USD',
  profit_target numeric,
  daily_drawdown_left numeric,
  max_drawdown_left numeric,
  max_drawdown_buffer numeric,
  started_at date,
  archived boolean not null default false,
  enabled boolean not null default true,
  group_id text,                            -- shared by linked phases of one challenge (Phase 1 -> Phase 2)
  note text,
  last_sync timestamptz,
  primary key (user_id, id)
);
-- columns added in later versions (no-ops on a fresh database)
alter table public.accounts add column if not exists enabled boolean not null default true;
alter table public.accounts add column if not exists group_id text;
alter table public.accounts add column if not exists rule_target_pct numeric;   -- profit target, % of the starting balance
alter table public.accounts add column if not exists rule_daily_pct numeric;    -- max daily loss, % of the starting balance
alter table public.accounts add column if not exists rule_max_pct numeric;      -- max total loss, % of the starting balance
alter table public.accounts add column if not exists token_expires_at timestamptz; -- when the API token stops working
alter table public.accounts add column if not exists token_status text not null default 'ok'; -- 'ok' or 'invalid'

-- drawdown guard
alter table public.accounts add column if not exists rule_max_type text;        -- 'static' | 'trailing_lock' | 'trailing'
alter table public.accounts add column if not exists rule_daily_basis text;     -- 'day' (day-start value) | 'initial'
alter table public.accounts add column if not exists rule_reset_time text;      -- daily reset, HH:MM
alter table public.accounts add column if not exists rule_reset_tz text;        -- time zone of the reset, e.g. America/New_York
alter table public.accounts add column if not exists rule_caution_pct numeric;  -- zone thresholds: % of the limit left
alter table public.accounts add column if not exists rule_danger_pct numeric;
alter table public.accounts add column if not exists rule_float_pct numeric;    -- max open loss, % of the starting balance
alter table public.accounts add column if not exists day_start_value numeric;   -- copied from the firm dashboard, valid for one day
alter table public.accounts add column if not exists day_start_at timestamptz;
alter table public.accounts add column if not exists equity numeric;            -- at the last sync
alter table public.accounts add column if not exists peak_equity numeric;       -- highest equity seen, for trailing limits

-- ---------------------------------------------------------------------------
-- Trades
-- ---------------------------------------------------------------------------
create table if not exists public.trades (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,                         -- <account>-<position id>
  account_id text not null,
  symbol text not null,
  side text check (side in ('BUY','SELL')),
  volume numeric,
  open_time timestamptz,
  close_time timestamptz,
  open_price numeric,
  close_price numeric,
  sl numeric,
  tp numeric,
  commission numeric default 0,
  swap numeric default 0,
  profit numeric default 0,
  net numeric default 0,
  reason text default 'OTHER',
  -- journal fields (written by the app, never overwritten by sync)
  tags text[] default '{}',
  notes text default '',
  review text default '',
  emotion int check (emotion between 1 and 5),
  followed_plan text check (followed_plan in ('yes','partly','no')),
  mistake text,
  chart_link text default '',
  created_at timestamptz default now(),
  primary key (user_id, id),
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete cascade
);
create index if not exists trades_user_close_idx on public.trades (user_id, close_time desc);

-- ---------------------------------------------------------------------------
-- Daily journal (one entry per account per day)
-- ---------------------------------------------------------------------------
create table if not exists public.journal_days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id text not null default '',
  date date not null,
  plan text default '',
  review text default '',
  improve text default '',
  mood int check (mood between 1 and 5),
  max_loss text default '',
  max_trades text default '',
  rules jsonb default '[]',
  primary key (user_id, account_id, date)
);

-- ---------------------------------------------------------------------------
-- Match-Trader API tokens (one read-only token per trading account, stored encrypted).
-- RLS is ON and there are NO policies, so the browser can never read or write this table.
-- Only the `mt-sync` edge function (service role, server side) touches it.
-- ---------------------------------------------------------------------------
create table if not exists public.account_tokens (
  user_id uuid not null references auth.users on delete cascade,
  account_id text not null,
  token text not null,
  created_at timestamptz default now(),
  primary key (user_id, account_id),
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Row-level security: every row belongs to the signed-in user who created it
-- ---------------------------------------------------------------------------
alter table public.accounts enable row level security;
alter table public.trades enable row level security;
alter table public.journal_days enable row level security;
alter table public.account_tokens enable row level security;

do $$
declare t text;
begin
  foreach t in array array['accounts','trades','journal_days'] loop
    execute format('drop policy if exists "own %1$s select" on public.%1$s', t);
    execute format('drop policy if exists "own %1$s insert" on public.%1$s', t);
    execute format('drop policy if exists "own %1$s update" on public.%1$s', t);
    execute format('drop policy if exists "own %1$s delete" on public.%1$s', t);
    execute format('create policy "own %1$s select" on public.%1$s for select using (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s insert" on public.%1$s for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s update" on public.%1$s for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s delete" on public.%1$s for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Private bucket for trade screenshots (files live under <user id>/...)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false) on conflict (id) do nothing;
drop policy if exists "own screenshots select" on storage.objects;
drop policy if exists "own screenshots insert" on storage.objects;
drop policy if exists "own screenshots delete" on storage.objects;
create policy "own screenshots select" on storage.objects for select
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own screenshots insert" on storage.objects for insert
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own screenshots delete" on storage.objects for delete
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
