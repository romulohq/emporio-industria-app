-- Preço de custo do produto, em R$ por medida (kg, und, L...). Vazio até alguém informar.
alter table products add column if not exists cost_price numeric(14, 4) check (cost_price is null or cost_price >= 0);
