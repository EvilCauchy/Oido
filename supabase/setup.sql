-- Oído: database setup for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, and press Run.
-- It is safe to run again: it only creates what is missing and replaces the rules.
--
-- Who can see what:
--   * each person reads and writes only their own progress
--   * an "admin" (the teacher) can also read everyone's progress, reply to notes and send a startup message
--   * nobody can make themselves admin from the app

-- ---------------------------------------------------------------------------
-- Profiles: one row per user, created automatically when a user is added.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  role text not null default 'learner' check (role in ('learner', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users created before this script ran.
insert into public.profiles (id, display_name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Card states: the scheduling state of each item, per skill (read / listen).
-- ---------------------------------------------------------------------------
create table if not exists public.card_states (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null,
  skill text not null check (skill in ('read', 'listen')),
  state jsonb not null,
  updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, item_id, skill)
);

create index if not exists card_states_synced on public.card_states (user_id, synced_at);

-- synced_at always uses the server clock, so devices with a wrong clock can't hide changes.
create or replace function public.touch_synced_at()
returns trigger
language plpgsql
as $$
begin
  new.synced_at := now();
  return new;
end;
$$;

drop trigger if exists card_states_touch on public.card_states;
create trigger card_states_touch
  before insert or update on public.card_states
  for each row execute function public.touch_synced_at();

-- ---------------------------------------------------------------------------
-- Events: an append-only log of every review, order and choice.
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ts timestamptz not null,
  kind text not null,
  item_id text,
  skill text,
  data jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists events_user_ts on public.events (user_id, ts);
create index if not exists events_user_received on public.events (user_id, received_at);

drop trigger if exists events_received on public.events;
create or replace function public.set_received_at()
returns trigger
language plpgsql
as $$
begin
  new.received_at := now();
  return new;
end;
$$;
create trigger events_received
  before insert on public.events
  for each row execute function public.set_received_at();

-- ---------------------------------------------------------------------------
-- Notes: things she heard and didn't get (kind 'heard') and things she wants
-- to learn (kind 'request'), with the teacher's reply.
-- ---------------------------------------------------------------------------
create table if not exists public.captures (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'heard' check (kind in ('heard', 'request')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  text text not null check (length(text) between 1 and 2000),
  context text,
  guess text,
  status text not null default 'new' check (status in ('new', 'added', 'dismissed')),
  admin_note text
);

-- For databases set up before notes had a kind.
alter table public.captures add column if not exists kind text not null default 'heard'
  check (kind in ('heard', 'request'));

create index if not exists captures_user on public.captures (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Startup messages (added 16 Dec): the teacher writes one, and she sees it at the
-- top of Today the first time she opens the app after that; then seen_at is set.
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  from_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  text text not null check (length(text) between 1 and 2000),
  seen_at timestamptz
);

create index if not exists messages_user on public.messages (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Keep-alive: a tiny query the scheduled GitHub workflow calls, so the free
-- project isn't paused during a quiet week.
-- ---------------------------------------------------------------------------
create or replace function public.ping()
returns timestamptz
language sql
stable
as $$
  select now();
$$;

-- ---------------------------------------------------------------------------
-- Access rules (row-level security).
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.card_states enable row level security;
alter table public.events enable row level security;
alter table public.captures enable row level security;
alter table public.messages enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles update own name" on public.profiles;
create policy "profiles update own name" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "cards read" on public.card_states;
create policy "cards read" on public.card_states
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "cards insert own" on public.card_states;
create policy "cards insert own" on public.card_states
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "cards update own" on public.card_states;
create policy "cards update own" on public.card_states
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "cards delete own" on public.card_states;
create policy "cards delete own" on public.card_states
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "events read" on public.events;
create policy "events read" on public.events
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "events insert own" on public.events;
create policy "events insert own" on public.events
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "captures read" on public.captures;
create policy "captures read" on public.captures
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "captures insert own" on public.captures;
create policy "captures insert own" on public.captures
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "captures teacher reply" on public.captures;
create policy "captures teacher reply" on public.captures
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "messages read" on public.messages;
create policy "messages read" on public.messages
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "messages teacher send" on public.messages;
create policy "messages teacher send" on public.messages
  for insert to authenticated
  with check (public.is_admin() and from_id = auth.uid());

drop policy if exists "messages teacher delete" on public.messages;
create policy "messages teacher delete" on public.messages
  for delete to authenticated
  using (public.is_admin());

-- She can only mark her own messages as seen (the grant below allows seen_at alone).
drop policy if exists "messages mark seen" on public.messages;
create policy "messages mark seen" on public.messages
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Table privileges. Row-level security above still decides which rows.
grant usage on schema public to anon, authenticated;
revoke all on public.profiles, public.card_states, public.events, public.captures, public.messages from anon;
grant select on public.profiles to authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.card_states to authenticated;
grant select, insert on public.events to authenticated;
revoke update, delete on public.events from authenticated;
grant select, insert on public.captures to authenticated;
revoke update on public.captures from authenticated;
grant update (status, admin_note, updated_at) on public.captures to authenticated;
grant select, insert, delete on public.messages to authenticated;
revoke update on public.messages from authenticated;
grant update (seen_at) on public.messages to authenticated;
grant execute on function public.ping() to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Make the new tables visible to the app's API straight away.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- LAST STEP, after you've created both users under Authentication > Users:
-- replace the emails below with the real ones, select these lines, and run them.
-- ---------------------------------------------------------------------------
-- update public.profiles set role = 'admin', display_name = 'YourName'
--   where id = (select id from auth.users where email = 'your@email.com');
-- update public.profiles set display_name = 'HerName'
--   where id = (select id from auth.users where email = 'her@email.com');
