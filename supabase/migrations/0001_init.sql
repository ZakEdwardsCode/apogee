-- Apogee: accounts, saved rockets, launches and progress.
-- Every table belongs to one player; row level security keeps it that way.

-- ---------- helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Stops one account from filling the database. Rows that already exist can always be updated.
create or replace function public.enforce_row_limit() returns trigger
language plpgsql set search_path = '' as $$
declare
  held bigint;
  present boolean;
begin
  execute format('select exists (select 1 from %I.%I where user_id = $1 and id = $2)', tg_table_schema, tg_table_name)
    into present using new.user_id, new.id;
  if present then return new; end if;
  execute format('select count(*) from %I.%I where user_id = $1', tg_table_schema, tg_table_name)
    into held using new.user_id;
  if held >= tg_argv[0]::bigint then
    raise exception 'Limit of % saved % reached', tg_argv[0], tg_table_name using errcode = '23514';
  end if;
  return new;
end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Pilot' check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'name'), 40), ''), 'Pilot'))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- designs ----------
create table public.designs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(name) <= 80),
  design jsonb not null check (jsonb_typeof(design) = 'object' and octet_length(design::text) <= 32768),
  edited_at timestamptz not null,                    -- the player's clock; decides which copy is newer
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index designs_user_edited_idx on public.designs (user_id, edited_at desc);

-- ---------- flights ----------
create table public.flights (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  flown_at timestamptz not null,
  rocket_name text not null check (char_length(rocket_name) <= 80),
  site text not null check (site in ('coast', 'desert', 'alpine', 'moon', 'mars')),
  outcome text not null check (outcome in ('landed', 'hardLanding', 'crashed', 'shredded', 'motorBurst', 'padFailure', 'escaped')),
  mission_id text check (char_length(mission_id) <= 60),
  apogee double precision,
  max_speed double precision,
  max_mach double precision,
  flight_time double precision,
  landing_speed double precision,
  drift double precision,
  design jsonb not null check (jsonb_typeof(design) = 'object' and octet_length(design::text) <= 32768),
  launch jsonb not null check (jsonb_typeof(launch) = 'object' and octet_length(launch::text) <= 4096),
  summary jsonb not null check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 4096),
  events jsonb not null default '[]' check (jsonb_typeof(events) = 'array' and octet_length(events::text) <= 65536),
  spark jsonb not null default '[]' check (jsonb_typeof(spark) = 'array' and octet_length(spark::text) <= 2048),
  thumbnail text check (octet_length(thumbnail) <= 65536 and thumbnail like 'data:image/%'),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index flights_user_flown_idx on public.flights (user_id, flown_at desc);
create index flights_user_apogee_idx on public.flights (user_id, apogee desc nulls last);

-- Compressed samples live apart, so listing flights never touches them.
create table public.flight_telemetry (
  user_id uuid not null default auth.uid(),
  flight_id uuid not null,
  data text not null check (octet_length(data) <= 4194304 and left(data, 3) in ('z1:', 'r1:')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, flight_id),
  foreign key (user_id, flight_id) references public.flights (user_id, id) on delete cascade
);
alter table public.flight_telemetry alter column data set storage external; -- already compressed

-- ---------- progress ----------
create table public.progress (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  missions jsonb not null default '{}' check (jsonb_typeof(missions) = 'object' and octet_length(missions::text) <= 32768),
  seen_equations text[] not null default '{}' check (cardinality(seen_equations) <= 500 and octet_length(array_to_json(seen_equations)::text) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- triggers ----------
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger designs_updated_at before update on public.designs for each row execute function public.set_updated_at();
create trigger flights_updated_at before update on public.flights for each row execute function public.set_updated_at();
create trigger flight_telemetry_updated_at before update on public.flight_telemetry for each row execute function public.set_updated_at();
create trigger progress_updated_at before update on public.progress for each row execute function public.set_updated_at();
create trigger designs_limit before insert on public.designs for each row execute function public.enforce_row_limit('500');
create trigger flights_limit before insert on public.flights for each row execute function public.enforce_row_limit('3000');

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.designs enable row level security;
alter table public.flights enable row level security;
alter table public.flight_telemetry enable row level security;
alter table public.progress enable row level security;

create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['designs', 'flights', 'flight_telemetry', 'progress'] loop
    execute format('create policy "read own" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "add own" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "change own" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "delete own" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- ---------- sign-up throttle (used only by the signup Edge Function) ----------
create table public.signup_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) <= 64),
  at timestamptz not null default now()
);
create index signup_attempts_ip_idx on public.signup_attempts (ip_hash, at desc);
create index signup_attempts_at_idx on public.signup_attempts (at);
alter table public.signup_attempts enable row level security;
create policy "no direct access" on public.signup_attempts for all to anon, authenticated using (false) with check (false);

-- Records one attempt and says whether it may go ahead.
create or replace function public.signup_allowed(p_ip_hash text, p_per_ip int default 8, p_everyone int default 300) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  from_ip int;
  from_all int;
begin
  perform pg_advisory_xact_lock(hashtextextended('apogee.signup', 0)); -- so parallel requests cannot slip past
  delete from public.signup_attempts where at < now() - interval '1 day';
  select count(*) filter (where ip_hash = p_ip_hash), count(*) into from_ip, from_all
    from public.signup_attempts where at > now() - interval '1 hour';
  if from_ip >= p_per_ip or from_all >= p_everyone then return false; end if;
  insert into public.signup_attempts (ip_hash) values (p_ip_hash);
  return true;
end $$;

-- ---------- grants ----------
revoke all on public.profiles, public.designs, public.flights, public.flight_telemetry, public.progress, public.signup_attempts from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;
grant select, insert, update, delete on public.designs, public.flights, public.flight_telemetry, public.progress to authenticated;

revoke execute on function public.signup_allowed(text, int, int) from public, anon, authenticated;
grant execute on function public.signup_allowed(text, int, int) to service_role;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.enforce_row_limit() from public, anon, authenticated;
