create table if not exists public.inventory_workspaces (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users(id) on delete cascade,
  payload jsonb not null check (pg_column_size(payload) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inventory_workspaces enable row level security;
grant select, insert, update on public.inventory_workspaces to authenticated;

create policy "Users can read their inventory workspace"
  on public.inventory_workspaces for select to authenticated
  using ((select auth.uid()) = owner);

create policy "Users can create their inventory workspace"
  on public.inventory_workspaces for insert to authenticated
  with check ((select auth.uid()) = owner);

create policy "Users can update their inventory workspace"
  on public.inventory_workspaces for update to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner);

create or replace function public.set_inventory_workspace_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger inventory_workspace_updated_at
before update on public.inventory_workspaces
for each row execute function public.set_inventory_workspace_updated_at();
