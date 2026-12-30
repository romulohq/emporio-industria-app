-- Rotas por carro (Fábrica Osório de Paiva): a aba "Todas as marcas" de Rotas monta, para cada dia da semana,
-- a rota do Carro 1 e do Carro 2 com as lojas das duas marcas, e é dela que a Logística pré-monta o dia.

-- em qual carro a loja vai naquele dia e a ordem dentro do carro (vazio = ainda sem ordem, fica no fim)
alter table store_delivery_days
  add column if not exists car smallint not null default 1 check (car in (1, 2)),
  add column if not exists car_position integer;

-- começo: tudo no Carro 1, manhã antes da tarde e, em cada turno, Empório do Pão antes do Empório Café
with ordered as (
  select d.store_id, d.weekday,
    row_number() over (
      partition by d.weekday
      order by (d.period = 'afternoon'), (r.brand = 'cafe'), d.position, s.name
    ) - 1 as pos
  from store_delivery_days d
  join stores s on s.id = d.store_id
  join delivery_routes r on r.id = s.route_id
  join production_units u on u.id = r.unit_id
  where u.slug = 'osorio-de-paiva'
)
update store_delivery_days d
set car_position = o.pos
from ordered o
where o.store_id = d.store_id and o.weekday = d.weekday and d.car_position is null;

-- motorista e veículo fixos de cada carro (a viagem do dia nasce com eles; na Logística dá para trocar no dia)
create table if not exists logistics_cars (
  car smallint primary key check (car in (1, 2)),
  driver_id uuid references logistics_drivers(id) on delete set null,
  vehicle_id uuid references logistics_vehicles(id) on delete set null
);
insert into logistics_cars (car) values (1), (2) on conflict (car) do nothing;
-- só o servidor (chave de serviço) lê e grava: sem política, ninguém mais acessa
alter table logistics_cars enable row level security;

-- a viagem do dia passa a ser de um carro (as antigas, por marca, ficam como estão)
alter table logistics_trips add column if not exists car smallint check (car in (1, 2));
create unique index if not exists logistics_trips_date_car_idx on logistics_trips (trip_date, car);

-- carro tirado de um dia (antes só se guardava a rota fixa tirada)
alter table logistics_dismissed_trips add column if not exists car smallint check (car in (1, 2));
alter table logistics_dismissed_trips drop constraint if exists logistics_dismissed_trips_pkey;
alter table logistics_dismissed_trips alter column route_id drop not null;
create unique index if not exists logistics_dismissed_trips_route_idx on logistics_dismissed_trips (trip_date, route_id);
create unique index if not exists logistics_dismissed_trips_car_idx on logistics_dismissed_trips (trip_date, car);
