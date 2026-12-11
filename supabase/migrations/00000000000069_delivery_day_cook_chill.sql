-- Dia de entrega com envio de Cook & Chill (proteínas): uma loja pode receber a Cozinha em vários dias
-- da semana, mas o Cook & Chill só em alguns deles. A marca é só informativa (grade de rotas e impressão).
alter table store_delivery_days
  add column if not exists cook_chill boolean not null default false;
