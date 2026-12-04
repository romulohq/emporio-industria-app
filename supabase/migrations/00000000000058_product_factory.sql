-- Fábrica em que o produto é produzido (Osório de Paiva ou Rui Barbosa), uma informação do cadastro de produtos
-- que se edita à mão. É independente do setor: pedidos, ordens de produção e listas continuam seguindo a unidade do SETOR.
alter table products add column if not exists factory_unit_id uuid references production_units(id);

-- preenchimento inicial: a fábrica da unidade do setor do produto
-- (Confeitaria, Embalagens e Pão -> Rui Barbosa; Cozinha, Salgados, Folheados e Pães congelados -> Osório de Paiva)
update products p
set factory_unit_id = s.unit_id
from sectors s
where s.id = p.sector_id and p.factory_unit_id is null;
