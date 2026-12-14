-- Produto de Cook & Chill (proteínas do almoço): só é pedido nos dias de entrega marcados com Cook & Chill
-- na grade de rotas (store_delivery_days.cook_chill).
alter table products
  add column if not exists cook_chill boolean not null default false;
