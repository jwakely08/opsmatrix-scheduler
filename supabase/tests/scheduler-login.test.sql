-- OpsMatrix — the scheduler login (migration 0007)
-- ============================================================================
-- Proves, against the real migrations (0001–0007), that a supervisor — the
-- SCHEDULER login — can save rooms, schedules and routes but can never write
-- Scope, the floor plans, the Calibration Editor's drafts or the room-name
-- dictionary: not through push_workspace, not by writing the rows directly,
-- not mixed in with a store they ARE allowed to write. The admin still writes
-- everything. Same scratch-database setup as rls-isolation.test.sql (NEVER
-- against production):
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/scheduler-login.test.sql
--
-- Everything happens inside one transaction that is rolled back at the end.
-- ============================================================================

begin;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'rls_test_user') then
    create role rls_test_user login;
  end if;
end $$;
grant usage on schema public to rls_test_user;
grant usage on schema auth to rls_test_user; -- as Supabase grants signed-in users
grant select, insert, update, delete on all tables in schema public to rls_test_user;
grant execute on all functions in schema public to rls_test_user;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2');
insert into public.organizations (id, name) values
  ('10000000-0000-0000-0000-0000000000aa', 'Org A');
insert into public.profiles (user_id, organization_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000aa', 'director',   'Josh'),
  ('00000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000aa', 'supervisor', 'Partner');

set role rls_test_user;

do $$
declare rev bigint; txt text; k text; n int;
begin
  -- 1. the admin saves everything, protected stores included
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
  rev := public.push_workspace(0, jsonb_build_object(
    'opsmatrix_v7', '{"rooms":1}', 'opsmatrix_fusion_rules', '{"scope":1}', 'opsmatrix_v7_plans', '[1]',
    'opsmatrix_fusion_planstudio', '{"d":1}', 'opsmatrix_fusion_aliases', '{"a":1}', 'opsmatrix_fusion_routes', '{"r":1}'));
  if rev <> 1 then raise exception 'FAIL 1: the admin''s save returned %', rev; end if;

  -- 2. the scheduler saves rooms, routes, floor care, non-space tasks
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a2', false);
  rev := public.push_workspace(1, jsonb_build_object(
    'opsmatrix_v7', '{"rooms":2}', 'opsmatrix_fusion_routes', '{"r":2}',
    'opsmatrix_fusion_floorcare', '{"f":2}', 'opsmatrix_fusion_nonspace', '[2]'));
  if rev <> 2 then raise exception 'FAIL 2: the scheduler''s save returned %', rev; end if;
  select content into txt from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"rooms":2}' then raise exception 'FAIL 2: rooms are %', txt; end if;

  -- 3. the scheduler cannot save any protected store — and a refused save writes nothing, moves nothing
  foreach k in array array['opsmatrix_fusion_rules','opsmatrix_v7_plans','opsmatrix_fusion_planstudio','opsmatrix_fusion_aliases'] loop
    begin
      rev := public.push_workspace(2, jsonb_build_object(k, '"scheduler was here"'));
      raise exception 'FAIL 3: the scheduler saved % (rev %)', k, rev;
    exception when others then
      if sqlerrm like 'FAIL 3%' then raise; end if;
    end;
  end loop;

  -- 4. …not even tucked in beside a store they may write: the whole save is refused
  begin
    rev := public.push_workspace(2, jsonb_build_object('opsmatrix_v7', '{"rooms":"sneaky"}', 'opsmatrix_fusion_rules', '{"scope":"sneaky"}'));
    raise exception 'FAIL 4: a mixed save went in (rev %)', rev;
  exception when others then
    if sqlerrm like 'FAIL 4%' then raise; end if;
  end;
  select content into txt from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"rooms":2}' then raise exception 'FAIL 4: a refused save still wrote rooms: %', txt; end if;
  select content into txt from public.workspaces where key = 'opsmatrix_fusion_rules';
  if txt <> '{"scope":1}' then raise exception 'FAIL 4: Scope changed: %', txt; end if;
  select state_rev into rev from public.organizations where id = public.current_org_id();
  if rev <> 2 then raise exception 'FAIL 4: a refused save moved the rev to %', rev; end if;

  -- 5. writing the rows directly: a protected one changes nothing, an allowed one works
  update public.workspaces set content = '"direct"', updated_by = auth.uid() where key = 'opsmatrix_fusion_rules';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 5: the scheduler updated Scope directly (% rows)', n; end if;
  update public.workspaces set content = '"direct"', updated_by = auth.uid() where key = 'opsmatrix_v7_plans';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 5: the scheduler updated the floor plans directly (% rows)', n; end if;
  update public.workspaces set content = '{"rooms":3}', updated_by = auth.uid() where key = 'opsmatrix_v7';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL 5: the scheduler could not update rooms directly (% rows)', n; end if;

  -- 6. the scheduler cannot delete a store's row either (only the admin can)
  delete from public.workspaces where key = 'opsmatrix_v7_plans';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 6: the scheduler deleted the floor plans row'; end if;

  -- 7. the admin still changes Scope and the plans after all that
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
  rev := public.push_workspace(2, jsonb_build_object('opsmatrix_fusion_rules', '{"scope":2}', 'opsmatrix_v7_plans', '[2]'));
  if rev <> 3 then raise exception 'FAIL 7: the admin''s later save returned %', rev; end if;
  select content into txt from public.workspaces where key = 'opsmatrix_fusion_rules';
  if txt <> '{"scope":2}' then raise exception 'FAIL 7: Scope is %', txt; end if;

  raise notice 'scheduler login: all 7 checks passed';
end $$;

reset role;
rollback;
