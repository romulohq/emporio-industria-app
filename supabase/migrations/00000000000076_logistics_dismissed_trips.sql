-- Rota fixa tirada do dia: quando a rota padrão não vai rodar em um dia, o administrador a exclui daquele dia.
-- Este registro impede que ela seja montada de novo ao abrir o dia (vale só para aquele dia; as rotas fixas não mudam).

create table if not exists logistics_dismissed_trips (
  trip_date date not null,
  route_id uuid not null references delivery_routes(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (trip_date, route_id)
);

-- só o servidor (chave de serviço) lê e grava: sem política, ninguém mais acessa
alter table logistics_dismissed_trips enable row level security;
