-- Fresh-project migration. Existing RoadTrip tables are deliberately untouched.
-- A trip is one versioned aggregate: the route, membership and ledger commit together.
create table public.tripsplit_trips (
  id uuid primary key,
  pin text not null unique check (pin ~ '^[0-9]{6}$'),
  version integer not null check (version > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  updated_at timestamptz not null default now(),
  check (document->>'id' = id::text),
  check ((document->>'version')::integer = version)
);
create table public.tripsplit_access (
  trip_id uuid not null references public.tripsplit_trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_id text not null,
  primary key (trip_id, user_id)
);
create index tripsplit_access_user on public.tripsplit_access(user_id);
create table public.tripsplit_join_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null
);
alter table public.tripsplit_trips enable row level security;
alter table public.tripsplit_access enable row level security;
alter table public.tripsplit_join_attempts enable row level security;
create policy "members read their trip" on public.tripsplit_trips for select to authenticated
  using (exists (select 1 from public.tripsplit_access a where a.trip_id = id and a.user_id = (select auth.uid())));
create policy "users read their access" on public.tripsplit_access for select to authenticated
  using (user_id = (select auth.uid()));
-- No public INSERT/UPDATE/DELETE policy: all writes pass the Edge Function rules.
revoke all on public.tripsplit_trips, public.tripsplit_access, public.tripsplit_join_attempts from anon, authenticated;
grant select on public.tripsplit_trips, public.tripsplit_access to authenticated;
grant all on public.tripsplit_trips, public.tripsplit_access, public.tripsplit_join_attempts to service_role;

create function public.tripsplit_commit(p_document jsonb, p_expected_version integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := (p_document->>'id')::uuid; v_member jsonb; v_updated integer;
begin
  if p_expected_version = 0 then
    insert into public.tripsplit_trips(id, pin, version, document)
      values(v_id, p_document->>'pin', (p_document->>'version')::integer, p_document)
      on conflict do nothing;
  else
    update public.tripsplit_trips set version = (p_document->>'version')::integer,
      document = p_document, updated_at = now()
      where id = v_id and version = p_expected_version;
  end if;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then return false; end if;
  for v_member in select value from jsonb_array_elements(p_document->'members') loop
    if v_member->>'userId' is not null then
      insert into public.tripsplit_access(trip_id, user_id, member_id)
        values(v_id, (v_member->>'userId')::uuid, v_member->>'id')
        on conflict(trip_id, user_id) do update set member_id = excluded.member_id;
    end if;
  end loop;
  return true;
end $$;
revoke all on function public.tripsplit_commit(jsonb, integer) from public, anon, authenticated;
grant execute on function public.tripsplit_commit(jsonb, integer) to service_role;

create function public.tripsplit_check_join_limit(p_user_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_attempts integer;
begin
  insert into public.tripsplit_join_attempts(user_id, window_start, attempts) values(p_user_id, now(), 1)
  on conflict(user_id) do update set
    attempts = case when public.tripsplit_join_attempts.window_start < now() - interval '5 minutes' then 1 else public.tripsplit_join_attempts.attempts + 1 end,
    window_start = case when public.tripsplit_join_attempts.window_start < now() - interval '5 minutes' then now() else public.tripsplit_join_attempts.window_start end
  returning attempts into v_attempts;
  return v_attempts <= 30;
end $$;
revoke all on function public.tripsplit_check_join_limit(uuid) from public, anon, authenticated;
grant execute on function public.tripsplit_check_join_limit(uuid) to service_role;
-- Realtime uses RLS. Reconnect refetch and polling are also implemented in the client.
do $$ begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.tripsplit_trips;
  end if;
end $$;
