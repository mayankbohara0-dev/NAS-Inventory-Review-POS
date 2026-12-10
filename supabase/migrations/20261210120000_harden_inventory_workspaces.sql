-- Default deny: signed-in users may read, create, and update only their own workspace.
alter table public.inventory_workspaces enable row level security;

revoke all privileges on table public.inventory_workspaces from public, anon, authenticated;
grant select, insert, update on table public.inventory_workspaces to authenticated;

drop policy if exists "Users can read their inventory workspace" on public.inventory_workspaces;
drop policy if exists "Users can create their inventory workspace" on public.inventory_workspaces;
drop policy if exists "Users can update their inventory workspace" on public.inventory_workspaces;

create policy "Users can read their inventory workspace"
  on public.inventory_workspaces
  for select to authenticated
  using ((select auth.uid()) = owner);

create policy "Users can create their inventory workspace"
  on public.inventory_workspaces
  for insert to authenticated
  with check ((select auth.uid()) = owner);

create policy "Users can update their inventory workspace"
  on public.inventory_workspaces
  for update to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner);

-- Deliberately no DELETE grant or policy. Account deletion needs a separate, audited flow.
alter function public.set_inventory_workspace_updated_at() security invoker;
alter function public.set_inventory_workspace_updated_at() set search_path = pg_catalog;
revoke all on function public.set_inventory_workspace_updated_at() from public, anon, authenticated;
