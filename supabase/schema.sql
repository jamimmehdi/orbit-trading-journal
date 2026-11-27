-- Orbit journal schema. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Every table is locked to its owner with row-level security.

create table if not exists public.accounts (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,                         -- platform account id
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
  enabled boolean not null default false,   -- true once you add the account to Orbit (Settings). Everything is stored; only enabled accounts are shown.
  group_id text,                            -- challenge attempt id shared by linked phases (Phase 1 -> Phase 2), when the platform provides one
  note text,
  last_sync timestamptz,
  primary key (user_id, id)
);
-- If you created the tables before this column existed, run this once:
alter table public.accounts add column if not exists enabled boolean not null default false;
alter table public.accounts add column if not exists group_id text;

create table if not exists public.trades (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,                         -- platform position id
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
  -- journal fields (written by the app, never overwritten by the extension)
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

create table if not exists public.journal_days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id text not null default '',      -- journal entries belong to one account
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
-- If journal_days existed before journal entries were per account, run this once:
--   alter table public.journal_days add column if not exists account_id text not null default '';
--   alter table public.journal_days drop constraint if exists journal_days_pkey;
--   alter table public.journal_days add primary key (user_id, account_id, date);

alter table public.accounts enable row level security;
alter table public.trades enable row level security;
alter table public.journal_days enable row level security;

do $$
declare t text;
begin
  foreach t in array array['accounts','trades','journal_days'] loop
    execute format('create policy "own %1$s select" on public.%1$s for select using (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s insert" on public.%1$s for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s update" on public.%1$s for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "own %1$s delete" on public.%1$s for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Private bucket for trade screenshots (files live under <user id>/...)
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false) on conflict (id) do nothing;
create policy "own screenshots select" on storage.objects for select
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own screenshots insert" on storage.objects for insert
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own screenshots delete" on storage.objects for delete
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
