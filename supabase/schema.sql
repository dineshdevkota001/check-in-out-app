-- =============================================================
-- Home Check-In/Out — Supabase schema
-- Run this in the Supabase SQL editor on a fresh project.
-- =============================================================

create extension if not exists "pgcrypto";

-- ---------- Tables -------------------------------------------------

create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,
  name        text,
  created_at  timestamptz not null default now()
);

-- A "member" is one named person inside a room. `username` is the
-- per-room unique handle, so the same display name can appear twice
-- with different usernames (used to distinguish multiple devices /
-- people with the same first name).
create table if not exists public.members (
  id                  uuid primary key default gen_random_uuid(),
  room_id             uuid not null references public.rooms(id) on delete cascade,
  username            text not null,
  display_name        text not null,
  status              text not null default 'in'
                        check (status in ('in', 'out', 'away')),
  status_description  text,
  status_until        timestamptz,
  updated_at          timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  unique (room_id, username)
);

-- Planned upcoming statuses ("I'll be out tomorrow", "not coming
-- back on Friday", etc). One row per (member, date).
create table if not exists public.planned_statuses (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.members(id) on delete cascade,
  date         date not null,
  status       text not null check (status in ('out', 'away')),
  description  text,
  created_at   timestamptz not null default now(),
  unique (member_id, date)
);

create index if not exists members_room_idx          on public.members(room_id);
create index if not exists planned_statuses_mem_idx  on public.planned_statuses(member_id);
create index if not exists planned_statuses_date_idx on public.planned_statuses(date);

-- ---------- Realtime ----------------------------------------------

alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.members;
alter publication supabase_realtime add table public.planned_statuses;

-- ---------- Row level security ------------------------------------
-- This app has no auth: identity is just (room code + username) the
-- client remembers in localStorage. We keep RLS on but allow anon
-- read/write to all three tables. If you want to lock things down
-- later, add a join policy that checks the room code.

alter table public.rooms             enable row level security;
alter table public.members           enable row level security;
alter table public.planned_statuses  enable row level security;

drop policy if exists "rooms anon all"            on public.rooms;
drop policy if exists "members anon all"          on public.members;
drop policy if exists "planned_statuses anon all" on public.planned_statuses;

create policy "rooms anon all"
  on public.rooms for all
  using (true) with check (true);

create policy "members anon all"
  on public.members for all
  using (true) with check (true);

create policy "planned_statuses anon all"
  on public.planned_statuses for all
  using (true) with check (true);
