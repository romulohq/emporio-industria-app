-- "Iniciar nova compra" pode ser acionado a qualquer dia (compra adiantada ou remarcada), inclusive mais de uma vez no mesmo dia.
-- O índice único por data deixa de valer; a proteção contra clique duplo passa a ser feita pelo servidor.
drop index if exists purchase_cycles_date_key;
create index if not exists purchase_cycles_date_idx on purchase_cycles (cycle_date);
