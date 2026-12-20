-- "Novo pedido de compras" trava o estoque enquanto a compra está em andamento e avisa os outros usuários.
-- O ciclo fica "em andamento" até a compra ser finalizada (ou o estoque ser destravado à mão).
alter table purchase_cycles add column if not exists finished_at timestamptz;
alter table purchase_cycles add column if not exists started_by_name text;
-- ciclos que já existiam antes deste recurso não ficam travados
update purchase_cycles set finished_at = coalesce(finished_at, started_at) where finished_at is null and legacy;
-- só uma compra em andamento por vez (protege também contra clique duplo)
create unique index if not exists purchase_cycles_open_key on purchase_cycles ((true)) where finished_at is null and not legacy;
-- a data não precisa mais ser única (já foi solta na 79); garante o índice comum
create index if not exists purchase_cycles_started_idx on purchase_cycles (started_at desc);
