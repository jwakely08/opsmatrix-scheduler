-- 0007: the scheduler login (2026-12-07)
-- ============================================================================
-- Josh: "I want my login to have the admin access, and the second login to
-- have just scheduling access. Can't change any of the scope or the admin
-- settings… can't delete buildings or floor plans or anything."
--
-- The roles themselves do not change — no new role, no constraint to alter:
--     director   = Admin       everything
--     supervisor = Scheduler   rooms, schedules and routes
--     staff      = View only
-- What changes is WHICH STORES a supervisor may write. Until now a supervisor
-- could write every workspace store. From here on a supervisor can no longer
-- write the four that hold Scope and the floor plans:
--     opsmatrix_fusion_rules       Scope (rates, tasks, room types, breaks)
--     opsmatrix_v7_plans           the floor plans
--     opsmatrix_fusion_planstudio  the Calibration Editor's drafts
--     opsmatrix_fusion_aliases     the room-name dictionary
-- The app already never sends these from a scheduler's device
-- (src/pro/roleGuard.ts) and its screens leave the controls out
-- (src/pro/accountRole.ts); this makes the database refuse them too, so the
-- rule holds even against a device that ignores the app.
--
-- Inside the main store (opsmatrix_v7: rooms, schedules, people, settings) the
-- finer rules — no deleting rooms, no changing shifts or settings — are kept
-- by the app on the scheduler's device, not here: the store travels whole.
--
-- This file also (re)creates push_workspace, so it is COMPLETE ON ITS OWN:
-- run it whether or not 0006 was ever run. Run after 0001–0005, in each
-- project (staging, production). Safe to run again.

create or replace function public.supervisor_may_write(store_key text)
returns boolean language sql immutable as $$
  select store_key not in (
    'opsmatrix_fusion_rules',
    'opsmatrix_v7_plans',
    'opsmatrix_fusion_planstudio',
    'opsmatrix_fusion_aliases'
  )
$$;

-- ── the one-step save (0006), now with the scheduler's limit ────────────────
create or replace function public.push_workspace(expected_rev bigint, stores jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  org uuid := public.current_org_id();
  who text := public.current_role_name();
  new_rev bigint;
  k text;
begin
  if org is null then
    raise exception 'not a member of an organization';
  end if;
  if who is null or who not in ('director', 'supervisor') then
    raise exception 'this account is view-only';
  end if;
  if stores is null or jsonb_typeof(stores) <> 'object' then
    raise exception 'stores must be an object of store name -> text';
  end if;
  if who = 'supervisor' then
    for k in select jsonb_object_keys(stores) loop
      if not public.supervisor_may_write(k) then
        raise exception 'a scheduler login cannot change settings or floor plans (%)', k;
      end if;
    end loop;
  end if;

  update public.organizations
     set state_rev = state_rev + 1, updated_at = now()
   where id = org and state_rev = expected_rev
   returning state_rev into new_rev;
  if new_rev is null then
    return -1; -- another device saved first: nothing was written
  end if;

  insert into public.workspaces (organization_id, key, content, updated_at, updated_by)
  select org, s.key, s.value, now(), auth.uid()
    from jsonb_each_text(stores) as s(key, value)
  on conflict (organization_id, key) do update
     set content = excluded.content,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by;

  return new_rev;
end $$;

revoke all on function public.push_workspace(bigint, jsonb) from public;
grant execute on function public.push_workspace(bigint, jsonb) to authenticated, service_role;

-- ── the same limit on writing the rows directly ─────────────────────────────
drop policy if exists workspaces_insert on public.workspaces;
create policy workspaces_insert on public.workspaces
  for insert with check (
    organization_id = public.current_org_id()
    and updated_by = auth.uid()
    and (
      public.current_role_name() = 'director'
      or (public.current_role_name() = 'supervisor' and public.supervisor_may_write(key))
    )
  );

drop policy if exists workspaces_update on public.workspaces;
create policy workspaces_update on public.workspaces
  for update using (
    organization_id = public.current_org_id()
    and (
      public.current_role_name() = 'director'
      or (public.current_role_name() = 'supervisor' and public.supervisor_may_write(key))
    )
  ) with check (
    organization_id = public.current_org_id()
    and updated_by = auth.uid()
  );
