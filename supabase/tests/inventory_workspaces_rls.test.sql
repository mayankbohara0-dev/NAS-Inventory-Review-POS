-- Run with psql against a disposable Supabase database after applying migrations.
-- Supply two existing auth.users UUIDs:
-- psql "$DATABASE_URL" -v user_a_id=<uuid> -v user_b_id=<uuid> -f supabase/tests/inventory_workspaces_rls.test.sql
\if :{?user_a_id}
\else
  \echo 'Set psql variable user_a_id to an existing auth.users UUID.'
  \quit 2
\endif
\if :{?user_b_id}
\else
  \echo 'Set psql variable user_b_id to a different existing auth.users UUID.'
  \quit 2
\endif

begin;

do $$
begin
  if has_table_privilege('anon', 'public.inventory_workspaces', 'SELECT')
    or has_table_privilege('anon', 'public.inventory_workspaces', 'INSERT')
    or has_table_privilege('anon', 'public.inventory_workspaces', 'UPDATE')
    or has_table_privilege('anon', 'public.inventory_workspaces', 'DELETE') then
    raise exception 'anon has an unexpected workspace grant';
  end if;

  if has_table_privilege('authenticated', 'public.inventory_workspaces', 'DELETE') then
    raise exception 'authenticated can delete workspace rows';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inventory_workspaces'
      and column_name in ('role', 'is_admin', 'balance', 'plan')
  ) then
    raise exception 'unexpected privilege-bearing column found';
  end if;
end;
$$;

select set_config('app.test_user_a_id', :'user_a_id', true);
select set_config('app.test_user_b_id', :'user_b_id', true);

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('app.test_user_a_id'), true);
insert into public.inventory_workspaces (owner, payload)
values (current_setting('app.test_user_a_id')::uuid, '{"rls_test":"a"}'::jsonb)
on conflict (owner) do update set payload = excluded.payload;

select set_config('request.jwt.claim.sub', current_setting('app.test_user_b_id'), true);
insert into public.inventory_workspaces (owner, payload)
values (current_setting('app.test_user_b_id')::uuid, '{"rls_test":"b"}'::jsonb)
on conflict (owner) do update set payload = excluded.payload;

do $$
declare
  visible_rows integer;
  changed_rows integer;
begin
  select count(*) into visible_rows
  from public.inventory_workspaces
  where owner = current_setting('app.test_user_a_id')::uuid;
  if visible_rows <> 0 then
    raise exception 'user B can read user A workspace';
  end if;

  update public.inventory_workspaces
  set payload = '{"rls_test":"tampered"}'::jsonb
  where owner = current_setting('app.test_user_a_id')::uuid;
  get diagnostics changed_rows = row_count;
  if changed_rows <> 0 then
    raise exception 'user B can update user A workspace';
  end if;

  begin
    insert into public.inventory_workspaces (owner, payload)
    values (current_setting('app.test_user_a_id')::uuid, '{}'::jsonb);
    raise exception 'user B inserted a row owned by user A';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.inventory_workspaces
    set owner = current_setting('app.test_user_a_id')::uuid
    where owner = current_setting('app.test_user_b_id')::uuid;
    raise exception 'user B changed workspace ownership';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.inventory_workspaces
    set payload = jsonb_build_object(
      'data', jsonb_build_object(
        'sales', (select jsonb_agg('{}'::jsonb) from generate_series(1, 5001)),
        'stock', '[]'::jsonb,
        'deliveries', '[]'::jsonb
      ),
      'reviews', '{}'::jsonb,
      'threshold', 8
    )
    where owner = current_setting('app.test_user_b_id')::uuid;
    raise exception 'oversized workspace source was accepted';
  exception when check_violation then
    null;
  end;
end;
$$;

rollback;
