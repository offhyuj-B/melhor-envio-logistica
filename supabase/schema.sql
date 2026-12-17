-- Core schema for delivery routing.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique,
  full_name text,
  role text not null default 'driver' check (role in ('admin', 'driver')),
  active boolean default true,
  is_available_today boolean default false,
  vehicle_plate text,
  vehicle_capacity_notes int default 20,
  created_at timestamptz default now()
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vehicle_type text not null,
  plate text not null unique,
  max_weight_kg numeric not null check (max_weight_kg > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists default_vehicle_id uuid
  references public.vehicles (id) on delete set null;

alter table public.profiles
  add column if not exists username text;
create unique index if not exists profiles_username_key
  on public.profiles (username);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  access_key text unique not null,
  invoice_number text,
  customer_name text,
  street text,
  number text,
  neighborhood text,
  city text,
  state text,
  zip_code text,
  full_address text,
  weight_kg numeric,
  volumes int,
  lat double precision,
  lng double precision,
  zone text default 'Indefinida',
  geocode_status text default 'pending'
    check (geocode_status in ('ok', 'pending', 'error')),
  delivery_status text default 'pending'
    check (delivery_status in ('pending', 'assigned', 'in_transit', 'delivered', 'failed')),
  created_at timestamptz default now()
);

create table if not exists public.routes (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid references public.profiles (id),
  vehicle_id uuid references public.vehicles (id) on delete set null,
  route_date date default current_date,
  zone text,
  status text default 'draft' check (status in ('draft', 'active', 'completed')),
  total_distance_meters int,
  total_duration_seconds int,
  created_at timestamptz default now()
);

alter table public.routes
  add column if not exists vehicle_id uuid
  references public.vehicles (id) on delete set null;

create table if not exists public.route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid references public.routes (id) on delete cascade,
  invoice_id uuid references public.invoices (id),
  stop_order int not null,
  delivered_at timestamptz,
  proof_photo_url text,
  notes text
);

alter table public.route_stops
  add column if not exists proof_photo_url text;

alter table public.route_stops
  add column if not exists failure_reason text,
  add column if not exists failure_photo_url text;

create index if not exists routes_driver_date_idx
  on public.routes (driver_id, route_date);
create index if not exists route_stops_route_order_idx
  on public.route_stops (route_id, stop_order);
create index if not exists route_stops_invoice_id_idx
  on public.route_stops (invoice_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, full_name)
  values (
    new.id,
    nullif(pg_catalog.lower(pg_catalog.split_part(new.email, '@', 1)), ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Also create profiles for users that existed before this schema was installed.
insert into public.profiles (id, username, full_name)
select
  users.id,
  nullif(pg_catalog.lower(pg_catalog.split_part(users.email, '@', 1)), ''),
  coalesce(
    nullif(users.raw_user_meta_data ->> 'full_name', ''),
    nullif(users.raw_user_meta_data ->> 'name', '')
  )
from auth.users as users
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Restrict driver updates to delivery progress fields; RLS controls which rows
-- each driver can update, while this trigger controls which columns can change.
create or replace function public.enforce_driver_delivery_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'driver'
  ) then
    if tg_table_name = 'route_stops'
      and (
        pg_catalog.to_jsonb(new) - array['stop_order', 'delivered_at', 'proof_photo_url', 'failure_reason', 'failure_photo_url', 'notes']::text[]
      ) is distinct from (
        pg_catalog.to_jsonb(old) - array['stop_order', 'delivered_at', 'proof_photo_url', 'failure_reason', 'failure_photo_url', 'notes']::text[]
      )
    then
      raise exception using
        errcode = '42501',
        message = 'Drivers may only update stop_order, delivered_at, proof_photo_url, failure_reason, failure_photo_url, and notes on route stops.';
    end if;

    if tg_table_name = 'invoices'
      and (
        pg_catalog.to_jsonb(new) - 'delivery_status'
      ) is distinct from (
        pg_catalog.to_jsonb(old) - 'delivery_status'
      )
    then
      raise exception using
        errcode = '42501',
        message = 'Drivers may only update delivery_status on invoices.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_driver_route_stop_updates on public.route_stops;
create trigger enforce_driver_route_stop_updates
  before update on public.route_stops
  for each row execute function public.enforce_driver_delivery_updates();

drop trigger if exists enforce_driver_invoice_updates on public.invoices;
create trigger enforce_driver_invoice_updates
  before update on public.invoices
  for each row execute function public.enforce_driver_delivery_updates();

revoke all on function public.enforce_driver_delivery_updates() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'canhotos',
  'canhotos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']::text[];

drop policy if exists canhotos_admin_read on storage.objects;
create policy canhotos_admin_read
  on storage.objects for select to authenticated
  using (bucket_id = 'canhotos' and public.is_admin());

drop policy if exists canhotos_driver_read_own on storage.objects;
create policy canhotos_driver_read_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'driver'
    )
  );

drop policy if exists canhotos_driver_insert_own on storage.objects;
create policy canhotos_driver_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'driver'
    )
  );

drop policy if exists canhotos_driver_update_own on storage.objects;
create policy canhotos_driver_update_own
  on storage.objects for update to authenticated
  using (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'driver'
    )
  )
  with check (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'driver'
    )
  );

drop policy if exists canhotos_driver_delete_own on storage.objects;
create policy canhotos_driver_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'driver'
    )
  );

alter table public.profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.invoices enable row level security;
alter table public.routes enable row level security;
alter table public.route_stops enable row level security;

grant select, insert, update, delete
  on public.profiles, public.vehicles, public.invoices, public.routes, public.route_stops
  to authenticated;
grant usage on schema public to authenticated;

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all
  on public.profiles for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists profiles_driver_read_own on public.profiles;
create policy profiles_driver_read_own
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists vehicles_admin_all on public.vehicles;
create policy vehicles_admin_all
  on public.vehicles for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists invoices_admin_all on public.invoices;
create policy invoices_admin_all
  on public.invoices for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists invoices_driver_read_assigned on public.invoices;
create policy invoices_driver_read_assigned
  on public.invoices for select to authenticated
  using (
    exists (
      select 1
      from public.route_stops as stops
      join public.routes as assigned_routes on assigned_routes.id = stops.route_id
      where stops.invoice_id = invoices.id
        and assigned_routes.driver_id = (select auth.uid())
    )
  );

drop policy if exists invoices_driver_update_assigned_delivery_status on public.invoices;
create policy invoices_driver_update_assigned_delivery_status
  on public.invoices for update to authenticated
  using (
    exists (
      select 1
      from public.route_stops as stops
      join public.routes as assigned_routes on assigned_routes.id = stops.route_id
      where stops.invoice_id = invoices.id
        and assigned_routes.driver_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.route_stops as stops
      join public.routes as assigned_routes on assigned_routes.id = stops.route_id
      where stops.invoice_id = invoices.id
        and assigned_routes.driver_id = (select auth.uid())
    )
  );

drop policy if exists routes_admin_all on public.routes;
create policy routes_admin_all
  on public.routes for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists routes_driver_read_own on public.routes;
create policy routes_driver_read_own
  on public.routes for select to authenticated
  using (driver_id = (select auth.uid()));

drop policy if exists route_stops_admin_all on public.route_stops;
create policy route_stops_admin_all
  on public.route_stops for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists route_stops_driver_read_own_routes on public.route_stops;
create policy route_stops_driver_read_own_routes
  on public.route_stops for select to authenticated
  using (
    exists (
      select 1
      from public.routes as assigned_routes
      where assigned_routes.id = route_stops.route_id
        and assigned_routes.driver_id = (select auth.uid())
    )
  );

drop policy if exists route_stops_driver_update_own_routes on public.route_stops;
create policy route_stops_driver_update_own_routes
  on public.route_stops for update to authenticated
  using (
    exists (
      select 1
      from public.routes as assigned_routes
      where assigned_routes.id = route_stops.route_id
        and assigned_routes.driver_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.routes as assigned_routes
      where assigned_routes.id = route_stops.route_id
        and assigned_routes.driver_id = (select auth.uid())
    )
  );
