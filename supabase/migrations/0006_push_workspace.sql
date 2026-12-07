-- 0006: push_workspace — two devices saving at once (2026-12-05)
-- ============================================================================
-- Until now a device saved in two steps: write its stores into `workspaces`,
-- THEN call bump_state_rev(expected_rev). When two devices save in the same
-- moment, the slower one's stores are already written by the time its bump is
-- refused — the faster one's save is overwritten and nothing says so. With one
-- person per organization that never happened; with two people walking a
-- building at the same time it will.
--
-- push_workspace does both in ONE transaction, check first:
--   • the organization's row is locked and state_rev compared with expected_rev;
--   • different → nothing is written, -1 comes back (the client pulls, combines
--     both devices' changes room by room — src/pro/workspaceMerge.ts — and
--     tries again);
--   • same → state_rev + 1, the stores are written, the new rev comes back.
--
-- Who may call it: the same people the workspaces policies let write —
-- directors and supervisors of the caller's own organization (staff are
-- view-only). The function is security definer, so it repeats those checks
-- itself; the stores' names are still held to workspaces_key_check.
-- (If the OPTIONAL aal2 hardening at the end of 0002 is ever enabled, add the
-- same aal2 condition here — a security-definer function does not pass through
-- the policy.)
--
-- The client (src/pro/syncEngine.ts) uses this function when it exists and
-- falls back to the old two steps when it doesn't, so the app and this
-- migration can go out in either order — but two people editing at once are
-- only safe once this has run.
--
-- Run order: after 0001–0005, in each project (staging, production). Safe to
-- run again.

create or replace function public.push_workspace(expected_rev bigint, stores jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  org uuid := public.current_org_id();
  new_rev bigint;
begin
  if org is null then
    raise exception 'not a member of an organization';
  end if;
  if public.current_role_name() not in ('director', 'supervisor') then
    raise exception 'this account is view-only';
  end if;
  if stores is null or jsonb_typeof(stores) <> 'object' then
    raise exception 'stores must be an object of store name -> text';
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
