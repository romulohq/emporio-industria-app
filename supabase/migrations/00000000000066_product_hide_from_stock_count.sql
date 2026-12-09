-- Produtos que não entram na contagem de congelados da fábrica (Estoque), mas continuam cadastrados:
-- o histórico de contagens, os mínimos das lojas e os pedidos ficam como estão. Ex.: presunto e mussarela
-- fatiados, que passaram a ser contados em Compras › Matérias-primas.
alter table products add column if not exists hide_from_stock_count boolean not null default false;

update products set hide_from_stock_count = true
where id in ('8758e1c2-3b7f-418e-b1c1-0e994ee68ba5', '0becca21-b36b-428b-955e-1862a82616b0');
