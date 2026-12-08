-- Apply as the schema owner after provisioning a LOGIN named tripsplit_app.
-- Set its generated password separately; never put a password in this file.
-- This role is for the trusted Next.js server only. Browser roles keep no access.
grant connect on database postgres to tripsplit_app;
grant usage on schema public to tripsplit_app;
grant select, insert, update, delete on table
  public.trips, public.trip_members, public.stops, public.expenses,
  public.expense_participants, public.activity to tripsplit_app;
do $$
declare table_name text;
begin
  foreach table_name in array array['trips','trip_members','stops','expenses','expense_participants','activity'] loop
    execute format('drop policy if exists server_runtime on public.%I', table_name);
    execute format('create policy server_runtime on public.%I for all to tripsplit_app using (true) with check (true)', table_name);
  end loop;
end $$;
