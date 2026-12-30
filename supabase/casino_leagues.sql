-- Casino leagues: one row per league (members, nights). Run once in your Supabase project:
-- SQL Editor -> paste -> Run. Free plan is plenty.
create table if not exists public.casino_leagues (
  code       text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Row-level security on, with no policies: nobody can read or write leagues with the public (anon) key.
-- Only the game server, which holds the service-role key, can.
alter table public.casino_leagues enable row level security;
