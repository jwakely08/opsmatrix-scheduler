-- OpsMatrix — push_workspace test (two devices saving at once)
-- ============================================================================
-- Proves, against the real migrations (0001–0006), that a save is all-or-
-- nothing: a device whose copy is out of date writes NOTHING and is told so,
-- a view-only account cannot write, and one organization can never write into
-- another. Run it against a scratch database with the same auth stub as
-- rls-isolation.test.sql (NEVER against production):
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/push-workspace.test.sql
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
grant select, insert, update, delete on all tables in schema public to rls_test_user;
grant execute on all functions in schema public to rls_test_user;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000b1');
insert into public.organizations (id, name) values
  ('10000000-0000-0000-0000-0000000000aa', 'Org A'),
  ('20000000-0000-0000-0000-0000000000bb', 'Org B');
insert into public.profiles (user_id, organization_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000aa', 'director',   'Josh'),
  ('00000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000aa', 'supervisor', 'Partner'),
  ('00000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-0000000000aa', 'staff',      'Viewer'),
  ('00000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000bb', 'director',   'Other org');
insert into public.workspaces (organization_id, key, content, updated_by) values
  ('20000000-0000-0000-0000-0000000000bb', 'opsmatrix_v7', '{"org":"B"}', '00000000-0000-0000-0000-0000000000b1');

set role rls_test_user;

do $$
declare rev bigint; n int; txt text; who uuid;
begin
  -- 1. Josh (director) saves first: rev 0 → 1, both stores written
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
  rev := public.push_workspace(0, '{"opsmatrix_v7":"{\"rooms\":1}","opsmatrix_fusion_rules":"{\"r\":1}"}'::jsonb);
  if rev <> 1 then raise exception 'FAIL 1: first save returned %', rev; end if;
  select count(*) into n from public.workspaces;
  if n <> 2 then raise exception 'FAIL 1: % rows after the first save', n; end if;

  -- 2. The partner (supervisor), still on rev 0, is refused and NOTHING of theirs is written
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a2', false);
  rev := public.push_workspace(0, '{"opsmatrix_v7":"{\"rooms\":\"stale\"}"}'::jsonb);
  if rev <> -1 then raise exception 'FAIL 2: a stale save returned % (wanted -1)', rev; end if;
  select content into txt from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"rooms":1}' then raise exception 'FAIL 2: a refused save still wrote: %', txt; end if;

  -- 3. …and once up to date (rev 1) the partner's save goes in, under their name
  rev := public.push_workspace(1, '{"opsmatrix_v7":"{\"rooms\":2}"}'::jsonb);
  if rev <> 2 then raise exception 'FAIL 3: the partner''s save returned %', rev; end if;
  select content, updated_by into txt, who from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"rooms":2}' or who <> '00000000-0000-0000-0000-0000000000a2' then
    raise exception 'FAIL 3: content % by %', txt, who;
  end if;
  -- the store the partner did not send is untouched
  select content into txt from public.workspaces where key = 'opsmatrix_fusion_rules';
  if txt <> '{"r":1}' then raise exception 'FAIL 3: an unsent store changed: %', txt; end if;

  -- 4. A view-only account cannot save
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a3', false);
  begin
    rev := public.push_workspace(2, '{"opsmatrix_v7":"{\"rooms\":\"staff\"}"}'::jsonb);
    raise exception 'FAIL 4: a view-only account saved (rev %)', rev;
  exception when others then
    if sqlerrm like 'FAIL 4%' then raise; end if;
  end;

  -- 5. A store name the workspace doesn't know is refused, and the rev does not move
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
  begin
    rev := public.push_workspace(2, '{"not_a_store":"x"}'::jsonb);
    raise exception 'FAIL 5: an unknown store was accepted (rev %)', rev;
  exception when others then
    if sqlerrm like 'FAIL 5%' then raise; end if;
  end;
  select state_rev into rev from public.organizations where id = public.current_org_id();
  if rev <> 2 then raise exception 'FAIL 5: a refused save moved the rev to %', rev; end if;

  -- 6. Org A's saves never touched Org B, and Org B's director saves into Org B only
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000b1', false);
  select content into txt from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"org":"B"}' then raise exception 'FAIL 6: Org B sees %', txt; end if;
  rev := public.push_workspace(0, '{"opsmatrix_v7":"{\"org\":\"B2\"}"}'::jsonb);
  if rev <> 1 then raise exception 'FAIL 6: Org B''s save returned %', rev; end if;
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
  select content into txt from public.workspaces where key = 'opsmatrix_v7';
  if txt <> '{"rooms":2}' then raise exception 'FAIL 6: Org A sees % after Org B saved', txt; end if;

  -- 7. Nobody signed in: refused
  perform set_config('test.uid', '', false);
  begin
    rev := public.push_workspace(2, '{"opsmatrix_v7":"x"}'::jsonb);
    raise exception 'FAIL 7: an anonymous save went in (rev %)', rev;
  exception when others then
    if sqlerrm like 'FAIL 7%' then raise; end if;
  end;

  raise notice 'push_workspace: all 7 checks passed';
end $$;

reset role;
rollback;
