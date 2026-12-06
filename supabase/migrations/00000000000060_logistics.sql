-- Logística (Fábrica Osório de Paiva): motoristas, veículos e a rota de cada dia.
-- A rota do dia nasce como cópia da rota fixa (Rotas), mas é só uma cópia: mudar a ordem ou acrescentar paradas
-- aqui nunca altera as rotas fixas do sistema (stores / store_delivery_days não são tocadas).

create table if not exists logistics_drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists logistics_vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plate text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- uma viagem por rota e por dia
create table if not exists logistics_trips (
  id uuid primary key default gen_random_uuid(),
  trip_date date not null,
  route_id uuid not null references delivery_routes(id) on delete cascade,
  driver_id uuid references logistics_drivers(id) on delete set null,
  vehicle_id uuid references logistics_vehicles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (trip_date, route_id)
);

-- as paradas da viagem, na ordem de position; store_id vazio = parada avulsa (um serviço, outro endereço...)
create table if not exists logistics_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references logistics_trips(id) on delete cascade,
  store_id uuid references stores(id) on delete set null,
  label text,
  period text check (period in ('morning', 'afternoon')),
  position integer not null,
  status text not null default 'pending' check (status in ('pending', 'arrived', 'done', 'skipped')),
  arrived_at timestamptz,
  done_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists logistics_stops_trip_idx on logistics_stops (trip_id, position);

alter table logistics_drivers enable row level security;
alter table logistics_vehicles enable row level security;
alter table logistics_trips enable row level security;
alter table logistics_stops enable row level security;

-- quem tem o menu Logística (administradores sempre)
drop policy if exists logistics_drivers_access on logistics_drivers;
create policy logistics_drivers_access on logistics_drivers for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));
drop policy if exists logistics_vehicles_access on logistics_vehicles;
create policy logistics_vehicles_access on logistics_vehicles for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));
drop policy if exists logistics_trips_access on logistics_trips;
create policy logistics_trips_access on logistics_trips for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));
drop policy if exists logistics_stops_access on logistics_stops;
create policy logistics_stops_access on logistics_stops for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));

-- tempo real: o monitor e a rota do dia acompanham o que os outros mudam
alter table logistics_trips replica identity full;
alter table logistics_stops replica identity full;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['logistics_trips', 'logistics_stops'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- o menu novo começa liberado para os administradores que já veem todos os menus; os demais recebem em Usuários
update profiles
set menu_access = array_append(menu_access, 'logistica')
where is_admin
  and menu_access @> array['dashboard','produtos','estoque','pedidos','pedidos-osorio','compras','produtividade','historico']
  and not ('logistica' = any(menu_access));
