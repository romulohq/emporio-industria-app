-- Rastreamento do motorista (app do celular): início da viagem, onde foram o check-in e a saída de cada loja
-- e o trajeto (posições enviadas enquanto a viagem está aberta).

alter table logistics_trips add column if not exists started_at timestamptz;

alter table logistics_stops
  add column if not exists arrived_lat double precision,
  add column if not exists arrived_lng double precision,
  add column if not exists arrived_accuracy real,
  add column if not exists done_lat double precision,
  add column if not exists done_lng double precision;

create table if not exists logistics_trip_positions (
  id bigint generated always as identity primary key,
  trip_id uuid not null references logistics_trips(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy real,
  recorded_at timestamptz not null default now()
);
create index if not exists logistics_trip_positions_trip_idx on logistics_trip_positions (trip_id, recorded_at desc);

-- só quem tem o menu Logística lê; quem grava é o servidor (app do motorista, chave de serviço)
alter table logistics_trip_positions enable row level security;
drop policy if exists logistics_trip_positions_access on logistics_trip_positions;
create policy logistics_trip_positions_access on logistics_trip_positions for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'logistics_trip_positions'
     ) then
    alter publication supabase_realtime add table public.logistics_trip_positions;
  end if;
end $$;
