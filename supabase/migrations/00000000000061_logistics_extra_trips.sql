-- Rota extra da Logística: uma viagem do dia que não vem de nenhuma rota fixa (route_id vazio), com nome próprio.
-- A restrição unique (trip_date, route_id) continua valendo para as rotas fixas; valores vazios não se repetem
-- para ela, então um dia pode ter quantas rotas extras forem necessárias.
alter table logistics_trips alter column route_id drop not null;
alter table logistics_trips add column if not exists name text;
