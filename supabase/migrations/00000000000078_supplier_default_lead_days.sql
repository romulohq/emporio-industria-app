-- Prazo de entrega padrão de cada fornecedor (em dias, contado desde o dia do pedido).
-- Ao escolher o fornecedor de um item no Relatório de compras, o prazo do item passa a ser esse (ainda dá para mudar item a item).
alter table suppliers add column if not exists default_lead_days integer check (default_lead_days between 1 and 30);
