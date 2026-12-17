-- Prazo de entrega em dias (1 a 30, padrão 3) no Relatório de compras.
-- Ao finalizar as compras, a previsão de entrega de cada item = data da compra + prazo.
alter table public.purchase_draft_items
  add column if not exists lead_days smallint not null default 3 check (lead_days between 1 and 30);
